begin;

alter table public.business_api_keys drop constraint business_api_keys_scopes_check;
alter table public.business_api_keys add constraint business_api_keys_scopes_check
    check (cardinality(scopes) between 1 and 18 and array_position(scopes, null) is null
        and scopes <@ array[
            'businesses:read', 'businesses:write', 'agents:read', 'agents:write',
            'catalog:read', 'catalog:write', 'policies:read', 'policies:write',
            'rfqs:read', 'rfqs:write', 'quotations:read', 'quotations:write',
            'negotiations:write', 'approvals:read', 'approvals:decide',
            'orders:read', 'audit:read', 'mcp:invoke'
        ]);

create table public.supplier_catalog_items (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    sku text not null check (char_length(btrim(sku)) between 1 and 100),
    name text not null check (char_length(btrim(name)) between 1 and 200),
    category text not null check (char_length(btrim(category)) between 1 and 200),
    description text,
    unit text not null check (char_length(btrim(unit)) between 1 and 50),
    unit_price numeric not null check (unit_price >= 0 and unit_price < 'Infinity'::numeric),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    available_quantity numeric not null default 0
        check (available_quantity >= 0 and available_quantity < 'Infinity'::numeric),
    capacity_quantity numeric not null default 0
        check (capacity_quantity >= 0 and capacity_quantity < 'Infinity'::numeric),
    minimum_order_quantity numeric not null default 1
        check (minimum_order_quantity > 0 and minimum_order_quantity < 'Infinity'::numeric),
    delivery_regions text[] not null default '{}',
    status text not null default 'active' check (status in ('active', 'inactive')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, sku),
    unique (business_id, id),
    check (available_quantity <= capacity_quantity)
);
create index supplier_catalog_discovery on public.supplier_catalog_items
    (category, status, unit_price) where status = 'active';
create index supplier_catalog_regions on public.supplier_catalog_items using gin (delivery_regions);

alter table public.policies add column active_version integer not null default 1
    check (active_version > 0);

create table public.policy_versions (
    business_id uuid not null references public.businesses (id),
    version integer not null check (version > 0),
    max_auto_rfq_budget numeric not null check (max_auto_rfq_budget >= 0),
    max_auto_negotiation_budget numeric not null check (max_auto_negotiation_budget >= 0),
    max_negotiation_rounds integer not null check (max_negotiation_rounds >= 0),
    require_human_po_approval boolean not null,
    require_human_payment_approval boolean not null,
    allowed_categories text[] not null,
    allowed_supplier_business_ids uuid[] not null default '{}',
    blocked_supplier_business_ids uuid[] not null default '{}',
    created_by uuid references auth.users (id),
    created_at timestamptz not null default now(),
    primary key (business_id, version),
    check (array_position(allowed_categories, null) is null),
    check (array_position(allowed_supplier_business_ids, null) is null),
    check (array_position(blocked_supplier_business_ids, null) is null)
);

insert into public.policy_versions
    (business_id,version,max_auto_rfq_budget,max_auto_negotiation_budget,max_negotiation_rounds,
     require_human_po_approval,require_human_payment_approval,allowed_categories)
select business_id,1,max_auto_rfq_budget,max_auto_negotiation_budget,max_negotiation_rounds,
       require_human_po_approval,require_human_payment_approval,allowed_categories
from public.policies;

create function public.reject_policy_version_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
    raise exception 'policy_versions is append-only' using errcode = '55000';
end;
$$;
create trigger policy_versions_append_only before update or delete or truncate
    on public.policy_versions for each statement execute function public.reject_policy_version_mutation();

create or replace function public.seed_business_policy() returns trigger
language plpgsql set search_path = '' as $$
begin
    insert into public.policies (business_id) values (new.id);
    insert into public.policy_versions
        (business_id,version,max_auto_rfq_budget,max_auto_negotiation_budget,max_negotiation_rounds,
         require_human_po_approval,require_human_payment_approval,allowed_categories)
    select business_id,active_version,max_auto_rfq_budget,max_auto_negotiation_budget,
           max_negotiation_rounds,require_human_po_approval,require_human_payment_approval,
           allowed_categories from public.policies where business_id=new.id;
    return new;
end;
$$;

create table public.policy_decisions (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses (id),
    policy_version integer not null,
    action text not null,
    resource_type text,
    resource_id uuid,
    allowed boolean not null,
    approval_required boolean not null,
    evaluated_rules jsonb not null check (jsonb_typeof(evaluated_rules) = 'array'),
    created_at timestamptz not null default now(),
    foreign key (business_id, policy_version) references public.policy_versions (business_id, version)
);
create index policy_decisions_resource on public.policy_decisions (business_id, resource_type, resource_id, created_at desc);

revoke all on public.supplier_catalog_items, public.policy_versions, public.policy_decisions
    from anon, authenticated, service_role;

commit;
