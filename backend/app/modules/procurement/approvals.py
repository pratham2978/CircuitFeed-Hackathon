import json
from datetime import UTC, datetime
from uuid import UUID, uuid4

import asyncpg

from app.core.errors import ApiError
from app.modules.audit.service import append as audit_append
from app.modules.gateway.outbox import enqueue
from app.modules.gateway.schemas import ApprovalPayload, MessageType, PurchaseOrderPayload
from app.modules.identity.auth import BusinessContext
from app.modules.policy.engine import evaluate_and_record
from app.modules.procurement import idempotency


async def approval_detail(conn: asyncpg.Connection, approval_id: UUID, buyer_id: UUID) -> dict:
    row = await conn.fetchrow(
        "SELECT a.id,a.business_id,a.supplier_business_id,a.rfq_id,a.quotation_id,a.status,"
        "a.agreed_price,a.currency,a.decided_by,a.decided_at,a.comment,a.created_at,"
        "a.requested_by_type,a.requested_by_id,a.policy_checks,r.title AS rfq_title,"
        "b.name AS supplier_business_name,p.id AS purchase_order_id "
        "FROM public.approvals a JOIN public.rfqs r ON r.id=a.rfq_id "
        "JOIN public.businesses b ON b.id=a.supplier_business_id "
        "LEFT JOIN public.purchase_orders p ON p.approval_id=a.id "
        "WHERE a.id=$1 AND a.business_id=$2", approval_id, buyer_id,
    )
    if row is None:
        raise ApiError(404, "APPROVAL_NOT_FOUND", "Approval request was not found.")
    return dict(
        id=row["id"], business_id=row["business_id"], quotation_id=row["quotation_id"],
        rfq_id=row["rfq_id"], rfq_title=row["rfq_title"],
        supplier_business_name=row["supplier_business_name"], amount=float(row["agreed_price"]),
        currency=row["currency"], status=row["status"],
        policy_checks=json.loads(row["policy_checks"]) if isinstance(row["policy_checks"], str) else row["policy_checks"],
        requested_by=str(row["requested_by_id"]) if row["requested_by_id"] else None,
        requested_at=row["created_at"], decided_at=row["decided_at"],
        decided_by=str(row["decided_by"]) if row["decided_by"] else None,
        comment=row["comment"] if row["status"] == "approved" else None,
        reason=row["comment"] if row["status"] == "rejected" else None,
        purchase_order_id=row["purchase_order_id"],
    )


async def list_approvals(db: asyncpg.Pool, buyer_id: UUID, status: str | None, limit: int, offset: int):
    where = "WHERE business_id=$1 AND ($2::text IS NULL OR status=$2)"
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(f"SELECT count(*) FROM public.approvals {where}", buyer_id, status)
        rows = await conn.fetch(
            f"SELECT id FROM public.approvals {where} ORDER BY created_at DESC,id DESC "
            "LIMIT $3 OFFSET $4", buyer_id, status, limit, offset,
        )
        return [await approval_detail(conn, row["id"], buyer_id) for row in rows], total


