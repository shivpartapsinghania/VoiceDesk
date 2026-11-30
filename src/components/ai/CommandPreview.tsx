import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  PackageMinus,
  PackagePlus,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { formatDateTime, formatINR, formatPaymentModeLabel } from '../../lib/format.ts';
import type {
  AdjustInventoryInput,
  AdjustInventoryResult,
  CreateExpenseInput,
  CreateExpenseResult,
  InventoryItem,
  ParsedCommandPreview,
  PaymentMode,
  ProductMatchCandidate,
  StockMovementType,
} from '../../types/voicedesk.ts';
import type { NavTab } from '../Sidebar.tsx';

const EXPENSE_CATEGORIES = [
  'Transport',
  'Rent & Utilities',
  'Supplies & Packaging',
  'Staff & Wages',
  'Maintenance',
  'Tea & Refreshments',
  'Miscellaneous',
] as const;

function getTodayIstDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

interface CommandPreviewProps {
  preview: ParsedCommandPreview;
  inventory: InventoryItem[];
  isSaving: boolean;
  saveError: string | null;
  inventoryReceipt: AdjustInventoryResult | null;
  expenseReceipt: CreateExpenseResult | null;
  onConfirmInventoryAdjustment: (input: AdjustInventoryInput) => Promise<void>;
  onConfirmExpense: (input: CreateExpenseInput) => Promise<void>;
  onResolveAmbiguousProduct: (candidate: ProductMatchCandidate) => void;
  onDiscard: () => void;
  onRecordAnother: () => void;
  onSwitchToManualSale: () => void;
  onNavigateTab: (tab: NavTab) => void;
}

