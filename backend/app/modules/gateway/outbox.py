import json
from hashlib import sha256
from uuid import UUID, uuid4

import asyncpg

from app.core.errors import ApiError
from app.modules.gateway.schemas import MessageType, PAYLOAD_MODELS, Payload


def _canonical(payload: Payload) -> str:
    return json.dumps(payload.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))


async def enqueue(conn: asyncpg.Connection, sender_id: UUID, recipient_id: UUID,
                  message_type: MessageType, payload: Payload, idempotency_key: str,
                  correlation_id: UUID | None = None):
    if sender_id == recipient_id:
        raise ApiError(422, "INVALID_RECIPIENT", "Sender and recipient must differ.")
    if len(idempotency_key) < 1 or len(idempotency_key) > 200:
        raise ApiError(422, "INVALID_IDEMPOTENCY_KEY", "Idempotency key must be 1 to 200 characters.")
    expected = PAYLOAD_MODELS[message_type]
    if not isinstance(payload, expected):
        raise ApiError(422, "INVALID_MESSAGE", "Message payload does not match its type.")
    raw = _canonical(payload)
    digest = sha256(raw.encode()).digest()
    row = await conn.fetchrow(
        "INSERT INTO public.commercial_messages "
        "(business_id,recipient_business_id,message_type,correlation_id,payload,"
        "schema_version,idempotency_key,payload_hash) "
        "VALUES ($1,$2,$3,$4,$5::jsonb,1,$6,$7) "
        "ON CONFLICT (business_id,message_type,idempotency_key) DO NOTHING "
        "RETURNING id,business_id,recipient_business_id,message_type,correlation_id,"
        "payload,status,attempt_count",
        sender_id, recipient_id, message_type.value, correlation_id or uuid4(), raw,
        idempotency_key, digest,
    )
    if row is not None:
        return row
    existing = await conn.fetchrow(
        "SELECT id,business_id,recipient_business_id,message_type,correlation_id,"
        "payload,status,attempt_count,payload_hash FROM public.commercial_messages "
        "WHERE business_id=$1 AND message_type=$2 AND idempotency_key=$3 FOR UPDATE",
        sender_id, message_type.value, idempotency_key,
    )
    if existing is None or existing["recipient_business_id"] != recipient_id or existing["payload_hash"] != digest:
        raise ApiError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was used for another message.")
    return existing


async def reap_exhausted(db: asyncpg.Pool, max_attempts: int = 5) -> int:
    result = await db.execute(
        "UPDATE public.commercial_messages SET status='dead',dead_at=now(),"
        "claimed_by=NULL,claimed_until=NULL,last_error='Delivery attempts exhausted' "
        "WHERE status IN ('pending','retry','claimed') AND attempt_count >= $1 "
        "AND (claimed_until IS NULL OR claimed_until <= now())",
        max_attempts, timeout=5,
    )
    return int(result.split()[-1])


async def claim(db: asyncpg.Pool, worker_id: UUID, *, limit: int = 20,
                lease_seconds: int = 30, max_attempts: int = 5):
    if not 1 <= limit <= 100 or not 1 <= lease_seconds <= 3600:
        raise ValueError("Invalid claim limits")
    return await db.fetch(
        "WITH ready AS ("
        " SELECT id FROM public.commercial_messages"
        " WHERE ((status IN ('pending','retry') AND available_at <= now())"
        " OR (status='claimed' AND claimed_until <= now()))"
        " AND attempt_count < $3 ORDER BY available_at,created_at,id"
        " FOR UPDATE SKIP LOCKED LIMIT $1"
        ") UPDATE public.commercial_messages m SET status='claimed',claimed_by=$2,"
        "claimed_until=now()+($4::integer * interval '1 second'),"
        "attempt_count=m.attempt_count+1 FROM ready WHERE m.id=ready.id "
        "RETURNING m.id,m.business_id,m.recipient_business_id,m.message_type,m.payload,"
        "m.correlation_id,m.attempt_count,m.claimed_until",
        limit, worker_id, max_attempts, lease_seconds, timeout=5,
    )


async def acknowledge(db: asyncpg.Pool, message_id: UUID, worker_id: UUID) -> bool:
    return bool(await db.fetchval(
        "UPDATE public.commercial_messages SET status='delivered',delivered_at=now(),"
        "claimed_by=NULL,claimed_until=NULL WHERE id=$1 AND status='claimed' "
        "AND claimed_by=$2 AND claimed_until > now() RETURNING id",
        message_id, worker_id, timeout=5,
    ))


async def fail(db: asyncpg.Pool, message_id: UUID, worker_id: UUID, reason: str,
               max_attempts: int = 5) -> bool:
    return bool(await db.fetchval(
        "UPDATE public.commercial_messages SET "
        "status=CASE WHEN attempt_count >= $3 THEN 'dead' ELSE 'retry' END,"
        "dead_at=CASE WHEN attempt_count >= $3 THEN now() ELSE NULL END,"
        "available_at=now()+(least(3600,power(2,attempt_count)::integer) * interval '1 second'),"
        "last_error=$4,claimed_by=NULL,claimed_until=NULL "
        "WHERE id=$1 AND status='claimed' AND claimed_by=$2 AND claimed_until > now() RETURNING id",
        message_id, worker_id, max_attempts, reason[:500], timeout=5,
    ))


async def inbound(db: asyncpg.Pool, recipient_id: UUID, *, limit: int = 100):
    return await db.fetch(
        "SELECT id,business_id,recipient_business_id,message_type,correlation_id,payload,"
        "status,delivered_at FROM public.commercial_messages "
        "WHERE recipient_business_id=$1 AND status='delivered' "
        "ORDER BY delivered_at DESC,id DESC LIMIT $2",
        recipient_id, limit, timeout=5,
    )
