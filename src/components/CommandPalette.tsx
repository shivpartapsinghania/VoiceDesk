import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  FileBarChart,
  Banknote,
  Barcode,
  ClipboardCheck,
  CalendarDays,
  Network,
  BookOpen,
  IndianRupee,
  LayoutDashboard,
  Mic,
  Package,
  PenLine,
  ReceiptText,
  Search,
  Settings,
  Sparkles,
  Truck,
  User,
  X,
} from 'lucide-react';
import { formatINR } from '../lib/format.ts';
import type { Customer, InventoryItem, Transaction } from '../types/voicedesk.ts';
import type { NavTab } from './Sidebar.tsx';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  customers: Customer[];
  transactions: Transaction[];
  inventory: InventoryItem[];
  onNavigateTab: (tab: NavTab) => void;
  onFocusVoice: () => void;
  onOpenManualSale: () => void;
  onOpenReceivePayment: (customer?: Customer) => void;
  onSelectCustomer: (customerId: string) => void;
  onSelectTransaction: (tx: Transaction) => void;
}

interface PaletteItem {
  id: string;
  group: 'Quick Actions' | 'Navigation' | 'Customers & Khata' | 'Transactions' | 'Inventory';
  title: string;
  subtitle: string;
  trailing?: string;
  icon: typeof Search;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  customers,
  transactions,
  inventory,
  onNavigateTab,
  onFocusVoice,
  onOpenManualSale,
  onOpenReceivePayment,
  onSelectCustomer,
  onSelectTransaction,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const topDebtor = useMemo(
    () => customers.find((c) => c.outstandingUdhaar > 0),
    [customers]
  );

