from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.identity.auth import BusinessContext

FIELDS = "id, name, category, description, location, contact_email, capabilities, verification_status, created_at"


async def list_for_user(db: asyncpg.Pool, user_id: UUID):
    """Return only businesses linked to the verified Supabase user."""
    fields = ", ".join(f"b.{field}" for field in FIELDS.split(", "))
    return await db.fetch(
        f"SELECT {fields} FROM public.business_memberships AS m "
        "JOIN public.businesses AS b ON b.id = m.business_id "
        "WHERE m.user_id = $1 AND m.status = 'active' ORDER BY b.created_at DESC, b.id DESC",
        user_id, timeout=5,
    )


async def create(db: asyncpg.Pool, user_id: UUID, data: dict):
    async with db.acquire(timeout=5) as conn, conn.transaction():
        row = await conn.fetchrow(
            f"INSERT INTO public.businesses (name, category, description, location, contact_email, capabilities) "
            f"VALUES ($1,$2,$3,$4,$5,$6) RETURNING {FIELDS}",
            *(data[k] for k in ("name", "category", "description", "location", "contact_email", "capabilities")),
        )
        await conn.execute("INSERT INTO public.business_memberships (business_id, user_id, role) VALUES ($1,$2,'owner')", row["id"], user_id)
        await conn.execute(
            "INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id) "
            "VALUES ($1,'user',$2,'business.created','business',$1)", row["id"], user_id,
        )
        return row


async def get(db: asyncpg.Pool, business_id: UUID):
    row = await db.fetchrow(f"SELECT {FIELDS} FROM public.businesses WHERE id=$1", business_id, timeout=5)
    if row is None:
        raise ApiError(404, "BUSINESS_NOT_FOUND", "Business was not found.")
    return row


async def list_businesses(db: asyncpg.Pool, q: str | None, category: str | None, location: str | None,
                          capability: str | None, limit: int, offset: int):
    where = "WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%') AND ($2::text IS NULL OR category = $2) " \
            "AND ($3::text IS NULL OR location ILIKE '%' || $3 || '%') " \
            "AND ($4::text IS NULL OR $4 = ANY(capabilities))"
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(f"SELECT count(*) FROM public.businesses {where}", q, category, location, capability)
        rows = await conn.fetch(f"SELECT {FIELDS} FROM public.businesses {where} ORDER BY created_at DESC, id DESC LIMIT $5 OFFSET $6",
                                q, category, location, capability, limit, offset)
    return rows, total


async def update(db: asyncpg.Pool, context: BusinessContext, business_id: UUID, changes: dict):
    if not changes:
        return await get(db, business_id)
    keys = list(changes)
    assignments = ", ".join(f"{key} = ${index}" for index, key in enumerate(keys, 1))
    async with db.acquire(timeout=5) as conn, conn.transaction():
        row = await conn.fetchrow(
            f"UPDATE public.businesses SET {assignments}, updated_at=now() WHERE id=${len(keys)+1} RETURNING {FIELDS}",
            *(changes[k] for k in keys), business_id,
        )
        if row is None:
            raise ApiError(404, "BUSINESS_NOT_FOUND", "Business was not found.")
        await conn.execute(
            "INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id) "
            "VALUES ($1,$2,$3,'business.updated','business',$1)",
            business_id, "user" if context.user_id else "api_key", context.user_id or context.api_key_id,
        )
        return row
