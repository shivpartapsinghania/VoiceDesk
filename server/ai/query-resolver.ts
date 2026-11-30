import type {
  QueryAnswer,
  SpecificIntent,
  StructuredCustomerEntity,
  VoiceDeskStateResponse,
} from '../../src/types/voicedesk.ts';

function roundCurrency(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatINR(amount: number): string {
  const rounded = roundCurrency(amount);
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

function getIndiaDateKey(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export interface VerifiedLedgerQueryMetrics {
  todayKey: string;
  weekStartKey: string;
  todaySales: number;
  todayCollected: number;
  todayCashCollected: number;
  todayUpiCollected: number;
  todayBankCollected: number;
  todayUdhaar: number;
  todayExpenses: number;
  weekSales: number;
  weekCollected: number;
  weekCashCollected: number;
  weekUpiCollected: number;
  weekBankCollected: number;
  weekUdhaar: number;
  weekExpenses: number;
  totalOutstandingUdhaar: number;
  lowStockItems: Array<{ name: string; stockQty: number; lowAt: number; unit: string }>;
}

export function computeVerifiedLedgerMetrics(
  state: VoiceDeskStateResponse
): VerifiedLedgerQueryMetrics {
  const todayKey = getIndiaDateKey(new Date());
  const weekStartDate = new Date(Date.now() - 6 * 86400_000);
  const weekStartKey = getIndiaDateKey(weekStartDate);

  let todaySales = 0;
  let todayCollected = 0;
  let todayCashCollected = 0;
  let todayUpiCollected = 0;
  let todayBankCollected = 0;
  let todayUdhaar = 0;

  let weekSales = 0;
  let weekCollected = 0;
  let weekCashCollected = 0;
  let weekUpiCollected = 0;
  let weekBankCollected = 0;
  let weekUdhaar = 0;

  for (const tx of state.transactions) {
    const key = getIndiaDateKey(tx.createdAt);
    const inWeek = key >= weekStartKey && key <= todayKey;
    const isToday = key === todayKey;
    if (!inWeek) continue;

    const paid = tx.paidAmount;
    const saleDelta = tx.type === 'settlement' ? 0 : tx.totalAmount;
    const udhaarDelta = tx.type === 'settlement' ? 0 : tx.udhaarAmount;

    weekSales = roundCurrency(weekSales + saleDelta);
    weekCollected = roundCurrency(weekCollected + paid);
    weekUdhaar = roundCurrency(weekUdhaar + udhaarDelta);
    if (tx.paymentMode === 'cash') {
      weekCashCollected = roundCurrency(weekCashCollected + paid);
    } else if (tx.paymentMode === 'upi') {
      weekUpiCollected = roundCurrency(weekUpiCollected + paid);
    } else if (tx.paymentMode === 'bank') {
      weekBankCollected = roundCurrency(weekBankCollected + paid);
    }

    if (isToday) {
      todaySales = roundCurrency(todaySales + saleDelta);
      todayCollected = roundCurrency(todayCollected + paid);
      todayUdhaar = roundCurrency(todayUdhaar + udhaarDelta);
      if (tx.paymentMode === 'cash') {
        todayCashCollected = roundCurrency(todayCashCollected + paid);
      } else if (tx.paymentMode === 'upi') {
        todayUpiCollected = roundCurrency(todayUpiCollected + paid);
      } else if (tx.paymentMode === 'bank') {
        todayBankCollected = roundCurrency(todayBankCollected + paid);
      }
    }
  }

  let todayExpenses = 0;
  let weekExpenses = 0;
  for (const exp of state.expenses ?? []) {
    const key = getIndiaDateKey(exp.incurredAt);
    if (key >= weekStartKey && key <= todayKey) {
      weekExpenses = roundCurrency(weekExpenses + exp.amount);
      if (key === todayKey) {
        todayExpenses = roundCurrency(todayExpenses + exp.amount);
      }
    }
  }

  const lowStockItems = state.inventory
    .filter((i) => i.stockQty <= i.lowStockThreshold)
    .map((i) => ({
      name: i.name,
      stockQty: i.stockQty,
      lowAt: i.lowStockThreshold,
      unit: i.unit,
    }));

  return {
    todayKey,
    weekStartKey,
    todaySales: Math.max(0, todaySales),
    todayCollected: Math.max(0, todayCollected),
    todayCashCollected: Math.max(0, todayCashCollected),
    todayUpiCollected: Math.max(0, todayUpiCollected),
    todayBankCollected: Math.max(0, todayBankCollected),
    todayUdhaar: Math.max(0, todayUdhaar),
    todayExpenses: Math.max(0, todayExpenses),
    weekSales: Math.max(0, weekSales),
    weekCollected: Math.max(0, weekCollected),
    weekCashCollected: Math.max(0, weekCashCollected),
    weekUpiCollected: Math.max(0, weekUpiCollected),
    weekBankCollected: Math.max(0, weekBankCollected),
    weekUdhaar: Math.max(0, weekUdhaar),
    weekExpenses: Math.max(0, weekExpenses),
    totalOutstandingUdhaar: state.metrics.totalOutstandingUdhaar,
    lowStockItems,
  };
}

export function buildVerifiedQueryAnswer(params: {
  specificIntent: SpecificIntent;
  state: VoiceDeskStateResponse;
  verified: VerifiedLedgerQueryMetrics;
  customer: StructuredCustomerEntity;
  aiTitle?: string;
  aiSummary?: string;
  aiHighlights?: Array<{ label: string; value: string }>;
  suggestedTab?: 'overview' | 'khata' | 'inventory' | 'transactions' | 'insights';
}): QueryAnswer {
  const { specificIntent, state, verified, customer } = params;
  const dataSource = state.isDemoDataset
    ? 'Demo Store Dataset (Seeded PostgreSQL Preview)'
    : 'Live PostgreSQL Store Ledger';

  if (specificIntent === 'check_customer_balance') {
    if (customer.matchStatus === 'ambiguous') {
      return {
        title: `Multiple customers match "${customer.name ?? ''}"`,
        summary: `Found ${customer.candidates?.length ?? 0} customers matching "${customer.name ?? ''}". Please select the exact customer below to check their balance.`,
        dataSource,
        highlights: (customer.candidates ?? []).map((c) => ({
          label: c.name,
          value: `${formatINR(c.outstandingUdhaar)} due`,
        })),
        suggestedActionTab: 'khata',
      };
    }

    if (customer.matchedCustomerId) {
      const custRecord = state.customers.find((c) => c.id === customer.matchedCustomerId);
      const due = custRecord?.outstandingUdhaar ?? customer.existingUdhaar;
      return {
        title: `${customer.name} · Khata Balance`,
        summary:
          due > 0
            ? `${customer.name} has ${formatINR(due)} pending udhaar out of ${formatINR(custRecord?.totalPurchased ?? due)} total billed.`
            : `${customer.name} has ₹0 pending udhaar — their khata account is settled.`,
        dataSource,
        highlights: [
          { label: 'Outstanding Udhaar', value: formatINR(due) },
          {
            label: 'Total Purchased',
            value: formatINR(custRecord?.totalPurchased ?? 0),
          },
          { label: 'Total Paid', value: formatINR(custRecord?.totalPaid ?? 0) },
        ],
        suggestedActionTab: 'khata',
      };
    }

    return {
      title: customer.name ? `${customer.name} · Not Found` : 'Customer Balance Lookup',
      summary: customer.name
        ? `No customer named "${customer.name}" was found in ${state.shop.name}'s khata records.`
        : 'Please specify a customer name to check their udhaar balance.',
      dataSource,
      highlights: [],
      suggestedActionTab: 'khata',
    };
  }

  if (specificIntent === 'inventory_query') {
    const low = verified.lowStockItems;
    return {
      title: 'Low-Stock & Inventory Check',
      summary:
        low.length > 0
          ? `${low.length} product${low.length === 1 ? ' is' : 's are'} at or below reorder threshold: ${low
              .map((i) => `${i.name} (${i.stockQty} ${i.unit})`)
              .join(', ')}.`
          : `All ${state.inventory.length} products in your catalog are adequately stocked above alert thresholds.`,
      dataSource,
      highlights:
        low.length > 0
          ? low.slice(0, 5).map((i) => ({
              label: i.name,
              value: `${i.stockQty} ${i.unit} (alert ≤ ${i.lowAt})`,
            }))
          : [
              { label: 'Total Catalog Items', value: String(state.inventory.length) },
              {
                label: 'Retail Stock Value',
                value: formatINR(state.metrics.inventoryValue),
              },
            ],
      suggestedActionTab: 'inventory',
    };
  }

  if (specificIntent === 'cash_flow_query') {
    return {
      title: '7-Day Cash & Collection Summary',
      summary: `In the last 7 days (${verified.weekStartKey} to ${verified.todayKey}), you received ${formatINR(verified.weekCashCollected)} in Cash, ${formatINR(verified.weekUpiCollected)} via UPI, and ${formatINR(verified.weekBankCollected)} via Bank Transfer (total collected ${formatINR(verified.weekCollected)}).`,
      dataSource,
      highlights: [
        { label: '7-Day Cash Received', value: formatINR(verified.weekCashCollected) },
        { label: '7-Day UPI Received', value: formatINR(verified.weekUpiCollected) },
        { label: '7-Day Bank Transfer', value: formatINR(verified.weekBankCollected) },
        { label: 'Total 7-Day Collected', value: formatINR(verified.weekCollected) },
        ...(verified.weekExpenses > 0
          ? [{ label: '7-Day Expenses', value: formatINR(verified.weekExpenses) }]
          : []),
      ],
      suggestedActionTab: 'insights',
    };
  }

  if (specificIntent === 'daily_sales_summary') {
    return {
      title: `Today's Sales Summary (${verified.todayKey})`,
      summary: `Today's billed sales total ${formatINR(verified.todaySales)}, with ${formatINR(verified.todayCollected)} collected (${formatINR(verified.todayCashCollected)} Cash, ${formatINR(verified.todayUpiCollected)} UPI) and ${formatINR(verified.todayUdhaar)} added to udhaar.`,
      dataSource,
      highlights: [
        { label: "Today's Sales", value: formatINR(verified.todaySales) },
        { label: 'Cash + UPI + Bank Collected', value: formatINR(verified.todayCollected) },
        { label: "Today's New Udhaar", value: formatINR(verified.todayUdhaar) },
        {
          label: 'Total Store Pending Udhaar',
          value: formatINR(verified.totalOutstandingUdhaar),
        },
        ...(verified.todayExpenses > 0
          ? [{ label: "Today's Expenses", value: formatINR(verified.todayExpenses) }]
          : []),
      ],
      suggestedActionTab: 'overview',
    };
  }

  return {
    title: params.aiTitle || 'Store Ledger Answer',
    summary:
      params.aiSummary ||
      `Today's sales: ${formatINR(verified.todaySales)}, collected: ${formatINR(verified.todayCollected)}, pending udhaar: ${formatINR(verified.totalOutstandingUdhaar)}.`,
    dataSource,
    highlights: params.aiHighlights ?? [],
    suggestedActionTab: params.suggestedTab ?? 'overview',
  };
}
