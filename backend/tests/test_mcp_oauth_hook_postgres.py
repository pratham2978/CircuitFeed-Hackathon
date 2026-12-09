"""Live local PostgreSQL checks for the Supabase Custom Access Token Hook."""
import asyncio
import json
import os
from uuid import uuid4

import asyncpg
import pytest


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_grant_hook_issuance_revocation_membership_and_agent_suspension():
    async def run():
        conn = await asyncpg.connect(os.environ["KAVACH_TEST_DATABASE_URL"])
        tx = conn.transaction()
        await tx.start()
        try:
            user, client, business, agent = (uuid4() for _ in range(4))
            await conn.execute("INSERT INTO auth.users(id) VALUES($1)", user)
            await conn.execute(
                "INSERT INTO auth.oauth_clients(id,registration_type,redirect_uris,grant_types,"
                "token_endpoint_auth_method) VALUES($1,'dynamic','[\"https://example.test/cb\"]',"
                "'[\"authorization_code\"]','none')", client)
            await conn.execute("INSERT INTO public.mcp_oauth_clients(oauth_client_id) VALUES($1)", client)
            await conn.execute(
                "INSERT INTO public.businesses(id,name,category,location,contact_email) "
                "VALUES($1,'Test buyer','retail','Pune','buyer@example.test')", business)
            await conn.execute(
                "INSERT INTO public.business_memberships(business_id,user_id,role) "
                "VALUES($1,$2,'owner')", business, user)
            await conn.execute(
                "INSERT INTO public.mcp_oauth_settings(id,resource_audience) "
                "VALUES(true,'https://mcp.example.test/mcp') ON CONFLICT(id) "
                "DO UPDATE SET resource_audience=excluded.resource_audience")
            event = {"user_id": str(user), "authentication_method": "oauth_provider/authorization_code",
                     "claims": {"sub": str(user), "client_id": str(client), "aud": "authenticated",
                                "iss": "https://auth.example.test", "role": "authenticated",
                                "scope": "openid email", "exp": 2000000000, "iat": 1999996400,
                                "aal": "aal1", "session_id": str(uuid4()), "email": "",
                                "phone": "", "is_anonymous": False}}

            async def hook(payload):
                raw = await conn.fetchval(
                    "SELECT public.kavach_mcp_access_token_hook_v1($1::jsonb)", json.dumps(payload))
                return json.loads(raw) if isinstance(raw, str) else raw

            assert (await hook(event))["claims"]["aud"] == "authenticated"
            dashboard = {**event, "authentication_method": "password",
                         "claims": {key: value for key, value in event["claims"].items()
                                    if key != "client_id"}}
            assert await hook(dashboard) == {"claims": dashboard["claims"]}
            grant = await conn.fetchval(
                "INSERT INTO public.mcp_oauth_grants(user_id,oauth_client_id,business_id,scopes,"
                "status,expires_at,activated_at) VALUES($1,$2,$3,$4,'active',now()+interval '1 day',now()) "
                "RETURNING id", user, client, business, ["rfqs:read", "approvals:request"])
            issued = (await hook(event))["claims"]
            assert issued["aud"] == "https://mcp.example.test/mcp"
            assert issued["business_id"] == str(business)
            assert issued["kav_grant_id"] == str(grant)
            for required in ("iss", "exp", "iat", "sub", "role", "aal", "session_id",
                             "email", "phone", "is_anonymous", "client_id"):
                assert issued[required] == event["claims"][required]
            assert set(issued["scope"].split()) == {
                "openid", "email", "rfqs:read", "approvals:request", "mcp:invoke"}
            refreshed = {**event, "authentication_method": "token_refresh"}
            assert (await hook(refreshed))["claims"]["kav_grant_id"] == str(grant)
            await conn.execute("UPDATE public.mcp_oauth_grants SET created_at=now()-interval '2 days',"
                               "expires_at=now()-interval '1 day' WHERE id=$1", grant)
            assert (await hook(event))["claims"]["aud"] == "authenticated"
            await conn.execute("UPDATE public.mcp_oauth_grants SET expires_at=now()+interval '1 day' "
                               "WHERE id=$1", grant)
            await conn.execute("UPDATE public.business_memberships SET status='revoked',revoked_at=now() "
                               "WHERE business_id=$1 AND user_id=$2", business, user)
            assert (await hook(event))["claims"]["aud"] == "authenticated"
            await conn.execute("UPDATE public.business_memberships SET status='active',revoked_at=NULL "
                               "WHERE business_id=$1 AND user_id=$2", business, user)
            await conn.execute("UPDATE public.mcp_oauth_grants SET status='revoked',revoked_at=now() "
                               "WHERE id=$1", grant)
            assert (await hook(event))["claims"]["aud"] == "authenticated"
            await conn.execute("UPDATE public.mcp_oauth_grants SET status='active',revoked_at=NULL "
                               "WHERE id=$1", grant)
            await conn.execute(
                "INSERT INTO public.agents(id,business_id,name,role,hosting_mode,status) "
                "VALUES($1,$2,'Agent','buyer','external_mcp','active')", agent, business)
            await conn.execute("UPDATE public.mcp_oauth_grants SET agent_id=$2 WHERE id=$1", grant, agent)
            assert (await hook(event))["claims"]["agent_id"] == str(agent)
            await conn.execute("UPDATE public.agents SET status='inactive' WHERE id=$1", agent)
            assert (await hook(event))["claims"]["aud"] == "authenticated"
            await conn.execute("UPDATE public.agents SET status='active' WHERE id=$1", agent)
            await conn.execute("UPDATE public.mcp_oauth_clients SET revoked_at=now() "
                               "WHERE oauth_client_id=$1", client)
            assert (await hook(event))["claims"]["aud"] == "authenticated"
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
