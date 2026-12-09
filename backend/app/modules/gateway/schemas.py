from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class MessageType(StrEnum):
    RFQ = "rfq"
    QUOTATION = "quotation"
    NEGOTIATION = "negotiation"
    APPROVAL = "approval"
    PURCHASE_ORDER = "purchase_order"


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schema_version: int = Field(default=1, ge=1, le=1)


class RFQPayload(Payload):
    rfq_id: UUID
    title: str
    category: str


class QuotationPayload(Payload):
    rfq_id: UUID
    quotation_id: UUID
    total_price: Decimal = Field(ge=0, allow_inf_nan=False)
    currency: str = Field(pattern=r"^[A-Z]{3}$")


class NegotiationPayload(Payload):
    rfq_id: UUID
    quotation_id: UUID
    round_number: int = Field(gt=0)
    action: str
    proposed_price: Decimal = Field(ge=0, allow_inf_nan=False)


class ApprovalPayload(Payload):
    rfq_id: UUID
    quotation_id: UUID
    approval_id: UUID
    status: str


class PurchaseOrderPayload(Payload):
    purchase_order_id: UUID
    rfq_id: UUID
    quotation_id: UUID
    total_price: Decimal = Field(ge=0, allow_inf_nan=False)
    currency: str = Field(pattern=r"^[A-Z]{3}$")


PAYLOAD_MODELS: dict[MessageType, type[Payload]] = {
    MessageType.RFQ: RFQPayload,
    MessageType.QUOTATION: QuotationPayload,
    MessageType.NEGOTIATION: NegotiationPayload,
    MessageType.APPROVAL: ApprovalPayload,
    MessageType.PURCHASE_ORDER: PurchaseOrderPayload,
}
