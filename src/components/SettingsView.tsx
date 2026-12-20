import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  Download,
  ImagePlus,
  Lock,
  Moon,
  RefreshCw,
  Save,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { BusinessData, DateFormatOption } from '../types/business';
import { buildUnifiedTransactions, generateIncomeStatement } from '../utils/calculations';
import {
  exportDailySummaryCsv,
  exportExpensesCsv,
  exportIncomeStatementCsv,
  exportInventoryCsv,
  exportPurchasesCsv,
  exportSalesCsv,
  exportStockMovementsCsv,
  exportTransactionsCsv,
} from '../utils/csvExport';
import { exportBackupJson, parseBackupJson, SYSTEM_LOGO_URL } from '../utils/storage';
import { ConfirmModal } from './ConfirmModal';
import { PWAInstallButton } from './PWAInstallButton';

export const SettingsView: React.FC = () => {
  const {
    data,
    authStatus,
    syncState,
    connectedDevices,
    lastSyncedAt,
    pendingSyncCount,
    themeMode,
    toggleTheme,
    syncNow,
    changePin,
    lockApp,
    updateSettings,
    restoreFromBackup,
    mergeFromBackup,
    clearAllData,
    showToast,
    subscription,
    setBillingModalOpen,
    cancelSubscription,
    refreshSubscription,
    activeCompanyName,
    isNativeStandalone,
    syncServerUrl,
    testAndSaveSyncServer,
    disconnectSyncServer,
  } = useBusiness();

  const [syncUrlDraft, setSyncUrlDraft] = useState(syncServerUrl || '');
  const [syncCfgMsg, setSyncCfgMsg] = useState<string | null>(null);
  const [syncCfgBusy, setSyncCfgBusy] = useState(false);

  useEffect(() => {
    setSyncUrlDraft(syncServerUrl || '');
  }, [syncServerUrl]);

  useEffect(() => {
    void refreshSubscription();
  }, [refreshSubscription]);

  const isDark = themeMode === 'dark';
  const [syncingManual, setSyncingManual] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const [businessName, setBusinessName] = useState(data.settings.businessName);
  const [currency, setCurrency] = useState(data.settings.currency);
  const [dateFormat, setDateFormat] = useState<DateFormatOption>(data.settings.dateFormat);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(data.settings.logoDataUrl);

  useEffect(() => {
    setBusinessName(data.settings.businessName);
    setCurrency(data.settings.currency);
    setDateFormat(data.settings.dateFormat);
    setLogoDataUrl(data.settings.logoDataUrl);
  }, [
    data.settings.businessName,
    data.settings.currency,
    data.settings.dateFormat,
    data.settings.logoDataUrl,
  ]);

  const [pendingRestore, setPendingRestore] = useState<BusinessData | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      businessName,
      currency,
      dateFormat,
      logoDataUrl,
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file for the business logo.', 'neutral');
      return;
    }
    if (file.size > 1_000_000) {
      showToast('Logo image must be smaller than 1 MB for LocalStorage compatibility.', 'neutral');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        updateSettings({ logoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleBackupFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setRestoreError('Unable to read the selected file.');
        return;
      }
      const parsed = parseBackupJson(reader.result);
      if (parsed.error || !parsed.data) {
        setRestoreError(parsed.error || 'Invalid backup file.');
        return;
      }
      setPendingRestore(parsed.data);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportAllCsvs = () => {
    const now = new Date();
    const transactions = buildUnifiedTransactions(data.sales, data.purchases, data.expenses);
    const statement = generateIncomeStatement(data, now.getMonth(), now.getFullYear());

    exportSalesCsv(data.sales, data.settings.dateFormat, data.settings.currency);
    exportPurchasesCsv(data.purchases, data.settings.dateFormat, data.settings.currency);
    exportExpensesCsv(data.expenses, data.settings.dateFormat, data.settings.currency);
    exportInventoryCsv(data.products, data.settings.dateFormat, data.settings.currency);
    exportStockMovementsCsv(data.stockMovements, data.settings.dateFormat, data.settings.currency);
    exportDailySummaryCsv(
      data.sales,
      data.purchases,
      data.expenses,
      data.settings.currency,
      undefined,
      undefined,
      data.settings.dateFormat
    );
    exportIncomeStatementCsv(statement, data.settings.businessName, data.settings.currency, {
      products: data.products,
      sales: data.sales,
      dateFormat: data.settings.dateFormat,
    });
    exportTransactionsCsv(transactions, data.settings.dateFormat, data.settings.currency);
    showToast('Exported all 8 CSV reports');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
          Settings & Data Management
        </h1>
        <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
          Configure your business identity, appearance theme, currency, cross-device sync, JSON backups, and CSV exports.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Business Profile Form */}
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-5"
        >
          <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">Business Profile</h2>

          {/* Logo Upload */}
          <div className="flex items-center gap-4">
            <img
              src={logoDataUrl || SYSTEM_LOGO_URL}
              alt="Business logo"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-2xl object-contain p-1 border border-[#D4AF37] bg-[#090909]"
            />

            <div className="space-y-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload Logo
                </button>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoDataUrl(null);
                      updateSettings({ logoDataUrl: null });
                    }}
                    className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3 py-2 text-xs font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                  >
                    Remove
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">PNG or JPG under 1 MB</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
              Business Name
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              required
              className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                Currency Code
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="RWF">RWF (Rwandan Franc)</option>
                <option value="USD">USD (US Dollar)</option>
                <option value="EUR">EUR (Euro)</option>
                <option value="KES">KES (Kenyan Shilling)</option>
                <option value="UGX">UGX (Ugandan Shilling)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                Date Display Format
              </label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as DateFormatOption)}
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-14)</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY (14/12/2026)</option>
                <option value="MMM D, YYYY">MMM D, YYYY (Dec 14, 2026)</option>
              </select>
            </div>
          </div>

          {/* Appearance Theme Toggle (Synced across all installed devices) */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.02] dark:bg-[#181818] px-4 py-3">
            <div className="flex items-center gap-3">
              {isDark ? (
                <Moon className="h-4 w-4 shrink-0 text-[#D4AF37]" />
              ) : (
                <Sun className="h-4 w-4 shrink-0 text-[#D4AF37]" />
              )}
              <div>
                <p className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Appearance Mode ({isDark ? 'Dark Obsidian' : 'Light Ivory'})
                </p>
                <p className="text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Syncs Light or Dark mode instantly across all installed Atelier Business Manager apps
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              onClick={toggleTheme}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                isDark ? 'bg-[#D4AF37]' : 'bg-[#090909]/20'
              }`}
              aria-label="Toggle Dark or Light Mode"
            >
              <span
                className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                  isDark ? 'translate-x-6 bg-[#090909]' : 'translate-x-1 bg-[#FFFFFF]'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.02] dark:bg-[#181818] px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Dashboard Rwanda Inflation Monitor
              </p>
              <p className="text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                Display real-time Rwanda CPI graphs &amp; policy rates on the executive dashboard
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={data.settings.showRwandaInflation !== false}
              onClick={() =>
                updateSettings({
                  showRwandaInflation: data.settings.showRwandaInflation === false,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                data.settings.showRwandaInflation !== false ? 'bg-[#090909] dark:bg-[#D4AF37]' : 'bg-[#090909]/20 dark:bg-[#FFFFFF]/20'
              }`}
              aria-label="Toggle Rwanda Inflation Monitor on Dashboard"
            >
              <span
                className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ${
                  data.settings.showRwandaInflation !== false
                    ? 'translate-x-6 bg-[#D4AF37] dark:bg-[#090909]'
                    : 'translate-x-1 bg-[#FFFFFF]'
                }`}
              />
            </button>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37]"
          >
            <Save className="h-3.5 w-3.5" />
            Save Business Settings
          </button>
        </form>

        {/* Backup, Restore & Export All */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Data Backup & Restoration
            </h2>
            <p className="text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65 leading-relaxed">
              Your workspace holds {data.products.length} products, {data.sales.length} sales, {data.purchases.length} purchases, and {data.expenses.length} expenses. To transfer offline records from your phone to this computer app, export a JSON backup on your phone and choose <strong>Import &amp; Merge Backup</strong> here.
            </p>

            {restoreError && (
              <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-4 py-3 text-xs text-[#D4AF37]">
                {restoreError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  exportBackupJson(data);
                  showToast('JSON backup downloaded');
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#D4AF37] dark:text-[#090909] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON Backup
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                Import &amp; Merge Backup
              </button>

              <button
                type="button"
                onClick={handleExportAllCsvs}
                className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37] bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Export All CSV Reports
              </button>
            </div>
          </div>

          {/* Cross-Device Sync & Security PIN Card */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Security PIN & Real-Time Sync
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setSyncingManual(true);
                    await syncNow();
                    setSyncingManual(false);
                  }}
                  disabled={syncingManual}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/50 px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingManual ? 'animate-spin' : ''}`} />
                  {syncingManual ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  onClick={lockApp}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#090909] dark:bg-[#1A1A1A] border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Lock Now
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.02] dark:bg-[#181818] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65">Sync Engine</span>
                <span className="font-mono font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  {authStatus?.hasCloudDb || authStatus?.syncProvider === 'supabase'
                    ? 'Supabase PostgreSQL + Realtime'
                    : 'Live Server + WebSocket Sync'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65 shrink-0">Connection</span>
                <span className="font-mono font-semibold text-[#D4AF37] text-right truncate">
                  {isNativeStandalone && !syncServerUrl
                    ? 'On-Device Local Storage'
                    : syncState === 'live'
                    ? `Live · ${connectedDevices} active ${connectedDevices === 1 ? 'device' : 'devices'}`
                    : syncState === 'connecting'
                    ? 'Connecting...'
                    : 'Offline (Local Cache)'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65 shrink-0">Database &amp; Device Queue</span>
                <span className="font-mono font-semibold text-[#090909] dark:text-[#FFFFFF] tabular-nums text-right">
                  {pendingSyncCount > 0
                    ? `${pendingSyncCount} ${pendingSyncCount === 1 ? 'change' : 'changes'} queued`
                    : 'All changes synced'}
                </span>
              </div>
              {lastSyncedAt && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65 shrink-0">Last Synced</span>
                  <span className="font-mono text-[#090909]/80 dark:text-[#FFFFFF]/80 tabular-nums">
                    {new Date(lastSyncedAt).toLocaleTimeString()}
                  </span>
                </div>
              )}
            </div>

            {isNativeStandalone && (
              <div className="rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/5 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Live Real-Time Sync Server (Optional)
                </p>
                <p className="text-[11px] text-[#090909]/65 dark:text-[#FFFFFF]/65 leading-relaxed">
                  Connect this phone APK to your Supabase-backed Atelier server URL for instant real-time sync with your Windows apps and other devices. Leave blank for offline on-device storage.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={syncUrlDraft}
                    onChange={(e) => {
                      setSyncUrlDraft(e.target.value);
                      setSyncCfgMsg(null);
                    }}
                    placeholder="https://your-atelier-server.com"
                    className="flex-1 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={syncCfgBusy}
                    onClick={async () => {
                      setSyncCfgBusy(true);
                      const res = await testAndSaveSyncServer(syncUrlDraft);
                      setSyncCfgBusy(false);
                      setSyncCfgMsg(res.ok ? 'Connected! Locking to sign in live.' : res.error || 'Failed to connect.');
                    }}
                    className="rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#090909] shrink-0 disabled:opacity-50"
                  >
                    {syncCfgBusy ? 'Testing...' : 'Connect'}
                  </button>
                  {syncServerUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        await disconnectSyncServer();
                        setSyncCfgMsg('Switched to on-device local mode.');
                      }}
                      className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] shrink-0"
                    >
                      Local Only
                    </button>
                  )}
                </div>
                {syncCfgMsg && (
                  <p className="text-[11px] font-medium text-[#D4AF37]">{syncCfgMsg}</p>
                )}
              </div>
            )}

            <p className="text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60 leading-relaxed">
              Changes made on your phone or computer merge and broadcast in real time when connected to the same live Atelier server / Supabase database.
            </p>

            {authStatus?.envPinActive && (
              <p className="text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                Currently using initial <span className="font-mono">APP_PIN</span> fallback. Set a personal PIN below to override it.
              </p>
            )}
            <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPinMsg(null);
                  const res = await changePin(currentPin, newPin);
                  if (!res.ok) {
                    setPinMsg(res.error || 'Could not change PIN.');
                  } else {
                    setCurrentPin('');
                    setNewPin('');
                    setPinMsg('PIN updated successfully.');
                  }
                }}
                className="space-y-3 pt-1"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                      Current PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4,8}"
                      maxLength={8}
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="4-8 digits"
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                      New PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4,8}"
                      maxLength={8}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="4-8 digits"
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>
                {pinMsg && <p className="text-xs font-medium text-[#090909] dark:text-[#D4AF37]">{pinMsg}</p>}
                <button
                  type="submit"
                  className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
                >
                  Update Security PIN
                </button>
              </form>
          </div>

          {/* Subscription & MoMo Billing Card */}
          <div className="rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Subscription &amp; MoMo Billing
                </h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  subscription?.effectiveStatus === 'cancelled'
                    ? 'bg-[#F97316]/15 text-[#F97316] border border-[#F97316]/40'
                    : subscription?.isExpired
                    ? 'bg-[#DC2626]/15 text-[#DC2626] border border-[#DC2626]/40'
                    : subscription?.effectiveStatus === 'active'
                    ? 'bg-[#16A34A]/15 text-[#16A34A]'
                    : 'bg-[#D4AF37]/15 text-[#090909] dark:text-[#D4AF37]'
                }`}
              >
                {subscription?.effectiveStatus === 'cancelled'
                  ? 'Cancelled'
                  : subscription?.isExpired
                  ? 'Expired'
                  : subscription?.effectiveStatus === 'active'
                  ? 'Active Paid'
                  : '30-Day Trial'}
              </span>
            </div>

            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.02] dark:bg-[#181818] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65">Company</span>
                <span className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  {subscription?.company.name || data.settings.businessName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65">Subscription Plans</span>
                <span className="font-mono font-semibold text-[#090909] dark:text-[#FFFFFF] tabular-nums text-right">
                  {(subscription?.config.sixMonthPriceRwf ?? 100000).toLocaleString('en-US')} RWF / 6m ·{' '}
                  {(subscription?.config.yearlyPriceRwf ?? 250000).toLocaleString('en-US')} RWF / yr
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65">Time Remaining</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    subscription?.effectiveStatus === 'cancelled'
                      ? 'text-[#F97316]'
                      : subscription?.isExpired
                      ? 'text-[#DC2626]'
                      : 'text-[#D4AF37]'
                  }`}
                >
                  {subscription
                    ? subscription.effectiveStatus === 'cancelled'
                      ? 'Cancelled'
                      : subscription.isExpired
                      ? 'Renewal Required'
                      : `${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'day' : 'days'} left`
                    : 'Loading...'}
                </span>
              </div>
              {subscription && (
                <div className="flex items-center justify-between">
                  <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65">
                    {subscription.effectiveStatus === 'cancelled' ? 'Cancelled On' : 'Current Period Ends'}
                  </span>
                  <span className="font-mono text-[#090909]/80 dark:text-[#FFFFFF]/80 tabular-nums">
                    {subscription.effectiveStatus === 'cancelled'
                      ? new Date(subscription.company.updatedAt).toLocaleDateString()
                      : new Date(subscription.company.currentPeriodEndsAt).toLocaleDateString()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[#090909]/65 dark:text-[#FFFFFF]/65">MoMo Payment Number</span>
                <span className="font-mono font-semibold text-[#090909] dark:text-[#D4AF37]">
                  {subscription?.config.momoPaymentNumber || '+250793415218'}
                </span>
              </div>
            </div>

            {subscription?.effectiveStatus === 'cancelled' && (
              <div className="rounded-xl border border-[#F97316]/35 bg-[#F97316]/10 px-3.5 py-2.5 text-xs text-[#090909]/85 dark:text-[#FFFFFF]/85 space-y-1">
                <p className="font-semibold text-[#F97316]">
                  Subscription cancelled and synced with the Admin Console.
                </p>
                {subscription.company.notes && (
                  <p className="text-[11px] text-[#090909]/70 dark:text-[#FFFFFF]/70">
                    {subscription.company.notes}
                  </p>
                )}
                <p className="text-[11px] text-[#090909]/70 dark:text-[#FFFFFF]/70">
                  All your business data remains safe. You can re-subscribe at any time.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setBillingModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
              >
                <CreditCard className="h-3.5 w-3.5" />
                {subscription?.effectiveStatus === 'cancelled'
                  ? 'Re-subscribe via MoMo'
                  : 'Manage / Pay via MoMo'}
              </button>
              {!subscription && (
                <button
                  type="button"
                  onClick={() => void refreshSubscription()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-3.5 py-2.5 text-xs font-medium text-[#090909]/75 dark:text-[#FFFFFF]/75 hover:border-[#D4AF37]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Status
                </button>
              )}
              {subscription?.effectiveStatus !== 'cancelled' &&
                subscription?.effectiveStatus !== 'suspended' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelError(null);
                      setCancelReason('');
                      setCancelModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#F97316]/60 bg-[#F97316]/10 px-4 py-2.5 text-xs font-semibold text-[#F97316] hover:bg-[#F97316] hover:text-[#FFFFFF] transition-colors"
                  >
                    Cancel Subscription
                  </button>
                )}
            </div>
          </div>

          {/* Desktop & Offline App Installation */}
          <div className="rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Install on Computer & Offline Access
            </h2>
            <p className="text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65 leading-relaxed">
              Install Atelier Business Manager as a standalone desktop application on Windows, macOS, or Linux. Once installed, it opens in its own window and continues working offline with your saved browser data.
            </p>
            <div className="pt-1">
              <PWAInstallButton variant="card" />
            </div>
          </div>

          {/* Danger Zone */}
          <div className="rounded-2xl border border-[#D4AF37]/45 bg-[#090909] dark:bg-[#161616] p-6 text-[#FFFFFF] space-y-3">
            <div className="flex items-center gap-2.5 text-[#D4AF37]">
              <AlertTriangle className="h-5 w-5" />
              <h2 className="text-base font-semibold">Reset & Clear All Data</h2>
            </div>
            <p className="text-xs text-[#FFFFFF]/70 leading-relaxed">
              Permanently erase all products, sales, purchases, operating expenses, and stock movements stored in this browser. Export a JSON backup before clearing.
            </p>
            <button
              type="button"
              onClick={() => setClearModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All Application Data
            </button>
          </div>
        </div>
      </div>

      {/* Confirm Restore / Merge Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-backup-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl space-y-4">
            <h3
              id="restore-backup-title"
              className="text-lg font-semibold text-[#090909] dark:text-[#FFFFFF]"
            >
              Sync From JSON Backup
            </h3>
            <p className="text-sm leading-relaxed text-[#090909]/75 dark:text-[#FFFFFF]/75">
              Backup contains {pendingRestore.products.length} products, {pendingRestore.sales.length} sales, {pendingRestore.purchases.length} purchases, and {pendingRestore.expenses.length} expenses. Merge keeps existing records on this computer and adds all changes from the backup.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-4 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#090909]/40 dark:hover:border-[#D4AF37]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  restoreFromBackup(pendingRestore);
                  setBusinessName(pendingRestore.settings.businessName);
                  setCurrency(pendingRestore.settings.currency);
                  setDateFormat(pendingRestore.settings.dateFormat);
                  setLogoDataUrl(pendingRestore.settings.logoDataUrl);
                  setPendingRestore(null);
                }}
                className="rounded-xl border border-[#090909]/25 dark:border-[#FFFFFF]/25 px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
              >
                Replace All
              </button>
              <button
                type="button"
                onClick={() => {
                  mergeFromBackup(pendingRestore);
                  setPendingRestore(null);
                }}
                className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
              >
                Merge &amp; Sync (Recommended)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear All Modal */}
      <ConfirmModal
        open={clearModalOpen}
        title="Warning: Clear All Business Data"
        confirmLabel="Yes, Erase Everything"
        message="This action permanently deletes every product, sale, purchase, operating expense, and stock movement from LocalStorage and cannot be undone without a JSON backup."
        onConfirm={() => {
          clearAllData();
          setBusinessName(activeCompanyName || 'My Company');
          setCurrency('RWF');
          setDateFormat('YYYY-MM-DD');
          setLogoDataUrl(null);
          setClearModalOpen(false);
        }}
        onCancel={() => setClearModalOpen(false)}
      />

      {/* Confirm Cancel Subscription Modal */}
      {cancelModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-sub-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#F97316]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl space-y-4">
            <h3
              id="cancel-sub-title"
              className="text-lg font-semibold text-[#090909] dark:text-[#FFFFFF]"
            >
              Cancel Subscription?
            </h3>
            <p className="text-xs leading-relaxed text-[#090909]/70 dark:text-[#FFFFFF]/70">
              Your cancellation will sync immediately to the Admin Console. All your business data remains safe, and you can re-subscribe anytime.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                Reason (Optional)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Pausing operations, switching plan..."
                maxLength={200}
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#F97316] focus:outline-none"
              />
            </div>
            {cancelError && <p className="text-xs text-[#DC2626]">{cancelError}</p>}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelModalOpen(false)}
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/20 px-4 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF]"
              >
                Keep Plan
              </button>
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={async () => {
                  setCancelError(null);
                  setCancelSubmitting(true);
                  const res = await cancelSubscription(cancelReason);
                  setCancelSubmitting(false);
                  if (!res.ok) {
                    setCancelError(res.error || 'Could not cancel subscription.');
                    return;
                  }
                  setCancelModalOpen(false);
                }}
                className="rounded-xl bg-[#F97316] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:brightness-105 disabled:opacity-50"
              >
                {cancelSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Individual CSV Export Reference */}
      <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Individual CSV Downloads
            </h2>
            <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Excel-compatible UTF-8 CSV files with proper headers and numeric amounts.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => exportSalesCsv(data.sales, data.settings.dateFormat, data.settings.currency)}
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>All Sales</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() => exportPurchasesCsv(data.purchases, data.settings.dateFormat, data.settings.currency)}
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>All Purchases</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() => exportExpensesCsv(data.expenses, data.settings.dateFormat, data.settings.currency)}
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>All Expenses</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() => exportInventoryCsv(data.products, data.settings.dateFormat, data.settings.currency)}
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>Inventory List</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() =>
              exportStockMovementsCsv(data.stockMovements, data.settings.dateFormat, data.settings.currency)
            }
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>Stock Movements</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() =>
              exportDailySummaryCsv(
                data.sales,
                data.purchases,
                data.expenses,
                data.settings.currency,
                undefined,
                undefined,
                data.settings.dateFormat
              )
            }
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>Daily Summary</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              const stmt = generateIncomeStatement(data, now.getMonth(), now.getFullYear());
              exportIncomeStatementCsv(stmt, data.settings.businessName, data.settings.currency, {
                products: data.products,
                sales: data.sales,
                dateFormat: data.settings.dateFormat,
              });
            }}
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>Income Statement</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
          <button
            type="button"
            onClick={() => {
              const tx = buildUnifiedTransactions(data.sales, data.purchases, data.expenses);
              exportTransactionsCsv(tx, data.settings.dateFormat, data.settings.currency);
            }}
            className="flex items-center justify-between rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2.5 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <span>All Transactions</span>
            <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
          </button>
        </div>
      </div>
    </div>
  );
};
