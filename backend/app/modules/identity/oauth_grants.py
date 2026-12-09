"""Dashboard-managed, business-bound grants for Supabase OAuth MCP clients."""
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.identity.auth import require_verified_user
from app.modules.identity.permissions import scopes_for_role
from app.modules.identity.repository import require_membership
from app.modules.identity.schemas import Scope
from app.modules.mcp_gateway.permissions import AGENT_TOOL_SCOPES

router = APIRouter(tags=["identity"])
DashboardUser = Annotated[UUID, Depends(require_verified_user)]
FIELDS = ("id,user_id,oauth_client_id,business_id,agent_id,scopes,status,created_at,"
          "updated_at,expires_at,activated_at,revoked_at")
MCP_TOOL_SCOPES = frozenset({
    Scope.BUSINESSES_READ, Scope.AGENTS_READ, Scope.RFQS_READ, Scope.RFQS_WRITE,
    Scope.QUOTATIONS_READ, Scope.QUOTATIONS_WRITE, Scope.NEGOTIATIONS_WRITE,
    Scope.APPROVALS_REQUEST, Scope.AUDIT_READ,
})


class GrantCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    oauth_client_id: UUID
    agent_id: UUID | None = None
    scopes: list[Scope] = Field(min_length=1, max_length=len(Scope))
    expires_in_days: int = Field(default=30, ge=1, le=90)

    @model_validator(mode="after")
    def validate_scopes(self):
        if len(self.scopes) != len(set(self.scopes)):
            raise ValueError("Scopes must be unique")
        if not set(self.scopes).issubset(MCP_TOOL_SCOPES):
            raise ValueError("Only MCP tool scopes can be granted; mcp:invoke is implicit")
        return self


class GrantView(BaseModel):
    id: UUID
    user_id: UUID
    oauth_client_id: UUID
    business_id: UUID
    agent_id: UUID | None
    scopes: list[Scope]
    status: str
    created_at: AwareDatetime
    updated_at: AwareDatetime
    expires_at: AwareDatetime
    activated_at: AwareDatetime | None
    revoked_at: AwareDatetime | None


async def _check_authority(conn, business_id: UUID, user_id: UUID,
                           scopes: set[Scope], agent_id: UUID | None) -> None:
    role = await require_membership(conn, business_id, user_id, lock=True)
    if not scopes.issubset(scopes_for_role(role)):
        raise ApiError(403, "INSUFFICIENT_SCOPE", "Your role cannot grant these scopes.")
    if agent_id is not None:
        if role not in ("owner", "admin", "agent_manager"):
            raise ApiError(403, "INSUFFICIENT_ROLE", "This role cannot bind an external agent.")
        agent_role = await conn.fetchval(
            "SELECT role FROM public.agents WHERE id=$1 AND business_id=$2 "
            "AND hosting_mode='external_mcp' AND status='active'", agent_id, business_id)
        if agent_role is None:
            raise ApiError(403, "AGENT_ACCESS_DENIED", "External agent is inactive or unavailable.")
        if not scopes.issubset(AGENT_TOOL_SCOPES.get(agent_role, frozenset())):
            raise ApiError(403, "AGENT_SCOPE_DENIED", "Agent role cannot use these tools.")


async def _audit(conn, business_id: UUID, user_id: UUID, action: str, grant_id: UUID):
    await conn.execute(
        "INSERT INTO public.audit_logs (business_id,actor_type,actor_id,action,resource_type,resource_id) "
        "VALUES ($1,'user',$2,$3,'mcp_oauth_grant',$4)",
        business_id, user_id, action, grant_id)


