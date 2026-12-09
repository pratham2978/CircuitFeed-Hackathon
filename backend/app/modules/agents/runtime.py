"""Durable hosted agent runner. Model output is a proposal, never an authority."""
import asyncio
from datetime import UTC, datetime
from decimal import Decimal
import json
from uuid import UUID

import asyncpg
from pydantic import ValidationError

from app.core.config import Settings
from app.core.errors import ApiError
from app.modules.agents.providers import ModelGenerationResult, ModelProvider, provider_for
from app.modules.agents.runtime_schemas import BuyerNegotiationPlan, BuyerPlan, ConfigurationInput, RunInput, SupplierPlan
from app.modules.catalog import repository as catalog
from app.modules.identity.auth import BusinessContext
from app.modules.identity.schemas import Scope
from app.modules.procurement import negotiations, quotations, rfqs
from app.modules.procurement.schemas import NegotiateInput, QuoteSubmit, RfqCreate, RfqSend

BUYER_SCOPES = frozenset({Scope.RFQS_READ, Scope.RFQS_WRITE, Scope.QUOTATIONS_READ, Scope.NEGOTIATIONS_WRITE})
SUPPLIER_SCOPES = frozenset({Scope.RFQS_READ, Scope.QUOTATIONS_WRITE})


def _public_run(row) -> dict:
    data = dict(row)
    for field in ("request", "result"):
        if isinstance(data.get(field), str):
            data[field] = json.loads(data[field])
    return data


def validate_supplier_plan(plan: SupplierPlan, inbound: dict, offerings: list) -> None:
    by_name = {item["name"].casefold(): item for item in offerings}
    requested = {item["name"].casefold(): item for item in inbound["items"]}
    if len(by_name) != len(offerings) or len(requested) != len(inbound["items"]):
        raise RuntimeError("CATALOG_AMBIGUOUS")
    if len({item.name.casefold() for item in plan.items}) != len(plan.items):
        raise RuntimeError("CATALOG_AMBIGUOUS")
    total_quantity = 0
    stock_total = 0
    for item in plan.items:
        offer = by_name.get(item.name.casefold())
        need = requested.get(item.name.casefold())
        if offer is None or need is None or item.unit != offer["unit"] or item.unit != need["unit"]:
            raise RuntimeError("CATALOG_MISMATCH")
        if (item.quantity < offer["minimum_order_quantity"] or
                item.quantity > offer["available_quantity"] or
                item.quantity > need["quantity"]):
            raise RuntimeError("CATALOG_CAPACITY_EXCEEDED")
        if offer["currency"] != plan.currency:
            raise RuntimeError("CATALOG_CURRENCY_MISMATCH")
        if offer["delivery_regions"] and inbound["delivery_location"].casefold() not in {
            region.casefold() for region in offer["delivery_regions"]
        }:
            raise RuntimeError("CATALOG_DELIVERY_UNAVAILABLE")
        total_quantity += item.quantity
        stock_total += offer["available_quantity"]
    if plan.available_quantity < total_quantity or plan.available_quantity > stock_total:
        raise RuntimeError("CATALOG_CAPACITY_EXCEEDED")


async def configure(db: asyncpg.Pool, business_id: UUID, agent_id: UUID,
                    body: ConfigurationInput) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        agent = await conn.fetchrow(
            "SELECT role,hosting_mode,status FROM public.agents "
            "WHERE id=$1 AND business_id=$2 FOR UPDATE", agent_id, business_id)
        if agent is None or agent["hosting_mode"] != "hosted" or agent["status"] != "active":
            raise ApiError(404, "HOSTED_AGENT_NOT_FOUND", "Active hosted agent was not found.")
        version = await conn.fetchval(
            "SELECT coalesce(max(version),0)+1 FROM public.agent_configuration_versions WHERE agent_id=$1",
            agent_id)
        row = await conn.fetchrow(
            "INSERT INTO public.agent_configuration_versions "
            "(agent_id,business_id,version,provider,model,instructions,max_cost_usd,timeout_seconds,max_attempts) "
            "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
            agent_id, business_id, version, body.provider, body.model, body.instructions,
            body.max_cost_usd, body.timeout_seconds, body.max_attempts)
        return dict(row)


