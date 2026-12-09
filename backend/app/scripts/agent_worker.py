import asyncio

from app.core.config import Settings
from app.core.database import open_pool
from app.modules.agents.runtime import run_once


async def main():
    settings = Settings()
    pool = await open_pool(settings)
    try:
        while True:
            run_id = await run_once(pool, settings)
            if run_id is None:
                await asyncio.sleep(1)
    finally:
        await pool.close()


if __name__ == "__main__":
    asyncio.run(main())
