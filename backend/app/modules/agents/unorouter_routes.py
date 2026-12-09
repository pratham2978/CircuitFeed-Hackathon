"""UnoRouter multi-model intelligence routes for Kavach procurement workflows."""
from datetime import UTC, datetime, timedelta
from decimal import Decimal
import json
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import Settings
from app.core.database import Database
from app.core.errors import ApiError
from app.modules.agents.providers import (
    ModelGenerationResult,
    UnoRouterProvider,
    current_cooldowns,
    is_free_model,
    list_unorouter_models,
    provider_for,
)
from app.modules.identity.auth import BusinessContext, require_scopes, require_verified_user
from app.modules.identity.schemas import Scope
from app.modules.policy.engine import active_policy
from app.modules.procurement import negotiations, quotations, rfqs
from app.modules.procurement.schemas import RfqItemInput

router = APIRouter(prefix="/unorouter", tags=["unorouter"])

RfqRead = Annotated[BusinessContext, Depends(require_scopes(Scope.RFQS_READ))]
QuoteRead = Annotated[BusinessContext, Depends(require_scopes(Scope.QUOTATIONS_READ))]
VerifiedUserId = Annotated[UUID, Depends(require_verified_user)]


class RouteTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: str | None = Field(default=None, max_length=120)
    prompt: str = Field(default="Confirm Kavach multi-model commerce routing is healthy.", min_length=1, max_length=500)
    auto_fallback: bool = True


class RouteTestSchema(BaseModel):
    ok: bool = True
    message: str = Field(min_length=1, max_length=300)


class DraftRfqRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=3, max_length=4000)
    model: str | None = Field(default=None, max_length=120)
    auto_fallback: bool = True


