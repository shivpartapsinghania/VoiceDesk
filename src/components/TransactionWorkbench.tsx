import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LayoutDashboard,
  Loader2,
  Printer,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  buildWhatsAppReceiptText,
  formatDateTime,
  formatINR,
  formatPaymentModeLabel,
} from '../lib/format.ts';
import type {
  AmbiguousCustomerCandidate,
  CreateTransactionInput,
  CreateTransactionResult,
  Customer,
  ParsedCommandPreview,
  PaymentMode,
  ShopProfile,
} from '../types/voicedesk.ts';

export type WorkbenchPhase = 'idle' | 'parsing' | 'error' | 'preview' | 'receipt';
type FormTransactionType = 'sale' | 'settlement';

interface TransactionWorkbenchProps {
  phase: WorkbenchPhase;
  preview: ParsedCommandPreview | null;
  parseError: string | null;
  saveError: string | null;
  isSaving: boolean;
  receiptResult: CreateTransactionResult | null;
  shop: ShopProfile | null;
  customers: Customer[];
  onApproveAndSave: (payload: CreateTransactionInput) => void;
  onDiscard: () => void;
  onRetryParse: () => void;
  onSwitchToManual: () => void;
  onRecordAnother: () => void;
  onResolveAmbiguousCustomer?: (candidate: AmbiguousCustomerCandidate) => void;
  onViewLedger?: (customerId?: string) => void;
  onViewDashboard?: () => void;
  onReverseTransaction?: (txId: string, reason?: string) => Promise<void>;
  isReversing?: boolean;
}

const SALE_PAYMENT_MODES: Array<{ id: PaymentMode; label: string }> = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'bank', label: 'Bank' },
  { id: 'credit', label: 'Full Udhaar' },
];

const SETTLEMENT_PAYMENT_MODES: Array<{ id: PaymentMode; label: string }> = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'bank', label: 'Bank' },
];

