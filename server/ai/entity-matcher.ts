import type {
  AmbiguousCustomerCandidate,
  Customer,
  InventoryItem,
  ProductMatchCandidate,
  StructuredCustomerEntity,
  StructuredProductEntity,
} from '../../src/types/voicedesk.ts';

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function toCustomerCandidate(c: Customer): AmbiguousCustomerCandidate {
  return {
    id: c.id,
    name: c.name,
    outstandingUdhaar: c.outstandingUdhaar,
    phone: c.phone,
  };
}

function toProductCandidate(item: InventoryItem): ProductMatchCandidate {
  return {
    id: item.id,
    sku: item.sku,
    name: item.name,
    category: item.category,
    unit: item.unit,
    unitPrice: item.unitPrice,
    stockQty: item.stockQty,
    lowStockThreshold: item.lowStockThreshold,
  };
}

export interface CustomerMatchInput {
  rawCustomerName: string;
  aiMatchedCustomerId?: string;
  aiAmbiguousIds?: string[];
  customers: Customer[];
  requireCustomer: boolean;
  allowNewCustomer: boolean;
}

export function matchCustomerEntity(
  input: CustomerMatchInput
): {
  entity: StructuredCustomerEntity;
  fuzzyVerifiedMatch: boolean;
} {
  const cleanName = input.rawCustomerName.trim().replace(/\s+/g, ' ');
  const { customers } = input;

  if (!cleanName && !input.aiMatchedCustomerId) {
    return {
      entity: {
        name: null,
        matchedCustomerId: null,
        matchStatus: input.requireCustomer ? 'not_found' : 'not_required',
        existingUdhaar: 0,
        phone: '',
      },
      fuzzyVerifiedMatch: false,
    };
  }

  const candidateMap = new Map<string, AmbiguousCustomerCandidate>();
  if (Array.isArray(input.aiAmbiguousIds)) {
    for (const id of input.aiAmbiguousIds) {
      const found = customers.find((c) => c.id === id);
      if (found) candidateMap.set(found.id, toCustomerCandidate(found));
    }
  }

  const needle = normalizeToken(cleanName);

  // 1. Exact case-insensitive match
  if (needle.length >= 2) {
    const exactMatches = customers.filter(
      (c) => normalizeToken(c.name) === needle
    );
    if (exactMatches.length === 1) {
      const exact = exactMatches[0];
      return {
        entity: {
          name: exact.name,
          matchedCustomerId: exact.id,
          matchStatus: 'matched',
          existingUdhaar: exact.outstandingUdhaar,
          phone: exact.phone,
        },
        fuzzyVerifiedMatch: false,
      };
    }
    if (exactMatches.length > 1) {
      for (const m of exactMatches) candidateMap.set(m.id, toCustomerCandidate(m));
      const candidates = Array.from(candidateMap.values());
      return {
        entity: {
          name: cleanName,
          matchedCustomerId: null,
          matchStatus: 'ambiguous',
          existingUdhaar: 0,
          phone: '',
          candidates,
        },
        fuzzyVerifiedMatch: false,
      };
    }
  }

  // 2. Token / prefix match across all customers in business
  if (needle.length >= 2) {
    const needleTokens = needle.split(' ').filter((t) => t.length >= 2);
    const tokenMatches = customers.filter((c) => {
      const parts = normalizeToken(c.name).split(' ');
      return needleTokens.every((nt) =>
        parts.some((p) => p === nt || p.startsWith(nt))
      );
    });

    if (tokenMatches.length > 1) {
      for (const m of tokenMatches) candidateMap.set(m.id, toCustomerCandidate(m));
      return {
        entity: {
          name: cleanName,
          matchedCustomerId: null,
          matchStatus: 'ambiguous',
          existingUdhaar: 0,
          phone: '',
          candidates: Array.from(candidateMap.values()),
        },
        fuzzyVerifiedMatch: false,
      };
    }

    if (tokenMatches.length === 1 && candidateMap.size <= 1) {
      const single = tokenMatches[0];
      return {
        entity: {
          name: single.name,
          matchedCustomerId: single.id,
          matchStatus: 'matched',
          existingUdhaar: single.outstandingUdhaar,
          phone: single.phone,
        },
        fuzzyVerifiedMatch: false,
      };
    }
  }

  // 3. Careful spelling variation match (edit distance <= 2 on tokens >= 4 chars)
  if (needle.length >= 4 && candidateMap.size === 0) {
    const needleTokens = needle.split(' ').filter((t) => t.length >= 4);
    const fuzzyMatches = customers.filter((c) => {
      const parts = normalizeToken(c.name)
        .split(' ')
        .filter((p) => p.length >= 4);
      return needleTokens.some((nt) =>
        parts.some((p) => {
          const dist = editDistance(nt, p);
          return dist > 0 && dist <= (nt.length >= 6 ? 2 : 1);
        })
      );
    });

    if (fuzzyMatches.length > 1) {
      return {
        entity: {
          name: cleanName,
          matchedCustomerId: null,
          matchStatus: 'ambiguous',
          existingUdhaar: 0,
          phone: '',
          candidates: fuzzyMatches.map(toCustomerCandidate),
        },
        fuzzyVerifiedMatch: false,
      };
    }

    if (fuzzyMatches.length === 1) {
      const fuzzy = fuzzyMatches[0];
      return {
        entity: {
          name: fuzzy.name,
          matchedCustomerId: fuzzy.id,
          matchStatus: 'matched',
          existingUdhaar: fuzzy.outstandingUdhaar,
          phone: fuzzy.phone,
          candidates: [toCustomerCandidate(fuzzy)],
        },
        fuzzyVerifiedMatch: true,
      };
    }
  }

  // 4. Honor AI matchedCustomerId only if non-ambiguous and verified against DB
  if (candidateMap.size > 1) {
    return {
      entity: {
        name: cleanName || null,
        matchedCustomerId: null,
        matchStatus: 'ambiguous',
        existingUdhaar: 0,
        phone: '',
        candidates: Array.from(candidateMap.values()),
      },
      fuzzyVerifiedMatch: false,
    };
  }

  if (input.aiMatchedCustomerId) {
    const byId = customers.find((c) => c.id === input.aiMatchedCustomerId);
    if (byId) {
      return {
        entity: {
          name: byId.name,
          matchedCustomerId: byId.id,
          matchStatus: 'matched',
          existingUdhaar: byId.outstandingUdhaar,
          phone: byId.phone,
        },
        fuzzyVerifiedMatch: false,
      };
    }
  }

  // 5. No match found in database
  return {
    entity: {
      name: cleanName || null,
      matchedCustomerId: null,
      matchStatus: input.allowNewCustomer ? 'new_entity' : 'not_found',
      existingUdhaar: 0,
      phone: '',
    },
    fuzzyVerifiedMatch: false,
  };
}