async def request(db: asyncpg.Pool, context: BusinessContext, quote_id: UUID,
                  key: str | None = None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, f"approval.request:{quote_id}", key, {})
        if prior is not None:
            return await approval_detail(conn, prior, context.business_id)
        quote = await conn.fetchrow(
            "SELECT business_id,buyer_business_id,rfq_id,total_price,currency,status,valid_until "
            "FROM public.quotations WHERE id=$1 FOR UPDATE", quote_id,
        )
        if quote is None or quote["buyer_business_id"] != context.business_id:
            raise ApiError(404, "QUOTATION_NOT_FOUND", "Quotation was not found.")
        if quote["status"] not in ("submitted", "accepted", "negotiating"):
            raise ApiError(409, "QUOTE_NOT_APPROVABLE", "Quotation cannot be submitted for approval.")
        if quote["valid_until"] <= datetime.now(UTC):
            raise ApiError(409, "QUOTE_EXPIRED", "Quotation has expired.")
        rfq = await conn.fetchrow(
            "SELECT status,category FROM public.rfqs WHERE id=$1 FOR UPDATE", quote["rfq_id"],
        )
        if rfq["status"] not in ("quoted", "negotiating", "sent"):
            raise ApiError(409, "RFQ_NOT_OPEN", "RFQ is not open for approval.")
        latest = await conn.fetchrow(
            "SELECT proposed_price,action FROM public.negotiation_rounds "
            "WHERE quotation_id=$1 ORDER BY round_number DESC LIMIT 1", quote_id,
        )
        agreed_price = latest["proposed_price"] if latest and latest["action"] == "accept" else quote["total_price"]
        decision = await evaluate_and_record(
            conn, context.business_id, "po_create", resource_type="quotation", resource_id=quote_id,
            amount=agreed_price, category=rfq["category"], supplier_id=quote["business_id"],
            actor_type=context.actor_type,
        )
        # An agent may request review, but must not make the human decision.
        if any(not rule.passed for rule in decision.rules if rule.rule != "human_approval_gate"):
            raise ApiError(403, "POLICY_DENIED", "Purchase request is blocked by business policy.")
        existing = await conn.fetchval(
            "SELECT id FROM public.approvals WHERE quotation_id=$1 AND status IN ('pending','approved')",
            quote_id,
        )
        if existing:
            return await approval_detail(conn, existing, context.business_id)
        row = await conn.fetchrow(
            "INSERT INTO public.approvals "
            "(business_id,supplier_business_id,rfq_id,quotation_id,agreed_price,currency,"
            "requested_by_type,requested_by_id,policy_version,policy_checks) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) RETURNING id",
            context.business_id, quote["business_id"], quote["rfq_id"], quote_id,
            agreed_price, quote["currency"], context.actor_type, context.actor_id,
            decision.policy_version, json.dumps([r.model_dump() for r in decision.rules]),
        )
        await conn.execute(
            "UPDATE public.rfqs SET status='pending_approval',updated_at=now() WHERE id=$1",
            quote["rfq_id"],
        )
        await enqueue(
            conn, context.business_id, quote["business_id"], MessageType.APPROVAL,
            ApprovalPayload(rfq_id=quote["rfq_id"], quotation_id=quote_id,
                            approval_id=row["id"], status="pending"),
            f"approval:{row['id']}:pending", correlation_id=quote["rfq_id"],
        )
        await audit_append(conn, context, "approval.requested", "approval", row["id"],
                           {"policy_version": decision.policy_version})
        await idempotency.finish(conn, context.business_id, f"approval.request:{quote_id}", key, row["id"])
        return await approval_detail(conn, row["id"], context.business_id)


