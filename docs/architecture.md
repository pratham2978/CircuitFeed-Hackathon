# Kavach — Architecture & Ownership Specification

> **Status:** V1 backend implemented on `backend-v1-commerce`; the original baseline below is historical.
> **Primary Reference:** Kavach Master Project Brief.

---

## V1 implementation update (2026-12-07)

The implemented backend follows the modular monolith described below. Migrations `0001`–`0006` add memberships and invitations, supplier catalog, immutable policy versions, commercial outbox/inbox, procurement state, and hosted-agent runs. RFQ dispatch, quotation submission, negotiation, approval decisions and PO creation use PostgreSQL transactions and tenant checks. Commercial messages carry schema version, correlation ID and idempotency key; workers lease rows, acknowledge delivery and dead-letter exhausted attempts.

The hosted Buyer Agent turns a Pydantic-validated model plan into RFQ creation and dispatch; the Supplier Agent receives its active catalog and turns a validated plan into a quotation for an inbound RFQ. The supplier runtime checks offered items against catalog stock, MOQ, currency, unit and delivery coverage. Gemini and Groq adapters only produce JSON proposals. Domain services enforce policy and authorization. Run, step and event tables preserve trace IDs, attempt counts, cost estimates and failure states. A separate worker processes queued runs.

Remote MCP is an OAuth protected resource. `MCP_PUBLIC_URL` defines the token audience; the configured authorization server signs access tokens advertised via Protected Resource Metadata. The MCP endpoint rejects dashboard Supabase JWTs and `kav_` keys. It rechecks local membership or external-agent status on every request. `kav_` keys remain scoped REST credentials. The baseline section's API-key MCP references are superseded by this update and [the current backend contract](api-contract.md).

The local test suite validates live PostgreSQL buyer-to-supplier PO flow, hosted buyer and supplier runs, external-agent MCP transactions against PostgreSQL, idempotency, isolation, policy rules, outbox leases and the official MCP client against a local OAuth test issuer. Production deployment and external hosted-client verification remain subject to Antigravity's release review.

## 1. Product Vision & Scope

**Kavach** is an Open Agentic Commerce Network enabling independent businesses to register, discover peers and AI agents, exchange structured commercial requests, negotiate within business-configured policies, obtain human approval, and coordinate transactions with full auditability.

- **Core Platform (Reusable):** Business Registry, Agent Registry, Discovery Engine, Identity & Trust Layer, Communication Gateway, Policy Engine, Transaction Layer, Audit Logs, and Centralized MCP Gateway.
- **First Application (MVP):** Automated Business Procurement (RFQ → Quotation → Comparison → Policy-Controlled Negotiation → Human Approval → Purchase Order + Audit Log).
- **Reference Demo Scenario:** A restaurant needs **50 kg of onions by tomorrow** within a **₹2,000 budget**. Its buyer agent discovers suppliers, issues RFQs, collects quotations, compares price/availability/delivery, negotiates within policy bounds, routes the winning quote for human approval, and generates a purchase order with an immutable audit record.

---

## 2. Architectural Style: Modular Monolith

For hackathon speed, reliability, and clear domain boundaries, Kavach uses a **modular monolith** rather than microservices:

1. **Backend (`backend/`)**: Single Python **FastAPI** application organizing domain modules under `backend/app/modules/`, plus an embedded **Official Python MCP SDK** server mounted over **Streamable HTTP** at `/mcp/`.
2. **Database (`supabase/`)**: **Supabase PostgreSQL** as the single system of record, accessed via parameterized queries/ORM with strict tenant (`business_id`) isolation.
3. **Frontend (`frontend/`)**: Single **Next.js (App Router, TypeScript)** application styled with **Tailwind CSS**, **shadcn/ui**, **Lucide React**, and **Framer Motion** using a restrained enterprise SaaS aesthetic.
4. **AI Layer (Server-side only)**: **Google Gemini** (primary reasoning/agent workflows) and **Groq** (low-latency inference/fallback), invoked strictly from backend modules—never from the browser.
5. **Optional Extensions (Post-MVP only)**: Redis (caching/rate limiting/queues) and a blockchain testnet (transaction evidence anchoring) will only be introduced after the core end-to-end procurement workflow is verified.

