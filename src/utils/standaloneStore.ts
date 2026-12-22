import type {
  BillingPaymentMethod,
  CompanySubscriptionView,
  PlatformConfig,
  SubscriptionPayment,
  SubscriptionStatus,
} from '../types/platform';

const STANDALONE_COMPANIES_KEY = 'atelier_standalone_companies_v1';
const STANDALONE_PAYMENTS_KEY = 'atelier_standalone_payments_v1';
const STANDALONE_PIN_KEY = 'atelier_standalone_pin_v1';
const SYNC_SERVER_URL_KEY = 'atelier_sync_server_url_v1';

const DEFAULT_SIX_MONTH_RWF = 15_000;
const DEFAULT_YEARLY_RWF = 30_000;
const DEFAULT_MONTHLY_RWF = 2_500;
const DEFAULT_TRIAL_DAYS = 30;

interface StandaloneCompany {
  id: string;
  name: string;
  email: string;
  phone: string;
  currency: string;
  salt: string;
  pinHash: string;
  planName: string;
  monthlyFeeRwf: number;
  status: SubscriptionStatus;
  trialStartedAt: string;
  trialEndsAt: string;
  currentPeriodEndsAt: string;
  lastPaidAt: string | null;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export function isEmbeddedNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (typeof w.Capacitor?.isNativePlatform === 'function' && w.Capacitor.isNativePlatform()) {
    return true;
  }
  const proto = window.location.protocol;
  if (proto === 'capacitor:' || proto === 'file:') return true;
  return false;
}

export function normalizeSyncServerUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.origin;
    if (parsed.protocol === 'http:') {
      const h = parsed.hostname;
      if (
        h === 'localhost' ||
        h === '127.0.0.1' ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(h) ||
        /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
      ) {
        return parsed.origin;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getConfiguredSyncServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(SYNC_SERVER_URL_KEY) || '';
    return normalizeSyncServerUrl(raw) || '';
  } catch {
    return '';
  }
}

export function setConfiguredSyncServerUrl(raw: string): string | null {
  if (typeof window === 'undefined') return null;
  const trimmed = raw.trim();
  if (!trimmed) {
    try {
      window.localStorage.removeItem(SYNC_SERVER_URL_KEY);
    } catch {
      // ignore
    }
    return '';
  }
  const normalized = normalizeSyncServerUrl(trimmed);
  if (!normalized) return null;
  try {
    window.localStorage.setItem(SYNC_SERVER_URL_KEY, normalized);
  } catch {
    // ignore
  }
  return normalized;
}

export function isOfflineStandaloneMode(): boolean {
  return isEmbeddedNativeRuntime() && !getConfiguredSyncServerUrl();
}

