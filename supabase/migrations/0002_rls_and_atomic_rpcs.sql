-- VoiceDesk Row Level Security (RLS) & Atomic Financial RPCs
-- Designed for Supabase PostgreSQL when queried with user JWTs (auth.uid()).
-- When accessed via Express + Drizzle on Cloud SQL, server-side requireAuth
-- + business_memberships checks enforce identical multi-tenant isolation.

CREATE OR REPLACE FUNCTION public.is_business_member(target_business_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM business_memberships bm
    WHERE bm.business_id = target_business_id
      AND bm.user_uid = auth.uid()::TEXT
      AND bm.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_business_role(target_business_id TEXT, allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM business_memberships bm
    WHERE bm.business_id = target_business_id
      AND bm.user_uid = auth.uid()::TEXT
      AND bm.status = 'active'
      AND bm.role = ANY(allowed_roles)
  );
$$;

-- Enable RLS on all multi-tenant tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_audit_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY;

-- Users: self-only read/update
CREATE POLICY users_self_select ON users
  FOR SELECT USING (uid = auth.uid()::TEXT);
CREATE POLICY users_self_update ON users
  FOR UPDATE USING (uid = auth.uid()::TEXT);

-- Businesses: member read, owner/manager update
CREATE POLICY businesses_member_select ON businesses
  FOR SELECT USING (public.is_business_member(id));
CREATE POLICY businesses_owner_update ON businesses
  FOR UPDATE USING (public.has_business_role(id, ARRAY['owner', 'manager']));

-- Memberships: member read, owner manage
CREATE POLICY memberships_member_select ON business_memberships
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY memberships_owner_manage ON business_memberships
  FOR ALL USING (public.has_business_role(business_id, ARRAY['owner']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner']));

-- Customers: active member read/insert/update
CREATE POLICY customers_member_select ON customers
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY customers_member_insert ON customers
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));
CREATE POLICY customers_member_update ON customers
  FOR UPDATE USING (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

-- Products & stock movements: active member read/write
CREATE POLICY products_member_select ON products
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY products_member_write ON products
  FOR ALL USING (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

CREATE POLICY stock_movements_member_select ON stock_movements
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY stock_movements_member_insert ON stock_movements
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

-- Sales, items, payments, ledger: append-only financial records (no silent DELETE)
CREATE POLICY sales_member_select ON sales
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY sales_member_insert ON sales
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));
CREATE POLICY sales_manager_reverse ON sales
  FOR UPDATE USING (public.has_business_role(business_id, ARRAY['owner', 'manager']));

CREATE POLICY sale_items_member_select ON sale_items
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY sale_items_member_insert ON sale_items
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

CREATE POLICY payments_member_select ON payments
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY payments_member_insert ON payments
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

CREATE POLICY ledger_entries_member_select ON ledger_entries
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY ledger_entries_member_insert ON ledger_entries
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

CREATE POLICY expenses_member_select ON expenses
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY expenses_member_write ON expenses
  FOR ALL USING (public.has_business_role(business_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager']));

CREATE POLICY audit_records_member_select ON transaction_audit_records
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY audit_records_member_insert ON transaction_audit_records
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

CREATE POLICY idempotency_member_select ON idempotency_records
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY idempotency_member_insert ON idempotency_records
  FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'manager', 'staff']));

-- Atomic server-side sale & khata ledger RPC (Sale = paid + udhaar)
CREATE OR REPLACE FUNCTION public.record_sale_atomic(
  p_business_id TEXT,
  p_customer_id TEXT,
  p_total_amount NUMERIC,
  p_paid_amount NUMERIC,
  p_payment_mode TEXT,
  p_description TEXT,
  p_raw_command TEXT,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid TEXT := auth.uid()::TEXT;
  v_seq INTEGER;
  v_receipt TEXT;
  v_udhaar NUMERIC(12, 2);
  v_status TEXT;
  v_sale_id TEXT;
  v_customer_name TEXT;
  v_new_balance NUMERIC(12, 2);
BEGIN
  IF v_uid IS NULL OR NOT public.has_business_role(p_business_id, ARRAY['owner', 'manager', 'staff']) THEN
    RAISE EXCEPTION 'Forbidden: active business membership required';
  END IF;

  IF p_total_amount <= 0 OR p_paid_amount < 0 OR p_paid_amount > p_total_amount THEN
    RAISE EXCEPTION 'Invalid financial figures: total must be > 0 and 0 <= paid <= total';
  END IF;

  v_udhaar := ROUND(p_total_amount - p_paid_amount, 2);
  v_status := CASE
    WHEN p_paid_amount = 0 THEN 'udhaar'
    WHEN v_udhaar > 0 THEN 'partial'
    ELSE 'paid'
  END;

  UPDATE businesses
    SET next_receipt_seq = next_receipt_seq + 1,
        is_demo_seeded = FALSE,
        updated_at = NOW()
    WHERE id = p_business_id
    RETURNING next_receipt_seq - 1 INTO v_seq;

  v_receipt := 'VD-' || EXTRACT(YEAR FROM NOW())::INT || '-' || LPAD(v_seq::TEXT, 4, '0');
  v_sale_id := 'tx_' || SUBSTRING(gen_random_uuid()::TEXT FROM 1 FOR 8);

  UPDATE customers
    SET total_purchased = total_purchased + ROUND(p_total_amount, 2),
        total_paid = total_paid + ROUND(p_paid_amount, 2),
        outstanding_udhaar = outstanding_udhaar + v_udhaar,
        transaction_count = transaction_count + 1,
        last_transaction_at = NOW()
    WHERE id = p_customer_id AND business_id = p_business_id
    RETURNING name, outstanding_udhaar INTO v_customer_name, v_new_balance;

  IF v_customer_name IS NULL THEN
    RAISE EXCEPTION 'Customer not found in target business';
  END IF;

  INSERT INTO sales (
    id, business_id, receipt_number, type, customer_id, customer_name,
    description, total_amount, paid_amount, udhaar_amount, payment_mode,
    status, raw_command, idempotency_key, is_demo_record, created_by_uid
  ) VALUES (
    v_sale_id, p_business_id, v_receipt, 'sale', p_customer_id, v_customer_name,
    p_description, ROUND(p_total_amount, 2), ROUND(p_paid_amount, 2), v_udhaar, p_payment_mode,
    v_status, COALESCE(p_raw_command, ''), p_idempotency_key, FALSE, v_uid
  );

  IF p_paid_amount > 0 THEN
    INSERT INTO payments (
      id, business_id, sale_id, customer_id, amount, payment_mode, kind, reference_note, created_by_uid
    ) VALUES (
      'pay_' || SUBSTRING(gen_random_uuid()::TEXT FROM 1 FOR 8),
      p_business_id, v_sale_id, p_customer_id, ROUND(p_paid_amount, 2), p_payment_mode,
      'upfront', v_receipt || ' · ' || p_description, v_uid
    );
  END IF;

  IF v_udhaar > 0 THEN
    INSERT INTO ledger_entries (
      id, business_id, customer_id, sale_id, entry_type, amount_delta, balance_after, description, created_by_uid
    ) VALUES (
      'led_' || SUBSTRING(gen_random_uuid()::TEXT FROM 1 FOR 8),
      p_business_id, p_customer_id, v_sale_id, 'debit_sale', v_udhaar, v_new_balance,
      v_receipt || ' · ' || p_description, v_uid
    );
  END IF;

  RETURN jsonb_build_object(
    'saleId', v_sale_id,
    'receiptNumber', v_receipt,
    'udhaarAmount', v_udhaar,
    'balanceAfter', v_new_balance
  );
END;
$$;