---

## 3. Repository Structure

```text
Kavach/
├── .env.example                  # Environment variable template (no secrets)
├── .gitignore                    # Git exclusions for Python, Node, env, IDE files
├── IMPLEMENTATION_STATUS.md      # Live implementation tracker (Antigravity)
├── docs/
│   ├── architecture.md           # This document
│   └── api-contract.md           # REST API + MCP tool contract
├── backend/                      # FastAPI + MCP Gateway (Codex)
│   ├── app/
│   │   ├── core/                 # Config, DB client, crypto/key hashing, errors
│   │   └── modules/
│   │       ├── identity/         # Business-scoped auth, API keys, scopes, revocation
│   │       ├── businesses/       # Business registry & discovery
│   │       ├── agents/           # Agent registry & discovery
│   │       ├── gateway/          # Structured commercial message exchange
│   │       ├── policy/           # Business policy evaluation & enforcement
│   │       ├── procurement/      # Buyer/Supplier agents, RFQs, quotes, negotiation, approvals, POs
│   │       ├── audit/            # Append-only audit log recording & querying
│   │       └── mcp/              # Centralized remote MCP server (Streamable HTTP)
│   └── tests/                    # Unit & integration tests (Antigravity / Codex)
├── frontend/                     # Next.js App Router SaaS UI (Emergent)
│   └── src/
│       ├── app/                  # 7 initial pages + layout
│       ├── components/           # Reusable UI & shadcn/ui components
│       └── lib/                  # Typed API client, schemas, auth helpers
└── supabase/
    └── migrations/               # Versioned SQL migrations & indexes (Codex)
```

---

## 4. Core Capabilities & BYOA Distinction

### 4.1 Network Infrastructure vs. Procurement Application

| Layer | Module | Responsibility |
| :--- | :--- | :--- |
| Infrastructure | `identity` | Scoped business credentials, hashed API keys, expiration, revocation, tenant context |
| Infrastructure | `businesses` | Business profiles, categories, service regions, verification status, discovery search |
| Infrastructure | `agents` | Registered AI agents (buyer/supplier/general), capabilities, transport/endpoint metadata, discovery |
| Infrastructure | `gateway` | Validated, structured commercial envelope delivery between businesses/agents |
| Infrastructure | `policy` | Deterministic authorization checks (budget limits, approval requirements, scope & counterparty rules) |
| Infrastructure | `audit` | Tamper-evident event history for every auth, policy, negotiation, approval, and order action |
| Infrastructure | `mcp` | Centralized remote MCP server (Streamable HTTP) exposing permitted network tools to external agents |
| Application | `procurement` | Buyer Agent, Supplier Agent, RFQs, Quotations, Comparison, Negotiation, Human Approvals, Purchase Orders |

### 4.2 Bring Your Own Agent (BYOA): Two Distinct Concepts

Kavach explicitly separates **external tool access** from **network discoverability**:

1. **Connecting an External MCP Agent (BYOA Access):**
   - An external assistant or custom agent (Claude, custom Python agent, custom TypeScript agent, developer CLI) connects to Kavach's centralized remote MCP endpoint (`/mcp/`) via **Streamable HTTP**.
   - It authenticates using a **business-scoped API key** with explicit permission scopes.
   - It can only execute actions permitted by both the key's scopes and the business's backend Policy Engine.
2. **Registering an Agent as a Discoverable Business Representative:**
   - A separate registry capability (`agents` module) where a business registers an agent identity on the Kavach network with its role (`buyer`, `supplier`, `hybrid`), supported product categories, capabilities, and status.
   - An external MCP-connected agent is **not** automatically discoverable by other businesses unless explicitly registered in the Agent Registry.

---

