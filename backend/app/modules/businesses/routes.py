from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.businesses import repository
from app.modules.businesses.schemas import BusinessCreate, BusinessList, BusinessProfile, BusinessUpdate
from app.modules.identity.auth import Bearer, BusinessContext, require_business, require_scopes, require_verified_user, verify_user
from app.modules.identity.schemas import Scope

router = APIRouter(prefix="/businesses", tags=["businesses"])
me_router = APIRouter(prefix="/me", tags=["identity"])
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.BUSINESSES_READ))]
Write = Annotated[BusinessContext, Depends(require_scopes(Scope.BUSINESSES_WRITE))]


@me_router.get("/businesses")
async def my_businesses(db: Database, user_id: Annotated[UUID, Depends(require_verified_user)]) -> BusinessList:
    rows = await repository.list_for_user(db, user_id)
    items = [BusinessProfile(**dict(row)) for row in rows]
    return BusinessList(items=items, total=len(items))


@router.post("", status_code=201)
async def create_business(body: BusinessCreate, request: Request, bearer: Bearer, db: Database) -> BusinessProfile:
    if bearer is None or bearer.credentials.startswith("kav_"):
        raise ApiError(401, "INVALID_CREDENTIALS", "A dashboard session is required.")
    user_id = await verify_user(request, bearer.credentials)
    return BusinessProfile(**dict(await repository.create(db, user_id, body.model_dump())))


@router.get("")
async def list_businesses(db: Database, identity: Read, q: str | None = Query(default=None, max_length=200),
                          category: str | None = Query(default=None, max_length=500),
                          location: str | None = Query(default=None, max_length=500),
                          capability: str | None = Query(default=None, max_length=500),
                          limit: int = Query(default=20, ge=1, le=100), offset: int = Query(default=0, ge=0)) -> BusinessList:
    rows, total = await repository.list_businesses(db, q, category, location, capability, limit, offset)
    return BusinessList(items=[BusinessProfile(**dict(row)) for row in rows], total=total)


@router.get("/{business_id}")
async def get_business(business_id: UUID, db: Database, identity: Read) -> BusinessProfile:
    return BusinessProfile(**dict(await repository.get(db, business_id)))


@router.patch("/{business_id}")
async def update_business(business_id: UUID, body: BusinessUpdate, db: Database, identity: Write) -> BusinessProfile:
    require_business(business_id, identity.business_id)
    changes = body.model_dump(exclude_unset=True)
    if any(value is None for key, value in changes.items() if key != "description"):
        raise ApiError(422, "VALIDATION_ERROR", "Required business fields cannot be null.")
    return BusinessProfile(**dict(await repository.update(db, identity, business_id, changes)))
