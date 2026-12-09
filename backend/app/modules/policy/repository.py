from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.policy.engine import active_policy
from app.modules.policy.engine import POLICY_FIELDS
from app.modules.policy.schemas import PolicyUpdate, PolicyVersion

FIELDS = ("max_auto_rfq_budget,max_auto_negotiation_budget,max_negotiation_rounds,"
          "require_human_po_approval,require_human_payment_approval,allowed_categories,"
          "allowed_supplier_business_ids,blocked_supplier_business_ids")


async def get_version(db: asyncpg.Pool, business_id: UUID, version: int) -> PolicyVersion:
    row = await db.fetchrow(
        f"SELECT {POLICY_FIELDS} FROM public.policy_versions v "
        "WHERE v.business_id=$1 AND v.version=$2", business_id, version, timeout=5)
    if row is None:
        raise ApiError(404, "POLICY_VERSION_NOT_FOUND", "Policy version was not found.")
    return PolicyVersion(**dict(row))


async def update(db: asyncpg.Pool, business_id: UUID, user_id: UUID,
                 body: PolicyUpdate) -> PolicyVersion:
    values = body.model_dump()
    keys = FIELDS.split(",")
    async with db.acquire(timeout=5) as conn, conn.transaction():
        current = await conn.fetchrow(
            "SELECT active_version FROM public.policies WHERE business_id=$1 FOR UPDATE",
            business_id,
        )
        if current is None:
            raise ApiError(503, "POLICY_UNAVAILABLE", "Business policy is unavailable.")
        version = current["active_version"] + 1
        placeholders = ",".join(f"${index}" for index in range(4, len(keys) + 4))
        await conn.execute(
            f"INSERT INTO public.policy_versions (business_id,version,created_by,{FIELDS}) "
            f"VALUES ($1,$2,$3,{placeholders})",
            business_id, version, user_id, *(values[key] for key in keys),
        )
        legacy_keys = keys[:6]
        assignments = ",".join(f"{key}=${index}" for index, key in enumerate(legacy_keys, 3))
        await conn.execute(
            f"UPDATE public.policies SET active_version=$2,{assignments},updated_at=now() "
            "WHERE business_id=$1",
            business_id, version, *(values[key] for key in legacy_keys),
        )
        await conn.execute(
            "INSERT INTO public.audit_logs "
            "(business_id,actor_type,actor_id,action,resource_type,resource_id,details) "
            "VALUES ($1,'user',$2,'policy.updated','policy',$1,jsonb_build_object('version',$3::integer))",
            business_id, user_id, version,
        )
        return await active_policy(conn, business_id)
