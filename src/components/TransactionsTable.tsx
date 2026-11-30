import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, ReceiptText, RotateCcw, Search, X } from 'lucide-react';
import { formatINR, formatPaymentModeLabel, formatShortTime } from '../lib/format.ts';
import type { Transaction } from '../types/voicedesk.ts';

type TxFilter = 'all' | 'udhaar' | 'paid' | 'settlement';

interface TransactionsTableProps {
  transactions: Transaction[];
  loading: boolean;
  compact?: boolean;
  customerFilterId?: string | null;
  customerFilterName?: string | null;
  onClearCustomerFilter?: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onViewAll?: () => void;
  onFocusCommand?: () => void;
}

export function TransactionsTable({
  transactions,
  loading,
  compact = false,
  customerFilterId = null,
  customerFilterName = null,
  onClearCustomerFilter,
  onSelectTransaction,
  onViewAll,
  onFocusCommand,
}: TransactionsTableProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TxFilter>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (customerFilterId && tx.customerId !== customerFilterId) {
          return false;
        }
        if (filter === 'udhaar' && (tx.type === 'settlement' || tx.udhaarAmount <= 0)) {
          return false;
        }
        if (filter === 'paid' && (tx.type === 'settlement' || tx.udhaarAmount > 0)) {
          return false;
        }
        if (filter === 'settlement' && tx.type !== 'settlement') {
          return false;
        }
        if (!q) return true;
        return (
          tx.customerName.toLowerCase().includes(q) ||
          tx.description.toLowerCase().includes(q) ||
          tx.receiptNumber.toLowerCase().includes(q)
        );
      })
      .slice(0, compact ? 6 : undefined);
  }, [transactions, search, filter, compact, customerFilterId]);

  return (
    <section
      aria-label={compact ? 'Recent Sales & Credit Entries' : 'All Transactions'}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              {compact
                ? 'Recent Sales & Khata Entries'
                : customerFilterId && customerFilterName
                  ? `Transactions · ${customerFilterName}`
                  : 'Transaction History'}
            </h2>
            {!compact && customerFilterId && onClearCustomerFilter && (
              <button
                type="button"
                onClick={onClearCustomerFilter}
                className="vd-pressable inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline whitespace-nowrap"
              >
                <X className="h-3 w-3" />
                <span>Show all customers</span>
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any entry to inspect, copy, or print its digital receipt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {!compact && (
            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer or receipt..."
                className="pl-8 pr-3 py-2 sm:py-1.5 w-full rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'udhaar', label: 'With Udhaar' },
                { id: 'paid', label: 'Paid Full' },
                ...(compact ? [] : ([{ id: 'settlement', label: 'Settlements' }] as const)),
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

          {compact && onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="vd-pressable text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline whitespace-nowrap"
            >
              View all ({transactions.length})
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-5 space-y-3 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-10 bg-slate-100 rounded" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <ReceiptText className="h-8 w-8 text-slate-300 mx-auto" />
          <div>
            <p className="text-sm font-medium text-slate-900">No matching transactions</p>
            <p className="text-xs text-slate-500 mt-1">
              {transactions.length === 0
                ? 'Record your first voice or text sale to populate the register.'
                : 'Adjust your search or status filter to view entries.'}
            </p>
          </div>
          {transactions.length === 0 && onFocusCommand && (
            <button
              type="button"
              onClick={onFocusCommand}
              className="vd-pressable inline-flex items-center px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors"
            >
              Record First Sale
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Tap-Card List */}
          <div className="sm:hidden divide-y divide-slate-100">
            {filtered.map((tx) => {
              const isSettlement = tx.type === 'settlement';
              const isReversal = tx.type === 'reversal';
              const isReversedOrig = tx.status === 'reversed' && !isReversal;
              const hasUdhaar = !isSettlement && !isReversal && tx.udhaarAmount > 0;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx)}
                  className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 active:bg-slate-100/70 transition-colors space-y-2 ${
                    isReversedOrig ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {tx.customerName}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{tx.description}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {isSettlement || (isReversal && tx.totalAmount === 0)
                          ? formatINR(tx.paidAmount)
                          : formatINR(tx.totalAmount)}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {formatPaymentModeLabel(tx.paymentMode)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100/80">
                    <span className="font-mono text-slate-500 tabular-nums">
                      {tx.receiptNumber} · {formatShortTime(tx.createdAt)}
                    </span>
                    <span
                      className={`font-medium ${
                        isReversal
                          ? 'text-red-700'
                          : isReversedOrig
                            ? 'text-slate-500'
                            : isSettlement
                              ? 'text-teal-700'
                              : hasUdhaar
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                      }`}
                    >
                      {isReversal
                        ? 'Reversal'
                        : isReversedOrig
                          ? 'Reversed'
                          : isSettlement
                            ? 'Khata Settled'
                            : hasUdhaar
                              ? `Udhaar ${formatINR(tx.udhaarAmount)}`
                              : 'Paid in Full'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop & Tablet Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8F8F6] text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5 whitespace-nowrap">Receipt</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Customer & Items</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status & Mode</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Bill</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Paid</th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">Udhaar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((tx) => {
                  const isSettlement = tx.type === 'settlement';
                  const isReversal = tx.type === 'reversal';
                  const isReversedOrig = tx.status === 'reversed' && !isReversal;
                  const hasUdhaar = !isSettlement && !isReversal && tx.udhaarAmount > 0;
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
                      className={`hover:bg-slate-50/90 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600 ${
                        isReversedOrig ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                          {tx.receiptNumber}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {formatShortTime(tx.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">
                          {tx.customerName}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {tx.description}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                          {isReversal ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5 text-red-600 shrink-0" />
                              <span className="text-red-700">Reversal Entry</span>
                            </>
                          ) : isReversedOrig ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                              <span className="text-slate-600">Reversed</span>
                            </>
                          ) : isSettlement ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                              <span className="text-teal-700">Khata Settled</span>
                            </>
                          ) : hasUdhaar ? (
                            <>
                              <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                              <span className="text-amber-700">
                                {tx.paidAmount === 0 ? 'Full Udhaar' : 'Partial Udhaar'}
                              </span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              <span className="text-emerald-700">Paid</span>
                            </>
                          )}
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-600 font-normal">
                            {formatPaymentModeLabel(tx.paymentMode)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {isSettlement || (isReversal && tx.totalAmount === 0)
                          ? '—'
                          : formatINR(tx.totalAmount)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          isReversal ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(tx.paidAmount)}
                      </td>
                      <td
                        className={`py-3 px-5 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                          isReversal
                            ? 'text-slate-600'
                            : hasUdhaar
                              ? 'text-amber-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {isSettlement
                          ? 'Settled'
                          : isReversedOrig
                            ? 'Reversed'
                            : formatINR(tx.udhaarAmount)}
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
  );
}
