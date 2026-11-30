-- VoiceDesk Demo Seed Script (PostgreSQL / Supabase)
-- Note: In production runtime, server/pg-store.ts automatically seeds a sample
-- Sharma Kirana & General Store workspace on first authenticated sign-in,
-- clearly marked with is_demo_seeded = TRUE / is_demo_record = TRUE so users
-- can switch to a clean live store at any time.

INSERT INTO users (uid, email, display_name)
VALUES ('seed_owner_uid', 'owner@sharmakirana.example', 'Ramesh Sharma')
ON CONFLICT (uid) DO NOTHING;

INSERT INTO businesses (
  id, name, owner_name, city, phone, gstin, receipt_note, voice_lang, next_receipt_seq, is_demo_seeded, created_by_uid
) VALUES (
  'biz_sharma_demo',
  'Sharma Kirana & General Store',
  'Ramesh Sharma',
  'Jaipur, Rajasthan',
  '+91 98291 00412',
  '08AABCS1429B1ZS',
  'Thank you for shopping with us. Please settle khata balances monthly.',
  'en-IN',
  106,
  TRUE,
  'seed_owner_uid'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO business_memberships (id, business_id, user_uid, role, status)
VALUES ('mem_sharma_owner', 'biz_sharma_demo', 'seed_owner_uid', 'owner', 'active')
ON CONFLICT (business_id, user_uid) DO NOTHING;

INSERT INTO customers (
  id, business_id, name, phone, total_purchased, total_paid, outstanding_udhaar, transaction_count, is_demo_record
) VALUES
  ('cust_mohan', 'biz_sharma_demo', 'Mohan Kumar', '+91 98290 41205', 1450.00, 1000.00, 450.00, 2, TRUE),
  ('cust_sunita', 'biz_sharma_demo', 'Sunita Devi', '+91 97821 33094', 2150.00, 1500.00, 650.00, 1, TRUE),
  ('cust_rajesh', 'biz_sharma_demo', 'Rajesh Traders', '+91 94140 88210', 4800.00, 4800.00, 0.00, 1, TRUE),
  ('cust_vikram', 'biz_sharma_demo', 'Vikram Patel', '+91 99281 19450', 1920.00, 1100.00, 820.00, 1, TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (
  id, business_id, sku, name, category, unit, unit_price, stock_qty, low_stock_threshold
) VALUES
  ('inv_atta', 'biz_sharma_demo', 'GRN-101', 'Sharbati Atta 10kg', 'Grains & Flour', 'bag', 440.00, 18, 6),
  ('inv_oil', 'biz_sharma_demo', 'OIL-204', 'Kachi Ghani Mustard Oil 1L', 'Edible Oils', 'bottle', 175.00, 4, 8),
  ('inv_dal', 'biz_sharma_demo', 'PLS-302', 'Unpolished Toor Dal 1kg', 'Pulses', 'pack', 155.00, 26, 10),
  ('inv_rice', 'biz_sharma_demo', 'GRN-108', 'Basmati Rice Classic 5kg', 'Grains & Flour', 'bag', 540.00, 5, 6),
  ('inv_tea', 'biz_sharma_demo', 'BEV-410', 'Assam Gold Tea 500g', 'Beverages', 'pack', 280.00, 14, 5),
  ('inv_sugar', 'biz_sharma_demo', 'GRN-115', 'Refined Sulphur-Free Sugar 1kg', 'Essentials', 'pack', 48.00, 32, 10)
ON CONFLICT (id) DO NOTHING;
