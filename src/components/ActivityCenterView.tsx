import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Package,
  ReceiptText,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { formatDateTime, formatINR } from '../lib/format.ts';
import type { ActivityCategory, ActivityEvent } from '../types/voicedesk.ts';

type ActivityFilter = 'all' | ActivityCategory;

interface ActivityCenterViewProps {
  activities: ActivityEvent[];
  loading: boolean;
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  // Neutralize spreadsheet formula prefixes in user-controlled text fields.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function csvNumber(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

export function ActivityCenterView({ activities, loading }: ActivityCenterViewProps) {
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activities.filter((activity) => {
      if (filter !== 'all' && activity.category !== filter) return false;
      if (!query) return true;
      const haystack = [
        activity.category,
        activity.title,
        activity.detail,
        activity.amount === null ? '' : String(activity.amount),
        formatDateTime(activity.createdAt),
      ].join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [activities, filter, search]);

  const exportCsv = () => {
    if (filtered.length === 0) return;
    const rows = [
      ['Date', 'Category', 'Title', 'Details', 'Amount (INR)', 'Event ID'],
      ...filtered.map((event) => [
        event.createdAt,
        event.category,
        event.title,
        event.detail,
        event.amount === null ? '' : csvNumber(event.amount),
        event.id,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `voicedesk-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const getIcon = (cat: ActivityCategory) => {
    switch (cat) {
      case 'sale':
        return <ReceiptText className="h-4 w-4 text-teal-600" />;
      case 'settlement':
        return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
      case 'inventory':
        return <Package className="h-4 w-4 text-amber-600" />;
      case 'expense':
        return <ReceiptText className="h-4 w-4 text-violet-600" />;
      case 'settings':
      case 'ai':
        return <Settings className="h-4 w-4 text-slate-500" />;
    }
  };


  return (
    <section
      aria-label="Business Activity Audit Center"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Activity Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological log of approved sales, khata collections, stock updates, expenses, and settings changes.
            </p>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={loading || filtered.length === 0}
            className="vd-pressable inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Export filtered activity as CSV"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search event, detail, category, date, amount..."
            aria-label="Search activity"
            className="w-full pl-9 pr-9 py-2 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear activity search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'All Events' },
                { id: 'sale', label: 'Sales' },
                { id: 'settlement', label: 'Settlements' },
                { id: 'inventory', label: 'Inventory' },
                { id: 'expense', label: 'Expenses' },
                { id: 'settings', label: 'Settings' },
                { id: 'ai', label: 'AI' },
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
          {!loading && (
            <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
              {filtered.length} / {activities.length}
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-5 space-y-3 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-slate-100 rounded" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <Activity className="h-8 w-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-900">
            {activities.length === 0 ? 'No activity recorded yet' : 'No matching activity'}
          </p>
          <p className="text-xs text-slate-500">
            {activities.length === 0
              ? 'Actions across sales, khata, inventory, and profile appear here automatically.'
              : 'Try changing the category filter or clearing your search.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {filtered.map((event) => (
            <li
              key={event.id}
              className="px-4 sm:px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 shrink-0">{getIcon(event.category)}</div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{event.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5 break-words">{event.detail}</p>
                  <p className="text-xs text-slate-400 mt-1 tabular-nums">
                    {formatDateTime(event.createdAt)}
                  </p>
                </div>
              </div>
              {event.amount !== null && (
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                  {formatINR(event.amount)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
