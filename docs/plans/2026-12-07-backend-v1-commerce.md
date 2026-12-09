# Kavach V1 Backend Commerce Implementation Plan

**Goal:** Deliver a durable, tenant-isolated buyer-to-supplier commerce workflow for dashboard users, hosted agents, and external MCP agents.

**Architecture:** Extend the existing FastAPI modular monolith and Supabase PostgreSQL schema. REST and MCP adapters call the same domain services, which enforce role, scope, state, policy, and tenant checks inside database transactions. A transactional outbox carries commercial messages; hosted agents call only those services through controlled tools.

**Tech Stack:** Python 3.13, FastAPI, Pydantic 2, asyncpg, MCP Python SDK, PostgreSQL 17, pytest.

---

## Baseline and rules

- Branch: `backend-v1-commerce`, based on `integration/docker-dev` plus merged `backend-auth-codex` and `frontend-auth-antigravity` authentication work.
- Do not edit `frontend/` or deploy production.
- Create additive migrations; never rewrite `0001_initial_schema.sql` after it has been applied.
- Use numeric/Decimal money, explicit business filters, row locks for transitions, unique idempotency keys, and append-only audit rows.
- Commit each verified vertical slice. Keep the existing frontend API contract in mind but record intentional contract changes.

## Task 1: Verify authentication baseline

**Files:** `backend/app/modules/identity/auth.py`, `backend/app/modules/businesses/routes.py`, `backend/tests/test_api.py`, `backend/tests/test_postgres.py`.

1. Run API tests and live PostgreSQL tests on the merged worktree.
2. Confirm `/me/businesses` returns only the caller's memberships and requires a dashboard JWT.
3. Confirm business creation, API keys, and MCP key handling remain tenant-bound.
4. Record the baseline result before changing authorization.

## Task 2: Membership RBAC and invitations

**Files:** create `supabase/migrations/0002_commerce_identity.sql`, `backend/app/modules/identity/permissions.py`, `backend/app/modules/identity/memberships.py`, `backend/app/modules/identity/membership_routes.py`, `backend/tests/test_memberships.py`.

1. Add role/status columns and constraints to memberships; migrate existing memberships to owner.
2. Add an invitation table with unique active invitation, expiry, acceptance, and revocation fields.
3. Map owner, admin, procurement_manager, agent_manager, viewer to per-resource permissions; preserve the explicit API-key scopes.
4. Require a verified dashboard user to accept their own invitation; prohibit last-owner removal.
5. Test role matrix, invite replay, expiry, cross-business access, and concurrent acceptance against PostgreSQL.
6. Commit the migration and routes.

## Task 3: Supplier offerings and versioned policies

**Files:** `supabase/migrations/0003_catalog_policy.sql`, `backend/app/modules/catalog/*`, `backend/app/modules/policy/*`, `backend/tests/test_catalog_policy.py`.

1. Add supplier catalog, pricing, inventory/capacity, MOQ, delivery coverage, and versioned immutable policy records.
2. Add tenant-scoped CRUD/read routes; make policy writes create a new version in one transaction.
3. Implement deterministic policy decisions for budget, category, supplier, round count, and human approval; return evaluated version and rule IDs.
4. Deny on missing or invalid policy data; require a dashboard human for approval decisions.
5. Test boundaries, policy versions, catalog visibility, and fail-closed behavior; commit.

## Task 4: Communication gateway and outbox

**Files:** `supabase/migrations/0004_gateway.sql`, `backend/app/modules/gateway/*`, `backend/tests/test_gateway.py`.

1. Define Pydantic v1 envelopes for RFQ, quote, negotiation, approval, and PO messages.
2. Add durable outbox status, correlation ID, idempotency key, attempt count, claim lease, and dead-letter fields.
3. Insert outbox rows in the same transaction as domain transitions; claim with `FOR UPDATE SKIP LOCKED`.
4. Acknowledge only the current lease; retry with bounded backoff, then dead-letter.
5. Test duplicate delivery, worker races, lease expiry, and rollback; commit.

## Task 5: Procurement vertical slices

**Files:** `supabase/migrations/0005_procurement.sql`, `backend/app/modules/procurement/*`, `backend/app/modules/audit/*`, `backend/tests/test_procurement.py`, `backend/tests/test_postgres_commerce.py`.

1. Implement RFQ draft/update/list/get/send/cancel with locked state transitions and recipient checks.
2. Implement supplier inbound list, quote submit/update/withdraw, and deterministic comparison.
3. Implement bounded negotiation with policy version and round persistence.
4. Implement human approval request/decision, PO creation, audit query, and outbox messages.
5. Apply idempotency on all write operations; test the complete two-business flow and isolation.
6. Commit each vertical slice after live PostgreSQL tests pass.

## Task 6: Hosted buyer then supplier runtime

**Files:** `supabase/migrations/0006_agent_runs.sql`, `backend/app/modules/hosted_agents/*`, `backend/tests/test_hosted_agents.py`.

1. Add durable runs, steps, events, configuration/instruction versions, budgets, trace IDs, cancellation, and failure states.
2. Implement Gemini/Groq provider adapters returning Pydantic-validated structured plans.
3. Implement buyer tools through procurement services; add timeouts, bounded retries, and cost limits.
4. Implement supplier tools through the same services and permissions.
5. Test malformed output, provider outage, retry, cancellation, budget exhaustion, and recovery; commit.

## Task 7: MCP transactional tools and OAuth

**Files:** `backend/app/modules/mcp_gateway/*`, `backend/app/modules/identity/*`, `backend/app/core/config.py`, `backend/tests/test_mcp_client.py`, `backend/tests/test_mcp_oauth.py`.

1. Add the eight requested transactional MCP tools as thin domain-service adapters with per-tool scopes.
2. Replace raw `kav_` keys at the remote MCP HTTP boundary with audience-bound OAuth access tokens from a configured authorization server; keep API keys for explicit non-MCP REST use if required.
3. Publish RFC 9728 Protected Resource Metadata and RFC 6750 challenges, validate issuer/audience/expiry/scope, and reject Supabase dashboard JWTs.
4. Test official MCP clients, OAuth discovery, invalid audience, expired token, scope challenge, and cross-business access; commit.

## Task 8: Final verification and documentation

**Files:** `docs/api-contract.md`, `docs/architecture.md`, `docs/MCP_CONNECTION.md`, `IMPLEMENTATION_STATUS.md`, `backend/README.md`.

1. Run all unit/API/live PostgreSQL/MCP/agent tests and report exact results.
2. Exercise a buyer-to-supplier transaction with one hosted and one external agent path.
3. Update contracts and architecture with state diagrams, permissions, outbox behavior, OAuth discovery, and operational limits.
4. Update implementation tracker from evidence only; verify `git diff --check` and no frontend edits after the auth merge.
5. Commit documentation and leave the branch ready for Antigravity's release review.
