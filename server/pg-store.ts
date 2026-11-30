import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  businessMemberships,
  businesses,
  customers,
  expenses,
  idempotencyRecords,
  ledgerEntries,
  payments,
  products,
  saleItems,
  sales,
  stockMovements,
  transactionAuditRecords,
} from '../src/db/schema.ts';
import type {
  ActivityCategory,
  ActivityEvent,
  AdjustInventoryInput,
  AdjustInventoryResult,
  BusinessRole,
  BusinessSummary,
  CreateExpenseInput,
  CreateExpenseResult,
  CreateTransactionInput,
  CreateTransactionResult,
  Customer,
  DashboardMetrics,
  ExpenseRecord,
  InventoryItem,
  PaymentMode,
  ReverseTransactionResult,
  ShopProfile,
  StockMovement,
  StockMovementType,
  Transaction,
  TransactionStatus,
  TransactionType,
  VoiceDeskStateResponse,
} from '../src/types/voicedesk.ts';

export class StoreError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string, options?: ErrorOptions) {
    super(message, options);
    this.statusCode = statusCode;
  }
}

interface BusinessContext {
  business: typeof businesses.$inferSelect;
  membership: typeof businessMemberships.$inferSelect;
  allBusinesses: BusinessSummary[];
}

function roundCurrency(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toNumber(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
}

function getIndiaDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function hashPayload(payload: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function assertRole(role: string, allowed: BusinessRole[]): void {
  if (!allowed.includes(role as BusinessRole)) {
    throw new StoreError(
      403,
      `Your role (${role}) is not permitted to perform this action.`
    );
  }
}

function mapCustomerRow(row: typeof customers.$inferSelect): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    totalPurchased: toNumber(row.totalPurchased),
    totalPaid: toNumber(row.totalPaid),
    outstandingUdhaar: toNumber(row.outstandingUdhaar),
    transactionCount: row.transactionCount,
    lastTransactionAt: row.lastTransactionAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapSaleRow(row: typeof sales.$inferSelect): Transaction {
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    type: row.type as TransactionType,
    customerId: row.customerId,
    customerName: row.customerName,
    description: row.description,
    totalAmount: toNumber(row.totalAmount),
    paidAmount: toNumber(row.paidAmount),
    udhaarAmount: toNumber(row.udhaarAmount),
    paymentMode: row.paymentMode as PaymentMode,
    status: row.status as TransactionStatus,
    rawCommand: row.rawCommand,
    idempotencyKey: row.idempotencyKey ?? undefined,
    reversedAt: row.reversedAt ? row.reversedAt.toISOString() : undefined,
    reversalTransactionId: row.reversalTransactionId ?? undefined,
    reversesTransactionId: row.reversesTransactionId ?? undefined,
    reversalReason: row.reversalReason ?? undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapProductRow(row: typeof products.$inferSelect): InventoryItem {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    unit: row.unit,
    unitPrice: toNumber(row.unitPrice),
    stockQty: row.stockQty,
    lowStockThreshold: row.lowStockThreshold,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapMovementRow(row: typeof stockMovements.$inferSelect): StockMovement {
  return {
    id: row.id,
    itemId: row.productId,
    itemName: row.itemName,
    sku: row.sku,
    type: row.movementType as StockMovementType,
    quantityDelta: row.quantityDelta,
    previousQty: row.previousQty,
    newQty: row.newQty,
    unit: row.unit,
    reason: row.reason,
    unitPriceAtTime: toNumber(row.unitPriceAtTime),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAuditRow(row: typeof transactionAuditRecords.$inferSelect): ActivityEvent {
  return {
    id: row.id,
    category: row.category as ActivityCategory,
    title: row.title,
    detail: row.detail,
    amount: row.amount !== null ? toNumber(row.amount) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapExpenseRow(row: typeof expenses.$inferSelect): ExpenseRecord {
  return {
    id: row.id,
    category: row.category,
    description: row.description,
    amount: toNumber(row.amount),
    paymentMode: row.paymentMode as PaymentMode,
    incurredAt: row.incurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function computeMetricsFromRows(
  txList: Transaction[],
  customerList: Customer[],
  inventoryList: InventoryItem[]
): DashboardMetrics {
  const todayKey = getIndiaDateKey(new Date());
  let todaySales = 0;
  let todayCollected = 0;
  let todayUdhaar = 0;
  let todaySettlements = 0;
  let todayTransactionCount = 0;

  for (const tx of txList) {
    if (getIndiaDateKey(tx.createdAt) === todayKey) {
      if (tx.type !== 'reversal' && tx.status !== 'reversed') {
        todayTransactionCount += 1;
      }
      if (tx.type === 'settlement') {
        todaySettlements = roundCurrency(todaySettlements + tx.paidAmount);
        todayCollected = roundCurrency(todayCollected + tx.paidAmount);
      } else if (tx.type === 'reversal') {
        todaySales = roundCurrency(todaySales + tx.totalAmount);
        todayCollected = roundCurrency(todayCollected + tx.paidAmount);
        todayUdhaar = roundCurrency(todayUdhaar + tx.udhaarAmount);
        if (tx.totalAmount === 0) {
          todaySettlements = roundCurrency(todaySettlements + tx.paidAmount);
        }
      } else {
        todaySales = roundCurrency(todaySales + tx.totalAmount);
        todayCollected = roundCurrency(todayCollected + tx.paidAmount);
        todayUdhaar = roundCurrency(todayUdhaar + tx.udhaarAmount);
      }
    }
  }

  let totalOutstandingUdhaar = 0;
  let customersWithUdhaarCount = 0;
  for (const c of customerList) {
    if (c.outstandingUdhaar > 0) {
      totalOutstandingUdhaar = roundCurrency(totalOutstandingUdhaar + c.outstandingUdhaar);
      customersWithUdhaarCount += 1;
    }
  }

  let lowStockCount = 0;
  let inventoryValue = 0;
  for (const item of inventoryList) {
    if (item.stockQty <= item.lowStockThreshold) {
      lowStockCount += 1;
    }
    inventoryValue = roundCurrency(inventoryValue + item.unitPrice * item.stockQty);
  }

  return {
    todaySales: Math.max(0, todaySales),
    todayCollected: Math.max(0, todayCollected),
    todayUdhaar: Math.max(0, todayUdhaar),
    todaySettlements: Math.max(0, todaySettlements),
    totalOutstandingUdhaar,
    todayTransactionCount,
    customersWithUdhaarCount,
    lowStockCount,
    inventoryValue,
  };
}

async function seedDemoBusinessForUser(
  actorUid: string,
  ownerDisplayName: string
): Promise<void> {
  await db.transaction(async (tx) => {
    // Serialize initial demo workspace seeding per user UID to prevent duplicate workspaces on concurrent first loads
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${actorUid}))`);

    // Double-check inside transaction in case two initial requests race
    const existing = await tx
      .select()
      .from(businessMemberships)
      .where(eq(businessMemberships.userUid, actorUid))
      .limit(1);

    if (existing.length > 0) return;

    const bizId = `biz_${crypto.randomUUID().slice(0, 12)}`;
    const now = Date.now();
    const hoursAgo = (h: number) => new Date(now - h * 3600_000);
    const daysAgo = (d: number) => new Date(now - d * 86400_000);

    await tx.insert(businesses).values({
      id: bizId,
      name: 'Sharma Kirana & General Store',
      ownerName: ownerDisplayName || 'Ramesh Sharma',
      city: 'Jaipur, Rajasthan',
      phone: '+91 98291 00412',
      gstin: '08AABCS1429B1ZS',
      receiptNote:
        'Thank you for shopping with us. Please settle khata balances monthly.',
      voiceLang: 'en-IN',
      nextReceiptSeq: 106,
      isDemoSeeded: true,
      createdByUid: actorUid,
    });

    await tx.insert(businessMemberships).values({
      id: `mem_${crypto.randomUUID().slice(0, 12)}`,
      businessId: bizId,
      userUid: actorUid,
      role: 'owner',
      status: 'active',
    });

    const custIds = {
      mohan: `cust_${crypto.randomUUID().slice(0, 8)}`,
      sunita: `cust_${crypto.randomUUID().slice(0, 8)}`,
      rajesh: `cust_${crypto.randomUUID().slice(0, 8)}`,
      vikram: `cust_${crypto.randomUUID().slice(0, 8)}`,
    };

    await tx.insert(customers).values([
      {
        id: custIds.mohan,
        businessId: bizId,
        name: 'Mohan Kumar',
        phone: '+91 98290 41205',
        totalPurchased: '1450.00',
        totalPaid: '1000.00',
        outstandingUdhaar: '450.00',
        transactionCount: 2,
        isDemoRecord: true,
        lastTransactionAt: daysAgo(1),
        createdAt: daysAgo(14),
      },
      {
        id: custIds.sunita,
        businessId: bizId,
        name: 'Sunita Devi',
        phone: '+91 97821 33094',
        totalPurchased: '2150.00',
        totalPaid: '1500.00',
        outstandingUdhaar: '650.00',
        transactionCount: 1,
        isDemoRecord: true,
        lastTransactionAt: hoursAgo(2),
        createdAt: daysAgo(21),
      },
      {
        id: custIds.rajesh,
        businessId: bizId,
        name: 'Rajesh Traders',
        phone: '+91 94140 88210',
        totalPurchased: '4800.00',
        totalPaid: '4800.00',
        outstandingUdhaar: '0.00',
        transactionCount: 1,
        isDemoRecord: true,
        lastTransactionAt: hoursAgo(4),
        createdAt: daysAgo(30),
      },
      {
        id: custIds.vikram,
        businessId: bizId,
        name: 'Vikram Patel',
        phone: '+91 99281 19450',
        totalPurchased: '1920.00',
        totalPaid: '1100.00',
        outstandingUdhaar: '820.00',
        transactionCount: 1,
        isDemoRecord: true,
        lastTransactionAt: daysAgo(2),
        createdAt: daysAgo(18),
      },
    ]);

    const prodIds = {
      atta: `inv_${crypto.randomUUID().slice(0, 8)}`,
      oil: `inv_${crypto.randomUUID().slice(0, 8)}`,
      dal: `inv_${crypto.randomUUID().slice(0, 8)}`,
      rice: `inv_${crypto.randomUUID().slice(0, 8)}`,
      tea: `inv_${crypto.randomUUID().slice(0, 8)}`,
      sugar: `inv_${crypto.randomUUID().slice(0, 8)}`,
    };

    const seedProds = [
      {
        id: prodIds.atta,
        sku: 'GRN-101',
        name: 'Sharbati Atta 10kg',
        category: 'Grains & Flour',
        unit: 'bag',
        unitPrice: '440.00',
        stockQty: 18,
        lowStockThreshold: 6,
      },
      {
        id: prodIds.oil,
        sku: 'OIL-204',
        name: 'Kachi Ghani Mustard Oil 1L',
        category: 'Edible Oils',
        unit: 'bottle',
        unitPrice: '175.00',
        stockQty: 4,
        lowStockThreshold: 8,
      },
      {
        id: prodIds.dal,
        sku: 'PLS-302',
        name: 'Unpolished Toor Dal 1kg',
        category: 'Pulses',
        unit: 'pack',
        unitPrice: '155.00',
        stockQty: 26,
        lowStockThreshold: 10,
      },
      {
        id: prodIds.rice,
        sku: 'GRN-108',
        name: 'Basmati Rice Classic 5kg',
        category: 'Grains & Flour',
        unit: 'bag',
        unitPrice: '540.00',
        stockQty: 5,
        lowStockThreshold: 6,
      },
      {
        id: prodIds.tea,
        sku: 'BEV-410',
        name: 'Assam Gold Tea 500g',
        category: 'Beverages',
        unit: 'pack',
        unitPrice: '280.00',
        stockQty: 14,
        lowStockThreshold: 5,
      },
      {
        id: prodIds.sugar,
        sku: 'GRN-115',
        name: 'Refined Sulphur-Free Sugar 1kg',
        category: 'Essentials',
        unit: 'pack',
        unitPrice: '48.00',
        stockQty: 32,
        lowStockThreshold: 10,
      },
    ];

    await tx.insert(products).values(
      seedProds.map((p) => ({
        ...p,
        businessId: bizId,
        isActive: true,
        updatedAt: daysAgo(1),
        createdAt: daysAgo(14),
      }))
    );

    await tx.insert(stockMovements).values([
      {
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        productId: prodIds.oil,
        itemName: 'Kachi Ghani Mustard Oil 1L',
        sku: 'OIL-204',
        movementType: 'adjustment',
        quantityDelta: -4,
        previousQty: 8,
        newQty: 4,
        unit: 'bottle',
        reason: 'Shelf count reconciliation after weekend rush',
        unitPriceAtTime: '175.00',
        createdByUid: actorUid,
        createdAt: hoursAgo(6),
      },
      {
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        productId: prodIds.rice,
        itemName: 'Basmati Rice Classic 5kg',
        sku: 'GRN-108',
        movementType: 'restock',
        quantityDelta: 5,
        previousQty: 0,
        newQty: 5,
        unit: 'bag',
        reason: 'Distributor partial delivery received',
        unitPriceAtTime: '540.00',
        createdByUid: actorUid,
        createdAt: daysAgo(1),
      },
      ...seedProds.map((p) => ({
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        productId: p.id,
        itemName: p.name,
        sku: p.sku,
        movementType: 'opening',
        quantityDelta: p.stockQty,
        previousQty: 0,
        newQty: p.stockQty,
        unit: p.unit,
        reason: 'Opening store catalog stock',
        unitPriceAtTime: p.unitPrice,
        createdByUid: actorUid,
        createdAt: daysAgo(14),
      })),
    ]);

    const saleRows = [
      {
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        receiptNumber: 'VD-2026-0105',
        type: 'sale',
        customerId: custIds.sunita,
        customerName: 'Sunita Devi',
        description: 'Atta 10kg, Mustard Oil & Dal',
        totalAmount: '2150.00',
        paidAmount: '1500.00',
        udhaarAmount: '650.00',
        paymentMode: 'upi',
        status: 'partial',
        rawCommand: 'Sunita Devi ko 2150 ka rashan diya, 1500 UPI se mila, baaki udhaar',
        createdAt: hoursAgo(2),
      },
      {
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        receiptNumber: 'VD-2026-0104',
        type: 'sale',
        customerId: custIds.rajesh,
        customerName: 'Rajesh Traders',
        description: 'Wholesale Tea & Sugar Cartons',
        totalAmount: '4800.00',
        paidAmount: '4800.00',
        udhaarAmount: '0.00',
        paymentMode: 'bank',
        status: 'paid',
        rawCommand: 'Rajesh Traders ko 4800 ka samaan diya, poora bank transfer mila',
        createdAt: hoursAgo(4),
      },
      {
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        receiptNumber: 'VD-2026-0103',
        type: 'sale',
        customerId: custIds.mohan,
        customerName: 'Mohan Kumar',
        description: 'Basmati Rice & Spices',
        totalAmount: '950.00',
        paidAmount: '500.00',
        udhaarAmount: '450.00',
        paymentMode: 'cash',
        status: 'partial',
        rawCommand: 'Mohan ko 950 ka chawal aur masala diya, 500 cash mila, baaki udhaar',
        createdAt: daysAgo(1),
      },
      {
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        receiptNumber: 'VD-2026-0102',
        type: 'sale',
        customerId: custIds.vikram,
        customerName: 'Vikram Patel',
        description: 'Dairy, Biscuits & Household Supplies',
        totalAmount: '1920.00',
        paidAmount: '1100.00',
        udhaarAmount: '820.00',
        paymentMode: 'cash',
        status: 'partial',
        rawCommand: 'Vikram Patel ko 1920 ka samaan diya, 1100 cash mila, 820 udhaar',
        createdAt: daysAgo(2),
      },
      {
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        receiptNumber: 'VD-2026-0101',
        type: 'sale',
        customerId: custIds.mohan,
        customerName: 'Mohan Kumar',
        description: 'Monthly Kirana Essentials',
        totalAmount: '500.00',
        paidAmount: '500.00',
        udhaarAmount: '0.00',
        paymentMode: 'cash',
        status: 'paid',
        rawCommand: 'Mohan ko 500 ka kirana samaan diya, 500 cash mila',
        createdAt: daysAgo(5),
      },
    ];

    await tx.insert(sales).values(
      saleRows.map((s) => ({
        ...s,
        businessId: bizId,
        isDemoRecord: true,
        createdByUid: actorUid,
      }))
    );

    await tx.insert(payments).values(
      saleRows.map((s) => ({
        id: `pay_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        saleId: s.id,
        customerId: s.customerId,
        amount: s.paidAmount,
        paymentMode: s.paymentMode,
        kind: 'upfront',
        referenceNote: `Demo upfront payment for ${s.receiptNumber}`,
        createdByUid: actorUid,
        createdAt: s.createdAt,
      }))
    );

    await tx.insert(ledgerEntries).values([
      {
        id: `led_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        customerId: custIds.sunita,
        saleId: saleRows[0].id,
        entryType: 'debit_sale',
        amountDelta: '650.00',
        balanceAfter: '650.00',
        description: `${saleRows[0].receiptNumber} · ${saleRows[0].description}`,
        createdByUid: actorUid,
        createdAt: saleRows[0].createdAt,
      },
      {
        id: `led_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        customerId: custIds.mohan,
        saleId: saleRows[2].id,
        entryType: 'debit_sale',
        amountDelta: '450.00',
        balanceAfter: '450.00',
        description: `${saleRows[2].receiptNumber} · ${saleRows[2].description}`,
        createdByUid: actorUid,
        createdAt: saleRows[2].createdAt,
      },
      {
        id: `led_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        customerId: custIds.vikram,
        saleId: saleRows[3].id,
        entryType: 'debit_sale',
        amountDelta: '820.00',
        balanceAfter: '820.00',
        description: `${saleRows[3].receiptNumber} · ${saleRows[3].description}`,
        createdByUid: actorUid,
        createdAt: saleRows[3].createdAt,
      },
    ]);

    await tx.insert(transactionAuditRecords).values([
      {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'sale',
        entityType: 'sale',
        entityId: saleRows[0].id,
        action: 'create_sale',
        title: 'Sale recorded for Sunita Devi',
        detail: 'VD-2026-0105 · ₹1,500 received via UPI, ₹650 added to Khata',
        amount: '2150.00',
        actorUid,
        createdAt: hoursAgo(2),
      },
      {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'sale',
        entityType: 'sale',
        entityId: saleRows[1].id,
        action: 'create_sale',
        title: 'Sale recorded for Rajesh Traders',
        detail: 'VD-2026-0104 · ₹4,800 settled in full via Bank Transfer',
        amount: '4800.00',
        actorUid,
        createdAt: hoursAgo(4),
      },
      {
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'sale',
        entityType: 'sale',
        entityId: saleRows[2].id,
        action: 'create_sale',
        title: 'Sale recorded for Mohan Kumar',
        detail: 'VD-2026-0103 · ₹500 cash received, ₹450 added to Khata',
        amount: '950.00',
        actorUid,
        createdAt: daysAgo(1),
      },
    ]);
  });
}

async function resolveBusinessContext(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId?: string
): Promise<BusinessContext> {
  try {
    let rows = await db
      .select({
        business: businesses,
        membership: businessMemberships,
      })
      .from(businessMemberships)
      .innerJoin(businesses, eq(businessMemberships.businessId, businesses.id))
      .where(
        and(
          eq(businessMemberships.userUid, actorUid),
          eq(businessMemberships.status, 'active')
        )
      );

    if (rows.length === 0) {
      await seedDemoBusinessForUser(actorUid, ownerDisplayName);
      rows = await db
        .select({
          business: businesses,
          membership: businessMemberships,
        })
        .from(businessMemberships)
        .innerJoin(businesses, eq(businessMemberships.businessId, businesses.id))
        .where(
          and(
            eq(businessMemberships.userUid, actorUid),
            eq(businessMemberships.status, 'active')
          )
        );
    }

    if (rows.length === 0) {
      throw new StoreError(500, 'Unable to initialize business workspace.');
    }

    let selected = rows[0];
    if (requestedBusinessId) {
      const match = rows.find((r) => r.business.id === requestedBusinessId);
      if (!match) {
        throw new StoreError(
          403,
          'You do not have permission to access this business workspace.'
        );
      }
      selected = match;
    }

    const allBusinesses: BusinessSummary[] = rows.map((r) => ({
      id: r.business.id,
      name: r.business.name,
      city: r.business.city,
      role: r.membership.role as BusinessRole,
      isDemoDataset: r.business.isDemoSeeded,
    }));

    return {
      business: selected.business,
      membership: selected.membership,
      allBusinesses,
    };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('resolveBusinessContext failed:', err);
    throw new StoreError(500, 'Unable to load business workspace.', { cause: err });
  }
}

async function loadStateForBusiness(
  ctx: BusinessContext
): Promise<VoiceDeskStateResponse> {
  const bizId = ctx.business.id;
  const [customerRows, saleRows, productRows, movementRows, expenseRows, auditRows] =
    await Promise.all([
      db.select().from(customers).where(eq(customers.businessId, bizId)),
      db
        .select()
        .from(sales)
        .where(eq(sales.businessId, bizId))
        .orderBy(desc(sales.createdAt)),
      db
        .select()
        .from(products)
        .where(and(eq(products.businessId, bizId), eq(products.isActive, true))),
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.businessId, bizId))
        .orderBy(desc(stockMovements.createdAt))
        .limit(200),
      db
        .select()
        .from(expenses)
        .where(eq(expenses.businessId, bizId))
        .orderBy(desc(expenses.incurredAt))
        .limit(200),
      db
        .select()
        .from(transactionAuditRecords)
        .where(eq(transactionAuditRecords.businessId, bizId))
        .orderBy(desc(transactionAuditRecords.createdAt))
        .limit(200),
    ]);

  const mappedCustomers = customerRows
    .map(mapCustomerRow)
    .sort(
      (a, b) =>
        b.outstandingUdhaar - a.outstandingUdhaar ||
        new Date(b.lastTransactionAt).getTime() - new Date(a.lastTransactionAt).getTime()
    );

  const mappedTransactions = saleRows.map(mapSaleRow);
  const mappedInventory = productRows
    .map(mapProductRow)
    .sort((a, b) => a.stockQty - a.lowStockThreshold - (b.stockQty - b.lowStockThreshold));
  const mappedMovements = movementRows.map(mapMovementRow);
  const mappedExpenses = expenseRows.map(mapExpenseRow);
  const mappedActivities = auditRows.map(mapAuditRow);

  const liveTransactionCount = saleRows.filter((s) => !s.isDemoRecord).length;
  const isDemoDataset = ctx.business.isDemoSeeded && liveTransactionCount === 0;

  const shop: ShopProfile = {
    name: ctx.business.name,
    ownerName: ctx.business.ownerName,
    city: ctx.business.city,
    phone: ctx.business.phone,
    gstin: ctx.business.gstin,
    receiptNote: ctx.business.receiptNote,
    voiceLang: ctx.business.voiceLang === 'hi-IN' ? 'hi-IN' : 'en-IN',
  };

  return {
    businessId: bizId,
    userRole: ctx.membership.role as BusinessRole,
    businesses: ctx.allBusinesses,
    shop,
    metrics: computeMetricsFromRows(mappedTransactions, mappedCustomers, mappedInventory),
    customers: mappedCustomers,
    transactions: mappedTransactions,
    inventory: mappedInventory,
    stockMovements: mappedMovements,
    expenses: mappedExpenses,
    activities: mappedActivities,
    isDemoDataset,
    liveTransactionCount,
  };
}

export async function getVoiceDeskStateForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId?: string
): Promise<VoiceDeskStateResponse> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    return await loadStateForBusiness(ctx);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('getVoiceDeskStateForUser failed:', err);
    throw new StoreError(500, 'Unable to load store ledger data.', { cause: err });
  }
}

export async function createBusinessForUser(
  actorUid: string,
  ownerDisplayName: string,
  input: { name: string; city?: string; phone?: string; gstin?: string }
): Promise<VoiceDeskStateResponse> {
  const cleanName = input.name.trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2) {
    throw new StoreError(400, 'Business name must be at least 2 characters.');
  }

  try {
    const bizId = `biz_${crypto.randomUUID().slice(0, 12)}`;
    await db.transaction(async (tx) => {
      await tx.insert(businesses).values({
        id: bizId,
        name: cleanName.slice(0, 90),
        ownerName: ownerDisplayName || 'Store Owner',
        city: (input.city || '').trim().slice(0, 60),
        phone: (input.phone || '').trim().slice(0, 24),
        gstin: (input.gstin || '').trim().toUpperCase().slice(0, 20),
        receiptNote: 'Thank you for your business.',
        voiceLang: 'en-IN',
        nextReceiptSeq: 101,
        isDemoSeeded: false,
        createdByUid: actorUid,
      });

      await tx.insert(businessMemberships).values({
        id: `mem_${crypto.randomUUID().slice(0, 12)}`,
        businessId: bizId,
        userUid: actorUid,
        role: 'owner',
        status: 'active',
      });

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'settings',
        entityType: 'business',
        entityId: bizId,
        action: 'create_business',
        title: `Created live store workspace: ${cleanName}`,
        detail: 'Initialized clean production ledger without demo records',
        amount: null,
        actorUid,
      });
    });

    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    return await loadStateForBusiness(ctx);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('createBusinessForUser failed:', err);
    throw new StoreError(500, 'Unable to create business workspace.', { cause: err });
  }
}

export async function recordTransactionForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  input: CreateTransactionInput
): Promise<CreateTransactionResult> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 80)
        : undefined;

    const txType: 'sale' | 'settlement' =
      input.type === 'settlement' ? 'settlement' : 'sale';
    const cleanName = input.customerName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 1) {
      throw new StoreError(400, 'Customer name is required.');
    }
    const cleanDescription =
      (input.description || '').trim().replace(/\s+/g, ' ') ||
      (txType === 'settlement' ? 'Khata Udhaar Settlement' : 'General Retail Goods');

    const reqHash = hashPayload({
      txType,
      customerId: input.customerId ?? null,
      customerName: cleanName.toLowerCase(),
      totalAmount: roundCurrency(input.totalAmount),
      paidAmount: roundCurrency(input.paidAmount),
      paymentMode: input.paymentMode,
      description: cleanDescription,
    });

    const txOutcome = await db.transaction(async (tx) => {
      if (cleanIdempotencyKey) {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${`${bizId}:${cleanIdempotencyKey}`}))`
        );
        const existingIdem = await tx
          .select()
          .from(idempotencyRecords)
          .where(
            and(
              eq(idempotencyRecords.businessId, bizId),
              eq(idempotencyRecords.idempotencyKey, cleanIdempotencyKey),
              eq(idempotencyRecords.operation, 'record_transaction')
            )
          )
          .limit(1);

        if (existingIdem.length > 0) {
          const rec = existingIdem[0];
          if (rec.requestHash !== reqHash) {
            throw new StoreError(
              409,
              'Duplicate request key reused with different transaction details.'
            );
          }
          const savedPayload = rec.responsePayload as {
            transactionId: string;
            customerId: string;
            previousUdhaar: number;
          };
          const [existingSale] = await tx
            .select()
            .from(sales)
            .where(and(eq(sales.id, savedPayload.transactionId), eq(sales.businessId, bizId)))
            .limit(1);
          const [existingCustomer] = await tx
            .select()
            .from(customers)
            .where(and(eq(customers.id, savedPayload.customerId), eq(customers.businessId, bizId)))
            .limit(1);
          if (existingSale && existingCustomer) {
            return {
              transaction: mapSaleRow(existingSale),
              customer: mapCustomerRow(existingCustomer),
              previousUdhaar: savedPayload.previousUdhaar,
              duplicatePrevented: true,
            };
          }
        }
      }

      // Locate customer within this business only
      let customerRow: typeof customers.$inferSelect | undefined;
      if (input.customerId) {
        const found = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, input.customerId), eq(customers.businessId, bizId)))
          .limit(1);
        customerRow = found[0];
      }
      if (!customerRow) {
        const allCusts = await tx
          .select()
          .from(customers)
          .where(eq(customers.businessId, bizId));
        const normalized = cleanName.toLowerCase();
        customerRow = allCusts.find((c) => c.name.trim().toLowerCase() === normalized);
      }

      const now = new Date();
      let previousUdhaar = customerRow ? toNumber(customerRow.outstandingUdhaar) : 0;

      // Atomic receipt sequence allocation on business row
      const [updatedBiz] = await tx
        .update(businesses)
        .set({
          nextReceiptSeq: sql`${businesses.nextReceiptSeq} + 1`,
          isDemoSeeded: false,
          updatedAt: now,
        })
        .where(eq(businesses.id, bizId))
        .returning({ nextReceiptSeq: businesses.nextReceiptSeq });

      const seqNumber = (updatedBiz?.nextReceiptSeq ?? 107) - 1;
      const receiptNumber = `VD-${now.getFullYear()}-${String(seqNumber).padStart(4, '0')}`;

      if (txType === 'settlement') {
        if (!customerRow) {
          throw new StoreError(
            400,
            'Cannot record a khata settlement for an unknown customer.'
          );
        }
        const paidAmount = roundCurrency(input.paidAmount);
        if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
          throw new StoreError(400, 'Settlement payment must be greater than ₹0.');
        }
        if (paidAmount > previousUdhaar) {
          throw new StoreError(
            400,
            `Payment (₹${paidAmount}) exceeds ${customerRow.name}'s outstanding udhaar (₹${previousUdhaar}).`
          );
        }

        const paymentMode: PaymentMode =
          input.paymentMode === 'credit' ? 'cash' : input.paymentMode;
        const newTotalPaid = roundCurrency(toNumber(customerRow.totalPaid) + paidAmount);
        const newUdhaar = roundCurrency(previousUdhaar - paidAmount);

        const [updatedCustomer] = await tx
          .update(customers)
          .set({
            totalPaid: newTotalPaid.toFixed(2),
            outstandingUdhaar: newUdhaar.toFixed(2),
            transactionCount: customerRow.transactionCount + 1,
            lastTransactionAt: now,
          })
          .where(and(eq(customers.id, customerRow.id), eq(customers.businessId, bizId)))
          .returning();

        const saleId = `tx_${crypto.randomUUID().slice(0, 8)}`;
        const [insertedSale] = await tx
          .insert(sales)
          .values({
            id: saleId,
            businessId: bizId,
            receiptNumber,
            type: 'settlement',
            customerId: customerRow.id,
            customerName: customerRow.name,
            description: cleanDescription,
            totalAmount: paidAmount.toFixed(2),
            paidAmount: paidAmount.toFixed(2),
            udhaarAmount: '0.00',
            paymentMode,
            status: 'settled',
            rawCommand: (input.rawCommand || '').trim().slice(0, 600),
            idempotencyKey: cleanIdempotencyKey ?? null,
            isDemoRecord: false,
            createdByUid: actorUid,
            createdAt: now,
          })
          .returning();

        const paymentId = `pay_${crypto.randomUUID().slice(0, 8)}`;
        await tx.insert(payments).values({
          id: paymentId,
          businessId: bizId,
          saleId,
          customerId: customerRow.id,
          amount: paidAmount.toFixed(2),
          paymentMode,
          kind: 'settlement',
          referenceNote: `${receiptNumber} · ${cleanDescription}`,
          createdByUid: actorUid,
          createdAt: now,
        });

        await tx.insert(ledgerEntries).values({
          id: `led_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          customerId: customerRow.id,
          saleId,
          paymentId,
          entryType: 'credit_payment',
          amountDelta: (-paidAmount).toFixed(2),
          balanceAfter: newUdhaar.toFixed(2),
          description: `${receiptNumber} · Khata payment via ${paymentMode.toUpperCase()}`,
          createdByUid: actorUid,
          createdAt: now,
        });

        await tx.insert(transactionAuditRecords).values({
          id: `aud_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          category: 'settlement',
          entityType: 'sale',
          entityId: saleId,
          action: 'record_settlement',
          title: `Khata payment received from ${customerRow.name}`,
          detail: `${receiptNumber} · ₹${paidAmount} received via ${paymentMode.toUpperCase()}, remaining due ₹${newUdhaar}`,
          amount: paidAmount.toFixed(2),
          actorUid,
          beforeSnapshot: { outstandingUdhaar: previousUdhaar },
          afterSnapshot: { outstandingUdhaar: newUdhaar, receiptNumber },
          createdAt: now,
        });

        if (cleanIdempotencyKey) {
          await tx.insert(idempotencyRecords).values({
            id: `idem_${crypto.randomUUID().slice(0, 8)}`,
            businessId: bizId,
            idempotencyKey: cleanIdempotencyKey,
            operation: 'record_transaction',
            requestHash: reqHash,
            statusCode: 201,
            responsePayload: {
              transactionId: saleId,
              customerId: customerRow.id,
              previousUdhaar,
            },
            createdByUid: actorUid,
            createdAt: now,
          });
        }

        return {
          transaction: mapSaleRow(insertedSale),
          customer: mapCustomerRow(updatedCustomer),
          previousUdhaar,
          duplicatePrevented: false,
        };
      }

      // Standard atomic Sale: Sale = received + credit (calculated server-side)
      const totalAmount = roundCurrency(input.totalAmount);
      const paidAmount = roundCurrency(input.paidAmount);
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        throw new StoreError(400, 'Total bill amount must be greater than ₹0.');
      }
      if (!Number.isFinite(paidAmount) || paidAmount < 0) {
        throw new StoreError(400, 'Amount paid cannot be negative.');
      }
      if (paidAmount > totalAmount) {
        throw new StoreError(400, 'Amount paid cannot exceed the total bill amount.');
      }

      const udhaarAmount = roundCurrency(totalAmount - paidAmount);
      let status: TransactionStatus = 'paid';
      if (paidAmount === 0 && udhaarAmount > 0) {
        status = 'udhaar';
      } else if (udhaarAmount > 0) {
        status = 'partial';
      }

      const paymentMode: PaymentMode =
        paidAmount === 0
          ? 'credit'
          : input.paymentMode === 'credit'
            ? 'cash'
            : input.paymentMode;

      let finalCustomerRow: typeof customers.$inferSelect;
      if (customerRow) {
        previousUdhaar = toNumber(customerRow.outstandingUdhaar);
        const newPurchased = roundCurrency(toNumber(customerRow.totalPurchased) + totalAmount);
        const newPaid = roundCurrency(toNumber(customerRow.totalPaid) + paidAmount);
        const newUdhaar = roundCurrency(previousUdhaar + udhaarAmount);
        const nextPhone =
          input.customerPhone && input.customerPhone.trim() && !customerRow.phone
            ? input.customerPhone.trim().slice(0, 24)
            : customerRow.phone;

        const [updated] = await tx
          .update(customers)
          .set({
            totalPurchased: newPurchased.toFixed(2),
            totalPaid: newPaid.toFixed(2),
            outstandingUdhaar: newUdhaar.toFixed(2),
            transactionCount: customerRow.transactionCount + 1,
            phone: nextPhone,
            lastTransactionAt: now,
          })
          .where(and(eq(customers.id, customerRow.id), eq(customers.businessId, bizId)))
          .returning();
        finalCustomerRow = updated;
      } else {
        const [insertedCustomer] = await tx
          .insert(customers)
          .values({
            id: `cust_${crypto.randomUUID().slice(0, 8)}`,
            businessId: bizId,
            name: cleanName.slice(0, 80),
            phone: (input.customerPhone || '').trim().slice(0, 24),
            totalPurchased: totalAmount.toFixed(2),
            totalPaid: paidAmount.toFixed(2),
            outstandingUdhaar: udhaarAmount.toFixed(2),
            transactionCount: 1,
            isDemoRecord: false,
            lastTransactionAt: now,
            createdAt: now,
          })
          .returning();
        finalCustomerRow = insertedCustomer;
      }

      const newBalanceAfter = toNumber(finalCustomerRow.outstandingUdhaar);
      const saleId = `tx_${crypto.randomUUID().slice(0, 8)}`;

      const [insertedSale] = await tx
        .insert(sales)
        .values({
          id: saleId,
          businessId: bizId,
          receiptNumber,
          type: 'sale',
          customerId: finalCustomerRow.id,
          customerName: finalCustomerRow.name,
          description: cleanDescription.slice(0, 140),
          totalAmount: totalAmount.toFixed(2),
          paidAmount: paidAmount.toFixed(2),
          udhaarAmount: udhaarAmount.toFixed(2),
          paymentMode,
          status,
          rawCommand: (input.rawCommand || '').trim().slice(0, 600),
          idempotencyKey: cleanIdempotencyKey ?? null,
          isDemoRecord: false,
          createdByUid: actorUid,
          createdAt: now,
        })
        .returning();

      await tx.insert(saleItems).values({
        id: `sitem_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        saleId,
        productId: null,
        productName: cleanDescription.slice(0, 140),
        sku: '',
        quantity: '1.000',
        unitPrice: totalAmount.toFixed(2),
        lineTotal: totalAmount.toFixed(2),
        createdAt: now,
      });

      let paymentId: string | null = null;
      if (paidAmount > 0) {
        paymentId = `pay_${crypto.randomUUID().slice(0, 8)}`;
        await tx.insert(payments).values({
          id: paymentId,
          businessId: bizId,
          saleId,
          customerId: finalCustomerRow.id,
          amount: paidAmount.toFixed(2),
          paymentMode,
          kind: 'upfront',
          referenceNote: `${receiptNumber} · ${cleanDescription}`,
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      if (udhaarAmount > 0) {
        await tx.insert(ledgerEntries).values({
          id: `led_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          customerId: finalCustomerRow.id,
          saleId,
          paymentId,
          entryType: 'debit_sale',
          amountDelta: udhaarAmount.toFixed(2),
          balanceAfter: newBalanceAfter.toFixed(2),
          description: `${receiptNumber} · ${cleanDescription}`,
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'sale',
        entityType: 'sale',
        entityId: saleId,
        action: 'record_sale',
        title: `Sale recorded for ${finalCustomerRow.name}`,
        detail: `${receiptNumber} · Bill ₹${totalAmount}, Paid ₹${paidAmount} (${paymentMode.toUpperCase()}), Udhaar ₹${udhaarAmount}`,
        amount: totalAmount.toFixed(2),
        actorUid,
        beforeSnapshot: { outstandingUdhaar: previousUdhaar },
        afterSnapshot: {
          outstandingUdhaar: newBalanceAfter,
          receiptNumber,
          totalAmount,
          paidAmount,
          udhaarAmount,
        },
        createdAt: now,
      });

      if (cleanIdempotencyKey) {
        await tx.insert(idempotencyRecords).values({
          id: `idem_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          idempotencyKey: cleanIdempotencyKey,
          operation: 'record_transaction',
          requestHash: reqHash,
          statusCode: 201,
          responsePayload: {
            transactionId: saleId,
            customerId: finalCustomerRow.id,
            previousUdhaar,
          },
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      return {
        transaction: mapSaleRow(insertedSale),
        customer: mapCustomerRow(finalCustomerRow),
        previousUdhaar,
        duplicatePrevented: false,
      };
    });

    const refreshedCtx = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    const fullState = await loadStateForBusiness(refreshedCtx);

    return {
      transaction: txOutcome.transaction,
      customer: txOutcome.customer,
      previousUdhaar: txOutcome.previousUdhaar,
      metrics: fullState.metrics,
      customers: fullState.customers,
      transactions: fullState.transactions,
      activities: fullState.activities,
      isDemoDataset: fullState.isDemoDataset,
      liveTransactionCount: fullState.liveTransactionCount,
      duplicatePrevented: txOutcome.duplicatePrevented,
    };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('recordTransactionForUser failed:', err);
    throw new StoreError(500, 'Unable to save transaction safely.', { cause: err });
  }
}

export async function reverseTransactionForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  transactionId: string,
  reason?: string
): Promise<ReverseTransactionResult> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager']);
    const bizId = ctx.business.id;

    const cleanReason =
      (reason || '').trim().slice(0, 140) ||
      'Reversed by store manager after confirmation';

    const result = await db.transaction(async (tx) => {
      const [orig] = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, transactionId), eq(sales.businessId, bizId)))
        .limit(1);

      if (!orig) {
        throw new StoreError(404, 'Transaction not found.');
      }
      if (orig.type === 'reversal') {
        throw new StoreError(409, 'Reversal contra-entries cannot be reversed again.');
      }
      if (orig.status === 'reversed' || orig.reversalTransactionId) {
        throw new StoreError(409, 'This transaction has already been reversed.');
      }

      const [cust] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, orig.customerId), eq(customers.businessId, bizId)))
        .limit(1);
      if (!cust) {
        throw new StoreError(404, 'Associated customer account not found.');
      }

      const now = new Date();
      const origTotal = toNumber(orig.totalAmount);
      const origPaid = toNumber(orig.paidAmount);
      const origUdhaar = toNumber(orig.udhaarAmount);

      const prevUdhaar = toNumber(cust.outstandingUdhaar);
      let nextPurchased = toNumber(cust.totalPurchased);
      let nextPaid = toNumber(cust.totalPaid);
      let nextUdhaar = prevUdhaar;

      if (orig.type === 'settlement') {
        nextPaid = roundCurrency(Math.max(0, nextPaid - origPaid));
        nextUdhaar = roundCurrency(nextUdhaar + origPaid);
      } else {
        nextPurchased = roundCurrency(Math.max(0, nextPurchased - origTotal));
        nextPaid = roundCurrency(Math.max(0, nextPaid - origPaid));
        nextUdhaar = roundCurrency(Math.max(0, nextUdhaar - origUdhaar));
      }

      const [updatedCustomer] = await tx
        .update(customers)
        .set({
          totalPurchased: nextPurchased.toFixed(2),
          totalPaid: nextPaid.toFixed(2),
          outstandingUdhaar: nextUdhaar.toFixed(2),
          lastTransactionAt: now,
        })
        .where(and(eq(customers.id, cust.id), eq(customers.businessId, bizId)))
        .returning();

      const revId = `tx_${crypto.randomUUID().slice(0, 8)}`;
      const revReceipt = `REV-${orig.receiptNumber}`;
      const revTotal = orig.type === 'settlement' ? 0 : roundCurrency(-origTotal);
      const revPaid = roundCurrency(-origPaid);
      const revUdhaar = orig.type === 'settlement' ? 0 : roundCurrency(-origUdhaar);

      const [insertedReversal] = await tx
        .insert(sales)
        .values({
          id: revId,
          businessId: bizId,
          receiptNumber: revReceipt,
          type: 'reversal',
          customerId: cust.id,
          customerName: cust.name,
          description: `Reversal of ${orig.receiptNumber}: ${orig.description}`,
          totalAmount: revTotal.toFixed(2),
          paidAmount: revPaid.toFixed(2),
          udhaarAmount: revUdhaar.toFixed(2),
          paymentMode: orig.paymentMode,
          status: 'reversed',
          rawCommand: orig.rawCommand,
          reversesTransactionId: orig.id,
          reversalReason: cleanReason,
          isDemoRecord: false,
          createdByUid: actorUid,
          createdAt: now,
        })
        .returning();

      const [updatedOrig] = await tx
        .update(sales)
        .set({
          status: 'reversed',
          reversedAt: now,
          reversalTransactionId: revId,
          reversalReason: cleanReason,
        })
        .where(and(eq(sales.id, orig.id), eq(sales.businessId, bizId)))
        .returning();

      if (origPaid > 0) {
        await tx.insert(payments).values({
          id: `pay_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          saleId: revId,
          customerId: cust.id,
          amount: revPaid.toFixed(2),
          paymentMode: orig.paymentMode,
          kind: 'reversal',
          referenceNote: `${revReceipt} · ${cleanReason}`,
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      const udhaarDelta = roundCurrency(nextUdhaar - prevUdhaar);
      if (udhaarDelta !== 0) {
        await tx.insert(ledgerEntries).values({
          id: `led_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          customerId: cust.id,
          saleId: revId,
          entryType: 'reversal_adjustment',
          amountDelta: udhaarDelta.toFixed(2),
          balanceAfter: nextUdhaar.toFixed(2),
          description: `${revReceipt} · ${cleanReason}`,
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: orig.type === 'settlement' ? 'settlement' : 'sale',
        entityType: 'sale',
        entityId: orig.id,
        action: 'reverse_transaction',
        title: `Reversed ${orig.receiptNumber} (${cust.name})`,
        detail: `${revReceipt} · Safe contra-entry created · ${cleanReason}`,
        amount: (orig.type === 'settlement' ? -origPaid : -origTotal).toFixed(2),
        actorUid,
        beforeSnapshot: { status: orig.status, outstandingUdhaar: prevUdhaar },
        afterSnapshot: {
          status: 'reversed',
          reversalReceipt: revReceipt,
          outstandingUdhaar: nextUdhaar,
        },
        createdAt: now,
      });

      return {
        originalTransaction: mapSaleRow(updatedOrig),
        reversalTransaction: mapSaleRow(insertedReversal),
        customer: mapCustomerRow(updatedCustomer),
      };
    });

    const refreshedCtx = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    const fullState = await loadStateForBusiness(refreshedCtx);

    return {
      ...result,
      metrics: fullState.metrics,
      customers: fullState.customers,
      transactions: fullState.transactions,
      activities: fullState.activities,
      isDemoDataset: fullState.isDemoDataset,
      liveTransactionCount: fullState.liveTransactionCount,
    };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('reverseTransactionForUser failed:', err);
    throw new StoreError(500, 'Unable to reverse transaction safely.', { cause: err });
  }
}

export async function createCustomerForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  input: { name: string; phone?: string }
): Promise<{ customer: Customer; state: VoiceDeskStateResponse }> {
  const cleanName = input.name.trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2) {
    throw new StoreError(400, 'Customer name must be at least 2 characters.');
  }

  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    const inserted = await db.transaction(async (tx) => {
      const existingList = await tx
        .select()
        .from(customers)
        .where(eq(customers.businessId, bizId));
      const dup = existingList.find(
        (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (dup) {
        throw new StoreError(
          409,
          `A customer named "${dup.name}" already exists. Select their existing account instead.`
        );
      }

      const now = new Date();
      const [created] = await tx
        .insert(customers)
        .values({
          id: `cust_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          name: cleanName.slice(0, 80),
          phone: (input.phone || '').trim().slice(0, 24),
          totalPurchased: '0.00',
          totalPaid: '0.00',
          outstandingUdhaar: '0.00',
          transactionCount: 0,
          isDemoRecord: false,
          lastTransactionAt: now,
          createdAt: now,
        })
        .returning();

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'settings',
        entityType: 'customer',
        entityId: created.id,
        action: 'create_customer',
        title: `Created customer profile: ${created.name}`,
        detail: created.phone ? `Phone ${created.phone}` : 'Digital khata account opened',
        amount: null,
        actorUid,
        createdAt: now,
      });

      return mapCustomerRow(created);
    });

    const state = await loadStateForBusiness(ctx);
    return { customer: inserted, state };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('createCustomerForUser failed:', err);
    throw new StoreError(500, 'Unable to create customer profile.', { cause: err });
  }
}

export async function updateCustomerProfileForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  customerId: string,
  patch: { phone?: string }
): Promise<{ customer: Customer; state: VoiceDeskStateResponse }> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.businessId, bizId)))
        .limit(1);
      if (!existing) {
        throw new StoreError(404, 'Customer account not found.');
      }

      const nextPhone =
        typeof patch.phone === 'string' ? patch.phone.trim().slice(0, 24) : existing.phone;

      const [row] = await tx
        .update(customers)
        .set({ phone: nextPhone })
        .where(and(eq(customers.id, customerId), eq(customers.businessId, bizId)))
        .returning();

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'settings',
        entityType: 'customer',
        entityId: customerId,
        action: 'update_customer',
        title: `Updated profile for ${row.name}`,
        detail: nextPhone ? `Phone updated to ${nextPhone}` : 'Phone cleared',
        amount: null,
        actorUid,
        beforeSnapshot: { phone: existing.phone },
        afterSnapshot: { phone: nextPhone },
      });

      return mapCustomerRow(row);
    });

    const state = await loadStateForBusiness(ctx);
    return { customer: updated, state };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('updateCustomerProfileForUser failed:', err);
    throw new StoreError(500, 'Unable to update customer profile.', { cause: err });
  }
}

