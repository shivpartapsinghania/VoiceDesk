import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  ShieldAlert,
} from 'lucide-react';

export type VoiceStudioState =
  | 'IDLE'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'UNDERSTANDING'
  | 'REVIEW'
  | 'CLARIFICATION'
  | 'SAVING'
  | 'SUCCESS'
  | 'PERMISSION_DENIED'
  | 'MIC_UNAVAILABLE'
  | 'ERROR';

interface VoiceOrbProps {
  state: VoiceStudioState;
  audioLevel: number; // 0..1 normalized (real audio only)
  waveformBars: number[]; // 24 bars 0..1 (real audio only)
  hasRealAudio: boolean;
  onOrbClick: () => void;
}

const STATE_COPY: Record<
  VoiceStudioState,
  { cue: string; label: string; sublabel: string; ringColor: string; coreBg: string }
> = {
  IDLE: {
    cue: 'Standby',
    label: 'Tap to speak',
    sublabel:
      'Try saying: Mohan ko 1200 rupaye ka samaan diya, 700 cash mila, baaki udhaar.',
    ringColor: 'border-[#2B3B59]',
    coreBg: 'bg-[#172136] text-teal-400',
  },
  LISTENING: {
    cue: 'Active Capture',
    label: 'Listening...',
    sublabel: 'Speak naturally — recognized words appear below in real time',
    ringColor: 'border-teal-400/75',
    coreBg: 'bg-teal-500 text-slate-950',
  },
  TRANSCRIBING: {
    cue: 'Speech to Text',
    label: 'Transcribing speech...',
    sublabel: 'Converting captured audio into an editable transcript',
    ringColor: 'border-teal-400/55',
    coreBg: 'bg-[#172136] text-teal-300',
  },
  UNDERSTANDING: {
    cue: 'AI Interpretation',
    label: 'Understanding your command...',
    sublabel:
      'Extracting customer, financial figures, payment mode & matching khata',
    ringColor: 'border-teal-400/65',
    coreBg: 'bg-[#172136] text-teal-300',
  },
  REVIEW: {
    cue: 'Command Recognized',
    label: 'Ready for Confirmation',
    sublabel: 'Edit transcript or verify financial details before saving',
    ringColor: 'border-teal-400/80',
    coreBg: 'bg-teal-600/20 text-teal-300',
  },
  CLARIFICATION: {
    cue: 'Needs Details',
    label: 'Clarification Needed',
    sublabel: 'Resolve missing or ambiguous fields before saving',
    ringColor: 'border-amber-400/80',
    coreBg: 'bg-amber-500/15 text-amber-300',
  },
  SAVING: {
    cue: 'Posting Entry',
    label: 'Saving to Ledger...',
    sublabel: 'Recording atomic transaction & updating customer khata',
    ringColor: 'border-emerald-400/70',
    coreBg: 'bg-[#172136] text-emerald-300',
  },
  SUCCESS: {
    cue: 'Confirmed & Saved',
    label: 'Transaction Saved',
    sublabel: 'Customer ledger updated and receipt generated',
    ringColor: 'border-emerald-400/80',
    coreBg: 'bg-emerald-500/20 text-emerald-300',
  },
  PERMISSION_DENIED: {
    cue: 'Permission Blocked',
    label: 'Microphone Access Denied',
    sublabel: 'Allow microphone permission in browser settings or type below',
    ringColor: 'border-amber-400/80',
    coreBg: 'bg-amber-500/15 text-amber-300',
  },
  MIC_UNAVAILABLE: {
    cue: 'Audio Unsupported',
    label: 'Microphone Unavailable',
    sublabel: 'Speech capture is unavailable here — type or use external dictation',
    ringColor: 'border-slate-500/70',
    coreBg: 'bg-[#172136] text-slate-300',
  },
  ERROR: {
    cue: 'Attention Required',
    label: 'Could Not Process Command',
    sublabel: 'Your transcript is preserved below to edit or retry',
    ringColor: 'border-red-400/80',
    coreBg: 'bg-red-500/15 text-red-300',
  },
};

