# Kavach backend

The backend serves health, API-key management, business registry, and agent registry routes under `/api/v1`. It also mounts four read-only MCP tools over Streamable HTTP at the canonical `/mcp/` endpoint: `discover_businesses`, `discover_agents`, `get_business_profile`, and `get_agent_capabilities`. The initial migration creates the procurement tables and default policies. The [API contract](../docs/api-contract.md) describes the remaining procurement routes and MCP tools planned for later phases. See [MCP connection setup](../docs/MCP_CONNECTION.md) for external client configuration.

## Local setup

Use Python 3.11 or later and a Supabase project or a local Supabase stack. Set `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `API_KEY_HMAC_SECRET` in the environment or a `.env` file based on [the template](../.env.example). Generate the HMAC secret with `python -c "import secrets; print(secrets.token_hex(32))"`. Keep it stable across backend instances. Changing it invalidates previously issued API keys.

Use the direct PostgreSQL connection string or a session-mode pooler connection string. Use certificate verification (`sslmode=verify-full` and the appropriate CA trust configuration) for hosted connections. The backend uses its PostgreSQL connection for data access and the project’s anon key for Supabase Auth user verification. `CORS_ORIGINS` accepts a comma-separated list of frontend origins and defaults to `FRONTEND_URL`.

Apply `supabase/migrations/0001_initial_schema.sql` to an empty Supabase project with the migration owner's PostgreSQL connection. From the repository root, with `DATABASE_URL` already exported:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_initial_schema.sql
python -m pip install -e './backend[test]'
python -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

`GET /api/v1/health` probes PostgreSQL and returns `200` with the backend version or `503` if the connection fails. Interactive API documentation is available at `/docs`.

## Dashboard identity and API keys

During this phase, a trusted database administrator provisions the initial business and membership. First create the operator in Supabase Auth, then insert the business and link its returned UUID to the existing `auth.users.id` in `public.business_memberships`. The business insert creates its default approval policy automatically. Only grant membership to operators who can manage credentials for the business.

The dashboard sends `Authorization: Bearer <Supabase access token>` and `X-Business-Id: <business UUID>` to create, list, or revoke keys for that business. A successful creation returns the plaintext exactly once. Listing returns metadata and a revocation request returns `204`. Key changes and successful key authentication create audit events. The database stores the lookup prefix and an HMAC-SHA256 digest and never receives the plaintext.

Backend modules can use `require_scopes(...)` to authenticate business credentials and obtain the tenant context. For API keys, the verified key record fixes the tenant. For dashboard requests, the backend verifies the Supabase session and checks database membership. The migration blocks direct `anon` and `authenticated` Data API access to these tables. Backend queries must use the authenticated `business_id` and explicit participant filters for shared procurement records.

## Tests

```sh
python -m pytest backend/tests
```

The API tests use test doubles for Supabase Auth and persistence. To also exercise the actual database repository, constraints, and triggers, set `KAVACH_TEST_DATABASE_URL` to a disposable **local Supabase** database with the migration applied. The integration test uses the database owner connection and rolls back its fixture transaction.

## Verify the migration on disposable local Supabase

Install the Supabase CLI and PostgreSQL `psql` client. Start a fresh local Supabase stack with `supabase start`, then use `supabase status` to obtain its local DB URL, API URL, and anon key. On a **fresh database**, set `DATABASE_URL` and `KAVACH_TEST_DATABASE_URL` to the local DB URL, set `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the local API values, and generate a stable `API_KEY_HMAC_SECRET`. Do not point the test URL at production: the integration tests insert an `auth.users` fixture and require owner privileges.

From the repository root in PowerShell:

```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_initial_schema.sql
python -m pip install -e './backend[test]'
python -m pytest backend/tests/test_postgres.py -q -p no:cacheprovider
python -m pytest backend/tests -q -p no:cacheprovider
```

If Supabase has already applied `0001_initial_schema.sql` automatically, do not apply it a second time; run the tests directly. The PostgreSQL tests inspect all 15 tables, representative foreign keys, constraints, indexes, the default policy and audit triggers, API-key lifecycle, tenant isolation, and rollback behavior. The migration is **not verified** until those tests pass against the migrated database.

Business onboarding uses a Supabase dashboard session without `X-Business-Id` for the initial `POST /api/v1/businesses` request. The backend creates membership for that user in the same database transaction. Other registry calls require dashboard membership or a business API key with the corresponding read/write scope. MCP requests require a business API key with `mcp:invoke` plus the relevant `businesses:read` or `agents:read` scope.

## MCP client verification

The canonical endpoint is `http://127.0.0.1:8000/mcp/` for local use. `/mcp` is an authenticated alias handled without an HTTP redirect. Every request, including initialization, notifications, tool listing and tool calls, must carry `Authorization: Bearer <business API key>`.

For a public HTTPS hostname, set `MCP_PUBLIC_URL=https://YOUR_HOST/mcp/` and preserve the `Host` header through the reverse proxy. The MCP SDK otherwise allows only local hostnames as a DNS rebinding safeguard.

From `backend/` in PowerShell, with a running backend and a key scoped to `mcp:invoke`, `businesses:read` and `agents:read`:

```powershell
$env:KAVACH_MCP_URL = 'http://127.0.0.1:8000/mcp/'
$env:KAVACH_MCP_TEST_TOKEN = '<business API key>'
python -m app.scripts.mcp_smoke
```

The smoke test uses the official Python MCP `ClientSession` and Streamable HTTP client, lists all four tools, and calls the two read-only discovery tools. It does not create or update business data and never prints the key. The automated official-client tests run a real localhost HTTP server with test doubles for persistence. They do not establish live Supabase connectivity; run the smoke test against a migrated local instance to verify that final integration.
