from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.audit.service import append as audit_append
from app.modules.gateway.outbox import enqueue
from app.modules.gateway.schemas import MessageType, QuotationPayload
from app.modules.identity.auth import BusinessContext
from app.modules.procurement import idempotency
from app.modules.procurement.schemas import QuoteSubmit, QuoteUpdate

QUOTE_FIELDS = ("id,business_id,buyer_business_id,rfq_id,supplier_agent_id,total_price,currency,"
                "available_quantity,delivery_eta,valid_until,terms,status,created_at,updated_at")


async def _quote(conn: asyncpg.Connection, quote_id: UUID, business_id: UUID, *, lock=False):
    row = await conn.fetchrow(
        f"SELECT {QUOTE_FIELDS} FROM public.quotations WHERE id=$1"
        + (" FOR UPDATE" if lock else ""), quote_id,
    )
    if row is None or business_id not in (row["business_id"], row["buyer_business_id"]):
        raise ApiError(404, "QUOTATION_NOT_FOUND", "Quotation was not found.")
    return row


async def detail(conn: asyncpg.Connection, quote_id: UUID, business_id: UUID) -> dict:
    row = await _quote(conn, quote_id, business_id)
    items = await conn.fetch(
        "SELECT name,quantity,unit,unit_price FROM public.quotation_items "
        "WHERE quotation_id=$1 ORDER BY id", quote_id,
    )
    name = await conn.fetchval("SELECT name FROM public.businesses WHERE id=$1", row["business_id"])
    return {
        **dict(row), "supplier_business_id": row["business_id"],
        "supplier_business_name": name,
        "total_price": float(row["total_price"]),
        "available_quantity": float(row["available_quantity"]),
        "items": [{**dict(item), "quantity": float(item["quantity"]),
                   "unit_price": float(item["unit_price"])} for item in items],
    }


async def list_for_rfq(db: asyncpg.Pool, rfq_id: UUID, business_id: UUID, limit: int, offset: int):
    async with db.acquire(timeout=5) as conn:
        rfq = await conn.fetchrow("SELECT business_id,status FROM public.rfqs WHERE id=$1", rfq_id)
        if rfq is None:
            raise ApiError(404, "RFQ_NOT_FOUND", "RFQ was not found.")
        buyer = rfq["business_id"] == business_id
        if not buyer and not await conn.fetchval(
            "SELECT true FROM public.rfq_recipients WHERE rfq_id=$1 "
            "AND supplier_business_id=$2 AND status='sent'", rfq_id, business_id,
        ):
            raise ApiError(404, "RFQ_NOT_FOUND", "RFQ was not found.")
        where = "WHERE rfq_id=$1" if buyer else "WHERE rfq_id=$1 AND business_id=$2"
        args = [rfq_id] if buyer else [rfq_id, business_id]
        total = await conn.fetchval(f"SELECT count(*) FROM public.quotations {where}", *args)
        rows = await conn.fetch(
            f"SELECT id FROM public.quotations {where} ORDER BY created_at DESC,id DESC "
            f"LIMIT ${len(args)+1} OFFSET ${len(args)+2}",
            *args, limit, offset,
        )
        return [await detail(conn, row["id"], business_id) for row in rows], total


