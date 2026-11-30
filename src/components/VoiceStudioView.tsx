import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Globe,
  HelpCircle,
  History,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  formatINR,
  formatPaymentModeLabel,
  formatShortTime,
} from '../lib/format.ts';
import type {
  AdjustInventoryInput,
  AdjustInventoryResult,
  AmbiguousCustomerCandidate,
  BusinessSummary,
  ConversationTurn,
  CreateExpenseInput,
  CreateExpenseResult,
  CreateTransactionInput,
  CreateTransactionResult,
  Customer,
  ExpenseRecord,
  InventoryItem,
  ParsedCommandPreview,
  ProcessingStageState,
  ProductMatchCandidate,
  RetailIntent,
  ShopProfile,
  SpecificIntent,
  Transaction,
  VoiceLocale,
} from '../types/voicedesk.ts';
import { ClarificationPanel } from './ai/ClarificationPanel.tsx';
import { CommandPreview } from './ai/CommandPreview.tsx';
import { IntentBadge } from './ai/IntentBadge.tsx';
import { ProcessingPipeline } from './ai/ProcessingPipeline.tsx';
import type { NavTab } from './Sidebar.tsx';
import { TransactionWorkbench, type WorkbenchPhase } from './TransactionWorkbench.tsx';
import { VoiceOrb, type VoiceStudioState } from './VoiceOrb.tsx';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

export type StudioCommandStatus =
  | 'processing'
  | 'clarification'
  | 'ready'
  | 'completed'
  | 'cancelled'
  | 'failed';
export type StudioHistoryFilter = 'all' | StudioCommandStatus;
export type StudioLanguageOption = 'hi-IN' | 'hinglish' | 'en-IN';
type VoiceErrorKind = 'permission_denied' | 'mic_unavailable' | 'other' | null;

export interface StudioCommandHistoryItem {
  id: string;
  command: string;
  timestamp: string;
  intent: string;
  normalizedIntent?: RetailIntent;
  outcome: string;
  status: StudioCommandStatus;
  recordId?: string;
  errorMessage?: string;
  source: 'session' | 'store';
  isDemo?: boolean;
  preview?: ParsedCommandPreview;
}

const STUDIO_SUGGESTIONS: Array<{ label: string; command: string }> = [
  {
    label: 'Sale + Partial Udhaar',
    command: 'Mohan ko 1200 rupaye ka samaan diya, 700 cash mila, baaki udhaar.',
  },
  {
    label: 'Receive Khata Payment',
    command: 'Mohan ne purane udhaar ke 400 rupaye UPI se diye.',
  },
  {
    label: 'Add Inventory Stock',
    command: '10 packet Sharbati Atta stock mein add karo.',
  },
  {
    label: 'Record Stock Reduction',
    command: '2 bottle mustard oil damage ho gayi, stock se kam karo.',
  },
  {
    label: 'Log Shop Expense',
    command: 'Aaj 250 rupaye transport bhada cash mein kharcha hua.',
  },
  {
    label: 'Business Query',
    command: "Show today's sales, low stock items, and pending udhaar summary",
  },
];

function formatSpecificIntentLabel(preview: ParsedCommandPreview): string {
  const map: Record<SpecificIntent, string> = {
    record_sale: 'Record Sale',
    receive_payment: 'Receive Payment',
    stock_in: 'Stock Addition',
    stock_adjustment: 'Stock Reduction',
    record_expense: 'Shop Expense',
    check_customer_balance: 'Customer Balance Query',
    daily_sales_summary: 'Daily Sales Summary',
    inventory_query: 'Inventory Query',
    cash_flow_query: 'Cash Flow & Expense Query',
    unsupported: 'Unsupported Request',
  };
  if (preview.specificIntent && map[preview.specificIntent]) {
    return map[preview.specificIntent];
  }
  if (preview.intentType === 'settlement') return 'Receive Payment';
  if (preview.intentType === 'stock_in') return 'Stock Addition';
  if (preview.intentType === 'stock_adjustment') return 'Stock Reduction';
  if (preview.intentType === 'expense') return 'Shop Expense';
  if (preview.intentType === 'query') return 'Business Query';
  if (preview.intentType === 'unsupported') return 'Unsupported Request';
  return 'Record Sale';
}

interface VoiceStudioViewProps {
  businessId?: string | null;
  businesses?: BusinessSummary[];
  onSwitchBusiness?: (businessId: string) => void;
  onChangeVoiceLang?: (lang: VoiceLocale) => Promise<void>;
  isDemoDataset?: boolean;
  liveTransactionCount?: number;
  transactions?: Transaction[];
  expenses?: ExpenseRecord[];
  commandText: string;
  onChangeCommandText: (value: string) => void;
  onParseCommand: (
    text: string,
    options?: { forceFresh?: boolean }
  ) => Promise<ParsedCommandPreview | null>;
  onOpenManualEntry: (customer?: Customer) => void;
  isParsing: boolean;
  processingStages?: ProcessingStageState[];
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  workbenchPhase: WorkbenchPhase;
  preview: ParsedCommandPreview | null;
  conversationTurns: ConversationTurn[];
  parseError: string | null;
  saveError: string | null;
  isSaving: boolean;
  receiptResult: CreateTransactionResult | null;
  inventoryReceipt?: AdjustInventoryResult | null;
  expenseReceipt?: CreateExpenseResult | null;
  shop: ShopProfile | null;
  customers: Customer[];
  inventory: InventoryItem[];
  onApproveAndSave: (payload: CreateTransactionInput) => void;
  onConfirmInventoryAdjustment: (input: AdjustInventoryInput) => Promise<void>;
  onConfirmExpense: (input: CreateExpenseInput) => Promise<void>;
  onDiscard: () => void;
  onRetryParse: () => void;
  onRecordAnother: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onReviewPreview: (preview: ParsedCommandPreview) => void;
  onResolveAmbiguousCustomer: (candidate: AmbiguousCustomerCandidate) => void;
  onResolveAmbiguousProduct: (candidate: ProductMatchCandidate) => void;
  onViewLedger?: (customerId?: string) => void;
  onReverseTransaction?: (txId: string, reason?: string) => Promise<void>;
  isReversing?: boolean;
}

