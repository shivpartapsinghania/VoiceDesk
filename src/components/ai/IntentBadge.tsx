import type {
  ConfidenceLevel,
  RetailIntent,
  StructuredCommandResult,
} from '../../types/voicedesk.ts';

interface IntentBadgeProps {
  intent: RetailIntent;
  language: string;
  confidenceLevel?: ConfidenceLevel;
  clarificationRequired?: boolean;
  structured?: StructuredCommandResult;
}

const INTENT_META: Record<
  RetailIntent,
  { label: string; toneClass: string }
> = {
  SALE: {
    label: 'Sale + Khata',
    toneClass: 'text-teal-700',
  },
  CREDIT_PAYMENT: {
    label: 'Credit Payment',
    toneClass: 'text-emerald-700',
  },
  STOCK_IN: {
    label: 'Stock Addition',
    toneClass: 'text-sky-700',
  },
  STOCK_ADJUSTMENT: {
    label: 'Stock Reduction',
    toneClass: 'text-amber-700',
  },
  EXPENSE: {
    label: 'Shop Expense',
    toneClass: 'text-violet-700',
  },
  BUSINESS_QUERY: {
    label: 'Business Query',
    toneClass: 'text-slate-800',
  },
  UNSUPPORTED: {
    label: 'Unsupported',
    toneClass: 'text-amber-700',
  },
};

export function IntentBadge({
  intent,
  language,
  confidenceLevel,
  clarificationRequired,
  structured,
}: IntentBadgeProps) {
  const meta = INTENT_META[intent] ?? INTENT_META.UNSUPPORTED;
  const hasErrors = Boolean(
    structured?.validationErrors.some((e) => e.severity === 'error')
  );

  const statusText = hasErrors
    ? 'Validation issue'
    : clarificationRequired || confidenceLevel === 'low'
      ? 'Clarification needed'
      : confidenceLevel === 'medium'
        ? 'Verify details'
        : 'Ready for review';

  const statusTone = hasErrors
    ? 'text-red-700'
    : clarificationRequired || confidenceLevel === 'low'
      ? 'text-amber-700'
      : confidenceLevel === 'medium'
        ? 'text-slate-700'
        : 'text-emerald-700';

  const confidencePct =
    structured &&
    typeof structured.confidence === 'number' &&
    Number.isFinite(structured.confidence)
      ? Math.round(structured.confidence * 100)
      : null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
      <span className={`font-semibold ${meta.toneClass}`}>{meta.label}</span>
      <span className="text-slate-300" aria-hidden="true">
        ·
      </span>
      <span className="text-slate-600">{language || 'Hinglish'}</span>
      <span className="text-slate-300" aria-hidden="true">
        ·
      </span>
      <span className={`font-medium ${statusTone}`}>{statusText}</span>
      {confidencePct !== null && (
        <>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            AI est. {confidencePct}%
          </span>
        </>
      )}
    </div>
  );
}
