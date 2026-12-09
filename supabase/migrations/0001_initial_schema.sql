begin;

create table public.businesses (
    id uuid primary key default gen_random_uuid(),
    name text not null check (btrim(name) <> ''),
    category text not null,
    description text,
    location text not null,
    contact_email text not null,
    capabilities text[] not null default '{}',
    verification_status text not null default 'pending'
        check (verification_status in ('pending', 'verified', 'rejected')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.business_memberships (
    business_id uuid not null references public.businesses (id),
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (business_id, user_id)
);

create table public.business_api_keys (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    name text not null check (char_length(btrim(name)) between 1 and 100),
    prefix text not null unique check (prefix ~ '^[0-9a-f]{24}$'),
    key_hash bytea not null check (octet_length(key_hash) = 32),
    scopes text[] not null check (
        cardinality(scopes) between 1 and 16 and array_position(scopes, null) is null
        and scopes <@ array[
            'businesses:read', 'businesses:write', 'agents:read', 'agents:write',
            'policies:read', 'policies:write', 'rfqs:read', 'rfqs:write',
            'quotations:read', 'quotations:write', 'negotiations:write',
            'approvals:read', 'approvals:decide', 'orders:read', 'audit:read', 'mcp:invoke'
        ]
    ),
    expires_at timestamptz,
    revoked_at timestamptz,
    last_used_at timestamptz,
    created_at timestamptz not null default now()
);

create table public.agents (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    name text not null,
    role text not null check (role in ('buyer', 'supplier', 'hybrid')),
    hosting_mode text not null check (hosting_mode in ('hosted', 'external_mcp')),
    description text,
    categories text[] not null default '{}',
    capabilities text[] not null default '{}',
    endpoint_url text,
    status text not null default 'active' check (status in ('active', 'inactive')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id)
);

create table public.policies (
    business_id uuid primary key references public.businesses (id),
    max_auto_rfq_budget numeric not null default 10000
        check (max_auto_rfq_budget >= 0 and max_auto_rfq_budget < 'Infinity'::numeric),
    max_auto_negotiation_budget numeric not null default 2000
        check (max_auto_negotiation_budget >= 0 and max_auto_negotiation_budget < 'Infinity'::numeric),
    max_negotiation_rounds integer not null default 3 check (max_negotiation_rounds >= 0),
    require_human_po_approval boolean not null default true,
    require_human_payment_approval boolean not null default true,
    allowed_categories text[] not null default '{}',
    updated_at timestamptz not null default now()
);

create function public.seed_business_policy() returns trigger
language plpgsql set search_path = '' as $$
begin
    insert into public.policies (business_id) values (new.id);
    return new;
end;
$$;

create trigger seed_business_policy after insert on public.businesses
for each row execute function public.seed_business_policy();

create table public.rfqs (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    buyer_agent_id uuid,
    title text not null,
    category text not null,
    budget_limit numeric not null check (budget_limit >= 0 and budget_limit < 'Infinity'::numeric),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    delivery_by timestamptz not null,
    delivery_location text not null,
    status text not null default 'draft' check (status in ('draft', 'sent', 'closed', 'cancelled')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, buyer_agent_id) references public.agents (business_id, id)
);

create table public.rfq_items (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null,
    rfq_id uuid not null,
    name text not null,
    quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric),
    unit text not null,
    notes text,
    foreign key (business_id, rfq_id) references public.rfqs (business_id, id)
);

create table public.rfq_recipients (
    business_id uuid not null,
    rfq_id uuid not null,
    supplier_business_id uuid not null references public.businesses (id),
    sent_at timestamptz,
    created_at timestamptz not null default now(),
    primary key (business_id, rfq_id, supplier_business_id),
    foreign key (business_id, rfq_id) references public.rfqs (business_id, id),
    check (business_id <> supplier_business_id)
);

create table public.quotations (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null, -- Supplier
    buyer_business_id uuid not null,
    rfq_id uuid not null,
    supplier_agent_id uuid,
    total_price numeric not null check (total_price >= 0 and total_price < 'Infinity'::numeric),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    available_quantity numeric not null check (available_quantity >= 0 and available_quantity < 'Infinity'::numeric),
    delivery_eta timestamptz not null,
    valid_until timestamptz not null,
    terms text,
    status text not null default 'submitted'
        check (status in ('submitted', 'negotiating', 'accepted', 'rejected', 'withdrawn')),
    created_at timestamptz not null default now(),
    unique (business_id, id),
    unique (buyer_business_id, business_id, rfq_id, id),
    foreign key (buyer_business_id, rfq_id, business_id)
        references public.rfq_recipients (business_id, rfq_id, supplier_business_id),
    foreign key (business_id, supplier_agent_id) references public.agents (business_id, id)
);

create table public.quotation_items (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null,
    quotation_id uuid not null,
    name text not null,
    quantity numeric not null check (quantity > 0 and quantity < 'Infinity'::numeric),
    unit text not null,
    unit_price numeric not null check (unit_price >= 0 and unit_price < 'Infinity'::numeric),
    foreign key (business_id, quotation_id) references public.quotations (business_id, id)
);

create table public.negotiation_rounds (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null,
    buyer_business_id uuid not null,
    supplier_business_id uuid not null,
    rfq_id uuid not null,
    quotation_id uuid not null,
    round_number integer not null check (round_number > 0),
    proposed_price numeric not null check (proposed_price >= 0 and proposed_price < 'Infinity'::numeric),
    message text,
    action text not null check (action in ('counter', 'accept', 'reject')),
    created_at timestamptz not null default now(),
    unique (quotation_id, round_number),
    check (business_id in (buyer_business_id, supplier_business_id)),
    foreign key (buyer_business_id, supplier_business_id, rfq_id, quotation_id)
        references public.quotations (buyer_business_id, business_id, rfq_id, id)
);

create table public.approvals (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null, -- Buyer
    supplier_business_id uuid not null,
    rfq_id uuid not null,
    quotation_id uuid not null,
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    agreed_price numeric not null check (agreed_price >= 0 and agreed_price < 'Infinity'::numeric),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    decided_by uuid references auth.users (id),
    decided_at timestamptz,
    comment text,
    created_at timestamptz not null default now(),
    check ((status = 'pending' and decided_at is null and decided_by is null)
        or (status <> 'pending' and decided_at is not null and decided_by is not null)),
    unique (business_id, supplier_business_id, rfq_id, quotation_id, id, status),
    foreign key (business_id, supplier_business_id, rfq_id, quotation_id)
        references public.quotations (buyer_business_id, business_id, rfq_id, id)
);

create unique index approvals_one_open_per_quotation on public.approvals (quotation_id)
    where status in ('pending', 'approved');

create table public.audit_logs (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    actor_type text not null check (actor_type in ('user', 'api_key', 'agent', 'system')),
    actor_id uuid,
    action text not null,
    resource_type text not null,
    resource_id uuid,
    details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
    created_at timestamptz not null default now(),
    unique (business_id, id)
);

create function public.reject_audit_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
    raise exception 'audit_logs is append-only' using errcode = '55000';
end;
$$;

create trigger audit_append_only before update or delete or truncate on public.audit_logs
for each statement execute function public.reject_audit_mutation();

create table public.purchase_orders (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null, -- Buyer
    supplier_business_id uuid not null,
    rfq_id uuid not null unique,
    quotation_id uuid not null,
    approval_id uuid not null unique,
    approval_status text generated always as ('approved'::text) stored,
    audit_log_id uuid not null,
    total_price numeric not null check (total_price >= 0 and total_price < 'Infinity'::numeric),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    status text not null default 'approved' check (status in ('approved', 'issued', 'fulfilled', 'cancelled')),
    created_at timestamptz not null default now(),
    foreign key (business_id, supplier_business_id, rfq_id, quotation_id, approval_id, approval_status)
        references public.approvals (business_id, supplier_business_id, rfq_id, quotation_id, id, status),
    foreign key (business_id, audit_log_id) references public.audit_logs (business_id, id)
);

create table public.commercial_messages (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id), -- Sender
    recipient_business_id uuid not null references public.businesses (id),
    sender_agent_id uuid,
    recipient_agent_id uuid,
    message_type text not null,
    correlation_id uuid,
    payload jsonb not null check (jsonb_typeof(payload) = 'object'),
    created_at timestamptz not null default now(),
    check (business_id <> recipient_business_id),
    foreign key (business_id, sender_agent_id) references public.agents (business_id, id),
    foreign key (recipient_business_id, recipient_agent_id) references public.agents (business_id, id)
);

