import asyncio
import os
from uuid import uuid4

import asyncpg
import pytest

from app.core.errors import ApiError
from app.modules.identity import memberships
from app.modules.identity import repository as identity_repository
from app.modules.identity.permissions import scopes_for_role
from app.modules.identity.repository import require_membership
from app.modules.identity.schemas import Scope


def test_role_permissions_are_resource_specific_and_unknown_roles_fail_closed():
    assert Scope.APPROVALS_DECIDE in scopes_for_role("procurement_manager")
    assert Scope.POLICIES_WRITE not in scopes_for_role("procurement_manager")
    assert Scope.AGENTS_WRITE in scopes_for_role("agent_manager")
    assert Scope.RFQS_WRITE not in scopes_for_role("agent_manager")
    assert Scope.RFQS_READ in scopes_for_role("viewer")
    assert Scope.RFQS_WRITE not in scopes_for_role("viewer")
    assert scopes_for_role("unexpected") == frozenset()


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_live_invitations_roles_and_revocation():
    class Pool:
        def __init__(self, conn):
            self.conn = conn

        def acquire(self, *, timeout):
            return self

        async def __aenter__(self):
            return self.conn

        async def __aexit__(self, *_):
            return None

        def __getattr__(self, name):
            return getattr(self.conn, name)

    async def run():
        conn = await asyncpg.connect(os.environ["KAVACH_TEST_DATABASE_URL"])
        tx = conn.transaction()
        try:
            await tx.start()
            pool = Pool(conn)
            owner, invitee = uuid4(), uuid4()
            await conn.execute("INSERT INTO auth.users (id) VALUES ($1),($2)", owner, invitee)
            business, other = await conn.fetchval(
                "INSERT INTO public.businesses (name,category,location,contact_email) "
                "VALUES ('RBAC Fixture','supply','Pune','fixture@example.test') RETURNING id"
            ), await conn.fetchval(
                "INSERT INTO public.businesses (name,category,location,contact_email) "
                "VALUES ('Other Fixture','supply','Pune','other@example.test') RETURNING id"
            )
            await conn.execute(
                "INSERT INTO public.business_memberships (business_id,user_id,role) VALUES ($1,$2,'owner')",
                business, owner,
            )
            assert await require_membership(pool, business, owner) == "owner"
            with pytest.raises(ApiError) as denied:
                await memberships.list_members(pool, other, owner)
            assert denied.value.status == 403

            row, code = await memberships.create_invitation(pool, business, owner,
                                                              "invitee@example.test", "admin", 7)
            assert row["status"] == "pending"
            with pytest.raises(ApiError) as duplicate:
                await memberships.create_invitation(pool, business, owner,
                                                     "invitee@example.test", "admin", 7)
            assert duplicate.value.status == 409
            with pytest.raises(ApiError) as wrong_email:
                await memberships.accept_invitation(pool, invitee, "other@example.test", code)
            assert wrong_email.value.status == 403

            accepted = await memberships.accept_invitation(pool, invitee, "invitee@example.test", code)
            assert accepted["role"] == "admin"
            assert (await memberships.accept_invitation(pool, invitee, "invitee@example.test", code))["user_id"] == invitee
            assert len(await memberships.list_members(pool, business, invitee)) == 2
            await memberships.update_member_role(pool, business, owner, invitee, "viewer")
            with pytest.raises(ApiError) as key_denied:
                await identity_repository.insert_key(
                    pool, business, invitee, "Forbidden", "0123456789abcdef01234567",
                    bytes(32), ["rfqs:read"], None,
                )
            assert key_denied.value.status == 403
            await memberships.update_member_role(pool, business, owner, invitee, "admin")
            with pytest.raises(ApiError) as last_owner:
                await memberships.revoke_member(pool, business, owner, owner)
            assert last_owner.value.status == 409
            with pytest.raises(ApiError) as admin_owner_change:
                await memberships.update_member_role(pool, business, invitee, owner, "viewer")
            assert admin_owner_change.value.status == 403
            revoked = await memberships.revoke_member(pool, business, owner, invitee)
            assert revoked["status"] == "revoked"
            with pytest.raises(ApiError) as revoked_access:
                await require_membership(pool, business, invitee)
            assert revoked_access.value.status == 403

            invite, revoke_code = await memberships.create_invitation(
                pool, business, owner, "another@example.test", "viewer", 7,
            )
            assert (await memberships.revoke_invitation(pool, business, owner, invite["id"]))["status"] == "revoked"
            with pytest.raises(ApiError) as inactive:
                await memberships.accept_invitation(pool, invitee, "another@example.test", revoke_code)
            assert inactive.value.status == 409
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
