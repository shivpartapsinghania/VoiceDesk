import { AlertCircle, CheckCircle2, Circle, Loader2 } from 'lucide-react';
import type { ProcessingStageState } from '../../types/voicedesk.ts';

interface ProcessingPipelineProps {
  stages: ProcessingStageState[];
  isRunning: boolean;
}

export function ProcessingPipeline({
  stages,
  isRunning,
}: ProcessingPipelineProps) {
  if (!isRunning && stages.length === 0) return null;

  return (
    <section
      aria-label="AI Command Processing Stages"
      aria-live="polite"
      className="vd-animate-view bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <h3 className="font-display text-sm font-semibold text-slate-900">
          Command Intelligence Pipeline
        </h3>
        <span className="font-mono text-[11px] text-slate-500">
          {isRunning ? 'Live server progress' : 'Completed'}
        </span>
      </div>

      <ol className="space-y-2.5">
        {stages.map((stage, index) => {
          const isDone = stage.status === 'done';
          const isActive = stage.status === 'active';
          const isError = stage.status === 'error';

          return (
            <li
              key={stage.id}
              className="flex items-start gap-3 text-xs"
            >
              <span className="mt-0.5 shrink-0">
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 text-teal-600 animate-spin" />
                ) : isError ? (
                  <AlertCircle className="h-4 w-4 text-red-600" />
                ) : (
                  <Circle className="h-4 w-4 text-slate-300" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`font-medium ${
                    isError
                      ? 'text-red-700'
                      : isActive
                        ? 'text-slate-900'
                        : isDone
                          ? 'text-slate-800'
                          : 'text-slate-400'
                  }`}
                >
                  {index + 1}. {stage.label}
                </p>
                {stage.detail && (
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {stage.detail}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
