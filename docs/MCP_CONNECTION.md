# Connect a remote MCP agent

Kavach exposes the official Python MCP SDK Streamable HTTP server at `/mcp/`. The default local endpoint is `http://127.0.0.1:8000/mcp/`.

Configure Supabase OAuth 2.1 and set:

```text
MCP_PUBLIC_URL=https://api.example.com/mcp/
MCP_OAUTH_ISSUER=https://<project-ref>.supabase.co/auth/v1
MCP_OAUTH_JWKS_URL=https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
```

The server publishes `/.well-known/oauth-protected-resource/mcp` with its resource identifier and authorization-server URL. Clients use authorization code with S256 PKCE. Supabase accepts standard OIDC OAuth scopes; Kavach tool scopes come from an active [business grant](mcp-oauth-grants.md) and are added by the Custom Access Token Hook. The hook preserves standard OAuth scopes. Access tokens must have `aud` exactly matching `MCP_PUBLIC_URL` without its trailing slash, plus `client_id`, `business_id`, `kav_grant_id`, and `mcp:invoke`. A registered external agent also needs an active `external_mcp` identity bound to that grant. Kavach rechecks grant, membership, role, client approval and agent status on every MCP request.

Use `Authorization: Bearer <oauth_access_token>` on every MCP request. `kav_` REST keys and ordinary Supabase dashboard tokens do not authorize remote MCP. If OAuth configuration is missing, MCP returns `503`; a missing or invalid token returns `401` with a metadata challenge.

The 12 tools and their scopes are listed in [the backend contract](api-contract.md). No tool makes the human approval decision. For a local issued token, set `KAVACH_MCP_URL` and `KAVACH_MCP_TEST_TOKEN`, then run `python -m app.scripts.mcp_smoke` from `backend/` to test initialization, tool listing and discovery. The included client does not print the token.

General clients such as Cursor and Claude Desktop require a reachable HTTPS deployment and an authorization server that supports their OAuth flow, including the MCP resource indicator. This branch verifies the official Python MCP client with a local signed issuer and live grants; hosted authorization-code compatibility still requires Antigravity's release review.
