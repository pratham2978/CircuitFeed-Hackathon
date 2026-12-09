"""OAuth resource-server verification for remote MCP access."""
from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
import jwt
from fastapi import Request

from app.core.errors import ApiError
from app.modules.identity.auth import BusinessContext
from app.modules.identity.permissions import scopes_for_role
from app.modules.identity.schemas import Scope
from app.modules.mcp_gateway.permissions import AGENT_TOOL_SCOPES

ALGORITHMS = ["RS256", "ES256", "EdDSA"]


def challenge(request: Request, *, invalid: bool = False, insufficient: bool = False) -> str:
    metadata = request.app.state.settings.mcp_metadata_url
    parts = [f'Bearer resource_metadata="{metadata}"'] if metadata else ["Bearer"]
    if invalid:
        parts.append('error="invalid_token"')
    if insufficient:
        parts.append('error="insufficient_scope"')
    return ", ".join(parts)


async def _jwk(request: Request, kid: str):
    state = request.app.state
    now = datetime.now(UTC)
    cache = getattr(state, "mcp_jwks_cache", None)
    if cache is None or cache[0] < now or kid not in cache[1]:
        settings = state.settings
        async with httpx.AsyncClient(timeout=5) as client:
            response = await client.get(str(settings.mcp_oauth_jwks_url))
            response.raise_for_status()
            data = response.json()
        keys = {item["kid"]: item for item in data["keys"] if "kid" in item}
        state.mcp_jwks_cache = (now + timedelta(minutes=5), keys)
    return state.mcp_jwks_cache[1].get(kid)


async def authenticate(request: Request) -> BusinessContext:
    settings = request.app.state.settings
    if not settings.mcp_oauth_issuer or not settings.mcp_resource:
        raise ApiError(503, "MCP_OAUTH_UNCONFIGURED", "MCP OAuth is not configured.")
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token or token.startswith("kav_"):
        raise ApiError(401, "INVALID_CREDENTIALS", "An OAuth access token is required.")
    try:
        unverified = jwt.get_unverified_header(token)
        if unverified.get("alg") not in ALGORITHMS or not isinstance(unverified.get("kid"), str):
            raise ValueError("Unsupported signing key")
        jwk = await _jwk(request, unverified["kid"])
        if (jwk is None or jwk.get("alg", unverified["alg"]) != unverified["alg"]
                or jwk.get("use", "sig") != "sig"
                or ("key_ops" in jwk and "verify" not in jwk["key_ops"])):
            raise ValueError("Signing key unavailable")
        key = jwt.PyJWK.from_dict(jwk, algorithm=unverified["alg"])
        claims = jwt.decode(
            token, key.key, algorithms=ALGORITHMS,
            issuer=str(settings.mcp_oauth_issuer).rstrip("/"), audience=settings.mcp_resource,
            options={"require": ["iss", "aud", "exp", "iat", "sub", "client_id",
                                 "business_id", "scope", "kav_grant_id"]}, leeway=0,
        )
        if claims["aud"] != settings.mcp_resource:
            raise ValueError("MCP token must have the sole canonical resource audience")
        business_id = UUID(claims["business_id"])
        subject = UUID(claims["sub"])
        grant_id = UUID(claims["kav_grant_id"])
        client_id = UUID(claims["client_id"])
        scope_claim = claims.get("scope", "")
        if not isinstance(scope_claim, str):
            raise ValueError("Invalid scopes")
        oauth_scopes = {"openid", "email", "profile", "phone", "offline_access"}
        tokens = scope_claim.split()
        if any(item not in Scope._value2member_map_ and item not in oauth_scopes
               for item in tokens):
            raise ValueError("Unknown OAuth scope")
        scopes = frozenset(Scope(item) for item in tokens if item in Scope._value2member_map_)
        agent_id = UUID(claims["agent_id"]) if claims.get("agent_id") else None
    except (jwt.InvalidTokenError, KeyError, ValueError, TypeError, AttributeError) as exc:
        raise ApiError(401, "INVALID_CREDENTIALS", "Invalid OAuth access token.") from exc
    if Scope.MCP_INVOKE not in scopes:
        raise ApiError(403, "INSUFFICIENT_SCOPE", "MCP invocation scope is required.")
    grant = await request.app.state.db.fetchrow(
        "SELECT g.scopes,g.agent_id FROM public.mcp_oauth_grants g "
        "JOIN public.mcp_oauth_clients allowed ON allowed.oauth_client_id=g.oauth_client_id "
        "AND allowed.revoked_at IS NULL "
        "JOIN auth.oauth_clients c ON c.id=g.oauth_client_id AND c.deleted_at IS NULL "
        "WHERE g.id=$1 AND g.user_id=$2 AND g.oauth_client_id=$3 AND g.business_id=$4 "
        "AND g.status='active' AND g.expires_at>now()",
        grant_id, subject, client_id, business_id)
    if grant is None or grant["agent_id"] != agent_id or scopes != (
            frozenset(Scope(value) for value in grant["scopes"]) | {Scope.MCP_INVOKE}):
        raise ApiError(401, "INVALID_CREDENTIALS", "OAuth business grant is unavailable.")
    role = await request.app.state.db.fetchval(
        "SELECT role FROM public.business_memberships WHERE business_id=$1 "
        "AND user_id=$2 AND status='active'", business_id, subject)
    if role is None:
        raise ApiError(403, "BUSINESS_ACCESS_DENIED", "Business membership is inactive.")
    if not scopes.issubset(scopes_for_role(role) | {Scope.MCP_INVOKE}):
        raise ApiError(403, "INSUFFICIENT_SCOPE", "Business role no longer authorizes this grant.")
    if agent_id:
        row = await request.app.state.db.fetchrow(
            "SELECT role FROM public.agents WHERE id=$1 AND business_id=$2 "
            "AND hosting_mode='external_mcp' AND status='active'", agent_id, business_id)
        if row is None:
            raise ApiError(403, "AGENT_ACCESS_DENIED", "External agent is inactive or unavailable.")
        if not (scopes - {Scope.MCP_INVOKE}).issubset(AGENT_TOOL_SCOPES.get(row["role"], frozenset())):
            raise ApiError(403, "AGENT_SCOPE_DENIED", "Agent role cannot use these tools.")
    return BusinessContext(business_id, scopes, user_id=subject, agent_id=agent_id)
