import type {
  CommandIntentType,
  ConfidenceLevel,
  ParsedCommandPreview,
  PaymentMode,
  ProcessingStageId,
  RetailIntent,
  VoiceDeskStateResponse,
} from '../../src/types/voicedesk.ts';
import { matchCustomerEntity, matchProductEntities } from './entity-matcher.ts';
import { extractIntentAndEntities } from './intent-extractor.ts';
import { normalizeCommandInput } from './normalizer.ts';
import {
  buildVerifiedQueryAnswer,
  computeVerifiedLedgerMetrics,
} from './query-resolver.ts';
import { validateStructuredCommand } from './validator.ts';

function formatINR(amount: number): string {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

function formatModeLabel(mode: PaymentMode): string {
  if (mode === 'upi') return 'UPI';
  if (mode === 'bank') return 'Bank Transfer';
  if (mode === 'credit') return 'Full Udhaar';
  return 'Cash';
}

function mapRetailIntentToType(intent: RetailIntent): CommandIntentType {
  switch (intent) {
    case 'SALE':
      return 'sale';
    case 'CREDIT_PAYMENT':
      return 'settlement';
    case 'STOCK_IN':
      return 'stock_in';
    case 'STOCK_ADJUSTMENT':
      return 'stock_adjustment';
    case 'EXPENSE':
      return 'expense';
    case 'BUSINESS_QUERY':
      return 'query';
    default:
      return 'unsupported';
  }
}

export type StageProgressCallback = (event: {
  stage: ProcessingStageId;
  status: 'active' | 'done';
  detail?: string;
}) => void;

export async function runCommandIntelligencePipeline(
  rawCommand: string,
  state: VoiceDeskStateResponse,
  options?: {
    previousPreview?: ParsedCommandPreview | null;
    onStage?: StageProgressCallback;
  }
): Promise<ParsedCommandPreview> {
  const emit = options?.onStage;
  const previousPreview = options?.previousPreview ?? null;

  // Stage 1: Input Normalization
  emit?.({ stage: 'reading', status: 'active', detail: 'Normalizing retail expressions' });
  const normalized = normalizeCommandInput(rawCommand);
  const verifiedMetrics = computeVerifiedLedgerMetrics(state);
  emit?.({ stage: 'reading', status: 'done' });

  // Stage 2: Intent Detection & Entity Extraction (Gemini AI + schema validation)
  emit?.({ stage: 'intent', status: 'active', detail: 'Analyzing retail intent & entities' });
  const extracted = await extractIntentAndEntities({
    normalized,
    state,
    verifiedMetrics,
    previousPreview,
  });
  emit?.({ stage: 'intent', status: 'done' });

  // Handle non-retail or unsupported cleanly
  if (!extracted.isMeaningfulRetailOrFollowUp || extracted.retailIntent === 'UNSUPPORTED') {
    emit?.({ stage: 'matching', status: 'done', detail: 'Skipped (unsupported)' });
    emit?.({ stage: 'validating', status: 'done' });
    emit?.({ stage: 'preview', status: 'active' });

    const reason =
      (extracted.unsupportedReason || '').trim() ||
      (!extracted.isMeaningfulRetailOrFollowUp
        ? 'No shop sale, payment, stock adjustment, expense, or ledger query was recognized.'
        : 'This request is outside VoiceDesk’s supported retail workflows.');

    const preview: ParsedCommandPreview = {
      intentType: 'unsupported',
      specificIntent: 'unsupported',
      customerName: (extracted.customerName || '').trim(),
      matchedCustomerId: null,
      existingUdhaar: 0,
      customerPhone: '',
      description: '',
      totalAmount: 0,
      paidAmount: 0,
      udhaarAmount: 0,
      paymentMode: 'cash',
      languageDetected: extracted.languageDetected || normalized.detectedLanguage,
      confidenceLevel: 'low',
      confidenceNote: reason,
      assistantReply:
        (extracted.assistantReply || '').trim() ||
        `${reason} Try recording a sale, collecting udhaar, adjusting stock, logging an expense, or asking a business question.`,
      uncertaintyFlags: [],
      missingFields: [],
      clarificationPrompt: '',
      needsClarification: false,
      unsupportedReason: reason,
      rawCommand: normalized.originalTranscript,
      structured: {
        intent: 'UNSUPPORTED',
        language: extracted.languageDetected || normalized.detectedLanguage,
        originalTranscript: normalized.originalTranscript,
        normalizedTranscript: normalized.normalizedTranscript,
        normalizedExpressions: normalized.normalizedExpressions,
        customer: {
          name: null,
          matchedCustomerId: null,
          matchStatus: 'not_required',
          existingUdhaar: 0,
          phone: '',
        },
        products: [],
        financials: {
          saleAmount: null,
          amountReceived: null,
          outstandingCredit: null,
          statedUdhaar: null,
          currency: 'INR',
        },
        paymentMethod: null,
        paymentMethodExplicit: false,
        clarificationRequired: false,
        clarificationQuestion: null,
        validationErrors: [],
        confidence: null,
        requiresConfirmation: false,
      },
    };
    emit?.({ stage: 'preview', status: 'done' });
    return preview;
  }

  // Stage 3: Deterministic Entity Matching (Customers & Products in DB)
  emit?.({ stage: 'matching', status: 'active', detail: 'Searching business customers & inventory' });

  const requireCustomer =
    extracted.retailIntent === 'SALE' ||
    extracted.retailIntent === 'CREDIT_PAYMENT' ||
    extracted.specificIntent === 'check_customer_balance';

  const customerMatch = matchCustomerEntity({
    rawCustomerName: extracted.customerName || '',
    aiMatchedCustomerId: extracted.matchedCustomerId,
    aiAmbiguousIds: extracted.ambiguousCustomerIds,
    customers: state.customers,
    requireCustomer,
    allowNewCustomer: extracted.retailIntent === 'SALE',
  });

  const productMatch = matchProductEntities(extracted.products || [], state.inventory);
  emit?.({ stage: 'matching', status: 'done' });

  // Stage 4: Deterministic Validation Engine
  emit?.({ stage: 'validating', status: 'active', detail: 'Running financial & stock validation' });

  const validModes: PaymentMode[] = ['cash', 'upi', 'bank', 'credit'];
  const parsedMode: PaymentMode = validModes.includes(extracted.paymentMode as PaymentMode)
    ? (extracted.paymentMode as PaymentMode)
    : 'cash';

  const clampedConfidence =
    typeof extracted.confidenceScore === 'number' && Number.isFinite(extracted.confidenceScore)
      ? Math.max(0, Math.min(1, Math.round(extracted.confidenceScore * 100) / 100))
      : null;

  const validated = validateStructuredCommand({
    intent: extracted.retailIntent,
    language: extracted.languageDetected || normalized.detectedLanguage,
    originalTranscript: normalized.originalTranscript,
    normalizedTranscript: normalized.normalizedTranscript,
    normalizedExpressions: normalized.normalizedExpressions,
    customer: customerMatch.entity,
    fuzzyCustomerMatch: customerMatch.fuzzyVerifiedMatch,
    products: productMatch.products,
    fuzzyProductMatch: productMatch.fuzzyVerifiedProduct,
    rawSaleAmount:
      extracted.retailIntent === 'SALE' ? (extracted.totalAmount > 0 ? extracted.totalAmount : extracted.totalAmount < 0 ? extracted.totalAmount : null) : extracted.paidAmount > 0 ? extracted.paidAmount : null,
    rawAmountReceived:
      extracted.retailIntent === 'SALE' || extracted.retailIntent === 'CREDIT_PAYMENT'
        ? extracted.paidAmount
        : null,
    statedUdhaar: extracted.statedUdhaarAmount >= 0 ? extracted.statedUdhaarAmount : null,
    paymentMethod: parsedMode,
    paymentMethodExplicit: Boolean(extracted.paymentModeExplicit),
    isFollowUpUpdate: Boolean(extracted.isFollowUpUpdate),
    inventoryActionInput:
      extracted.retailIntent === 'STOCK_IN' || extracted.retailIntent === 'STOCK_ADJUSTMENT'
        ? {
            adjustmentType:
              extracted.retailIntent === 'STOCK_IN' ? 'addition' : 'reduction',
            quantity:
              extracted.stockAdjustmentQuantity !== 0
                ? extracted.stockAdjustmentQuantity
                : productMatch.products[0]?.quantity ?? null,
            unit:
              (extracted.stockAdjustmentUnit || '').trim() ||
              productMatch.products[0]?.unit ||
              null,
            reason: (extracted.stockAdjustmentReason || '').trim(),
          }
        : undefined,
    inventoryCatalog: state.inventory,
    expenseInput:
      extracted.retailIntent === 'EXPENSE'
        ? {
            amount: extracted.expenseAmount !== 0 ? extracted.expenseAmount : null,
            category: (extracted.expenseCategory || '').trim() || null,
            date: (extracted.expenseDate || '').trim() || null,
            description:
              (extracted.expenseDescription || '').trim() ||
              (extracted.description || '').trim(),
            paymentMode: parsedMode,
          }
        : undefined,
    aiNeedsClarification: Boolean(extracted.needsClarification),
    aiClarificationQuestion: (extracted.clarificationPrompt || '').trim() || null,
    aiMissingFields: Array.isArray(extracted.missingFields)
      ? extracted.missingFields.filter((f) => typeof f === 'string' && f.trim().length > 0)
      : [],
    confidence: clampedConfidence,
  });

  emit?.({ stage: 'validating', status: 'done' });

  // Stage 5: Structured Preview Assembly
  emit?.({ stage: 'preview', status: 'active', detail: 'Preparing confirmation preview' });

  const { structured, missingFields, uncertaintyFlags, contradictionDetected } = validated;
  const intentType = mapRetailIntentToType(structured.intent);

  const hasErrors = structured.validationErrors.some((e) => e.severity === 'error');
  let confidenceLevel: ConfidenceLevel = 'high';
  if (
    hasErrors ||
    contradictionDetected ||
    customerMatch.entity.matchStatus === 'ambiguous' ||
    productMatch.hasAmbiguousProduct ||
    missingFields.length > 0
  ) {
    confidenceLevel = 'low';
  } else if (uncertaintyFlags.length > 0 || extracted.confidenceLevel === 'medium') {
    confidenceLevel = 'medium';
  } else if (extracted.confidenceLevel === 'low') {
    confidenceLevel = 'low';
  }

  // Handle BUSINESS_QUERY
  if (structured.intent === 'BUSINESS_QUERY') {
    const validTabs = ['overview', 'khata', 'inventory', 'transactions', 'insights'] as const;
    const suggestedTab = validTabs.includes(
      extracted.suggestedActionTab as (typeof validTabs)[number]
    )
      ? (extracted.suggestedActionTab as (typeof validTabs)[number])
      : undefined;

    const queryAnswer = buildVerifiedQueryAnswer({
      specificIntent: extracted.specificIntent,
      state,
      verified: verifiedMetrics,
      customer: structured.customer,
      aiTitle: extracted.queryTitle,
      aiSummary: extracted.querySummary || extracted.assistantReply,
      aiHighlights: Array.isArray(extracted.queryHighlights)
        ? extracted.queryHighlights.slice(0, 6)
        : [],
      suggestedTab,
    });

    const preview: ParsedCommandPreview = {
      intentType: 'query',
      specificIntent: extracted.specificIntent,
      customerName: structured.customer.name || '',
      matchedCustomerId: structured.customer.matchedCustomerId,
      existingUdhaar: structured.customer.existingUdhaar,
      customerPhone: structured.customer.phone,
      description: '',
      totalAmount: 0,
      paidAmount: 0,
      udhaarAmount: 0,
      paymentMode: 'cash',
      languageDetected: structured.language,
      confidenceLevel,
      confidenceNote: queryAnswer.dataSource || 'Answered from live store ledger.',
      assistantReply: queryAnswer.summary,
      uncertaintyFlags,
      missingFields,
      clarificationPrompt: structured.clarificationQuestion || '',
      needsClarification: structured.clarificationRequired,
      ambiguousCustomers:
        structured.customer.matchStatus === 'ambiguous'
          ? structured.customer.candidates
          : undefined,
      queryAnswer,
      rawCommand: normalized.originalTranscript,
      structured,
    };

    emit?.({ stage: 'preview', status: 'done' });
    return preview;
  }

  const totalAmount =
    structured.intent === 'EXPENSE'
      ? Math.max(0, structured.expense?.amount ?? 0)
      : Math.max(0, structured.financials.saleAmount ?? 0);
  const paidAmount =
    structured.intent === 'EXPENSE'
      ? totalAmount
      : Math.max(0, structured.financials.amountReceived ?? 0);
  const udhaarAmount = Math.max(0, structured.financials.outstandingCredit ?? 0);
  const paymentMode: PaymentMode = structured.paymentMethod ?? 'cash';

  const combinedRawCommand =
    extracted.isFollowUpUpdate && previousPreview?.rawCommand
      ? `${previousPreview.rawCommand} -> [Follow-up] ${normalized.originalTranscript}`
      : normalized.originalTranscript;

  const defaultReply = (() => {
    if (structured.clarificationRequired && structured.clarificationQuestion) {
      return structured.clarificationQuestion;
    }
    if (structured.intent === 'STOCK_IN' && structured.inventoryAction) {
      const act = structured.inventoryAction;
      return `Add ${act.quantity ?? 0} ${act.unit ?? 'unit'} to ${act.productName ?? 'product'}${act.resultingStock !== null ? ` (${act.currentStock} -> ${act.resultingStock})` : ''}. Confirm to update inventory?`;
    }
    if (structured.intent === 'STOCK_ADJUSTMENT' && structured.inventoryAction) {
      const act = structured.inventoryAction;
      return `Reduce ${act.quantity ?? 0} ${act.unit ?? 'unit'} from ${act.productName ?? 'product'}${act.resultingStock !== null ? ` (${act.currentStock} -> ${act.resultingStock})` : ''}. Confirm to update inventory?`;
    }
    if (structured.intent === 'EXPENSE' && structured.expense) {
      return `Expense ${formatINR(structured.expense.amount ?? 0)} for ${structured.expense.category ?? 'Miscellaneous'} (${formatModeLabel(structured.expense.paymentMode)}). Confirm to log expense?`;
    }
    if (structured.intent === 'CREDIT_PAYMENT') {
      return `Receive ${formatINR(paidAmount)} (${formatModeLabel(paymentMode)}) khata payment from ${structured.customer.name || 'customer'}. Confirm to save?`;
    }
    return `Sale ${formatINR(totalAmount)} for ${structured.customer.name || 'customer'}, received ${formatINR(paidAmount)} (${formatModeLabel(paymentMode)}), credit ${formatINR(udhaarAmount)}. Confirm to save?`;
  })();

  const defaultDescription = (() => {
    if (structured.intent === 'EXPENSE') {
      return (
        structured.expense?.description ||
        `${structured.expense?.category ?? 'Shop'} expense`
      );
    }
    if (structured.intent === 'STOCK_IN' || structured.intent === 'STOCK_ADJUSTMENT') {
      return structured.inventoryAction?.reason || 'Inventory stock adjustment';
    }
    if (structured.intent === 'CREDIT_PAYMENT') {
      return (extracted.description || '').trim() || 'Khata Udhaar Settlement';
    }
    if ((extracted.description || '').trim()) {
      return extracted.description.trim();
    }
    if (structured.products.length > 0) {
      return structured.products
        .map((p) => (p.quantity ? `${p.quantity} ${p.unit ?? ''} ${p.name}`.trim() : p.name))
        .join(', ');
    }
    return 'General Retail Goods';
  })();

  const preview: ParsedCommandPreview = {
    intentType,
    specificIntent: extracted.specificIntent,
    customerName: structured.customer.name || '',
    matchedCustomerId: structured.customer.matchedCustomerId,
    existingUdhaar: structured.customer.existingUdhaar,
    customerPhone: structured.customer.phone,
    description: defaultDescription,
    totalAmount,
    paidAmount,
    udhaarAmount,
    paymentMode,
    languageDetected: structured.language,
    confidenceLevel,
    confidenceNote:
      (extracted.confidenceNote || '').trim() ||
      (structured.clarificationRequired
        ? 'Verification needed before confirmation.'
        : 'Validated against store records and ready for confirmation.'),
    assistantReply:
      structured.clarificationRequired && structured.clarificationQuestion
        ? structured.clarificationQuestion
        : (extracted.assistantReply || '').trim() || defaultReply,
    uncertaintyFlags,
    missingFields,
    clarificationPrompt: structured.clarificationQuestion || '',
    needsClarification: structured.clarificationRequired,
    contradictionDetected,
    ambiguousCustomers:
      structured.customer.matchStatus === 'ambiguous'
        ? structured.customer.candidates
        : undefined,
    isFollowUpUpdate: Boolean(extracted.isFollowUpUpdate),
    rawCommand: combinedRawCommand,
    structured,
  };

  emit?.({ stage: 'preview', status: 'done' });
  return preview;
}
