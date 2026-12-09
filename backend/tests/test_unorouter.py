"""Tests for UnoRouter multi-model provider, zero-bill guardrails, and commerce routes."""
import asyncio
from datetime import UTC, datetime, timedelta
import json
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.core.config import Settings
from app.modules.agents import providers, runtime
from app.modules.agents.providers import (
    UnoRouterProvider,
    clear_cooldowns,
    extract_json_object,
    is_free_model,
)
from app.modules.agents.runtime_schemas import ConfigurationInput
from app.modules.identity import repository as identity_repository
from app.modules.policy import engine as policy_engine
from app.modules.policy.schemas import PolicyVersion
from app.modules.procurement import negotiations, quotations, rfqs


def test_is_free_model_and_paid_model_blocked():
    assert is_free_model("gemini-3.5-flash-lite:free")
    assert is_free_model("claude-haiku-5-5:free[1m]")
    assert not is_free_model("gpt-4o")
    assert not is_free_model("claude-sonnet-4.6")

    with pytest.raises(ValueError, match="UNOROUTER_DEFAULT_MODEL"):
        Settings(
            database_url="postgresql://localhost/test",
            supabase_url="https://supabase.test",
            supabase_anon_key="test-key",
            api_key_hmac_secret="x" * 32,
            unorouter_default_model="gpt-4o",
            unorouter_free_only=True,
        )

    provider = UnoRouterProvider(
        "sk-test",
        default_model="gemini-3.5-flash-lite:free",
        fallback_models=["gemma-4-12b:free"],
        free_only=True,
    )
    with pytest.raises(RuntimeError, match="PAID_MODEL_BLOCKED"):
        asyncio.run(provider.generate("gpt-4o", "sys", "hi", {"type": "object"}, 5))


def test_extract_json_object_handles_fences_and_text():
    assert extract_json_object('{"ok": true}') == {"ok": True}
    assert extract_json_object("```json\n{\"ok\": true, \"n\": 2}\n```") == {"ok": True, "n": 2}
    assert extract_json_object("Here is the JSON:\n{\"title\": \"Onions\"}\nDone.") == {"title": "Onions"}


def test_unorouter_multi_model_fallback_and_cooldown():
    clear_cooldowns()
    seen_models: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        model = body["model"]
        seen_models.append(model)
        if model == "gemini-3.5-flash-lite:free":
            return httpx.Response(
                429,
                headers={"retry-after": "30"},
                json={"error": {"message": "rate_limit_exceeded"}},
            )
        if model == "gpt-4o:free":
            return httpx.Response(
                403,
                json={"error": {"code": "consent_required", "message": "needs consent"}},
            )
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "```json\n{\"ok\": true, \"message\": \"healthy\"}\n```"}}],
                "usage": {"prompt_tokens": 12, "completion_tokens": 8},
            },
        )

    provider = UnoRouterProvider(
        "sk-test",
        default_model="gemini-3.5-flash-lite:free",
        fallback_models=["gpt-4o:free", "gemma-4-12b:free"],
        free_only=True,
        transport=httpx.MockTransport(handler),
    )
    result = asyncio.run(
        provider.generate_with_meta(
            "gemini-3.5-flash-lite:free",
            "Return JSON",
            "ping",
            {"type": "object"},
            10,
        )
    )
    assert result.model == "gemma-4-12b:free"
    assert result.free_tier is True
    assert result.payload == {"ok": True, "message": "healthy"}
    assert [a["model"] for a in result.attempts] == [
        "gemini-3.5-flash-lite:free",
        "gpt-4o:free",
        "gemma-4-12b:free",
    ]
    assert "gemini-3.5-flash-lite:free" in providers.current_cooldowns()
    assert "gpt-4o:free" in providers.current_cooldowns()

    # Subsequent call should skip cooled-down models and route straight to gemma-4-12b:free
    seen_models.clear()
    second = asyncio.run(
        provider.generate_with_meta(
            "gemini-3.5-flash-lite:free",
            "Return JSON",
            "ping again",
            {"type": "object"},
            10,
        )
    )
    assert second.model == "gemma-4-12b:free"
    assert seen_models == ["gemma-4-12b:free"]
    clear_cooldowns()