class DraftRfqPlan(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    category: str = Field(min_length=2, max_length=200)
    budget_limit: Decimal = Field(gt=0)
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    delivery_by: datetime
    delivery_location: str = Field(min_length=2, max_length=500)
    items: list[RfqItemInput] = Field(min_length=1, max_length=50)
    rationale: str = Field(default="", max_length=600)


class AnalyzeRfqRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: str | None = Field(default=None, max_length=120)
    auto_fallback: bool = True


class AnalyzeRfqPlan(BaseModel):
    recommended_quotation_id: UUID | None = None
    summary: str = Field(min_length=3, max_length=1200)
    risk_flags: list[str] = Field(default_factory=list, max_length=10)
    suggested_action: Literal["request_approval", "counter", "wait"] = "counter"
    suggested_counter_price: Decimal | None = Field(default=None, ge=0)
    suggested_message: str = Field(min_length=3, max_length=500)


class NegotiateSuggestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: str | None = Field(default=None, max_length=120)
    auto_fallback: bool = True


class NegotiateSuggestPlan(BaseModel):
    action: Literal["counter", "accept", "reject"]
    proposed_price: Decimal | None = Field(default=None, ge=0)
    message: str = Field(min_length=3, max_length=500)
    reasoning: str = Field(default="", max_length=600)


def _routing_metadata(res: ModelGenerationResult) -> dict:
    return {
        "provider": res.provider,
        "resolved_model": res.model,
        "latency_ms": res.latency_ms,
        "free_tier": res.free_tier,
        "estimated_cost_usd": 0.0 if res.free_tier else round((res.prompt_tokens + res.completion_tokens) * 0.00001, 6),
        "usage": {
            "prompt_tokens": res.prompt_tokens,
            "completion_tokens": res.completion_tokens,
        },
        "attempts": res.attempts,
    }


async def _call_unorouter(
    settings: Settings,
    *,
    requested_model: str | None,
    instructions: str,
    prompt: str,
    schema_model: type[BaseModel],
    auto_fallback: bool = True,
    timeout: int = 25,
) -> tuple[BaseModel, dict]:
    target = (requested_model or "").strip() or settings.unorouter_default_model
    if settings.unorouter_free_only and not is_free_model(target):
        raise ApiError(
            403,
            "PAID_MODEL_BLOCKED",
            "Only :free UnoRouter models are permitted under UNOROUTER_FREE_ONLY=true.",
        )
    try:
        provider = provider_for(settings, "unorouter")
    except RuntimeError as exc:
        raise ApiError(503, "UNOROUTER_NOT_CONFIGURED", "UNOROUTER_API_KEY is not configured on the server.") from exc

    if not isinstance(provider, UnoRouterProvider):
        raise ApiError(503, "UNOROUTER_NOT_CONFIGURED", "UnoRouter provider is unavailable.")

    try:
        result = await provider.generate_with_meta(
            target,
            instructions,
            prompt,
            schema_model.model_json_schema(),
            timeout,
            auto_fallback=auto_fallback,
        )
        parsed = schema_model.model_validate(result.payload)
    except RuntimeError as exc:
        code = str(exc)
        if code == "PAID_MODEL_BLOCKED":
            raise ApiError(403, code, "Only :free UnoRouter models are permitted.") from exc
        raise ApiError(502, "UNOROUTER_ROUTING_FAILED", "All candidate free UnoRouter models failed or hit rate limits.") from exc
    except ValidationError as exc:
        raise ApiError(502, "UNOROUTER_INVALID_OUTPUT", "UnoRouter model returned an invalid structured payload.") from exc

    return parsed, _routing_metadata(result)


@router.get("/status")
async def unorouter_status(request: Request) -> dict:
    settings: Settings = request.app.state.settings
    return {
        "configured": bool(settings.unorouter_api_key),
        "free_only": settings.unorouter_free_only,
        "base_url": settings.unorouter_base,
        "default_model": settings.unorouter_default_model,
        "fallback_models": settings.unorouter_fallback_chain,
        "username": settings.unorouter_username,
        "cooldowns": current_cooldowns(),
    }


@router.get("/models")
async def unorouter_models(request: Request) -> dict:
    settings: Settings = request.app.state.settings
    items = await list_unorouter_models(settings)
    return {
        "items": items,
        "total": len(items),
        "free_only": settings.unorouter_free_only,
        "default_model": settings.unorouter_default_model,
    }


@router.post("/route-test")
async def route_test(body: RouteTestRequest, request: Request, _user: VerifiedUserId) -> dict:
    settings: Settings = request.app.state.settings
    parsed, routing = await _call_unorouter(
        settings,
        requested_model=body.model,
        instructions="Verify routing health and return concise JSON with ok=true and a short status message.",
        prompt=body.prompt,
        schema_model=RouteTestSchema,
        auto_fallback=body.auto_fallback,
    )
    return {"ok": parsed.ok, "message": parsed.message, "routing": routing}


@router.post("/draft-rfq")
async def draft_rfq(body: DraftRfqRequest, request: Request, _identity: RfqRead) -> dict:
    settings: Settings = request.app.state.settings
    now = datetime.now(UTC)
    default_delivery = (now + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0).isoformat()
    parsed, routing = await _call_unorouter(
        settings,
        requested_model=body.model,
        instructions=(
            "You are Kavach's B2B procurement structuring assistant powered by UnoRouter. "
            "Extract a complete structured RFQ from the user's request. "
            f"Current UTC time is {now.isoformat()}. If no delivery date is given, use {default_delivery}. "
            "Use INR currency unless specified otherwise, lowercase category (e.g., produce, packaging, logistics), "
            "and realistic numeric quantities and budget_limit."
        ),
        prompt=body.prompt,
        schema_model=DraftRfqPlan,
        auto_fallback=body.auto_fallback,
    )
    return {"draft": parsed.model_dump(mode="json"), "routing": routing}


@router.post("/analyze-rfq/{rfq_id}")
async def analyze_rfq(rfq_id: UUID, body: AnalyzeRfqRequest, request: Request, db: Database, identity: QuoteRead) -> dict:
    settings: Settings = request.app.state.settings
    rfq = await rfqs.detail(db, rfq_id, identity.business_id)
    comparison = await quotations.compare(db, rfq_id, identity.business_id)
    async with db.acquire(timeout=5) as conn:
        policy = await active_policy(conn, identity.business_id)
    context_payload = {
        "rfq": rfq,
        "comparison": comparison,
        "policy": policy.model_dump(mode="json"),
    }
    parsed, routing = await _call_unorouter(
        settings,
        requested_model=body.model,
        instructions=(
            "You are Kavach's policy-aware procurement advisor powered by UnoRouter. "
            "Evaluate ranked quotations against the RFQ budget, delivery deadline, quantity, and active business policy. "
            "Recommend whether to request human PO approval, send a counteroffer, or wait for more quotes. "
            "Only pick recommended_quotation_id from the provided quotation IDs."
        ),
        prompt=json.dumps(context_payload, default=str),
        schema_model=AnalyzeRfqPlan,
        auto_fallback=body.auto_fallback,
    )
    return {"analysis": parsed.model_dump(mode="json"), "routing": routing}


@router.post("/negotiate-suggest/{quotation_id}")
async def suggest_negotiation(
    quotation_id: UUID,
    body: NegotiateSuggestRequest,
    request: Request,
    db: Database,
    identity: QuoteRead,
) -> dict:
    settings: Settings = request.app.state.settings
    quote = await quotations.detail(db, quotation_id, identity.business_id)
    rfq = await rfqs.detail(db, quote["rfq_id"], identity.business_id)
    rounds = await negotiations.list_rounds(db, quotation_id, identity.business_id)
    async with db.acquire(timeout=5) as conn:
        policy = await active_policy(conn, quote["buyer_business_id"])
    context_payload = {
        "quotation": quote,
        "rfq": rfq,
        "rounds": rounds,
        "policy": policy.model_dump(mode="json"),
    }
    parsed, routing = await _call_unorouter(
        settings,
        requested_model=body.model,
        instructions=(
            "You are Kavach's commercial negotiation strategist powered by UnoRouter. "
            "Suggest the next policy-compliant negotiation step (counter, accept, or reject), "
            "respecting budget_limit, max_auto_negotiation_budget, and max_negotiation_rounds. "
            "If action is counter, provide a realistic proposed_price lower than the current offer and <= budget_limit."
        ),
        prompt=json.dumps(context_payload, default=str),
        schema_model=NegotiateSuggestPlan,
        auto_fallback=body.auto_fallback,
    )
    return {"suggestion": parsed.model_dump(mode="json"), "routing": routing}
