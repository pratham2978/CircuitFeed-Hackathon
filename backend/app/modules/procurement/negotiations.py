import json
from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.audit.service import append as audit_append
from app.modules.gateway.outbox import enqueue
from app.modules.gateway.schemas import MessageType, NegotiationPayload
from app.modules.identity.auth import BusinessContext
from app.modules.policy.engine import evaluate_and_record
from app.modules.procurement import idempotency
from app.modules.procurement.schemas import NegotiateInput


async def detail(conn: asyncpg.Connection, round_id: UUID, business_id: UUID) -> dict:
    row = await conn.fetchrow(
        "SELECT n.id,n.quotation_id,n.round_number,n.actor_type,n.actor_id,n.action,"
        "n.proposed_price,n.message,n.policy_decision,n.created_at "
        "FROM public.negotiation_rounds n WHERE n.id=$1 "
        "AND (n.buyer_business_id=$2 OR n.supplier_business_id=$2)", round_id, business_id,
    )
    if row is None:
        raise ApiError(404, "NEGOTIATION_NOT_FOUND", "Negotiation round was not found.")
    return dict(id=row["id"], quotation_id=row["quotation_id"], round_number=row["round_number"],
                actor_type=row["actor_type"], actor_name=None, action=row["action"],
                proposed_price=float(row["proposed_price"]), message=row["message"],
                policy_decision="allowed" if row["policy_decision"] else None,
                created_at=row["created_at"])


async def list_rounds(db: asyncpg.Pool, quote_id: UUID, business_id: UUID):
    async with db.acquire(timeout=5) as conn:
        quote = await conn.fetchrow(
            "SELECT business_id,buyer_business_id FROM public.quotations WHERE id=$1", quote_id,
        )
        if quote is None or business_id not in (quote["business_id"], quote["buyer_business_id"]):
            raise ApiError(404, "QUOTATION_NOT_FOUND", "Quotation was not found.")
        ids = await conn.fetch(
            "SELECT id FROM public.negotiation_rounds WHERE quotation_id=$1 "
            "ORDER BY round_number", quote_id,
        )
        return [await detail(conn, row["id"], business_id) for row in ids]


async def negotiate(db: asyncpg.Pool, context: BusinessContext, quote_id: UUID,
                    body: NegotiateInput, key: str | None = None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"quote.negotiate:{quote_id}", key,
                                        body.model_dump(mode="json"))
        if prior is not None:
            return await detail(conn, prior, context.business_id)
        quote = await conn.fetchrow(
            "SELECT id,business_id,buyer_business_id,rfq_id,total_price,status FROM public.quotations "
            "WHERE id=$1 FOR UPDATE", quote_id,
        )
        if quote is None or context.business_id not in (quote["business_id"], quote["buyer_business_id"]):
            raise ApiError(404, "QUOTATION_NOT_FOUND", "Quotation was not found.")
        if quote["status"] not in ("submitted", "negotiating"):
            raise ApiError(409, "QUOTE_NOT_NEGOTIABLE", "Quotation is not open for negotiation.")
        latest = await conn.fetchrow(
            "SELECT round_number,proposed_price FROM public.negotiation_rounds "
            "WHERE quotation_id=$1 ORDER BY round_number DESC LIMIT 1", quote_id,
        )
        round_number = (latest["round_number"] if latest else 0) + 1
        price = body.proposed_price if body.proposed_price is not None else (
            latest["proposed_price"] if latest else quote["total_price"]
        )
        rfq = await conn.fetchrow("SELECT category,status FROM public.rfqs WHERE id=$1", quote["rfq_id"])
        if rfq["status"] in ("cancelled", "awarded", "closed"):
            raise ApiError(409, "RFQ_NOT_OPEN", "RFQ is no longer open.")
        decision = await evaluate_and_record(
            conn, quote["buyer_business_id"], "negotiate", resource_type="quotation",
            resource_id=quote_id, amount=price, category=rfq["category"],
            supplier_id=quote["business_id"], round_number=round_number,
            actor_type=context.actor_type,
            denial_db=db,
        )
        if not decision.allowed:
            raise ApiError(403, "POLICY_DENIED", "Negotiation is blocked by business policy.")
        row = await conn.fetchrow(
            "INSERT INTO public.negotiation_rounds "
            "(business_id,buyer_business_id,supplier_business_id,rfq_id,quotation_id,round_number,"
            "proposed_price,message,action,actor_type,actor_id,policy_version,policy_decision) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb) RETURNING id",
            context.business_id, quote["buyer_business_id"], quote["business_id"],
            quote["rfq_id"], quote_id, round_number, price, body.message, body.action,
            context.actor_type, context.actor_id, decision.policy_version,
            json.dumps(decision.model_dump(mode="json")),
        )
        quote_status = {"counter": "negotiating", "accept": "accepted", "reject": "rejected"}[body.action]
        await conn.execute(
            "UPDATE public.quotations SET status=$2,updated_at=now() WHERE id=$1",
            quote_id, quote_status,
        )
        if body.action == "counter":
            await conn.execute(
                "UPDATE public.rfqs SET status='negotiating',updated_at=now() "
                "WHERE id=$1 AND status IN ('sent','quoted')", quote["rfq_id"],
            )
        recipient = quote["business_id"] if context.business_id == quote["buyer_business_id"] else quote["buyer_business_id"]
        await enqueue(
            conn, context.business_id, recipient, MessageType.NEGOTIATION,
            NegotiationPayload(rfq_id=quote["rfq_id"], quotation_id=quote_id,
                               round_number=round_number, action=body.action, proposed_price=price),
            f"negotiation:{quote_id}:{round_number}", correlation_id=quote["rfq_id"],
        )
        await audit_append(conn, context, f"negotiation.{body.action}", "negotiation", row["id"],
                           {"policy_version": decision.policy_version})
        await idempotency.finish(conn, context.business_id, f"quote.negotiate:{quote_id}", key, row["id"])
        return await detail(conn, row["id"], context.business_id)
