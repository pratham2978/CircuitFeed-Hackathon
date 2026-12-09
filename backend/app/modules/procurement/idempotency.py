import json
from hashlib import sha256
from uuid import UUID

import asyncpg

from app.core.errors import ApiError


def digest(payload: object) -> bytes:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return sha256(raw.encode()).digest()


async def begin(conn: asyncpg.Connection, business_id: UUID, operation: str,
                key: str | None, payload: object) -> UUID | None:
    if key is None:
        return None
    if not 1 <= len(key) <= 200:
        raise ApiError(422, "INVALID_IDEMPOTENCY_KEY", "Idempotency key must be 1 to 200 characters.")
    hashed = digest(payload)
    inserted = await conn.fetchval(
        "INSERT INTO public.idempotency_records "
        "(business_id,operation,idempotency_key,request_hash) VALUES ($1,$2,$3,$4) "
        "ON CONFLICT DO NOTHING RETURNING true",
        business_id, operation, key, hashed,
    )
    if inserted:
        return None
    row = await conn.fetchrow(
        "SELECT request_hash,resource_id FROM public.idempotency_records "
        "WHERE business_id=$1 AND operation=$2 AND idempotency_key=$3 FOR UPDATE",
        business_id, operation, key,
    )
    if row is None or row["request_hash"] != hashed:
        raise ApiError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was used for another request.")
    if row["resource_id"] is None:
        raise ApiError(409, "IDEMPOTENCY_IN_PROGRESS", "Request is still in progress.")
    return row["resource_id"]


async def finish(conn: asyncpg.Connection, business_id: UUID, operation: str,
                 key: str | None, resource_id: UUID):
    if key is not None:
        await conn.execute(
            "UPDATE public.idempotency_records SET resource_id=$4 "
            "WHERE business_id=$1 AND operation=$2 AND idempotency_key=$3",
            business_id, operation, key, resource_id,
        )