export function VoiceStudioView({
  businessId,
  businesses = [],
  onSwitchBusiness,
  onChangeVoiceLang,
  isDemoDataset = true,
  liveTransactionCount = 0,
  transactions = [],
  commandText,
  onChangeCommandText,
  onParseCommand,
  onOpenManualEntry,
  isParsing,
  processingStages = [],
  inputRef,
  workbenchPhase,
  preview,
  conversationTurns,
  parseError,
  saveError,
  isSaving,
  receiptResult,
  inventoryReceipt = null,
  expenseReceipt = null,
  shop,
  customers,
  inventory,
  onApproveAndSave,
  onConfirmInventoryAdjustment,
  onConfirmExpense,
  onDiscard,
  onRetryParse,
  onRecordAnother,
  onNavigateTab,
  onReviewPreview,
  onResolveAmbiguousCustomer,
  onResolveAmbiguousProduct,
  onViewLedger,
  onReverseTransaction,
  isReversing = false,
}: VoiceStudioViewProps) {
  const [languageOption, setLanguageOption] = useState<StudioLanguageOption>(() =>
    shop?.voiceLang === 'hi-IN' ? 'hi-IN' : 'hinglish'
  );
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceErrorKind, setVoiceErrorKind] = useState<VoiceErrorKind>(null);
  const [recognitionMode, setRecognitionMode] = useState<'speech' | 'audio' | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');

  const [sessionHistory, setSessionHistory] = useState<StudioCommandHistoryItem[]>([]);
  const [historyFilter, setHistoryFilter] = useState<StudioHistoryFilter>('all');

  // Real audio level visualization state (only updated when AudioContext analyser is live)
  const [audioLevel, setAudioLevel] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(24).fill(0.15));
  const [hasRealAudio, setHasRealAudio] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const baseCommandBeforeSpeechRef = useRef<string>('');
  const cancelCaptureRef = useRef(false);
  const historySectionRef = useRef<HTMLElement | null>(null);
  const lastTrackedReceiptIdRef = useRef<string | null>(null);

  const historyStorageKey = `vd_studio_commands_${businessId || 'default'}`;

  useEffect(() => {
    if (shop?.voiceLang === 'hi-IN') {
      setLanguageOption('hi-IN');
    } else if (languageOption === 'hi-IN') {
      setLanguageOption('hinglish');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop?.voiceLang]);

  // Hydrate persisted studio command history per business
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(historyStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setSessionHistory(
            parsed
              .filter(
                (item): item is StudioCommandHistoryItem =>
                  Boolean(item) &&
                  typeof item === 'object' &&
                  typeof (item as StudioCommandHistoryItem).command === 'string'
              )
              .slice(0, 20)
          );
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setSessionHistory([]);
  }, [historyStorageKey]);

  const persistSessionHistory = (next: StudioCommandHistoryItem[]) => {
    const trimmed = next.slice(0, 20);
    setSessionHistory(trimmed);
    try {
      window.localStorage.setItem(historyStorageKey, JSON.stringify(trimmed));
    } catch {
      // ignore quota errors
    }
  };

  const lastTrackedInventoryIdRef = useRef<string | null>(null);
  const lastTrackedExpenseIdRef = useRef<string | null>(null);

  // Mark latest pending command as completed once transaction, inventory, or expense receipt is confirmed
  useEffect(() => {
    const txId = receiptResult?.transaction.id;
    if (workbenchPhase === 'receipt' && txId && lastTrackedReceiptIdRef.current !== txId) {
      lastTrackedReceiptIdRef.current = txId;
      const rawCmd = receiptResult.transaction.rawCommand?.trim();
      const updated = sessionHistory.map((item, idx) => {
        if (idx === 0 && (rawCmd ? item.command === rawCmd || item.status === 'ready' || item.status === 'clarification' : true)) {
          return {
            ...item,
            status: 'completed' as const,
            recordId: txId,
            outcome: `Saved ${receiptResult.transaction.receiptNumber}`,
          };
        }
        return item;
      });
      persistSessionHistory(updated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workbenchPhase, receiptResult?.transaction.id]);

  useEffect(() => {
    const movId = inventoryReceipt?.movement.id;
    if (workbenchPhase === 'receipt' && movId && lastTrackedInventoryIdRef.current !== movId) {
      lastTrackedInventoryIdRef.current = movId;
      const updated = sessionHistory.map((item, idx) =>
        idx === 0
          ? {
              ...item,
              status: 'completed' as const,
              recordId: movId,
              outcome: `${inventoryReceipt.item.name}: ${inventoryReceipt.movement.previousQty} → ${inventoryReceipt.movement.newQty} ${inventoryReceipt.item.unit}`,
            }
          : item
      );
      persistSessionHistory(updated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workbenchPhase, inventoryReceipt?.movement.id]);

  useEffect(() => {
    const expId = expenseReceipt?.expense.id;
    if (workbenchPhase === 'receipt' && expId && lastTrackedExpenseIdRef.current !== expId) {
      lastTrackedExpenseIdRef.current = expId;
      const updated = sessionHistory.map((item, idx) =>
        idx === 0
          ? {
              ...item,
              status: 'completed' as const,
              recordId: expId,
              outcome: `Logged ${expenseReceipt.expense.category} · ${formatINR(expenseReceipt.expense.amount)}`,
            }
          : item
      );
      persistSessionHistory(updated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workbenchPhase, expenseReceipt?.expense.id]);

  // Combine persisted session commands with stored transactions that have rawCommand
  const combinedHistory = useMemo<StudioCommandHistoryItem[]>(() => {
    const seenCommands = new Set(
      sessionHistory.map((h) => `${h.command.trim().toLowerCase()}|${h.status}`)
    );
    const storeCommands: StudioCommandHistoryItem[] = [];

    for (const tx of transactions) {
      const raw = tx.rawCommand?.trim();
      if (!raw) continue;
      const key = `${raw.toLowerCase()}|completed`;
      if (seenCommands.has(key)) continue;
      seenCommands.add(key);
      storeCommands.push({
        id: `store_${tx.id}`,
        command: raw,
        timestamp: tx.createdAt,
        intent: tx.type === 'settlement' ? 'Receive Payment' : 'Record Sale',
        outcome: `${tx.receiptNumber} · ${tx.customerName}`,
        status: 'completed',
        source: 'store',
        isDemo: isDemoDataset,
      });
    }

    return [...sessionHistory, ...storeCommands]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 20);
  }, [sessionHistory, transactions, isDemoDataset]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return combinedHistory;
    return combinedHistory.filter((item) => item.status === historyFilter);
  }, [combinedHistory, historyFilter]);

  const speechLocale: VoiceLocale = languageOption === 'hi-IN' ? 'hi-IN' : 'en-IN';

  const speechCapability = useMemo(() => {
    if (typeof window === 'undefined') {
      return { speechRecognition: false, mediaRecorder: false };
    }
    const w = window as SpeechRecognitionWindow;
    return {
      speechRecognition: Boolean(w.SpeechRecognition || w.webkitSpeechRecognition),
      mediaRecorder: Boolean(
        typeof navigator.mediaDevices?.getUserMedia === 'function' &&
          typeof MediaRecorder !== 'undefined'
      ),
    };
  }, []);

  // Derive unified voice studio state machine
  const studioState: VoiceStudioState = useMemo(() => {
    if (isRecording) return 'LISTENING';
    if (isTranscribing) return 'TRANSCRIBING';
    if (isSaving) return 'SAVING';
    if (workbenchPhase === 'parsing' || isParsing) return 'UNDERSTANDING';
    if (voiceErrorKind === 'permission_denied') return 'PERMISSION_DENIED';
    if (voiceErrorKind === 'mic_unavailable') return 'MIC_UNAVAILABLE';
    if (workbenchPhase === 'error' || Boolean(voiceError)) return 'ERROR';
    if (workbenchPhase === 'receipt') return 'SUCCESS';
    if (workbenchPhase === 'preview') {
      if (preview?.needsClarification || preview?.intentType === 'unsupported') {
        return 'CLARIFICATION';
      }
      return 'REVIEW';
    }
    return 'IDLE';
  }, [
    isRecording,
    isTranscribing,
    isSaving,
    workbenchPhase,
    isParsing,
    voiceErrorKind,
    voiceError,
    preview,
  ]);

  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const stopVisualMonitors = () => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setHasRealAudio(false);
    setAudioLevel(0);
    setWaveformBars(Array(24).fill(0.15));
  };

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      stopVisualMonitors();
    };
  }, []);

  const attachRealAudioAnalyser = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return false;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      audioCtxRef.current = ctx;
      setHasRealAudio(true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        const bars: number[] = [];
        for (let i = 0; i < 24; i++) {
          const val = (data[i % data.length] ?? 0) / 255;
          sum += val;
          bars.push(val);
        }
        setAudioLevel(Math.min(1, sum / 24));
        setWaveformBars(bars);
        analyserRafRef.current = requestAnimationFrame(tick);
      };
      analyserRafRef.current = requestAnimationFrame(tick);
      return true;
    } catch {
      return false;
    }
  };

  const stopRecording = (opts?: { cancel?: boolean; reasonNotice?: string }) => {
    cancelCaptureRef.current = Boolean(opts?.cancel);

    if (recognitionMode === 'speech' && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      stopVisualMonitors();
      setIsRecording(false);
      setRecognitionMode(null);
      if (opts?.cancel) {
        onChangeCommandText(baseCommandBeforeSpeechRef.current);
        setVoiceNotice('Voice capture cancelled.');
      } else if (opts?.reasonNotice) {
        setVoiceNotice(opts.reasonNotice);
      }
      return;
    }

    if (recognitionMode === 'audio' && mediaRecorderRef.current) {
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopVisualMonitors();
      setIsRecording(false);
      setRecognitionMode(null);
      if (opts?.cancel) {
        setVoiceNotice('Voice capture cancelled.');
      } else if (opts?.reasonNotice) {
        setVoiceNotice(opts.reasonNotice);
      }
    }
  };

  const startAudioFallbackRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceErrorKind('mic_unavailable');
      setVoiceError(
        'Microphone capture is unsupported in this browser. Type your command below or use external dictation.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelCaptureRef.current = false;

      attachRealAudioAnalyser(stream);

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        stopVisualMonitors();

        if (cancelCaptureRef.current) {
          cancelCaptureRef.current = false;
          return;
        }

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });

        if (blob.size < 500) {
          setVoiceErrorKind('other');
          setVoiceError(
            'Recording was too brief. Please speak clearly or type your command below.'
          );
          return;
        }

        setIsTranscribing(true);
        setVoiceError(null);
        setVoiceErrorKind(null);
        setVoiceNotice(null);
        try {
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
          }
          const audioBase64 = btoa(binary);

          const res = await apiFetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok || !data.transcript || data.transcript.trim().length === 0) {
            throw new Error(
              data.error ||
                'Empty transcription returned. Please speak again or edit manually.'
            );
          }
          setLastTranscript(data.transcript);
          onChangeCommandText(data.transcript);
          setVoiceNotice('Transcript ready. Review or edit before submitting.');
        } catch (err) {
          setVoiceErrorKind('other');
          setVoiceError(
            err instanceof Error
              ? err.message
              : 'Network or transcription error. You can type your command directly.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setRecognitionMode('audio');
      setIsRecording(true);
      setVoiceError(null);
      setVoiceErrorKind(null);
      setVoiceNotice(null);
    } catch (err) {
      stopVisualMonitors();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setVoiceErrorKind('permission_denied');
        setVoiceError(
          'Microphone permission denied. Allow microphone access in browser settings or type below.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setVoiceErrorKind('mic_unavailable');
        setVoiceError(
          'No microphone device found. Type your command below or use external dictation.'
        );
      } else {
        setVoiceErrorKind('mic_unavailable');
        setVoiceError(
          'Microphone unavailable in this browser session. Manual typing remains ready.'
        );
      }
    }
  };

  const startVoiceCapture = () => {
    setVoiceError(null);
    setVoiceErrorKind(null);
    setVoiceNotice(null);
    cancelCaptureRef.current = false;

    const w = window as SpeechRecognitionWindow;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = speechLocale;
        rec.continuous = true;
        rec.interimResults = true;
        baseCommandBeforeSpeechRef.current = commandText.trim();

        // SpeechRecognition manages microphone access itself.
        // Avoid requesting a second microphone stream here.
        setHasRealAudio(false);

        rec.onresult = (event) => {
          if (cancelCaptureRef.current) return;
          let fullTranscript = '';
          for (let i = 0; i < event.results.length; i++) {
            fullTranscript += event.results[i][0].transcript;
          }
          const prefix = baseCommandBeforeSpeechRef.current;
          const combined = prefix
            ? `${prefix} ${fullTranscript.trim()}`
            : fullTranscript.trim();
          setLastTranscript(combined);
          onChangeCommandText(combined);
        };

        rec.onerror = (event) => {
          stopVisualMonitors();
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((t) => t.stop());
            mediaStreamRef.current = null;
          }
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setVoiceErrorKind('permission_denied');
            setVoiceError(
              'Microphone permission denied. Allow microphone access in browser settings or type below.'
            );
          } else if (event.error === 'audio-capture') {
            setVoiceErrorKind('mic_unavailable');
            setVoiceError(
              'No working microphone detected. Type your command below or retry after connecting a mic.'
            );
          } else if (event.error === 'no-speech') {
            setVoiceNotice('No speech detected. Tap the orb to speak again.');
          } else if (event.error === 'network') {
            setIsRecording(false);
            setRecognitionMode(null);
            void startAudioFallbackRecording();
            return;
          } else if (event.error !== 'aborted') {
            setVoiceErrorKind('other');
            setVoiceError(
              `Speech recognition issue (${event.error}). Manual input remains available.`
            );
          }
          setIsRecording(false);
          setRecognitionMode(null);
        };

        rec.onend = () => {
          stopVisualMonitors();
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((t) => t.stop());
            mediaStreamRef.current = null;
          }
          setIsRecording(false);
          setRecognitionMode(null);
        };

        recognitionRef.current = rec;
        rec.start();
        setRecognitionMode('speech');
        setIsRecording(true);
        return;
      } catch {
        stopVisualMonitors();
      }
    }

    void startAudioFallbackRecording();
  };

  const handleAnalyzeCommand = async (
    textToRun: string,
    options?: { forceFresh?: boolean; clearFollowUp?: boolean }
  ) => {
    const clean = textToRun.trim();
    if (clean.length < 3) return;
    if (isRecording) stopRecording();
    setVoiceError(null);
    setVoiceErrorKind(null);
    setVoiceNotice(null);

    const tempId = `cmd_${Date.now()}`;
    const pendingEntry: StudioCommandHistoryItem = {
      id: tempId,
      command: clean,
      timestamp: new Date().toISOString(),
      intent: 'Analyzing...',
      outcome: 'Running AI command pipeline',
      status: 'processing',
      source: 'session',
      isDemo: isDemoDataset,
    };
    const baseHistory = [pendingEntry, ...sessionHistory];
    setSessionHistory(baseHistory.slice(0, 20));

    const parsed = await onParseCommand(clean, { forceFresh: options?.forceFresh });
    if (options?.clearFollowUp && parsed) {
      setFollowUpText('');
    }

    const status: StudioCommandStatus = !parsed
      ? 'failed'
      : parsed.intentType === 'query'
        ? 'completed'
        : parsed.needsClarification || parsed.intentType === 'unsupported'
          ? 'clarification'
          : 'ready';

    const outcomeText = !parsed
      ? 'Interpretation failed (input preserved)'
      : parsed.intentType === 'unsupported'
        ? 'Unsupported workflow'
        : parsed.intentType === 'query'
          ? parsed.queryAnswer?.title || 'Answered query'
          : parsed.needsClarification
            ? parsed.clarificationPrompt || 'Needs clarification'
            : parsed.intentType === 'stock_in' || parsed.intentType === 'stock_adjustment'
              ? `Ready · ${parsed.structured?.inventoryAction?.productName ?? 'Product'}`
              : parsed.intentType === 'expense'
                ? `Ready · ${formatINR(parsed.totalAmount)}`
                : `Ready · ${parsed.customerName || 'Confirm details'}`;

    const finalEntry: StudioCommandHistoryItem = {
      id: tempId,
      command: clean,
      timestamp: pendingEntry.timestamp,
      intent: parsed ? formatSpecificIntentLabel(parsed) : 'Failed',
      normalizedIntent: parsed?.structured?.intent,
      outcome: outcomeText,
      status,
      errorMessage: !parsed ? 'Could not extract structured details.' : undefined,
      source: 'session',
      isDemo: isDemoDataset,
      preview: parsed ?? undefined,
    };

    persistSessionHistory([finalEntry, ...sessionHistory]);
  };

  const handleCancelCurrentCommand = () => {
    if (isRecording) {
      stopRecording({ cancel: true });
    }
    const cancelledText = commandText.trim() || preview?.rawCommand?.trim() || '';
    if (cancelledText.length >= 3) {
      const entry: StudioCommandHistoryItem = {
        id: `cmd_cancel_${Date.now()}`,
        command: cancelledText,
        timestamp: new Date().toISOString(),
        intent: preview ? formatSpecificIntentLabel(preview) : 'Cancelled',
        outcome: 'Cancelled by user (not saved)',
        status: 'cancelled',
        source: 'session',
        isDemo: isDemoDataset,
      };
      persistSessionHistory([entry, ...sessionHistory]);
    }
    onChangeCommandText('');
    setLastTranscript(null);
    setVoiceNotice('Command cancelled — nothing was saved.');
    setVoiceError(null);
    setVoiceErrorKind(null);
    onDiscard();
  };

  const handleSelectLanguage = (opt: StudioLanguageOption) => {
    setLanguageOption(opt);
    const nextLocale: VoiceLocale = opt === 'hi-IN' ? 'hi-IN' : 'en-IN';
    if (onChangeVoiceLang && shop?.voiceLang !== nextLocale) {
      void onChangeVoiceLang(nextLocale);
    }
    setVoiceNotice(
      opt === 'hi-IN'
        ? 'Voice input set to Hindi (hi-IN).'
        : opt === 'hinglish'
          ? 'Voice input set to Hinglish (Indian English en-IN recognition).'
          : 'Voice input set to English (en-IN).'
    );
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const aiStatusBadge = useMemo(() => {
    if (isRecording) return { label: 'Listening', tone: 'text-teal-700' };
    if (isTranscribing) return { label: 'Transcribing', tone: 'text-teal-700' };
    if (isParsing || workbenchPhase === 'parsing')
      return { label: 'Understanding', tone: 'text-teal-700' };
    if (voiceErrorKind === 'permission_denied')
      return { label: 'Mic Blocked', tone: 'text-amber-700' };
    if (voiceErrorKind === 'mic_unavailable')
      return { label: 'Manual Input Mode', tone: 'text-slate-600' };
    if (speechCapability.speechRecognition || speechCapability.mediaRecorder)
      return { label: 'Gemini AI + Voice Ready', tone: 'text-emerald-700' };
    return { label: 'Gemini AI · Text Ready', tone: 'text-slate-700' };
  }, [
    isRecording,
    isTranscribing,
    isParsing,
    workbenchPhase,
    voiceErrorKind,
    speechCapability,
  ]);

  return (
    <div className="space-y-6">
      {/* A. STUDIO HEADER */}
      <section
        aria-label="Voice AI Studio Header"
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <span className={`font-semibold ${aiStatusBadge.tone}`}>
                {aiStatusBadge.label}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  isDemoDataset ? 'text-amber-700' : 'text-teal-700'
                }`}
              >
                {isDemoDataset
                  ? 'DEMO DATASET'
                  : `LIVE LEDGER (${liveTransactionCount})`}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-500">
                Explicit confirmation required before saving
              </span>
            </div>

            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
              Voice AI Studio
            </h2>
            <p className="text-sm text-slate-600">
              Speak naturally. Your business gets updated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Business Selector */}
            {businesses.length > 0 && onSwitchBusiness ? (
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-1.5 text-xs text-slate-700">
                <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span className="sr-only">Active store</span>
                <select
                  aria-label="Switch business store"
                  value={businessId ?? ''}
                  onChange={(e) => onSwitchBusiness(e.target.value)}
                  className="bg-transparent font-medium text-slate-900 focus:outline-none max-w-[170px]"
                >
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-1.5 text-xs font-medium text-slate-800">
                <Building2 className="h-3.5 w-3.5 text-slate-500" />
                <span>{shop?.name ?? 'Sharma General Store'}</span>
              </div>
            )}

            {/* Language Selector: Hindi | Hinglish | English */}
            <div
              role="group"
              aria-label="Voice recognition language"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              <Globe className="h-3.5 w-3.5 text-slate-500 ml-1.5 mr-0.5 hidden sm:block" />
              {(
                [
                  { id: 'hi-IN', label: 'Hindi' },
                  { id: 'hinglish', label: 'Hinglish' },
                  { id: 'en-IN', label: 'English' },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  aria-pressed={languageOption === lang.id}
                  onClick={() => handleSelectLanguage(lang.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    languageOption === lang.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            {/* Recent Commands Shortcut */}
            <button
              type="button"
              onClick={() =>
                historySectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5 text-slate-500" />
              <span>Recent Commands ({combinedHistory.length})</span>
            </button>
          </div>
        </div>
      </section>

      {/* MAIN SPLIT: Left = Signature Voice Interaction + Manual Input + Suggestions | Right = AI Result + Confirmation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Dark Immersive Voice Stage & Command Area */}
        <section
          aria-label="Voice Interaction and Manual Command Input"
          className="lg:col-span-6 vd-voice-surface rounded-xl border p-4 sm:p-6 flex flex-col justify-between gap-5"
        >
          <VoiceOrb
            state={studioState}
            audioLevel={audioLevel}
            waveformBars={waveformBars}
            hasRealAudio={hasRealAudio}
            onOrbClick={() => {
              if (isRecording) {
                stopRecording({
                  reasonNotice: 'Recording stopped. Edit transcript below or submit.',
                });
              } else if (!isTranscribing && !isParsing && !isSaving) {
                startVoiceCapture();
              }
            }}
          />

          {/* Editable Transcript & Manual Command Input */}
          <div className="space-y-3">
            {workbenchPhase === 'preview' &&
              preview &&
              preview.intentType !== 'query' &&
              preview.intentType !== 'unsupported' && (
                <div className="vd-animate-view flex items-center justify-between gap-2 rounded-lg border border-teal-500/30 bg-[#172136] px-3 py-1.5 text-xs">
                  <span className="text-teal-300 truncate">
                    Draft active:{' '}
                    {preview.customerName ||
                      preview.structured?.inventoryAction?.productName ||
                      preview.structured?.expense?.category ||
                      'Pending draft'}{' '}
                    · Follow-ups update this preview
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDiscard();
                      setFollowUpText('');
                      setVoiceNotice('Started a fresh command.');
                    }}
                    className="text-slate-300 hover:text-white font-medium shrink-0"
                  >
                    New Command
                  </button>
                </div>
              )}

            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="voicedesk-command-input" className="font-medium text-slate-200">
                {lastTranscript
                  ? 'Recognized Transcript (Editable)'
                  : 'Voice Transcript / Manual Command'}
              </label>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-[11px] text-slate-400">
                  Enter to submit · Shift+Enter for new line
                </span>
                {isRecording && (
                  <span className="font-mono text-teal-300 tabular-nums">
                    {formatTimer(recordingSeconds)}
                  </span>
                )}
              </div>
            </div>

            <div className="relative">
              <textarea
                ref={inputRef}
                id="voicedesk-command-input"
                rows={3}
                value={commandText}
                onChange={(e) => onChangeCommandText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (
                      commandText.trim().length >= 3 &&
                      !isParsing &&
                      !isTranscribing &&
                      !isSaving
                    ) {
                      void handleAnalyzeCommand(commandText);
                    }
                  }
                }}
                placeholder="Type naturally... e.g. Mohan ko 1200 ka samaan diya, 700 cash mila"
                className="w-full rounded-xl border border-[#26334D] bg-[#172136] px-4 py-3.5 pr-10 text-sm sm:text-base text-slate-50 placeholder:text-slate-400 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-400/20 transition-colors resize-none"
                disabled={isParsing || isTranscribing || isSaving}
              />
              {commandText.length > 0 && !isParsing && !isTranscribing && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeCommandText('');
                    setLastTranscript(null);
                    setVoiceNotice(null);
                    setVoiceError(null);
                    setVoiceErrorKind(null);
                    if (workbenchPhase === 'error') {
                      onDiscard();
                    }
                  }}
                  className="absolute top-3 right-3 p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-700/70 transition-colors"
                  aria-label="Clear command input"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="rounded-lg border border-sky-400/25 bg-sky-950/20 px-3 py-2 text-xs text-sky-200">
              <strong>Wispr Flow dictation:</strong> Click inside the command box,
              activate Wispr Flow, speak in Hindi or Hinglish, review the text,
              then press Enter to analyze. Wispr Flow types into this field and
              does not require VoiceDesk microphone permission.
            </div>

            {voiceError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-400/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200"
              >
                <MicOff className="h-4 w-4 shrink-0 mt-0.5 text-red-300" />
                <span>{voiceError}</span>
              </div>
            )}

            {voiceNotice && !voiceError && (
              <p className="text-xs text-slate-300">{voiceNotice}</p>
            )}

            {/* Controls: Microphone / Stop / Cancel / Submit */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startVoiceCapture}
                    disabled={isParsing || isTranscribing || isSaving}
                    className="vd-pressable inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#26334D] bg-[#172136] text-xs font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Mic className="h-3.5 w-3.5 text-teal-400" />
                    <span>{lastTranscript ? 'Retry Voice Input' : 'Tap to Speak'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        stopRecording({
                          reasonNotice:
                            'Recording stopped. Edit transcript or press Submit Command.',
                        })
                      }
                      className="vd-pressable inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-teal-400/50 bg-teal-950/70 text-xs font-medium text-teal-200 hover:bg-teal-900/70 whitespace-nowrap"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span>Stop ({formatTimer(recordingSeconds)})</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelCurrentCommand}
                      className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[42px] rounded-lg border border-red-400/40 bg-red-950/50 text-xs font-medium text-red-200 hover:bg-red-900/60 whitespace-nowrap"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  </>
                )}

                {!isRecording && (commandText.trim().length > 0 || preview) && (
                  <button
                    type="button"
                    onClick={handleCancelCurrentCommand}
                    disabled={isParsing || isSaving}
                    className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[42px] rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Cancel Command</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={
                  isParsing ||
                  isTranscribing ||
                  isSaving ||
                  commandText.trim().length < 3
                }
                onClick={() => void handleAnalyzeCommand(commandText)}
                className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-500 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:bg-slate-800 disabled:text-slate-500 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{isParsing ? 'Understanding...' : 'Submit Command'}</span>
              </button>
            </div>
          </div>

          {/* 9. Command Suggestions (Populate Only — Never Auto-Execute) */}
          <div className="border-t border-[#26334D] pt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <p className="font-medium text-slate-300">
                Suggested commands (click to populate)
              </p>
              <span className="text-[11px] text-slate-400">
                External dictation (e.g. Wispr Flow) supported
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {STUDIO_SUGGESTIONS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    onChangeCommandText(item.command);
                    setVoiceError(null);
                    setVoiceErrorKind(null);
                    setFollowUpText('');
                    setVoiceNotice(
                      `Loaded "${item.label}" template — edit details if needed and press Submit Command.`
                    );
                    if (workbenchPhase !== 'idle') {
                      onDiscard();
                    }
                    inputRef.current?.focus();
                  }}
                  className="text-left rounded-lg border border-[#26334D] bg-[#172136] hover:border-teal-500/60 hover:bg-[#1B2842] px-3 py-2 transition-colors"
                  title={item.command}
                >
                  <span className="block text-[11px] font-semibold text-teal-300">
                    {item.label}
                  </span>
                  <span className="block text-xs text-slate-300 line-clamp-1 mt-0.5">
                    {item.command}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Live Pipeline + Structured AI Result Panel + Confirmation Safety Workbench */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          {/* Live Server Stage Pipeline */}
          {(workbenchPhase === 'parsing' || isParsing) && (
            <ProcessingPipeline
              stages={processingStages}
              isRunning={workbenchPhase === 'parsing' || isParsing}
            />
          )}

          {/* Structured AI Command Result Panel */}
          {preview && workbenchPhase === 'preview' && (
            <section
              aria-label="AI Command Result Panel"
              className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {preview.needsClarification || preview.intentType === 'unsupported' ? (
                    <HelpCircle
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        preview.contradictionDetected ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      AI Interpretation Result
                    </h3>
                    <IntentBadge
                      intent={
                        preview.structured?.intent ??
                        (preview.intentType === 'settlement'
                          ? 'CREDIT_PAYMENT'
                          : preview.intentType === 'stock_in'
                            ? 'STOCK_IN'
                            : preview.intentType === 'stock_adjustment'
                              ? 'STOCK_ADJUSTMENT'
                              : preview.intentType === 'expense'
                                ? 'EXPENSE'
                                : preview.intentType === 'query'
                                  ? 'BUSINESS_QUERY'
                                  : preview.intentType === 'unsupported'
                                    ? 'UNSUPPORTED'
                                    : 'SALE')
                      }
                      language={preview.languageDetected}
                      confidenceLevel={preview.confidenceLevel}
                      clarificationRequired={preview.needsClarification}
                      structured={preview.structured}
                    />
                  </div>
                </div>
                <span className="text-[11px] text-slate-500">
                  {shop?.name ?? 'Store'}
                </span>
              </div>

              {(preview.intentType === 'sale' || preview.intentType === 'settlement') && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2.5 text-xs border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 block">Intent</span>
                    <span className="font-semibold text-slate-900 mt-0.5 block">
                      {formatSpecificIntentLabel(preview)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Customer</span>
                    <span className="font-semibold text-slate-900 mt-0.5 block truncate">
                      {preview.customerName || 'Not specified'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Amount</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                      {preview.totalAmount > 0 ? formatINR(preview.totalAmount) : 'Missing'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Received</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums mt-0.5 block">
                      {preview.totalAmount > 0 || preview.paidAmount > 0
                        ? `${formatINR(preview.paidAmount)} · ${formatPaymentModeLabel(
                            preview.paymentMode
                          )}`
                        : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Credit Remaining</span>
                    <span
                      className={`font-mono font-semibold tabular-nums mt-0.5 block ${
                        preview.intentType === 'settlement'
                          ? 'text-emerald-700'
                          : preview.udhaarAmount > 0
                            ? 'text-amber-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {preview.intentType === 'settlement'
                        ? `- ${formatINR(preview.paidAmount)}`
                        : formatINR(preview.udhaarAmount)}
                    </span>
                  </div>
                </div>
              )}

              {(preview.intentType === 'stock_in' ||
                preview.intentType === 'stock_adjustment') && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 text-xs border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 block">Product</span>
                    <span className="font-semibold text-slate-900 mt-0.5 block truncate">
                      {preview.structured?.inventoryAction?.productName ||
                        preview.structured?.products?.[0]?.name ||
                        'Not specified'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Current Stock</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                      {preview.structured?.inventoryAction?.currentStock !== null &&
                      preview.structured?.inventoryAction?.currentStock !== undefined
                        ? `${preview.structured.inventoryAction.currentStock} ${
                            preview.structured.inventoryAction.unit ?? ''
                          }`
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Requested Change</span>
                    <span
                      className={`font-mono font-semibold tabular-nums mt-0.5 block ${
                        preview.intentType === 'stock_in'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {preview.structured?.inventoryAction?.quantity
                        ? `${preview.intentType === 'stock_in' ? '+' : '-'}${
                            preview.structured.inventoryAction.quantity
                          } ${preview.structured.inventoryAction.unit ?? ''}`
                        : 'Missing'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Resulting Stock</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                      {preview.structured?.inventoryAction?.resultingStock !== null &&
                      preview.structured?.inventoryAction?.resultingStock !== undefined
                        ? `${preview.structured.inventoryAction.resultingStock} ${
                            preview.structured.inventoryAction.unit ?? ''
                          }`
                        : '—'}
                    </span>
                  </div>
                </div>
              )}

              {preview.intentType === 'expense' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 text-xs border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 block">Category</span>
                    <span className="font-semibold text-slate-900 mt-0.5 block truncate">
                      {preview.structured?.expense?.category || 'Select category'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Amount</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                      {preview.totalAmount > 0 ? formatINR(preview.totalAmount) : 'Missing'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Date</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 block">
                      {preview.structured?.expense?.date || 'Today'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Payment Mode</span>
                    <span className="font-semibold text-slate-900 mt-0.5 block">
                      {formatPaymentModeLabel(
                        preview.structured?.expense?.paymentMode ?? preview.paymentMode
                      )}
                    </span>
                  </div>
                </div>
              )}

              <ClarificationPanel
                preview={preview}
                isBusy={isParsing || isSaving}
                onResolveAmbiguousCustomer={onResolveAmbiguousCustomer}
                onResolveAmbiguousProduct={onResolveAmbiguousProduct}
                onSubmitFollowUp={(text) =>
                  handleAnalyzeCommand(text, { clearFollowUp: true }).then(() => undefined)
                }
                onEditCommandText={() => inputRef.current?.focus()}
              />

              {preview.intentType !== 'query' &&
                preview.intentType !== 'unsupported' &&
                (preview.assistantReply || conversationTurns.length > 0) && (
                  <div className="border-t border-slate-100 pt-3 space-y-2.5">
                    {conversationTurns.length > 2 && (
                      <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1 text-xs">
                        {conversationTurns.slice(0, -1).map((turn) => (
                          <div
                            key={turn.id}
                            className={
                              turn.role === 'user'
                                ? 'text-slate-500'
                                : 'text-slate-700 font-medium'
                            }
                          >
                            <span className="text-slate-400 mr-1.5">
                              {turn.role === 'user' ? 'You:' : 'VoiceDesk:'}
                            </span>
                            <span>{turn.text}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div
                      className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                        preview.contradictionDetected
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : preview.needsClarification
                            ? 'border-amber-200 bg-amber-50 text-amber-900'
                            : 'border-teal-200 bg-teal-50/70 text-slate-900'
                      }`}
                    >
                      <span className="font-semibold mr-1.5">VoiceDesk:</span>
                      <span>{preview.assistantReply || preview.confidenceNote}</span>
                    </div>

                    <div className="space-y-2">
                      {(preview.intentType === 'sale' ||
                        preview.intentType === 'settlement' ||
                        preview.intentType === 'expense') && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-slate-500 mr-1">Quick follow-up:</span>
                          <button
                            type="button"
                            disabled={isParsing || isSaving}
                            onClick={() =>
                              void handleAnalyzeCommand('Isko UPI kar do', {
                                clearFollowUp: true,
                              })
                            }
                            className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-500 hover:text-teal-800 transition-colors"
                          >
                            Isko UPI kar do
                          </button>
                          <button
                            type="button"
                            disabled={isParsing || isSaving}
                            onClick={() =>
                              void handleAnalyzeCommand('Cash kar do', {
                                clearFollowUp: true,
                              })
                            }
                            className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-500 hover:text-teal-800 transition-colors"
                          >
                            Cash kar do
                          </button>
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (followUpText.trim().length >= 3 && !isParsing && !isSaving) {
                            void handleAnalyzeCommand(followUpText, {
                              clearFollowUp: true,
                            });
                          }
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={followUpText}
                          onChange={(e) => setFollowUpText(e.target.value)}
                          placeholder='Follow up (e.g. "Isko UPI kar do" or "Total bill 1500 tha")'
                          disabled={isParsing || isSaving}
                          className="flex-1 rounded-lg border border-slate-200 bg-[#F8F8F6] px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={
                            isParsing || isSaving || followUpText.trim().length < 3
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap"
                        >
                          {isParsing ? 'Updating...' : 'Update'}
                        </button>
                      </form>
                    </div>
                  </div>
                )}
            </section>
          )}

          {/* Confirmation Safety Workbench (Routes by Intent) */}
          {workbenchPhase !== 'parsing' && (
            <div className="flex-1">
              {preview &&
              (preview.intentType === 'stock_in' ||
                preview.intentType === 'stock_adjustment' ||
                preview.intentType === 'expense' ||
                preview.intentType === 'query' ||
                preview.intentType === 'unsupported') &&
              (workbenchPhase === 'preview' ||
                (workbenchPhase === 'receipt' &&
                  Boolean(inventoryReceipt || expenseReceipt))) ? (
                <CommandPreview
                  preview={preview}
                  inventory={inventory}
                  isSaving={isSaving}
                  saveError={saveError}
                  inventoryReceipt={inventoryReceipt}
                  expenseReceipt={expenseReceipt}
                  onConfirmInventoryAdjustment={onConfirmInventoryAdjustment}
                  onConfirmExpense={onConfirmExpense}
                  onResolveAmbiguousProduct={onResolveAmbiguousProduct}
                  onDiscard={handleCancelCurrentCommand}
                  onRecordAnother={onRecordAnother}
                  onSwitchToManualSale={() => onOpenManualEntry()}
                  onNavigateTab={onNavigateTab}
                />
              ) : (
                <TransactionWorkbench
                  phase={workbenchPhase}
                  preview={preview}
                  parseError={parseError}
                  saveError={saveError}
                  isSaving={isSaving}
                  receiptResult={receiptResult}
                  shop={shop}
                  customers={customers}
                  onApproveAndSave={onApproveAndSave}
                  onDiscard={handleCancelCurrentCommand}
                  onRetryParse={onRetryParse}
                  onSwitchToManual={() => onOpenManualEntry()}
                  onRecordAnother={onRecordAnother}
                  onResolveAmbiguousCustomer={onResolveAmbiguousCustomer}
                  onViewLedger={onViewLedger}
                  onViewDashboard={() => onNavigateTab('overview')}
                  onReverseTransaction={onReverseTransaction}
                  isReversing={isReversing}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Scope & Safety Disclosure Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex items-center gap-2 font-medium text-slate-800">
          <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
          <span>
            Supported voice commands: Sales &amp; Udhaar, Khata payments, Stock additions &amp; reductions, Shop expenses, and Live ledger queries — always confirmation-gated.
          </span>
        </div>
        <span className="text-slate-500">
          Full catalog &amp; new SKUs in{' '}
          <button
            type="button"
            onClick={() => onNavigateTab('inventory')}
            className="text-teal-700 font-medium hover:underline"
          >
            Inventory
          </button>
        </span>
      </div>

      {/* Bottom Row: 8. Recent Commands (Filtered + Persisted) + Customer & Rate Lookup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          ref={historySectionRef}
          aria-label="Recent Commands"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Recent Commands
              </h3>
              {isDemoDataset && (
                <span className="font-mono text-[10px] font-semibold text-amber-700">
                  DEMO
                </span>
              )}
            </div>

            <div
              role="group"
              aria-label="Filter recent commands"
              className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'ready', label: 'Ready' },
                  { id: 'clarification', label: 'Clarify' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'cancelled', label: 'Cancelled' },
                  { id: 'failed', label: 'Failed' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={historyFilter === f.id}
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                    historyFilter === f.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <AlertCircle className="h-5 w-5 text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-800">
                No {historyFilter === 'all' ? '' : `${historyFilter} `}commands yet
              </p>
              <p className="text-[11px] text-slate-500">
                Spoken or typed commands appear here with their outcome and click-to-review
                details.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {filteredHistory.map((item) => {
                const statusColor =
                  item.status === 'completed'
                    ? 'text-emerald-700'
                    : item.status === 'ready'
                      ? 'text-teal-700'
                      : item.status === 'failed'
                        ? 'text-red-700'
                        : item.status === 'cancelled'
                          ? 'text-slate-500'
                          : item.status === 'processing'
                            ? 'text-sky-700'
                            : 'text-amber-700';
                const statusLabel =
                  item.status === 'completed'
                    ? 'Completed'
                    : item.status === 'ready'
                      ? 'Ready for confirmation'
                      : item.status === 'failed'
                        ? 'Failed'
                        : item.status === 'cancelled'
                          ? 'Cancelled'
                          : item.status === 'processing'
                            ? 'Processing'
                            : 'Needs clarification';
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeCommandText(item.command);
                        if (item.preview) {
                          onReviewPreview(item.preview);
                        } else {
                          inputRef.current?.focus();
                        }
                      }}
                      className="w-full px-5 py-3 text-left hover:bg-slate-50 transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-teal-700 truncate">
                          {item.intent} · {item.outcome}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.isDemo && (
                            <span className="font-mono text-[10px] text-amber-700">
                              Demo
                            </span>
                          )}
                          <span className={`text-[11px] font-medium ${statusColor}`}>
                            {statusLabel}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatShortTime(item.timestamp)}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 line-clamp-1">
                        “{item.command}”
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-label="Customer Khata Context"
          className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Customer Khata
            </h3>
            <span className="text-xs text-slate-500">Click to insert</span>
          </div>
          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {customers.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChangeCommandText(`${c.name} ko `);
                    inputRef.current?.focus();
                  }}
                  className="w-full px-5 py-2.5 flex items-center justify-between text-left text-sm hover:bg-slate-50 transition-colors"
                >
                  <span className="font-medium text-slate-900 truncate pr-2">
                    {c.name}
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      c.outstandingUdhaar > 0
                        ? 'text-amber-700 font-semibold'
                        : 'text-emerald-700'
                    }`}
                  >
                    {c.outstandingUdhaar > 0
                      ? `Due ${formatINR(c.outstandingUdhaar)}`
                      : 'Settled'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-label="Item Rates Reference"
          className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Item Rates
            </h3>
            <span className="text-xs text-slate-500">Catalog</span>
          </div>
          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {inventory.map((item) => (
              <li
                key={item.id}
                className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-medium text-slate-900 truncate">{item.name}</span>
                <span className="font-mono font-semibold text-slate-700 tabular-nums shrink-0">
                  {formatINR(item.unitPrice)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
