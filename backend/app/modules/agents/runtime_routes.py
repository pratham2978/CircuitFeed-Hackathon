from typing import Annotated
import json
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request

from app.core.config import Settings
from app.core.database import Database
from app.core.errors import ApiError
from app.modules.agents import runtime
from app.modules.agents.providers import is_free_model
from app.modules.agents.runtime_schemas import ConfigurationInput, RunInput
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.schemas import Scope

router = APIRouter(prefix="/agents", tags=["hosted-agents"])
Manage = Annotated[BusinessContext, Depends(require_scopes(Scope.AGENTS_WRITE))]
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.AGENTS_READ))]
IdempotencyKey = Annotated[str | None, Header(alias="Idempotency-Key", max_length=200)]


@router.post("/{agent_id}/configurations", status_code=201)
async def configure(agent_id: UUID, body: ConfigurationInput, request: Request, db: Database, identity: Manage):
    settings: Settings = request.app.state.settings
    if body.provider == "unorouter" and settings.unorouter_free_only and not is_free_model(body.model):
        raise ApiError(
            403,
            "PAID_MODEL_BLOCKED",
            "Only :free UnoRouter models are permitted under UNOROUTER_FREE_ONLY=true.",
        )
    return await runtime.configure(db, identity.business_id, agent_id, body)


@router.get("/{agent_id}/configurations")
async def configurations(agent_id: UUID, db: Database, identity: Read,
                         limit: int = Query(default=20, ge=1, le=100)):
    rows = await db.fetch(
        "SELECT id,agent_id,business_id,version,provider,model,instructions,"
        "max_cost_usd,timeout_seconds,max_attempts,created_at "
        "FROM public.agent_configuration_versions WHERE agent_id=$1 AND business_id=$2 "
        "ORDER BY version DESC LIMIT $3", agent_id, identity.business_id, limit)
    return {"items": [dict(row) for row in rows]}


@router.post("/{agent_id}/runs", status_code=202)
async def create_run(agent_id: UUID, body: RunInput, db: Database, identity: Manage,
                     idempotency_key: IdempotencyKey = None):
    return await runtime.enqueue(db, identity.business_id, agent_id, body, idempotency_key)


@router.get("/runs/{run_id}")
async def get_run(run_id: UUID, db: Database, identity: Read):
    row = await runtime.get(db, identity.business_id, run_id)
    steps = await db.fetch(
        "SELECT sequence,kind,status,input,output,error_code,created_at "
        "FROM public.agent_run_steps WHERE run_id=$1 ORDER BY sequence", run_id)
    events = await db.fetch(
        "SELECT id,event_type,detail,created_at FROM public.agent_run_events WHERE run_id=$1 ORDER BY id",
        run_id)
    normalized_steps = []
    for step in steps:
        item = dict(step)
        for field in ("input", "output"):
            if isinstance(item.get(field), str):
                item[field] = json.loads(item[field])
        normalized_steps.append(item)
    normalized_events = []
    for event in events:
        item = dict(event)
        if isinstance(item["detail"], str):
            item["detail"] = json.loads(item["detail"])
        normalized_events.append(item)
    return {**row, "steps": normalized_steps, "events": normalized_events}


@router.post("/runs/{run_id}/cancel")
async def cancel_run(run_id: UUID, db: Database, identity: Manage):
    return await runtime.cancel(db, identity.business_id, run_id)
