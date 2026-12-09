"""Capabilities available to registered external MCP agent roles."""
from app.modules.identity.schemas import Scope

COMMON = frozenset({Scope.BUSINESSES_READ, Scope.AGENTS_READ, Scope.RFQS_READ,
                    Scope.QUOTATIONS_READ, Scope.AUDIT_READ})
AGENT_TOOL_SCOPES = {
    "buyer": COMMON | {Scope.RFQS_WRITE, Scope.NEGOTIATIONS_WRITE, Scope.APPROVALS_REQUEST},
    "supplier": COMMON | {Scope.QUOTATIONS_WRITE, Scope.NEGOTIATIONS_WRITE},
}
AGENT_TOOL_SCOPES["hybrid"] = AGENT_TOOL_SCOPES["buyer"] | AGENT_TOOL_SCOPES["supplier"]
