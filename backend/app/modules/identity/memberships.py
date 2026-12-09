from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from uuid import UUID

import asyncpg

from app.core.errors import ApiError
from app.modules.identity.repository import require_membership

MEMBERSHIP_FIELDS = "business_id, user_id, role, status, created_at, updated_at, revoked_at"
INVITATION_FIELDS = ("id, business_id, email, role, status, expires_at, invited_by, "
                     "accepted_by, accepted_at, revoked_at, created_at")


async def _manager(db: asyncpg.Connection, business_id: UUID, user_id: UUID) -> str:
    role = await require_membership(db, business_id, user_id, lock=True)
    if role not in ("owner", "admin"):
        raise ApiError(403, "INSUFFICIENT_ROLE", "Only an owner or admin may manage members.")
    return role


async def list_members(db: asyncpg.Pool, business_id: UUID, actor_id: UUID):
    await _manager(db, business_id, actor_id)
    return await db.fetch(
        f"SELECT {MEMBERSHIP_FIELDS} FROM public.business_memberships "
        "WHERE business_id = $1 ORDER BY created_at, user_id", business_id, timeout=5,
    )


async def list_invitations(db: asyncpg.Pool, business_id: UUID, actor_id: UUID):
    await _manager(db, business_id, actor_id)
    return await db.fetch(
        f"SELECT {INVITATION_FIELDS} FROM public.business_invitations "
        "WHERE business_id = $1 ORDER BY created_at DESC, id DESC", business_id, timeout=5,
    )


async def create_invitation(db: asyncpg.Pool, business_id: UUID, actor_id: UUID,
                            email: str, role: str, expires_in_days: int):
    code = token_urlsafe(32)
    digest = sha256(code.encode()).digest()
    async with db.acquire(timeout=5) as conn, conn.transaction():
        await _manager(conn, business_id, actor_id)
        await conn.execute(
            "UPDATE public.business_invitations SET status='revoked', revoked_at=now() "
            "WHERE business_id=$1 AND email=$2 AND status='pending' AND expires_at <= now()",
            business_id, email,
        )
        row = await conn.fetchrow(
            f"INSERT INTO public.business_invitations "
            "(business_id,email,role,token_hash,expires_at,invited_by) "
            f"VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (business_id,email) WHERE status='pending' "
            f"DO NOTHING RETURNING {INVITATION_FIELDS}",
            business_id, email, role, digest,
            datetime.now(UTC) + timedelta(days=expires_in_days), actor_id,
        )
        if row is None:
            raise ApiError(409, "INVITATION_EXISTS", "A pending invitation already exists for this email.")
        await conn.execute(
            "INSERT INTO public.audit_logs "
            "(business_id,actor_type,actor_id,action,resource_type,resource_id) "
            "VALUES ($1,'user',$2,'membership.invited','invitation',$3)",
            business_id, actor_id, row["id"],
        )
        return row, code


async def accept_invitation(db: asyncpg.Pool, user_id: UUID, email: str, code: str):
    digest = sha256(code.encode()).digest()
    async with db.acquire(timeout=5) as conn, conn.transaction():
        invite = await conn.fetchrow(
            "SELECT id,business_id,email,role,status,expires_at,accepted_by "
            "FROM public.business_invitations WHERE token_hash=$1 FOR UPDATE", digest,
        )
        if invite is None:
            raise ApiError(404, "INVITATION_NOT_FOUND", "Invitation was not found.")
        if invite["email"] != email:
            raise ApiError(403, "INVITATION_EMAIL_MISMATCH", "Sign in with the invited email address.")
        if invite["status"] == "accepted" and invite["accepted_by"] == user_id:
            return await conn.fetchrow(
                f"SELECT {MEMBERSHIP_FIELDS} FROM public.business_memberships "
                "WHERE business_id=$1 AND user_id=$2 AND status='active'",
                invite["business_id"], user_id,
            )
        if invite["status"] != "pending" or invite["expires_at"] <= datetime.now(UTC):
            raise ApiError(409, "INVITATION_INACTIVE", "Invitation is expired or no longer active.")
        existing = await conn.fetchrow(
            "SELECT role,status FROM public.business_memberships WHERE business_id=$1 AND user_id=$2 FOR UPDATE",
            invite["business_id"], user_id,
        )
        if existing and existing["status"] == "active":
            raise ApiError(409, "ALREADY_A_MEMBER", "This user already belongs to the business.")
        if existing and existing["role"] == "owner":
            raise ApiError(403, "OWNER_ROLE_PROTECTED", "Owner membership cannot be replaced by an invitation.")
        row = await conn.fetchrow(
            f"INSERT INTO public.business_memberships (business_id,user_id,role) VALUES ($1,$2,$3) "
            "ON CONFLICT (business_id,user_id) DO UPDATE SET role=EXCLUDED.role,status='active',"
            f"revoked_at=NULL,updated_at=now() RETURNING {MEMBERSHIP_FIELDS}",
            invite["business_id"], user_id, invite["role"],
        )
        await conn.execute(
            "UPDATE public.business_invitations SET status='accepted',accepted_by=$2,accepted_at=now() "
            "WHERE id=$1", invite["id"], user_id,
        )
        await conn.execute(
            "INSERT INTO public.audit_logs "
            "(business_id,actor_type,actor_id,action,resource_type,resource_id) "
            "VALUES ($1,'user',$2,'membership.accepted','invitation',$3)",
            invite["business_id"], user_id, invite["id"],
        )
        return row


