import json
from decimal import Decimal
from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.policy.schemas import EvaluatedRule, PolicyAction, PolicyDecision, PolicyVersion

POLICY_FIELDS = ("v.business_id,v.version,v.max_auto_rfq_budget,v.max_auto_negotiation_budget,"
                 "v.max_negotiation_rounds,v.require_human_po_approval,v.require_human_payment_approval,"
                 "v.allowed_categories,v.allowed_supplier_business_ids,v.blocked_supplier_business_ids,"
                 "v.created_by,v.created_at")


async def active_policy(db: asyncpg.Pool | asyncpg.Connection, business_id: UUID) -> PolicyVersion:
    row = await db.fetchrow(
        f"SELECT {POLICY_FIELDS} FROM public.policies p "
        "JOIN public.policy_versions v ON v.business_id=p.business_id AND v.version=p.active_version "
        "WHERE p.business_id=$1", business_id, timeout=5,
    )
    if row is None:
        raise ApiError(503, "POLICY_UNAVAILABLE", "Business policy is unavailable.")
    try:
        return PolicyVersion(**dict(row))
    except Exception as exc:
        raise ApiError(503, "POLICY_UNAVAILABLE", "Business policy is invalid.") from exc


def evaluate(policy: PolicyVersion, action: PolicyAction, *, amount: Decimal | None = None,
             category: str | None = None, supplier_id: UUID | None = None,
             round_number: int | None = None, actor_type: str = "user") -> PolicyDecision:
    rules: list[EvaluatedRule] = []

    def add(name: str, passed: bool, detail: str):
        rules.append(EvaluatedRule(rule=name, passed=passed, detail=detail))

    if category is not None:
        allowed = not policy.allowed_categories or category in policy.allowed_categories
        add("allowed_category", allowed, "Category is allowed" if allowed else "Category is blocked")
    if supplier_id is not None:
        allowed = supplier_id not in policy.blocked_supplier_business_ids
        if policy.allowed_supplier_business_ids:
            allowed = allowed and supplier_id in policy.allowed_supplier_business_ids
        add("allowed_supplier", allowed, "Supplier is allowed" if allowed else "Supplier is blocked")
    if action == "rfq_send":
        allowed = amount is not None and amount <= policy.max_auto_rfq_budget
        add("max_auto_rfq_budget", allowed, "RFQ budget is within limit" if allowed else "RFQ budget exceeds limit")
    elif action == "negotiate":
        allowed = amount is not None and amount <= policy.max_auto_negotiation_budget
        add("max_auto_negotiation_budget", allowed, "Negotiation amount is within limit" if allowed else "Negotiation amount exceeds limit")
        rounds_ok = round_number is not None and 0 < round_number <= policy.max_negotiation_rounds
        add("max_negotiation_rounds", rounds_ok, "Round is within limit" if rounds_ok else "Round limit exceeded")
    elif action == "approval_decide":
        add("human_approval", actor_type == "user", "Human decision required")
    elif action not in ("po_create", "payment"):
        raise ValueError(f"Unknown policy action: {action}")

    approval_required = ((action == "po_create" and policy.require_human_po_approval)
                         or (action == "payment" and policy.require_human_payment_approval))
    if approval_required:
        add("human_approval_gate", actor_type == "user", "Human approval is required")
    return PolicyDecision(
        allowed=all(rule.passed for rule in rules),
        approval_required=approval_required,
        policy_version=policy.version,
        rules=rules,
    )


async def evaluate_and_record(db: asyncpg.Connection, business_id: UUID, action: PolicyAction,
                              *, resource_type: str | None = None, resource_id: UUID | None = None,
                              amount: Decimal | None = None, category: str | None = None,
                              supplier_id: UUID | None = None, round_number: int | None = None,
                              actor_type: str = "user",
                              denial_db: asyncpg.Pool | None = None) -> PolicyDecision:
    policy = await active_policy(db, business_id)
    decision = evaluate(policy, action, amount=amount, category=category, supplier_id=supplier_id,
                        round_number=round_number, actor_type=actor_type)
    # A denied domain transaction rolls back. Record denial independently.
    target = denial_db if denial_db is not None and not decision.allowed else db
    await target.execute(
        "INSERT INTO public.policy_decisions "
        "(business_id,policy_version,action,resource_type,resource_id,allowed,approval_required,evaluated_rules) "
        "VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
        business_id, decision.policy_version, action, resource_type, resource_id,
        decision.allowed, decision.approval_required,
        json.dumps([rule.model_dump() for rule in decision.rules]), timeout=5,
    )
    return decision
