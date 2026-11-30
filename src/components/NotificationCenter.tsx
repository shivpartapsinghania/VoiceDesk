import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Clock,
  Info,
  Package,
  ReceiptText,
  Settings,
} from 'lucide-react';
import { formatINR, formatShortTime } from '../lib/format.ts';
import type { ActivityEvent, Customer, InventoryItem } from '../types/voicedesk.ts';
import type { NavTab } from './Sidebar.tsx';

interface NotificationCenterProps {
  businessId?: string | null;
  isDemoDataset?: boolean;
  customers: Customer[];
  inventory: InventoryItem[];
  activities: ActivityEvent[];
  onNavigateTab: (tab: NavTab) => void;
  onSelectCustomer: (customerId: string) => void;
  externalCloseSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

interface NotificationItem {
  id: string;
  category: 'alert' | 'activity';
  kind: 'stock' | 'udhaar' | 'sale' | 'settlement' | 'system';
  title: string;
  detail: string;
  timestamp?: string;
  onAction: () => void;
}

export function NotificationCenter({
  businessId,
  isDemoDataset = false,
  customers,
  inventory,
  activities,
  onNavigateTab,
  onSelectCustomer,
  externalCloseSignal = 0,
  onOpenChange,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [readIds, setReadIds] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const storageKey = `vd_read_notifications_${businessId || 'default'}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setReadIds(parsed.filter((v): v is string => typeof v === 'string').slice(0, 200));
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setReadIds([]);
  }, [storageKey]);

  useEffect(() => {
    if (externalCloseSignal > 0) {
      setOpen(false);
    }
  }, [externalCloseSignal]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const persistReadIds = (next: string[]) => {
    setReadIds(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next.slice(-200)));
    } catch {
      // ignore storage quota errors
    }
  };

  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];

    // Operational alerts derived directly from persisted inventory & customer khata state
    for (const item of inventory) {
      if (item.stockQty <= item.lowStockThreshold) {
        items.push({
          id: `stock-${item.id}-${item.stockQty}`,
          category: 'alert',
          kind: 'stock',
          title:
            item.stockQty === 0
              ? `Out of stock: ${item.name}`
              : `Low stock: ${item.name}`,
          detail: `${item.stockQty} ${item.unit} left (alert threshold ${item.lowStockThreshold})`,
          timestamp: item.updatedAt,
          onAction: () => onNavigateTab('inventory'),
        });
      }
    }

    for (const c of customers) {
      if (c.outstandingUdhaar > 0) {
        items.push({
          id: `udhaar-${c.id}-${Math.round(c.outstandingUdhaar)}`,
          category: 'alert',
          kind: 'udhaar',
          title: `Khata due: ${c.name}`,
          detail: `${formatINR(c.outstandingUdhaar)} pending balance`,
          timestamp: c.lastTransactionAt,
          onAction: () => onSelectCustomer(c.id),
        });
      }
    }

    // Recent persisted activity log items
    for (const act of activities.slice(0, 6)) {
      items.push({
        id: `act-${act.id}`,
        category: 'activity',
        kind:
          act.category === 'sale'
            ? 'sale'
            : act.category === 'settlement'
              ? 'settlement'
              : act.category === 'inventory'
                ? 'stock'
                : 'system',
        title: act.title,
        detail: act.detail,
        timestamp: act.createdAt,
        onAction: () => onNavigateTab('activity'),
      });
    }

    return items.slice(0, 12);
  }, [inventory, customers, activities, onNavigateTab, onSelectCustomer]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !readSet.has(n.id)).length,
    [notifications, readSet]
  );

  const visibleItems = useMemo(
    () =>
      filter === 'unread'
        ? notifications.filter((n) => !readSet.has(n.id))
        : notifications,
    [notifications, filter, readSet]
  );

  const markRead = (id: string) => {
    if (readSet.has(id)) return;
    persistReadIds([...readIds, id]);
  };

  const markAllRead = () => {
    const merged = Array.from(new Set([...readIds, ...notifications.map((n) => n.id)]));
    persistReadIds(merged);
  };

  const renderIcon = (kind: NotificationItem['kind'], isUnread: boolean) => {
    const base = isUnread ? '' : 'opacity-65';
    switch (kind) {
      case 'stock':
        return <AlertTriangle className={`h-4 w-4 text-amber-600 shrink-0 mt-0.5 ${base}`} />;
      case 'udhaar':
        return <Clock className={`h-4 w-4 text-teal-600 shrink-0 mt-0.5 ${base}`} />;
      case 'sale':
        return <ReceiptText className={`h-4 w-4 text-slate-700 shrink-0 mt-0.5 ${base}`} />;
      case 'settlement':
        return <Check className={`h-4 w-4 text-emerald-600 shrink-0 mt-0.5 ${base}`} />;
      default:
        return <Settings className={`h-4 w-4 text-slate-500 shrink-0 mt-0.5 ${base}`} />;
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) onOpenChange?.(true);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : 'Open notification center'
        }
        className={`relative h-9 w-9 sm:h-10 sm:w-10 inline-flex items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-teal-600 ${
          open
            ? 'bg-slate-100 text-slate-900'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Bell className={`h-4.5 w-4.5 ${unreadCount > 0 ? 'text-slate-900' : ''}`} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-teal-600 text-white font-mono text-[10px] font-semibold leading-none ring-2 ring-white tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification Center"
          className="vd-animate-popover absolute right-0 mt-2 w-[340px] sm:w-[380px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden z-50"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xs font-semibold text-slate-900">
                Notification Center
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {unreadCount > 0
                  ? `${unreadCount} unread · ${notifications.length} total`
                  : `${notifications.length} recent records`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-teal-700 hover:bg-teal-50 transition-colors"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>
          </div>

          {/* Demo Dataset Honesty Notice */}
          {isDemoDataset && (
            <div className="px-4 py-2 bg-[#F8F8F6] border-b border-slate-200 flex items-center gap-2 text-[11px] text-slate-600">
              <Info className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>Showing alerts from sample demo dataset until live sales begin.</span>
            </div>
          )}

          {/* Filter Strip */}
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filter === 'unread'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigateTab('activity');
              }}
              className="text-[11px] font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              Open Activity Center →
            </button>
          </div>

          {/* Notification List */}
          {visibleItems.length === 0 ? (
            <div className="px-5 py-8 text-center space-y-1.5">
              <Package className="h-6 w-6 text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-800">
                {filter === 'unread' ? 'All caught up' : 'No notifications yet'}
              </p>
              <p className="text-[11px] text-slate-500">
                {filter === 'unread'
                  ? 'Every alert and recent activity item has been reviewed.'
                  : 'Low-stock alerts, pending khata balances, and store activity appear here.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {visibleItems.map((item) => {
                const isUnread = !readSet.has(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        markRead(item.id);
                        setOpen(false);
                        item.onAction();
                      }}
                      className={`w-full px-4 py-3 text-left flex items-start justify-between gap-3 transition-colors ${
                        isUnread
                          ? 'bg-teal-50/35 hover:bg-teal-50/60'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {renderIcon(item.kind, isUnread)}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p
                              className={`text-xs truncate ${
                                isUnread
                                  ? 'font-semibold text-slate-900'
                                  : 'font-medium text-slate-700'
                              }`}
                            >
                              {item.title}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                            {item.detail}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                            <span>{item.category === 'alert' ? 'Operational Alert' : 'Recent Activity'}</span>
                            {item.timestamp && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{formatShortTime(item.timestamp)}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`mt-1 shrink-0 text-[10px] font-medium ${
                          isUnread ? 'text-teal-700' : 'text-slate-400'
                        }`}
                      >
                        {isUnread ? 'Unread' : 'Read'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
