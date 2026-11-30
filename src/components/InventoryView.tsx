import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  LayoutGrid,
  List,
  Loader2,
  Mic,
  Minus,
  Package,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateTime, formatINR, formatShortDate, formatShortTime } from '../lib/format.ts';
import { useAnimatedNumber } from '../lib/useAnimatedNumber.ts';
import type {
  InventoryItem,
  StockMovement,
  StockMovementType,
  Transaction,
  VoiceDeskStateResponse,
} from '../types/voicedesk.ts';
import { EmptyState, LoadingSkeleton, ModalDialog, StatusLabel } from './ui/LayoutPrimitives.tsx';

type StockFilter = 'all' | 'in_stock' | 'low' | 'out';
type SortOption = 'attention' | 'value_desc' | 'qty_asc' | 'price_desc' | 'name_asc';
type CatalogViewMode = 'table' | 'grid';
type DetailTab = 'overview' | 'adjust' | 'edit';
type MovementFilter = 'all' | 'restock' | 'adjustment' | 'damage' | 'opening';
type AdjustMode = 'restock' | 'set' | 'damage';

interface InventoryViewProps {
  inventory: InventoryItem[];
  transactions: Transaction[];
  stockMovements: StockMovement[];
  loading: boolean;
  isDemoDataset?: boolean;
  onStateUpdated: (state: VoiceDeskStateResponse, toastTitle?: string) => void;
  onSelectTransaction?: (tx: Transaction) => void;
  onRunInventoryVoiceCommand?: (command: string) => void;
}

interface MatchedProductSales {
  mentions: number;
  estimatedRevenue: number;
  lastSoldAt: string | null;
  matchedTransactions: Transaction[];
}

const STOP_WORDS = new Set([
  '1kg',
  '2kg',
  '5kg',
  '10kg',
  '500g',
  '250g',
  '100g',
  '1l',
  '2l',
  '5l',
  'pack',
  'bag',
  'bottle',
  'unit',
  'free',
  'classic',
  'gold',
  'refined',
  'unpolished',
]);

function extractProductKeywords(item: InventoryItem): string[] {
  const tokens = item.name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens));
}

function getStockStatus(item: InventoryItem): 'out' | 'low' | 'healthy' {
  if (item.stockQty <= 0) return 'out';
  if (item.stockQty <= item.lowStockThreshold) return 'low';
  return 'healthy';
}

function getSuggestedRestockQty(item: InventoryItem): number {
  if (item.stockQty > item.lowStockThreshold) return 0;
  const target = Math.max(item.lowStockThreshold * 2, item.lowStockThreshold + 4, 6);
  return Math.max(1, target - item.stockQty);
}

function getStockBarPercent(item: InventoryItem): number {
  const reference = Math.max(item.lowStockThreshold * 2.5, 10);
  return Math.min(100, Math.round((item.stockQty / reference) * 100));
}

function formatMovementTypeLabel(type: StockMovementType): string {
  switch (type) {
    case 'restock':
      return 'Restock';
    case 'adjustment':
      return 'Shelf Adjustment';
    case 'damage':
      return 'Damage / Write-off';
    case 'opening':
      return 'Opening Stock';
    case 'edit':
      return 'Catalog Edit';
  }
}

const VOICE_INVENTORY_PROMPTS = [
  'Which products are low in stock?',
  'What is the price of Sharbati Atta?',
  'Give me an inventory stock overview',
];

