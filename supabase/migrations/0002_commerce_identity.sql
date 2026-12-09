begin;

alter table public.business_memberships
    add column role text,
    add column status text not null default 'active',
    add column revoked_at timestamptz,
    add column updated_at timestamptz not null default now();

update public.business_memberships set role = 'owner';

alter table public.business_memberships
    alter column role set not null,
    add constraint business_memberships_role_check
        check (role in ('owner', 'admin', 'procurement_manager', 'agent_manager', 'viewer')),
    add constraint business_memberships_status_check
        check (status in ('active', 'revoked')),
    add constraint business_memberships_revocation_check
        check ((status = 'active' and revoked_at is null)
            or (status = 'revoked' and revoked_at is not null));

create index business_memberships_active_user
    on public.business_memberships (user_id, business_id) where status = 'active';

create table public.business_invitations (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    email text not null check (email = lower(btrim(email)) and email like '%@%'),
    role text not null check (role in ('admin', 'procurement_manager', 'agent_manager', 'viewer')),
    token_hash bytea not null unique check (octet_length(token_hash) = 32),
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'revoked')),
    expires_at timestamptz not null,
    invited_by uuid not null references auth.users (id),
    accepted_by uuid references auth.users (id),
    accepted_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz not null default now(),
    check ((status = 'pending' and accepted_by is null and accepted_at is null and revoked_at is null)
        or (status = 'accepted' and accepted_by is not null and accepted_at is not null and revoked_at is null)
        or (status = 'revoked' and accepted_by is null and accepted_at is null and revoked_at is not null))
);

create unique index business_invitations_pending_email
    on public.business_invitations (business_id, email) where status = 'pending';
create index business_invitations_business_status
    on public.business_invitations (business_id, status, created_at desc);

revoke all on public.business_invitations from anon, authenticated, service_role;

commit;
