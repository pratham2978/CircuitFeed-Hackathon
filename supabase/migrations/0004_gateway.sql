begin;

alter table public.commercial_messages
    add column schema_version integer not null default 1 check (schema_version = 1),
    add column status text not null default 'pending'
        check (status in ('pending', 'claimed', 'retry', 'delivered', 'dead')),
    add column idempotency_key text,
    add column payload_hash bytea,
    add column attempt_count integer not null default 0 check (attempt_count >= 0),
    add column available_at timestamptz not null default now(),
    add column claimed_until timestamptz,
    add column claimed_by uuid,
    add column delivered_at timestamptz,
    add column dead_at timestamptz,
    add column last_error text,
    add constraint commercial_messages_claim_check
        check ((status = 'claimed' and claimed_until is not null and claimed_by is not null)
            or (status <> 'claimed' and claimed_until is null and claimed_by is null)),
    add constraint commercial_messages_delivery_check
        check ((status = 'delivered' and delivered_at is not null)
            or (status <> 'delivered' and delivered_at is null)),
    add constraint commercial_messages_dead_check
        check ((status = 'dead' and dead_at is not null)
            or (status <> 'dead' and dead_at is null));

update public.commercial_messages
set idempotency_key = id::text, payload_hash = decode(repeat('00', 32), 'hex'),
    correlation_id = coalesce(correlation_id, id);

alter table public.commercial_messages
    alter column idempotency_key set not null,
    alter column payload_hash set not null,
    alter column correlation_id set not null,
    add constraint commercial_messages_idempotency_key_length
        check (char_length(idempotency_key) between 1 and 200),
    add constraint commercial_messages_payload_hash_length
        check (octet_length(payload_hash) = 32),
    add constraint commercial_messages_type_check
        check (message_type in ('rfq', 'quotation', 'negotiation', 'approval', 'purchase_order'));

create unique index commercial_messages_idempotency
    on public.commercial_messages (business_id, message_type, idempotency_key);
create index commercial_messages_outbox_claim
    on public.commercial_messages (available_at, created_at, id)
    where status in ('pending', 'retry', 'claimed');
create index commercial_messages_inbound
    on public.commercial_messages (recipient_business_id, delivered_at desc, id desc)
    where status = 'delivered';

commit;
