# Kavach V1 — Integration Controls, Staging & Production Operations Runbook

## 1. Integration Controls & Branch Governance

- **Branch model:**
  - Feature branches (`backend-*`, `frontend-*`, `docs-*`) merge via PR into **`integration/docker-dev`**, never directly to `main`.
  - **`main`** accepts promotions only from an integrated, tested `integration/docker-dev` state.
- **Module ownership (`.github/CODEOWNERS` & `docs/architecture.md` §8):**
  - **Codex:** `backend/app/core/`, `backend/app/modules/*`, `supabase/migrations/`
  - **Emergent:** `frontend/src/app/`, `frontend/src/components/`, `frontend/src/lib/` (authentication & Supabase SSR integrated with Antigravity)
  - **Antigravity:** `docs/`, `IMPLEMENTATION_STATUS.md`, `.github/`, `docker-compose*.yml`, `.env*.example`, `backend/tests/`
- **Required PR gates (`.github/workflows/ci.yml` & `.github/PULL_REQUEST_TEMPLATE.md`):**
  1. No tracked `.env` or secret files.
  2. Valid `docker-compose.yml`, `docker-compose.staging.yml`, and `docker-compose.prod.yml` configurations.
  3. Backend unit, MCP client, and live Supabase PostgreSQL tests (`pytest`).
  4. Frontend `yarn typecheck`, `yarn lint`, and production `yarn build`.
  5. For UI/MCP changes: real Playwright browser QA and MCP interoperability verification (never relying solely on HTTP `200`).

---

## 2. Environment Separation

| Environment | Compose File | Env Template | Auth & Database | Image Target |
| :--- | :--- | :--- | :--- | :--- |
| **Development** | `docker-compose.yml` | `.env.example` → `.env` | Local Supabase CLI (`127.0.0.1:54321` / `54322`) | `development` (hot reload) |
| **Staging** | `docker-compose.staging.yml` | `.env.staging.example` → `.env.staging` | Isolated hosted staging Supabase project | `production` (compiled static/server assets) |
| **Production** | `docker-compose.prod.yml` | Deployment secrets / `.env.production` | Hosted production Supabase project with PITR | `production` (`unless-stopped`, non-root) |

**Secret Hygiene Rules:**
- Never expose `SUPABASE_SERVICE_ROLE_KEY`, `API_KEY_HMAC_SECRET`, `SESSION_SECRET`, `DATABASE_URL`, `GEMINI_API_KEY`, or `GROQ_API_KEY` in `NEXT_PUBLIC_*` variables, Dockerfiles, or Compose files.
- Rotate `API_KEY_HMAC_SECRET` and `SESSION_SECRET` independently per environment (`python -c "import secrets; print(secrets.token_hex(32))"`).

---

## 3. Supabase Migrations & Backup Strategy

- All schema changes must be forward-only SQL migrations in `supabase/migrations/` reviewed before merge.
- Local verification:
  ```powershell
  npx --yes supabase db reset
  docker compose exec -T -e KAVACH_TEST_DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:54322/postgres backend pytest tests -q -p no:cacheprovider
  ```
- Hosted Staging / Production rollout:
  ```bash
  npx supabase link --project-ref <project-ref>
  npx supabase db push --dry-run
  npx supabase db push
  ```
- **Backups:** Enable Supabase automated daily backups + Point-in-Time Recovery (PITR) on production, and take a pre-migration snapshot before applying any schema migration (`pg_dump --schema=public`).

---

## 4. HTTPS, Domains & MCP Connectivity

- Production & Staging require TLS termination (Caddy / Nginx / Cloudflare / Fly / Cloud Run) routing:
  - `https://app.<domain>` → `frontend:3000`
  - `https://api.<domain>` → `backend:8000` (must preserve streaming HTTP / no response buffering on `/mcp/` and `/mcp`, and preserve exact `Host` / `Authorization` / `X-Business-Id` headers).
- Configure Supabase Auth **Site URL** and **Redirect URLs**:
  - `Site URL`: `https://app.<domain>`
  - `Additional Redirect URLs`: `https://app.<domain>/auth/callback`, `https://app.<domain>/reset-password`
- Set `MCP_PUBLIC_URL=https://api.<domain>/mcp/` and `NEXT_PUBLIC_MCP_ENDPOINT=https://api.<domain>/mcp/` so MCP discovery snippets and Claude Desktop / Cursor clients receive the public HTTPS endpoint.

---

## 5. Background Outbox Worker Readiness (Phase 2 Contract)

*(Pending Codex delivery of `backend-v1-commerce` PostgreSQL outbox & workflow tables.)*

Once Codex ships the outbox worker entrypoint:
- Add a dedicated `worker` service to `docker-compose.yml`, `docker-compose.staging.yml`, and `docker-compose.prod.yml` using the same `backend` image with an explicit worker command and `restart: unless-stopped`.
- Required worker guarantees to verify before production promotion:
  - Idempotent job claiming via `FOR UPDATE SKIP LOCKED` with lease timeouts (`locked_until`).
  - Automatic recovery of stale leases after worker crash/restart (`SIGKILL` test).
  - Exponential backoff retry with `attempts`, `max_attempts`, and explicit `dead_letter` / `failed` terminal state transition (never silent drops).
  - Duplicate delivery test verifying identical outbox events or gateway retries do not double-issue quotations, approvals, or purchase orders.

---

## 6. Monitoring, Alerting & Rollback

- **Health checks:**
  - Backend: `GET /api/v1/health` (verifies `SELECT 1` DB connectivity; returns `503 DATABASE_UNAVAILABLE` on DB failure).
  - Frontend: container healthcheck on `http://127.0.0.1:3000`.
- **Alert targets:** HTTP `5xx` rate, `/api/v1/health` consecutive failures, `401`/`403` anomaly spikes, PostgreSQL connection pool saturation, and (once Phase 2 lands) outbox queue lag / dead-letter count.
- **Rollback procedure:**
  1. Re-tag and redeploy previous known-good `kavach-prod-backend` & `kavach-prod-frontend` container digests (`docker compose -f docker-compose.prod.yml up -d --no-build`).
  2. Never run destructive down-migrations on live data; apply forward compensating SQL migrations or restore PITR snapshot if schema rollback is required.
