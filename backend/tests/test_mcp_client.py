"""Real MCP client over localhost, with OAuth resource-server verification."""
import asyncio
from datetime import UTC, datetime, timedelta
import json
import socket
import threading
import time
from uuid import uuid4

import httpx
import jwt
import pytest
import uvicorn
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

from app import main
from app.core.config import Settings
from app.modules.businesses import repository as businesses
from app.modules.procurement import rfqs
from app.scripts.mcp_smoke import EXPECTED_TOOLS, structured_result


@pytest.fixture
def running_mcp(monkeypatch):
    business_id, user_id, grant_id, client_id = uuid4(), uuid4(), uuid4(), uuid4()
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(RSAAlgorithm.to_jwk(private_key.public_key()))
    jwk.update(kid="test", alg="RS256")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}/mcp"
    issuer = "https://auth.example.test"
    settings = Settings(database_url="postgresql://localhost/unused", supabase_url="https://supabase.test",
                        supabase_anon_key="test", api_key_hmac_secret="x"*32,
                        mcp_public_url=url, mcp_oauth_issuer=issuer,
                        mcp_oauth_jwks_url=f"{issuer}/jwks.json")
    events = []

    class Pool:
        async def close(self): pass
        async def fetchval(self, query, *args):
            return "owner" if args == (business_id, user_id) else None
        async def fetchrow(self, query, *args):
            if args == (grant_id, user_id, client_id, business_id):
                return {"scopes": [scope for scope in active_scopes], "agent_id": None}
            return None
        async def execute(self, query, *args): events.append(args[3])

    async def open_pool(_): return Pool()
    async def list_businesses(*_):
        return [dict(id=business_id, name="Fixture Market", category="produce", description=None,
                     location="Pune", contact_email="fixture@example.test", capabilities=["delivery"],
                     verification_status="pending", created_at=datetime.now(UTC))], 1

    monkeypatch.setattr(main, "open_pool", open_pool)
    monkeypatch.setattr(businesses, "list_businesses", list_businesses)
    app = main.create_app(settings)
    app.state.mcp_jwks_cache = (datetime.now(UTC)+timedelta(hours=1), {"test": jwk})
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started: break
        time.sleep(0.05)
    else:
        raise RuntimeError("MCP server failed to start")

    active_scopes = []
    def issue(scopes, *, audience=url, expires=3600, business=business_id,
              include_grant=True):
        active_scopes[:] = [scope for scope in scopes if ":" in scope and scope != "mcp:invoke"]
        now = datetime.now(UTC)
        claims = {"iss": issuer, "sub": str(user_id), "aud": audience,
                           "business_id": str(business), "scope": " ".join(scopes),
                           "iat": now, "exp": now+timedelta(seconds=expires)}
        if include_grant:
            claims.update(client_id=str(client_id), kav_grant_id=str(grant_id))
        return jwt.encode(claims, private_key, algorithm="RS256", headers={"kid": "test"})
    try:
        yield url, issue, events
    finally:
        server.should_exit = True
        thread.join(timeout=15)
        assert not thread.is_alive()


def test_official_mcp_client_and_scoped_tools(running_mcp):
    url, issue, events = running_mcp
    token = issue(["openid", "email", "mcp:invoke", "businesses:read"])

    async def run():
        async with streamablehttp_client(url+"/", headers={"Authorization": f"Bearer {token}"}) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                assert {tool.name for tool in (await session.list_tools()).tools} == EXPECTED_TOOLS
                result = await session.call_tool("discover_businesses", {})
                assert structured_result(result)["total"] == 1
                denied = await session.call_tool("list_rfqs", {})
                assert denied.isError
                assert "rfqs:read" in denied.content[0].text
    asyncio.run(run())
    assert "mcp.discover_businesses" in events


def test_oauth_metadata_challenges_audience_and_legacy_key_rejection(running_mcp):
    url, issue, _ = running_mcp
    base = url.rsplit("/mcp", 1)[0]
    with httpx.Client(timeout=5) as client:
        metadata = client.get(base+"/.well-known/oauth-protected-resource/mcp")
        assert metadata.status_code == 200
        assert metadata.json()["resource"] == url
        for token, expected in (("kav_legacy", 401),
                                (issue(["mcp:invoke"], include_grant=False), 401),
                                (issue(["mcp:invoke"], audience="https://elsewhere.test"), 401),
                                (issue(["mcp:invoke"], expires=-120), 401),
                                (issue(["businesses:read"]), 403),
                                (issue(["mcp:invoke"], business=uuid4()), 401)):
            response = client.post(url+"/", headers={"Authorization": f"Bearer {token}"},
                                   json={"jsonrpc": "2.0", "id": 1, "method": "initialize",
                                         "params": {"protocolVersion": "2025-06-18",
                                                    "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}})
            assert response.status_code == expected
            assert "oauth-protected-resource/mcp" in response.headers["WWW-Authenticate"]


def test_transactional_mcp_tool_passes_tenant_and_idempotency(running_mcp, monkeypatch):
    url, issue, _ = running_mcp
    created = []

    async def create(_db, context, body, key):
        created.append((context.business_id, body.title, key))
        return {"id": str(uuid4()), "title": body.title, "status": "draft"}

    monkeypatch.setattr(rfqs, "create", create)
    token = issue(["mcp:invoke", "rfqs:write"])
    payload = {"body": {"title": "50 kg onions", "category": "produce", "budget_limit": "2000",
                        "currency": "INR", "delivery_by": (datetime.now(UTC)+timedelta(days=2)).isoformat(),
                        "delivery_location": "Pune", "items": [{"name": "Onions", "quantity": "50", "unit": "kg"}]},
               "idempotency_key": "mcp-onions-1"}

    async def run():
        async with streamablehttp_client(url+"/", headers={"Authorization": f"Bearer {token}"}) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                result = await session.call_tool("create_rfq", payload)
                assert not result.isError, result.content
                assert json.loads(result.content[0].text)["status"] == "draft"
                denied = await session.call_tool("request_po_approval", {
                    "quotation_id": str(uuid4()), "idempotency_key": "approval-no-scope"})
                assert denied.isError
                assert "approvals:request" in denied.content[0].text
    asyncio.run(run())
    assert len(created) == 1 and created[0][1:] == ("50 kg onions", "mcp-onions-1")
