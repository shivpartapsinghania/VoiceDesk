import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ActivityCategory,
  ActivityEvent,
  CreateTransactionInput,
  CreateTransactionResult,
  Customer,
  DashboardMetrics,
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

interface PersistedStore {
  shop: ShopProfile;
  nextReceiptSeq: number;
  customers: Customer[];
  transactions: Transaction[];
  inventory: InventoryItem[];
  stockMovements: StockMovement[];
  activities: ActivityEvent[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'voicedesk.json');

let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite<T>(task: () => T): Promise<T> {
  const next = writeQueue.then(() => task());
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function roundCurrency(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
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

function buildSeedInventory(): InventoryItem[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'inv_atta',
      sku: 'GRN-101',
      name: 'Sharbati Atta 10kg',
      category: 'Grains & Flour',
      unit: 'bag',
      unitPrice: 440,
      stockQty: 18,
      lowStockThreshold: 6,
      updatedAt: nowIso,
    },
    {
      id: 'inv_oil',
      sku: 'OIL-204',
      name: 'Kachi Ghani Mustard Oil 1L',
      category: 'Edible Oils',
      unit: 'bottle',
      unitPrice: 175,
      stockQty: 4,
      lowStockThreshold: 8,
      updatedAt: nowIso,
    },
    {
      id: 'inv_dal',
      sku: 'PLS-302',
      name: 'Unpolished Toor Dal 1kg',
      category: 'Pulses',
      unit: 'pack',
      unitPrice: 155,
      stockQty: 26,
      lowStockThreshold: 10,
      updatedAt: nowIso,
    },
    {
      id: 'inv_rice',
      sku: 'GRN-108',
      name: 'Basmati Rice Classic 5kg',
      category: 'Grains & Flour',
      unit: 'bag',
      unitPrice: 540,
      stockQty: 5,
      lowStockThreshold: 6,
      updatedAt: nowIso,
    },
    {
      id: 'inv_tea',
      sku: 'BEV-410',
      name: 'Assam Gold Tea 500g',
      category: 'Beverages',
      unit: 'pack',
      unitPrice: 280,
      stockQty: 14,
      lowStockThreshold: 5,
      updatedAt: nowIso,
    },
    {
      id: 'inv_sugar',
      sku: 'GRN-115',
      name: 'Refined Sulphur-Free Sugar 1kg',
      category: 'Essentials',
      unit: 'pack',
      unitPrice: 48,
      stockQty: 32,
      lowStockThreshold: 10,
      updatedAt: nowIso,
    },
  ];
}

function buildSeedStore(): PersistedStore {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
  const daysAgo = (d: number) => new Date(now - d * 86400_000).toISOString();

  const customers: Customer[] = [
    {
      id: 'cust_mohan',
      name: 'Mohan Kumar',
      phone: '+91 98290 41205',
      totalPurchased: 1450,
      totalPaid: 1000,
      outstandingUdhaar: 450,
      transactionCount: 2,
      lastTransactionAt: daysAgo(1),
      createdAt: daysAgo(14),
    },
    {
      id: 'cust_sunita',
      name: 'Sunita Devi',
      phone: '+91 97821 33094',
      totalPurchased: 2150,
      totalPaid: 1500,
      outstandingUdhaar: 650,
      transactionCount: 1,
      lastTransactionAt: hoursAgo(2),
      createdAt: daysAgo(21),
    },
    {
      id: 'cust_rajesh',
      name: 'Rajesh Traders',
      phone: '+91 94140 88210',
      totalPurchased: 4800,
      totalPaid: 4800,
      outstandingUdhaar: 0,
      transactionCount: 1,
      lastTransactionAt: hoursAgo(4),
      createdAt: daysAgo(30),
    },
    {
      id: 'cust_vikram',
      name: 'Vikram Patel',
      phone: '+91 99281 19450',
      totalPurchased: 1920,
      totalPaid: 1100,
      outstandingUdhaar: 820,
      transactionCount: 1,
      lastTransactionAt: daysAgo(2),
      createdAt: daysAgo(18),
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx_1005',
      receiptNumber: 'VD-2026-0105',
      type: 'sale',
      customerId: 'cust_sunita',
      customerName: 'Sunita Devi',
      description: 'Atta 10kg, Mustard Oil & Dal',
      totalAmount: 2150,
      paidAmount: 1500,
      udhaarAmount: 650,
      paymentMode: 'upi',
      status: 'partial',
      rawCommand: 'Sunita Devi ko 2150 ka rashan diya, 1500 UPI se mila, baaki udhaar',
      createdAt: hoursAgo(2),
    },
    {
      id: 'tx_1004',
      receiptNumber: 'VD-2026-0104',
      type: 'sale',
      customerId: 'cust_rajesh',
      customerName: 'Rajesh Traders',
      description: 'Wholesale Tea & Sugar Cartons',
      totalAmount: 4800,
      paidAmount: 4800,
      udhaarAmount: 0,
      paymentMode: 'bank',
      status: 'paid',
      rawCommand: 'Rajesh Traders ko 4800 ka samaan diya, poora bank transfer mila',
      createdAt: hoursAgo(4),
    },
    {
      id: 'tx_1003',
      receiptNumber: 'VD-2026-0103',
      type: 'sale',
      customerId: 'cust_mohan',
      customerName: 'Mohan Kumar',
      description: 'Basmati Rice & Spices',
      totalAmount: 950,
      paidAmount: 500,
      udhaarAmount: 450,
      paymentMode: 'cash',
      status: 'partial',
      rawCommand: 'Mohan ko 950 ka chawal aur masala diya, 500 cash mila, baaki udhaar',
      createdAt: daysAgo(1),
    },
    {
      id: 'tx_1002',
      receiptNumber: 'VD-2026-0102',
      type: 'sale',
      customerId: 'cust_vikram',
      customerName: 'Vikram Patel',
      description: 'Dairy, Biscuits & Household Supplies',
      totalAmount: 1920,
      paidAmount: 1100,
      udhaarAmount: 820,
      paymentMode: 'cash',
      status: 'partial',
      rawCommand: 'Vikram Patel ko 1920 ka samaan diya, 1100 cash mila, 820 udhaar',
      createdAt: daysAgo(2),
    },
    {
      id: 'tx_1001',
      receiptNumber: 'VD-2026-0101',
      type: 'sale',
      customerId: 'cust_mohan',
      customerName: 'Mohan Kumar',
      description: 'Monthly Kirana Essentials',
      totalAmount: 500,
      paidAmount: 500,
      udhaarAmount: 0,
      paymentMode: 'cash',
      status: 'paid',
      rawCommand: 'Mohan ko 500 ka kirana samaan diya, 500 cash mila',
      createdAt: daysAgo(5),
    },
  ];

  const activities: ActivityEvent[] = [
    {
      id: 'act_1005',
      category: 'sale',
      title: 'Sale recorded for Sunita Devi',
      detail: 'VD-2026-0105 · ₹1,500 received via UPI, ₹650 added to Khata',
      amount: 2150,
      createdAt: hoursAgo(2),
    },
    {
      id: 'act_1004',
      category: 'sale',
      title: 'Sale recorded for Rajesh Traders',
      detail: 'VD-2026-0104 · ₹4,800 settled in full via Bank Transfer',
      amount: 4800,
      createdAt: hoursAgo(4),
    },
    {
      id: 'act_1003',
      category: 'sale',
      title: 'Sale recorded for Mohan Kumar',
      detail: 'VD-2026-0103 · ₹500 cash received, ₹450 added to Khata',
      amount: 950,
      createdAt: daysAgo(1),
    },
  ];

  const seedInventory = buildSeedInventory();
  const stockMovements: StockMovement[] = [
    {
      id: 'mov_1006',
      itemId: 'inv_oil',
      itemName: 'Kachi Ghani Mustard Oil 1L',
      sku: 'OIL-204',
      type: 'adjustment',
      quantityDelta: -4,
      previousQty: 8,
      newQty: 4,
      unit: 'bottle',
      reason: 'Shelf count reconciliation after weekend rush',
      unitPriceAtTime: 175,
      createdAt: hoursAgo(6),
    },
    {
      id: 'mov_1005',
      itemId: 'inv_rice',
      itemName: 'Basmati Rice Classic 5kg',
      sku: 'GRN-108',
      type: 'restock',
      quantityDelta: 5,
      previousQty: 0,
      newQty: 5,
      unit: 'bag',
      reason: 'Distributor partial delivery received',
      unitPriceAtTime: 540,
      createdAt: daysAgo(1),
    },
    ...seedInventory.map((item, index) => ({
      id: `mov_seed_${index + 1}`,
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      type: 'opening' as const,
      quantityDelta: item.stockQty,
      previousQty: 0,
      newQty: item.stockQty,
      unit: item.unit,
      reason: 'Opening store catalog stock',
      unitPriceAtTime: item.unitPrice,
      createdAt: daysAgo(14),
    })),
  ];

  return {
    shop: {
      name: 'Sharma Kirana & General Store',
      ownerName: 'Ramesh Sharma',
      city: 'Jaipur, Rajasthan',
      phone: '+91 98291 00412',
      gstin: '08AABCS1429B1ZS',
      receiptNote: 'Thank you for shopping with us. Please settle khata balances monthly.',
      voiceLang: 'en-IN',
    },
    nextReceiptSeq: 106,
    customers,
    transactions,
    inventory: seedInventory,
    stockMovements,
    activities,
  };
}

function hydrateStore(parsed: Partial<PersistedStore>): PersistedStore {
  const seed = buildSeedStore();
  const inventory = parsed.inventory ?? seed.inventory;
  const fallbackMovements: StockMovement[] =
    parsed.stockMovements ??
    (parsed.inventory
      ? inventory.map((item, idx) => ({
          id: `mov_init_${idx}_${item.id}`,
          itemId: item.id,
          itemName: item.name,
          sku: item.sku,
          type: 'opening',
          quantityDelta: item.stockQty,
          previousQty: 0,
          newQty: item.stockQty,
          unit: item.unit,
          reason: 'Opening inventory balance',
          unitPriceAtTime: item.unitPrice,
          createdAt: item.updatedAt,
        }))
      : seed.stockMovements);

  return {
    shop: {
      ...seed.shop,
      ...(parsed.shop ?? {}),
    },
    nextReceiptSeq: parsed.nextReceiptSeq ?? seed.nextReceiptSeq,
    customers: parsed.customers ?? seed.customers,
    transactions: (parsed.transactions ?? seed.transactions).map((tx) => ({
      ...tx,
      type: tx.type ?? 'sale',
    })),
    inventory,
    stockMovements: fallbackMovements,
    activities: parsed.activities ?? seed.activities,
  };
}

function readStoreSync(): PersistedStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const seed = buildSeedStore();
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  return hydrateStore(JSON.parse(raw) as Partial<PersistedStore>);
}

