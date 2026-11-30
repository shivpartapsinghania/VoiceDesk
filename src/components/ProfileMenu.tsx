import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Globe,
  LogOut,
  PanelLeft,
  Settings,
  Sparkles,
  Store,
  Sun,
} from 'lucide-react';
import type { BusinessRole, ShopProfile, VoiceLocale } from '../types/voicedesk.ts';
import type { NavTab } from './Sidebar.tsx';

interface ProfileMenuProps {
  shop: ShopProfile | null;
  userEmail?: string | null;
  userRole?: BusinessRole | null;
  isDemoDataset?: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onChangeVoiceLang?: (lang: VoiceLocale) => Promise<void>;
  onNavigateTab: (tab: NavTab) => void;
  onClearDemoData?: () => void;
  onSignOut?: () => void;
  externalCloseSignal?: number;
  onOpenChange?: (open: boolean) => void;
}

export function ProfileMenu({
  shop,
  userEmail,
  userRole,
  isDemoDataset = false,
  sidebarCollapsed,
  onToggleSidebar,
  onChangeVoiceLang,
  onNavigateTab,
  onClearDemoData,
  onSignOut,
  externalCloseSignal = 0,
  onOpenChange,
}: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const [updatingLang, setUpdatingLang] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (externalCloseSignal > 0) {
      setOpen(false);
    }
  }, [externalCloseSignal]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const ownerName = shop?.ownerName || 'Ramesh Sharma';
  const initials = ownerName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'VO';

  const canManageBusiness = !userRole || userRole === 'owner' || userRole === 'manager';
  const currentLang: VoiceLocale = shop?.voiceLang === 'hi-IN' ? 'hi-IN' : 'en-IN';

  const handleLanguageSwitch = async (nextLang: VoiceLocale) => {
    if (!onChangeVoiceLang || !canManageBusiness || nextLang === currentLang || updatingLang) {
      return;
    }
    setUpdatingLang(true);
    try {
      await onChangeVoiceLang(nextLang);
    } finally {
      setUpdatingLang(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) onOpenChange?.(true);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Open user profile and preferences menu"
        className={`h-9 sm:h-10 inline-flex items-center gap-2 rounded-lg px-1.5 sm:px-2 transition-colors focus-visible:outline-2 focus-visible:outline-teal-600 ${
          open ? 'bg-slate-100' : 'hover:bg-slate-100'
        }`}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white text-[11px] font-semibold tracking-tight shrink-0">
          {initials}
        </span>
        <span className="hidden lg:block text-left min-w-0 max-w-[110px]">
          <span className="block text-xs font-medium text-slate-800 truncate leading-tight">
            {ownerName}
          </span>
        </span>
        <ChevronDown className="hidden lg:block h-3.5 w-3.5 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Profile and Workspace Preferences"
          className="vd-animate-popover absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden z-50"
        >
          {/* User Identity Card */}
          <div className="px-4 py-3.5 bg-[#F8F8F6] border-b border-slate-200 flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white text-xs font-semibold shrink-0">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 truncate">{ownerName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {userEmail || shop?.name || 'Sharma General Store'}
              </p>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-600">
                <span className="capitalize font-medium text-teal-700">
                  {userRole || 'owner'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{shop?.name ?? 'Sharma General Store'}</span>
              </div>
            </div>
          </div>

          {/* Account & Business Navigation */}
          <div className="p-1.5 space-y-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNavigateTab('settings');
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Store className="h-3.5 w-3.5 text-slate-400" />
                <span>Business Settings</span>
              </span>
              <span className="text-[11px] text-slate-400">Profile & GSTIN</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNavigateTab('activity');
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-slate-400" />
                <span>Activity Center</span>
              </span>
              <span className="text-[11px] text-slate-400">Audit log</span>
            </button>
          </div>

          {/* Live Preferences Section */}
          <div className="px-3 py-2.5 border-t border-slate-100 space-y-2.5">
            <p className="text-[10px] font-semibold tracking-wider text-slate-400">
              PREFERENCES
            </p>

            {/* Speech Language Preference */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Globe className="h-3.5 w-3.5 text-slate-400" />
                  <span>Voice Dictation</span>
                </span>
                {!canManageBusiness && (
                  <span className="text-[10px] text-slate-400">Owner only</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  disabled={!canManageBusiness || updatingLang}
                  onClick={() => void handleLanguageSwitch('en-IN')}
                  className={`py-1 px-2 rounded-md text-[11px] font-medium transition-colors disabled:opacity-60 ${
                    currentLang === 'en-IN'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hinglish / EN
                </button>
                <button
                  type="button"
                  disabled={!canManageBusiness || updatingLang}
                  onClick={() => void handleLanguageSwitch('hi-IN')}
                  className={`py-1 px-2 rounded-md text-[11px] font-medium transition-colors disabled:opacity-60 ${
                    currentLang === 'hi-IN'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hindi (hi-IN)
                </button>
              </div>
            </div>

            {/* Sidebar Layout Toggle */}
            <button
              type="button"
              onClick={onToggleSidebar}
              className="hidden md:flex w-full items-center justify-between px-2 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <PanelLeft className="h-3.5 w-3.5 text-slate-400" />
                <span>Sidebar Mode</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {sidebarCollapsed ? 'Compact' : 'Expanded'}
              </span>
            </button>

            {/* Honest Theme Status */}
            <div
              aria-disabled="true"
              className="flex items-center justify-between px-2 py-1.5 rounded-lg text-xs text-slate-500 bg-[#F8F8F6]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sun className="h-3.5 w-3.5 text-slate-400" />
                <span>Workspace Theme</span>
              </span>
              <span className="text-[11px] text-slate-500">Light · Dark N/A</span>
            </div>
          </div>

          {/* Demo Data & Sign Out */}
          <div className="p-1.5 border-t border-slate-100 space-y-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNavigateTab('settings');
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2 transition-colors"
            >
              <Settings className="h-3.5 w-3.5 text-slate-400" />
              <span>All Store Preferences</span>
            </button>

            {isDemoDataset && onClearDemoData && canManageBusiness && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onClearDemoData();
                }}
                className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-amber-700 hover:bg-amber-50 flex items-center gap-2 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                <span>Clear Sample Demo Data</span>
              </button>
            )}

            {onSignOut && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSignOut();
                }}
                className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