async def submit(db: asyncpg.Pool, context: BusinessContext, rfq_id: UUID,
                 body: QuoteSubmit, key: str | None = None) -> dict:
    if body.valid_until <= datetime.now(UTC):
        raise ApiError(422, "QUOTE_EXPIRED", "Quotation validity must be in the future.")
    total = sum(item.quantity * item.unit_price for item in body.items)
    if total != body.total_price:
        raise ApiError(422, "PRICE_MISMATCH", "Quotation total must equal the item totals.")
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"quote.submit:{rfq_id}", key,
                                        body.model_dump(mode="json"))
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        rfq = await conn.fetchrow(
            "SELECT business_id,status,currency FROM public.rfqs WHERE id=$1 FOR UPDATE", rfq_id,
        )
        if rfq is None or rfq["business_id"] == context.business_id:
            raise ApiError(404, "RFQ_NOT_FOUND", "Inbound RFQ was not found.")
        if rfq["status"] not in ("sent", "quoted", "negotiating"):
            raise ApiError(409, "RFQ_NOT_OPEN", "RFQ is not accepting quotations.")
        recipient = await conn.fetchval(
            "SELECT true FROM public.rfq_recipients WHERE rfq_id=$1 "
            "AND supplier_business_id=$2 AND status='sent'", rfq_id, context.business_id,
        )
        if not recipient:
            raise ApiError(404, "RFQ_NOT_FOUND", "Inbound RFQ was not found.")
        if body.currency != rfq["currency"]:
            raise ApiError(422, "CURRENCY_MISMATCH", "Quotation currency must match the RFQ.")
        existing = await conn.fetchval(
            "SELECT id FROM public.quotations WHERE rfq_id=$1 AND business_id=$2",
            rfq_id, context.business_id,
        )
        if existing:
            raise ApiError(409, "QUOTATION_EXISTS", "Supplier already submitted a quotation.")
        row = await conn.fetchrow(
            f"INSERT INTO public.quotations "
            "(business_id,buyer_business_id,rfq_id,supplier_agent_id,total_price,currency,"
            "available_quantity,delivery_eta,valid_until,terms) "
            f"VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING {QUOTE_FIELDS}",
            context.business_id, rfq["business_id"], rfq_id, body.supplier_agent_id,
            body.total_price, body.currency, body.available_quantity,
            body.delivery_eta, body.valid_until, body.terms,
        )
        await conn.executemany(
            "INSERT INTO public.quotation_items "
            "(business_id,quotation_id,name,quantity,unit,unit_price) VALUES ($1,$2,$3,$4,$5,$6)",
            [(context.business_id, row["id"], item.name, item.quantity, item.unit, item.unit_price)
             for item in body.items],
        )
        await conn.execute(
            "UPDATE public.rfqs SET status='quoted',updated_at=now() "
            "WHERE id=$1 AND status='sent'", rfq_id,
        )
        await enqueue(
            conn, context.business_id, rfq["business_id"], MessageType.QUOTATION,
            QuotationPayload(rfq_id=rfq_id, quotation_id=row["id"], total_price=body.total_price,
                             currency=body.currency),
            f"quotation:{row['id']}:submitted", correlation_id=rfq_id,
        )
        await audit_append(conn, context, "quotation.submitted", "quotation", row["id"])
        await idempotency.finish(conn, context.business_id, f"quote.submit:{rfq_id}", key, row["id"])
        return await detail(conn, row["id"], context.business_id)


async def update(db: asyncpg.Pool, context: BusinessContext, quote_id: UUID,
                 body: QuoteUpdate, key: str | None = None) -> dict:
    changes = body.model_dump(exclude_unset=True)
    if not changes or any(value is None for key, value in changes.items() if key != "terms"):
        raise ApiError(422, "VALIDATION_ERROR", "Provide valid quotation fields to update.")
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"quote.update:{quote_id}", key,
                                        body.model_dump(mode="json", exclude_unset=True))
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        row = await _quote(conn, quote_id, context.business_id, lock=True)
        if row["business_id"] != context.business_id or row["status"] != "submitted":
            raise ApiError(409, "QUOTE_NOT_EDITABLE", "Only a submitted supplier quotation can be edited.")
        if "valid_until" in changes and changes["valid_until"] <= datetime.now(UTC):
            raise ApiError(422, "QUOTE_EXPIRED", "Quotation validity must be in the future.")
        items = changes.pop("items", None)
        if "total_price" in changes and items is None:
            raise ApiError(422, "PRICE_MISMATCH", "Price changes require updated quotation items.")
        if items is not None:
            if "total_price" not in changes or sum(
                item["quantity"] * item["unit_price"] for item in items
            ) != changes["total_price"]:
                raise ApiError(422, "PRICE_MISMATCH", "Quotation total must equal the item totals.")
        keys = list(changes)
        if keys:
            assignments = ",".join(f"{name}=${index}" for index, name in enumerate(keys, 3))
            await conn.execute(
                f"UPDATE public.quotations SET {assignments},updated_at=now() "
                "WHERE id=$1 AND business_id=$2", quote_id, context.business_id,
                *(changes[name] for name in keys),
            )
        if items is not None:
            await conn.execute("DELETE FROM public.quotation_items WHERE quotation_id=$1", quote_id)
            await conn.executemany(
                "INSERT INTO public.quotation_items "
                "(business_id,quotation_id,name,quantity,unit,unit_price) VALUES ($1,$2,$3,$4,$5,$6)",
                [(context.business_id, quote_id, item["name"], item["quantity"],
                  item["unit"], item["unit_price"]) for item in items],
            )
        await audit_append(conn, context, "quotation.updated", "quotation", quote_id)
        await idempotency.finish(conn, context.business_id, f"quote.update:{quote_id}", key, quote_id)
        return await detail(conn, quote_id, context.business_id)


