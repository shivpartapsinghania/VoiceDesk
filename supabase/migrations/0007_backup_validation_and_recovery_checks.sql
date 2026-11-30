-- Phases 121-140: backup integrity validation runs. This records validation only;
-- it deliberately does not add a restore/import endpoint.
CREATE TABLE IF NOT EXISTS vd_backup_validation_runs (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  actor_uid TEXT NOT NULL,
  valid BOOLEAN NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 0,
  checksum_provided TEXT,
  checksum_calculated TEXT NOT NULL,
  row_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  issues JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vd_backup_validation_runs_business_idx
  ON vd_backup_validation_runs(business_id, created_at DESC);
ALTER TABLE vd_backup_validation_runs ENABLE ROW LEVEL SECURITY;
