from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator


class Scope(StrEnum):
    BUSINESSES_READ = "businesses:read"
    BUSINESSES_WRITE = "businesses:write"
    AGENTS_READ = "agents:read"
    AGENTS_WRITE = "agents:write"
    CATALOG_READ = "catalog:read"
    CATALOG_WRITE = "catalog:write"
    POLICIES_READ = "policies:read"
    POLICIES_WRITE = "policies:write"
    RFQS_READ = "rfqs:read"
    RFQS_WRITE = "rfqs:write"
    QUOTATIONS_READ = "quotations:read"
    QUOTATIONS_WRITE = "quotations:write"
    NEGOTIATIONS_WRITE = "negotiations:write"
    APPROVALS_READ = "approvals:read"
    APPROVALS_REQUEST = "approvals:request"
    APPROVALS_DECIDE = "approvals:decide"
    ORDERS_READ = "orders:read"
    AUDIT_READ = "audit:read"
    MCP_INVOKE = "mcp:invoke"


class CreateApiKey(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    scopes: list[Scope] = Field(min_length=1, max_length=len(Scope))
    expires_in_days: int | None = Field(default=None, strict=True, gt=0, le=36500)

    @model_validator(mode="after")
    def unique_scopes(self) -> Self:
        if len(self.scopes) != len(set(self.scopes)):
            raise ValueError("Scopes must be unique")
        return self


class ApiKeyDetails(BaseModel):
    id: UUID
    name: str
    prefix: str
    scopes: list[Scope]
    expires_at: AwareDatetime | None


class ApiKeyCreated(ApiKeyDetails):
    plaintext_key: str = Field(repr=False)


class ApiKeyMetadata(ApiKeyDetails):
    revoked_at: AwareDatetime | None
    last_used_at: AwareDatetime | None