## 5. High-Level Data Flow (Procurement Example)

```text
[Restaurant Owner / Buyer Agent (Hosted or External MCP)]
   │
   ├─► 1. Discover Suppliers (businesses + agents modules)
   ├─► 2. Create & Send RFQ (procurement + gateway + policy check)
   │
[Supplier Agents (Hosted or External MCP)]
   │
   ├─► 3. Submit Structured Quotations (procurement + schema validation + audit)
   │
[Buyer Agent + Policy Engine]
   │
   ├─► 4. Compare Quotations (price, quantity, delivery window)
   ├─► 5. Policy-Controlled Negotiation (bounded by max budget & round limits)
   ├─► 6. Create Pending Approval (Policy Engine requires human approval by default)
   │
[Restaurant Owner (Frontend Approvals Page)]
   │
   └─► 7. Approve Purchase ──► Create Purchase Order + Append Audit Log
```

---

## 6. Security & Trust Architecture

Every requirement below is mandatory from day one:

1. **Business-Scoped Authentication & Tenant Isolation:** Every business-owned resource carries `business_id`. Queries and mutations must enforce tenant ownership server-side (and via Postgres RLS where applicable).
2. **Hashed API Keys Only:** Raw API keys (e.g., `kav_live_<prefix>_<random>`) are displayed **once** at creation time. Only a lookup `prefix` and cryptographic hash (`HMAC-SHA256` with server secret `API_KEY_HMAC_SECRET`) are stored in `business_api_keys`.
3. **Granular Scopes, Expiration & Revocation:** Every API key stores an explicit `scopes` array, optional `expires_at`, and `revoked_at`. Auth middleware rejects expired, revoked, or under-scoped keys immediately.
4. **No Unauthenticated Mutating MCP Server:** The `/mcp/` Streamable HTTP endpoint requires valid credentials on every request/session. Unauthenticated clients cannot read private business data or mutate network state.
5. **Policy Engine Gatekeeping:** Important actions (sending high-value RFQs, negotiation counteroffers, PO creation, payment triggers) must pass `policy` evaluation on the backend.
6. **Human-in-the-Loop Defaults:**
   - **Purchase Orders** require explicit human approval by default before moving from `pending_approval` to `approved`/`issued`.
   - **Payments** (when introduced) require explicit human authorization—never autonomous agent execution by default.
7. **Untrusted External Input:** All payloads from external MCP agents or webhook/gateway messages are treated as untrusted, validated strictly with Pydantic schemas, sanitized, rate-limited, and logged.
8. **Server-Side Secrets Only:** LLM keys (`GEMINI_API_KEY`, `GROQ_API_KEY`), `SUPABASE_SERVICE_ROLE_KEY`, and `API_KEY_HMAC_SECRET` remain strictly in backend environment variables.
9. **Comprehensive Audit Trail:** Every registration, key lifecycle change, RFQ dispatch, quotation submission, negotiation message, policy block/allow, human approval/rejection, and PO creation writes an entry to `audit_logs`.

---

## 7. Initial Frontend Pages (Emergent)

UI design direction: clean, high-trust enterprise SaaS (neutral surfaces, clear typography, high information density without clutter, restrained status badges, no excessive gradients or decorative bloat).

1. **Dashboard** (`/`) — KPIs (active RFQs, pending approvals, active agents, completed POs), quick procurement launch, recent audit feed.
2. **Business Network** (`/network`) — Register/manage own business profile; search & filter discoverable supplier/buyer businesses.
3. **Agent Registry** (`/agents`) — Register hosted or external business representative agents; inspect capabilities and active status.
4. **Procurement** (`/procurement`) — Create RFQs, dispatch to discovered suppliers, view side-by-side quotation comparisons, inspect/trigger policy-bounded negotiations, view issued POs.
5. **Approvals** (`/approvals`) — Human-in-the-loop review queue for pending Purchase Orders with policy summary, negotiation history, and Approve / Reject actions.
6. **Agent Integrations** (`/integrations`) — BYOA hub: create/revoke/expire scoped API keys, copy Streamable HTTP MCP endpoint URL & client config snippets (Claude, Python, TypeScript).
7. **Activity and Audit** (`/audit`) — Filterable chronological audit log across businesses, agents, policy decisions, and transactions.

