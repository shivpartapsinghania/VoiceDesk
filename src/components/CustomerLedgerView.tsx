import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpDown,
  BookOpen,
  Calendar,
  Check,
  Clock,
  IndianRupee,
  LayoutGrid,
  List,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  ShoppingBag,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  formatDateTime,
  formatINR,
  formatPaymentModeLabel,
  formatShortDate,
  formatShortTime,
} from '../lib/format.ts';
import { useAnimatedNumber } from '../lib/useAnimatedNumber.ts';
import type {
  Customer,
  Transaction,
  VoiceDeskStateResponse,
} from '../types/voicedesk.ts';
import { EmptyState, LoadingSkeleton, ModalDialog } from './ui/LayoutPrimitives.tsx';

type CustomerFilter = 'all' | 'udhaar' | 'settled' | 'recent7d';
type CustomerSort = 'udhaar_desc' | 'recent_desc' | 'purchases_desc' | 'name_asc';
type DirectoryMode = 'split' | 'cards' | 'table';
type LedgerTypeFilter = 'all' | 'sale' | 'settlement' | 'reversal';
type LedgerDateRange = 'all' | 'today' | '7d' | '30d' | 'custom';

const SEED_CUSTOMER_IDS = new Set([
  'cust_mohan',
  'cust_sunita',
  'cust_rajesh',
  'cust_vikram',
]);

interface CustomerLedgerViewProps {
  customers: Customer[];
  transactions: Transaction[];
  loading: boolean;
  isDemoDataset?: boolean;
  liveTransactionCount?: number;
  selectedCustomerId: string | null;
  onSelectCustomer: (id: string | null) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onStartSaleForCustomer: (customer: Customer) => void;
  onStartSettlementForCustomer: (customer: Customer) => void;
  onViewTransactions?: (customerId: string) => void;
  onStateUpdated?: (next: VoiceDeskStateResponse, toastTitle?: string) => void;
}

interface TimelineEntry {
  tx: Transaction;
  runningBalance: number;
  kind: 'sale' | 'settlement' | 'reversal';
  isReversedOriginal: boolean;
  creditDelta: number;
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CustomerLedgerView({
  customers,
  transactions,
  loading,
  isDemoDataset = true,
  liveTransactionCount = 0,
  selectedCustomerId,
  onSelectCustomer,
  onSelectTransaction,
  onStartSaleForCustomer,
  onStartSettlementForCustomer,
  onViewTransactions,
  onStateUpdated,
}: CustomerLedgerViewProps) {
  const todayKey = useMemo(() => getIndiaDateKey(new Date()), []);
  const sevenDaysAgoKey = useMemo(
    () => getIndiaDateKey(new Date(Date.now() - 6 * 86400_000)),
    []
  );

  // Directory state
  const [directoryMode, setDirectoryMode] = useState<DirectoryMode>('split');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [sortBy, setSortBy] = useState<CustomerSort>('udhaar_desc');

  // Ledger filter state
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerType, setLedgerType] = useState<LedgerTypeFilter>('all');
  const [ledgerRange, setLedgerRange] = useState<LedgerDateRange>('all');
  const [customStart, setCustomStart] = useState(sevenDaysAgoKey);
  const [customEnd, setCustomEnd] = useState(todayKey);
  const [newestFirst, setNewestFirst] = useState(true);

  // Inline phone edit state
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // New Customer modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Directory-level real KPIs
  const directoryMetrics = useMemo(() => {
    const withCredit = customers.filter((c) => c.outstandingUdhaar > 0);
    const settled = customers.filter((c) => c.outstandingUdhaar <= 0);
    const totalUdhaar = customers.reduce((sum, c) => sum + c.outstandingUdhaar, 0);
    const totalPurchased = customers.reduce((sum, c) => sum + c.totalPurchased, 0);
    const totalPaid = customers.reduce((sum, c) => sum + c.totalPaid, 0);
    const collectionPct =
      totalPurchased > 0 ? Math.min(100, Math.round((totalPaid / totalPurchased) * 100)) : 100;

    const recentTxs = transactions.slice(0, 5);
    const latestTx = recentTxs[0] ?? null;

    return {
      totalCustomers: customers.length,
      withCreditCount: withCredit.length,
      settledCount: settled.length,
      totalUdhaar,
      totalPurchased,
      totalPaid,
      collectionPct,
      recentTxs,
      latestTx,
    };
  }, [customers, transactions]);

  const animatedTotalCustomers = useAnimatedNumber(loading ? 0 : directoryMetrics.totalCustomers);
  const animatedWithCredit = useAnimatedNumber(loading ? 0 : directoryMetrics.withCreditCount);
  const animatedTotalUdhaar = useAnimatedNumber(loading ? 0 : directoryMetrics.totalUdhaar);

  // Filtered + sorted customer directory
  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sevenDaysCutoff = Date.now() - 7 * 86400_000;

