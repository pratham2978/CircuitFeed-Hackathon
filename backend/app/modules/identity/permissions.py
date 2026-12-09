from enum import StrEnum

from app.modules.identity.schemas import Scope


class MembershipRole(StrEnum):
    OWNER = "owner"
    ADMIN = "admin"
    PROCUREMENT_MANAGER = "procurement_manager"
    AGENT_MANAGER = "agent_manager"
    VIEWER = "viewer"


READ_SCOPES = frozenset({
    Scope.BUSINESSES_READ, Scope.AGENTS_READ, Scope.POLICIES_READ,
    Scope.CATALOG_READ,
    Scope.RFQS_READ, Scope.QUOTATIONS_READ, Scope.APPROVALS_READ,
    Scope.ORDERS_READ, Scope.AUDIT_READ,
})

ROLE_SCOPES: dict[MembershipRole, frozenset[Scope]] = {
    MembershipRole.OWNER: frozenset(Scope),
    MembershipRole.ADMIN: frozenset(Scope),
    MembershipRole.PROCUREMENT_MANAGER: READ_SCOPES | frozenset({
        Scope.CATALOG_WRITE, Scope.RFQS_WRITE, Scope.QUOTATIONS_WRITE, Scope.NEGOTIATIONS_WRITE,
        Scope.APPROVALS_REQUEST, Scope.APPROVALS_DECIDE,
    }),
    MembershipRole.AGENT_MANAGER: READ_SCOPES | frozenset({Scope.AGENTS_WRITE}),
    MembershipRole.VIEWER: READ_SCOPES,
}


def scopes_for_role(role: str) -> frozenset[Scope]:
    # Unknown database roles have no permissions. The database constraint is a second guard.
    try:
        return ROLE_SCOPES[MembershipRole(role)]
    except (ValueError, KeyError):
        return frozenset()
