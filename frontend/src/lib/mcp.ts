import type { Scope } from "@/lib/schemas";

// Static reference data from docs/api-contract.md (all 12 MCP tools & required scopes).
export const MCP_TOOLS: { name: string; scope: Scope; description: string }[] = [
  { name: "discover_businesses", scope: "businesses:read", description: "Search registered businesses by category, location, or capability" },
  { name: "get_business_profile", scope: "businesses:read", description: "Retrieve detailed business profile metadata" },
  { name: "discover_agents", scope: "agents:read", description: "Search discoverable agents by role, category, or capability" },
  { name: "get_agent_capabilities", scope: "agents:read", description: "Inspect an agent's registered capabilities and status" },
  { name: "create_rfq", scope: "rfqs:write", description: "Create a structured RFQ draft for the authenticated business" },
  { name: "send_rfq", scope: "rfqs:write", description: "Dispatch an RFQ to target supplier businesses (policy-checked)" },
  { name: "list_rfqs", scope: "rfqs:read", description: "List outbound or inbound RFQs for the authenticated business" },
  { name: "submit_quotation", scope: "quotations:write", description: "Submit a quotation on behalf of a supplier business for an inbound RFQ" },
  { name: "compare_quotations", scope: "quotations:read", description: "Return ranked quotation comparison for an RFQ" },
  { name: "negotiate_quotation", scope: "negotiations:write", description: "Propose a policy-bounded counteroffer or acceptance on a quotation" },
  { name: "request_po_approval", scope: "rfqs:write", description: "Queue an agreed quotation for mandatory human approval" },
  { name: "get_audit_logs", scope: "audit:read", description: "Query recent audit trail entries for the authenticated business" },
];

export const SCOPE_PRESETS: { id: string; label: string; scopes: Scope[] }[] = [
  { id: "buyer", label: "Buyer REST", scopes: ["businesses:read", "agents:read", "rfqs:read", "rfqs:write", "quotations:read", "negotiations:write", "orders:read"] },
  { id: "supplier", label: "Supplier REST", scopes: ["businesses:read", "catalog:read", "catalog:write", "rfqs:read", "quotations:read", "quotations:write", "negotiations:write"] },
  { id: "readonly", label: "Read only", scopes: ["businesses:read", "agents:read", "catalog:read", "rfqs:read", "quotations:read", "orders:read", "audit:read"] },
];

export type SnippetId = "claude" | "python" | "typescript" | "curl";

export function mcpSnippet(id: SnippetId, endpoint: string): string {
  switch (id) {
    case "claude":
      return `{
  "mcpServers": {
    "kavach": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "${endpoint}",
        "--header", "Authorization:\${KAVACH_MCP_AUTH}"
      ],
      "env": { "KAVACH_MCP_AUTH": "Bearer <OAUTH_ACCESS_TOKEN>" }
    }
  }
}`;
    case "python":
      return `# pip install mcp
import asyncio, os
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

KAVACH_MCP = "${endpoint}"

async def main():
    # OAuth 2.1 access token minted for MCP_PUBLIC_URL with business_id, agent_id, scope
    headers = {"Authorization": f"Bearer {os.environ['KAVACH_MCP_TOKEN']}"}
    async with streamablehttp_client(KAVACH_MCP, headers=headers) as (read, write, _):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = await session.list_tools()
            print([t.name for t in tools.tools])
            result = await session.call_tool(
                "discover_businesses", {"category": "produce", "location": "Bengaluru"}
            )
            print(result.content)

asyncio.run(main())`;
    case "typescript":
      return `// npm i @modelcontextprotocol/sdk
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const transport = new StreamableHTTPClientTransport(new URL("${endpoint}"), {
  requestInit: { headers: { Authorization: \`Bearer \${process.env.KAVACH_MCP_TOKEN}\` } },
});

const client = new Client({ name: "my-buyer-agent", version: "1.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
const rfqs = await client.callTool({ name: "list_rfqs", arguments: { direction: "outbound" } });
console.log(tools.map((t) => t.name), rfqs);`;
    case "curl":
      return `# Remote MCP requires an OAuth 2.1 bearer token (discover metadata at /.well-known/oauth-protected-resource/mcp)
curl -X POST "${endpoint}" \\
  -H "Authorization: Bearer $KAVACH_MCP_TOKEN" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;
  }
}
