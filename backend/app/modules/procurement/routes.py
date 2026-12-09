from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query

from app.core.database import Database
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.schemas import Scope
from app.modules.procurement import approvals, negotiations, quotations, rfqs
from app.modules.procurement.schemas import (
    ApprovalDecisionInput, ApprovalRejectInput, NegotiateInput, QuoteSubmit,
    QuoteUpdate, RfqCreate, RfqSend, RfqUpdate,
)

router = APIRouter(tags=["procurement"])
RfqRead = Annotated[BusinessContext, Depends(require_scopes(Scope.RFQS_READ))]
RfqWrite = Annotated[BusinessContext, Depends(require_scopes(Scope.RFQS_WRITE))]
QuoteRead = Annotated[BusinessContext, Depends(require_scopes(Scope.QUOTATIONS_READ))]
QuoteWrite = Annotated[BusinessContext, Depends(require_scopes(Scope.QUOTATIONS_WRITE))]
Negotiate = Annotated[BusinessContext, Depends(require_scopes(Scope.NEGOTIATIONS_WRITE))]
ApprovalRead = Annotated[BusinessContext, Depends(require_scopes(Scope.APPROVALS_READ))]
ApprovalDecide = Annotated[BusinessContext, Depends(require_scopes(Scope.APPROVALS_DECIDE))]
OrderRead = Annotated[BusinessContext, Depends(require_scopes(Scope.ORDERS_READ))]
IdempotencyKey = Annotated[str | None, Header(alias="Idempotency-Key", max_length=200)]


@router.post("/rfqs", status_code=201)
async def create_rfq(body: RfqCreate, identity: RfqWrite, db: Database,
                     idempotency_key: IdempotencyKey = None) -> dict:
    return await rfqs.create(db, identity, body, idempotency_key)


@router.get("/rfqs")
async def list_rfqs(identity: RfqRead, db: Database,
                    direction: Literal["outbound", "inbound"] = "outbound",
                    limit: int = Query(default=20, ge=1, le=100),
                    offset: int = Query(default=0, ge=0)) -> dict:
    items, total = await rfqs.list_rfqs(db, identity.business_id, direction, limit, offset)
    return {"items": items, "total": total}


@router.get("/rfqs/{rfq_id}")
async def get_rfq(rfq_id: UUID, identity: RfqRead, db: Database) -> dict:
    return await rfqs.detail(db, rfq_id, identity.business_id)


@router.patch("/rfqs/{rfq_id}")
async def update_rfq(rfq_id: UUID, body: RfqUpdate, identity: RfqWrite, db: Database,
                     idempotency_key: IdempotencyKey = None) -> dict:
    return await rfqs.update(db, identity, rfq_id, body, idempotency_key)


@router.post("/rfqs/{rfq_id}/send")
async def send_rfq(rfq_id: UUID, body: RfqSend, identity: RfqWrite, db: Database,
                   idempotency_key: IdempotencyKey = None) -> dict:
    return await rfqs.send(db, identity, rfq_id, body, idempotency_key)


@router.post("/rfqs/{rfq_id}/cancel")
async def cancel_rfq(rfq_id: UUID, identity: RfqWrite, db: Database,
                     idempotency_key: IdempotencyKey = None) -> dict:
    return await rfqs.cancel(db, identity, rfq_id, idempotency_key)


@router.post("/rfqs/{rfq_id}/quotations", status_code=201)
async def submit_quotation(rfq_id: UUID, body: QuoteSubmit, identity: QuoteWrite,
                           db: Database, idempotency_key: IdempotencyKey = None) -> dict:
    return await quotations.submit(db, identity, rfq_id, body, idempotency_key)


@router.get("/rfqs/{rfq_id}/quotations")
async def list_quotations(rfq_id: UUID, identity: QuoteRead, db: Database,
                          limit: int = Query(default=20, ge=1, le=100),
                          offset: int = Query(default=0, ge=0)) -> dict:
    items, total = await quotations.list_for_rfq(db, rfq_id, identity.business_id, limit, offset)
    return {"items": items, "total": total}


@router.get("/quotations/{quotation_id}")
async def get_quotation(quotation_id: UUID, identity: QuoteRead, db: Database) -> dict:
    return await quotations.detail(db, quotation_id, identity.business_id)


@router.patch("/quotations/{quotation_id}")
async def update_quotation(quotation_id: UUID, body: QuoteUpdate, identity: QuoteWrite,
                           db: Database, idempotency_key: IdempotencyKey = None) -> dict:
    return await quotations.update(db, identity, quotation_id, body, idempotency_key)


@router.post("/quotations/{quotation_id}/withdraw")
async def withdraw_quotation(quotation_id: UUID, identity: QuoteWrite, db: Database,
                             idempotency_key: IdempotencyKey = None) -> dict:
    return await quotations.withdraw(db, identity, quotation_id, idempotency_key)


@router.get("/rfqs/{rfq_id}/comparison")
async def compare_quotations(rfq_id: UUID, identity: QuoteRead, db: Database) -> dict:
    return await quotations.compare(db, rfq_id, identity.business_id)


@router.post("/quotations/{quotation_id}/negotiate")
async def negotiate_quotation(quotation_id: UUID, body: NegotiateInput,
                              identity: Negotiate, db: Database,
                              idempotency_key: IdempotencyKey = None) -> dict:
    return await negotiations.negotiate(db, identity, quotation_id, body, idempotency_key)


@router.get("/quotations/{quotation_id}/negotiations")
async def list_negotiations(quotation_id: UUID, identity: QuoteRead, db: Database) -> dict:
    items = await negotiations.list_rounds(db, quotation_id, identity.business_id)
    return {"items": items, "total": len(items)}


@router.post("/quotations/{quotation_id}/request-approval", status_code=201)
async def request_approval(quotation_id: UUID, identity: RfqWrite, db: Database,
                           idempotency_key: IdempotencyKey = None) -> dict:
    return await approvals.request(db, identity, quotation_id, idempotency_key)


@router.get("/approvals")
async def list_approvals(identity: ApprovalRead, db: Database,
                         status: Literal["pending", "approved", "rejected"] | None = None,
                         limit: int = Query(default=20, ge=1, le=100),
                         offset: int = Query(default=0, ge=0)) -> dict:
    items, total = await approvals.list_approvals(db, identity.business_id, status, limit, offset)
    return {"items": items, "total": total}


@router.post("/approvals/{approval_id}/approve")
async def approve_order(approval_id: UUID, body: ApprovalDecisionInput, identity: ApprovalDecide,
                        db: Database, idempotency_key: IdempotencyKey = None) -> dict:
    return await approvals.decide(db, identity, approval_id, approve=True,
                                  comment=body.comment, key=idempotency_key)


@router.post("/approvals/{approval_id}/reject")
async def reject_order(approval_id: UUID, body: ApprovalRejectInput, identity: ApprovalDecide,
                       db: Database, idempotency_key: IdempotencyKey = None) -> dict:
    return await approvals.decide(db, identity, approval_id, approve=False,
                                  comment=body.reason, key=idempotency_key)


@router.get("/purchase-orders")
async def list_purchase_orders(identity: OrderRead, db: Database,
                               limit: int = Query(default=20, ge=1, le=100),
                               offset: int = Query(default=0, ge=0)) -> dict:
    items, total = await approvals.list_purchase_orders(db, identity.business_id, limit, offset)
    return {"items": items, "total": total}


@router.get("/purchase-orders/{order_id}")
async def get_purchase_order(order_id: UUID, identity: OrderRead, db: Database) -> dict:
    return await approvals.purchase_order_detail(db, order_id, identity.business_id)
