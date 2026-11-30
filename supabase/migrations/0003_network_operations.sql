-- Phase 41-60: server-backed branch operations, transfers, audit, notifications and sync journal.
create table if not exists vd_branches (
 id text primary key, business_id text not null references businesses(id) on delete cascade,
 name text not null, city text not null default '', is_main boolean not null default false,
 created_by_uid text not null, created_at timestamptz not null default now(),
 unique(business_id, name)
);
create unique index if not exists vd_branches_one_main on vd_branches(business_id) where is_main;
create index if not exists vd_branches_business_idx on vd_branches(business_id);
create table if not exists vd_branch_inventory (
 business_id text not null references businesses(id) on delete cascade,
 branch_id text not null references vd_branches(id) on delete cascade,
 product_id text not null references products(id) on delete cascade,
 qty integer not null default 0 check(qty >= 0), updated_at timestamptz not null default now(),
 primary key(branch_id, product_id)
);
create table if not exists vd_stock_transfers (
 id text primary key, business_id text not null references businesses(id) on delete cascade,
 from_branch_id text not null references vd_branches(id), to_branch_id text not null references vd_branches(id),
 product_id text not null references products(id), quantity integer not null check(quantity > 0),
 status text not null check(status in ('requested','approved','dispatched','received','cancelled')),
 note text not null default '', idempotency_key text not null, requested_by_uid text not null,
 approved_by_uid text, dispatched_by_uid text, received_by_uid text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(business_id,idempotency_key), check(from_branch_id <> to_branch_id)
);
create index if not exists vd_transfers_business_created_idx on vd_stock_transfers(business_id,created_at desc);
create table if not exists vd_audit_events (
 id text primary key, business_id text not null references businesses(id) on delete cascade,
 actor_uid text not null, event_type text not null, entity_type text not null, entity_id text not null,
 detail jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists vd_audit_business_created_idx on vd_audit_events(business_id,created_at desc);
create table if not exists vd_notifications (
 id text primary key, business_id text not null references businesses(id) on delete cascade,
 recipient_uid text not null, title text not null, body text not null, read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists vd_notifications_recipient_idx on vd_notifications(business_id,recipient_uid,created_at desc);
create table if not exists vd_sync_operations (
 id text primary key, business_id text not null references businesses(id) on delete cascade,
 actor_uid text not null, client_operation_id text not null, operation_type text not null,
 payload jsonb not null, status text not null default 'accepted' check(status in ('accepted','rejected')),
 created_at timestamptz not null default now(), unique(business_id,actor_uid,client_operation_id)
);
-- RLS is intentionally enabled. Server endpoints use service credentials and additionally
-- check membership before every scoped operation; policies prevent accidental anon access.
alter table vd_branches enable row level security;
alter table vd_branch_inventory enable row level security;
alter table vd_stock_transfers enable row level security;
alter table vd_audit_events enable row level security;
alter table vd_notifications enable row level security;
alter table vd_sync_operations enable row level security;
