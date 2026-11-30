import type {
  InventoryItem,
  PaymentMode,
  RetailIntent,
  StructuredCommandResult,
  StructuredCustomerEntity,
  StructuredExpenseData,
  StructuredInventoryAction,
  StructuredProductEntity,
  StructuredValidationError,
} from '../../src/types/voicedesk.ts';

function roundCurrency(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatINR(amount: number): string {
  const rounded = roundCurrency(amount);
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export const EXPENSE_CATEGORIES = [
  'Transport',
  'Rent & Utilities',
  'Supplies & Packaging',
  'Staff & Wages',
  'Maintenance',
  'Tea & Refreshments',
  'Miscellaneous',
] as const;

export function normalizeExpenseCategory(raw: string | null | undefined): string | null {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return null;
  if (/transport|bhada|freight|delivery|petrol|diesel|auto|tempo/.test(s)) return 'Transport';
  if (/rent|kiraya|bijli|electricity|water|wifi|internet|bill/.test(s)) return 'Rent & Utilities';
  if (/pack|bag|carry|poly|stationery|suppl/.test(s)) return 'Supplies & Packaging';
  if (/staff|salary|wage|mazdoor|helper|labour/.test(s)) return 'Staff & Wages';
  if (/repair|maint|clean|service/.test(s)) return 'Maintenance';
  if (/tea|chai|coffee|snack|water|refresh/.test(s)) return 'Tea & Refreshments';
  if (EXPENSE_CATEGORIES.some((c) => c.toLowerCase() === s)) {
    return EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === s) ?? 'Miscellaneous';
  }
  return raw!.trim().slice(0, 40);
}

export function isValidIsoDateString(val: string | null | undefined): boolean {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(d.getTime());
}

export function getTodayIstDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function areUnitsCompatible(spoken: string | null, catalog: string | null): boolean {
  if (!spoken || !catalog) return true;
  const a = spoken.trim().toLowerCase();
  const b = catalog.trim().toLowerCase();
  if (a === b || a.startsWith(b) || b.startsWith(a)) return true;
  const packGroup = new Set(['pack', 'packs', 'packet', 'packets', 'pcs', 'piece', 'pieces', 'unit', 'units']);
  if (packGroup.has(a) && packGroup.has(b)) return true;
  return false;
}

export interface ValidationInput {
  intent: RetailIntent;
  language: string;
  originalTranscript: string;
  normalizedTranscript: string;
  normalizedExpressions: Array<{ source: string; canonical: string }>;
  customer: StructuredCustomerEntity;
  fuzzyCustomerMatch: boolean;
  products: StructuredProductEntity[];
  fuzzyProductMatch: boolean;
  rawSaleAmount: number | null;
  rawAmountReceived: number | null;
  statedUdhaar: number | null;
  paymentMethod: PaymentMode | null;
  paymentMethodExplicit: boolean;
  isFollowUpUpdate: boolean;
  inventoryActionInput?: {
    adjustmentType: 'addition' | 'reduction';
    quantity: number | null;
    unit: string | null;
    reason: string;
  };
  inventoryCatalog: InventoryItem[];
  expenseInput?: {
    amount: number | null;
    category: string | null;
    date: string | null;
    description: string;
    paymentMode: PaymentMode;
  };
  aiNeedsClarification: boolean;
  aiClarificationQuestion: string | null;
  aiMissingFields: string[];
  confidence: number | null;
}

export interface ValidationOutput {
  structured: StructuredCommandResult;
  missingFields: string[];
  uncertaintyFlags: string[];
  contradictionDetected: boolean;
}

export function validateStructuredCommand(input: ValidationInput): ValidationOutput {
  const validationErrors: StructuredValidationError[] = [];
  const missingFields = new Set<string>(input.aiMissingFields);
  const uncertaintyFlags: string[] = [];
  let contradictionDetected = false;
  let clarificationQuestion = (input.aiClarificationQuestion || '').trim() || null;

  const { intent, customer, products } = input;

  // Initialize defaults
  let saleAmount: number | null =
    input.rawSaleAmount !== null && Number.isFinite(input.rawSaleAmount)
      ? roundCurrency(input.rawSaleAmount)
      : null;
  let amountReceived: number | null =
    input.rawAmountReceived !== null && Number.isFinite(input.rawAmountReceived)
      ? roundCurrency(input.rawAmountReceived)
      : null;
  let outstandingCredit: number | null = null;
  let paymentMethod: PaymentMode | null = input.paymentMethod;
  let inventoryAction: StructuredInventoryAction | undefined;
  let expense: StructuredExpenseData | undefined;

  if (input.fuzzyCustomerMatch && customer.name) {
    uncertaintyFlags.push(
      `Matched "${customer.name}" via spelling similarity — confirm customer identity.`
    );
  }
  if (input.fuzzyProductMatch && products[0]?.name) {
    uncertaintyFlags.push(
      `Matched "${products[0].name}" via spelling similarity — confirm catalog product.`
    );
  }

  // 1. Customer checks for customer-specific financial flows
  if (intent === 'SALE' || intent === 'CREDIT_PAYMENT') {
    if (customer.matchStatus === 'ambiguous') {
      validationErrors.push({
        code: 'AMBIGUOUS_CUSTOMER',
        field: 'customer',
        message: `Multiple customers match "${customer.name ?? ''}". Please select the exact customer.`,
        severity: 'error',
      });
      missingFields.add('Select exact customer');
      clarificationQuestion = `Which ${customer.name || 'customer'} do you mean?`;
    } else if (intent === 'CREDIT_PAYMENT' && !customer.matchedCustomerId) {
      validationErrors.push({
        code: 'CUSTOMER_NOT_FOUND',
        field: 'customer',
        message: customer.name
          ? `No existing khata account found for "${customer.name}". Select an existing customer.`
          : 'Customer name is required to record a credit payment.',
        severity: 'error',
      });
      missingFields.add('Existing customer khata match');
      if (!clarificationQuestion) {
        clarificationQuestion = customer.name
          ? `Could not find "${customer.name}" in khata. Which customer paid?`
          : 'Which customer paid this credit amount?';
      }
    }
  }

  // 2. SALE Financial Validation
  if (intent === 'SALE') {
    if (saleAmount === null || saleAmount <= 0) {
      if (saleAmount !== null && saleAmount < 0) {
        validationErrors.push({
          code: 'NEGATIVE_SALE_AMOUNT',
          field: 'saleAmount',
          message: 'Sale amount cannot be negative.',
          severity: 'error',
        });
      } else {
        validationErrors.push({
          code: 'MISSING_SALE_AMOUNT',
          field: 'saleAmount',
          message: 'Please specify a positive sale amount in INR (₹).',
          severity: 'error',
        });
      }
      missingFields.add('Total bill amount (₹)');
      if (!clarificationQuestion) {
        clarificationQuestion = `Please confirm the sale amount${customer.name ? ` for ${customer.name}` : ''}.`;
      }
    }

    if (amountReceived !== null && amountReceived < 0) {
      validationErrors.push({
        code: 'NEGATIVE_PAYMENT',
        field: 'amountReceived',
        message: 'Amount received cannot be negative.',
        severity: 'error',
      });
      amountReceived = 0;
    }

    if (amountReceived === null) {
      amountReceived = 0;
    }

    if (saleAmount !== null && saleAmount > 0) {
      if (amountReceived > saleAmount) {
        contradictionDetected = true;
        const msg = `Amount received (${formatINR(amountReceived)}) cannot exceed sale amount (${formatINR(saleAmount)}).`;
        validationErrors.push({
          code: 'PAYMENT_EXCEEDS_SALE',
          field: 'amountReceived',
          message: msg,
          severity: 'error',
        });
        uncertaintyFlags.push(msg);
        clarificationQuestion = msg;
        outstandingCredit = 0;
      } else {
        outstandingCredit = roundCurrency(saleAmount - amountReceived);
      }

      if (
        input.statedUdhaar !== null &&
        input.statedUdhaar >= 0 &&
        Math.abs(amountReceived + input.statedUdhaar - saleAmount) > 0.01
      ) {
        contradictionDetected = true;
        const sum = roundCurrency(amountReceived + input.statedUdhaar);
        const msg = `Contradictory amounts: ${formatINR(amountReceived)} received + ${formatINR(input.statedUdhaar)} udhaar equals ${formatINR(sum)}, which does not match the ${formatINR(saleAmount)} bill.`;
        validationErrors.push({
          code: 'CONTRADICTORY_AMOUNTS',
          field: 'financials',
          message: msg,
          severity: 'error',
        });
        uncertaintyFlags.push(msg);
        clarificationQuestion = msg;
      }

      if ((outstandingCredit ?? 0) > 0 && !customer.name) {
        validationErrors.push({
          code: 'CUSTOMER_REQUIRED_FOR_CREDIT',
          field: 'customer',
          message: 'Customer name is required whenever any amount goes to udhaar/credit.',
          severity: 'error',
        });
        missingFields.add('Customer name');
        if (!clarificationQuestion) {
          clarificationQuestion = 'Customer name is required to record udhaar.';
        }
      }

      if (amountReceived === 0 && !paymentMethod) {
        paymentMethod = 'credit';
      } else if (
        amountReceived > 0 &&
        !input.paymentMethodExplicit &&
        !input.isFollowUpUpdate &&
        !contradictionDetected &&
        missingFields.size === 0
      ) {
        validationErrors.push({
          code: 'PAYMENT_METHOD_UNSPECIFIED',
          field: 'paymentMethod',
          message: 'Payment mode was not explicitly stated — Cash or UPI?',
          severity: 'warning',
        });
        uncertaintyFlags.push('Payment mode was not explicitly stated — verify Cash vs UPI.');
        if (!clarificationQuestion) {
          clarificationQuestion = `Was the ${formatINR(amountReceived)} payment received in Cash or UPI?`;
        }
      }
    }
  }

  // 3. CREDIT_PAYMENT Validation
  if (intent === 'CREDIT_PAYMENT') {
    if (amountReceived === null || amountReceived <= 0) {
      validationErrors.push({
        code: 'MISSING_PAYMENT_AMOUNT',
        field: 'amountReceived',
        message: 'Credit repayment amount must be greater than ₹0.',
        severity: 'error',
      });
      missingFields.add('Payment amount received (₹)');
      if (!clarificationQuestion) {
        clarificationQuestion = `How much did ${customer.name || 'the customer'} pay?`;
      }
    } else if (customer.matchedCustomerId && amountReceived > customer.existingUdhaar) {
      contradictionDetected = true;
      const msg = `Received payment (${formatINR(amountReceived)}) exceeds ${customer.name}'s pending udhaar (${formatINR(customer.existingUdhaar)}).`;
      validationErrors.push({
        code: 'PAYMENT_EXCEEDS_UDHAAR',
        field: 'amountReceived',
        message: msg,
        severity: 'error',
      });
      uncertaintyFlags.push(msg);
      clarificationQuestion = msg;
    }

    if (
      amountReceived !== null &&
      amountReceived > 0 &&
      !input.paymentMethodExplicit &&
      !input.isFollowUpUpdate &&
      !contradictionDetected &&
      missingFields.size === 0
    ) {
      validationErrors.push({
        code: 'PAYMENT_METHOD_UNSPECIFIED',
        field: 'paymentMethod',
        message: 'Payment mode was not stated — Cash or UPI?',
        severity: 'warning',
      });
      uncertaintyFlags.push('Payment mode was not explicitly stated — verify Cash vs UPI.');
      if (!clarificationQuestion) {
        clarificationQuestion = `Was the ${formatINR(amountReceived)} payment received in Cash or UPI?`;
      }
    }
    saleAmount = amountReceived;
    outstandingCredit = 0;
  }

  // 4. INVENTORY Validation (STOCK_IN / STOCK_ADJUSTMENT)
  if (intent === 'STOCK_IN' || intent === 'STOCK_ADJUSTMENT') {
    const primaryProduct = products[0] ?? null;
    const adjType = intent === 'STOCK_IN' ? 'addition' : 'reduction';
    const rawQty = input.inventoryActionInput?.quantity ?? primaryProduct?.quantity ?? null;
    const qty = rawQty !== null && Number.isFinite(rawQty) ? rawQty : null;

    const catalogItem = primaryProduct?.matchedProductId
      ? input.inventoryCatalog.find((i) => i.id === primaryProduct.matchedProductId) ?? null
      : null;

    if (!primaryProduct || !primaryProduct.name) {
      validationErrors.push({
        code: 'MISSING_PRODUCT',
        field: 'product',
        message: 'Please specify which product to update in inventory.',
        severity: 'error',
      });
      missingFields.add('Product selection');
      clarificationQuestion =
        intent === 'STOCK_IN'
          ? 'Kaunsa product stock mein add karna hai?'
          : 'Kaunse product ka stock kam karna hai?';
    } else if (primaryProduct.matchStatus === 'ambiguous') {
      validationErrors.push({
        code: 'AMBIGUOUS_PRODUCT',
        field: 'product',
        message: `Multiple inventory products match "${primaryProduct.name}". Please select the exact item.`,
        severity: 'error',
      });
      missingFields.add('Select exact product');
      clarificationQuestion = `Which "${primaryProduct.name}" product do you mean?`;
    } else if (primaryProduct.matchStatus === 'not_found' || !catalogItem) {
      validationErrors.push({
        code: 'PRODUCT_NOT_FOUND',
        field: 'product',
        message: `"${primaryProduct.name}" is not in your product catalog yet. Select an existing product or add it as a new product.`,
        severity: 'error',
      });
      missingFields.add('Catalog product match');
      clarificationQuestion = `"${primaryProduct.name}" was not found in your catalog. Select an existing item or add it as a new product.`;
    }

    if (qty === null || qty <= 0 || !Number.isInteger(qty)) {
      validationErrors.push({
        code: 'INVALID_QUANTITY',
        field: 'quantity',
        message:
          qty !== null && qty <= 0
            ? 'Stock adjustment quantity must be a positive whole number.'
            : 'Please specify a valid whole-number stock quantity.',
        severity: 'error',
      });
      missingFields.add('Valid positive quantity');
      if (!clarificationQuestion) {
        clarificationQuestion = 'Please enter a valid positive whole-number quantity.';
      }
    }

    if (
      primaryProduct &&
      catalogItem &&
      primaryProduct.unit &&
      !areUnitsCompatible(primaryProduct.unit, catalogItem.unit)
    ) {
      const msg = `Spoken unit "${primaryProduct.unit}" differs from catalog unit "${catalogItem.unit}". Please verify before confirming.`;
      validationErrors.push({
        code: 'UNIT_MISMATCH',
        field: 'unit',
        message: msg,
        severity: 'warning',
      });
      uncertaintyFlags.push(msg);
    }

    const currentStock = catalogItem ? catalogItem.stockQty : null;
    const validPositiveQty = qty !== null && qty > 0 && Number.isInteger(qty);
    let resultingStock: number | null = null;

    if (currentStock !== null && validPositiveQty) {
      resultingStock =
        adjType === 'addition' ? currentStock + qty : currentStock - qty;
      if (adjType === 'reduction' && resultingStock < 0) {
        contradictionDetected = true;
        const msg = `Cannot remove ${qty} ${catalogItem!.unit}; only ${currentStock} ${catalogItem!.unit} available in stock.`;
        validationErrors.push({
          code: 'INSUFFICIENT_STOCK',
          field: 'quantity',
          message: msg,
          severity: 'error',
        });
        uncertaintyFlags.push(msg);
        clarificationQuestion = msg;
      }
    }

    inventoryAction = {
      adjustmentType: adjType,
      productName: catalogItem?.name ?? primaryProduct?.name ?? null,
      matchedProductId: catalogItem?.id ?? null,
      quantity: qty,
      unit: catalogItem?.unit ?? primaryProduct?.unit ?? input.inventoryActionInput?.unit ?? 'unit',
      currentStock,
      resultingStock,
      movementType: adjType === 'addition' ? 'restock' : 'adjustment',
      reason:
        input.inventoryActionInput?.reason ||
        (adjType === 'addition' ? 'Voice restock entry' : 'Voice stock reduction'),
    };
  }

  // 5. EXPENSE Validation
  if (intent === 'EXPENSE') {
    const rawAmt = input.expenseInput?.amount ?? null;
    const validAmount = rawAmt !== null && Number.isFinite(rawAmt) ? roundCurrency(rawAmt) : null;
    const category = normalizeExpenseCategory(input.expenseInput?.category);
    const dateVal = isValidIsoDateString(input.expenseInput?.date)
      ? input.expenseInput!.date!
      : getTodayIstDate();

    if (validAmount === null || validAmount <= 0) {
      validationErrors.push({
        code: 'INVALID_EXPENSE_AMOUNT',
        field: 'amount',
        message:
          validAmount !== null && validAmount <= 0
            ? 'Expense amount must be greater than ₹0.'
            : 'Please specify the expense amount in INR (₹).',
        severity: 'error',
      });
      missingFields.add('Expense amount (₹)');
      if (!clarificationQuestion) {
        clarificationQuestion = 'How much was spent on this expense?';
      }
    }

    if (!category) {
      validationErrors.push({
        code: 'MISSING_EXPENSE_CATEGORY',
        field: 'category',
        message: 'Please select an expense category (e.g., Transport, Utilities, Supplies).',
        severity: 'warning',
      });
      missingFields.add('Expense category');
      if (!clarificationQuestion) {
        clarificationQuestion = 'Which category should this expense be logged under?';
      }
    }

    expense = {
      amount: validAmount,
      category: category ?? 'Miscellaneous',
      date: dateVal,
      description:
        (input.expenseInput?.description || '').trim() ||
        `${category ?? 'Shop'} expense`,
      paymentMode:
        input.expenseInput?.paymentMode === 'credit'
          ? 'cash'
          : input.expenseInput?.paymentMode ?? 'cash',
    };
  }

  // 6. BUSINESS_QUERY Customer ambiguity check
  if (intent === 'BUSINESS_QUERY' && customer.matchStatus === 'ambiguous') {
    validationErrors.push({
      code: 'AMBIGUOUS_CUSTOMER',
      field: 'customer',
      message: `Multiple customers match "${customer.name ?? ''}". Please select one.`,
      severity: 'error',
    });
    missingFields.add('Select exact customer');
    clarificationQuestion = `Which ${customer.name || 'customer'} do you mean?`;
  }

  const hasHardValidationError = validationErrors.some((e) => e.severity === 'error');
  const clarificationRequired =
    hasHardValidationError ||
    contradictionDetected ||
    missingFields.size > 0 ||
    uncertaintyFlags.length > 0 ||
    input.aiNeedsClarification;

  const requiresConfirmation =
    intent === 'SALE' ||
    intent === 'CREDIT_PAYMENT' ||
    intent === 'STOCK_IN' ||
    intent === 'STOCK_ADJUSTMENT' ||
    intent === 'EXPENSE';

  const structured: StructuredCommandResult = {
    intent,
    language: input.language,
    originalTranscript: input.originalTranscript,
    normalizedTranscript: input.normalizedTranscript,
    normalizedExpressions: input.normalizedExpressions,
    customer,
    products,
    financials: {
      saleAmount,
      amountReceived,
      outstandingCredit,
      statedUdhaar: input.statedUdhaar,
      currency: 'INR',
    },
    paymentMethod,
    paymentMethodExplicit: input.paymentMethodExplicit,
    inventoryAction,
    expense,
    clarificationRequired,
    clarificationQuestion,
    validationErrors,
    confidence: input.confidence,
    requiresConfirmation,
  };

  return {
    structured,
    missingFields: Array.from(missingFields),
    uncertaintyFlags,
    contradictionDetected,
  };
}
