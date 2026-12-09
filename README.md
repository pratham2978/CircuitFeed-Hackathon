<div align="center">
  <img src="frontend/src/app/icon.svg" alt="Kavach Logo" width="64" height="64" />
  <h1>Kavach — Open Agentic Commerce Network</h1>
  <p><strong>Enabling businesses to collaborate through agents, not just applications.</strong></p>
  <p>
    Shared infrastructure where independent businesses publish capabilities, connect buyer and supplier AI agents, exchange structured commercial requests, and coordinate policy-governed transactions with human oversight.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
    <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Python-3.13-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python" />
    <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/MCP-Streamable_HTTP-111111?style=flat-square&logo=modelcontextprotocol&logoColor=white" alt="Model Context Protocol" />
    <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  </p>

  <p>
    <a href="#why-kavach">Why Kavach</a> ·
    <a href="#how-kavach-works--reference-use-case">How It Works</a> ·
    <a href="#architecture-overview">Architecture</a> ·
    <a href="#technology-stack">Tech Stack</a> ·
    <a href="#mcp-tool-catalog">MCP Tools</a> ·
    <a href="#local-development">Local Setup</a>
  </p>

  <p>
    <a href="https://kavach-unorouter.netlify.app"><img src="https://img.shields.io/badge/Live%20Demo-Netlify-00C7B7?style=flat-square&logo=netlify" alt="Live Demo" /></a>
    <a href="https://kavach-unorouter-api.onrender.com/docs"><img src="https://img.shields.io/badge/API%20Docs-FastAPI-009688?style=flat-square&logo=fastapi" alt="API Docs" /></a>
    <a href="https://github.com/pratham2978/CircuitFeed-Hackathon/actions/workflows/ci.yml"><img src="https://github.com/pratham2978/CircuitFeed-Hackathon/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="#verified-metrics"><img src="https://img.shields.io/badge/Tests-42%20cases-22c55e?style=flat-square" alt="Tests" /></a>
    <a href="https://unorouter.com"><img src="https://img.shields.io/badge/AI%20Routing-UnoRouter%20%3Afree-6366f1?style=flat-square" alt="UnoRouter Free Tier" /></a>
  </p>
</div>

---

