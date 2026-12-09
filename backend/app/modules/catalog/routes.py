from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.catalog import repository
from app.modules.catalog.schemas import CatalogCreate, CatalogItem, CatalogList, CatalogUpdate
from app.modules.identity.auth import BusinessContext, require_business, require_scopes
from app.modules.identity.schemas import Scope

router = APIRouter(prefix="/businesses/{business_id}/catalog", tags=["catalog"])
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.CATALOG_READ))]
Write = Annotated[BusinessContext, Depends(require_scopes(Scope.CATALOG_WRITE))]


@router.get("")
async def list_catalog(business_id: UUID, identity: Read, db: Database,
                       category: str | None = Query(default=None, max_length=200),
                       limit: int = Query(default=20, ge=1, le=100),
                       offset: int = Query(default=0, ge=0)) -> CatalogList:
    rows, total = await repository.list_items(
        db, business_id, business_id == identity.business_id, category, limit, offset,
    )
    return CatalogList(items=[CatalogItem(**dict(row)) for row in rows], total=total)


@router.post("", status_code=201)
async def create_catalog_item(business_id: UUID, body: CatalogCreate, identity: Write,
                              db: Database) -> CatalogItem:
    require_business(business_id, identity.business_id)
    row = await repository.create(db, business_id, body.model_dump())
    return CatalogItem(**dict(row))


@router.patch("/{item_id}")
async def update_catalog_item(business_id: UUID, item_id: UUID, body: CatalogUpdate,
                              identity: Write, db: Database) -> CatalogItem:
    require_business(business_id, identity.business_id)
    changes = body.model_dump(exclude_unset=True)
    if any(value is None for key, value in changes.items() if key != "description"):
        raise ApiError(422, "VALIDATION_ERROR", "Required catalog fields cannot be null.")
    return CatalogItem(**dict(await repository.update(db, business_id, item_id, changes)))
