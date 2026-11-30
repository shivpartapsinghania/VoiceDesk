import { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  X,
  type LucideIcon,
} from 'lucide-react';

/* -------------------------------------------------------------------------- */
/* Page & Section Headers                                                     */
/* -------------------------------------------------------------------------- */

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
      <div className="min-w-0">
        <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-slate-500 max-w-2xl">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

interface SectionHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export function SectionHeader({ title, description, actions }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
        {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Semantic Status Indicator (Zero-Pill Clean Typographic Style)              */
/* -------------------------------------------------------------------------- */

export type StatusTone = 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

interface StatusLabelProps {
  tone: StatusTone;
  label: string;
  icon?: LucideIcon;
  secondaryText?: string;
}

export function StatusLabel({
  tone,
  label,
  icon,
  secondaryText,
}: StatusLabelProps) {
  const toneClasses: Record<StatusTone, string> = {
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    accent: 'text-teal-700',
    neutral: 'text-slate-600',
  };

  const defaultIconMap: Record<StatusTone, LucideIcon> = {
    success: CheckCircle2,
    warning: Clock,
    danger: AlertTriangle,
    accent: CheckCircle2,
    neutral: Info,
  };

  const Icon = icon ?? defaultIconMap[tone];

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
      <Icon className={`h-3.5 w-3.5 shrink-0 ${toneClasses[tone]}`} aria-hidden="true" />
      <span className={toneClasses[tone]}>{label}</span>
      {secondaryText && (
        <>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-slate-600 font-normal">{secondaryText}</span>
        </>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Loading Skeleton & Empty State                                             */
/* -------------------------------------------------------------------------- */

interface LoadingSkeletonProps {
  rows?: number;
  rowHeightClass?: string;
}

export function LoadingSkeleton({
  rows = 4,
  rowHeightClass = 'h-10',
}: LoadingSkeletonProps) {
  const widths = ['w-full', 'w-11/12', 'w-full', 'w-10/12', 'w-full', 'w-9/12'];
  return (
    <div
      className="p-5 space-y-3 animate-pulse vd-animate-view"
      aria-busy="true"
      aria-label="Loading"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={`${rowHeightClass} ${widths[i % widths.length]} bg-slate-100 rounded-lg`}
        />
      ))}
    </div>
  );
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="p-8 sm:p-10 text-center space-y-3 vd-animate-view">
      <Icon className="h-8 w-8 text-slate-300 mx-auto" aria-hidden="true" />
      <div className="space-y-1">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">{description}</p>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="vd-pressable inline-flex items-center px-4 py-2.5 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Reusable Data Table Shell                                                  */
/* -------------------------------------------------------------------------- */

export interface DataColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  className?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: Array<DataColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
}: DataTableProps<T>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200 bg-[#F8F8F6] text-xs font-medium text-slate-500">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`py-2.5 px-4 first:pl-5 last:pr-5 whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                } ${col.className ?? ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-sm">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
              tabIndex={onRowClick ? 0 : undefined}
              className={
                onRowClick
                  ? 'hover:bg-slate-50/90 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600'
                  : 'hover:bg-slate-50/60 transition-colors'
              }
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-3 px-4 first:pl-5 last:pr-5 ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Activity Row Primitive                                                     */
/* -------------------------------------------------------------------------- */

interface ActivityRowProps {
  icon: React.ReactNode;
  title: string;
  detail: string;
  timestamp: string;
  trailing?: React.ReactNode;
  onClick?: () => void;
}

export function ActivityRow({
  icon,
  title,
  detail,
  timestamp,
  trailing,
  onClick,
}: ActivityRowProps) {
  const inner = (
    <div className="flex items-start justify-between gap-4 w-full text-left">
      <div className="flex items-start gap-3 min-w-0">
        <div className="mt-0.5 shrink-0">{icon}</div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">{title}</p>
          <p className="text-xs text-slate-600 mt-0.5">{detail}</p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">{timestamp}</p>
        </div>
      </div>
      {trailing && <div className="shrink-0">{trailing}</div>}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full px-5 py-3.5 hover:bg-slate-50/80 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
      >
        {inner}
      </button>
    );
  }

  return <div className="px-5 py-3.5 hover:bg-slate-50/60 transition-colors">{inner}</div>;
}

/* -------------------------------------------------------------------------- */
/* Accessible Dialog / Modal Primitive                                        */
/* -------------------------------------------------------------------------- */

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  titleIcon?: React.ReactNode;
  maxWidthClass?: string;
  printableId?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  titleIcon,
  maxWidthClass = 'max-w-md',
  printableId,
  children,
  footer,
}: ModalDialogProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const prevFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (prevFocused && typeof prevFocused.focus === 'function') {
        prevFocused.focus();
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/45 vd-animate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id={printableId}
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden vd-animate-dialog`}
      >
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {titleIcon}
            <h3 className="font-display text-base font-semibold text-slate-900 truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="print:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-teal-600 shrink-0"
            aria-label={`Close ${title}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>

        {footer && (
          <div className="px-4 sm:px-6 py-3.5 bg-[#F8F8F6] border-t border-slate-200 print:hidden shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Toast Notification Primitive                                               */
/* -------------------------------------------------------------------------- */

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  const toneMap = {
    success: 'border-emerald-200 bg-white text-slate-900',
    error: 'border-red-200 bg-red-50 text-red-900',
    info: 'border-slate-200 bg-white text-slate-900',
  };

  const Icon =
    toast.tone === 'error'
      ? AlertTriangle
      : toast.tone === 'success'
        ? CheckCircle2
        : Info;

  const iconColor =
    toast.tone === 'error'
      ? 'text-red-600'
      : toast.tone === 'success'
        ? 'text-emerald-600'
        : 'text-teal-600';

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className={`vd-animate-toast fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 max-w-sm w-[calc(100vw-2rem)] rounded-xl border shadow-lg px-4 py-3 flex items-start justify-between gap-3 print:hidden ${toneMap[toast.tone]}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`h-4.5 w-4.5 shrink-0 mt-0.5 ${iconColor}`} />
        <div className="min-w-0">
          <p className="text-sm font-medium">{toast.title}</p>
          {toast.detail && (
            <p className="text-xs text-slate-500 mt-0.5 truncate">{toast.detail}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="h-8 w-8 -mr-1 -mt-0.5 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100/70 transition-colors shrink-0"
        aria-label="Dismiss notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