async def withdraw(db: asyncpg.Pool, context: BusinessContext, quote_id: UUID,
                   key: str | None = None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"quote.withdraw:{quote_id}", key, {})
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        row = await _quote(conn, quote_id, context.business_id, lock=True)
        if row["business_id"] != context.business_id or row["status"] not in ("submitted", "negotiating"):
            raise ApiError(409, "QUOTE_NOT_WITHDRAWABLE", "Quotation cannot be withdrawn.")
        await conn.execute(
            "UPDATE public.quotations SET status='withdrawn',withdrawn_at=now(),updated_at=now() "
            "WHERE id=$1", quote_id,
        )
        await audit_append(conn, context, "quotation.withdrawn", "quotation", quote_id)
        await idempotency.finish(conn, context.business_id, f"quote.withdraw:{quote_id}", key, quote_id)
        return await detail(conn, quote_id, context.business_id)


async def compare(db: asyncpg.Pool, rfq_id: UUID, buyer_id: UUID) -> dict:
    async with db.acquire(timeout=5) as conn:
        rfq = await conn.fetchrow(
            "SELECT business_id,budget_limit,currency,delivery_by FROM public.rfqs WHERE id=$1", rfq_id,
        )
        if rfq is None or rfq["business_id"] != buyer_id:
            raise ApiError(404, "RFQ_NOT_FOUND", "RFQ was not found.")
        needed = await conn.fetchval(
            "SELECT coalesce(sum(quantity),0) FROM public.rfq_items WHERE rfq_id=$1", rfq_id,
        )
        quotes = await conn.fetch(
            "SELECT q.id,q.business_id,q.total_price,q.available_quantity,q.delivery_eta,b.name "
            "FROM public.quotations q JOIN public.businesses b ON b.id=q.business_id "
            "WHERE q.rfq_id=$1 AND q.status NOT IN ('withdrawn','rejected') "
            "AND q.valid_until > now()", rfq_id,
        )
    ranked = sorted(quotes, key=lambda q: (
        q["total_price"] > rfq["budget_limit"], q["available_quantity"] < needed,
        q["delivery_eta"] > rfq["delivery_by"], q["total_price"], q["delivery_eta"], str(q["id"]),
    ))
    rows = []
    for rank, q in enumerate(ranked, 1):
        rows.append(dict(
            quotation_id=q["id"], supplier_business_id=q["business_id"],
            supplier_name=q["name"], rank=rank, total_price=float(q["total_price"]),
            unit_price=float(q["total_price"] / needed) if needed else None,
            within_budget=q["total_price"] <= rfq["budget_limit"],
            budget_delta=float(rfq["budget_limit"] - q["total_price"]),
            available_quantity=float(q["available_quantity"]),
            fulfils_quantity=q["available_quantity"] >= needed,
            delivery_eta=q["delivery_eta"], meets_deadline=q["delivery_eta"] <= rfq["delivery_by"],
            score=None,
        ))
    recommended = next((row["quotation_id"] for row in rows
                        if row["within_budget"] and row["fulfils_quantity"] and row["meets_deadline"]), None)
    return dict(rfq_id=rfq_id, budget_limit=float(rfq["budget_limit"]), currency=rfq["currency"],
                recommended_quotation_id=recommended, rows=rows)
