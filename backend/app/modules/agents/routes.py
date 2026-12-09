from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.agents import repository
from app.modules.agents.schemas import AgentCreate, AgentList, AgentProfile, AgentUpdate, Role, Status
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.schemas import Scope

router = APIRouter(prefix="/agents", tags=["agents"])
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.AGENTS_READ))]
Write = Annotated[BusinessContext, Depends(require_scopes(Scope.AGENTS_WRITE))]


@router.post("", status_code=201)
async def create_agent(body: AgentCreate, db: Database, identity: Write) -> AgentProfile:
    data = body.model_dump()
    data["endpoint_url"] = str(body.endpoint_url) if body.endpoint_url else None
    return AgentProfile(**dict(await repository.create(db, identity, data)))


@router.get("")
async def list_agents(db: Database, identity: Read, business_id: UUID | None = None, role: Role | None = None,
                      category: str | None = Query(default=None, max_length=200),
                      capability: str | None = Query(default=None, max_length=200), status: Status | None = None,
                      q: str | None = Query(default=None, max_length=200),
                      limit: int = Query(default=20, ge=1, le=100), offset: int = Query(default=0, ge=0)) -> AgentList:
    rows, total = await repository.list_agents(db, business_id, role, category, capability, status, q, limit, offset)
    return AgentList(items=[AgentProfile(**dict(row)) for row in rows], total=total)


@router.get("/{agent_id}")
async def get_agent(agent_id: UUID, db: Database, identity: Read) -> AgentProfile:
    return AgentProfile(**dict(await repository.get(db, agent_id)))


@router.patch("/{agent_id}")
async def update_agent(agent_id: UUID, body: AgentUpdate, db: Database, identity: Write) -> AgentProfile:
    changes = body.model_dump(exclude_unset=True)
    if any(value is None for key, value in changes.items() if key not in ("description", "endpoint_url")):
        raise ApiError(422, "VALIDATION_ERROR", "Required agent fields cannot be null.")
    if "endpoint_url" in changes and changes["endpoint_url"] is not None:
        changes["endpoint_url"] = str(changes["endpoint_url"])
    return AgentProfile(**dict(await repository.update(db, identity, agent_id, changes)))
