-- Phase 101-120: partial receiving and explicit offline-review decisions.
ALTER TABLE vd_purchase_orders DROP CONSTRAINT IF EXISTS vd_purchase_orders_status_check;
ALTER TABLE vd_purchase_orders ADD CONSTRAINT vd_purchase_orders_status_check
  CHECK (status IN ('draft','ordered','partially_received','received','cancelled'));
ALTER TABLE vd_offline_ops ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE vd_offline_ops ADD COLUMN IF NOT EXISTS reviewed_by_uid TEXT;
ALTER TABLE vd_offline_ops DROP CONSTRAINT IF EXISTS vd_offline_ops_status_check;
ALTER TABLE vd_offline_ops ADD CONSTRAINT vd_offline_ops_status_check
  CHECK (status IN ('accepted','review_required','rejected','reviewed_approved','reviewed_rejected'));
CREATE INDEX IF NOT EXISTS vd_purchase_orders_status_idx ON vd_purchase_orders(business_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS vd_offline_ops_review_idx ON vd_offline_ops(business_id,status,created_at DESC);
