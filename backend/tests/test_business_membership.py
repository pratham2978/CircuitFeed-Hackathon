import asyncio
from uuid import uuid4

import pytest

from app.modules.businesses import repository


def test_business_creation_rolls_back_when_membership_insert_fails():
    """Keep the business, membership and audit writes in one transaction."""

    class Connection:
        def __init__(self):
            self.staged = []
            self.committed = []
            self.rolled_back = False
            self.audit_attempted = False

        def transaction(self):
            connection = self

            class Transaction:
                async def __aenter__(self):
                    return self

                async def __aexit__(self, exc_type, *_):
                    if exc_type is None:
                        connection.committed.extend(connection.staged)
                    else:
                        connection.staged.clear()
                        connection.rolled_back = True

            return Transaction()

        async def fetchrow(self, statement, *args):
            assert "INSERT INTO public.businesses" in statement
            self.staged.append("business")
            return {"id": uuid4()}

        async def execute(self, statement, *args):
            if "business_memberships" in statement:
                raise RuntimeError("membership insert failed")
            self.audit_attempted = True

    class Pool:
        def __init__(self):
            self.connection = Connection()

        def acquire(self, *, timeout):
            connection = self.connection

            class Acquisition:
                async def __aenter__(self):
                    return connection

                async def __aexit__(self, *_):
                    pass

            return Acquisition()

    pool = Pool()
    data = dict(name="Fixture", category="restaurant", description=None, location="Pune",
                contact_email="fixture@example.test", capabilities=[])
    with pytest.raises(RuntimeError, match="membership insert failed"):
        asyncio.run(repository.create(pool, uuid4(), data))
    assert pool.connection.rolled_back
    assert pool.connection.committed == []
    assert not pool.connection.audit_attempted
