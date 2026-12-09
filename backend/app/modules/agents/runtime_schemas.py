from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.modules.procurement.schemas import QuoteItemInput, RfqItemInput


class ConfigurationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: str = Field(pattern="^(unorouter|gemini|groq)$")
    model: str = Field(min_length=1, max_length=100)
    instructions: str = Field(min_length=1, max_length=12000)
    max_cost_usd: Decimal = Field(default=Decimal("0.25"), gt=0, le=10)
    timeout_seconds: int = Field(default=30, ge=1, le=120)
    max_attempts: int = Field(default=3, ge=1, le=10)


class RunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=1, max_length=10000)
    rfq_id: UUID | None = None


class BuyerPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=3, max_length=140)
    category: str = Field(min_length=2, max_length=200)
    budget_limit: Decimal = Field(gt=0)
    currency: str = Field(pattern="^[A-Z]{3}$")
    delivery_by: AwareDatetime
    delivery_location: str = Field(min_length=2, max_length=500)
    items: list[RfqItemInput] = Field(min_length=1, max_length=100)
    supplier_business_ids: list[UUID] = Field(min_length=1, max_length=100)


class SupplierPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    total_price: Decimal = Field(ge=0)
    currency: str = Field(pattern="^[A-Z]{3}$")
    available_quantity: Decimal = Field(ge=0)
    delivery_eta: AwareDatetime
    valid_until: AwareDatetime
    terms: str | None = Field(default=None, max_length=4000)
    items: list[QuoteItemInput] = Field(min_length=1, max_length=100)


class BuyerNegotiationPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quotation_id: UUID
    action: Literal["counter", "accept", "reject"]
    proposed_price: Decimal | None = Field(default=None, ge=0)
    message: str = Field(min_length=1, max_length=500)