export async function addInventoryItemForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  input: {
    name: string;
    sku?: string;
    category: string;
    unit: string;
    unitPrice: number;
    stockQty: number;
    lowStockThreshold: number;
  }
): Promise<VoiceDeskStateResponse> {
  const cleanName = input.name.trim().replace(/\s+/g, ' ');
  if (cleanName.length < 2) {
    throw new StoreError(400, 'Product name must be at least 2 characters.');
  }
  const unitPrice = roundCurrency(input.unitPrice);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new StoreError(400, 'Unit price must be greater than ₹0.');
  }
  const openingQty = Math.max(0, Math.round(input.stockQty));

  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    await db.transaction(async (tx) => {
      const existingProducts = await tx
        .select()
        .from(products)
        .where(eq(products.businessId, bizId));

      const dupName = existingProducts.find(
        (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (dupName) {
        throw new StoreError(
          409,
          `Product "${dupName.name}" already exists in inventory.`
        );
      }

      let sku =
        (input.sku || '').trim().toUpperCase() ||
        `SKU-${String(existingProducts.length + 101).padStart(3, '0')}`;

      if ((input.sku || '').trim()) {
        const dupSku = existingProducts.find((p) => p.sku.trim().toUpperCase() === sku);
        if (dupSku) {
          throw new StoreError(
            409,
            `SKU "${sku}" is already assigned to ${dupSku.name}.`
          );
        }
      } else {
        let seq = existingProducts.length + 101;
        while (existingProducts.some((p) => p.sku.trim().toUpperCase() === sku)) {
          seq += 1;
          sku = `SKU-${String(seq).padStart(3, '0')}`;
        }
      }

      const now = new Date();
      const prodId = `inv_${crypto.randomUUID().slice(0, 8)}`;
      const unitLabel = input.unit.trim().slice(0, 16) || 'unit';

      await tx.insert(products).values({
        id: prodId,
        businessId: bizId,
        sku,
        name: cleanName.slice(0, 80),
        category: input.category.trim().slice(0, 40) || 'General',
        unit: unitLabel,
        unitPrice: unitPrice.toFixed(2),
        stockQty: openingQty,
        lowStockThreshold: Math.max(0, Math.round(input.lowStockThreshold)),
        isActive: true,
        updatedAt: now,
        createdAt: now,
      });

      await tx.insert(stockMovements).values({
        id: `mov_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        productId: prodId,
        itemName: cleanName.slice(0, 80),
        sku,
        movementType: 'opening',
        quantityDelta: openingQty,
        previousQty: 0,
        newQty: openingQty,
        unit: unitLabel,
        reason: 'Added product with opening stock',
        unitPriceAtTime: unitPrice.toFixed(2),
        createdByUid: actorUid,
        createdAt: now,
      });

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'inventory',
        entityType: 'product',
        entityId: prodId,
        action: 'create_product',
        title: `Added stock item: ${cleanName}`,
        detail: `${sku} · ${openingQty} ${unitLabel} @ ₹${unitPrice}/${unitLabel}`,
        amount: roundCurrency(unitPrice * openingQty).toFixed(2),
        actorUid,
        createdAt: now,
      });
    });

    return await loadStateForBusiness(ctx);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('addInventoryItemForUser failed:', err);
    throw new StoreError(500, 'Unable to add inventory item.', { cause: err });
  }
}

export async function updateInventoryItemForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  id: string,
  patch: {
    name?: string;
    sku?: string;
    category?: string;
    unit?: string;
    stockQty?: number;
    stockDelta?: number;
    movementType?: StockMovementType;
    reason?: string;
    unitPrice?: number;
    lowStockThreshold?: number;
  }
): Promise<VoiceDeskStateResponse> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    await db.transaction(async (tx) => {
      const bizProducts = await tx
        .select()
        .from(products)
        .where(eq(products.businessId, bizId));
      const item = bizProducts.find((p) => p.id === id);
      if (!item) {
        throw new StoreError(404, 'Inventory item not found.');
      }

      const now = new Date();
      const prevQty = item.stockQty;
      const prevPrice = toNumber(item.unitPrice);
      let nextName = item.name;
      let nextSku = item.sku;
      let nextCategory = item.category;
      let nextUnit = item.unit;
      let nextPrice = prevPrice;
      let nextThreshold = item.lowStockThreshold;

      if (typeof patch.name === 'string') {
        const cleanName = patch.name.trim().replace(/\s+/g, ' ');
        if (cleanName.length < 2) {
          throw new StoreError(400, 'Product name must be at least 2 characters.');
        }
        const dup = bizProducts.find(
          (p) => p.id !== id && p.name.trim().toLowerCase() === cleanName.toLowerCase()
        );
        if (dup) {
          throw new StoreError(409, `Another product named "${dup.name}" already exists.`);
        }
        nextName = cleanName.slice(0, 80);
      }

      if (typeof patch.sku === 'string') {
        const cleanSku = patch.sku.trim().toUpperCase().slice(0, 24);
        if (cleanSku.length < 2) {
          throw new StoreError(400, 'SKU must be at least 2 characters.');
        }
        const dupSku = bizProducts.find(
          (p) => p.id !== id && p.sku.trim().toUpperCase() === cleanSku
        );
        if (dupSku) {
          throw new StoreError(409, `SKU "${cleanSku}" is already assigned to ${dupSku.name}.`);
        }
        nextSku = cleanSku;
      }

      if (typeof patch.category === 'string') {
        nextCategory = patch.category.trim().slice(0, 40) || 'General';
      }
      if (typeof patch.unit === 'string') {
        nextUnit = patch.unit.trim().slice(0, 16) || 'unit';
      }
      if (typeof patch.unitPrice === 'number') {
        if (!Number.isFinite(patch.unitPrice) || patch.unitPrice <= 0) {
          throw new StoreError(400, 'Unit price must be greater than ₹0.');
        }
        nextPrice = roundCurrency(patch.unitPrice);
      }
      if (typeof patch.lowStockThreshold === 'number') {
        if (!Number.isFinite(patch.lowStockThreshold) || patch.lowStockThreshold < 0) {
          throw new StoreError(400, 'Low-stock threshold cannot be negative.');
        }
        nextThreshold = Math.round(patch.lowStockThreshold);
      }

      let nextQty = prevQty;
      if (typeof patch.stockDelta === 'number') {
        if (!Number.isFinite(patch.stockDelta) || !Number.isInteger(patch.stockDelta)) {
          throw new StoreError(400, 'Stock adjustment quantity must be a whole number.');
        }
        nextQty = prevQty + patch.stockDelta;
        if (nextQty < 0) {
          throw new StoreError(
            400,
            `Adjustment would result in negative stock (${prevQty} ${item.unit} available).`
          );
        }
      } else if (typeof patch.stockQty === 'number') {
        if (!Number.isFinite(patch.stockQty) || patch.stockQty < 0) {
          throw new StoreError(400, 'Stock quantity cannot be negative.');
        }
        nextQty = Math.round(patch.stockQty);
      }

      const qtyDelta = nextQty - prevQty;

      await tx
        .update(products)
        .set({
          name: nextName,
          sku: nextSku,
          category: nextCategory,
          unit: nextUnit,
          unitPrice: nextPrice.toFixed(2),
          stockQty: nextQty,
          lowStockThreshold: nextThreshold,
          updatedAt: now,
        })
        .where(and(eq(products.id, id), eq(products.businessId, bizId)));

      const cleanReason = (patch.reason || '').trim().slice(0, 140);
      const allowedTypes: StockMovementType[] = [
        'opening',
        'restock',
        'adjustment',
        'damage',
        'edit',
      ];
      const resolvedType: StockMovementType =
        patch.movementType && allowedTypes.includes(patch.movementType)
          ? patch.movementType
          : qtyDelta > 0
            ? 'restock'
            : 'adjustment';

      if (qtyDelta !== 0) {
        const defaultReason =
          resolvedType === 'restock'
            ? 'Restocked shelf inventory'
            : resolvedType === 'damage'
              ? 'Damaged / expired stock write-off'
              : 'Manual shelf stock count adjustment';

        await tx.insert(stockMovements).values({
          id: `mov_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          productId: id,
          itemName: nextName,
          sku: nextSku,
          movementType: resolvedType,
          quantityDelta: qtyDelta,
          previousQty: prevQty,
          newQty: nextQty,
          unit: nextUnit,
          reason: cleanReason || defaultReason,
          unitPriceAtTime: nextPrice.toFixed(2),
          createdByUid: actorUid,
          createdAt: now,
        });

        await tx.insert(transactionAuditRecords).values({
          id: `aud_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          category: 'inventory',
          entityType: 'product',
          entityId: id,
          action: 'adjust_stock',
          title: `${resolvedType === 'restock' ? 'Restocked' : resolvedType === 'damage' ? 'Write-off' : 'Adjusted stock'}: ${nextName}`,
          detail: `${prevQty} -> ${nextQty} ${nextUnit} (${qtyDelta > 0 ? `+${qtyDelta}` : qtyDelta}) · ${cleanReason || defaultReason}`,
          amount: roundCurrency(Math.abs(qtyDelta) * nextPrice).toFixed(2),
          actorUid,
          beforeSnapshot: { stockQty: prevQty, unitPrice: prevPrice },
          afterSnapshot: { stockQty: nextQty, unitPrice: nextPrice },
          createdAt: now,
        });
      } else if (
        nextName !== item.name ||
        nextPrice !== prevPrice ||
        nextThreshold !== item.lowStockThreshold ||
        nextSku !== item.sku ||
        nextCategory !== item.category ||
        nextUnit !== item.unit
      ) {
        await tx.insert(transactionAuditRecords).values({
          id: `aud_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          category: 'inventory',
          entityType: 'product',
          entityId: id,
          action: 'update_product',
          title: `Updated product details: ${nextName}`,
          detail: `${nextSku} · Rate ₹${nextPrice}/${nextUnit} · Alert at ${nextThreshold}`,
          amount: null,
          actorUid,
          beforeSnapshot: { name: item.name, sku: item.sku, unitPrice: prevPrice },
          afterSnapshot: { name: nextName, sku: nextSku, unitPrice: nextPrice },
          createdAt: now,
        });
      }
    });

    return await loadStateForBusiness(ctx);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('updateInventoryItemForUser failed:', err);
    throw new StoreError(500, 'Unable to update inventory item.', { cause: err });
  }
}