---

## 8. Multi-Model Module Ownership & Coordination

Three tools collaborate on this repository. **Do not duplicate or overwrite another tool's owned modules without coordination.**

| Tool | Primary Ownership | Owned Paths / Modules |
| :--- | :--- | :--- |
| **Codex** | Backend APIs, Database logic, MCP Gateway, Auth, AI agents, Procurement logic, Policy engine | `backend/app/core/`, `backend/app/modules/*`, `supabase/migrations/` |
| **Emergent** | All Frontend pages & UI components | `frontend/src/app/`, `frontend/src/components/`, `frontend/src/lib/` |
| **Antigravity** | Architecture coordination, Repo inspection, Integration, Code review, Debugging, Testing, Deployment, Status tracking | `docs/*`, `IMPLEMENTATION_STATUS.md`, `.gitignore`, `.env.example`, `backend/tests/`, integration & review across PRs/branches |

### Coordination Protocol
- **Contract First:** Backend endpoints and payloads must match `docs/api-contract.md`. Any schema change must be reflected in `docs/api-contract.md` before frontend/backend diverge.
- **No Cross-Boundary Rewrites:** If Antigravity finds a bug in a Codex or Emergent module during review/integration, document or coordinate the targeted fix rather than rewriting sibling modules wholesale.
- **Status Hygiene:** `IMPLEMENTATION_STATUS.md` is updated only when features are actually implemented and verified.

---

## 9. Implementation Dependencies & Risks

### Key Dependencies (Critical Path)
1. **Supabase Project & Credentials:** Live `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL` are required before migrations and persistence tests can run.
2. **Schema & Auth Foundation First:** `businesses`, `business_api_keys`, `agents`, and `policies` tables must land before procurement workflows or frontend integration.
3. **API Contract Alignment:** Emergent's frontend client (`frontend/src/lib/`) depends on the exact JSON shapes and routes defined in `docs/api-contract.md`.
4. **MCP Streamable HTTP Support:** Python `mcp` SDK version must support ASGI mounting of Streamable HTTP inside FastAPI with custom auth middleware.
5. **LLM API Keys:** Valid `GEMINI_API_KEY` and/or `GROQ_API_KEY` for Buyer/Supplier agent reasoning and negotiation drafting.

### Technical & Security Risks + Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Unauthenticated or overly permissive MCP endpoint** | External agents could read/mutate another tenant's commercial data | Enforce API-key auth middleware on `/mcp/` before MCP tool dispatch; scope-check every tool call; bind `business_id` from verified key, never from tool arguments |
| **Prompt injection via supplier quotations or external MCP input** | Buyer agent tricked into accepting bad price or bypassing policy | Treat all external text as untrusted data; enforce numeric/budget/approval rules deterministically in Python `policy` engine outside LLM control |
| **API contract drift between Codex and Emergent** | Frontend/backend integration failures near demo | Lock `docs/api-contract.md` early; validate backend with Pydantic + OpenAPI and frontend with TypeScript + Zod |
| **LLM latency or quota failures during live demo** | Stalled negotiation or timeout in UI | Support deterministic fallback / Groq fast model switching; keep negotiation rounds bounded (e.g., max 3 rounds) with clear timeout handling |
| **Missing tenant isolation (`business_id` leaks)** | Cross-business data exposure | Require `business_id` filtering on every DB query, add composite indexes on `(business_id, ...)`, and write dedicated cross-tenant isolation tests in `backend/tests/` |
| **Scope creep (Redis / Blockchain too early)** | Delays core 10-step MVP workflow | Keep Redis and blockchain testnet strictly deferred until all 10 MVP acceptance criteria pass end-to-end |
