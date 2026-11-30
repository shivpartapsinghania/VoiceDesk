import type { NormalizedExpressionMatch } from '../../src/types/voicedesk.ts';

export interface NormalizedCommandContext {
  originalTranscript: string;
  normalizedTranscript: string;
  detectedLanguage: 'Hindi' | 'Hinglish' | 'English';
  normalizedExpressions: NormalizedExpressionMatch[];
  containsDevanagari: boolean;
  intentHints: string[];
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const EXPRESSION_RULES: Array<{
  pattern: RegExp;
  canonical: string;
  hint?: string;
}> = [
  {
    pattern: /\b(udhaar|udhar|baaki|baki|khate mein|khata mein|khata me|credit|later payment|baad mein|baki hai|udhari)\b|उधार|बाकी|खाते में/gi,
    canonical: 'credit (udhaar)',
  },
  {
    pattern: /\b(purane udhaar|purana udhaar|pichla baaki|udhaar ke|udhaar wapas|udhaar chukaya|khata jama|credit payment|settlement)\b|पुराने उधार|खाता जमा/gi,
    canonical: 'credit_payment',
    hint: 'CREDIT_PAYMENT',
  },
  {
    pattern: /\b(cash mila|cash diya|cash received|nakad|nagad|rokad|cash se|cash)\b|नकद|कैश/gi,
    canonical: 'payment: cash',
  },
  {
    pattern: /\b(upi se|upi|gpay|google pay|phonepe|paytm|bhim|online payment|qr code|qr)\b|यूपीआई|ऑनलाइन/gi,
    canonical: 'payment: upi',
  },
  {
    pattern: /\b(bank transfer|neft|imps|rtgs|account mein|bank se)\b/gi,
    canonical: 'payment: bank',
  },
  {
    pattern: /\b(samaan diya|maal diya|sale hui|becha|bikri|bill bana|samaan becha)\b|सामान दिया|माल दिया|बिक्री/gi,
    canonical: 'retail_sale',
    hint: 'SALE',
  },
  {
    pattern: /\b(stock mein add|stock mein daalo|stock me daalo|stock badhao|inventory add|restock|naya stock|stock aaya|add karo|stock in)\b|स्टॉक में डालो|स्टॉक जोड़ो/gi,
    canonical: 'stock_addition',
    hint: 'STOCK_IN',
  },
  {
    pattern: /\b(stock se nikaal|stock se nikal|stock kam karo|stock ghatao|nikaal do|nikal do|ghata do|damage|kharab|expired|write off|stock adjustment|reduce stock)\b|स्टॉक से निकाल|स्टॉक कम/gi,
    canonical: 'stock_reduction',
    hint: 'STOCK_ADJUSTMENT',
  },
  {
    pattern: /\b(kharcha|kharch|expense|bhada|kiraya|transport|diesel|petrol|bijli|electricity|mazdoori|chai pani|maintenance|rent)\b|खर्चा|खर्च|भाड़ा|किराया/gi,
    canonical: 'shop_expense',
    hint: 'EXPENSE',
  },
  {
    pattern: /\b(kitni sale|kitna udhaar|kam stock|low stock|kitna cash|kitna mila|balance|kiska baaki|kaunsa product|summary|report|today'?s sales|this week)\b|कितनी सेल|कितना उधार|कम स्टॉक|कितना कैश/gi,
    canonical: 'business_query',
    hint: 'BUSINESS_QUERY',
  },
];

const HINGLISH_MARKERS =
  /\b(ko|ka|ki|ke|ne|se|mein|me|hua|hui|mila|mile|diya|diye|liya|liye|baaki|baki|udhaar|udhar|samaan|maal|kharcha|kharch|rupaye|rupee|kitna|kitni|kaunsa|aaj|kal|purane|nikaal|nikal|daalo|dalo|karo|isko|tha|hai)\b/i;

export function normalizeCommandInput(rawInput: string): NormalizedCommandContext {
  const originalTranscript = rawInput.trim();
  const containsDevanagari = /[\u0900-\u097F]/.test(originalTranscript);

  // Convert Devanagari numerals and standardize whitespace / ₹ symbols without altering meaning
  let normalized = originalTranscript.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d);
  normalized = normalized
    .replace(/₹\s*/g, '₹')
    .replace(/\b(?:rs\.?|inr|rupees?|rupaye|rupaya|रुपये|रुपए)\b/gi, 'rupaye')
    .replace(/\s+/g, ' ')
    .trim();

  const normalizedExpressions: NormalizedExpressionMatch[] = [];
  const seenPairs = new Set<string>();
  const hintSet = new Set<string>();

  for (const rule of EXPRESSION_RULES) {
    const matches = normalized.match(rule.pattern);
    if (matches && matches.length > 0) {
      const source = matches[0].trim();
      const key = `${source.toLowerCase()}->${rule.canonical}`;
      if (!seenPairs.has(key)) {
        seenPairs.add(key);
        normalizedExpressions.push({ source, canonical: rule.canonical });
      }
      if (rule.hint) {
        hintSet.add(rule.hint);
      }
    }
  }

  let detectedLanguage: 'Hindi' | 'Hinglish' | 'English' = 'English';
  if (containsDevanagari) {
    detectedLanguage = 'Hindi';
  } else if (HINGLISH_MARKERS.test(normalized)) {
    detectedLanguage = 'Hinglish';
  }

  return {
    originalTranscript,
    normalizedTranscript: normalized,
    detectedLanguage,
    normalizedExpressions,
    containsDevanagari,
    intentHints: Array.from(hintSet),
  };
}
