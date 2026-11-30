-- Phase 61+ safe inventory import application with duplicate-batch protection.
create table if not exists vd_inventory_import_batches (
 id text primary key,
 business_id text not null references businesses(id) on delete cascade,
 branch_id text not null references vd_branches(id) on delete cascade,
 actor_uid text not null,
 idempotency_key text not null,
 rows_applied integer not null default 0,
 created_at timestamptz not null default now(),
 unique(business_id,idempotency_key)
);
create index if not exists vd_inventory_import_batches_business_created_idx on vd_inventory_import_batches(business_id,created_at desc);
alter table vd_inventory_import_batches enable row level security;
