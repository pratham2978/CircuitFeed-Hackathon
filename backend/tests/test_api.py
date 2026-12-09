import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from app import main
from app.core.config import Settings
from app.core.errors import ApiError
from app.modules.identity import repository
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.keys import generate_key, hash_key
from app.modules.identity.schemas import Scope
from app.modules.businesses import repository as business_repository
from app.modules.agents import repository as agent_repository


@pytest.fixture
def context(monkeypatch):
    business, other, user, other_user = uuid4(), uuid4(), uuid4(), uuid4()
    keys, audits = {}, []
    secret = "test-only-secret-" * 3
    settings = Settings(
        database_url="postgresql://localhost/test",
        supabase_url="https://supabase.test",
        supabase_anon_key="test-public-key",
        api_key_hmac_secret=secret,
        cors_origins="http://localhost:3000, https://frontend.test",
    )
    app = main.create_app(settings)

    @app.get("/test/rfqs")
    async def scoped(identity: BusinessContext = Depends(require_scopes(Scope.RFQS_READ))):
        return {"business_id": identity.business_id, "api_key_id": identity.api_key_id}

    class TestPool:
        online = True

        def acquire(self, *, timeout):
            return self

        async def __aenter__(self):
            if not self.online:
                raise ConnectionError("private connection details")
            return self

        async def __aexit__(self, *args):
            return None

        async def fetchval(self, statement):
            assert statement == "SELECT 1"
            return 1

        async def close(self):
            pass

    pool = TestPool()

    async def open_pool(_):
        return pool

    def auth_response(request):
        assert request.url.path == "/auth/v1/user"
        assert request.headers["apikey"] == "test-public-key"
        token = request.headers["Authorization"]
        if token == "Bearer outage":
            return httpx.Response(503)
        if token not in ("Bearer session", "Bearer anonymous", "Bearer other-session"):
            return httpx.Response(401)
        return httpx.Response(200, json={"id": str(other_user if token == "Bearer other-session" else user),
                                         "role": "authenticated", "is_anonymous": token.endswith("anonymous")})

    create_client = httpx.AsyncClient

    def auth_client(**kwargs):
        return create_client(**kwargs, transport=httpx.MockTransport(auth_response))

    async def membership(db, tenant, member):
        if (tenant, member) != (business, user):
            raise ApiError(403, "BUSINESS_ACCESS_DENIED", "Access to this business is denied.")
        return "owner"

    async def insert(db, tenant, member, name, prefix, digest, scopes, expires_at):
        await membership(db, tenant, member)
        public = dict(id=uuid4(), name=name, prefix=prefix, scopes=scopes, expires_at=expires_at)
        keys[prefix] = dict(**public, business_id=tenant, key_hash=digest, revoked_at=None, last_used_at=None)
        audits.append("api_key.created")
        return public

    async def listing(db, tenant, member):
        await membership(db, tenant, member)
        return [row for row in keys.values() if row["business_id"] == tenant]

    async def revocation(db, tenant, member, key_id):
        await membership(db, tenant, member)
        for row in keys.values():
            if (tenant, key_id) == (row["business_id"], row["id"]):
                if row["revoked_at"] is None:
                    row["revoked_at"] = datetime.now(UTC)
                    audits.append("api_key.revoked")
                return
        raise ApiError(404, "API_KEY_NOT_FOUND", "API key was not found.")

    async def find(db, prefix):
        row = keys.get(prefix)
        if row is None or row["revoked_at"] is not None:
            return None
        if row["expires_at"] is not None and row["expires_at"] <= datetime.now(UTC):
            return None
        return row

    async def use(db, tenant, key_id):
        for prefix, row in keys.items():
            if (tenant, key_id) == (row["business_id"], row["id"]) and await find(db, prefix):
                row["last_used_at"] = datetime.now(UTC)
                return row["scopes"]
        return None

    monkeypatch.setattr(main, "open_pool", open_pool)
    monkeypatch.setattr(main.httpx, "AsyncClient", auth_client)
    monkeypatch.setattr(repository, "require_membership", membership)
    monkeypatch.setattr(repository, "insert_key", insert)
    monkeypatch.setattr(repository, "list_keys", listing)
    monkeypatch.setattr(repository, "revoke_key", revocation)
    monkeypatch.setattr(repository, "find_active_key", find)
    monkeypatch.setattr(repository, "use_active_key", use)

    with TestClient(app, base_url="http://localhost:8000") as client:
        yield client, business, other, keys, audits, pool, secret


