-- Phase 161-200: durable reconciliation runs, exception cases and external settlement imports.
CREATE TABLE IF NOT EXISTS vd_reconciliation_runs (
  id text primary key,
  business_id text not null references businesses(id) on delete cascade,
  actor_uid text not null,
  range_start date,
  range_end date,
  summary jsonb not null default '{}'::jsonb,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (range_start is null or range_end is null or range_start <= range_end)
);
CREATE INDEX IF NOT EXISTS vd_reconciliation_runs_business_idx ON vd_reconciliation_runs(business_id,created_at desc);
ALTER TABLE vd_reconciliation_runs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS vd_reconciliation_cases (
  id text primary key,
  business_id text not null references businesses(id) on delete cascade,
  run_id text references vd_reconciliation_runs(id) on delete set null,
  actor_uid text not null,
  domain text not null check (domain in ('sales','payments','customer_ledger','inventory','purchases','supplier_ledger','transfers','settlements','other')),
  entity_id text not null default '',
  title text not null,
  expected_value numeric(14,2),
  observed_value numeric(14,2),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','investigating','resolved','dismissed')),
  resolution_note text not null default '',
  resolved_by_uid text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS vd_reconciliation_cases_business_status_idx ON vd_reconciliation_cases(business_id,status,created_at desc);
ALTER TABLE vd_reconciliation_cases ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS vd_external_settlement_records (
  id text primary key,
  business_id text not null references businesses(id) on delete cascade,
  actor_uid text not null,
  external_reference text not null,
  settlement_date date not null,
  payment_mode text not null check (payment_mode in ('cash','upi','bank')),
  amount numeric(14,2) not null check (amount >= 0),
  source_label text not null default 'manual_import',
  created_at timestamptz not null default now(),
  unique (business_id,external_reference,payment_mode,settlement_date)
);
CREATE INDEX IF NOT EXISTS vd_external_settlement_business_date_idx ON vd_external_settlement_records(business_id,settlement_date);
ALTER TABLE vd_external_settlement_records ENABLE ROW LEVEL SECURITY;