export async function updateShopProfileForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  patch: Partial<ShopProfile>
): Promise<VoiceDeskStateResponse> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager']);
    const bizId = ctx.business.id;

    await db.transaction(async (tx) => {
      const nextName = (patch.name ?? ctx.business.name).trim().slice(0, 90) || ctx.business.name;
      const nextOwner =
        (patch.ownerName ?? ctx.business.ownerName).trim().slice(0, 60) ||
        ctx.business.ownerName;
      const nextCity = (patch.city ?? ctx.business.city).trim().slice(0, 60);
      const nextPhone = (patch.phone ?? ctx.business.phone).trim().slice(0, 24);
      const nextGstin = (patch.gstin ?? ctx.business.gstin).trim().toUpperCase().slice(0, 20);
      const nextNote = (patch.receiptNote ?? ctx.business.receiptNote).trim().slice(0, 180);
      const nextLang =
        patch.voiceLang === undefined
          ? ctx.business.voiceLang
          : patch.voiceLang === 'hi-IN'
            ? 'hi-IN'
            : 'en-IN';

      await tx
        .update(businesses)
        .set({
          name: nextName,
          ownerName: nextOwner,
          city: nextCity,
          phone: nextPhone,
          gstin: nextGstin,
          receiptNote: nextNote,
          voiceLang: nextLang,
          updatedAt: new Date(),
        })
        .where(eq(businesses.id, bizId));

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'settings',
        entityType: 'business',
        entityId: bizId,
        action: 'update_settings',
        title: 'Updated business profile',
        detail: `${nextName} · ${nextCity}`,
        amount: null,
        actorUid,
      });
    });

    const refreshed = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    return await loadStateForBusiness(refreshed);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('updateShopProfileForUser failed:', err);
    throw new StoreError(500, 'Unable to update shop profile.', { cause: err });
  }
}

