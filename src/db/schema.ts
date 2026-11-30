import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const businesses = pgTable('businesses', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ownerName: text('owner_name').notNull(),
  city: text('city').notNull().default(''),
  phone: text('phone').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  receiptNote: text('receipt_note').notNull().default(''),
  voiceLang: text('voice_lang').notNull().default('en-IN'),
  nextReceiptSeq: integer('next_receipt_seq').notNull().default(106),
  isDemoSeeded: boolean('is_demo_seeded').notNull().default(true),
  createdByUid: text('created_by_uid')
    .notNull()
    .references(() => users.uid),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const businessMemberships = pgTable(
  'business_memberships',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    role: text('role').notNull().default('owner'), // 'owner' | 'manager' | 'staff'
    status: text('status').notNull().default('active'), // 'active' | 'invited' | 'revoked'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('business_memberships_biz_user_uidx').on(table.businessId, table.userUid),
    index('business_memberships_user_idx').on(table.userUid),
  ]
);

export const customers = pgTable(
  'customers',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    totalPurchased: numeric('total_purchased', { precision: 12, scale: 2 })
      .notNull()
      .default('0'),
    totalPaid: numeric('total_paid', { precision: 12, scale: 2 })
      .notNull()
      .default('0'),
    outstandingUdhaar: numeric('outstanding_udhaar', { precision: 12, scale: 2 })
      .notNull()
      .default('0'),
    transactionCount: integer('transaction_count').notNull().default(0),
    isDemoRecord: boolean('is_demo_record').notNull().default(false),
    lastTransactionAt: timestamp('last_transaction_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('customers_business_idx').on(table.businessId),
    index('customers_business_name_idx').on(table.businessId, table.name),
  ]
);

export const products = pgTable(
  'products',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    category: text('category').notNull().default('General'),
    unit: text('unit').notNull().default('unit'),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    stockQty: integer('stock_qty').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    isActive: boolean('is_active').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('products_business_sku_uidx').on(table.businessId, table.sku),
    index('products_business_idx').on(table.businessId),
  ]
);

export const sales = pgTable(
  'sales',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    receiptNumber: text('receipt_number').notNull(),
    type: text('type').notNull(), // 'sale' | 'settlement' | 'reversal'
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    customerName: text('customer_name').notNull(),
    description: text('description').notNull(),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 12, scale: 2 }).notNull(),
    udhaarAmount: numeric('udhaar_amount', { precision: 12, scale: 2 }).notNull(),
    paymentMode: text('payment_mode').notNull(), // 'cash' | 'upi' | 'bank' | 'credit'
    status: text('status').notNull(), // 'paid' | 'partial' | 'udhaar' | 'settled' | 'reversed'
    rawCommand: text('raw_command').notNull().default(''),
    idempotencyKey: text('idempotency_key'),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reversalTransactionId: text('reversal_transaction_id'),
    reversesTransactionId: text('reverses_transaction_id'),
    reversalReason: text('reversal_reason'),
    isDemoRecord: boolean('is_demo_record').notNull().default(false),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sales_business_receipt_uidx').on(table.businessId, table.receiptNumber),
    index('sales_business_created_idx').on(table.businessId, table.createdAt),
    index('sales_customer_idx').on(table.businessId, table.customerId),
  ]
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: text('product_id').references(() => products.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    sku: text('sku').notNull().default(''),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull().default('1'),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('sale_items_sale_idx').on(table.businessId, table.saleId)]
);

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    paymentMode: text('payment_mode').notNull(),
    kind: text('kind').notNull(), // 'upfront' | 'settlement' | 'reversal'
    referenceNote: text('reference_note').notNull().default(''),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('payments_business_created_idx').on(table.businessId, table.createdAt),
    index('payments_customer_idx').on(table.businessId, table.customerId),
  ]
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    saleId: text('sale_id').references(() => sales.id, { onDelete: 'set null' }),
    paymentId: text('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    entryType: text('entry_type').notNull(), // 'debit_sale' | 'credit_payment' | 'reversal_adjustment'
    amountDelta: numeric('amount_delta', { precision: 12, scale: 2 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }).notNull(),
    description: text('description').notNull(),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ledger_entries_customer_idx').on(table.businessId, table.customerId)]
);

export const expenses = pgTable(
  'expenses',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    description: text('description').notNull(),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    paymentMode: text('payment_mode').notNull().default('cash'),
    recordedByUid: text('recorded_by_uid').notNull(),
    incurredAt: timestamp('incurred_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('expenses_business_idx').on(table.businessId, table.incurredAt)]
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    itemName: text('item_name').notNull(),
    sku: text('sku').notNull(),
    movementType: text('movement_type').notNull(), // 'opening' | 'restock' | 'adjustment' | 'damage' | 'edit'
    quantityDelta: integer('quantity_delta').notNull(),
    previousQty: integer('previous_qty').notNull(),
    newQty: integer('new_qty').notNull(),
    unit: text('unit').notNull(),
    reason: text('reason').notNull(),
    unitPriceAtTime: numeric('unit_price_at_time', { precision: 12, scale: 2 }).notNull(),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('stock_movements_business_idx').on(table.businessId, table.createdAt),
    index('stock_movements_product_idx').on(table.businessId, table.productId),
  ]
);

export const transactionAuditRecords = pgTable(
  'transaction_audit_records',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // 'sale' | 'settlement' | 'inventory' | 'settings' | 'ai'
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    action: text('action').notNull(),
    title: text('title').notNull(),
    detail: text('detail').notNull(),
    amount: numeric('amount', { precision: 12, scale: 2 }),
    actorUid: text('actor_uid').notNull(),
    beforeSnapshot: jsonb('before_snapshot'),
    afterSnapshot: jsonb('after_snapshot'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audit_records_business_created_idx').on(table.businessId, table.createdAt),
  ]
);

export const idempotencyRecords = pgTable(
  'idempotency_records',
  {
    id: text('id').primaryKey(),
    businessId: text('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    operation: text('operation').notNull(),
    requestHash: text('request_hash').notNull(),
    statusCode: integer('status_code').notNull(),
    responsePayload: jsonb('response_payload').notNull(),
    createdByUid: text('created_by_uid').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('idempotency_biz_key_op_uidx').on(
      table.businessId,
      table.idempotencyKey,
      table.operation
    ),
  ]
);

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(businessMemberships),
}));

export const businessesRelations = relations(businesses, ({ many }) => ({
  memberships: many(businessMemberships),
  customers: many(customers),
  products: many(products),
  sales: many(sales),
  payments: many(payments),
  ledgerEntries: many(ledgerEntries),
  expenses: many(expenses),
  stockMovements: many(stockMovements),
  auditRecords: many(transactionAuditRecords),
}));

export const businessMembershipsRelations = relations(businessMemberships, ({ one }) => ({
  business: one(businesses, {
    fields: [businessMemberships.businessId],
    references: [businesses.id],
  }),
  user: one(users, {
    fields: [businessMemberships.userUid],
    references: [users.uid],
  }),
}));

export const salesRelations = relations(sales, ({ one, many }) => ({
  business: one(businesses, {
    fields: [sales.businessId],
    references: [businesses.id],
  }),
  customer: one(customers, {
    fields: [sales.customerId],
    references: [customers.id],
  }),
  items: many(saleItems),
  payments: many(payments),
}));
