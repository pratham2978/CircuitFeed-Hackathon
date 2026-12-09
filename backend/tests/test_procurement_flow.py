import asyncio
import os
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import asyncpg
import pytest

from app.core.errors import ApiError
from app.modules.gateway import outbox
from app.modules.identity.auth import BusinessContext
from app.modules.identity.schemas import Scope
from app.modules.procurement import approvals, negotiations, quotations, rfqs
from app.modules.procurement.schemas import (
    NegotiateInput, QuoteItemInput, QuoteSubmit, QuoteUpdate, RfqCreate, RfqItemInput, RfqSend,
)


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_live_buyer_to_supplier_order_and_isolation():
    class Pool:
        def __init__(self, conn):
            self.conn = conn

        def acquire(self, *, timeout):
            return self

        async def __aenter__(self):
            return self.conn

        async def __aexit__(self, *_):
            return None

        def __getattr__(self, name):
            return getattr(self.conn, name)

    async def run():
        conn = await asyncpg.connect(os.environ["KAVACH_TEST_DATABASE_URL"])
        tx = conn.transaction()
        try:
            await tx.start()
            db = Pool(conn)
            buyer_user, supplier_user = uuid4(), uuid4()
            await conn.execute("INSERT INTO auth.users (id) VALUES ($1),($2)", buyer_user, supplier_user)
            ids = []
            for name in ("Buyer Fixture", "Supplier Fixture", "Outsider Fixture"):
                ids.append(await conn.fetchval(
                    "INSERT INTO public.businesses (name,category,location,contact_email) "
                    "VALUES ($1,'produce','Pune','flow@example.test') RETURNING id", name,
                ))
            buyer_id, supplier_id, outsider_id = ids
            buyer = BusinessContext(buyer_id, frozenset(Scope), user_id=buyer_user)
            supplier = BusinessContext(supplier_id, frozenset(Scope), user_id=supplier_user)
            draft = await rfqs.create(db, buyer, RfqCreate(
                title="50 kg onions", category="produce", budget_limit=Decimal("2000"),
                delivery_by=datetime.now(UTC) + timedelta(days=2), delivery_location="Pune",
                items=[RfqItemInput(name="Onions", quantity=Decimal("50"), unit="kg")],
            ), "create-onions")
            replay = await rfqs.create(db, buyer, RfqCreate(
                title="50 kg onions", category="produce", budget_limit=Decimal("2000"),
                delivery_by=draft["delivery_by"], delivery_location="Pune",
                items=[RfqItemInput(name="Onions", quantity=Decimal("50"), unit="kg")],
            ), "create-onions")
            assert replay["id"] == draft["id"]
            assert draft["status"] == "draft"
            with pytest.raises(ApiError) as hidden:
                await rfqs.detail(db, draft["id"], supplier_id)
            assert hidden.value.status == 404
            sent = await rfqs.send(db, buyer, draft["id"],
                                   RfqSend(supplier_business_ids=[supplier_id]), "send-onions")
            assert sent["status"] == "sent" and sent["recipients"][0]["business_id"] == supplier_id
            inbound, count = await rfqs.list_rfqs(db, supplier_id, "inbound", 20, 0)
            assert count == 1 and inbound[0]["id"] == draft["id"]
            with pytest.raises(ApiError):
                await rfqs.detail(db, draft["id"], outsider_id)
            quote = await quotations.submit(db, supplier, draft["id"], QuoteSubmit(
                total_price=Decimal("1900"), currency="INR", available_quantity=Decimal("50"),
                delivery_eta=datetime.now(UTC) + timedelta(days=1),
                valid_until=datetime.now(UTC) + timedelta(days=3),
                items=[QuoteItemInput(name="Onions", quantity=Decimal("50"), unit="kg",
                                      unit_price=Decimal("38"))],
            ), "quote-onions")
            with pytest.raises(ApiError) as invalid_price:
                await quotations.update(db, supplier, quote["id"],
                                        QuoteUpdate(total_price=Decimal("1")), "bad-price")
            assert invalid_price.value.status == 422
            updated = await quotations.update(db, supplier, quote["id"], QuoteUpdate(
                total_price=Decimal("1900"),
                items=[QuoteItemInput(name="Onions", quantity=Decimal("50"), unit="kg",
                                      unit_price=Decimal("38"))],
            ), "update-onions")
            assert updated["total_price"] == 1900
            comparison = await quotations.compare(db, draft["id"], buyer_id)
            assert comparison["recommended_quotation_id"] == quote["id"]
            with pytest.raises(ApiError):
                await quotations.compare(db, draft["id"], outsider_id)
            counter = await negotiations.negotiate(db, buyer, quote["id"], NegotiateInput(
                action="counter", proposed_price=Decimal("1800"), message="Can you do 1800?"
            ), "counter-onions")
            assert counter["round_number"] == 1
            accepted = await negotiations.negotiate(db, supplier, quote["id"], NegotiateInput(
                action="accept", message="Accepted"
            ), "accept-onions")
            assert accepted["proposed_price"] == 1800
            approval = await approvals.request(db, buyer, quote["id"], "approval-onions")
            assert approval["status"] == "pending" and approval["amount"] == 1800
            with pytest.raises(ApiError) as agent_denied:
                await approvals.decide(db, BusinessContext(buyer_id, frozenset(Scope), agent_id=uuid4()),
                                       approval["id"], approve=True, comment="AI approval")
            assert agent_denied.value.status == 403
            decided = await approvals.decide(db, buyer, approval["id"], approve=True,
                                             comment="Approved", key="approve-onions")
            assert decided["status"] == "approved"
            po = await approvals.purchase_order_detail(db, decided["purchase_order_id"], buyer_id)
            assert po["total_amount"] == 1800 and po["supplier_business_id"] == supplier_id
            assert (await approvals.purchase_order_detail(db, po["id"], supplier_id))["id"] == po["id"]
            with pytest.raises(ApiError):
                await approvals.purchase_order_detail(db, po["id"], outsider_id)
            assert await conn.fetchval(
                "SELECT count(*) FROM public.audit_logs WHERE business_id=$1 AND action='purchase_order.created'",
                buyer_id,
            ) == 1
            worker = uuid4()
            rows = await outbox.claim(db, worker, limit=20)
            assert len(rows) >= 5
            for row in rows:
                assert await outbox.acknowledge(db, row["id"], worker)
            assert len(await outbox.inbound(db, supplier_id)) >= 3
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
