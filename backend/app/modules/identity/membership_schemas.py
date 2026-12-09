from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.identity.permissions import MembershipRole


class InvitationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=320)
    role: MembershipRole
    expires_in_days: int = Field(default=7, ge=1, le=30)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        email = value.strip().lower()
        if email.count("@") != 1 or not email.split("@", 1)[1]:
            raise ValueError("A valid email address is required")
        return email

    @field_validator("role")
    @classmethod
    def no_owner_invitations(cls, value: MembershipRole) -> MembershipRole:
        if value is MembershipRole.OWNER:
            raise ValueError("Owner access cannot be granted by invitation")
        return value


class InvitationAccept(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=32, max_length=128)


class MembershipRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: MembershipRole


class MembershipView(BaseModel):
    business_id: UUID
    user_id: UUID
    role: MembershipRole
    status: str
    created_at: datetime
    updated_at: datetime
    revoked_at: datetime | None


class InvitationView(BaseModel):
    id: UUID
    business_id: UUID
    email: str
    role: MembershipRole
    status: str
    expires_at: datetime
    invited_by: UUID
    accepted_by: UUID | None
    accepted_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class InvitationCreated(InvitationView):
    code: str = Field(repr=False)
