import { IndianRupee, CheckCircle2, Clock, Wallet } from 'lucide-react';
import { formatINR } from '../lib/format.ts';
import type { DashboardMetrics } from '../types/voicedesk.ts';

interface MetricsStripProps {
  metrics: DashboardMetrics | null;
  loading: boolean;
}

export function MetricsStrip({ metrics, loading }: MetricsStripProps) {
  if (loading || !metrics) {
    return (
      <section
        aria-label="Daily Business Metrics"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="p-5 space-y-2.5 animate-pulse">
            <div className="h-3.5 w-28 bg-slate-200 rounded" />
            <div className="h-7 w-32 bg-slate-200 rounded" />
            <div className="h-3 w-24 bg-slate-100 rounded" />
          </div>
        ))}
      </section>
    );
  }

  const cards = [
    {
      label: "Today's Sales",
      value: formatINR(metrics.todaySales),
      subtext:
        metrics.todayTransactionCount === 1
          ? '1 bill recorded today'
          : `${metrics.todayTransactionCount} bills recorded today`,
      icon: IndianRupee,
      tone: 'text-slate-600',
    },
    {
      label: 'Cash & UPI Collected',
      value: formatINR(metrics.todayCollected),
      subtext:
        metrics.todaySales > 0
          ? `${Math.round((metrics.todayCollected / metrics.todaySales) * 100)}% collected upfront`
          : 'No collections yet today',
      icon: CheckCircle2,
      tone: 'text-emerald-600',
    },
    {
      label: 'Udhaar Given Today',
      value: formatINR(metrics.todayUdhaar),
      subtext: metrics.todayUdhaar > 0 ? 'Added to customer credit' : 'Zero new credit today',
      icon: Clock,
      tone: 'text-amber-600',
    },
    {
      label: 'Total Store Udhaar',
      value: formatINR(metrics.totalOutstandingUdhaar),
      subtext:
        metrics.customersWithUdhaarCount === 1
          ? '1 customer with balance due'
          : `${metrics.customersWithUdhaarCount} customers with balance due`,
      icon: Wallet,
      tone: metrics.totalOutstandingUdhaar > 0 ? 'text-amber-700' : 'text-emerald-600',
    },
  ];

  return (
    <section
      aria-label="Daily Business Metrics"
      className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div key={card.label} className="p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">{card.label}</span>
              <Icon className={`h-4 w-4 shrink-0 ${card.tone}`} aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {card.value}
            </p>
            <p className="text-xs text-slate-500 truncate">{card.subtext}</p>
          </div>
        );
      })}
    </section>
  );
}
