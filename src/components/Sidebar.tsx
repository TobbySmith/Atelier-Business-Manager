import React, { useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CreditCard,
  FileSpreadsheet,
  Kanban,
  Landmark,
  LayoutDashboard,
  Lock,
  Moon,
  Package,
  Receipt,
  RefreshCw,
  Scale,
  Settings,
  ShoppingBag,
  Sun,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { NavSection } from '../types/business';
import { useBusiness } from '../context/BusinessContext';
import { SYSTEM_LOGO_URL } from '../utils/storage';

export const NAV_ITEMS: { id: NavSection; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inflation', label: 'Rwanda Inflation', icon: Landmark },
  { id: 'sales', label: 'Sales', icon: TrendingUp },
  { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'taxes', label: 'Taxes', icon: Scale },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'income-statement', label: 'Income Statement', icon: FileSpreadsheet },
  { id: 'balance-sheet', label: 'Balance Sheet', icon: BookOpen },
  { id: 'debtors', label: 'Debtors', icon: Wallet },
  { id: 'year-planner', label: 'Year Planner', icon: CalendarDays },
  { id: 'kanban', label: 'Activity Kanban', icon: Kanban },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC = () => {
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
  const { settings } = data;
  const [syncingManual, setSyncingManual] = useState(false);

  const handleManualSync = async () => {
    setSyncingManual(true);
    await syncNow();
    setSyncingManual(false);
  };

  const isDark = themeMode === 'dark';

  const billingSummaryLabel = subscription
    ? subscription.effectiveStatus === 'cancelled'
      ? 'Cancelled · Renew'
      : subscription.isExpired
      ? 'Expired · Pay Now'
      : subscription.effectiveStatus === 'active'
      ? `Active · ${subscription.daysRemaining}d left`
      : `Trial · ${subscription.daysRemaining}d left`
    : 'Plan & Billing';

  const formatShortK = (v: number) => {
    const k = v / 1000;
    return Number.isInteger(k) ? `${k}k` : `${Number(k.toFixed(1))}k`;
  };
  const moK = formatShortK(subscription?.config.monthlyPriceRwf ?? 2_500);
  const sixMoK = formatShortK(subscription?.config.sixMonthPriceRwf ?? 15_000);
  const yrK = formatShortK(subscription?.config.yearlyPriceRwf ?? 30_000);
  const billingRateLabel = `${moK}/1m · ${sixMoK}/6m · ${yrK}/yr`;

  return (
    <aside className="no-print hidden lg:flex lg:w-[264px] lg:shrink-0 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-[#090909] text-[#FFFFFF] border-r border-[#D4AF37]/25 z-30">
      {/* Brand Area */}
      <div className="flex items-center gap-3.5 px-6 py-5 border-b border-[#FFFFFF]/10">
        <img
          src={settings.logoDataUrl || SYSTEM_LOGO_URL}
          alt={settings.businessName}
          referrerPolicy="no-referrer"
          className="h-10 w-10 rounded-xl object-contain p-0.5 border border-[#D4AF37]/60 shrink-0 bg-[#090909]"
        />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold tracking-wide text-[#FFFFFF]">
            {appBranding.systemName}
          </p>
          <p className="truncate text-xs text-[#D4AF37]/90">
            {settings.businessName} · {settings.currency}
          </p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                isActive
                  ? 'bg-[#D4AF37] text-[#090909] font-semibold shadow-sm'
                  : 'text-[#FFFFFF]/75 hover:bg-[#FFFFFF]/8 hover:text-[#FFFFFF]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  isActive ? 'text-[#090909]' : 'text-[#D4AF37]'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Summary Note & Theme / Sync / Lock / Install Controls */}
      <div className="px-4 py-4 border-t border-[#FFFFFF]/10 space-y-2">
        {/* Clickable Subscription Billing Status Row */}
        <button
          type="button"
          onClick={() => setBillingModalOpen(true)}
          className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
            subscription?.effectiveStatus === 'cancelled'
              ? 'border-[#F97316]/60 bg-[#F97316]/12 text-[#F97316] hover:bg-[#F97316] hover:text-[#FFFFFF]'
              : subscription?.isExpired
              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909]'
              : 'border-[#FFFFFF]/12 bg-[#121212] text-[#FFFFFF]/85 hover:border-[#D4AF37]/70'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <CreditCard className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
            <span className="truncate text-[11px] font-semibold">
              {billingSummaryLabel}
            </span>
          </span>
          <span className="shrink-0 font-mono text-[10px] opacity-80 tabular-nums">
            {billingRateLabel}
          </span>
        </button>

        {/* Theme Toggle + Sync Row */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#FFFFFF]/15 bg-[#121212] px-2.5 py-2 text-xs font-medium text-[#FFFFFF]/90 transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
                <span>Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={syncingManual}
            aria-label="Sync installed devices now"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#FFFFFF]/15 bg-[#121212] px-2.5 py-2 text-xs font-medium text-[#FFFFFF]/90 transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 text-[#D4AF37] ${
                syncingManual ? 'animate-spin' : ''
              }`}
            />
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
          onClick={lockApp}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#FFFFFF]/15 px-3.5 py-2 text-xs font-medium text-[#FFFFFF]/80 transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap"
        >
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>{authMethod === 'company' ? 'Sign Out' : 'Lock Screen'}</span>
        </button>
        <div className="px-2 pt-1 text-xs text-[#FFFFFF]/55">
          <div className="flex items-center justify-between">
            <span>Currency</span>
            <span className="font-mono font-medium text-[#D4AF37]">{settings.currency}</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>Products Tracked</span>
            <span className="font-mono tabular-nums text-[#FFFFFF]/85">
              {data.products.length}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};
