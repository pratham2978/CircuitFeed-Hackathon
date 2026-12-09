"""External MCP agent and hosted procurement share the same PostgreSQL services."""
import json
import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import asyncpg
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from jwt.algorithms import RSAAlgorithm

from app import main
from app.core.config import Settings


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_external_agents_exchange_live_rfq_and_quote_over_mcp(monkeypatch):
    ids = {}
    client_id = uuid4()
    role_scopes = {"buyer": ["rfqs:write", "rfqs:read", "quotations:read"],
                   "supplier": ["rfqs:read", "quotations:write"]}

    class Pool:
        def __init__(self, conn, tx):
            self.conn, self.tx = conn, tx
        def acquire(self, *, timeout): return self
        async def __aenter__(self): return self.conn
        async def __aexit__(self, *_): return None
        def __getattr__(self, name): return getattr(self.conn, name)
        async def close(self):
            await self.tx.rollback()
            await self.conn.close()

    async def open_pool(_):
        conn = await asyncpg.connect(os.environ["KAVACH_TEST_DATABASE_URL"])
        tx = conn.transaction()
        await tx.start()
        await conn.execute(
            "INSERT INTO auth.oauth_clients(id,registration_type,redirect_uris,grant_types,"
            "token_endpoint_auth_method) VALUES($1,'dynamic','[\"https://example.test/cb\"]',"
            "'[\"authorization_code\"]','none')", client_id)
        await conn.execute("INSERT INTO public.mcp_oauth_clients(oauth_client_id) VALUES($1)", client_id)
        for role in ("buyer", "supplier"):
            business = await conn.fetchval(
                "INSERT INTO public.businesses (name,category,location,contact_email) "
                "VALUES ($1,'produce','Pune','mcp-live@example.test') RETURNING id", f"MCP {role}")
            agent = await conn.fetchval(
                "INSERT INTO public.agents (business_id,name,role,hosting_mode) "
                "VALUES ($1,$2,$3,'external_mcp') RETURNING id", business, role, role)
            user = uuid4()
            await conn.execute("INSERT INTO auth.users(id) VALUES($1)", user)
            await conn.execute(
                "INSERT INTO public.business_memberships(business_id,user_id,role) "
                "VALUES($1,$2,'owner')", business, user)
            grant = await conn.fetchval(
                "INSERT INTO public.mcp_oauth_grants(user_id,oauth_client_id,business_id,agent_id,"
                "scopes,status,expires_at,activated_at) "
                "VALUES($1,$2,$3,$4,$5,'active',now()+interval '1 day',now()) RETURNING id",
                user, client_id, business, agent, role_scopes[role])
            ids[role] = (business, agent, user, grant)
        return Pool(conn, tx)

    monkeypatch.setattr(main, "open_pool", open_pool)
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(RSAAlgorithm.to_jwk(private_key.public_key()))
    jwk.update(kid="local-test", alg="RS256")
    audience = "http://testserver/mcp"
    issuer = "https://auth.example.test"
    settings = Settings(database_url=os.environ["KAVACH_TEST_DATABASE_URL"],
                        supabase_url="http://127.0.0.1:54321", supabase_anon_key="test",
                        api_key_hmac_secret="x"*32, mcp_public_url=audience,
                        mcp_oauth_issuer=issuer, mcp_oauth_jwks_url=f"{issuer}/jwks.json")
    app = main.create_app(settings)
    app.state.mcp_jwks_cache = (datetime.now(UTC)+timedelta(hours=1), {"local-test": jwk})

    def token(role, scopes):
        business, agent, user, grant = ids[role]
        now = datetime.now(UTC)
        return jwt.encode({"iss": issuer, "aud": audience, "sub": str(user),
                           "business_id": str(business), "agent_id": str(agent),
                           "client_id": str(client_id), "kav_grant_id": str(grant),
                           "scope": " ".join(["mcp:invoke", *scopes]),
                           "iat": now, "exp": now+timedelta(hours=1)},
                          private_key, algorithm="RS256", headers={"kid": "local-test"})

    def call(client, role, scopes, name, arguments):
        response = client.post(
            "/mcp/", headers={"Authorization": f"Bearer {token(role, scopes)}",
                              "Accept": "application/json, text/event-stream"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                  "params": {"name": name, "arguments": arguments}},
        )
        assert response.status_code == 200, response.text
        result = response.json()["result"]
        assert not result.get("isError"), result
        return json.loads(result["content"][0]["text"])

    with TestClient(app) as client:
        buyer_scopes = role_scopes["buyer"]
        supplier_scopes = role_scopes["supplier"]
        body = {"title": "50 kg onions", "category": "produce", "budget_limit": "2000",
                "currency": "INR", "delivery_by": (datetime.now(UTC)+timedelta(days=2)).isoformat(),
                "delivery_location": "Pune", "items": [{"name": "Onions", "quantity": "50", "unit": "kg"}]}
        rfq = call(client, "buyer", buyer_scopes, "create_rfq",
                   {"body": body, "idempotency_key": "mcp-live-rfq"})
        assert rfq["status"] == "draft"
        replay = call(client, "buyer", buyer_scopes, "create_rfq",
                      {"body": body, "idempotency_key": "mcp-live-rfq"})
        assert replay["id"] == rfq["id"]
        sent = call(client, "buyer", buyer_scopes, "send_rfq",
                    {"rfq_id": rfq["id"], "body": {"supplier_business_ids": [str(ids["supplier"][0])]},
                     "idempotency_key": "mcp-live-send"})
        assert sent["status"] == "sent"
        inbound = call(client, "supplier", supplier_scopes, "list_rfqs", {"direction": "inbound"})
        assert inbound["total"] == 1 and inbound["items"][0]["id"] == rfq["id"]
        quote = call(client, "supplier", supplier_scopes, "submit_quotation", {
            "rfq_id": rfq["id"], "idempotency_key": "mcp-live-quote",
            "body": {"total_price": "1900", "currency": "INR", "available_quantity": "50",
                     "delivery_eta": (datetime.now(UTC)+timedelta(days=1)).isoformat(),
                     "valid_until": (datetime.now(UTC)+timedelta(days=3)).isoformat(),
                     "items": [{"name": "Onions", "quantity": "50", "unit": "kg", "unit_price": "38"}]},
        })
        assert quote["status"] == "submitted"
        ranked = call(client, "buyer", buyer_scopes, "compare_quotations", {"rfq_id": rfq["id"]})
        assert ranked["recommended_quotation_id"] == quote["id"]
