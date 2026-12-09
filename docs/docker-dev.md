# Kavach — Local Docker & Supabase Development Guide

This guide covers the Dockerized development workflow for **Kavach** across `frontend` (Next.js), `backend` (FastAPI + MCP Gateway), and the local **Supabase CLI** stack.

---

## 1. Architecture & Networking Overview

- **No duplicate PostgreSQL container:** PostgreSQL, GoTrue Auth, PostgREST, Studio, and Mailpit are managed by the Supabase CLI (`supabase/config.jsonc` + `supabase/migrations/`), not duplicated inside `docker-compose.yml`.
- **Docker Compose (`docker-compose.yml`):** Orchestrates `backend` (port `8000`) and `frontend` (port `3000`) on a dedicated bridge network (`kavach-dev-network`) with `depends_on: condition: service_healthy`.
- **Container-to-Supabase Connectivity:** `backend` uses `extra_hosts: ["host.docker.internal:host-gateway"]` and `DOCKER_DATABASE_URL` / `DOCKER_SUPABASE_URL` so it connects to the host-exposed Supabase ports (`54322` Postgres, `54321` Auth/API) while host tools (`pytest`, `psql`) use `127.0.0.1`.
- **Container-to-Container Connectivity:** `frontend` reaches `backend` internally via `http://backend:8000/api/v1` (`INTERNAL_API_BASE_URL`), while browser requests from the host use `http://localhost:8000/api/v1` (`NEXT_PUBLIC_API_BASE_URL`) and `http://localhost:8000/mcp/` (`NEXT_PUBLIC_MCP_ENDPOINT`; `/mcp` is also supported as a no-redirect alias). See [MCP_CONNECTION.md](MCP_CONNECTION.md) for client configuration.
- **Hot Reload:**
  - `backend`: `./backend:/app` bind mount with `uvicorn --reload --reload-dir /app/app`.
  - `frontend`: `./frontend:/app` bind mount with `WATCHPACK_POLLING=true` and named container volumes for `/app/node_modules` and `/app/.next`.
- **Production Separation:** Production deployment settings live separately in `docker-compose.prod.yml` using the `production` targets in `backend/Dockerfile` and `frontend/Dockerfile` (non-root users, no bind mounts, no `--reload`).

---

## 2. Port Map

| Service | Host Port | Managed By |
| :--- | :--- | :--- |
| Frontend (Next.js) | `3000` | `docker-compose.yml` |
| Backend (FastAPI + `/mcp/`) | `8000` | `docker-compose.yml` |
| Supabase API Gateway (Kong / Auth / REST) | `54321` | Supabase CLI (`supabase start`) |
| Supabase PostgreSQL | `54322` | Supabase CLI (`supabase start`) |
| Supabase Studio | `54323` | Supabase CLI (`supabase start`) |
| Supabase Mailpit (local SMTP UI) | `54324` | Supabase CLI (`supabase start`) |
| Supabase Analytics | `54327` | Supabase CLI (`supabase start`) |
| Edge Runtime Inspector | `8083` | Supabase CLI (`supabase start`) |

---

## 3. Initial Environment Setup

1. Copy `.env.example` to `.env` (never commit `.env`):
   ```powershell
   Copy-Item .env.example .env
   ```
2. Start the local Supabase stack (applies `supabase/migrations/0001_initial_schema.sql` automatically):
   ```powershell
   npx --yes supabase start
   ```
3. Inspect local Supabase credentials and copy `ANON_KEY` and `SERVICE_ROLE_KEY` into `.env`:
   ```powershell
   npx --yes supabase status
   ```
4. Generate a stable `API_KEY_HMAC_SECRET` and `SESSION_SECRET` and place them in `.env`:
   ```powershell
   python -c "import secrets; print(secrets.token_hex(32))"
   ```

---

## 4. Exact Startup, Validation & Shutdown Commands

### Validate Compose Configuration
```powershell
docker compose config --quiet
docker compose -f docker-compose.prod.yml --env-file .env.example config --quiet
```

### Build & Start Local Development Stack
```powershell
npx --yes supabase start
docker compose up -d --build --wait
```

### Check Status & Health
```powershell
docker compose ps
npx --yes supabase status
Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/v1/health" -UseBasicParsing
Invoke-WebRequest -Uri "http://127.0.0.1:3000" -UseBasicParsing
```

### Run Backend Tests Inside Docker (Including Live PostgreSQL Integration Tests)
```powershell
docker compose exec -e KAVACH_TEST_DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:54322/postgres backend pytest tests -q -p no:cacheprovider
```

### Run Live MCP Smoke Test Inside Docker
```powershell
docker compose exec -T -e KAVACH_MCP_URL=http://127.0.0.1:8000/mcp/ -e KAVACH_MCP_TEST_TOKEN=<business-api-key> backend python -m app.scripts.mcp_smoke
```

### View Logs & Debug Inside Containers
```powershell
docker compose logs -f backend
docker compose logs -f frontend
docker compose exec backend sh
docker compose exec frontend sh
```

### Reset Local Supabase Database (Re-apply Migrations Cleanly)
```powershell
npx --yes supabase db reset
```

### Shutdown
```powershell
# Stop app containers (keep volumes and Supabase data)
docker compose down

# Stop app containers and clear frontend dependency/build cache volumes
docker compose down -v

# Stop local Supabase stack
npx --yes supabase stop
```

### Production Compose Build & Run (Separate Deployment Config)
```powershell
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production down
```
