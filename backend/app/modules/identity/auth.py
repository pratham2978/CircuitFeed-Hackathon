from dataclasses import dataclass
from hmac import compare_digest
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import Depends, Header, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.identity import repository
from app.modules.identity.keys import KEY_PATTERN, hash_key
from app.modules.identity.permissions import scopes_for_role
from app.modules.identity.schemas import Scope

Bearer = Annotated[HTTPAuthorizationCredentials | None, Security(HTTPBearer(auto_error=False))]
BusinessHeader = Annotated[str | None, Header(alias="X-Business-Id")]


@dataclass(frozen=True)
class UserSession:
    user_id: UUID
    business_id: UUID


@dataclass(frozen=True)
class VerifiedUser:
    user_id: UUID
    email: str | None


@dataclass(frozen=True)
class BusinessContext:
    business_id: UUID
    scopes: frozenset[Scope]
    api_key_id: UUID | None = None
    user_id: UUID | None = None
    agent_id: UUID | None = None

    @property
    def actor_type(self) -> str:
        return "agent" if self.agent_id else "user" if self.user_id else "api_key"

    @property
    def actor_id(self) -> UUID | None:
        return self.agent_id or self.user_id or self.api_key_id


def invalid_credentials() -> ApiError:
    return ApiError(401, "INVALID_CREDENTIALS", "Valid bearer credentials are required.")


def business_header_id(value: str | None) -> UUID:
    if value is not None:
        try:
            return UUID(value)
        except ValueError:
            pass
    raise ApiError(400, "INVALID_BUSINESS_HEADER", "X-Business-Id must contain a business UUID.")


def require_business(requested: UUID, authenticated: UUID) -> None:
    if requested != authenticated:
        raise ApiError(403, "BUSINESS_ACCESS_DENIED", "Access to this business is denied.")


async def verify_user_profile(request: Request, token: str) -> VerifiedUser:
    try:
        response = await request.app.state.auth_client.get(
            "/auth/v1/user",
            headers={
                "apikey": request.app.state.settings.supabase_anon_key.get_secret_value(),
                "Authorization": f"Bearer {token}",
            },
        )
        if response.status_code in (400, 401, 403, 404):
            raise invalid_credentials()
        response.raise_for_status()
        user = response.json()
        user_id = UUID(user["id"])
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        raise ApiError(503, "AUTH_UNAVAILABLE", "The authentication service is unavailable.") from exc
    if user.get("role") != "authenticated" or user.get("is_anonymous", False):
        raise invalid_credentials()
    email = user.get("email")
    return VerifiedUser(user_id, email.strip().lower() if isinstance(email, str) and email.strip() else None)


async def verify_user(request: Request, token: str) -> UUID:
    return (await verify_user_profile(request, token)).user_id


async def require_verified_user(request: Request, bearer: Bearer) -> UUID:
    """Verify a dashboard JWT without requiring a selected business."""
    if bearer is None or bearer.credentials.startswith("kav_"):
        raise invalid_credentials()
    return await verify_user(request, bearer.credentials)


async def require_user_session(
    request: Request, bearer: Bearer, business_header: BusinessHeader = None,
) -> UserSession:
    if bearer is None or bearer.credentials.startswith("kav_"):
        raise invalid_credentials()
    business_id = business_header_id(business_header)
    return UserSession(await verify_user(request, bearer.credentials), business_id)


async def authenticate_business(
    request: Request, db: Database, bearer: Bearer, business_header: BusinessHeader = None,
) -> BusinessContext:
    if bearer is None:
        raise invalid_credentials()
    token = bearer.credentials
    if not token.startswith("kav_"):
        session = await require_user_session(request, bearer, business_header)
        role = await repository.require_membership(db, session.business_id, session.user_id)
        return BusinessContext(session.business_id, scopes_for_role(role), user_id=session.user_id)

    match = KEY_PATTERN.fullmatch(token)
    if match is None:
        raise invalid_credentials()
    row = await repository.find_active_key(db, match[1])
    digest = hash_key(token, request.app.state.settings.api_key_hmac_secret.get_secret_value())
    if row is None or not compare_digest(row["key_hash"], digest):
        raise invalid_credentials()
    if business_header is not None:
        require_business(business_header_id(business_header), row["business_id"])
    scopes = await repository.use_active_key(db, row["business_id"], row["id"])
    if scopes is None:
        raise invalid_credentials()
    return BusinessContext(row["business_id"], frozenset(Scope(scope) for scope in scopes), api_key_id=row["id"])


def require_scopes(*required: Scope):
    async def check(context: Annotated[BusinessContext, Depends(authenticate_business)]) -> BusinessContext:
        if not context.scopes.issuperset(required):
            raise ApiError(403, "INSUFFICIENT_SCOPE", "The required permission scopes are missing.")
        return context

    return check
