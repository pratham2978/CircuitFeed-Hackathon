# Kavach MCP OAuth grants: V1 configuration and limits

## Existing behavior and change

The integrated MCP gateway already published Protected Resource Metadata, challenged missing tokens, verified Supabase-signed JWTs against configured issuer/JWKS and `MCP_PUBLIC_URL`, and checked active membership or external agent status. It accepted token-declared business and scopes without a persistent local grant or role cap. Dashboard authentication used Supabase `/auth/v1/user` and membership-backed REST RBAC. No grant table or Custom Access Token Hook existed. `request_po_approval` used `rfqs:write`.

V1 adds a database grant, management API, hook, and live per-request grant validation. Grant API fields and routes are in [api-contract.md](api-contract.md). `approvals:request` is now the MCP tool scope; `approvals:decide` is never grantable to MCP clients.

## Hosted configuration for Antigravity

Required backend environment values:

```text
MCP_PUBLIC_URL=https://<api-host>/mcp/
MCP_OAUTH_ISSUER=https://<project-ref>.supabase.co/auth/v1
MCP_OAUTH_JWKS_URL=https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
```

The `auth.oauth_server` setting must be enabled with the consent URL; `auth.hook.custom_access_token` must point to `pg-functions://postgres/public/kavach_mcp_access_token_hook_v1`. Dynamic client registration is optional, but every dedicated MCP client needs an operator approval row. The SQL audience row must match `MCP_PUBLIC_URL` after removing its trailing slash.

1. Apply `supabase/migrations/0007_mcp_oauth_grants.sql` to the target project. Do not manually copy a signing secret into SQL.
2. Enable Supabase OAuth 2.1 server, configure its consent URL, and register or enable dynamic registration for the intended external clients. Use authorization code with S256 PKCE. Approve each **dedicated MCP client** by inserting its registered Supabase UUID into `public.mcp_oauth_clients(oauth_client_id)`. The grant API accepts only approved, nondeleted clients. Set `revoked_at=now()` on an approval to make the hook and gateway reject that client's grants.
3. Set exactly one row in `public.mcp_oauth_settings`: `INSERT INTO public.mcp_oauth_settings(id, resource_audience) VALUES (true, 'https://<canonical-host>/mcp') ON CONFLICT (id) DO UPDATE SET resource_audience=EXCLUDED.resource_audience;` The value must exactly equal backend `MCP_PUBLIC_URL` after trailing slash normalization.
4. Configure the Supabase Custom Access Token Hook as `pg-functions://postgres/public/kavach_mcp_access_token_hook_v1`. Supabase Auth executes it as `supabase_auth_admin`; the migration grants function execution and needed table reads. The hook returns the documented `{ "claims": ... }` output and preserves non-OAuth dashboard claims. On a matching OAuth client, active grant, active membership, role-valid scopes, and optional active external agent, it sets the MCP audience, `business_id`, `kav_grant_id`, and optional `agent_id`. It appends granted Kavach tool scopes and `mcp:invoke` to Supabase's authorized OIDC `scope` value. A missing or invalid grant leaves the ordinary token audience in place, so `/mcp/` rejects it.
5. Configure backend `MCP_PUBLIC_URL`, `MCP_OAUTH_ISSUER`, and `MCP_OAUTH_JWKS_URL` from that project's discovery/JWKS metadata. Verify the signing key is asymmetric. Verify `/.well-known/oauth-protected-resource/mcp` and the authorization-server discovery endpoint before permitting an external client.
6. Integrate the consent screen with the grant API: authenticated user selects a business, approved client and tool scopes, creates a pending grant, then activates it after reviewing access. The backend verifies the membership, role, approved OAuth client and agent. Supabase consent remains separate from Kavach's business grant.

## V1 binding rule

Supabase documents the hook event's `user_id`, `claims`, `authentication_method`, and OAuth `client_id`. It does not provide an authorization transaction ID or the OAuth `resource` request parameter to the hook. The hook therefore selects **one active grant per user and client**; a partial unique index rejects ambiguity. A grant can bind one optional external agent. To change business or scopes, revoke the active grant and create and activate a replacement. The client should run a new authorization-code flow; a refresh token for the same user/client can also acquire the replacement grant because Supabase's hook cannot distinguish the old consent transaction. Grant activation is therefore the Kavach business authorization step. Existing access tokens fail the gateway's live grant check immediately after revocation.

Supabase's documented OAuth scopes are standard OIDC scopes; Kavach tool scopes live in its own grant and are injected by the hook. Protected Resource Metadata omits `scopes_supported` because advertising Kavach tool scopes would prompt generic MCP clients to request scopes Supabase does not support. The gateway accepts only the canonical MCP audience, the exact live grant scopes plus `mcp:invoke`, the current membership role, and an active role-compatible external agent. It does not infer MCP permissions from ordinary dashboard JWTs. Automatic OAuth scope step-up is therefore unavailable in V1; users change grant scopes through the Kavach API and reauthorize.

**Interoperability limit:** the hook cannot verify which `resource` value the OAuth client supplied. Antigravity must verify that the hosted authorization server's authorization and token endpoints accept and enforce the MCP `resource` indicator. If it does not, this V1 client-bound design is suitable only for clients dedicated to Kavach MCP, and general remote MCP interoperability remains unverified. Do not replace resource validation with acceptance of generic `authenticated` audience tokens.

Local check on 2026-12-07: the checked-in `supabase/config.jsonc` has `auth.oauth_server.enabled=false`. The local OAuth authorization-server discovery endpoint returned `404`; OIDC discovery returned `200` and advertised S256 PKCE. A live authorization-code exchange could not be verified until the OAuth server and consent experience are enabled. The local tests cover hook SQL, signed tokens, live grants and MCP tool execution.

Hosted verification on 2026-12-07 (`ufdnzkulwobwcfloirjb`): migration `0007_mcp_oauth_grants.sql` (with `kavach_mcp_access_token_hook_v1`), `auth.hook.custom_access_token`, and `public.mcp_oauth_settings` (`http://localhost:8000/mcp`) were configured alongside OAuth discovery (`/.well-known/oauth-authorization-server` `200`) and ES256 JWKS. Live authorization-code + S256 PKCE issuance issued an ES256 token containing `aud`, `business_id`, `kav_grant_id`, preserved OIDC scopes, granted Kavach tool scopes, and `mcp:invoke`, while tokens without an active grant or after grant revocation reverted to `aud: "authenticated"`. Requesting an alternate `resource` value (`https://evil-other-server.example/mcp`) with the dedicated client still returned `aud: "http://localhost:8000/mcp"`, confirming Supabase Auth does not enforce or forward RFC 8707 `resource` to the hook and restricting V1 to operator-approved dedicated MCP clients in `public.mcp_oauth_clients`. Live public `/mcp/` endpoint verification against the hosted database remains pending until hosted backend `DATABASE_URL` credentials and target public `MCP_PUBLIC_URL` are provided.

## References

- [Supabase OAuth flows](https://supabase.com/docs/guides/auth/oauth-server/oauth-flows)
- [Supabase token security and custom hook](https://supabase.com/docs/guides/auth/oauth-server/token-security)
- [Supabase Custom Access Token Hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook)
- [Supabase OAuth server setup and discovery](https://supabase.com/docs/guides/auth/oauth-server/getting-started)
- [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