export function CommandPreview({
  preview,
  inventory,
  isSaving,
  saveError,
  inventoryReceipt,
  expenseReceipt,
  onConfirmInventoryAdjustment,
  onConfirmExpense,
  onResolveAmbiguousProduct,
  onDiscard,
  onRecordAnother,
  onSwitchToManualSale,
  onNavigateTab,
}: CommandPreviewProps) {
  // Inventory form state
  const invAction = preview.structured?.inventoryAction;
  const matchedProduct = preview.structured?.products?.[0];
  const [selectedProductId, setSelectedProductId] = useState<string>(
    invAction?.matchedProductId ?? matchedProduct?.matchedProductId ?? ''
  );
  const [adjustmentType, setAdjustmentType] = useState<'addition' | 'reduction'>(
    invAction?.adjustmentType ??
      (preview.intentType === 'stock_adjustment' ? 'reduction' : 'addition')
  );
  const [qtyInput, setQtyInput] = useState<string>(
    invAction?.quantity && invAction.quantity > 0 ? String(invAction.quantity) : ''
  );
  const [movementReason, setMovementReason] = useState<string>(
    invAction?.reason || preview.description || ''
  );

  // Expense form state
  const expData = preview.structured?.expense;
  const [expenseAmountInput, setExpenseAmountInput] = useState<string>(
    expData?.amount && expData.amount > 0
      ? String(expData.amount)
      : preview.totalAmount > 0
        ? String(preview.totalAmount)
        : ''
  );
  const [expenseCategory, setExpenseCategory] = useState<string>(
    expData?.category || 'Miscellaneous'
  );
  const [expenseDate, setExpenseDate] = useState<string>(
    expData?.date || getTodayIstDate()
  );
  const [expensePaymentMode, setExpensePaymentMode] = useState<PaymentMode>(
    expData?.paymentMode && expData.paymentMode !== 'credit'
      ? expData.paymentMode
      : 'cash'
  );
  const [expenseDescription, setExpenseDescription] = useState<string>(
    expData?.description || preview.description || ''
  );

  const [draftKey, setDraftKey] = useState<string>(() => crypto.randomUUID());
  const lastSubmittedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const nextInv = preview.structured?.inventoryAction;
    const nextProd = preview.structured?.products?.[0];
    setSelectedProductId(
      nextInv?.matchedProductId ?? nextProd?.matchedProductId ?? ''
    );
    setAdjustmentType(
      nextInv?.adjustmentType ??
        (preview.intentType === 'stock_adjustment' ? 'reduction' : 'addition')
    );
    setQtyInput(
      nextInv?.quantity && nextInv.quantity > 0 ? String(nextInv.quantity) : ''
    );
    setMovementReason(nextInv?.reason || preview.description || '');

    const nextExp = preview.structured?.expense;
    setExpenseAmountInput(
      nextExp?.amount && nextExp.amount > 0
        ? String(nextExp.amount)
        : preview.totalAmount > 0
          ? String(preview.totalAmount)
          : ''
    );
    setExpenseCategory(nextExp?.category || 'Miscellaneous');
    setExpenseDate(nextExp?.date || getTodayIstDate());
    setExpensePaymentMode(
      nextExp?.paymentMode && nextExp.paymentMode !== 'credit'
        ? nextExp.paymentMode
        : 'cash'
    );
    setExpenseDescription(nextExp?.description || preview.description || '');

    setDraftKey(crypto.randomUUID());
    lastSubmittedKeyRef.current = null;
  }, [preview]);

  const rotateKey = () => {
    if (lastSubmittedKeyRef.current !== null) {
      setDraftKey(crypto.randomUUID());
      lastSubmittedKeyRef.current = null;
    }
  };

  // 1. Saved Inventory Receipt
  if (
    inventoryReceipt &&
    (preview.intentType === 'stock_in' || preview.intentType === 'stock_adjustment')
  ) {
    const { item, movement, duplicatePrevented } = inventoryReceipt;
    return (
      <section
        aria-label="Inventory Adjustment Receipt"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Inventory Stock Updated
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                <span className="font-mono font-medium text-slate-700">
                  {movement.id}
                </span>
                <span aria-hidden="true">·</span>
                <span>{item.sku}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDateTime(movement.createdAt)}</span>
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-emerald-700">
            {movement.quantityDelta >= 0 ? 'Stock Added' : 'Stock Reduced'}
          </span>
        </div>

        {duplicatePrevented && (
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-teal-900">
            Duplicate confirmation prevented — showing the stock movement already recorded.
          </div>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm border-b border-slate-200 pb-4">
          <div>
            <dt className="text-xs text-slate-500">Product</dt>
            <dd className="font-medium text-slate-900 mt-0.5">{item.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Change</dt>
            <dd
              className={`font-mono font-semibold mt-0.5 tabular-nums ${
                movement.quantityDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {movement.quantityDelta >= 0
                ? `+${movement.quantityDelta}`
                : movement.quantityDelta}{' '}
              {item.unit}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Stock Level</dt>
            <dd className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {movement.previousQty} → {movement.newQty} {item.unit}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('inventory')}
            className="px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Inventory
          </button>
          <button
            type="button"
            onClick={onRecordAnother}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <span>Record Another Command</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>
    );
  }

  // 2. Saved Expense Receipt
  if (expenseReceipt && preview.intentType === 'expense') {
    const { expense, duplicatePrevented } = expenseReceipt;
    return (
      <section
        aria-label="Expense Saved Receipt"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Shop Expense Recorded
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                <span className="font-mono font-medium text-slate-700">
                  {expense.id}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatDateTime(expense.incurredAt)}</span>
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-emerald-700">Logged</span>
        </div>

        {duplicatePrevented && (
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-teal-900">
            Duplicate confirmation prevented — displaying saved expense record.
          </div>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm border-b border-slate-200 pb-4">
          <div>
            <dt className="text-xs text-slate-500">Category</dt>
            <dd className="font-medium text-slate-900 mt-0.5">{expense.category}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Amount</dt>
            <dd className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {formatINR(expense.amount)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Paid via</dt>
            <dd className="font-medium text-slate-900 mt-0.5">
              {formatPaymentModeLabel(expense.paymentMode)}
            </dd>
          </div>
        </dl>

        <p className="text-xs text-slate-600">
          Particulars: <span className="font-medium text-slate-900">{expense.description}</span>
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onNavigateTab('activity')}
            className="px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            View Activity Log
          </button>
          <button
            type="button"
            onClick={onRecordAnother}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <span>Record Another Command</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>
    );
  }

  // 3. BUSINESS_QUERY Preview (Read-Only Verified DB Output)
  if (preview.intentType === 'query') {
    const qa = preview.queryAnswer ?? {
      title: 'Store Ledger Answer',
      summary: preview.confidenceNote,
      highlights: [],
    };
    return (
      <section
        aria-label="Verified Business Query Answer"
        className="vd-animate-view bg-white border border-teal-300 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
            <div className="flex items-start gap-2.5">
              <Search className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {qa.title}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {qa.dataSource || 'Computed directly from active store database'}
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-teal-700 whitespace-nowrap">
              Read-only query
            </span>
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDiscard}
              className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear Answer
            </button>
            {qa.suggestedActionTab && (
              <button
                type="button"
                onClick={() => onNavigateTab(qa.suggestedActionTab!)}
                className="inline-flex items-center gap-1 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <span>Open Full View</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onRecordAnother}
            className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Ask Another Command
          </button>
        </div>
      </section>
    );
  }

  // 4. UNSUPPORTED Preview
  if (preview.intentType === 'unsupported') {
    return (
      <section
        aria-label="Unsupported Intent Response"
        className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Unsupported Retail Workflow
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  No ledger or inventory data was modified.
                </p>
              </div>
            </div>
            <span className="text-xs text-slate-500">{preview.languageDetected}</span>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">
            {preview.assistantReply || preview.unsupportedReason}
          </p>

          <div className="border-t border-slate-100 pt-3 space-y-2 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">Supported retail commands:</p>
            <ul className="space-y-1 list-disc pl-4">
              <li>Sales (cash, UPI, bank, partial udhaar, or full udhaar)</li>
              <li>Credit / udhaar repayments from existing customers</li>
              <li>Inventory stock additions and reductions (damage, shrinkage, manual count)</li>
              <li>Shop expenses (transport, rent, utilities, wages, supplies)</li>
              <li>Live store queries (today&apos;s sales, customer udhaar balance, low stock)</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onSwitchToManualSale}
            className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Manual Sale Entry
          </button>
          <button
            type="button"
            onClick={onRecordAnother}
            className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Try Another Command
          </button>
        </div>
      </section>
    );
  }

  // 5. STOCK_IN & STOCK_ADJUSTMENT Confirmation Workbench
  if (preview.intentType === 'stock_in' || preview.intentType === 'stock_adjustment') {
    const activeItem = inventory.find((it) => it.id === selectedProductId) ?? null;
    const qty = Number(qtyInput);
    const isWholePositive = Number.isFinite(qty) && Number.isInteger(qty) && qty > 0;
    const signedDelta = isWholePositive
      ? adjustmentType === 'addition'
        ? qty
        : -qty
      : 0;
    const resultingStock = activeItem ? activeItem.stockQty + signedDelta : null;
    const isNegativeStock = resultingStock !== null && resultingStock < 0;
    const ambiguousProductCandidates =
      matchedProduct?.matchStatus === 'ambiguous'
        ? matchedProduct.candidates ?? []
        : [];
    const hasUnresolvedProductAmbiguity =
      ambiguousProductCandidates.length > 1 && !selectedProductId;

    const canSubmitStock =
      Boolean(activeItem) &&
      isWholePositive &&
      !isNegativeStock &&
      !hasUnresolvedProductAmbiguity &&
      !isSaving;

    const handleConfirmStock = () => {
      if (!canSubmitStock || !activeItem) return;
      if (lastSubmittedKeyRef.current === draftKey && !saveError) return;
      lastSubmittedKeyRef.current = draftKey;

      const movementType: StockMovementType =
        adjustmentType === 'addition'
          ? 'restock'
          : /damage|kharab|toot|expired|spoil/.test(movementReason.toLowerCase())
            ? 'damage'
            : 'adjustment';

      void onConfirmInventoryAdjustment({
        productId: activeItem.id,
        quantityDelta: signedDelta,
        movementType,
        reason:
          movementReason.trim() ||
          (adjustmentType === 'addition' ? 'Voice restock' : 'Voice stock adjustment'),
        rawCommand: preview.rawCommand,
        idempotencyKey: draftKey,
      });
    };

    return (
      <section
        aria-label="Review Inventory Stock Change"
        className="vd-animate-view bg-white border border-teal-300 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
            <div className="flex items-start gap-2.5">
              {adjustmentType === 'addition' ? (
                <PackagePlus className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
              ) : (
                <PackageMinus className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {adjustmentType === 'addition'
                    ? 'Inventory Review · Stock Addition'
                    : 'Inventory Review · Stock Reduction'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review SKU, quantity, and resulting balance before updating inventory.
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-slate-600">
              {activeItem ? activeItem.sku : 'Select SKU'}
            </span>
          </div>

          <div className="rounded-lg bg-[#F8F8F6] px-4 py-3.5 grid grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Current Stock
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {activeItem ? `${activeItem.stockQty} ${activeItem.unit}` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Change
              </p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  adjustmentType === 'addition' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {isWholePositive
                  ? `${signedDelta >= 0 ? `+${signedDelta}` : signedDelta} ${activeItem?.unit ?? ''}`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Resulting Stock
              </p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  isNegativeStock ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {resultingStock !== null && isWholePositive
                  ? `${resultingStock} ${activeItem?.unit ?? ''}`
                  : '—'}
              </p>
            </div>
          </div>

          {ambiguousProductCandidates.length > 1 && !selectedProductId && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2 text-xs">
              <p className="font-semibold text-amber-900">
                Multiple matching products found — select one SKU:
              </p>
              <div className="flex flex-wrap gap-2">
                {ambiguousProductCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      rotateKey();
                      setSelectedProductId(cand.id);
                      onResolveAmbiguousProduct(cand);
                    }}
                    className="px-3 py-1.5 rounded-md border border-amber-300 bg-white font-medium text-slate-900 hover:border-teal-600"
                  >
                    {cand.name} ({cand.sku}) · {cand.stockQty} {cand.unit}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                rotateKey();
                setAdjustmentType('addition');
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                adjustmentType === 'addition'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock Addition (+)
            </button>
            <button
              type="button"
              onClick={() => {
                rotateKey();
                setAdjustmentType('reduction');
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                adjustmentType === 'reduction'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock Reduction (-)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="preview-stock-product"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Catalog Product
              </label>
              <select
                id="preview-stock-product"
                value={selectedProductId}
                onChange={(e) => {
                  rotateKey();
                  setSelectedProductId(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="">Select product...</option>
                {inventory.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.stockQty} {item.unit})
                  </option>
                ))}
              </select>
              {!activeItem && matchedProduct?.name && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('inventory')}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add “{matchedProduct.name}” in Inventory</span>
                </button>
              )}
            </div>

            <div>
              <label
                htmlFor="preview-stock-qty"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Quantity ({activeItem?.unit ?? invAction?.unit ?? 'units'})
              </label>
              <input
                id="preview-stock-qty"
                type="number"
                min="1"
                step="1"
                value={qtyInput}
                onChange={(e) => {
                  rotateKey();
                  setQtyInput(e.target.value);
                }}
                placeholder="Enter whole number"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="preview-stock-reason"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Movement Reason / Note
              </label>
              <input
                id="preview-stock-reason"
                type="text"
                value={movementReason}
                onChange={(e) => {
                  rotateKey();
                  setMovementReason(e.target.value);
                }}
                placeholder="e.g. Supplier delivery, damaged packet, audit count"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {isNegativeStock && (
            <p role="alert" className="text-xs font-medium text-red-600">
              Cannot reduce by {qty} — only {activeItem?.stockQty} {activeItem?.unit} available in stock.
            </p>
          )}

          {qtyInput !== '' && !isWholePositive && (
            <p role="alert" className="text-xs font-medium text-red-600">
              Quantity must be a positive whole number.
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

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={isSaving}
            onClick={onDiscard}
            className="vd-pressable w-full sm:w-auto px-4 py-2.5 min-h-[42px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSubmitStock}
            onClick={handleConfirmStock}
            className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-600 text-sm font-semibold text-white hover:bg-teal-700 disabled:bg-slate-200 disabled:text-slate-400"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Updating Stock...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm &amp; Update Stock</span>
              </>
            )}
          </button>
        </div>
      </section>
    );
  }

  // 6. EXPENSE Confirmation Workbench
  if (preview.intentType === 'expense') {
    const amount = Number(expenseAmountInput);
    const isExpenseValid =
      Number.isFinite(amount) &&
      amount > 0 &&
      expenseCategory.trim().length >= 2 &&
      !isSaving;

    const handleConfirmExp = () => {
      if (!isExpenseValid) return;
      if (lastSubmittedKeyRef.current === draftKey && !saveError) return;
      lastSubmittedKeyRef.current = draftKey;

      void onConfirmExpense({
        amount,
        category: expenseCategory.trim(),
        description:
          expenseDescription.trim() || `${expenseCategory.trim()} expense`,
        paymentMode:
          expensePaymentMode === 'credit' ? 'cash' : expensePaymentMode,
        incurredAt: expenseDate ? `${expenseDate}T12:00:00+05:30` : undefined,
        rawCommand: preview.rawCommand,
        idempotencyKey: draftKey,
      });
    };

    return (
      <section
        aria-label="Review Shop Expense"
        className="vd-animate-view bg-white border border-teal-300 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5">
            <div className="flex items-start gap-2.5">
              <Receipt className="h-5 w-5 text-violet-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Expense Review · Shop Outflow
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verify amount, category, and payment source before logging.
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-slate-600">
              {expenseDate}
            </span>
          </div>

          <div className="rounded-lg bg-[#F8F8F6] px-4 py-3.5 grid grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Expense Amount
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {Number.isFinite(amount) && amount > 0 ? formatINR(amount) : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Category
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 truncate">
                {expenseCategory}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Paid via
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatPaymentModeLabel(expensePaymentMode)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="preview-expense-amount"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Amount (₹)
              </label>
              <input
                id="preview-expense-amount"
                type="number"
                min="1"
                step="any"
                value={expenseAmountInput}
                onChange={(e) => {
                  rotateKey();
                  setExpenseAmountInput(e.target.value);
                }}
                placeholder="e.g. 250"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="preview-expense-category"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Category
              </label>
              <select
                id="preview-expense-category"
                value={expenseCategory}
                onChange={(e) => {
                  rotateKey();
                  setExpenseCategory(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="preview-expense-date"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Date
              </label>
              <input
                id="preview-expense-date"
                type="date"
                value={expenseDate}
                onChange={(e) => {
                  rotateKey();
                  setExpenseDate(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">
                Payment Mode
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['cash', 'upi', 'bank'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      rotateKey();
                      setExpensePaymentMode(m);
                    }}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                      expensePaymentMode === m
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m === 'cash' ? 'Cash' : m === 'upi' ? 'UPI' : 'Bank'}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="preview-expense-desc"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Description
              </label>
              <input
                id="preview-expense-desc"
                type="text"
                value={expenseDescription}
                onChange={(e) => {
                  rotateKey();
                  setExpenseDescription(e.target.value);
                }}
                placeholder="e.g. Tempo bhada / Electricity bill"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {expenseAmountInput !== '' && (!Number.isFinite(amount) || amount <= 0) && (
            <p role="alert" className="text-xs font-medium text-red-600">
              Expense amount must be greater than ₹0.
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

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={isSaving}
            onClick={onDiscard}
            className="vd-pressable w-full sm:w-auto px-4 py-2.5 min-h-[42px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isExpenseValid}
            onClick={handleConfirmExp}
            className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-600 text-sm font-semibold text-white hover:bg-teal-700 disabled:bg-slate-200 disabled:text-slate-400"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving Expense...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm &amp; Log Expense</span>
              </>
            )}
          </button>
        </div>
      </section>
    );
  }

  return null;
}
