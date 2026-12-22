import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Delete,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Moon,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { SYSTEM_LOGO_URL } from '../utils/storage';

interface DesktopSupabaseBridge {
  isElectron?: boolean;
  getSupabaseConfig?: () => Promise<{
    configured: boolean;
    url: string;
    hasKey: boolean;
    keyRole?: string;
    source?: string;
  }>;
  testAndSaveSupabase?: (payload: {
    supabaseUrl: string;
    supabaseServiceKey: string;
  }) => Promise<{ ok: boolean; error?: string; url?: string; restarted?: boolean }>;
  clearSupabaseConfig?: () => Promise<{ ok: boolean }>;
}

function getDesktopSupabaseBridge(): DesktopSupabaseBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { atelierDesktop?: DesktopSupabaseBridge }).atelierDesktop;
}

type AuthTab = 'login' | 'register';

export const PinLockScreen: React.FC = () => {
  const {
    authStatus,
    authLoading,
    authError,
    hasLocalPin,
    refreshAuthStatus,
    loginCompany,
    registerCompany,
    setupPin,
    themeMode,
    toggleTheme,
    appBranding,
    isNativeStandalone,
    syncServerUrl,
    testAndSaveSyncServer,
    disconnectSyncServer,
  } = useBusiness();

  const [showSyncPanel, setShowSyncPanel] = useState(false);
  const [syncUrlInput, setSyncUrlInput] = useState(syncServerUrl || '');
  const [syncStatusMsg, setSyncStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  // Desktop Supabase connection modal (works immediately via Live OTA on existing Windows .exe)
  const desktopBridge = getDesktopSupabaseBridge();
  const hasDesktopSupabase = Boolean(desktopBridge?.testAndSaveSupabase);
  const [showSupabaseModal, setShowSupabaseModal] = useState(false);
  const [supaUrlInput, setSupaUrlInput] = useState('');
  const [supaKeyInput, setSupaKeyInput] = useState('');
  const [showSupaKey, setShowSupaKey] = useState(false);
  const [supaConfigured, setSupaConfigured] = useState(false);
  const [supaKeyRole, setSupaKeyRole] = useState<string>('');
  const [supaBusy, setSupaBusy] = useState(false);
  const [supaMsg, setSupaMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const [activeTab, setActiveTab] = useState<AuthTab>('login');

  // Company Sign In state (company email/name + 4-8 digit PIN)
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [confirmSetupPin, setConfirmSetupPin] = useState('');
  const [setupStage, setSetupStage] = useState<'enter' | 'confirm'>('enter');
  const [showPinDigits, setShowPinDigits] = useState(false);

  // Company Register state (new company + 4-8 digit PIN)
  const [regCompanyName, setRegCompanyName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCurrency, setRegCurrency] = useState('RWF');
  const [regPin, setRegPin] = useState('');
  const [regConfirmPin, setRegConfirmPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const identifierInputRef = useRef<HTMLInputElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const isDark = themeMode === 'dark';
  const isInitialSetupMode =
    activeTab === 'login' &&
    !identifier.trim() &&
    authStatus !== null &&
    !authStatus.hasPin &&
    !hasLocalPin;
  const activePinValue = isInitialSetupMode && setupStage === 'confirm' ? confirmSetupPin : pin;

  const switchTab = (next: AuthTab) => {
    setActiveTab(next);
    setLocalError(null);
    setSetupStage('enter');
    setConfirmSetupPin('');
  };

  const setActivePinDigits = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 8);
    setLocalError(null);
    if (isInitialSetupMode && setupStage === 'confirm') {
      setConfirmSetupPin(cleaned);
    } else {
      setPin(cleaned);
    }
  };

  const handleDigit = (digit: string) => {
    setLocalError(null);
    if (isInitialSetupMode && setupStage === 'confirm') {
      if (confirmSetupPin.length < 8) setConfirmSetupPin((prev) => prev + digit);
    } else {
      if (pin.length < 8) setPin((prev) => prev + digit);
    }
  };

  const handleBackspace = () => {
    setLocalError(null);
    if (isInitialSetupMode && setupStage === 'confirm') {
      setConfirmSetupPin((prev) => prev.slice(0, -1));
    } else {
      setPin((prev) => prev.slice(0, -1));
    }
  };

  const handleClear = () => {
    setLocalError(null);
    if (isInitialSetupMode && setupStage === 'confirm') {
      setConfirmSetupPin('');
    } else {
      setPin('');
    }
  };

  const handleSignInSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLocalError(null);

    if (isInitialSetupMode) {
      if (setupStage === 'enter') {
        if (pin.length < 4) {
          setLocalError('PIN must be 4 to 8 numeric digits.');
          return;
        }
        setSetupStage('confirm');
        return;
      }
      if (confirmSetupPin !== pin) {
        setLocalError('PINs do not match. Please try again.');
        setConfirmSetupPin('');
        return;
      }
      setSubmitting(true);
      const res = await setupPin(pin);
      setSubmitting(false);
      if (!res.ok) {
        setLocalError(res.error || 'Could not set PIN.');
        setPin('');
        setConfirmSetupPin('');
        setSetupStage('enter');
      }
      return;
    }

    if (pin.length < 4) {
      setLocalError('Enter your 4 to 8 digit PIN.');
      return;
    }

    setSubmitting(true);
    const res = await loginCompany({
      identifier: identifier.trim() || undefined,
      pin,
    });
    setSubmitting(false);
    if (!res.ok) {
      setLocalError(res.error || 'Invalid company details or PIN.');
      setPin('');
      if (res.reason === 'no_cloud_db' && hasDesktopSupabase) {
        setShowSupabaseModal(true);
      } else if (
        isNativeStandalone &&
        !syncServerUrl &&
        typeof res.error === 'string' &&
        res.error.toLowerCase().includes('no matching company found on this device')
      ) {
        setShowSyncPanel(true);
      }
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (regCompanyName.trim().length < 2) {
      setLocalError('Please enter your company name (at least 2 characters).');
      return;
    }
    if (!regEmail.trim().includes('@')) {
      setLocalError('Please enter a valid business email address.');
      return;
    }
    if (!/^\d{4,8}$/.test(regPin)) {
      setLocalError('PIN must be 4 to 8 numeric digits.');
      return;
    }
    if (regPin !== regConfirmPin) {
      setLocalError('PINs do not match.');
      setRegConfirmPin('');
      return;
    }

    setSubmitting(true);
    const res = await registerCompany({
      companyName: regCompanyName.trim(),
      email: regEmail.trim(),
      phone: regPhone.trim() || undefined,
      pin: regPin,
      currency: regCurrency,
    });
    setSubmitting(false);
    if (!res.ok) {
      setLocalError(res.error || 'Could not create company account.');
    }
  };

  useEffect(() => {
    if (!hasDesktopSupabase || !desktopBridge?.getSupabaseConfig) return;
    let cancelled = false;
    void desktopBridge.getSupabaseConfig().then((cfg) => {
      if (cancelled || !cfg) return;
      setSupaConfigured(Boolean(cfg.configured));
      setSupaKeyRole(cfg.keyRole || '');
      if (cfg.url) setSupaUrlInput(cfg.url);
    });
    return () => {
      cancelled = true;
    };
  }, [hasDesktopSupabase, desktopBridge, showSupabaseModal]);

  const handleSaveSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desktopBridge?.testAndSaveSupabase) return;
    setSupaMsg(null);
    setSupaBusy(true);
    try {
      const res = await desktopBridge.testAndSaveSupabase({
        supabaseUrl: supaUrlInput.trim(),
        supabaseServiceKey: supaKeyInput.trim(),
      });
      if (!res.ok) {
        setSupaMsg({ text: res.error || 'Could not connect to Supabase.', ok: false });
        return;
      }
      setSupaConfigured(true);
      setSupaMsg({
        text:
          res.restarted === false
            ? 'Connected & saved! Close and reopen Atelier to load your cloud companies.'
            : 'Connected! Reloading Atelier with your cloud database...',
        ok: true,
      });
      if (res.restarted !== false) {
        window.setTimeout(() => {
          void refreshAuthStatus();
          window.location.reload();
        }, 700);
      }
    } finally {
      setSupaBusy(false);
    }
  };

  const handleClearSupabase = async () => {
    if (!desktopBridge?.clearSupabaseConfig) return;
    setSupaBusy(true);
    try {
      await desktopBridge.clearSupabaseConfig();
      setSupaConfigured(false);
      setSupaKeyRole('');
      setSupaKeyInput('');
      setSupaMsg({ text: 'Switched to local on-device storage only.', ok: true });
      void refreshAuthStatus();
    } finally {
      setSupaBusy(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'login' || showSupabaseModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (submitting || authLoading) return;
      const focused = document.activeElement;
      if (focused === identifierInputRef.current || focused === pinInputRef.current) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void handleSignInSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const displayError =
    localError || (activeTab === 'login' && authStatus === null && !hasLocalPin ? authError : null);

  return (
    <div className="min-h-[100dvh] bg-[#090909] text-[#FFFFFF] flex items-center justify-center px-3 py-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto">
      <div className="relative w-full max-w-md rounded-3xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-5 sm:p-8 text-[#090909] dark:text-[#FFFFFF] shadow-2xl transition-colors duration-200">
        {/* Theme Toggle Corner Button */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] text-[#090909] dark:text-[#D4AF37] transition-colors hover:border-[#D4AF37]"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* System Logo & Title */}
        <div className="flex flex-col items-center text-center">
          <img
            src={SYSTEM_LOGO_URL}
            alt={appBranding.systemName}
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-2xl border border-[#D4AF37]/70 bg-[#090909] object-contain p-1 shadow-md"
          />
          <p className="mt-3 text-xs font-semibold tracking-wider text-[#D4AF37]">
            {appBranding.systemName}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
            {activeTab === 'register'
              ? 'Register Your Company'
              : authLoading
              ? 'Verifying Workspace'
              : isInitialSetupMode
              ? setupStage === 'enter'
                ? 'Create Your PIN'
                : 'Confirm Your PIN'
              : 'Sign In with PIN'}
          </h1>
          <p className="mt-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
            {activeTab === 'register'
              ? 'Start with a 30-day free trial · 2,500 RWF/month, 15,000 RWF/6 months, or 30,000 RWF/year.'
              : authLoading
              ? 'Connecting to secure verification service...'
              : isInitialSetupMode
              ? setupStage === 'enter'
                ? 'Create a 4 to 8 digit PIN to protect your workspace across devices.'
                : 'Re-enter your PIN to confirm and activate your lock.'
              : 'Enter your company email or name and 4–8 digit PIN.'}
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.04] dark:bg-[#181818] p-1">
          <button
            type="button"
            onClick={() => switchTab('login')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition-all ${
              activeTab === 'login'
                ? 'bg-[#090909] text-[#D4AF37] shadow-sm'
                : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition-all ${
              activeTab === 'register'
                ? 'bg-[#090909] text-[#D4AF37] shadow-sm'
                : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Register</span>
          </button>
        </div>

        {/* Company Sign In with PIN */}
        {activeTab === 'login' && (
          <>
            {authLoading ? (
              <div className="mt-8 flex flex-col items-center gap-4 py-6">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#090909]/20 dark:border-[#FFFFFF]/20 border-t-[#D4AF37]" />
              </div>
            ) : authStatus === null && !hasLocalPin ? (
              <div className="mt-6 space-y-4 text-center">
                <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-4 py-3 text-xs text-[#D4AF37]">
                  {displayError || 'Unable to reach server authentication service.'}
                </div>
                <button
                  type="button"
                  onClick={() => void refreshAuthStatus()}
                  className="w-full rounded-xl bg-[#D4AF37] py-3 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
                >
                  Retry Connection
                </button>
              </div>
            ) : (
              <form onSubmit={handleSignInSubmit} className="mt-5 space-y-3.5">
                {hasDesktopSupabase && authStatus !== null && !authStatus.hasCloudDb && (
                  <div className="rounded-xl border border-[#D4AF37]/55 bg-[#D4AF37]/10 px-3.5 py-3 text-left">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#D4AF37] mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-xs font-bold text-[#090909] dark:text-[#FFFFFF]">
                          Not connected to cloud database yet
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          To sign in to an existing company from another device, connect your Supabase database once on this PC.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSupaMsg(null);
                            setShowSupabaseModal(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-[11px] font-bold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
                        >
                          <Database className="h-3.5 w-3.5" />
                          <span>Connect Supabase Database</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Company Identifier */}
                <div>
                  <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                    Company Email or Name
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
                    <input
                      ref={identifierInputRef}
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      disabled={submitting}
                      onChange={(e) => {
                        setLocalError(null);
                        setSetupStage('enter');
                        setConfirmSetupPin('');
                        setIdentifier(e.target.value);
                      }}
                      placeholder="you@company.com or company name"
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] pl-9 pr-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Direct PIN Input */}
                <div className="relative">
                  <input
                    ref={pinInputRef}
                    type={showPinDigits ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={activePinValue}
                    disabled={submitting}
                    onChange={(e) => setActivePinDigits(e.target.value)}
                    placeholder={
                      isInitialSetupMode
                        ? setupStage === 'enter'
                          ? 'Create 4–8 digit PIN'
                          : 'Confirm 4–8 digit PIN'
                        : 'Enter 4–8 digit PIN'
                    }
                    aria-label="Company PIN"
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-4 py-2.5 pr-11 text-center font-mono text-lg font-semibold tracking-[0.35em] text-[#090909] dark:text-[#FFFFFF] placeholder:tracking-normal placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:text-[#090909]/45 dark:placeholder:text-[#FFFFFF]/45 focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPinDigits((prev) => !prev)}
                    aria-label={showPinDigits ? 'Hide PIN digits' : 'Show PIN digits'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                  >
                    {showPinDigits ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {/* PIN Dot Indicators */}
                <div
                  className="flex items-center justify-center gap-2.5 py-0.5"
                  aria-label="PIN length indicator"
                >
                  {Array.from({ length: Math.max(4, activePinValue.length) }).map((_, idx) => {
                    const filled = idx < activePinValue.length;
                    return (
                      <div
                        key={idx}
                        className={`h-2.5 w-2.5 rounded-full border transition-all duration-150 ${
                          filled
                            ? 'scale-110 border-[#D4AF37] bg-[#D4AF37]'
                            : 'border-[#090909]/25 dark:border-[#FFFFFF]/25 bg-[#FFFFFF] dark:bg-[#181818]'
                        }`}
                      />
                    );
                  })}
                </div>

                {displayError && (
                  <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-3.5 py-2.5 text-center text-xs font-medium text-[#D4AF37]">
                    {displayError}
                  </div>
                )}

                {/* Tactile Numeric Keypad */}
                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDigit(digit)}
                      className="h-11 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] font-mono text-base font-semibold text-[#090909] dark:text-[#FFFFFF] transition-all duration-100 hover:border-[#D4AF37] hover:bg-[#D4AF37]/10 active:scale-95 disabled:opacity-40"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleClear}
                    className="h-11 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] text-xs font-semibold text-[#090909]/70 dark:text-[#FFFFFF]/70 transition-colors hover:border-[#090909] dark:hover:border-[#D4AF37] hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDigit('0')}
                    className="h-11 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] font-mono text-base font-semibold text-[#090909] dark:text-[#FFFFFF] transition-all duration-100 hover:border-[#D4AF37] hover:bg-[#D4AF37]/10 active:scale-95 disabled:opacity-40"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleBackspace}
                    aria-label="Backspace"
                    className="flex h-11 items-center justify-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] text-[#090909]/75 dark:text-[#FFFFFF]/75 transition-colors hover:border-[#090909] dark:hover:border-[#D4AF37] hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                  >
                    <Delete className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting || activePinValue.length < 4}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#090909] py-3 text-sm font-semibold text-[#D4AF37] border border-[#D4AF37] transition-all hover:bg-[#D4AF37] hover:text-[#090909] disabled:opacity-40"
                >
                  <LogIn className="h-4 w-4" />
                  <span>
                    {isInitialSetupMode
                      ? submitting
                        ? 'Securing PIN...'
                        : setupStage === 'enter'
                        ? 'Continue'
                        : 'Save PIN & Enter'
                      : submitting
                      ? 'Signing In...'
                      : 'Sign In with PIN'}
                  </span>
                </button>

                {isInitialSetupMode && setupStage === 'confirm' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSetupStage('enter');
                      setPin('');
                      setConfirmSetupPin('');
                      setLocalError(null);
                    }}
                    className="w-full text-center text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                  >
                    Start over
                  </button>
                )}

                <p className="text-center text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  New company?{' '}
                  <button
                    type="button"
                    onClick={() => switchTab('register')}
                    className="font-semibold text-[#D4AF37] hover:underline"
                  >
                    Register for a 30-day free trial
                  </button>
                </p>
              </form>
            )}
          </>
        )}

        {/* Register Company Form with PIN */}
        {activeTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                Company Name
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
                <input
                  type="text"
                  required
                  value={regCompanyName}
                  disabled={submitting}
                  onChange={(e) => {
                    setLocalError(null);
                    setRegCompanyName(e.target.value);
                  }}
                  placeholder="e.g. Kigali Retail Ltd"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] pl-9 pr-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                Business Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={regEmail}
                disabled={submitting}
                onChange={(e) => {
                  setLocalError(null);
                  setRegEmail(e.target.value);
                }}
                placeholder="owner@company.com"
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                  Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={regPhone}
                  disabled={submitting}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="+25078..."
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                  Currency
                </label>
                <select
                  value={regCurrency}
                  disabled={submitting}
                  onChange={(e) => setRegCurrency(e.target.value)}
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-2.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="RWF">RWF</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="KES">KES</option>
                  <option value="UGX">UGX</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                  Create PIN (4–8 digits)
                </label>
                <div className="relative">
                  <input
                    type={showRegPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={8}
                    required
                    autoComplete="new-password"
                    value={regPin}
                    disabled={submitting}
                    onChange={(e) => {
                      setLocalError(null);
                      setRegPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                    }}
                    placeholder="••••"
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2.5 pr-8 font-mono tracking-widest text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPin((prev) => !prev)}
                    aria-label={showRegPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#090909]/50 dark:text-[#FFFFFF]/50 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                  >
                    {showRegPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                  Confirm PIN
                </label>
                <input
                  type={showRegPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  required
                  autoComplete="new-password"
                  value={regConfirmPin}
                  disabled={submitting}
                  onChange={(e) => {
                    setLocalError(null);
                    setRegConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8));
                  }}
                  placeholder="••••"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2.5 font-mono tracking-widest text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            {displayError && (
              <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-3.5 py-2.5 text-center text-xs font-medium text-[#D4AF37]">
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] py-3 text-sm font-semibold text-[#090909] transition-all hover:bg-[#090909] hover:text-[#D4AF37] hover:border hover:border-[#D4AF37] disabled:opacity-45"
            >
              <UserPlus className="h-4 w-4" />
              <span>{submitting ? 'Creating Account...' : 'Start 30-Day Free Trial'}</span>
            </button>

            <p className="text-center text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Already registered?{' '}
              <button
                type="button"
                onClick={() => switchTab('login')}
                className="font-semibold text-[#D4AF37] hover:underline"
              >
                Sign in with PIN
              </button>
            </p>
          </form>
        )}

        {isNativeStandalone && (
          <div className="mt-5 border-t border-[#090909]/10 dark:border-[#FFFFFF]/10 pt-4">
            <button
              type="button"
              onClick={() => {
                setSyncUrlInput(syncServerUrl || '');
                setSyncStatusMsg(null);
                setShowSyncPanel((v) => !v);
              }}
              className="w-full text-center text-[11px] font-semibold text-[#D4AF37] hover:underline"
            >
              {syncServerUrl
                ? 'Live Sync Connected · Manage Server'
                : 'Connect Live Sync Server (Optional)'}
            </button>

            {showSyncPanel && (
              <div className="mt-3 space-y-2.5 rounded-2xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.03] dark:bg-[#181818] p-3.5 text-left">
                <p className="text-[11px] leading-relaxed text-[#090909]/70 dark:text-[#FFFFFF]/70">
                  Leave empty to work 100% locally on this phone. Enter your own Supabase-backed Atelier server URL for live real-time sync across devices.
                </p>
                <input
                  type="url"
                  value={syncUrlInput}
                  onChange={(e) => {
                    setSyncUrlInput(e.target.value);
                    setSyncStatusMsg(null);
                  }}
                  placeholder="https://your-atelier-server.com"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
                {syncStatusMsg && (
                  <p className={`text-[11px] ${syncStatusMsg.ok ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                    {syncStatusMsg.text}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={async () => {
                      setSyncBusy(true);
                      const res = await testAndSaveSyncServer(syncUrlInput);
                      setSyncBusy(false);
                      setSyncStatusMsg({
                        text: res.ok
                          ? 'Connected! Sign in above to sync in real time.'
                          : res.error || 'Connection failed.',
                        ok: res.ok,
                      });
                    }}
                    className="flex-1 rounded-xl bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#090909] disabled:opacity-50"
                  >
                    {syncBusy ? 'Testing...' : 'Test & Connect'}
                  </button>
                  {syncServerUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        await disconnectSyncServer();
                        setSyncUrlInput('');
                        setSyncStatusMsg({ text: 'Switched to local on-device mode.', ok: true });
                      }}
                      className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]"
                    >
                      Local Only
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        {hasDesktopSupabase && (
          <div className="mt-4 border-t border-[#090909]/10 dark:border-[#FFFFFF]/10 pt-3.5">
            <button
              type="button"
              onClick={() => {
                setSupaMsg(null);
                setShowSupabaseModal(true);
              }}
              className="flex w-full items-center justify-center gap-1.5 text-[11px] font-semibold text-[#D4AF37] hover:underline"
            >
              {authStatus?.hasCloudDb ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                  <span>Cloud Database Connected · Manage Supabase</span>
                </>
              ) : (
                <>
                  <Database className="h-3.5 w-3.5" />
                  <span>Connect Supabase Cloud Database</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Inline Desktop Supabase Connection Modal (works immediately via Live OTA) */}
      {showSupabaseModal && hasDesktopSupabase && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/80 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Connect Supabase Cloud Database"
          onClick={(e) => {
            if (e.target === e.currentTarget && !supaBusy) setShowSupabaseModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/50 bg-[#121212] p-6 text-[#FFFFFF] shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Multi-Device Cloud Sync
                </p>
                <h2 className="mt-0.5 font-display text-xl font-bold text-[#FFFFFF]">
                  Connect Supabase Database
                </h2>
              </div>
              <button
                type="button"
                disabled={supaBusy}
                onClick={() => setShowSupabaseModal(false)}
                aria-label="Close"
                className="rounded-lg border border-[#FFFFFF]/15 p-1.5 text-[#FFFFFF]/70 hover:border-[#D4AF37] hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-[#FFFFFF]/70">
              Enter the same Supabase Project URL and private{' '}
              <span className="font-mono text-[#D4AF37]">service_role</span> (or{' '}
              <span className="font-mono text-[#D4AF37]">sb_secret_...</span>) key used on your main PC so existing companies sync here in real time. Credentials are saved privately on this computer only.
            </p>

            {supaConfigured && supaKeyRole === 'anon' && (
              <div className="mt-3 rounded-xl border border-[#DC2626]/55 bg-[#DC2626]/15 px-3 py-2 text-[11px] text-[#FCA5A5]">
                Wrong key saved: this PC is using the public anon/publishable key. Paste your private service_role or sb_secret_... key below.
              </div>
            )}

            {supaConfigured && supaKeyRole !== 'anon' && (
              <div className="mt-3 rounded-xl border border-[#16A34A]/45 bg-[#16A34A]/15 px-3 py-2 text-[11px] text-[#86EFAC]">
                Connected to Supabase ({supaUrlInput}). Leave the key blank to keep the saved key.
              </div>
            )}

            <form onSubmit={handleSaveSupabase} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#FFFFFF]/90">
                  Supabase Project URL
                </label>
                <input
                  type="url"
                  required
                  value={supaUrlInput}
                  disabled={supaBusy}
                  onChange={(e) => {
                    setSupaMsg(null);
                    setSupaUrlInput(e.target.value);
                  }}
                  placeholder="https://your-project-id.supabase.co"
                  className="w-full rounded-xl border border-[#FFFFFF]/20 bg-[#1A1A1A] px-3 py-2.5 font-mono text-xs text-[#FFFFFF] placeholder:text-[#FFFFFF]/35 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#FFFFFF]/90">
                  Service Role / Secret Key
                </label>
                <div className="relative">
                  <input
                    type={showSupaKey ? 'text' : 'password'}
                    required={!supaConfigured}
                    value={supaKeyInput}
                    disabled={supaBusy}
                    onChange={(e) => {
                      setSupaMsg(null);
                      setSupaKeyInput(e.target.value);
                    }}
                    placeholder={
                      supaConfigured
                        ? 'Saved on this PC (leave blank to keep)'
                        : 'Paste service_role (JWT) or sb_secret_...'
                    }
                    className="w-full rounded-xl border border-[#FFFFFF]/20 bg-[#1A1A1A] px-3 py-2.5 pr-10 font-mono text-xs text-[#FFFFFF] placeholder:text-[#FFFFFF]/35 focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSupaKey((prev) => !prev)}
                    aria-label={showSupaKey ? 'Hide key' : 'Show key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#FFFFFF]/55 hover:text-[#FFFFFF]"
                  >
                    {showSupaKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {supaMsg && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs ${
                    supaMsg.ok
                      ? 'border border-[#16A34A]/45 bg-[#16A34A]/15 text-[#86EFAC]'
                      : 'border border-[#DC2626]/45 bg-[#DC2626]/15 text-[#FCA5A5]'
                  }`}
                >
                  {supaMsg.text}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={supaBusy}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#090909] transition-colors hover:bg-[#FFFFFF] disabled:opacity-55"
                >
                  {supaBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{supaBusy ? 'Testing…' : 'Test & Connect'}</span>
                </button>
                <button
                  type="button"
                  disabled={supaBusy}
                  onClick={() => setShowSupabaseModal(false)}
                  className="rounded-xl border border-[#FFFFFF]/20 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF]/85 hover:border-[#D4AF37]"
                >
                  Cancel
                </button>
              </div>

              {supaConfigured && (
                <button
                  type="button"
                  disabled={supaBusy}
                  onClick={() => void handleClearSupabase()}
                  className="w-full rounded-xl border border-[#DC2626]/40 py-2 text-[11px] font-semibold text-[#FCA5A5] hover:bg-[#DC2626]/15 disabled:opacity-50"
                >
                  Disconnect &amp; Use Local Storage Only
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
