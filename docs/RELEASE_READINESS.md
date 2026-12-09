# Kavach V1 — Release Readiness Report

> **Branch:** `integration/docker-dev`  
> **Date:** 2026-12-07  
> **Prepared by:** Antigravity (Integration, Infrastructure, Quality Engineering)

---

## 1. Executive Summary

Kavach V1 authentication, RBAC/memberships, transactional procurement, deterministic policy enforcement, PostgreSQL outbox & hosted agent workers, append-only audit history, and live Next.js 15 UI workflows have been integrated on `integration/docker-dev` and verified against a live migrated local Supabase stack (`0001`–`0006`).

- **Integrated & Verified (Phases 0, 1, 2 [Dev/Staging], 3, 4 [Local/Staging Readiness]):** Full buyer-to-supplier transaction verified end-to-end in real browsers with `NEXT_PUBLIC_USE_MOCKS=false`, live PostgreSQL persistence, live worker restart recovery, and production container builds across all 4 images (`backend`, `frontend`, `outbox-worker`, `agent-worker`).
- **Pending External Infrastructure (Phase 5 Production Rollout):** Provisioning the hosted production Supabase project, configuring production DNS/TLS reverse proxy, running an external OAuth 2.1 authorization server for remote MCP clients (Claude Desktop / Cursor over HTTPS), and executing production smoke tests against the live public domain.

---

## 2. Phase-by-Phase Integration & Verification Record

| Phase | Scope | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Auth & onboarding integration (`backend-auth-codex` + `frontend-auth-antigravity`) | **Verified** | Clean merges on `integration/docker-dev`; SSR cookies, Next.js 15 middleware, PKCE callback, `GET /api/v1/me/businesses`, 0/1/2+ onboarding & selector verified |
| **Phase 1** | Integration controls & CI/CD | **Verified** | Added `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/workflows/ci.yml`, `docs/operations-runbook.md` |
| **Phase 2** | Outbox & agent workers + separate dev/staging/prod Compose | **Verified (Dev/Build); Staging/Prod Ready** | Integrated `outbox-worker` & `agent-worker` across `docker-compose.yml`, `docker-compose.staging.yml`, and `docker-compose.prod.yml` with PID+DB healthchecks & `restart: unless-stopped`; live `outbox-worker` restart test passed |
| **Phase 3** | Live frontend/backend procurement & audit wiring (`NEXT_PUBLIC_USE_MOCKS=false`) | **Verified** | Fixed CORS `Idempotency-Key` preflight, audit export pagination (`le=100`), quotation decimal precision, live polling (`useApi` `pollIntervalMs`), and integrated hosted agent runtime UI (`AgentDetailSheet`) |
| **Phase 4** | Quality engineering suite | **Verified** | `32 passed` pytest (live PostgreSQL + official MCP SDK + concurrency/retry tests), `yarn typecheck`, `yarn lint`, all 4 prod Docker image builds, full Playwright E2E buyer-to-supplier & auth/isolation tests |
| **Phase 5** | Hosted Supabase production deployment & live public smoke test | **Pending** | Production Compose & operations runbook prepared; awaits hosted Supabase credentials, TLS domain routing, and external OAuth 2.1 provider |

---

## 3. Observed Test & Build Results

- **Backend unit, worker retry, MCP & live PostgreSQL integration suite (`pytest tests -q -p no:cacheprovider` with `KAVACH_TEST_DATABASE_URL`):**
  - **`32 passed`** in `6.11s` inside `kavach-backend-dev` against local Supabase (`migrations/0001`–`0006`).
  - Covers: identity key HMAC/revocation/expiration, business & membership atomic transaction rollback, RBAC & invitations, catalog/policy versioning, outbox lease recovery & idempotent delivery (`test_gateway.py`), buyer-to-supplier order flow (`test_procurement_flow.py`), hosted agent timeout/retry recovery (`test_agent_runtime.py`), and official Python MCP client transactional execution (`test_mcp_client.py` & `test_mcp_live_transaction.py`).
- **Frontend static verification:**
  - `yarn typecheck` (`tsc --noEmit`): Passed (`0` errors, `3.45s`).
  - `yarn lint` (`next lint`): Passed (`✔ No ESLint warnings or errors`, `3.73s`).
- **Docker Compose & Production Builds:**
  - `docker compose config -q`, `docker compose -f docker-compose.staging.yml --env-file .env.staging.example config -q`, and `docker compose -f docker-compose.prod.yml --env-file .env.example config -q`: Passed.
  - `docker compose -f docker-compose.prod.yml --env-file .env.example build backend frontend outbox-worker agent-worker`: Passed (`next build` generated all 13 routes + `96.9 kB` middleware cleanly).
- **Live Buyer-to-Supplier V1 E2E Playwright Suite (`qa_v1_e2e.py`, `NEXT_PUBLIC_USE_MOCKS=false`):**
  - Verified live across two real browser accounts (`Buyer Bistro` & `Sahyadri Produce`): sign-up, zero-business onboarding, live `PUT /policies`, hosted agent runtime configuration & queued execution monitoring, live RFQ dispatch, `docker compose restart outbox-worker` resilience, inbound quotation submission, policy-bounded counteroffer, human approval -> atomic PO creation, paginated CSV audit export, mobile `390px` layout, `0` console errors, `0` page errors, `0` HTTP `>= 400` errors.

---

## 4. Known Residual Gaps & Production Launch Blockers

1. **Hosted Supabase Production Project & Backups:** Production `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and PITR backups must be provisioned before Phase 5 cutover.
2. **External OAuth 2.1 Server for Remote MCP:** Remote `/mcp/` fails closed (`503`) unless `MCP_OAUTH_ISSUER`, `MCP_OAUTH_JWKS_URL`, and public HTTPS `MCP_PUBLIC_URL` are configured; interactive Claude Desktop and Cursor compatibility must be smoke-tested over HTTPS in staging/production.
3. **Outbound LLM Provider Keys:** Staging/production `agent-worker` requires live `GEMINI_API_KEY` / `GROQ_API_KEY` secrets for real model completions (queueing/failure handling was verified without live provider charges).
4. **Live Staging Promotion Checklist:** Run `qa_v1_e2e.py` against the deployed `docker-compose.staging.yml` stack before tagging a `main` release.