async def revoke_invitation(db: asyncpg.Pool, business_id: UUID, actor_id: UUID, invitation_id: UUID):
    async with db.acquire(timeout=5) as conn, conn.transaction():
        await _manager(conn, business_id, actor_id)
        row = await conn.fetchrow(
            f"UPDATE public.business_invitations SET status='revoked',revoked_at=now() "
            f"WHERE business_id=$1 AND id=$2 AND status='pending' RETURNING {INVITATION_FIELDS}",
            business_id, invitation_id,
        )
        if row is None:
            raise ApiError(404, "INVITATION_NOT_FOUND", "Pending invitation was not found.")
        await conn.execute(
            "INSERT INTO public.audit_logs "
            "(business_id,actor_type,actor_id,action,resource_type,resource_id) "
            "VALUES ($1,'user',$2,'membership.invitation_revoked','invitation',$3)",
            business_id, actor_id, invitation_id,
        )
        return row


async def _lock_business(conn: asyncpg.Connection, business_id: UUID):
    if not await conn.fetchval("SELECT id FROM public.businesses WHERE id=$1 FOR UPDATE", business_id):
        raise ApiError(404, "BUSINESS_NOT_FOUND", "Business was not found.")


async def _target(conn: asyncpg.Connection, business_id: UUID, target_id: UUID):
    row = await conn.fetchrow(
        "SELECT role,status FROM public.business_memberships "
        "WHERE business_id=$1 AND user_id=$2 FOR UPDATE", business_id, target_id,
    )
    if row is None or row["status"] != "active":
        raise ApiError(404, "MEMBERSHIP_NOT_FOUND", "Active membership was not found.")
    return row


async def _protect_owner(conn: asyncpg.Connection, business_id: UUID, target_role: str,
                         manager_role: str, new_role: str | None = None):
    if manager_role != "owner" and (target_role == "owner" or new_role == "owner"):
        raise ApiError(403, "OWNER_ROLE_PROTECTED", "Only an owner may change owner membership.")
    if target_role == "owner" and new_role != "owner":
        owner_count = await conn.fetchval(
            "SELECT count(*) FROM public.business_memberships "
            "WHERE business_id=$1 AND status='active' AND role='owner'", business_id,
        )
        if owner_count <= 1:
            raise ApiError(409, "LAST_OWNER", "The last owner cannot be removed.")


async def update_member_role(db: asyncpg.Pool, business_id: UUID, actor_id: UUID,
                             target_id: UUID, role: str):
    async with db.acquire(timeout=5) as conn, conn.transaction():
        await _lock_business(conn, business_id)
        manager_role = await _manager(conn, business_id, actor_id)
        target = await _target(conn, business_id, target_id)
        await _protect_owner(conn, business_id, target["role"], manager_role, role)
        row = await conn.fetchrow(
            f"UPDATE public.business_memberships SET role=$3,updated_at=now() "
            f"WHERE business_id=$1 AND user_id=$2 RETURNING {MEMBERSHIP_FIELDS}",
            business_id, target_id, role,
        )
        await conn.execute(
            "INSERT INTO public.audit_logs "
            "(business_id,actor_type,actor_id,action,resource_type,resource_id) "
            "VALUES ($1,'user',$2,'membership.role_updated','membership',$3)",
            business_id, actor_id, target_id,
        )
        return row


async def revoke_member(db: asyncpg.Pool, business_id: UUID, actor_id: UUID, target_id: UUID):
    async with db.acquire(timeout=5) as conn, conn.transaction():
        await _lock_business(conn, business_id)
        manager_role = await _manager(conn, business_id, actor_id)
        target = await _target(conn, business_id, target_id)
        await _protect_owner(conn, business_id, target["role"], manager_role)
        row = await conn.fetchrow(
            f"UPDATE public.business_memberships SET status='revoked',revoked_at=now(),updated_at=now() "
            f"WHERE business_id=$1 AND user_id=$2 RETURNING {MEMBERSHIP_FIELDS}",
            business_id, target_id,
        )
        await conn.execute(
            "INSERT INTO public.audit_logs "
            "(business_id,actor_type,actor_id,action,resource_type,resource_id) "
            "VALUES ($1,'user',$2,'membership.revoked','membership',$3)",
            business_id, actor_id, target_id,
        )
        return row