  const allItems = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-voice',
        group: 'Quick Actions',
        title: 'Open Voice AI Studio',
        subtitle: 'Speak or type a Hindi, Hinglish, or English sale command',
        trailing: 'Voice AI',
        icon: Mic,
        onSelect: () => {
          onFocusVoice();
          onClose();
        },
      },
      {
        id: 'act-manual',
        group: 'Quick Actions',
        title: 'Record a Sale',
        subtitle: 'Open transaction workbench to record sale & partial udhaar',
        trailing: 'New Sale',
        icon: PenLine,
        onSelect: () => {
          onOpenManualSale();
          onClose();
        },
      },
      {
        id: 'act-payment',
        group: 'Quick Actions',
        title: 'Receive a Payment',
        subtitle: topDebtor
          ? `Collect khata udhaar (e.g. ${topDebtor.name} · ${formatINR(topDebtor.outstandingUdhaar)} due)`
          : 'Collect past udhaar payment from an existing customer khata',
        trailing: 'Settlement',
        icon: IndianRupee,
        onSelect: () => {
          onOpenReceivePayment(topDebtor);
          onClose();
        },
      },
    ];

    const nav: PaletteItem[] = [
      {
        id: 'nav-overview',
        group: 'Navigation',
        title: 'Command Center',
        subtitle: 'Daily sales pulse, voice entry & ledger overview',
        icon: LayoutDashboard,
        onSelect: () => {
          onNavigateTab('overview');
          onClose();
        },
      },
      {
        id: 'nav-voice',
        group: 'Navigation',
        title: 'Voice AI Studio',
        subtitle: 'Dedicated acoustic voice workbench with live khata & rate reference',
        icon: Mic,
        onSelect: () => {
          onNavigateTab('voice-studio');
          onClose();
        },
      },
      {
        id: 'nav-tx',
        group: 'Navigation',
        title: 'Transactions',
        subtitle: 'Searchable history of bills, partial payments & reversals',
        icon: ReceiptText,
        onSelect: () => {
          onNavigateTab('transactions');
          onClose();
        },
      },
      {
        id: 'nav-khata',
        group: 'Navigation',
        title: 'Customers & Khata',
        subtitle: 'Customer digital khata balances and udhaar collection',
        icon: BookOpen,
        onSelect: () => {
          onNavigateTab('khata');
          onClose();
        },
      },
      {
        id: 'nav-inv',
        group: 'Navigation',
        title: 'Inventory',
        subtitle: 'Product catalog, low-stock alerts & stock movement history',
        icon: Package,
        onSelect: () => {
          onNavigateTab('inventory');
          onClose();
        },
      },
      {
        id: 'nav-insights',
        group: 'Navigation',
        title: 'Business Insights',
        subtitle: 'Revenue trends, credit flow, payment mix & AI analyst brief',
        icon: BarChart3,
        onSelect: () => {
          onNavigateTab('insights');
          onClose();
        },
      },
      {
        id: 'nav-operations',
        group: 'Navigation',
        title: 'Retail Operations',
        subtitle: 'Purchases, return reviews, cash closing, copilot and stock radar',
        icon: Truck,
        onSelect: () => {
          onNavigateTab('operations');
          onClose();
        },
      },
      {
        id: 'nav-growth',
        group: 'Navigation',
        title: 'Growth & Intelligence',
        subtitle: 'Customer loyalty estimates, staff records, scenario calculator and business search',
        icon: Sparkles,
        onSelect: () => {
          onNavigateTab('growth');
          onClose();
        },
      },
      {
        id: 'nav-finance',
        group: 'Navigation',
        title: 'Finance & Business Vault',
        subtitle: 'Financial snapshot, GST estimate, demand outlook and data export',
        icon: Banknote,
        onSelect: () => {
          onNavigateTab('finance');
          onClose();
        },
      },
      {
        id: 'nav-copilot',
        group: 'Navigation',
        title: 'Business Copilot',
        subtitle: 'Ask grounded questions about sales, stock, credit and expenses',
        icon: Sparkles,
        onSelect: () => { onNavigateTab('copilot'); onClose(); },
      },
      {
        id: 'nav-network',
        group: 'Navigation',
        title: 'Network & Continuity Studio',
        subtitle: 'Branch records, transfer workflow, team role guidance and offline journal',
        icon: Network,
        onSelect: () => { onNavigateTab('network'); onClose(); },
      },
      {
        id: 'nav-reports',
        group: 'Navigation',
        title: 'Reports & Export Studio',
        subtitle: 'Sales, inventory, customer khata and expenses; export CSV and JSON snapshot',
        icon: FileBarChart,
        onSelect: () => { onNavigateTab('reports'); onClose(); },
      },
      {
        id: 'nav-toolkit',
        group: 'Navigation',
        title: 'Retail Toolkit & Continuity',
        subtitle: 'Barcode lookup, customer campaign drafts, local audit trail and export',
        icon: Barcode,
        onSelect: () => { onNavigateTab('toolkit'); onClose(); },
      },
      {
        id: 'nav-suite',
        group: 'Navigation',
        title: 'Business Productivity Suite',
        subtitle: 'Calendar, quotes, orders, service jobs, shifts, budgets, bundles, loyalty, delivery, goals and more',
        icon: CalendarDays,
        onSelect: () => { onNavigateTab('suite'); onClose(); },
      },
      {
        id: 'nav-control',
        group: 'Navigation',
        title: 'Business Control Center',
        subtitle: 'Data quality scan, follow-up tasks, alert thresholds, CSV preview and price notes',
        icon: ClipboardCheck,
        onSelect: () => { onNavigateTab('control'); onClose(); },
      },
      {
        id: 'nav-activity',
        group: 'Navigation',
        title: 'Activity Center',
        subtitle: 'Chronological store audit log',
        icon: Activity,
        onSelect: () => {
          onNavigateTab('activity');
          onClose();
        },
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        title: 'Settings',
        subtitle: 'Store profile, GSTIN, receipt footer & voice dictation language',
        icon: Settings,
        onSelect: () => {
          onNavigateTab('settings');
          onClose();
        },
      },
    ];

    const customerItems: PaletteItem[] = customers.map((c) => ({
      id: `cust-${c.id}`,
      group: 'Customers & Khata',
      title: c.name,
      subtitle: `${c.transactionCount} entries${c.phone ? ` · ${c.phone}` : ''}`,
      trailing:
        c.outstandingUdhaar > 0
          ? `Due ${formatINR(c.outstandingUdhaar)}`
          : 'Settled',
      icon: User,
      onSelect: () => {
        onSelectCustomer(c.id);
        onClose();
      },
    }));

    const txItems: PaletteItem[] = transactions.slice(0, 20).map((tx) => ({
      id: `tx-${tx.id}`,
      group: 'Transactions',
      title: `${tx.receiptNumber} · ${tx.customerName}`,
      subtitle: tx.description,
      trailing: formatINR(tx.type === 'settlement' ? tx.paidAmount : tx.totalAmount),
      icon: ReceiptText,
      onSelect: () => {
        onSelectTransaction(tx);
        onClose();
      },
    }));

    const stockItems: PaletteItem[] = inventory.map((item) => ({
      id: `inv-${item.id}`,
      group: 'Inventory',
      title: item.name,
      subtitle: `${item.sku} · ${item.category}`,
      trailing: `${item.stockQty} ${item.unit} · ${formatINR(item.unitPrice)}`,
      icon: Package,
      onSelect: () => {
        onNavigateTab('inventory');
        onClose();
      },
    }));

    return [...actions, ...nav, ...customerItems, ...txItems, ...stockItems];
  }, [
    customers,
    transactions,
    inventory,
    topDebtor,
    onNavigateTab,
    onFocusVoice,
    onOpenManualSale,
    onOpenReceivePayment,
    onSelectCustomer,
    onSelectTransaction,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems
        .filter(
          (i) =>
            i.group === 'Quick Actions' ||
            i.group === 'Navigation' ||
            (i.group === 'Customers & Khata' &&
              customers.slice(0, 3).some((c) => `cust-${c.id}` === i.id))
        )
        .slice(0, 14);
    }
    return allItems
      .filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.subtitle.toLowerCase().includes(q) ||
          i.group.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [allItems, query, customers]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
      );
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] sm:pt-[10vh] p-3 sm:p-4 bg-slate-900/45 vd-animate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden vd-animate-dialog"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200">
          <Search className="h-4.5 w-4.5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search customers, transactions, stock, or quick actions..."
            className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Clear search query"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <p className="text-sm font-medium text-slate-800">
                No matches for “{query}”
              </p>
              <p className="text-xs text-slate-500">
                Try searching a customer name, receipt number (e.g. VD-2026), SKU, or page.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="inline-flex items-center px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear search
              </button>
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onSelect}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-teal-50/75' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isSelected ? 'text-teal-700' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.trailing && (
                      <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {item.trailing}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400 hidden sm:inline">
                      {item.group}
                    </span>
                    <ArrowRight
                      className={`h-3.5 w-3.5 ${
                        isSelected ? 'text-teal-700' : 'text-slate-300'
                      }`}
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#F8F8F6] border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="font-mono">Ctrl/⌘ + K</span>
        </div>
      </div>
    </div>
  );
}