def bearer(token, business=None):
    headers = {"Authorization": f"Bearer {token}"}
    if business is not None:
        headers["X-Business-Id"] = str(business)
    return headers


def path(business):
    return f"/api/v1/businesses/{business}/api-keys"


def issue(client, business, scopes=None):
    response = client.post(path(business), headers=bearer("session", business), json={
        "name": " Buyer agent ", "scopes": scopes or ["rfqs:read"], "expires_in_days": 30,
    })
    assert response.status_code == 201, response.text
    assert response.headers["Cache-Control"] == "no-store"
    return response.json()


def test_health_errors_and_cors(context):
    client, _, _, _, _, pool, _ = context
    assert client.get("/api/v1/health").json() == {"status": "ok", "version": "0.1.0"}
    headers = {"Origin": "https://frontend.test", "Access-Control-Request-Method": "POST",
               "Access-Control-Request-Headers": "authorization,x-business-id,content-type"}
    assert client.options("/api/v1/health", headers=headers).headers["Access-Control-Allow-Origin"] == headers["Origin"]
    headers["Origin"] = "https://other.test"
    assert "access-control-allow-origin" not in client.options("/api/v1/health", headers=headers).headers
    assert client.get("/unknown").json()["error"]["code"] == "HTTP_404"
    pool.online = False
    failure = client.get("/api/v1/health")
    assert failure.status_code == 503
    assert failure.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "private connection details" not in failure.text


def test_key_lifecycle(context):
    client, business, _, keys, audits, _, secret = context
    issued = issue(client, business)
    token = issued["plaintext_key"]
    row = keys[issued["prefix"]]
    assert issued["name"] == "Buyer agent"
    assert datetime.fromisoformat(issued["expires_at"]) > datetime.now(UTC) + timedelta(days=29)
    assert row["key_hash"] == hash_key(token, secret)
    assert token not in repr(keys)
    assert client.get("/test/rfqs", headers=bearer(token)).json() == {
        "business_id": str(business), "api_key_id": issued["id"],
    }
    listed = client.get(path(business), headers=bearer("session", business)).json()[0]
    assert listed["last_used_at"]
    assert set(listed) == {"id", "name", "prefix", "scopes", "expires_at", "revoked_at", "last_used_at"}
    revoke = path(business) + f"/{issued['id']}/revoke"
    for _ in range(2):
        assert client.post(revoke, headers=bearer("session", business)).status_code == 204
    assert audits == ["api_key.created", "api_key.revoked"]
    assert client.get("/test/rfqs", headers=bearer(token)).status_code == 401


def test_isolation_and_user_session_only(context):
    client, business, other, _, _, _, _ = context
    issued = issue(client, business)
    token = issued["plaintext_key"]
    assert client.get(path(business), headers=bearer(token, business)).status_code == 401
    assert client.get(path(other), headers=bearer("session", business)).status_code == 403
    assert client.get(path(other), headers=bearer("session", other)).status_code == 403
    assert client.post(path(other) + f"/{issued['id']}/revoke", headers=bearer("session", other)).status_code == 403
    assert client.post(path(business) + f"/{uuid4()}/revoke", headers=bearer("session", business)).status_code == 404
    assert client.get("/test/rfqs", headers=bearer(token, other)).status_code == 403
    assert client.get(path(business), headers=bearer("anonymous", business)).status_code == 401
    assert client.get(path(business), headers=bearer("outage", business)).status_code == 503
    assert client.get(path(business), headers=bearer("invalid", business)).headers["WWW-Authenticate"] == "Bearer"
    assert client.get(path(business), headers=bearer("session")).status_code == 400


