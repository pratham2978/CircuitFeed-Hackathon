import asyncio
import os
from uuid import uuid4

import asyncpg
import pytest

from app.core.errors import ApiError
from app.modules.businesses import repository as business_repository
from app.modules.identity import repository
from app.modules.identity.keys import generate_key, hash_key

TEST_DATABASE_URL = os.getenv("KAVACH_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="local migrated Supabase test database required")


class TransactionPool:
    """Pin repo queries to one connection so all test changes can be rolled back."""

    def __init__(self, connection):
        self.connection = connection

    def __getattr__(self, name):
        return getattr(self.connection, name)

    def acquire(self, *, timeout):
        return self

    async def __aenter__(self):
        return self.connection

    async def __aexit__(self, *args):
        return None


async def create_test_business(conn):
    return await conn.fetchval(
        """INSERT INTO public.businesses (name, category, location, contact_email)
           VALUES ('Fixture Business', 'produce', 'Pune', 'fixture@example.test') RETURNING id"""
    )


def test_postgres_key_lifecycle_and_constraints():
    async def run():
        conn = await asyncpg.connect(TEST_DATABASE_URL)
        tx = conn.transaction()
        try:
            await tx.start()
            pool = TransactionPool(conn)
            buyer, supplier, outsider = [await create_test_business(conn) for _ in range(3)]
            assert await conn.fetchval("SELECT require_human_po_approval FROM public.policies WHERE business_id = $1", buyer)
            user = await conn.fetchval("INSERT INTO auth.users (id) VALUES ($1) RETURNING id", uuid4())
            await conn.executemany(
                "INSERT INTO public.business_memberships (business_id, user_id, role) VALUES ($1, $2, 'owner')",
                [(buyer, user), (supplier, user)],
            )
            prefix, raw = generate_key()
            digest = hash_key(raw, "test-only-secret")
            key = await repository.insert_key(pool, buyer, user, "Agent", prefix, digest, ["rfqs:read"], None)
            key_id = key["id"]
            assert (await repository.find_active_key(pool, prefix))["key_hash"] == digest
            assert await repository.use_active_key(pool, buyer, key_id) == ["rfqs:read"]
            assert (await repository.list_keys(pool, buyer, user))[0]["last_used_at"]
            assert await repository.list_keys(pool, supplier, user) == []
            with pytest.raises(ApiError) as wrong_tenant:
                await repository.revoke_key(pool, supplier, user, key_id)
            assert wrong_tenant.value.status == 404
            with pytest.raises(ApiError) as no_membership:
                await repository.list_keys(pool, outsider, user)
            assert no_membership.value.status == 403
            await repository.revoke_key(pool, buyer, user, key_id)
            await repository.revoke_key(pool, buyer, user, key_id)
            assert await repository.find_active_key(pool, prefix) is None
            assert await repository.use_active_key(pool, buyer, key_id) is None
            actions = await conn.fetch(
                "SELECT action FROM public.audit_logs WHERE resource_id = $1 AND business_id = $2", key_id, buyer,
            )
            assert sorted(row["action"] for row in actions) == ["api_key.authenticated", "api_key.created", "api_key.revoked"]
            with pytest.raises(asyncpg.ObjectNotInPrerequisiteStateError):
                async with conn.transaction():
                    await conn.execute("DELETE FROM public.audit_logs WHERE resource_id = $1", key_id)
            assert not await conn.fetchval("SELECT has_table_privilege('authenticated', 'public.business_api_keys', 'SELECT')")
            rfq = await conn.fetchval(
                """INSERT INTO public.rfqs (business_id, title, category, budget_limit, delivery_by, delivery_location)
                   VALUES ($1, 'Test', 'produce', 100, now(), 'Pune') RETURNING id""", buyer,
            )
            with pytest.raises(asyncpg.ForeignKeyViolationError):
                async with conn.transaction():
                    await conn.execute(
                        """INSERT INTO public.rfq_items (business_id, rfq_id, name, quantity, unit)
                           VALUES ($1, $2, 'Onions', 5, 'kg')""", supplier, rfq,
                    )
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())


