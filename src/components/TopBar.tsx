import { useMemo, useState } from 'react';
import { Menu, Mic, Search } from 'lucide-react';
import type {
  ActivityEvent,
  BusinessRole,
  Customer,
  InventoryItem,
  ShopProfile,
  VoiceLocale,
} from '../types/voicedesk.ts';
import { NotificationCenter } from './NotificationCenter.tsx';
import { ProfileMenu } from './ProfileMenu.tsx';
import type { NavTab } from './Sidebar.tsx';
import { VoiceDeskLogo } from './VoiceDeskLogo.tsx';

interface TopBarProps {
  activeTab: NavTab;
  pageTitle: string;
  businessId?: string | null;
  shop: ShopProfile | null;
  userEmail?: string | null;
  userRole?: BusinessRole | null;
  isDemoDataset?: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onChangeVoiceLang?: (lang: VoiceLocale) => Promise<void>;
  onClearDemoData?: () => void;
  onSignOut?: () => void;
  customers: Customer[];
  inventory: InventoryItem[];
  activities: ActivityEvent[];
  onOpenMobileMenu: () => void;
  onOpenCommandPalette: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onSelectCustomer: (customerId: string) => void;
  onTriggerVoiceShortcut: () => void;
}

export function TopBar({
  activeTab,
  pageTitle,
  businessId,
  shop,
  userEmail,
  userRole,
  isDemoDataset,
  sidebarCollapsed,
  onToggleSidebar,
  onChangeVoiceLang,
  onClearDemoData,
  onSignOut,
  customers,
  inventory,
  activities,
  onOpenMobileMenu,
  onOpenCommandPalette,
  onNavigateTab,
  onSelectCustomer,
  onTriggerVoiceShortcut,
}: TopBarProps) {
  const [notifCloseSignal, setNotifCloseSignal] = useState(0);
  const [profileCloseSignal, setProfileCloseSignal] = useState(0);

  const shortcutHint = useMemo(() => {
    if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform)) {
      return '⌘K';
    }
    return 'Ctrl K';
  }, []);

  const sectionLabel = ['overview', 'voice-studio', 'transactions'].includes(activeTab)
    ? 'Workspace'
    : ['khata', 'inventory', 'insights'].includes(activeTab)
      ? 'Business'
      : 'System';

  return (
    <header className="h-[52px] md:h-14 lg:h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200/90 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-6 sticky top-0 z-30 print:hidden">
      {/* Zone 1: Mobile Brand/Drawer Trigger + Breadcrumb Context */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="md:hidden h-10 w-10 -ml-1 inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600 shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="md:hidden shrink-0">
          <VoiceDeskLogo size="sm" showWordmark={false} />
        </div>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
            {sectionLabel}
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-sm sm:text-[15px] font-semibold text-slate-900 truncate">
            {pageTitle}
          </h1>
          {shop?.name && (
            <span className="hidden xl:inline-flex items-center gap-2 text-xs text-slate-400 min-w-0">
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[180px]">{shop.name}</span>
            </span>
          )}
        </nav>
      </div>

      {/* Zone 2: Global Search & Command Palette Trigger */}
      <div className="hidden md:flex flex-1 max-w-md justify-center">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg border border-slate-200 bg-[#F8F8F6]/80 hover:bg-white hover:border-slate-300 text-xs text-slate-500 transition-colors focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span className="truncate">Search customers, receipts, stock, or actions...</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-500 border border-slate-200 bg-white px-1.5 py-0.5 rounded shrink-0">
            {shortcutHint}
          </kbd>
        </button>
      </div>

      {/* Zone 3: Quick Search (mobile), Notification Center, Profile Menu, Voice AI Quick Access */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
          aria-label="Open global search and command palette"
        >
          <Search className="h-4.5 w-4.5" />
        </button>

        <NotificationCenter
          businessId={businessId}
          isDemoDataset={isDemoDataset}
          customers={customers}
          inventory={inventory}
          activities={activities}
          onNavigateTab={onNavigateTab}
          onSelectCustomer={onSelectCustomer}
          externalCloseSignal={notifCloseSignal}
          onOpenChange={(isOpen) => {
            if (isOpen) setProfileCloseSignal((n) => n + 1);
          }}
        />

        <ProfileMenu
          shop={shop}
          userEmail={userEmail}
          userRole={userRole}
          isDemoDataset={isDemoDataset}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={onToggleSidebar}
          onChangeVoiceLang={onChangeVoiceLang}
          onNavigateTab={onNavigateTab}
          onClearDemoData={onClearDemoData}
          onSignOut={onSignOut}
          externalCloseSignal={profileCloseSignal}
          onOpenChange={(isOpen) => {
            if (isOpen) setNotifCloseSignal((n) => n + 1);
          }}
        />

        <button
          type="button"
          onClick={onTriggerVoiceShortcut}
          className="vd-pressable inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[36px] sm:min-h-[38px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <Mic className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Voice AI</span>
          <span className="sm:hidden">Voice</span>
        </button>
      </div>
    </header>
  );
}
