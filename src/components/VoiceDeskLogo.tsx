interface VoiceDeskLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showTagline?: boolean;
  darkSurface?: boolean;
  className?: string;
}

export function VoiceDeskLogo({
  size = 'md',
  showWordmark = true,
  showTagline = false,
  darkSurface = false,
  className = '',
}: VoiceDeskLogoProps) {
  const boxSize =
    size === 'sm' ? 'h-7 w-7 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-xl' : 'h-8 w-8 rounded-lg';

  const wordmarkClass =
    size === 'lg'
      ? 'text-xl font-bold tracking-tight'
      : size === 'sm'
        ? 'text-base font-bold tracking-tight'
        : 'text-[17px] font-bold tracking-tight';

  return (
    <span className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <span
        className={`relative inline-flex items-center justify-center shrink-0 bg-[#0F172A] ring-1 ring-inset ring-slate-700/80 shadow-xs ${boxSize}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" fill="none" className="w-[72%] h-[72%]">
          {/* Conversational ledger frame */}
          <path
            d="M6.5 8.5C6.5 7.39543 7.39543 6.5 8.5 6.5H23.5C24.6046 6.5 25.5 7.39543 25.5 8.5V19.5C25.5 20.6046 24.6046 21.5 23.5 21.5H14.5L9.5 25.5V21.5H8.5C7.39543 21.5 6.5 20.6046 6.5 19.5V8.5Z"
            fill="#172136"
            stroke="#334155"
            strokeWidth="1.25"
          />
          {/* Balanced acoustic ledger bars */}
          <rect x="11" y="12" width="2.2" height="5" rx="1.1" fill="#F8FAFC" />
          <rect x="14.9" y="9.75" width="2.2" height="9.5" rx="1.1" fill="#2DD4BF" />
          <rect x="18.8" y="11.25" width="2.2" height="6.5" rx="1.1" fill="#F8FAFC" />
        </svg>
      </span>

      {showWordmark && (
        <span className="min-w-0 text-left leading-none">
          <span
            className={`block font-display whitespace-nowrap ${wordmarkClass} ${
              darkSurface ? 'text-white' : 'text-slate-900'
            }`}
          >
            VoiceDesk
          </span>
          {showTagline && (
            <span
              className={`block mt-1 text-[11px] font-normal tracking-normal truncate ${
                darkSurface ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Your shop. Your voice. Your intelligence.
            </span>
          )}
        </span>
      )}
    </span>
  );
}
