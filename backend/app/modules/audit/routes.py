import json
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.core.database import Database
from app.modules.audit import service
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.schemas import Scope

router = APIRouter(prefix="/audit-logs", tags=["audit"])
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.AUDIT_READ))]


class AuditEvent(BaseModel):
    id: UUID
    business_id: UUID
    actor_type: str
    actor_id: UUID | None
    action: str
    resource_type: str
    resource_id: UUID | None
    metadata: dict
    created_at: str


class AuditList(BaseModel):
    items: list[AuditEvent]
    total: int


@router.get("")
async def list_audit(identity: Read, db: Database,
                     action: str | None = Query(default=None, max_length=200),
                     resource_type: str | None = Query(default=None, max_length=100),
                     actor_type: str | None = Query(default=None, max_length=30),
                     limit: int = Query(default=50, ge=1, le=100),
                     offset: int = Query(default=0, ge=0)) -> AuditList:
    rows, total = await service.list_events(
        db, identity.business_id, action=action, resource_type=resource_type,
        actor_type=actor_type, limit=limit, offset=offset,
    )
    return AuditList(items=[AuditEvent(
        id=row["id"], business_id=row["business_id"], actor_type=row["actor_type"],
        actor_id=row["actor_id"], action=row["action"], resource_type=row["resource_type"],
        resource_id=row["resource_id"], metadata=json.loads(row["details"]),
        created_at=row["created_at"].isoformat(),
    ) for row in rows], total=total)