def test_initial_schema_catalog_and_triggers():
    async def run():
        conn = await asyncpg.connect(TEST_DATABASE_URL)
        try:
            tables = {row["tablename"] for row in await conn.fetch(
                "SELECT tablename FROM pg_tables WHERE schemaname='public'"
            )}
            expected = {"businesses", "business_memberships", "business_api_keys", "agents", "policies",
                        "rfqs", "rfq_items", "rfq_recipients", "quotations", "quotation_items",
                        "negotiation_rounds", "approvals", "audit_logs", "purchase_orders", "commercial_messages"}
            assert expected <= tables
            foreign_keys = await conn.fetchval(
                "SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace "
                "WHERE n.nspname='public' AND c.contype='f'"
            )
            assert foreign_keys >= 20
            indexes = {row["indexname"] for row in await conn.fetch(
                "SELECT indexname FROM pg_indexes WHERE schemaname='public'"
            )}
            assert {"business_api_keys_tenant_created", "agents_capabilities", "rfq_recipients_inbound",
                    "audit_logs_tenant_created", "approvals_one_open_per_quotation"} <= indexes
            triggers = {row["tgname"] for row in await conn.fetch(
                "SELECT tgname FROM pg_trigger WHERE tgrelid IN "
                "('public.businesses'::regclass, 'public.audit_logs'::regclass) AND NOT tgisinternal"
            )}
            assert {"seed_business_policy", "audit_append_only"} <= triggers
            tx = conn.transaction()
            await tx.start()
            try:
                buyer = await create_test_business(conn)
                assert await conn.fetchval(
                    "SELECT require_human_po_approval FROM public.policies WHERE business_id=$1", buyer
                ) is True
                with pytest.raises(asyncpg.CheckViolationError):
                    async with conn.transaction():
                        await conn.execute(
                            "INSERT INTO public.agents (business_id,name,role,hosting_mode) "
                            "VALUES ($1,'Bad','unknown','hosted')", buyer
                        )
                with pytest.raises(asyncpg.CheckViolationError):
                    async with conn.transaction():
                        await conn.execute(
                            "INSERT INTO public.business_api_keys (business_id,name,prefix,key_hash,scopes) "
                            "VALUES ($1,'Bad',$2,$3,ARRAY['unknown'])", buyer, "a" * 24, b"x" * 32
                        )
            finally:
                await tx.rollback()
        finally:
            await conn.close()

    asyncio.run(run())


def test_business_membership_discovery_and_creation_rollback():
    async def run():
        conn = await asyncpg.connect(TEST_DATABASE_URL)
        tx = conn.transaction()
        try:
            await tx.start()
            pool = TransactionPool(conn)
            owner, outsider = uuid4(), uuid4()
            await conn.execute("INSERT INTO auth.users (id) VALUES ($1), ($2)", owner, outsider)
            data = dict(name="Owned Fixture", category="restaurant", description="Test restaurant",
                        location="Pune", contact_email="owner-fixture@example.test", capabilities=["food service"])
            created = await business_repository.create(pool, owner, data)
            assert await conn.fetchval(
                "SELECT true FROM public.business_memberships WHERE business_id=$1 AND user_id=$2",
                created["id"], owner,
            )
            assert await conn.fetchval(
                "SELECT count(*) FROM public.audit_logs WHERE business_id=$1 AND action='business.created'",
                created["id"],
            ) == 1
            own = await business_repository.list_for_user(pool, owner)
            assert [row["id"] for row in own] == [created["id"]]
            assert await business_repository.list_for_user(pool, outsider) == []
            failed_email = "rollback-fixture@example.test"
            with pytest.raises(asyncpg.ForeignKeyViolationError):
                await business_repository.create(
                    pool, uuid4(), {**data, "name": "Must Roll Back", "contact_email": failed_email}
                )
            assert await conn.fetchval(
                "SELECT count(*) FROM public.businesses WHERE contact_email=$1", failed_email
            ) == 0
        finally:
            await tx.rollback()
            await conn.close()

    asyncio.run(run())
