from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.audit.service import append as audit_append
from app.modules.gateway.outbox import enqueue
from app.modules.gateway.schemas import MessageType, RFQPayload
from app.modules.identity.auth import BusinessContext
from app.modules.policy.engine import evaluate_and_record
from app.modules.procurement import idempotency
from app.modules.procurement.schemas import RfqCreate, RfqSend, RfqUpdate

RFQ_FIELDS = ("id,business_id,buyer_agent_id,title,category,budget_limit,currency,"
              "delivery_by,delivery_location,status,created_at,updated_at")


async def _get_row(conn: asyncpg.Connection, rfq_id: UUID, business_id: UUID, *, lock: bool = False):
    row = await conn.fetchrow(
        f"SELECT {RFQ_FIELDS} FROM public.rfqs WHERE id=$1"
        + (" FOR UPDATE" if lock else ""), rfq_id,
    )
    if row is None:
        raise ApiError(404, "RFQ_NOT_FOUND", "RFQ was not found.")
    if row["business_id"] != business_id:
        recipient = await conn.fetchval(
            "SELECT true FROM public.rfq_recipients WHERE rfq_id=$1 "
            "AND supplier_business_id=$2 AND status='sent'", rfq_id, business_id,
        )
        if not recipient:
            raise ApiError(404, "RFQ_NOT_FOUND", "RFQ was not found.")
    return row


async def detail(conn: asyncpg.Connection | asyncpg.Pool, rfq_id: UUID, business_id: UUID) -> dict:
    row = await _get_row(conn, rfq_id, business_id)
    items = await conn.fetch(
        "SELECT name,quantity,unit,notes FROM public.rfq_items WHERE rfq_id=$1 ORDER BY id",
        rfq_id,
    )
    recipients = await conn.fetch(
        "SELECT r.supplier_business_id AS business_id,b.name AS business_name,r.status "
        "FROM public.rfq_recipients r JOIN public.businesses b ON b.id=r.supplier_business_id "
        "WHERE r.rfq_id=$1 AND ($2::uuid = r.business_id OR r.supplier_business_id=$2) "
        "ORDER BY b.name,b.id", rfq_id, business_id,
    )
    quote_count = await conn.fetchval(
        "SELECT count(*) FROM public.quotations WHERE rfq_id=$1 AND status <> 'withdrawn'",
        rfq_id,
    )
    return {
        **dict(row), "budget_limit": float(row["budget_limit"]),
        "items": [{**dict(item), "quantity": float(item["quantity"])} for item in items],
        "recipients": [dict(recipient) for recipient in recipients],
        "quotation_count": quote_count,
    }


async def list_rfqs(db: asyncpg.Pool, business_id: UUID, direction: str, limit: int, offset: int):
    if direction == "outbound":
        where = "WHERE r.business_id=$1"
    elif direction == "inbound":
        where = ("JOIN public.rfq_recipients p ON p.rfq_id=r.id "
                 "WHERE p.supplier_business_id=$1 AND p.status='sent'")
    else:
        raise ApiError(422, "INVALID_DIRECTION", "Direction must be inbound or outbound.")
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(f"SELECT count(*) FROM public.rfqs r {where}", business_id)
        rows = await conn.fetch(
            f"SELECT r.id FROM public.rfqs r {where} ORDER BY r.created_at DESC,r.id DESC "
            "LIMIT $2 OFFSET $3", business_id, limit, offset,
        )
        return [await detail(conn, row["id"], business_id) for row in rows], total


async def create(db: asyncpg.Pool, context: BusinessContext, body: RfqCreate,
                 key: str | None = None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, "rfq.create", key,
                                        body.model_dump(mode="json"))
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        row = await conn.fetchrow(
            f"INSERT INTO public.rfqs "
            "(business_id,buyer_agent_id,title,category,budget_limit,currency,delivery_by,delivery_location) "
            f"VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING {RFQ_FIELDS}",
            context.business_id, context.agent_id, body.title, body.category,
            body.budget_limit, body.currency, body.delivery_by, body.delivery_location,
        )
        await conn.executemany(
            "INSERT INTO public.rfq_items (business_id,rfq_id,name,quantity,unit,notes) "
            "VALUES ($1,$2,$3,$4,$5,$6)",
            [(context.business_id, row["id"], item.name, item.quantity, item.unit, item.notes)
             for item in body.items],
        )
        for supplier_id in set(body.supplier_business_ids):
            if supplier_id == context.business_id:
                raise ApiError(422, "INVALID_RECIPIENT", "Business cannot send an RFQ to itself.")
            await conn.execute(
                "INSERT INTO public.rfq_recipients (business_id,rfq_id,supplier_business_id) "
                "VALUES ($1,$2,$3)", context.business_id, row["id"], supplier_id,
            )
        await audit_append(conn, context, "rfq.created", "rfq", row["id"])
        await idempotency.finish(conn, context.business_id, "rfq.create", key, row["id"])
        return await detail(conn, row["id"], context.business_id)