def test_expiration_tampering_and_scopes(context):
    client, business, _, keys, _, _, _ = context
    issued = issue(client, business, ["mcp:invoke"])
    token = issued["plaintext_key"]
    assert client.get("/test/rfqs", headers=bearer(token)).json()["error"]["code"] == "INSUFFICIENT_SCOPE"
    forged = token[:-1] + ("B" if token[-1] == "A" else "A")
    assert client.get("/test/rfqs", headers=bearer(forged)).status_code == 401
    keys[issued["prefix"]]["expires_at"] = datetime.now(UTC) - timedelta(seconds=1)
    assert client.get("/test/rfqs", headers=bearer(token)).status_code == 401


@pytest.mark.parametrize("body", [
    {"name": "agent", "scopes": ["unknown-scope"]},
    {"name": "agent", "scopes": ["rfqs:read", "rfqs:read"]},
    {"name": "agent", "scopes": ["rfqs:read"], "expires_in_days": 0},
    {"name": "agent", "scopes": ["rfqs:read"], "plaintext_key": "hidden-input"},
])
def test_invalid_key_requests(context, body):
    client, business, _, _, _, _, _ = context
    response = client.post(path(business), headers=bearer("session", business), json=body)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert "hidden-input" not in response.text


def test_key_generation_and_hmac_vector():
    assert hash_key("The quick brown fox jumps over the lazy dog", "key").hex() == (
        "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
    )
    prefix, token = generate_key()
    assert token.startswith(f"kav_{prefix}_")
    assert len(prefix) == 24 and len(token) == 72
    assert generate_key() != (prefix, token)


def test_business_registration_discovery_and_isolation(context, monkeypatch):
    client, business, other, _, _, _, _ = context
    now = datetime.now(UTC)
    profile = dict(id=business, name="Market", category="produce", description=None,
                   location="Pune", contact_email="market@example.test", capabilities=["delivery"],
                   verification_status="pending", created_at=now)
    created_for = []

    async def create(db, user_id, data):
        created_for.append(user_id)
        return {**profile, **data}

    async def get(db, business_id):
        if business_id != business:
            raise ApiError(404, "BUSINESS_NOT_FOUND", "Business was not found.")
        return profile

    async def listing(db, q, category, location, capability, limit, offset):
        assert (category, location, capability) == ("produce", "Pune", "delivery")
        return [profile], 1

    async def update(db, identity, business_id, changes):
        profile.update(changes)
        return profile

    monkeypatch.setattr(business_repository, "create", create)
    monkeypatch.setattr(business_repository, "get", get)
    monkeypatch.setattr(business_repository, "list_businesses", listing)
    monkeypatch.setattr(business_repository, "update", update)
    body = {"name": "Market", "category": "produce", "location": "Pune",
            "contact_email": "market@example.test", "capabilities": ["delivery"]}
    assert client.post("/api/v1/businesses", headers=bearer("invalid"), json=body).status_code == 401
    assert client.post("/api/v1/businesses", headers=bearer("session"), json=body).status_code == 201
    assert len(created_for) == 1
    key = issue(client, business, ["businesses:read", "businesses:write"])["plaintext_key"]
    response = client.get("/api/v1/businesses?category=produce&location=Pune&capability=delivery", headers=bearer(key))
    assert response.json()["total"] == 1
    assert client.get(f"/api/v1/businesses/{business}", headers=bearer(key)).json()["name"] == "Market"
    assert client.patch(f"/api/v1/businesses/{other}", headers=bearer(key), json={"name": "Bad"}).status_code == 403
    assert client.patch(f"/api/v1/businesses/{business}", headers=bearer(key), json={"name": "Updated"}).json()["name"] == "Updated"


