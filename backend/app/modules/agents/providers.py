"""Model adapters return untrusted JSON; the runtime validates every response."""
from dataclasses import dataclass, field
import json
import logging
import re
import time
from typing import Protocol

import httpx

from app.core.config import Settings

log = logging.getLogger(__name__)

# In-memory per-model cooldown timestamps (monotonic seconds) and cached catalog.
_MODEL_COOLDOWNS: dict[str, tuple[float, str]] = {}
_CATALOG_CACHE: dict[str, object] = {"expires_at": 0.0, "items": []}

CURATED_FREE_MODELS: tuple[dict[str, str], ...] = (
    {"id": "gemma-4-12b:free", "family": "Google Gemma", "badge": "5 RPM Free"},
    {"id": "gemini-3.5-flash-lite:free", "family": "Google Gemini", "badge": "Fast JSON"},
    {"id": "allam-2-7b:free", "family": "Allam", "badge": "Low Latency"},
    {"id": "gemini-2.5-flash:free", "family": "Google Gemini", "badge": "Consent"},
    {"id": "gpt-4o:free", "family": "OpenAI GPT", "badge": "Consent"},
    {"id": "gpt-4.1-mini:free", "family": "OpenAI GPT", "badge": "Consent"},
    {"id": "claude-haiku-5-5:free", "family": "Anthropic Claude", "badge": "Consent"},
    {"id": "deepseek-v4.1-flash:free", "family": "DeepSeek", "badge": "Consent"},
    {"id": "glm-5.3-flash:free", "family": "Zhipu GLM", "badge": "Consent"},
    {"id": "qwen3-235b:free", "family": "Alibaba Qwen", "badge": "Consent"},
)


class ModelProvider(Protocol):
    async def generate(self, model: str, instructions: str, prompt: str,
                       schema: dict, timeout: int) -> tuple[dict, int, int]: ...


@dataclass(frozen=True)
class ModelGenerationResult:
    """Structured model output paired with UnoRouter multi-model routing telemetry."""

    payload: dict
    prompt_tokens: int
    completion_tokens: int
    provider: str
    model: str
    latency_ms: int
    free_tier: bool
    attempts: list[dict] = field(default_factory=list)


def is_free_model(model_id: str) -> bool:
    """Return True only when the model identifier explicitly targets UnoRouter's :free tier."""
    normalized = model_id.strip().lower()
    return normalized.endswith(":free") or ":free[" in normalized


def extract_json_object(raw_text: str) -> dict:
    """Parse strict JSON or strip markdown fences / surrounding commentary to extract one JSON object."""
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text).strip()
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        parsed = json.loads(text[start : end + 1])
        if isinstance(parsed, dict):
            return parsed
    raise ValueError("Model output did not contain a JSON object")


def _model_family(model_id: str) -> str:
    low = model_id.lower()
    for prefix, label in (
        ("claude", "Anthropic Claude"),
        ("gpt-", "OpenAI GPT"),
        ("o3", "OpenAI Reasoning"),
        ("o4", "OpenAI Reasoning"),
        ("gemini", "Google Gemini"),
        ("gemma", "Google Gemma"),
        ("deepseek", "DeepSeek"),
        ("glm", "Zhipu GLM"),
        ("kimi", "Moonshot Kimi"),
        ("or-kimi", "Moonshot Kimi"),
        ("qwen", "Alibaba Qwen"),
        ("mistral", "Mistral"),
        ("codestral", "Mistral"),
        ("llama", "Meta Llama"),
        ("nemotron", "NVIDIA Nemotron"),
        ("allam", "Allam"),
    ):
        if prefix in low:
            return label
    return "Other"


def _set_cooldown(model_id: str, seconds: float, reason: str) -> None:
    _MODEL_COOLDOWNS[model_id] = (time.monotonic() + max(1.0, seconds), reason)


def current_cooldowns() -> dict[str, dict]:
    """Return active non-expired model cooldowns for diagnostics."""
    now = time.monotonic()
    active: dict[str, dict] = {}
    for mid, (until, reason) in list(_MODEL_COOLDOWNS.items()):
        remaining = round(until - now, 1)
        if remaining <= 0:
            _MODEL_COOLDOWNS.pop(mid, None)
        else:
            active[mid] = {"retry_in_seconds": remaining, "reason": reason}
    return active


def clear_cooldowns() -> None:
    _MODEL_COOLDOWNS.clear()


class GeminiProvider:
    def __init__(self, key: str):
        self.key = key

    async def generate(self, model, instructions, prompt, schema, timeout):
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": self.key},
                json={"systemInstruction": {"parts": [{"text": instructions}]},
                      "contents": [{"parts": [{"text": prompt}]}],
                      "generationConfig": {"responseMimeType": "application/json",
                                           "responseJsonSchema": schema}},
            )
            response.raise_for_status()
            data = response.json()
        content = data["candidates"][0]["content"]["parts"][0]["text"]
        usage = data.get("usageMetadata", {})
        return json.loads(content), usage.get("promptTokenCount", 0), usage.get("candidatesTokenCount", 0)


