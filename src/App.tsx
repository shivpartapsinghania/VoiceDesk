import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { ActivityCenterView } from './components/ActivityCenterView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { BusinessInsightsView } from './components/BusinessInsightsView.tsx';
import { CommandCenterView } from './components/CommandCenterView.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { CustomerLedgerView } from './components/CustomerLedgerView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { ModulePlaceholderView } from './components/ModulePlaceholderView.tsx';
import { RetailOperationsView } from './components/RetailOperationsView.tsx';
import { GrowthSuiteView } from './components/GrowthSuiteView.tsx';
import { FinanceStudioView } from './components/FinanceStudioView.tsx';
import { BusinessCopilotView } from './components/BusinessCopilotView.tsx';
import { NetworkContinuityView } from './components/NetworkContinuityView.tsx';
import { ReportsStudioView } from './components/ReportsStudioView.tsx';
import { RetailToolkitView } from './components/RetailToolkitView.tsx';
import { ControlCenterView } from './components/ControlCenterView.tsx';
import { BusinessSuiteView } from './components/BusinessSuiteView.tsx';
import { ReceiptModal } from './components/ReceiptModal.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { Sidebar, type NavTab } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { TransactionsTable } from './components/TransactionsTable.tsx';
import { type WorkbenchPhase } from './components/TransactionWorkbench.tsx';
import { ToastBanner, type ToastMessage } from './components/ui/LayoutPrimitives.tsx';
import { VoiceDeskLogo } from './components/VoiceDeskLogo.tsx';
import { VoiceStudioView } from './components/VoiceStudioView.tsx';
import { apiFetch, setActiveBusinessId } from './lib/api.ts';
import { auth } from './lib/firebase.ts';
import { formatINR } from './lib/format.ts';
import type {
  ActivityEvent,
  AdjustInventoryInput,
  AdjustInventoryResult,
  AmbiguousCustomerCandidate,
  BusinessRole,
  BusinessSummary,
  ConversationTurn,
  CreateExpenseInput,
  CreateExpenseResult,
  CreateTransactionInput,
  CreateTransactionResult,
  Customer,
  DashboardMetrics,
  ExpenseRecord,
  InventoryItem,
  ParsedCommandPreview,
  ProcessingStageState,
  ProductMatchCandidate,
  ReverseTransactionResult,
  ShopProfile,
  StockMovement,
  Transaction,
  VoiceDeskStateResponse,
  VoiceLocale,
} from './types/voicedesk.ts';

function createInitialProcessingStages(): ProcessingStageState[] {
  return [
    { id: 'reading', label: 'Reading your command', status: 'pending' },
    { id: 'intent', label: 'Understanding intent', status: 'pending' },
    { id: 'matching', label: 'Identifying customer/product', status: 'pending' },
    { id: 'validating', label: 'Validating details', status: 'pending' },
    { id: 'preview', label: 'Preparing preview', status: 'pending' },
  ];
}

const VALID_TABS: NavTab[] = [
  'overview',
  'voice-studio',
  'transactions',
  'khata',
  'inventory',
  'insights',
  'operations',
  'growth',
  'finance',
  'copilot',
  'network',
  'reports',
  'toolkit',
  'control',
  'suite',
  'activity',
  'settings',
];

function parseHashRoute(): { tab: NavTab | null; unknownRoute: string | null } {
  if (typeof window === 'undefined') return { tab: null, unknownRoute: null };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw || raw.includes('=')) return { tab: null, unknownRoute: null };
  const segment = raw.split('?')[0]?.trim().toLowerCase() ?? '';
  if (!segment) return { tab: null, unknownRoute: null };
  if (VALID_TABS.includes(segment as NavTab)) {
    return { tab: segment as NavTab, unknownRoute: null };
  }
  return { tab: null, unknownRoute: segment };
}

function getInitialSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem('vd_sidebar_collapsed');
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return window.innerWidth >= 768 && window.innerWidth < 1024;
}

