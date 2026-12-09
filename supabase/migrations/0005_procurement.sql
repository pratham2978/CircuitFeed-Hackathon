begin;

alter table public.rfqs drop constraint rfqs_status_check;
alter table public.rfqs add constraint rfqs_status_check
    check (status in ('draft','sent','quoted','negotiating','pending_approval','awarded','closed','cancelled'));

alter table public.rfq_recipients add column status text not null default 'pending'
    check (status in ('pending','sent','cancelled'));

alter table public.quotations
    add column updated_at timestamptz not null default now(),
    add column withdrawn_at timestamptz;
create unique index quotations_one_per_supplier
    on public.quotations (rfq_id, business_id);

alter table public.negotiation_rounds
    add column actor_type text not null default 'user'
        check (actor_type in ('user','api_key','agent')),
    add column actor_id uuid,
    add column policy_version integer,
    add column policy_decision jsonb;
alter table public.negotiation_rounds
    add constraint negotiation_rounds_policy_version_fkey
    foreign key (buyer_business_id, policy_version)
    references public.policy_versions (business_id, version);

alter table public.approvals
    add column requested_by_type text not null default 'user'
        check (requested_by_type in ('user','api_key','agent')),
    add column requested_by_id uuid,
    add column policy_version integer,
    add column policy_checks jsonb not null default '[]'
        check (jsonb_typeof(policy_checks) = 'array');
alter table public.approvals
    add constraint approvals_policy_version_fkey
    foreign key (business_id, policy_version)
    references public.policy_versions (business_id, version);

create table public.idempotency_records (
    business_id uuid not null references public.businesses (id),
    operation text not null,
    idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
    request_hash bytea not null check (octet_length(request_hash) = 32),
    resource_id uuid,
    created_at timestamptz not null default now(),
    primary key (business_id,operation,idempotency_key)
);
create index idempotency_records_created on public.idempotency_records (created_at);

revoke all on public.idempotency_records from anon, authenticated, service_role;

commit;
