import asyncio
import os
from uuid import uuid4

import asyncpg
import pytest

from app.core.errors import ApiError
from app.modules.gateway import outbox
from app.modules.gateway.schemas import MessageType, RFQPayload


@pytest.mark.skipif(not os.getenv("KAVACH_TEST_DATABASE_URL"), reason="local migrated Supabase required")
def test_live_outbox_idempotency_claim_delivery_and_dead_letter():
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
            business_ids = []
            for name in ("Sender", "Recipient"):
                business_ids.append(await conn.fetchval(
                    "INSERT INTO public.businesses (name,category,location,contact_email) "
                    "VALUES ($1,'supply','Pune','outbox@example.test') RETURNING id", name,
                ))
            sender, recipient = business_ids
            payload = RFQPayload(rfq_id=uuid4(), title="Onions", category="produce")
            first = await outbox.enqueue(conn, sender, recipient, MessageType.RFQ, payload, "rfq-send-1")
            replay = await outbox.enqueue(conn, sender, recipient, MessageType.RFQ, payload, "rfq-send-1")
            assert replay["id"] == first["id"]
            with pytest.raises(ApiError) as mismatch:
                await outbox.enqueue(conn, sender, recipient, MessageType.RFQ,
                                     payload.model_copy(update={"title": "Changed"}), "rfq-send-1")
            assert mismatch.value.status == 409
            worker, stranger = uuid4(), uuid4()
            claimed = await outbox.claim(pool, worker)
            assert [row["id"] for row in claimed] == [first["id"]]
            assert await outbox.claim(pool, stranger) == []
            assert not await outbox.acknowledge(pool, first["id"], stranger)
            assert await outbox.acknowledge(pool, first["id"], worker)
            assert not await outbox.acknowledge(pool, first["id"], worker)
            assert [row["id"] for row in await outbox.inbound(pool, recipient)] == [first["id"]]
            assert await outbox.inbound(pool, sender) == []

            second = await outbox.enqueue(conn, sender, recipient, MessageType.RFQ,
                                          payload.model_copy(update={"rfq_id": uuid4()}), "rfq-send-2")
            assert len(await outbox.claim(pool, worker, max_attempts=2)) == 1
            assert await outbox.fail(pool, second["id"], worker, "Temporary failure", max_attempts=2)
            assert await conn.fetchval(
                "SELECT status FROM public.commercial_messages WHERE id=$1", second["id"],
            ) == "retry"
            await conn.execute("UPDATE public.commercial_messages SET available_at=now() WHERE id=$1", second["id"])
            assert len(await outbox.claim(pool, worker, max_attempts=2)) == 1
            assert await outbox.fail(pool, second["id"], worker, "Permanent failure", max_attempts=2)
            assert await conn.fetchval(
                "SELECT status FROM public.commercial_messages WHERE id=$1", second["id"],
            ) == "dead"
            assert [row["id"] for row in await outbox.inbound(pool, recipient)] == [first["id"]]
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
