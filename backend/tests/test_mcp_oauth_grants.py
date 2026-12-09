"""JWT, live grant, and business authority checks for the MCP resource."""
import asyncio
from datetime import UTC, datetime, timedelta
import json
from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm
from starlette.requests import Request

from app.core.errors import ApiError
from app.modules.identity.oauth_grants import GrantCreate, _check_authority
from app.modules.identity.schemas import Scope
from app.modules.mcp_gateway import oauth


def test_grant_input_rejects_non_tool_and_decision_scopes():
    for scope in ("approvals:decide", "mcp:invoke", "businesses:write"):
        with pytest.raises(ValueError):
            GrantCreate(oauth_client_id=uuid4(), scopes=[scope])


def test_grant_authority_rejects_unselected_business_and_excess_scope():
    selected, user, other_business = uuid4(), uuid4(), uuid4()

    class Connection:
        async def fetchval(self, query, *args, **kwargs):
            if "business_memberships" in query:
                return "viewer" if args == (selected, user) else None
            raise AssertionError(query)

    with pytest.raises(ApiError) as error:
        asyncio.run(_check_authority(Connection(), other_business, user,
                                     {Scope.RFQS_READ}, None))
    assert error.value.status == 403
    with pytest.raises(ApiError) as error:
        asyncio.run(_check_authority(Connection(), selected, user,
                                     {Scope.RFQS_WRITE}, None))
    assert error.value.status == 403


def test_external_agent_role_cannot_receive_buyer_write_scope():
    business, user, agent = uuid4(), uuid4(), uuid4()

    class Connection:
        async def fetchval(self, query, *args, **kwargs):
            if "business_memberships" in query:
                return "owner"
            if "public.agents" in query:
                return "supplier"
            raise AssertionError(query)

    with pytest.raises(ApiError) as error:
        asyncio.run(_check_authority(Connection(), business, user,
                                     {Scope.RFQS_WRITE}, agent))
    assert error.value.status == 403


def test_oauth_tokens_require_live_grant_and_role(monkeypatch):
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(RSAAlgorithm.to_jwk(private.public_key()))
    jwk.update(kid="current", alg="RS256")
    rotated = json.loads(RSAAlgorithm.to_jwk(other.public_key()))
    rotated.update(kid="rotated", alg="RS256")
    business, user, grant, client, agent = (uuid4() for _ in range(5))
    resource = "https://mcp.example.test/mcp"
    settings = SimpleNamespace(mcp_oauth_issuer="https://auth.example.test/auth/v1",
                               mcp_resource=resource, mcp_oauth_jwks_url="https://auth.example.test/jwks")
    state = {"grant": True, "role": "owner", "agent": True,
             "scopes": ["rfqs:write"], "agent_id": None}

    class Pool:
        async def fetchrow(self, query, *args):
            if "mcp_oauth_grants" in query:
                if state["grant"] and args == (grant, user, client, business):
                    return {"scopes": state["scopes"], "agent_id": state["agent_id"]}
                return None
            if "public.agents" in query:
                return {"role": "buyer"} if state["agent"] else None
            raise AssertionError(query)

        async def fetchval(self, query, *args):
            assert args == (business, user)
            return state["role"]

    class JWKSClient:
        async def __aenter__(self): return self
        async def __aexit__(self, *_): return None
        async def get(self, _url):
            return SimpleNamespace(raise_for_status=lambda: None,
                                   json=lambda: {"keys": [jwk, rotated]})

    monkeypatch.setattr(oauth.httpx, "AsyncClient", lambda **_kwargs: JWKSClient())
    app = SimpleNamespace(state=SimpleNamespace(settings=settings, db=Pool(),
                                                 mcp_jwks_cache=(datetime.now(UTC)+timedelta(hours=1),
                                                                 {"current": jwk})))

    def issue(*, key=private, kid="current", aud=resource, expires=3600,
              scopes="openid email rfqs:write mcp:invoke", agent_id=None, client_id=client,
              include_grant=True):
        now = datetime.now(UTC)
        claims = {"iss": settings.mcp_oauth_issuer, "sub": str(user), "aud": aud,
                  "iat": now, "exp": now+timedelta(seconds=expires),
                  "client_id": str(client_id), "business_id": str(business), "scope": scopes}
        if include_grant:
            claims["kav_grant_id"] = str(grant)
        if agent_id:
            claims["agent_id"] = str(agent_id)
        return jwt.encode(claims, key, algorithm="RS256", headers={"kid": kid})

    def check(token):
        request = Request({"type": "http", "method": "POST", "path": "/mcp/",
                           "headers": [(b"authorization", f"Bearer {token}".encode())], "app": app})
        return asyncio.run(oauth.authenticate(request))

    assert check(issue()).user_id == user
    assert check(issue(key=other, kid="rotated")).business_id == business
    assert "rotated" in app.state.mcp_jwks_cache[1]
    for token in (issue(aud="https://elsewhere.test/mcp"), issue(expires=-10),
                  issue(key=other, kid="current"), issue(include_grant=False)):
        with pytest.raises(ApiError) as error:
            check(token)
        assert error.value.status == 401

    state["grant"] = False
    with pytest.raises(ApiError) as error:
        check(issue())
    assert error.value.status == 401
    state["grant"] = True
    state["role"] = None
    with pytest.raises(ApiError) as error:
        check(issue())
    assert error.value.status == 403
    state["role"] = "viewer"
    with pytest.raises(ApiError) as error:
        check(issue())
    assert error.value.status == 403
    state["role"] = "owner"
    state["agent_id"] = agent
    state["agent"] = False
    with pytest.raises(ApiError) as error:
        check(issue(agent_id=agent))
    assert error.value.status == 403
    with pytest.raises(ApiError) as error:
        check(issue())  # Wrong agent binding.
    assert error.value.status == 401