async def enqueue(db: asyncpg.Pool, business_id: UUID, agent_id: UUID,
                  body: RunInput, key: str | None) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        agent = await conn.fetchrow(
            "SELECT role,hosting_mode,status FROM public.agents "
            "WHERE id=$1 AND business_id=$2", agent_id, business_id)
        if agent is None or agent["hosting_mode"] != "hosted" or agent["status"] != "active":
            raise ApiError(404, "HOSTED_AGENT_NOT_FOUND", "Active hosted agent was not found.")
        if agent["role"] not in ("buyer", "supplier"):
            raise ApiError(422, "AGENT_ROLE_UNSUPPORTED", "A hosted agent needs a buyer or supplier role.")
        if agent["role"] == "supplier" and body.rfq_id is None:
            raise ApiError(422, "RFQ_REQUIRED", "Supplier runs need an inbound RFQ.")
        if key:
            existing = await conn.fetchrow(
                "SELECT * FROM public.agent_runs WHERE business_id=$1 AND agent_id=$2 AND idempotency_key=$3",
                business_id, agent_id, key)
            if existing:
                if json.loads(existing["request"]) != body.model_dump(mode="json"):
                    raise ApiError(409, "IDEMPOTENCY_CONFLICT", "The run key was already used with another request.")
                return _public_run(existing)
        config = await conn.fetchrow(
            "SELECT id FROM public.agent_configuration_versions WHERE business_id=$1 AND agent_id=$2 "
            "ORDER BY version DESC LIMIT 1", business_id, agent_id)
        if config is None:
            raise ApiError(409, "AGENT_NOT_CONFIGURED", "Configure the agent before starting a run.")
        row = await conn.fetchrow(
            "INSERT INTO public.agent_runs (business_id,agent_id,configuration_id,request,idempotency_key) "
            "VALUES ($1,$2,$3,$4::jsonb,$5) RETURNING *",
            business_id, agent_id, config["id"], json.dumps(body.model_dump(mode="json")), key)
        await event(conn, row["id"], "queued")
        return _public_run(row)


async def get(db: asyncpg.Pool, business_id: UUID, run_id: UUID) -> dict:
    row = await db.fetchrow(
        "SELECT * FROM public.agent_runs WHERE id=$1 AND business_id=$2", run_id, business_id)
    if row is None:
        raise ApiError(404, "AGENT_RUN_NOT_FOUND", "Agent run was not found.")
    return _public_run(row)


async def cancel(db: asyncpg.Pool, business_id: UUID, run_id: UUID) -> dict:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        row = await conn.fetchrow(
            "UPDATE public.agent_runs SET cancel_requested=true,"
            "status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END,"
            "finished_at=CASE WHEN status='queued' THEN now() ELSE finished_at END "
            "WHERE id=$1 AND business_id=$2 RETURNING *", run_id, business_id)
        if row is None:
            raise ApiError(404, "AGENT_RUN_NOT_FOUND", "Agent run was not found.")
        await event(conn, run_id, "cancel_requested")
        return _public_run(row)


async def event(conn: asyncpg.Connection, run_id: UUID, kind: str, detail: dict | None = None):
    await conn.execute(
        "INSERT INTO public.agent_run_events (run_id,event_type,detail) VALUES ($1,$2,$3::jsonb)",
        run_id, kind, json.dumps(detail or {}))


async def claim(db: asyncpg.Pool) -> dict | None:
    async with db.acquire(timeout=5) as conn, conn.transaction():
        row = await conn.fetchrow(
            "WITH candidate AS (SELECT id FROM public.agent_runs "
            "WHERE status='queued' OR (status='running' AND lease_until < now()) "
            "ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) "
            "UPDATE public.agent_runs r SET status='running',attempt_count=attempt_count+1,"
            "started_at=coalesce(started_at,now()),lease_until=now()+interval '3 minutes' "
            "FROM candidate WHERE r.id=candidate.id RETURNING r.*")
        if row:
            await event(conn, row["id"], "claimed", {"attempt": row["attempt_count"]})
        return _public_run(row) if row else None


