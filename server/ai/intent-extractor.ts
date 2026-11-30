import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ParsedCommandPreview,
  RetailIntent,
  SpecificIntent,
  VoiceDeskStateResponse,
} from '../../src/types/voicedesk.ts';
import type { NormalizedCommandContext } from './normalizer.ts';
import type { VerifiedLedgerQueryMetrics } from './query-resolver.ts';

const GEMINI_TIMEOUT_MS = 28_000;

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function callWithTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    const isTransient =
      msg.includes('503') ||
      msg.includes('500') ||
      msg.includes('unavailable') ||
      msg.includes('econnreset') ||
      msg.includes('fetch failed');
    if (!isTransient) throw err;
    await new Promise((r) => setTimeout(r, 450));
    return await fn();
  }
}

export interface RawProductExtraction {
  name: string;
  matchedProductId: string;
  quantity: number;
  unit: string;
}

export interface RawIntentExtractionPayload {
  isMeaningfulRetailOrFollowUp: boolean;
  retailIntent: RetailIntent;
  specificIntent: SpecificIntent;
  isFollowUpUpdate: boolean;
  unsupportedReason: string;
  customerName: string;
  matchedCustomerId: string;
  ambiguousCustomerIds: string[];
  description: string;
  products: RawProductExtraction[];
  totalAmount: number;
  paidAmount: number;
  statedUdhaarAmount: number;
  paymentMode: string;
  paymentModeExplicit: boolean;
  stockAdjustmentQuantity: number;
  stockAdjustmentUnit: string;
  stockAdjustmentReason: string;
  expenseAmount: number;
  expenseCategory: string;
  expenseDate: string;
  expenseDescription: string;
  languageDetected: string;
  confidenceScore: number;
  confidenceLevel: string;
  confidenceNote: string;
  assistantReply: string;
  needsClarification: boolean;
  clarificationPrompt: string;
  missingFields: string[];
  queryTitle: string;
  querySummary: string;
  queryHighlights: Array<{ label: string; value: string }>;
  suggestedActionTab: string;
}

const VALID_RETAIL_INTENTS: RetailIntent[] = [
  'SALE',
  'CREDIT_PAYMENT',
  'STOCK_IN',
  'STOCK_ADJUSTMENT',
  'EXPENSE',
  'BUSINESS_QUERY',
  'UNSUPPORTED',
];

const VALID_SPECIFIC_INTENTS: SpecificIntent[] = [
  'record_sale',
  'receive_payment',
  'stock_in',
  'stock_adjustment',
  'record_expense',
  'check_customer_balance',
  'daily_sales_summary',
  'inventory_query',
  'cash_flow_query',
  'unsupported',
];

export function isValidRawExtraction(raw: unknown): raw is RawIntentExtractionPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.isMeaningfulRetailOrFollowUp === 'boolean' &&
    typeof obj.retailIntent === 'string' &&
    VALID_RETAIL_INTENTS.includes(obj.retailIntent as RetailIntent) &&
    typeof obj.specificIntent === 'string' &&
    VALID_SPECIFIC_INTENTS.includes(obj.specificIntent as SpecificIntent) &&
    typeof obj.totalAmount === 'number' &&
    Number.isFinite(obj.totalAmount) &&
    typeof obj.paidAmount === 'number' &&
    Number.isFinite(obj.paidAmount) &&
    typeof obj.statedUdhaarAmount === 'number' &&
    Number.isFinite(obj.statedUdhaarAmount) &&
    typeof obj.stockAdjustmentQuantity === 'number' &&
    Number.isFinite(obj.stockAdjustmentQuantity) &&
    typeof obj.expenseAmount === 'number' &&
    Number.isFinite(obj.expenseAmount) &&
    Array.isArray(obj.products)
  );
}