    const list = customers.filter((c) => {
      if (filter === 'udhaar' && c.outstandingUdhaar <= 0) return false;
      if (filter === 'settled' && c.outstandingUdhaar > 0) return false;
      if (
        filter === 'recent7d' &&
        new Date(c.lastTransactionAt).getTime() < sevenDaysCutoff
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'udhaar_desc':
          return (
            b.outstandingUdhaar - a.outstandingUdhaar ||
            new Date(b.lastTransactionAt).getTime() - new Date(a.lastTransactionAt).getTime()
          );
        case 'recent_desc':
          return (
            new Date(b.lastTransactionAt).getTime() - new Date(a.lastTransactionAt).getTime()
          );
        case 'purchases_desc':
          return b.totalPurchased - a.totalPurchased;
        case 'name_asc':
          return a.name.localeCompare(b.name);
      }
    });
  }, [customers, search, filter, sortBy]);

  // Exact customer selection guard: never silently display a mismatched customer when search narrows down
  const { activeCustomer, searchDisambiguationNeeded } = useMemo(() => {
    const hasSearch = search.trim().length > 0;
    const selectedInFiltered = selectedCustomerId
      ? filteredCustomers.find((c) => c.id === selectedCustomerId) ?? null
      : null;

    if (selectedInFiltered) {
      return { activeCustomer: selectedInFiltered, searchDisambiguationNeeded: false };
    }

    if (hasSearch) {
      if (filteredCustomers.length === 1) {
        return { activeCustomer: filteredCustomers[0], searchDisambiguationNeeded: false };
      }
      if (filteredCustomers.length > 1) {
        return { activeCustomer: null, searchDisambiguationNeeded: true };
      }
      return { activeCustomer: null, searchDisambiguationNeeded: false };
    }

    if (selectedCustomerId) {
      const direct = customers.find((c) => c.id === selectedCustomerId) ?? null;
      if (direct) return { activeCustomer: direct, searchDisambiguationNeeded: false };
    }

    return {
      activeCustomer: filteredCustomers[0] ?? null,
      searchDisambiguationNeeded: false,
    };
  }, [customers, filteredCustomers, selectedCustomerId, search]);

  // Build chronological Digital Khata timeline with exact running balances
  const { timelineEntries, filteredTimeline, ledgerStats } = useMemo(() => {
    if (!activeCustomer) {
      return {
        timelineEntries: [] as TimelineEntry[],
        filteredTimeline: [] as TimelineEntry[],
        ledgerStats: { billed: 0, received: 0, creditAdded: 0 },
      };
    }

    const custTxs = transactions.filter((tx) => tx.customerId === activeCustomer.id);
    const txById = new Map(custTxs.map((t) => [t.id, t]));

    // Sort oldest -> newest to compute exact running balance
    const chronological = [...custTxs].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    let running = 0;
    const computed: TimelineEntry[] = chronological.map((tx) => {
      let creditDelta = 0;
      if (tx.type === 'settlement') {
        creditDelta = -tx.paidAmount;
      } else if (tx.type === 'reversal') {
        const orig = tx.reversesTransactionId
          ? txById.get(tx.reversesTransactionId)
          : undefined;
        creditDelta = orig?.type === 'settlement' ? Math.abs(tx.paidAmount) : tx.udhaarAmount;
      } else {
        creditDelta = tx.udhaarAmount;
      }

      running = Math.max(0, Math.round((running + creditDelta) * 100) / 100);

      return {
        tx,
        runningBalance: running,
        kind: tx.type,
        isReversedOriginal: tx.status === 'reversed' && tx.type !== 'reversal',
        creditDelta,
      };
    });

    // Apply ledger search + type + date range filters
    const q = ledgerSearch.trim().toLowerCase();
    const nowMs = Date.now();
    let startMs = 0;
    let endMs = Number.POSITIVE_INFINITY;

    if (ledgerRange === 'today') {
      startMs = new Date(`${todayKey}T00:00:00+05:30`).getTime();
      endMs = new Date(`${todayKey}T23:59:59.999+05:30`).getTime();
    } else if (ledgerRange === '7d') {
      const sKey = getIndiaDateKey(new Date(nowMs - 6 * 86400_000));
      startMs = new Date(`${sKey}T00:00:00+05:30`).getTime();
      endMs = new Date(`${todayKey}T23:59:59.999+05:30`).getTime();
    } else if (ledgerRange === '30d') {
      const sKey = getIndiaDateKey(new Date(nowMs - 29 * 86400_000));
      startMs = new Date(`${sKey}T00:00:00+05:30`).getTime();
      endMs = new Date(`${todayKey}T23:59:59.999+05:30`).getTime();
    } else if (ledgerRange === 'custom') {
      const sKey = customStart <= customEnd ? customStart : customEnd;
      const eKey = customEnd >= customStart ? customEnd : customStart;
      startMs = new Date(`${sKey}T00:00:00+05:30`).getTime();
      endMs = new Date(`${eKey}T23:59:59.999+05:30`).getTime();
    }

    const filtered = computed.filter((entry) => {
      const { tx } = entry;
      if (ledgerType !== 'all' && tx.type !== ledgerType) return false;
      const tMs = new Date(tx.createdAt).getTime();
      if (tMs < startMs || tMs > endMs) return false;
      if (!q) return true;
      return (
        tx.receiptNumber.toLowerCase().includes(q) ||
        tx.id.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.paymentMode.toLowerCase().includes(q) ||
        String(tx.totalAmount).includes(q) ||
        String(tx.paidAmount).includes(q)
      );
    });

    let billed = 0;
    let received = 0;
    let creditAdded = 0;
    for (const entry of filtered) {
      const { tx } = entry;
      received += tx.paidAmount;
      if (tx.type !== 'settlement') {
        billed += tx.totalAmount;
        creditAdded += tx.udhaarAmount;
      }
    }

    const ordered = newestFirst ? [...filtered].reverse() : filtered;

    return {
      timelineEntries: computed,
      filteredTimeline: ordered,
      ledgerStats: {
        billed: Math.max(0, Math.round(billed * 100) / 100),
        received: Math.max(0, Math.round(received * 100) / 100),
        creditAdded: Math.max(0, Math.round(creditAdded * 100) / 100),
      },
    };
  }, [
    activeCustomer,
    transactions,
    ledgerSearch,
    ledgerType,
    ledgerRange,
    customStart,
    customEnd,
    todayKey,
    newestFirst,
  ]);

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    setSavingPhone(true);
    setPhoneError(null);
    try {
      const res = await apiFetch(`/api/customers/${encodeURIComponent(activeCustomer.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneInput.trim() }),
      });
      const data = (await res.json()) as {
        customer?: Customer;
        state?: VoiceDeskStateResponse;
        error?: string;
      };
      if (!res.ok || !data.state) {
        throw new Error(data.error || 'Unable to update phone number.');
      }
      onStateUpdated?.(data.state, `Updated phone for ${activeCustomer.name}`);
      setEditingPhone(false);
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Unable to save phone number.');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingCustomer(true);
    setCreateError(null);
    try {
      const res = await apiFetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), phone: newPhone.trim() }),
      });
      const data = (await res.json()) as {
        customer?: Customer;
        state?: VoiceDeskStateResponse;
        error?: string;
      };
      if (!res.ok || !data.state || !data.customer) {
        throw new Error(data.error || 'Unable to create customer profile.');
      }
      onStateUpdated?.(data.state, `Added ${data.customer.name} to khata`);
      onSelectCustomer(data.customer.id);
      setDirectoryMode('split');
      setSearch('');
      setNewName('');
      setNewPhone('');
      setAddModalOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create customer.');
    } finally {
      setCreatingCustomer(false);
    }
  };

  const openCustomerInKhata = (customer: Customer) => {
    onSelectCustomer(customer.id);
    setEditingPhone(false);
    setPhoneError(null);
    setDirectoryMode('split');
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <LoadingSkeleton rows={6} rowHeightClass="h-12" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. CRM Header + View Switcher + Data Provenance */}
      <section
        aria-label="Customer Directory Overview"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-5 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-medium text-teal-700">
                {isDemoDataset
                  ? 'Demo Store Dataset'
                  : `Live Store Khata · ${liveTransactionCount} recorded ${
                      liveTransactionCount === 1 ? 'entry' : 'entries'
                    }`}
              </span>
              <span aria-hidden="true">·</span>
              <span>Customer Relationship &amp; Digital Khata</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
              Customers &amp; Credit Khata
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Manage customer profiles, inspect running khata balances, and record sales or collections directly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'split', label: 'Split Khata', icon: BookOpen },
                  { id: 'cards', label: 'Profile Cards', icon: LayoutGrid },
                  { id: 'table', label: 'Directory Table', icon: List },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setDirectoryMode(mode.id)}
                    className={`vd-pressable inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      directoryMode === mode.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setNewName(search.trim());
                setNewPhone('');
                setCreateError(null);
                setAddModalOpen(true);
              }}
              className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Customer</span>
            </button>
          </div>
        </div>

        {/* 4-Column Directory KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-[#F8F8F6]">
          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs font-medium text-slate-500">Total Customers</span>
            <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {animatedTotalCustomers}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {directoryMetrics.settledCount} settled · {directoryMetrics.withCreditCount} with credit
            </p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs font-medium text-slate-500">
              Customers with Credit
            </span>
            <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {animatedWithCredit}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {directoryMetrics.totalCustomers > 0
                ? `${Math.round(
                    (directoryMetrics.withCreditCount / directoryMetrics.totalCustomers) * 100
                  )}% of customer base`
                : 'No active accounts'}
            </p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs font-medium text-slate-500">
              Outstanding Balances
            </span>
            <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {formatINR(animatedTotalUdhaar)}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {directoryMetrics.collectionPct}% collected across{' '}
              {formatINR(directoryMetrics.totalPurchased)} billed
            </p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs font-medium text-slate-500">
              Recent Customer Activity
            </span>
            {directoryMetrics.latestTx ? (
              <button
                type="button"
                onClick={() => {
                  onSelectCustomer(directoryMetrics.latestTx!.customerId);
                  setDirectoryMode('split');
                }}
                className="text-left block w-full group"
              >
                <p className="text-sm font-semibold text-slate-900 group-hover:text-teal-700 truncate transition-colors">
                  {directoryMetrics.latestTx.customerName}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                  {directoryMetrics.latestTx.receiptNumber} ·{' '}
                  {formatINR(
                    directoryMetrics.latestTx.type === 'settlement'
                      ? directoryMetrics.latestTx.paidAmount
                      : directoryMetrics.latestTx.totalAmount
                  )}{' '}
                  · {formatShortTime(directoryMetrics.latestTx.createdAt)}
                </p>
              </button>
            ) : (
              <p className="text-xs text-slate-500 pt-1">No transactions recorded yet</p>
            )}
          </div>
        </div>
      </section>

      {/* Full-Width Directory Toolbar for Cards & Table Modes */}
      {directoryMode !== 'split' && (
        <section
          aria-label="Customer Directory Filters"
          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer by name, phone, or ID..."
                className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear customer search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'udhaar', label: 'Udhaar Due' },
                  { id: 'settled', label: 'Settled' },
                  { id: 'recent7d', label: 'Active 7d' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`vd-pressable px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <label
              htmlFor="directory-sort-full"
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>Sort</span>
            </label>
            <select
              id="directory-sort-full"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CustomerSort)}
              className="rounded-lg border border-slate-200 bg-[#F8F8F6] px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="udhaar_desc">Highest Udhaar</option>
              <option value="recent_desc">Recent Activity</option>
              <option value="purchases_desc">Total Purchases</option>
              <option value="name_asc">Name (A-Z)</option>
            </select>
          </div>
        </section>
      )}

      {/* VIEW MODE 2: PROFILE CARDS GRID */}
      {directoryMode === 'cards' && (
        <div>
          {filteredCustomers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl">
              <EmptyState
                icon={Users}
                title="No matching customers"
                description={
                  search.trim()
                    ? `No existing khata account matches "${search.trim()}".`
                    : 'Record a sale or add a customer profile to get started.'
                }
                actionLabel={search.trim() ? `Add "${search.trim()}"` : 'Add Customer'}
                onAction={() => {
                  setNewName(search.trim());
                  setAddModalOpen(true);
                }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredCustomers.map((customer) => {
                const hasDue = customer.outstandingUdhaar > 0;
                const isSeed = isDemoDataset && SEED_CUSTOMER_IDS.has(customer.id);
                return (
                  <article
                    key={customer.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-lg bg-slate-900 text-white font-display text-xs font-semibold flex items-center justify-center shrink-0">
                            {getInitials(customer.name)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                              {customer.name}
                            </h3>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {customer.phone || 'Phone not added'}
                              {isSeed && (
                                <>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  <span>Demo</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCustomerInKhata(customer)}
                          className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          Open Khata
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2 border-t border-b border-slate-100 py-3">
                        <div>
                          <span className="text-[11px] text-slate-500 block">Outstanding</span>
                          <span
                            className={`font-mono text-sm font-semibold tabular-nums ${
                              hasDue ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatINR(customer.outstandingUdhaar)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Purchases</span>
                          <span className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                            {formatINR(customer.totalPurchased)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Payments</span>
                          <span className="font-mono text-sm font-medium text-emerald-700 tabular-nums">
                            {formatINR(customer.totalPaid)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>Since {formatShortDate(customer.createdAt)}</span>
                        <span>Last {formatShortTime(customer.lastTransactionAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onStartSaleForCustomer(customer)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Record Sale</span>
                      </button>
                      {hasDue ? (
                        <button
                          type="button"
                          onClick={() => onStartSettlementForCustomer(customer)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                        >
                          <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Receive Payment</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCustomerInKhata(customer)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                        >
                          <BookOpen className="h-3.5 w-3.5 text-slate-500" />
                          <span>View Khata</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 3: DIRECTORY TABLE */}
      {directoryMode === 'table' && (
        <section
          aria-label="Customer Directory Table"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          {filteredCustomers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No matching customers"
              description="Try clearing your search or add a new customer account."
              actionLabel={search.trim() ? `Add "${search.trim()}"` : 'Add Customer'}
              onAction={() => {
                setNewName(search.trim());
                setAddModalOpen(true);
              }}
            />
          ) : (
            <>
              {/* Mobile Directory Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredCustomers.map((customer) => {
                  const hasDue = customer.outstandingUdhaar > 0;
                  return (
                    <div
                      key={customer.id}
                      onClick={() => openCustomerInKhata(customer)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openCustomerInKhata(customer);
                        }
                      }}
                      className="px-4 py-3.5 space-y-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {customer.name}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {customer.phone || 'Phone not added'} · {customer.transactionCount} entries
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono text-sm font-semibold tabular-nums ${
                              hasDue ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatINR(customer.outstandingUdhaar)}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {hasDue ? 'Udhaar due' : 'Settled'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 pt-1.5 border-t border-slate-100">
                        <span className="font-mono tabular-nums">
                          Billed {formatINR(customer.totalPurchased)}
                        </span>
                        <div
                          className="flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onStartSaleForCustomer(customer)}
                            className="vd-pressable px-3 py-1.5 rounded-md bg-teal-600 text-xs font-medium text-white hover:bg-teal-700"
                          >
                            Sale
                          </button>
                          {hasDue && (
                            <button
                              type="button"
                              onClick={() => onStartSettlementForCustomer(customer)}
                              className="vd-pressable px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Collect
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Directory Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F8F8F6] text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-5 whitespace-nowrap">Customer</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Phone &amp; Since</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Purchases</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Payments</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Outstanding</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Last Activity</th>
                      <th className="py-2.5 px-5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredCustomers.map((customer) => {
                      const hasDue = customer.outstandingUdhaar > 0;
                      return (
                        <tr
                          key={customer.id}
                          onClick={() => openCustomerInKhata(customer)}
                          className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-5 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{customer.name}</div>
                            <div className="font-mono text-xs text-slate-400">
                              {customer.id} · {customer.transactionCount} entries
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="text-xs text-slate-700 tabular-nums">
                              {customer.phone || 'Not added'}
                            </div>
                            <div className="text-xs text-slate-400">
                              Since {formatShortDate(customer.createdAt)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                            {formatINR(customer.totalPurchased)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                            {formatINR(customer.totalPaid)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                              hasDue ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatINR(customer.outstandingUdhaar)}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {formatShortTime(customer.lastTransactionAt)}
                          </td>
                          <td
                            className="py-3 px-5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onStartSaleForCustomer(customer)}
                                className="vd-pressable px-2.5 py-1 rounded-md bg-teal-600 text-xs font-medium text-white hover:bg-teal-700 transition-colors"
                              >
                                Sale
                              </button>
                              {hasDue && (
                                <button
                                  type="button"
                                  onClick={() => onStartSettlementForCustomer(customer)}
                                  className="vd-pressable px-2.5 py-1 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                                >
                                  Collect
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* VIEW MODE 1: SPLIT KHATA WORKSPACE (Directory + Dedicated Profile + Digital Khata Timeline) */}
      {directoryMode === 'split' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Customer Directory & Recent Activity */}
          <div className="lg:col-span-5 space-y-6">
            <section
              aria-label="Customer Khata Directory"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Customer Directory
                  </h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {filteredCustomers.length} of {customers.length}
                  </span>
                </div>

                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Find customer by name, phone, or ID..."
                    className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {search.trim().length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    {filteredCustomers.length === 0
                      ? `No accounts match "${search.trim()}".`
                      : filteredCustomers.length === 1
                        ? `1 exact match: ${filteredCustomers[0].name}`
                        : `${filteredCustomers.length} matches — click the exact customer below.`}
                  </p>
                )}

                <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'udhaar', label: 'Due' },
                      { id: 'settled', label: 'Settled' },
                      { id: 'recent7d', label: '7d' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        filter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Order</span>
                  <select
                    aria-label="Sort customers"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as CustomerSort)}
                    className="rounded-lg border border-slate-200 bg-[#F8F8F6] px-2.5 py-1 text-xs font-medium text-slate-800 focus:bg-white focus:border-teal-600 focus:outline-none"
                  >
                    <option value="udhaar_desc">Highest Udhaar</option>
                    <option value="recent_desc">Recent Activity</option>
                    <option value="purchases_desc">Total Purchases</option>
                    <option value="name_asc">Name (A-Z)</option>
                  </select>
                </div>
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <BookOpen className="h-7 w-7 text-slate-300 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-900">No customers found</p>
                    <p className="text-xs text-slate-500">
                      {search.trim()
                        ? `No customer profile matches "${search.trim()}".`
                        : 'Record a sale or add a customer account to begin.'}
                    </p>
                  </div>
                  {search.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewName(search.trim());
                        setNewPhone('');
                        setCreateError(null);
                        setAddModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Add &ldquo;{search.trim()}&rdquo;</span>
                    </button>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                  {filteredCustomers.map((customer) => {
                    const isSelected = activeCustomer?.id === customer.id;
                    const hasDue = customer.outstandingUdhaar > 0;
                    return (
                      <li key={customer.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCustomer(customer.id);
                            setEditingPhone(false);
                            setPhoneError(null);
                          }}
                          className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600 ${
                            isSelected ? 'bg-teal-50/75' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`h-9 w-9 rounded-lg font-display text-xs font-semibold flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-teal-700 text-white'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {getInitials(customer.name)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {customer.name}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 truncate">
                                {customer.phone || 'No phone'}
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span>{formatShortTime(customer.lastTransactionAt)}</span>
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`font-mono text-sm font-semibold tabular-nums ${
                                hasDue ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {formatINR(customer.outstandingUdhaar)}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {hasDue ? 'Udhaar due' : 'Settled'}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Recent Customer Activity Stream */}
            <section
              aria-label="Recent Customer Activity"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Recent Customer Activity
                </h3>
                <span className="text-xs text-slate-500">Click to inspect</span>
              </div>

              {directoryMetrics.recentTxs.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">
                  Recent customer sales and khata settlements will appear here.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {directoryMetrics.recentTxs.map((tx) => {
                    const isSettlement = tx.type === 'settlement';
                    const isReversal = tx.type === 'reversal';
                    return (
                      <li key={tx.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCustomer(tx.customerId);
                            setEditingPhone(false);
                          }}
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 truncate">
                              {tx.customerName}
                              <span className="text-slate-400 font-normal"> · {tx.receiptNumber}</span>
                            </p>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {tx.description}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className={`font-mono text-xs font-semibold tabular-nums ${
                                isReversal
                                  ? 'text-red-700'
                                  : isSettlement
                                    ? 'text-emerald-700'
                                    : 'text-slate-900'
                              }`}
                            >
                              {isSettlement
                                ? `+ ${formatINR(tx.paidAmount)}`
                                : formatINR(tx.totalAmount)}
                            </p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {formatShortTime(tx.createdAt)}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* RIGHT: Dedicated Customer Profile + Digital Khata Timeline */}
          <section
            aria-label="Customer Profile and Digital Khata"
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            {searchDisambiguationNeeded ? (
              <div className="p-10 text-center space-y-3">
                <Users className="h-8 w-8 text-teal-600 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Multiple Customers Match &ldquo;{search.trim()}&rdquo;
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    To prevent opening the wrong khata, choose the exact customer account from the directory list on the left.
                  </p>
                </div>
              </div>
            ) : !activeCustomer ? (
              <div className="p-12 text-center space-y-2">
                <BookOpen className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-900">No Customer Selected</p>
                <p className="text-xs text-slate-500">
                  Choose a customer from the directory to view their profile and digital khata ledger.
                </p>
              </div>
            ) : (
              <div>
                {/* Dedicated Customer Profile Header */}
                <div className="p-4 sm:p-6 border-b border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="h-12 w-12 rounded-xl bg-slate-900 text-white font-display text-sm font-semibold flex items-center justify-center shrink-0">
                        {getInitials(activeCustomer.name)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-xl font-semibold text-slate-900">
                            {activeCustomer.name}
                          </h3>
                          <span className="font-mono text-xs text-slate-400">
                            {activeCustomer.id}
                          </span>
                          {isDemoDataset && SEED_CUSTOMER_IDS.has(activeCustomer.id) && (
                            <span className="text-xs text-slate-500">· Demo account</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          {!editingPhone ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Phone className="h-3 w-3 text-slate-400" />
                              <span className="tabular-nums">
                                {activeCustomer.phone || 'Phone not recorded'}
                              </span>
                              {onStateUpdated && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPhoneInput(activeCustomer.phone);
                                    setPhoneError(null);
                                    setEditingPhone(true);
                                  }}
                                  className="text-teal-700 hover:underline inline-flex items-center gap-0.5 ml-0.5"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                  <span>{activeCustomer.phone ? 'Edit' : 'Add'}</span>
                                </button>
                              )}
                            </span>
                          ) : (
                            <form
                              onSubmit={(e) => void handleSavePhone(e)}
                              className="inline-flex flex-wrap items-center gap-1.5"
                            >
                              <input
                                type="tel"
                                value={phoneInput}
                                onChange={(e) => setPhoneInput(e.target.value)}
                                placeholder="+91 98..."
                                className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={savingPhone}
                                className="px-2 py-0.5 rounded-md bg-teal-600 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                              >
                                {savingPhone ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPhone(false);
                                  setPhoneError(null);
                                }}
                                className="px-1.5 py-0.5 text-xs text-slate-500 hover:text-slate-800"
                              >
                                Cancel
                              </button>
                            </form>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Customer since {formatShortDate(activeCustomer.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Last activity {formatDateTime(activeCustomer.lastTransactionAt)}
                          </span>
                        </div>

                        {phoneError && (
                          <p role="alert" className="text-xs text-red-600 font-medium">
                            {phoneError}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Profile Primary Actions connected to Transaction Engine */}
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => onStartSaleForCustomer(activeCustomer)}
                        className="vd-pressable flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Record Sale</span>
                      </button>
                      <button
                        type="button"
                        disabled={activeCustomer.outstandingUdhaar <= 0}
                        onClick={() => onStartSettlementForCustomer(activeCustomer)}
                        title={
                          activeCustomer.outstandingUdhaar <= 0
                            ? 'No pending udhaar to collect'
                            : 'Collect udhaar payment'
                        }
                        className="vd-pressable flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                      >
                        <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Receive Payment</span>
                      </button>
                      {onViewTransactions && (
                        <button
                          type="button"
                          onClick={() => onViewTransactions(activeCustomer.id)}
                          className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                        >
                          <ReceiptText className="h-3.5 w-3.5 text-slate-500" />
                          <span>View Transactions</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Profile Financial Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-[#F8F8F6]">
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Outstanding Balance</p>
                    <p
                      className={`font-mono text-lg font-semibold tabular-nums mt-1 ${
                        activeCustomer.outstandingUdhaar > 0
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(activeCustomer.outstandingUdhaar)}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Total Purchases</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {formatINR(activeCustomer.totalPurchased)}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Total Payments</p>
                    <p className="font-mono text-lg font-semibold text-emerald-700 tabular-nums mt-1">
                      {formatINR(activeCustomer.totalPaid)}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Entries &amp; Paid Ratio</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {activeCustomer.transactionCount}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        (
                        {activeCustomer.totalPurchased > 0
                          ? `${Math.min(
                              100,
                              Math.round(
                                (activeCustomer.totalPaid / activeCustomer.totalPurchased) * 100
                              )
                            )}%`
                          : '100%'}{' '}
                        paid)
                      </span>
                    </p>
                  </div>
                </div>

                {/* Digital Khata Controls: Search Ledger + Date Range + Type + Order */}
                <div className="p-4 border-b border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={ledgerSearch}
                        onChange={(e) => setLedgerSearch(e.target.value)}
                        placeholder="Search ledger by receipt, item, mode, or amount..."
                        className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
                      />
                      {ledgerSearch && (
                        <button
                          type="button"
                          onClick={() => setLedgerSearch('')}
                          aria-label="Clear ledger search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 max-w-full">
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'sale', label: 'Sales' },
                            { id: 'settlement', label: 'Payments' },
                            { id: 'reversal', label: 'Reversals' },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setLedgerType(t.id)}
                            className={`vd-pressable px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              ledgerType === t.id
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setNewestFirst((v) => !v)}
                        className="vd-pressable inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <ArrowUpDown className="h-3 w-3 text-slate-400" />
                        <span>{newestFirst ? 'Newest first' : 'Oldest first'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 max-w-full">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>Period</span>
                      </span>
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                        {(
                          [
                            { id: 'all', label: 'All Time' },
                            { id: 'today', label: 'Today' },
                            { id: '7d', label: '7d' },
                            { id: '30d', label: '30d' },
                            { id: 'custom', label: 'Custom' },
                          ] as const
                        ).map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setLedgerRange(r.id)}
                            className={`vd-pressable px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              ledgerRange === r.id
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>

                      {ledgerRange === 'custom' && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <input
                            type="date"
                            aria-label="Ledger start date"
                            value={customStart}
                            max={todayKey}
                            onChange={(e) => setCustomStart(e.target.value)}
                            className="rounded-lg border border-slate-200 bg-[#F8F8F6] px-2 py-1 text-xs font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
                          />
                          <span className="text-slate-400">to</span>
                          <input
                            type="date"
                            aria-label="Ledger end date"
                            value={customEnd}
                            max={todayKey}
                            onChange={(e) => setCustomEnd(e.target.value)}
                            className="rounded-lg border border-slate-200 bg-[#F8F8F6] px-2 py-1 text-xs font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
                      <span>
                        {filteredTimeline.length} of {timelineEntries.length} entries
                      </span>
                      {filteredTimeline.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Billed {formatINR(ledgerStats.billed)}</span>
                          <span className="text-emerald-700">
                            Paid {formatINR(ledgerStats.received)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* DIGITAL KHATA LEDGER TIMELINE */}
                {filteredTimeline.length === 0 ? (
                  <EmptyState
                    icon={BookOpen}
                    title={
                      timelineEntries.length === 0
                        ? `No khata entries for ${activeCustomer.name}`
                        : 'No ledger entries match filters'
                    }
                    description={
                      timelineEntries.length === 0
                        ? 'Record the first sale for this customer to begin their running khata timeline.'
                        : 'Clear your ledger search or widen the date range to view earlier entries.'
                    }
                    actionLabel={
                      timelineEntries.length === 0 ? 'Record First Sale' : 'Reset Ledger Filters'
                    }
                    onAction={() => {
                      if (timelineEntries.length === 0) {
                        onStartSaleForCustomer(activeCustomer);
                      } else {
                        setLedgerSearch('');
                        setLedgerType('all');
                        setLedgerRange('all');
                      }
                    }}
                  />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredTimeline.map((entry, idx) => {
                      const { tx, runningBalance, kind, isReversedOriginal, creditDelta } = entry;
                      const isSale = kind === 'sale';
                      const isSettlement = kind === 'settlement';
                      const isReversal = kind === 'reversal';

                      const NodeIcon = isReversal
                        ? RotateCcw
                        : isSettlement
                          ? ArrowDownLeft
                          : tx.udhaarAmount > 0
                            ? Clock
                            : ShoppingBag;

                      const nodeBg = isReversal
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : isSettlement
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : tx.udhaarAmount > 0
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-teal-50 text-teal-700 border-teal-200';

                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => onSelectTransaction(tx)}
                          className={`w-full text-left px-5 py-4 hover:bg-slate-50/90 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600 ${
                            isReversedOriginal ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3.5">
                            {/* Timeline Rail Node */}
                            <div className="flex flex-col items-center shrink-0 pt-0.5">
                              <div
                                className={`h-8 w-8 rounded-lg border flex items-center justify-center ${nodeBg}`}
                              >
                                <NodeIcon className="h-4 w-4" />
                              </div>
                              {idx < filteredTimeline.length - 1 && (
                                <div className="w-px h-5 bg-slate-200 mt-1.5 hidden sm:block" />
                              )}
                            </div>

                            {/* Entry Content */}
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="text-sm font-semibold text-slate-900">
                                      {isReversal
                                        ? 'Adjustment / Reversal'
                                        : isSettlement
                                          ? 'Payment Received'
                                          : 'Sale Recorded'}
                                    </span>
                                    {isSale && tx.udhaarAmount > 0 && !isReversedOriginal && (
                                      <span className="text-xs font-medium text-amber-700">
                                        · Credit Added
                                      </span>
                                    )}
                                    {isSale && tx.udhaarAmount === 0 && !isReversedOriginal && (
                                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                        <span>· Paid in Full</span>
                                      </span>
                                    )}
                                    {isReversedOriginal && (
                                      <span className="text-xs font-medium text-red-700">
                                        · Reversed
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-xs text-slate-700 mt-0.5 truncate">
                                    {tx.description}
                                  </p>
                                </div>

                                <div className="text-right shrink-0">
                                  <p className="text-[11px] font-medium text-slate-500">
                                    Running Balance
                                  </p>
                                  <p
                                    className={`font-mono text-sm font-semibold tabular-nums ${
                                      runningBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {formatINR(runningBalance)}
                                  </p>
                                </div>
                              </div>

                              {/* Financial Breakdown + Reference Row */}
                              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 pt-1 border-t border-slate-100 text-xs">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                                  <span className="font-mono font-medium text-slate-700 tabular-nums">
                                    {tx.receiptNumber}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-slate-400">{tx.id}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {formatDateTime(tx.createdAt)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatPaymentModeLabel(tx.paymentMode)}</span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                                  {isSale && (
                                    <span className="text-slate-700">
                                      Sale {formatINR(tx.totalAmount)}
                                    </span>
                                  )}
                                  <span
                                    className={
                                      isReversal
                                        ? 'text-red-700 font-medium'
                                        : 'text-emerald-700 font-medium'
                                    }
                                  >
                                    {isReversal
                                      ? `Adj ${formatINR(tx.paidAmount)}`
                                      : `Paid ${formatINR(tx.paidAmount)}`}
                                  </span>
                                  {creditDelta !== 0 && (
                                    <span
                                      className={`font-semibold ${
                                        creditDelta > 0 ? 'text-amber-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      {creditDelta > 0
                                        ? `+ ${formatINR(creditDelta)} owed`
                                        : `- ${formatINR(Math.abs(creditDelta))} owed`}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add Customer Modal */}
      <ModalDialog
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add Customer Khata Profile"
        titleIcon={<UserPlus className="h-4.5 w-4.5 text-teal-600 shrink-0" />}
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              disabled={creatingCustomer}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="voicedesk-add-customer-form"
              disabled={creatingCustomer || newName.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{creatingCustomer ? 'Creating...' : 'Create Customer'}</span>
            </button>
          </div>
        }
      >
        <form
          id="voicedesk-add-customer-form"
          onSubmit={(e) => void handleCreateCustomer(e)}
          className="p-6 space-y-4"
        >
          <div>
            <label
              htmlFor="new-customer-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Customer Full Name
            </label>
            <input
              id="new-customer-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Suresh Verma"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label
              htmlFor="new-customer-phone"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Phone Number (optional)
            </label>
            <input
              id="new-customer-phone"
              type="tel"
              maxLength={24}
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="e.g. +91 98290 12345"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          {createError && (
            <p role="alert" className="text-xs text-red-600 font-medium">
              {createError}
            </p>
          )}
        </form>
      </ModalDialog>
    </div>
  );
}
