from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from typing import Annotated

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class BusinessCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    category: ShortText
    description: str | None = Field(default=None, max_length=4000)
    location: ShortText
    contact_email: str = Field(min_length=3, max_length=320)
    capabilities: list[ShortText] = Field(default_factory=list, max_length=50)


class BusinessUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name | None = None
    category: ShortText | None = None
    description: str | None = Field(default=None, max_length=4000)
    location: ShortText | None = None
    contact_email: str | None = Field(default=None, min_length=3, max_length=320)
    capabilities: list[ShortText] | None = Field(default=None, max_length=50)


class BusinessProfile(BaseModel):
    id: UUID
    name: str
    category: str
    description: str | None
    location: str
    contact_email: str
    capabilities: list[str]
    verification_status: str
    created_at: datetime


class BusinessList(BaseModel):
    items: list[BusinessProfile]
    total: int
