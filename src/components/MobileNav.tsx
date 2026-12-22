import React, { useState } from 'react';
import { CreditCard, Lock, Menu, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { NAV_ITEMS } from './Sidebar';
import { NavSection } from '../types/business';
import { SYSTEM_LOGO_URL } from '../utils/storage';

const MOBILE_QUICK_IDS: NavSection[] = [
  'dashboard',
  'sales',
  'inventory',
  'expenses',
  'income-statement',
];

export const MobileNav: React.FC = () => {
  const {
    data,
    activeSection,
    setActiveSection,
    authMethod,
    lockApp,
    themeMode,
    toggleTheme,
    syncNow,
    syncState,
    connectedDevices,
    pendingSyncCount,
    subscription,
    setBillingModalOpen,
    appBranding,
  } = useBusiness();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [syncingManual, setSyncingManual] = useState(false);

  const activeItem = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];
  const isDark = themeMode === 'dark';

  const handleSelect = (id: NavSection) => {
    setActiveSection(id);
    setDrawerOpen(false);
  };

  const handleManualSync = async () => {
    setSyncingManual(true);
    await syncNow();
    setSyncingManual(false);
  };

  return (
    <>
      {/* Compact Mobile Top Header */}
      <header className="no-print lg:hidden sticky top-0 z-30 flex min-h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] items-center justify-between gap-2 bg-[#090909] px-3 sm:px-4 text-[#FFFFFF] border-b border-[#D4AF37]/30">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={data.settings.logoDataUrl || SYSTEM_LOGO_URL}
            alt={data.settings.businessName}
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-contain p-0.5 border border-[#D4AF37]/60 shrink-0 bg-[#090909]"
          />
          <span className="truncate text-sm font-semibold text-[#FFFFFF]">
            {activeItem.label}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={syncingManual}
            aria-label="Sync installed devices now"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FFFFFF]/15 text-[#D4AF37] transition-colors hover:border-[#D4AF37] hover:bg-[#D4AF37]/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncingManual ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FFFFFF]/15 text-[#D4AF37] transition-colors hover:border-[#D4AF37] hover:bg-[#D4AF37]/10"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4AF37]/40 text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#090909]"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Slide-out Mobile Drawer */}
      {drawerOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#090909]/70 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[84vw] flex-col bg-[#090909] text-[#FFFFFF] border-r border-[#D4AF37]/30 shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#FFFFFF]/10">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#FFFFFF]">
                  {appBranding.systemName}
                </p>
                <p className="text-xs text-[#D4AF37]">
                  {data.settings.businessName} · {data.settings.currency}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#FFFFFF]/70 hover:bg-[#FFFFFF]/10 hover:text-[#FFFFFF]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#D4AF37] text-[#090909] font-semibold'
                        : 'text-[#FFFFFF]/80 hover:bg-[#FFFFFF]/10'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#090909]' : 'text-[#D4AF37]'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-[#FFFFFF]/10 p-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setBillingModalOpen(true);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  subscription?.effectiveStatus === 'cancelled'
                    ? 'border-[#F97316]/60 bg-[#F97316]/12 text-[#F97316]'
                    : subscription?.isExpired
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                    : 'border-[#FFFFFF]/12 bg-[#121212] text-[#FFFFFF]/85 hover:border-[#D4AF37]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <CreditCard className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
                  <span>
                    {subscription
                      ? subscription.effectiveStatus === 'cancelled'
                        ? 'Cancelled · Renew'
                        : subscription.isExpired
                        ? 'Expired · Pay Now'
                        : subscription.effectiveStatus === 'active'
                        ? `Active · ${subscription.daysRemaining}d left`
                        : `Trial · ${subscription.daysRemaining}d left`
                      : 'Billing / Plan'}
                  </span>
                </span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums shrink-0">
                  {(() => {
                    const fmt = (v: number) => {
                      const k = v / 1000;
                      return Number.isInteger(k) ? `${k}k` : `${Number(k.toFixed(1))}k`;
                    };
                    return `${fmt(subscription?.config.monthlyPriceRwf ?? 2_500)}/1m · ${fmt(
                      subscription?.config.sixMonthPriceRwf ?? 15_000
                    )}/6m · ${fmt(subscription?.config.yearlyPriceRwf ?? 30_000)}/yr`;
                  })()}
                </span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#FFFFFF]/15 bg-[#121212] px-2.5 py-2 text-xs font-medium text-[#FFFFFF]/90 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                >
                  {isDark ? (
                    <>
                      <Sun className="h-3.5 w-3.5 text-[#D4AF37]" />
                      <span>Light Mode</span>
                    </>
                  ) : (
                    <>
                      <Moon className="h-3.5 w-3.5 text-[#D4AF37]" />
                      <span>Dark Mode</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleManualSync()}
                  disabled={syncingManual}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#FFFFFF]/15 bg-[#121212] px-2.5 py-2 text-xs font-medium text-[#FFFFFF]/90 hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#D4AF37] ${syncingManual ? 'animate-spin' : ''}`} />
                  <span>
                    {syncingManual
                      ? 'Syncing'
                      : pendingSyncCount > 0
                      ? `${pendingSyncCount} Queued`
                      : syncState === 'live'
                      ? `${connectedDevices} Live`
                      : 'Sync'}
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  lockApp();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#FFFFFF]/15 px-3.5 py-2 text-xs font-medium text-[#FFFFFF]/80 hover:border-[#D4AF37] hover:text-[#D4AF37]"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>{authMethod === 'company' ? 'Sign Out' : 'Lock Screen'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Mobile Bottom Quick Navigation */}
      <nav
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 flex min-h-[calc(3.5rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] items-center justify-around bg-[#090909] border-t border-[#D4AF37]/30 px-1"
        aria-label="Quick mobile navigation"
      >
        {MOBILE_QUICK_IDS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`flex flex-1 flex-col items-center justify-center py-1 rounded-lg transition-colors ${
                isActive ? 'text-[#D4AF37]' : 'text-[#FFFFFF]/65 hover:text-[#FFFFFF]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="mt-0.5 text-[10px] font-medium truncate max-w-[64px]">
                {id === 'income-statement' ? 'Statement' : item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
