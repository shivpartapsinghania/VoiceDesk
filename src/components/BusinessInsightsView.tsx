import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Package,
  ReceiptText,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  formatDateTime,
  formatDayLabel,
  formatINR,
  formatPaymentModeLabel,
  formatShortDate,
  formatShortTime,
} from '../lib/format.ts';
import { useAnimatedNumber } from '../lib/useAnimatedNumber.ts';
import type {
  ActivityEvent,
  BusinessInsightsBrief,
  Customer,
  InventoryItem,
  ShopProfile,
  StockMovement,
  Transaction,
} from '../types/voicedesk.ts';
import { EmptyState, LoadingSkeleton, StatusLabel } from './ui/LayoutPrimitives.tsx';

type RangePreset = 'today' | '7d' | '30d' | 'custom';
type ReportFocusTab = 'all' | 'sales' | 'credit' | 'inventory';

interface BusinessInsightsViewProps {
  shop: ShopProfile | null;
  transactions: Transaction[];
  customers: Customer[];
  inventory: InventoryItem[];
  stockMovements: StockMovement[];
  activities: ActivityEvent[];
  isDemoDataset: boolean;
  loading: boolean;
  onNavigateToKhata: (customerId: string) => void;
  onNavigateToInventory: () => void;
  onNavigateToTransactions: () => void;
  onSelectTransaction: (tx: Transaction) => void;
}

interface TrendBucket {
  id: string;
  label: string;
  sales: number;
  collected: number;
  udhaarAdded: number;
  settlements: number;
  txCount: number;
}

const STOP_WORDS = new Set([
  '1kg',
  '2kg',
  '5kg',
  '10kg',
  '500g',
  '250g',
  '100g',
  '1l',
  '2l',
  '5l',
  'pack',
  'bag',
  'bottle',
  'unit',
  'free',
  'classic',
  'gold',
  'refined',
  'unpolished',
]);

function getIndiaDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function addDaysToKey(key: string, days: number): string {
  const base = new Date(`${key}T00:00:00Z`);
  const next = new Date(base.getTime() + days * 86400_000);
  return next.toISOString().slice(0, 10);
}

