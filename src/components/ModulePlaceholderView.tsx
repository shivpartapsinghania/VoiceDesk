import { ArrowLeft, Compass, Mic } from 'lucide-react';

interface ModulePlaceholderViewProps {
  routeName: string;
  onReturnHome: () => void;
  onOpenVoiceStudio: () => void;
}

export function ModulePlaceholderView({
  routeName,
  onReturnHome,
  onOpenVoiceStudio,
}: ModulePlaceholderViewProps) {
  return (
    <section
      aria-label="Module Availability Notice"
      className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
    >
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-lg bg-[#F8F8F6] border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
          <Compass className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs font-medium text-teal-700">Workspace Route</p>
          <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
            {routeName ? `“${routeName}” is not built yet` : 'Module not available'}
          </h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            This workspace view is not part of the active VoiceDesk release. All live billing, Digital Khata, Inventory, Business Insights, and Activity Center workflows remain available from the sidebar.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onReturnHome}
          className="vd-pressable inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Command Center</span>
        </button>
        <button
          type="button"
          onClick={onOpenVoiceStudio}
          className="vd-pressable inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <Mic className="h-3.5 w-3.5 text-teal-600" />
          <span>Open Voice AI Studio</span>
        </button>
      </div>
    </section>
  );
}
