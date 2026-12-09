"""MCP discovery smoke test against a running OAuth protected backend."""

import asyncio
import os
import sys

from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

EXPECTED_TOOLS = {
    "discover_businesses", "discover_agents", "get_business_profile", "get_agent_capabilities",
    "create_rfq", "send_rfq", "list_rfqs", "submit_quotation", "compare_quotations",
    "negotiate_quotation", "request_po_approval", "get_audit_logs",
}


def structured_result(result) -> dict:
    if result.isError:
        raise RuntimeError("MCP tool returned an error")
    data = result.structuredContent
    if not isinstance(data, dict) or not isinstance(data.get("items"), list) or not isinstance(data.get("total"), int):
        raise RuntimeError("MCP tool returned an invalid discovery result")
    return data


async def probe(url: str, token: str) -> dict[str, int]:
    if not url.startswith(("http://", "https://")):
        raise ValueError("KAVACH_MCP_URL must be an HTTP URL")
    async with streamablehttp_client(url, headers={"Authorization": f"Bearer {token}"}) as (read, write, _):
        async with ClientSession(read, write) as session:
            initialized = await session.initialize()
            if initialized.serverInfo.name != "Kavach":
                raise RuntimeError("Connected to an unexpected MCP server")
            names = {tool.name for tool in (await session.list_tools()).tools}
            if names != EXPECTED_TOOLS:
                raise RuntimeError("MCP tool list does not match the expected tools")
            businesses = structured_result(await session.call_tool("discover_businesses", {}))
            agents = structured_result(await session.call_tool("discover_agents", {}))
            return {"businesses": businesses["total"], "agents": agents["total"]}


def main() -> int:
    url = os.getenv("KAVACH_MCP_URL")
    token = os.getenv("KAVACH_MCP_TEST_TOKEN")
    if not url or not token:
        print("Set KAVACH_MCP_URL and KAVACH_MCP_TEST_TOKEN.", file=sys.stderr)
        return 2
    try:
        counts = asyncio.run(probe(url, token))
    except Exception:
        print("MCP smoke test failed. Check server health, endpoint, OAuth token, and scopes.", file=sys.stderr)
        return 1
    print(f"Kavach MCP connected; {len(EXPECTED_TOOLS)} tools listed; businesses={counts['businesses']}, agents={counts['agents']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
