/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { BusinessProvider, useBusiness } from './context/BusinessContext';
import { Sidebar } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { DashboardView } from './components/DashboardView';
import { SalesView } from './components/SalesView';
import { PurchasesView } from './components/PurchasesView';
import { InventoryView } from './components/InventoryView';
import { ExpensesView } from './components/ExpensesView';
import { EmployeesView } from './components/EmployeesView';
import { TaxView } from './components/TaxView';
import { TransactionsView } from './components/TransactionsView';
import { ReportsView } from './components/ReportsView';
import { IncomeStatementView } from './components/IncomeStatementView';
import { BalanceSheetView } from './components/BalanceSheetView';
import { DebtorsView } from './components/DebtorsView';
import { YearPlannerView } from './components/YearPlannerView';
import { KanbanView } from './components/KanbanView';
import { SettingsView } from './components/SettingsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinLockScreen } from './components/PinLockScreen';
import { ExportManager } from './components/ExportManager';
import { InflationView } from './components/InflationView';
import { SubscriptionPaywallModal } from './components/SubscriptionPaywallModal';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { DeviceStatusGuard } from './components/DeviceStatusGuard';

const CompanyWorkspaceShell: React.FC = () => {
  const {
    activeSection,
    storageError,
    toast,
    dismissToast,
    isUnlocked,
    activeCompanyId,
    activeCompanyName,
    lockApp,
  } = useBusiness();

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
      case 'employees':
        return <EmployeesView />;
      case 'taxes':
        return <TaxView />;
      case 'transactions':
        return <TransactionsView />;
      case 'reports':
        return <ReportsView />;
      case 'income-statement':
        return <IncomeStatementView />;
      case 'balance-sheet':
        return <BalanceSheetView />;
      case 'debtors':
        return <DebtorsView />;
      case 'year-planner':
        return <YearPlannerView />;
      case 'kanban':
        return <KanbanView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  const content = !isUnlocked ? (
    <>
      <PinLockScreen />
      <DesktopUpdateBanner />
    </>
  ) : (
    <div className="min-h-[100dvh] overflow-x-clip bg-[#FFFFFF] text-[#090909] dark:bg-[#090909] dark:text-[#FFFFFF] transition-colors duration-200">
      <Sidebar />
      <MobileNav />

      <main className="lg:pl-[264px] pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-10">
        <div className="mx-auto w-full max-w-[1360px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
          {storageError && (
            <div className="no-print mb-5 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-4 py-3 text-xs font-medium text-[#D4AF37]">
              {storageError}
            </div>
          )}
          {renderSection()}
        </div>
      </main>

      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-3 right-3 sm:left-auto sm:right-4 lg:bottom-6 lg:right-6 z-50 flex items-center gap-3 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-4 py-3 text-xs font-medium text-[#FFFFFF] shadow-2xl"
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
      <DesktopUpdateBanner />
    </div>
  );

  return (
    <DeviceStatusGuard
      appMode="company"
      companyId={isUnlocked ? activeCompanyId : null}
      companyName={isUnlocked ? activeCompanyName : null}
      onRevoked={lockApp}
    >
      {content}
    </DeviceStatusGuard>
  );
};

export default function App() {
  return (
    <BusinessProvider>
      <CompanyWorkspaceShell />
    </BusinessProvider>
  );
}