export async function clearDemoRecordsForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId?: string
): Promise<VoiceDeskStateResponse> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager']);
    const bizId = ctx.business.id;

    await db.transaction(async (tx) => {
      const demoSales = await tx
        .select({ id: sales.id })
        .from(sales)
        .where(and(eq(sales.businessId, bizId), eq(sales.isDemoRecord, true)));
      const demoSaleIds = demoSales.map((s) => s.id);

      if (demoSaleIds.length > 0) {
        await tx
          .delete(ledgerEntries)
          .where(and(eq(ledgerEntries.businessId, bizId), inArray(ledgerEntries.saleId, demoSaleIds)));
      }

      // Remove demo sales first (cascades payments/saleItems cleanly)
      await tx
        .delete(sales)
        .where(and(eq(sales.businessId, bizId), eq(sales.isDemoRecord, true)));

      // Remove demo customers who only existed for demo records and have no remaining sales
      const remainingSales = await tx
        .select({ customerId: sales.customerId })
        .from(sales)
        .where(eq(sales.businessId, bizId));
      const usedCustomerIds = new Set(remainingSales.map((s) => s.customerId));

      const demoCusts = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.businessId, bizId), eq(customers.isDemoRecord, true)));

      for (const c of demoCusts) {
        if (!usedCustomerIds.has(c.id)) {
          await tx
            .delete(customers)
            .where(and(eq(customers.id, c.id), eq(customers.businessId, bizId)));
        }
      }

      await tx
        .update(businesses)
        .set({ isDemoSeeded: false, updatedAt: new Date() })
        .where(eq(businesses.id, bizId));

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'settings',
        entityType: 'business',
        entityId: bizId,
        action: 'clear_demo_data',
        title: 'Switched to clean live store ledger',
        detail: 'Cleared demo sample sales and demo customer accounts',
        amount: null,
        actorUid,
      });
    });

    const refreshed = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    return await loadStateForBusiness(refreshed);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('clearDemoRecordsForUser failed:', err);
    throw new StoreError(500, 'Unable to clear demo records.', { cause: err });
  }
}