export interface RawExtractedProduct {
  name: string;
  matchedProductId?: string;
  quantity: number | null;
  unit: string | null;
}

export function matchProductEntities(
  extractedProducts: RawExtractedProduct[],
  inventory: InventoryItem[]
): {
  products: StructuredProductEntity[];
  hasAmbiguousProduct: boolean;
  fuzzyVerifiedProduct: boolean;
} {
  let hasAmbiguousProduct = false;
  let fuzzyVerifiedProduct = false;

  const products: StructuredProductEntity[] = extractedProducts
    .filter((p) => p.name && p.name.trim().length > 0)
    .map((raw) => {
      const cleanName = raw.name.trim().replace(/\s+/g, ' ');
      const needle = normalizeToken(cleanName);

      // 1. Exact SKU or Exact Name
      const exact = inventory.filter(
        (item) =>
          item.sku.trim().toLowerCase() === cleanName.toLowerCase() ||
          normalizeToken(item.name) === needle
      );
      if (exact.length === 1) {
        const hit = exact[0];
        return {
          name: hit.name,
          matchedProductId: hit.id,
          matchStatus: 'matched',
          quantity: raw.quantity,
          unit: raw.unit ?? hit.unit,
          catalogUnit: hit.unit,
          unitPrice: hit.unitPrice,
          currentStock: hit.stockQty,
        };
      }

      // 2. Token / substring match across catalog
      const needleTokens = needle
        .split(' ')
        .filter(
          (t) =>
            t.length >= 2 &&
            !['kg', 'gm', 'g', 'ltr', 'l', 'packet', 'pack', 'packets', 'bag', 'bottle'].includes(t)
        );

      const tokenMatches =
        needleTokens.length > 0
          ? inventory.filter((item) => {
              const normItem = normalizeToken(item.name);
              const itemWords = normItem.split(' ');
              return needleTokens.every((nt) =>
                itemWords.some((iw) => iw === nt || iw.startsWith(nt) || normItem.includes(nt))
              );
            })
          : [];

      if (tokenMatches.length > 1) {
        hasAmbiguousProduct = true;
        return {
          name: cleanName,
          matchedProductId: null,
          matchStatus: 'ambiguous',
          quantity: raw.quantity,
          unit: raw.unit,
          catalogUnit: null,
          unitPrice: null,
          currentStock: null,
          candidates: tokenMatches.map(toProductCandidate),
        };
      }

      if (tokenMatches.length === 1) {
        const hit = tokenMatches[0];
        return {
          name: hit.name,
          matchedProductId: hit.id,
          matchStatus: 'matched',
          quantity: raw.quantity,
          unit: raw.unit ?? hit.unit,
          catalogUnit: hit.unit,
          unitPrice: hit.unitPrice,
          currentStock: hit.stockQty,
        };
      }

      // 3. Careful spelling variation match on product words
      if (needleTokens.some((t) => t.length >= 4)) {
        const fuzzyMatches = inventory.filter((item) => {
          const itemWords = normalizeToken(item.name)
            .split(' ')
            .filter((w) => w.length >= 4);
          return needleTokens.some(
            (nt) =>
              nt.length >= 4 &&
              itemWords.some((iw) => {
                const dist = editDistance(nt, iw);
                return dist > 0 && dist <= (nt.length >= 6 ? 2 : 1);
              })
          );
        });

        if (fuzzyMatches.length > 1) {
          hasAmbiguousProduct = true;
          return {
            name: cleanName,
            matchedProductId: null,
            matchStatus: 'ambiguous',
            quantity: raw.quantity,
            unit: raw.unit,
            catalogUnit: null,
            unitPrice: null,
            currentStock: null,
            candidates: fuzzyMatches.map(toProductCandidate),
          };
        }

        if (fuzzyMatches.length === 1) {
          fuzzyVerifiedProduct = true;
          const hit = fuzzyMatches[0];
          return {
            name: hit.name,
            matchedProductId: hit.id,
            matchStatus: 'matched',
            quantity: raw.quantity,
            unit: raw.unit ?? hit.unit,
            catalogUnit: hit.unit,
            unitPrice: hit.unitPrice,
            currentStock: hit.stockQty,
            candidates: [toProductCandidate(hit)],
          };
        }
      }

      // 4. Honor AI matchedProductId only if valid in current business inventory
      if (raw.matchedProductId) {
        const byId = inventory.find((item) => item.id === raw.matchedProductId);
        if (byId) {
          return {
            name: byId.name,
            matchedProductId: byId.id,
            matchStatus: 'matched',
            quantity: raw.quantity,
            unit: raw.unit ?? byId.unit,
            catalogUnit: byId.unit,
            unitPrice: byId.unitPrice,
            currentStock: byId.stockQty,
          };
        }
      }

      return {
        name: cleanName,
        matchedProductId: null,
        matchStatus: 'not_found',
        quantity: raw.quantity,
        unit: raw.unit,
        catalogUnit: null,
        unitPrice: null,
        currentStock: null,
      };
    });

  return { products, hasAmbiguousProduct, fuzzyVerifiedProduct };
}
