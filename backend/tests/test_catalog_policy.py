import asyncio
import os
from decimal import Decimal
from uuid import uuid4

import asyncpg
import pytest

from app.modules.catalog import repository as catalog
from app.modules.policy import repository as policies
from app.modules.policy.engine import active_policy, evaluate, evaluate_and_record
from app.modules.policy.schemas import PolicyUpdate


def test_policy_engine_budget_supplier_round_and_human_gates():
    from datetime import UTC, datetime
    from app.modules.policy.schemas import PolicyVersion

    allowed_supplier, blocked_supplier = uuid4(), uuid4()
    policy = PolicyVersion(
        business_id=uuid4(), version=3, created_by=None, created_at=datetime.now(UTC),
        max_auto_rfq_budget=Decimal("100"), max_auto_negotiation_budget=Decimal("50"),
        max_negotiation_rounds=2, require_human_po_approval=True,
        require_human_payment_approval=True, allowed_categories=["produce"],
        allowed_supplier_business_ids=[allowed_supplier],
        blocked_supplier_business_ids=[blocked_supplier],
    )
    ok = evaluate(policy, "rfq_send", amount=Decimal("100"), category="produce",
                  supplier_id=allowed_supplier)
    assert ok.allowed and ok.policy_version == 3
    assert not evaluate(policy, "rfq_send", amount=Decimal("100.01"), category="produce").allowed
    assert not evaluate(policy, "rfq_send", amount=Decimal("10"), category="other").allowed
    assert not evaluate(policy, "rfq_send", amount=Decimal("10"), supplier_id=blocked_supplier).allowed
    assert not evaluate(policy, "negotiate", amount=Decimal("20"), round_number=3).allowed
    assert not evaluate(policy, "approval_decide", actor_type="agent").allowed
    assert evaluate(policy, "po_create", actor_type="agent").approval_required
    assert not evaluate(policy, "po_create", actor_type="agent").allowed


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_live_catalog_and_policy_versions():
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
            pool = Pool(conn)
            user = uuid4()
            await conn.execute("INSERT INTO auth.users (id) VALUES ($1)", user)
            supplier = await conn.fetchval(
                "INSERT INTO public.businesses (name,category,location,contact_email) "
                "VALUES ('Catalog Fixture','produce','Pune','catalog@example.test') RETURNING id"
            )
            other = await conn.fetchval(
                "INSERT INTO public.businesses (name,category,location,contact_email) "
                "VALUES ('Other Fixture','produce','Pune','other@example.test') RETURNING id"
            )
            initial = await active_policy(pool, supplier)
            assert initial.version == 1
            body = PolicyUpdate(
                max_auto_rfq_budget=Decimal("500"),
                max_auto_negotiation_budget=Decimal("100"), max_negotiation_rounds=2,
                allowed_categories=["produce"], allowed_supplier_business_ids=[other],
            )
            current = await policies.update(pool, supplier, user, body)
            assert current.version == 2
            assert (await active_policy(pool, supplier)).max_auto_rfq_budget == 500
            assert await conn.fetchval(
                "SELECT count(*) FROM public.policy_versions WHERE business_id=$1", supplier,
            ) == 2
            with pytest.raises(asyncpg.ObjectNotInPrerequisiteStateError):
                async with conn.transaction():
                    await conn.execute(
                        "UPDATE public.policy_versions SET max_auto_rfq_budget=1 WHERE business_id=$1",
                        supplier,
                    )
            decision = await evaluate_and_record(
                conn, supplier, "rfq_send", amount=Decimal("600"), category="produce",
                supplier_id=other,
            )
            assert not decision.allowed and decision.policy_version == 2
            assert await conn.fetchval(
                "SELECT count(*) FROM public.policy_decisions WHERE business_id=$1", supplier,
            ) == 1

            values = dict(sku="ONION-1", name="Onions", category="produce", description=None,
                          unit="kg", unit_price=Decimal("20.50"), currency="INR",
                          available_quantity=Decimal("50"), capacity_quantity=Decimal("100"),
                          minimum_order_quantity=Decimal("5"), delivery_regions=["Pune"], status="active")
            item = await catalog.create(pool, supplier, values)
            own, total = await catalog.list_items(pool, supplier, True, "produce", 20, 0)
            assert total == 1 and own[0]["id"] == item["id"]
            assert (await catalog.update(pool, supplier, item["id"],
                                         {"available_quantity": Decimal("40")}))["available_quantity"] == 40
            from app.core.errors import ApiError
            with pytest.raises(ApiError) as cross_tenant:
                await catalog.update(pool, other, item["id"], {"name": "Stolen"})
            assert cross_tenant.value.status == 404
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