async def _step(db: asyncpg.Pool, run_id: UUID, sequence: int, kind: str,
                status: str, input_data: dict | None = None, output: dict | None = None,
                error: str | None = None):
    await db.execute(
        "INSERT INTO public.agent_run_steps (run_id,sequence,kind,status,input,output,error_code) "
        "VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7) "
        "ON CONFLICT (run_id,sequence) DO UPDATE SET status=$4,output=$6::jsonb,error_code=$7",
        run_id, sequence, kind, status, json.dumps(input_data) if input_data else None,
        json.dumps(output) if output else None, error)


async def run_once(db: asyncpg.Pool, settings: Settings,
                   override_provider: ModelProvider | None = None) -> UUID | None:
    run = await claim(db)
    if run is None:
        return None
    run_id = run["id"]
    try:
        config = await db.fetchrow(
            "SELECT * FROM public.agent_configuration_versions WHERE id=$1", run["configuration_id"])
        agent = await db.fetchrow("SELECT role,status,hosting_mode FROM public.agents WHERE id=$1 AND business_id=$2",
                                  run["agent_id"], run["business_id"])
        if not agent or agent["status"] != "active" or agent["hosting_mode"] != "hosted":
            raise RuntimeError("AGENT_INACTIVE")
        request = RunInput.model_validate(run["request"])
        role = agent["role"]
        prompt = f"Current UTC timestamp: {datetime.now(UTC).isoformat()}\n" + request.prompt
        if role == "supplier":
            model_schema = SupplierPlan
            inbound = await rfqs.detail(db, request.rfq_id, run["business_id"])
            prompt += "\nInbound RFQ (JSON): " + json.dumps(inbound, default=str)
            offerings, _ = await catalog.list_items(
                db, run["business_id"], False, inbound["category"], 100, 0)
            prompt += "\nYour active catalog (JSON): " + json.dumps(
                [dict(item) for item in offerings], default=str)
        elif role == "buyer" and request.rfq_id is not None:
            model_schema = BuyerNegotiationPlan
            rfq_detail = await rfqs.detail(db, request.rfq_id, run["business_id"])
            comparison = await quotations.compare(db, request.rfq_id, run["business_id"])
            prompt += "\nRFQ (JSON): " + json.dumps(rfq_detail, default=str)
            prompt += "\nRanked quotations (JSON): " + json.dumps(comparison, default=str)
        elif role == "buyer":
            model_schema = BuyerPlan
            suppliers = await db.fetch(
                "SELECT id, name, category, location FROM public.businesses "
                "WHERE id <> $1 AND status = 'active' ORDER BY created_at DESC LIMIT 25",
                run["business_id"],
            )
            prompt += "\nCandidate network suppliers (JSON): " + json.dumps(
                [dict(s) for s in suppliers], default=str)
        else:
            raise RuntimeError("AGENT_ROLE_UNSUPPORTED")
        provider = override_provider or provider_for(settings, config["provider"])
        await _step(db, run_id, 1, "model", "started", {"prompt": prompt})
        routing_meta: dict | None = None
        if hasattr(provider, "generate_with_meta"):
            gen: ModelGenerationResult = await asyncio.wait_for(
                provider.generate_with_meta(
                    config["model"], config["instructions"], prompt,
                    model_schema.model_json_schema(), config["timeout_seconds"],
                ),
                timeout=config["timeout_seconds"],
            )
            raw, prompt_tokens, output_tokens = gen.payload, gen.prompt_tokens, gen.completion_tokens
            routing_meta = {
                "provider": gen.provider,
                "resolved_model": gen.model,
                "latency_ms": gen.latency_ms,
                "free_tier": gen.free_tier,
                "attempts": gen.attempts,
            }
        else:
            raw, prompt_tokens, output_tokens = await asyncio.wait_for(
                provider.generate(config["model"], config["instructions"], prompt,
                                  model_schema.model_json_schema(), config["timeout_seconds"]),
                timeout=config["timeout_seconds"])
        plan = model_schema.model_validate(raw)
        # Conservative estimate: :free UnoRouter models incur zero cost; paid models checked against cap.
        cost = Decimal("0") if (routing_meta and routing_meta.get("free_tier")) else Decimal(str((prompt_tokens + output_tokens) * 0.00001))
        if cost > config["max_cost_usd"]:
            raise RuntimeError("COST_LIMIT_EXCEEDED")
        step1_output = plan.model_dump(mode="json")
        if routing_meta:
            step1_output["_routing"] = routing_meta
        await _step(db, run_id, 1, "model", "completed", output=step1_output)
        state = await get(db, run["business_id"], run_id)
        if state["cancel_requested"]:
            raise RuntimeError("RUN_CANCELLED")
        scopes = BUYER_SCOPES if role == "buyer" else SUPPLIER_SCOPES
        context = BusinessContext(run["business_id"], scopes, agent_id=run["agent_id"])
        await _step(db, run_id, 2, "domain", "started")
        if role == "buyer" and request.rfq_id is not None:
            proposal = NegotiateInput.model_validate(plan.model_dump(mode="python", exclude={"quotation_id"}))
            result = await negotiations.negotiate(
                db, context, plan.quotation_id, proposal, f"agent:{run_id}:negotiate",
            )
            resource_type = "negotiation"
        elif role == "buyer":
            proposal = RfqCreate.model_validate(plan.model_dump(mode="python"))
            rfq = await rfqs.create(db, context, proposal, f"agent:{run_id}:rfq")
            result = await rfqs.send(db, context, rfq["id"],
                                     RfqSend(supplier_business_ids=plan.supplier_business_ids),
                                     f"agent:{run_id}:send")
            resource_type = "rfq"
        else:
            validate_supplier_plan(plan, inbound, offerings)
            proposal = QuoteSubmit.model_validate({**plan.model_dump(mode="python"),
                                                   "supplier_agent_id": run["agent_id"]})
            result = await quotations.submit(db, context, request.rfq_id, proposal,
                                             f"agent:{run_id}:quote")
            resource_type = "quotation"
        result = {"resource_type": resource_type, "resource_id": str(result["id"])}
        if routing_meta:
            result["routing"] = routing_meta
        await _step(db, run_id, 2, "domain", "completed", output=result)
        async with db.acquire(timeout=5) as conn, conn.transaction():
            await conn.execute(
                "UPDATE public.agent_runs SET status='completed',result=$2::jsonb,"
                "estimated_cost_usd=$3,lease_until=NULL,finished_at=now() WHERE id=$1",
                run_id, json.dumps(result), cost)
            await event(conn, run_id, "completed", result)
    except (Exception, asyncio.CancelledError) as exc:
        code = (str(exc) if isinstance(exc, RuntimeError) else
                "PLAN_INVALID" if isinstance(exc, ValidationError) else
                "DOMAIN_REJECTED" if isinstance(exc, ApiError) else "MODEL_OR_RUNTIME_FAILED")
        retryable = code == "MODEL_OR_RUNTIME_FAILED" and run["attempt_count"] < config["max_attempts"] if 'config' in locals() and config else False
        status = "cancelled" if code == "RUN_CANCELLED" else "queued" if retryable else "failed"
        await _step(db, run_id, 1, "model", "failed", error=code)
        async with db.acquire(timeout=5) as conn, conn.transaction():
            await conn.execute(
                "UPDATE public.agent_runs SET status=$2,error_code=$3,lease_until=NULL,"
                "finished_at=CASE WHEN $2='queued' THEN NULL ELSE now() END WHERE id=$1",
                run_id, status, code)
            await event(conn, run_id, status, {"error_code": code})
    return run_id