def test_unorouter_routes_and_zero_bill_guards(monkeypatch):
    clear_cooldowns()
    business_id, user_id, rfq_id, quote_id = uuid4(), uuid4(), uuid4(), uuid4()
    settings = Settings(
        database_url="postgresql://localhost/test",
        supabase_url="https://supabase.test",
        supabase_anon_key="test-key",
        api_key_hmac_secret="x" * 32,
        unorouter_api_key="sk-test-unorouter",
        unorouter_default_model="gemini-3.5-flash-lite:free",
        unorouter_free_only=True,
        unorouter_username="pratham2978",
    )

    class Pool:
        def acquire(self, *, timeout): return self
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return None
        async def close(self): return None

    async def open_pool(_): return Pool()
    async def membership(db, tenant, member): return "owner"

    def auth_response(request):
        return httpx.Response(200, json={"id": str(user_id), "role": "authenticated", "is_anonymous": False})

    create_client = httpx.AsyncClient
    monkeypatch.setattr(main, "open_pool", open_pool)
    monkeypatch.setattr(identity_repository, "require_membership", membership)
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: create_client(**kw, transport=httpx.MockTransport(auth_response))
        if kw.get("base_url") == "https://supabase.test"
        else create_client(**kw),
    )

    class StubProvider(UnoRouterProvider):
        async def generate_with_meta(self, model, instructions, prompt, schema, timeout, *, auto_fallback=True):
            if self.free_only and not is_free_model(model):
                raise RuntimeError("PAID_MODEL_BLOCKED")
            if "structuring assistant" in instructions.lower():
                payload = {
                    "title": "50 kg Red Onions",
                    "category": "produce",
                    "budget_limit": "2000",
                    "currency": "INR",
                    "delivery_by": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
                    "delivery_location": "Bengaluru",
                    "items": [{"name": "Red Onions", "quantity": "50", "unit": "kg", "notes": "Grade A"}],
                    "rationale": "Structured for produce RFQ dispatch.",
                }
            elif "policy-aware procurement advisor" in instructions.lower():
                payload = {
                    "recommended_quotation_id": str(quote_id),
                    "summary": "Sahyadri Produce meets quantity and deadline within budget.",
                    "risk_flags": [],
                    "suggested_action": "counter",
                    "suggested_counter_price": "1900",
                    "suggested_message": "Can confirm immediately at ₹1,900.",
                }
            elif "negotiation strategist" in instructions.lower():
                payload = {
                    "action": "counter",
                    "proposed_price": "1880",
                    "message": "Confirming 50 kg at ₹1,880.",
                    "reasoning": "Under ₹2,000 policy cap.",
                }
            else:
                payload = {"ok": True, "message": "UnoRouter routing healthy"}
            return providers.ModelGenerationResult(
                payload=payload,
                prompt_tokens=20,
                completion_tokens=15,
                provider="unorouter",
                model="gemini-3.5-flash-lite:free",
                latency_ms=42,
                free_tier=True,
                attempts=[{"model": "gemini-3.5-flash-lite:free", "status": "ok", "latency_ms": 42}],
            )

    monkeypatch.setattr(
        "app.modules.agents.unorouter_routes.provider_for",
        lambda s, p: StubProvider("sk-test", free_only=s.unorouter_free_only),
    )

    async def fake_rfq_detail(*_):
        return {
            "id": str(rfq_id), "business_id": str(business_id), "title": "Onions",
            "category": "produce", "budget_limit": 2000, "currency": "INR",
            "delivery_by": datetime.now(UTC).isoformat(), "delivery_location": "Bengaluru",
            "status": "quoted", "items": [], "recipients": [],
        }

    async def fake_compare(*_):
        return {"rfq_id": str(rfq_id), "budget_limit": 2000, "recommended_quotation_id": str(quote_id), "rows": []}

    async def fake_quote_detail(*_):
        return {"id": str(quote_id), "rfq_id": str(rfq_id), "buyer_business_id": str(business_id), "total_price": 1950}

    async def fake_rounds(*_):
        return []

    async def fake_policy(*_):
        return PolicyVersion(
            business_id=business_id, version=1, created_by=user_id, max_auto_rfq_budget=5000,
            max_auto_negotiation_budget=2000, max_negotiation_rounds=3,
            require_human_po_approval=True, require_human_payment_approval=True,
            allowed_categories=["produce"], allowed_supplier_business_ids=[],
            blocked_supplier_business_ids=[], created_at=datetime.now(UTC),
        )

    monkeypatch.setattr(rfqs, "detail", fake_rfq_detail)
    monkeypatch.setattr(quotations, "compare", fake_compare)
    monkeypatch.setattr(quotations, "detail", fake_quote_detail)
    monkeypatch.setattr(negotiations, "list_rounds", fake_rounds)
    monkeypatch.setattr("app.modules.agents.unorouter_routes.active_policy", fake_policy)

    app = main.create_app(settings)
    headers = {"Authorization": "Bearer session", "X-Business-Id": str(business_id)}

    with TestClient(app) as client:
        status = client.get("/api/v1/unorouter/status")
        assert status.status_code == 200
        assert status.json()["free_only"] is True
        assert status.json()["configured"] is True

        blocked = client.post(
            "/api/v1/unorouter/route-test",
            headers={"Authorization": "Bearer session"},
            json={"model": "gpt-4o", "prompt": "hi"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["error"]["code"] == "PAID_MODEL_BLOCKED"

        ok = client.post(
            "/api/v1/unorouter/route-test",
            headers={"Authorization": "Bearer session"},
            json={"prompt": "ping"},
        )
        assert ok.status_code == 200
        assert ok.json()["routing"]["estimated_cost_usd"] == 0.0
        assert ok.json()["routing"]["free_tier"] is True

        draft = client.post(
            "/api/v1/unorouter/draft-rfq",
            headers=headers,
            json={"prompt": "Need 50 kg red onions in Bengaluru under 2000"},
        )
        assert draft.status_code == 200
        assert draft.json()["draft"]["title"] == "50 kg Red Onions"

        analysis = client.post(f"/api/v1/unorouter/analyze-rfq/{rfq_id}", headers=headers, json={})
        assert analysis.status_code == 200
        assert analysis.json()["analysis"]["suggested_action"] == "counter"

        suggestion = client.post(f"/api/v1/unorouter/negotiate-suggest/{quote_id}", headers=headers, json={})
        assert suggestion.status_code == 200
        assert suggestion.json()["suggestion"]["proposed_price"] == "1880"

        cfg_blocked = client.post(
            f"/api/v1/agents/{uuid4()}/configurations",
            headers=headers,
            json={"provider": "unorouter", "model": "claude-opus-5", "instructions": "Test"},
        )
        assert cfg_blocked.status_code == 403
        assert cfg_blocked.json()["error"]["code"] == "PAID_MODEL_BLOCKED"
