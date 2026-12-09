from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_serializer


class PolicyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    max_auto_rfq_budget: Decimal = Field(ge=0, allow_inf_nan=False)
    max_auto_negotiation_budget: Decimal = Field(ge=0, allow_inf_nan=False)
    max_negotiation_rounds: int = Field(ge=0, le=100)
    require_human_po_approval: bool = True
    require_human_payment_approval: bool = True
    allowed_categories: list[str] = Field(default_factory=list, max_length=100)
    allowed_supplier_business_ids: list[UUID] = Field(default_factory=list, max_length=1000)
    blocked_supplier_business_ids: list[UUID] = Field(default_factory=list, max_length=1000)


class PolicyVersion(PolicyUpdate):
    business_id: UUID
    version: int
    created_by: UUID | None
    created_at: datetime

    @field_serializer("max_auto_rfq_budget", "max_auto_negotiation_budget", when_used="json")
    def serialize_amount(self, value: Decimal) -> float:
        return float(value)


class EvaluatedRule(BaseModel):
    rule: str
    passed: bool
    detail: str


class PolicyDecision(BaseModel):
    allowed: bool
    approval_required: bool
    policy_version: int
    rules: list[EvaluatedRule]


PolicyAction = Literal["rfq_send", "negotiate", "po_create", "payment", "approval_decide"]


class PolicyEvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: PolicyAction
    amount: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    category: str | None = Field(default=None, max_length=200)
    supplier_business_id: UUID | None = None
    round_number: int | None = Field(default=None, ge=1)