export function TransactionWorkbench({
  phase,
  preview,
  parseError,
  saveError,
  isSaving,
  receiptResult,
  shop,
  customers,
  onApproveAndSave,
  onDiscard,
  onRetryParse,
  onSwitchToManual,
  onRecordAnother,
  onResolveAmbiguousCustomer,
  onViewLedger,
  onViewDashboard,
  onReverseTransaction,
  isReversing = false,
}: TransactionWorkbenchProps) {
  const [intentType, setIntentType] = useState<FormTransactionType>('sale');
  const [customerName, setCustomerName] = useState('');
  const [matchedCustomerId, setMatchedCustomerId] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [copied, setCopied] = useState(false);
  const [confirmUndoOpen, setConfirmUndoOpen] = useState(false);
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState<string>(() =>
    crypto.randomUUID()
  );
  const lastSubmittedKeyRef = useRef<string | null>(null);
  const lastPreviewRef = useRef<ParsedCommandPreview | null>(null);

  const rotateKeyIfPreviouslySubmitted = () => {
    if (lastSubmittedKeyRef.current !== null) {
      setDraftIdempotencyKey(crypto.randomUUID());
      lastSubmittedKeyRef.current = null;
    }
  };

  useEffect(() => {
    if (preview) {
      const prev = lastPreviewRef.current;
      const isAmbiguityResolutionOnly =
        Boolean(prev) &&
        Boolean(prev?.ambiguousCustomers && prev.ambiguousCustomers.length > 1) &&
        !preview.ambiguousCustomers?.length &&
        prev?.rawCommand === preview.rawCommand &&
        prev?.totalAmount === preview.totalAmount &&
        prev?.paidAmount === preview.paidAmount;

      setCustomerName(preview.customerName);
      setMatchedCustomerId(preview.matchedCustomerId);
      if (!isAmbiguityResolutionOnly) {
        setIntentType(preview.intentType === 'settlement' ? 'settlement' : 'sale');
        setDescription(preview.description);
        setTotalAmountInput(preview.totalAmount > 0 ? String(preview.totalAmount) : '');
        setPaidAmountInput(String(preview.paidAmount));
        setPaymentMode(preview.paymentMode);
        setConfirmUndoOpen(false);
      }
      setDraftIdempotencyKey(crypto.randomUUID());
      lastSubmittedKeyRef.current = null;
      lastPreviewRef.current = preview;
    } else {
      lastPreviewRef.current = null;
    }
  }, [preview]);

  useEffect(() => {
    if (phase === 'receipt') {
      setConfirmUndoOpen(false);
    }
  }, [phase, receiptResult?.transaction.id]);

  const activeMatchedCustomer =
    (matchedCustomerId ? customers.find((c) => c.id === matchedCustomerId) : undefined) ||
    customers.find(
      (c) => c.name.trim().toLowerCase() === customerName.trim().toLowerCase()
    );

  const existingUdhaar = activeMatchedCustomer ? activeMatchedCustomer.outstandingUdhaar : 0;
  const totalAmount = Number(totalAmountInput) || 0;
  const paidAmount =
    intentType === 'sale' && paymentMode === 'credit' ? 0 : Number(paidAmountInput) || 0;

  const udhaarDelta =
    intentType === 'settlement'
      ? -paidAmount
      : Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);

  const projectedBalance = Math.max(
    0,
    Math.round((existingUdhaar + udhaarDelta) * 100) / 100
  );

  const isSettlementValid =
    intentType === 'settlement' &&
    Boolean(activeMatchedCustomer) &&
    paidAmount > 0 &&
    paidAmount <= existingUdhaar;

  const isSaleValid =
    intentType === 'sale' &&
    totalAmount > 0 &&
    paidAmount >= 0 &&
    paidAmount <= totalAmount &&
    customerName.trim().length > 0;

  const hasUnresolvedAmbiguity =
    Boolean(preview?.ambiguousCustomers && preview.ambiguousCustomers.length > 1) &&
    !matchedCustomerId &&
    !activeMatchedCustomer &&
    customerName.trim().toLowerCase() === (preview?.customerName ?? '').trim().toLowerCase();

  const hasUnresolvedContradiction =
    Boolean(preview?.contradictionDetected) &&
    totalAmount === preview?.totalAmount &&
    paidAmount === preview?.paidAmount;

  const isFormValid =
    !hasUnresolvedAmbiguity &&
    !hasUnresolvedContradiction &&
    (intentType === 'settlement' ? isSettlementValid : isSaleValid);

  const handleModeChange = (nextMode: PaymentMode) => {
    rotateKeyIfPreviouslySubmitted();
    setPaymentMode(nextMode);
    if (nextMode === 'credit') {
      setPaidAmountInput('0');
    } else if (paidAmountInput === '0' && totalAmount > 0 && preview?.paymentMode === 'credit') {
      setPaidAmountInput(String(totalAmount));
    }
  };

  const handleCopySummary = async () => {
    if (!receiptResult || !shop) return;
    const text = buildWhatsAppReceiptText(
      receiptResult.transaction,
      shop,
      receiptResult.customer.outstandingUdhaar
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleConfirmSave = () => {
    if (!isFormValid || isSaving) return;
    if (lastSubmittedKeyRef.current === draftIdempotencyKey && !saveError) return;
    lastSubmittedKeyRef.current = draftIdempotencyKey;

    onApproveAndSave({
      type: intentType,
      customerId: activeMatchedCustomer?.id ?? null,
      customerName: customerName.trim(),
      customerPhone: activeMatchedCustomer?.phone ?? '',
      description:
        description.trim() ||
        (intentType === 'settlement' ? 'Khata Udhaar Settlement' : 'General Retail Goods'),
      totalAmount: intentType === 'settlement' ? paidAmount : totalAmount,
      paidAmount,
      paymentMode:
        intentType === 'settlement' && paymentMode === 'credit' ? 'cash' : paymentMode,
      rawCommand: preview?.rawCommand ?? '',
      idempotencyKey: draftIdempotencyKey,
    });
  };

  if (phase === 'idle') {
    return (
      <section
        aria-label="Transaction Preview and Receipt Workspace"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-6"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <ShieldCheck className="h-5 w-5 text-teal-600 shrink-0" />
            <h2 className="font-display text-lg font-semibold">
              Approval &amp; Receipt Workbench
            </h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Financial records are never saved without your explicit approval. VoiceDesk extracts the customer, payment split, and any uncertain fields here for verification.
          </p>
        </div>

        <ol className="divide-y divide-slate-100 border-t border-b border-slate-100">
          <li className="py-3.5 flex items-start gap-3">
            <span className="font-mono text-xs font-semibold text-teal-700 mt-0.5">01</span>
            <div>
              <p className="text-sm font-medium text-slate-900">Match Customer &amp; Intent</p>
              <p className="text-xs text-slate-500">
                Distinguishes new sales, partial udhaar entries, and khata repayments.
              </p>
            </div>
          </li>
          <li className="py-3.5 flex items-start gap-3">
            <span className="font-mono text-xs font-semibold text-teal-700 mt-0.5">02</span>
            <div>
              <p className="text-sm font-medium text-slate-900">Verify Totals Before Saving</p>
              <p className="text-xs text-slate-500">
                Edit customer, bill total, payment received, or mode with live udhaar checks.
              </p>
            </div>
          </li>
          <li className="py-3.5 flex items-start gap-3">
            <span className="font-mono text-xs font-semibold text-teal-700 mt-0.5">03</span>
            <div>
              <p className="text-sm font-medium text-slate-900">Save &amp; Issue Digital Receipt</p>
              <p className="text-xs text-slate-500">
                Calculates credit server-side, updates khata, and prevents duplicate entries.
              </p>
            </div>
          </li>
        </ol>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Awaiting command input</span>
          <button
            type="button"
            onClick={onSwitchToManual}
            className="vd-pressable font-medium text-teal-700 hover:text-teal-800 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600"
          >
            Open blank entry form
          </button>
        </div>
      </section>
    );
  }

  if (phase === 'parsing') {
    return (
      <section
        aria-label="Parsing Transaction Command"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5 animate-pulse"
      >
        <div className="flex items-center justify-between">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="h-4 w-24 bg-slate-100 rounded" />
        </div>
        <div className="h-10 w-full bg-slate-100 rounded-lg" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-16 bg-slate-100 rounded-lg" />
          <div className="h-16 bg-slate-100 rounded-lg" />
        </div>
        <div className="border-t border-slate-100 pt-4 space-y-2.5">
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="h-4 w-3/4 bg-slate-100 rounded" />
        </div>
      </section>
    );
  }

  if (phase === 'error') {
    return (
      <section
        aria-label="Command Error"
        className="vd-animate-view bg-white border border-red-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-6"
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-red-700">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <h2 className="font-display text-lg font-semibold">Unable to Parse Command</h2>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            {parseError || 'We could not extract a valid sale or payment from your command.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onRetryParse}
            className="vd-pressable inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Retry Parse</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToManual}
            className="vd-pressable px-4 py-2.5 min-h-[40px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Enter Manually
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="vd-pressable px-3 py-2 min-h-[40px] text-sm font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            Cancel
          </button>
        </div>
      </section>
    );
  }

  if (phase === 'receipt' && receiptResult) {
    const { transaction, customer, previousUdhaar, duplicatePrevented } = receiptResult;
    const isSettlement = transaction.type === 'settlement';
    const isReversed = transaction.status === 'reversed';

    return (
      <section
        id="voicedesk-printable-receipt"
        aria-label="Saved Transaction Receipt"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-start gap-2.5">
              {isReversed ? (
                <RotateCcw className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {isReversed
                    ? 'Entry Safely Reversed'
                    : isSettlement
                      ? 'Khata Payment Saved'
                      : 'Transaction Saved & Receipt Issued'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                  <span className="font-mono font-medium text-slate-700">
                    {transaction.receiptNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-500">ID {transaction.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateTime(transaction.createdAt)}</span>
                </p>
              </div>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                isReversed ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {isReversed
                ? 'Reversed'
                : isSettlement
                  ? 'Khata Settled'
                  : transaction.udhaarAmount === 0
                    ? 'Paid in Full'
                    : 'Udhaar Updated'}
            </span>
          </div>

          {duplicatePrevented && !isReversed && (
            <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-teal-900">
              Duplicate submission prevented — displaying the saved transaction already recorded for this confirmation.
            </div>
          )}

          {isReversed && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              This entry was reversed via an audit contra-entry without deleting financial history. {customer.name}&apos;s khata balance and store metrics have been restored.
            </div>
          )}

          {confirmUndoOpen && !isReversed && onReverseTransaction && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 space-y-2.5 text-xs text-amber-900 print:hidden">
              <p className="font-semibold">
                Undo {transaction.receiptNumber} via safe reversal entry?
              </p>
              <p className="text-amber-800">
                Historical records are never deleted. VoiceDesk will post a contra-entry to restore {customer.name}&apos;s khata balance and store totals.
              </p>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={isReversing}
                  onClick={async () => {
                    await onReverseTransaction(
                      transaction.id,
                      'Reversed immediately from receipt confirmation'
                    );
                    setConfirmUndoOpen(false);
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
                  onClick={() => setConfirmUndoOpen(false)}
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                >
                  Keep Entry
                </button>
              </div>
            </div>
          )}

          {/* Crisp Receipt Summary Grid */}
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3.5 text-sm border-b border-slate-200 pb-4">
            <div>
              <dt className="text-xs text-slate-500">Transaction ID</dt>
              <dd className="font-mono text-xs font-semibold text-slate-900 mt-0.5 tabular-nums">
                {transaction.id}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Customer</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{transaction.customerName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Payment Mode</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {formatPaymentModeLabel(transaction.paymentMode)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">
                {isSettlement ? 'Entry Type' : 'Sale Amount'}
              </dt>
              <dd className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                {isSettlement ? 'Khata Payment' : formatINR(transaction.totalAmount)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Received Amount</dt>
              <dd className="font-mono font-semibold text-emerald-700 mt-0.5 tabular-nums">
                {formatINR(transaction.paidAmount)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">
                {isSettlement ? 'Udhaar Cleared' : 'Credit Amount'}
              </dt>
              <dd
                className={`font-mono font-semibold mt-0.5 tabular-nums ${
                  isSettlement
                    ? 'text-emerald-700'
                    : transaction.udhaarAmount > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {isSettlement
                  ? formatINR(transaction.paidAmount)
                  : formatINR(transaction.udhaarAmount)}
              </dd>
            </div>
          </dl>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>Particulars</span>
              <span className="font-medium text-slate-900">{transaction.description}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Timestamp</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatDateTime(transaction.createdAt)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600 pt-1.5 border-t border-slate-100">
              <span>Customer Total Khata Balance</span>
              <span className="font-mono tabular-nums">
                <span className="text-slate-400">{formatINR(previousUdhaar)}</span>
                <span className="mx-1.5 text-slate-400" aria-hidden="true">→</span>
                <span className="font-semibold text-slate-900">
                  {formatINR(customer.outstandingUdhaar)}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100 print:hidden">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopySummary}
                className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Copied Summary</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Bill</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
              {!isReversed && onReverseTransaction && !confirmUndoOpen && (
                <button
                  type="button"
                  onClick={() => setConfirmUndoOpen(true)}
                  className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Undo / Reverse</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onViewLedger && (
                <button
                  type="button"
                  onClick={() => onViewLedger(customer.id)}
                  className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <BookOpen className="h-3.5 w-3.5 text-amber-600" />
                  <span>View Ledger</span>
                </button>
              )}
              {onViewDashboard && (
                <button
                  type="button"
                  onClick={onViewDashboard}
                  className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <LayoutDashboard className="h-3.5 w-3.5 text-slate-500" />
                  <span>Dashboard</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRecordAnother}
                className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
              >
                <span>Record Another Sale</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // phase === 'preview'
  if (preview?.intentType === 'unsupported') {
    return (
      <section
        aria-label="Unsupported Intent Response"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
            <div>
              <span className="text-xs font-medium text-amber-700">
                Unsupported Workflow
              </span>
              <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                Not Supported in VoiceDesk Yet
              </h2>
            </div>
            <span className="text-xs text-slate-400">{preview.languageDetected}</span>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">
            {preview.assistantReply || preview.unsupportedReason}
          </p>

          <div className="border-t border-slate-100 pt-3 space-y-2 text-xs text-slate-600">
            <p className="font-medium text-slate-800">Supported commands today:</p>
            <ul className="space-y-1 text-slate-600 list-disc pl-4">
              <li>Record a retail sale (full payment, partial cash/UPI + udhaar, or full udhaar)</li>
              <li>Receive udhaar payment from an existing customer</li>
              <li>Check a customer&apos;s khata balance, daily sales summary, or low-stock items</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onSwitchToManual}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Manual Entry
          </button>
          <button
            type="button"
            onClick={onRecordAnother}
            className="px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Try Another Command
          </button>
        </div>
      </section>
    );
  }

  if (preview?.intentType === 'query') {
    const qa = preview.queryAnswer ?? {
      title: 'Store Ledger Answer',
      summary: preview.confidenceNote,
      highlights: [],
    };
    return (
      <section
        aria-label="VoiceDesk Query Answer"
        className="vd-animate-view bg-white border border-teal-300 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
            <div>
              <span className="text-xs font-medium text-teal-700">Ledger Query Answer</span>
              <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                {qa.title}
              </h2>
            </div>
            <span className="text-xs text-slate-400">{preview.languageDetected}</span>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{qa.summary}</p>

          {qa.highlights.length > 0 && (
            <div className="border-t border-b border-slate-200 divide-y divide-slate-100">
              {qa.highlights.map((item) => (
                <div
                  key={item.label}
                  className="py-2.5 flex items-center justify-between gap-4 text-sm"
                >
                  <span className="text-slate-600">{item.label}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onDiscard}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Clear Answer
          </button>
          <button
            type="button"
            onClick={onRecordAnother}
            className="px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Ask Another Command
          </button>
        </div>
      </section>
    );
  }

  const modeOptions =
    intentType === 'settlement' ? SETTLEMENT_PAYMENT_MODES : SALE_PAYMENT_MODES;
  const effectivePaymentMode: PaymentMode =
    intentType === 'settlement' && paymentMode === 'credit' ? 'cash' : paymentMode;

  const clarificationItems = [
    ...(preview?.missingFields ?? []).map((f) => `Missing: ${f}`),
    ...(preview?.uncertaintyFlags ?? []),
  ];

  return (
    <section
      aria-label="Review and Approve Transaction"
      className="vd-animate-view bg-white border border-teal-300 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {intentType === 'settlement'
                ? 'Transaction Review · Khata Collection'
                : 'Transaction Review · Sale & Udhaar'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {preview?.confidenceNote || 'Review details below before saving to the ledger.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium shrink-0">
            {activeMatchedCustomer ? (
              <span className="inline-flex items-center gap-1 text-teal-700">
                <UserCheck className="h-3.5 w-3.5" />
                <span>Existing Khata</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-slate-600">
                <UserPlus className="h-3.5 w-3.5" />
                <span>New Customer</span>
              </span>
            )}
          </div>
        </div>

        {/* High-Clarity 5-Field Financial Review Hierarchy */}
        <div className="rounded-lg bg-[#F8F8F6] px-4 py-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-3">
            <div className="flex sm:block items-baseline justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {intentType === 'settlement' ? 'Collection' : 'Sale Total'}
              </p>
              <p className="sm:mt-1 font-mono text-lg sm:text-xl font-semibold text-slate-900 tabular-nums">
                {intentType === 'settlement' ? formatINR(paidAmount) : formatINR(totalAmount)}
              </p>
            </div>
            <div className="flex sm:block items-baseline justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Payment Received
              </p>
              <p className="sm:mt-1 font-mono text-lg sm:text-xl font-semibold text-emerald-700 tabular-nums">
                {formatINR(paidAmount)}
              </p>
            </div>
            <div className="flex sm:block items-baseline justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {intentType === 'settlement' ? 'Udhaar Cleared' : 'Remaining Credit'}
              </p>
              <p
                className={`sm:mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums ${
                  intentType === 'settlement'
                    ? 'text-emerald-700'
                    : udhaarDelta > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {intentType === 'settlement' ? formatINR(paidAmount) : formatINR(udhaarDelta)}
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200/80 pt-2.5 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Customer
              </span>
              <span className="font-semibold text-slate-900 mt-0.5 block truncate">
                {customerName.trim() || 'Select customer'}
              </span>
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                Payment Method
              </span>
              <span className="font-semibold text-slate-900 mt-0.5 block">
                {formatPaymentModeLabel(effectivePaymentMode)}
              </span>
            </div>
          </div>
        </div>

        {/* Uncertainty, Contradiction & Missing Info Verification Notice */}
        {preview?.needsClarification &&
          (clarificationItems.length > 0 ||
            Boolean(preview.ambiguousCustomers?.length) ||
            Boolean(preview.contradictionDetected)) && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-2 ${
                preview.contradictionDetected
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 font-semibold ${
                  preview.contradictionDetected ? 'text-red-800' : 'text-amber-800'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{preview.clarificationPrompt || 'Please verify before confirming'}</span>
              </div>

              {preview.ambiguousCustomers &&
                preview.ambiguousCustomers.length > 1 &&
                onResolveAmbiguousCustomer && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {preview.ambiguousCustomers.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => onResolveAmbiguousCustomer(cand)}
                        className="px-2.5 py-1.5 rounded-md border border-amber-300 bg-white text-xs font-medium text-slate-900 hover:border-teal-600 hover:text-teal-800 transition-colors"
                      >
                        {cand.name} (Due {formatINR(cand.outstandingUdhaar)})
                      </button>
                    ))}
                  </div>
                )}

              {clarificationItems.length > 0 && (
                <ul
                  className={`list-disc pl-4 space-y-0.5 ${
                    preview.contradictionDetected ? 'text-red-800' : 'text-amber-800'
                  }`}
                >
                  {clarificationItems.map((flag) => (
                    <li key={flag}>{flag}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

        {/* Entry Type Toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              rotateKeyIfPreviouslySubmitted();
              setIntentType('sale');
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              intentType === 'sale'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            New Sale + Udhaar
          </button>
          <button
            type="button"
            onClick={() => {
              rotateKeyIfPreviouslySubmitted();
              setIntentType('settlement');
              if (paymentMode === 'credit') setPaymentMode('cash');
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              intentType === 'settlement'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Collect Past Udhaar
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="preview-customer-name"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Customer
            </label>
            <input
              id="preview-customer-name"
              list="voicedesk-customer-list"
              type="text"
              value={customerName}
              onChange={(e) => {
                rotateKeyIfPreviouslySubmitted();
                setCustomerName(e.target.value);
                setMatchedCustomerId(null);
              }}
              placeholder="e.g. Mohan Kumar"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
            <datalist id="voicedesk-customer-list">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="preview-description"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              {intentType === 'settlement' ? 'Payment Note' : 'Items / Note'}
            </label>
            <input
              id="preview-description"
              type="text"
              value={description}
              onChange={(e) => {
                rotateKeyIfPreviouslySubmitted();
                setDescription(e.target.value);
              }}
              placeholder={
                intentType === 'settlement' ? 'Khata settlement' : 'e.g. Samaan / Kirana'
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          {intentType === 'sale' && (
            <div>
              <label
                htmlFor="preview-total-amount"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Sale Amount (₹)
              </label>
              <input
                id="preview-total-amount"
                type="number"
                min="1"
                step="any"
                value={totalAmountInput}
                onChange={(e) => {
                  rotateKeyIfPreviouslySubmitted();
                  setTotalAmountInput(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
              />
            </div>
          )}

          <div className={intentType === 'settlement' ? 'sm:col-span-2' : ''}>
            <label
              htmlFor="preview-paid-amount"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              {intentType === 'settlement'
                ? `Payment Amount (Pending: ${formatINR(existingUdhaar)})`
                : 'Payment Amount (₹)'}
            </label>
            <input
              id="preview-paid-amount"
              type="number"
              min={intentType === 'settlement' ? '1' : '0'}
              step="any"
              disabled={intentType === 'sale' && paymentMode === 'credit'}
              value={
                intentType === 'sale' && paymentMode === 'credit' ? '0' : paidAmountInput
              }
              onChange={(e) => {
                rotateKeyIfPreviouslySubmitted();
                setPaidAmountInput(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1.5">
            Payment Method
          </span>
          <div
            className={`grid gap-1 p-1 bg-slate-100 rounded-lg ${
              modeOptions.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            {modeOptions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeChange(m.id)}
                className={`vd-pressable py-2 sm:py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  paymentMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-3.5 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-600">
              {intentType === 'settlement'
                ? 'Udhaar Reduction'
                : 'Remaining Credit (Server-verified)'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums ${
                intentType === 'settlement'
                  ? 'text-emerald-700'
                  : udhaarDelta > 0
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {intentType === 'settlement' || udhaarDelta === 0 ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
              <span>
                {intentType === 'settlement'
                  ? `- ${formatINR(paidAmount)}`
                  : formatINR(udhaarDelta)}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Customer Khata Balance After Confirmation</span>
            <span className="font-mono tabular-nums">
              {formatINR(existingUdhaar)} →{' '}
              <strong className="text-slate-900">{formatINR(projectedBalance)}</strong>
            </span>
          </div>
        </div>

        {intentType === 'sale' && totalAmount <= 0 && totalAmountInput !== '' && (
          <p role="alert" className="text-xs text-red-600 font-medium">
            Sale amount must be greater than ₹0.
          </p>
        )}

        {intentType === 'sale' && paidAmount < 0 && (
          <p role="alert" className="text-xs text-red-600 font-medium">
            Payment received cannot be negative.
          </p>
        )}

        {intentType === 'sale' && paidAmount > totalAmount && totalAmount > 0 && (
          <p role="alert" className="text-xs text-red-600 font-medium">
            Payment received cannot exceed sale amount ({formatINR(totalAmount)}).
          </p>
        )}

        {intentType === 'settlement' && !activeMatchedCustomer && (
          <p role="alert" className="text-xs text-red-600 font-medium">
            Select an existing customer khata above to record an udhaar payment.
          </p>
        )}

        {intentType === 'settlement' &&
          activeMatchedCustomer &&
          paidAmount > existingUdhaar && (
            <p role="alert" className="text-xs text-red-600 font-medium">
              Collected amount cannot exceed current pending udhaar ({formatINR(existingUdhaar)}).
            </p>
          )}

        {hasUnresolvedContradiction && (
          <p role="alert" className="text-xs text-red-600 font-medium">
            Edit Sale Amount or Payment Amount above (or reply with a follow-up) to resolve the conflicting amounts.
          </p>
        )}

        {saveError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{saveError}</span>
          </div>
        )}
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-3 border-t border-slate-100">
        <button
          type="button"
          onClick={() => {
            setDraftIdempotencyKey(crypto.randomUUID());
            lastSubmittedKeyRef.current = null;
            onDiscard();
          }}
          disabled={isSaving}
          className="vd-pressable w-full sm:w-auto px-4 py-2.5 min-h-[42px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={!isFormValid || isSaving}
          onClick={handleConfirmSave}
          className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-600 text-sm font-semibold text-white hover:bg-teal-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap"
        >
          {isSaving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Saving Entry...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4" />
              <span>Confirm &amp; Save</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
