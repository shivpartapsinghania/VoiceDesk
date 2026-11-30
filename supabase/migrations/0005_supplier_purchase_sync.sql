-- Phases 71-85: supplier, purchasing, credit reminders and offline operation journal.
CREATE TABLE IF NOT EXISTS vd_suppliers (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
 name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '', created_by_uid TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(business_id,name)
);
CREATE TABLE IF NOT EXISTS vd_supplier_ledger (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
 supplier_id TEXT NOT NULL REFERENCES vd_suppliers(id) ON DELETE CASCADE,
 entry_type TEXT NOT NULL CHECK(entry_type IN ('purchase','payment','adjustment')),
 amount NUMERIC(12,2) NOT NULL CHECK(amount >= 0), balance_after NUMERIC(12,2) NOT NULL,
 reference TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', actor_uid TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vd_supplier_ledger_idx ON vd_supplier_ledger(business_id,supplier_id,created_at DESC);
CREATE TABLE IF NOT EXISTS vd_purchase_orders (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
 supplier_id TEXT NOT NULL REFERENCES vd_suppliers(id) ON DELETE RESTRICT,
 branch_id TEXT NOT NULL REFERENCES vd_branches(id) ON DELETE RESTRICT,
 status TEXT NOT NULL CHECK(status IN ('draft','ordered','received','cancelled')) DEFAULT 'draft',
 total_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK(total_amount >= 0),
 idempotency_key TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_by_uid TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(business_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS vd_purchase_order_items (
 id TEXT PRIMARY KEY, purchase_id TEXT NOT NULL REFERENCES vd_purchase_orders(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
 quantity INTEGER NOT NULL CHECK(quantity > 0), unit_cost NUMERIC(12,2) NOT NULL CHECK(unit_cost >= 0),
 received_quantity INTEGER NOT NULL DEFAULT 0 CHECK(received_quantity >= 0),
 UNIQUE(purchase_id,product_id)
);
CREATE TABLE IF NOT EXISTS vd_credit_reminders (
 id TEXT PRIMARY KEY, business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
 customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
 due_date DATE, message TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','sent','resolved','dismissed')),
 created_by_uid TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vd_offline_ops (
 id TEXT PRIMARY KEY,
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
 actor_uid TEXT NOT NULL, operation_key TEXT NOT NULL, payload JSONB NOT NULL DEFAULT '{}',
 status TEXT NOT NULL DEFAULT 'accepted' CHECK(status IN ('accepted','review_required','rejected')),
 result JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(business_id,actor_uid,operation_key)
);