export function InventoryView({
  inventory,
  transactions,
  stockMovements,
  loading,
  isDemoDataset = true,
  onStateUpdated,
  onSelectTransaction,
  onRunInventoryVoiceCommand,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('attention');
  const [viewMode, setViewMode] = useState<CatalogViewMode>('table');
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add Product Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newCategory, setNewCategory] = useState('Grains & Flour');
  const [newUnit, setNewUnit] = useState('pack');
  const [newUnitPrice, setNewUnitPrice] = useState('');
  const [newStockQty, setNewStockQty] = useState('');
  const [newLowThreshold, setNewLowThreshold] = useState('5');
  const [savingNew, setSavingNew] = useState(false);
  const [addFormError, setAddFormError] = useState<string | null>(null);

  // Product Detail Modal state
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');

  // Adjust Stock Form state (inside detail modal)
  const [adjustMode, setAdjustMode] = useState<AdjustMode>('restock');
  const [adjustQtyInput, setAdjustQtyInput] = useState('5');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // Edit Product Form state (inside detail modal)
  const [editName, setEditName] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editThreshold, setEditThreshold] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const detailItem = useMemo(
    () => inventory.find((i) => i.id === detailItemId) ?? null,
    [inventory, detailItemId]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of inventory) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [inventory]);

  // Overview metrics
  const overview = useMemo(() => {
    let totalUnits = 0;
    let healthyCount = 0;
    let lowOnlyCount = 0;
    let outCount = 0;
    let totalValue = 0;

    for (const item of inventory) {
      totalUnits += item.stockQty;
      totalValue += item.unitPrice * item.stockQty;
      const status = getStockStatus(item);
      if (status === 'out') outCount += 1;
      else if (status === 'low') lowOnlyCount += 1;
      else healthyCount += 1;
    }

    const attentionCount = outCount + lowOnlyCount;
    return {
      totalSkus: inventory.length,
      totalUnits,
      healthyCount,
      lowOnlyCount,
      outCount,
      attentionCount,
      totalValue: Math.round(totalValue * 100) / 100,
    };
  }, [inventory]);

  // Honest product sales matching from non-reversed sale transactions
  const productSalesMap = useMemo(() => {
    const map = new Map<string, MatchedProductSales>();
    const keywordEntries = inventory.map((item) => ({
      item,
      keywords: extractProductKeywords(item),
    }));

    for (const item of inventory) {
      map.set(item.id, {
        mentions: 0,
        estimatedRevenue: 0,
        lastSoldAt: null,
        matchedTransactions: [],
      });
    }

    for (const tx of transactions) {
      if (tx.type !== 'sale' || tx.status === 'reversed') continue;
      const desc = tx.description.toLowerCase();
      const matched = keywordEntries.filter(
        (entry) =>
          entry.keywords.length > 0 &&
          entry.keywords.some((kw) => desc.includes(kw))
      );
      if (matched.length === 0) continue;

      const share = tx.totalAmount / matched.length;
      for (const m of matched) {
        const current = map.get(m.item.id);
        if (!current) continue;
        current.mentions += 1;
        current.estimatedRevenue = Math.round((current.estimatedRevenue + share) * 100) / 100;
        current.matchedTransactions.push(tx);
        if (
          !current.lastSoldAt ||
          new Date(tx.createdAt).getTime() > new Date(current.lastSoldAt).getTime()
        ) {
          current.lastSoldAt = tx.createdAt;
        }
      }
    }

    return map;
  }, [inventory, transactions]);

  const attentionItems = useMemo(() => {
    return inventory
      .filter((i) => getStockStatus(i) !== 'healthy')
      .sort(
        (a, b) =>
          a.stockQty - a.lowStockThreshold - (b.stockQty - b.lowStockThreshold)
      );
  }, [inventory]);

  const categoryBreakdown = useMemo(() => {
    const byCat = new Map<string, { category: string; skus: number; units: number; value: number }>();
    for (const item of inventory) {
      const cat = item.category || 'General';
      const curr = byCat.get(cat) ?? { category: cat, skus: 0, units: 0, value: 0 };
      curr.skus += 1;
      curr.units += item.stockQty;
      curr.value += item.unitPrice * item.stockQty;
      byCat.set(cat, curr);
    }
    return Array.from(byCat.values()).sort((a, b) => b.value - a.value);
  }, [inventory]);

  const topMatchedPerformers = useMemo(() => {
    return inventory
      .map((item) => ({
        item,
        sales: productSalesMap.get(item.id) ?? {
          mentions: 0,
          estimatedRevenue: 0,
          lastSoldAt: null,
          matchedTransactions: [],
        },
      }))
      .filter((entry) => entry.sales.mentions > 0)
      .sort(
        (a, b) =>
          b.sales.estimatedRevenue - a.sales.estimatedRevenue ||
          b.sales.mentions - a.sales.mentions
      );
  }, [inventory, productSalesMap]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inventory.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      const status = getStockStatus(item);
      if (stockFilter === 'in_stock' && status !== 'healthy') return false;
      if (stockFilter === 'low' && status === 'healthy') return false;
      if (stockFilter === 'out' && status !== 'out') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'attention':
          return (
            a.stockQty - a.lowStockThreshold - (b.stockQty - b.lowStockThreshold) ||
            a.name.localeCompare(b.name)
          );
        case 'value_desc':
          return b.unitPrice * b.stockQty - a.unitPrice * a.stockQty;
        case 'qty_asc':
          return a.stockQty - b.stockQty || a.name.localeCompare(b.name);
        case 'price_desc':
          return b.unitPrice - a.unitPrice;
        case 'name_asc':
          return a.name.localeCompare(b.name);
      }
    });
  }, [inventory, search, categoryFilter, stockFilter, sortBy]);

  const filteredMovements = useMemo(() => {
    if (movementFilter === 'all') return stockMovements.slice(0, 30);
    return stockMovements.filter((m) => m.type === movementFilter).slice(0, 30);
  }, [stockMovements, movementFilter]);

  const detailMovements = useMemo(() => {
    if (!detailItem) return [];
    return stockMovements.filter((m) => m.itemId === detailItem.id);
  }, [stockMovements, detailItem]);

  const detailSales = useMemo(() => {
    if (!detailItem) return null;
    return productSalesMap.get(detailItem.id) ?? null;
  }, [productSalesMap, detailItem]);

  const openProductDetail = (item: InventoryItem, tab: DetailTab = 'overview') => {
    setDetailItemId(item.id);
    setDetailTab(tab);
    setAdjustMode('restock');
    setAdjustQtyInput(String(Math.max(getSuggestedRestockQty(item), 5)));
    setAdjustReason('');
    setAdjustError(null);
    setEditName(item.name);
    setEditSku(item.sku);
    setEditCategory(item.category);
    setEditUnit(item.unit);
    setEditPrice(String(item.unitPrice));
    setEditThreshold(String(item.lowStockThreshold));
    setEditError(null);
  };

  const handleQuickAdjustStock = async (item: InventoryItem, delta: number) => {
    if (item.stockQty + delta < 0) return;
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/inventory/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stockDelta: delta,
          movementType: delta > 0 ? 'restock' : 'adjustment',
          reason: delta > 0 ? 'Quick shelf +1 restock' : 'Quick shelf -1 adjustment',
        }),
      });
      const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update stock.');
      onStateUpdated(data, `${item.name} stock updated`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNew(true);
    setAddFormError(null);
    try {
      const res = await apiFetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          sku: newSku,
          category: newCategory,
          unit: newUnit,
          unitPrice: Number(newUnitPrice),
          stockQty: Number(newStockQty),
          lowStockThreshold: Number(newLowThreshold) || 5,
        }),
      });
      const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to add product.');
      onStateUpdated(data, `Added ${newName.trim()} to catalog`);
      setNewName('');
      setNewSku('');
      setNewUnitPrice('');
      setNewStockQty('');
      setShowAddModal(false);
    } catch (err) {
      setAddFormError(err instanceof Error ? err.message : 'Unable to add product.');
    } finally {
      setSavingNew(false);
    }
  };

  const computedAdjustPreview = useMemo(() => {
    if (!detailItem) return { nextQty: 0, delta: 0, valid: false };
    const parsed = Number(adjustQtyInput);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      return { nextQty: detailItem.stockQty, delta: 0, valid: false };
    }
    if (adjustMode === 'restock') {
      if (parsed <= 0) return { nextQty: detailItem.stockQty, delta: 0, valid: false };
      return { nextQty: detailItem.stockQty + parsed, delta: parsed, valid: true };
    }
    if (adjustMode === 'damage') {
      if (parsed <= 0) return { nextQty: detailItem.stockQty, delta: 0, valid: false };
      const next = detailItem.stockQty - parsed;
      return { nextQty: next, delta: -parsed, valid: next >= 0 };
    }
    // manual count set
    return {
      nextQty: parsed,
      delta: parsed - detailItem.stockQty,
      valid: parsed >= 0 && parsed !== detailItem.stockQty,
    };
  }, [detailItem, adjustMode, adjustQtyInput]);

  const handleSubmitStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailItem) return;
    setAdjustError(null);

    if (!computedAdjustPreview.valid) {
      setAdjustError(
        computedAdjustPreview.nextQty < 0
          ? `Resulting stock cannot be negative (${detailItem.stockQty} ${detailItem.unit} on hand).`
          : 'Enter a valid whole number quantity that changes current stock.'
      );
      return;
    }

    setSavingAdjust(true);
    try {
      const payload =
        adjustMode === 'set'
          ? {
              stockQty: computedAdjustPreview.nextQty,
              movementType: 'adjustment' as const,
              reason: adjustReason.trim() || 'Physical shelf count reconciliation',
            }
          : {
              stockDelta: computedAdjustPreview.delta,
              movementType: (adjustMode === 'restock' ? 'restock' : 'damage') as
                | 'restock'
                | 'damage',
              reason:
                adjustReason.trim() ||
                (adjustMode === 'restock'
                  ? 'Supplier / wholesale restock received'
                  : 'Damaged or expired units written off'),
            };

      const res = await apiFetch(`/api/inventory/${detailItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save stock adjustment.');
      onStateUpdated(data, `Stock updated for ${detailItem.name}`);
      setAdjustReason('');
      setDetailTab('overview');
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setSavingAdjust(false);
    }
  };

  const handleSubmitEditProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailItem) return;
    setEditError(null);
    setSavingEdit(true);
    try {
      const res = await apiFetch(`/api/inventory/${detailItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName,
          sku: editSku,
          category: editCategory,
          unit: editUnit,
          unitPrice: Number(editPrice),
          lowStockThreshold: Number(editThreshold),
        }),
      });
      const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update product.');
      onStateUpdated(data, `Saved changes to ${editName.trim()}`);
      setDetailTab('overview');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save product changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const availabilityPct =
    overview.totalSkus > 0
      ? Math.round((overview.healthyCount / overview.totalSkus) * 100)
      : 0;
  const animatedTotalSkus = useAnimatedNumber(loading ? 0 : overview.totalSkus);
  const animatedAvailability = useAnimatedNumber(loading ? 0 : availabilityPct);
  const animatedAttentionCount = useAnimatedNumber(loading ? 0 : overview.attentionCount);
  const animatedTotalValue = useAnimatedNumber(loading ? 0 : overview.totalValue);

  return (
    <div className="space-y-6">
      {/* Top Context + Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-700">
            {isDemoDataset ? 'Demo Store Catalog' : 'Live Store Inventory'}
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span>
            {overview.totalSkus} SKUs across {categories.length} categories
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span>{stockMovements.length} audit movements</span>
        </div>

        <button
          type="button"
          onClick={() => {
            setAddFormError(null);
            setShowAddModal(true);
          }}
          className="vd-pressable inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Inventory Overview KPI Strip (Single Elevation, Hairline Divided) */}
      <section
        aria-label="Inventory Overview Metrics"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Products</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {animatedTotalSkus}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {overview.totalUnits} total shelf units on hand
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Stock Availability</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {animatedAvailability}%
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            <span className="text-emerald-700 font-medium">{overview.healthyCount} healthy</span>
            <span className="text-slate-300 mx-1">·</span>
            <span className="text-amber-700 font-medium">{overview.lowOnlyCount} low</span>
            <span className="text-slate-300 mx-1">·</span>
            <span className="text-red-700 font-medium">{overview.outCount} out</span>
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Needs Attention</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-1.5 ${
              overview.attentionCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {animatedAttentionCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {overview.attentionCount > 0
              ? 'SKUs at or below reorder alert level'
              : 'All tracked SKUs above reorder threshold'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Inventory Retail Value</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-1.5">
            {formatINR(animatedTotalValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            At retail selling price (cost not tracked)
          </p>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          {errorMsg}
        </div>
      )}

      {/* Products Needing Attention Alert Strip */}
      {attentionItems.length > 0 && (
        <section
          aria-label="Products Needing Attention"
          className="bg-white border border-amber-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Products Needing Attention ({attentionItems.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Restock quantities below are rule-based estimates (2× your reorder threshold), not demand forecasts.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStockFilter(stockFilter === 'low' ? 'all' : 'low')}
              className="text-xs font-medium text-amber-800 hover:text-amber-900 underline underline-offset-2 whitespace-nowrap"
            >
              {stockFilter === 'low' ? 'Show all catalog' : 'Filter catalog to low stock'}
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {attentionItems.map((item) => {
              const isOut = item.stockQty === 0;
              const estReorder = getSuggestedRestockQty(item);
              return (
                <div
                  key={item.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openProductDetail(item, 'overview')}
                        className="text-sm font-medium text-slate-900 hover:text-teal-700 text-left"
                      >
                        {item.name}
                      </button>
                      <span className="font-mono text-xs text-slate-400">{item.sku}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={`text-xs font-medium ${
                          isOut ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {isOut
                          ? 'Out of stock (0 left)'
                          : `${item.stockQty} ${item.unit} left (Min ${item.lowStockThreshold})`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Suggested restock estimate:{' '}
                      <span className="font-medium text-slate-700">
                        +{estReorder} {item.unit}
                      </span>{' '}
                      <span className="text-slate-400">(Estimated retail value {formatINR(estReorder * item.unitPrice)})</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openProductDetail(item, 'adjust')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50/60 text-xs font-medium text-teal-800 hover:bg-teal-100/70 transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Restock</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openProductDetail(item, 'overview')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Voice Inventory Queries Strip */}
      {onRunInventoryVoiceCommand && (
        <section
          aria-label="Voice Inventory Queries"
          className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Mic className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">
                Ask VoiceDesk about Inventory
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Voice commands check live stock levels and prepare confirmation-gated stock additions or reductions. Adding brand-new SKUs is done in the catalog below.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {VOICE_INVENTORY_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onRunInventoryVoiceCommand(prompt)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50/40 hover:text-teal-800 transition-colors whitespace-nowrap"
              >
                <Sparkles className="h-3 w-3 text-teal-600" />
                <span>{prompt}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Product Catalog Section */}
      <section
        aria-label="Product Catalog"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Product Catalog
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any product to inspect sales history, movement logs, edit pricing, or post an audited stock adjustment.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === 'grid'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Grid</span>
                </button>
              </div>
            </div>
          </div>

          {/* Search, Category, Stock Status, Sort Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, SKU, or category..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-700 focus:bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'in_stock', label: 'In Stock' },
                  { id: 'low', label: `Low (${overview.attentionCount})` },
                  { id: 'out', label: `Out (${overview.outCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStockFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    stockFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <select
                aria-label="Sort inventory"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-[#F8F8F6] text-xs text-slate-700 focus:bg-white focus:border-teal-600 focus:outline-none"
              >
                <option value="attention">Sort: Needs Attention</option>
                <option value="value_desc">Sort: Highest Retail Value</option>
                <option value="qty_asc">Sort: Stock Qty (Low–High)</option>
                <option value="price_desc">Sort: Unit Price (High–Low)</option>
                <option value="name_asc">Sort: Name (A–Z)</option>
              </select>
            </div>
          </div>
        </div>

        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : filteredCatalog.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No inventory items match"
            description="Try clearing your search or category filter, or add a new product to the catalog."
            actionLabel="Clear Filters"
            onAction={() => {
              setSearch('');
              setCategoryFilter('all');
              setStockFilter('all');
            }}
          />
        ) : viewMode === 'table' ? (
          <>
            {/* Mobile Product Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredCatalog.map((item) => {
                const status = getStockStatus(item);
                const pct = getStockBarPercent(item);
                const barColor =
                  status === 'out'
                    ? 'bg-red-500'
                    : status === 'low'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600';

                return (
                  <div
                    key={item.id}
                    onClick={() => openProductDetail(item, 'overview')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openProductDetail(item, 'overview');
                      }
                    }}
                    className="px-4 py-3.5 space-y-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{item.sku}</span>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span>{item.category}</span>
                        </p>
                      </div>
                      <div className="shrink-0">
                        {status === 'out' ? (
                          <StatusLabel tone="danger" label="Out" />
                        ) : status === 'low' ? (
                          <StatusLabel tone="warning" label="Low" />
                        ) : (
                          <StatusLabel tone="success" label="Healthy" />
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {item.stockQty} {item.unit}{' '}
                          <span className="text-slate-400 font-normal">
                            (Min {item.lowStockThreshold})
                          </span>
                        </span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {formatINR(item.unitPrice)}/{item.unit}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.max(item.stockQty > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        Value {formatINR(item.unitPrice * item.stockQty)}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id || item.stockQty <= 0}
                          onClick={() => void handleQuickAdjustStock(item, -1)}
                          className="vd-pressable h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          aria-label={`Decrease ${item.name} stock by 1`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleQuickAdjustStock(item, 1)}
                          className="vd-pressable h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          aria-label={`Increase ${item.name} stock by 1`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openProductDetail(item, 'overview')}
                          className="vd-pressable ml-1 px-3 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8F8F6] text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5 whitespace-nowrap">Product & SKU</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Stock Level</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Unit Price</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Retail Value</th>
                    <th className="py-2.5 px-5 text-right whitespace-nowrap">Quick Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredCatalog.map((item) => {
                    const status = getStockStatus(item);
                    const pct = getStockBarPercent(item);
                    const barColor =
                      status === 'out'
                        ? 'bg-red-500'
                        : status === 'low'
                          ? 'bg-amber-500'
                          : 'bg-emerald-600';

                    return (
                      <tr
                        key={item.id}
                        onClick={() => openProductDetail(item, 'overview')}
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="font-mono text-xs text-slate-500 mt-0.5">
                            {item.sku}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {status === 'out' ? (
                            <StatusLabel tone="danger" label="Out of Stock" />
                          ) : status === 'low' ? (
                            <StatusLabel
                              tone="warning"
                              label="Low Stock"
                              secondaryText={`Min ${item.lowStockThreshold}`}
                            />
                          ) : (
                            <StatusLabel tone="success" label="In Stock" />
                          )}
                        </td>
                        <td className="py-3 px-4 min-w-[140px]">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {item.stockQty} {item.unit}
                            </span>
                            <span className="text-slate-400 tabular-nums">
                              Min {item.lowStockThreshold}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(item.stockQty > 0 ? 6 : 0, pct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatINR(item.unitPrice)}
                          <span className="text-xs text-slate-400 font-sans">/{item.unit}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {formatINR(item.unitPrice * item.stockQty)}
                        </td>
                        <td
                          className="py-3 px-5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === item.id || item.stockQty <= 0}
                              onClick={() => void handleQuickAdjustStock(item, -1)}
                              className="vd-pressable h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                              aria-label={`Decrease ${item.name} stock by 1`}
                              title="Quick -1 shelf adjustment"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleQuickAdjustStock(item, 1)}
                              className="vd-pressable h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                              aria-label={`Increase ${item.name} stock by 1`}
                              title="Quick +1 restock"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openProductDetail(item, 'overview')}
                              className="vd-pressable ml-1 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                            >
                              Details
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-[#F8F8F6]/60">
            {filteredCatalog.map((item) => {
              const status = getStockStatus(item);
              const pct = getStockBarPercent(item);
              const barColor =
                status === 'out'
                  ? 'bg-red-500'
                  : status === 'low'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';
              const matchedSales = productSalesMap.get(item.id);

              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-teal-300 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openProductDetail(item, 'overview')}
                          className="font-display text-sm font-semibold text-slate-900 hover:text-teal-700 text-left line-clamp-2"
                        >
                          {item.name}
                        </button>
                        <p className="text-xs text-slate-500 mt-1">
                          <span className="font-mono">{item.sku}</span>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span>{item.category}</span>
                        </p>
                      </div>
                      <div className="shrink-0">
                        {status === 'out' ? (
                          <StatusLabel tone="danger" label="Out" />
                        ) : status === 'low' ? (
                          <StatusLabel tone="warning" label="Low" />
                        ) : (
                          <StatusLabel tone="success" label="Healthy" />
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between text-xs mb-1.5">
                        <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                          {item.stockQty} {item.unit}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          Reorder at {item.lowStockThreshold} {item.unit}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.max(item.stockQty > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                      <div>
                        <p className="text-slate-500">Selling Price</p>
                        <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                          {formatINR(item.unitPrice)}/{item.unit}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Stock Valuation</p>
                        <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                          {formatINR(item.unitPrice * item.stockQty)}
                        </p>
                      </div>
                    </div>

                    {matchedSales && matchedSales.mentions > 0 && (
                      <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                        Matched in{' '}
                        <span className="font-medium text-slate-700">
                          {matchedSales.mentions} bill{matchedSales.mentions === 1 ? '' : 's'}
                        </span>{' '}
                        · Est. share {formatINR(matchedSales.estimatedRevenue)}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === item.id || item.stockQty <= 0}
                        onClick={() => void handleQuickAdjustStock(item, -1)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        aria-label={`Decrease ${item.name} stock by 1`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleQuickAdjustStock(item, 1)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        aria-label={`Increase ${item.name} stock by 1`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openProductDetail(item, 'adjust')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Adjust
                      </button>
                      <button
                        type="button"
                        onClick={() => openProductDetail(item, 'overview')}
                        className="px-2.5 py-1.5 rounded-lg bg-teal-600 text-xs font-medium text-white hover:bg-teal-700 whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Stock Intelligence Split: Product Performance & Stock Movement History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Product Performance & Category Value */}
        <section
          aria-label="Product Performance and Category Breakdown"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-teal-600 shrink-0" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Stock Intelligence
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Product sales matched from real bill descriptions and retail stock distribution by category.
            </p>
          </div>

          {/* Product Performance from matched bills */}
          <div className="p-5 space-y-4 border-b border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Product Performance (Bill Mentions)
              </h3>
              <span className="text-[11px] text-slate-400">
                Keyword-matched from bills
              </span>
            </div>

            {topMatchedPerformers.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No sale bills currently mention catalog product names. Include item names in sale descriptions to track performance.
              </p>
            ) : (
              <div className="space-y-3">
                {topMatchedPerformers.map(({ item, sales }) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-1"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openProductDetail(item, 'overview')}
                        className="text-sm font-medium text-slate-900 hover:text-teal-700 truncate block text-left"
                      >
                        {item.name}
                      </button>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {sales.mentions} sale bill{sales.mentions === 1 ? '' : 's'}
                        {sales.lastSoldAt && (
                          <>
                            <span className="text-slate-300 mx-1.5">·</span>
                            <span>Last {formatShortDate(sales.lastSoldAt)}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatINR(sales.estimatedRevenue)}
                      </p>
                      <p className="text-[11px] text-slate-400">Est. bill share</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Category Value Distribution */}
          <div className="p-5 space-y-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Retail Value by Category
            </h3>
            {categoryBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">No categories yet.</p>
            ) : (
              <div className="space-y-3">
                {categoryBreakdown.map((cat) => {
                  const pct =
                    overview.totalValue > 0
                      ? Math.round((cat.value / overview.totalValue) * 100)
                      : 0;
                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {cat.category}{' '}
                          <span className="text-slate-400 font-normal">
                            ({cat.skus} SKU{cat.skus === 1 ? '' : 's'} · {cat.units} units)
                          </span>
                        </span>
                        <span className="font-mono font-medium text-slate-900 tabular-nums">
                          {formatINR(cat.value)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-teal-600"
                          style={{ width: `${Math.max(pct, cat.value > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Auditable Stock Movement History */}
        <section
          aria-label="Stock Movement History"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-teal-600 shrink-0" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Stock Movement History
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Every restock, count adjustment, damage write-off, and opening balance is logged here.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'restock', label: 'Restock' },
                  { id: 'adjustment', label: 'Adjustments' },
                  { id: 'damage', label: 'Damage' },
                  { id: 'opening', label: 'Opening' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMovementFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    movementFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredMovements.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No stock movements recorded"
              description="Stock changes made via restock, quick shelf adjust, or new product creation appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
              {filteredMovements.map((mov) => {
                const isPositive = mov.quantityDelta > 0;
                const matchedItem = inventory.find((i) => i.id === mov.itemId);
                return (
                  <div
                    key={mov.id}
                    className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 shrink-0">
                        {isPositive ? (
                          <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <ArrowDownRight className="h-4 w-4 text-amber-600" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {matchedItem ? (
                            <button
                              type="button"
                              onClick={() => openProductDetail(matchedItem, 'overview')}
                              className="text-sm font-medium text-slate-900 hover:text-teal-700 text-left"
                            >
                              {mov.itemName}
                            </button>
                          ) : (
                            <span className="text-sm font-medium text-slate-900">
                              {mov.itemName}
                            </span>
                          )}
                          <span className="font-mono text-xs text-slate-400">
                            {mov.sku}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-xs font-medium text-slate-600">
                            {formatMovementTypeLabel(mov.type)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{mov.reason}</p>
                        <p className="text-xs text-slate-400 mt-1 tabular-nums">
                          {formatShortTime(mov.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          isPositive ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {isPositive ? `+${mov.quantityDelta}` : mov.quantityDelta} {mov.unit}
                      </p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                        {mov.previousQty} → {mov.newQty}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Add New Product Modal */}
      <ModalDialog
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Add New Inventory Product"
        titleIcon={<Package className="h-4 w-4 text-teal-600" />}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddProduct} className="p-6 space-y-4">
          {addFormError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {addFormError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Product Name
              </label>
              <input
                required
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Fortune Soyabean Oil 1L"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Category
              </label>
              <input
                type="text"
                list="inventory-categories-list"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
              <datalist id="inventory-categories-list">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                SKU Code (Optional)
              </label>
              <input
                type="text"
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Selling Price (₹)
              </label>
              <input
                required
                type="number"
                min="1"
                step="any"
                value={newUnitPrice}
                onChange={(e) => setNewUnitPrice(e.target.value)}
                placeholder="160"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Low Stock Alert At
              </label>
              <input
                type="number"
                min="0"
                value={newLowThreshold}
                onChange={(e) => setNewLowThreshold(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Opening Stock Qty
              </label>
              <input
                required
                type="number"
                min="0"
                value={newStockQty}
                onChange={(e) => setNewStockQty(e.target.value)}
                placeholder="10"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Unit Label
              </label>
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="pack, bag, bottle, kg"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {savingNew && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Product</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Product Detail Modal (Overview, Sales History, Audited Stock Adjust, Edit Product) */}
      <ModalDialog
        open={Boolean(detailItem)}
        onClose={() => setDetailItemId(null)}
        title={detailItem ? detailItem.name : 'Product Detail'}
        titleIcon={<Package className="h-4 w-4 text-teal-600" />}
        maxWidthClass="max-w-3xl"
      >
        {detailItem && (
          <div>
            {/* Sub-header metadata & inner tab switcher */}
            <div className="px-4 sm:px-6 py-3 bg-[#F8F8F6] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-mono font-medium text-slate-800">{detailItem.sku}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>{detailItem.category}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>Updated {formatDateTime(detailItem.updatedAt)}</span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
                {(
                  [
                    { id: 'overview', label: 'Overview & History' },
                    { id: 'adjust', label: 'Adjust Stock' },
                    { id: 'edit', label: 'Edit Product' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setDetailTab(t.id);
                      setAdjustError(null);
                      setEditError(null);
                    }}
                    className={`vd-pressable px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      detailTab === t.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {detailTab === 'overview' && (
              <div className="p-6 space-y-6">
                {/* Product KPI grid */}
                <div className="border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                  <div className="p-4">
                    <p className="text-xs text-slate-500">On-Hand Stock</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {detailItem.stockQty} {detailItem.unit}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Reorder Threshold</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {detailItem.lowStockThreshold} {detailItem.unit}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Selling Price</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {formatINR(detailItem.unitPrice)}
                      <span className="text-xs font-sans text-slate-400">/{detailItem.unit}</span>
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500">Retail Value</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {formatINR(detailItem.unitPrice * detailItem.stockQty)}
                    </p>
                  </div>
                </div>

                {/* Reorder Estimate Notice if low/out */}
                {getStockStatus(detailItem) !== 'healthy' ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {detailItem.stockQty === 0
                            ? 'Out of stock — restock needed'
                            : `Low stock alert (${detailItem.stockQty} left vs minimum ${detailItem.lowStockThreshold})`}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Suggested reorder estimate: +{getSuggestedRestockQty(detailItem)} {detailItem.unit} (to reach 2× threshold; rule-based estimate).
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailTab('adjust')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Record Restock</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>
                        Stock is healthy ({detailItem.stockQty} {detailItem.unit} on hand, above threshold of {detailItem.lowStockThreshold}).
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailTab('adjust')}
                      className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                    >
                      Adjust Stock →
                    </button>
                  </div>
                )}

                {/* Sales History & Movements 2-col inside detail */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F8F6] border-b border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <ReceiptText className="h-3.5 w-3.5 text-teal-600" />
                        <h4 className="text-xs font-semibold text-slate-900">
                          Matched Sales History
                        </h4>
                      </div>
                      <span className="text-[11px] text-slate-400">From bill descriptions</span>
                    </div>
                    {!detailSales || detailSales.matchedTransactions.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">
                        No non-reversed sale bills currently mention "{detailItem.name}" keywords.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                        {detailSales.matchedTransactions.map((tx) => (
                          <button
                            key={tx.id}
                            type="button"
                            onClick={() => {
                              if (onSelectTransaction) {
                                setDetailItemId(null);
                                onSelectTransaction(tx);
                              }
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-900 truncate">
                                {tx.customerName} · {tx.receiptNumber}
                              </p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">
                                {tx.description}
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                {formatShortTime(tx.createdAt)}
                              </p>
                            </div>
                            <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                              {formatINR(tx.totalAmount)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F8F6] border-b border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <History className="h-3.5 w-3.5 text-teal-600" />
                        <h4 className="text-xs font-semibold text-slate-900">
                          Product Stock Movements
                        </h4>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {detailMovements.length} entries
                      </span>
                    </div>
                    {detailMovements.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">
                        No stock movement records for this SKU yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                        {detailMovements.map((mov) => (
                          <div
                            key={mov.id}
                            className="px-4 py-2.5 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-900">
                                {formatMovementTypeLabel(mov.type)}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">{mov.reason}</p>
                              <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                {formatShortTime(mov.createdAt)}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p
                                className={`font-mono text-xs font-semibold tabular-nums ${
                                  mov.quantityDelta > 0
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {mov.quantityDelta > 0
                                  ? `+${mov.quantityDelta}`
                                  : mov.quantityDelta}{' '}
                                {mov.unit}
                              </p>
                              <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                                {mov.previousQty} → {mov.newQty}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'adjust' && (
              <form onSubmit={handleSubmitStockAdjustment} className="p-6 space-y-5">
                {adjustError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {adjustError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-2">
                    Adjustment Type
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'restock', label: 'Restock (+)', desc: 'New delivery arrived' },
                        { id: 'set', label: 'Shelf Count (=)', desc: 'Set exact physical count' },
                        { id: 'damage', label: 'Damage / Loss (-)', desc: 'Spoiled or broken units' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAdjustMode(opt.id);
                          setAdjustError(null);
                          if (opt.id === 'set') {
                            setAdjustQtyInput(String(detailItem.stockQty));
                          } else {
                            setAdjustQtyInput('5');
                          }
                        }}
                        className={`vd-pressable p-3 rounded-xl border text-left transition-colors ${
                          adjustMode === opt.id
                            ? 'border-teal-600 bg-teal-50/50 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.label}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {adjustMode === 'set'
                        ? `Exact New Count (${detailItem.unit})`
                        : `Quantity (${detailItem.unit})`}
                    </label>
                    <input
                      required
                      type="number"
                      min={adjustMode === 'set' ? 0 : 1}
                      step={1}
                      value={adjustQtyInput}
                      onChange={(e) => setAdjustQtyInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Audit Reason (Required for clarity)
                    </label>
                    <input
                      type="text"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder={
                        adjustMode === 'restock'
                          ? 'e.g. Wholesale supplier invoice #412'
                          : adjustMode === 'damage'
                            ? 'e.g. Torn bag write-off'
                            : 'e.g. Evening shelf count audit'
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8F8F6] px-4 py-3 flex items-center justify-between text-xs">
                  <span className="text-slate-600">Resulting Stock Balance</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      computedAdjustPreview.nextQty < 0
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {detailItem.stockQty} {detailItem.unit} →{' '}
                    {computedAdjustPreview.nextQty} {detailItem.unit}{' '}
                    {computedAdjustPreview.delta !== 0 && (
                      <span className="text-slate-500">
                        ({computedAdjustPreview.delta > 0 ? `+${computedAdjustPreview.delta}` : computedAdjustPreview.delta})
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDetailTab('overview')}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={savingAdjust || !computedAdjustPreview.valid}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    {savingAdjust && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Save Stock Adjustment</span>
                  </button>
                </div>
              </form>
            )}

            {detailTab === 'edit' && (
              <form onSubmit={handleSubmitEditProduct} className="p-6 space-y-4">
                {editError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {editError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Product Name
                    </label>
                    <input
                      required
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      SKU Code
                    </label>
                    <input
                      required
                      type="text"
                      value={editSku}
                      onChange={(e) => setEditSku(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Category
                    </label>
                    <input
                      required
                      type="text"
                      list="inventory-categories-list"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Selling Price (₹)
                    </label>
                    <input
                      required
                      type="number"
                      min="1"
                      step="any"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Unit Label
                    </label>
                    <input
                      required
                      type="text"
                      value={editUnit}
                      onChange={(e) => setEditUnit(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Low Stock Alert Threshold
                    </label>
                    <input
                      required
                      type="number"
                      min="0"
                      step="1"
                      value={editThreshold}
                      onChange={(e) => setEditThreshold(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setDetailTab('overview')}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    {savingEdit ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Edit3 className="h-3.5 w-3.5" />
                    )}
                    <span>Save Product Changes</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
