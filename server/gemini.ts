import { ThinkingLevel, Type } from '@google/genai';
import type {
  BusinessInsightsBrief,
  ParsedCommandPreview,
  VoiceDeskStateResponse,
} from '../src/types/voicedesk.ts';
import {
  callWithTransientRetry,
  getAiClient,
  withTimeout,
} from './ai/intent-extractor.ts';
import {
  runCommandIntelligencePipeline,
  type StageProgressCallback,
} from './ai/pipeline.ts';

const GEMINI_TIMEOUT_MS = 28_000;

export async function parseSalesCommand(
  command: string,
  state: VoiceDeskStateResponse,
  previousPreview?: ParsedCommandPreview | null,
  onStage?: StageProgressCallback
): Promise<ParsedCommandPreview> {
  return await runCommandIntelligencePipeline(command, state, {
    previousPreview,
    onStage,
  });
}

export async function transcribeVoiceNote(
  base64Audio: string,
  mimeType: string
): Promise<string> {
  const ai = getAiClient();

  const response = await withTimeout(
    callWithTransientRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Audio,
              },
            },
            {
              text: 'Transcribe this Indian retail shopkeeper voice command accurately in Romanized Hinglish or English, keeping all names and rupee numbers exact.',
            },
          ],
        },
      })
    ),
    20_000,
    'Audio transcription timed out. Please try speaking again or type your command.'
  );

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('No speech was detected in the recording.');
  }
  return text;
}

