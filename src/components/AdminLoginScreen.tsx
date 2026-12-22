import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { ADMIN_LOGO_URL } from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';

export const AdminLoginScreen: React.FC = () => {
  const {
    adminAuthStatus,
    refreshAdminAuthStatus,
    adminSetupPassword,
    adminLogin,
    themeMode,
    toggleTheme,
    appBranding,
  } = useBusiness();

  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isDark = themeMode === 'dark';
  const isSetupMode = adminAuthStatus !== null && !adminAuthStatus.hasAdminPassword;

  useEffect(() => {
    void refreshAdminAuthStatus();
  }, [refreshAdminAuthStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanEmail = adminEmail.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      setLocalError('Please enter a valid admin email address.');
      return;
    }
    if (isSetupMode) {
      if (adminPassword.length < 6) {
        setLocalError('Admin password must be at least 6 characters.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setLocalError('Passwords do not match.');
        setAdminConfirmPassword('');
        return;
      }
      setSubmitting(true);
      const res = await adminSetupPassword(cleanEmail, adminPassword);
      setSubmitting(false);
      if (!res.ok) {
        setLocalError(res.error || 'Could not configure admin console.');
      } else {
        setAdminPassword('');
        setAdminConfirmPassword('');
      }
      return;
    }
    if (!adminPassword) {
      setLocalError('Please enter your admin password.');
      return;
    }
    setSubmitting(true);
    const res = await adminLogin(cleanEmail, adminPassword);
    setSubmitting(false);
    if (!res.ok) {
      setLocalError(res.error || 'Invalid admin email or password.');
      setAdminPassword('');
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#090909] text-[#FFFFFF] flex items-center justify-center px-3 py-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto">
      <div className="relative w-full max-w-md rounded-3xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-5 sm:p-8 text-[#090909] dark:text-[#FFFFFF] shadow-2xl transition-colors duration-200">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] text-[#090909] dark:text-[#D4AF37] transition-colors hover:border-[#D4AF37]"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <div className="flex flex-col items-center text-center">
          <img
            src={ADMIN_LOGO_URL}
            alt={appBranding.systemName}
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-2xl border border-[#D4AF37]/70 bg-[#090909] object-contain p-1 shadow-md"
          />
          <p className="mt-3 text-xs font-semibold tracking-wider text-[#D4AF37]">
            {appBranding.systemName} · Admin Console
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
            {isSetupMode ? 'Set Up Admin Console' : 'Admin Sign In'}
          </h1>
          <p className="mt-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
            {isSetupMode
              ? 'Create your admin email and password to manage companies, plans, and payments.'
              : 'Sign in with your administrator email and password.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
              Admin Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={adminEmail}
              disabled={submitting}
              onChange={(e) => {
                setLocalError(null);
                setAdminEmail(e.target.value);
              }}
              placeholder="admin@company.com"
              className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
              {isSetupMode ? 'New Admin Password' : 'Admin Password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                value={adminPassword}
                disabled={submitting}
                onChange={(e) => {
                  setLocalError(null);
                  setAdminPassword(e.target.value);
                }}
                placeholder={isSetupMode ? 'At least 6 characters' : 'Enter admin password'}
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 pr-10 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isSetupMode && (
            <div>
              <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                Confirm Admin Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={adminConfirmPassword}
                disabled={submitting}
                onChange={(e) => {
                  setLocalError(null);
                  setAdminConfirmPassword(e.target.value);
                }}
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          )}

          {localError && (
            <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-3.5 py-2.5 text-center text-xs font-medium text-[#D4AF37]">
              {localError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#090909] py-3 text-sm font-semibold text-[#D4AF37] border border-[#D4AF37] transition-all hover:bg-[#D4AF37] hover:text-[#090909] disabled:opacity-45"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              {submitting
                ? 'Verifying...'
                : isSetupMode
                ? 'Save Admin & Enter Console'
                : 'Sign In to Admin Console'}
            </span>
          </button>

          <div className="pt-1 flex justify-center">
            <PWAInstallButton
              variant="sidebar"
              appName={`${appBranding.systemName} Admin Console`}
              label="Install Admin App"
              iconSrc={ADMIN_LOGO_URL}
            />
          </div>
        </form>
      </div>
    </div>
  );
};