export default function App() {
  const initialRoute = useMemo(() => parseHashRoute(), []);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab ?? 'overview');
  const [unknownRoute, setUnknownRoute] = useState<string | null>(initialRoute.unknownRoute);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(getInitialSidebarCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [activeBusinessId, setActiveBusinessIdState] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<BusinessRole | null>(null);
  const [businesses, setBusinesses] = useState<BusinessSummary[]>([]);

  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [isDemoDataset, setIsDemoDataset] = useState(true);
  const [liveTransactionCount, setLiveTransactionCount] = useState(0);
  const [loadingState, setLoadingState] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [commandText, setCommandText] = useState('');
  const [workbenchPhase, setWorkbenchPhase] = useState<WorkbenchPhase>('idle');
  const [preview, setPreview] = useState<ParsedCommandPreview | null>(null);
  const [processingStages, setProcessingStages] = useState<ProcessingStageState[]>([]);
  const [conversationTurns, setConversationTurns] = useState<ConversationTurn[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isReversing, setIsReversing] = useState(false);
  const [receiptResult, setReceiptResult] = useState<CreateTransactionResult | null>(null);
  const [inventoryReceipt, setInventoryReceipt] = useState<AdjustInventoryResult | null>(null);
  const [expenseReceipt, setExpenseReceipt] = useState<CreateExpenseResult | null>(null);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [txCustomerFilterId, setTxCustomerFilterId] = useState<string | null>(null);
  const [modalTransaction, setModalTransaction] = useState<Transaction | null>(null);

  const commandInputRef = useRef<HTMLTextAreaElement | null>(null);
  const stateRequestRef = useRef(0);

  const showToast = useCallback((next: Omit<ToastMessage, 'id'>) => {
    const id = String(Date.now());
    setToast({ ...next, id });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3500);
  }, []);

  const applyFullState = useCallback((data: VoiceDeskStateResponse) => {
    if (data.businessId) {
      setActiveBusinessId(data.businessId);
      setActiveBusinessIdState(data.businessId);
    }
    setUserRole(data.userRole ?? null);
    setBusinesses(data.businesses ?? []);
    setShop(data.shop);
    setMetrics(data.metrics);
    setCustomers(data.customers);
    setTransactions(data.transactions);
    setInventory(data.inventory ?? []);
    setStockMovements(data.stockMovements ?? []);
    setExpenses(data.expenses ?? []);
    setActivities(data.activities ?? []);
    setIsDemoDataset(data.isDemoDataset ?? true);
    setLiveTransactionCount(data.liveTransactionCount ?? 0);
  }, []);

  const resetClientWorkspace = useCallback(() => {
    setActiveBusinessId(null);
    setActiveBusinessIdState(null);
    setUserRole(null);
    setBusinesses([]);
    setShop(null);
    setMetrics(null);
    setCustomers([]);
    setTransactions([]);
    setInventory([]);
    setStockMovements([]);
    setExpenses([]);
    setActivities([]);
    setPreview(null);
    setProcessingStages([]);
    setConversationTurns([]);
    setReceiptResult(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);
    setModalTransaction(null);
    setSelectedCustomerId(null);
    setTxCustomerFilterId(null);
    setWorkbenchPhase('idle');
    setCommandText('');
    setLoadError(null);
  }, []);

  const fetchState = useCallback(async () => {
    const requestId = ++stateRequestRef.current;
    if (!auth.currentUser) {
      setLoadingState(false);
      return;
    }
    setLoadingState(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/state');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Unable to load store ledger.');
      }
      const data = (await res.json()) as VoiceDeskStateResponse;
      // Ignore responses from an older user/business request that finished late.
      if (requestId === stateRequestRef.current) applyFullState(data);
    } catch (err) {
      if (requestId === stateRequestRef.current) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to connect to VoiceDesk server.'
        );
      }
    } finally {
      if (requestId === stateRequestRef.current) setLoadingState(false);
    }
  }, [applyFullState]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void fetchState();
      } else {
        resetClientWorkspace();
        setLoadingState(false);
      }
    });
    return () => unsubscribe();
  }, [fetchState, resetClientWorkspace]);

  const handleSwitchBusiness = async (businessId: string) => {
    setActiveBusinessId(businessId);
    setActiveBusinessIdState(businessId);
    setPreview(null);
    setProcessingStages([]);
    setConversationTurns([]);
    setReceiptResult(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);
    setSelectedCustomerId(null);
    setTxCustomerFilterId(null);
    setWorkbenchPhase('idle');
    await fetchState();
  };

  const handleCreateBusiness = async (input: { name: string; city?: string }) => {
    const res = await apiFetch('/api/businesses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
    if (!res.ok || !data.shop) {
      showToast({
        tone: 'error',
        title: 'Could not create store',
        detail: data.error || 'Please check the store name and retry.',
      });
      return;
    }
    setPreview(null);
    setProcessingStages([]);
    setConversationTurns([]);
    setReceiptResult(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);
    setSelectedCustomerId(null);
    setTxCustomerFilterId(null);
    setWorkbenchPhase('idle');
    applyFullState(data);
    showToast({
      tone: 'success',
      title: `Switched to ${data.shop.name}`,
      detail: 'Clean live store ledger ready.',
    });
  };

  const handleClearDemoData = async () => {
    const res = await apiFetch('/api/businesses/clear-demo', {
      method: 'POST',
    });
    const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
    if (!res.ok || !data.shop) {
      showToast({
        tone: 'error',
        title: 'Unable to clear demo data',
        detail: data.error || 'Permission denied or request failed.',
      });
      return;
    }
    applyFullState(data);
    showToast({
      tone: 'success',
      title: 'Demo records cleared',
      detail: 'Your store ledger now contains only live records.',
    });
  };

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('vd_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const navigateToTab = useCallback((tab: NavTab) => {
    if (tab !== 'transactions') {
      setTxCustomerFilterId(null);
    }
    setUnknownRoute(null);
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const nextHash = `#${tab}`;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && !window.location.hash) {
      window.history.replaceState(null, '', '#overview');
    }
    const handleHashChange = () => {
      const parsed = parseHashRoute();
      if (parsed.unknownRoute) {
        setUnknownRoute(parsed.unknownRoute);
        window.scrollTo({ top: 0, behavior: 'auto' });
      } else if (parsed.tab) {
        if (parsed.tab !== 'transactions') {
          setTxCustomerFilterId(null);
        }
        setUnknownRoute(null);
        setActiveTab(parsed.tab);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleQuickChangeVoiceLang = async (lang: VoiceLocale) => {
    const res = await apiFetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceLang: lang }),
    });
    const data = (await res.json()) as VoiceDeskStateResponse & { error?: string };
    if (!res.ok || !data.shop) {
      showToast({
        tone: 'error',
        title: 'Could not update language',
        detail: data.error || 'Please try again.',
      });
      return;
    }
    applyFullState(data);
    showToast({
      tone: 'success',
      title:
        lang === 'hi-IN'
          ? 'Voice dictation set to Hindi'
          : 'Voice dictation set to Hinglish / EN',
    });
  };

  const handleSignOut = async () => {
    await signOut(auth);
    resetClientWorkspace();
  };

  // Global keyboard shortcuts: Cmd/Ctrl+K for Command Palette, Cmd/Ctrl+\ for sidebar collapse
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebarCollapse();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebarCollapse]);

  const handleParseCommand = async (
    text: string,
    options?: { forceFresh?: boolean }
  ): Promise<ParsedCommandPreview | null> => {
    const activePreviousPreview =
      !options?.forceFresh &&
      workbenchPhase === 'preview' &&
      preview &&
      (preview.intentType === 'sale' ||
        preview.intentType === 'settlement' ||
        preview.intentType === 'stock_in' ||
        preview.intentType === 'stock_adjustment' ||
        preview.intentType === 'expense')
        ? preview
        : null;

    setWorkbenchPhase('parsing');
    setProcessingStages(createInitialProcessingStages());
    setParseError(null);
    setSaveError(null);
    setReceiptResult(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);

    try {
      const res = await apiFetch('/api/commands/parse-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: text,
          previousPreview: activePreviousPreview,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      let nextPreview: ParsedCommandPreview | null = null;

      if (res.ok && contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const rawEvent = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            boundary = buffer.indexOf('\n\n');

            const lines = rawEvent.split('\n');
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length === 0) continue;
            const payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;

            if (eventName === 'stage') {
              const stageId = payload.stage as ProcessingStageState['id'];
              const stageStatus = payload.status as ProcessingStageState['status'];
              const stageDetail =
                typeof payload.detail === 'string' ? payload.detail : undefined;
              setProcessingStages((curr) =>
                curr.map((s) =>
                  s.id === stageId
                    ? { ...s, status: stageStatus, detail: stageDetail ?? s.detail }
                    : s
                )
              );
            } else if (eventName === 'result') {
              nextPreview = (payload.preview as ParsedCommandPreview) ?? null;
            } else if (eventName === 'error') {
              throw new Error(
                typeof payload.error === 'string'
                  ? payload.error
                  : 'Could not extract structured retail details.'
              );
            }
          }
        }
      } else {
        const data = (await res.json()) as {
          preview?: ParsedCommandPreview;
          error?: string;
        };
        if (!res.ok || !data.preview) {
          throw new Error(data.error || 'Could not extract transaction details.');
        }
        nextPreview = data.preview;
      }

      if (!nextPreview) {
        throw new Error('Could not extract structured retail details from this command.');
      }

      setProcessingStages((curr) =>
        curr.map((s) => (s.status === 'done' ? s : { ...s, status: 'done' }))
      );

      const nowIso = new Date().toISOString();
      const userTurn: ConversationTurn = {
        id: `turn_u_${Date.now()}`,
        role: 'user',
        text: text.trim(),
        timestamp: nowIso,
      };
      const aiTurn: ConversationTurn = {
        id: `turn_a_${Date.now() + 1}`,
        role: 'voicedesk',
        text:
          nextPreview.assistantReply ||
          nextPreview.clarificationPrompt ||
          nextPreview.confidenceNote,
        timestamp: nowIso,
      };

      setConversationTurns((prev) =>
        nextPreview!.isFollowUpUpdate && activePreviousPreview
          ? [...prev, userTurn, aiTurn].slice(-8)
          : [userTurn, aiTurn]
      );

      setPreview(nextPreview);
      setWorkbenchPhase('preview');
      return nextPreview;
    } catch (err) {
      setProcessingStages((curr) =>
        curr.map((s) => (s.status === 'active' ? { ...s, status: 'error' } : s))
      );
      setParseError(
        err instanceof Error ? err.message : 'Failed to parse retail command.'
      );
      setWorkbenchPhase('error');
      return null;
    }
  };

  const handleResolveAmbiguousCustomer = (candidate: AmbiguousCustomerCandidate) => {
    setPreview((curr) => {
      if (!curr) return curr;
      const remainingMissing = curr.missingFields.filter(
        (f) => !f.toLowerCase().includes('customer')
      );
      const stillNeedsClarification =
        Boolean(curr.contradictionDetected) ||
        remainingMissing.length > 0 ||
        curr.uncertaintyFlags.length > 0 ||
        Boolean(
          curr.structured?.products.some((p) => p.matchStatus === 'ambiguous')
        );

      const remainingCustErrors = curr.structured
        ? curr.structured.validationErrors.filter(
            (e) =>
              e.code !== 'AMBIGUOUS_CUSTOMER' &&
              e.code !== 'CUSTOMER_AMBIGUOUS' &&
              e.code !== 'CUSTOMER_NOT_FOUND'
          )
        : [];
      const nextStillNeedsClarification =
        stillNeedsClarification ||
        remainingCustErrors.some((e) => e.severity === 'error');

      const nextStructured = curr.structured
        ? {
            ...curr.structured,
            customer: {
              ...curr.structured.customer,
              name: candidate.name,
              matchedCustomerId: candidate.id,
              matchStatus: 'matched' as const,
              existingUdhaar: candidate.outstandingUdhaar,
              phone: candidate.phone,
              candidates: undefined,
            },
            validationErrors: remainingCustErrors,
            clarificationRequired: nextStillNeedsClarification,
          }
        : undefined;

      const updated: ParsedCommandPreview = {
        ...curr,
        customerName: candidate.name,
        matchedCustomerId: candidate.id,
        existingUdhaar: candidate.outstandingUdhaar,
        customerPhone: candidate.phone,
        ambiguousCustomers: undefined,
        missingFields: remainingMissing,
        needsClarification: stillNeedsClarification,
        confidenceLevel: stillNeedsClarification ? 'medium' : 'high',
        clarificationPrompt:
          remainingMissing.length > 0
            ? `Please specify ${remainingMissing.join(' and ')} before approving.`
            : '',
        assistantReply:
          curr.intentType === 'sale' && curr.totalAmount > 0
            ? `Selected ${candidate.name} — Sale ₹${curr.totalAmount}, received ₹${curr.paidAmount}, credit ₹${curr.udhaarAmount}. Should I save this?`
            : `Selected ${candidate.name} (Pending udhaar: ${formatINR(
                candidate.outstandingUdhaar
              )}). Review details below before saving.`,
        structured: nextStructured,
      };
      return updated;
    });
  };

  const handleResolveAmbiguousProduct = (candidate: ProductMatchCandidate) => {
    setPreview((curr) => {
      if (!curr || !curr.structured) return curr;
      const firstProd = curr.structured.products[0];
      const qty =
        curr.structured.inventoryAction?.quantity ?? firstProd?.quantity ?? null;
      const adjType =
        curr.structured.inventoryAction?.adjustmentType ??
        (curr.intentType === 'stock_adjustment' ? 'reduction' : 'addition');
      const signedDelta =
        qty && Number.isInteger(qty) ? (adjType === 'addition' ? qty : -qty) : 0;
      const resultingStock =
        qty !== null ? candidate.stockQty + signedDelta : candidate.stockQty;
      const insufficientStock =
        adjType === 'reduction' && qty !== null && resultingStock < 0;

      const remainingErrors = curr.structured.validationErrors.filter(
        (e) =>
          e.code !== 'AMBIGUOUS_PRODUCT' &&
          e.code !== 'PRODUCT_AMBIGUOUS' &&
          e.code !== 'PRODUCT_NOT_FOUND'
      );
      if (insufficientStock) {
        remainingErrors.push({
          code: 'INSUFFICIENT_STOCK',
          field: 'quantity',
          message: `Cannot reduce by ${qty} — ${candidate.name} only has ${candidate.stockQty} ${candidate.unit} in stock.`,
          severity: 'error',
        });
      }

      const remainingMissing = curr.missingFields.filter(
        (f) => !f.toLowerCase().includes('product')
      );
      const stillNeedsClarification =
        remainingErrors.some((e) => e.severity === 'error') ||
        remainingMissing.length > 0;

      return {
        ...curr,
        needsClarification: stillNeedsClarification,
        missingFields: remainingMissing,
        clarificationPrompt: insufficientStock
          ? `Only ${candidate.stockQty} ${candidate.unit} of ${candidate.name} are in stock.`
          : '',
        assistantReply: `Selected ${candidate.name} (${candidate.sku}, current stock ${candidate.stockQty} ${candidate.unit}). Confirm before updating stock.`,
        structured: {
          ...curr.structured,
          products: [
            {
              name: candidate.name,
              matchedProductId: candidate.id,
              matchStatus: 'matched',
              quantity: qty,
              unit: candidate.unit,
              catalogUnit: candidate.unit,
              unitPrice: candidate.unitPrice,
              currentStock: candidate.stockQty,
            },
            ...curr.structured.products.slice(1),
          ],
          inventoryAction: curr.structured.inventoryAction
            ? {
                ...curr.structured.inventoryAction,
                productName: candidate.name,
                matchedProductId: candidate.id,
                unit: candidate.unit,
                currentStock: candidate.stockQty,
                resultingStock,
              }
            : undefined,
          validationErrors: remainingErrors,
          clarificationRequired: stillNeedsClarification,
        },
      };
    });
  };

  const handleOpenManualEntry = (
    prefillCustomer?: Customer,
    mode: 'sale' | 'settlement' = 'sale'
  ) => {
    setParseError(null);
    setSaveError(null);
    setReceiptResult(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);
    const isSettlement = mode === 'settlement' && prefillCustomer;
    setPreview({
      intentType: isSettlement ? 'settlement' : 'sale',
      customerName: prefillCustomer?.name ?? '',
      matchedCustomerId: prefillCustomer?.id ?? null,
      existingUdhaar: prefillCustomer?.outstandingUdhaar ?? 0,
      customerPhone: prefillCustomer?.phone ?? '',
      description: isSettlement ? 'Khata Udhaar Settlement' : '',
      totalAmount: isSettlement ? prefillCustomer.outstandingUdhaar : 0,
      paidAmount: isSettlement ? prefillCustomer.outstandingUdhaar : 0,
      udhaarAmount: 0,
      paymentMode: 'cash',
      languageDetected: 'Manual',
      confidenceNote: isSettlement
        ? `Collect udhaar payment from ${prefillCustomer.name} (Pending: ${formatINR(
            prefillCustomer.outstandingUdhaar
          )}).`
        : prefillCustomer
          ? `New sale for ${prefillCustomer.name} (Current Udhaar: ${formatINR(
              prefillCustomer.outstandingUdhaar
            )}).`
          : mode === 'settlement'
            ? 'Select a customer with pending udhaar and enter the collected amount.'
            : 'Enter customer name, bill amount, and payment details below.',
      uncertaintyFlags: [],
      missingFields: [],
      clarificationPrompt: '',
      needsClarification: false,
      rawCommand: '',
    });
    setWorkbenchPhase('preview');
    if (unknownRoute || activeTab !== 'voice-studio') {
      navigateToTab('voice-studio');
    }
    window.setTimeout(() => {
      document
        .getElementById('voicedesk-command-input')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const handleApproveAndSave = async (payload: CreateTransactionInput) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const res = await apiFetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as CreateTransactionResult & { error?: string };
      if (!res.ok || !data.transaction) {
        throw new Error(data.error || 'Unable to save transaction.');
      }
      setMetrics(data.metrics);
      setCustomers(data.customers);
      setTransactions(data.transactions);
      setActivities(data.activities);
      setIsDemoDataset(data.isDemoDataset ?? false);
      setLiveTransactionCount(data.liveTransactionCount ?? 1);
      setReceiptResult(data);
      setWorkbenchPhase('receipt');
      setCommandText('');
      setConversationTurns([]);
      showToast({
        tone: 'success',
        title: data.duplicatePrevented
          ? `${data.transaction.receiptNumber} already recorded`
          : `${data.transaction.receiptNumber} saved`,
        detail: `${data.customer.name} · Balance due ${formatINR(data.customer.outstandingUdhaar)}`,
      });
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save transaction to ledger.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReverseTransaction = async (txId: string, reason?: string) => {
    setIsReversing(true);
    setSaveError(null);
    try {
      const res = await apiFetch(`/api/transactions/${encodeURIComponent(txId)}/reverse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = (await res.json()) as ReverseTransactionResult & { error?: string };
      if (!res.ok || !data.reversalTransaction) {
        throw new Error(data.error || 'Unable to reverse transaction.');
      }
      setMetrics(data.metrics);
      setCustomers(data.customers);
      setTransactions(data.transactions);
      setActivities(data.activities);
      setIsDemoDataset(data.isDemoDataset ?? false);
      setLiveTransactionCount(data.liveTransactionCount ?? 0);

      setReceiptResult((curr) =>
        curr && curr.transaction.id === txId
          ? {
              ...curr,
              transaction: data.originalTransaction,
              customer: data.customer,
              metrics: data.metrics,
              customers: data.customers,
              transactions: data.transactions,
              activities: data.activities,
            }
          : curr
      );

      setModalTransaction((curr) =>
        curr && curr.id === txId ? data.originalTransaction : curr
      );

      showToast({
        tone: 'info',
        title: `${data.reversalTransaction.receiptNumber} posted`,
        detail: `Reversed ${data.originalTransaction.receiptNumber} · ${data.customer.name} due ${formatINR(data.customer.outstandingUdhaar)}`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reverse transaction entry.';
      setSaveError(message);
      showToast({
        tone: 'error',
        title: 'Reversal blocked',
        detail: message,
      });
    } finally {
      setIsReversing(false);
    }
  };

  const handleConfirmInventoryAdjustment = async (input: AdjustInventoryInput) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const res = await apiFetch(
        `/api/inventory/${encodeURIComponent(input.productId)}/adjust`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }
      );
      const data = (await res.json()) as AdjustInventoryResult & { error?: string };
      if (!res.ok || !data.item || !data.state) {
        throw new Error(data.error || 'Unable to update inventory stock.');
      }
      applyFullState(data.state);
      setInventoryReceipt(data);
      setWorkbenchPhase('receipt');
      setCommandText('');
      setConversationTurns([]);
      showToast({
        tone: 'success',
        title: data.duplicatePrevented
          ? `${data.item.name} stock already updated`
          : `${data.item.name} stock updated`,
        detail: `${data.movement.previousQty} → ${data.movement.newQty} ${data.item.unit}`,
      });
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to adjust inventory stock.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmExpense = async (input: CreateExpenseInput) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const res = await apiFetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as CreateExpenseResult & { error?: string };
      if (!res.ok || !data.expense || !data.state) {
        throw new Error(data.error || 'Unable to save expense record.');
      }
      applyFullState(data.state);
      setExpenseReceipt(data);
      setWorkbenchPhase('receipt');
      setCommandText('');
      setConversationTurns([]);
      showToast({
        tone: 'success',
        title: data.duplicatePrevented
          ? 'Expense already logged'
          : `${data.expense.category} expense logged`,
        detail: formatINR(data.expense.amount),
      });
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save expense record.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    setPreview(null);
    setProcessingStages([]);
    setConversationTurns([]);
    setParseError(null);
    setSaveError(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);
    setWorkbenchPhase('idle');
  };

  const handleRecordAnother = () => {
    setPreview(null);
    setProcessingStages([]);
    setConversationTurns([]);
    setReceiptResult(null);
    setInventoryReceipt(null);
    setExpenseReceipt(null);
    setParseError(null);
    setSaveError(null);
    setWorkbenchPhase('idle');
    window.setTimeout(() => {
      commandInputRef.current?.focus();
    }, 50);
  };

  const focusVoiceStudio = () => {
    if (unknownRoute || activeTab !== 'voice-studio') {
      navigateToTab('voice-studio');
    }
    window.setTimeout(() => {
      commandInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      commandInputRef.current?.focus();
    }, 80);
  };

  const modalCustomer = useMemo(() => {
    if (!modalTransaction) return null;
    return customers.find((c) => c.id === modalTransaction.customerId) ?? null;
  }, [modalTransaction, customers]);

  const pageTitleMap: Record<NavTab, string> = {
    suite: 'Business Productivity Suite',
    overview: 'Command Center',
    'voice-studio': 'Voice AI Studio',
    transactions: 'Transactions',
    khata: 'Customers & Khata',
    inventory: 'Inventory',
    insights: 'Business Insights',
    operations: 'Retail Operations',
    growth: 'Growth & Intelligence',
    finance: 'Finance & Business Vault',
    copilot: 'Business Copilot',
    network: 'Network & Continuity Studio',
    reports: 'Reports & Export Studio',
    toolkit: 'Retail Toolkit & Continuity',
    control: 'Business Control Center',
    activity: 'Activity Center',
    settings: 'Settings',
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F8F6] flex flex-col items-center justify-center p-6 gap-5">
        <VoiceDeskLogo size="lg" showTagline />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthGate />;
  }

  return (
    <ErrorBoundary>
    <div className="min-h-screen flex bg-[#F8F8F6] text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={navigateToTab}
        shop={shop}
        businesses={businesses}
        activeBusinessId={activeBusinessId}
        onSwitchBusiness={(bizId) => void handleSwitchBusiness(bizId)}
        onCreateBusiness={handleCreateBusiness}
        udhaarCustomerCount={metrics?.customersWithUdhaarCount ?? 0}
        lowStockCount={metrics?.lowStockCount ?? 0}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileMenuOpen}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          pageTitle={unknownRoute ? 'Workspace Route' : pageTitleMap[activeTab]}
          businessId={activeBusinessId}
          shop={shop}
          userEmail={firebaseUser.email}
          userRole={userRole}
          isDemoDataset={isDemoDataset}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebarCollapse}
          onChangeVoiceLang={handleQuickChangeVoiceLang}
          onClearDemoData={() => void handleClearDemoData()}
          onSignOut={() => void handleSignOut()}
          customers={customers}
          inventory={inventory}
          activities={activities}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onNavigateTab={navigateToTab}
          onSelectCustomer={(customerId) => {
            setSelectedCustomerId(customerId);
            navigateToTab('khata');
          }}
          onTriggerVoiceShortcut={focusVoiceStudio}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 md:pb-8 max-w-[1380px] w-full mx-auto space-y-6">
          {loadError && (
            <div
              role="alert"
              className="vd-animate-view bg-white border border-red-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-sm text-red-700">
                <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => void fetchState()}
                className="vd-pressable inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          <div key={unknownRoute ?? activeTab} className="vd-animate-view">
            {unknownRoute ? (
              <ModulePlaceholderView
                routeName={unknownRoute}
                onReturnHome={() => navigateToTab('overview')}
                onOpenVoiceStudio={() => navigateToTab('voice-studio')}
              />
            ) : (
              <>
                {activeTab === 'overview' && (
                  <CommandCenterView
                    shop={shop}
                    metrics={metrics}
                    customers={customers}
                    transactions={transactions}
                    inventory={inventory}
                    activities={activities}
                    loading={loadingState}
                    isDemoDataset={isDemoDataset}
                    liveTransactionCount={liveTransactionCount}
                    onOpenVoiceStudio={focusVoiceStudio}
                    onOpenManualSale={(cust) => handleOpenManualEntry(cust, 'sale')}
                    onOpenReceivePayment={(cust) => handleOpenManualEntry(cust, 'settlement')}
                    onOpenKhata={(customerId) => {
                      if (customerId) setSelectedCustomerId(customerId);
                      navigateToTab('khata');
                    }}
                    onOpenInventory={() => navigateToTab('inventory')}
                    onOpenTransactions={() => navigateToTab('transactions')}
                    onOpenInsights={() => navigateToTab('insights')}
                    onOpenActivity={() => navigateToTab('activity')}
                    onSelectTransaction={(tx) => setModalTransaction(tx)}
                    onStateUpdated={(next, title) => {
                      applyFullState(next);
                      if (title) {
                        showToast({ tone: 'success', title });
                      }
                    }}
                  />
                )}

            {activeTab === 'voice-studio' && (
              <VoiceStudioView
                businessId={activeBusinessId}
                businesses={businesses}
                onSwitchBusiness={(bizId) => void handleSwitchBusiness(bizId)}
                onChangeVoiceLang={handleQuickChangeVoiceLang}
                isDemoDataset={isDemoDataset}
                liveTransactionCount={liveTransactionCount}
                transactions={transactions}
                expenses={expenses}
                commandText={commandText}
                onChangeCommandText={setCommandText}
                onParseCommand={(txt, opts) => handleParseCommand(txt, opts)}
                onOpenManualEntry={(cust) => handleOpenManualEntry(cust, 'sale')}
                isParsing={workbenchPhase === 'parsing'}
                processingStages={processingStages}
                inputRef={commandInputRef}
                workbenchPhase={workbenchPhase}
                preview={preview}
                conversationTurns={conversationTurns}
                parseError={parseError}
                saveError={saveError}
                isSaving={isSaving}
                receiptResult={receiptResult}
                inventoryReceipt={inventoryReceipt}
                expenseReceipt={expenseReceipt}
                shop={shop}
                customers={customers}
                inventory={inventory}
                onApproveAndSave={(payload) => void handleApproveAndSave(payload)}
                onConfirmInventoryAdjustment={handleConfirmInventoryAdjustment}
                onConfirmExpense={handleConfirmExpense}
                onDiscard={handleDiscard}
                onRetryParse={() => {
                  if (commandText.trim().length >= 3) {
                    void handleParseCommand(commandText.trim());
                  }
                }}
                onRecordAnother={handleRecordAnother}
                onNavigateTab={navigateToTab}
                onReviewPreview={(prev) => {
                  setPreview(prev);
                  setParseError(null);
                  setSaveError(null);
                  setInventoryReceipt(null);
                  setExpenseReceipt(null);
                  setWorkbenchPhase('preview');
                }}
                onResolveAmbiguousCustomer={handleResolveAmbiguousCustomer}
                onResolveAmbiguousProduct={handleResolveAmbiguousProduct}
                onViewLedger={(customerId) => {
                  if (customerId) setSelectedCustomerId(customerId);
                  navigateToTab('khata');
                }}
                onReverseTransaction={handleReverseTransaction}
                isReversing={isReversing}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsTable
                transactions={transactions}
                loading={loadingState}
                customerFilterId={txCustomerFilterId}
                customerFilterName={
                  txCustomerFilterId
                    ? customers.find((c) => c.id === txCustomerFilterId)?.name ?? null
                    : null
                }
                onClearCustomerFilter={() => setTxCustomerFilterId(null)}
                onSelectTransaction={(tx) => setModalTransaction(tx)}
                onFocusCommand={focusVoiceStudio}
              />
            )}

            {activeTab === 'khata' && (
              <CustomerLedgerView
                customers={customers}
                transactions={transactions}
                loading={loadingState}
                isDemoDataset={isDemoDataset}
                liveTransactionCount={liveTransactionCount}
                selectedCustomerId={selectedCustomerId}
                onSelectCustomer={setSelectedCustomerId}
                onSelectTransaction={(tx) => setModalTransaction(tx)}
                onStartSaleForCustomer={(customer) => handleOpenManualEntry(customer, 'sale')}
                onStartSettlementForCustomer={(customer) =>
                  handleOpenManualEntry(customer, 'settlement')
                }
                onViewTransactions={(customerId) => {
                  setTxCustomerFilterId(customerId);
                  navigateToTab('transactions');
                }}
                onStateUpdated={(next, title) => {
                  applyFullState(next);
                  if (title) {
                    showToast({ tone: 'success', title });
                  }
                }}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryView
                inventory={inventory}
                transactions={transactions}
                stockMovements={stockMovements}
                loading={loadingState}
                isDemoDataset={isDemoDataset}
                onStateUpdated={(next, title) => {
                  applyFullState(next);
                  showToast({
                    tone: 'success',
                    title: title || 'Inventory updated',
                  });
                }}
                onSelectTransaction={(tx) => setModalTransaction(tx)}
                onRunInventoryVoiceCommand={(cmd) => {
                  setCommandText(cmd);
                  navigateToTab('voice-studio');
                  void handleParseCommand(cmd, { forceFresh: true });
                }}
              />
            )}

            {activeTab === 'insights' && (
              <BusinessInsightsView
                shop={shop}
                transactions={transactions}
                customers={customers}
                inventory={inventory}
                stockMovements={stockMovements}
                activities={activities}
                isDemoDataset={isDemoDataset}
                loading={loadingState}
                onNavigateToKhata={(customerId) => {
                  setSelectedCustomerId(customerId);
                  navigateToTab('khata');
                }}
                onNavigateToInventory={() => navigateToTab('inventory')}
                onNavigateToTransactions={() => navigateToTab('transactions')}
                onSelectTransaction={(tx) => setModalTransaction(tx)}
              />
            )}

            {activeTab === 'operations' && (
              <RetailOperationsView
                businessId={activeBusinessId}
                inventory={inventory}
                transactions={transactions}
                customers={customers}
                expenses={expenses}
                loading={loadingState}
                onStateUpdated={(next, title) => {
                  applyFullState(next);
                  if (title) showToast({ tone: 'success', title });
                }}
              />
            )}

            {activeTab === 'growth' && (
              <GrowthSuiteView businessId={activeBusinessId} customers={customers} inventory={inventory} transactions={transactions} />
            )}

            {activeTab === 'finance' && (
              <FinanceStudioView shop={shop} customers={customers} transactions={transactions} inventory={inventory} expenses={expenses} />
            )}

            {activeTab === 'copilot' && (
              <BusinessCopilotView customers={customers} inventory={inventory} transactions={transactions} expenses={expenses} shopName={shop?.name ?? 'your store'} />
            )}

            {activeTab === 'network' && (
              <NetworkContinuityView businessId={activeBusinessId} shopName={shop?.name ?? 'your store'} inventory={inventory} transactions={transactions} />
            )}

            {activeTab === 'reports' && (
              <ReportsStudioView businessId={activeBusinessId} shopName={shop?.name ?? 'your store'} customers={customers} inventory={inventory} transactions={transactions} expenses={expenses} />
            )}

            {activeTab === 'toolkit' && (
              <RetailToolkitView businessId={activeBusinessId} customers={customers} inventory={inventory} transactions={transactions} shopName={shop?.name ?? 'your store'} />
            )}

            {activeTab === 'control' && (
              <ControlCenterView businessId={activeBusinessId} shopName={shop?.name ?? 'your store'} customers={customers} inventory={inventory} transactions={transactions} expenses={expenses} />
            )}

            {activeTab === 'suite' && (
              <BusinessSuiteView businessId={activeBusinessId} shopName={shop?.name ?? 'your store'} customers={customers} inventory={inventory} transactions={transactions} expenses={expenses} />
            )}

            {activeTab === 'activity' && (
              <ActivityCenterView activities={activities} loading={loadingState} />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                shop={shop}
                onStateUpdated={(next) => {
                  applyFullState(next);
                  showToast({
                    tone: 'success',
                    title: 'Business profile saved',
                    detail: next.shop.name,
                  });
                }}
              />
            )}
              </>
            )}
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        customers={customers}
        transactions={transactions}
        inventory={inventory}
        onNavigateTab={navigateToTab}
        onFocusVoice={focusVoiceStudio}
        onOpenManualSale={() => handleOpenManualEntry(undefined, 'sale')}
        onOpenReceivePayment={(cust) => handleOpenManualEntry(cust, 'settlement')}
        onSelectCustomer={(customerId) => {
          setSelectedCustomerId(customerId);
          navigateToTab('khata');
        }}
        onSelectTransaction={(tx) => setModalTransaction(tx)}
      />

      <ReceiptModal
        transaction={modalTransaction}
        customer={modalCustomer}
        shop={shop}
        onClose={() => setModalTransaction(null)}
        onReverseTransaction={handleReverseTransaction}
        isReversing={isReversing}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
    </ErrorBoundary>
  );
}
