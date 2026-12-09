from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class RfqItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    quantity: Decimal = Field(gt=0, allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=50)
    notes: str | None = Field(default=None, max_length=1000)


class RfqCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=3, max_length=140)
    category: str = Field(min_length=2, max_length=200)
    budget_limit: Decimal = Field(gt=0, allow_inf_nan=False)
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    delivery_by: datetime
    delivery_location: str = Field(min_length=2, max_length=500)
    items: list[RfqItemInput] = Field(min_length=1, max_length=100)
    supplier_business_ids: list[UUID] = Field(default_factory=list, max_length=100)


class RfqUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(default=None, min_length=3, max_length=140)
    category: str | None = Field(default=None, min_length=2, max_length=200)
    budget_limit: Decimal | None = Field(default=None, gt=0, allow_inf_nan=False)
    delivery_by: datetime | None = None
    delivery_location: str | None = Field(default=None, min_length=2, max_length=500)
    items: list[RfqItemInput] | None = Field(default=None, min_length=1, max_length=100)


class RfqSend(BaseModel):
    model_config = ConfigDict(extra="forbid")
    supplier_business_ids: list[UUID] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def unique_suppliers(self):
        if len(set(self.supplier_business_ids)) != len(self.supplier_business_ids):
            raise ValueError("Supplier IDs must be unique")
        return self


class QuoteItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    quantity: Decimal = Field(gt=0, allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=50)
    unit_price: Decimal = Field(ge=0, allow_inf_nan=False)


class QuoteSubmit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    supplier_agent_id: UUID | None = None
    total_price: Decimal = Field(ge=0, allow_inf_nan=False)
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    available_quantity: Decimal = Field(ge=0, allow_inf_nan=False)
    delivery_eta: datetime
    valid_until: datetime
    terms: str | None = Field(default=None, max_length=4000)
    items: list[QuoteItemInput] = Field(min_length=1, max_length=100)


class QuoteUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    total_price: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    available_quantity: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    delivery_eta: datetime | None = None
    valid_until: datetime | None = None
    terms: str | None = Field(default=None, max_length=4000)
    items: list[QuoteItemInput] | None = Field(default=None, min_length=1, max_length=100)


class NegotiateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["counter", "accept", "reject"]
    proposed_price: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    message: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def counter_has_price(self):
        if self.action == "counter" and self.proposed_price is None:
            raise ValueError("A counteroffer needs a proposed price")
        return self


class ApprovalDecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    comment: str = Field(default="", max_length=500)


class ApprovalRejectInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(min_length=3, max_length=500)


class Paginated(BaseModel):
    items: list[dict]
    total: int
