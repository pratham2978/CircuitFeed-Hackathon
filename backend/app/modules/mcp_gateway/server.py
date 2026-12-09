from contextvars import ContextVar
import logging
from typing import Annotated
from uuid import UUID

from fastapi import Request
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import Field

from app.core.errors import ApiError, error_response
from app.core.config import Settings
from app.modules.agents import repository as agents
from app.modules.agents.schemas import AgentCapabilities, AgentList, AgentProfile, Role
from app.modules.businesses import repository as businesses
from app.modules.businesses.schemas import BusinessList, BusinessProfile
from app.modules.identity.auth import BusinessContext
from app.modules.identity.schemas import Scope
from app.modules.mcp_gateway import oauth
from app.modules.procurement import approvals, negotiations, quotations, rfqs
from app.modules.procurement.schemas import NegotiateInput, QuoteSubmit, RfqCreate, RfqSend
from app.modules.audit import service as audit_events

identity_var: ContextVar[BusinessContext] = ContextVar("mcp_identity")
db_var: ContextVar[object] = ContextVar("mcp_db")
logger = logging.getLogger(__name__)


class MCPAuthenticationMiddleware:
    """Keep the verified OAuth context alive until the ASGI response completes."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if path != "/mcp" and not path.startswith("/mcp/"):
            await self.app(scope, receive, send)
            return
        try:
            request = Request(scope)
            context = await oauth.authenticate(request)
        except ApiError as exc:
            auth_header = (oauth.challenge(request, invalid=True) if exc.status == 401 else
                           oauth.challenge(request, insufficient=True) if exc.status == 403 else None)
            response = error_response(exc, {"WWW-Authenticate": auth_header} if auth_header else None)
            await response(scope, receive, send)
            return
        except Exception as exc:
            logger.warning("MCP authentication failed (%s)", type(exc).__name__)
            response = error_response(ApiError(503, "AUTH_UNAVAILABLE", "Authentication is unavailable."))
            await response(scope, receive, send)
            return
        if path == "/mcp":
            scope = dict(scope, path="/mcp/", raw_path=b"/mcp/")
        identity_token = identity_var.set(context)
        db_token = db_var.set(request.app.state.db)
        try:
            await self.app(scope, receive, send)
        finally:
            db_var.reset(db_token)
            identity_var.reset(identity_token)


async def require(scope: Scope, tool_name: str) -> BusinessContext:
    context = identity_var.get()
    if scope not in context.scopes:
        try:
            await record(f"mcp.denied.{tool_name}")
        except Exception as exc:
            logger.warning("MCP denial audit failed (%s)", type(exc).__name__)
        raise PermissionError(f"Permission scope {scope} is required.")
    return context


async def safe_result(operation):
    try:
        return await operation
    except ApiError as exc:
        if exc.status == 404:
            raise ValueError("Requested resource was not found.") from None
        logger.warning("MCP tool failed (%s)", type(exc).__name__)
        raise ValueError("Tool temporarily unavailable.") from None
    except Exception as exc:
        logger.warning("MCP tool failed (%s)", type(exc).__name__)
        raise ValueError("Tool temporarily unavailable.") from None


async def record(action: str, resource_id: UUID | None = None) -> None:
    context = identity_var.get()
    await db_var.get().execute(
        "INSERT INTO public.audit_logs (business_id, actor_type, actor_id, action, resource_type, resource_id) "
        "VALUES ($1,$2,$3,$4,'mcp_tool',$5)",
        context.business_id, context.actor_type, context.actor_id, action, resource_id,
    )


def create_mcp_server(settings: Settings) -> FastMCP:
    security = None
    if settings.mcp_public_url is not None:
        url = settings.mcp_public_url
        host = url.host
        port = url.port
        origin = f"{url.scheme}://{host}"
        security = TransportSecuritySettings(
            allowed_hosts=["127.0.0.1:*", "localhost:*", "[::1]:*", host, f"{host}:{port}"],
            allowed_origins=["http://127.0.0.1:*", "http://localhost:*", "http://[::1]:*",
                             origin, f"{origin}:{port}"],
        )
    mcp = FastMCP("Kavach", stateless_http=True, streamable_http_path="/", json_response=True,
                  transport_security=security)

    @mcp.tool()
    async def discover_businesses(
        category: Annotated[str | None, Field(max_length=200)] = None,
        location: Annotated[str | None, Field(max_length=200)] = None,
        capability: Annotated[str | None, Field(max_length=200)] = None,
        q: Annotated[str | None, Field(max_length=200)] = None,
        limit: Annotated[int, Field(ge=1, le=100)] = 20,
    ) -> BusinessList:
        """Find businesses by category, location, capability or name."""
        await require(Scope.BUSINESSES_READ, "discover_businesses")
        rows, total = await safe_result(businesses.list_businesses(db_var.get(), q, category, location, capability, limit, 0))
        result = BusinessList(items=[BusinessProfile(**dict(row)) for row in rows], total=total)
        await safe_result(record("mcp.discover_businesses"))
        return result

    @mcp.tool()
    async def discover_agents(
        role: Role | None = None,
        category: Annotated[str | None, Field(max_length=200)] = None,
        capability: Annotated[str | None, Field(max_length=200)] = None,
        limit: Annotated[int, Field(ge=1, le=100)] = 20,
    ) -> AgentList:
        """Find registered agents by role, category or capability."""
        await require(Scope.AGENTS_READ, "discover_agents")
        rows, total = await safe_result(agents.list_agents(db_var.get(), None, role, category, capability, "active", None, limit, 0))
        result = AgentList(items=[AgentProfile(**dict(row)) for row in rows], total=total)
        await safe_result(record("mcp.discover_agents"))
        return result

    @mcp.tool()
    async def get_business_profile(business_id: UUID) -> BusinessProfile:
        """Get a business profile by ID."""
        await require(Scope.BUSINESSES_READ, "get_business_profile")
        result = BusinessProfile(**dict(await safe_result(businesses.get(db_var.get(), business_id))))
        await safe_result(record("mcp.get_business_profile", business_id))
        return result

    @mcp.tool()
    async def get_agent_capabilities(agent_id: UUID) -> AgentCapabilities:
        """Get an agent's registered capabilities by ID."""
        await require(Scope.AGENTS_READ, "get_agent_capabilities")
        agent = AgentProfile(**dict(await safe_result(agents.get(db_var.get(), agent_id))))
        result = AgentCapabilities(id=agent.id, business_id=agent.business_id, capabilities=agent.capabilities)
        await safe_result(record("mcp.get_agent_capabilities", agent_id))
        return result

    @mcp.tool()
    async def create_rfq(body: RfqCreate, idempotency_key: str) -> dict:
        """Create a draft buyer RFQ using the shared procurement service."""
        context = await require(Scope.RFQS_WRITE, "create_rfq")
        return await safe_result(rfqs.create(db_var.get(), context, body, idempotency_key))

    @mcp.tool()
    async def send_rfq(rfq_id: UUID, body: RfqSend, idempotency_key: str) -> dict:
        """Apply policy and dispatch a draft RFQ to suppliers."""
        context = await require(Scope.RFQS_WRITE, "send_rfq")
        return await safe_result(rfqs.send(db_var.get(), context, rfq_id, body, idempotency_key))

    @mcp.tool()
    async def list_rfqs(direction: str = "outbound", limit: int = 20, offset: int = 0) -> dict:
        """List inbound or outbound RFQs visible to this business."""
        context = await require(Scope.RFQS_READ, "list_rfqs")
        items, total = await safe_result(rfqs.list_rfqs(db_var.get(), context.business_id,
                                                         direction, limit, offset))
        return {"items": items, "total": total}

    @mcp.tool()
    async def submit_quotation(rfq_id: UUID, body: QuoteSubmit, idempotency_key: str) -> dict:
        """Submit a supplier quotation against an inbound RFQ."""
        context = await require(Scope.QUOTATIONS_WRITE, "submit_quotation")
        return await safe_result(quotations.submit(db_var.get(), context, rfq_id, body, idempotency_key))

    @mcp.tool()
    async def compare_quotations(rfq_id: UUID) -> dict:
        """Rank valid quotations deterministically for a buyer RFQ."""
        context = await require(Scope.QUOTATIONS_READ, "compare_quotations")
        return await safe_result(quotations.compare(db_var.get(), rfq_id, context.business_id))

    @mcp.tool()
    async def negotiate_quotation(quotation_id: UUID, body: NegotiateInput,
                                  idempotency_key: str) -> dict:
        """Apply a policy controlled negotiation action."""
        context = await require(Scope.NEGOTIATIONS_WRITE, "negotiate_quotation")
        return await safe_result(negotiations.negotiate(db_var.get(), context, quotation_id,
                                                         body, idempotency_key))

    @mcp.tool()
    async def request_po_approval(quotation_id: UUID, idempotency_key: str) -> dict:
        """Request human approval for a quotation; agents cannot decide it."""
        context = await require(Scope.APPROVALS_REQUEST, "request_po_approval")
        return await safe_result(approvals.request(db_var.get(), context, quotation_id, idempotency_key))

    @mcp.tool()
    async def get_audit_logs(action: str | None = None, limit: int = 50,
                             offset: int = 0) -> dict:
        """Read append-only audit events for the authenticated business."""
        context = await require(Scope.AUDIT_READ, "get_audit_logs")
        rows, total = await safe_result(audit_events.list_events(
            db_var.get(), context.business_id, action=action, limit=limit, offset=offset))
        return {"items": [dict(row) for row in rows], "total": total}

    return mcp
