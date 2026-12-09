from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CatalogCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sku: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    unit: str = Field(min_length=1, max_length=50)
    unit_price: Decimal = Field(ge=0, allow_inf_nan=False)
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    available_quantity: Decimal = Field(default=0, ge=0, allow_inf_nan=False)
    capacity_quantity: Decimal = Field(default=0, ge=0, allow_inf_nan=False)
    minimum_order_quantity: Decimal = Field(default=1, gt=0, allow_inf_nan=False)
    delivery_regions: list[str] = Field(default_factory=list, max_length=100)
    status: Literal["active", "inactive"] = "active"

    @model_validator(mode="after")
    def validate_capacity(self):
        if self.available_quantity > self.capacity_quantity:
            raise ValueError("Available quantity cannot exceed capacity")
        return self


class CatalogUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sku: str | None = Field(default=None, min_length=1, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    unit: str | None = Field(default=None, min_length=1, max_length=50)
    unit_price: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    available_quantity: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    capacity_quantity: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    minimum_order_quantity: Decimal | None = Field(default=None, gt=0, allow_inf_nan=False)
    delivery_regions: list[str] | None = Field(default=None, max_length=100)
    status: Literal["active", "inactive"] | None = None


class CatalogItem(CatalogCreate):
    id: UUID
    business_id: UUID
    created_at: datetime
    updated_at: datetime


class CatalogList(BaseModel):
    items: list[CatalogItem]
    total: int
