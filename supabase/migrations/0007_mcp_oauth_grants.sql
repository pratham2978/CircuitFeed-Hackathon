begin;

alter table public.business_api_keys drop constraint business_api_keys_scopes_check;
alter table public.business_api_keys add constraint business_api_keys_scopes_check
    check (cardinality(scopes) between 1 and 19 and array_position(scopes,null) is null
        and scopes <@ array['businesses:read','businesses:write','agents:read','agents:write',
            'catalog:read','catalog:write','policies:read','policies:write',
            'rfqs:read','rfqs:write','quotations:read','quotations:write',
            'negotiations:write','approvals:read','approvals:request','approvals:decide',
            'orders:read','audit:read','mcp:invoke']::text[]);

-- A client can select only one business for a user at token issuance. The hook
-- receives client_id but no authorization transaction or resource indicator.
-- Operators approve dedicated MCP OAuth clients after Supabase registration.
create table public.mcp_oauth_clients (
    oauth_client_id uuid primary key references auth.oauth_clients(id),
    approved_at timestamptz not null default now(),
    revoked_at timestamptz
);
revoke all on public.mcp_oauth_clients from anon, authenticated, service_role;

create table public.mcp_oauth_grants (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id),
    oauth_client_id uuid not null references public.mcp_oauth_clients(oauth_client_id),
    business_id uuid not null references public.businesses(id),
    agent_id uuid,
    foreign key (business_id, agent_id) references public.agents(business_id,id),
    scopes text[] not null check (
        cardinality(scopes) between 1 and 12 and array_position(scopes,null) is null
        and scopes <@ array['businesses:read','agents:read','rfqs:read','rfqs:write',
            'quotations:read','quotations:write','negotiations:write',
            'approvals:request','audit:read']::text[]),
    status text not null default 'pending' check (status in ('pending','active','revoked')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    expires_at timestamptz not null,
    activated_at timestamptz,
    revoked_at timestamptz,
    check (expires_at > created_at),
    check ((status='pending' and activated_at is null and revoked_at is null)
        or (status='active' and activated_at is not null and revoked_at is null)
        or (status='revoked' and revoked_at is not null))
);
create unique index mcp_oauth_one_active_business_per_client
    on public.mcp_oauth_grants(user_id, oauth_client_id) where status='active';
create index mcp_oauth_grants_user_status on public.mcp_oauth_grants(user_id,status);
revoke all on public.mcp_oauth_grants from anon, authenticated, service_role;

-- Antigravity sets the canonical MCP resource URL in the hosted environment.
-- An unset URL makes hook issuance fail closed for MCP tokens.
create table public.mcp_oauth_settings (
    id boolean primary key default true check (id),
    resource_audience text not null check (
        resource_audience ~ '^https://[^ ]+/mcp$'
        or resource_audience ~ '^http://(localhost|127[.]0[.]0[.]1)(:[0-9]+)?/mcp$')
);
revoke all on public.mcp_oauth_settings from anon, authenticated, service_role;

create or replace function public.kavach_mcp_access_token_hook_v1(event jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
    original jsonb := event->'claims';
    client text := event->'claims'->>'client_id';
    selected record;
    resource text;
begin
    -- Preserve dashboard tokens and all required Supabase claims unchanged.
    if jsonb_typeof(original) <> 'object' or client is null or client = ''
       or event->>'user_id' is distinct from original->>'sub' then
        return jsonb_build_object('claims', original);
    end if;
    if event->>'authentication_method' not in ('oauth_provider/authorization_code', 'token_refresh') then
        return jsonb_build_object('claims', original);
    end if;
    select g.id, g.business_id, g.agent_id, g.scopes into selected
      from public.mcp_oauth_grants g
      join public.mcp_oauth_clients allowed on allowed.oauth_client_id=g.oauth_client_id
           and allowed.revoked_at is null
      join auth.oauth_clients c on c.id=g.oauth_client_id and c.deleted_at is null
      join public.business_memberships m on m.business_id=g.business_id
           and m.user_id=g.user_id and m.status='active'
      where g.user_id=(event->>'user_id')::uuid and g.oauth_client_id::text=client
        and g.status='active' and g.expires_at>now()
        and not ('approvals:decide'=any(g.scopes) or 'mcp:invoke'=any(g.scopes))
        and g.scopes <@ (case m.role
            when 'owner' then array['businesses:read','agents:read','catalog:read','rfqs:read','quotations:read','approvals:read','orders:read','audit:read','businesses:write','agents:write','catalog:write','policies:read','policies:write','rfqs:write','quotations:write','negotiations:write','approvals:request']
            when 'admin' then array['businesses:read','agents:read','catalog:read','rfqs:read','quotations:read','approvals:read','orders:read','audit:read','businesses:write','agents:write','catalog:write','policies:read','policies:write','rfqs:write','quotations:write','negotiations:write','approvals:request']
            when 'procurement_manager' then array['businesses:read','agents:read','catalog:read','rfqs:read','quotations:read','approvals:read','orders:read','audit:read','catalog:write','policies:read','rfqs:write','quotations:write','negotiations:write','approvals:request']
            when 'agent_manager' then array['businesses:read','agents:read','catalog:read','rfqs:read','quotations:read','approvals:read','orders:read','audit:read','agents:write','policies:read']
            else array['businesses:read','agents:read','catalog:read','rfqs:read','quotations:read','approvals:read','orders:read','audit:read','policies:read'] end)::text[]
        and (g.agent_id is null or exists (
            select 1 from public.agents a where a.id=g.agent_id and a.business_id=g.business_id
              and a.hosting_mode='external_mcp' and a.status='active'
              and g.scopes <@ (case a.role
                  when 'buyer' then array['businesses:read','agents:read','rfqs:read',
                      'quotations:read','audit:read','rfqs:write','negotiations:write',
                      'approvals:request']
                  when 'supplier' then array['businesses:read','agents:read','rfqs:read',
                      'quotations:read','audit:read','quotations:write','negotiations:write']
                  when 'hybrid' then array['businesses:read','agents:read','rfqs:read',
                      'quotations:read','audit:read','rfqs:write','quotations:write',
                      'negotiations:write','approvals:request']
                  else array[]::text[] end)::text[]));
    if selected.id is null then
        return jsonb_build_object('claims', original);
    end if;
    select resource_audience into resource from public.mcp_oauth_settings where id=true;
    if resource is null then
        return jsonb_build_object('claims', original);
    end if;
    original := original || jsonb_build_object(
        'aud', resource, 'business_id', selected.business_id,
        'scope', concat_ws(' ', nullif(original->>'scope', ''),
                 array_to_string(selected.scopes, ' '), 'mcp:invoke'),
        'kav_grant_id', selected.id
    );
    if selected.agent_id is not null then
        original := original || jsonb_build_object('agent_id', selected.agent_id);
    end if;
    return jsonb_build_object('claims', original);
exception when invalid_text_representation then
    return jsonb_build_object('claims', original);
end;
$$;
revoke all on function public.kavach_mcp_access_token_hook_v1(jsonb) from public, anon, authenticated, service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.kavach_mcp_access_token_hook_v1(jsonb) to supabase_auth_admin;

commit;
