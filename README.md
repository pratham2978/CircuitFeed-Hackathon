# Kavach — Autonomous B2B Agentic Commerce Platform

[![Live App](https://img.shields.io/badge/Live%20Demo-Netlify-00C7B7?style=flat-square&logo=netlify)](https://kavach-unorouter.netlify.app)
[![API Docs](https://img.shields.io/badge/API%20Docs-FastAPI-009688?style=flat-square&logo=fastapi)](https://kavach-unorouter-api.onrender.com/docs)
[![CI](https://github.com/pratham2978/CircuitFeed-Hackathon/actions/workflows/ci.yml/badge.svg)](https://github.com/pratham2978/CircuitFeed-Hackathon/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/Tests-42%20cases%20%2831%20unit%20%2B%2011%20Postgres%29-22c55e?style=flat-square)](#verified-metrics)
[![UnoRouter](https://img.shields.io/badge/AI%20Routing-UnoRouter%20%3Afree-6366f1?style=flat-square)](https://unorouter.com)

> **TL;DR**
> - **What it is:** A multi-tenant B2B procurement platform where verified businesses run autonomous Buyer and Supplier agents over shared RFQs, quotes, negotiations, and purchase orders.
> - **AI Architecture:** Powered by **UnoRouter** multi-model routing (`:free` tier enforcement by default for `$0` cost), automatic `429` cooldowns, and fallback chains across Gemma, DeepSeek, Nemotron, Llama, and Qwen.
> - **Execution & Security:** Model output is strictly treated as a validated proposal (`Pydantic` + PostgreSQL catalog/capacity/budget invariants) before committing idempotent transactions with a full audit log.
> - **Agent Interoperability:** Exposes a scoped Streamable HTTP **MCP server** (`/mcp/`) with 12 domain tools (`rfqs`, `quotations`, `negotiations`, `orders`, `catalog`, `business`) guarded by SHA-256 API keys and tenant isolation.
> - **Live Stack (`$0` Tier):** [Frontend (Netlify)](https://kavach-unorouter.netlify.app) · [Backend API & MCP (Render)](https://kavach-unorouter-api.onrender.com/docs) · [Auth & Postgres (Supabase)](https://supabase.com)

---

## Live End-to-End Demo (RFQ → PO)

![Kavach Live RFQ to Purchase Order Walkthrough](docs/assets/demo.gif)

*Recorded on the live deployment (`kavach-unorouter.netlify.app`): UnoRouter model routing test, multi-model AI RFQ drafting, supplier agent configuration (`gemma-4-12b:free`), quotation comparison, counter-offer negotiation, PO approval, and audit trail.*

---

## Quick Start (3 Steps)

1. **Try the Live Demo** at [`https://kavach-unorouter.netlify.app`](https://kavach-unorouter.netlify.app) — sign up or use the demo accounts (`demo.buyer@kavach.test` / `demo.supplier@kavach.test`, password `KavachDemo!2026`).
2. **Run Locally with Docker** (requires `backend/.env` and `frontend/.env.local`):
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   docker compose up --build
   ```
3. **Verify Backend & Frontend**:
   ```bash
   cd backend && pytest tests -q -p no:cacheprovider
   cd ../frontend && yarn typecheck && yarn lint && yarn build
   ```

---

## Verified Metrics

| Metric | Observed Value | Source |
|---|---|---|
| Backend Test Suite | `42` test cases (`31` unit/MCP + `11` Postgres integration) | `backend/tests/` |
| Live Stack Smoke Verification | `10/10` end-to-end checks passing | Netlify + Render + Supabase |
| MCP Tool Surface | `12` scoped Streamable HTTP tools | `backend/app/modules/mcp/` |
| Database Schema | `8` SQL migrations, `27` PostgreSQL tables | `supabase/migrations/` |
| UnoRouter Free Pool | `95` `:free` models indexed, `UNOROUTER_FREE_ONLY=true` | `/api/v1/unorouter/models` |
| Frontend Production Build | `13` Next.js routes, `0` TypeScript/ESLint errors | `frontend/` (`next build`) |
| Backend Cold Startup | `1.09s` FastAPI lifespan + asyncpg pool init | Render / Uvicorn logs |

---

## Application Screenshots

| Command Center & UnoRouter Routing | Procurement & Multi-Model RFQ Workbench |
| :---: | :---: |
| ![Dashboard](docs/assets/dashboard.png) | ![Procurement](docs/assets/procurement.png) |
| **Purchase Orders & Approvals** | **MCP & UnoRouter Integrations** |
| ![Approvals](docs/assets/approvals.png) | ![Integrations](docs/assets/integrations.png) |

---

## Tech Stack

| Layer | Technology | Role in Kavach |
|---|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS v4, shadcn/ui, TanStack Query | App Router UI, Zod-validated API client, real-time agent & procurement workflows |
| **Backend API** | FastAPI, Uvicorn, Pydantic v2, `asyncpg` | Modular monolith with lifespan pooling, idempotency middleware, and problem-JSON errors |
| **AI Routing** | UnoRouter (`https://api.unorouter.com/v1`), OpenAI-compatible HTTP client | Multi-model routing, `:free`-only billing guard (`403 PAID_MODEL_BLOCKED`), `429` cooldowns & fallbacks |
| **Database & Auth** | Supabase (PostgreSQL 15+, GoTrue JWT, Supavisor Pooler) | Tenant-scoped relational state, transactional outbox, and JWT authentication |
| **Agent Protocol** | Official MCP Python SDK (`FastMCP` Streamable HTTP) | Exposes 12 business-scoped tools at `/mcp/` over bearer `kvc_live_*` API keys |
| **Hosting (`$0` Tier)** | Netlify (Frontend), Render Free Web Service (API + embedded workers), Supabase Free | Public HTTPS deployment with zero billing exposure |

---

## Free-Tier Operational Notes

To keep this deployment at **$0 cost** with zero billing risk:
- **UnoRouter `:free` Rate Limits:** Free-tier upstream models (`gemma-4-12b:free`, `deepseek-r1:free`, `llama-3.3-70b-instruct:free`, `qwen3-next-80b-a3b-instruct:free`, etc.) share community rate limits (`1–5 RPM`). Kavach automatically caches `429` model cooldowns for 120s and cascades through configured fallback models (`UNOROUTER_FALLBACK_MODELS`).
- **Paid-Model Hard Block:** `UNOROUTER_FREE_ONLY=true` is enforced at startup and per-request, returning `403 PAID_MODEL_BLOCKED` if any non-`:free` model is requested.
- **Render Cold Starts:** The Render Free Web Service sleeps after ~15 minutes of HTTP inactivity; the first request after sleep incurs a `~35–50s` container wake-up delay.

---

## Known Limitations & V2 Roadmap

- **Payments & Settlement:** Purchase Orders track lifecycle state (`pending_buyer_approval` → `approved` → `fulfilled`) without live payment gateway capture or escrow. *V2: Razorpay / Stripe Connect B2B settlement webhooks.*
- **KYB & GST Verification:** Business verification uses simulated status flags (`pending`, `verified`, `rejected`). *V2: Automated GSTIN / MCA document verification.*
- **Multi-Currency FX:** Line items and budgets support currency labels (`INR`, `USD`) without live FX conversion. *V2: Locked spot-rate conversion at PO issuance.*
- **Real-Time Transport:** Agent run status and outbox updates use React Query polling rather than WebSockets. *V2: Supabase Realtime / SSE push streams.*
- **MCP Auth:** External agents authenticate with SHA-256 scoped `kvc_live_*` bearer tokens. *V2: Dynamic OAuth 2.1 DCR per external agent runtime.*

---

## Architecture & Deep Dives

<details>
<summary><strong>System Architecture & Modular Monolith Boundaries</strong></summary>

```mermaid
flowchart LR
    U[Business User / Browser] -->|HTTPS| FE[Next.js Frontend<br/>Netlify]
    EA[External AI Agent / IDE] -->|Streamable HTTP + API Key| MCP[MCP Endpoint /mcp/<br/>12 Scoped Tools]

    FE -->|Supabase JWT| API[FastAPI Modular Monolith<br/>Render Web Service]
    MCP --> API

    API --> UR[UnoRouter AI Gateway<br/>:free Fallback Chain]
    API --> PG[(Supabase PostgreSQL<br/>27 Tables / 8 Migrations)]
    API --> OB[Embedded Outbox &<br/>Agent Worker Loops]
    OB --> PG
    OB --> UR
```

**Backend Modules (`backend/app/modules/`):**
- `identity` — User sync, business creation, memberships, scoped SHA-256 API keys (`kvc_live_*`)
- `catalog` — Supplier SKUs, stock/capacity invariants, MOQ, delivery regions
- `procurement` — RFQs, recipient dispatch, quotation ranking, counter-offer negotiations, PO approvals
- `agents` — Hosted agent configuration, `UnoRouterProvider`, run state machine, transactional outbox
- `mcp` — 12-tool Streamable HTTP MCP server enforcing business scopes and idempotency keys
- `audit` — Immutable action & domain-event audit trail

</details>

<details>
<summary><strong>12-Tool MCP Catalog (/mcp/)</strong></summary>

| Domain | Tools | Required Scope |
|---|---|---|
| **Catalog & Network** | `get_business_profile`, `list_network_businesses`, `list_catalog_items` | `catalog:read` / `business:read` |
| **RFQs** | `create_rfq`, `send_rfq`, `list_rfqs`, `get_rfq_detail` | `rfqs:write` / `rfqs:read` |
| **Quotations & Negotiations** | `submit_quotation`, `compare_rfq_quotations`, `negotiate_quotation` | `quotations:write` / `negotiations:write` |
| **Orders** | `create_purchase_order`, `approve_purchase_order` | `orders:write` |

</details>

<details>
<summary><strong>UnoRouter API Endpoints & Environment Variables</strong></summary>

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/v1/unorouter/status` | `GET` | Live routing config, `:free` guard state, active cooldowns |
| `/api/v1/unorouter/models` | `GET` | Live catalog of indexed UnoRouter `:free` models |
| `/api/v1/unorouter/route-test` | `POST` | Live multi-model ping with latency & token telemetry |
| `/api/v1/unorouter/draft-rfq` | `POST` | Natural-language prompt → schema-validated RFQ draft |
| `/api/v1/unorouter/analyze-rfq/{rfq_id}` | `POST` | Multi-supplier quotation comparison & recommendation |
| `/api/v1/unorouter/negotiate-suggest/{quotation_id}` | `POST` | Counter-offer price, terms, and rationale suggestion |

</details>