function getDiffDaysInclusive(startKey: string, endKey: string): number {
  const a = new Date(`${startKey}T00:00:00Z`).getTime();
  const b = new Date(`${endKey}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 1;
  return Math.max(1, Math.round((b - a) / 86400_000) + 1);
}

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Mitigate spreadsheet formula injection for string values starting with =, +, -, @, tab, CR
  const safe =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

function triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  // UTF-8 BOM helps Excel preserve ₹ and Unicode characters cleanly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function BusinessInsightsView({
  shop,
  transactions,
  customers,
  inventory,
  stockMovements,
  activities,
  isDemoDataset,
  loading,
  onNavigateToKhata,
  onNavigateToInventory,
  onNavigateToTransactions,
  onSelectTransaction,
}: BusinessInsightsViewProps) {
  const todayKey = useMemo(() => getIndiaDateKey(new Date()), []);
  const [rangePreset, setRangePreset] = useState<RangePreset>('7d');
  const [customStart, setCustomStart] = useState<string>(() => addDaysToKey(todayKey, -6));
  const [customEnd, setCustomEnd] = useState<string>(todayKey);
  const [reportFocus, setReportFocus] = useState<ReportFocusTab>('all');

  const [hoveredBucketId, setHoveredBucketId] = useState<string | null>(null);
  const [hoveredCreditBucketId, setHoveredCreditBucketId] = useState<string | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);

  const [brief, setBrief] = useState<BusinessInsightsBrief | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  // Active date window
  const { startKey, endKey, dayCount, rangeLabel } = useMemo(() => {
    if (rangePreset === 'today') {
      return {
        startKey: todayKey,
        endKey: todayKey,
        dayCount: 1,
        rangeLabel: `Today (${formatShortDate(`${todayKey}T00:00:00+05:30`)})`,
      };
    }
    if (rangePreset === '7d') {
      const s = addDaysToKey(todayKey, -6);
      return {
        startKey: s,
        endKey: todayKey,
        dayCount: 7,
        rangeLabel: 'Last 7 Days',
      };
    }
    if (rangePreset === '30d') {
      const s = addDaysToKey(todayKey, -29);
      return {
        startKey: s,
        endKey: todayKey,
        dayCount: 30,
        rangeLabel: 'Last 30 Days',
      };
    }
    const safeStart = customStart <= customEnd ? customStart : customEnd;
    const safeEnd = customEnd >= customStart ? customEnd : customStart;
    return {
      startKey: safeStart,
      endKey: safeEnd,
      dayCount: getDiffDaysInclusive(safeStart, safeEnd),
      rangeLabel: `${formatShortDate(`${safeStart}T00:00:00+05:30`)} – ${formatShortDate(`${safeEnd}T00:00:00+05:30`)}`,
    };
  }, [rangePreset, todayKey, customStart, customEnd]);

  // Period + prior comparable period aggregation (100% deterministic from persisted transactions)
  const periodStats = useMemo(() => {
    const startMs = new Date(`${startKey}T00:00:00+05:30`).getTime();
    const endMs = new Date(`${endKey}T23:59:59.999+05:30`).getTime();
    const spanMs = Math.max(86400_000, endMs - startMs + 1);
    const priorStartMs = startMs - spanMs;
    const priorEndMs = startMs - 1;

    const currentTx: Transaction[] = [];
    const priorTx: Transaction[] = [];

    let sales = 0;
    let collected = 0;
    let udhaarAdded = 0;
    let settlements = 0;
    let salesCount = 0;
    let settlementCount = 0;
    let reversalCount = 0;

    let priorSales = 0;
    let priorCollected = 0;
    let priorUdhaarAdded = 0;
    let priorSettlements = 0;

    const statusCounts = {
      paid: 0,
      partial: 0,
      udhaar: 0,
      settled: 0,
      reversed: 0,
    };

    for (const tx of transactions) {
      const t = new Date(tx.createdAt).getTime();
      if (t >= startMs && t <= endMs) {
        currentTx.push(tx);
        collected += tx.paidAmount;
        if (tx.type === 'settlement') {
          settlements += tx.paidAmount;
          if (tx.status !== 'reversed') {
            settlementCount += 1;
            statusCounts.settled += 1;
          } else {
            statusCounts.reversed += 1;
          }
        } else if (tx.type === 'reversal') {
          sales += tx.totalAmount;
          udhaarAdded += tx.udhaarAmount;
          reversalCount += 1;
          statusCounts.reversed += 1;
        } else {
          sales += tx.totalAmount;
          udhaarAdded += tx.udhaarAmount;
          if (tx.status === 'reversed') {
            statusCounts.reversed += 1;
          } else {
            salesCount += 1;
            if (tx.status === 'paid') statusCounts.paid += 1;
            else if (tx.status === 'partial') statusCounts.partial += 1;
            else if (tx.status === 'udhaar') statusCounts.udhaar += 1;
          }
        }
      } else if (t >= priorStartMs && t <= priorEndMs) {
        priorTx.push(tx);
        priorCollected += tx.paidAmount;
        if (tx.type === 'settlement') {
          priorSettlements += tx.paidAmount;
        } else {
          priorSales += tx.totalAmount;
          priorUdhaarAdded += tx.udhaarAmount;
        }
      }
    }

    const r = (n: number) => Math.max(0, Math.round(n * 100) / 100);
    const safeSales = r(sales);
    const safeCollected = r(collected);
    const safeUdhaarAdded = r(udhaarAdded);
    const safeSettlements = r(settlements);
    const safePriorSales = r(priorSales);
    const safePriorCollected = r(priorCollected);
    const safePriorUdhaar = r(priorUdhaarAdded);

    const salesDeltaPct =
      safePriorSales > 0
        ? Math.round(((safeSales - safePriorSales) / safePriorSales) * 100)
        : null;
    const collectedDeltaPct =
      safePriorCollected > 0
        ? Math.round(((safeCollected - safePriorCollected) / safePriorCollected) * 100)
        : null;
    const udhaarDelta = Math.round((safeUdhaarAdded - safePriorUdhaar) * 100) / 100;
    const netCreditChange = Math.round((safeUdhaarAdded - safeSettlements) * 100) / 100;
    const avgBillValue = salesCount > 0 ? Math.round(safeSales / salesCount) : 0;
    const collectionRatePct =
      safeSales > 0
        ? Math.max(0, Math.min(100, Math.round(((safeCollected - safeSettlements) / safeSales) * 100)))
        : 0;

    return {
      startMs,
      endMs,
      currentTx,
      priorTx,
      sales: safeSales,
      collected: safeCollected,
      udhaarAdded: safeUdhaarAdded,
      settlements: safeSettlements,
      netCreditChange,
      salesCount,
      settlementCount,
      reversalCount,
      avgBillValue,
      collectionRatePct,
      priorSales: safePriorSales,
      priorCollected: safePriorCollected,
      priorUdhaarAdded: safePriorUdhaar,
      priorSettlements: r(priorSettlements),
      salesDeltaPct,
      collectedDeltaPct,
      udhaarDelta,
      statusCounts,
    };
  }, [transactions, startKey, endKey]);

  // Buckets for Revenue & Credit Trend Charts
  const chartBuckets = useMemo<TrendBucket[]>(() => {
    if (rangePreset === 'today' || dayCount === 1) {
      const slots = [
        { id: '06-10', label: '06–10', startH: 6, endH: 10 },
        { id: '10-13', label: '10–13', startH: 10, endH: 13 },
        { id: '13-16', label: '13–16', startH: 13, endH: 16 },
        { id: '16-19', label: '16–19', startH: 16, endH: 19 },
        { id: '19-22', label: '19–22', startH: 19, endH: 22 },
        { id: '22-06', label: '22–06', startH: 22, endH: 24 },
      ].map((s) => ({
        ...s,
        sales: 0,
        collected: 0,
        udhaarAdded: 0,
        settlements: 0,
        txCount: 0,
      }));

      for (const tx of periodStats.currentTx) {
        const hourStr = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          hour12: false,
        }).format(new Date(tx.createdAt));
        const h = Number(hourStr);
        const slot = slots.find((s) => h >= s.startH && h < s.endH) ?? slots[slots.length - 1];
        if (tx.type !== 'reversal' && tx.status !== 'reversed') {
          slot.txCount += 1;
        }
        slot.collected += tx.paidAmount;
        if (tx.type === 'settlement') {
          slot.settlements += tx.paidAmount;
        } else {
          slot.sales += tx.totalAmount;
          slot.udhaarAdded += tx.udhaarAmount;
        }
      }

      return slots.map((s) => ({
        id: s.id,
        label: s.label,
        sales: Math.max(0, Math.round(s.sales)),
        collected: Math.max(0, Math.round(s.collected)),
        udhaarAdded: Math.max(0, Math.round(s.udhaarAdded)),
        settlements: Math.max(0, Math.round(s.settlements)),
        txCount: s.txCount,
      }));
    }

    const totalDays = Math.max(1, dayCount);
    const stepDays = totalDays <= 10 ? 1 : Math.ceil(totalDays / 10);
    const buckets: Array<TrendBucket & { startKey: string; endKey: string }> = [];

    for (let offset = 0; offset < totalDays; offset += stepDays) {
      const bStart = addDaysToKey(startKey, offset);
      const bEnd = addDaysToKey(startKey, Math.min(totalDays - 1, offset + stepDays - 1));
      const label =
        stepDays === 1
          ? totalDays <= 7
            ? formatDayLabel(bStart)
            : bStart.slice(8) + '/' + bStart.slice(5, 7)
          : `${bStart.slice(8)}–${bEnd.slice(8)}`;
      buckets.push({
        id: `${bStart}_${bEnd}`,
        label,
        startKey: bStart,
        endKey: bEnd,
        sales: 0,
        collected: 0,
        udhaarAdded: 0,
        settlements: 0,
        txCount: 0,
      });
    }

    for (const tx of periodStats.currentTx) {
      const txKey = getIndiaDateKey(tx.createdAt);
      const bucket = buckets.find((b) => txKey >= b.startKey && txKey <= b.endKey);
      if (!bucket) continue;
      if (tx.type !== 'reversal' && tx.status !== 'reversed') {
        bucket.txCount += 1;
      }
      bucket.collected += tx.paidAmount;
      if (tx.type === 'settlement') {
        bucket.settlements += tx.paidAmount;
      } else {
        bucket.sales += tx.totalAmount;
        bucket.udhaarAdded += tx.udhaarAmount;
      }
    }

    return buckets.map((b) => ({
      id: b.id,
      label: b.label,
      sales: Math.max(0, Math.round(b.sales)),
      collected: Math.max(0, Math.round(b.collected)),
      udhaarAdded: Math.max(0, Math.round(b.udhaarAdded)),
      settlements: Math.max(0, Math.round(b.settlements)),
      txCount: b.txCount,
    }));
  }, [periodStats.currentTx, rangePreset, dayCount, startKey]);

  const maxTrendVal = useMemo(() => {
    const peak = Math.max(
      ...chartBuckets.map((b) => Math.max(b.sales, b.collected)),
      500
    );
    return Math.ceil(peak / 500) * 500;
  }, [chartBuckets]);

  const maxCreditVal = useMemo(() => {
    const peak = Math.max(
      ...chartBuckets.map((b) => Math.max(b.udhaarAdded, b.settlements)),
      200
    );
    return Math.ceil(peak / 200) * 200;
  }, [chartBuckets]);

  // Payment Mix (Cash, UPI, Bank, Udhaar Extended)
  const paymentBreakdown = useMemo(() => {
    const totals = {
      cash: { amount: 0, count: 0 },
      upi: { amount: 0, count: 0 },
      bank: { amount: 0, count: 0 },
      udhaar: { amount: 0, count: 0 },
    };

    for (const tx of periodStats.currentTx) {
      if (tx.paidAmount !== 0) {
        if (tx.paymentMode === 'upi') {
          totals.upi.amount += tx.paidAmount;
          if (tx.type !== 'reversal' && tx.status !== 'reversed') totals.upi.count += 1;
        } else if (tx.paymentMode === 'bank') {
          totals.bank.amount += tx.paidAmount;
          if (tx.type !== 'reversal' && tx.status !== 'reversed') totals.bank.count += 1;
        } else {
          totals.cash.amount += tx.paidAmount;
          if (tx.type !== 'reversal' && tx.status !== 'reversed') totals.cash.count += 1;
        }
      }
      if (tx.type !== 'settlement' && tx.udhaarAmount !== 0) {
        totals.udhaar.amount += tx.udhaarAmount;
        if (tx.type !== 'reversal' && tx.status !== 'reversed' && tx.udhaarAmount > 0) {
          totals.udhaar.count += 1;
        }
      }
    }

    const clean = (n: number) => Math.max(0, Math.round(n * 100) / 100);
    const items = [
      {
        id: 'cash',
        label: 'Cash',
        amount: clean(totals.cash.amount),
        count: totals.cash.count,
        stroke: '#16A34A',
        dotClass: 'bg-emerald-600',
      },
      {
        id: 'upi',
        label: 'UPI',
        amount: clean(totals.upi.amount),
        count: totals.upi.count,
        stroke: '#0D9488',
        dotClass: 'bg-teal-600',
      },
      {
        id: 'bank',
        label: 'Bank Transfer',
        amount: clean(totals.bank.amount),
        count: totals.bank.count,
        stroke: '#334155',
        dotClass: 'bg-slate-700',
      },
      {
        id: 'udhaar',
        label: 'Udhaar Extended',
        amount: clean(totals.udhaar.amount),
        count: totals.udhaar.count,
        stroke: '#D97706',
        dotClass: 'bg-amber-500',
      },
    ];

    const totalVolume = items.reduce((acc, s) => acc + s.amount, 0);
    const denom = totalVolume || 1;
    return {
      totalVolume,
      segments: items.map((s) => ({
        ...s,
        pct: totalVolume > 0 ? Math.round((s.amount / denom) * 100) : 0,
      })),
    };
  }, [periodStats.currentTx]);

  // Product Performance (honest keyword match against bill descriptions) & Inventory Risk
  const productAnalytics = useMemo(() => {
    const list = inventory.map((item) => {
      const tokens = item.name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
      return {
        item,
        keywords: Array.from(new Set(tokens)),
        mentions: 0,
        estimatedRevenue: 0,
      };
    });

    for (const tx of periodStats.currentTx) {
      if (tx.type !== 'sale' || tx.status === 'reversed') continue;
      const desc = tx.description.toLowerCase();
      const matched = list.filter(
        (entry) =>
          entry.keywords.length > 0 &&
          entry.keywords.some((kw) => desc.includes(kw))
      );
      if (matched.length > 0) {
        const share = tx.totalAmount / matched.length;
        for (const m of matched) {
          m.mentions += 1;
          m.estimatedRevenue = Math.round((m.estimatedRevenue + share) * 100) / 100;
        }
      }
    }

    const performers = list
      .filter((m) => m.mentions > 0)
      .sort(
        (a, b) =>
          b.estimatedRevenue - a.estimatedRevenue || b.mentions - a.mentions
      );

    const lowStockItems = inventory.filter(
      (i) => i.stockQty <= i.lowStockThreshold
    );
    const lowStockSoldRecently = list.filter(
      (m) => m.item.stockQty <= m.item.lowStockThreshold && m.mentions > 0
    );

    const totalInventoryValue = inventory.reduce(
      (sum, i) => sum + i.unitPrice * i.stockQty,
      0
    );

    const periodMovements = stockMovements.filter((mov) => {
      const t = new Date(mov.createdAt).getTime();
      return t >= periodStats.startMs && t <= periodStats.endMs;
    });

    return {
      allProducts: list,
      performers,
      lowStockItems,
      lowStockSoldRecently,
      totalInventoryValue: Math.round(totalInventoryValue * 100) / 100,
      periodMovements,
    };
  }, [inventory, periodStats.currentTx, periodStats.startMs, periodStats.endMs, stockMovements]);

  // Customer Activity & Insights
  const customerInsights = useMemo(() => {
    const byCustomer = new Map<
      string,
      { customerId: string; name: string; purchased: number; paid: number; udhaarAdded: number; txCount: number }
    >();

    for (const tx of periodStats.currentTx) {
      if (tx.status === 'reversed' && tx.type !== 'reversal') continue;
      const curr = byCustomer.get(tx.customerId) ?? {
        customerId: tx.customerId,
        name: tx.customerName,
        purchased: 0,
        paid: 0,
        udhaarAdded: 0,
        txCount: 0,
      };
      if (tx.type !== 'reversal') {
        curr.txCount += 1;
      }
      curr.paid += tx.paidAmount;
      if (tx.type !== 'settlement') {
        curr.purchased += tx.totalAmount;
        curr.udhaarAdded += tx.udhaarAmount;
      }
      byCustomer.set(tx.customerId, curr);
    }

    const activeCustomers = Array.from(byCustomer.values())
      .filter((c) => c.txCount > 0 || c.purchased > 0 || c.paid > 0)
      .sort((a, b) => b.purchased - a.purchased || b.paid - a.paid);

    const repeatBuyers = activeCustomers.filter((c) => c.txCount >= 2).length;
    const totalOutstandingUdhaar = customers.reduce(
      (sum, c) => sum + Math.max(0, c.outstandingUdhaar),
      0
    );
    const debtors = customers
      .filter((c) => c.outstandingUdhaar > 0)
      .sort((a, b) => b.outstandingUdhaar - a.outstandingUdhaar);

    return {
      activeCount: activeCustomers.length,
      totalCustomers: customers.length,
      repeatBuyers,
      activeCustomers,
      totalOutstandingUdhaar: Math.round(totalOutstandingUdhaar * 100) / 100,
      debtors,
    };
  }, [periodStats.currentTx, customers]);

  // Deterministic, 100% Data-Grounded Natural Language Insights
  const verifiedSignals = useMemo(() => {
    const items: Array<{ label: string; text: string; tone: 'neutral' | 'warning' | 'success' }> = [];

    if (periodStats.priorSales > 0) {
      const diff = periodStats.sales - periodStats.priorSales;
      const pct = Math.abs(periodStats.salesDeltaPct ?? 0);
      items.push({
        label: 'Sales Comparison',
        text:
          diff >= 0
            ? `Billed sales are ${formatINR(periodStats.sales)} (+${pct}% vs ${formatINR(periodStats.priorSales)} in the prior period).`
            : `Billed sales are ${formatINR(periodStats.sales)} (-${pct}% vs ${formatINR(periodStats.priorSales)} in the prior period).`,
        tone: diff >= 0 ? 'success' : 'warning',
      });
    } else {
      items.push({
        label: 'Sales Comparison',
        text:
          periodStats.sales > 0
            ? `${formatINR(periodStats.sales)} billed across ${periodStats.salesCount} sale bill${periodStats.salesCount === 1 ? '' : 's'} (no sales recorded in the prior comparison window).`
            : 'No billed sales recorded in this date window.',
        tone: 'neutral',
      });
    }

    if (periodStats.priorUdhaarAdded > 0 || periodStats.udhaarAdded > 0) {
      if (periodStats.udhaarDelta > 0) {
        items.push({
          label: 'Credit Trend',
          text: `New credit extended increased by ${formatINR(periodStats.udhaarDelta)} (${formatINR(periodStats.udhaarAdded)} vs ${formatINR(periodStats.priorUdhaarAdded)} in the prior period). Store-wide udhaar stands at ${formatINR(customerInsights.totalOutstandingUdhaar)}.`,
          tone: 'warning',
        });
      } else if (periodStats.udhaarDelta < 0) {
        items.push({
          label: 'Credit Trend',
          text: `New credit extended decreased by ${formatINR(Math.abs(periodStats.udhaarDelta))} compared with the prior period. Store-wide udhaar stands at ${formatINR(customerInsights.totalOutstandingUdhaar)}.`,
          tone: 'success',
        });
      } else {
        items.push({
          label: 'Credit Trend',
          text: `New credit extended (${formatINR(periodStats.udhaarAdded)}) matches the prior period. Store-wide udhaar is ${formatINR(customerInsights.totalOutstandingUdhaar)}.`,
          tone: 'neutral',
        });
      }
    }

    if (productAnalytics.performers.length > 0 && periodStats.sales > 0) {
      const top = productAnalytics.performers[0];
      const pctShare = Math.min(
        100,
        Math.round((top.estimatedRevenue / periodStats.sales) * 100)
      );
      items.push({
        label: 'Top Matched Product (Est.)',
        text: `${top.item.name} appeared in ${top.mentions} bill${top.mentions === 1 ? '' : 's'}, contributing an estimated ${formatINR(top.estimatedRevenue)} (~${pctShare}% of period sales, matched from bill descriptions).`,
        tone: 'neutral',
      });
    }

    if (productAnalytics.lowStockSoldRecently.length > 0) {
      const names = productAnalytics.lowStockSoldRecently
        .slice(0, 3)
        .map((p) => `${p.item.name} (${p.item.stockQty} ${p.item.unit} left)`)
        .join(', ');
      items.push({
        label: 'Stock vs. Recent Sales',
        text: `${productAnalytics.lowStockSoldRecently.length} low-stock product${productAnalytics.lowStockSoldRecently.length === 1 ? ' has' : 's have'} recent bill mentions: ${names}.`,
        tone: 'warning',
      });
    } else if (productAnalytics.lowStockItems.length > 0) {
      items.push({
        label: 'Low Stock Watch',
        text: `${productAnalytics.lowStockItems.length} inventory item${productAnalytics.lowStockItems.length === 1 ? ' is' : 's are'} at or below reorder alert threshold.`,
        tone: 'warning',
      });
    }

    return items;
  }, [periodStats, customerInsights.totalOutstandingUdhaar, productAnalytics]);

  const activeBucket =
    chartBuckets.find((b) => b.id === hoveredBucketId) ?? null;
  const activeCreditBucket =
    chartBuckets.find((b) => b.id === hoveredCreditBucketId) ?? null;

  const handleGenerateBrief = async () => {
    setLoadingBrief(true);
    setBriefError(null);
    try {
      const res = await apiFetch('/api/insights/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: startKey,
          endDate: endKey,
          rangeLabel,
        }),
      });
      const data = (await res.json()) as {
        brief?: BusinessInsightsBrief;
        error?: string;
      };
      if (!res.ok || !data.brief) {
        throw new Error(data.error || 'Could not generate business brief.');
      }
      setBrief(data.brief);
    } catch (err) {
      setBriefError(
        err instanceof Error ? err.message : 'Unable to generate AI business brief.'
      );
    } finally {
      setLoadingBrief(false);
    }
  };

  // Real CSV Exports
  const handleExportSalesCsv = () => {
    if (periodStats.currentTx.length === 0) {
      setExportNote('No transactions in the selected date range to export.');
      return;
    }
    const headers = [
      'Receipt Number',
      'Date (IST)',
      'Type',
      'Status',
      'Customer',
      'Description',
      'Total Bill (INR)',
      'Paid (INR)',
      'Udhaar (INR)',
      'Payment Mode',
      'Voice/Raw Command',
    ];
    const rows = periodStats.currentTx.map((tx) => [
      tx.receiptNumber,
      formatDateTime(tx.createdAt),
      tx.type,
      tx.status,
      tx.customerName,
      tx.description,
      tx.totalAmount,
      tx.paidAmount,
      tx.udhaarAmount,
      formatPaymentModeLabel(tx.paymentMode),
      tx.rawCommand || '',
    ]);
    triggerCsvDownload(`voicedesk-sales-${startKey}-to-${endKey}.csv`, headers, rows);
    setExportNote(`Exported ${rows.length} ledger transaction${rows.length === 1 ? '' : 's'} for ${rangeLabel}.`);
  };

  const handleExportKhataCsv = () => {
    if (customers.length === 0) {
      setExportNote('No customer accounts to export.');
      return;
    }
    const periodLookup = new Map(
      customerInsights.activeCustomers.map((c) => [c.customerId, c])
    );
    const headers = [
      'Customer ID',
      'Customer Name',
      'Phone',
      'Lifetime Purchases (INR)',
      'Lifetime Paid (INR)',
      'Outstanding Udhaar (INR)',
      `Period Purchases (${startKey}..${endKey})`,
      `Period Paid (${startKey}..${endKey})`,
      'Total Transactions',
      'Last Activity (IST)',
    ];
    const rows = customers.map((c) => {
      const p = periodLookup.get(c.id);
      return [
        c.id,
        c.name,
        c.phone || '',
        c.totalPurchased,
        c.totalPaid,
        c.outstandingUdhaar,
        p ? p.purchased : 0,
        p ? p.paid : 0,
        c.transactionCount,
        formatDateTime(c.lastTransactionAt),
      ];
    });
    triggerCsvDownload(`voicedesk-khata-customers-${todayKey}.csv`, headers, rows);
    setExportNote(`Exported ${rows.length} customer khata accounts.`);
  };

  const handleExportInventoryCsv = () => {
    if (inventory.length === 0) {
      setExportNote('No inventory SKUs to export.');
      return;
    }
    const headers = [
      'SKU',
      'Product Name',
      'Category',
      'Unit',
      'Selling Price (INR)',
      'On Hand Qty',
      'Low Stock Threshold',
      'Stock Status',
      'Retail Value (INR)',
      `Matched Period Bills (${startKey}..${endKey})`,
      'Est. Period Bill Share (INR, Matched)',
      'Suggested Restock Estimate (Rule-Based)',
    ];
    const rows = productAnalytics.allProducts.map(({ item, mentions, estimatedRevenue }) => {
      const status =
        item.stockQty <= 0
          ? 'Out of Stock'
          : item.stockQty <= item.lowStockThreshold
            ? 'Low Stock'
            : 'In Stock';
      const estRestock =
        item.stockQty <= item.lowStockThreshold
          ? Math.max(1, Math.max(item.lowStockThreshold * 2, item.lowStockThreshold + 4, 6) - item.stockQty)
          : 0;
      return [
        item.sku,
        item.name,
        item.category,
        item.unit,
        item.unitPrice,
        item.stockQty,
        item.lowStockThreshold,
        status,
        Math.round(item.unitPrice * item.stockQty * 100) / 100,
        mentions,
        estimatedRevenue,
        estRestock,
      ];
    });
    triggerCsvDownload(`voicedesk-inventory-report-${todayKey}.csv`, headers, rows);
    setExportNote(`Exported ${rows.length} inventory SKUs with matched period performance.`);
  };

  const handleExportMovementsCsv = () => {
    if (productAnalytics.periodMovements.length === 0) {
      setExportNote(`No stock movements recorded in ${rangeLabel}.`);
      return;
    }
    const headers = [
      'Date (IST)',
      'SKU',
      'Product Name',
      'Movement Type',
      'Qty Change',
      'Previous Qty',
      'New Qty',
      'Unit',
      'Unit Price at Time (INR)',
      'Reason',
    ];
    const rows = productAnalytics.periodMovements.map((m) => [
      formatDateTime(m.createdAt),
      m.sku,
      m.itemName,
      m.type,
      m.quantityDelta,
      m.previousQty,
      m.newQty,
      m.unit,
      m.unitPriceAtTime,
      m.reason,
    ]);
    triggerCsvDownload(`voicedesk-stock-movements-${startKey}-to-${endKey}.csv`, headers, rows);
    setExportNote(
      `Exported ${rows.length} stock movement${rows.length === 1 ? '' : 's'} for ${rangeLabel}.`
    );
  };

  const animatedPeriodSales = useAnimatedNumber(loading ? 0 : periodStats.sales);
  const animatedPeriodCollected = useAnimatedNumber(loading ? 0 : periodStats.collected);
  const animatedNetCredit = useAnimatedNumber(loading ? 0 : periodStats.netCreditChange);
  const animatedOutstanding = useAnimatedNumber(
    loading ? 0 : customerInsights.totalOutstandingUdhaar
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl">
          <LoadingSkeleton rows={5} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Controls Header: Date Range + Real CSV Exports */}
      <section
        aria-label="Analytics Controls and Report Exports"
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">
                {isDemoDataset ? 'Sample Demo Dataset' : 'Live Store Ledger'}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>{shop?.name || 'Sharma Kirana & General Store'}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="tabular-nums">{rangeLabel}</span>
            </div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 mt-1">
              Business Intelligence & Financial Reports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live sales, cashflow, udhaar exposure, customer activity, and inventory insights computed directly from persisted ledger records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportSalesCsv}
              className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              <span>Sales CSV ({periodStats.currentTx.length})</span>
            </button>
            <button
              type="button"
              onClick={handleExportKhataCsv}
              className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600" />
              <span>Khata CSV ({customers.length})</span>
            </button>
            <button
              type="button"
              onClick={handleExportInventoryCsv}
              className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              <span>Inventory CSV ({inventory.length})</span>
            </button>
          </div>
        </div>

        {/* Date Range + Report Section Focus Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 max-w-full">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: '7 Days' },
                  { id: '30d', label: '30 Days' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setRangePreset(preset.id);
                    setHoveredBucketId(null);
                    setHoveredCreditBucketId(null);
                  }}
                  className={`vd-pressable px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    rangePreset === preset.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {rangePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <input
                  aria-label="Report start date"
                  type="date"
                  value={customStart}
                  max={todayKey}
                  onChange={(e) => e.target.value && setCustomStart(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs font-mono text-slate-800 focus:bg-white focus:border-teal-600 focus:outline-none"
                />
                <span className="text-slate-400">to</span>
                <input
                  aria-label="Report end date"
                  type="date"
                  value={customEnd}
                  max={todayKey}
                  onChange={(e) => e.target.value && setCustomEnd(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs font-mono text-slate-800 focus:bg-white focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'All Reports' },
                { id: 'sales', label: 'Sales & Payments' },
                { id: 'credit', label: 'Credit & Customers' },
                { id: 'inventory', label: 'Products & Ledger' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReportFocus(tab.id)}
                className={`vd-pressable px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  reportFocus === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {exportNote && (
          <div className="vd-animate-view text-xs text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg px-3.5 py-2 flex items-center justify-between gap-2">
            <span>{exportNote}</span>
            <button
              type="button"
              onClick={() => setExportNote(null)}
              className="text-teal-700 hover:text-teal-900 font-medium"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Period Financial Summary Strip */}
      <section
        aria-label="Period Financial KPIs"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Period Gross Sales</span>
            {periodStats.salesDeltaPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-mono font-medium tabular-nums ${
                  periodStats.salesDeltaPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {periodStats.salesDeltaPct >= 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5" />
                )}
                {Math.abs(periodStats.salesDeltaPct)}%
              </span>
            )}
          </div>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {formatINR(animatedPeriodSales)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {periodStats.priorSales > 0
              ? `vs ${formatINR(periodStats.priorSales)} prior period`
              : `${periodStats.salesCount} active sale bill${periodStats.salesCount === 1 ? '' : 's'}`}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <span className="text-xs font-medium text-slate-500">Payments Collected</span>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1.5">
            {formatINR(animatedPeriodCollected)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {periodStats.sales > 0
              ? `${periodStats.collectionRatePct}% upfront · ${formatINR(periodStats.settlements)} khata settled`
              : `${formatINR(periodStats.settlements)} khata settled`}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <span className="text-xs font-medium text-slate-500">Net Credit / Udhaar Flow</span>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-1.5 ${
              periodStats.netCreditChange > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {animatedNetCredit > 0 ? '+' : ''}
            {formatINR(animatedNetCredit)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatINR(periodStats.udhaarAdded)} added vs {formatINR(periodStats.settlements)} recovered
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <span className="text-xs font-medium text-slate-500">Store-Wide Outstanding</span>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {formatINR(animatedOutstanding)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Avg bill {formatINR(periodStats.avgBillValue)} · {customerInsights.debtors.length} customers owe
          </p>
        </div>
      </section>

      {/* AI Business Analyst Panel */}
      <section
        aria-label="AI Business Analyst"
        className="vd-voice-surface rounded-xl border p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-teal-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="font-medium">AI Business Analyst</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-slate-300">{rangeLabel}</span>
            </div>
            <h3 className="font-display text-lg font-semibold text-white mt-1">
              Natural-Language Performance & Risk Analysis
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Combines exact ledger comparisons with optional Gemini analysis. Estimates and AI commentary are labeled separately from verified accounting totals.
            </p>
          </div>

          <button
            type="button"
            disabled={loadingBrief}
            onClick={() => void handleGenerateBrief()}
            className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-teal-500 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {loadingBrief ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analyzing {rangePreset === 'today' ? 'Today' : `${dayCount}d`}...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>{brief ? 'Refresh AI Brief' : 'Generate AI Analyst Brief'}</span>
              </>
            )}
          </button>
        </div>

        {/* Deterministic Verified Ledger Signals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#26334D]">
          {verifiedSignals.map((sig) => (
            <div
              key={sig.label}
              className="rounded-lg bg-white/5 border border-white/10 px-4 py-3 space-y-1"
            >
              <p
                className={`text-xs font-semibold ${
                  sig.tone === 'warning'
                    ? 'text-amber-300'
                    : sig.tone === 'success'
                      ? 'text-emerald-300'
                      : 'text-teal-300'
                }`}
              >
                {sig.label}
              </p>
              <p className="text-xs text-slate-200 leading-relaxed">{sig.text}</p>
            </div>
          ))}
        </div>

        {briefError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-400/40 bg-red-950/50 px-4 py-3 text-xs text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{briefError}</span>
          </div>
        )}

        {brief && (
          <div className="vd-animate-view border-t border-[#26334D] pt-4 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs text-slate-400">
                  Gemini Analyst Brief ({brief.periodLabel || rangeLabel}) · Interpretive Summary
                </p>
                {brief.periodLabel && brief.periodLabel !== rangeLabel && (
                  <p className="text-xs text-amber-300 mt-0.5">
                    This brief was generated for {brief.periodLabel}. Click Refresh AI Brief to update for {rangeLabel}.
                  </p>
                )}
                <p className="text-base font-medium text-teal-300 mt-1">{brief.headline}</p>
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                Generated {formatDateTime(brief.generatedAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-300 mb-2">
                  Period Observations
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-200 list-disc pl-4">
                  {brief.observations.map((obs) => (
                    <li key={obs}>{obs}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-300 mb-2">
                  Recommended Follow-Ups
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-200 list-disc pl-4">
                  {brief.actionItems.map((act) => (
                    <li key={act}>{act}</li>
                  ))}
                </ul>
              </div>
            </div>

            {brief.estimatesAndLimitations && brief.estimatesAndLimitations.length > 0 && (
              <div className="rounded-lg border border-amber-400/30 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200 space-y-1">
                <p className="font-semibold text-amber-300">
                  Estimates & Scope Notes (Not Audited Financial Statements)
                </p>
                {brief.estimatesAndLimitations.map((note) => (
                  <p key={note}>· {note}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* SECTION 1: Revenue Trends & Payment Mode Breakdown */}
      {(reportFocus === 'all' || reportFocus === 'sales') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Primary Wide Revenue & Sales Comparison Chart */}
          <section
            aria-label="Revenue and Collections Trend Chart"
            className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-teal-600" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Revenue & Collections Trend ({rangeLabel})
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hover or tap any bar group to inspect exact sales, cash/UPI collected, and udhaar extended.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-800 inline-block" />
                  <span>Billed Sales</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-teal-600 inline-block" />
                  <span>Collected</span>
                </span>
              </div>
            </div>

            {/* Interactive Readout Strip */}
            <div className="rounded-lg bg-[#F8F8F6] border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              {activeBucket ? (
                <>
                  <span className="font-semibold text-slate-900">
                    Window: {activeBucket.label}
                  </span>
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span className="text-slate-800">
                      Sales: <strong>{formatINR(activeBucket.sales)}</strong>
                    </span>
                    <span className="text-teal-700">
                      Collected: <strong>{formatINR(activeBucket.collected)}</strong>
                    </span>
                    <span className="text-amber-700">
                      Udhaar: <strong>{formatINR(activeBucket.udhaarAdded)}</strong>
                    </span>
                    <span className="text-slate-500">
                      {activeBucket.txCount} tx
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-slate-600">
                    Period Totals ({chartBuckets.length} bucket{chartBuckets.length === 1 ? '' : 's'})
                  </span>
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span className="text-slate-800">
                      Sales: <strong>{formatINR(periodStats.sales)}</strong>
                    </span>
                    <span className="text-teal-700">
                      Collected: <strong>{formatINR(periodStats.collected)}</strong>
                    </span>
                    <span className="text-amber-700">
                      Credit: <strong>{formatINR(periodStats.udhaarAdded)}</strong>
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 640 225"
                className="w-full min-w-[440px] h-56 overflow-visible"
                role="img"
                aria-label="Revenue and collections grouped bar chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 185 - ratio * 155;
                  const val = Math.round(maxTrendVal * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1="54"
                        y1={y}
                        x2="626"
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x="46"
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        ₹{val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                      </text>
                    </g>
                  );
                })}

                {chartBuckets.map((bucket, idx) => {
                  const slotWidth = 560 / Math.max(chartBuckets.length, 1);
                  const centerX = 60 + idx * slotWidth + slotWidth / 2;
                  const barW = Math.min(18, Math.max(8, slotWidth * 0.28));
                  const salesH = bucket.sales > 0 ? Math.max(4, (bucket.sales / maxTrendVal) * 155) : 2;
                  const collH = bucket.collected > 0 ? Math.max(4, (bucket.collected / maxTrendVal) * 155) : 2;
                  const isHovered = hoveredBucketId === bucket.id;

                  return (
                    <g
                      key={bucket.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredBucketId(bucket.id)}
                      onMouseLeave={() => setHoveredBucketId(null)}
                      onClick={() =>
                        setHoveredBucketId((curr) => (curr === bucket.id ? null : bucket.id))
                      }
                    >
                      <rect
                        x={centerX - slotWidth / 2 + 2}
                        y={20}
                        width={slotWidth - 4}
                        height={180}
                        rx="6"
                        className={isHovered ? 'fill-slate-100/80' : 'fill-transparent'}
                      />
                      <rect
                        x={centerX - barW - 2}
                        y={185 - salesH}
                        width={barW}
                        height={salesH}
                        rx="3"
                        className={bucket.sales > 0 ? 'fill-slate-800' : 'fill-slate-200'}
                      />
                      <rect
                        x={centerX + 2}
                        y={185 - collH}
                        width={barW}
                        height={collH}
                        rx="3"
                        className={bucket.collected > 0 ? 'fill-teal-600' : 'fill-slate-200'}
                      />
                      <text
                        x={centerX}
                        y={206}
                        textAnchor="middle"
                        className={`text-[11px] font-medium ${
                          isHovered ? 'fill-teal-700' : 'fill-slate-500'
                        }`}
                      >
                        {bucket.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Period-over-Period Sales & Collections Comparison */}
            <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">Billed Sales vs. Prior Period</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatINR(periodStats.sales)} vs. {formatINR(periodStats.priorSales)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-slate-800"
                    style={{
                      width: `${
                        Math.max(periodStats.sales, periodStats.priorSales) > 0
                          ? Math.round(
                              (periodStats.sales /
                                Math.max(periodStats.sales, periodStats.priorSales)) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">Collected vs. Prior Period</span>
                  <span className="font-mono tabular-nums text-teal-700">
                    {formatINR(periodStats.collected)} vs. {formatINR(periodStats.priorCollected)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-600"
                    style={{
                      width: `${
                        Math.max(periodStats.collected, periodStats.priorCollected) > 0
                          ? Math.round(
                              (periodStats.collected /
                                Math.max(periodStats.collected, periodStats.priorCollected)) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Payment Method & Credit Mix Donut */}
          <section
            aria-label="Payment Methods Breakdown"
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
          >
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Payment Methods & Credit Mix
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume distribution across {rangeLabel}.
              </p>
            </div>

            {paymentBreakdown.totalVolume === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No payment volume recorded in this date window.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-center">
                  <svg viewBox="0 0 180 180" className="w-40 h-40" role="img" aria-label="Payment method mix donut chart">
                    <circle
                      cx="90"
                      cy="90"
                      r="64"
                      fill="none"
                      stroke="#F1F5F9"
                      strokeWidth="22"
                    />
                    {(() => {
                      const circumference = 2 * Math.PI * 64;
                      let cumulativeOffset = 0;
                      return paymentBreakdown.segments.map((seg) => {
                        if (seg.amount <= 0) return null;
                        const dash = (seg.amount / paymentBreakdown.totalVolume) * circumference;
                        const offset = cumulativeOffset;
                        cumulativeOffset += dash;
                        const isSelected = selectedPaymentId === seg.id;
                        return (
                          <circle
                            key={seg.id}
                            cx="90"
                            cy="90"
                            r="64"
                            fill="none"
                            stroke={seg.stroke}
                            strokeWidth={isSelected ? 26 : 22}
                            strokeDasharray={`${dash} ${circumference}`}
                            strokeDashoffset={-offset}
                            transform="rotate(-90 90 90)"
                            className="cursor-pointer transition-all"
                            onMouseEnter={() => setSelectedPaymentId(seg.id)}
                            onMouseLeave={() => setSelectedPaymentId(null)}
                            onClick={() =>
                              setSelectedPaymentId((curr) => (curr === seg.id ? null : seg.id))
                            }
                          />
                        );
                      });
                    })()}
                    <text
                      x="90"
                      y="85"
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-medium"
                    >
                      {selectedPaymentId
                        ? paymentBreakdown.segments.find((s) => s.id === selectedPaymentId)?.label
                        : 'Total Volume'}
                    </text>
                    <text
                      x="90"
                      y="104"
                      textAnchor="middle"
                      className="fill-slate-900 font-mono text-sm font-semibold"
                    >
                      {formatINR(
                        selectedPaymentId
                          ? paymentBreakdown.segments.find((s) => s.id === selectedPaymentId)
                              ?.amount ?? 0
                          : paymentBreakdown.totalVolume
                      )}
                    </text>
                  </svg>
                </div>

                <div className="space-y-3">
                  {paymentBreakdown.segments.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onMouseEnter={() => setSelectedPaymentId(row.id)}
                      onMouseLeave={() => setSelectedPaymentId(null)}
                      onClick={() =>
                        setSelectedPaymentId((curr) => (curr === row.id ? null : row.id))
                      }
                      className={`w-full text-left rounded-lg px-2 py-1 transition-colors ${
                        selectedPaymentId === row.id ? 'bg-slate-50' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                          <span className={`h-2.5 w-2.5 rounded-xs ${row.dotClass}`} />
                          <span>{row.label}</span>
                          <span className="text-slate-400 font-normal">({row.count})</span>
                        </span>
                        <span className="font-mono text-slate-900 tabular-nums">
                          {formatINR(row.amount)} ({row.pct}%)
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* SECTION 2: Credit / Udhaar Trends & Customer Insights */}
      {(reportFocus === 'all' || reportFocus === 'credit') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Credit Trend Chart + Top Debtors */}
          <section
            aria-label="Credit and Udhaar Trends"
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-amber-600" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Credit / Udhaar Flow Trend
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  New credit extended vs. khata settlements recovered across {rangeLabel}.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 inline-block" />
                  <span>Udhaar Given</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 inline-block" />
                  <span>Settled</span>
                </span>
              </div>
            </div>

            {activeCreditBucket && (
              <div className="rounded-lg bg-[#F8F8F6] border border-slate-200 px-3.5 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">{activeCreditBucket.label}</span>
                <span className="font-mono tabular-nums text-slate-700">
                  Udhaar: {formatINR(activeCreditBucket.udhaarAdded)} · Settled:{' '}
                  {formatINR(activeCreditBucket.settlements)}
                </span>
              </div>
            )}

            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 520 175"
                className="w-full min-w-[360px] h-44 overflow-visible"
                role="img"
                aria-label="Credit given versus settlements bar chart"
              >
                {[0, 0.5, 1].map((ratio) => {
                  const y = 140 - ratio * 115;
                  const val = Math.round(maxCreditVal * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1="48"
                        y1={y}
                        x2="508"
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x="42"
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        ₹{val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                      </text>
                    </g>
                  );
                })}

                {chartBuckets.map((bucket, idx) => {
                  const slotWidth = 450 / Math.max(chartBuckets.length, 1);
                  const centerX = 55 + idx * slotWidth + slotWidth / 2;
                  const barW = Math.min(15, Math.max(7, slotWidth * 0.28));
                  const udhaarH =
                    bucket.udhaarAdded > 0
                      ? Math.max(4, (bucket.udhaarAdded / maxCreditVal) * 115)
                      : 2;
                  const settH =
                    bucket.settlements > 0
                      ? Math.max(4, (bucket.settlements / maxCreditVal) * 115)
                      : 2;

                  return (
                    <g
                      key={bucket.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredCreditBucketId(bucket.id)}
                      onMouseLeave={() => setHoveredCreditBucketId(null)}
                      onClick={() =>
                        setHoveredCreditBucketId((curr) =>
                          curr === bucket.id ? null : bucket.id
                        )
                      }
                    >
                      <rect
                        x={centerX - barW - 1.5}
                        y={140 - udhaarH}
                        width={barW}
                        height={udhaarH}
                        rx="2"
                        className={
                          bucket.udhaarAdded > 0 ? 'fill-amber-500' : 'fill-slate-200'
                        }
                      />
                      <rect
                        x={centerX + 1.5}
                        y={140 - settH}
                        width={barW}
                        height={settH}
                        rx="2"
                        className={
                          bucket.settlements > 0 ? 'fill-emerald-600' : 'fill-slate-200'
                        }
                      />
                      <text
                        x={centerX}
                        y={160}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-medium"
                      >
                        {bucket.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-700">
                  Highest Outstanding Khata Accounts
                </h4>
                <span className="text-xs text-slate-400">
                  Store Total {formatINR(customerInsights.totalOutstandingUdhaar)}
                </span>
              </div>
              {customerInsights.debtors.length === 0 ? (
                <p className="text-xs text-slate-500">All customer accounts are currently settled.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {customerInsights.debtors.slice(0, 4).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onNavigateToKhata(c.id)}
                      className="w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 rounded-md px-1.5 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{c.name}</p>
                        <p className="text-xs text-slate-500">
                          {c.phone || 'No phone on file'} · Last {formatShortDate(c.lastTransactionAt)}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-amber-700 tabular-nums shrink-0">
                        <span>{formatINR(c.outstandingUdhaar)}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Customer Insights & Activity Report */}
          <section
            aria-label="Customer Insights and Activity"
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-teal-600" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Customer Activity & Concentration
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active buyers, repeat visits, and revenue share in {rangeLabel}.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {customerInsights.activeCount} / {customerInsights.totalCustomers} active
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-[#F8F8F6]/70">
              <div className="p-4">
                <p className="text-xs text-slate-500">Active Buyers</p>
                <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                  {customerInsights.activeCount}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Repeat Visits (2+)</p>
                <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                  {customerInsights.repeatBuyers}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Debtors</p>
                <p className="font-mono text-lg font-semibold text-amber-700 tabular-nums mt-0.5">
                  {customerInsights.debtors.length}
                </p>
              </div>
            </div>

            {customerInsights.activeCustomers.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No customer activity in this period"
                description="Expand the date range to 7 or 30 days to inspect customer purchase volume."
              />
            ) : (
              <div className="divide-y divide-slate-100 flex-1">
                {customerInsights.activeCustomers.slice(0, 6).map((cust) => {
                  const sharePct =
                    periodStats.sales > 0
                      ? Math.min(100, Math.round((cust.purchased / periodStats.sales) * 100))
                      : 0;
                  return (
                    <button
                      key={cust.customerId}
                      type="button"
                      onClick={() => onNavigateToKhata(cust.customerId)}
                      className="w-full px-6 py-3.5 text-left hover:bg-slate-50 transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {cust.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {cust.txCount} transaction{cust.txCount === 1 ? '' : 's'}
                            <span className="text-slate-300 mx-1.5">·</span>
                            Paid {formatINR(cust.paid)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatINR(cust.purchased)}
                          </p>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {sharePct}% of period sales
                          </p>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-teal-600"
                          style={{ width: `${Math.max(sharePct, cust.purchased > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SECTION 3: Product Performance, Inventory Insights & Transaction Activity */}
      {(reportFocus === 'all' || reportFocus === 'inventory') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Product Performance & Inventory Insights */}
          <section
            aria-label="Product Performance and Inventory Insights"
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-teal-600" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Product Performance & Stock Risk
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bill-matched product revenue (estimated) paired with live shelf levels.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToInventory}
                className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
              >
                Open Inventory →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-[#F8F8F6]/70">
              <div className="p-4">
                <p className="text-xs text-slate-500">Catalog Retail Value</p>
                <p className="font-mono text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(productAnalytics.totalInventoryValue)}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Low / Out SKUs</p>
                <p
                  className={`font-mono text-base font-semibold tabular-nums mt-0.5 ${
                    productAnalytics.lowStockItems.length > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {productAnalytics.lowStockItems.length} / {inventory.length}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Stock Movements</p>
                <p className="font-mono text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                  {productAnalytics.periodMovements.length}
                </p>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Matched Sales Performance (Estimates)
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    From bill descriptions
                  </span>
                </div>

                {productAnalytics.performers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    No sale bills in {rangeLabel} explicitly mention catalog product keywords.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {productAnalytics.performers.slice(0, 5).map(({ item, mentions, estimatedRevenue }) => {
                      const isLow = item.stockQty <= item.lowStockThreshold;
                      return (
                        <div key={item.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="font-medium text-slate-900 truncate">
                                {item.name}
                              </span>
                              {isLow && (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-medium whitespace-nowrap">
                                  <AlertTriangle className="h-3 w-3" />
                                  <span>{item.stockQty} left</span>
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                              ~{formatINR(estimatedRevenue)} ({mentions} bill{mentions === 1 ? '' : 's'})
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isLow ? 'bg-amber-500' : 'bg-teal-600'
                              }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(
                                    6,
                                    periodStats.sales > 0
                                      ? Math.round((estimatedRevenue / periodStats.sales) * 100)
                                      : 20
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {productAnalytics.lowStockItems.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Reorder Watchlist
                  </h4>
                  <div className="divide-y divide-slate-100">
                    {productAnalytics.lowStockItems.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-medium text-slate-900">{item.name}</span>
                          <span className="font-mono text-slate-400 ml-2">{item.sku}</span>
                        </div>
                        <span className="font-mono font-semibold text-amber-700 tabular-nums">
                          {item.stockQty} / {item.lowStockThreshold} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Stock Movements ({productAnalytics.periodMovements.length})
                  </h4>
                  {productAnalytics.periodMovements.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportMovementsCsv}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
                    >
                      <Download className="h-3 w-3" />
                      <span>Movements CSV</span>
                    </button>
                  )}
                </div>
                {productAnalytics.periodMovements.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No stock adjustments or restocks recorded in {rangeLabel}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {productAnalytics.periodMovements.slice(0, 4).map((mov) => (
                      <div
                        key={mov.id}
                        className="py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {mov.itemName}{' '}
                            <span className="text-slate-400 font-normal capitalize">
                              · {mov.type}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{mov.reason}</p>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <span
                            className={`font-semibold ${
                              mov.quantityDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}{' '}
                            {mov.unit}
                          </span>
                          <p className="text-[11px] text-slate-400">
                            {formatShortTime(mov.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Transaction Activity Report */}
          <section
            aria-label="Transaction Activity Report"
            className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ReceiptText className="h-4 w-4 text-teal-600" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Transaction Activity ({periodStats.currentTx.length})
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bill status summary and recent ledger entries in {rangeLabel}.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToTransactions}
                className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
              >
                Full Ledger →
              </button>
            </div>

            {/* Status Count Strip */}
            <div className="px-6 py-3 border-b border-slate-200 bg-[#F8F8F6]/70 flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
              <span>
                Paid: <strong className="text-emerald-700">{periodStats.statusCounts.paid}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                Partial: <strong className="text-amber-700">{periodStats.statusCounts.partial}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                Full Udhaar: <strong className="text-red-700">{periodStats.statusCounts.udhaar}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                Settled: <strong className="text-teal-700">{periodStats.statusCounts.settled}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                Reversed: <strong className="text-slate-700">{periodStats.statusCounts.reversed}</strong>
              </span>
            </div>

            {periodStats.currentTx.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No transactions in selected range"
                description="Select 7 Days or 30 Days above, or record a new transaction in Voice AI Studio."
              />
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {periodStats.currentTx.slice(0, 12).map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onSelectTransaction(tx)}
                    className="w-full px-6 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {tx.customerName}
                        </span>
                        <span className="font-mono text-xs text-slate-400">
                          {tx.receiptNumber}
                        </span>
                        <StatusLabel
                          tone={
                            tx.status === 'paid' || tx.status === 'settled'
                              ? 'success'
                              : tx.status === 'partial'
                                ? 'warning'
                                : tx.status === 'udhaar'
                                  ? 'danger'
                                  : 'neutral'
                          }
                          label={
                            tx.status === 'paid'
                              ? 'Paid'
                              : tx.status === 'settled'
                                ? 'Settled'
                                : tx.status === 'partial'
                                  ? 'Partial'
                                  : tx.status === 'udhaar'
                                    ? 'Udhaar'
                                    : 'Reversed'
                          }
                        />
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {tx.description} · {formatShortTime(tx.createdAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <p className="text-sm font-semibold text-slate-900">
                        {formatINR(tx.type === 'settlement' ? tx.paidAmount : tx.totalAmount)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatPaymentModeLabel(tx.paymentMode)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {activities.length > 0 && (
              <div className="px-6 py-3 border-t border-slate-100 bg-[#F8F8F6]/50 text-xs text-slate-500 flex items-center justify-between">
                <span>Latest store activity: {activities[0]?.title}</span>
                <span className="tabular-nums">{formatShortTime(activities[0]?.createdAt)}</span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Honest Analytics Methodology & Limitations Footer */}
      <section
        aria-label="Analytics Methodology and Limitations"
        className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-start gap-3 text-xs text-slate-600"
      >
        <Info className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-slate-800">
            Data Accuracy & Reporting Boundaries
          </p>
          <p className="leading-relaxed">
            Sales totals, cash/UPI/bank collections, khata balances, and stock movement counts are computed directly from persisted ledger records. Product performance shares are estimated by matching bill descriptions to SKU names (individual SKU line quantities and wholesale purchase costs/profit margins are not tracked yet).
          </p>
        </div>
      </section>
    </div>
  );
}