export function VoiceOrb({
  state,
  audioLevel,
  waveformBars,
  hasRealAudio,
  onOrbClick,
}: VoiceOrbProps) {
  const meta = STATE_COPY[state];
  const isProcessing =
    state === 'TRANSCRIBING' || state === 'UNDERSTANDING' || state === 'SAVING';
  const isListening = state === 'LISTENING';
  const isIdle = state === 'IDLE';

  const outerScale = isListening && hasRealAudio ? 1 + audioLevel * 0.14 : 1;
  const midScale = isListening && hasRealAudio ? 1 + audioLevel * 0.08 : 1;

  const renderCoreIcon = () => {
    if (isProcessing) return <Loader2 className="h-7 w-7 animate-spin" />;
    if (state === 'SUCCESS') return <CheckCircle2 className="h-7 w-7" />;
    if (state === 'CLARIFICATION') return <HelpCircle className="h-7 w-7" />;
    if (state === 'PERMISSION_DENIED') return <ShieldAlert className="h-7 w-7" />;
    if (state === 'MIC_UNAVAILABLE') return <MicOff className="h-7 w-7" />;
    if (state === 'ERROR') return <AlertCircle className="h-7 w-7" />;
    return <Mic className="h-7 w-7" />;
  };

  return (
    <div className="flex flex-col items-center justify-center gap-4 sm:gap-5 py-1 sm:py-3">
      {/* Acoustic Orb Assembly */}
      <div className="relative flex items-center justify-center h-40 w-40 sm:h-44 sm:w-44">
        {isListening && (
          <div
            aria-hidden="true"
            className="vd-orb-ripple absolute inset-4 rounded-full border border-teal-400/50"
          />
        )}

        <div
          aria-hidden="true"
          style={
            isListening && hasRealAudio ? { transform: `scale(${outerScale})` } : undefined
          }
          className={`absolute inset-2 rounded-full border transition-transform duration-150 ${meta.ringColor} ${
            isIdle ? 'vd-orb-breathe' : 'opacity-55'
          }`}
        />

        <svg
          viewBox="0 0 180 180"
          aria-hidden="true"
          className={`absolute inset-0 h-full w-full ${
            isProcessing ? 'animate-[spin_6s_linear_infinite]' : ''
          }`}
        >
          <circle
            cx="90"
            cy="90"
            r="84"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="3 7"
            className={
              state === 'CLARIFICATION' || state === 'PERMISSION_DENIED'
                ? 'text-amber-400/50'
                : state === 'ERROR'
                  ? 'text-red-400/50'
                  : state === 'SUCCESS'
                    ? 'text-emerald-400/50'
                    : state === 'MIC_UNAVAILABLE'
                      ? 'text-slate-500/40'
                      : 'text-teal-400/35'
            }
          />
        </svg>

        <div
          aria-hidden="true"
          style={{ transform: `scale(${midScale})` }}
          className={`absolute inset-7 rounded-full border bg-[#111B2E]/90 transition-all duration-200 ${meta.ringColor}`}
        />

        <button
          type="button"
          onClick={onOrbClick}
          aria-label={isListening ? 'Stop recording' : 'Tap to speak'}
          className={`relative z-10 h-20 w-20 sm:h-24 sm:w-24 rounded-full border border-white/10 shadow-inner flex items-center justify-center transition-all duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-400 ${meta.coreBg} hover:brightness-110`}
        >
          {renderCoreIcon()}
        </button>
      </div>

      {/* Accessible Live State Label */}
      <div role="status" aria-live="polite" className="text-center space-y-1 px-2">
        <p className="text-[11px] font-mono uppercase tracking-wider text-teal-300">
          {meta.cue}
        </p>
        <p className="font-display text-base sm:text-lg font-semibold text-white">
          {meta.label}
        </p>
        <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
          {meta.sublabel}
        </p>
      </div>

      {/* Honest Audio Waveform Meter (live levels ONLY when real analyser input is active) */}
      <div className="w-full max-w-xs space-y-1.5">
        <div
          className="h-10 flex items-center justify-center gap-1 px-3 rounded-lg bg-[#172136] border border-[#26334D]"
          aria-hidden="true"
        >
          {waveformBars.map((val, i) => {
            const heightPct =
              isListening && hasRealAudio
                ? Math.max(14, Math.min(92, Math.round(val * 100)))
                : isListening
                  ? 26
                  : 14;
            return (
              <span
                key={i}
                style={{ height: `${heightPct}%` }}
                className={`w-1 rounded-full transition-[height,background-color] duration-150 ${
                  isListening && hasRealAudio
                    ? 'bg-teal-400'
                    : isListening
                      ? 'bg-teal-400/60'
                      : isProcessing
                        ? 'bg-teal-500/45'
                        : state === 'CLARIFICATION' || state === 'PERMISSION_DENIED'
                          ? 'bg-amber-400/50'
                          : state === 'ERROR'
                            ? 'bg-red-400/50'
                            : 'bg-slate-600/60'
                }`}
              />
            );
          })}
        </div>
        <p className="text-center text-[11px] text-slate-400">
          {isListening
            ? hasRealAudio
              ? 'Live microphone audio level'
              : 'Speech capture active (live audio meter unavailable)'
            : isProcessing
              ? 'Analyzing command context'
              : state === 'PERMISSION_DENIED'
                ? 'Microphone blocked — manual typing active'
                : state === 'MIC_UNAVAILABLE'
                  ? 'No browser speech API — manual typing active'
                  : 'Microphone standby'}
        </p>
      </div>
    </div>
  );
}