@router.post("/businesses/{business_id}/mcp-oauth-grants", status_code=201)
async def create_grant(business_id: UUID, body: GrantCreate, user_id: DashboardUser,
                       db: Database, response: Response) -> GrantView:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        await _check_authority(conn, business_id, user_id, set(body.scopes), body.agent_id)
        if not await conn.fetchval(
            "SELECT true FROM auth.oauth_clients c JOIN public.mcp_oauth_clients allowed "
            "ON allowed.oauth_client_id=c.id AND allowed.revoked_at IS NULL "
            "WHERE c.id=$1 AND c.deleted_at IS NULL",
            body.oauth_client_id):
            raise ApiError(404, "OAUTH_CLIENT_NOT_FOUND", "Approved MCP OAuth client was not found.")
        row = await conn.fetchrow(
            f"INSERT INTO public.mcp_oauth_grants "
            f"(user_id,oauth_client_id,business_id,agent_id,scopes,expires_at) "
            f"VALUES ($1,$2,$3,$4,$5,$6) RETURNING {FIELDS}",
            user_id, body.oauth_client_id, business_id, body.agent_id,
            [scope.value for scope in body.scopes],
            datetime.now(UTC) + timedelta(days=body.expires_in_days))
        await _audit(conn, business_id, user_id, "mcp_oauth_grant.created", row["id"])
    response.headers["Cache-Control"] = "no-store"
    return GrantView(**dict(row))


@router.post("/businesses/{business_id}/mcp-oauth-grants/{grant_id}/activate")
async def activate_grant(business_id: UUID, grant_id: UUID, user_id: DashboardUser,
                         db: Database, response: Response) -> GrantView:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        # Serialize concurrent activation for the same user, including across businesses.
        await conn.execute("SELECT id FROM auth.users WHERE id=$1 FOR UPDATE", user_id)
        row = await conn.fetchrow(
            f"SELECT {FIELDS} FROM public.mcp_oauth_grants "
            "WHERE id=$1 AND business_id=$2 AND user_id=$3 FOR UPDATE",
            grant_id, business_id, user_id)
        if row is None:
            raise ApiError(404, "GRANT_NOT_FOUND", "OAuth grant was not found.")
        if row["status"] != "pending" or row["expires_at"] <= datetime.now(UTC):
            raise ApiError(409, "GRANT_INACTIVE", "Grant is not pending or has expired.")
        await _check_authority(conn, business_id, user_id,
                               set(Scope(scope) for scope in row["scopes"]), row["agent_id"])
        if await conn.fetchval(
            "SELECT true FROM public.mcp_oauth_grants WHERE user_id=$1 AND oauth_client_id=$2 "
            "AND status='active'", user_id, row["oauth_client_id"]):
            raise ApiError(409, "ACTIVE_GRANT_EXISTS", "Revoke the active client grant before switching businesses.")
        row = await conn.fetchrow(
            f"UPDATE public.mcp_oauth_grants SET status='active',activated_at=now(),updated_at=now() "
            f"WHERE id=$1 RETURNING {FIELDS}", grant_id)
        await _audit(conn, business_id, user_id, "mcp_oauth_grant.activated", grant_id)
    response.headers["Cache-Control"] = "no-store"
    return GrantView(**dict(row))


@router.get("/businesses/{business_id}/mcp-oauth-grants")
async def list_active_grants(business_id: UUID, user_id: DashboardUser,
                             db: Database, response: Response) -> list[GrantView]:
    await require_membership(db, business_id, user_id)
    rows = await db.fetch(
        f"SELECT {FIELDS} FROM public.mcp_oauth_grants WHERE user_id=$1 AND business_id=$2 "
        "AND status='active' ORDER BY created_at DESC", user_id, business_id)
    response.headers["Cache-Control"] = "no-store"
    return [GrantView(**dict(row)) for row in rows]


@router.post("/businesses/{business_id}/mcp-oauth-grants/{grant_id}/revoke")
async def revoke_grant(business_id: UUID, grant_id: UUID, user_id: DashboardUser,
                       db: Database, response: Response) -> GrantView:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        await require_membership(conn, business_id, user_id, lock=True)
        row = await conn.fetchrow(
            f"UPDATE public.mcp_oauth_grants SET status='revoked',revoked_at=now(),updated_at=now() "
            f"WHERE id=$1 AND business_id=$2 AND user_id=$3 AND status IN ('pending','active') "
            f"RETURNING {FIELDS}", grant_id, business_id, user_id)
        if row is None:
            raise ApiError(404, "GRANT_NOT_FOUND", "Active or pending OAuth grant was not found.")
        await _audit(conn, business_id, user_id, "mcp_oauth_grant.revoked", grant_id)
    response.headers["Cache-Control"] = "no-store"
    return GrantView(**dict(row))