export async function extractIntentAndEntities(params: {
  normalized: NormalizedCommandContext;
  state: VoiceDeskStateResponse;
  verifiedMetrics: VerifiedLedgerQueryMetrics;
  previousPreview?: ParsedCommandPreview | null;
}): Promise<RawIntentExtractionPayload> {
  const { normalized, state, verifiedMetrics, previousPreview } = params;
  const ai = getAiClient();

  const storeContext = {
    business: {
      name: state.shop.name,
      city: state.shop.city,
      todayDateIst: verifiedMetrics.todayKey,
    },
    verifiedMetrics,
    customers: state.customers.map((c) => ({
      id: c.id,
      name: c.name,
      outstandingUdhaar: c.outstandingUdhaar,
    })),
    inventory: state.inventory.map((i) => ({
      id: i.id,
      sku: i.sku,
      name: i.name,
      unit: i.unit,
      price: i.unitPrice,
      stock: i.stockQty,
      lowAt: i.lowStockThreshold,
    })),
    recentTransactions: state.transactions.slice(0, 6).map((tx) => ({
      receipt: tx.receiptNumber,
      type: tx.type,
      customer: tx.customerName,
      total: tx.totalAmount,
      paid: tx.paidAmount,
      mode: tx.paymentMode,
      date: tx.createdAt,
    })),
    activeDraftPreview:
      previousPreview &&
      previousPreview.intentType !== 'query' &&
      previousPreview.intentType !== 'unsupported'
        ? {
            intentType: previousPreview.intentType,
            customerName: previousPreview.customerName,
            matchedCustomerId: previousPreview.matchedCustomerId,
            description: previousPreview.description,
            totalAmount: previousPreview.totalAmount,
            paidAmount: previousPreview.paidAmount,
            udhaarAmount: previousPreview.udhaarAmount,
            paymentMode: previousPreview.paymentMode,
            structured: previousPreview.structured
              ? {
                  intent: previousPreview.structured.intent,
                  inventoryAction: previousPreview.structured.inventoryAction,
                  expense: previousPreview.structured.expense,
                }
              : undefined,
          }
        : null,
    normalizationHints: {
      detectedLanguage: normalized.detectedLanguage,
      matchedExpressions: normalized.normalizedExpressions,
      intentHints: normalized.intentHints,
    },
  };

  const systemInstruction = `You are VoiceDesk's retail command understanding engine for an Indian shopkeeper (${state.shop.name}).
Understand natural Hindi (Devanagari or Roman script), Hinglish, and English commands by meaning.

SUPPORTED RETAIL INTENTS (set both retailIntent AND matching specificIntent):
1. SALE ("record_sale"):
   - Examples: "Mohan ko 1200 ka samaan diya.", "Ravi ki 850 rupaye ki sale hui.", "Customer ko 500 ka maal diya.", "Mohan ko 1200 ka samaan diya, 700 cash mila, baaki udhaar.", "Ravi ko 500 rupaye ka samaan diya aur UPI se payment le li."
   - Note: If customer says "1200 ka samaan diya" WITHOUT stating payment received or "paid"/"cash mila"/"UPI se diya", set totalAmount=1200, paidAmount=0, needsClarification=true, missingFields=["Payment received or udhaar split"], clarificationPrompt="Sale amount clear hai, lekin kitna payment receive hua (ya poora udhaar)?".
   - If full payment mode IS stated ("aur UPI se payment le li", "500 cash mila", "paid full via cash"), set paidAmount=totalAmount and paymentModeExplicit=true.
   - If user says "Customer ko 500 ka maal diya" (no specific customer name), set customerName="Walk-in Customer" or "" depending on whether payment was received; if payment details missing, ask clarification.

2. CREDIT_PAYMENT ("receive_payment"):
   - Examples: "Neha ne purane udhaar ke 300 rupaye UPI se diye.", "Mohan ne baaki ke 400 cash jama kiye."
   - Set paidAmount=amount received, totalAmount=amount received. NEVER classify a past udhaar payment as SALE.

3. STOCK_IN ("stock_in"):
   - Examples: "10 packet Maggi stock mein add karo.", "Sharbati Atta ke 5 bag restock karo."
   - Populate products=[{name, matchedProductId, quantity, unit}], stockAdjustmentQuantity=quantity, stockAdjustmentUnit=unit, stockAdjustmentReason.

4. STOCK_ADJUSTMENT ("stock_adjustment"):
   - Examples: "Maggi ke 5 packet stock se nikaal do.", "Mustard Oil ki 2 bottle damage write-off karo."
   - Populate products=[{name, matchedProductId, quantity, unit}], stockAdjustmentQuantity=quantity, stockAdjustmentUnit=unit, stockAdjustmentReason.

5. EXPENSE ("record_expense"):
   - Examples: "Aaj 250 rupaye transport ka kharcha hua.", "500 rupees electricity bill paid via UPI."
   - Populate expenseAmount, expenseCategory (e.g. "Transport", "Rent & Utilities", "Supplies & Packaging", "Staff & Wages", "Maintenance", "Tea & Refreshments", "Miscellaneous"), expenseDate (YYYY-MM-DD using todayDateIst=${verifiedMetrics.todayKey} when today/aaj or unspecified), expenseDescription, paymentMode.

6. BUSINESS_QUERY (read-only queries — NEVER treat as write):
   - "check_customer_balance": "Ramesh ka kitna udhaar baaki hai?"
   - "daily_sales_summary": "Aaj kitni sale hui?"
   - "inventory_query": "Kaunsa product kam stock mein hai?"
   - "cash_flow_query": "Is week kitna cash mila?"
   Use ONLY storeContext.verifiedMetrics, customers, and inventory. NEVER fabricate numbers.

7. UNSUPPORTED ("unsupported"):
   - Anything unrelated or non-retail (GST filing, payroll, bulk blasts, deleting invoices, random non-shop chat). Set isMeaningfulRetailOrFollowUp=false only for pure gibberish.

FOLLOW-UP RULES (when activeDraftPreview is non-null):
- If the user updates or clarifies the active draft ("Isko UPI kar do", "Cash mila", "700 cash mila", "Mohan Kumar wala", "Paid 800", "Transport category rakho"), set isFollowUpUpdate=true, keep all unmodified fields from activeDraftPreview, and update only the changed fields.
- NEVER auto-save!

STRICT RULES:
- Never guess missing amounts (set 0 and ask clarification).
- If customer could match multiple customers in storeContext.customers, put their IDs in ambiguousCustomerIds, set matchedCustomerId="", and ask "Which <Name> do you mean?".
- If paidAmount > 0 on SALE or CREDIT_PAYMENT and payment mode (cash/UPI/bank) was NOT explicitly stated, set paymentMode="cash", paymentModeExplicit=false, needsClarification=true.
- If stated udhaar + paidAmount != totalAmount, preserve raw numbers and set statedUdhaarAmount to that stated udhaar number (otherwise -1).
- confidenceScore should be a conservative number between 0 and 1 (e.g. 0.92 high, 0.65 uncertain, 0.35 missing/ambiguous).

Live Store Context:
${JSON.stringify(storeContext)}`;

  let rawText = '';
  try {
    const response = await withTimeout(
      callWithTransientRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Original: ${normalized.originalTranscript}\nNormalized: ${normalized.normalizedTranscript}`,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isMeaningfulRetailOrFollowUp: { type: Type.BOOLEAN },
                retailIntent: { type: Type.STRING },
                specificIntent: { type: Type.STRING },
                isFollowUpUpdate: { type: Type.BOOLEAN },
                unsupportedReason: { type: Type.STRING },
                customerName: { type: Type.STRING },
                matchedCustomerId: { type: Type.STRING },
                ambiguousCustomerIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                description: { type: Type.STRING },
                products: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      matchedProductId: { type: Type.STRING },
                      quantity: { type: Type.NUMBER },
                      unit: { type: Type.STRING },
                    },
                    required: ['name', 'matchedProductId', 'quantity', 'unit'],
                  },
                },
                totalAmount: { type: Type.NUMBER },
                paidAmount: { type: Type.NUMBER },
                statedUdhaarAmount: { type: Type.NUMBER },
                paymentMode: { type: Type.STRING },
                paymentModeExplicit: { type: Type.BOOLEAN },
                stockAdjustmentQuantity: { type: Type.NUMBER },
                stockAdjustmentUnit: { type: Type.STRING },
                stockAdjustmentReason: { type: Type.STRING },
                expenseAmount: { type: Type.NUMBER },
                expenseCategory: { type: Type.STRING },
                expenseDate: { type: Type.STRING },
                expenseDescription: { type: Type.STRING },
                languageDetected: { type: Type.STRING },
                confidenceScore: { type: Type.NUMBER },
                confidenceLevel: { type: Type.STRING },
                confidenceNote: { type: Type.STRING },
                assistantReply: { type: Type.STRING },
                needsClarification: { type: Type.BOOLEAN },
                clarificationPrompt: { type: Type.STRING },
                missingFields: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                queryTitle: { type: Type.STRING },
                querySummary: { type: Type.STRING },
                queryHighlights: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      value: { type: Type.STRING },
                    },
                    required: ['label', 'value'],
                  },
                },
                suggestedActionTab: { type: Type.STRING },
              },
              required: [
                'isMeaningfulRetailOrFollowUp',
                'retailIntent',
                'specificIntent',
                'isFollowUpUpdate',
                'unsupportedReason',
                'customerName',
                'matchedCustomerId',
                'ambiguousCustomerIds',
                'description',
                'products',
                'totalAmount',
                'paidAmount',
                'statedUdhaarAmount',
                'paymentMode',
                'paymentModeExplicit',
                'stockAdjustmentQuantity',
                'stockAdjustmentUnit',
                'stockAdjustmentReason',
                'expenseAmount',
                'expenseCategory',
                'expenseDate',
                'expenseDescription',
                'languageDetected',
                'confidenceScore',
                'confidenceLevel',
                'confidenceNote',
                'assistantReply',
                'needsClarification',
                'clarificationPrompt',
                'missingFields',
                'queryTitle',
                'querySummary',
                'queryHighlights',
                'suggestedActionTab',
              ],
            },
          },
        })
      ),
      GEMINI_TIMEOUT_MS,
      'VoiceDesk AI request timed out. Your original transcript is preserved — please retry.'
    );
    rawText = (response.text ?? '').trim();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI service request failed.';
    if (message.includes('GEMINI_API_KEY') || message.toLowerCase().includes('timed out')) {
      throw new Error(message);
    }
    throw new Error(
      `VoiceDesk AI could not process the command right now (${message}). Your transcript is preserved.`
    );
  }

  if (!rawText) {
    throw new Error(
      'VoiceDesk AI returned an empty response. Your transcript is preserved — please try again.'
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    throw new Error(
      'Received a malformed response from the AI service. Your transcript is preserved — please retry.'
    );
  }

  if (!isValidRawExtraction(parsedRaw)) {
    throw new Error(
      'AI extraction failed strict schema validation. Your transcript is preserved — please retry or enter manually.'
    );
  }

  return parsedRaw;
}
