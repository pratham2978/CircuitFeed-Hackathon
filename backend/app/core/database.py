from typing import Annotated

import asyncpg
from fastapi import Depends, Request

from app.core.config import Settings


async def open_pool(settings: Settings) -> asyncpg.Pool:
    return await asyncpg.create_pool(
        settings.database_url.get_secret_value(),
        min_size=0,
        max_size=5,
        timeout=10,
        command_timeout=15,
        statement_cache_size=0,
    )


def get_pool(request: Request) -> asyncpg.Pool:
    return request.app.state.db


Database = Annotated[asyncpg.Pool, Depends(get_pool)]
