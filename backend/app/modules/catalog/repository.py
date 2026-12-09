from uuid import UUID

import asyncpg

from app.core.errors import ApiError

FIELDS = ("id,business_id,sku,name,category,description,unit,unit_price,currency,"
          "available_quantity,capacity_quantity,minimum_order_quantity,delivery_regions,"
          "status,created_at,updated_at")
WRITABLE = frozenset({
    "sku", "name", "category", "description", "unit", "unit_price", "currency",
    "available_quantity", "capacity_quantity", "minimum_order_quantity",
    "delivery_regions", "status",
})


async def create(db: asyncpg.Pool, business_id: UUID, values: dict):
    keys = list(values)
    if not set(keys) <= WRITABLE:
        raise ValueError("Unexpected catalog field")
    columns = ",".join(keys)
    placeholders = ",".join(f"${i}" for i in range(2, len(keys) + 2))
    row = await db.fetchrow(
        f"INSERT INTO public.supplier_catalog_items (business_id,{columns}) "
        f"VALUES ($1,{placeholders}) RETURNING {FIELDS}",
        business_id, *(values[key] for key in keys), timeout=5,
    )
    return row


async def list_items(db: asyncpg.Pool, supplier_id: UUID, include_inactive: bool,
                     category: str | None, limit: int, offset: int):
    where = ("WHERE business_id=$1 AND ($2::boolean OR status='active') "
             "AND ($3::text IS NULL OR category=$3)")
    async with db.acquire(timeout=5) as conn:
        total = await conn.fetchval(
            f"SELECT count(*) FROM public.supplier_catalog_items {where}",
            supplier_id, include_inactive, category,
        )
        rows = await conn.fetch(
            f"SELECT {FIELDS} FROM public.supplier_catalog_items {where} "
            "ORDER BY name,id LIMIT $4 OFFSET $5",
            supplier_id, include_inactive, category, limit, offset,
        )
    return rows, total


async def update(db: asyncpg.Pool, business_id: UUID, item_id: UUID, changes: dict):
    if not changes or not set(changes) <= WRITABLE:
        raise ApiError(422, "VALIDATION_ERROR", "Catalog update must include valid fields.")
    keys = list(changes)
    assignments = ",".join(f"{key}=${i}" for i, key in enumerate(keys, 3))
    row = await db.fetchrow(
        f"UPDATE public.supplier_catalog_items SET {assignments},updated_at=now() "
        f"WHERE business_id=$1 AND id=$2 RETURNING {FIELDS}",
        business_id, item_id, *(changes[key] for key in keys), timeout=5,
    )
    if row is None:
        raise ApiError(404, "CATALOG_ITEM_NOT_FOUND", "Catalog item was not found.")
    return row