export async function adjustInventoryCommandForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  input: AdjustInventoryInput
): Promise<AdjustInventoryResult> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    if (!Number.isFinite(input.quantityDelta) || !Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) {
      throw new StoreError(400, 'Stock adjustment quantity must be a non-zero whole number.');
    }

    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 80)
        : undefined;

    const cleanReason =
      (input.reason || '').trim().slice(0, 140) ||
      (input.quantityDelta > 0 ? 'Voice restock confirmed' : 'Voice stock reduction confirmed');

    const reqHash = hashPayload({
      productId: input.productId,
      quantityDelta: input.quantityDelta,
      movementType: input.movementType,
      reason: cleanReason,
    });

    const outcome = await db.transaction(async (tx) => {
      if (cleanIdempotencyKey) {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${`${bizId}:inv:${cleanIdempotencyKey}`}))`
        );
        const existingIdem = await tx
          .select()
          .from(idempotencyRecords)
          .where(
            and(
              eq(idempotencyRecords.businessId, bizId),
              eq(idempotencyRecords.idempotencyKey, cleanIdempotencyKey),
              eq(idempotencyRecords.operation, 'adjust_inventory')
            )
          )
          .limit(1);

        if (existingIdem.length > 0) {
          const rec = existingIdem[0];
          if (rec.requestHash !== reqHash) {
            throw new StoreError(
              409,
              'Duplicate inventory confirmation key reused with different adjustment details.'
            );
          }
          const saved = rec.responsePayload as { productId: string; movementId: string };
          const [existingProduct] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, saved.productId), eq(products.businessId, bizId)))
            .limit(1);
          const [existingMovement] = await tx
            .select()
            .from(stockMovements)
            .where(and(eq(stockMovements.id, saved.movementId), eq(stockMovements.businessId, bizId)))
            .limit(1);
          if (existingProduct && existingMovement) {
            return {
              item: mapProductRow(existingProduct),
              movement: mapMovementRow(existingMovement),
              duplicatePrevented: true,
            };
          }
        }
      }

      const [productRow] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, input.productId), eq(products.businessId, bizId)))
        .limit(1);

      if (!productRow) {
        throw new StoreError(404, 'Inventory item not found.');
      }

      const prevQty = productRow.stockQty;
      const nextQty = prevQty + input.quantityDelta;
      if (nextQty < 0) {
        throw new StoreError(
          400,
          `Cannot remove ${Math.abs(input.quantityDelta)} ${productRow.unit}; only ${prevQty} ${productRow.unit} available in stock.`
        );
      }

      const now = new Date();
      const [updatedProduct] = await tx
        .update(products)
        .set({ stockQty: nextQty, updatedAt: now })
        .where(and(eq(products.id, productRow.id), eq(products.businessId, bizId)))
        .returning();

      const allowedTypes: StockMovementType[] = ['opening', 'restock', 'adjustment', 'damage', 'edit'];
      const movementType: StockMovementType = allowedTypes.includes(input.movementType)
        ? input.movementType
        : input.quantityDelta > 0
          ? 'restock'
          : 'adjustment';

      const movId = `mov_${crypto.randomUUID().slice(0, 8)}`;
      const [insertedMovement] = await tx
        .insert(stockMovements)
        .values({
          id: movId,
          businessId: bizId,
          productId: productRow.id,
          itemName: productRow.name,
          sku: productRow.sku,
          movementType,
          quantityDelta: input.quantityDelta,
          previousQty: prevQty,
          newQty: nextQty,
          unit: productRow.unit,
          reason: cleanReason,
          unitPriceAtTime: productRow.unitPrice,
          createdByUid: actorUid,
          createdAt: now,
        })
        .returning();

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'inventory',
        entityType: 'product',
        entityId: productRow.id,
        action: input.quantityDelta > 0 ? 'voice_stock_in' : 'voice_stock_adjustment',
        title: `${input.quantityDelta > 0 ? 'Restocked' : 'Reduced stock'}: ${productRow.name}`,
        detail: `${prevQty} -> ${nextQty} ${productRow.unit} (${input.quantityDelta > 0 ? `+${input.quantityDelta}` : input.quantityDelta}) · ${cleanReason}`,
        amount: roundCurrency(Math.abs(input.quantityDelta) * toNumber(productRow.unitPrice)).toFixed(2),
        actorUid,
        beforeSnapshot: { stockQty: prevQty },
        afterSnapshot: { stockQty: nextQty, movementId: movId },
        createdAt: now,
      });

      if (cleanIdempotencyKey) {
        await tx.insert(idempotencyRecords).values({
          id: `idem_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          idempotencyKey: cleanIdempotencyKey,
          operation: 'adjust_inventory',
          requestHash: reqHash,
          statusCode: 201,
          responsePayload: { productId: productRow.id, movementId: movId },
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      return {
        item: mapProductRow(updatedProduct),
        movement: mapMovementRow(insertedMovement),
        duplicatePrevented: false,
      };
    });

    const refreshed = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    const fullState = await loadStateForBusiness(refreshed);
    return {
      ...outcome,
      state: fullState,
    };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('adjustInventoryCommandForUser failed:', err);
    throw new StoreError(500, 'Unable to update inventory stock safely.', { cause: err });
  }
}