> **TL;DR:** Kavach is a multi-tenant B2B agentic commerce platform where independent businesses run autonomous Buyer and Supplier agents over shared RFQs, quotes, negotiations, and purchase orders. It routes inference through **UnoRouter** (`:free`-enforced by default for `$0` billing) with automatic `429` cooldown fallbacks, validates all model outputs via strict Pydantic + PostgreSQL catalog/budget invariants, and exposes 12 scoped tools over Streamable HTTP **MCP** (`/mcp/`).
> - **Live App:** [`https://kavach-unorouter.netlify.app`](https://kavach-unorouter.netlify.app) · **API & Swagger:** [`https://kavach-unorouter-api.onrender.com/docs`](https://kavach-unorouter-api.onrender.com/docs) · **Demo Credentials:** `demo.buyer@kavach.test` / `demo.supplier@kavach.test` (`KavachDemo!2026`)

## Live End-to-End Demo (RFQ → PO)

- **Pitch Video (with Indian English Voiceover, 88s — PS, Solution & Live Demo):** [`docs/assets/demo-pitch.mp4`](docs/assets/demo-pitch.mp4)

![Kavach Live RFQ to Purchase Order Walkthrough](docs/assets/demo.gif)

*Recorded on the live deployment (`kavach-unorouter.netlify.app`): UnoRouter model routing test, AI RFQ drafting, supplier agent configuration (`gemma-4-12b:free`), quotation comparison, counter-offer negotiation, PO approval, and append-only audit trail.*

## Verified Metrics

| Metric | Observed Value | Source |
| :--- | :--- | :--- |
| **Test Suite** | `42` backend cases (`31` unit/MCP + `11` Postgres integration) | `backend/tests/` |
| **Live Stack Smoke** | `10/10` end-to-end checks passing | Netlify + Render + Supabase |
| **MCP Tool Surface** | `12` scoped Streamable HTTP tools | `backend/app/modules/mcp_gateway/` |
| **Database Schema** | `8` SQL migrations, `27` PostgreSQL tables | `supabase/migrations/` |
| **UnoRouter Free Pool** | `95` `:free` models indexed (`UNOROUTER_FREE_ONLY=true`) | `/api/v1/unorouter/models` |
| **Frontend Build** | `13` Next.js routes, `0` TypeScript/ESLint errors | `frontend/` (`tsc` & `next lint`) |
| **Backend Cold Startup** | `1.09s` FastAPI lifespan + `asyncpg` pool init | Uvicorn / Render logs |

---

## Why Kavach?

Today, independent businesses coordinate through disconnected software tools and manual outreach. Consider a restaurant kitchen that needs **50 kg of Grade A onions delivered by tomorrow within a ₹2,000 budget**. To complete a routine purchase, the owner or manager must:

1. Search directories and contacts to identify potential produce vendors.
2. Call or message suppliers one by one to check stock and pricing.
3. Track incoming quotes across phone calls, chats, and spreadsheets.
4. Compare unit prices, delivery windows, and minimum order quantities manually.
5. Negotiate terms back and forth, approve the order, and record the purchase.

This repetitive coordination consumes hours of skilled human time across both buying and supplying businesses.

Kavach shifts business-to-business collaboration from manual message chasing to **agent-coordinated commerce**, while keeping humans in command of policy boundaries and final approvals:

```text
Traditional business coordination:
Human -> Calls -> Emails -> Vendor responses -> Manual comparison -> Negotiation

Agentic business coordination:
Business -> Buyer Agent -> Kavach Network -> Supplier Agent -> Structured quotation -> Policy-governed decision
```

Humans set budgets, categories, negotiation bounds, and approval gates; business-owned agents handle discovery, structured RFQ exchange, quotation normalization, and policy-checked proposals.

---

## What is Kavach?

**Kavach** is an **Open Agentic Commerce Network** connecting independent businesses through their AI agents, with automated business procurement as its flagship application.

Through Kavach, any participating business can:

- **Register its digital business identity** with verified metadata, location, and contact details.
- **Publish commercial capabilities and supplier catalogs** including SKUs, unit pricing, stock, and delivery regions.
- **Discover trusted partners** across the network by category, region, or capability.
- **Register Buyer, Supplier, or Hybrid agents** as discoverable commercial representatives.
- **Run Kavach-hosted AI agents** with versioned model instructions and durable background execution.
- **Bring Your Own Agent (BYOA)** by connecting external MCP-compatible agents to Kavach's Streamable HTTP MCP Gateway.
- **Exchange structured RFQs, quotations, and counteroffers** over a durable transactional outbox.
- **Enforce deterministic business policies** for budgets, negotiation round limits, and human-in-the-loop purchase approvals.
- **Maintain an append-only audit history** covering registrations, credential changes, policy checks, negotiations, and purchase orders.

### Hybrid Agent Model & Identity Separation

Kavach supports two complementary ways to deploy agents while separating identity concerns cleanly:

- **Kavach-Hosted Agents:** Built-in Buyer and Supplier agent workflows executed asynchronously by backend worker processes using structured **UnoRouter multi-model routing** (`https://api.unorouter.com/v1` across `:free` Gemini, Gemma, GPT, Claude, DeepSeek, and GLM models with automatic rate-limit cooldown & fallback), plus Gemini and Groq adapters.
- **UnoRouter Procurement Intelligence:** Natural-language RFQ structuring (`POST /api/v1/unorouter/draft-rfq`), policy-aware quotation analysis (`POST /api/v1/unorouter/analyze-rfq/{id}`), counteroffer suggestion (`POST /api/v1/unorouter/negotiate-suggest/{id}`), and zero-bill `:free`-tier enforcement (`UNOROUTER_FREE_ONLY=true`).
- **Bring Your Own Agent (BYOA):** External AI clients and custom enterprise agents connect remotely to `/mcp/` over Streamable HTTP using OAuth-authorized access tokens and granular scopes.

Kavach enforces a strict distinction between three identities:

1. **Business Identity (`business_id`):** The legal/commercial tenant owning catalogs, policies, RFQs, orders, and audit records.
2. **Agent Identity (`agent_id`):** A registered software representative (hosted or `external_mcp`) authorized to discover peers or act within assigned capabilities. Connecting an external MCP client does not make an agent discoverable until the business registers it in the Agent Registry.
3. **Commercial Transaction Identity:** Individual records (`rfq_id`, `quotation_id`, `approval_id`, `purchase_order_id`) paired with caller-supplied `Idempotency-Key` values and correlation IDs.

---

## How Kavach Works — Reference Use Case

Using the reference restaurant procurement scenario (**50 kg Grade A onions, delivery by tomorrow, ₹2,000 budget**):

1. **Requirement Capture:** The restaurant owner enters a plain-language request or draft RFQ specifying item, quantity, delivery city, deadline, and budget limit.
2. **RFQ Structuring:** The Buyer Agent (or operator via the Procurement Workspace) structures the requirement into a validated schema with line items and units.
3. **Supplier Discovery:** Kavach queries the Business Registry, Agent Registry, and capability filters to identify eligible produce suppliers serving that delivery region.
4. **Gateway Dispatch:** After the Policy Engine checks the RFQ budget and category rules, the Communication Gateway writes the outbound message into a transactional PostgreSQL outbox delivered reliably by the outbox worker.
5. **Catalog & Constraint Validation:** Each receiving Supplier Agent inspects its business catalog for SKU match, unit consistency, available stock, minimum order quantity (MOQ), currency, and delivery coverage.
6. **Structured Quotation:** The supplier submits a validated quotation whose line-item totals match the quoted total price and whose validity extends into the future.
7. **Deterministic Comparison:** Kavach ranks all received offers side by side by budget compliance, full quantity fulfillment, delivery deadline alignment, and unit price.
8. **Policy-Bounded Negotiation:** Within configured budget and round caps (`max_auto_negotiation_budget`, `max_negotiation_rounds`), agents or operators can propose counteroffers, accept, or reject.
9. **Human-in-the-Loop Approval:** When `require_human_po_approval` is enabled (the default), agents queue an approval request rather than finalizing spend on their own. Only an authenticated human operator can approve or reject.
10. **Atomic Purchase Order & Audit:** Approving the request creates the Purchase Order inside the same PostgreSQL transaction, updates RFQ state, dispatches notification messages, and appends an immutable event to `audit_logs`.

---

## Architecture Overview

Kavach separates interactive user interfaces, external MCP interoperability, modular domain services, and asynchronous PostgreSQL-backed workers:

```mermaid
flowchart TB
    subgraph L1["1. Users and External Agents"]
        OP["Business Owners and Operators"]
        EXT["External MCP Agents"]
    end

    subgraph L2["2. Application and Agent Runtime"]
        FE["Next.js 15 Frontend"]
        MCPGW["MCP Gateway (/mcp/)"]
        HBA["Hosted Buyer Agent"]
        HSA["Hosted Supplier Agent"]
        LLM["Gemini and Groq Adapters"]
    end

    subgraph L3["3. Domain Services (FastAPI Backend)"]
        API["FastAPI Application"]
        ID["Identity and RBAC"]
        BIZ["Business Registry"]
        AGT["Agent Registry"]
        CAT["Catalog"]
        POL["Policy Engine"]
        PROC["Procurement Services"]
        GW["Communication Gateway"]
        AUD["Audit Services"]
    end

    subgraph L4["4. Data and Background Workers"]
        DB[("Supabase PostgreSQL")]
        OUTBOX["Outbox Worker"]
        AGTW["Agent Worker"]
    end

    OP --> FE
    EXT -->|"OAuth 2.1 Streamable HTTP"| MCPGW
    FE -->|"Supabase JWT and X-Business-Id"| API
    MCPGW --> PROC
    MCPGW --> BIZ
    MCPGW --> AGT
    MCPGW --> AUD

    API --> ID
    API --> BIZ
    API --> AGT
    API --> CAT
    API --> POL
    API --> PROC
    API --> GW
    API --> AUD

    PROC --> POL
    PROC --> GW
    PROC --> AUD
    ID --> DB
    BIZ --> DB
    AGT --> DB
    CAT --> DB
    POL --> DB
    PROC --> DB
    GW --> DB
    AUD --> DB

    AGTW --> HBA
    AGTW --> HSA
    HBA --> LLM
    HSA --> LLM
    HBA --> PROC
    HSA --> CAT
    HSA --> PROC
    AGTW --> DB
    OUTBOX --> DB
```

---

## The Business Network Graph

In traditional SaaS tools, companies exist only as isolated rows in a vendor table. In an Open Agentic Commerce Network, every participant sits inside a live graph of commercial capabilities, delegated agent representatives, active RFQs, competing quotations, and fulfilled purchase orders. Modeling these relationships makes multi-party discovery, trust verification, and automated routing transparent.

```mermaid
flowchart LR
    B1["Buyer Business: Spice Route Bistro"]
    B2["Supplier Business: Sahyadri Produce"]
    BA["Buyer Agent"]
    SA["Supplier Agent"]
    CAP["Capability: Grade A Onions & Cold Chain"]
    RFQ["RFQ: 50 kg Onions <= INR 2,000"]
    QUO["Quotation: INR 1,950"]
    PO["Purchase Order: Approved"]

    B1 -->|"owns"| BA
    B2 -->|"owns"| SA
    SA -->|"represents"| B2
    B2 -->|"publishes"| CAP
    BA -->|"discovers"| SA
    BA -->|"sends"| RFQ
    RFQ -->|"delivered to"| SA
    SA -->|"responds with"| QUO
    QUO -->|"approved into"| PO
```

> **Storage Note:** The diagram above is a conceptual network graph illustrating how entities relate across the Kavach network. All operational records, foreign-key relationships, and transactional history in Kavach are persisted in relational **Supabase PostgreSQL** tables rather than a separate graph database.

---

## Procurement Sequence Diagram

The sequence below traces the full end-to-end lifecycle of a request from initial prompt to human-approved purchase order:

```mermaid
sequenceDiagram
    actor Owner as Restaurant Owner
    participant BA as Buyer Agent
    participant Backend as Kavach Backend
    participant Disc as Business Discovery
    participant GW as Communication Gateway
    participant SA as Supplier Agent
    participant Policy as Policy Engine
    actor Approver as Human Approver
    participant PG as PostgreSQL

    Owner->>BA: Need 50 kg Grade A onions tomorrow under INR 2,000
    BA->>Disc: Discover produce suppliers in delivery region
    Disc->>PG: Query businesses and active agents
    PG-->>Disc: Matching suppliers
    BA->>Backend: POST /api/v1/rfqs
    Backend->>PG: Persist RFQ draft and items
    BA->>Backend: POST /api/v1/rfqs/{id}/send
    Backend->>Policy: Evaluate rfq_send budget and category rules
    Policy->>PG: Record policy decision
    Backend->>GW: Enqueue RFQ message in transactional outbox
    GW->>PG: Commit RFQ status, outbox event, and audit log
    PG-->>SA: Outbox worker delivers inbound RFQ
    SA->>PG: Check catalog, MOQ, stock, currency, and delivery region
    SA->>Backend: POST /api/v1/rfqs/{id}/quotations
    Backend->>PG: Validate item sum and persist quotation
    Owner->>Backend: GET /api/v1/rfqs/{id}/comparison
    Backend-->>Owner: Ranked comparison matrix
    opt Counteroffer within policy bounds
        BA->>Backend: POST /api/v1/quotations/{id}/negotiate
        Backend->>Policy: Check negotiation budget and round cap
        Policy-->>Backend: Allowed + version recorded
        Backend->>PG: Persist negotiation round and outbox message
    end
    BA->>Backend: POST /api/v1/quotations/{id}/request-approval
    Backend->>Policy: Evaluate po_create and human approval gate
    Backend->>PG: Create pending approval record

    alt Approved by human operator
        Approver->>Backend: POST /api/v1/approvals/{id}/approve
        Backend->>PG: Update approval, create Purchase Order, and append audit log
    else Rejected by human operator
        Approver->>Backend: POST /api/v1/approvals/{id}/reject
        Backend->>PG: Mark rejected, notify counterparty, and append audit log
    end
```

---

## Technology Stack

Every technology in Kavach was selected for strict contract enforcement, transactional reliability, and clean integration between web clients, background workers, and AI agent protocols:

| Technology | Where used | Why we selected it |
| :--- | :--- | :--- |
| **Next.js + React** | `frontend/` | App Router architecture for multi-view business workspaces, SSR cookie middleware, reusable components, and responsive desktop/mobile layouts. |
| **TypeScript** | `frontend/src/` | Compile-time safety paired with Zod schema parsing to prevent API contract drift between backend payloads and UI views. |
| **Tailwind CSS + Radix UI + Framer Motion** | `frontend/src/components/` | Accessible UI primitives (dialogs, sheets, tabs, menus), utility styling, and animation components. |
| **Python + FastAPI** | `backend/app/` | High-throughput async REST endpoints, dependency-injected auth/tenant checks, auto-generated OpenAPI schemas, and native access to the official Python MCP SDK. |
| **Pydantic** | `backend/app/**/schemas.py` | Strict runtime validation (`extra="forbid"`, numeric bounds, ISO currency patterns) ensuring external requests and LLM outputs are validated proposals, never untrusted state changes. |
| **Supabase PostgreSQL** | `supabase/migrations/` | ACID transactions and foreign-key integrity across commercial state: RFQs belong to businesses, quotations reference RFQs, approvals reference quotations, and purchase orders commit atomically with audit records. |
| **Supabase Auth** | `frontend/src/lib/supabase/`, `backend/app/modules/identity/` | Cookie-backed user sessions, signup/email verification, password recovery, JWT verification, and automatic token refresh cleanly separated from tenant business memberships. |
| **Model Context Protocol (MCP)** | `backend/app/modules/mcp_gateway/` | Standardizes how external AI clients discover and invoke Kavach capabilities over Streamable HTTP (`/mcp/`), decoupling client runtimes from backend business logic. |
| **UnoRouter + Gemini & Groq** | `backend/app/modules/agents/providers.py`, `unorouter_routes.py` | Unified OpenAI-compatible multi-model routing (`https://api.unorouter.com/v1`) across `:free` models with zero-bill enforcement, automatic cooldown fallback, AI RFQ drafting, quote advisory, and hosted agent runs. |
| **Docker Compose** | `docker-compose*.yml` | Reproducible orchestration for `backend`, `frontend`, `outbox-worker`, and `agent-worker` across separate development, staging, and production configurations, paired with Supabase CLI. |
| **pytest & Playwright** | `backend/tests/`, browser QA | Real database migration/isolation/worker-retry tests in `pytest` alongside end-to-end two-account buyer/supplier browser verification in Playwright. |

---

## Modular Monolith Architecture

Kavach is intentionally built as a **modular monolith** backed by **independent worker processes**, rather than splitting domain modules into early microservices:

- **Clear Domain Boundaries:** Identity, Businesses, Agents, Catalog, Policy, Gateway, Procurement, Audit, and MCP Gateway each encapsulate their own routes, schemas, and repositories under `backend/app/modules/`.
- **Transactional Consistency:** Creating a business and owner membership, approving a purchase and issuing a purchase order, or enqueuing an outbox delivery alongside an audit record all happen inside a single PostgreSQL transaction without distributed two-phase commit complexity.
- **Simple Local Development & Lower Overhead:** One FastAPI server and two lightweight Python worker loops (`outbox_worker.py` and `agent_worker.py`) handle async commercial messaging and LLM calls cleanly.

```mermaid
flowchart TB
    subgraph FASTAPI["FastAPI Modular Monolith (backend/app/main.py)"]
        direction LR
        M1["identity"]
        M2["businesses"]
        M3["agents"]
        M4["catalog"]
        M5["policy"]
        M6["procurement"]
        M7["gateway"]
        M8["audit"]
        M9["mcp_gateway"]
    end

    subgraph WORKERS["Independent Background Workers"]
        W1["outbox-worker (durable delivery)"]
        W2["agent-worker (hosted LLM runs)"]
    end

    DB[("Supabase PostgreSQL")]
    FASTAPI --> DB
    W1 --> DB
    W2 --> DB
```

---

## Core Capabilities

- 🏢 **Business Registry:** Create and manage verified business profiles, categories, service regions, and contact metadata (`POST /businesses`, `GET/PATCH /businesses/{id}`).
- 🤖 **Agent Registry:** Register Buyer, Supplier, or Hybrid agents as either Kavach-hosted workers or External MCP representatives (`GET/POST /agents`, `GET/PATCH /agents/{id}`).
- 🔎 **Business and Agent Discovery:** Search across businesses and active agents by category, region, role, and declared commercial capabilities.
- 🔐 **Identity and Role-Based Access:** Supabase JWT authentication paired with multi-workspace membership discovery (`GET /me/businesses`), role assignments (`owner`, `admin`, `procurement_manager`, `agent_manager`, `viewer`), invitations, and scoped `kav_` REST API keys.
- 📦 **Supplier Catalog:** Structured per-business inventory with SKU names, unit prices, currency, stock availability, minimum order quantities, and supported delivery regions.
- 📜 **Policy Engine:** Immutable versioned business guardrails enforcing RFQ budget limits, negotiation spend bounds, round caps, supplier allow/block lists, and human approval requirements.
- 📬 **Communication Gateway:** Transactional commercial outbox (`commercial_messages`) with schema-versioned envelopes, lease-based claiming, retries, and dead-letter handling.
- 🧾 **RFQ and Quotation Management:** Buyer outbound drafts/dispatch, supplier inbound queues, line-item price consistency checks, validity deadlines, and withdrawals.
- ⚖️ **Deterministic Comparison and Negotiation:** Objective offer ranking by budget fit, quantity fulfillment, and delivery ETA, paired with policy-bounded counteroffer, acceptance, and rejection rounds.
- 👤 **Human Approval:** Dedicated human-only decision gate (`approvals:decide` rejected for API keys and external agents) displaying rule-by-rule policy summaries and negotiation history.
- 🛒 **Purchase Orders:** Atomically generated upon human approval, visible across both buyer and supplier workspaces.
- 📊 **Audit Trail:** Database-enforced append-only `audit_logs` capturing every key lifecycle event, policy decision, commercial message, and transaction with filterable UI and CSV/JSON export.
- 🔌 **MCP Gateway:** Streamable HTTP server (`/mcp/` and `/mcp` alias) publishing OAuth 2.1 Protected Resource Metadata (`/.well-known/oauth-protected-resource/mcp`) and delegating tool calls directly to domain services.
- ⚙️ **Hosted Agent Runtime:** Versioned agent prompt/provider configurations and durable step-tracked execution runs (`queued`, `running`, `completed`, `failed`, `cancelled`) processed by `agent-worker`.

---

## MCP Tool Catalog

Kavach exposes **12 tools** over its Streamable HTTP MCP Gateway (`/mcp/`). Every write operation invokes the exact same backend domain services, idempotency checks, and deterministic Policy Engine as the REST API:

| # | Tool | Required Scope | Description |
| :-: | :--- | :--- | :--- |
| 1 | `discover_businesses` | `mcp:invoke`, `businesses:read` | Search registered businesses by category, location, or capability. |
| 2 | `discover_agents` | `mcp:invoke`, `agents:read` | Discover active buyer, supplier, or hybrid agents across the network. |
| 3 | `get_business_profile` | `mcp:invoke`, `businesses:read` | Retrieve full profile details for a target business. |
| 4 | `get_agent_capabilities` | `mcp:invoke`, `agents:read` | Inspect a registered agent's capabilities, hosting mode, and status. |
| 5 | `create_rfq` | `mcp:invoke`, `rfqs:write` | Create a structured draft RFQ (idempotency-key protected). |
| 6 | `send_rfq` | `mcp:invoke`, `rfqs:write` | Dispatch an RFQ to selected suppliers after policy evaluation. |
| 7 | `list_rfqs` | `mcp:invoke`, `rfqs:read` | List outbound or inbound RFQs for the authenticated business. |
| 8 | `submit_quotation` | `mcp:invoke`, `quotations:write` | Submit a structured quotation for an inbound RFQ. |
| 9 | `compare_quotations` | `mcp:invoke`, `quotations:read` | Retrieve the deterministic ranking matrix for an RFQ's offers. |
| 10 | `negotiate_quotation` | `mcp:invoke`, `negotiations:write` | Propose a policy-checked counteroffer, acceptance, or rejection. |
| 11 | `request_po_approval` | `mcp:invoke`, `rfqs:write` | Queue an agreed quotation for mandatory human purchase approval. |
| 12 | `get_audit_logs` | `mcp:invoke`, `audit:read` | Query append-only audit events for the authenticated business. |

**MCP Authorization Model:** Remote MCP endpoints require an **OAuth 2.1 Bearer access token** issued for `MCP_PUBLIC_URL` (`iss`, `aud`, `exp`, `sub`, `business_id`, `scope`, plus `agent_id` for registered `external_mcp` agents). Clients discover the authorization server automatically via `GET /.well-known/oauth-protected-resource/mcp`. `kav_` REST keys and dashboard JWTs are not accepted at `/mcp/`, and no MCP tool can perform human purchase order approvals.

---

## Security & Trust by Design

- **Business-Scoped Tenant Isolation:** Every query and mutation enforces ownership via authenticated `X-Business-Id` membership or key-bound `business_id`; cross-tenant access returns `403` / `404`.
- **Role-Based Access Control:** Five workspace roles (`owner`, `admin`, `procurement_manager`, `agent_manager`, `viewer`) govern sensitive actions such as key issuance, policy updates, member invitations, and approvals, with last-owner protection.
- **Granular Permission Scopes:** 18 explicit scopes separate read/write privileges across businesses, agents, catalog, policies, RFQs, quotations, negotiations, approvals, orders, audit, and MCP invocation.
- **HMAC-Hashed REST API Keys:** `kav_` secrets are shown once at creation; only a lookup prefix and server-keyed HMAC-SHA256 digest are stored, alongside expiration and immediate revocation.
- **OAuth-Protected MCP Resource:** Fails closed (`503`) if OAuth JWKS/issuer configuration is absent and enforces audience, expiration, active membership/agent checks, and per-tool scopes on every call.
- **Deterministic Policy Enforcement:** Budget thresholds, round caps, and supplier allow/block rules execute deterministically in Python against immutable policy versions—never delegated to an LLM prompt.
- **Human-in-the-Loop Approval:** Purchase order creation requires explicit human authorization (`approvals:decide`) from a verified dashboard session.
- **Idempotency Keys:** Mutating procurement and agent-run endpoints enforce `Idempotency-Key` request hashing to prevent duplicate RFQs, quotes, rounds, or approvals on network retries.
- **Durable Message Processing:** Outbox deliveries claim leases via PostgreSQL locking, recover stale leases after worker restarts, apply retry backoff, and route exhausted deliveries to dead-letter state.
- **Append-Only Audit History:** Database triggers block `UPDATE` and `DELETE` on `audit_logs`, preserving tamper-evident history across all domain actions.
- **Server-Side Secrets Only:** `SUPABASE_SERVICE_ROLE_KEY`, `API_KEY_HMAC_SECRET`, `SESSION_SECRET`, `DATABASE_URL`, `GEMINI_API_KEY`, and `GROQ_API_KEY` never leave backend/worker containers.
- **Untrusted Input & Model Output Validation:** External requests and AI model plans (`BuyerPlan`, `SupplierPlan`) pass strict Pydantic schema and catalog ground-truth validation before any database write occurs.

---

## Application Experience

Kavach's Next.js interface uses a high-contrast operational workspace designed for business operators:

| Command Center & UnoRouter Routing | Procurement & Multi-Model RFQ Workbench |
| :---: | :---: |
| ![Dashboard](docs/assets/dashboard.png) | ![Procurement](docs/assets/procurement.png) |
| **Purchase Orders & Approvals** | **MCP & UnoRouter Integrations** |
| ![Approvals](docs/assets/approvals.png) | ![Integrations](docs/assets/integrations.png) |

- **Dashboard:** Live workspace KPIs (active RFQs, pending approvals, active agents, issued purchase orders), quick procurement launch, approval shortcuts, and recent audit activity.
- **Business Network:** Own-business profile management paired with searchable supplier/buyer discovery filtered by category, location, and capability.
- **Agent Registry:** Filterable registry of Buyer, Supplier, and Hybrid agents across hosted and external MCP modes, including in-drawer hosted model configuration and live run monitoring.
- **Procurement Workspace:** Split-pane Outbound and Inbound RFQ view with supplier dispatch modal, side-by-side ranked quotation comparison cards, negotiation round timeline, and issued Purchase Orders tab.
- **Approvals & Guardrails:** Policy guardrail configuration strip (`PUT /policies`), pending/approved/rejected review queue, policy check breakdown, and human Approve / Reject decision dialog.
- **Agent Integrations:** Remote MCP endpoint reference, OAuth 2.1 client connection examples (Claude Desktop, Python, TypeScript, cURL), 12-tool reference table, and scoped REST `kav_` API key lifecycle management.
- **Activity & Audit:** Filterable chronological audit log (`action`, `resource_type`, `actor_type`, date range), JSON payload inspection dialog, and paginated CSV / JSON export.

---

## Repository Structure

```text
Kavach/
├── .env.example                        # Safe environment template (no secrets)
├── .env.staging.example                # Staging environment template
├── .github/
│   ├── CODEOWNERS                      # Module ownership alignment
│   ├── PULL_REQUEST_TEMPLATE.md        # Contract, migration & QA review checklist
│   └── workflows/ci.yml                # Compose guard, pytest, Supabase & frontend CI
├── IMPLEMENTATION_STATUS.md            # Verified implementation & phase tracker
├── README.md                           # Project overview & technical documentation
├── docker-compose.yml                  # Local dev stack (backend, workers, frontend)
├── docker-compose.staging.yml          # Staging stack (production builds + workers)
├── docker-compose.prod.yml             # Production stack (separated from local dev)
├── docs/
│   ├── MCP_CONNECTION.md               # OAuth 2.1 remote MCP connection guide
│   ├── RELEASE_READINESS.md            # Integrated V1 QA & release report
│   ├── api-contract.md                 # REST API v1 & MCP tool contract
│   ├── architecture.md                 # Modular monolith & ownership specification
│   ├── docker-dev.md                   # Local Docker & Supabase workflow guide
│   └── operations-runbook.md           # Staging/production ops, TLS & rollback runbook
├── backend/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py                     # FastAPI entry point & /mcp mount
│   │   ├── core/                       # Config, asyncpg pool, structured error envelope
│   │   ├── modules/
│   │   │   ├── agents/                 # Agent registry, UnoRouter/Gemini/Groq providers, AI routes, durable runtime
│   │   │   ├── audit/                  # Append-only audit writer & query API
│   │   │   ├── businesses/             # Business registry, /me/businesses, discovery
│   │   │   ├── catalog/                # Supplier SKUs, MOQ, stock & delivery regions
│   │   │   ├── gateway/                # Transactional commercial outbox & envelopes
│   │   │   ├── identity/               # JWT verification, RBAC memberships, API keys
│   │   │   ├── mcp_gateway/            # OAuth 2.1 middleware & 12-tool Streamable HTTP MCP
│   │   │   ├── policy/                 # Versioned guardrails & deterministic evaluator
│   │   │   └── procurement/            # RFQs, quotations, comparisons, negotiations, approvals, POs
│   │   └── scripts/                    # outbox_worker.py, agent_worker.py, mcp_smoke.py
│   └── tests/                          # Unit, isolation, MCP client, worker & live PostgreSQL tests
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       ├── middleware.ts               # Next.js 15 Supabase SSR session refresh
│       └── ...                         # App Router pages, Auth/Onboarding UI, typed API & Zod schemas
├── netlify.toml                        # Netlify Next.js 15 frontend build configuration
├── render.yaml                         # Render Free Web Service (FastAPI + embedded workers)
└── supabase/
    ├── config.jsonc                    # Local Supabase CLI stack configuration
    └── migrations/                     # Sequential SQL migrations (0001 through 0008)
```

---

## Local Development

### Prerequisites

- **Docker Desktop** (or Docker Engine + Compose v2)
- **Node.js 22+** and **Yarn** (for local `npx supabase` CLI and optional host frontend tasks)
- **Python 3.11+** (optional on host; Docker runs Python 3.13)

### 1. Configure Environment Variables

```powershell
Copy-Item .env.example .env
```

Start the local Supabase CLI stack (PostgreSQL, Auth, Kong, Studio, and Mailpit—migrations in `supabase/migrations/` apply automatically):

```powershell
npx --yes supabase start
npx --yes supabase status
```

Copy the printed local `ANON_KEY` and `SERVICE_ROLE_KEY` into `.env` (for both server and `NEXT_PUBLIC_SUPABASE_ANON_KEY`), generate a 64-character hex secret for `API_KEY_HMAC_SECRET` and `SESSION_SECRET`:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

*(Never commit `.env` or any secrets to version control.)*

### 2. Start Application & Worker Containers

```powershell
docker compose up -d --build --wait
docker compose ps
```

Services started on `kavach-dev-network`:

- **Frontend Workspace:** `http://localhost:3000`
- **Backend API & Docs:** `http://localhost:8000/api/v1/health` and `http://localhost:8000/docs`
- **MCP Endpoint (Streamable HTTP):** `http://localhost:8000/mcp/` (`/mcp` alias without redirect)
- **Supabase Studio / Local Mailpit:** `http://127.0.0.1:54323` / `http://127.0.0.1:54324`
- **Background Workers:** `outbox-worker` and `agent-worker`

### 3. Run Verification Checks

```powershell
# Backend unit, MCP client, worker retry, and live PostgreSQL integration suite
docker compose exec -T -e KAVACH_TEST_DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:54322/postgres backend pytest tests -q -p no:cacheprovider

# Frontend TypeScript and ESLint checks
docker compose exec -T frontend yarn typecheck
docker compose exec -T frontend yarn lint
```

---

## Cloud Deployment ($0 Free Tier)

Kavach is pre-configured for zero-cost live HTTPS deployment:

- **Database & Auth:** Hosted **Supabase** (`supabase/migrations/0001`–`0008`). For IPv4-only PaaS hosts, use Supabase's Supavisor Session Pooler (`aws-1-<region>.pooler.supabase.com:5432`).
- **Backend + Embedded Workers:** `render.yaml` deploys FastAPI (`backend/`) on a free Render Web Service with `ENABLE_EMBEDDED_WORKERS=true` (running both `outbox_worker` and `agent_worker` loops in-process) and `UNOROUTER_FREE_ONLY=true` (`$0.00` billing protection).
- **Frontend:** `netlify.toml` deploys the Next.js 15 workspace (`frontend/`) to Netlify (`NEXT_PUBLIC_USE_MOCKS=false`).

### Free-Tier Operational Notes

- **UnoRouter `:free` Rate Limits:** Free community models (`gemma-4-12b:free`, `deepseek-r1:free`, `llama-3.3-70b-instruct:free`, `qwen3-next-80b-a3b-instruct:free`, etc.) enforce `1–5 RPM` rate limits. Kavach caches `429` model cooldowns for 120s and automatically cascades through `UNOROUTER_FALLBACK_MODELS`.
- **Zero-Billing Guard:** `UNOROUTER_FREE_ONLY=true` is enforced at startup and per request, returning `403 PAID_MODEL_BLOCKED` for any non-`:free` model.
- **Render Cold Starts:** The Render Free Web Service sleeps after ~15 minutes of HTTP inactivity; the first request after sleep incurs a `~35–50s` container wake-up delay.

---

## Known Limitations & V2 Roadmap

- **Payments & Settlement:** Purchase Orders track lifecycle state (`pending_buyer_approval` → `approved` → `fulfilled`) without live payment gateway capture. *V2: Razorpay / Stripe Connect B2B settlement.*
- **KYB & GST Verification:** Business verification uses simulated status flags (`pending`, `verified`, `rejected`). *V2: Automated GSTIN / MCA document verification.*
- **Multi-Currency FX:** Line items and budgets support currency labels (`INR`, `USD`) without live FX conversion. *V2: Locked spot-rate conversion at PO issuance.*
- **Real-Time Transport:** Agent run status and outbox updates use React Query polling rather than WebSockets. *V2: Supabase Realtime / SSE push streams.*

---

## Further Documentation

- [Architecture & Module Ownership](docs/architecture.md)
- [REST & MCP API Contract](docs/api-contract.md)
- [Local Docker & Supabase Guide](docs/docker-dev.md)
- [Remote MCP Connection Guide](docs/MCP_CONNECTION.md)
- [Operations & Deployment Runbook](docs/operations-runbook.md)
- [Implementation Status Tracker](IMPLEMENTATION_STATUS.md)

---

*Kavach turns isolated business software into an interoperable network where independent organizations can collaborate through trustworthy, policy-governed AI agents.*