async def decide(db: asyncpg.Pool, context: BusinessContext, approval_id: UUID,
                 *, approve: bool, comment: str, key: str | None = None) -> dict:
    if context.user_id is None or context.agent_id is not None:
        raise ApiError(403, "HUMAN_REQUIRED", "A dashboard human must decide approvals.")
    operation = f"approval.{'approve' if approve else 'reject'}:{approval_id}"
    async with db.acquire(timeout=5) as conn, conn.transaction():
        prior = await idempotency.begin(conn, context.business_id, operation, key,
                                        {"comment": comment})
        if prior is not None:
            return await approval_detail(conn, prior, context.business_id)
        row = await conn.fetchrow(
            "SELECT id,business_id,supplier_business_id,rfq_id,quotation_id,agreed_price,"
            "currency,status FROM public.approvals WHERE id=$1 AND business_id=$2 FOR UPDATE",
            approval_id, context.business_id,
        )
        if row is None:
            raise ApiError(404, "APPROVAL_NOT_FOUND", "Approval request was not found.")
        if row["status"] != "pending":
            raise ApiError(409, "APPROVAL_ALREADY_DECIDED", "Approval was already decided.")
        decision = await evaluate_and_record(
            conn, context.business_id, "approval_decide", resource_type="approval",
            resource_id=approval_id, actor_type=context.actor_type,
        )
        if not decision.allowed:
            raise ApiError(403, "POLICY_DENIED", "Approval decision is blocked by policy.")
        status = "approved" if approve else "rejected"
        await conn.execute(
            "UPDATE public.approvals SET status=$2,decided_by=$3,decided_at=now(),comment=$4 "
            "WHERE id=$1", approval_id, status, context.user_id, comment,
        )
        if approve:
            po_id = uuid4()
            audit_id = await audit_append(conn, context, "purchase_order.created", "purchase_order",
                                          po_id, {"approval_id": str(approval_id)})
            po = await conn.fetchrow(
                "INSERT INTO public.purchase_orders "
                "(id,business_id,supplier_business_id,rfq_id,quotation_id,approval_id,audit_log_id,"
                "total_price,currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
                po_id, context.business_id, row["supplier_business_id"], row["rfq_id"],
                row["quotation_id"], approval_id, audit_id, row["agreed_price"], row["currency"],
            )
            await conn.execute(
                "UPDATE public.rfqs SET status='awarded',updated_at=now() WHERE id=$1", row["rfq_id"],
            )
            await conn.execute(
                "UPDATE public.quotations SET status='accepted',updated_at=now() WHERE id=$1",
                row["quotation_id"],
            )
            await enqueue(
                conn, context.business_id, row["supplier_business_id"], MessageType.PURCHASE_ORDER,
                PurchaseOrderPayload(purchase_order_id=po["id"], rfq_id=row["rfq_id"],
                                     quotation_id=row["quotation_id"], total_price=row["agreed_price"],
                                     currency=row["currency"]),
                f"purchase_order:{po['id']}", correlation_id=row["rfq_id"],
            )
        else:
            await conn.execute(
                "UPDATE public.rfqs SET status='quoted',updated_at=now() "
                "WHERE id=$1 AND status='pending_approval'", row["rfq_id"],
            )
        await enqueue(
            conn, context.business_id, row["supplier_business_id"], MessageType.APPROVAL,
            ApprovalPayload(rfq_id=row["rfq_id"], quotation_id=row["quotation_id"],
                            approval_id=approval_id, status=status),
            f"approval:{approval_id}:{status}", correlation_id=row["rfq_id"],
        )
        await audit_append(conn, context, f"approval.{status}", "approval", approval_id)
        await idempotency.finish(conn, context.business_id, operation, key, approval_id)
        return await approval_detail(conn, approval_id, context.business_id)


async def purchase_order_detail(conn: asyncpg.Connection, order_id: UUID, business_id: UUID) -> dict:
    row = await conn.fetchrow(
        "SELECT p.id,p.business_id,p.supplier_business_id,p.rfq_id,p.quotation_id,"
        "p.approval_id,p.audit_log_id,p.total_price,p.currency,p.status,p.created_at,"
        "b.name AS supplier_business_name FROM public.purchase_orders p "
        "JOIN public.businesses b ON b.id=p.supplier_business_id "
        "WHERE p.id=$1 AND (p.business_id=$2 OR p.supplier_business_id=$2)",
        order_id, business_id,
    )
    if row is None:
        raise ApiError(404, "ORDER_NOT_FOUND", "Purchase order was not found.")
    return dict(id=row["id"], po_number=None, rfq_id=row["rfq_id"],
                quotation_id=row["quotation_id"], approval_id=row["approval_id"],
                buyer_business_id=row["business_id"], supplier_business_id=row["supplier_business_id"],
                supplier_business_name=row["supplier_business_name"],
                total_amount=float(row["total_price"]), currency=row["currency"],
                status=row["status"], audit_log_id=row["audit_log_id"], created_at=row["created_at"])


async def list_purchase_orders(db: asyncpg.Pool, business_id: UUID, limit: int, offset: int):
    where = "WHERE business_id=$1 OR supplier_business_id=$1"
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(f"SELECT count(*) FROM public.purchase_orders {where}", business_id)
        ids = await conn.fetch(
            f"SELECT id FROM public.purchase_orders {where} ORDER BY created_at DESC,id DESC "
            "LIMIT $2 OFFSET $3", business_id, limit, offset,
        )
        return [await purchase_order_detail(conn, row["id"], business_id) for row in ids], total
