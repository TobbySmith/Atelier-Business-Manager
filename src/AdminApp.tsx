import React, { useEffect } from 'react';
import { CheckCircle2, LogOut, Moon, Sun, X } from 'lucide-react';
import { BusinessProvider, useBusiness } from './context/BusinessContext';
import { ADMIN_LOGO_URL } from './utils/storage';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { DeviceStatusGuard } from './components/DeviceStatusGuard';

const AdminShell: React.FC = () => {
  const {
    adminUnlocked,
    adminLogout,
    themeMode,
    toggleTheme,
    appBranding,
    toast,
    dismissToast,
  } = useBusiness();

  useEffect(() => {
    const title = `${appBranding.systemName} — Admin Console`;
    document.title = title;
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    setMeta('meta[name="apple-mobile-web-app-title"]', 'Admin Console');
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:site_name"]', title);
  }, [appBranding.systemName]);

  const toastBanner = toast ? (
    <div
      role="status"
      className="no-print fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-3 right-3 sm:left-auto sm:right-4 lg:bottom-6 lg:right-6 z-50 flex items-center gap-3 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-4 py-3 text-xs font-medium text-[#FFFFFF] shadow-2xl"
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
  ) : null;

  const isDark = themeMode === 'dark';
  const content = !adminUnlocked ? (
    <>
      <AdminLoginScreen />
      {toastBanner}
      <OfflineIndicator />
      <DesktopUpdateBanner />
    </>
  ) : (
    <div className="min-h-[100dvh] overflow-x-clip bg-[#FFFFFF] text-[#090909] dark:bg-[#090909] dark:text-[#FFFFFF] transition-colors duration-200">
      <header className="sticky top-0 z-30 border-b border-[#D4AF37]/30 bg-[#090909] text-[#FFFFFF] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 sm:h-16 max-w-[1360px] items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src={ADMIN_LOGO_URL}
              alt={`${appBranding.systemName} Admin Console`}
              referrerPolicy="no-referrer"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl border border-[#D4AF37]/70 bg-[#090909] object-contain p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <p className="truncate text-xs sm:text-sm font-semibold text-[#FFFFFF]">
                {appBranding.systemName}
              </p>
              <p className="truncate text-[10px] sm:text-[11px] font-medium text-[#D4AF37]">
                Admin Console
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton
              variant="header"
              appName={`${appBranding.systemName} Admin Console`}
              label="Install Admin"
              iconSrc={ADMIN_LOGO_URL}
            />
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/50 bg-[#090909] px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1360px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <AdminDashboardView />
      </main>

      {toastBanner}
      <OfflineIndicator />
      <DesktopUpdateBanner />
    </div>
  );

  return (
    <DeviceStatusGuard appMode="admin" companyName="Admin Console">
      {content}
    </DeviceStatusGuard>
  );
};

export default function AdminApp() {
  return (
    <BusinessProvider>
      <AdminShell />
    </BusinessProvider>
  );
}
