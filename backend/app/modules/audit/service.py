import json
from uuid import UUID

import asyncpg

from app.modules.identity.auth import BusinessContext


async def append(conn: asyncpg.Connection, context: BusinessContext, action: str,
                 resource_type: str, resource_id: UUID | None = None,
                 details: dict | None = None) -> UUID:
    return await conn.fetchval(
        "INSERT INTO public.audit_logs "
        "(business_id,actor_type,actor_id,action,resource_type,resource_id,details) "
        "VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id",
        context.business_id, context.actor_type, context.actor_id,
        action, resource_type, resource_id, json.dumps(details or {}),
    )


async def list_events(db: asyncpg.Pool, business_id: UUID, *, action: str | None = None,
                      resource_type: str | None = None, actor_type: str | None = None,
                      limit: int = 50, offset: int = 0):
    where = ("WHERE business_id=$1 AND ($2::text IS NULL OR action=$2) "
             "AND ($3::text IS NULL OR resource_type=$3) "
             "AND ($4::text IS NULL OR actor_type=$4)")
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(
            f"SELECT count(*) FROM public.audit_logs {where}",
            business_id, action, resource_type, actor_type,
        )
        rows = await conn.fetch(
            f"SELECT id,business_id,actor_type,actor_id,action,resource_type,"
            f"resource_id,details,created_at FROM public.audit_logs {where} "
            "ORDER BY created_at DESC,id DESC LIMIT $5 OFFSET $6",
            business_id, action, resource_type, actor_type, limit, offset,
        )
    return rows, total