create index businesses_category_location on public.businesses (category, location);
create index businesses_capabilities on public.businesses using gin (capabilities);
create index business_memberships_user on public.business_memberships (user_id);
create index business_api_keys_tenant_created on public.business_api_keys (business_id, created_at desc, id desc);
create index agents_discovery on public.agents (status, role);
create index agents_categories on public.agents using gin (categories);
create index agents_capabilities on public.agents using gin (capabilities);
create index rfqs_tenant_created on public.rfqs (business_id, created_at desc);
create index rfqs_buyer_agent on public.rfqs (business_id, buyer_agent_id);
create index rfq_items_parent on public.rfq_items (business_id, rfq_id);
create index rfq_recipients_inbound on public.rfq_recipients (supplier_business_id, created_at desc);
create index quotations_buyer_rfq on public.quotations (buyer_business_id, rfq_id, business_id);
create index quotations_supplier_rfq on public.quotations (business_id, rfq_id);
create index quotations_supplier_agent on public.quotations (business_id, supplier_agent_id);
create index quotation_items_parent on public.quotation_items (business_id, quotation_id);
create index negotiation_rounds_tenant on public.negotiation_rounds (business_id, quotation_id);
create index approvals_tenant_status on public.approvals (business_id, status, created_at desc);
create index approvals_decided_by on public.approvals (decided_by);
create index purchase_orders_buyer on public.purchase_orders (business_id, created_at desc);
create index purchase_orders_supplier on public.purchase_orders (supplier_business_id, created_at desc);
create index purchase_orders_audit on public.purchase_orders (business_id, audit_log_id);
create index commercial_messages_sender on public.commercial_messages (business_id, created_at desc);
create index commercial_messages_recipient on public.commercial_messages (recipient_business_id, created_at desc);
create index commercial_messages_sender_agent on public.commercial_messages (business_id, sender_agent_id);
create index commercial_messages_recipient_agent on public.commercial_messages (recipient_business_id, recipient_agent_id);
create index audit_logs_tenant_created on public.audit_logs (business_id, created_at desc);

-- The API is the only client-facing access path. Keep the Supabase Data API closed.
do $$
declare
    name text;
begin
    foreach name in array array[
        'businesses', 'business_memberships', 'business_api_keys', 'agents', 'policies', 'rfqs',
        'rfq_items', 'rfq_recipients', 'quotations', 'quotation_items', 'negotiation_rounds',
        'approvals', 'audit_logs', 'purchase_orders', 'commercial_messages'
    ] loop
        execute format('alter table public.%I enable row level security', name);
        execute format('revoke all on public.%I from public, anon, authenticated', name);
    end loop;
end;
$$;

revoke execute on function public.seed_business_policy(), public.reject_audit_mutation()
    from public, anon, authenticated;

commit;
