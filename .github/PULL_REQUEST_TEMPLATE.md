## Summary
<!-- Describe the change, target phase, and branch origin. Never target `main` directly without an integrated, verified `integration/docker-dev` run. -->

## Module Ownership & Scope
- [ ] **Backend & Migrations (Codex):** `backend/app/core/`, `backend/app/modules/*`, `supabase/migrations/`
- [ ] **Frontend UI (Emergent / Antigravity Auth):** `frontend/src/app/`, `frontend/src/components/`, `frontend/src/lib/`
- [ ] **Integration, Tests, CI/CD & Docs (Antigravity):** `docs/*`, `IMPLEMENTATION_STATUS.md`, `.github/`, `docker-compose*.yml`, `backend/tests/`

## Contract & Migration Review
- [ ] Any API route, request, or response change is reflected in `docs/api-contract.md` before merging.
- [ ] Any schema or RLS change is captured in a forward-only SQL file in `supabase/migrations/` and verified against local Supabase.
- [ ] No secrets, `.env*` files, plaintext API keys, or service-role keys in frontend code or git history.
- [ ] Cross-boundary edits were coordinated with the module owner.

## Verification Evidence (Required Before Merge)
- [ ] Backend unit & double tests: `pytest tests -q -p no:cacheprovider` (exact count & output)
- [ ] Live Supabase PostgreSQL migration tests: `KAVACH_TEST_DATABASE_URL=... pytest tests -q -p no:cacheprovider`
- [ ] Frontend checks: `yarn typecheck` and `yarn lint`
- [ ] Production image build check: `docker compose -f docker-compose.prod.yml --env-file .env.example build`
- [ ] Playwright browser QA / MCP interoperability smoke check (for UI or MCP changes; HTTP 200 checks alone are insufficient)
