/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, LogOut, Moon, Sun, X } from 'lucide-react';
import { BusinessProvider, useBusiness } from './context/BusinessContext';
import { SYSTEM_LOGO_URL } from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { DashboardView } from './components/DashboardView';
import { SalesView } from './components/SalesView';
import { PurchasesView } from './components/PurchasesView';
import { InventoryView } from './components/InventoryView';
import { ExpensesView } from './components/ExpensesView';
import { TransactionsView } from './components/TransactionsView';
import { ReportsView } from './components/ReportsView';
import { IncomeStatementView } from './components/IncomeStatementView';
import { SettingsView } from './components/SettingsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinLockScreen } from './components/PinLockScreen';
import { ExportManager } from './components/ExportManager';
import { InflationView } from './components/InflationView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { SubscriptionPaywallModal } from './components/SubscriptionPaywallModal';

const WorkspaceShell: React.FC = () => {
  const {
    activeSection,
    storageError,
    toast,
    dismissToast,
    isUnlocked,
    adminUnlocked,
    adminLogout,
    themeMode,
    toggleTheme,
    appBranding,
  } = useBusiness();

  // Standalone Admin Console shell when signed in directly from the login page
  if (adminUnlocked) {
    const isDark = themeMode === 'dark';
    return (
      <div className="min-h-screen bg-[#FFFFFF] text-[#090909] dark:bg-[#090909] dark:text-[#FFFFFF] transition-colors duration-200">
        <header className="sticky top-0 z-30 border-b border-[#D4AF37]/30 bg-[#090909] text-[#FFFFFF]">
          <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={SYSTEM_LOGO_URL}
                alt={appBranding.systemName}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-xl border border-[#D4AF37]/70 bg-[#090909] object-contain p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#FFFFFF]">
                  {appBranding.systemName}
                </p>
                <p className="truncate text-[11px] font-medium text-[#D4AF37]">
                  Admin Console
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FFFFFF]/15 bg-[#141414] text-[#D4AF37] hover:border-[#D4AF37] transition-colors"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={adminLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/50 bg-[#090909] px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <AdminDashboardView />
        </main>

        {toast && (
          <div
            role="status"
            className="no-print fixed bottom-6 right-4 lg:right-6 z-50 flex items-center gap-3 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-4 py-3 text-xs font-medium text-[#FFFFFF] shadow-2xl"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#D4AF37]" />
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={dismissToast}
              className="rounded p-0.5 text-[#FFFFFF]/60 hover:text-[#FFFFFF]"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!isUnlocked) {
    return <PinLockScreen />;
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardView />;
      case 'inflation':
        return <InflationView />;
      case 'sales':
        return <SalesView />;
      case 'purchases':
        return <PurchasesView />;
      case 'inventory':
        return <InventoryView />;
      case 'expenses':
        return <ExpensesView />;
      case 'transactions':
        return <TransactionsView />;
      case 'reports':
        return <ReportsView />;
      case 'income-statement':
        return <IncomeStatementView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#090909] dark:bg-[#090909] dark:text-[#FFFFFF] transition-colors duration-200">
      <Sidebar />
      <MobileNav />

      <main className="lg:pl-[264px] pb-20 lg:pb-10">
        <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {storageError && (
            <div className="no-print mb-6 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-4 py-3 text-xs font-medium text-[#D4AF37]">
              {storageError}
            </div>
          )}
          {renderSection()}
        </div>
      </main>

      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-16 right-4 lg:bottom-6 lg:right-6 z-50 flex items-center gap-3 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-4 py-3 text-xs font-medium text-[#FFFFFF] shadow-2xl"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#D4AF37]" />
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            className="rounded p-0.5 text-[#FFFFFF]/60 hover:text-[#FFFFFF]"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <ExportManager />
      <SubscriptionPaywallModal />
      <OfflineIndicator />
    </div>
  );
};

export default function App() {
  return (
    <BusinessProvider>
      <WorkspaceShell />
    </BusinessProvider>
  );
}