function writeStoreSync(store: PersistedStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function appendActivity(
  store: PersistedStore,
  category: ActivityCategory,
  title: string,
  detail: string,
  amount: number | null
): void {
  store.activities.unshift({
    id: `act_${crypto.randomUUID().slice(0, 8)}`,
    category,
    title,
    detail,
    amount,
    createdAt: new Date().toISOString(),
  });
  if (store.activities.length > 200) {
    store.activities = store.activities.slice(0, 200);
  }
}

export function computeMetrics(store: PersistedStore): DashboardMetrics {
  const todayKey = getIndiaDateKey(new Date());
  let todaySales = 0;
  let todayCollected = 0;
  let todayUdhaar = 0;
  let todaySettlements = 0;
  let todayTransactionCount = 0;

  for (const tx of store.transactions) {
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
  for (const c of store.customers) {
    if (c.outstandingUdhaar > 0) {
      totalOutstandingUdhaar = roundCurrency(totalOutstandingUdhaar + c.outstandingUdhaar);
      customersWithUdhaarCount += 1;
    }
  }

  let lowStockCount = 0;
  let inventoryValue = 0;
  for (const item of store.inventory) {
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

const SEED_TX_IDS = new Set(['tx_1001', 'tx_1002', 'tx_1003', 'tx_1004', 'tx_1005']);

export function getVoiceDeskState(): VoiceDeskStateResponse {
  const store = readStoreSync();
  const sortedCustomers = [...store.customers].sort(
    (a, b) =>
      b.outstandingUdhaar - a.outstandingUdhaar ||
      new Date(b.lastTransactionAt).getTime() - new Date(a.lastTransactionAt).getTime()
  );
  const sortedTransactions = [...store.transactions].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const sortedInventory = [...store.inventory].sort(
    (a, b) => a.stockQty - a.lowStockThreshold - (b.stockQty - b.lowStockThreshold)
  );
  const sortedMovements = [...store.stockMovements].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const sortedActivities = [...store.activities].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const liveTransactionCount = sortedTransactions.filter(
    (tx) => !SEED_TX_IDS.has(tx.id)
  ).length;

  return {
    shop: store.shop,
    metrics: computeMetrics(store),
    customers: sortedCustomers,
    transactions: sortedTransactions,
    inventory: sortedInventory,
    stockMovements: sortedMovements,
    activities: sortedActivities,
    isDemoDataset: liveTransactionCount === 0,
    liveTransactionCount,
  };
}

export async function recordTransaction(
  input: CreateTransactionInput
): Promise<CreateTransactionResult> {
  return enqueueWrite(() => {
    const store = readStoreSync();
    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
        ? input.idempotencyKey.trim().slice(0, 80)
        : undefined;

    if (cleanIdempotencyKey) {
      const existing = store.transactions.find(
        (t) => t.idempotencyKey === cleanIdempotencyKey
      );
      if (existing) {
        const existingCustomer =
          store.customers.find((c) => c.id === existing.customerId) ?? {
            id: existing.customerId,
            name: existing.customerName,
            phone: '',
            totalPurchased: existing.totalAmount,
            totalPaid: existing.paidAmount,
            outstandingUdhaar: existing.udhaarAmount,
            transactionCount: 1,
            lastTransactionAt: existing.createdAt,
            createdAt: existing.createdAt,
          };
        const state = getVoiceDeskState();
        return {
          transaction: existing,
          customer: { ...existingCustomer },
          previousUdhaar: existingCustomer.outstandingUdhaar,
          metrics: state.metrics,
          customers: state.customers,
          transactions: state.transactions,
          activities: state.activities,
          isDemoDataset: state.isDemoDataset,
          liveTransactionCount: state.liveTransactionCount,
          duplicatePrevented: true,
        };
      }
    }

    const nowIso = new Date().toISOString();
    const txType: TransactionType = input.type === 'settlement' ? 'settlement' : 'sale';

    const cleanName = input.customerName.trim().replace(/\s+/g, ' ');
    const cleanDescription =
      (input.description || '').trim().replace(/\s+/g, ' ') ||
      (txType === 'settlement' ? 'Khata Udhaar Settlement' : 'General Retail Goods');

    let customer = input.customerId
      ? store.customers.find((c) => c.id === input.customerId)
      : undefined;

    if (!customer) {
      const normalizedInput = cleanName.toLowerCase();
      customer = store.customers.find(
        (c) => c.name.trim().toLowerCase() === normalizedInput
      );
    }

    let previousUdhaar = customer ? customer.outstandingUdhaar : 0;

    if (txType === 'settlement') {
      if (!customer) {
        throw new Error('Cannot record a khata settlement for an unknown customer.');
      }
      const paidAmount = roundCurrency(input.paidAmount);
      if (paidAmount <= 0) {
        throw new Error('Settlement payment must be greater than ₹0.');
      }
      if (paidAmount > customer.outstandingUdhaar) {
        throw new Error(
          `Payment (₹${paidAmount}) exceeds ${customer.name}'s outstanding udhaar (₹${customer.outstandingUdhaar}).`
        );
      }

      const paymentMode: PaymentMode =
        input.paymentMode === 'credit' ? 'cash' : input.paymentMode;

      customer.totalPaid = roundCurrency(customer.totalPaid + paidAmount);
      customer.outstandingUdhaar = roundCurrency(customer.outstandingUdhaar - paidAmount);
      customer.transactionCount += 1;
      customer.lastTransactionAt = nowIso;

      const seqStr = String(store.nextReceiptSeq).padStart(4, '0');
      const year = new Date().getFullYear();
      const receiptNumber = `VD-${year}-${seqStr}`;
      store.nextReceiptSeq += 1;

      const transaction: Transaction = {
        id: `tx_${crypto.randomUUID().slice(0, 8)}`,
        receiptNumber,
        type: 'settlement',
        customerId: customer.id,
        customerName: customer.name,
        description: cleanDescription,
        totalAmount: paidAmount,
        paidAmount,
        udhaarAmount: 0,
        paymentMode,
        status: 'settled',
        rawCommand: (input.rawCommand || '').trim(),
        idempotencyKey: cleanIdempotencyKey,
        createdAt: nowIso,
      };

      store.transactions.unshift(transaction);
      appendActivity(
        store,
        'settlement',
        `Khata payment received from ${customer.name}`,
        `${receiptNumber} · ₹${paidAmount} received via ${paymentMode.toUpperCase()}, remaining due ₹${customer.outstandingUdhaar}`,
        paidAmount
      );
      writeStoreSync(store);

      const state = getVoiceDeskState();
      return {
        transaction,
        customer: { ...customer },
        previousUdhaar,
        metrics: state.metrics,
        customers: state.customers,
        transactions: state.transactions,
        activities: state.activities,
        isDemoDataset: state.isDemoDataset,
        liveTransactionCount: state.liveTransactionCount,
      };
    }

    // Standard Sale flow
    const totalAmount = roundCurrency(input.totalAmount);
    const paidAmount = roundCurrency(input.paidAmount);
    const udhaarAmount = roundCurrency(totalAmount - paidAmount);

    let status: TransactionStatus = 'paid';
    if (paidAmount === 0 && udhaarAmount > 0) {
      status = 'udhaar';
    } else if (udhaarAmount > 0) {
      status = 'partial';
    }

    const paymentMode: PaymentMode =
      paidAmount === 0 ? 'credit' : input.paymentMode === 'credit' ? 'cash' : input.paymentMode;

    if (customer) {
      previousUdhaar = customer.outstandingUdhaar;
      customer.totalPurchased = roundCurrency(customer.totalPurchased + totalAmount);
      customer.totalPaid = roundCurrency(customer.totalPaid + paidAmount);
      customer.outstandingUdhaar = roundCurrency(customer.outstandingUdhaar + udhaarAmount);
      customer.transactionCount += 1;
      customer.lastTransactionAt = nowIso;
      if (input.customerPhone && input.customerPhone.trim() && !customer.phone) {
        customer.phone = input.customerPhone.trim();
      }
    } else {
      customer = {
        id: `cust_${crypto.randomUUID().slice(0, 8)}`,
        name: cleanName,
        phone: (input.customerPhone || '').trim(),
        totalPurchased: totalAmount,
        totalPaid: paidAmount,
        outstandingUdhaar: udhaarAmount,
        transactionCount: 1,
        lastTransactionAt: nowIso,
        createdAt: nowIso,
      };
      store.customers.push(customer);
    }

    const seqStr = String(store.nextReceiptSeq).padStart(4, '0');
    const year = new Date().getFullYear();
    const receiptNumber = `VD-${year}-${seqStr}`;
    store.nextReceiptSeq += 1;

    const transaction: Transaction = {
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      receiptNumber,
      type: 'sale',
      customerId: customer.id,
      customerName: customer.name,
      description: cleanDescription,
      totalAmount,
      paidAmount,
      udhaarAmount,
      paymentMode,
      status,
      rawCommand: (input.rawCommand || '').trim(),
      idempotencyKey: cleanIdempotencyKey,
      createdAt: nowIso,
    };

    store.transactions.unshift(transaction);
    appendActivity(
      store,
      'sale',
      `Sale recorded for ${customer.name}`,
      `${receiptNumber} · Bill ₹${totalAmount}, Paid ₹${paidAmount} (${paymentMode.toUpperCase()}), Udhaar ₹${udhaarAmount}`,
      totalAmount
    );
    writeStoreSync(store);

    const state = getVoiceDeskState();
    return {
      transaction,
      customer: { ...customer },
      previousUdhaar,
      metrics: state.metrics,
      customers: state.customers,
      transactions: state.transactions,
      activities: state.activities,
      isDemoDataset: state.isDemoDataset,
      liveTransactionCount: state.liveTransactionCount,
    };
  });
}

export async function reverseTransaction(
  transactionId: string,
  reason?: string
): Promise<ReverseTransactionResult> {
  return enqueueWrite(() => {
    const store = readStoreSync();
    const orig = store.transactions.find((t) => t.id === transactionId);
    if (!orig) {
      throw new Error('Transaction not found.');
    }
    if (orig.type === 'reversal') {
      throw new Error('Reversal contra-entries cannot be reversed again.');
    }
    if (orig.status === 'reversed' || orig.reversalTransactionId) {
      throw new Error('This transaction has already been reversed.');
    }

    const customer = store.customers.find((c) => c.id === orig.customerId);
    if (!customer) {
      throw new Error('Associated customer account not found.');
    }

    const nowIso = new Date().toISOString();
    const cleanReason =
      (reason || '').trim().slice(0, 140) || 'Reversed by shop owner after confirmation';

    if (orig.type === 'settlement') {
      customer.totalPaid = roundCurrency(Math.max(0, customer.totalPaid - orig.paidAmount));
      customer.outstandingUdhaar = roundCurrency(customer.outstandingUdhaar + orig.paidAmount);
    } else {
      customer.totalPurchased = roundCurrency(
        Math.max(0, customer.totalPurchased - orig.totalAmount)
      );
      customer.totalPaid = roundCurrency(Math.max(0, customer.totalPaid - orig.paidAmount));
      customer.outstandingUdhaar = roundCurrency(
        Math.max(0, customer.outstandingUdhaar - orig.udhaarAmount)
      );
    }
    customer.lastTransactionAt = nowIso;

    const revReceipt = `REV-${orig.receiptNumber}`;
    const reversalTransaction: Transaction = {
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      receiptNumber: revReceipt,
      type: 'reversal',
      customerId: customer.id,
      customerName: customer.name,
      description: `Reversal of ${orig.receiptNumber}: ${orig.description}`,
      totalAmount: orig.type === 'settlement' ? 0 : roundCurrency(-orig.totalAmount),
      paidAmount: roundCurrency(-orig.paidAmount),
      udhaarAmount: orig.type === 'settlement' ? 0 : roundCurrency(-orig.udhaarAmount),
      paymentMode: orig.paymentMode,
      status: 'reversed',
      rawCommand: orig.rawCommand,
      reversesTransactionId: orig.id,
      reversalReason: cleanReason,
      createdAt: nowIso,
    };

    orig.status = 'reversed';
    orig.reversedAt = nowIso;
    orig.reversalTransactionId = reversalTransaction.id;
    orig.reversalReason = cleanReason;

    store.transactions.unshift(reversalTransaction);
    appendActivity(
      store,
      orig.type === 'settlement' ? 'settlement' : 'sale',
      `Reversed ${orig.receiptNumber} (${customer.name})`,
      `${revReceipt} · Safe contra-entry created · ${cleanReason}`,
      orig.type === 'settlement' ? -orig.paidAmount : -orig.totalAmount
    );
    writeStoreSync(store);

    const state = getVoiceDeskState();
    return {
      originalTransaction: { ...orig },
      reversalTransaction,
      customer: { ...customer },
      metrics: state.metrics,
      customers: state.customers,
      transactions: state.transactions,
      activities: state.activities,
      isDemoDataset: state.isDemoDataset,
      liveTransactionCount: state.liveTransactionCount,
    };
  });
}

function appendStockMovement(
  store: PersistedStore,
  movement: Omit<StockMovement, 'id'>
): void {
  store.stockMovements.unshift({
    id: `mov_${crypto.randomUUID().slice(0, 8)}`,
    ...movement,
  });
  if (store.stockMovements.length > 300) {
    store.stockMovements = store.stockMovements.slice(0, 300);
  }
}

export async function addInventoryItem(input: {
  name: string;
  sku?: string;
  category: string;
  unit: string;
  unitPrice: number;
  stockQty: number;
  lowStockThreshold: number;
}): Promise<VoiceDeskStateResponse> {
  return enqueueWrite(() => {
    const store = readStoreSync();
    const nowIso = new Date().toISOString();
    const cleanName = input.name.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      throw new Error('Product name must be at least 2 characters.');
    }

    const existingName = store.inventory.find(
      (i) => i.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existingName) {
      throw new Error(`Product "${existingName.name}" already exists in inventory.`);
    }

    let sku =
      (input.sku || '').trim().toUpperCase() ||
      `SKU-${String(store.inventory.length + 101).padStart(3, '0')}`;

    if ((input.sku || '').trim()) {
      const existingSku = store.inventory.find(
        (i) => i.sku.trim().toUpperCase() === sku
      );
      if (existingSku) {
        throw new Error(`SKU "${sku}" is already assigned to ${existingSku.name}.`);
      }
    } else {
      let seq = store.inventory.length + 101;
      while (store.inventory.some((i) => i.sku.trim().toUpperCase() === sku)) {
        seq += 1;
        sku = `SKU-${String(seq).padStart(3, '0')}`;
      }
    }

    const openingQty = Math.max(0, Math.round(input.stockQty));
    const unitPrice = roundCurrency(input.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error('Unit price must be greater than ₹0.');
    }

    const item: InventoryItem = {
      id: `inv_${crypto.randomUUID().slice(0, 8)}`,
      sku,
      name: cleanName,
      category: input.category.trim() || 'General',
      unit: input.unit.trim() || 'unit',
      unitPrice,
      stockQty: openingQty,
      lowStockThreshold: Math.max(0, Math.round(input.lowStockThreshold)),
      updatedAt: nowIso,
    };

    store.inventory.unshift(item);
    appendStockMovement(store, {
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      type: 'opening',
      quantityDelta: openingQty,
      previousQty: 0,
      newQty: openingQty,
      unit: item.unit,
      reason: 'Added product with opening stock',
      unitPriceAtTime: item.unitPrice,
      createdAt: nowIso,
    });
    appendActivity(
      store,
      'inventory',
      `Added stock item: ${item.name}`,
      `${item.sku} · ${item.stockQty} ${item.unit} @ ₹${item.unitPrice}/${item.unit}`,
      roundCurrency(item.unitPrice * item.stockQty)
    );
    writeStoreSync(store);
    return getVoiceDeskState();
  });
}

export async function updateInventoryItem(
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
  return enqueueWrite(() => {
    const store = readStoreSync();
    const item = store.inventory.find((i) => i.id === id);
    if (!item) {
      throw new Error('Inventory item not found.');
    }

    const nowIso = new Date().toISOString();
    const prevQty = item.stockQty;
    const prevName = item.name;
    const prevPrice = item.unitPrice;
    const prevThreshold = item.lowStockThreshold;

    if (typeof patch.name === 'string') {
      const cleanName = patch.name.trim().replace(/\s+/g, ' ');
      if (cleanName.length < 2) {
        throw new Error('Product name must be at least 2 characters.');
      }
      const dupName = store.inventory.find(
        (i) => i.id !== id && i.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (dupName) {
        throw new Error(`Another product named "${dupName.name}" already exists.`);
      }
      item.name = cleanName;
    }

    if (typeof patch.sku === 'string') {
      const cleanSku = patch.sku.trim().toUpperCase();
      if (cleanSku.length < 2) {
        throw new Error('SKU must be at least 2 characters.');
      }
      const dupSku = store.inventory.find(
        (i) => i.id !== id && i.sku.trim().toUpperCase() === cleanSku
      );
      if (dupSku) {
        throw new Error(`SKU "${cleanSku}" is already assigned to ${dupSku.name}.`);
      }
      item.sku = cleanSku;
    }

    if (typeof patch.category === 'string') {
      item.category = patch.category.trim() || 'General';
    }

    if (typeof patch.unit === 'string') {
      item.unit = patch.unit.trim() || 'unit';
    }

    if (typeof patch.unitPrice === 'number') {
      if (!Number.isFinite(patch.unitPrice) || patch.unitPrice <= 0) {
        throw new Error('Unit price must be greater than ₹0.');
      }
      item.unitPrice = roundCurrency(patch.unitPrice);
    }

    if (typeof patch.lowStockThreshold === 'number') {
      if (!Number.isFinite(patch.lowStockThreshold) || patch.lowStockThreshold < 0) {
        throw new Error('Low-stock threshold cannot be negative.');
      }
      item.lowStockThreshold = Math.round(patch.lowStockThreshold);
    }

    let nextQty = prevQty;
    if (typeof patch.stockDelta === 'number') {
      if (!Number.isFinite(patch.stockDelta) || !Number.isInteger(patch.stockDelta)) {
        throw new Error('Stock adjustment quantity must be a whole number.');
      }
      nextQty = prevQty + patch.stockDelta;
      if (nextQty < 0) {
        throw new Error(
          `Adjustment would result in negative stock (${prevQty} ${item.unit} available).`
        );
      }
    } else if (typeof patch.stockQty === 'number') {
      if (!Number.isFinite(patch.stockQty) || patch.stockQty < 0) {
        throw new Error('Stock quantity cannot be negative.');
      }
      nextQty = Math.round(patch.stockQty);
    }

    const qtyDelta = nextQty - prevQty;
    item.stockQty = nextQty;
    item.updatedAt = nowIso;

    const cleanReason = (patch.reason || '').trim().slice(0, 140);
    const allowedMovTypes: StockMovementType[] = [
      'opening',
      'restock',
      'adjustment',
      'damage',
      'edit',
    ];
    const resolvedType: StockMovementType =
      patch.movementType && allowedMovTypes.includes(patch.movementType)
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

      appendStockMovement(store, {
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        type: resolvedType,
        quantityDelta: qtyDelta,
        previousQty: prevQty,
        newQty: nextQty,
        unit: item.unit,
        reason: cleanReason || defaultReason,
        unitPriceAtTime: item.unitPrice,
        createdAt: nowIso,
      });

      appendActivity(
        store,
        'inventory',
        `${resolvedType === 'restock' ? 'Restocked' : resolvedType === 'damage' ? 'Write-off' : 'Adjusted stock'}: ${item.name}`,
        `${prevQty} -> ${nextQty} ${item.unit} (${qtyDelta > 0 ? `+${qtyDelta}` : qtyDelta}) · ${cleanReason || defaultReason}`,
        roundCurrency(Math.abs(qtyDelta) * item.unitPrice)
      );
    } else if (
      prevName !== item.name ||
      prevPrice !== item.unitPrice ||
      prevThreshold !== item.lowStockThreshold ||
      typeof patch.sku === 'string' ||
      typeof patch.category === 'string' ||
      typeof patch.unit === 'string'
    ) {
      appendActivity(
        store,
        'inventory',
        `Updated product details: ${item.name}`,
        `${item.sku} · Rate ₹${item.unitPrice}/${item.unit} · Alert at ${item.lowStockThreshold}`,
        null
      );
    }

    writeStoreSync(store);
    return getVoiceDeskState();
  });
}

export async function updateShopProfile(
  patch: Partial<ShopProfile>
): Promise<VoiceDeskStateResponse> {
  return enqueueWrite(() => {
    const store = readStoreSync();
    store.shop = {
      name: (patch.name ?? store.shop.name).trim() || store.shop.name,
      ownerName: (patch.ownerName ?? store.shop.ownerName).trim() || store.shop.ownerName,
      city: (patch.city ?? store.shop.city).trim() || store.shop.city,
      phone: (patch.phone ?? store.shop.phone).trim(),
      gstin: (patch.gstin ?? store.shop.gstin).trim().toUpperCase(),
      receiptNote: (patch.receiptNote ?? store.shop.receiptNote).trim(),
      voiceLang: patch.voiceLang === 'hi-IN' ? 'hi-IN' : 'en-IN',
    };

    appendActivity(
      store,
      'settings',
      'Updated business profile',
      `${store.shop.name} · ${store.shop.city}`,
      null
    );
    writeStoreSync(store);
    return getVoiceDeskState();
  });
}

export async function createCustomer(input: {
  name: string;
  phone?: string;
}): Promise<{ customer: Customer; state: VoiceDeskStateResponse }> {
  return enqueueWrite(() => {
    const store = readStoreSync();
    const cleanName = input.name.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      throw new Error('Customer name must be at least 2 characters.');
    }

    const existing = store.customers.find(
      (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
      throw new Error(
        `A customer named "${existing.name}" already exists. Select their existing account instead.`
      );
    }

    const nowIso = new Date().toISOString();
    const customer: Customer = {
      id: `cust_${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      phone: (input.phone || '').trim(),
      totalPurchased: 0,
      totalPaid: 0,
      outstandingUdhaar: 0,
      transactionCount: 0,
      lastTransactionAt: nowIso,
      createdAt: nowIso,
    };

    store.customers.push(customer);
    appendActivity(
      store,
      'settings',
      `Created customer profile: ${customer.name}`,
      customer.phone ? `Phone ${customer.phone}` : 'Digital khata account opened',
      null
    );
    writeStoreSync(store);
    return { customer, state: getVoiceDeskState() };
  });
}

export async function updateCustomerProfile(
  customerId: string,
  patch: { phone?: string }
): Promise<{ customer: Customer; state: VoiceDeskStateResponse }> {
  return enqueueWrite(() => {
    const store = readStoreSync();
    const customer = store.customers.find((c) => c.id === customerId);
    if (!customer) {
      throw new Error('Customer account not found.');
    }

    if (typeof patch.phone === 'string') {
      customer.phone = patch.phone.trim();
    }

    appendActivity(
      store,
      'settings',
      `Updated profile for ${customer.name}`,
      customer.phone ? `Phone updated to ${customer.phone}` : 'Phone cleared',
      null
    );
    writeStoreSync(store);
    return { customer: { ...customer }, state: getVoiceDeskState() };
  });
}
