import asyncio
from contextlib import asynccontextmanager, suppress
from importlib.metadata import version
import logging
from typing import Literal
from uuid import uuid4

import httpx
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.core.config import Settings
from app.core.database import Database, open_pool
from app.core.errors import ErrorResponse, install_error_handlers
from app.modules.identity.routes import router as identity_router
from app.modules.identity.membership_routes import router as membership_router
from app.modules.identity.oauth_grants import router as oauth_grants_router
from app.modules.businesses.routes import me_router, router as businesses_router
from app.modules.agents.routes import router as agents_router
from app.modules.agents.runtime_routes import router as agent_runtime_router
from app.modules.agents.unorouter_routes import router as unorouter_router
from app.modules.agents import runtime as agent_runtime
from app.modules.catalog.routes import router as catalog_router
from app.modules.policy.routes import router as policy_router
from app.modules.audit.routes import router as audit_router
from app.modules.procurement.routes import router as procurement_router
from app.modules.mcp_gateway.server import MCPAuthenticationMiddleware, create_mcp_server
from app.scripts import outbox_worker

VERSION = version("kavach-backend")
log = logging.getLogger(__name__)


async def _embedded_outbox_loop(db) -> None:
    worker_id = uuid4()
    while True:
        try:
            count = await outbox_worker.run_once(db, worker_id)
            await asyncio.sleep(0.5 if count > 0 else 2.0)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning("Embedded outbox loop error (%s)", type(exc).__name__)
            await asyncio.sleep(3.0)


async def _embedded_agent_loop(db, settings: Settings) -> None:
    while True:
        try:
            run_id = await agent_runtime.run_once(db, settings)
            await asyncio.sleep(0.5 if run_id is not None else 2.0)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning("Embedded agent loop error (%s)", type(exc).__name__)
            await asyncio.sleep(3.0)


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    version: str


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    mcp = create_mcp_server(settings)
    mcp_app = mcp.streamable_http_app()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(
            base_url=str(settings.supabase_url).rstrip("/"), timeout=5.0
        ) as auth_client:
            app.state.auth_client = auth_client
            app.state.db = await open_pool(settings)
            worker_tasks: list[asyncio.Task] = []
            if settings.enable_embedded_workers:
                worker_tasks = [
                    asyncio.create_task(_embedded_outbox_loop(app.state.db)),
                    asyncio.create_task(_embedded_agent_loop(app.state.db, settings)),
                ]
            try:
                async with mcp.session_manager.run():
                    yield
            finally:
                for task in worker_tasks:
                    task.cancel()
                for task in worker_tasks:
                    with suppress(asyncio.CancelledError):
                        await task
                await app.state.db.close()

    app = FastAPI(title="Kavach API", version=VERSION, lifespan=lifespan)
    app.state.settings = settings
    install_error_handlers(app)
    app.add_middleware(MCPAuthenticationMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Business-Id", "Idempotency-Key"],
    )

    @app.get("/api/v1/health", responses={503: {"model": ErrorResponse}})
    async def health(db: Database) -> HealthResponse:
        async with db.acquire(timeout=5) as connection:
            await connection.fetchval("SELECT 1")
        return HealthResponse(version=VERSION)

    @app.get("/.well-known/oauth-protected-resource/mcp")
    async def mcp_protected_resource_metadata():
        if not settings.mcp_resource or not settings.mcp_oauth_issuer:
            return JSONResponse(status_code=503, content={"error": "MCP OAuth is not configured"})
        return {
            "resource": settings.mcp_resource,
            "authorization_servers": [str(settings.mcp_oauth_issuer).rstrip("/")],
            "bearer_methods_supported": ["header"],
        }

    app.include_router(identity_router, prefix="/api/v1")
    app.include_router(membership_router, prefix="/api/v1")
    app.include_router(oauth_grants_router, prefix="/api/v1")
    app.include_router(businesses_router, prefix="/api/v1")
    app.include_router(me_router, prefix="/api/v1")
    app.include_router(agents_router, prefix="/api/v1")
    app.include_router(agent_runtime_router, prefix="/api/v1")
    app.include_router(unorouter_router, prefix="/api/v1")
    app.include_router(catalog_router, prefix="/api/v1")
    app.include_router(policy_router, prefix="/api/v1")
    app.include_router(audit_router, prefix="/api/v1")
    app.include_router(procurement_router, prefix="/api/v1")
    app.mount("/mcp", mcp_app)
    return app