def test_my_businesses_requires_verified_dashboard_jwt(context, monkeypatch):
    client, business, _, _, _, _, _ = context

    async def listing(db, user_id):
        raise AssertionError("Unauthenticated requests must not query memberships")

    monkeypatch.setattr(business_repository, "list_for_user", listing)
    path = "/api/v1/me/businesses"
    assert client.get(path).status_code == 401
    assert client.get(path, headers=bearer("invalid")).status_code == 401
    assert client.get(path, headers=bearer("anonymous")).status_code == 401
    assert client.get(path, headers=bearer("outage")).status_code == 503
    key = issue(client, business, ["businesses:read"])["plaintext_key"]
    assert client.get(path, headers=bearer(key)).status_code == 401


def test_viewer_session_cannot_update_business_or_agents(context, monkeypatch):
    client, business, _, _, _, _, _ = context

    async def viewer_membership(db, tenant, user):
        assert tenant == business
        return "viewer"

    monkeypatch.setattr(repository, "require_membership", viewer_membership)
    headers = bearer("session", business)
    assert client.patch(f"/api/v1/businesses/{business}", headers=headers,
                        json={"name": "Forbidden"}).status_code == 403
    assert client.post("/api/v1/agents", headers=headers, json={
        "name": "Forbidden", "role": "buyer", "hosting_mode": "hosted",
    }).status_code == 403


def test_procurement_scopes_and_human_approval_gate(context, monkeypatch):
    from app.modules.procurement import rfqs as rfq_service

    client, business, _, _, _, _, _ = context
    seen = []

    async def list_rfqs(db, tenant, direction, limit, offset):
        seen.append(tenant)
        return [], 0

    monkeypatch.setattr(rfq_service, "list_rfqs", list_rfqs)
    read_key = issue(client, business, ["rfqs:read"])["plaintext_key"]
    assert client.get("/api/v1/rfqs", headers=bearer(read_key)).json() == {"items": [], "total": 0}
    assert seen == [business]
    assert client.post("/api/v1/rfqs", headers=bearer(read_key), json={}).status_code == 403
    approval_key = issue(client, business, ["approvals:decide"])["plaintext_key"]
    assert client.post(f"/api/v1/approvals/{uuid4()}/approve", headers=bearer(approval_key),
                       json={"comment": "No human"}).status_code == 403


def test_my_businesses_zero_one_many_and_user_isolation(context, monkeypatch):
    client, business, other, _, _, _, _ = context
    now = datetime.now(UTC)

    def profile(id, name):
        return dict(id=id, name=name, category="restaurant", description="Restaurant description",
                    location="Pune, Maharashtra", contact_email="owner@example.com",
                    capabilities=["food service"], verification_status="pending", created_at=now)

    own = [profile(business, "Example Restaurant"), profile(uuid4(), "Second Restaurant")]
    foreign = profile(other, "Other User's Business")
    members = {}
    seen = []

    async def listing(db, user_id):
        seen.append(user_id)
        return members.get(user_id, [])

    monkeypatch.setattr(business_repository, "list_for_user", listing)
    path = "/api/v1/me/businesses"
    empty = client.get(path, headers=bearer("session"))
    assert empty.status_code == 200 and empty.json() == {"items": [], "total": 0}
    own_user = seen[-1]
    members[own_user] = own[:1]
    one = client.get(path, headers=bearer("session"))
    assert one.json()["total"] == 1
    assert set(one.json()["items"][0]) == {"id", "name", "category", "description", "location",
                                           "contact_email", "capabilities", "verification_status", "created_at"}
    members[own_user] = own
    many = client.get(path, headers=bearer("session"))
    assert many.json()["total"] == 2
    assert {item["id"] for item in many.json()["items"]} == {str(p["id"]) for p in own}
    other_empty = client.get(path, headers=bearer("other-session"))
    assert other_empty.json() == {"items": [], "total": 0}
    other_user = seen[-1]
    assert other_user != own_user
    members[other_user] = [foreign]
    other_result = client.get(path, headers=bearer("other-session"))
    assert [item["id"] for item in other_result.json()["items"]] == [str(other)]
    forged = client.get(path + f"?user_id={other_user}", headers=bearer("session", other))
    assert forged.status_code == 200
    assert {item["id"] for item in forged.json()["items"]} == {str(p["id"]) for p in own}
    assert seen[-1] == own_user


