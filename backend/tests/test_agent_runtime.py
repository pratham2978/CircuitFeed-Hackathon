import asyncio
import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import asyncpg
import pytest

from app.modules.agents import runtime
from app.modules.agents.runtime_schemas import ConfigurationInput, RunInput


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_hosted_agents_complete_transaction_and_recover():
    class Pool:
        def __init__(self, conn): self.conn = conn
        def acquire(self, *, timeout): return self
        async def __aenter__(self): return self.conn
        async def __aexit__(self, *_): return None
        def __getattr__(self, name): return getattr(self.conn, name)

    class Provider:
        def __init__(self, output): self.output = output
        async def generate(self, *_): return self.output, 100, 100

    class FailingProvider:
        async def generate(self, *_): raise TimeoutError("model timeout")

    async def run():
        conn = await asyncpg.connect(os.environ["KAVACH_TEST_DATABASE_URL"])
        tx = conn.transaction()
        try:
            await tx.start()
            db = Pool(conn)
            ids = []
            for name in ("Hosted Buyer", "Hosted Supplier"):
                ids.append(await conn.fetchval(
                    "INSERT INTO public.businesses (name,category,location,contact_email) "
                    "VALUES ($1,'produce','Pune','agents@example.test') RETURNING id", name))
            buyer, supplier = ids
            buyer_agent = await conn.fetchval(
                "INSERT INTO public.agents (business_id,name,role,hosting_mode) "
                "VALUES ($1,'Buyer','buyer','hosted') RETURNING id", buyer)
            supplier_agent = await conn.fetchval(
                "INSERT INTO public.agents (business_id,name,role,hosting_mode) "
                "VALUES ($1,'Supplier','supplier','hosted') RETURNING id", supplier)
            await conn.execute(
                "INSERT INTO public.supplier_catalog_items "
                "(business_id,sku,name,category,unit,unit_price,currency,available_quantity,"
                "capacity_quantity,minimum_order_quantity,delivery_regions) "
                "VALUES ($1,'ONION-1','Onions','produce','kg',38,'INR',50,50,1,ARRAY['Pune'])",
                supplier)
            config = ConfigurationInput(provider="groq", model="test", instructions="Respond in JSON")
            await runtime.configure(db, buyer, buyer_agent, config)
            await runtime.configure(db, supplier, supplier_agent, config)
            requested = RunInput(prompt="Buy onions")
            queued = await runtime.enqueue(db, buyer, buyer_agent, requested, "buyer-onions")
            replay = await runtime.enqueue(db, buyer, buyer_agent, requested, "buyer-onions")
            assert replay["id"] == queued["id"]
            buyer_output = {
                "title": "50 kg onions", "category": "produce", "budget_limit": "2000",
                "currency": "INR", "delivery_by": (datetime.now(UTC)+timedelta(days=2)).isoformat(),
                "delivery_location": "Pune", "items": [{"name": "Onions", "quantity": "50", "unit": "kg"}],
                "supplier_business_ids": [str(supplier)],
            }
            assert await runtime.run_once(db, None, Provider(buyer_output)) == queued["id"]
            completed = await runtime.get(db, buyer, queued["id"])
            assert completed["status"] == "completed"
            rfq_id = completed["result"]["resource_id"]
            inbound = await conn.fetchval(
                "SELECT count(*) FROM public.rfq_recipients WHERE rfq_id=$1 AND status='sent'",
                __import__("uuid").UUID(rfq_id))
            assert inbound == 1
            quote_run = await runtime.enqueue(db, supplier, supplier_agent,
                                              RunInput(prompt="Quote onions", rfq_id=rfq_id), "quote-onions")
            supplier_output = {
                "total_price": "1900", "currency": "INR", "available_quantity": "50",
                "delivery_eta": (datetime.now(UTC)+timedelta(days=1)).isoformat(),
                "valid_until": (datetime.now(UTC)+timedelta(days=3)).isoformat(),
                "items": [{"name": "Onions", "quantity": "50", "unit": "kg", "unit_price": "38"}],
            }
            await runtime.run_once(db, None, Provider(supplier_output))
            assert (await runtime.get(db, supplier, quote_run["id"]))["status"] == "completed"
            assert await conn.fetchval("SELECT count(*) FROM public.quotations WHERE rfq_id=$1",
                                       __import__("uuid").UUID(rfq_id)) == 1
            unsafe = await runtime.enqueue(db, supplier, supplier_agent,
                                           RunInput(prompt="Overstate stock", rfq_id=rfq_id), "unsafe-stock")
            await runtime.run_once(db, None, Provider({**supplier_output, "available_quantity": "500"}))
            assert (await runtime.get(db, supplier, unsafe["id"]))["error_code"] == "CATALOG_CAPACITY_EXCEEDED"
            cancelled = await runtime.enqueue(db, buyer, buyer_agent, RunInput(prompt="Cancel"), "cancel")
            assert (await runtime.cancel(db, buyer, cancelled["id"]))["status"] == "cancelled"
            assert await runtime.run_once(db, None, Provider(buyer_output)) is None
            recovering = await runtime.enqueue(db, buyer, buyer_agent,
                                               RunInput(prompt="Retry onions"), "retry")
            await runtime.run_once(db, None, FailingProvider())
            assert (await runtime.get(db, buyer, recovering["id"]))["status"] == "queued"
            await runtime.run_once(db, None, Provider(buyer_output))
            assert (await runtime.get(db, buyer, recovering["id"]))["status"] == "completed"
            malformed = await runtime.enqueue(db, buyer, buyer_agent,
                                              RunInput(prompt="Malformed plan"), "malformed")
            await runtime.run_once(db, None, Provider({"title": "missing fields"}))
            assert (await runtime.get(db, buyer, malformed["id"]))["error_code"] == "PLAN_INVALID"
            await runtime.configure(db, buyer, buyer_agent, ConfigurationInput(
                provider="groq", model="test", instructions="Respond in JSON",
                max_cost_usd="0.000001"))
            costly = await runtime.enqueue(db, buyer, buyer_agent,
                                           RunInput(prompt="Cost limit"), "cost")
            await runtime.run_once(db, None, Provider(buyer_output))
            assert (await runtime.get(db, buyer, costly["id"]))["error_code"] == "COST_LIMIT_EXCEEDED"
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
