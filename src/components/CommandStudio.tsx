import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, PenLine, Sparkles, Square, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { VoiceLocale } from '../types/voicedesk.ts';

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

const EXAMPLE_COMMANDS = [
  {
    label: 'Partial Cash + Udhaar (Mohan)',
    text: 'Mohan ko 1200 rupaye ka samaan diya, 700 cash mila, baaki udhaar mein daal do.',
  },
  {
    label: 'UPI Partial Payment (Sunita)',
    text: 'Sunita Devi ko 850 ka atta aur tel diya, 500 UPI se mila, baaki udhaar.',
  },
  {
    label: 'Udhaar Collection / Settlement',
    text: 'Vikram Patel ne 400 rupaye puraane udhaar ke cash mein wapas diye.',
  },
];

interface CommandStudioProps {
  commandText: string;
  onChangeCommandText: (value: string) => void;
  onParseCommand: (text: string) => void;
  onOpenManualEntry: () => void;
  isParsing: boolean;
  voiceLang?: VoiceLocale;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function CommandStudio({
  commandText,
  onChangeCommandText,
  onParseCommand,
  onOpenManualEntry,
  isParsing,
  voiceLang = 'en-IN',
  inputRef,
}: CommandStudioProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [recognitionMode, setRecognitionMode] = useState<'speech' | 'audio' | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const baseCommandBeforeSpeechRef = useRef<string>('');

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
    };
  }, []);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const stopRecording = () => {
    if (recognitionMode === 'speech' && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
      setRecognitionMode(null);
      return;
    }

    if (recognitionMode === 'audio' && mediaRecorderRef.current) {
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      setRecognitionMode(null);
    }
  };

  const startAudioFallbackRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError(
        'Microphone recording is not supported in this browser. Type your command or pick a sample below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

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

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });

        if (blob.size < 500) {
          setVoiceError('Recording was too short. Speak clearly and try again.');
          return;
        }

        setIsTranscribing(true);
        setVoiceError(null);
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
          if (!res.ok || !data.transcript) {
            throw new Error(data.error || 'Could not transcribe audio.');
          }
          onChangeCommandText(data.transcript);
        } catch (err) {
          setVoiceError(
            err instanceof Error ? err.message : 'Unable to transcribe audio recording.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setRecognitionMode('audio');
      setIsRecording(true);
      setVoiceError(null);
    } catch {
      setVoiceError(
        'Microphone access was blocked or unavailable. Allow microphone permission or type your command.'
      );
    }
  };

  const startVoiceCapture = () => {
    setVoiceError(null);
    const w = window as SpeechRecognitionWindow;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = voiceLang;
        rec.continuous = true;
        rec.interimResults = true;
        baseCommandBeforeSpeechRef.current = commandText.trim();

        rec.onresult = (event) => {
          let fullTranscript = '';
          for (let i = 0; i < event.results.length; i++) {
            fullTranscript += event.results[i][0].transcript;
          }
          const prefix = baseCommandBeforeSpeechRef.current;
          const combined = prefix ? `${prefix} ${fullTranscript.trim()}` : fullTranscript.trim();
          onChangeCommandText(combined);
        };

        rec.onerror = (event) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setVoiceError(
              'Microphone permission denied. Please enable microphone access in your browser.'
            );
          } else if (event.error === 'network' || event.error === 'audio-capture') {
            setIsRecording(false);
            setRecognitionMode(null);
            void startAudioFallbackRecording();
            return;
          } else if (event.error !== 'aborted') {
            setVoiceError(`Voice recognition stopped (${event.error}). Try typing or recording again.`);
          }
          setIsRecording(false);
          setRecognitionMode(null);
        };

        rec.onend = () => {
          setIsRecording(false);
          setRecognitionMode(null);
        };

        recognitionRef.current = rec;
        rec.start();
        setRecognitionMode('speech');
        setIsRecording(true);
        return;
      } catch {
        // fallback to audio recording
      }
    }

    void startAudioFallbackRecording();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRecording) {
      stopRecording();
    }
    if (commandText.trim().length >= 3) {
      onParseCommand(commandText.trim());
    }
  };

  return (
    <section
      aria-label="Voice and Natural Language Command Studio"
      className="vd-voice-surface rounded-xl border p-4 sm:p-6 flex flex-col justify-between gap-6"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Voice AI Command Studio
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Speak a sale or khata repayment in Hindi, Hinglish, or English ({voiceLang === 'hi-IN' ? 'Hindi' : 'English / Hinglish'} active).
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenManualEntry}
            className="vd-pressable inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-400"
          >
            <PenLine className="h-3.5 w-3.5" />
            <span>Manual Entry</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="relative">
            <label htmlFor="voicedesk-command-input" className="sr-only">
              Sales or khata command input
            </label>
            <textarea
              ref={inputRef}
              id="voicedesk-command-input"
              rows={4}
              value={commandText}
              onChange={(e) => onChangeCommandText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  if (commandText.trim().length >= 3 && !isParsing) {
                    onParseCommand(commandText.trim());
                  }
                }
              }}
              placeholder='e.g. "Mohan ko 1200 rupaye ka samaan diya, 700 cash mila, baaki udhaar mein daal do."'
              className="w-full rounded-xl border border-[#26334D] bg-[#172136] px-4 py-3.5 pr-10 text-base text-slate-50 placeholder:text-slate-400 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-400/20 transition-colors resize-none"
              disabled={isParsing || isTranscribing}
            />
            {commandText.length > 0 && !isParsing && !isTranscribing && (
              <button
                type="button"
                onClick={() => onChangeCommandText('')}
                className="absolute top-3 right-3 p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-700/70 transition-colors"
                aria-label="Clear command text"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {voiceError && (
            <div
              role="alert"
              className="vd-animate-view flex items-start gap-2 rounded-lg border border-red-400/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200"
            >
              <MicOff className="h-4 w-4 shrink-0 mt-0.5 text-red-300" />
              <span>{voiceError}</span>
            </div>
          )}

          {isTranscribing && (
            <div className="vd-animate-view flex items-center gap-2 rounded-lg border border-teal-500/40 bg-teal-950/50 px-3.5 py-2.5 text-xs text-teal-200">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>Transcribing your voice recording...</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startVoiceCapture}
                  disabled={isParsing || isTranscribing}
                  className="vd-pressable flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-[#26334D] bg-[#172136] text-sm font-medium text-slate-100 hover:bg-slate-800 hover:border-slate-500 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-400"
                >
                  <Mic className="h-4 w-4 text-teal-400" />
                  <span>Speak Command</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="vd-pressable flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-red-400/50 bg-red-950/70 text-sm font-medium text-red-200 hover:bg-red-900/70 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-red-400"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop Listening ({formatTimer(recordingSeconds)})</span>
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={isParsing || isTranscribing || commandText.trim().length < 3}
              className="vd-pressable w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-teal-500 text-sm font-semibold text-slate-950 hover:bg-teal-400 disabled:bg-slate-800 disabled:text-slate-500 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-300"
            >
              {isParsing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Preview Entry</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <div className="border-t border-[#26334D] pt-4 space-y-2.5">
        <p className="text-xs font-medium text-slate-400">Sample retail commands</p>
        <div className="flex flex-col gap-2">
          {EXAMPLE_COMMANDS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              disabled={isParsing || isRecording || isTranscribing}
              onClick={() => {
                onChangeCommandText(sample.text);
                onParseCommand(sample.text);
              }}
              className="group text-left rounded-lg border border-[#26334D] bg-[#172136] hover:border-teal-500/60 hover:bg-[#1B2842] px-3.5 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-teal-400"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-200 group-hover:text-teal-300">
                  {sample.label}
                </span>
                <span className="text-xs text-teal-400 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                  Run
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">{sample.text}</p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
