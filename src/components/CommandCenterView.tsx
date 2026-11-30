import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Info,
  Loader2,
  Mic,
  Package,
  PackagePlus,
  PenLine,
  ReceiptText,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  formatDateTime,
  formatINR,
  formatPaymentModeLabel,
  formatShortTime,
} from '../lib/format.ts';
import { useAnimatedNumber } from '../lib/useAnimatedNumber.ts';
import type {
  ActivityEvent,
  BusinessInsightsBrief,
  Customer,
  DashboardMetrics,
  InventoryItem,
  ShopProfile,
  Transaction,
  VoiceDeskStateResponse,
} from '../types/voicedesk.ts';
import {
  EmptyState,
  LoadingSkeleton,
  ModalDialog,
  StatusLabel,
  type StatusTone,
} from './ui/LayoutPrimitives.tsx';

export type ChartTimeFilter = 'today' | '7d' | '30d';

interface CommandCenterViewProps {
  shop: ShopProfile | null;
  metrics: DashboardMetrics | null;
  customers: Customer[];
  transactions: Transaction[];
  inventory: InventoryItem[];
  activities: ActivityEvent[];
  loading: boolean;
  isDemoDataset: boolean;
  liveTransactionCount: number;
  onOpenVoiceStudio: () => void;
  onOpenManualSale: (customer?: Customer) => void;
  onOpenReceivePayment: (customer?: Customer) => void;
  onOpenKhata: (customerId?: string) => void;
  onOpenInventory: () => void;
  onOpenTransactions: () => void;
  onOpenInsights: () => void;
  onOpenActivity: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onStateUpdated: (state: VoiceDeskStateResponse, toastTitle?: string) => void;
}

interface StructuredInsight {
  id: string;
  priority: 'High' | 'Attention' | 'Opportunity' | 'Info';
  observation: string;
  whyItMatters: string;
  actionLabel?: string;
  onAction?: () => void;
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

function getGreeting(): string {
  const hourStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(new Date());
  const hour = Number(hourStr);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getOwnerGreetingName(shop: ShopProfile | null): string {
  const raw = shop?.ownerName?.trim();
  if (!raw) return 'there';
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return parts[parts.length - 1];
  }
  return parts[0] ?? 'there';
}

function formatIndiaFullDate(): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());
}

function formatShortDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function getTransactionStatusDisplay(tx: Transaction): { tone: StatusTone; label: string } {
  switch (tx.status) {
    case 'paid':
      return { tone: 'success', label: 'Paid' };
    case 'partial':
      return { tone: 'warning', label: 'Partial' };
    case 'udhaar':
      return { tone: 'danger', label: 'Udhaar' };
    case 'settled':
      return { tone: 'accent', label: 'Settled' };
    case 'reversed':
      return { tone: 'neutral', label: 'Reversed' };
    default:
      return { tone: 'neutral', label: tx.status };
  }
}