export async function recordExpenseForUser(
  actorUid: string,
  ownerDisplayName: string,
  requestedBusinessId: string | undefined,
  input: CreateExpenseInput
): Promise<CreateExpenseResult> {
  try {
    const ctx = await resolveBusinessContext(actorUid, ownerDisplayName, requestedBusinessId);
    assertRole(ctx.membership.role, ['owner', 'manager', 'staff']);
    const bizId = ctx.business.id;

    const amount = roundCurrency(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new StoreError(400, 'Expense amount must be greater than ₹0.');
    }

    const cleanCategory = (input.category || '').trim().slice(0, 40) || 'Miscellaneous';
    const cleanDescription =
      (input.description || '').trim().slice(0, 140) || `${cleanCategory} expense`;
    const validModes: PaymentMode[] = ['cash', 'upi', 'bank'];
    const paymentMode: PaymentMode = validModes.includes(input.paymentMode)
      ? input.paymentMode
      : 'cash';

    const incurredAtDate =
      typeof input.incurredAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input.incurredAt)
        ? new Date(
            input.incurredAt.length === 10
              ? `${input.incurredAt}T12:00:00+05:30`
              : input.incurredAt
          )
        : new Date();
    const validIncurredAt = Number.isNaN(incurredAtDate.getTime())
      ? new Date()
      : incurredAtDate;

    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 80)
        : undefined;

    const reqHash = hashPayload({
      amount,
      category: cleanCategory.toLowerCase(),
      description: cleanDescription.toLowerCase(),
      paymentMode,
      date: getIndiaDateKey(validIncurredAt),
    });

    const outcome = await db.transaction(async (tx) => {
      if (cleanIdempotencyKey) {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${`${bizId}:exp:${cleanIdempotencyKey}`}))`
        );
        const existingIdem = await tx
          .select()
          .from(idempotencyRecords)
          .where(
            and(
              eq(idempotencyRecords.businessId, bizId),
              eq(idempotencyRecords.idempotencyKey, cleanIdempotencyKey),
              eq(idempotencyRecords.operation, 'record_expense')
            )
          )
          .limit(1);

        if (existingIdem.length > 0) {
          const rec = existingIdem[0];
          if (rec.requestHash !== reqHash) {
            throw new StoreError(
              409,
              'Duplicate expense confirmation key reused with different details.'
            );
          }
          const saved = rec.responsePayload as { expenseId: string };
          const [existingExp] = await tx
            .select()
            .from(expenses)
            .where(and(eq(expenses.id, saved.expenseId), eq(expenses.businessId, bizId)))
            .limit(1);
          if (existingExp) {
            return {
              expense: mapExpenseRow(existingExp),
              duplicatePrevented: true,
            };
          }
        }
      }

      const now = new Date();
      const expId = `exp_${crypto.randomUUID().slice(0, 8)}`;
      const [insertedExpense] = await tx
        .insert(expenses)
        .values({
          id: expId,
          businessId: bizId,
          category: cleanCategory,
          description: cleanDescription,
          amount: amount.toFixed(2),
          paymentMode,
          recordedByUid: actorUid,
          incurredAt: validIncurredAt,
          createdAt: now,
        })
        .returning();

      await tx.insert(transactionAuditRecords).values({
        id: `aud_${crypto.randomUUID().slice(0, 8)}`,
        businessId: bizId,
        category: 'expense',
        entityType: 'expense',
        entityId: expId,
        action: 'record_expense',
        title: `Expense logged: ${cleanCategory}`,
        detail: `₹${amount} (${paymentMode.toUpperCase()}) · ${cleanDescription}`,
        amount: amount.toFixed(2),
        actorUid,
        afterSnapshot: {
          expenseId: expId,
          category: cleanCategory,
          amount,
          paymentMode,
          date: getIndiaDateKey(validIncurredAt),
        },
        createdAt: now,
      });

      if (cleanIdempotencyKey) {
        await tx.insert(idempotencyRecords).values({
          id: `idem_${crypto.randomUUID().slice(0, 8)}`,
          businessId: bizId,
          idempotencyKey: cleanIdempotencyKey,
          operation: 'record_expense',
          requestHash: reqHash,
          statusCode: 201,
          responsePayload: { expenseId: expId },
          createdByUid: actorUid,
          createdAt: now,
        });
      }

      return {
        expense: mapExpenseRow(insertedExpense),
        duplicatePrevented: false,
      };
    });

    const refreshed = await resolveBusinessContext(actorUid, ownerDisplayName, bizId);
    const fullState = await loadStateForBusiness(refreshed);
    return {
      ...outcome,
      state: fullState,
    };
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error('recordExpenseForUser failed:', err);
    throw new StoreError(500, 'Unable to record shop expense safely.', { cause: err });
  }
}
