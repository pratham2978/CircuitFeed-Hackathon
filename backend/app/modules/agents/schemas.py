from datetime import datetime
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, StringConstraints

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class Role(StrEnum):
    BUYER = "buyer"
    SUPPLIER = "supplier"
    HYBRID = "hybrid"


class HostingMode(StrEnum):
    HOSTED = "hosted"
    EXTERNAL_MCP = "external_mcp"


class Status(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class AgentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    role: Role
    hosting_mode: HostingMode
    description: str | None = Field(default=None, max_length=4000)
    categories: list[Name] = Field(default_factory=list, max_length=50)
    capabilities: list[Name] = Field(default_factory=list, max_length=50)
    endpoint_url: AnyHttpUrl | None = None


class AgentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name | None = None
    role: Role | None = None
    hosting_mode: HostingMode | None = None
    description: str | None = Field(default=None, max_length=4000)
    categories: list[Name] | None = Field(default=None, max_length=50)
    capabilities: list[Name] | None = Field(default=None, max_length=50)
    endpoint_url: AnyHttpUrl | None = None
    status: Status | None = None


class AgentProfile(BaseModel):
    id: UUID
    business_id: UUID
    name: str
    role: Role
    hosting_mode: HostingMode
    description: str | None
    categories: list[str]
    capabilities: list[str]
    endpoint_url: str | None
    status: Status
    created_at: datetime


class AgentList(BaseModel):
    items: list[AgentProfile]
    total: int


class AgentCapabilities(BaseModel):
    id: UUID
    business_id: UUID
    capabilities: list[str]
