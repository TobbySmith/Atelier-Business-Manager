import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Database,
  Edit2,
  Lock,
  LogOut,
  Monitor,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AdminDevicesPanel } from './AdminDevicesPanel';
import { useBusiness } from '../context/BusinessContext';
import type {
  BillingPaymentMethod,
  CompanyAccount,
  PaymentStatus,
  SubscriptionPayment,
  SubscriptionStatus,
} from '../types/platform';

function formatRwf(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} RWF`;
}

function formatCompactRwf(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(Math.round(amount));
}

function daysLeftFor(company: CompanyAccount): number {
  const endMs = new Date(company.currentPeriodEndsAt || company.trialEndsAt).getTime();
  if (!Number.isFinite(endMs) || endMs <= Date.now()) return 0;
  return Math.ceil((endMs - Date.now()) / (24 * 60 * 60 * 1000));
}

function effectiveCompanyStatus(company: CompanyAccount): SubscriptionStatus {
  if (company.status === 'suspended') return 'suspended';
  if (company.status === 'cancelled') return 'cancelled';
  const endMs = new Date(company.currentPeriodEndsAt || company.trialEndsAt).getTime();
  if (!Number.isFinite(endMs) || endMs <= Date.now()) return 'expired';
  return company.status === 'active' ? 'active' : 'trial';
}

const STATUS_STYLES: Record<SubscriptionStatus, { label: string; textClass: string; dotClass: string }> = {
  active: { label: 'Active Paid', textClass: 'text-[#16A34A]', dotClass: 'bg-[#16A34A]' },
  trial: { label: '30-Day Trial', textClass: 'text-[#D4AF37]', dotClass: 'bg-[#D4AF37]' },
  expired: { label: 'Expired · Due', textClass: 'text-[#DC2626]', dotClass: 'bg-[#DC2626]' },
  cancelled: { label: 'Cancelled', textClass: 'text-[#F97316]', dotClass: 'bg-[#F97316]' },
  suspended: { label: 'Suspended', textClass: 'text-[#71717A]', dotClass: 'bg-[#71717A]' },
};

const ChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  isCurrency?: boolean;
}> = ({ active, payload, label, isCurrency = false }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[#D4AF37]/60 bg-[#090909] px-3.5 py-2.5 text-xs text-[#FFFFFF] shadow-xl">
      <p className="mb-1.5 font-semibold text-[#D4AF37]">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const entryName = String(entry.name || '');
          const formatAsCurrency =
            isCurrency || entryName.includes('RWF') || entryName.includes('Revenue');
          return (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="text-[#FFFFFF]/80">{entry.name}</span>
              <span className="font-mono font-semibold tabular-nums text-[#FFFFFF]">
                {formatAsCurrency
                  ? formatRwf(Number(entry.value || 0))
                  : Number(entry.value || 0).toLocaleString('en-US')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AdminDashboardView: React.FC = () => {
  const {
    themeMode,
    adminAuthStatus,
    adminUnlocked,
    adminOverview,
    adminLoading,
    refreshAdminAuthStatus,
    adminSetupPassword,
    adminLogin,
    adminUpdateEmail,
    adminLogout,
    refreshAdminOverview,
    adminCreateCompany,
    adminUpdateCompany,
    adminDeleteCompany,
    adminRecordPayment,
    adminReviewPayment,
    adminUpdatePayment,
    adminDeletePayment,
    adminUpdateConfig,
    adminDbStatus,
    adminDbLoading,
    refreshAdminDbStatus,
    adminSyncDatabaseNow,
    adminFetchMigrationSql,
    adminDevicesOverview,
    refreshAdminDevices,
  } = useBusiness();

  useEffect(() => {
    if (adminUnlocked) {
      void refreshAdminDevices();
    }
  }, [adminUnlocked, refreshAdminDevices]);

  const deviceSummary = adminDevicesOverview?.summary ||
    adminOverview?.deviceSummary || { total: 0, online: 0, active: 0, disabled: 0 };

  const isDark = themeMode === 'dark';
  const gridStroke = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(9,9,9,0.08)';
  const tickColor = isDark ? 'rgba(255,255,255,0.65)' : 'rgba(9,9,9,0.6)';
  const contrastStroke = isDark ? '#FFFFFF' : '#090909';

  // Admin Gate state
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Admin Access Email setting inside Billing tab
  const [cfgAdminEmail, setCfgAdminEmail] = useState('');
  const [cfgEmailSaving, setCfgEmailSaving] = useState(false);
  const [cfgEmailMsg, setCfgEmailMsg] = useState<string | null>(null);

  // Dashboard UI state
  const [revenueMode, setRevenueMode] = useState<'monthly' | 'cumulative'>('monthly');
  const [activeTab, setActiveTab] = useState<
    'overview' | 'companies' | 'devices' | 'expired' | 'cancelled' | 'payments' | 'billing'
  >('overview');
  const [companySearch, setCompanySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');

  // Modals
  const [addCompanyOpen, setAddCompanyOpen] = useState(false);
  const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<SubscriptionPayment | null>(null);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);

  // Add Company form
  const [newCompName, setNewCompName] = useState('');
  const [newCompEmail, setNewCompEmail] = useState('');
  const [newCompPhone, setNewCompPhone] = useState('');
  const [newCompPassword, setNewCompPassword] = useState('');
  const [newCompTrialDays, setNewCompTrialDays] = useState('30');
  const [newCompFee, setNewCompFee] = useState('2500');
  const [newCompStatus, setNewCompStatus] = useState<SubscriptionStatus>('trial');
  const [newCompError, setNewCompError] = useState<string | null>(null);

  // Record Payment form
  const [payCompanyId, setPayCompanyId] = useState('');
  const [payMonths, setPayMonths] = useState('1');
  const [payAmount, setPayAmount] = useState('2500');
  const [payMethod, setPayMethod] = useState<BillingPaymentMethod>('MTN MoMo');
  const [payPhone, setPayPhone] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  // Edit Payment form
  const [editPayMonths, setEditPayMonths] = useState('1');
  const [editPayAmount, setEditPayAmount] = useState('2500');
  const [editPayMethod, setEditPayMethod] = useState<BillingPaymentMethod>('MTN MoMo');
  const [editPayPhone, setEditPayPhone] = useState('');
  const [editPayRef, setEditPayRef] = useState('');
  const [editPayStatus, setEditPayStatus] = useState<PaymentStatus>('verified');
  const [editPayNotes, setEditPayNotes] = useState('');
  const [editPayError, setEditPayError] = useState<string | null>(null);

  // Billing Config form
  const [cfgSystemName, setCfgSystemName] = useState('Atelier Business Manager');
  const [cfgMonthlyPrice, setCfgMonthlyPrice] = useState('2500');
  const [cfgSixMonthPrice, setCfgSixMonthPrice] = useState('15000');
  const [cfgYearlyPrice, setCfgYearlyPrice] = useState('30000');
  const [cfgTrialDays, setCfgTrialDays] = useState('30');
  const [cfgMomoNumber, setCfgMomoNumber] = useState('+250793415218');
  const [cfgMomoName, setCfgMomoName] = useState('Atelier Business Manager');
  const [cfgSaving, setCfgSaving] = useState(false);

  // Supabase SQL migration helper
  const [migrationSql, setMigrationSql] = useState<string | null>(null);
  const [sqlLoading, setSqlLoading] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);

  useEffect(() => {
    void refreshAdminAuthStatus();
  }, [refreshAdminAuthStatus]);

  useEffect(() => {
    if (adminUnlocked && !adminOverview) {
      void refreshAdminOverview();
    }
  }, [adminUnlocked, adminOverview, refreshAdminOverview]);

  const lastConfigUpdatedAtRef = React.useRef<string>('');
  const lastAdminEmailRef = React.useRef<string>('');

  useEffect(() => {
    if (adminUnlocked) {
      void refreshAdminDbStatus(false);
    }
  }, [adminUnlocked, refreshAdminDbStatus]);

  useEffect(() => {
    if (!adminOverview) return;
    const nextCfgUpdatedAt = adminOverview.state.config.updatedAt || '';
    if (nextCfgUpdatedAt !== lastConfigUpdatedAtRef.current) {
      lastConfigUpdatedAtRef.current = nextCfgUpdatedAt;
      setCfgSystemName(adminOverview.state.config.systemName);
      setCfgMonthlyPrice(String(adminOverview.state.config.monthlyPriceRwf ?? 2_500));
      setCfgSixMonthPrice(String(adminOverview.state.config.sixMonthPriceRwf ?? 15_000));
      setCfgYearlyPrice(String(adminOverview.state.config.yearlyPriceRwf ?? 30_000));
      setCfgTrialDays(String(adminOverview.state.config.trialDays));
      setCfgMomoNumber(adminOverview.state.config.momoPaymentNumber);
      setCfgMomoName(adminOverview.state.config.momoAccountName);
    }
    if (
      typeof adminOverview.adminEmail === 'string' &&
      adminOverview.adminEmail !== lastAdminEmailRef.current
    ) {
      lastAdminEmailRef.current = adminOverview.adminEmail;
      setCfgAdminEmail(adminOverview.adminEmail);
    }
  }, [adminOverview]);

  const companies = adminOverview?.state.companies || [];
  const payments = adminOverview?.state.payments || [];
  const analytics = adminOverview?.analytics;

  const filteredCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    return companies.filter((c) => {
      const eff = effectiveCompanyStatus(c);
      if (statusFilter !== 'all' && eff !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.ownerEmail.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [companies, companySearch, statusFilter]);

  const expiredCompaniesList = useMemo(
    () => companies.filter((c) => effectiveCompanyStatus(c) === 'expired'),
    [companies]
  );

  const cancelledCompaniesList = useMemo(
    () => companies.filter((c) => effectiveCompanyStatus(c) === 'cancelled'),
    [companies]
  );

  const planBreakdownData = useMemo(() => {
    if (analytics?.planBreakdown && analytics.planBreakdown.length > 0) {
      return analytics.planBreakdown;
    }
    const yearlyPrice = Number(adminOverview?.state.config.yearlyPriceRwf ?? 30_000);
    const sixMonthPrice = Number(adminOverview?.state.config.sixMonthPriceRwf ?? 15_000);
    const classify = (c: CompanyAccount) => {
      const pl = (c.planName || '').toLowerCase();
      if (pl.includes('year') || Number(c.monthlyFeeRwf) === yearlyPrice) return '1 Year Plan';
      if (pl.includes('6 month') || Number(c.monthlyFeeRwf) === sixMonthPrice) return '6 Months Plan';
      return '1 Month Plan';
    };
    return [
      { plan: '1 Month Plan', color: '#38BDF8' },
      { plan: '6 Months Plan', color: '#D4AF37' },
      { plan: '1 Year Plan', color: '#16A34A' },
    ].map(({ plan, color }) => {
      const group = companies.filter((c) => classify(c) === plan);
      return {
        plan,
        companies: group.length,
        activeCount: group.filter((c) => {
          const eff = effectiveCompanyStatus(c);
          return eff === 'active' || eff === 'trial';
        }).length,
        revenueRwf: payments
          .filter((p) => {
            if (p.status !== 'verified') return false;
            if (plan === '1 Year Plan') return p.monthsCovered >= 12;
            if (plan === '6 Months Plan') return p.monthsCovered >= 6 && p.monthsCovered < 12;
            return p.monthsCovered < 6;
          })
          .reduce((sum, p) => sum + Number(p.amountRwf || 0), 0),
        color,
      };
    });
  }, [adminOverview?.state.config.sixMonthPriceRwf, adminOverview?.state.config.yearlyPriceRwf, analytics?.planBreakdown, companies, payments]);

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'pending'),
    [payments]
  );

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentFilter !== 'all' && p.status !== paymentFilter) return false;
      if (!q) return true;
      return (
        p.companyName.toLowerCase().includes(q) ||
        p.referenceCode.toLowerCase().includes(q) ||
        (p.payerPhone || '').toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [payments, paymentFilter, paymentSearch]);

  // ---------- Admin Email & Password Setup / Sign-In Gate ----------
  if (!adminUnlocked) {
    const isSetup = adminAuthStatus !== null && !adminAuthStatus.hasAdminPassword;
    const handleAuthSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthMsg(null);
      const cleanEmail = adminEmailInput.trim().toLowerCase();
      if (!cleanEmail.includes('@')) {
        setAuthMsg('Please enter a valid admin email address.');
        return;
      }
      if (isSetup) {
        if (password.length < 6) {
          setAuthMsg('Admin password must be at least 6 characters.');
          return;
        }
        if (password !== confirmPassword) {
          setAuthMsg('Passwords do not match.');
          return;
        }
        setAuthSubmitting(true);
        const res = await adminSetupPassword(cleanEmail, password);
        setAuthSubmitting(false);
        if (!res.ok) setAuthMsg(res.error || 'Could not configure admin console.');
        else {
          setPassword('');
          setConfirmPassword('');
        }
      } else {
        setAuthSubmitting(true);
        const res = await adminLogin(cleanEmail, password);
        setAuthSubmitting(false);
        if (!res.ok) setAuthMsg(res.error || 'Invalid admin email or password.');
        else setPassword('');
      }
    };

    return (
      <div className="mx-auto max-w-md py-10">
        <div className="rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-7 space-y-5">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#090909] text-[#D4AF37] border border-[#D4AF37]/50">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <p className="mt-3 text-xs font-medium text-[#D4AF37]">Atelier Business Manager</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
              {isSetup ? 'Set Up Admin Console' : 'Admin Console Sign In'}
            </h1>
            <p className="mt-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65 leading-relaxed">
              {isSetup
                ? 'Set your admin email and password to manage companies, verify MoMo payments (+250793415218), and view real-time revenue and growth analytics.'
                : adminAuthStatus?.hasAdminEmail === false
                ? 'Enter the admin email you want linked to this console along with your admin password.'
                : 'Enter your admin email and password to access subscriptions, MoMo payment approvals, and live analytics.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                Admin Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={adminEmailInput}
                onChange={(e) => setAdminEmailInput(e.target.value)}
                placeholder="admin@company.com"
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                {isSetup ? 'New Admin Password' : 'Admin Password'}
              </label>
              <input
                type="password"
                required
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetup ? 'At least 6 characters' : 'Enter admin password'}
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {isSetup && (
              <div>
                <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                  Confirm Admin Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            )}

            {authMsg && (
              <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                {authMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#090909] py-2.5 text-sm font-semibold text-[#D4AF37] border border-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#090909] disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              <span>
                {authSubmitting
                  ? 'Verifying...'
                  : isSetup
                  ? 'Save Password & Enter Console'
                  : 'Unlock Admin Console'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <p className="text-xs font-medium text-[#D4AF37]">
            Atelier Business Manager · {adminOverview?.hasCloudDb ? 'Supabase PostgreSQL Realtime' : 'Live Sync Server'}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Real-time company subscriptions, 30-day trials, MoMo payment approvals, and growth analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshAdminOverview()}
            disabled={adminLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3.5 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#D4AF37] ${adminLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setPayCompanyId(companies[0]?.id || '');
              setPayMonths('1');
              setPayAmount(String(adminOverview?.state.config.monthlyPriceRwf ?? 2_500));
              setPayError(null);
              setRecordPaymentOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37] bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors whitespace-nowrap shrink-0"
          >
            <CreditCard className="h-3.5 w-3.5" />
            Record Payment
          </button>
          <button
            type="button"
            onClick={() => {
              setNewCompError(null);
              setAddCompanyOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Company
          </button>
          <button
            type="button"
            onClick={adminLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3 py-2 text-xs font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#DC2626] whitespace-nowrap shrink-0"
            aria-label="Sign out of Admin Console"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Actionable DB warning banner (only shown when a real Supabase issue is detected) */}
      {adminDbStatus && !adminDbStatus.allReady && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3">
          <div className="flex items-start gap-2.5 text-xs text-[#DC2626]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {adminDbStatus.configured ? 'Supabase sync needs attention' : 'Supabase not configured'}
              </p>
              <p className="mt-0.5 text-[#090909]/80 dark:text-[#FFFFFF]/80">
                {adminDbStatus.summary ||
                  adminDbStatus.lastWriteError ||
                  adminDbStatus.writeProbeError ||
                  'One or more Supabase tables or columns are missing. Open Billing Settings to verify schema and sync.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('billing')}
            className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] shrink-0"
          >
            {adminDbStatus.configured ? 'Fix Schema' : 'Inspect Database'}
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.03] dark:bg-[#121212] p-1 w-fit max-w-full">
        {(
          [
            { id: 'overview', label: 'Analytics' },
            { id: 'companies', label: `Companies (${companies.length})` },
            {
              id: 'devices',
              label: `Devices (${deviceSummary.total})`,
            },
            { id: 'expired', label: `Expired (${expiredCompaniesList.length})` },
            { id: 'cancelled', label: `Cancelled (${cancelledCompaniesList.length})` },
            { id: 'payments', label: `Payments (${payments.length})` },
            { id: 'billing', label: 'Billing Settings' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? tab.id === 'expired'
                  ? 'bg-[#DC2626] text-[#FFFFFF]'
                  : tab.id === 'cancelled'
                  ? 'bg-[#F97316] text-[#FFFFFF]'
                  : 'bg-[#090909] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#090909]'
                : tab.id === 'expired' && expiredCompaniesList.length > 0
                ? 'text-[#DC2626] hover:bg-[#DC2626]/10'
                : tab.id === 'cancelled' && cancelledCompaniesList.length > 0
                ? 'text-[#F97316] hover:bg-[#F97316]/10'
                : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 6-Column Real-Time KPI Strip */}
      {analytics && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
            <div className="flex items-center justify-between text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              <span>Collected Revenue</span>
              <Wallet className="h-4 w-4 text-[#D4AF37]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatRwf(analytics.totalCollectedRwf)}
            </p>
            <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {analytics.verifiedPaymentCount} verified {analytics.verifiedPaymentCount === 1 ? 'payment' : 'payments'}
            </p>
          </div>

          <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
            <div className="flex items-center justify-between text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              <span>Monthly Potential</span>
              <CreditCard className="h-4 w-4 text-[#16A34A]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatRwf(analytics.monthlyRecurringRwf)}
            </p>
            <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {analytics.activePaidCompanies} paid · {analytics.trialCompanies} trial
            </p>
          </div>

          <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
            <div className="flex items-center justify-between text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              <span>Registered Companies</span>
              <Users className="h-4 w-4 text-[#D4AF37]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {analytics.totalCompanies}
            </p>
            <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {analytics.pendingApprovalCount} pending MoMo review
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('expired')}
            className="text-left rounded-xl border border-[#DC2626]/30 bg-[#FFFFFF] dark:bg-[#121212] p-5 hover:border-[#DC2626] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#DC2626]">
              <span className="font-semibold">Expired · Due</span>
              <AlertCircle className="h-4 w-4" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#DC2626]">
              {expiredCompaniesList.length}
            </p>
            <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
              Term ended without renewal
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cancelled')}
            className="text-left rounded-xl border border-[#F97316]/35 bg-[#FFFFFF] dark:bg-[#121212] p-5 hover:border-[#F97316] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#F97316]">
              <span className="font-semibold">Cancelled</span>
              <Ban className="h-4 w-4" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#F97316]">
              {cancelledCompaniesList.length}
            </p>
            <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
              Cancelled by user or admin
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('devices')}
            className="text-left rounded-xl border border-[#D4AF37]/35 bg-[#FFFFFF] dark:bg-[#121212] p-5 hover:border-[#D4AF37] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#D4AF37]">
              <span className="font-semibold">Installed Devices</span>
              <Monitor className="h-4 w-4" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {deviceSummary.total}
            </p>
            <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {deviceSummary.online} online · {deviceSummary.disabled} off
            </p>
          </button>
        </div>
      )}

      {/* Pending Approvals Callout (visible across Overview & Payments when non-empty) */}
      {pendingPayments.length > 0 && (activeTab === 'overview' || activeTab === 'payments') && (
        <div className="rounded-xl border border-[#D4AF37]/60 bg-[#090909] p-5 text-[#FFFFFF] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#D4AF37]">
              Pending Mobile Money Approvals ({pendingPayments.length})
            </h2>
            <span className="text-xs font-mono text-[#FFFFFF]/65 tabular-nums">
              MoMo: {adminOverview?.state.config.momoPaymentNumber}
            </span>
          </div>
          <div className="divide-y divide-[#FFFFFF]/10">
            {pendingPayments.map((p) => (
              <div
                key={p.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-[#FFFFFF]">
                    {p.companyName} · <span className="font-mono text-[#D4AF37]">{formatRwf(p.amountRwf)}</span> ({p.monthsCovered} mo)
                  </p>
                  <p className="text-[#FFFFFF]/70 tabular-nums">
                    Ref: <span className="font-mono text-[#FFFFFF]">{p.referenceCode}</span> · {p.method}
                    {p.payerPhone ? ` · From ${p.payerPhone}` : ''} · {new Date(p.submittedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void adminReviewPayment(p.id, 'verified')}
                    className="rounded-lg bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:opacity-90 whitespace-nowrap"
                  >
                    Verify &amp; Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => void adminReviewPayment(p.id, 'rejected')}
                    className="rounded-lg border border-[#FFFFFF]/25 px-3 py-2 text-xs font-medium text-[#FFFFFF]/80 hover:border-[#DC2626] hover:text-[#DC2626] whitespace-nowrap"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: ANALYTICS OVERVIEW */}
      {activeTab === 'overview' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Revenue & Payments Chart */}
            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                    Subscription Payments
                  </h2>
                  <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Real-time verified and pending revenue over the last 6 months
                  </p>
                </div>
                <div className="flex items-center rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 p-0.5">
                  <button
                    type="button"
                    onClick={() => setRevenueMode('monthly')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      revenueMode === 'monthly'
                        ? 'bg-[#D4AF37] text-[#090909]'
                        : 'text-[#090909]/65 dark:text-[#FFFFFF]/65'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevenueMode('cumulative')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      revenueMode === 'cumulative'
                        ? 'bg-[#D4AF37] text-[#090909]'
                        : 'text-[#090909]/65 dark:text-[#FFFFFF]/65'
                    }`}
                  >
                    Cumulative
                  </button>
                </div>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.monthlyPaymentsSeries}>
                    <defs>
                      <linearGradient id="revGoldGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.42} />
                        <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="pendingAmberGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D97706" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#D97706" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v) => formatCompactRwf(Number(v))}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      width={48}
                    />
                    <Tooltip content={<ChartTooltip isCurrency />} />
                    {revenueMode === 'monthly' ? (
                      <>
                        <Area
                          type="monotone"
                          dataKey="verifiedRevenue"
                          name="Verified Payments"
                          stroke="#D4AF37"
                          strokeWidth={2.5}
                          fill="url(#revGoldGrad)"
                          isAnimationActive
                        />
                        <Area
                          type="monotone"
                          dataKey="pendingRevenue"
                          name="Pending MoMo"
                          stroke="#D97706"
                          strokeWidth={2}
                          strokeDasharray="4 4"
                          fill="url(#pendingAmberGrad)"
                          isAnimationActive
                        />
                      </>
                    ) : (
                      <Area
                        type="monotone"
                        dataKey="cumulativeRevenue"
                        name="Cumulative Revenue"
                        stroke="#D4AF37"
                        strokeWidth={2.5}
                        fill="url(#revGoldGrad)"
                        isAnimationActive
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Company / User Growth Chart */}
            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Company &amp; User Growth
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Cumulative registered companies and monthly new signups
                </p>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={analytics.userGrowthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      width={36}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar
                      dataKey="newCompanies"
                      name="New Companies"
                      fill="#D4AF37"
                      radius={[6, 6, 0, 0]}
                      barSize={26}
                      isAnimationActive
                    />
                    <Line
                      type="monotone"
                      dataKey="totalCompanies"
                      name="Total Companies"
                      stroke={contrastStroke}
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#D4AF37', stroke: contrastStroke, strokeWidth: 1.5 }}
                      isAnimationActive
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Subscription Status Breakdown Donut */}
            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Subscription Status Mix
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Live distribution across active paid, trial, expired, cancelled, and suspended accounts
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="h-[220px] w-full sm:w-[220px] shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.statusBreakdown.filter((s) => s.value > 0)}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={58}
                        outerRadius={88}
                        paddingAngle={3}
                        isAnimationActive
                      >
                        {analytics.statusBreakdown
                          .filter((s) => s.value > 0)
                          .map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex-1 w-full space-y-2.5 text-xs">
                  {analytics.statusBreakdown.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between border-b border-[#090909]/8 dark:border-[#FFFFFF]/8 pb-2 last:border-b-0"
                    >
                      <span className="flex items-center gap-2 font-medium text-[#090909] dark:text-[#FFFFFF]">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Payment Method Volume */}
            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Revenue by Payment Method
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Verified vs pending subscription volume in RWF
                </p>
              </div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.methodBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="method" tick={{ fill: tickColor, fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v) => formatCompactRwf(Number(v))}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      width={48}
                    />
                    <Tooltip content={<ChartTooltip isCurrency />} />
                    <Bar
                      dataKey="verifiedRwf"
                      name="Verified (RWF)"
                      fill="#16A34A"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive
                    />
                    <Bar
                      dataKey="pendingRwf"
                      name="Pending (RWF)"
                      fill="#D97706"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 2 New Real-Time Charts: Expired vs Cancelled Trend & Plan Distribution */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Active, Expired vs Cancelled Trend
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Live 6-month comparison separating expired renewals from user cancellations
                </p>
              </div>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.userGrowthSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} width={36} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar
                      dataKey="activePaid"
                      name="Active Paid"
                      fill="#16A34A"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive
                    />
                    <Bar
                      dataKey="onTrial"
                      name="30-Day Trial"
                      fill="#D4AF37"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive
                    />
                    <Bar
                      dataKey="expiredCount"
                      name="Expired"
                      fill="#DC2626"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive
                    />
                    <Bar
                      dataKey="cancelledCount"
                      name="Cancelled"
                      fill="#F97316"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Plan Distribution &amp; Live Revenue
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Real-time company adoption and verified revenue by subscription plan
                </p>
              </div>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={planBreakdownData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="plan" tick={{ fill: tickColor, fontSize: 11 }} />
                    <YAxis
                      yAxisId="left"
                      allowDecimals={false}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      width={36}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tickFormatter={(v) => formatCompactRwf(Number(v))}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      width={48}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar
                      yAxisId="left"
                      dataKey="companies"
                      name="Companies"
                      fill="#D4AF37"
                      radius={[6, 6, 0, 0]}
                      barSize={30}
                      isAnimationActive
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="revenueRwf"
                      name="Verified Revenue (RWF)"
                      stroke="#16A34A"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#16A34A' }}
                      isAnimationActive
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: COMPANIES */}
      {activeTab === 'companies' && (
        <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#090909]/45 dark:text-[#FFFFFF]/45" />
              <input
                type="text"
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
                placeholder="Search company, email, or phone..."
                className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] py-2 pl-9 pr-3 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#090909]/10 dark:border-[#FFFFFF]/10 p-0.5">
              {(['all', 'trial', 'active', 'expired', 'cancelled', 'suspended'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold capitalize ${
                    statusFilter === s
                      ? s === 'expired'
                        ? 'bg-[#DC2626] text-[#FFFFFF]'
                        : s === 'cancelled'
                        ? 'bg-[#F97316] text-[#FFFFFF]'
                        : 'bg-[#D4AF37] text-[#090909]'
                      : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <th className="py-2.5 pr-4 font-semibold">Company</th>
                  <th className="py-2.5 pr-4 font-semibold">Plan / Fee</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 pr-4 font-semibold">Period Ends</th>
                  <th className="py-2.5 pr-4 font-semibold text-right">Days Left</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                {filteredCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#090909]/55 dark:text-[#FFFFFF]/55">
                      {companies.length === 0
                        ? 'No companies registered yet. Click "Add Company" to register your first company.'
                        : 'No companies match your search or filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredCompanies.map((c) => {
                    const eff = effectiveCompanyStatus(c);
                    const style = STATUS_STYLES[eff];
                    const dLeft = daysLeftFor(c);
                    const monthlyFee = Number(adminOverview?.state.config.monthlyPriceRwf ?? 2_500);
                    const sixMoFee = Number(adminOverview?.state.config.sixMonthPriceRwf ?? 15_000);
                    const yearlyFee = Number(adminOverview?.state.config.yearlyPriceRwf ?? 30_000);
                    const latestPlanPayment = (adminOverview?.state.payments || [])
                      .filter((p) => p.companyId === c.id && p.status !== 'rejected')
                      .sort(
                        (a, b) =>
                          new Date(b.verifiedAt || b.submittedAt).getTime() -
                          new Date(a.verifiedAt || a.submittedAt).getTime()
                      )[0];
                    const planLower = (c.planName || '').toLowerCase();
                    let planFeeLabel = `${formatRwf(monthlyFee)} / 1 mo`;
                    let planSubLabel = '1 Month Plan';
                    if (planLower.includes('year') || Number(c.monthlyFeeRwf) === yearlyFee) {
                      planFeeLabel = `${formatRwf(yearlyFee)} / yr`;
                      planSubLabel = '1 Year Plan';
                    } else if (latestPlanPayment) {
                      const m = latestPlanPayment.monthsCovered;
                      const amt = Number(
                        latestPlanPayment.amountRwf ||
                          (m === 12 ? yearlyFee : m === 6 ? sixMoFee : monthlyFee)
                      );
                      planFeeLabel =
                        m === 12
                          ? `${formatRwf(amt)} / yr`
                          : m === 6
                          ? `${formatRwf(amt)} / 6 mo`
                          : `${formatRwf(amt)} / ${m} mo`;
                      planSubLabel =
                        m === 12
                          ? '1 Year Plan'
                          : m === 6
                          ? '6 Months Plan'
                          : m === 1
                          ? '1 Month Plan'
                          : `${m} Months Plan`;
                      if (latestPlanPayment.status === 'pending') {
                        planSubLabel += ' · Pending';
                      }
                    } else if (planLower.includes('6 month') || Number(c.monthlyFeeRwf) === sixMoFee) {
                      planFeeLabel = `${formatRwf(sixMoFee)} / 6 mo`;
                      planSubLabel = '6 Months Plan';
                    } else if (eff === 'trial') {
                      planFeeLabel = `${formatRwf(monthlyFee)} / 1 mo`;
                      planSubLabel = 'Trial · Default 1m';
                    } else if (dLeft >= 300) {
                      planFeeLabel = `${formatRwf(yearlyFee)} / yr`;
                      planSubLabel = '1 Year Plan';
                    }
                    return (
                      <tr key={c.id} className="hover:bg-[#090909]/[0.02] dark:hover:bg-[#FFFFFF]/[0.02]">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                            {c.name}
                          </p>
                          <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            {eff === 'cancelled' && c.notes
                              ? c.notes
                              : c.ownerEmail || c.phone || 'Registered company'}
                          </p>
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                          <p className="font-semibold">{planFeeLabel}</p>
                          <p className="font-sans text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            {planSubLabel}
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${style.textClass}`}>
                            <span className={`h-2 w-2 rounded-full ${style.dotClass}`} />
                            {style.label}
                          </span>
                        </td>
                        <td className={`py-3 pr-4 font-mono tabular-nums ${eff === 'cancelled' ? 'text-[#F97316]' : 'text-[#090909]/75 dark:text-[#FFFFFF]/75'}`}>
                          {eff === 'cancelled'
                            ? `${new Date(c.updatedAt).toLocaleDateString()} (Cancelled)`
                            : new Date(c.currentPeriodEndsAt || c.trialEndsAt).toLocaleDateString()}
                        </td>
                        <td className={`py-3 pr-4 text-right font-mono font-semibold tabular-nums ${eff === 'cancelled' ? 'text-[#F97316]' : 'text-[#090909] dark:text-[#FFFFFF]'}`}>
                          {eff === 'cancelled' ? 'Cancelled' : `${dLeft}d`}
                        </td>
                        <td className="py-3 pl-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void adminUpdateCompany(c.id, {
                                  action: eff === 'suspended' ? 'restore' : 'suspend',
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                eff === 'suspended'
                                  ? 'border-[#16A34A]/50 bg-[#16A34A]/15 text-[#16A34A] hover:bg-[#16A34A] hover:text-[#FFFFFF]'
                                  : 'border-[#DC2626]/45 bg-[#DC2626]/12 text-[#DC2626] hover:bg-[#DC2626] hover:text-[#FFFFFF]'
                              }`}
                            >
                              {eff === 'suspended' ? (
                                <>
                                  <Power className="h-3 w-3" />
                                  Turn On
                                </>
                              ) : (
                                <>
                                  <PowerOff className="h-3 w-3" />
                                  Turn Off
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void adminUpdateCompany(c.id, { action: 'activate_30d' })}
                              className="rounded-lg bg-[#16A34A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#16A34A] hover:bg-[#16A34A] hover:text-[#FFFFFF] whitespace-nowrap"
                            >
                              +30d Paid
                            </button>
                            {eff !== 'expired' ? (
                              <button
                                type="button"
                                onClick={() => void adminUpdateCompany(c.id, { action: 'expire' })}
                                className="rounded-lg bg-[#DC2626]/12 px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-[#FFFFFF] whitespace-nowrap"
                              >
                                Mark Expired
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void adminUpdateCompany(c.id, { action: 'extend_30d' })}
                                className="rounded-lg border border-[#D4AF37]/50 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] whitespace-nowrap"
                              >
                                Extend Trial
                              </button>
                            )}
                            {eff !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => void adminUpdateCompany(c.id, { action: 'cancel' })}
                                className="rounded-lg bg-[#F97316]/12 px-2.5 py-1 text-[11px] font-semibold text-[#F97316] hover:bg-[#F97316] hover:text-[#FFFFFF] whitespace-nowrap"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void adminDeleteCompany(c.id)}
                              className="rounded-lg p-1.5 text-[#090909]/45 dark:text-[#FFFFFF]/45 hover:text-[#DC2626]"
                              aria-label={`Delete ${c.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DEDICATED TAB: EXPIRED SUBSCRIPTIONS */}
      {activeTab === 'expired' && (
        <div className="rounded-xl border border-[#DC2626]/35 bg-[#FFFFFF] dark:bg-[#121212] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DC2626]/20 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#DC2626]">
                <AlertCircle className="h-4 w-4" />
                Expired Subscriptions ({expiredCompaniesList.length})
              </h2>
              <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                Companies whose trial or paid subscription period ended without renewal.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <th className="py-2.5 pr-4 font-semibold">Company</th>
                  <th className="py-2.5 pr-4 font-semibold">Plan</th>
                  <th className="py-2.5 pr-4 font-semibold">Expired On</th>
                  <th className="py-2.5 pr-4 font-semibold">Contact</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                {expiredCompaniesList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#090909]/55 dark:text-[#FFFFFF]/55">
                      No expired subscriptions right now.
                    </td>
                  </tr>
                ) : (
                  expiredCompaniesList.map((c) => (
                    <tr key={c.id} className="hover:bg-[#DC2626]/[0.03]">
                      <td className="py-3 pr-4 font-semibold text-[#090909] dark:text-[#FFFFFF]">
                        {c.name}
                      </td>
                      <td className="py-3 pr-4 font-mono text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {c.planName}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-[#DC2626]">
                        {new Date(c.currentPeriodEndsAt || c.trialEndsAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4 text-[#090909]/65 dark:text-[#FFFFFF]/65">
                        {c.ownerEmail || c.phone || '—'}
                      </td>
                      <td className="py-3 pl-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void adminUpdateCompany(c.id, { action: 'activate_30d' })}
                            className="rounded-lg bg-[#16A34A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#16A34A] hover:bg-[#16A34A] hover:text-[#FFFFFF]"
                          >
                            +30d Paid
                          </button>
                          <button
                            type="button"
                            onClick={() => void adminUpdateCompany(c.id, { action: 'extend_30d' })}
                            className="rounded-lg border border-[#D4AF37]/50 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909]"
                          >
                            Extend Trial
                          </button>
                          <button
                            type="button"
                            onClick={() => void adminUpdateCompany(c.id, { action: 'cancel' })}
                            className="rounded-lg bg-[#F97316]/12 px-2.5 py-1 text-[11px] font-semibold text-[#F97316] hover:bg-[#F97316] hover:text-[#FFFFFF]"
                          >
                            Move to Cancelled
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DEDICATED TAB: CANCELLED SUBSCRIPTIONS */}
      {activeTab === 'cancelled' && (
        <div className="rounded-xl border border-[#F97316]/35 bg-[#FFFFFF] dark:bg-[#121212] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F97316]/20 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#F97316]">
                <Ban className="h-4 w-4" />
                Cancelled Subscriptions ({cancelledCompaniesList.length})
              </h2>
              <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                Subscriptions explicitly cancelled by the company or admin — tracked separately from expired accounts in real time.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <th className="py-2.5 pr-4 font-semibold">Company</th>
                  <th className="py-2.5 pr-4 font-semibold">Last Plan</th>
                  <th className="py-2.5 pr-4 font-semibold">Cancelled On</th>
                  <th className="py-2.5 pr-4 font-semibold">Reason / Note</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                {cancelledCompaniesList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#090909]/55 dark:text-[#FFFFFF]/55">
                      No cancelled subscriptions right now.
                    </td>
                  </tr>
                ) : (
                  cancelledCompaniesList.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F97316]/[0.03]">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">{c.name}</p>
                        <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                          {c.ownerEmail || c.phone || 'Registered company'}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {c.planName}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-[#F97316]">
                        {new Date(c.updatedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4 text-[#090909]/70 dark:text-[#FFFFFF]/70 max-w-xs truncate">
                        {c.notes || 'Cancelled by company'}
                      </td>
                      <td className="py-3 pl-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void adminUpdateCompany(c.id, { action: 'activate_30d' })}
                            className="rounded-lg bg-[#16A34A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#16A34A] hover:bg-[#16A34A] hover:text-[#FFFFFF]"
                          >
                            Reactivate (+30d)
                          </button>
                          <button
                            type="button"
                            onClick={() => void adminUpdateCompany(c.id, { action: 'restore' })}
                            className="rounded-lg border border-[#D4AF37]/50 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909]"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => void adminUpdateCompany(c.id, { action: 'expire' })}
                            className="rounded-lg bg-[#DC2626]/12 px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#DC2626] hover:text-[#FFFFFF]"
                          >
                            Mark Expired
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PAYMENTS LEDGER */}
      {activeTab === 'payments' && (
        <div className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Subscription Payment Ledger
              </h2>
              <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                Plans: 1 Month ({formatRwf(adminOverview?.state.config.monthlyPriceRwf ?? 2_500)}) · 6 Months ({formatRwf(adminOverview?.state.config.sixMonthPriceRwf ?? 15_000)}) · 1 Year ({formatRwf(adminOverview?.state.config.yearlyPriceRwf ?? 30_000)})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Search company, ref, phone..."
                  className="w-52 rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] pl-8 pr-3 py-1.5 text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-[#090909]/10 dark:border-[#FFFFFF]/10 p-0.5">
                {(['all', 'pending', 'verified', 'rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPaymentFilter(st)}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold capitalize ${
                      paymentFilter === st
                        ? 'bg-[#D4AF37] text-[#090909]'
                        : 'text-[#090909]/65 dark:text-[#FFFFFF]/65'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <th className="py-2.5 pr-4 font-semibold">Date</th>
                  <th className="py-2.5 pr-4 font-semibold">Company / Plan</th>
                  <th className="py-2.5 pr-4 font-semibold">Reference / Phone</th>
                  <th className="py-2.5 pr-4 font-semibold">Method</th>
                  <th className="py-2.5 pr-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#090909]/55 dark:text-[#FFFFFF]/55">
                      No matching subscription payments found. Use <strong>Record Payment</strong> or submit a MoMo confirmation from the billing modal.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {new Date(p.submittedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                          {p.companyName}
                        </p>
                        <p className="text-[10px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                          {p.monthsCovered === 12
                            ? '1 Year Plan'
                            : p.monthsCovered === 6
                            ? '6 Months Plan'
                            : `${p.monthsCovered} Month${p.monthsCovered === 1 ? '' : 's'}`}
                          {p.notes ? ` · ${p.notes}` : ''}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-mono text-[#090909]/80 dark:text-[#FFFFFF]/80">
                        <p>{p.referenceCode}</p>
                        {p.payerPhone && (
                          <p className="text-[10px] text-[#090909]/50 dark:text-[#FFFFFF]/50">{p.payerPhone}</p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {p.method}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                        {formatRwf(p.amountRwf)}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold capitalize ${
                            p.status === 'verified'
                              ? 'text-[#16A34A]'
                              : p.status === 'pending'
                              ? 'text-[#D97706]'
                              : 'text-[#DC2626]'
                          }`}
                        >
                          {p.status === 'verified' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : p.status === 'pending' ? (
                            <Clock className="h-3.5 w-3.5" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5" />
                          )}
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 pl-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {p.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void adminReviewPayment(p.id, 'verified')}
                                className="rounded-md bg-[#16A34A] px-2.5 py-1 text-[11px] font-semibold text-[#FFFFFF]"
                              >
                                Verify
                              </button>
                              <button
                                type="button"
                                onClick={() => void adminReviewPayment(p.id, 'rejected')}
                                className="rounded-md border border-[#DC2626]/40 px-2 py-1 text-[11px] font-semibold text-[#DC2626]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            title="Edit payment"
                            onClick={() => {
                              setEditingPayment(p);
                              setEditPayMonths(String(p.monthsCovered));
                              setEditPayAmount(String(p.amountRwf));
                              setEditPayMethod(p.method);
                              setEditPayPhone(p.payerPhone || '');
                              setEditPayRef(p.referenceCode || '');
                              setEditPayStatus(p.status);
                              setEditPayNotes(p.notes || '');
                              setEditPayError(null);
                            }}
                            className="rounded-md border border-[#090909]/15 dark:border-[#FFFFFF]/15 p-1.5 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                          {confirmDeletePaymentId === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminDeletePayment(p.id);
                                  setConfirmDeletePaymentId(null);
                                }}
                                className="rounded-md bg-[#DC2626] px-2 py-1 text-[10px] font-semibold text-white"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePaymentId(null)}
                                className="rounded-md border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-1.5 py-1 text-[10px]"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Delete payment"
                              onClick={() => setConfirmDeletePaymentId(p.id)}
                              className="rounded-md border border-[#090909]/15 dark:border-[#FFFFFF]/15 p-1.5 text-[#DC2626] hover:border-[#DC2626]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: INSTALLED DEVICES */}
      {activeTab === 'devices' && <AdminDevicesPanel />}

      {/* TAB: BILLING SETTINGS */}
      {activeTab === 'billing' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCfgSaving(true);
            await adminUpdateConfig({
              systemName: cfgSystemName.trim() || 'Atelier Business Manager',
              monthlyPriceRwf: Number(cfgMonthlyPrice) || 2_500,
              sixMonthPriceRwf: Number(cfgSixMonthPrice) || 15_000,
              yearlyPriceRwf: Number(cfgYearlyPrice) || 30_000,
              trialDays: Number(cfgTrialDays) || 30,
              momoPaymentNumber: cfgMomoNumber.trim() || '+250793415218',
              momoAccountName: cfgMomoName.trim() || 'Atelier Business Manager',
            });
            setCfgSaving(false);
          }}
          className="max-w-xl rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Platform Billing &amp; MoMo Settings
            </h2>
            <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Updates apply immediately in real time to every company&apos;s payment pop-up screen.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                System Name
              </label>
              <input
                type="text"
                value={cfgSystemName}
                onChange={(e) => setCfgSystemName(e.target.value)}
                required
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                MoMo Account Name
              </label>
              <input
                type="text"
                value={cfgMomoName}
                onChange={(e) => setCfgMomoName(e.target.value)}
                required
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                6-Month Plan Price (RWF)
              </label>
              <input
                type="number"
                min={1}
                value={cfgSixMonthPrice}
                onChange={(e) => setCfgSixMonthPrice(e.target.value)}
                required
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                1-Year Plan Price (RWF)
              </label>
              <input
                type="number"
                min={1}
                value={cfgYearlyPrice}
                onChange={(e) => setCfgYearlyPrice(e.target.value)}
                required
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                Default Free Trial (Days)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={cfgTrialDays}
                onChange={(e) => setCfgTrialDays(e.target.value)}
                required
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                1-Month Plan Price (RWF)
              </label>
              <input
                type="number"
                min={1}
                value={cfgMonthlyPrice}
                onChange={(e) => setCfgMonthlyPrice(e.target.value)}
                required
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
              Mobile Money Payment Number
            </label>
            <input
              type="tel"
              value={cfgMomoNumber}
              onChange={(e) => setCfgMomoNumber(e.target.value)}
              required
              className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={cfgSaving}
            className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors disabled:opacity-50"
          >
            {cfgSaving ? 'Saving...' : 'Save Billing Settings'}
          </button>
        </form>
      )}

      {activeTab === 'billing' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCfgEmailMsg(null);
            setCfgEmailSaving(true);
            const res = await adminUpdateEmail(cfgAdminEmail.trim());
            setCfgEmailSaving(false);
            if (!res.ok) setCfgEmailMsg(res.error || 'Could not update admin email.');
          }}
          className="mt-4 max-w-xl rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Admin Access Email
            </h2>
            <p className="mt-0.5 text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
              {adminOverview?.envAdminEmailActive
                ? 'Locked by the ADMIN_EMAIL secret in Settings → Secrets.'
                : 'This email is required along with your admin password to unlock the Admin Console.'}
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              disabled={Boolean(adminOverview?.envAdminEmailActive)}
              value={cfgAdminEmail}
              onChange={(e) => setCfgAdminEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
            />
          </div>
          {cfgEmailMsg && <p className="text-xs text-[#DC2626]">{cfgEmailMsg}</p>}
          {!adminOverview?.envAdminEmailActive && (
            <button
              type="submit"
              disabled={cfgEmailSaving}
              className="rounded-xl bg-[#090909] border border-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors disabled:opacity-50"
            >
              {cfgEmailSaving ? 'Saving...' : 'Save Admin Email'}
            </button>
          )}
        </form>
      )}

      {activeTab === 'billing' && (
        <div className="mt-4 max-w-2xl rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37] shrink-0">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Supabase Database &amp; Realtime Sync
                </h2>
                <p className="mt-0.5 text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  {adminDbStatus
                    ? adminDbStatus.allReady
                      ? `Connected · Realtime ${adminDbStatus.realtimeStatus}`
                      : 'Attention required — verify schema or connection'
                    : 'Checking database tables...'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshAdminDbStatus(true)}
                disabled={adminDbLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#D4AF37] ${adminDbLoading ? 'animate-spin' : ''}`} />
                Test Read/Write
              </button>
              <button
                type="button"
                onClick={() => void adminSyncDatabaseNow()}
                disabled={adminDbLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors disabled:opacity-50"
              >
                Sync All Now
              </button>
            </div>
          </div>

          {adminDbStatus && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {adminDbStatus.tables.map((t) => (
                  <div
                    key={t.table}
                    className={`rounded-xl border px-3 py-2.5 ${
                      t.ok
                        ? 'border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.02] dark:bg-[#181818]'
                        : 'border-[#DC2626]/40 bg-[#DC2626]/5'
                    }`}
                  >
                    <p className="truncate font-mono text-[11px] font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70">
                      {t.table}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] truncate">
                        {t.ok
                          ? `${t.count ?? 0} rows`
                          : t.missingColumns.length > 0
                          ? `missing: ${t.missingColumns.join(', ')}`
                          : t.issue || 'error'}
                      </span>
                      {t.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A] shrink-0" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {adminDbStatus.summary && !adminDbStatus.allReady && (
                <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-3 text-xs space-y-2.5">
                  <p className="text-[#090909] dark:text-[#FFFFFF] font-medium">
                    {adminDbStatus.summary}
                  </p>
                  {adminDbStatus.configured && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={sqlLoading}
                        onClick={async () => {
                          setSqlLoading(true);
                          const sql = migrationSql || (await adminFetchMigrationSql());
                          setSqlLoading(false);
                          if (!sql) return;
                          setMigrationSql(sql);
                          try {
                            await navigator.clipboard.writeText(sql);
                            setSqlCopied(true);
                            window.setTimeout(() => setSqlCopied(false), 2500);
                          } catch {
                            setSqlCopied(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#090909] dark:bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#D4AF37] dark:text-[#090909] hover:opacity-90 disabled:opacity-50"
                      >
                        {sqlCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {sqlCopied ? 'Copied SQL Script!' : sqlLoading ? 'Loading SQL...' : 'Copy Migration SQL'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void refreshAdminDbStatus(true)}
                        disabled={adminDbLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-3 py-1.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${adminDbLoading ? 'animate-spin' : ''}`} />
                        Re-verify Schema
                      </button>
                      <span className="text-[11px] text-[#090909]/65 dark:text-[#FFFFFF]/65">
                        Paste into Supabase Dashboard → SQL Editor → Run (safe to re-run, keeps all data).
                      </span>
                    </div>
                  )}
                  {migrationSql && (
                    <pre className="max-h-48 overflow-auto rounded-lg border border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909] p-3 font-mono text-[10px] leading-relaxed text-[#FFFFFF]/85">
                      {migrationSql}
                    </pre>
                  )}
                </div>
              )}
              {adminDbStatus.writeProbeOk !== null && (
                <p
                  className={`text-xs ${
                    adminDbStatus.writeProbeOk ? 'text-[#16A34A]' : 'text-[#DC2626]'
                  }`}
                >
                  {adminDbStatus.writeProbeOk
                    ? 'Live write, immediate read-back, and cleanup probe passed.'
                    : `Write probe failed: ${adminDbStatus.writeProbeError || 'Check RLS/service key.'}`}
                </p>
              )}
              {adminDbStatus.lastWriteError && (
                <p className="text-xs text-[#DC2626]">
                  Last write error: {adminDbStatus.lastWriteError}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Modal: Add Company */}
      {addCompanyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Add Company Account
              </h3>
              <button
                type="button"
                onClick={() => setAddCompanyOpen(false)}
                className="rounded-lg p-1 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setNewCompError(null);
                const res = await adminCreateCompany({
                  name: newCompName.trim(),
                  ownerEmail: newCompEmail.trim(),
                  phone: newCompPhone.trim(),
                  pin: newCompPassword.trim() || undefined,
                  trialDays: Number(newCompTrialDays) || 30,
                  monthlyFeeRwf: Number(newCompFee) || 2_500,
                  status: newCompStatus,
                });
                if (!res.ok) {
                  setNewCompError(res.error || 'Could not add company.');
                  return;
                }
                setNewCompName('');
                setNewCompEmail('');
                setNewCompPhone('');
                setNewCompPassword('');
                setAddCompanyOpen(false);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                  placeholder="e.g. Kigali Retail Ltd"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={newCompEmail}
                    onChange={(e) => setNewCompEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    value={newCompPhone}
                    onChange={(e) => setNewCompPhone(e.target.value)}
                    placeholder="+2507..."
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Login PIN <span className="font-normal opacity-60">(Optional, 4–8 digits)</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="new-password"
                  value={newCompPassword}
                  onChange={(e) => setNewCompPassword(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Leave blank if created without portal PIN"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono tracking-widest"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Fee (RWF)</label>
                  <input
                    type="number"
                    min={0}
                    value={newCompFee}
                    onChange={(e) => setNewCompFee(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Days</label>
                  <input
                    type="number"
                    min={0}
                    value={newCompTrialDays}
                    onChange={(e) => setNewCompTrialDays(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={newCompStatus}
                    onChange={(e) => setNewCompStatus(e.target.value as SubscriptionStatus)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-2 py-2 text-xs"
                  >
                    <option value="trial">Trial</option>
                    <option value="active">Active</option>
                    <option value="expired">Expired</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              {newCompError && <p className="text-xs text-[#DC2626]">{newCompError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddCompanyOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909]"
                >
                  Add Company
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Direct Payment */}
      {recordPaymentOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Record Verified Payment
              </h3>
              <button
                type="button"
                onClick={() => setRecordPaymentOpen(false)}
                className="rounded-lg p-1 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPayError(null);
                const res = await adminRecordPayment({
                  companyId: payCompanyId,
                  amountRwf: Number(payAmount) || 2_500,
                  monthsCovered: Number(payMonths) || 1,
                  method: payMethod,
                  referenceCode: payRef.trim() || undefined,
                  payerPhone: payPhone.trim() || undefined,
                  notes: payNotes.trim() || undefined,
                });
                if (!res.ok) {
                  setPayError(res.error || 'Could not record payment.');
                  return;
                }
                setPayRef('');
                setPayPhone('');
                setPayNotes('');
                setRecordPaymentOpen(false);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold mb-1">Company</label>
                <select
                  value={payCompanyId}
                  onChange={(e) => setPayCompanyId(e.target.value)}
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                >
                  {companies.length === 0 ? (
                    <option value="">No companies registered yet</option>
                  ) : (
                    companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Plan</label>
                  <select
                    value={payMonths}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setPayMonths(e.target.value);
                      const monthly = adminOverview?.state.config.monthlyPriceRwf ?? 2_500;
                      const sixMo = adminOverview?.state.config.sixMonthPriceRwf ?? 15_000;
                      const yearly = adminOverview?.state.config.yearlyPriceRwf ?? 30_000;
                      setPayAmount(String(m === 12 ? yearly : m === 6 ? sixMo : monthly));
                    }}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  >
                    <option value="1">1 Month ({formatRwf(adminOverview?.state.config.monthlyPriceRwf ?? 2_500)})</option>
                    <option value="6">6 Months ({formatRwf(adminOverview?.state.config.sixMonthPriceRwf ?? 15_000)})</option>
                    <option value="12">1 Year ({formatRwf(adminOverview?.state.config.yearlyPriceRwf ?? 30_000)})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Amount (RWF)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as BillingPaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                  >
                    <option value="MTN MoMo">MTN MoMo</option>
                    <option value="Airtel Money">Airtel Money</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Payer Phone</label>
                  <input
                    type="tel"
                    value={payPhone}
                    onChange={(e) => setPayPhone(e.target.value)}
                    placeholder="+25078..."
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Reference Code (Optional)</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="MoMo TX ID"
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                />
              </div>
              {payError && <p className="text-xs text-[#DC2626]">{payError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecordPaymentOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909]"
                >
                  Save &amp; Activate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PAYMENT MODAL */}
      {editingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/60 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                  Edit Payment
                </h3>
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                  {editingPayment.companyName} · {editingPayment.id}
                </p>
              </div>
              <button type="button" onClick={() => setEditingPayment(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEditPayError(null);
                const res = await adminUpdatePayment(editingPayment.id, {
                  amountRwf: Number(editPayAmount) || 0,
                  monthsCovered: Number(editPayMonths) || 6,
                  method: editPayMethod,
                  payerPhone: editPayPhone.trim(),
                  referenceCode: editPayRef.trim() || undefined,
                  status: editPayStatus,
                  notes: editPayNotes.trim(),
                });
                if (!res.ok) {
                  setEditPayError(res.error || 'Could not update payment.');
                  return;
                }
                setEditingPayment(null);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Plan Duration</label>
                  <select
                    value={editPayMonths}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setEditPayMonths(e.target.value);
                      const monthly = adminOverview?.state.config.monthlyPriceRwf ?? 2_500;
                      const sixMo = adminOverview?.state.config.sixMonthPriceRwf ?? 15_000;
                      const yearly = adminOverview?.state.config.yearlyPriceRwf ?? 30_000;
                      if (m === 1) setEditPayAmount(String(monthly));
                      else if (m === 6) setEditPayAmount(String(sixMo));
                      else if (m === 12) setEditPayAmount(String(yearly));
                    }}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  >
                    <option value="1">1 Month</option>
                    <option value="3">3 Months</option>
                    <option value="6">6 Months</option>
                    <option value="12">1 Year (12m)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Amount (RWF)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editPayAmount}
                    onChange={(e) => setEditPayAmount(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={editPayStatus}
                    onChange={(e) => setEditPayStatus(e.target.value as PaymentStatus)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                  >
                    <option value="pending">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Method</label>
                  <select
                    value={editPayMethod}
                    onChange={(e) => setEditPayMethod(e.target.value as BillingPaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                  >
                    <option value="MTN MoMo">MTN MoMo</option>
                    <option value="Airtel Money">Airtel Money</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Payer Phone</label>
                  <input
                    type="tel"
                    value={editPayPhone}
                    onChange={(e) => setEditPayPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Reference Code</label>
                  <input
                    type="text"
                    value={editPayRef}
                    onChange={(e) => setEditPayRef(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={editPayNotes}
                  onChange={(e) => setEditPayNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm"
                />
              </div>
              {editPayError && <p className="text-xs text-[#DC2626]">{editPayError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909]"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