export async function generateBusinessBrief(
  state: VoiceDeskStateResponse,
  options?: { startDate?: string; endDate?: string; rangeLabel?: string }
): Promise<BusinessInsightsBrief> {
  const ai = getAiClient();

  const toIstKey = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);

  const todayKey = toIstKey(new Date());
  const defaultStartKey = toIstKey(new Date(Date.now() - 6 * 86400_000));
  const startKey =
    options?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)
      ? options.startDate
      : defaultStartKey;
  const endKey =
    options?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate)
      ? options.endDate
      : todayKey;

  const startMs = new Date(`${startKey}T00:00:00+05:30`).getTime();
  const endMs = new Date(`${endKey}T23:59:59.999+05:30`).getTime();
  const spanMs = Math.max(86400_000, endMs - startMs + 1);
  const priorStartMs = startMs - spanMs;
  const priorEndMs = startMs - 1;

  let periodSales = 0;
  let periodCollected = 0;
  let periodUdhaarAdded = 0;
  let periodSettlements = 0;
  let periodTxCount = 0;

  let priorSales = 0;
  let priorCollected = 0;
  let priorUdhaarAdded = 0;

  const periodSalesList: typeof state.transactions = [];
  const paymentMix = { cash: 0, upi: 0, bank: 0, udhaar: 0 };

  for (const tx of state.transactions) {
    const t = new Date(tx.createdAt).getTime();
    if (t >= startMs && t <= endMs) {
      if (tx.type !== 'reversal' && tx.status !== 'reversed') {
        periodTxCount += 1;
      }
      periodCollected += tx.paidAmount;
      if (tx.paidAmount !== 0) {
        if (tx.paymentMode === 'upi') paymentMix.upi += tx.paidAmount;
        else if (tx.paymentMode === 'bank') paymentMix.bank += tx.paidAmount;
        else paymentMix.cash += tx.paidAmount;
      }
      if (tx.type === 'settlement') {
        periodSettlements += tx.paidAmount;
      } else if (tx.type === 'reversal') {
        periodSales += tx.totalAmount;
        periodUdhaarAdded += tx.udhaarAmount;
        paymentMix.udhaar += tx.udhaarAmount;
      } else {
        periodSales += tx.totalAmount;
        periodUdhaarAdded += tx.udhaarAmount;
        paymentMix.udhaar += tx.udhaarAmount;
        if (tx.status !== 'reversed') periodSalesList.push(tx);
      }
    } else if (t >= priorStartMs && t <= priorEndMs) {
      priorCollected += tx.paidAmount;
      if (tx.type !== 'settlement') {
        priorSales += tx.totalAmount;
        priorUdhaarAdded += tx.udhaarAmount;
      }
    }
  }

  const productMentions = state.inventory.map((item) => {
    const tokens = item.name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !['1kg', '5kg', '10kg', '500g', 'pack', 'bag', '1l'].includes(t));
    let mentions = 0;
    let estRevenueShare = 0;
    for (const tx of periodSalesList) {
      const desc = tx.description.toLowerCase();
      if (tokens.some((kw) => desc.includes(kw))) {
        mentions += 1;
        estRevenueShare += tx.totalAmount;
      }
    }
    return {
      name: item.name,
      stockQty: item.stockQty,
      lowStockThreshold: item.lowStockThreshold,
      unit: item.unit,
      mentions,
      estRevenueShare: Math.round(estRevenueShare),
    };
  });

  const summaryPayload = {
    shopName: state.shop.name,
    periodLabel: options?.rangeLabel || `${startKey} to ${endKey}`,
    currentPeriod: {
      sales: Math.max(0, Math.round(periodSales)),
      collected: Math.max(0, Math.round(periodCollected)),
      udhaarAdded: Math.max(0, Math.round(periodUdhaarAdded)),
      settlementsRecovered: Math.max(0, Math.round(periodSettlements)),
      activeTransactionCount: periodTxCount,
      paymentMix,
    },
    previousComparablePeriod: {
      sales: Math.max(0, Math.round(priorSales)),
      collected: Math.max(0, Math.round(priorCollected)),
      udhaarAdded: Math.max(0, Math.round(priorUdhaarAdded)),
    },
    storeWideBalances: {
      totalOutstandingUdhaar: state.metrics.totalOutstandingUdhaar,
      customersWithUdhaarCount: state.metrics.customersWithUdhaarCount,
      lowStockCount: state.metrics.lowStockCount,
      inventoryRetailValue: state.metrics.inventoryValue,
    },
    topDebtors: state.customers
      .filter((c) => c.outstandingUdhaar > 0)
      .slice(0, 5)
      .map((c) => ({ name: c.name, outstandingUdhaar: c.outstandingUdhaar })),
    matchedProductMentionsEstimated: productMentions
      .filter((p) => p.mentions > 0)
      .sort((a, b) => b.estRevenueShare - a.estRevenueShare)
      .slice(0, 5),
    lowStockItems: state.inventory
      .filter((i) => i.stockQty <= i.lowStockThreshold)
      .map((i) => ({
        name: i.name,
        stockQty: i.stockQty,
        lowAt: i.lowStockThreshold,
        unit: i.unit,
      })),
  };

  const response = await withTimeout(
    callWithTransientRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this Indian retail shop's selected period (${summaryPayload.periodLabel}) versus the prior period and return concise, natural-language analytics grounded strictly in the provided data:\n${JSON.stringify(
          summaryPayload
        )}`,
        config: {
          systemInstruction:
            'You are a pragmatic Indian retail financial analyst. Reference only exact names, rupee figures, and counts in the payload. Never invent metrics. Whenever referencing matched product revenue or reorder needs, explicitly note they are estimates from bill descriptions or threshold rules.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'One-sentence executive summary of period revenue, collections, and credit trend.',
              },
              observations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 4 crisp data-backed observations covering period comparison, credit trend, payment mix, and product/stock links.',
              },
              actionItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 to 3 concrete shopkeeper actions grounded in the data.',
              },
              estimatesAndLimitations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '1 to 2 explicit notes clarifying what relies on estimates (e.g., bill-description product matching, retail valuation without cost margin).',
              },
            },
            required: ['headline', 'observations', 'actionItems', 'estimatesAndLimitations'],
          },
        },
      })
    ),
    GEMINI_TIMEOUT_MS,
    'AI business brief timed out. Please try again.'
  );

  const raw = (response.text ?? '').trim();
  if (!raw) {
    throw new Error('Empty response from Gemini business analyst.');
  }

  let parsed: {
    headline?: unknown;
    observations?: unknown;
    actionItems?: unknown;
    estimatesAndLimitations?: unknown;
  };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    throw new Error('Gemini returned malformed JSON for business brief.');
  }

  const headline =
    typeof parsed.headline === 'string' && parsed.headline.trim().length > 0
      ? parsed.headline.trim()
      : 'Summary generated from store ledger records.';
  const toCleanStrings = (val: unknown, limit: number): string[] =>
    Array.isArray(val)
      ? val
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, limit)
      : [];

  return {
    generatedAt: new Date().toISOString(),
    periodLabel: summaryPayload.periodLabel,
    headline,
    observations: toCleanStrings(parsed.observations, 4),
    actionItems: toCleanStrings(parsed.actionItems, 3),
    estimatesAndLimitations: toCleanStrings(parsed.estimatesAndLimitations, 3),
  };
}
