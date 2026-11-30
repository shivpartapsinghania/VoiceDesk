import { AlertTriangle, HelpCircle, Send } from 'lucide-react';
import { useState } from 'react';
import { formatINR } from '../../lib/format.ts';
import type {
  AmbiguousCustomerCandidate,
  ParsedCommandPreview,
  ProductMatchCandidate,
} from '../../types/voicedesk.ts';

interface ClarificationPanelProps {
  preview: ParsedCommandPreview;
  isBusy: boolean;
  onResolveAmbiguousCustomer: (candidate: AmbiguousCustomerCandidate) => void;
  onResolveAmbiguousProduct: (candidate: ProductMatchCandidate) => void;
  onSubmitFollowUp: (text: string) => Promise<void>;
  onEditCommandText: () => void;
}

export function ClarificationPanel({
  preview,
  isBusy,
  onResolveAmbiguousCustomer,
  onResolveAmbiguousProduct,
  onSubmitFollowUp,
  onEditCommandText,
}: ClarificationPanelProps) {
  const [followUp, setFollowUp] = useState('');
  const structured = preview.structured;

  const ambiguousProducts =
    structured?.products.find(
      (p) => p.matchStatus === 'ambiguous' && p.candidates && p.candidates.length > 1
    )?.candidates ?? [];

  const ambiguousCustomers = preview.ambiguousCustomers ?? [];
  const validationErrors = structured?.validationErrors ?? [];
  const normalizedExpressions = structured?.normalizedExpressions ?? [];

  const showPaymentQuickPicker =
    (structured?.intent === 'SALE' || structured?.intent === 'CREDIT_PAYMENT') &&
    !structured.paymentMethodExplicit &&
    preview.needsClarification;

  const hasClarificationContent =
    preview.needsClarification ||
    Boolean(preview.contradictionDetected) ||
    ambiguousCustomers.length > 1 ||
    ambiguousProducts.length > 1 ||
    validationErrors.length > 0;

  if (!hasClarificationContent && normalizedExpressions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      {normalizedExpressions.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
          <span className="font-medium text-slate-600">Normalized cues:</span>
          {normalizedExpressions.slice(0, 5).map((expr, idx) => (
            <span key={`${expr.source}-${idx}`} className="font-mono text-slate-700">
              “{expr.source}” → {expr.canonical}
              {idx < Math.min(normalizedExpressions.length, 5) - 1 ? ' ·' : ''}
            </span>
          ))}
        </div>
      )}

      {hasClarificationContent && (
        <div
          className={`rounded-lg border px-3.5 py-3 text-xs space-y-2.5 ${
            preview.contradictionDetected ||
            validationErrors.some((e) => e.severity === 'error')
              ? 'border-red-200 bg-red-50/80 text-red-950'
              : 'border-amber-200 bg-amber-50/80 text-amber-950'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 font-semibold">
              {preview.contradictionDetected ? (
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <HelpCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <span>
                {preview.clarificationPrompt ||
                  structured?.clarificationQuestion ||
                  'Please clarify or confirm details before proceeding.'}
              </span>
            </div>
            <button
              type="button"
              onClick={onEditCommandText}
              className="text-[11px] font-medium text-slate-700 underline hover:text-slate-900 shrink-0"
            >
              Edit command
            </button>
          </div>

          {validationErrors.length > 0 && (
            <ul className="space-y-1 pl-5 list-disc">
              {validationErrors.map((err, i) => (
                <li
                  key={`${err.code}-${i}`}
                  className={err.severity === 'error' ? 'text-red-800' : 'text-amber-900'}
                >
                  <span className="font-medium">{err.field}:</span> {err.message}
                </li>
              ))}
            </ul>
          )}

          {ambiguousCustomers.length > 1 && (
            <div className="space-y-1.5 pt-0.5">
              <p className="text-[11px] font-medium text-slate-700">
                Select matching customer account:
              </p>
              <div className="flex flex-wrap gap-2">
                {ambiguousCustomers.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onResolveAmbiguousCustomer(cand)}
                    className="vd-pressable px-3 py-2 min-h-[38px] rounded-lg border border-amber-300 bg-white text-xs font-medium text-slate-900 hover:border-teal-600 hover:text-teal-800 transition-colors"
                  >
                    {cand.name} · Due {formatINR(cand.outstandingUdhaar)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {ambiguousProducts.length > 1 && (
            <div className="space-y-1.5 pt-0.5">
              <p className="text-[11px] font-medium text-slate-700">
                Select matching product SKU:
              </p>
              <div className="flex flex-wrap gap-2">
                {ambiguousProducts.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onResolveAmbiguousProduct(cand)}
                    className="vd-pressable px-3 py-2 min-h-[38px] rounded-lg border border-amber-300 bg-white text-xs font-medium text-slate-900 hover:border-teal-600 hover:text-teal-800 transition-colors"
                  >
                    {cand.name} ({cand.sku}) · Stock {cand.stockQty} {cand.unit}
                  </button>
                ))}
              </div>
            </div>
          )}

          {showPaymentQuickPicker && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] font-medium text-slate-700">
                Clarify payment mode:
              </span>
              {(['Cash', 'UPI', 'Bank transfer'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onSubmitFollowUp(`${mode} se payment hua`)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-[11px] font-medium text-slate-800 hover:border-teal-600 hover:text-teal-800"
                >
                  {mode}
                </button>
              ))}
            </div>
          )}

          {preview.intentType !== 'query' && preview.intentType !== 'unsupported' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (followUp.trim().length >= 2 && !isBusy) {
                  const text = followUp.trim();
                  setFollowUp('');
                  void onSubmitFollowUp(text);
                }
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                disabled={isBusy}
                placeholder="Reply to clarify (e.g. 'Total bill 1500 tha' or 'Mohan Kumar')"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isBusy || followUp.trim().length < 2}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400"
              >
                <Send className="h-3 w-3" />
                <span>Apply</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