def test_business_creation_uses_same_verified_user_as_membership_discovery(context, monkeypatch):
    client, _, _, _, _, _, _ = context
    observed = []

    async def listing(db, user_id):
        observed.append(("listed", user_id))
        return []

    async def create(db, user_id, data):
        observed.append(("created", user_id))
        return dict(id=uuid4(), verification_status="pending", created_at=datetime.now(UTC), **data)

    monkeypatch.setattr(business_repository, "list_for_user", listing)
    monkeypatch.setattr(business_repository, "create", create)
    body = {"name": "New Restaurant", "category": "restaurant", "location": "Pune",
            "contact_email": "owner@example.com"}
    assert client.get("/api/v1/me/businesses", headers=bearer("session")).status_code == 200
    assert client.post("/api/v1/businesses", headers=bearer("session"), json=body).status_code == 201
    assert observed[0][1] == observed[1][1]


def test_agent_registration_discovery_capabilities_and_isolation(context, monkeypatch):
    client, business, other, _, _, _, _ = context
    agent_id = uuid4()
    profile = dict(id=agent_id, business_id=business, name="Buyer", role="buyer", hosting_mode="hosted",
                   description=None, categories=["produce"], capabilities=["negotiation"], endpoint_url=None,
                   status="active", created_at=datetime.now(UTC))

    async def create(db, identity, data):
        assert identity.business_id == business
        return {**profile, **data}

    async def get(db, target):
        return profile

    async def listing(db, target, role, category, capability, status, q, limit, offset):
        assert capability == "negotiation"
        return [profile], 1

    async def update(db, identity, target, changes):
        if identity.business_id != business:
            raise ApiError(404, "AGENT_NOT_FOUND", "Agent was not found.")
        profile.update(changes)
        return profile

    monkeypatch.setattr(agent_repository, "create", create)
    monkeypatch.setattr(agent_repository, "get", get)
    monkeypatch.setattr(agent_repository, "list_agents", listing)
    monkeypatch.setattr(agent_repository, "update", update)
    key = issue(client, business, ["agents:read", "agents:write"])["plaintext_key"]
    body = {"name": "Buyer", "role": "buyer", "hosting_mode": "hosted",
            "categories": ["produce"], "capabilities": ["negotiation"]}
    assert client.post("/api/v1/agents", headers=bearer(key), json=body).status_code == 201
    assert client.get("/api/v1/agents?capability=negotiation", headers=bearer(key)).json()["total"] == 1
    assert client.get(f"/api/v1/agents/{agent_id}", headers=bearer(key)).json()["capabilities"] == ["negotiation"]
    assert client.patch(f"/api/v1/agents/{agent_id}", headers=bearer(key, other), json={"status": "inactive"}).status_code == 403
    assert client.patch(f"/api/v1/agents/{agent_id}", headers=bearer(key), json={"capabilities": ["sourcing"]}).json()["capabilities"] == ["sourcing"]


def test_mcp_authentication_and_tool_execution(context, monkeypatch):
    client, business, *_ = context
    payload = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}}
    headers = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    # Remote MCP is closed until a trusted OAuth issuer and resource are configured.
    assert client.post("/mcp/", headers=headers, json=payload).status_code == 503
    dashboard_key = issue(client, business, ["mcp:invoke"])["plaintext_key"]
    assert client.post("/mcp/", headers={**headers, **bearer(dashboard_key)}, json=payload).status_code == 503
