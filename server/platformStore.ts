import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminAnalytics,
  AdminGrowthPoint,
  AdminMonthlyPaymentPoint,
  BillingPaymentMethod,
  CompanyAccount,
  CompanySubscriptionView,
  PaymentStatus,
  PlatformConfig,
  PlatformState,
  SubscriptionPayment,
  SubscriptionStatus,
} from '../src/types/platform.ts';

export const DEFAULT_SYSTEM_NAME = 'Atelier Business Manager';
export const DEFAULT_MONTHLY_PRICE_RWF = 2_500;
export const DEFAULT_SIX_MONTH_PRICE_RWF = 15_000;
export const DEFAULT_YEARLY_PRICE_RWF = 30_000;
export const DEFAULT_TRIAL_DAYS = 30;
export const DEFAULT_MOMO_NUMBER = '+250793415218';
export const DEFAULT_ACTIVE_COMPANY_ID = 'rafotech';

function isLegacyDefaultPricing(cfg: {
  monthlyPriceRwf: number;
  sixMonthPriceRwf: number;
  yearlyPriceRwf: number;
}): boolean {
  return (
    Number(cfg.monthlyPriceRwf) === 10_000 &&
    Number(cfg.sixMonthPriceRwf) === 100_000 &&
    Number(cfg.yearlyPriceRwf) === 250_000
  );
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Server-only stored company record. Never send `passwordHash` to clients!
 * Always strip it with `sanitizeCompany()` or `sanitizePlatformState()`.
 */
export interface StoredCompanyRecord extends CompanyAccount {
  passwordHash?: string | null;
}

export interface StoredPlatformState extends Omit<PlatformState, 'companies'> {
  companies: StoredCompanyRecord[];
}

export function sanitizeCompany(company: StoredCompanyRecord): CompanyAccount {
  const { passwordHash, ...rest } = company;
  return {
    ...rest,
    loginEmail: rest.loginEmail || rest.ownerEmail || '',
    hasPassword: Boolean(passwordHash && passwordHash.length > 0),
  };
}

export function sanitizePlatformState(state: StoredPlatformState): PlatformState {
  return {
    ...state,
    companies: state.companies.map(sanitizeCompany),
  };
}

export function createDefaultPlatformConfig(): PlatformConfig {
  return {
    systemName: DEFAULT_SYSTEM_NAME,
    monthlyPriceRwf: DEFAULT_MONTHLY_PRICE_RWF,
    sixMonthPriceRwf: DEFAULT_SIX_MONTH_PRICE_RWF,
    yearlyPriceRwf: DEFAULT_YEARLY_PRICE_RWF,
    trialDays: DEFAULT_TRIAL_DAYS,
    momoPaymentNumber: DEFAULT_MOMO_NUMBER,
    momoAccountName: DEFAULT_SYSTEM_NAME,
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialRafotechCompany(nowIso = new Date().toISOString()): StoredCompanyRecord {
  const startMs = new Date(nowIso).getTime();
  const trialEndsIso = new Date(startMs + DEFAULT_TRIAL_DAYS * MS_PER_DAY).toISOString();
  return {
    id: DEFAULT_ACTIVE_COMPANY_ID,
    name: 'Rafotech',
    ownerEmail: '',
    loginEmail: '',
    passwordHash: null,
    phone: '',
    planName: '1 Month Plan',
    monthlyFeeRwf: DEFAULT_MONTHLY_PRICE_RWF,
    status: 'trial',
    trialStartedAt: nowIso,
    trialEndsAt: trialEndsIso,
    currentPeriodEndsAt: trialEndsIso,
    lastPaidAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    notes: 'Primary workspace company enrolled on 30-day trial',
  };
}

export function createInitialPlatformState(): StoredPlatformState {
  const nowIso = new Date().toISOString();
  return {
    config: { ...createDefaultPlatformConfig(), updatedAt: nowIso },
    companies: [],
    payments: [],
    activeCompanyId: DEFAULT_ACTIVE_COMPANY_ID,
    updatedAt: nowIso,
    version: 1,
  };
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

export function computeEffectiveStatus(company: CompanyAccount, nowMs = Date.now()): SubscriptionStatus {
  if (company.status === 'suspended') return 'suspended';
  if (company.status === 'cancelled') return 'cancelled';
  const endMs = new Date(company.currentPeriodEndsAt || company.trialEndsAt).getTime();
  if (!Number.isFinite(endMs) || endMs <= nowMs) {
    return 'expired';
  }
  return company.status === 'active' ? 'active' : 'trial';
}

export function buildCompanySubscriptionView(
  state: StoredPlatformState | PlatformState,
  companyId = state.activeCompanyId
): CompanySubscriptionView {
  const nowMs = Date.now();
  const foundRaw =
    state.companies.find((c) => c.id === companyId) ||
    state.companies.find((c) => c.id === DEFAULT_ACTIVE_COMPANY_ID) ||
    state.companies[0] ||
    createInitialRafotechCompany(new Date(nowMs).toISOString());

  const found = sanitizeCompany(foundRaw as StoredCompanyRecord);
  const effectiveStatus = computeEffectiveStatus(found, nowMs);
  const endMs = new Date(found.currentPeriodEndsAt || found.trialEndsAt).getTime();
  const diffMs = Math.max(0, Number.isFinite(endMs) ? endMs - nowMs : 0);
  const daysRemaining = diffMs > 0 ? Math.ceil(diffMs / MS_PER_DAY) : 0;
  const hoursRemaining = diffMs > 0 ? Math.ceil(diffMs / MS_PER_HOUR) : 0;
  const isExpired = effectiveStatus === 'expired' || effectiveStatus === 'suspended';

  const companyPayments = state.payments
    .filter((p) => p.companyId === found.id)
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  const pendingPayment = companyPayments.find((p) => p.status === 'pending') || null;

  return {
    config: state.config,
    company: {
      ...found,
      status: effectiveStatus,
    },
    effectiveStatus,
    daysRemaining,
    hoursRemaining,
    isExpired,
    payments: companyPayments,
    pendingPayment,
    serverTime: new Date(nowMs).toISOString(),
  };
}

function getRecentMonths(count = 6): Array<{ monthKey: string; label: string; endOfMonthMs: number }> {
  const now = new Date();
  const months: Array<{ monthKey: string; label: string; endOfMonthMs: number }> = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
    months.push({ monthKey, label, endOfMonthMs: endOfMonth.getTime() });
  }
  return months;
}

export function computeAdminAnalytics(state: StoredPlatformState | PlatformState): AdminAnalytics {
  const nowMs = Date.now();
  const normalizedCompanies = state.companies.map((c) => ({
    ...sanitizeCompany(c as StoredCompanyRecord),
    effectiveStatus: computeEffectiveStatus(c, nowMs),
  }));

  const trialCompanies = normalizedCompanies.filter((c) => c.effectiveStatus === 'trial').length;
  const activePaidCompanies = normalizedCompanies.filter((c) => c.effectiveStatus === 'active').length;
  const expiredCompanies = normalizedCompanies.filter((c) => c.effectiveStatus === 'expired').length;
  const cancelledCompanies = normalizedCompanies.filter((c) => c.effectiveStatus === 'cancelled').length;
  const suspendedCompanies = normalizedCompanies.filter((c) => c.effectiveStatus === 'suspended').length;

  let totalCollectedRwf = 0;
  let pendingApprovalRwf = 0;
  let pendingApprovalCount = 0;
  let verifiedPaymentCount = 0;
  let rejectedPaymentCount = 0;

  for (const p of state.payments) {
    if (p.status === 'verified') {
      totalCollectedRwf += Number(p.amountRwf || 0);
      verifiedPaymentCount += 1;
    } else if (p.status === 'pending') {
      pendingApprovalRwf += Number(p.amountRwf || 0);
      pendingApprovalCount += 1;
    } else if (p.status === 'rejected') {
      rejectedPaymentCount += 1;
    }
  }

  const monthlyRecurringRwf = normalizedCompanies
    .filter((c) => c.effectiveStatus === 'active' || c.effectiveStatus === 'trial')
    .reduce((sum, c) => {
      const latestPayment = state.payments
        .filter((p) => p.companyId === c.id && p.status !== 'rejected')
        .sort(
          (a, b) =>
            new Date(b.verifiedAt || b.submittedAt).getTime() -
            new Date(a.verifiedAt || a.submittedAt).getTime()
        )[0];
      if (latestPayment && latestPayment.monthsCovered > 0 && latestPayment.amountRwf > 0) {
        return sum + Math.round(latestPayment.amountRwf / latestPayment.monthsCovered);
      }
      const planLower = (c.planName || '').toLowerCase();
      if (planLower.includes('year') || Number(c.monthlyFeeRwf) === Number(state.config.yearlyPriceRwf)) {
        return sum + Math.round(Number(c.monthlyFeeRwf || state.config.yearlyPriceRwf) / 12);
      }
      if (planLower.includes('6 month') || Number(c.monthlyFeeRwf) === Number(state.config.sixMonthPriceRwf)) {
        return sum + Math.round(Number(c.monthlyFeeRwf || state.config.sixMonthPriceRwf) / 6);
      }
      return sum + Math.round(Number(state.config.monthlyPriceRwf || DEFAULT_MONTHLY_PRICE_RWF));
    }, 0);

  const months = getRecentMonths(6);
  const earliestMonthKey = months[0]?.monthKey || '';

  let runningCumulativeRevenue = state.payments
    .filter((p) => {
      if (p.status !== 'verified') return false;
      const d = new Date(p.verifiedAt || p.submittedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return key < earliestMonthKey;
    })
    .reduce((sum, p) => sum + Number(p.amountRwf || 0), 0);

  const monthlyPaymentsSeries: AdminMonthlyPaymentPoint[] = months.map((m) => {
    let verifiedRevenue = 0;
    let pendingRevenue = 0;
    let rejectedRevenue = 0;
    let paymentCount = 0;

    for (const p of state.payments) {
      const refDate = new Date(p.status === 'verified' && p.verifiedAt ? p.verifiedAt : p.submittedAt);
      const key = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, '0')}`;
      if (key !== m.monthKey) continue;
      paymentCount += 1;
      if (p.status === 'verified') verifiedRevenue += Number(p.amountRwf || 0);
      else if (p.status === 'pending') pendingRevenue += Number(p.amountRwf || 0);
      else rejectedRevenue += Number(p.amountRwf || 0);
    }

    runningCumulativeRevenue += verifiedRevenue;
    return {
      monthKey: m.monthKey,
      label: m.label,
      verifiedRevenue,
      pendingRevenue,
      rejectedRevenue,
      cumulativeRevenue: runningCumulativeRevenue,
      paymentCount,
    };
  });

  const userGrowthSeries: AdminGrowthPoint[] = months.map((m) => {
    const newCompanies = normalizedCompanies.filter((c) => {
      const d = new Date(c.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return key === m.monthKey;
    }).length;

    const existingAtMonth = normalizedCompanies.filter(
      (c) => new Date(c.createdAt).getTime() <= m.endOfMonthMs
    );

    return {
      monthKey: m.monthKey,
      label: m.label,
      newCompanies,
      totalCompanies: existingAtMonth.length,
      activePaid: existingAtMonth.filter((c) => c.effectiveStatus === 'active').length,
      onTrial: existingAtMonth.filter((c) => c.effectiveStatus === 'trial').length,
      expiredCount: existingAtMonth.filter((c) => c.effectiveStatus === 'expired').length,
      cancelledCount: existingAtMonth.filter((c) => c.effectiveStatus === 'cancelled').length,
    };
  });

  const statusBreakdown: AdminAnalytics['statusBreakdown'] = [
    { name: 'Active Paid', key: 'active', value: activePaidCompanies, color: '#16A34A' },
    { name: '30-Day Trial', key: 'trial', value: trialCompanies, color: '#D4AF37' },
    { name: 'Expired · Due', key: 'expired', value: expiredCompanies, color: '#DC2626' },
    { name: 'Cancelled', key: 'cancelled', value: cancelledCompanies, color: '#F97316' },
    { name: 'Suspended', key: 'suspended', value: suspendedCompanies, color: '#71717A' },
  ];

  const methods: BillingPaymentMethod[] = ['MTN MoMo', 'Airtel Money', 'Bank Transfer', 'Cash'];
  const methodBreakdown = methods.map((method) => {
    const matches = state.payments.filter((p) => p.method === method);
    return {
      method,
      verifiedRwf: matches
        .filter((p) => p.status === 'verified')
        .reduce((sum, p) => sum + Number(p.amountRwf || 0), 0),
      pendingRwf: matches
        .filter((p) => p.status === 'pending')
        .reduce((sum, p) => sum + Number(p.amountRwf || 0), 0),
      count: matches.length,
    };
  });

  const yearlyPrice = Number(state.config.yearlyPriceRwf || DEFAULT_YEARLY_PRICE_RWF);
  const sixMonthPrice = Number(state.config.sixMonthPriceRwf || DEFAULT_SIX_MONTH_PRICE_RWF);
  const classifyPlan = (c: { planName?: string; monthlyFeeRwf?: number; effectiveStatus: SubscriptionStatus }) => {
    const pl = (c.planName || '').toLowerCase();
    if (pl.includes('year') || Number(c.monthlyFeeRwf) === yearlyPrice) return '1 Year Plan';
    if (pl.includes('6 month') || Number(c.monthlyFeeRwf) === sixMonthPrice) return '6 Months Plan';
    return '1 Month Plan';
  };
  const planBuckets: Array<{ plan: string; color: string }> = [
    { plan: '1 Month Plan', color: '#38BDF8' },
    { plan: '6 Months Plan', color: '#D4AF37' },
    { plan: '1 Year Plan', color: '#16A34A' },
  ];
  const planBreakdown = planBuckets.map(({ plan, color }) => {
    const bucketCompanies = normalizedCompanies.filter((c) => classifyPlan(c) === plan);
    const activeCount = bucketCompanies.filter(
      (c) => c.effectiveStatus === 'active' || c.effectiveStatus === 'trial'
    ).length;
    const revenueRwf = state.payments
      .filter((p) => {
        if (p.status !== 'verified') return false;
        if (plan === '1 Year Plan') return p.monthsCovered >= 12;
        if (plan === '6 Months Plan') return p.monthsCovered >= 6 && p.monthsCovered < 12;
        return p.monthsCovered < 6;
      })
      .reduce((sum, p) => sum + Number(p.amountRwf || 0), 0);
    return {
      plan,
      companies: bucketCompanies.length,
      activeCount,
      revenueRwf,
      color,
    };
  });

  return {
    totalCompanies: normalizedCompanies.length,
    trialCompanies,
    activePaidCompanies,
    expiredCompanies,
    cancelledCompanies,
    suspendedCompanies,
    totalCollectedRwf,
    pendingApprovalRwf,
    pendingApprovalCount,
    verifiedPaymentCount,
    rejectedPaymentCount,
    monthlyRecurringRwf,
    monthlyPaymentsSeries,
    userGrowthSeries,
    statusBreakdown,
    methodBreakdown,
    planBreakdown,
  };
}

export function slugifyCompanyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'company'}-${suffix}`;
}

export function generatePaymentId(): string {
  return `PAY-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
}

export class PlatformStore {
  private readonly filePath: string;
  private readonly supabase: SupabaseClient | null;
  private queue: Promise<void> = Promise.resolve();
  public lastWriteError: string | null = null;
  public lastWriteAt: string | null = null;
  public lastReadError: string | null = null;

  constructor(dataDir: string, supabase: SupabaseClient | null) {
    this.filePath = path.resolve(dataDir, 'platform-data.json');
    this.supabase = supabase;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async load(): Promise<StoredPlatformState> {
    if (this.supabase) {
      try {
        const [cfgRes, compRes, payRes] = await Promise.all([
          this.supabase.from('platform_config').select('*').eq('id', 'default').maybeSingle(),
          this.supabase.from('platform_companies').select('*').order('created_at', { ascending: false }),
          this.supabase.from('subscription_payments').select('*').order('submitted_at', { ascending: false }),
        ]);

        if (cfgRes.error || compRes.error || payRes.error) {
          const firstErr = cfgRes.error || compRes.error || payRes.error;
          this.lastReadError = firstErr?.message || 'Failed to read platform tables from Supabase.';
          console.error('Supabase platform read error:', this.lastReadError);
        } else {
          this.lastReadError = null;
          let companies: StoredCompanyRecord[] = (compRes.data || []).map((r) => ({
            id: String(r.id),
            name: String(r.name),
            ownerEmail: String(r.owner_email || ''),
            loginEmail: String(r.login_email || r.owner_email || ''),
            passwordHash: typeof r.password_hash === 'string' && r.password_hash ? r.password_hash : null,
            hasPassword: Boolean(typeof r.password_hash === 'string' && r.password_hash),
            phone: String(r.phone || ''),
            planName: String(r.plan_name || 'Monthly Standard'),
            monthlyFeeRwf: Number(r.monthly_fee_rwf || DEFAULT_MONTHLY_PRICE_RWF),
            status: (['trial', 'active', 'expired', 'cancelled', 'suspended'].includes(String(r.status))
              ? String(r.status)
              : 'trial') as SubscriptionStatus,
            trialStartedAt: String(r.trial_started_at),
            trialEndsAt: String(r.trial_ends_at),
            currentPeriodEndsAt: String(r.current_period_ends_at),
            lastPaidAt: r.last_paid_at ? String(r.last_paid_at) : null,
            createdAt: String(r.created_at),
            updatedAt: String(r.updated_at),
            notes: r.notes ? String(r.notes) : undefined,
          }));

          let payments: SubscriptionPayment[] = (payRes.data || []).map((r) => ({
            id: String(r.id),
            companyId: String(r.company_id),
            companyName: String(r.company_name),
            amountRwf: Number(r.amount_rwf || 0),
            monthsCovered: Number(r.months_covered || 1),
            method: (['MTN MoMo', 'Airtel Money', 'Bank Transfer', 'Cash'].includes(String(r.method))
              ? String(r.method)
              : 'MTN MoMo') as BillingPaymentMethod,
            momoNumber: String(r.momo_number || DEFAULT_MOMO_NUMBER),
            payerPhone: String(r.payer_phone || ''),
            referenceCode: String(r.reference_code || ''),
            status: (['pending', 'verified', 'rejected'].includes(String(r.status))
              ? String(r.status)
              : 'pending') as PaymentStatus,
            submittedAt: String(r.submitted_at),
            verifiedAt: r.verified_at ? String(r.verified_at) : null,
            verifiedBy: r.verified_by ? String(r.verified_by) : undefined,
            notes: r.notes ? String(r.notes) : undefined,
          }));

          // One-time cleanup: delete legacy seeded 'rafotech' row from platform_companies (cascades only its subscription_payments)
          if (companies.some((c) => c.id === DEFAULT_ACTIVE_COMPANY_ID)) {
            const { error: delLegacyErr } = await this.supabase
              .from('platform_companies')
              .delete()
              .eq('id', DEFAULT_ACTIVE_COMPANY_ID);
            if (!delLegacyErr) {
              companies = companies.filter((c) => c.id !== DEFAULT_ACTIVE_COMPANY_ID);
              payments = payments.filter((p) => p.companyId !== DEFAULT_ACTIVE_COMPANY_ID);
            } else {
              console.warn('Could not delete legacy rafotech row from Supabase:', delLegacyErr.message);
            }
          }

          const cfgRow = cfgRes.data;
          let config: PlatformConfig = cfgRow
            ? {
                systemName: String(cfgRow.system_name || DEFAULT_SYSTEM_NAME),
                monthlyPriceRwf: Number(cfgRow.monthly_price_rwf || DEFAULT_MONTHLY_PRICE_RWF),
                sixMonthPriceRwf: Number(cfgRow.six_month_price_rwf || DEFAULT_SIX_MONTH_PRICE_RWF),
                yearlyPriceRwf: Number(cfgRow.yearly_price_rwf || DEFAULT_YEARLY_PRICE_RWF),
                trialDays: Number(cfgRow.trial_days || DEFAULT_TRIAL_DAYS),
                momoPaymentNumber: String(cfgRow.momo_payment_number || DEFAULT_MOMO_NUMBER),
                momoAccountName: String(cfgRow.momo_account_name || DEFAULT_SYSTEM_NAME),
                updatedAt: String(cfgRow.updated_at || new Date().toISOString()),
              }
            : createDefaultPlatformConfig();

          if (isLegacyDefaultPricing(config)) {
            config = {
              ...config,
              monthlyPriceRwf: DEFAULT_MONTHLY_PRICE_RWF,
              sixMonthPriceRwf: DEFAULT_SIX_MONTH_PRICE_RWF,
              yearlyPriceRwf: DEFAULT_YEARLY_PRICE_RWF,
              updatedAt: new Date().toISOString(),
            };
            await this.supabase
              .from('platform_config')
              .upsert(
                {
                  id: 'default',
                  system_name: config.systemName,
                  monthly_price_rwf: config.monthlyPriceRwf,
                  six_month_price_rwf: config.sixMonthPriceRwf,
                  yearly_price_rwf: config.yearlyPriceRwf,
                  trial_days: config.trialDays,
                  momo_payment_number: config.momoPaymentNumber,
                  momo_account_name: config.momoAccountName,
                  updated_at: config.updatedAt,
                },
                { onConflict: 'id' }
              );
          }

          const state: StoredPlatformState = {
            config,
            companies,
            payments,
            activeCompanyId: DEFAULT_ACTIVE_COMPANY_ID,
            updatedAt: new Date().toISOString(),
            version: Math.max(1, payments.length + companies.length),
          };
          writeJsonAtomic(this.filePath, state);
          return state;
        }
      } catch (err) {
        this.lastReadError = err instanceof Error ? err.message : 'Failed to connect to Supabase.';
        console.error('Supabase platform read failed, using local mirror:', err);
      }
    }

    const existing = readJsonSafe<StoredPlatformState>(this.filePath);
    if (existing && Array.isArray(existing.companies) && existing.config) {
      if (!Array.isArray(existing.payments)) {
        existing.payments = [];
      }
      let dirty = false;
      const hadLegacy =
        existing.companies.some((c) => c.id === DEFAULT_ACTIVE_COMPANY_ID) ||
        existing.payments.some((p) => p.companyId === DEFAULT_ACTIVE_COMPANY_ID);
      if (hadLegacy) {
        existing.companies = existing.companies.filter((c) => c.id !== DEFAULT_ACTIVE_COMPANY_ID);
        existing.payments = existing.payments.filter((p) => p.companyId !== DEFAULT_ACTIVE_COMPANY_ID);
        dirty = true;
      }
      if (!Number.isFinite(existing.config.monthlyPriceRwf) || existing.config.monthlyPriceRwf <= 0) {
        existing.config.monthlyPriceRwf = DEFAULT_MONTHLY_PRICE_RWF;
        dirty = true;
      }
      if (!Number.isFinite(existing.config.sixMonthPriceRwf) || existing.config.sixMonthPriceRwf <= 0) {
        existing.config.sixMonthPriceRwf = DEFAULT_SIX_MONTH_PRICE_RWF;
        dirty = true;
      }
      if (!Number.isFinite(existing.config.yearlyPriceRwf) || existing.config.yearlyPriceRwf <= 0) {
        existing.config.yearlyPriceRwf = DEFAULT_YEARLY_PRICE_RWF;
        dirty = true;
      }
      if (isLegacyDefaultPricing(existing.config)) {
        existing.config = {
          ...existing.config,
          monthlyPriceRwf: DEFAULT_MONTHLY_PRICE_RWF,
          sixMonthPriceRwf: DEFAULT_SIX_MONTH_PRICE_RWF,
          yearlyPriceRwf: DEFAULT_YEARLY_PRICE_RWF,
          updatedAt: new Date().toISOString(),
        };
        dirty = true;
      }
      if (dirty) {
        writeJsonAtomic(this.filePath, existing);
      }
      existing.companies = existing.companies.map((c) => ({
        ...c,
        loginEmail: c.loginEmail || c.ownerEmail || '',
        hasPassword: Boolean(c.passwordHash && c.passwordHash.length > 0),
      }));
      return existing;
    }

    const seeded = createInitialPlatformState();
    writeJsonAtomic(this.filePath, seeded);
    return seeded;
  }

  async save(next: StoredPlatformState): Promise<void> {
    writeJsonAtomic(this.filePath, next);
    if (!this.supabase) return;

    try {
      const cfgPayload = {
        id: 'default',
        system_name: next.config.systemName,
        monthly_price_rwf: next.config.monthlyPriceRwf,
        six_month_price_rwf: next.config.sixMonthPriceRwf ?? DEFAULT_SIX_MONTH_PRICE_RWF,
        yearly_price_rwf: next.config.yearlyPriceRwf ?? DEFAULT_YEARLY_PRICE_RWF,
        trial_days: next.config.trialDays,
        momo_payment_number: next.config.momoPaymentNumber,
        momo_account_name: next.config.momoAccountName,
        updated_at: next.config.updatedAt,
      };
      const cfgErr = (
        await this.supabase.from('platform_config').upsert(cfgPayload, { onConflict: 'id' })
      ).error;
      if (cfgErr) {
        const {
          six_month_price_rwf: _six,
          yearly_price_rwf: _yr,
          ...legacyCfgPayload
        } = cfgPayload;
        const fallbackCfgErr = (
          await this.supabase.from('platform_config').upsert(legacyCfgPayload, { onConflict: 'id' })
        ).error;
        if (fallbackCfgErr) throw fallbackCfgErr;
      }

      if (next.companies.length > 0) {
        const compRows = next.companies.map((c) => ({
          id: c.id,
          name: c.name,
          owner_email: c.ownerEmail || '',
          login_email: (c.loginEmail || c.ownerEmail || '').trim().toLowerCase() || null,
          password_hash: c.passwordHash || null,
          phone: c.phone || '',
          plan_name: c.planName,
          monthly_fee_rwf: c.monthlyFeeRwf,
          status: c.status,
          trial_started_at: c.trialStartedAt,
          trial_ends_at: c.trialEndsAt,
          current_period_ends_at: c.currentPeriodEndsAt,
          last_paid_at: c.lastPaidAt,
          created_at: c.createdAt,
          updated_at: c.updatedAt,
          notes: c.notes || null,
        }));
        const compErr = (
          await this.supabase.from('platform_companies').upsert(compRows, { onConflict: 'id' })
        ).error;
        if (compErr) {
          // Graceful fallback if user hasn't run the new migration columns yet
          const legacyRows = compRows.map(({ login_email: _le, password_hash: _ph, ...rest }) => rest);
          const fallbackErr = (
            await this.supabase.from('platform_companies').upsert(legacyRows, { onConflict: 'id' })
          ).error;
          if (fallbackErr) throw fallbackErr;
        }
      }

      const { data: existingComp } = await this.supabase.from('platform_companies').select('id');
      const keepComp = new Set(next.companies.map((c) => c.id));
      const delComp = (existingComp || [])
        .map((r: { id: string }) => r.id)
        .filter((id: string) => !keepComp.has(id));
      if (delComp.length > 0) {
        await this.supabase.from('platform_companies').delete().in('id', delComp);
      }

      if (next.payments.length > 0) {
        const payErr = (
          await this.supabase.from('subscription_payments').upsert(
            next.payments.map((p) => ({
              id: p.id,
              company_id: p.companyId,
              company_name: p.companyName,
              amount_rwf: p.amountRwf,
              months_covered: p.monthsCovered,
              method: p.method,
              momo_number: p.momoNumber,
              payer_phone: p.payerPhone || '',
              reference_code: p.referenceCode,
              status: p.status,
              submitted_at: p.submittedAt,
              verified_at: p.verifiedAt,
              verified_by: p.verifiedBy || null,
              notes: p.notes || null,
            })),
            { onConflict: 'id' }
          )
        ).error;
        if (payErr) throw payErr;
      }

      const { data: existingPay } = await this.supabase.from('subscription_payments').select('id');
      const keepPay = new Set(next.payments.map((p) => p.id));
      const delPay = (existingPay || [])
        .map((r: { id: string }) => r.id)
        .filter((id: string) => !keepPay.has(id));
      if (delPay.length > 0) {
        const delPayErr = (
          await this.supabase.from('subscription_payments').delete().in('id', delPay)
        ).error;
        if (delPayErr) throw delPayErr;
      }
      this.lastWriteError = null;
      this.lastWriteAt = new Date().toISOString();
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: string }).message || 'Unknown Supabase write error')
          : String(err);
      this.lastWriteError = msg;
      console.error('Supabase platform write failed (saved locally):', err);
      throw err;
    }
  }

  mutate<T>(
    fn: (
      state: StoredPlatformState
    ) => { next: StoredPlatformState; result: T } | Promise<{ next: StoredPlatformState; result: T }>
  ): Promise<{ state: StoredPlatformState; result: T }> {
    return this.enqueue(async () => {
      const current = await this.load();
      const { next, result } = await fn(current);
      next.version = (current.version || 1) + 1;
      next.updatedAt = new Date().toISOString();
      await this.save(next);
      return { state: next, result };
    });
  }
}
