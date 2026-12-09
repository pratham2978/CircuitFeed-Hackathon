# syntax=docker/dockerfile:1

FROM python:3.13-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app

WORKDIR /app

RUN addgroup --system --gid 10001 appgroup \
    && adduser --system --uid 10001 --ingroup appgroup appuser

# -----------------------------------------------------------------------------
# Development target (includes test dependencies and uvicorn --reload)
# -----------------------------------------------------------------------------
FROM base AS development

COPY pyproject.toml ./
COPY app ./app

RUN pip install --upgrade pip \
    && pip install -e ".[test]" \
    && chown -R appuser:appgroup /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3)"]

CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--reload", "--reload-dir", "/app/app"]

# -----------------------------------------------------------------------------
# Production builder (builds isolated wheel)
# -----------------------------------------------------------------------------
FROM base AS builder

COPY pyproject.toml ./
COPY app ./app

RUN pip install --upgrade pip \
    && pip wheel --no-cache-dir --wheel-dir /wheels .

# -----------------------------------------------------------------------------
# Production runtime (minimal, non-root, no dev/test tools)
# -----------------------------------------------------------------------------
FROM base AS production

COPY --from=builder /wheels /wheels

RUN pip install --no-cache-dir /wheels/*.whl \
    && rm -rf /wheels \
    && chown -R appuser:appgroup /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3)"]

CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