export function resolveApiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (!isEmbeddedNativeRuntime()) return path;
  const base = getConfiguredSyncServerUrl();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function resolveWsUrl(): string {
  if (isEmbeddedNativeRuntime()) {
    const base = getConfiguredSyncServerUrl();
    if (base) {
      const parsed = new URL(base);
      const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${parsed.host}/ws`;
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export async function testSyncServerUrl(raw: string): Promise<{
  ok: boolean;
  url?: string;
  mode?: string;
  hasCloudDb?: boolean;
  error?: string;
}> {
  const normalized = normalizeSyncServerUrl(raw);
  if (!normalized) {
    return {
      ok: false,
      error: 'Enter a valid https:// server URL (or a local Wi-Fi http://192.168.x.x:45821 address).',
    };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${normalized}/api/health`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `Server responded with HTTP ${res.status}.` };
    }
    const body = (await res.json()) as {
      ok?: boolean;
      app?: string;
      mode?: string;
      hasCloudDb?: boolean;
    };
    if (!body?.ok || body.app !== 'atelier-business-manager') {
      return { ok: false, error: 'URL does not point to an Atelier Business Manager server.' };
    }
    return {
      ok: true,
      url: normalized,
      mode: body.mode,
      hasCloudDb: Boolean(body.hasCloudDb),
    };
  } catch {
    return {
      ok: false,
      error: 'Could not reach that server. Check the URL and internet/Wi-Fi connection.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

function getDefaultConfig(): PlatformConfig {
  return {
    systemName: 'Atelier Business Manager',
    monthlyPriceRwf: DEFAULT_MONTHLY_RWF,
    sixMonthPriceRwf: DEFAULT_SIX_MONTH_RWF,
    yearlyPriceRwf: DEFAULT_YEARLY_RWF,
    trialDays: DEFAULT_TRIAL_DAYS,
    momoPaymentNumber: '+250793415218',
    momoAccountName: 'Atelier Business Manager',
    updatedAt: new Date().toISOString(),
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const input = new TextEncoder().encode(`${salt}:${pin}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', input);
    return toHex(digest);
  }
  // Fallback non-subtle environments
  let h = 2166136261;
  for (const byte of input) {
    h ^= byte;
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function makeSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return toHex(arr.buffer);
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function slugifyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || 'company'}-${rand}`;
}

export function loadStandaloneCompanies(): StandaloneCompany[] {
  const list = readJson<StandaloneCompany[]>(STANDALONE_COMPANIES_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveStandaloneCompanies(list: StandaloneCompany[]): void {
  writeJson(STANDALONE_COMPANIES_KEY, list);
}

export function hasStandaloneDefaultPin(): boolean {
  const rec = readJson<{ salt?: string; hash?: string } | null>(STANDALONE_PIN_KEY, null);
  return Boolean(rec?.salt && rec?.hash);
}

export async function saveStandaloneDefaultPin(pin: string): Promise<void> {
  const salt = makeSalt();
  const hash = await hashPinWithSalt(pin, salt);
  writeJson(STANDALONE_PIN_KEY, { salt, hash });
  const companies = loadStandaloneCompanies();
  if (!companies.some((c) => c.id === 'rafotech')) {
    const nowIso = new Date().toISOString();
    const trialEnd = new Date(Date.now() + DEFAULT_TRIAL_DAYS * 86_400_000).toISOString();
    companies.unshift({
      id: 'rafotech',
      name: 'Rafotech',
      email: '',
      phone: '',
      currency: 'RWF',
      salt,
      pinHash: hash,
      planName: '1 Month Plan',
      monthlyFeeRwf: DEFAULT_MONTHLY_RWF,
      status: 'trial',
      trialStartedAt: nowIso,
      trialEndsAt: trialEnd,
      currentPeriodEndsAt: trialEnd,
      lastPaidAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    saveStandaloneCompanies(companies);
  }
}

export async function verifyStandaloneDefaultPin(pin: string): Promise<boolean> {
  const rec = readJson<{ salt?: string; hash?: string } | null>(STANDALONE_PIN_KEY, null);
  if (!rec?.salt || !rec?.hash) return false;
  const candidate = await hashPinWithSalt(pin, rec.salt);
  return candidate === rec.hash;
}

export async function registerStandaloneCompany(input: {
  companyName: string;
  email: string;
  phone?: string;
  pin: string;
  currency?: string;
}): Promise<{ ok: true; companyId: string; companyName: string; subscription: CompanySubscriptionView } | { ok: false; error: string }> {
  const name = input.companyName.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase().slice(0, 120);
  const pin = input.pin.trim();
  if (!name) return { ok: false, error: 'Company name is required.' };
  if (!email || !email.includes('@')) return { ok: false, error: 'Please enter a valid email address.' };
  if (!/^\d{4,8}$/.test(pin)) return { ok: false, error: 'PIN must be 4 to 8 numeric digits.' };

  const companies = loadStandaloneCompanies();
  if (companies.some((c) => c.email && c.email === email)) {
    return { ok: false, error: 'A company with that email already exists on this device.' };
  }

  const salt = makeSalt();
  const pinHash = await hashPinWithSalt(pin, salt);
  const nowIso = new Date().toISOString();
  const trialEnd = new Date(Date.now() + DEFAULT_TRIAL_DAYS * 86_400_000).toISOString();
  const company: StandaloneCompany = {
    id: slugifyId(name),
    name,
    email,
    phone: (input.phone || '').trim().slice(0, 40),
    currency: (input.currency || 'RWF').toUpperCase(),
    salt,
    pinHash,
    planName: '1 Month Plan',
    monthlyFeeRwf: DEFAULT_MONTHLY_RWF,
    status: 'trial',
    trialStartedAt: nowIso,
    trialEndsAt: trialEnd,
    currentPeriodEndsAt: trialEnd,
    lastPaidAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  companies.unshift(company);
  saveStandaloneCompanies(companies);

  return {
    ok: true,
    companyId: company.id,
    companyName: company.name,
    subscription: getStandaloneSubscriptionView(company.id),
  };
}

export async function loginStandaloneCompany(input: {
  identifier?: string;
  pin: string;
}): Promise<{
  ok: true;
  companyId: string;
  companyName: string;
  method: 'pin' | 'company';
  subscription: CompanySubscriptionView;
} | { ok: false; error: string }> {
  const idClean = (input.identifier || '').trim().toLowerCase();
  const pin = input.pin.trim();
  if (!/^\d{4,8}$/.test(pin)) {
    return { ok: false, error: 'PIN must be 4 to 8 numeric digits.' };
  }

  if (!idClean) {
    if (hasStandaloneDefaultPin()) {
      const ok = await verifyStandaloneDefaultPin(pin);
      if (!ok) return { ok: false, error: 'Incorrect PIN. Please try again.' };
      return {
        ok: true,
        companyId: 'rafotech',
        companyName: 'Rafotech',
        method: 'pin',
        subscription: getStandaloneSubscriptionView('rafotech'),
      };
    }
    // Check if there is a registered company on device
    const companies = loadStandaloneCompanies();
    if (companies.length === 1) {
      const match = (await hashPinWithSalt(pin, companies[0].salt)) === companies[0].pinHash;
      if (match) {
        return {
          ok: true,
          companyId: companies[0].id,
          companyName: companies[0].name,
          method: 'company',
          subscription: getStandaloneSubscriptionView(companies[0].id),
        };
      }
      return { ok: false, error: 'Incorrect PIN. Please try again.' };
    }
    return { ok: false, error: 'Create a company account or set your PIN first.' };
  }

  const normalizeIdent = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
  const idNorm = normalizeIdent(idClean);
  const companies = loadStandaloneCompanies();
  const found = companies.find(
    (c) =>
      c.email.trim().toLowerCase() === idNorm ||
      normalizeIdent(c.name) === idNorm ||
      c.id.trim().toLowerCase() === idNorm
  );
  if (!found) {
    return {
      ok: false,
      error:
        'No matching company found on this device. To sign in to a company created on another device, tap "Connect Live Sync Server" below.',
    };
  }
  const matches = (await hashPinWithSalt(pin, found.salt)) === found.pinHash;
  if (!matches) {
    return { ok: false, error: 'Incorrect PIN. Please try again.' };
  }
  return {
    ok: true,
    companyId: found.id,
    companyName: found.name,
    method: 'company',
    subscription: getStandaloneSubscriptionView(found.id),
  };
}

export async function changeStandalonePin(
  companyId: string,
  currentPin: string,
  newPin: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^\d{4,8}$/.test(newPin)) {
    return { ok: false, error: 'New PIN must be 4 to 8 numeric digits.' };
  }
  if (companyId === 'rafotech' && hasStandaloneDefaultPin()) {
    const ok = await verifyStandaloneDefaultPin(currentPin);
    if (!ok) return { ok: false, error: 'Current PIN is incorrect.' };
    await saveStandaloneDefaultPin(newPin);
    return { ok: true };
  }
  const companies = loadStandaloneCompanies();
  const idx = companies.findIndex((c) => c.id === companyId);
  if (idx < 0) return { ok: false, error: 'Company record not found.' };
  const matches = (await hashPinWithSalt(currentPin, companies[idx].salt)) === companies[idx].pinHash;
  if (!matches) return { ok: false, error: 'Current PIN is incorrect.' };
  const salt = makeSalt();
  const pinHash = await hashPinWithSalt(newPin, salt);
  companies[idx] = { ...companies[idx], salt, pinHash, updatedAt: new Date().toISOString() };
  saveStandaloneCompanies(companies);
  return { ok: true };
}

function loadPayments(): SubscriptionPayment[] {
  const list = readJson<SubscriptionPayment[]>(STANDALONE_PAYMENTS_KEY, []);
  return Array.isArray(list) ? list : [];
}

function savePayments(list: SubscriptionPayment[]): void {
  writeJson(STANDALONE_PAYMENTS_KEY, list);
}

export function getStandaloneSubscriptionView(companyId: string): CompanySubscriptionView {
  const nowMs = Date.now();
  const companies = loadStandaloneCompanies();
  let company = companies.find((c) => c.id === companyId);
  if (!company) {
    const nowIso = new Date(nowMs).toISOString();
    const trialEnd = new Date(nowMs + DEFAULT_TRIAL_DAYS * 86_400_000).toISOString();
    company = {
      id: companyId,
      name: companyId === 'rafotech' ? 'Rafotech' : companyId,
      email: '',
      phone: '',
      currency: 'RWF',
      salt: '',
      pinHash: '',
      planName: '1 Month Plan',
      monthlyFeeRwf: DEFAULT_MONTHLY_RWF,
      status: 'trial',
      trialStartedAt: nowIso,
      trialEndsAt: trialEnd,
      currentPeriodEndsAt: trialEnd,
      lastPaidAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    companies.unshift(company);
    saveStandaloneCompanies(companies);
  }

  let effectiveStatus: SubscriptionStatus = company.status;
  const endMs = new Date(company.currentPeriodEndsAt || company.trialEndsAt).getTime();
  if (company.status !== 'suspended' && company.status !== 'cancelled') {
    effectiveStatus = !Number.isFinite(endMs) || endMs <= nowMs ? 'expired' : company.status === 'active' ? 'active' : 'trial';
  }
  const diffMs = Math.max(0, Number.isFinite(endMs) ? endMs - nowMs : 0);
  const payments = loadPayments().filter((p) => p.companyId === company!.id);
  const pendingPayment = payments.find((p) => p.status === 'pending') || null;

  return {
    config: getDefaultConfig(),
    company: {
      id: company.id,
      name: company.name,
      ownerEmail: company.email,
      loginEmail: company.email,
      hasPassword: Boolean(company.pinHash),
      phone: company.phone,
      planName: company.planName,
      monthlyFeeRwf: company.monthlyFeeRwf,
      status: effectiveStatus,
      trialStartedAt: company.trialStartedAt,
      trialEndsAt: company.trialEndsAt,
      currentPeriodEndsAt: company.currentPeriodEndsAt,
      lastPaidAt: company.lastPaidAt,
      createdAt: company.createdAt,
      updatedAt: company.updatedAt,
      notes: company.notes,
    },
    effectiveStatus,
    daysRemaining: diffMs > 0 ? Math.ceil(diffMs / 86_400_000) : 0,
    hoursRemaining: diffMs > 0 ? Math.ceil(diffMs / 3_600_000) : 0,
    isExpired: effectiveStatus === 'expired' || effectiveStatus === 'suspended',
    payments,
    pendingPayment,
    serverTime: new Date(nowMs).toISOString(),
  };
}

export function selectStandalonePlan(companyId: string, monthsCovered: 1 | 6 | 12): CompanySubscriptionView {
  const companies = loadStandaloneCompanies();
  const idx = companies.findIndex((c) => c.id === companyId);
  if (idx >= 0) {
    companies[idx] = {
      ...companies[idx],
      planName:
        monthsCovered === 12
          ? '1 Year Plan'
          : monthsCovered === 6
          ? '6 Months Plan'
          : '1 Month Plan',
      monthlyFeeRwf:
        monthsCovered === 12
          ? DEFAULT_YEARLY_RWF
          : monthsCovered === 6
          ? DEFAULT_SIX_MONTH_RWF
          : DEFAULT_MONTHLY_RWF,
      updatedAt: new Date().toISOString(),
    };
    saveStandaloneCompanies(companies);
  }
  return getStandaloneSubscriptionView(companyId);
}

export function cancelStandaloneSubscription(companyId: string, reason?: string): CompanySubscriptionView {
  const companies = loadStandaloneCompanies();
  const idx = companies.findIndex((c) => c.id === companyId);
  const nowIso = new Date().toISOString();
  const note = reason?.trim()
    ? `Cancelled by company on ${new Date(nowIso).toLocaleDateString()}: ${reason.trim()}`
    : `Cancelled by company on ${new Date(nowIso).toLocaleDateString()}`;
  if (idx >= 0) {
    companies[idx] = {
      ...companies[idx],
      status: 'cancelled',
      updatedAt: nowIso,
      notes: note,
    };
    saveStandaloneCompanies(companies);
  }
  return getStandaloneSubscriptionView(companyId);
}

export function submitStandalonePayment(
  companyId: string,
  input: {
    referenceCode?: string;
    payerPhone: string;
    monthsCovered: number;
    method: BillingPaymentMethod;
    notes?: string;
  }
): CompanySubscriptionView {
  const view = getStandaloneSubscriptionView(companyId);
  const amountRwf =
    input.monthsCovered === 12
      ? DEFAULT_YEARLY_RWF
      : input.monthsCovered === 6
      ? DEFAULT_SIX_MONTH_RWF
      : DEFAULT_MONTHLY_RWF;
  const nowIso = new Date().toISOString();
  const payment: SubscriptionPayment = {
    id: `PAY-${Date.now().toString(36).toUpperCase()}`,
    companyId,
    companyName: view.company.name,
    amountRwf,
    monthsCovered: input.monthsCovered,
    method: input.method,
    momoNumber: '+250793415218',
    payerPhone: input.payerPhone,
    referenceCode: input.referenceCode?.trim() || `PAY-${Date.now().toString(36).toUpperCase()}`,
    status: 'pending',
    submittedAt: nowIso,
    verifiedAt: null,
    notes: input.notes,
  };
  const payments = loadPayments();
  savePayments([payment, ...payments]);
  return getStandaloneSubscriptionView(companyId);
}
