from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response

from app.core.database import Database
from app.core.errors import ApiError, ErrorResponse
from app.modules.identity import repository
from app.modules.identity.auth import UserSession, require_business, require_user_session
from app.modules.identity.keys import generate_key, hash_key
from app.modules.identity.schemas import ApiKeyCreated, ApiKeyMetadata, CreateApiKey

router = APIRouter(
    prefix="/businesses/{business_id}/api-keys",
    tags=["identity"],
    responses={status: {"model": ErrorResponse} for status in (400, 401, 403, 422, 503)},
)
Session = Annotated[UserSession, Depends(require_user_session)]


@router.post("", status_code=201)
async def create_key(
    business_id: UUID, body: CreateApiKey, session: Session, db: Database,
    request: Request, response: Response,
) -> ApiKeyCreated:
    require_business(business_id, session.business_id)
    expires_at = None
    if body.expires_in_days is not None:
        expires_at = datetime.now(UTC) + timedelta(days=body.expires_in_days)
    secret = request.app.state.settings.api_key_hmac_secret.get_secret_value()
    for _ in range(3):
        prefix, plaintext = generate_key()
        row = await repository.insert_key(
            db, session.business_id, session.user_id, body.name, prefix,
            hash_key(plaintext, secret), body.scopes, expires_at,
        )
        if row is not None:
            response.headers["Cache-Control"] = "no-store"
            return ApiKeyCreated(**dict(row), plaintext_key=plaintext)
    raise ApiError(503, "KEY_CREATION_FAILED", "API key creation is temporarily unavailable.")


@router.get("")
async def list_keys(business_id: UUID, session: Session, db: Database) -> list[ApiKeyMetadata]:
    require_business(business_id, session.business_id)
    return [ApiKeyMetadata(**dict(row)) for row in await repository.list_keys(db, session.business_id, session.user_id)]


@router.post("/{key_id}/revoke", status_code=204, responses={404: {"model": ErrorResponse}})
async def revoke_key(business_id: UUID, key_id: UUID, session: Session, db: Database) -> Response:
    require_business(business_id, session.business_id)
    await repository.revoke_key(db, session.business_id, session.user_id, key_id)
    return Response(status_code=204)
