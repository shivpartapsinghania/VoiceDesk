-- Phase 141-160: durable offline-operation queue and explicit conflict review.
-- Queue entries are metadata/review only; this migration does not replay business transactions.
CREATE TABLE IF NOT EXISTS vd_sync_queue (
  id text primary key,
  business_id text not null references businesses(id) on delete cascade,
  actor_uid text not null,
  client_operation_id text not null,
  operation_type text not null check (operation_type in ('note','stock_adjustment','sale_draft','payment_draft','expense_draft')),
  payload jsonb not null,
  base_revision bigint not null default 0,
  server_revision bigint not null default 0,
  status text not null default 'queued' check (status in ('queued','conflict','reviewed_approved','reviewed_rejected','rejected')),
  conflict_reason text,
  reviewed_at timestamptz,
  reviewed_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, actor_uid, client_operation_id)
);
CREATE INDEX IF NOT EXISTS vd_sync_queue_business_status_idx ON vd_sync_queue(business_id,status,created_at desc);
CREATE INDEX IF NOT EXISTS vd_sync_queue_actor_idx ON vd_sync_queue(business_id,actor_uid,created_at desc);
ALTER TABLE vd_sync_queue ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS vd_sync_state (
  business_id text primary key references businesses(id) on delete cascade,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);
ALTER TABLE vd_sync_state ENABLE ROW LEVEL SECURITY;
