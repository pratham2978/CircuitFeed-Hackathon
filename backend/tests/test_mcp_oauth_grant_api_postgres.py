"""Local PostgreSQL grant lifecycle, business isolation, and audit checks."""
import asyncio
from collections import Counter
import os
from uuid import uuid4

import asyncpg
import pytest
from fastapi import Response

from app.core.errors import ApiError
from app.modules.identity.oauth_grants import (
    GrantCreate, activate_grant, create_grant, list_active_grants, revoke_grant,
)


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_grant_management_lifecycle_and_tenant_isolation():
    class Pool:
        def __init__(self, conn): self.conn = conn
        def acquire(self, *, timeout): return self
        async def __aenter__(self): return self.conn
        async def __aexit__(self, *_): return None
        def __getattr__(self, name): return getattr(self.conn, name)

    async def run():
        conn = await asyncpg.connect(os.environ["KAVACH_TEST_DATABASE_URL"])
        tx = conn.transaction()
        await tx.start()
        try:
            user, client, business, other = (uuid4() for _ in range(4))
            await conn.execute("INSERT INTO auth.users(id) VALUES($1)", user)
            await conn.execute(
                "INSERT INTO auth.oauth_clients(id,registration_type,redirect_uris,grant_types,"
                "token_endpoint_auth_method) VALUES($1,'dynamic','[\"https://example.test/cb\"]',"
                "'[\"authorization_code\"]','none')", client)
            await conn.execute("INSERT INTO public.mcp_oauth_clients(oauth_client_id) VALUES($1)", client)
            for id_ in (business, other):
                await conn.execute(
                    "INSERT INTO public.businesses(id,name,category,location,contact_email) "
                    "VALUES($1,'OAuth test','retail','Pune','test@example.test')", id_)
            await conn.execute(
                "INSERT INTO public.business_memberships(business_id,user_id,role) "
                "VALUES($1,$2,'viewer')", business, user)
            pool = Pool(conn)
            body = GrantCreate(oauth_client_id=client, scopes=["rfqs:write"])
            with pytest.raises(ApiError) as error:
                await create_grant(other, body, user, pool, Response())
            assert error.value.status == 403
            with pytest.raises(ApiError) as error:
                await create_grant(business, body, user, pool, Response())
            assert error.value.status == 403
            await conn.execute("UPDATE public.business_memberships SET role='owner' "
                               "WHERE business_id=$1 AND user_id=$2", business, user)
            pending = await create_grant(business, body, user, pool, Response())
            assert pending.status == "pending"
            active = await activate_grant(business, pending.id, user, pool, Response())
            assert active.status == "active"
            assert [g.id for g in await list_active_grants(business, user, pool, Response())] == [active.id]
            second = await create_grant(business, body, user, pool, Response())
            with pytest.raises(ApiError) as error:
                await activate_grant(business, second.id, user, pool, Response())
            assert error.value.status == 409
            revoked = await revoke_grant(business, active.id, user, pool, Response())
            assert revoked.status == "revoked"
            assert not await list_active_grants(business, user, pool, Response())
            assert (await activate_grant(business, second.id, user, pool, Response())).status == "active"
            actions = await conn.fetch(
                "SELECT action FROM public.audit_logs WHERE business_id=$1 AND "
                "resource_type='mcp_oauth_grant'", business)
            assert Counter(row["action"] for row in actions) == Counter({
                "mcp_oauth_grant.created": 2, "mcp_oauth_grant.activated": 2,
                "mcp_oauth_grant.revoked": 1})
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
