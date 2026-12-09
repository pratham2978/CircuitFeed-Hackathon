from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.schemas import Scope
from app.modules.policy import repository
from app.modules.policy.engine import active_policy, evaluate_and_record
from app.modules.policy.schemas import PolicyDecision, PolicyEvaluationInput, PolicyUpdate, PolicyVersion

router = APIRouter(prefix="/policies", tags=["policy"])
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.POLICIES_READ))]
Write = Annotated[BusinessContext, Depends(require_scopes(Scope.POLICIES_WRITE))]


@router.get("")
async def get_policy(identity: Read, db: Database) -> PolicyVersion:
    return await active_policy(db, identity.business_id)


@router.get("/versions/{version}")
async def get_policy_version(version: int, identity: Read, db: Database) -> PolicyVersion:
    if version < 1:
        raise ApiError(422, "INVALID_VERSION", "Policy version must be positive.")
    return await repository.get_version(db, identity.business_id, version)


@router.post("/evaluate")
async def evaluate_policy(body: PolicyEvaluationInput, identity: Read, db: Database) -> PolicyDecision:
    async with db.acquire(timeout=5) as conn:
        return await evaluate_and_record(
            conn, identity.business_id, body.action, amount=body.amount,
            category=body.category, supplier_id=body.supplier_business_id,
            round_number=body.round_number, actor_type=identity.actor_type)


@router.put("")
async def update_policy(body: PolicyUpdate, identity: Write, db: Database) -> PolicyVersion:
    if identity.user_id is None:
        raise ApiError(403, "HUMAN_REQUIRED", "A dashboard human must update business policy.")
    return await repository.update(db, identity.business_id, identity.user_id, body)
