import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Network,
  Banknote,
  BarChart3,
  FileBarChart,
  Bot,
  BookOpen,
  Check,
  ChevronsUpDown,
  LayoutDashboard,
  Mic,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptText,
  Settings,
  Sparkles,
  Truck,
  Barcode,
  ClipboardCheck,
  CalendarDays,
  Megaphone,
  X,
} from 'lucide-react';
import type { BusinessSummary, ShopProfile } from '../types/voicedesk.ts';
import { VoiceDeskLogo } from './VoiceDeskLogo.tsx';

export type NavTab =
  | 'overview'
  | 'voice-studio'
  | 'transactions'
  | 'khata'
  | 'inventory'
  | 'insights'
  | 'operations'
  | 'growth'
  | 'finance'
  | 'copilot'
  | 'network'
  | 'reports'
  | 'toolkit'
  | 'control'
  | 'suite'
  | 'activity'
  | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  shop: ShopProfile | null;
  businesses?: BusinessSummary[];
  activeBusinessId?: string | null;
  onSwitchBusiness?: (businessId: string) => void;
  onCreateBusiness?: (input: { name: string; city?: string }) => Promise<void>;
  udhaarCustomerCount: number;
  lowStockCount: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
}

interface NavItemDef {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
  count?: number;
}

function getBusinessMonogram(name: string): string {
  const words = name
    .replace(/&/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'SG';
}

export function Sidebar({
  activeTab,
  onSelectTab,
  shop,
  businesses = [],
  activeBusinessId,
  onSwitchBusiness,
  onCreateBusiness,
  udhaarCustomerCount,
  lowStockCount,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);
  const [creatingStore, setCreatingStore] = useState(false);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreCity, setNewStoreCity] = useState('');
  const [submittingStore, setSubmittingStore] = useState(false);
  const storeMenuRef = useRef<HTMLDivElement | null>(null);
  const navContainerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (storeMenuRef.current && !storeMenuRef.current.contains(e.target as Node)) {
        setStoreMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStoreMenuOpen(false);
        if (mobileOpen) onCloseMobile();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [mobileOpen, onCloseMobile]);

  const sections: Array<{ heading: string; items: NavItemDef[] }> = [
    {
      heading: 'WORKSPACE',
      items: [
        { id: 'overview', label: 'Command Center', icon: LayoutDashboard },
        { id: 'voice-studio', label: 'Voice AI Studio', icon: Mic },
        { id: 'transactions', label: 'Transactions', icon: ReceiptText },
      ],
    },
    {
      heading: 'BUSINESS',
      items: [
        {
          id: 'khata',
          label: 'Customers & Khata',
          icon: BookOpen,
          count: udhaarCustomerCount > 0 ? udhaarCustomerCount : undefined,
        },
        {
          id: 'inventory',
          label: 'Inventory',
          icon: Package,
          count: lowStockCount > 0 ? lowStockCount : undefined,
        },
        { id: 'insights', label: 'Business Insights', icon: BarChart3 },
        { id: 'operations', label: 'Retail Operations', icon: Truck },
        { id: 'growth', label: 'Growth & Intelligence', icon: Sparkles },
        { id: 'finance', label: 'Finance & Vault', icon: Banknote },
        { id: 'copilot', label: 'Business Copilot', icon: Bot },
        { id: 'network', label: 'Network & Continuity', icon: Network },
        { id: 'reports', label: 'Reports & Export Studio', icon: FileBarChart },
        { id: 'toolkit', label: 'Retail Toolkit', icon: Barcode },
        { id: 'control', label: 'Business Control Center', icon: ClipboardCheck },
        { id: 'suite', label: 'Productivity Suite', icon: CalendarDays },
      ],
    },
    {
      heading: 'SYSTEM',
      items: [
        { id: 'activity', label: 'Activity Center', icon: Activity },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const buttons = navContainerRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[data-nav-item="true"]'
    );
    if (!buttons || buttons.length === 0) return;
    const list = Array.from(buttons);
    const idx = list.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(idx + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(idx - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      list[list.length - 1]?.focus();
    }
  };

  const activeStoreName = shop?.name ?? 'Sharma General Store';
  const activeMonogram = getBusinessMonogram(activeStoreName);

  const renderSidebarBody = (isCollapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200/90 select-none">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Brand Header */}
        <div
          className={`flex h-14 lg:h-16 items-center border-b border-slate-200/80 shrink-0 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectTab('overview');
              onCloseMobile();
            }}
            className="flex items-center focus-visible:outline-2 focus-visible:outline-teal-600 rounded-lg"
            title="VoiceDesk — Your shop. Your voice. Your intelligence."
          >
            <VoiceDeskLogo size="md" showWordmark={!isCollapsed} />
          </button>

          {!isCollapsed && !isMobileDrawer && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-teal-600"
              aria-label="Collapse sidebar"
              title="Collapse sidebar (⌘+\)"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}

          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Product-Grade Business Switcher */}
        <div
          ref={storeMenuRef}
          className={`relative border-b border-slate-100 ${
            isCollapsed ? 'p-2 flex justify-center' : 'px-3 py-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setStoreMenuOpen((v) => !v)}
            aria-expanded={storeMenuOpen}
            aria-haspopup="listbox"
            title={`${activeStoreName} · Retail`}
            className={`group w-full flex items-center rounded-xl border transition-all duration-150 focus-visible:outline-2 focus-visible:outline-teal-600 ${
              storeMenuOpen
                ? 'border-slate-300 bg-[#F8F8F6]'
                : 'border-slate-200/90 bg-[#F8F8F6]/70 hover:bg-[#F8F8F6] hover:border-slate-300'
            } ${isCollapsed ? 'justify-center p-2' : 'justify-between gap-2.5 px-2.5 py-2.5'}`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-teal-300 font-display text-[11px] font-bold tracking-tight">
                {activeMonogram}
              </span>
              {!isCollapsed && (
                <span className="min-w-0 text-left">
                  <span className="block text-xs font-semibold text-slate-900 truncate leading-snug">
                    {activeStoreName}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate mt-0.5">
                    Retail{shop?.city ? ` · ${shop.city.split(',')[0]}` : ''}
                  </span>
                </span>
              )}
            </span>
            {!isCollapsed && (
              <ChevronsUpDown className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-600 shrink-0 transition-colors" />
            )}
          </button>

          {storeMenuOpen && (
            <div
              role="listbox"
              aria-label="Switch business workspace"
              className={`vd-animate-popover absolute z-40 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-1.5 ${
                isCollapsed ? 'left-16 top-1' : 'left-3 right-3'
              }`}
            >
              <p className="px-2 pt-1 text-[10px] font-semibold tracking-wider text-slate-400">
                BUSINESS WORKSPACES
              </p>

              {businesses.length > 0 ? (
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {businesses.map((biz) => {
                    const isCurrent = biz.id === activeBusinessId;
                    return (
                      <button
                        key={biz.id}
                        type="button"
                        role="option"
                        aria-selected={isCurrent}
                        onClick={() => {
                          setStoreMenuOpen(false);
                          setCreatingStore(false);
                          if (!isCurrent && onSwitchBusiness) {
                            onSwitchBusiness(biz.id);
                          }
                          onCloseMobile();
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                          isCurrent ? 'bg-[#F8F8F6]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200/80 text-slate-700 font-display text-[10px] font-bold">
                            {getBusinessMonogram(biz.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {biz.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate capitalize">
                              Retail · {biz.role}
                              {biz.isDemoDataset ? ' · Demo' : ' · Live'}
                            </p>
                          </div>
                        </div>
                        {isCurrent && <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="px-2.5 py-2 rounded-lg bg-[#F8F8F6] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {activeStoreName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      Retail{shop?.gstin ? ` · GSTIN ${shop.gstin}` : ''}
                    </p>
                  </div>
                  <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                </div>
              )}

              {onCreateBusiness && creatingStore && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (newStoreName.trim().length < 2 || submittingStore) return;
                    setSubmittingStore(true);
                    try {
                      await onCreateBusiness({
                        name: newStoreName.trim(),
                        city: newStoreCity.trim(),
                      });
                      setNewStoreName('');
                      setNewStoreCity('');
                      setCreatingStore(false);
                      setStoreMenuOpen(false);
                      onCloseMobile();
                    } finally {
                      setSubmittingStore(false);
                    }
                  }}
                  className="p-2 rounded-lg border border-slate-200 bg-[#F8F8F6] space-y-2"
                >
                  <input
                    type="text"
                    value={newStoreName}
                    onChange={(e) => setNewStoreName(e.target.value)}
                    placeholder="Store name (e.g. Gupta Kirana)"
                    required
                    minLength={2}
                    maxLength={80}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                  <input
                    type="text"
                    value={newStoreCity}
                    onChange={(e) => setNewStoreCity(e.target.value)}
                    placeholder="City (optional)"
                    maxLength={60}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCreatingStore(false)}
                      className="px-2 py-1 rounded text-[11px] text-slate-600 hover:bg-slate-200/70"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingStore || newStoreName.trim().length < 2}
                      className="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-medium hover:bg-teal-700 disabled:opacity-50"
                    >
                      {submittingStore ? 'Creating...' : 'Create Store'}
                    </button>
                  </div>
                </form>
              )}

              <div className="border-t border-slate-100 pt-1 space-y-0.5">
                {onCreateBusiness && !creatingStore && (
                  <button
                    type="button"
                    onClick={() => setCreatingStore(true)}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-teal-700 hover:bg-teal-50 flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Live Store</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStoreMenuOpen(false);
                    setCreatingStore(false);
                    onSelectTab('settings');
                    onCloseMobile();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Edit Business Profile & Receipt
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <nav
          ref={navContainerRef}
          onKeyDown={handleNavKeyDown}
          aria-label="Primary Navigation"
          className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5"
        >
          {sections.map((section) => (
            <div key={section.heading} className="space-y-1">
              {!isCollapsed ? (
                <p className="px-3 pb-1 text-[10px] font-semibold tracking-widest text-slate-400">
                  {section.heading}
                </p>
              ) : (
                <div className="mx-2 my-1.5 border-t border-slate-100" aria-hidden="true" />
              )}

              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <div key={item.id} className="relative group">
                    <button
                      type="button"
                      data-nav-item="true"
                      onClick={() => {
                        onSelectTab(item.id);
                        onCloseMobile();
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={isCollapsed ? item.label : undefined}
                      className={`vd-pressable relative w-full flex items-center rounded-lg text-[13px] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-teal-600 ${
                        isCollapsed
                          ? 'justify-center p-2.5'
                          : 'justify-between gap-2.5 px-3 py-2.5 md:py-2'
                      } ${
                        isActive
                          ? 'bg-[#F8F8F6] text-slate-950 font-semibold ring-1 ring-inset ring-slate-200/90'
                          : 'text-slate-600 font-medium hover:bg-slate-100/75 hover:text-slate-900'
                      }`}
                    >
                      {/* Subtle inset active accent bar */}
                      {isActive && !isCollapsed && (
                        <span
                          aria-hidden="true"
                          className="absolute left-1 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-full bg-teal-600"
                        />
                      )}

                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-all duration-150 ${
                            isActive
                              ? 'text-teal-700'
                              : 'text-slate-400 group-hover:text-slate-700 group-hover:scale-105'
                          }`}
                        />
                        {!isCollapsed && <span className="truncate">{item.label}</span>}
                      </span>

                      {!isCollapsed && item.count !== undefined && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isActive ? 'text-teal-700 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}

                      {isCollapsed && item.count !== undefined && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-teal-600"
                        />
                      )}
                    </button>

                    {/* Tooltip in collapsed mode */}
                    {isCollapsed && (
                      <div
                        role="tooltip"
                        className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 delay-75 absolute left-full top-1/2 -translate-y-1/2 ml-2.5 z-50 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-lg"
                      >
                        {item.label}
                        {item.count !== undefined ? ` · ${item.count}` : ''}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Expand Toggle when collapsed + Footer Context */}
      <div className="border-t border-slate-200/80 p-2.5 shrink-0">
        {isCollapsed ? (
          <div className="relative group flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-full flex justify-center p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-teal-600"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
            <div
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-full top-1/2 -translate-y-1/2 ml-2.5 z-50 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-lg"
            >
              Expand sidebar (⌘+\)
            </div>
          </div>
        ) : (
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-900 truncate">
                {shop?.ownerName ?? 'Ramesh Sharma'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                VoiceDesk · Retail OS
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectTab('settings');
                onCloseMobile();
              }}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              aria-label="Open store settings"
              title="Store settings"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const mobileBottomItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    { id: 'voice-studio', label: 'Voice AI', icon: Mic },
    { id: 'khata', label: 'Khata', icon: BookOpen },
    { id: 'inventory', label: 'Stock', icon: Package },
  ];

  return (
    <>
      <aside
        className={`hidden md:block md:shrink-0 md:sticky md:top-0 md:h-screen transition-[width] duration-200 ease-out ${
          collapsed ? 'md:w-[68px]' : 'md:w-60 lg:w-64'
        }`}
      >
        {renderSidebarBody(collapsed, false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/45 vd-animate-backdrop"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[84vw] h-full z-10 vd-animate-drawer">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}

      {/* Mobile Bottom Navigation (52px height + safe-area, respects 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[52px] pb-[env(safe-area-inset-bottom)] bg-white/95 backdrop-blur-xs border-t border-slate-200 grid grid-cols-5 print:hidden"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors ${
                isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-4 h-0.5 rounded-b bg-teal-600"
                />
              )}
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open full navigation drawer"
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors ${
            ['transactions', 'insights', 'activity', 'settings'].includes(activeTab)
              ? 'text-teal-700'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {['transactions', 'insights', 'activity', 'settings'].includes(activeTab) && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-4 h-0.5 rounded-b bg-teal-600"
            />
          )}
          <MoreHorizontal className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
