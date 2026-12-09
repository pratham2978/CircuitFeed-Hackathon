from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.identity.auth import BusinessContext

FIELDS = "id, business_id, name, role, hosting_mode, description, categories, capabilities, endpoint_url, status, created_at"


async def create(db: asyncpg.Pool, context: BusinessContext, data: dict):
    async with db.acquire(timeout=5) as conn, conn.transaction():
        row = await conn.fetchrow(
            f"INSERT INTO public.agents (business_id, name, role, hosting_mode, description, categories, capabilities, endpoint_url) "
            f"VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING {FIELDS}",
            context.business_id, *(data[k] for k in ("name", "role", "hosting_mode", "description", "categories", "capabilities", "endpoint_url")),
        )
        await audit(conn, context, "agent.created", row["id"])
        return row


async def audit(conn, context: BusinessContext, action: str, agent_id: UUID):
    await conn.execute(
        "INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id) "
        "VALUES ($1,$2,$3,$4,'agent',$5)", context.business_id,
        "user" if context.user_id else "api_key", context.user_id or context.api_key_id, action, agent_id,
    )


async def get(db: asyncpg.Pool, agent_id: UUID):
    row = await db.fetchrow(f"SELECT {FIELDS} FROM public.agents WHERE id=$1", agent_id, timeout=5)
    if row is None:
        raise ApiError(404, "AGENT_NOT_FOUND", "Agent was not found.")
    return row


async def list_agents(db: asyncpg.Pool, business_id: UUID | None, role: str | None, category: str | None,
                      capability: str | None, status: str | None, q: str | None, limit: int, offset: int):
    where = "WHERE ($1::uuid IS NULL OR business_id=$1) AND ($2::text IS NULL OR role=$2) " \
            "AND ($3::text IS NULL OR $3=ANY(categories)) AND ($4::text IS NULL OR $4=ANY(capabilities)) " \
            "AND ($5::text IS NULL OR status=$5) AND ($6::text IS NULL OR name ILIKE '%' || $6 || '%')"
    args = (business_id, role, category, capability, status, q)
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(f"SELECT count(*) FROM public.agents {where}", *args)
        rows = await conn.fetch(f"SELECT {FIELDS} FROM public.agents {where} ORDER BY created_at DESC, id DESC LIMIT $7 OFFSET $8",
                                *args, limit, offset)
    return rows, total


async def update(db: asyncpg.Pool, context: BusinessContext, agent_id: UUID, changes: dict):
    if not changes:
        row = await get(db, agent_id)
        if row["business_id"] != context.business_id:
            raise ApiError(404, "AGENT_NOT_FOUND", "Agent was not found.")
        return row
    keys = list(changes)
    assignments = ", ".join(f"{key}=${index}" for index, key in enumerate(keys, 1))
    async with db.acquire(timeout=5) as conn, conn.transaction():
        row = await conn.fetchrow(
            f"UPDATE public.agents SET {assignments}, updated_at=now() "
            f"WHERE id=${len(keys)+1} AND business_id=${len(keys)+2} RETURNING {FIELDS}",
            *(changes[k] for k in keys), agent_id, context.business_id,
        )
        if row is None:
            raise ApiError(404, "AGENT_NOT_FOUND", "Agent was not found.")
        await audit(conn, context, "agent.updated", agent_id)
        return row