export function CommandCenterView({
  shop,
  metrics,
  customers,
  transactions,
  inventory,
  activities,
  loading,
  isDemoDataset,
  liveTransactionCount,
  onOpenVoiceStudio,
  onOpenManualSale,
  onOpenReceivePayment,
  onOpenKhata,
  onOpenInventory,
  onOpenTransactions,
  onOpenInsights,
  onOpenActivity,
  onSelectTransaction,
  onStateUpdated,
}: CommandCenterViewProps) {
  const todayKey = useMemo(() => getIndiaDateKey(new Date()), []);
  const yesterdayKey = useMemo(
    () => getIndiaDateKey(new Date(Date.now() - 86400_000)),
    []
  );

  const [chartFilter, setChartFilter] = useState<ChartTimeFilter>('7d');
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);

  const [aiBrief, setAiBrief] = useState<BusinessInsightsBrief | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  // Real modal states for Quick Actions: Add Product & Add Customer
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('Staples');
  const [prodUnit, setProdUnit] = useState('pack');
  const [prodPrice, setProdPrice] = useState('');
  const [prodQty, setProdQty] = useState('');
  const [prodThreshold, setProdThreshold] = useState('5');
  const [prodError, setProdError] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custError, setCustError] = useState<string | null>(null);
  const [savingCustomer, setSavingCustomer] = useState(false);

  // 1. Today vs Yesterday real performance comparison
  const todaySummary = useMemo(() => {
    let todaySales = 0;
    let todayCollected = 0;
    let todaySalesCount = 0;
    let todaySettlementCount = 0;

    let yesterdaySales = 0;
    let yesterdayCollected = 0;
    let yesterdayTxCount = 0;

    for (const tx of transactions) {
      const k = getIndiaDateKey(tx.createdAt);
      if (k === todayKey) {
        todayCollected += tx.paidAmount;
        if (tx.type === 'settlement') {
          if (tx.status !== 'reversed') todaySettlementCount += 1;
        } else if (tx.type === 'reversal') {
          todaySales += tx.totalAmount;
        } else {
          todaySales += tx.totalAmount;
          if (tx.status !== 'reversed') todaySalesCount += 1;
        }
      } else if (k === yesterdayKey) {
        yesterdayCollected += tx.paidAmount;
        if (tx.type === 'settlement') {
          if (tx.status !== 'reversed') yesterdayTxCount += 1;
        } else if (tx.type === 'reversal') {
          yesterdaySales += tx.totalAmount;
        } else {
          yesterdaySales += tx.totalAmount;
          if (tx.status !== 'reversed') yesterdayTxCount += 1;
        }
      }
    }

    const safeTodaySales = Math.max(0, Math.round(todaySales * 100) / 100);
    const safeTodayCollected = Math.max(0, Math.round(todayCollected * 100) / 100);
    const safeYesterdaySales = Math.max(0, Math.round(yesterdaySales * 100) / 100);
    const safeYesterdayCollected = Math.max(0, Math.round(yesterdayCollected * 100) / 100);
    const todayTxCount = todaySalesCount + todaySettlementCount;

    return {
      todaySales: safeTodaySales,
      todayCollected: safeTodayCollected,
      todaySalesCount,
      todaySettlementCount,
      todayTxCount,
      salesDeltaPct:
        safeYesterdaySales > 0
          ? Math.round(((safeTodaySales - safeYesterdaySales) / safeYesterdaySales) * 100)
          : null,
      collectedDeltaPct:
        safeYesterdayCollected > 0
          ? Math.round(
              ((safeTodayCollected - safeYesterdayCollected) / safeYesterdayCollected) * 100
            )
          : null,
      txDelta: yesterdayTxCount > 0 ? todayTxCount - yesterdayTxCount : null,
      yesterdaySales: safeYesterdaySales,
    };
  }, [transactions, todayKey, yesterdayKey]);

  // 2. Date range filtering for Sales Performance Chart & Cash Flow Breakdown
  const { startKey, endKey, rangeLabel, dayCount } = useMemo(() => {
    const nowMs = Date.now();
    if (chartFilter === 'today') {
      return {
        startKey: todayKey,
        endKey: todayKey,
        rangeLabel: 'Today',
        dayCount: 1,
      };
    }
    if (chartFilter === '7d') {
      return {
        startKey: getIndiaDateKey(new Date(nowMs - 6 * 86400_000)),
        endKey: todayKey,
        rangeLabel: 'Last 7 Days',
        dayCount: 7,
      };
    }
    return {
      startKey: getIndiaDateKey(new Date(nowMs - 29 * 86400_000)),
      endKey: todayKey,
      rangeLabel: 'Last 30 Days',
      dayCount: 30,
    };
  }, [chartFilter, todayKey]);

  const { filteredTx, periodSales, periodCollected, periodUdhaar } = useMemo(() => {
    const startMs = new Date(`${startKey}T00:00:00+05:30`).getTime();
    const endMs = new Date(`${endKey}T23:59:59.999+05:30`).getTime();

    const active: Transaction[] = [];
    let sales = 0;
    let collected = 0;
    let udhaar = 0;

    for (const tx of transactions) {
      const t = new Date(tx.createdAt).getTime();
      if (t >= startMs && t <= endMs) {
        active.push(tx);
        collected += tx.paidAmount;
        if (tx.type !== 'settlement') {
          sales += tx.totalAmount;
          udhaar += tx.udhaarAmount;
        }
      }
    }

    return {
      filteredTx: active,
      periodSales: Math.max(0, Math.round(sales * 100) / 100),
      periodCollected: Math.max(0, Math.round(collected * 100) / 100),
      periodUdhaar: Math.max(0, Math.round(udhaar * 100) / 100),
    };
  }, [transactions, startKey, endKey]);

  // 3. Chart buckets for Today (hourly windows), 7 Days (daily), 30 Days (3-day buckets)
  const chartBuckets = useMemo(() => {
    if (chartFilter === 'today') {
      const slots = [
        { label: '06-10', startH: 6, endH: 10, sales: 0, collected: 0, udhaar: 0 },
        { label: '10-13', startH: 10, endH: 13, sales: 0, collected: 0, udhaar: 0 },
        { label: '13-16', startH: 13, endH: 16, sales: 0, collected: 0, udhaar: 0 },
        { label: '16-19', startH: 16, endH: 19, sales: 0, collected: 0, udhaar: 0 },
        { label: '19-22', startH: 19, endH: 22, sales: 0, collected: 0, udhaar: 0 },
        { label: '22-06', startH: 22, endH: 24, sales: 0, collected: 0, udhaar: 0 },
      ];
      for (const tx of filteredTx) {
        const hourStr = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          hour12: false,
        }).format(new Date(tx.createdAt));
        const h = Number(hourStr);
        const slot =
          slots.find((s) => h >= s.startH && h < s.endH) ?? slots[slots.length - 1];
        if (tx.type !== 'settlement') {
          slot.sales += tx.totalAmount;
          slot.udhaar += tx.udhaarAmount;
        }
        slot.collected += tx.paidAmount;
      }
      return slots.map((slot) => ({
        ...slot,
        sales: Math.max(0, slot.sales),
        collected: Math.max(0, slot.collected),
        udhaar: Math.max(0, slot.udhaar),
      }));
    }

    const stepDays = dayCount > 14 ? 3 : 1;
    const endDate = new Date(`${endKey}T00:00:00Z`);
    const buckets: Array<{
      label: string;
      startKey: string;
      endKey: string;
      sales: number;
      collected: number;
      udhaar: number;
    }> = [];

    if (stepDays === 1) {
      for (let i = dayCount - 1; i >= 0; i--) {
        const d = new Date(endDate.getTime() - i * 86400_000);
        const key = d.toISOString().slice(0, 10);
        buckets.push({
          label: formatShortDay(key),
          startKey: key,
          endKey: key,
          sales: 0,
          collected: 0,
          udhaar: 0,
        });
      }
    } else {
      const startDate = new Date(`${startKey}T00:00:00Z`);
      let cursor = startDate.getTime();
      const endMs = endDate.getTime();
      while (cursor <= endMs) {
        const bStart = new Date(cursor).toISOString().slice(0, 10);
        const bEndMs = Math.min(endMs, cursor + (stepDays - 1) * 86400_000);
        const bEnd = new Date(bEndMs).toISOString().slice(0, 10);
        buckets.push({
          label: formatShortDay(bStart),
          startKey: bStart,
          endKey: bEnd,
          sales: 0,
          collected: 0,
          udhaar: 0,
        });
        cursor = bEndMs + 86400_000;
      }
    }

    for (const tx of filteredTx) {
      const k = getIndiaDateKey(tx.createdAt);
      const bucket = buckets.find((b) => k >= b.startKey && k <= b.endKey);
      if (bucket) {
        if (tx.type !== 'settlement') {
          bucket.sales += tx.totalAmount;
          bucket.udhaar += tx.udhaarAmount;
        }
        bucket.collected += tx.paidAmount;
      }
    }

    return buckets.map((b) => ({
      ...b,
      sales: Math.max(0, b.sales),
      collected: Math.max(0, b.collected),
      udhaar: Math.max(0, b.udhaar),
    }));
  }, [chartFilter, filteredTx, dayCount, startKey, endKey]);

  const maxChartValue = useMemo(() => {
    const peak = Math.max(
      ...chartBuckets.map((b) => Math.max(b.sales, b.collected)),
      1000
    );
    return Math.ceil(peak / 500) * 500;
  }, [chartBuckets]);

  // 4. Cash Flow Breakdown
  const cashFlowBreakdown = useMemo(() => {
    let cash = 0;
    let upi = 0;
    let bank = 0;
    let udhaar = 0;

    for (const tx of filteredTx) {
      if (tx.paidAmount !== 0) {
        if (tx.paymentMode === 'upi') upi += tx.paidAmount;
        else if (tx.paymentMode === 'bank') bank += tx.paidAmount;
        else cash += tx.paidAmount;
      }
      if (tx.type !== 'settlement' && tx.udhaarAmount !== 0) {
        udhaar += tx.udhaarAmount;
      }
    }

    cash = Math.max(0, Math.round(cash * 100) / 100);
    upi = Math.max(0, Math.round(upi * 100) / 100);
    bank = Math.max(0, Math.round(bank * 100) / 100);
    udhaar = Math.max(0, Math.round(udhaar * 100) / 100);

    const totalVolume = cash + upi + bank + udhaar;
    const denom = totalVolume || 1;

    const baseSegments = [
      {
        id: 'cash',
        label: 'Cash Received',
        amount: cash,
        pct: Math.round((cash / denom) * 100),
        stroke: '#16A34A',
        dotClass: 'bg-emerald-600',
      },
      {
        id: 'upi',
        label: 'UPI Received',
        amount: upi,
        pct: Math.round((upi / denom) * 100),
        stroke: '#0D9488',
        dotClass: 'bg-teal-600',
      },
      {
        id: 'udhaar',
        label: 'Credit / Udhaar',
        amount: udhaar,
        pct: Math.round((udhaar / denom) * 100),
        stroke: '#D97706',
        dotClass: 'bg-amber-500',
      },
    ];

    if (bank > 0) {
      baseSegments.splice(2, 0, {
        id: 'bank',
        label: 'Bank / Other',
        amount: bank,
        pct: Math.round((bank / denom) * 100),
        stroke: '#334155',
        dotClass: 'bg-slate-700',
      });
    }

    return {
      totalVolume,
      segments: baseSegments,
    };
  }, [filteredTx]);

  // 5. Inventory Health Snapshot calculations
  const inventoryHealth = useMemo(() => {
    const totalProducts = inventory.length;
    const outOfStockItems = inventory.filter((i) => i.stockQty <= 0);
    const lowStockItems = inventory.filter(
      (i) => i.stockQty > 0 && i.stockQty <= i.lowStockThreshold
    );
    const attentionItems = [...outOfStockItems, ...lowStockItems].slice(0, 4);

    const status: { tone: StatusTone; label: string } =
      outOfStockItems.length > 0
        ? { tone: 'danger', label: 'Critical Restock Needed' }
        : lowStockItems.length > 0
          ? { tone: 'warning', label: 'Attention Needed' }
          : totalProducts > 0
            ? { tone: 'success', label: 'Healthy Stock' }
            : { tone: 'neutral', label: 'No Catalog Yet' };

    return {
      totalProducts,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
      attentionItems,
      status,
    };
  }, [inventory]);

  // 6. Customer Credit Snapshot
  const topDebtors = useMemo(
    () =>
      [...customers]
        .filter((c) => c.outstandingUdhaar > 0)
        .sort((a, b) => b.outstandingUdhaar - a.outstandingUdhaar)
        .slice(0, 4),
    [customers]
  );

  const recentCreditEntries = useMemo(
    () =>
      transactions
        .filter(
          (tx) =>
            tx.type !== 'reversal' &&
            tx.status !== 'reversed' &&
            (tx.udhaarAmount > 0 || tx.type === 'settlement')
        )
        .slice(0, 3),
    [transactions]
  );

  // 7. Data-derived AI Business Insights (with Priority, Why it Matters, and Action)
  const structuredInsights = useMemo<StructuredInsight[]>(() => {
    const items: StructuredInsight[] = [];

    if (inventoryHealth.outOfStockCount > 0 || inventoryHealth.lowStockCount > 0) {
      const sampleNames = inventoryHealth.attentionItems
        .slice(0, 2)
        .map((i) => `${i.name} (${i.stockQty} ${i.unit})`)
        .join(', ');
      items.push({
        id: 'ins-stock',
        priority: inventoryHealth.outOfStockCount > 0 ? 'High' : 'Attention',
        observation:
          inventoryHealth.outOfStockCount > 0
            ? `${inventoryHealth.outOfStockCount} product${
                inventoryHealth.outOfStockCount === 1 ? '' : 's'
              } out of stock and ${inventoryHealth.lowStockCount} running low (${sampleNames}).`
            : `${inventoryHealth.lowStockCount} product${
                inventoryHealth.lowStockCount === 1 ? '' : 's'
              } near reorder threshold (${sampleNames}).`,
        whyItMatters:
          'Running out of fast-moving staples during peak store hours causes missed daily basket sales.',
        actionLabel: 'View Inventory',
        onAction: onOpenInventory,
      });
    }

    const totalUdhaar = metrics?.totalOutstandingUdhaar ?? 0;
    if (totalUdhaar > 0 && topDebtors.length > 0) {
      const lead = topDebtors[0];
      const share = Math.round((lead.outstandingUdhaar / totalUdhaar) * 100);
      items.push({
        id: 'ins-udhaar',
        priority: share >= 40 ? 'High' : 'Attention',
        observation: `${lead.name} holds ${share}% (${formatINR(
          lead.outstandingUdhaar
        )}) of your ${formatINR(totalUdhaar)} pending customer credit.`,
        whyItMatters:
          'Following up on concentrated khata balances improves working capital for supplier restocking.',
        actionLabel: 'View Customer Khata',
        onAction: () => onOpenKhata(lead.id),
      });
    }

    if (periodSales > 0) {
      const upfrontPct = Math.round(
        (Math.min(periodCollected, periodSales) / periodSales) * 100
      );
      items.push({
        id: 'ins-collection',
        priority: upfrontPct >= 75 ? 'Opportunity' : 'Attention',
        observation: `${rangeLabel}: ${upfrontPct}% of billed volume (${formatINR(
          periodSales
        )}) was collected upfront across ${filteredTx.length} entries.`,
        whyItMatters:
          upfrontPct >= 75
            ? 'Strong immediate cash & UPI collection keeps daily counter liquidity healthy.'
            : 'Higher credit share increases reliance on manual khata collections later.',
        actionLabel: 'Open Business Insights',
        onAction: onOpenInsights,
      });
    } else {
      items.push({
        id: 'ins-empty',
        priority: 'Info',
        observation: `No bills recorded in the ${rangeLabel.toLowerCase()} window yet.`,
        whyItMatters:
          'Speaking sales into VoiceDesk immediately updates cash flow, inventory awareness, and customer khata.',
        actionLabel: 'Start Voice Command',
        onAction: onOpenVoiceStudio,
      });
    }

    if (todaySummary.salesDeltaPct !== null) {
      items.push({
        id: 'ins-pace',
        priority: todaySummary.salesDeltaPct >= 0 ? 'Opportunity' : 'Info',
        observation:
          todaySummary.salesDeltaPct >= 0
            ? `Today's sales (${formatINR(todaySummary.todaySales)}) are ${
                todaySummary.salesDeltaPct
              }% ahead of yesterday (${formatINR(todaySummary.yesterdaySales)}).`
            : `Today's sales (${formatINR(todaySummary.todaySales)}) are ${Math.abs(
                todaySummary.salesDeltaPct
              )}% behind yesterday (${formatINR(todaySummary.yesterdaySales)}).`,
        whyItMatters:
          'Tracking day-over-day billing pace helps spot peak afternoon/evening demand early.',
        actionLabel: 'View all transactions',
        onAction: onOpenTransactions,
      });
    }

    return items.slice(0, 4);
  }, [
    inventoryHealth,
    metrics?.totalOutstandingUdhaar,
    topDebtors,
    periodSales,
    periodCollected,
    rangeLabel,
    filteredTx.length,
    todaySummary,
    onOpenInventory,
    onOpenKhata,
    onOpenInsights,
    onOpenVoiceStudio,
    onOpenTransactions,
  ]);

  const handleFetchDeepBrief = async () => {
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
        throw new Error(data.error || 'Could not generate Gemini business brief.');
      }
      setAiBrief(data.brief);
    } catch (err) {
      setBriefError(
        err instanceof Error ? err.message : 'Unable to generate Gemini business brief.'
      );
    } finally {
      setLoadingBrief(false);
    }
  };

  const handleSubmitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProduct) return;
    setProdError(null);

    const priceNum = Number(prodPrice);
    const qtyNum = Number(prodQty || 0);
    const threshNum = Number(prodThreshold || 5);

    if (prodName.trim().length < 2) {
      setProdError('Enter a product name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setProdError('Enter a valid selling price greater than ₹0.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      setProdError('Opening stock quantity cannot be negative.');
      return;
    }

    setSavingProduct(true);
    try {
      const res = await apiFetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: prodName.trim(),
          category: prodCategory.trim() || 'General',
          unit: prodUnit.trim() || 'unit',
          unitPrice: priceNum,
          stockQty: qtyNum,
          lowStockThreshold: Number.isFinite(threshNum) ? Math.max(0, threshNum) : 5,
        }),
      });
      const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
      if (!res.ok || !data.inventory) {
        throw new Error(data.error || 'Could not save product.');
      }
      onStateUpdated(data, `Added product: ${prodName.trim()}`);
      setProdName('');
      setProdPrice('');
      setProdQty('');
      setProdThreshold('5');
      setAddProductOpen(false);
    } catch (err) {
      setProdError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleSubmitCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCustomer) return;
    setCustError(null);

    if (custName.trim().length < 2) {
      setCustError('Enter a customer name (at least 2 characters).');
      return;
    }

    setSavingCustomer(true);
    try {
      const res = await apiFetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: custName.trim(),
          phone: custPhone.trim(),
        }),
      });
      const data = (await res.json()) as {
        customer?: Customer;
        state?: VoiceDeskStateResponse;
        error?: string;
      };
      if (!res.ok || !data.state) {
        throw new Error(data.error || 'Could not create customer account.');
      }
      onStateUpdated(data.state, `Customer added: ${custName.trim()}`);
      setCustName('');
      setCustPhone('');
      setAddCustomerOpen(false);
    } catch (err) {
      setCustError(err instanceof Error ? err.message : 'Unable to create customer.');
    } finally {
      setSavingCustomer(false);
    }
  };

  const animatedTodaySales = useAnimatedNumber(loading ? 0 : todaySummary.todaySales);
  const animatedTodayCollected = useAnimatedNumber(
    loading ? 0 : todaySummary.todayCollected
  );
  const animatedOutstandingUdhaar = useAnimatedNumber(
    loading || !metrics ? 0 : metrics.totalOutstandingUdhaar
  );
  const animatedTodayTxCount = useAnimatedNumber(loading ? 0 : todaySummary.todayTxCount);

  const recentTransactions = useMemo(() => transactions.slice(0, 6), [transactions]);

  const donutRadius = 46;
  const donutCirc = 2 * Math.PI * donutRadius;
  let cumulativeOffset = 0;

  return (
    <div className="space-y-6">
      {/* 1. PERSONALIZED HEADER */}
      <section
        aria-label="Command Center Welcome Header"
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">
                {shop?.name ?? 'Sharma General Store'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatIndiaFullDate()}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Store Open</span>
              </span>
              {isDemoDataset ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px] font-semibold text-amber-700 tracking-wide">
                    DEMO DATASET
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-teal-700">
                    Live Ledger ({liveTransactionCount})
                  </span>
                </>
              )}
            </div>

            <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900 leading-tight">
              {getGreeting()}, {getOwnerGreetingName(shop)}
            </h2>
            <p className="text-sm text-slate-600">
              Here&apos;s how your business is performing today.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenVoiceStudio}
              className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-600 text-sm font-semibold text-white hover:bg-teal-700 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-teal-600"
            >
              <Mic className="h-4 w-4" />
              <span>Start Voice Command</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. BUSINESS PERFORMANCE OVERVIEW */}
      <section aria-label="Business Performance Overview" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Business Performance Overview
          </h3>
          {isDemoDataset && (
            <span className="text-[11px] font-mono font-medium text-amber-700">
              DEMO · Figures reflect sample seed ledger
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Today's Sales */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <span>Today&apos;s Sales</span>
                <span
                  title="Total billed value of non-settlement sales recorded today (IST)"
                  className="text-slate-400 cursor-help inline-flex"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </span>
              <IndianRupee className="h-4 w-4 text-slate-700 shrink-0" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900 tabular-nums">
              {loading ? '—' : formatINR(animatedTodaySales)}
            </p>
            <div className="text-xs">
              {todaySummary.salesDeltaPct !== null ? (
                <span
                  className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                    todaySummary.salesDeltaPct >= 0 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {todaySummary.salesDeltaPct >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {todaySummary.salesDeltaPct >= 0
                      ? `+${todaySummary.salesDeltaPct}%`
                      : `${todaySummary.salesDeltaPct}%`}{' '}
                    vs yesterday
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">No prior-day comparison data</span>
              )}
            </div>
          </div>

          {/* Amount Received */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <span>Amount Received</span>
                <span
                  title="Cash, UPI, and bank payments collected today including khata settlements"
                  className="text-slate-400 cursor-help inline-flex"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl sm:text-[26px] font-semibold tracking-tight text-emerald-700 tabular-nums">
              {loading ? '—' : formatINR(animatedTodayCollected)}
            </p>
            <div className="text-xs">
              {todaySummary.collectedDeltaPct !== null ? (
                <span
                  className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                    todaySummary.collectedDeltaPct >= 0 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  <span>
                    {todaySummary.collectedDeltaPct >= 0
                      ? `+${todaySummary.collectedDeltaPct}%`
                      : `${todaySummary.collectedDeltaPct}%`}{' '}
                    vs yesterday
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">Upfront &amp; khata collections today</span>
              )}
            </div>
          </div>

          {/* Outstanding Credit / Udhaar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <span>Outstanding Credit / Udhaar</span>
                <span
                  title="Total unpaid customer khata balance across all active accounts"
                  className="text-slate-400 cursor-help inline-flex"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </span>
              <Clock className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl sm:text-[26px] font-semibold tracking-tight text-amber-700 tabular-nums">
              {loading || !metrics ? '—' : formatINR(animatedOutstandingUdhaar)}
            </p>
            <button
              type="button"
              onClick={() => onOpenKhata()}
              className="text-left text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 w-fit"
            >
              <span>
                {metrics?.customersWithUdhaarCount ?? 0} customers with balance due
              </span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* Total Transactions */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <span>Total Transactions</span>
                <span
                  title="Active sales bills and khata payment settlements recorded today"
                  className="text-slate-400 cursor-help inline-flex"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </span>
              <ReceiptText className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900 tabular-nums">
              {loading ? '—' : animatedTodayTxCount}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {todaySummary.todaySalesCount} sales · {todaySummary.todaySettlementCount}{' '}
              settlements today
              {todaySummary.txDelta !== null &&
                ` (${todaySummary.txDelta >= 0 ? `+${todaySummary.txDelta}` : todaySummary.txDelta} vs yesterday)`}
            </p>
          </div>
        </div>
      </section>

      {/* 3. SALES PERFORMANCE CHART + 4. CASH FLOW BREAKDOWN */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Sales Performance Chart */}
        <section
          aria-label="Sales Performance Chart"
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Sales Performance
                </h3>
                {isDemoDataset && (
                  <span className="font-mono text-[10px] font-semibold text-amber-700 tracking-wide">
                    DEMO DATA
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sales vs. payments received ({rangeLabel}) · {formatINR(periodSales)} total billed
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="Chart time filter"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: '7d', label: '7 Days' },
                    { id: '30d', label: '30 Days' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={chartFilter === opt.id}
                    onClick={() => {
                      setChartFilter(opt.id);
                      setHoveredBucketIdx(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      chartFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-800 inline-block" />
                <span>Sales</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-teal-600 inline-block" />
                <span>Amount Received</span>
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Hover or tap any bar for exact figures
            </span>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} rowHeightClass="h-9" />
          ) : filteredTx.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title={`No transactions in ${rangeLabel.toLowerCase()}`}
              description="Switch to 7 Days or 30 Days, or start a voice command to record a new sale."
              actionLabel="View 30 Days"
              onAction={() => setChartFilter('30d')}
            />
          ) : (
            <div className="relative">
              {hoveredBucketIdx !== null && chartBuckets[hoveredBucketIdx] && (
                <div className="vd-animate-view mb-3 rounded-lg border border-slate-200 bg-[#F8F8F6] px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-slate-900">
                    {chartBuckets[hoveredBucketIdx].label}
                  </span>
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span className="text-slate-800">
                      Sales: {formatINR(chartBuckets[hoveredBucketIdx].sales)}
                    </span>
                    <span className="text-emerald-700">
                      Received: {formatINR(chartBuckets[hoveredBucketIdx].collected)}
                    </span>
                    <span className="text-amber-700">
                      Udhaar: {formatINR(chartBuckets[hoveredBucketIdx].udhaar)}
                    </span>
                  </div>
                </div>
              )}

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 640 205"
                  className="w-full min-w-[360px] h-52 overflow-visible"
                  role="img"
                  aria-label="Sales and payments received trend chart"
                >
                  {[0, 0.5, 1].map((ratio) => {
                    const y = 165 - ratio * 140;
                    const val = Math.round(maxChartValue * ratio);
                    return (
                      <g key={ratio}>
                        <line
                          x1="48"
                          y1={y}
                          x2="630"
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
                    const slotWidth = 576 / Math.max(1, chartBuckets.length);
                    const centerX = 52 + idx * slotWidth + slotWidth / 2;
                    const barW = Math.min(18, Math.max(7, slotWidth * 0.28));
                    const salesH = Math.max(2, (bucket.sales / maxChartValue) * 140);
                    const collH = Math.max(2, (bucket.collected / maxChartValue) * 140);
                    const isHovered = hoveredBucketIdx === idx;

                    return (
                      <g
                        key={bucket.label + idx}
                        onMouseEnter={() => setHoveredBucketIdx(idx)}
                        onMouseLeave={() => setHoveredBucketIdx(null)}
                        onClick={() =>
                          setHoveredBucketIdx((curr) => (curr === idx ? null : idx))
                        }
                        onFocus={() => setHoveredBucketIdx(idx)}
                        tabIndex={0}
                        className="cursor-pointer focus:outline-none"
                      >
                        <rect
                          x={centerX - slotWidth / 2}
                          y={15}
                          width={slotWidth}
                          height={155}
                          fill={isHovered ? '#F1F5F9' : 'transparent'}
                          rx="4"
                        />
                        <rect
                          x={centerX - barW - 1.5}
                          y={165 - salesH}
                          width={barW}
                          height={bucket.sales > 0 ? salesH : 2}
                          rx="3"
                          className={`transition-all duration-200 ${
                            bucket.sales > 0 ? 'fill-slate-800' : 'fill-slate-200'
                          }`}
                        />
                        <rect
                          x={centerX + 1.5}
                          y={165 - collH}
                          width={barW}
                          height={bucket.collected > 0 ? collH : 2}
                          rx="3"
                          className={`transition-all duration-200 ${
                            bucket.collected > 0 ? 'fill-teal-600' : 'fill-slate-200'
                          }`}
                        />
                        <text
                          x={centerX}
                          y="188"
                          textAnchor="middle"
                          className={`text-[10px] font-medium ${
                            isHovered ? 'fill-slate-900' : 'fill-slate-500'
                          }`}
                        >
                          {bucket.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </section>

        {/* Cash Flow Breakdown */}
        <section
          aria-label="Cash Flow Breakdown"
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Cash Flow Breakdown
              </h3>
              {isDemoDataset && (
                <span className="font-mono text-[10px] font-semibold text-amber-700">
                  DEMO
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cash, UPI &amp; udhaar split ({rangeLabel})
            </p>
          </div>

          <div className="flex items-center justify-center py-1">
            <div className="relative h-36 w-36">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="14"
                />
                {cashFlowBreakdown.totalVolume > 0 &&
                  cashFlowBreakdown.segments.map((seg) => {
                    const segLen = (seg.amount / cashFlowBreakdown.totalVolume) * donutCirc;
                    const offset = cumulativeOffset;
                    cumulativeOffset += segLen;
                    if (seg.amount <= 0) return null;
                    return (
                      <circle
                        key={seg.id}
                        cx="60"
                        cy="60"
                        r={donutRadius}
                        fill="none"
                        stroke={seg.stroke}
                        strokeWidth="14"
                        strokeDasharray={`${segLen} ${donutCirc - segLen}`}
                        strokeDashoffset={-offset}
                      />
                    );
                  })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="text-[11px] text-slate-500">Total Flow</span>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatINR(cashFlowBreakdown.totalVolume)}
                </span>
              </div>
            </div>
          </div>

          <ul className="divide-y divide-slate-100 text-xs">
            {cashFlowBreakdown.segments.map((seg) => (
              <li key={seg.id} className="py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-700 font-medium">
                  <span className={`h-2.5 w-2.5 rounded-xs ${seg.dotClass}`} />
                  <span>{seg.label}</span>
                </span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatINR(seg.amount)} ({seg.pct}%)
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* 5. AI BUSINESS INSIGHTS + 9. QUICK ACTIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* AI Business Insights */}
        <section
          aria-label="AI Business Insights"
          className="lg:col-span-8 vd-voice-surface rounded-xl border p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-teal-400">
                {aiBrief
                  ? `Gemini AI Brief · Generated from ${
                      isDemoDataset ? 'Demo Dataset' : 'Live Ledger'
                    }`
                  : isDemoDataset
                    ? 'Demo Ledger Observations · Rule-Based Summary'
                    : `Live Ledger Observations · Based on ${liveTransactionCount} Entries`}
              </p>
              <h3 className="mt-1 font-display text-lg font-semibold text-white">
                {aiBrief ? aiBrief.headline : 'AI Business Insights'}
              </h3>
            </div>

            <button
              type="button"
              disabled={loadingBrief}
              onClick={() => void handleFetchDeepBrief()}
              className="vd-pressable inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-teal-500 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {loadingBrief ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{aiBrief ? 'Refresh Gemini Brief' : 'Run Gemini Brief'}</span>
                </>
              )}
            </button>
          </div>

          {briefError && (
            <p className="text-xs text-red-300 bg-red-950/50 border border-red-400/30 rounded-lg px-3 py-2">
              {briefError}
            </p>
          )}

          {aiBrief ? (
            <div className="border-t border-[#26334D] pt-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {aiBrief.observations.map((obs, idx) => (
                  <div
                    key={obs + idx}
                    className="rounded-lg bg-[#172136] border border-[#26334D] p-3.5 space-y-1.5"
                  >
                    <p className="text-[11px] font-mono text-teal-400">
                      GEMINI OBSERVATION {idx + 1}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">{obs}</p>
                  </div>
                ))}
              </div>
              {aiBrief.actionItems.length > 0 && (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span>Recommended next: {aiBrief.actionItems[0]}</span>
                  <span className="text-slate-400">{formatDateTime(aiBrief.generatedAt)}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="border-t border-[#26334D] pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {structuredInsights.map((ins) => {
                const priorityTone =
                  ins.priority === 'High'
                    ? 'text-red-300'
                    : ins.priority === 'Attention'
                      ? 'text-amber-300'
                      : ins.priority === 'Opportunity'
                        ? 'text-teal-300'
                        : 'text-slate-300';
                return (
                  <div
                    key={ins.id}
                    className="rounded-lg bg-[#172136] border border-[#26334D] p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-[11px] font-semibold ${priorityTone}`}>
                          Priority: {ins.priority}
                        </span>
                        {isDemoDataset && (
                          <span className="font-mono text-[10px] text-slate-400">DEMO</span>
                        )}
                      </div>
                      <p className="text-xs sm:text-[13px] font-medium text-white leading-snug">
                        {ins.observation}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        <span className="text-slate-400">Why it matters: </span>
                        {ins.whyItMatters}
                      </p>
                    </div>
                    {ins.actionLabel && ins.onAction && (
                      <button
                        type="button"
                        onClick={ins.onAction}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-300 hover:text-teal-200 w-fit"
                      >
                        <span>{ins.actionLabel}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <section
          aria-label="Quick Actions"
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3"
        >
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Quick Actions
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Start a counter task or update store records
            </p>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onOpenVoiceStudio}
              className="vd-pressable w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-teal-50 hover:bg-teal-100/80 text-teal-950 text-sm font-semibold flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Mic className="h-4 w-4 text-teal-700" />
                <span>Start Voice Command</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-teal-700" />
            </button>

            <button
              type="button"
              onClick={() => onOpenManualSale()}
              className="w-full px-3.5 py-2.5 min-h-[40px] rounded-lg hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <PenLine className="h-4 w-4 text-slate-500" />
                <span>Record Sale</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => onOpenReceivePayment(topDebtors[0])}
              className="w-full px-3.5 py-2.5 min-h-[40px] rounded-lg hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <IndianRupee className="h-4 w-4 text-emerald-600" />
                <span>Receive Payment</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                setProdError(null);
                setAddProductOpen(true);
              }}
              className="w-full px-3.5 py-2.5 min-h-[40px] rounded-lg hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <PackagePlus className="h-4 w-4 text-slate-500" />
                <span>Add Product</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                setCustError(null);
                setAddCustomerOpen(true);
              }}
              className="w-full px-3.5 py-2.5 min-h-[40px] rounded-lg hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <UserPlus className="h-4 w-4 text-amber-600" />
                <span>Add Customer</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </section>
      </div>

      {/* 6. RECENT TRANSACTIONS */}
      <section
        aria-label="Recent Transactions"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Recent Transactions
              </h3>
              {isDemoDataset && (
                <span className="font-mono text-[10px] font-semibold text-amber-700">
                  DEMO
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest sales, khata settlements, and receipts · click any row for details
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenTransactions}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-teal-700 hover:bg-teal-50/70 transition-colors whitespace-nowrap"
          >
            <span>View all transactions</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {loading ? (
          <LoadingSkeleton rows={4} rowHeightClass="h-10" />
        ) : recentTransactions.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No transactions recorded yet"
            description="Record your first sale using Voice AI Studio or manual entry."
            actionLabel="Start Voice Command"
            onAction={onOpenVoiceStudio}
          />
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8F8F6] text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4 pl-5 whitespace-nowrap">Transaction ID</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Customer</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Amount</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Received</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Credit</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Method</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 pr-5 text-right whitespace-nowrap">Date/Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentTransactions.map((tx) => {
                    const st = getTransactionStatusDisplay(tx);
                    return (
                      <tr
                        key={tx.id}
                        onClick={() => onSelectTransaction(tx)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTransaction(tx);
                          }
                        }}
                        tabIndex={0}
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
                      >
                        <td className="py-3 px-4 pl-5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                          {tx.receiptNumber}
                        </td>
                        <td className="py-3 px-4 min-w-[140px]">
                          <p className="font-medium text-slate-900 truncate max-w-[200px]">
                            {tx.customerName}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                          {tx.type === 'settlement' ? '—' : formatINR(tx.totalAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatINR(tx.paidAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-amber-700 tabular-nums whitespace-nowrap">
                          {tx.udhaarAmount !== 0 ? formatINR(tx.udhaarAmount) : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatPaymentModeLabel(tx.paymentMode)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusLabel tone={st.tone} label={st.label} />
                        </td>
                        <td className="py-3 px-4 pr-5 text-right text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {formatShortTime(tx.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <ul className="md:hidden divide-y divide-slate-100">
              {recentTransactions.map((tx) => {
                const st = getTransactionStatusDisplay(tx);
                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTransaction(tx)}
                      className="w-full px-4 py-3.5 text-left hover:bg-slate-50 space-y-2 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {tx.customerName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                            {tx.receiptNumber} · {formatPaymentModeLabel(tx.paymentMode)}
                          </p>
                        </div>
                        <StatusLabel tone={st.tone} label={st.label} />
                      </div>
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums pt-0.5">
                        <span className="text-slate-800">
                          {tx.type === 'settlement'
                            ? `Paid ${formatINR(tx.paidAmount)}`
                            : `Bill ${formatINR(tx.totalAmount)} · Paid ${formatINR(tx.paidAmount)}`}
                        </span>
                        <span className="text-slate-400 font-sans">
                          {formatShortTime(tx.createdAt)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* 7. INVENTORY HEALTH + 8. CUSTOMER CREDIT SNAPSHOT + 10. ACTIVITY FEED */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* 7. Inventory Health Snapshot */}
        <section
          aria-label="Inventory Health Snapshot"
          className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Inventory Health
              </h3>
              <div className="mt-1">
                <StatusLabel
                  tone={inventoryHealth.status.tone}
                  label={inventoryHealth.status.label}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenInventory}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              View Inventory
            </button>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-[#F8F8F6]/70">
            <div className="px-4 py-3">
              <p className="text-[11px] text-slate-500">Products</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                {inventoryHealth.totalProducts}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-slate-500">Low-Stock</p>
              <p className="font-mono text-lg font-semibold text-amber-700 tabular-nums mt-0.5">
                {inventoryHealth.lowStockCount}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-slate-500">Out-of-Stock</p>
              <p className="font-mono text-lg font-semibold text-red-700 tabular-nums mt-0.5">
                {inventoryHealth.outOfStockCount}
              </p>
            </div>
          </div>

          {inventoryHealth.attentionItems.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 flex items-center gap-2">
              <Package className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>All catalog items are above reorder thresholds.</span>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {inventoryHealth.attentionItems.map((item) => (
                <li
                  key={item.id}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.sku} · Alert ≤ {item.lowStockThreshold} {item.unit}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      item.stockQty <= 0 ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {item.stockQty} {item.unit}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="px-5 py-3 border-t border-slate-100 bg-[#F8F8F6]/50">
            <button
              type="button"
              onClick={onOpenInventory}
              className="w-full py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>View Inventory</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        </section>

        {/* 8. Customer Credit Snapshot */}
        <section
          aria-label="Customer Credit Snapshot"
          className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Customer Credit Snapshot
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {formatINR(metrics?.totalOutstandingUdhaar ?? 0)} across{' '}
                {metrics?.customersWithUdhaarCount ?? 0} customers
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenKhata()}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              View Customer Khata
            </button>
          </div>

          {topDebtors.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No outstanding credit"
              description="All customer khata accounts are currently settled."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {topDebtors.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onOpenKhata(c.id)}
                    className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{c.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Last activity {formatShortTime(c.lastTransactionAt)}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-amber-700 tabular-nums">
                      {formatINR(c.outstandingUdhaar)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {recentCreditEntries.length > 0 && (
            <div className="border-t border-slate-200 bg-[#F8F8F6] px-5 py-3 space-y-2">
              <p className="text-[11px] font-semibold text-slate-500">
                Recent Credit Activity
              </p>
              {recentCreditEntries.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx)}
                  className="w-full flex items-center justify-between gap-2 text-xs text-left hover:text-teal-700 transition-colors"
                >
                  <span className="truncate text-slate-700">
                    {tx.customerName} · {tx.type === 'settlement' ? 'Settled' : 'Credit added'}
                  </span>
                  <span className="font-mono text-slate-900 tabular-nums shrink-0">
                    {tx.type === 'settlement'
                      ? `- ${formatINR(tx.paidAmount)}`
                      : `+ ${formatINR(tx.udhaarAmount)}`}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="px-5 py-3 border-t border-slate-100 bg-[#F8F8F6]/50">
            <button
              type="button"
              onClick={() => onOpenKhata()}
              className="w-full py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>View Customer Khata</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        </section>

        {/* 10. Activity Feed */}
        <section
          aria-label="Activity Feed"
          className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Activity Feed
                </h3>
                {isDemoDataset && (
                  <span className="font-mono text-[10px] font-semibold text-amber-700">
                    DEMO
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sales, payments, stock &amp; customer events
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenActivity}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              Activity Center
            </button>
          </div>

          {activities.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity yet"
              description="Sales, khata payments, and stock updates will appear here."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {activities.slice(0, 5).map((ev) => (
                <li key={ev.id} className="px-5 py-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900 leading-snug">
                      {ev.title}
                    </p>
                    {ev.amount !== null && (
                      <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatINR(ev.amount)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-1">{ev.detail}</p>
                  <div className="flex items-center justify-between pt-0.5">
                    <StatusLabel
                      tone={
                        ev.category === 'settlement'
                          ? 'success'
                          : ev.category === 'inventory'
                            ? 'warning'
                            : ev.category === 'sale'
                              ? 'accent'
                              : 'neutral'
                      }
                      label={
                        ev.category === 'settlement'
                          ? 'Payment'
                          : ev.category === 'inventory'
                            ? 'Stock'
                            : ev.category === 'sale'
                              ? 'Sale'
                              : 'System'
                      }
                    />
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatShortTime(ev.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="px-5 py-3 border-t border-slate-100 bg-[#F8F8F6]/50">
            <button
              type="button"
              onClick={onOpenActivity}
              className="w-full py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Open Activity Center</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        </section>
      </div>

      {/* Real Modal: Add Product */}
      <ModalDialog
        open={addProductOpen}
        onClose={() => !savingProduct && setAddProductOpen(false)}
        title="Add Product to Inventory"
        titleIcon={<PackagePlus className="h-4.5 w-4.5 text-teal-600" />}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSubmitProduct(e)} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Product Name
            </label>
            <input
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="e.g. Fortune Mustard Oil 1L"
              required
              minLength={2}
              maxLength={80}
              className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <input
                type="text"
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value)}
                placeholder="Staples"
                maxLength={40}
                className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <input
                type="text"
                value={prodUnit}
                onChange={(e) => setProdUnit(e.target.value)}
                placeholder="pack / kg / bottle"
                maxLength={16}
                className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Price (₹)
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="165"
                className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Opening Qty
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={prodQty}
                onChange={(e) => setProdQty(e.target.value)}
                placeholder="20"
                className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alert At
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={prodThreshold}
                onChange={(e) => setProdThreshold(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {prodError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {prodError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={savingProduct}
              onClick={() => setAddProductOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProduct}
              className="vd-pressable inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {savingProduct && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{savingProduct ? 'Saving...' : 'Save Product'}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Real Modal: Add Customer */}
      <ModalDialog
        open={addCustomerOpen}
        onClose={() => !savingCustomer && setAddCustomerOpen(false)}
        title="Add Customer to Digital Khata"
        titleIcon={<Users className="h-4.5 w-4.5 text-teal-600" />}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSubmitCustomer(e)} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Customer Name
            </label>
            <input
              type="text"
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="e.g. Suresh Verma"
              required
              minLength={2}
              maxLength={80}
              className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mobile Number (optional)
            </label>
            <input
              type="tel"
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              maxLength={24}
              className="w-full rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-2 text-sm font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
            />
          </div>

          {custError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {custError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={savingCustomer}
              onClick={() => setAddCustomerOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCustomer}
              className="vd-pressable inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {savingCustomer && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{savingCustomer ? 'Saving...' : 'Create Customer'}</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
