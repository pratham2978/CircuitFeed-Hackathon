from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.identity import memberships
from app.modules.identity.auth import Bearer, require_verified_user, verify_user_profile
from app.modules.identity.membership_schemas import (
    InvitationAccept, InvitationCreate, InvitationCreated, InvitationView,
    MembershipRoleUpdate, MembershipView,
)

router = APIRouter(tags=["identity"])
DashboardUser = Annotated[UUID, Depends(require_verified_user)]


@router.get("/businesses/{business_id}/memberships")
async def list_members(business_id: UUID, user_id: DashboardUser, db: Database) -> list[MembershipView]:
    return [MembershipView(**dict(row)) for row in await memberships.list_members(db, business_id, user_id)]


@router.patch("/businesses/{business_id}/memberships/{member_id}")
async def update_member(business_id: UUID, member_id: UUID, body: MembershipRoleUpdate,
                        user_id: DashboardUser, db: Database) -> MembershipView:
    row = await memberships.update_member_role(db, business_id, user_id, member_id, body.role.value)
    return MembershipView(**dict(row))


@router.post("/businesses/{business_id}/memberships/{member_id}/revoke")
async def revoke_member(business_id: UUID, member_id: UUID, user_id: DashboardUser,
                        db: Database) -> MembershipView:
    row = await memberships.revoke_member(db, business_id, user_id, member_id)
    return MembershipView(**dict(row))


@router.get("/businesses/{business_id}/invitations")
async def list_invitations(business_id: UUID, user_id: DashboardUser, db: Database) -> list[InvitationView]:
    return [InvitationView(**dict(row)) for row in await memberships.list_invitations(db, business_id, user_id)]


@router.post("/businesses/{business_id}/invitations", status_code=201)
async def create_invitation(business_id: UUID, body: InvitationCreate, user_id: DashboardUser,
                            db: Database, response: Response) -> InvitationCreated:
    row, code = await memberships.create_invitation(
        db, business_id, user_id, body.email, body.role.value, body.expires_in_days,
    )
    response.headers["Cache-Control"] = "no-store"
    return InvitationCreated(**dict(row), code=code)


@router.post("/businesses/{business_id}/invitations/{invitation_id}/revoke")
async def revoke_invitation(business_id: UUID, invitation_id: UUID, user_id: DashboardUser,
                            db: Database) -> InvitationView:
    row = await memberships.revoke_invitation(db, business_id, user_id, invitation_id)
    return InvitationView(**dict(row))


@router.post("/invitations/accept")
async def accept_invitation(body: InvitationAccept, request: Request, bearer: Bearer,
                            db: Database) -> MembershipView:
    if bearer is None or bearer.credentials.startswith("kav_"):
        raise ApiError(401, "INVALID_CREDENTIALS", "A dashboard session is required.")
    user = await verify_user_profile(request, bearer.credentials)
    if user.email is None:
        raise ApiError(403, "EMAIL_REQUIRED", "The account must have a verified email address.")
    row = await memberships.accept_invitation(db, user.user_id, user.email, body.code)
    if row is None:
        raise ApiError(409, "MEMBERSHIP_INACTIVE", "The accepted membership is not active.")
    return MembershipView(**dict(row))