class GroqProvider:
    def __init__(self, key: str):
        self.key = key

    async def generate(self, model, instructions, prompt, schema, timeout):
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.key}"},
                json={"model": model,
                      "messages": [{"role": "system", "content": instructions},
                                   {"role": "user", "content": prompt}],
                      "response_format": {"type": "json_object"}},
            )
            response.raise_for_status()
            data = response.json()
        usage = data.get("usage", {})
        return json.loads(data["choices"][0]["message"]["content"]), usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0)


class UnoRouterProvider:
    """Unified UnoRouter adapter with free-tier billing protection and multi-model fallback."""

    def __init__(
        self,
        key: str,
        *,
        base_url: str = "https://api.unorouter.com/v1",
        default_model: str = "gemini-3.5-flash-lite:free",
        fallback_models: list[str] | None = None,
        free_only: bool = True,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.key = key
        self.base_url = base_url.rstrip("/")
        self.default_model = default_model.strip()
        self.fallback_models = [m.strip() for m in (fallback_models or []) if m.strip()]
        self.free_only = free_only
        self.transport = transport

    def _candidate_chain(self, requested_model: str | None) -> list[str]:
        primary = (requested_model or "").strip() or self.default_model
        if self.free_only and not is_free_model(primary):
            raise RuntimeError("PAID_MODEL_BLOCKED")
        ordered: list[str] = []
        for candidate in [primary, self.default_model, *self.fallback_models]:
            if not candidate or candidate in ordered:
                continue
            if self.free_only and not is_free_model(candidate):
                continue
            ordered.append(candidate)
        if not ordered:
            raise RuntimeError("PAID_MODEL_BLOCKED")
        now = time.monotonic()
        ready = [m for m in ordered if _MODEL_COOLDOWNS.get(m, (0.0, ""))[0] <= now]
        cooling = [m for m in ordered if m not in ready]
        cooling.sort(key=lambda m: _MODEL_COOLDOWNS.get(m, (0.0, ""))[0])
        return ready + cooling

    @staticmethod
    def _schema_system_prompt(instructions: str, schema: dict) -> str:
        schema_json = json.dumps(schema, separators=(",", ":"))
        return (
            f"{instructions.strip()}\n\n"
            "CRITICAL OUTPUT CONTRACT: Respond with ONLY a valid JSON object (no markdown, no explanation) "
            f"conforming to this JSON Schema: {schema_json}"
        )

    async def generate_with_meta(
        self,
        model: str,
        instructions: str,
        prompt: str,
        schema: dict,
        timeout: int,
        *,
        auto_fallback: bool = True,
    ) -> ModelGenerationResult:
        chain = self._candidate_chain(model)
        if not auto_fallback:
            chain = chain[:1]
        attempts: list[dict] = []
        started = time.perf_counter()
        system_prompt = self._schema_system_prompt(instructions, schema)
        client_kwargs: dict = {"timeout": timeout}
        if self.transport is not None:
            client_kwargs["transport"] = self.transport

        async with httpx.AsyncClient(**client_kwargs) as client:
            for candidate in chain:
                hop_start = time.perf_counter()
                try:
                    response = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {self.key}",
                            "Content-Type": "application/json",
                            "User-Agent": "Kavach-UnoRouter/1.0",
                        },
                        json={
                            "model": candidate,
                            "messages": [
                                {"role": "system", "content": system_prompt},
                                {"role": "user", "content": prompt},
                            ],
                            "temperature": 0.1,
                        },
                    )
                    hop_ms = round((time.perf_counter() - hop_start) * 1000)
                    if response.status_code == 200:
                        data = response.json()
                        raw_content = data["choices"][0]["message"]["content"]
                        parsed = extract_json_object(raw_content)
                        usage = data.get("usage", {}) or {}
                        prompt_tokens = int(usage.get("prompt_tokens", 0) or 0)
                        completion_tokens = int(usage.get("completion_tokens", 0) or 0)
                        attempts.append({"model": candidate, "status": "ok", "latency_ms": hop_ms})
                        return ModelGenerationResult(
                            payload=parsed,
                            prompt_tokens=prompt_tokens,
                            completion_tokens=completion_tokens,
                            provider="unorouter",
                            model=candidate,
                            latency_ms=round((time.perf_counter() - started) * 1000),
                            free_tier=is_free_model(candidate),
                            attempts=attempts,
                        )
                    body_text = response.text[:240]
                    reason = self._classify_and_cooldown(candidate, response.status_code, body_text, response.headers)
                    attempts.append(
                        {"model": candidate, "status": "error", "http_status": response.status_code,
                         "reason": reason, "latency_ms": hop_ms}
                    )
                except (httpx.HTTPError, KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
                    hop_ms = round((time.perf_counter() - hop_start) * 1000)
                    attempts.append(
                        {"model": candidate, "status": "error", "reason": type(exc).__name__, "latency_ms": hop_ms}
                    )
                    log.warning("UnoRouter attempt failed for %s (%s)", candidate, type(exc).__name__)
        raise RuntimeError("UNOROUTER_ALL_MODELS_FAILED")

    @staticmethod
    def _classify_and_cooldown(candidate: str, status_code: int, body: str, headers: httpx.Headers) -> str:
        low = body.lower()
        if status_code == 429:
            try:
                retry_after = float(headers.get("retry-after", "60") or 60)
            except ValueError:
                retry_after = 60.0
            _set_cooldown(candidate, min(max(retry_after, 5.0), 120.0), "rate_limited")
            return "rate_limited"
        if status_code == 403 and "consent_required" in low:
            _set_cooldown(candidate, 600.0, "consent_required")
            return "consent_required"
        if status_code in (400, 404):
            _set_cooldown(candidate, 180.0, "model_unavailable")
            return "model_unavailable"
        _set_cooldown(candidate, 30.0, f"http_{status_code}")
        return f"http_{status_code}"

    async def generate(self, model, instructions, prompt, schema, timeout):
        res = await self.generate_with_meta(model, instructions, prompt, schema, timeout)
        return res.payload, res.prompt_tokens, res.completion_tokens


async def list_unorouter_models(
    settings: Settings, *, transport: httpx.AsyncBaseTransport | None = None
) -> list[dict]:
    """Fetch and classify UnoRouter models with zero-bill policy metadata."""
    now = time.monotonic()
    raw_items: list[dict] = []
    if now < float(_CATALOG_CACHE.get("expires_at", 0.0)) and _CATALOG_CACHE.get("items"):
        raw_items = list(_CATALOG_CACHE["items"])  # type: ignore[arg-type]
    else:
        headers = {"User-Agent": "Kavach-UnoRouter/1.0"}
        if settings.unorouter_api_key:
            headers["Authorization"] = f"Bearer {settings.unorouter_api_key.get_secret_value()}"
        kwargs: dict = {"timeout": 10.0}
        if transport is not None:
            kwargs["transport"] = transport
        try:
            async with httpx.AsyncClient(**kwargs) as client:
                resp = await client.get(f"{settings.unorouter_base}/models", headers=headers)
                resp.raise_for_status()
                raw_items = resp.json().get("data", [])
                _CATALOG_CACHE["items"] = raw_items
                _CATALOG_CACHE["expires_at"] = now + 300.0
        except Exception as exc:
            log.warning("Falling back to curated UnoRouter catalog (%s)", type(exc).__name__)
            raw_items = [
                {"id": item["id"], "supported_endpoint_types": ["openai"]}
                for item in CURATED_FREE_MODELS
            ]

    cooldowns = current_cooldowns()
    curated_ids = {item["id"]: item for item in CURATED_FREE_MODELS}
    results: list[dict] = []
    for item in raw_items:
        mid = str(item.get("id", "")).strip()
        if not mid:
            continue
        endpoints = item.get("supported_endpoint_types") or []
        if "image-generation" in endpoints or "embedding" in endpoints or "aihorde" in endpoints:
            continue
        if endpoints and "openai" not in endpoints:
            continue
        free = is_free_model(mid)
        if settings.unorouter_free_only and not free:
            continue
        cd = cooldowns.get(mid)
        results.append({
            "id": mid,
            "family": curated_ids.get(mid, {}).get("family") or _model_family(mid),
            "is_free": free,
            "allowed": free or not settings.unorouter_free_only,
            "recommended": mid in curated_ids,
            "status": "cooling_down" if cd else "ready",
            "retry_in_seconds": cd["retry_in_seconds"] if cd else 0.0,
            "endpoints": endpoints,
        })
    results.sort(key=lambda r: (0 if r["id"] == settings.unorouter_default_model else 1, 0 if r["recommended"] else 1, r["id"]))
    return results


def provider_for(settings: Settings, provider: str) -> ModelProvider:
    if provider == "unorouter" and settings.unorouter_api_key:
        return UnoRouterProvider(
            settings.unorouter_api_key.get_secret_value(),
            base_url=settings.unorouter_base,
            default_model=settings.unorouter_default_model,
            fallback_models=settings.unorouter_fallback_chain,
            free_only=settings.unorouter_free_only,
        )
    if provider == "gemini" and settings.gemini_api_key:
        return GeminiProvider(settings.gemini_api_key.get_secret_value())
    if provider == "groq" and settings.groq_api_key:
        return GroqProvider(settings.groq_api_key.get_secret_value())
    raise RuntimeError("MODEL_PROVIDER_UNAVAILABLE")
