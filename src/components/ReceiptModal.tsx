import { useState } from 'react';
import { Check, CheckCircle2, Copy, Loader2, Printer, RotateCcw } from 'lucide-react';
import {
  buildWhatsAppReceiptText,
  formatDateTime,
  formatINR,
  formatPaymentModeLabel,
} from '../lib/format.ts';
import type { Customer, ShopProfile, Transaction } from '../types/voicedesk.ts';
import { ModalDialog } from './ui/LayoutPrimitives.tsx';

interface ReceiptModalProps {
  transaction: Transaction | null;
  customer: Customer | null;
  shop: ShopProfile | null;
  onClose: () => void;
  onReverseTransaction?: (txId: string, reason?: string) => Promise<void>;
  isReversing?: boolean;
}

export function ReceiptModal({
  transaction,
  customer,
  shop,
  onClose,
  onReverseTransaction,
  isReversing = false,
}: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);
  const [confirmReverseOpen, setConfirmReverseOpen] = useState(false);

  if (!transaction || !shop) return null;

  const isSettlement = transaction.type === 'settlement';
  const isReversal = transaction.type === 'reversal';
  const isReversed = transaction.status === 'reversed';
  const canReverse = !isReversal && !isReversed && Boolean(onReverseTransaction);
  const currentUdhaar = customer?.outstandingUdhaar ?? transaction.udhaarAmount;

  const handleCopy = async () => {
    const text = buildWhatsAppReceiptText(transaction, shop, currentUdhaar);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <ModalDialog
      open={Boolean(transaction)}
      onClose={() => {
        setConfirmReverseOpen(false);
        onClose();
      }}
      title={
        isReversal
          ? 'Reversal Contra-Entry Receipt'
          : isSettlement
            ? 'Udhaar Settlement Receipt'
            : 'Digital Sale Receipt'
      }
      titleIcon={
        isReversal || isReversed ? (
          <RotateCcw className="h-4.5 w-4.5 text-red-600 shrink-0" />
        ) : (
          <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
        )
      }
      printableId="voicedesk-printable-receipt"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="vd-pressable inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>

            {canReverse && !confirmReverseOpen && (
              <button
                type="button"
                onClick={() => setConfirmReverseOpen(true)}
                className="vd-pressable inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Undo / Reverse</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Receipt</span>
          </button>
        </div>
      }
    >
      <div className="p-4 sm:p-6 space-y-5">
        {(isReversed || isReversal) && (
          <div className="vd-animate-view rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {isReversal
              ? 'Audit contra-entry created to reverse an earlier transaction without deleting records.'
              : `This entry was safely reversed${
                  transaction.reversedAt ? ` on ${formatDateTime(transaction.reversedAt)}` : ''
                }.`}
          </div>
        )}

        {confirmReverseOpen && canReverse && (
          <div className="vd-animate-view rounded-lg border border-amber-200 bg-amber-50 p-3.5 space-y-2.5 text-xs text-amber-900">
            <p className="font-semibold">
              Reverse {transaction.receiptNumber} via safe contra-entry?
            </p>
            <p className="text-amber-800">
              Historical records are preserved. A reversal entry will be added to restore{' '}
              {transaction.customerName}&apos;s khata balance and store totals.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isReversing}
                onClick={async () => {
                  await onReverseTransaction?.(
                    transaction.id,
                    'Reversed by owner from receipt view'
                  );
                  setConfirmReverseOpen(false);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-60"
              >
                {isReversing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                <span>{isReversing ? 'Reversing...' : 'Confirm Reversal'}</span>
              </button>
              <button
                type="button"
                disabled={isReversing}
                onClick={() => setConfirmReverseOpen(false)}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                Keep Entry
              </button>
            </div>
          </div>
        )}

        <div className="border-b border-slate-200 pb-4">
          <p className="font-display text-base font-semibold text-slate-900">{shop.name}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {shop.city}
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{shop.phone}</span>
            {shop.gstin && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono">GSTIN {shop.gstin}</span>
              </>
            )}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            <span className="font-mono text-slate-700">{transaction.receiptNumber}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono text-slate-500">ID {transaction.id}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{formatDateTime(transaction.createdAt)}</span>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Customer</p>
            <p className="font-medium text-slate-900 mt-0.5">{transaction.customerName}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Particulars</p>
            <p className="font-medium text-slate-900 mt-0.5">{transaction.description}</p>
          </div>
        </div>

        <div className="border-t border-b border-slate-200 py-3.5 space-y-2 text-sm">
          {!isSettlement && (
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Total Bill</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(transaction.totalAmount)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-slate-600">
              Paid ({formatPaymentModeLabel(transaction.paymentMode)})
            </span>
            <span
              className={`font-mono font-medium tabular-nums ${
                isReversal ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {isSettlement || isReversal
                ? formatINR(transaction.paidAmount)
                : `- ${formatINR(transaction.paidAmount)}`}
            </span>
          </div>
          {!isSettlement && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="font-medium text-slate-900">Bill Udhaar</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  transaction.udhaarAmount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {formatINR(transaction.udhaarAmount)}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>Customer Current Khata Due</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatINR(currentUdhaar)}
          </span>
        </div>

        {transaction.rawCommand && (
          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-400">Recorded from voice / text</p>
            <p className="text-xs text-slate-600 mt-0.5 italic">
              “{transaction.rawCommand}”
            </p>
          </div>
        )}

        {shop.receiptNote && (
          <p className="text-xs text-slate-500 border-t border-slate-100 pt-3">
            {shop.receiptNote}
          </p>
        )}
      </div>
    </ModalDialog>
  );
}
