from datetime import datetime
from uuid import UUID

import asyncpg

from app.core.errors import ApiError

KEY_FIELDS = "id, name, prefix, scopes, expires_at"


async def require_membership(db: asyncpg.Pool | asyncpg.Connection, business_id: UUID, user_id: UUID,
                             *, lock: bool = False) -> str:
    query = ("SELECT role FROM public.business_memberships "
             "WHERE business_id = $1 AND user_id = $2 AND status = 'active'")
    if lock:
        query += " FOR SHARE"
    role = await db.fetchval(query, business_id, user_id, timeout=5)
    if role is None:
        raise ApiError(403, "BUSINESS_ACCESS_DENIED", "Access to this business is denied.")
    return role


async def require_key_manager(db: asyncpg.Connection, business_id: UUID, user_id: UUID) -> None:
    role = await require_membership(db, business_id, user_id, lock=True)
    if role not in ("owner", "admin"):
        raise ApiError(403, "INSUFFICIENT_ROLE", "Only an owner or admin may manage API keys.")


async def find_active_key(db: asyncpg.Pool, prefix: str) -> asyncpg.Record | None:
    return await db.fetchrow(
        """SELECT id, business_id, key_hash FROM public.business_api_keys
           WHERE prefix = $1 AND revoked_at IS NULL
             AND (expires_at IS NULL OR expires_at > statement_timestamp())""",
        prefix, timeout=5,
    )


async def use_active_key(db: asyncpg.Pool, business_id: UUID, key_id: UUID) -> list[str] | None:
    # Recheck after HMAC verification so a concurrently revoked key cannot be used.
    return await db.fetchval(
        """WITH used AS (
               UPDATE public.business_api_keys SET last_used_at = clock_timestamp()
               WHERE business_id = $1 AND id = $2 AND revoked_at IS NULL
                 AND (expires_at IS NULL OR expires_at > clock_timestamp())
               RETURNING scopes
           ), logged AS (
               INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id)
               SELECT $1, 'api_key', $2, 'api_key.authenticated', 'api_key', $2 FROM used
           ) SELECT scopes FROM used""",
        business_id, key_id, timeout=5,
    )


async def audit_key_change(connection: asyncpg.Connection, business_id: UUID, user_id: UUID,
                           action: str, key_id: UUID) -> None:
    await connection.execute(
        """INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id)
           VALUES ($1, 'user', $2, $3, 'api_key', $4)""",
        business_id, user_id, action, key_id,
    )


async def insert_key(db: asyncpg.Pool, business_id: UUID, user_id: UUID, name: str, prefix: str,
                     digest: bytes, scopes: list[str], expires_at: datetime | None) -> asyncpg.Record | None:
    async with db.acquire(timeout=5) as connection, connection.transaction():
        await require_key_manager(connection, business_id, user_id)
        row = await connection.fetchrow(
            f"""INSERT INTO public.business_api_keys (business_id, name, prefix, key_hash, scopes, expires_at)
                VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (prefix) DO NOTHING
                RETURNING {KEY_FIELDS}""",
            business_id, name, prefix, digest, scopes, expires_at,
        )
        if row:
            await audit_key_change(connection, business_id, user_id, "api_key.created", row["id"])
        return row


async def list_keys(db: asyncpg.Pool, business_id: UUID, user_id: UUID) -> list[asyncpg.Record]:
    async with db.acquire(timeout=5) as connection, connection.transaction():
        await require_key_manager(connection, business_id, user_id)
        return await connection.fetch(
            f"""SELECT {KEY_FIELDS}, revoked_at, last_used_at FROM public.business_api_keys
                WHERE business_id = $1 ORDER BY created_at DESC, id DESC""", business_id,
        )


async def revoke_key(db: asyncpg.Pool, business_id: UUID, user_id: UUID, key_id: UUID) -> None:
    async with db.acquire(timeout=5) as connection, connection.transaction():
        await require_key_manager(connection, business_id, user_id)
        changed = await connection.fetchval(
            """UPDATE public.business_api_keys SET revoked_at = clock_timestamp()
               WHERE business_id = $1 AND id = $2 AND revoked_at IS NULL RETURNING id""",
            business_id, key_id,
        )
        if changed:
            await audit_key_change(connection, business_id, user_id, "api_key.revoked", key_id)
        elif not await connection.fetchval(
            "SELECT true FROM public.business_api_keys WHERE business_id = $1 AND id = $2",
            business_id, key_id,
        ):
            raise ApiError(404, "API_KEY_NOT_FOUND", "API key was not found.")