async def update(db: asyncpg.Pool, context: BusinessContext, rfq_id: UUID,
                 body: RfqUpdate, key: str | None = None) -> dict:
    values = body.model_dump(exclude_unset=True)
    if not values or any(value is None for value in values.values()):
        raise ApiError(422, "VALIDATION_ERROR", "Provide valid RFQ fields to update.")
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"rfq.update:{rfq_id}", key,
                                        body.model_dump(mode="json", exclude_unset=True))
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        row = await _get_row(conn, rfq_id, context.business_id, lock=True)
        if row["business_id"] != context.business_id or row["status"] != "draft":
            raise ApiError(409, "RFQ_NOT_DRAFT", "Only the buyer can edit a draft RFQ.")
        items = values.pop("items", None)
        if values:
            keys = list(values)
            assignments = ",".join(f"{name}=${index}" for index, name in enumerate(keys, 3))
            await conn.execute(
                f"UPDATE public.rfqs SET {assignments},updated_at=now() "
                "WHERE id=$1 AND business_id=$2",
                rfq_id, context.business_id, *(values[name] for name in keys),
            )
        if items is not None:
            await conn.execute("DELETE FROM public.rfq_items WHERE rfq_id=$1 AND business_id=$2",
                               rfq_id, context.business_id)
            await conn.executemany(
                "INSERT INTO public.rfq_items (business_id,rfq_id,name,quantity,unit,notes) "
                "VALUES ($1,$2,$3,$4,$5,$6)",
                [(context.business_id, rfq_id, item["name"], item["quantity"],
                  item["unit"], item["notes"]) for item in items],
            )
        await audit_append(conn, context, "rfq.updated", "rfq", rfq_id)
        await idempotency.finish(conn, context.business_id, f"rfq.update:{rfq_id}", key, rfq_id)
        return await detail(conn, rfq_id, context.business_id)


async def send(db: asyncpg.Pool, context: BusinessContext, rfq_id: UUID,
               body: RfqSend, key: str | None = None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"rfq.send:{rfq_id}", key,
                                        body.model_dump(mode="json"))
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        row = await _get_row(conn, rfq_id, context.business_id, lock=True)
        if row["business_id"] != context.business_id or row["status"] != "draft":
            raise ApiError(409, "RFQ_NOT_DRAFT", "Only a draft RFQ can be sent.")
        for supplier_id in body.supplier_business_ids:
            if supplier_id == context.business_id:
                raise ApiError(422, "INVALID_RECIPIENT", "Business cannot send an RFQ to itself.")
            decision = await evaluate_and_record(
                conn, context.business_id, "rfq_send", resource_type="rfq", resource_id=rfq_id,
                amount=row["budget_limit"], category=row["category"], supplier_id=supplier_id,
                actor_type=context.actor_type,
                denial_db=db,
            )
            if not decision.allowed:
                raise ApiError(403, "POLICY_DENIED", "RFQ dispatch is blocked by business policy.")
            await conn.execute(
                "INSERT INTO public.rfq_recipients "
                "(business_id,rfq_id,supplier_business_id,status,sent_at) "
                "VALUES ($1,$2,$3,'sent',now()) "
                "ON CONFLICT (business_id,rfq_id,supplier_business_id) "
                "DO UPDATE SET status='sent',sent_at=now()",
                context.business_id, rfq_id, supplier_id,
            )
            await enqueue(
                conn, context.business_id, supplier_id, MessageType.RFQ,
                RFQPayload(rfq_id=rfq_id, title=row["title"], category=row["category"]),
                f"rfq:{rfq_id}:supplier:{supplier_id}", correlation_id=rfq_id,
            )
        await conn.execute(
            "UPDATE public.rfqs SET status='sent',updated_at=now() WHERE id=$1 AND business_id=$2",
            rfq_id, context.business_id,
        )
        await audit_append(conn, context, "rfq.sent", "rfq", rfq_id,
                           {"supplier_count": len(body.supplier_business_ids)})
        await idempotency.finish(conn, context.business_id, f"rfq.send:{rfq_id}", key, rfq_id)
        return await detail(conn, rfq_id, context.business_id)


async def cancel(db: asyncpg.Pool, context: BusinessContext, rfq_id: UUID,
                 key: str | None = None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"rfq.cancel:{rfq_id}", key, {})
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        row = await _get_row(conn, rfq_id, context.business_id, lock=True)
        if row["business_id"] != context.business_id or row["status"] not in ("draft", "sent", "quoted", "negotiating"):
            raise ApiError(409, "RFQ_CANNOT_CANCEL", "RFQ cannot be cancelled in its current state.")
        await conn.execute(
            "UPDATE public.rfqs SET status='cancelled',updated_at=now() WHERE id=$1", rfq_id,
        )
        await conn.execute(
            "UPDATE public.rfq_recipients SET status='cancelled' WHERE rfq_id=$1", rfq_id,
        )
        await audit_append(conn, context, "rfq.cancelled", "rfq", rfq_id)
        await idempotency.finish(conn, context.business_id, f"rfq.cancel:{rfq_id}", key, rfq_id)
        return await detail(conn, rfq_id, context.business_id)
