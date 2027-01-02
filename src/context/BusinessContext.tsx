import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  BusinessData,
  BusinessSettings,
  DebtorPayment,
  DebtorRecord,
  Employee,
  Expense,
  KanbanStatus,
  KanbanTask,
  NavSection,
  Product,
  Purchase,
  SalaryPayment,
  Sale,
  StockMovement,
  TaxRecord,
  YearPlanItem,
} from '../types/business';
import type { RwandaInflationPayload } from '../types/inflation';
import type {
  AdminOverviewPayload,
  BillingPaymentMethod,
  CompanySubscriptionView,
  DeviceStatus,
  DevicesOverviewPayload,
  PlatformConfig,
  SubscriptionStatus,
  SupabaseDbStatus,
} from '../types/platform';
import {
  dispatchDeviceControl,
  getDeviceHeaders,
  getOrCreateDeviceId,
} from '../utils/deviceIdentity';
import {
  calculateWeightedAverageCost,
  generateId,
} from '../utils/calculations';
import {
  clearAllStoredData,
  createEmptyBusinessData,
  loadBusinessData,
  saveBusinessData,
  setActiveStorageNamespace,
  THEME_STORAGE_KEY,
} from '../utils/storage';
import { getSupabaseBrowserClient, isClientSupabaseConfigured } from '../lib/supabase';
import {
  clearLocalPinVerifier,
  hasLocalPinVerifier,
  saveLocalPinVerifier,
  verifyLocalPin,
} from '../utils/pinVerifier';
import { setExportAuthToken } from '../utils/fileDownload';
import {
  appendPendingOps,
  clearPendingOps,
  DeletedTombstones,
  getPendingOpsCount,
  hasLocalAdditionsAbsentFromServer,
  isBusinessDataEmpty,
  loadPendingOps,
  mergeBusinessData,
  PendingMutationOp,
  reconcileBusinessData,
} from '../utils/syncEngine';
import {
  cancelStandaloneSubscription,
  changeStandalonePin,
  getConfiguredSyncServerUrl,
  getStandaloneSubscriptionView,
  hasStandaloneDefaultPin,
  isEmbeddedNativeRuntime,
  isOfflineStandaloneMode,
  loginStandaloneCompany,
  registerStandaloneCompany,
  resolveApiUrl,
  resolveWsUrl,
  saveStandaloneDefaultPin,
  selectStandalonePlan,
  setConfiguredSyncServerUrl,
  submitStandalonePayment,
  testSyncServerUrl,
  verifyStandaloneDefaultPin,
} from '../utils/standaloneStore';

function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const mergedHeaders = new Headers(init?.headers || undefined);
  const devHeaders = getDeviceHeaders();
  for (const [k, v] of Object.entries(devHeaders)) {
    if (!mergedHeaders.has(k)) mergedHeaders.set(k, v);
  }
  return fetch(resolveApiUrl(input), { ...init, headers: mergedHeaders }).then((res) => {
    if (res.status === 403) {
      res
        .clone()
        .json()
        .then((body: { deviceBlocked?: 'disabled' | 'deleted' }) => {
          if (body?.deviceBlocked === 'disabled' || body?.deviceBlocked === 'deleted') {
            dispatchDeviceControl({ action: body.deviceBlocked });
          }
        })
        .catch(() => undefined);
    }
    return res;
  });
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  reason?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'gold' | 'neutral';
}

export interface AuthStatusInfo {
  hasPin: boolean;
  envPinActive: boolean;
  syncProvider: 'supabase' | 'server-ws';
  hasCloudDb?: boolean;
}

export type SyncConnectionState = 'connecting' | 'live' | 'offline';

interface BusinessContextValue {
  data: BusinessData;
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  storageError: string | null;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'gold' | 'neutral') => void;
  dismissToast: () => void;

  // Auth & Real-Time Sync
  isUnlocked: boolean;
  isOfflineUnlocked: boolean;
  hasLocalPin: boolean;
  authStatus: AuthStatusInfo | null;
  authLoading: boolean;
  authError: string | null;
  syncState: SyncConnectionState;
  connectedDevices: number;
  lastSyncedAt: string | null;
  pendingSyncCount: number;
  syncPulseTick: number;
  refreshAuthStatus: () => Promise<void>;
  activeCompanyId: string;
  activeCompanyName: string;
  authMethod: 'pin' | 'company';
  registerCompany: (input: {
    companyName: string;
    email: string;
    phone?: string;
    pin: string;
    currency?: string;
  }) => Promise<ActionResult>;
  loginCompany: (input: { identifier?: string; pin: string }) => Promise<ActionResult>;
  setupPin: (pin: string) => Promise<ActionResult>;
  unlockWithPin: (pin: string) => Promise<ActionResult>;
  changePin: (currentPin: string, newPin: string) => Promise<ActionResult>;
  resetLocalPinSetup: () => void;
  lockApp: () => void;
  isNativeStandalone: boolean;
  syncServerUrl: string;
  testAndSaveSyncServer: (url: string) => Promise<ActionResult & { hasCloudDb?: boolean }>;
  disconnectSyncServer: () => Promise<void>;

  // Live Rwanda Inflation
  rwandaInflation: RwandaInflationPayload | null;
  inflationLoading: boolean;
  inflationError: string | null;
  inflationLiveEnabled: boolean;
  setInflationLiveEnabled: (enabled: boolean) => void;
  refreshRwandaInflation: (force?: boolean) => Promise<void>;

  // Atelier Business Manager — Real-time Branding & Version Sync
  appBranding: {
    appVersion: string;
    systemName: string;
    shortName: string;
    logoUrl: string;
    themeColor: string;
    backgroundColor: string;
    updatedAt: string;
  };

  // Atelier Business Manager — Subscription & Billing
  subscription: CompanySubscriptionView | null;
  subscriptionLoading: boolean;
  billingModalOpen: boolean;
  setBillingModalOpen: (open: boolean) => void;
  refreshSubscription: () => Promise<void>;
  selectSubscriptionPlan: (monthsCovered: 1 | 6 | 12) => Promise<void>;
  cancelSubscription: (reason?: string) => Promise<ActionResult>;
  submitSubscriptionPayment: (input: {
    referenceCode?: string;
    payerPhone: string;
    monthsCovered: number;
    method: BillingPaymentMethod;
    notes?: string;
  }) => Promise<ActionResult>;

  // Admin Console (real-time via server + WebSocket + Supabase)
  adminAuthStatus: {
    hasAdminPassword: boolean;
    hasAdminEmail?: boolean;
    envAdminActive: boolean;
    envAdminEmailActive?: boolean;
  } | null;
  adminUnlocked: boolean;
  adminOverview: AdminOverviewPayload | null;
  adminLoading: boolean;
  refreshAdminAuthStatus: () => Promise<void>;
  adminSetupPassword: (email: string, password: string) => Promise<ActionResult>;
  adminLogin: (email: string, password: string) => Promise<ActionResult>;
  adminUpdateEmail: (email: string) => Promise<ActionResult>;
  adminLogout: () => void;
  refreshAdminOverview: () => Promise<void>;
  adminCreateCompany: (input: {
    name: string;
    ownerEmail?: string;
    phone?: string;
    pin?: string;
    password?: string;
    trialDays?: number;
    monthlyFeeRwf?: number;
    status?: SubscriptionStatus;
    createdAt?: string;
    notes?: string;
  }) => Promise<ActionResult>;
  adminUpdateCompany: (
    companyId: string,
    payload: {
      action?: 'expire' | 'extend_30d' | 'activate_30d' | 'cancel' | 'suspend' | 'restore';
      name?: string;
      ownerEmail?: string;
      loginEmail?: string;
      phone?: string;
      password?: string;
      monthlyFeeRwf?: number;
      status?: SubscriptionStatus;
      currentPeriodEndsAt?: string;
    }
  ) => Promise<ActionResult>;
  adminDeleteCompany: (companyId: string) => Promise<ActionResult>;
  adminRecordPayment: (input: {
    companyId: string;
    amountRwf: number;
    monthsCovered: number;
    method: BillingPaymentMethod;
    referenceCode?: string;
    payerPhone?: string;
    paidAt?: string;
    notes?: string;
  }) => Promise<ActionResult>;
  adminReviewPayment: (paymentId: string, decision: 'verified' | 'rejected') => Promise<ActionResult>;
  adminUpdatePayment: (
    paymentId: string,
    payload: {
      amountRwf?: number;
      monthsCovered?: number;
      method?: BillingPaymentMethod;
      referenceCode?: string;
      payerPhone?: string;
      status?: 'pending' | 'verified' | 'rejected';
      submittedAt?: string;
      notes?: string;
    }
  ) => Promise<ActionResult>;
  adminDeletePayment: (paymentId: string) => Promise<ActionResult>;
  adminUpdateConfig: (updates: Partial<PlatformConfig>) => Promise<ActionResult>;
  adminDbStatus: SupabaseDbStatus | null;
  adminDbLoading: boolean;
  refreshAdminDbStatus: (runWriteProbe?: boolean) => Promise<void>;
  adminSyncDatabaseNow: () => Promise<ActionResult>;
  adminDevicesOverview: DevicesOverviewPayload | null;
  adminDevicesLoading: boolean;
  refreshAdminDevices: () => Promise<void>;
  adminSetDeviceStatus: (deviceId: string, status: DeviceStatus) => Promise<ActionResult>;
  adminDeleteDevice: (deviceId: string) => Promise<ActionResult>;
  adminFetchMigrationSql: () => Promise<string | null>;

  // Products
  addProduct: (
    input: Omit<Product, 'id' | 'dateAdded' | 'sellingPrice'> & {
      dateAdded?: string;
      sellingPrice?: number;
    }
  ) => ActionResult & { product?: Product };
  updateProduct: (id: string, updates: Partial<Omit<Product, 'id'>>) => ActionResult;
  deleteProduct: (id: string) => ActionResult;
  deleteProductsBulk: (ids: string[]) => ActionResult & { count?: number };
  clearProductSellingPrice: (id: string) => ActionResult;
  clearUnsoldSellingPrices: () => ActionResult & { count?: number };

  // Purchases
  recordPurchase: (input: {
    date: string;
    supplier: string;
    productId?: string;
    customProductName?: string;
    addToInventory?: boolean;
    category?: string;
    sellingPrice?: number;
    quantity: number;
    unitPrice: number;
    paymentMethod: Purchase['paymentMethod'];
    notes?: string;
  }) => ActionResult;
  updatePurchase: (
    id: string,
    updates: {
      date: string;
      supplier: string;
      productName?: string;
      quantity: number;
      unitPrice: number;
      paymentMethod: Purchase['paymentMethod'];
      notes?: string;
    }
  ) => ActionResult;
  deletePurchase: (id: string) => ActionResult;

  // Sales
  recordSale: (input: {
    dateTime: string;
    productId: string;
    quantity: number;
    sellingPrice: number;
    paymentMethod: Sale['paymentMethod'];
    customerName?: string;
    notes?: string;
  }) => ActionResult;
  updateSale: (
    id: string,
    updates: {
      dateTime: string;
      quantity: number;
      sellingPrice: number;
      paymentMethod: Sale['paymentMethod'];
      customerName?: string;
      notes?: string;
    }
  ) => ActionResult;
  deleteSale: (id: string) => ActionResult;

  // Expenses
  recordExpense: (input: Omit<Expense, 'id'>) => ActionResult;
  updateExpense: (id: string, updates: Omit<Expense, 'id'>) => ActionResult;
  deleteExpense: (id: string) => ActionResult;

  // Employees & Salaries
  addEmployee: (input: Omit<Employee, 'id'>) => ActionResult & { employee?: Employee };
  updateEmployee: (id: string, updates: Partial<Omit<Employee, 'id'>>) => ActionResult;
  deleteEmployee: (id: string) => ActionResult;
  recordSalaryPayment: (
    input: Omit<SalaryPayment, 'id' | 'employeeName' | 'role' | 'netAmount' | 'expenseId'>,
    alsoRecordExpense?: boolean
  ) => ActionResult;
  updateSalaryPayment: (
    id: string,
    updates: Partial<Omit<SalaryPayment, 'id' | 'employeeId' | 'employeeName' | 'role' | 'expenseId'>>
  ) => ActionResult;
  deleteSalaryPayment: (id: string, removeLinkedExpense?: boolean) => ActionResult;

  // Tax Management
  addTaxRecord: (
    input: Omit<TaxRecord, 'id' | 'expenseId'>,
    alsoRecordExpense?: boolean
  ) => ActionResult & { record?: TaxRecord };
  updateTaxRecord: (
    id: string,
    updates: Partial<Omit<TaxRecord, 'id' | 'expenseId'>>
  ) => ActionResult;
  markTaxPaid: (
    id: string,
    payment: {
      amountPaid?: number;
      paidDate?: string;
      paymentMethod: TaxRecord['paymentMethod'];
      reference?: string;
      notes?: string;
    },
    alsoRecordExpense?: boolean
  ) => ActionResult;
  deleteTaxRecord: (id: string, removeLinkedExpense?: boolean) => ActionResult;

  // Year Planner
  addYearPlan: (
    input: Omit<YearPlanItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => ActionResult & { item?: YearPlanItem };
  updateYearPlan: (
    id: string,
    updates: Partial<Omit<YearPlanItem, 'id' | 'createdAt' | 'updatedAt'>>
  ) => ActionResult;
  deleteYearPlan: (id: string) => ActionResult;

  // Debtors Management
  addDebtor: (
    input: Omit<DebtorRecord, 'id' | 'payments' | 'status' | 'createdAt' | 'updatedAt'>
  ) => ActionResult & { debtor?: DebtorRecord };
  updateDebtor: (
    id: string,
    updates: Partial<Omit<DebtorRecord, 'id' | 'payments' | 'createdAt' | 'updatedAt'>>
  ) => ActionResult;
  recordDebtorPayment: (
    debtorId: string,
    payment: Omit<DebtorPayment, 'id'>
  ) => ActionResult & { payment?: DebtorPayment };
  deleteDebtorPayment: (debtorId: string, paymentId: string) => ActionResult;
  deleteDebtor: (id: string) => ActionResult;
  importCreditSalesToDebtors: () => ActionResult & { count?: number };

  // Activity Kanban
  addKanbanTask: (
    input: Omit<KanbanTask, 'id' | 'order' | 'createdAt' | 'updatedAt'>
  ) => ActionResult & { task?: KanbanTask };
  updateKanbanTask: (
    id: string,
    updates: Partial<Omit<KanbanTask, 'id' | 'createdAt' | 'updatedAt'>>
  ) => ActionResult;
  moveKanbanTask: (id: string, targetStatus: KanbanStatus, targetOrder?: number) => ActionResult;
  deleteKanbanTask: (id: string) => ActionResult;

  // Settings & Backup
  themeMode: 'light' | 'dark';
  toggleTheme: () => void;
  syncNow: () => Promise<void>;
  updateSettings: (updates: Partial<BusinessSettings>) => ActionResult;
  restoreFromBackup: (backupData: BusinessData) => ActionResult;
  mergeFromBackup: (backupData: BusinessData) => ActionResult;
  clearAllData: () => void;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

const PENDING_SYNC_KEY = 'dbm_pending_sync_v1';
const BROADCAST_CHANNEL_NAME = 'dbm_live_sync_v1';
const INFLATION_CACHE_KEY = 'rafotech_inflation_cache_v1';
const INFLATION_LIVE_KEY = 'rafotech_inflation_live_v1';

function loadCachedInflation(): RwandaInflationPayload | null {
  try {
    const raw = window.localStorage.getItem(INFLATION_CACHE_KEY);
    return raw ? (JSON.parse(raw) as RwandaInflationPayload) : null;
  } catch {
    return null;
  }
}

function saveCachedInflation(payload: RwandaInflationPayload): void {
  try {
    window.localStorage.setItem(INFLATION_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function normalizeBrandName(d: BusinessData, companyId = 'rafotech'): BusinessData {
  if (companyId === 'rafotech' && d.settings?.businessName === 'Daily Business Manager') {
    return {
      ...d,
      settings: {
        ...d.settings,
        businessName: 'Rafotech',
        showRwandaInflation:
          typeof d.settings.showRwandaInflation === 'boolean'
            ? d.settings.showRwandaInflation
            : true,
      },
    };
  }
  return d;
}

function hasPendingOfflineSync(): boolean {
  try {
    return window.localStorage.getItem(PENDING_SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

function setPendingOfflineSync(pending: boolean): void {
  try {
    if (pending) {
      window.localStorage.setItem(PENDING_SYNC_KEY, '1');
    } else {
      window.localStorage.removeItem(PENDING_SYNC_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

// isBusinessDataEmpty imported from ../utils/syncEngine

export const BusinessProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<BusinessData>(() => loadBusinessData().data);
  const [storageError, setStorageError] = useState<string | null>(() => loadBusinessData().error);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Auth & Real-Time Sync State (Bearer token held strictly in memory, never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [activeCompanyId, setActiveCompanyId] = useState<string>('rafotech');
  const [activeCompanyName, setActiveCompanyName] = useState<string>('Rafotech');
  const [authMethod, setAuthMethod] = useState<'pin' | 'company'>('pin');
  const activeCompanyIdRef = useRef<string>('rafotech');
  activeCompanyIdRef.current = activeCompanyId;
  const activeCompanyNameRef = useRef<string>('Rafotech');
  activeCompanyNameRef.current = activeCompanyName;
  const [offlineUnlocked, setOfflineUnlocked] = useState<boolean>(false);
  const [localPinReady, setLocalPinReady] = useState<boolean>(() => hasLocalPinVerifier());
  const [authStatus, setAuthStatus] = useState<AuthStatusInfo | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncConnectionState>('connecting');
  const [connectedDevices, setConnectedDevices] = useState<number>(1);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncServerUrl, setSyncServerUrl] = useState<string>(() => getConfiguredSyncServerUrl());
  const isNativeStandalone = isEmbeddedNativeRuntime();
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => {
    const count = getPendingOpsCount();
    return count > 0 ? count : hasPendingOfflineSync() ? 1 : 0;
  });
  const [syncPulseTick, setSyncPulseTick] = useState<number>(0);

  // Live Rwanda Inflation state
  const [rwandaInflation, setRwandaInflation] = useState<RwandaInflationPayload | null>(() =>
    loadCachedInflation()
  );
  const [inflationLoading, setInflationLoading] = useState<boolean>(false);
  const [inflationError, setInflationError] = useState<string | null>(null);
  const [inflationLiveEnabled, setInflationLiveEnabledState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(INFLATION_LIVE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const inflationLiveRef = useRef<boolean>(inflationLiveEnabled);
  inflationLiveRef.current = inflationLiveEnabled;

  const setInflationLiveEnabled = useCallback((enabled: boolean) => {
    setInflationLiveEnabledState(enabled);
    try {
      window.localStorage.setItem(INFLATION_LIVE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  // Atelier Business Manager — Subscription & Admin Console state (adminToken held strictly in memory)
  const [subscription, setSubscription] = useState<CompanySubscriptionView | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState<boolean>(false);
  const [billingModalOpen, setBillingModalOpen] = useState<boolean>(false);
  const [adminAuthStatus, setAdminAuthStatus] = useState<{
    hasAdminPassword: boolean;
    hasAdminEmail?: boolean;
    envAdminActive: boolean;
    envAdminEmailActive?: boolean;
  } | null>(null);
  const [appBranding, setAppBranding] = useState<{
    appVersion: string;
    systemName: string;
    shortName: string;
    logoUrl: string;
    themeColor: string;
    backgroundColor: string;
    updatedAt: string;
  }>({
    appVersion: '',
    systemName: 'Atelier Business Manager',
    shortName: 'Atelier',
    logoUrl: '/atelier-icon-512.png',
    themeColor: '#090909',
    backgroundColor: '#070B0D',
    updatedAt: '',
  });
  const initialAppVersionRef = useRef<string | null>(null);
  const brandingChannelRef = useRef<BroadcastChannel | null>(null);
  const platformChannelRef = useRef<BroadcastChannel | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminOverview, setAdminOverview] = useState<AdminOverviewPayload | null>(null);
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;
  const lastAdminPollAtRef = useRef<number>(0);
  const lastAdminSigRef = useRef<string>('');

  const triggerServiceWorkerUpdateIfNew = useCallback((serverVersion?: string | null) => {
    if (!serverVersion) return;
    if (!initialAppVersionRef.current) {
      initialAppVersionRef.current = serverVersion;
      return;
    }
    if (initialAppVersionRef.current !== serverVersion) {
      initialAppVersionRef.current = serverVersion;
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => {
            if (reg && !reg.installing) {
              return reg.update().catch(() => {});
            }
          })
          .catch(() => {});
      }
    }
  }, []);

  const applyAppBranding = useCallback(
    (
      next: {
        appVersion?: string;
        systemName?: string;
        shortName?: string;
        logoUrl?: string;
        themeColor?: string;
        backgroundColor?: string;
        updatedAt?: string;
      },
      broadcast = false
    ) => {
      const systemName = (next.systemName || '').trim() || 'Atelier Business Manager';
      const shortName =
        (next.shortName || '').trim().slice(0, 12) ||
        systemName.split(/\s+/)[0]?.slice(0, 12) ||
        'Atelier';
      const resolved = {
        appVersion: next.appVersion || initialAppVersionRef.current || '',
        systemName,
        shortName,
        logoUrl: next.logoUrl || '/atelier-icon-512.png',
        themeColor: next.themeColor || '#090909',
        backgroundColor: next.backgroundColor || '#070B0D',
        updatedAt: next.updatedAt || new Date().toISOString(),
      };
      setAppBranding(resolved);
      brandingUpdatedAtRef.current = resolved.updatedAt;
      if (typeof document !== 'undefined') {
        document.title = resolved.systemName;
        const setMeta = (selector: string, content: string) => {
          const el = document.querySelector(selector);
          if (el) el.setAttribute('content', content);
        };
        setMeta('meta[name="apple-mobile-web-app-title"]', resolved.systemName);
        setMeta('meta[property="og:title"]', resolved.systemName);
        setMeta('meta[property="og:site_name"]', resolved.systemName);
        setMeta('meta[name="theme-color"]', resolved.themeColor);
      }
      triggerServiceWorkerUpdateIfNew(next.appVersion);
      if (broadcast) {
        brandingChannelRef.current?.postMessage(resolved);
      }
    },
    [triggerServiceWorkerUpdateIfNew]
  );

  useEffect(() => {
    if (isOfflineStandaloneMode()) return;
    let active = true;
    const fetchBranding = async () => {
      try {
        const res = await apiFetch('/api/app/branding', { cache: 'no-store' });
        if (!res.ok) return;
        const payload = await res.json();
        if (active && payload?.systemName) {
          applyAppBranding(payload, true);
        }
      } catch {
        // offline fallback keeps current branding
      }
    };
    void fetchBranding();

    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('atelier_branding_v1');
      brandingChannelRef.current = ch;
      ch.onmessage = (ev) => {
        if (ev.data && typeof ev.data.systemName === 'string') {
          applyAppBranding(ev.data, false);
        }
      };
    }

    const onWake = () => {
      if (document.visibilityState !== 'hidden' && navigator.onLine) {
        void fetchBranding();
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      brandingChannelRef.current?.close();
      brandingChannelRef.current = null;
    };
  }, [applyAppBranding]);

  const clientIdRef = useRef<string>(
    `cli-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`
  );
  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authToken;
  setExportAuthToken(authToken);

  const latestDataRef = useRef<BusinessData>(data);
  latestDataRef.current = data;
  const localMutationSeqRef = useRef<number>(0);
  const pushChainRef = useRef<Promise<void>>(Promise.resolve());
  const lastServerHashRef = useRef<string | null>(null);
  const lastTombstonesRef = useRef<DeletedTombstones>({});
  const lastPongAtRef = useRef<number>(Date.now());
  const sessionPinRef = useRef<string | null>(null);
  const reconnectingSessionRef = useRef<boolean>(false);
  const brandingUpdatedAtRef = useRef<string>('');

  const showToast = useCallback((text: string, tone: 'gold' | 'neutral' = 'gold') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToast({ id, text, tone });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Synchronize light/dark theme class on <html>, PWA theme-color, and localStorage mirror
  const themeMode: 'light' | 'dark' =
    data.settings.themeMode === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    const isDark = themeMode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#090909' : '#090909');
    }
  }, [themeMode]);

  const refreshAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    if (isOfflineStandaloneMode()) {
      setAuthStatus({
        hasPin: hasStandaloneDefaultPin(),
        envPinActive: false,
        syncProvider: 'server-ws',
      });
      setLocalPinReady(hasStandaloneDefaultPin());
      setAuthLoading(false);
      return;
    }
    try {
      const res = await apiFetch('/api/auth/status', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Could not verify security lock status.');
      }
      const status = (await res.json()) as AuthStatusInfo;
      setAuthStatus(status);
    } catch (err) {
      setAuthStatus(null);
      setAuthError(
        err instanceof Error ? err.message : 'Unable to reach security verification service.'
      );
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const pushStateToServer = useCallback(
    async (
      nextData: BusinessData,
      token: string,
      seqAtPush: number,
      mode: 'merge' | 'replace' = 'merge'
    ): Promise<boolean> => {
      try {
        const pendingOps = loadPendingOps();
        const shouldReplace =
          mode === 'replace' || pendingOps.some((op) => op.kind === 'replace-all');

        const res = await apiFetch(shouldReplace ? '/api/business/state' : '/api/business/merge', {
          method: shouldReplace ? 'PUT' : 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(
            shouldReplace
              ? {
                  data: nextData,
                  clientId: clientIdRef.current,
                }
              : {
                  data: nextData,
                  ops: pendingOps,
                  clientId: clientIdRef.current,
                }
          ),
        });
        if (res.status === 401) {
          setAuthToken(null);
          setPendingOfflineSync(true);
          setAuthError('Session expired. Please re-enter your PIN.');
          return false;
        }
        if (res.ok) {
          const body = (await res.json()) as {
            data?: BusinessData;
            updatedAt?: string;
            stateHash?: string;
            tombstones?: DeletedTombstones;
            syncProvider?: 'supabase' | 'server-ws';
          };
          if (body.tombstones) {
            lastTombstonesRef.current = body.tombstones;
          }
          if (body.stateHash) {
            lastServerHashRef.current = body.stateHash;
          }
          setLastSyncedAt(body.updatedAt || new Date().toISOString());
          setSyncPulseTick((t) => t + 1);
          if (localMutationSeqRef.current === seqAtPush) {
            setPendingOfflineSync(false);
            clearPendingOps();
            setPendingSyncCount(0);
            if (body.data) {
              const cid = activeCompanyIdRef.current;
              const merged = normalizeBrandName(body.data, cid);
              latestDataRef.current = merged;
              saveBusinessData(merged, cid);
              setData(merged);
              bcRef.current?.postMessage({
                sourceClientId: clientIdRef.current,
                companyId: cid,
                data: merged,
              });
            }
          }
          return true;
        }
        const errBody = await res.json().catch(() => null);
        const errMsg =
          errBody && typeof errBody.error === 'string' && errBody.error
            ? errBody.error
            : 'Could not save changes to database. Retrying automatically.';
        setPendingOfflineSync(true);
        setPendingSyncCount((prev) => Math.max(prev, getPendingOpsCount() || 1));
        showToast(errMsg, 'neutral');
        return false;
      } catch {
        setPendingOfflineSync(true);
        setPendingSyncCount((prev) => Math.max(prev, getPendingOpsCount() || 1));
        setSyncState('offline');
        return false;
      }
    },
    [showToast]
  );

  const enqueuePush = useCallback(
    (token: string, mode: 'merge' | 'replace' = 'merge'): Promise<void> => {
      pushChainRef.current = pushChainRef.current.then(async () => {
        const activeToken = authTokenRef.current || token;
        if (!activeToken) return;
        const seqAtPush = localMutationSeqRef.current;
        const snapshot = latestDataRef.current;
        await pushStateToServer(snapshot, activeToken, seqAtPush, mode);
      });
      return pushChainRef.current;
    },
    [pushStateToServer]
  );

  const applyServerSnapshot = useCallback(
    async (
      serverPayloadData: BusinessData,
      token: string,
      opts: {
        updatedAt?: string;
        stateHash?: string;
        tombstones?: DeletedTombstones;
        seqAtStart: number;
      }
    ) => {
      // Never overwrite newer local edits made while a sync request was in flight
      if (localMutationSeqRef.current !== opts.seqAtStart) {
        return;
      }

      const cid = activeCompanyIdRef.current;
      const incoming = normalizeBrandName(serverPayloadData, cid);
      const localSnapshot = normalizeBrandName(latestDataRef.current, cid);
      const pendingOps = loadPendingOps();
      const tombstones = opts.tombstones || lastTombstonesRef.current;
      if (opts.tombstones) {
        lastTombstonesRef.current = opts.tombstones;
      }
      const hasPending = pendingOps.length > 0 || hasPendingOfflineSync();
      const hasReplaceAll = pendingOps.some((op) => op.kind === 'replace-all');
      const localHasExtraRecords =
        !hasReplaceAll && hasLocalAdditionsAbsentFromServer(incoming, localSnapshot, tombstones);

      if (hasReplaceAll) {
        await enqueuePush(token, 'replace');
      } else if (isBusinessDataEmpty(incoming) && !isBusinessDataEmpty(localSnapshot)) {
        // Server is empty (e.g. fresh start) while this device holds real records — push them up!
        await enqueuePush(token, 'merge');
        latestDataRef.current = localSnapshot;
        saveBusinessData(localSnapshot, cid);
        setData(localSnapshot);
        bcRef.current?.postMessage({
          sourceClientId: clientIdRef.current,
          companyId: cid,
          data: localSnapshot,
        });
      } else if (hasPending || localHasExtraRecords) {
        const reconciled = reconcileBusinessData(incoming, localSnapshot, pendingOps, tombstones);
        latestDataRef.current = reconciled;
        saveBusinessData(reconciled, cid);
        setData(reconciled);
        bcRef.current?.postMessage({
          sourceClientId: clientIdRef.current,
          companyId: cid,
          data: reconciled,
        });
        await enqueuePush(token, 'merge');
      } else {
        if (opts.stateHash) {
          lastServerHashRef.current = opts.stateHash;
        }
        latestDataRef.current = incoming;
        saveBusinessData(incoming, cid);
        setData(incoming);
        bcRef.current?.postMessage({
          sourceClientId: clientIdRef.current,
          companyId: cid,
          data: incoming,
        });
      }
      setLastSyncedAt(opts.updatedAt || new Date().toISOString());
      setSyncPulseTick((t) => t + 1);
    },
    [enqueuePush]
  );

  const hydrateAndConnect = useCallback(
    async (token: string) => {
      const seqAtStart = localMutationSeqRef.current;
      try {
        const res = await apiFetch('/api/business/state', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setAuthToken(null);
          return;
        }
        if (res.ok) {
          const payload = (await res.json()) as {
            data: BusinessData;
            updatedAt?: string;
            stateHash?: string;
            tombstones?: DeletedTombstones;
            syncProvider?: 'supabase' | 'server-ws';
          };

          await applyServerSnapshot(payload.data, token, {
            updatedAt: payload.updatedAt,
            stateHash: payload.stateHash,
            tombstones: payload.tombstones,
            seqAtStart,
          });
        }
      } catch {
        setSyncState('offline');
      }
    },
    [applyServerSnapshot]
  );

  const refreshRwandaInflation = useCallback(async (force = false) => {
    if (isOfflineStandaloneMode()) return;
    const token = authTokenRef.current;
    if (!token) return;
    setInflationLoading(true);
    setInflationError(null);
    try {
      const res = await apiFetch(`/api/rwanda/inflation${force ? '?refresh=1' : ''}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error('Could not sync Rwanda inflation feed.');
      }
      const payload = (await res.json()) as RwandaInflationPayload;
      saveCachedInflation(payload);
      setRwandaInflation(payload);
    } catch (err) {
      setInflationError(
        err instanceof Error ? err.message : 'Unable to reach Rwanda inflation feed.'
      );
    } finally {
      setInflationLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authToken) return;
    void refreshRwandaInflation(false);
  }, [authToken, refreshRwandaInflation]);

  useEffect(() => {
    if (!authToken || !inflationLiveEnabled) return;
    const timer = setInterval(() => {
      if (navigator.onLine && document.visibilityState !== 'hidden') {
        void refreshRwandaInflation(true);
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [authToken, inflationLiveEnabled, refreshRwandaInflation]);

  const refreshSubscription = useCallback(async () => {
    if (isOfflineStandaloneMode()) {
      setSubscription(getStandaloneSubscriptionView(activeCompanyIdRef.current));
      return;
    }
    const token = authTokenRef.current;
    if (!token) return;
    setSubscriptionLoading(true);
    try {
      const res = await apiFetch('/api/platform/subscription', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const sub = (await res.json()) as CompanySubscriptionView;
        setSubscription(sub);
      }
    } catch {
      // offline fallback keeps last known state
    } finally {
      setSubscriptionLoading(false);
    }
  }, []);

  const selectSubscriptionPlan = useCallback(async (monthsCovered: 1 | 6 | 12) => {
    if (isOfflineStandaloneMode()) {
      setSubscription(selectStandalonePlan(activeCompanyIdRef.current, monthsCovered));
      return;
    }
    const token = authTokenRef.current;
    if (!token) return;
    try {
      const res = await apiFetch('/api/platform/plan/select', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ monthsCovered }),
      });
      if (!res.ok) return;
      const body = (await res.json()) as { subscription?: CompanySubscriptionView };
      if (body.subscription) {
        setSubscription(body.subscription);
      }
      platformChannelRef.current?.postMessage({ type: 'PLATFORM_CHANGED', at: Date.now() });
    } catch {
      // ignore offline toggle; plan will sync on payment submit
    }
  }, []);

  const cancelSubscription = useCallback(
    async (reason?: string): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        setSubscription(cancelStandaloneSubscription(activeCompanyIdRef.current, reason));
        showToast('Subscription cancelled on this device');
        return { ok: true };
      }
      const token = authTokenRef.current;
      if (!token) {
        return { ok: false, error: 'Unlock workspace while online to cancel your subscription.' };
      }
      try {
        const res = await apiFetch('/api/platform/subscription/cancel', {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: reason?.trim() || '' }),
        });
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          subscription?: CompanySubscriptionView;
        };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not cancel subscription.' };
        }
        if (body.subscription) {
          setSubscription(body.subscription);
        }
        platformChannelRef.current?.postMessage({ type: 'PLATFORM_CHANGED', at: Date.now() });
        showToast('Subscription cancelled — synced to Admin Console');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while cancelling subscription.' };
      }
    },
    [showToast]
  );

  const submitSubscriptionPayment = useCallback(
    async (input: {
      referenceCode?: string;
      payerPhone: string;
      monthsCovered: number;
      method: BillingPaymentMethod;
      notes?: string;
    }): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        setSubscription(submitStandalonePayment(activeCompanyIdRef.current, input));
        showToast('Payment reference saved on this device');
        return { ok: true };
      }
      const token = authTokenRef.current;
      if (!token) {
        return { ok: false, error: 'Unlock workspace while online to submit payment proof.' };
      }
      try {
        const res = await apiFetch('/api/platform/payments/submit', {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(input),
        });
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          subscription?: CompanySubscriptionView;
        };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not submit payment confirmation.' };
        }
        if (body.subscription) {
          setSubscription(body.subscription);
        }
        platformChannelRef.current?.postMessage({ type: 'PLATFORM_CHANGED', at: Date.now() });
        showToast('Payment confirmation submitted — awaiting admin verification');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while submitting payment.' };
      }
    },
    [showToast]
  );

  const refreshAdminAuthStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await apiFetch('/api/admin/auth/status', {
        cache: 'no-store',
        headers,
      });
      if (res.ok) {
        const status = (await res.json()) as {
          hasAdminPassword: boolean;
          hasAdminEmail?: boolean;
          envAdminActive: boolean;
          envAdminEmailActive?: boolean;
        };
        setAdminAuthStatus(status);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshAdminOverview = useCallback(async () => {
    const aToken = adminTokenRef.current;
    if (!aToken) return;
    setAdminLoading(true);
    try {
      const headers: Record<string, string> = {
        'x-admin-token': aToken,
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await apiFetch('/api/admin/overview', {
        cache: 'no-store',
        headers,
      });
      if (res.status === 403) {
        setAdminToken(null);
        setAdminOverview(null);
        return;
      }
      if (res.ok) {
        const payload = (await res.json()) as AdminOverviewPayload;
        setAdminOverview(payload);
        lastAdminPollAtRef.current = Date.now();
      }
    } catch {
      // ignore
    } finally {
      setAdminLoading(false);
    }
  }, []);

  const refreshAdminOverviewSilent = useCallback(async () => {
    const aToken = adminTokenRef.current;
    if (!aToken) return;
    try {
      const headers: Record<string, string> = {
        'x-admin-token': aToken,
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await apiFetch('/api/admin/overview', {
        cache: 'no-store',
        headers,
      });
      if (res.status === 403) {
        setAdminToken(null);
        setAdminOverview(null);
        return;
      }
      if (res.ok) {
        const payload = (await res.json()) as AdminOverviewPayload;
        const sig = `${payload.state.config.updatedAt}|${payload.state.companies
          .map((c) => `${c.id}:${c.name}:${c.status}:${c.planName}:${c.monthlyFeeRwf}:${c.updatedAt}:${c.notes || ''}`)
          .join(';')}|${payload.state.payments
          .map((p) => `${p.id}:${p.status}:${p.amountRwf}:${p.monthsCovered}:${p.verifiedAt || p.submittedAt}`)
          .join(';')}`;
        if (sig !== lastAdminSigRef.current) {
          lastAdminSigRef.current = sig;
          setAdminOverview(payload);
        }
        lastAdminPollAtRef.current = Date.now();
      }
    } catch {
      // ignore transient network failure
    }
  }, []);

  const adminSetupPassword = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await apiFetch('/api/admin/auth/setup', {
          method: 'POST',
          cache: 'no-store',
          headers,
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        });
        const body = (await res.json()) as { adminToken?: string; error?: string };
        if (!res.ok || !body.adminToken) {
          return { ok: false, error: body.error || 'Could not configure admin console.' };
        }
        setAdminToken(body.adminToken);
        adminTokenRef.current = body.adminToken;
        setAdminAuthStatus({
          hasAdminPassword: true,
          hasAdminEmail: true,
          envAdminActive: false,
          envAdminEmailActive: false,
        });
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'ADMIN_AUTH', token: body.adminToken }));
        }
        await refreshAdminOverview();
        showToast('Admin Console unlocked');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while setting up admin console.' };
      }
    },
    [refreshAdminOverview, showToast]
  );

  const adminLogin = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await apiFetch('/api/admin/auth/login', {
          method: 'POST',
          cache: 'no-store',
          headers,
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        });
        const body = (await res.json()) as { adminToken?: string; error?: string };
        if (!res.ok || !body.adminToken) {
          return { ok: false, error: body.error || 'Invalid admin email or password.' };
        }
        setAdminToken(body.adminToken);
        adminTokenRef.current = body.adminToken;
        setAdminAuthStatus((prev) =>
          prev ? { ...prev, hasAdminEmail: true } : prev
        );
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'ADMIN_AUTH', token: body.adminToken }));
        }
        await refreshAdminOverview();
        showToast('Signed in to Admin Console');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while signing in.' };
      }
    },
    [refreshAdminOverview, showToast]
  );

  const adminUpdateEmail = useCallback(
    async (email: string): Promise<ActionResult> => {
      const aToken = adminTokenRef.current;
      if (!aToken) return { ok: false, error: 'Sign in to Admin Console first.' };
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-admin-token': aToken,
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await apiFetch('/api/admin/auth/email', {
          method: 'POST',
          cache: 'no-store',
          headers,
          body: JSON.stringify({ email: email.trim().toLowerCase() }),
        });
        const body = (await res.json()) as {
          error?: string;
          overview?: AdminOverviewPayload;
        };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not update admin email.' };
        }
        if (body.overview) {
          setAdminOverview(body.overview);
        }
        showToast('Admin access email updated');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while updating admin email.' };
      }
    },
    [showToast]
  );

  const adminLogout = useCallback(() => {
    setAdminToken(null);
    adminTokenRef.current = null;
    setAdminOverview(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'ADMIN_LOGOUT' }));
    }
  }, []);

  const callAdminApi = useCallback(
    async (
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      payload?: unknown,
      successMsg?: string
    ): Promise<ActionResult> => {
      const aToken = adminTokenRef.current;
      if (!aToken) {
        return { ok: false, error: 'Sign in to Admin Console first.' };
      }
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-admin-token': aToken,
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await apiFetch(url, {
          method,
          cache: 'no-store',
          headers,
          body: payload !== undefined ? JSON.stringify(payload) : undefined,
        });
        const body = (await res.json()) as {
          error?: string;
          overview?: AdminOverviewPayload;
        };
        if (res.status === 403) {
          setAdminToken(null);
          setAdminOverview(null);
          return { ok: false, error: body.error || 'Admin session expired.' };
        }
        if (!res.ok) {
          return { ok: false, error: body.error || 'Operation failed.' };
        }
        if (body.overview) {
          setAdminOverview(body.overview);
          lastAdminPollAtRef.current = Date.now();
        }
        platformChannelRef.current?.postMessage({ type: 'PLATFORM_CHANGED', at: Date.now() });
        if (successMsg) showToast(successMsg);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error.' };
      }
    },
    [showToast]
  );

  const adminCreateCompany = useCallback(
    (input: {
      name: string;
      ownerEmail?: string;
      phone?: string;
      pin?: string;
      password?: string;
      trialDays?: number;
      monthlyFeeRwf?: number;
      status?: SubscriptionStatus;
      createdAt?: string;
      notes?: string;
    }) => callAdminApi('/api/admin/companies', 'POST', input, `Added company "${input.name}"`),
    [callAdminApi]
  );

  const adminUpdateCompany = useCallback(
    (
      companyId: string,
      payload: {
        action?: 'expire' | 'extend_30d' | 'activate_30d' | 'cancel' | 'suspend' | 'restore';
        name?: string;
        ownerEmail?: string;
        loginEmail?: string;
        phone?: string;
        password?: string;
        monthlyFeeRwf?: number;
        status?: SubscriptionStatus;
        currentPeriodEndsAt?: string;
      }
    ) => {
      const label =
        payload.action === 'expire'
          ? 'Subscription marked expired — payment pop-up triggered live'
          : payload.action === 'cancel'
          ? 'Subscription cancelled — moved to Cancelled tab'
          : payload.action === 'extend_30d'
          ? 'Extended access by 30 days'
          : payload.action === 'activate_30d'
          ? 'Activated paid subscription (+30 days)'
          : payload.action === 'suspend'
          ? 'Company account suspended'
          : payload.action === 'restore'
          ? 'Company account restored'
          : 'Company updated';
      return callAdminApi(`/api/admin/companies/${encodeURIComponent(companyId)}`, 'PATCH', payload, label);
    },
    [callAdminApi]
  );

  const adminDeleteCompany = useCallback(
    (companyId: string) =>
      callAdminApi(`/api/admin/companies/${encodeURIComponent(companyId)}`, 'DELETE', undefined, 'Company removed'),
    [callAdminApi]
  );

  const [adminDevicesOverview, setAdminDevicesOverview] = useState<DevicesOverviewPayload | null>(null);
  const [adminDevicesLoading, setAdminDevicesLoading] = useState(false);

  const refreshAdminDevices = useCallback(async () => {
    const token = adminTokenRef.current;
    if (!token) return;
    setAdminDevicesLoading(true);
    try {
      const res = await apiFetch('/api/admin/devices', {
        cache: 'no-store',
        headers: { 'x-admin-token': token },
      });
      if (res.ok) {
        const body = (await res.json()) as DevicesOverviewPayload;
        setAdminDevicesOverview(body);
      }
    } catch {
      // ignore transient network error
    } finally {
      setAdminDevicesLoading(false);
    }
  }, []);

  const adminSetDeviceStatus = useCallback(
    async (deviceId: string, status: DeviceStatus): Promise<ActionResult> => {
      const token = adminTokenRef.current;
      if (!token) return { ok: false, error: 'Admin session expired.' };
      try {
        const res = await apiFetch(`/api/admin/devices/${encodeURIComponent(deviceId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-token': token,
          },
          body: JSON.stringify({ status }),
        });
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          overview?: DevicesOverviewPayload;
        };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not update device.' };
        }
        if (body.overview) {
          setAdminDevicesOverview(body.overview);
          setAdminOverview((prev) =>
            prev ? { ...prev, deviceSummary: body.overview!.summary } : prev
          );
        }
        showToast(status === 'disabled' ? 'Device turned off in real time' : 'Device turned back on');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating device.' };
      }
    },
    [showToast]
  );

  const adminDeleteDevice = useCallback(
    async (deviceId: string): Promise<ActionResult> => {
      const token = adminTokenRef.current;
      if (!token) return { ok: false, error: 'Admin session expired.' };
      try {
        const res = await apiFetch(`/api/admin/devices/${encodeURIComponent(deviceId)}`, {
          method: 'DELETE',
          headers: { 'x-admin-token': token },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          error?: string;
          overview?: DevicesOverviewPayload;
        };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not delete device.' };
        }
        if (body.overview) {
          setAdminDevicesOverview(body.overview);
          setAdminOverview((prev) =>
            prev ? { ...prev, deviceSummary: body.overview!.summary } : prev
          );
        }
        showToast('Device removed & revoked in real time');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error deleting device.' };
      }
    },
    [showToast]
  );

  const adminRecordPayment = useCallback(
    (input: {
      companyId: string;
      amountRwf: number;
      monthsCovered: number;
      method: BillingPaymentMethod;
      referenceCode?: string;
      payerPhone?: string;
      paidAt?: string;
      notes?: string;
    }) => callAdminApi('/api/admin/payments', 'POST', input, 'Verified payment recorded & subscription extended'),
    [callAdminApi]
  );

  const adminReviewPayment = useCallback(
    (paymentId: string, decision: 'verified' | 'rejected') =>
      callAdminApi(
        `/api/admin/payments/${encodeURIComponent(paymentId)}/review`,
        'POST',
        { decision },
        decision === 'verified'
          ? 'Payment verified — subscription activated in real time'
          : 'Payment marked rejected'
      ),
    [callAdminApi]
  );

  const adminUpdatePayment = useCallback(
    (
      paymentId: string,
      payload: {
        amountRwf?: number;
        monthsCovered?: number;
        method?: BillingPaymentMethod;
        referenceCode?: string;
        payerPhone?: string;
        status?: 'pending' | 'verified' | 'rejected';
        submittedAt?: string;
        notes?: string;
      }
    ) =>
      callAdminApi(
        `/api/admin/payments/${encodeURIComponent(paymentId)}`,
        'PATCH',
        payload,
        'Payment updated in real time'
      ),
    [callAdminApi]
  );

  const adminDeletePayment = useCallback(
    (paymentId: string) =>
      callAdminApi(
        `/api/admin/payments/${encodeURIComponent(paymentId)}`,
        'DELETE',
        undefined,
        'Payment record deleted'
      ),
    [callAdminApi]
  );

  const adminUpdateConfig = useCallback(
    (updates: Partial<PlatformConfig>) =>
      callAdminApi('/api/admin/config', 'PATCH', updates, 'Billing settings updated across all devices'),
    [callAdminApi]
  );

  const [adminDbStatus, setAdminDbStatus] = useState<SupabaseDbStatus | null>(null);
  const [adminDbLoading, setAdminDbLoading] = useState<boolean>(false);

  const refreshAdminDbStatus = useCallback(async (runWriteProbe = false) => {
    const aToken = adminTokenRef.current;
    if (!aToken) return;
    setAdminDbLoading(true);
    try {
      const headers: Record<string, string> = { 'x-admin-token': aToken };
      if (authTokenRef.current) headers.Authorization = `Bearer ${authTokenRef.current}`;
      const res = await apiFetch(`/api/admin/db-status${runWriteProbe ? '?probe=1' : ''}`, {
        cache: 'no-store',
        headers,
      });
      if (res.ok) {
        const payload = (await res.json()) as SupabaseDbStatus;
        setAdminDbStatus(payload);
      }
    } catch {
      // ignore transient network failure
    } finally {
      setAdminDbLoading(false);
    }
  }, []);

  const adminSyncDatabaseNow = useCallback(async (): Promise<ActionResult> => {
    const aToken = adminTokenRef.current;
    if (!aToken) return { ok: false, error: 'Admin access required.' };
    setAdminDbLoading(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-admin-token': aToken,
      };
      if (authTokenRef.current) headers.Authorization = `Bearer ${authTokenRef.current}`;
      const res = await apiFetch('/api/admin/db-sync', {
        method: 'POST',
        cache: 'no-store',
        headers,
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        diagnostics?: SupabaseDbStatus;
      };
      if (!res.ok) {
        return { ok: false, error: body.error || 'Could not sync data to Supabase.' };
      }
      if (body.diagnostics) {
        setAdminDbStatus(body.diagnostics);
      }
      showToast('All data synced to Supabase & verified');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while syncing to Supabase.' };
    } finally {
      setAdminDbLoading(false);
    }
  }, [showToast]);

  const adminFetchMigrationSql = useCallback(async (): Promise<string | null> => {
    const aToken = adminTokenRef.current;
    if (!aToken) return null;
    try {
      const headers: Record<string, string> = { 'x-admin-token': aToken };
      if (authTokenRef.current) headers.Authorization = `Bearer ${authTokenRef.current}`;
      const res = await apiFetch('/api/admin/db-migration-sql', {
        cache: 'no-store',
        headers,
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { sql?: string };
      return typeof body.sql === 'string' ? body.sql : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!authToken) return;
    void refreshSubscription();
    void refreshAdminAuthStatus();
  }, [authToken, refreshSubscription, refreshAdminAuthStatus]);

  useEffect(() => {
    if (billingModalOpen && authTokenRef.current) {
      void refreshSubscription();
    }
  }, [billingModalOpen, refreshSubscription]);

  // Same-browser instant sync between company tabs and standalone /admin Console tab
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('atelier_platform_sync_v1');
    platformChannelRef.current = ch;
    ch.onmessage = (event) => {
      const msg = event.data as { type?: string } | null;
      if (msg?.type === 'PLATFORM_CHANGED') {
        if (adminTokenRef.current) {
          void refreshAdminOverviewSilent();
        }
        if (authTokenRef.current) {
          void refreshSubscription();
        }
      }
    };
    return () => {
      ch.close();
      platformChannelRef.current = null;
    };
  }, [refreshAdminOverviewSilent, refreshSubscription]);

  // Dedicated real-time SSE stream + ultra-fast 2.5s in-memory version check for Admin Console
  // Guarantees near-instant updates across devices even through proxies that drop or buffer WebSockets
  useEffect(() => {
    if (!adminToken) {
      lastAdminSigRef.current = '';
      return;
    }

    let stopped = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let activeAbort: AbortController | null = null;
    let lastServerSig = '';

    const applyOverview = (payload: AdminOverviewPayload, serverSig?: string) => {
      const sig =
        serverSig ||
        `${payload.state.config.updatedAt}|${payload.state.companies
          .map((c) => `${c.id}:${c.name}:${c.status}:${c.planName}:${c.monthlyFeeRwf}:${c.updatedAt}:${c.notes || ''}`)
          .join(';')}|${payload.state.payments
          .map((p) => `${p.id}:${p.status}:${p.amountRwf}:${p.monthsCovered}:${p.verifiedAt || p.submittedAt}`)
          .join(';')}`;
      if (serverSig) lastServerSig = serverSig;
      if (sig !== lastAdminSigRef.current) {
        lastAdminSigRef.current = sig;
        setAdminOverview(payload);
      }
      lastAdminPollAtRef.current = Date.now();
    };

    const connectAdminStream = async () => {
      if (stopped || !adminTokenRef.current) return;
      const controller = new AbortController();
      activeAbort = controller;
      try {
        const res = await apiFetch('/api/admin/stream', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Accept: 'text/event-stream',
            'x-admin-token': adminTokenRef.current,
          },
          signal: controller.signal,
        });
        if (res.status === 403) {
          setAdminToken(null);
          setAdminOverview(null);
          return;
        }
        if (!res.ok || !res.body) {
          throw new Error('SSE unavailable');
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx >= 0) {
            const rawEvent = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            sepIdx = buffer.indexOf('\n\n');
            const dataLine = rawEvent
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const parsed = JSON.parse(dataLine.slice(6)) as {
                type?: string;
                sig?: string;
                overview?: AdminOverviewPayload;
                devicesPayload?: DevicesOverviewPayload;
              };
              if (parsed.type === 'ADMIN_PLATFORM_UPDATED' && parsed.overview) {
                applyOverview(parsed.overview, parsed.sig);
              } else if (parsed.type === 'ADMIN_DEVICES_UPDATED' && parsed.devicesPayload) {
                setAdminDevicesOverview(parsed.devicesPayload);
                setAdminOverview((prev) =>
                  prev ? { ...prev, deviceSummary: parsed.devicesPayload!.summary } : prev
                );
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch {
        // stream dropped or aborted — retry quietly below
      } finally {
        if (!stopped && adminTokenRef.current) {
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => {
            void connectAdminStream();
          }, 2_000);
        }
      }
    };

    void connectAdminStream();

    // Lightweight 2.5s server-memory version check (zero DB load) catches any missed frame instantly
    const versionTimer = setInterval(async () => {
      if (stopped || !navigator.onLine || !adminTokenRef.current) return;
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await apiFetch('/api/admin/version', {
          cache: 'no-store',
          headers: { 'x-admin-token': adminTokenRef.current },
        });
        if (res.status === 403) {
          setAdminToken(null);
          setAdminOverview(null);
          return;
        }
        if (!res.ok) return;
        const info = (await res.json()) as { sig?: string };
        if (info.sig && info.sig !== lastServerSig) {
          lastServerSig = info.sig;
          void refreshAdminOverviewSilent();
        }
      } catch {
        // ignore transient poll error
      }
    }, 2_500);

    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(versionTimer);
      if (activeAbort) activeAbort.abort();
    };
  }, [adminToken, refreshAdminOverviewSilent]);

  // Instant same-device sync between installed PWA windows & tabs via BroadcastChannel + storage events
  useEffect(() => {
    const applyPeerUpdate = (incoming: BusinessData) => {
      const cid = activeCompanyIdRef.current;
      const normalized = normalizeBrandName(incoming, cid);
      latestDataRef.current = normalized;
      saveBusinessData(normalized, cid);
      setData(normalized);
      const count = getPendingOpsCount();
      setPendingSyncCount(count > 0 ? count : hasPendingOfflineSync() ? 1 : 0);
      setSyncPulseTick((t) => t + 1);
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bcRef.current = channel;
      channel.onmessage = (event) => {
        const msg = event.data as {
          sourceClientId?: string;
          companyId?: string;
          data?: BusinessData;
        } | null;
        if (
          msg &&
          msg.data &&
          msg.sourceClientId !== clientIdRef.current &&
          (!msg.companyId || msg.companyId === activeCompanyIdRef.current)
        ) {
          applyPeerUpdate(msg.data);
        }
      };
    }

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || !event.key.startsWith('dbm_')) return;
      const cid = activeCompanyIdRef.current;
      const expectedPrefix = cid === 'rafotech' ? 'dbm_' : `dbm_c_${cid}_`;
      if (cid === 'rafotech' && event.key.startsWith('dbm_c_')) return;
      if (cid !== 'rafotech' && !event.key.startsWith(expectedPrefix)) return;
      const loaded = loadBusinessData(cid);
      if (!loaded.error) {
        latestDataRef.current = loaded.data;
        setData(loaded.data);
        const count = getPendingOpsCount();
        setPendingSyncCount(count > 0 ? count : hasPendingOfflineSync() ? 1 : 0);
        setSyncPulseTick((t) => t + 1);
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channel) {
        channel.close();
      }
      bcRef.current = null;
    };
  }, []);

  // Automatically upgrade an offline-unlocked installed PWA to live database sync once connectivity returns
  const attemptOfflineReconnect = useCallback(async (): Promise<boolean> => {
    if (isOfflineStandaloneMode()) return false;
    if (!offlineUnlocked || authTokenRef.current || !navigator.onLine) {
      return Boolean(authTokenRef.current);
    }
    const rememberedPin = sessionPinRef.current;
    if (!rememberedPin || reconnectingSessionRef.current) {
      return false;
    }

    reconnectingSessionRef.current = true;
    try {
      const statusRes = await apiFetch('/api/auth/status', { cache: 'no-store' });
      if (!statusRes.ok) return false;
      const status = (await statusRes.json()) as AuthStatusInfo;
      setAuthStatus(status);

      const endpoint = status.hasPin ? '/api/auth/verify-pin' : '/api/auth/setup-pin';
      const authRes = await apiFetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: rememberedPin }),
      });
      const authBody = (await authRes.json()) as {
        token?: string;
        syncProvider?: 'supabase' | 'server-ws';
      };

      if (!authRes.ok || !authBody.token) {
        if (authRes.status === 401) {
          showToast('PIN changed on another device — lock and unlock with your new PIN', 'neutral');
        }
        return false;
      }

      setOfflineUnlocked(false);
      setAuthToken(authBody.token);
      setAuthError(null);
      await hydrateAndConnect(authBody.token);
      showToast('Back online — data & settings synced across devices');
      return true;
    } catch {
      return false;
    } finally {
      reconnectingSessionRef.current = false;
    }
  }, [hydrateAndConnect, offlineUnlocked, showToast]);

  useEffect(() => {
    if (!offlineUnlocked || isOfflineStandaloneMode()) return;
    const onReconnectCheck = () => {
      if (!navigator.onLine) return;
      if (sessionPinRef.current) {
        void attemptOfflineReconnect();
      } else {
        void refreshAuthStatus();
        showToast('Back online — tap Lock and unlock to resume real-time cloud sync', 'neutral');
      }
    };
    window.addEventListener('online', onReconnectCheck);
    window.addEventListener('focus', onReconnectCheck);
    return () => {
      window.removeEventListener('online', onReconnectCheck);
      window.removeEventListener('focus', onReconnectCheck);
    };
  }, [attemptOfflineReconnect, offlineUnlocked, refreshAuthStatus, showToast]);

  // Establish live WebSocket, heartbeat, foreground catch-up, and optional browser Supabase Realtime subscription
  useEffect(() => {
    if (!authToken && !adminToken) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (cancelled || (!authTokenRef.current && !adminTokenRef.current)) return;
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      setSyncState('connecting');
      const ws = new WebSocket(resolveWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        lastPongAtRef.current = Date.now();
        const deviceId = getOrCreateDeviceId();
        if (authTokenRef.current) {
          ws.send(
            JSON.stringify({
              type: 'AUTH',
              token: authTokenRef.current,
              clientId: clientIdRef.current,
              deviceId,
            })
          );
        } else if (adminTokenRef.current) {
          ws.send(
            JSON.stringify({
              type: 'ADMIN_AUTH',
              token: adminTokenRef.current,
              deviceId,
            })
          );
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            sourceClientId?: string;
            updatedAt?: string;
            stateHash?: string;
            tombstones?: DeletedTombstones;
            connectedDevices?: number;
            data?: BusinessData;
            inflation?: RwandaInflationPayload;
            subscription?: CompanySubscriptionView;
            overview?: AdminOverviewPayload;
            devicesPayload?: DevicesOverviewPayload;
            action?: 'active' | 'disabled' | 'deleted';
            sig?: string;
            platformSeq?: number;
            platformSig?: string;
            appVersion?: string;
            brandingUpdatedAt?: string;
            branding?: {
              appVersion?: string;
              systemName?: string;
              shortName?: string;
              logoUrl?: string;
              themeColor?: string;
              backgroundColor?: string;
              updatedAt?: string;
            };
          };

          if (msg.type === 'DEVICE_CONTROL' && msg.action) {
            dispatchDeviceControl({ action: msg.action });
            return;
          }
          if (msg.type === 'ADMIN_DEVICES_UPDATED' && msg.devicesPayload) {
            setAdminDevicesOverview(msg.devicesPayload);
            setAdminOverview((prev) =>
              prev ? { ...prev, deviceSummary: msg.devicesPayload!.summary } : prev
            );
            return;
          }
          if (msg.type === 'AUTH_OK') {
            lastPongAtRef.current = Date.now();
            setSyncState('live');
            if (msg.appVersion) {
              triggerServiceWorkerUpdateIfNew(msg.appVersion);
            }
            if (msg.tombstones) {
              lastTombstonesRef.current = msg.tombstones;
            }
            if (msg.stateHash) {
              lastServerHashRef.current = msg.stateHash;
            }
            if (adminTokenRef.current) {
              ws.send(
                JSON.stringify({
                  type: 'ADMIN_AUTH',
                  token: adminTokenRef.current,
                  deviceId: getOrCreateDeviceId(),
                })
              );
            }
            if (
              authTokenRef.current &&
              (hasPendingOfflineSync() || loadPendingOps().length > 0)
            ) {
              void enqueuePush(authTokenRef.current, 'merge');
            }
          } else if (msg.type === 'PLATFORM_SUBSCRIPTION_UPDATED' && msg.subscription) {
            setSubscription(msg.subscription);
            if (msg.subscription.config?.systemName) {
              applyAppBranding({ systemName: msg.subscription.config.systemName }, true);
            }
          } else if (msg.type === 'APP_BRANDING_UPDATED' && msg.branding) {
            applyAppBranding(msg.branding, true);
          } else if (msg.type === 'ADMIN_PLATFORM_UPDATED' && msg.overview) {
            const payload = msg.overview;
            const sig =
              msg.sig ||
              `${payload.state.config.updatedAt}|${payload.state.companies
                .map((c) => `${c.id}:${c.name}:${c.status}:${c.planName}:${c.monthlyFeeRwf}:${c.updatedAt}:${c.notes || ''}`)
                .join(';')}|${payload.state.payments
                .map((p) => `${p.id}:${p.status}:${p.amountRwf}:${p.monthsCovered}:${p.verifiedAt || p.submittedAt}`)
                .join(';')}`;
            if (sig !== lastAdminSigRef.current) {
              lastAdminSigRef.current = sig;
              setAdminOverview(payload);
            }
            lastAdminPollAtRef.current = Date.now();
          } else if (msg.type === 'PONG') {
            lastPongAtRef.current = Date.now();
            if (pongTimeoutTimer) {
              clearTimeout(pongTimeoutTimer);
              pongTimeoutTimer = null;
            }
            setSyncState('live');
            if (msg.appVersion) {
              triggerServiceWorkerUpdateIfNew(msg.appVersion);
            }
            if (
              adminTokenRef.current &&
              msg.platformSig &&
              msg.platformSig !== lastAdminSigRef.current
            ) {
              void refreshAdminOverviewSilent();
            }
            if (
              msg.brandingUpdatedAt &&
              brandingUpdatedAtRef.current &&
              msg.brandingUpdatedAt !== brandingUpdatedAtRef.current
            ) {
              void apiFetch('/api/app/branding', { cache: 'no-store' })
                .then((res) => (res.ok ? res.json() : null))
                .then((payload) => {
                  if (payload?.systemName) {
                    applyAppBranding(payload, true);
                  }
                })
                .catch(() => {});
            }
            if (authTokenRef.current) {
              if (hasPendingOfflineSync() || loadPendingOps().length > 0) {
                void enqueuePush(authTokenRef.current, 'merge');
              } else if (
                msg.stateHash &&
                lastServerHashRef.current &&
                msg.stateHash !== lastServerHashRef.current
              ) {
                void hydrateAndConnect(authTokenRef.current);
              }
            }
          } else if (msg.type === 'PRESENCE' && typeof msg.connectedDevices === 'number') {
            setConnectedDevices(msg.connectedDevices);
          } else if (msg.type === 'RWANDA_INFLATION_SYNC' && msg.inflation) {
            if (inflationLiveRef.current || !loadCachedInflation()) {
              saveCachedInflation(msg.inflation);
              setRwandaInflation(msg.inflation);
              setInflationError(null);
            }
          } else if (msg.type === 'STATE_SYNC' && msg.data && authTokenRef.current) {
            void applyServerSnapshot(msg.data, authTokenRef.current, {
              updatedAt: msg.updatedAt,
              stateHash: msg.stateHash,
              tombstones: msg.tombstones,
              seqAtStart: localMutationSeqRef.current,
            });
          } else if (msg.type === 'STATE_UPDATED' && msg.data) {
            setLastSyncedAt(msg.updatedAt || new Date().toISOString());
            setSyncPulseTick((t) => t + 1);
            if (msg.tombstones) {
              lastTombstonesRef.current = msg.tombstones;
            }
            if (msg.stateHash) {
              lastServerHashRef.current = msg.stateHash;
            }
            if (msg.sourceClientId !== clientIdRef.current) {
              const cid = activeCompanyIdRef.current;
              const synced = normalizeBrandName(msg.data, cid);
              const pendingOps = loadPendingOps();
              const hasPending = hasPendingOfflineSync() || pendingOps.length > 0;
              const localHasExtra = hasLocalAdditionsAbsentFromServer(
                synced,
                latestDataRef.current,
                msg.tombstones || lastTombstonesRef.current
              );
              if ((hasPending || localHasExtra) && authTokenRef.current) {
                const reconciled = reconcileBusinessData(
                  synced,
                  latestDataRef.current,
                  pendingOps,
                  msg.tombstones || lastTombstonesRef.current
                );
                latestDataRef.current = reconciled;
                saveBusinessData(reconciled, cid);
                setData(reconciled);
                void enqueuePush(authTokenRef.current, 'merge');
              } else {
                latestDataRef.current = synced;
                saveBusinessData(synced, cid);
                setData(synced);
                bcRef.current?.postMessage({
                  sourceClientId: clientIdRef.current,
                  companyId: cid,
                  data: synced,
                });
                showToast('Synced live update from another device');
              }
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (pongTimeoutTimer) {
          clearTimeout(pongTimeoutTimer);
          pongTimeoutTimer = null;
        }
        if (ev && ev.code === 4003) {
          dispatchDeviceControl({
            action: ev.reason === 'Device removed' ? 'deleted' : 'disabled',
          });
          return;
        }
        if (!cancelled && (authTokenRef.current || adminTokenRef.current)) {
          if (authTokenRef.current) {
            setSyncState('offline');
          }
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(connectWs, 2000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWs();

    // 20-second keepalive heartbeat with dead-socket detection for installed mobile/desktop PWAs
    pingTimer = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'PING' }));
        if (pongTimeoutTimer) clearTimeout(pongTimeoutTimer);
        pongTimeoutTimer = setTimeout(() => {
          if (
            !cancelled &&
            wsRef.current &&
            Date.now() - lastPongAtRef.current > 24_000
          ) {
            wsRef.current.close();
          }
        }, 8_000);
      } else if (navigator.onLine && (authTokenRef.current || adminTokenRef.current)) {
        connectWs();
      }
    }, 20_000);

    // Fallback catch-up sync if WS is temporarily disconnected OR local mutations failed a previous push
    const fallbackPollTimer = setInterval(() => {
      if (cancelled || !navigator.onLine) return;
      if (!authTokenRef.current && !adminTokenRef.current) return;
      const wsOpen = Boolean(wsRef.current && wsRef.current.readyState === WebSocket.OPEN);
      if (authTokenRef.current && (hasPendingOfflineSync() || loadPendingOps().length > 0)) {
        void enqueuePush(authTokenRef.current, 'merge');
      }
      if (
        adminTokenRef.current &&
        (!wsOpen || Date.now() - lastAdminPollAtRef.current > 12_000)
      ) {
        void refreshAdminOverviewSilent();
      }
      if (!wsOpen) {
        if (authTokenRef.current) {
          void hydrateAndConnect(authTokenRef.current);
          void refreshSubscription();
        }
        connectWs();
      }
    }, 8_000);

    // Immediately pull latest updates & reconnect socket when an installed app wakes up or regains network
    const handleForegroundOrOnline = () => {
      if (cancelled || (!authTokenRef.current && !adminTokenRef.current)) return;
      if (document.visibilityState === 'hidden') return;
      if (navigator.onLine) {
        if (authTokenRef.current) {
          void hydrateAndConnect(authTokenRef.current);
          void refreshSubscription();
        }
        if (adminTokenRef.current) {
          void refreshAdminOverviewSilent();
        }
        connectWs();
      }
    };

    document.addEventListener('visibilitychange', handleForegroundOrOnline);
    window.addEventListener('focus', handleForegroundOrOnline);
    window.addEventListener('pageshow', handleForegroundOrOnline);
    window.addEventListener('online', handleForegroundOrOnline);

    // Optional direct browser Supabase Realtime listener if public VITE_SUPABASE_* env vars are configured
    const browserSupabase = getSupabaseBrowserClient();
    const channel =
      isClientSupabaseConfigured && browserSupabase
        ? browserSupabase
            .channel(`browser-live-sync-${activeCompanyIdRef.current}`)
            .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
              if (!authTokenRef.current) return;
              const rec = (payload.new || payload.old) as { company_id?: string } | null;
              if (rec?.company_id && rec.company_id !== activeCompanyIdRef.current) {
                return;
              }
              void hydrateAndConnect(authTokenRef.current);
            })
            .subscribe()
        : null;

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (pongTimeoutTimer) clearTimeout(pongTimeoutTimer);
      clearInterval(fallbackPollTimer);
      document.removeEventListener('visibilitychange', handleForegroundOrOnline);
      window.removeEventListener('focus', handleForegroundOrOnline);
      window.removeEventListener('pageshow', handleForegroundOrOnline);
      window.removeEventListener('online', handleForegroundOrOnline);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (channel && browserSupabase) {
        void browserSupabase.removeChannel(channel);
      }
    };
  }, [
    adminToken,
    applyAppBranding,
    applyServerSnapshot,
    authToken,
    enqueuePush,
    hydrateAndConnect,
    refreshAdminOverviewSilent,
    refreshSubscription,
    showToast,
    triggerServiceWorkerUpdateIfNew,
  ]);

  const activateCompanySession = useCallback(
    async (opts: {
      companyId: string;
      companyName: string;
      method: 'pin' | 'company';
      token: string;
      subscription?: CompanySubscriptionView | null;
      initialData?: BusinessData;
    }) => {
      const switchingCompany = activeCompanyIdRef.current !== opts.companyId;
      if (switchingCompany) {
        clearPendingOps();
        setPendingOfflineSync(false);
        setPendingSyncCount(0);
        lastServerHashRef.current = null;
        lastTombstonesRef.current = {};
        setAdminToken(null);
        adminTokenRef.current = null;
        setAdminOverview(null);
        setActiveSection('dashboard');
      }

      setActiveStorageNamespace(opts.companyId);
      activeCompanyIdRef.current = opts.companyId;
      activeCompanyNameRef.current = opts.companyName;
      setActiveCompanyId(opts.companyId);
      setActiveCompanyName(opts.companyName);
      setAuthMethod(opts.method);

      if (opts.initialData) {
        saveBusinessData(opts.initialData, opts.companyId);
        latestDataRef.current = opts.initialData;
        setData(opts.initialData);
      } else if (switchingCompany) {
        const cached = loadBusinessData(opts.companyId).data;
        latestDataRef.current = cached;
        setData(cached);
      }

      if (opts.subscription !== undefined) {
        setSubscription(opts.subscription);
      } else if (switchingCompany) {
        setSubscription(null);
      }

      setOfflineUnlocked(false);
      setAuthToken(opts.token);
      setAuthError(null);
      await hydrateAndConnect(opts.token);
    },
    [hydrateAndConnect]
  );

  const registerCompany = useCallback(
    async (input: {
      companyName: string;
      email: string;
      phone?: string;
      pin: string;
      currency?: string;
    }): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        const result = await registerStandaloneCompany(input);
        if (!result.ok) {
          return { ok: false, error: result.error };
        }
        const freshData = createEmptyBusinessData(
          result.companyName,
          (input.currency || 'RWF').toUpperCase()
        );
        saveBusinessData(freshData, result.companyId);
        setActiveStorageNamespace(result.companyId);
        activeCompanyIdRef.current = result.companyId;
        activeCompanyNameRef.current = result.companyName;
        setActiveCompanyId(result.companyId);
        setActiveCompanyName(result.companyName);
        setAuthMethod('company');
        latestDataRef.current = freshData;
        setData(freshData);
        setSubscription(result.subscription);
        setActiveSection('dashboard');
        setPendingOfflineSync(false);
        setPendingSyncCount(0);
        setOfflineUnlocked(true);
        setSyncState('offline');
        setAuthError(null);
        setLastSyncedAt(new Date().toISOString());
        showToast(`Welcome, ${result.companyName}! Stored privately on this device.`);
        return { ok: true };
      }
      try {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const body = (await res.json()) as {
          ok?: boolean;
          token?: string;
          error?: string;
          company?: { id: string; name: string };
          subscription?: CompanySubscriptionView;
        };
        if (!res.ok || !body.token || !body.company) {
          return { ok: false, error: body.error || 'Could not register company account.' };
        }
        sessionPinRef.current = null;
        const freshData = createEmptyBusinessData(
          body.company.name,
          (input.currency || 'RWF').toUpperCase()
        );
        await activateCompanySession({
          companyId: body.company.id,
          companyName: body.company.name,
          method: 'company',
          token: body.token,
          subscription: body.subscription ?? null,
          initialData: freshData,
        });
        showToast(`Welcome, ${body.company.name}! 30-day free trial activated.`);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while creating company account.' };
      }
    },
    [activateCompanySession, showToast]
  );

  const loginCompany = useCallback(
    async (input: { identifier?: string; pin: string }): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        const result = await loginStandaloneCompany(input);
        if (!result.ok) {
          return { ok: false, error: result.error };
        }
        setActiveStorageNamespace(result.companyId);
        activeCompanyIdRef.current = result.companyId;
        activeCompanyNameRef.current = result.companyName;
        setActiveCompanyId(result.companyId);
        setActiveCompanyName(result.companyName);
        setAuthMethod(result.method);
        const cached = loadBusinessData(result.companyId).data;
        latestDataRef.current = cached;
        setData(cached);
        setSubscription(result.subscription);
        setActiveSection('dashboard');
        setPendingOfflineSync(false);
        setPendingSyncCount(0);
        setOfflineUnlocked(true);
        setSyncState('offline');
        setAuthError(null);
        setLastSyncedAt(new Date().toISOString());
        showToast(`Signed in to ${result.companyName}`);
        return { ok: true };
      }
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: input.identifier?.trim() || '',
            pin: input.pin.trim(),
          }),
        });
        const body = (await res.json()) as {
          ok?: boolean;
          token?: string;
          error?: string;
          reason?: string;
          authMethod?: 'pin' | 'company';
          company?: { id: string; name: string };
          subscription?: CompanySubscriptionView;
        };
        if (!res.ok || !body.token || !body.company) {
          return {
            ok: false,
            error: body.error || 'Invalid company details or PIN.',
            reason: body.reason,
          };
        }
        const resolvedMethod = body.authMethod === 'pin' ? 'pin' : 'company';
        if (resolvedMethod === 'pin') {
          await saveLocalPinVerifier(input.pin.trim());
          sessionPinRef.current = input.pin.trim();
          setLocalPinReady(true);
        } else {
          sessionPinRef.current = null;
        }
        await activateCompanySession({
          companyId: body.company.id,
          companyName: body.company.name,
          method: resolvedMethod,
          token: body.token,
          subscription: body.subscription ?? null,
        });
        showToast(`Signed in to ${body.company.name}`);
        return { ok: true };
      } catch {
        if (!input.identifier?.trim() && hasLocalPinVerifier()) {
          const matchesLocal = await verifyLocalPin(input.pin.trim());
          if (matchesLocal) {
            setActiveStorageNamespace('rafotech');
            activeCompanyIdRef.current = 'rafotech';
            activeCompanyNameRef.current = 'Rafotech';
            setActiveCompanyId('rafotech');
            setActiveCompanyName('Rafotech');
            setAuthMethod('pin');
            const cached = loadBusinessData('rafotech').data;
            latestDataRef.current = cached;
            setData(cached);
            sessionPinRef.current = input.pin.trim();
            setOfflineUnlocked(true);
            setSyncState('offline');
            setAuthError(null);
            return { ok: true };
          }
          return { ok: false, error: 'Incorrect PIN. Please try again.' };
        }
        return { ok: false, error: 'Unable to reach server to sign in.' };
      }
    },
    [activateCompanySession, showToast]
  );

  const setupPin = useCallback(
    async (pin: string): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        if (!/^\d{4,8}$/.test(pin)) {
          return { ok: false, error: 'PIN must be 4 to 8 numeric digits.' };
        }
        await saveStandaloneDefaultPin(pin);
        await saveLocalPinVerifier(pin);
        setLocalPinReady(true);
        setAuthStatus({ hasPin: true, envPinActive: false, syncProvider: 'server-ws' });
        setActiveStorageNamespace('rafotech');
        activeCompanyIdRef.current = 'rafotech';
        activeCompanyNameRef.current = 'Rafotech';
        setActiveCompanyId('rafotech');
        setActiveCompanyName('Rafotech');
        setAuthMethod('pin');
        const cached = loadBusinessData('rafotech').data;
        latestDataRef.current = cached;
        setData(cached);
        setSubscription(getStandaloneSubscriptionView('rafotech'));
        setPendingOfflineSync(false);
        setPendingSyncCount(0);
        setOfflineUnlocked(true);
        setSyncState('offline');
        setAuthError(null);
        setLastSyncedAt(new Date().toISOString());
        return { ok: true };
      }
      try {
        const res = await apiFetch('/api/auth/setup-pin', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const body = (await res.json()) as {
          token?: string;
          error?: string;
          syncProvider?: 'supabase' | 'server-ws';
        };
        if (!res.ok || !body.token) {
          return { ok: false, error: body.error || 'Could not set PIN.' };
        }
        await saveLocalPinVerifier(pin);
        sessionPinRef.current = pin;
        setLocalPinReady(true);
        setAuthStatus({
          hasPin: true,
          envPinActive: false,
          syncProvider: body.syncProvider || 'server-ws',
        });
        await activateCompanySession({
          companyId: 'rafotech',
          companyName: 'Rafotech',
          method: 'pin',
          token: body.token,
        });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while setting up PIN.' };
      }
    },
    [activateCompanySession]
  );

  const unlockWithPin = useCallback(
    async (pin: string): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        const ok = await verifyStandaloneDefaultPin(pin);
        if (!ok) return { ok: false, error: 'Incorrect PIN. Please try again.' };
        setActiveStorageNamespace('rafotech');
        activeCompanyIdRef.current = 'rafotech';
        activeCompanyNameRef.current = 'Rafotech';
        setActiveCompanyId('rafotech');
        setActiveCompanyName('Rafotech');
        setAuthMethod('pin');
        const cached = loadBusinessData('rafotech').data;
        latestDataRef.current = cached;
        setData(cached);
        setSubscription(getStandaloneSubscriptionView('rafotech'));
        setPendingOfflineSync(false);
        setPendingSyncCount(0);
        setOfflineUnlocked(true);
        setSyncState('offline');
        setAuthError(null);
        setLastSyncedAt(new Date().toISOString());
        return { ok: true };
      }
      // If the server restarted cleanly without a stored PIN yet, verify the user's previously
      // created PIN locally and automatically re-sync it with the server.
      if (authStatus && !authStatus.hasPin && hasLocalPinVerifier()) {
        const matchesLocal = await verifyLocalPin(pin);
        if (!matchesLocal) {
          return { ok: false, error: 'Incorrect PIN. Please try again.' };
        }
        return setupPin(pin);
      }

      // Offline PWA unlock when server is unreachable and a local PIN verifier exists
      if (!authStatus && hasLocalPinVerifier()) {
        const matchesLocal = await verifyLocalPin(pin);
        if (!matchesLocal) {
          return { ok: false, error: 'Incorrect PIN. Please try again.' };
        }
        setActiveStorageNamespace('rafotech');
        activeCompanyIdRef.current = 'rafotech';
        activeCompanyNameRef.current = 'Rafotech';
        setActiveCompanyId('rafotech');
        setActiveCompanyName('Rafotech');
        setAuthMethod('pin');
        const cached = loadBusinessData('rafotech').data;
        latestDataRef.current = cached;
        setData(cached);
        sessionPinRef.current = pin;
        setOfflineUnlocked(true);
        setSyncState('offline');
        setAuthError(null);
        return { ok: true };
      }

      try {
        const res = await apiFetch('/api/auth/verify-pin', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const body = (await res.json()) as {
          token?: string;
          error?: string;
          syncProvider?: 'supabase' | 'server-ws';
        };
        if (!res.ok || !body.token) {
          return { ok: false, error: body.error || 'Incorrect PIN.' };
        }
        await saveLocalPinVerifier(pin);
        sessionPinRef.current = pin;
        setLocalPinReady(true);
        await activateCompanySession({
          companyId: 'rafotech',
          companyName: 'Rafotech',
          method: 'pin',
          token: body.token,
        });
        return { ok: true };
      } catch {
        if (hasLocalPinVerifier()) {
          const matchesLocal = await verifyLocalPin(pin);
          if (matchesLocal) {
            setActiveStorageNamespace('rafotech');
            activeCompanyIdRef.current = 'rafotech';
            activeCompanyNameRef.current = 'Rafotech';
            setActiveCompanyId('rafotech');
            setActiveCompanyName('Rafotech');
            setAuthMethod('pin');
            const cached = loadBusinessData('rafotech').data;
            latestDataRef.current = cached;
            setData(cached);
            sessionPinRef.current = pin;
            setOfflineUnlocked(true);
            setSyncState('offline');
            setAuthError(null);
            return { ok: true };
          }
          return { ok: false, error: 'Incorrect PIN. Please try again.' };
        }
        return { ok: false, error: 'Unable to reach server to verify PIN.' };
      }
    },
    [activateCompanySession, authStatus, setupPin]
  );

  const changePin = useCallback(
    async (currentPin: string, newPin: string): Promise<ActionResult> => {
      if (isOfflineStandaloneMode()) {
        const result = await changeStandalonePin(activeCompanyIdRef.current, currentPin, newPin);
        if (!result.ok) return { ok: false, error: result.error };
        if (activeCompanyIdRef.current === 'rafotech') {
          await saveLocalPinVerifier(newPin);
          setLocalPinReady(true);
        }
        showToast('Security PIN updated');
        return { ok: true };
      }
      if (!authTokenRef.current) {
        return { ok: false, error: 'Unlock online workspace first to change PIN.' };
      }
      try {
        const res = await apiFetch('/api/auth/change-pin', {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authTokenRef.current}`,
          },
          body: JSON.stringify({ currentPin, newPin }),
        });
        const body = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          return { ok: false, error: body.error || 'Could not update PIN.' };
        }
        await saveLocalPinVerifier(newPin);
        sessionPinRef.current = newPin;
        setLocalPinReady(true);
        setAuthStatus((prev) => (prev ? { ...prev, hasPin: true, envPinActive: false } : prev));
        showToast('Security PIN updated');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while updating PIN.' };
      }
    },
    [showToast]
  );

  const resetLocalPinSetup = useCallback(() => {
    if (authStatus && authStatus.hasPin) return;
    clearLocalPinVerifier();
    sessionPinRef.current = null;
    setLocalPinReady(false);
  }, [authStatus]);

  const lockApp = useCallback(() => {
    sessionPinRef.current = null;
    setAuthToken(null);
    setAdminToken(null);
    adminTokenRef.current = null;
    setAdminOverview(null);
    setSubscription(null);
    setOfflineUnlocked(false);
    setSyncState('connecting');
    setConnectedDevices(1);
    lastServerHashRef.current = null;
    lastTombstonesRef.current = {};
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const testAndSaveSyncServer = useCallback(
    async (rawUrl: string): Promise<ActionResult & { hasCloudDb?: boolean }> => {
      const check = await testSyncServerUrl(rawUrl);
      if (!check.ok || !check.url) {
        return { ok: false, error: check.error || 'Could not reach sync server.' };
      }
      setConfiguredSyncServerUrl(check.url);
      setSyncServerUrl(check.url);
      lockApp();
      await refreshAuthStatus();
      showToast(
        check.hasCloudDb
          ? 'Connected to live Supabase sync server — sign in to sync in real time'
          : 'Connected to live sync server — sign in to sync in real time'
      );
      return { ok: true, hasCloudDb: check.hasCloudDb };
    },
    [lockApp, refreshAuthStatus, showToast]
  );

  const disconnectSyncServer = useCallback(async () => {
    setConfiguredSyncServerUrl('');
    setSyncServerUrl('');
    lockApp();
    await refreshAuthStatus();
    showToast('Switched to standalone on-device storage', 'neutral');
  }, [lockApp, refreshAuthStatus, showToast]);

  const persist = useCallback(
    (nextData: BusinessData, ops: PendingMutationOp[] = []): boolean => {
      const cid = activeCompanyIdRef.current;
      const res = saveBusinessData(nextData, cid);
      if (!res.ok) {
        setStorageError(res.error);
        return false;
      }
      setStorageError(null);
      localMutationSeqRef.current += 1;
      latestDataRef.current = nextData;
      setData(nextData);

      if (isOfflineStandaloneMode()) {
        setPendingOfflineSync(false);
        setPendingSyncCount(0);
        setLastSyncedAt(new Date().toISOString());
      } else {
        if (ops.length > 0) {
          const queued = appendPendingOps(ops);
          setPendingSyncCount(queued.length);
        } else {
          setPendingSyncCount((prev) => Math.max(prev, getPendingOpsCount() || 1));
        }
        setPendingOfflineSync(true);
      }

      bcRef.current?.postMessage({
        sourceClientId: clientIdRef.current,
        companyId: cid,
        data: nextData,
      });
      if (authTokenRef.current) {
        void enqueuePush(authTokenRef.current);
      }
      return true;
    },
    [enqueuePush]
  );

  const addProduct = useCallback(
    (
      input: Omit<Product, 'id' | 'dateAdded' | 'sellingPrice'> & {
        dateAdded?: string;
        sellingPrice?: number;
      }
    ): ActionResult & { product?: Product } => {
      const name = input.name.trim();
      if (!name) return { ok: false, error: 'Product name is required.' };
      const resolvedSellingPrice =
        input.sellingPrice !== undefined && Number.isFinite(Number(input.sellingPrice))
          ? Number(input.sellingPrice)
          : 0;
      if (input.purchasePrice < 0 || resolvedSellingPrice < 0) {
        return { ok: false, error: 'Prices cannot be negative.' };
      }
      if (input.quantity < 0 || input.minStockLevel < 0) {
        return { ok: false, error: 'Quantities cannot be negative.' };
      }

      const id = generateId('PRD');
      const dateAdded = input.dateAdded || new Date().toISOString();
      const newProduct: Product = {
        id,
        name,
        category: input.category.trim() || 'General',
        purchasePrice: Number(input.purchasePrice),
        sellingPrice: resolvedSellingPrice,
        quantity: Number(input.quantity),
        minStockLevel: Number(input.minStockLevel),
        supplier: input.supplier.trim() || 'Unspecified',
        dateAdded,
      };

      const movements = [...data.stockMovements];
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'products', id: newProduct.id, timestamp: Date.now() },
      ];
      if (newProduct.quantity > 0) {
        const movId = generateId('MOV');
        movements.unshift({
          id: movId,
          date: dateAdded,
          productId: newProduct.id,
          productName: newProduct.name,
          type: 'initial',
          quantityChange: newProduct.quantity,
          unitCost: newProduct.purchasePrice,
          totalValueChange: newProduct.quantity * newProduct.purchasePrice,
          balanceAfter: newProduct.quantity,
          referenceId: newProduct.id,
          notes: 'Initial opening stock on product creation',
        });
        ops.push({ kind: 'upsert', collection: 'stockMovements', id: movId, timestamp: Date.now() });
      }

      const nextData: BusinessData = {
        ...data,
        products: [newProduct, ...data.products],
        stockMovements: movements,
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to save product.' };
      }
      showToast(`Added "${newProduct.name}" to inventory`);
      return { ok: true, product: newProduct };
    },
    [data, persist, showToast]
  );

  const updateProduct = useCallback(
    (id: string, updates: Partial<Omit<Product, 'id'>>): ActionResult => {
      const existing = data.products.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Product not found.' };

      const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
      if (!nextName) return { ok: false, error: 'Product name cannot be empty.' };

      const nextPurchasePrice =
        updates.purchasePrice !== undefined ? Number(updates.purchasePrice) : existing.purchasePrice;
      const nextSellingPrice =
        updates.sellingPrice !== undefined ? Number(updates.sellingPrice) : existing.sellingPrice;
      const nextQty =
        updates.quantity !== undefined ? Number(updates.quantity) : existing.quantity;
      const nextMin =
        updates.minStockLevel !== undefined ? Number(updates.minStockLevel) : existing.minStockLevel;

      if (nextPurchasePrice < 0 || nextSellingPrice < 0 || nextQty < 0 || nextMin < 0) {
        return { ok: false, error: 'Prices and stock levels cannot be negative.' };
      }

      const updated: Product = {
        ...existing,
        ...updates,
        name: nextName,
        category: updates.category !== undefined ? updates.category.trim() || 'General' : existing.category,
        supplier: updates.supplier !== undefined ? updates.supplier.trim() || 'Unspecified' : existing.supplier,
        purchasePrice: nextPurchasePrice,
        sellingPrice: nextSellingPrice,
        quantity: nextQty,
        minStockLevel: nextMin,
      };

      const oldVal = existing.quantity * existing.purchasePrice;
      const newVal = updated.quantity * updated.purchasePrice;
      const qtyDelta = updated.quantity - existing.quantity;
      const valDelta = newVal - oldVal;

      const movements = [...data.stockMovements];
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'products', id: updated.id, timestamp: Date.now() },
      ];
      if (qtyDelta !== 0 || Math.abs(valDelta) > 0.01) {
        const movId = generateId('MOV');
        movements.unshift({
          id: movId,
          date: new Date().toISOString(),
          productId: updated.id,
          productName: updated.name,
          type: 'adjustment',
          quantityChange: qtyDelta,
          unitCost: updated.purchasePrice,
          totalValueChange: valDelta,
          balanceAfter: updated.quantity,
          referenceId: updated.id,
          notes: 'Manual inventory edit',
        });
        ops.push({ kind: 'upsert', collection: 'stockMovements', id: movId, timestamp: Date.now() });
      }

      const nextData: BusinessData = {
        ...data,
        products: data.products.map((p) => (p.id === id ? updated : p)),
        stockMovements: movements,
      };

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to update product.' };
      }
      showToast(`Updated "${updated.name}"`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const deleteProduct = useCallback(
    (id: string): ActionResult => {
      const existing = data.products.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Product not found.' };

      const movements = [...data.stockMovements];
      const ops: PendingMutationOp[] = [
        { kind: 'delete', collection: 'products', id, timestamp: Date.now() },
      ];
      if (existing.quantity > 0) {
        const movId = generateId('MOV');
        movements.unshift({
          id: movId,
          date: new Date().toISOString(),
          productId: existing.id,
          productName: existing.name,
          type: 'adjustment',
          quantityChange: -existing.quantity,
          unitCost: existing.purchasePrice,
          totalValueChange: -(existing.quantity * existing.purchasePrice),
          balanceAfter: 0,
          referenceId: existing.id,
          notes: 'Product removed from active catalog',
        });
        ops.push({ kind: 'upsert', collection: 'stockMovements', id: movId, timestamp: Date.now() });
      }

      const nextData: BusinessData = {
        ...data,
        products: data.products.filter((p) => p.id !== id),
        stockMovements: movements,
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to delete product.' };
      }
      showToast(`Deleted "${existing.name}"`, 'neutral');
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const deleteProductsBulk = useCallback(
    (ids: string[]): ActionResult & { count?: number } => {
      const idSet = new Set(ids.filter(Boolean));
      const targets = data.products.filter((p) => idSet.has(p.id));
      if (targets.length === 0) {
        return { ok: false, error: 'No matching products selected.' };
      }

      const targetIds = new Set(targets.map((p) => p.id));
      const nowIso = new Date().toISOString();
      const ts = Date.now();
      const movements = [...data.stockMovements];
      const ops: PendingMutationOp[] = [];

      for (const existing of targets) {
        ops.push({ kind: 'delete', collection: 'products', id: existing.id, timestamp: ts });
        if (existing.quantity > 0) {
          const movId = generateId('MOV');
          movements.unshift({
            id: movId,
            date: nowIso,
            productId: existing.id,
            productName: existing.name,
            type: 'adjustment',
            quantityChange: -existing.quantity,
            unitCost: existing.purchasePrice,
            totalValueChange: -(existing.quantity * existing.purchasePrice),
            balanceAfter: 0,
            referenceId: existing.id,
            notes: 'Product removed from active catalog (bulk delete)',
          });
          ops.push({ kind: 'upsert', collection: 'stockMovements', id: movId, timestamp: ts });
        }
      }

      const nextData: BusinessData = {
        ...data,
        products: data.products.filter((p) => !targetIds.has(p.id)),
        stockMovements: movements,
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to delete selected products.' };
      }
      showToast(
        `Deleted ${targets.length} product${targets.length === 1 ? '' : 's'} from inventory`,
        'neutral'
      );
      return { ok: true, count: targets.length };
    },
    [data, persist, showToast]
  );

  const clearProductSellingPrice = useCallback(
    (id: string): ActionResult => {
      const existing = data.products.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Product not found.' };
      if (data.sales.some((s) => s.productId === id)) {
        return {
          ok: false,
          error: 'Cannot delete the selling price of a product that already has recorded sales.',
        };
      }
      if (existing.sellingPrice <= 0) {
        return { ok: true };
      }

      const updated: Product = { ...existing, sellingPrice: 0 };
      const nextData: BusinessData = {
        ...data,
        products: data.products.map((p) => (p.id === id ? updated : p)),
      };
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'products', id: updated.id, timestamp: Date.now() },
      ];
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to clear selling price.' };
      }
      showToast(`Deleted selling price for "${updated.name}"`, 'neutral');
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const clearUnsoldSellingPrices = useCallback((): ActionResult & { count?: number } => {
    const soldIds = new Set(data.sales.map((s) => s.productId));
    const targets = data.products.filter((p) => p.sellingPrice > 0 && !soldIds.has(p.id));
    if (targets.length === 0) {
      return { ok: true, count: 0 };
    }
    const targetIds = new Set(targets.map((p) => p.id));
    const ts = Date.now();
    const ops: PendingMutationOp[] = targets.map((p) => ({
      kind: 'upsert',
      collection: 'products',
      id: p.id,
      timestamp: ts,
    }));
    const nextData: BusinessData = {
      ...data,
      products: data.products.map((p) =>
        targetIds.has(p.id) ? { ...p, sellingPrice: 0 } : p
      ),
    };
    if (!persist(nextData, ops)) {
      return { ok: false, error: 'Failed to clear unsold selling prices.' };
    }
    showToast(
      `Deleted selling price for ${targets.length} unsold product${targets.length === 1 ? '' : 's'}`,
      'neutral'
    );
    return { ok: true, count: targets.length };
  }, [data, persist, showToast]);

  const recordPurchase = useCallback(
    (input: {
      date: string;
      supplier: string;
      productId?: string;
      customProductName?: string;
      addToInventory?: boolean;
      category?: string;
      sellingPrice?: number;
      quantity: number;
      unitPrice: number;
      paymentMethod: Purchase['paymentMethod'];
      notes?: string;
    }): ActionResult => {
      if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
        return { ok: false, error: 'Quantity purchased must be greater than zero.' };
      }
      if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) {
        return { ok: false, error: 'Unit purchase price cannot be negative.' };
      }

      const customName = (input.customProductName || '').trim();
      const isCustom = Boolean(customName && !input.productId);
      const totalAmount = input.quantity * input.unitPrice;
      const purchaseId = generateId('PUR');
      const supplierName = input.supplier.trim() || 'Supplier';

      if (isCustom) {
        if (input.addToInventory) {
          const newProductId = generateId('PRD');
          const resolvedSellingPrice =
            Number.isFinite(input.sellingPrice) && (input.sellingPrice as number) >= 0
              ? Number(input.sellingPrice)
              : 0;
          const newProduct: Product = {
            id: newProductId,
            name: customName,
            category: (input.category || '').trim() || 'General',
            supplier: supplierName,
            purchasePrice: Number(input.unitPrice),
            sellingPrice: resolvedSellingPrice,
            quantity: Number(input.quantity),
            minStockLevel: 5,
            dateAdded: input.date,
          };

          const newPurchase: Purchase = {
            id: purchaseId,
            date: input.date,
            supplier: supplierName,
            productId: newProduct.id,
            productName: newProduct.name,
            quantity: Number(input.quantity),
            unitPrice: Number(input.unitPrice),
            totalAmount,
            paymentMethod: input.paymentMethod,
            notes: input.notes?.trim() || undefined,
          };

          const newMovement: StockMovement = {
            id: generateId('MOV'),
            date: input.date,
            productId: newProduct.id,
            productName: newProduct.name,
            type: 'purchase',
            quantityChange: Number(input.quantity),
            unitCost: Number(input.unitPrice),
            totalValueChange: totalAmount,
            balanceAfter: Number(input.quantity),
            referenceId: purchaseId,
            notes: `Custom purchase added to inventory from ${supplierName}`,
          };

          const nextData: BusinessData = {
            ...data,
            products: [newProduct, ...data.products],
            purchases: [newPurchase, ...data.purchases],
            stockMovements: [newMovement, ...data.stockMovements],
          };

          if (!persist(nextData, [
            { kind: 'upsert', collection: 'products', id: newProduct.id, timestamp: Date.now() },
            { kind: 'upsert', collection: 'purchases', id: purchaseId, timestamp: Date.now() },
            { kind: 'upsert', collection: 'stockMovements', id: newMovement.id, timestamp: Date.now() },
          ])) {
            return { ok: false, error: 'Failed to save purchase.' };
          }
          showToast(`Recorded purchase ${purchaseId} & added ${newProduct.name} to Inventory`);
          return { ok: true };
        }

        const newPurchase: Purchase = {
          id: purchaseId,
          date: input.date,
          supplier: supplierName,
          productId: 'CUSTOM',
          productName: customName,
          quantity: Number(input.quantity),
          unitPrice: Number(input.unitPrice),
          totalAmount,
          paymentMethod: input.paymentMethod,
          notes: input.notes?.trim() || undefined,
        };

        const nextData: BusinessData = {
          ...data,
          purchases: [newPurchase, ...data.purchases],
        };

        if (!persist(nextData, [
          { kind: 'upsert', collection: 'purchases', id: purchaseId, timestamp: Date.now() },
        ])) {
          return { ok: false, error: 'Failed to save custom purchase.' };
        }
        showToast(`Recorded custom purchase ${purchaseId} (${customName})`);
        return { ok: true };
      }

      const product = data.products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'Please select a valid product or enter a custom item name.' };

      const newAvgCost = calculateWeightedAverageCost(
        product.quantity,
        product.purchasePrice,
        input.quantity,
        input.unitPrice
      );
      const newQty = product.quantity + input.quantity;

      const newPurchase: Purchase = {
        id: purchaseId,
        date: input.date,
        supplier: input.supplier.trim() || product.supplier || 'Supplier',
        productId: product.id,
        productName: product.name,
        quantity: Number(input.quantity),
        unitPrice: Number(input.unitPrice),
        totalAmount,
        paymentMethod: input.paymentMethod,
        notes: input.notes?.trim() || undefined,
      };

      const newMovement: StockMovement = {
        id: generateId('MOV'),
        date: input.date,
        productId: product.id,
        productName: product.name,
        type: 'purchase',
        quantityChange: Number(input.quantity),
        unitCost: Number(input.unitPrice),
        totalValueChange: totalAmount,
        balanceAfter: newQty,
        referenceId: purchaseId,
        notes: `Purchase from ${newPurchase.supplier}`,
      };

      const nextProducts = data.products.map((p) =>
        p.id === product.id
          ? {
              ...p,
              quantity: newQty,
              purchasePrice: newAvgCost,
              supplier: newPurchase.supplier || p.supplier,
            }
          : p
      );

      const nextData: BusinessData = {
        ...data,
        products: nextProducts,
        purchases: [newPurchase, ...data.purchases],
        stockMovements: [newMovement, ...data.stockMovements],
      };

      if (!persist(nextData, [
        { kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() },
        { kind: 'upsert', collection: 'purchases', id: purchaseId, timestamp: Date.now() },
        { kind: 'upsert', collection: 'stockMovements', id: newMovement.id, timestamp: Date.now() },
      ])) {
        return { ok: false, error: 'Failed to save purchase.' };
      }
      showToast(`Recorded purchase ${purchaseId} (+${input.quantity} ${product.name})`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const updatePurchase = useCallback(
    (
      id: string,
      updates: {
        date: string;
        supplier: string;
        productName?: string;
        quantity: number;
        unitPrice: number;
        paymentMethod: Purchase['paymentMethod'];
        notes?: string;
      }
    ): ActionResult => {
      const existing = data.purchases.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Purchase record not found.' };
      if (updates.quantity <= 0) return { ok: false, error: 'Quantity must be greater than zero.' };
      if (updates.unitPrice < 0) return { ok: false, error: 'Unit price cannot be negative.' };

      const product = data.products.find((p) => p.id === existing.productId);
      const newTotal = updates.quantity * updates.unitPrice;
      let nextProducts = data.products;
      let newBalance = 0;

      if (product) {
        const qtyWithoutOld = product.quantity - existing.quantity;
        const nextQty = qtyWithoutOld + updates.quantity;
        if (nextQty < 0) {
          return {
            ok: false,
            error: 'Cannot reduce purchase quantity below units already sold.',
          };
        }
        const valueWithoutOld = Math.max(
          0,
          product.quantity * product.purchasePrice - existing.totalAmount
        );
        const avgBefore = qtyWithoutOld > 0 ? valueWithoutOld / qtyWithoutOld : 0;
        const nextAvgCost = calculateWeightedAverageCost(
          qtyWithoutOld,
          avgBefore,
          updates.quantity,
          updates.unitPrice
        );
        newBalance = nextQty;
        nextProducts = data.products.map((p) =>
          p.id === product.id
            ? {
                ...p,
                quantity: nextQty,
                purchasePrice: nextAvgCost,
                supplier: updates.supplier.trim() || p.supplier,
              }
            : p
        );
      }

      const customKey = `CPUR:${existing.id}`;
      const linkedCustomSales =
        !product && existing.productId === 'CUSTOM'
          ? data.sales.filter((s) => s.productId === customKey)
          : [];
      const soldFromCustom = linkedCustomSales.reduce((sum, s) => sum + s.quantity, 0);
      if (soldFromCustom > 0 && updates.quantity < soldFromCustom) {
        return {
          ok: false,
          error: `Cannot reduce quantity below ${soldFromCustom} unit(s) already sold from this custom purchase.`,
        };
      }

      const nextProductName =
        !product && typeof updates.productName === 'string' && updates.productName.trim()
          ? updates.productName.trim()
          : existing.productName;

      const updatedPurchase: Purchase = {
        ...existing,
        date: updates.date,
        supplier: updates.supplier.trim() || existing.supplier,
        productName: nextProductName,
        quantity: Number(updates.quantity),
        unitPrice: Number(updates.unitPrice),
        totalAmount: newTotal,
        paymentMethod: updates.paymentMethod,
        notes: updates.notes?.trim() || undefined,
      };

      const nextSales =
        linkedCustomSales.length > 0
          ? data.sales.map((s) => {
              if (s.productId !== customKey) return s;
              const nextCost = Number(updates.unitPrice);
              const nextCogs = s.quantity * nextCost;
              return {
                ...s,
                productName: nextProductName,
                costPrice: nextCost,
                totalCogs: nextCogs,
                grossProfit: s.totalSales - nextCogs,
              };
            })
          : data.sales;

      const nextMovements = data.stockMovements.map((m) =>
        m.referenceId === id && m.type === 'purchase'
          ? {
              ...m,
              date: updates.date,
              quantityChange: Number(updates.quantity),
              unitCost: Number(updates.unitPrice),
              totalValueChange: newTotal,
              balanceAfter: product ? newBalance : m.balanceAfter,
              notes: `Purchase from ${updatedPurchase.supplier}`,
            }
          : m
      );

      const nextData: BusinessData = {
        ...data,
        products: nextProducts,
        purchases: data.purchases.map((p) => (p.id === id ? updatedPurchase : p)),
        sales: nextSales,
        stockMovements: nextMovements,
      };

      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'purchases', id, timestamp: Date.now() },
      ];
      if (product) {
        ops.push({ kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() });
      }
      linkedCustomSales.forEach((s) => {
        ops.push({ kind: 'upsert', collection: 'sales', id: s.id, timestamp: Date.now() });
      });
      nextMovements.forEach((m) => {
        if (m.referenceId === id && m.type === 'purchase') {
          ops.push({ kind: 'upsert', collection: 'stockMovements', id: m.id, timestamp: Date.now() });
        }
      });

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to update purchase.' };
      }
      showToast(`Updated purchase ${id}`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const deletePurchase = useCallback(
    (id: string): ActionResult => {
      const existing = data.purchases.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Purchase record not found.' };

      const product = data.products.find((p) => p.id === existing.productId);
      let nextProducts = data.products;
      const nextMovements = [...data.stockMovements];
      const ops: PendingMutationOp[] = [
        { kind: 'delete', collection: 'purchases', id, timestamp: Date.now() },
      ];

      if (!product && existing.productId === 'CUSTOM') {
        const customKey = `CPUR:${existing.id}`;
        const soldFromCustom = data.sales
          .filter((s) => s.productId === customKey)
          .reduce((sum, s) => sum + s.quantity, 0);
        if (soldFromCustom > 0) {
          return {
            ok: false,
            error: `Cannot delete ${id}: ${soldFromCustom} unit(s) have already been sold from this custom purchase. Delete those sales first.`,
          };
        }
      }

      if (product) {
        if (product.quantity < existing.quantity) {
          return {
            ok: false,
            error: `Cannot delete ${id}: ${existing.quantity} units purchased, only ${product.quantity} remain in stock.`,
          };
        }
        const remainingQty = product.quantity - existing.quantity;
        const remainingValue = Math.max(
          0,
          product.quantity * product.purchasePrice - existing.totalAmount
        );
        const restoredAvgCost =
          remainingQty > 0 ? remainingValue / remainingQty : product.purchasePrice;

        nextProducts = data.products.map((p) =>
          p.id === product.id
            ? { ...p, quantity: remainingQty, purchasePrice: restoredAvgCost }
            : p
        );

        const reversalId = generateId('MOV');
        nextMovements.unshift({
          id: reversalId,
          date: new Date().toISOString(),
          productId: product.id,
          productName: product.name,
          type: 'reversal',
          quantityChange: -existing.quantity,
          unitCost: existing.unitPrice,
          totalValueChange: -existing.totalAmount,
          balanceAfter: remainingQty,
          referenceId: existing.id,
          notes: `Purchase ${existing.id} deleted`,
        });
        ops.push(
          { kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() },
          { kind: 'upsert', collection: 'stockMovements', id: reversalId, timestamp: Date.now() }
        );
      }

      const nextData: BusinessData = {
        ...data,
        products: nextProducts,
        purchases: data.purchases.filter((p) => p.id !== id),
        stockMovements: nextMovements,
      };

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to delete purchase.' };
      }
      showToast(`Deleted purchase ${id}`, 'neutral');
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const recordSale = useCallback(
    (input: {
      dateTime: string;
      productId: string;
      quantity: number;
      sellingPrice: number;
      paymentMethod: Sale['paymentMethod'];
      customerName?: string;
      notes?: string;
    }): ActionResult => {
      if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
        return { ok: false, error: 'Quantity sold must be greater than zero.' };
      }
      if (!Number.isFinite(input.sellingPrice) || input.sellingPrice < 0) {
        return { ok: false, error: 'Selling price cannot be negative.' };
      }

      // Support selling directly from a custom purchase (productId = "CPUR:<purchaseId>")
      if (input.productId.startsWith('CPUR:')) {
        const customPurchaseId = input.productId.slice(5);
        const customPurchase = data.purchases.find(
          (p) => p.id === customPurchaseId && p.productId === 'CUSTOM'
        );
        if (!customPurchase) {
          return { ok: false, error: 'Selected custom purchase was not found.' };
        }
        const alreadySold = data.sales
          .filter((s) => s.productId === input.productId)
          .reduce((sum, s) => sum + s.quantity, 0);
        const remainingQty = Math.max(0, customPurchase.quantity - alreadySold);
        if (input.quantity > remainingQty) {
          return {
            ok: false,
            error: `Insufficient quantity for "${customPurchase.productName}". Available: ${remainingQty}, Requested: ${input.quantity}.`,
          };
        }

        const saleId = generateId('SALE');
        const totalSales = input.quantity * input.sellingPrice;
        const costPrice = customPurchase.unitPrice;
        const totalCogs = input.quantity * costPrice;
        const grossProfit = totalSales - totalCogs;

        const newSale: Sale = {
          id: saleId,
          dateTime: input.dateTime,
          productId: input.productId,
          productName: customPurchase.productName,
          quantity: Number(input.quantity),
          sellingPrice: Number(input.sellingPrice),
          totalSales,
          costPrice,
          totalCogs,
          grossProfit,
          paymentMethod: input.paymentMethod,
          customerName: input.customerName?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
        };

        const nextData: BusinessData = {
          ...data,
          sales: [newSale, ...data.sales],
        };

        if (!persist(nextData, [
          { kind: 'upsert', collection: 'sales', id: saleId, timestamp: Date.now() },
        ])) {
          return { ok: false, error: 'Failed to save custom purchase sale.' };
        }
        showToast(`Recorded sale ${saleId} (${input.quantity} × ${customPurchase.productName})`);
        return { ok: true };
      }

      const product = data.products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'Please select a valid product or custom purchase.' };
      if (input.quantity > product.quantity) {
        return {
          ok: false,
          error: `Insufficient stock for "${product.name}". Available: ${product.quantity}, Requested: ${input.quantity}.`,
        };
      }

      const saleId = generateId('SALE');
      const totalSales = input.quantity * input.sellingPrice;
      const costPrice = product.purchasePrice;
      const totalCogs = input.quantity * costPrice;
      const grossProfit = totalSales - totalCogs;
      const newQty = product.quantity - input.quantity;

      const newSale: Sale = {
        id: saleId,
        dateTime: input.dateTime,
        productId: product.id,
        productName: product.name,
        quantity: Number(input.quantity),
        sellingPrice: Number(input.sellingPrice),
        totalSales,
        costPrice,
        totalCogs,
        grossProfit,
        paymentMethod: input.paymentMethod,
        customerName: input.customerName?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
      };

      const newMovement: StockMovement = {
        id: generateId('MOV'),
        date: input.dateTime,
        productId: product.id,
        productName: product.name,
        type: 'sale',
        quantityChange: -Number(input.quantity),
        unitCost: costPrice,
        totalValueChange: -totalCogs,
        balanceAfter: newQty,
        referenceId: saleId,
        notes: newSale.customerName ? `Sale to ${newSale.customerName}` : 'Direct sale',
      };

      const nextData: BusinessData = {
        ...data,
        products: data.products.map((p) =>
          p.id === product.id
            ? {
                ...p,
                quantity: newQty,
                ...(Number(input.sellingPrice) > 0
                  ? { sellingPrice: Number(input.sellingPrice) }
                  : {}),
              }
            : p
        ),
        sales: [newSale, ...data.sales],
        stockMovements: [newMovement, ...data.stockMovements],
      };

      if (!persist(nextData, [
        { kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() },
        { kind: 'upsert', collection: 'sales', id: saleId, timestamp: Date.now() },
        { kind: 'upsert', collection: 'stockMovements', id: newMovement.id, timestamp: Date.now() },
      ])) {
        return { ok: false, error: 'Failed to save sale.' };
      }
      showToast(`Recorded sale ${saleId} (${input.quantity} × ${product.name})`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const updateSale = useCallback(
    (
      id: string,
      updates: {
        dateTime: string;
        quantity: number;
        sellingPrice: number;
        paymentMethod: Sale['paymentMethod'];
        customerName?: string;
        notes?: string;
      }
    ): ActionResult => {
      const existing = data.sales.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Sale record not found.' };
      if (updates.quantity <= 0) return { ok: false, error: 'Quantity sold must be greater than zero.' };
      if (updates.sellingPrice < 0) return { ok: false, error: 'Selling price cannot be negative.' };

      const product = data.products.find((p) => p.id === existing.productId);
      const qtyDiff = updates.quantity - existing.quantity;
      let nextProducts = data.products;
      let newBalance = 0;

      if (!product && existing.productId.startsWith('CPUR:')) {
        const customPurchaseId = existing.productId.slice(5);
        const customPurchase = data.purchases.find(
          (p) => p.id === customPurchaseId && p.productId === 'CUSTOM'
        );
        if (customPurchase) {
          const soldOther = data.sales
            .filter((s) => s.productId === existing.productId && s.id !== existing.id)
            .reduce((sum, s) => sum + s.quantity, 0);
          const maxForThisSale = Math.max(0, customPurchase.quantity - soldOther);
          if (updates.quantity > maxForThisSale) {
            return {
              ok: false,
              error: `Insufficient quantity for "${customPurchase.productName}". Maximum total quantity for this sale is ${maxForThisSale}.`,
            };
          }
        }
      }

      if (product) {
        if (qtyDiff > product.quantity) {
          return {
            ok: false,
            error: `Insufficient stock for "${product.name}". Maximum total quantity for this sale is ${
              product.quantity + existing.quantity
            }.`,
          };
        }
        newBalance = product.quantity - qtyDiff;
        nextProducts = data.products.map((p) =>
          p.id === product.id ? { ...p, quantity: newBalance } : p
        );
      }

      const totalSales = updates.quantity * updates.sellingPrice;
      const totalCogs = updates.quantity * existing.costPrice;
      const grossProfit = totalSales - totalCogs;

      const updatedSale: Sale = {
        ...existing,
        dateTime: updates.dateTime,
        quantity: Number(updates.quantity),
        sellingPrice: Number(updates.sellingPrice),
        totalSales,
        totalCogs,
        grossProfit,
        paymentMethod: updates.paymentMethod,
        customerName: updates.customerName?.trim() || undefined,
        notes: updates.notes?.trim() || undefined,
      };

      const nextMovements = data.stockMovements.map((m) =>
        m.referenceId === id && m.type === 'sale'
          ? {
              ...m,
              date: updates.dateTime,
              quantityChange: -Number(updates.quantity),
              totalValueChange: -totalCogs,
              balanceAfter: product ? newBalance : m.balanceAfter,
              notes: updatedSale.customerName ? `Sale to ${updatedSale.customerName}` : 'Direct sale',
            }
          : m
      );

      const nextData: BusinessData = {
        ...data,
        products: nextProducts,
        sales: data.sales.map((s) => (s.id === id ? updatedSale : s)),
        stockMovements: nextMovements,
      };

      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'sales', id, timestamp: Date.now() },
      ];
      if (product) {
        ops.push({ kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() });
      }
      nextMovements.forEach((m) => {
        if (m.referenceId === id && m.type === 'sale') {
          ops.push({ kind: 'upsert', collection: 'stockMovements', id: m.id, timestamp: Date.now() });
        }
      });

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to update sale.' };
      }
      showToast(`Updated sale ${id}`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const deleteSale = useCallback(
    (id: string): ActionResult => {
      const existing = data.sales.find((s) => s.id === id);
      if (!existing) return { ok: false, error: 'Sale record not found.' };

      const product = data.products.find((p) => p.id === existing.productId);
      let nextProducts = data.products;
      const nextMovements = [...data.stockMovements];
      const ops: PendingMutationOp[] = [
        { kind: 'delete', collection: 'sales', id, timestamp: Date.now() },
      ];

      if (product) {
        const restoredQty = product.quantity + existing.quantity;
        nextProducts = data.products.map((p) =>
          p.id === product.id ? { ...p, quantity: restoredQty } : p
        );

        const reversalId = generateId('MOV');
        nextMovements.unshift({
          id: reversalId,
          date: new Date().toISOString(),
          productId: product.id,
          productName: product.name,
          type: 'reversal',
          quantityChange: existing.quantity,
          unitCost: existing.costPrice,
          totalValueChange: existing.totalCogs,
          balanceAfter: restoredQty,
          referenceId: existing.id,
          notes: `Sale ${existing.id} cancelled / deleted`,
        });
        ops.push(
          { kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() },
          { kind: 'upsert', collection: 'stockMovements', id: reversalId, timestamp: Date.now() }
        );
      }

      const nextData: BusinessData = {
        ...data,
        products: nextProducts,
        sales: data.sales.filter((s) => s.id !== id),
        stockMovements: nextMovements,
      };

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to delete sale.' };
      }
      showToast(`Deleted sale ${id} and restored inventory`, 'neutral');
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const recordExpense = useCallback(
    (input: Omit<Expense, 'id'>): ActionResult => {
      if (!input.description.trim()) {
        return { ok: false, error: 'Expense description is required.' };
      }
      if (input.amount <= 0) {
        return { ok: false, error: 'Expense amount must be greater than zero.' };
      }

      const id = generateId('EXP');
      const newExpense: Expense = {
        id,
        date: input.date,
        category: input.category,
        description: input.description.trim(),
        amount: Number(input.amount),
        paymentMethod: input.paymentMethod,
        notes: input.notes?.trim() || undefined,
      };

      const nextData: BusinessData = {
        ...data,
        expenses: [newExpense, ...data.expenses],
      };

      if (!persist(nextData, [{ kind: 'upsert', collection: 'expenses', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to save expense.' };
      }
      showToast(`Recorded ${newExpense.category} expense ${id}`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const updateExpense = useCallback(
    (id: string, updates: Omit<Expense, 'id'>): ActionResult => {
      const existing = data.expenses.find((e) => e.id === id);
      if (!existing) return { ok: false, error: 'Expense record not found.' };
      if (!updates.description.trim()) {
        return { ok: false, error: 'Expense description is required.' };
      }
      if (updates.amount <= 0) {
        return { ok: false, error: 'Expense amount must be greater than zero.' };
      }

      const updated: Expense = {
        id,
        date: updates.date,
        category: updates.category,
        description: updates.description.trim(),
        amount: Number(updates.amount),
        paymentMethod: updates.paymentMethod,
        notes: updates.notes?.trim() || undefined,
      };

      const nextData: BusinessData = {
        ...data,
        expenses: data.expenses.map((e) => (e.id === id ? updated : e)),
      };

      if (!persist(nextData, [{ kind: 'upsert', collection: 'expenses', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to update expense.' };
      }
      showToast(`Updated expense ${id}`);
      return { ok: true };
    },
    [data, persist, showToast]
  );

  const deleteExpense = useCallback(
    (id: string): ActionResult => {
      const existing = data.expenses.find((e) => e.id === id);
      if (!existing) return { ok: false, error: 'Expense record not found.' };

      const nextData: BusinessData = {
        ...data,
        expenses: data.expenses.filter((e) => e.id !== id),
      };
      if (!persist(nextData, [{ kind: 'delete', collection: 'expenses', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to delete expense.' };
      }
      showToast(`Deleted expense ${id}`, 'neutral');
      return { ok: true };
    },
    [data, persist, showToast]
  );

  // ---------- Employees & Salaries ----------
  const addEmployee = useCallback(
    (input: Omit<Employee, 'id'>): ActionResult & { employee?: Employee } => {
      const fullName = input.fullName.trim();
      const role = input.role.trim();
      const monthlySalary = Number(input.monthlySalary);
      if (!fullName) {
        return { ok: false, error: 'Employee full name is required.' };
      }
      if (!role) {
        return { ok: false, error: 'Role or job title is required.' };
      }
      if (!Number.isFinite(monthlySalary) || monthlySalary < 0) {
        return { ok: false, error: 'Monthly salary must be zero or greater.' };
      }

      const employee: Employee = {
        id: generateId('EMP'),
        fullName,
        role,
        department: input.department.trim() || 'Operations',
        phone: input.phone.trim(),
        email: input.email?.trim() || undefined,
        monthlySalary,
        paymentMethod: input.paymentMethod || 'Mobile Money',
        startDate: input.startDate || new Date().toISOString(),
        status: input.status === 'inactive' ? 'inactive' : 'active',
        notes: input.notes?.trim() || undefined,
      };

      const current = latestDataRef.current;
      const currentEmployees = Array.isArray(current.employees) ? current.employees : [];
      const nextData: BusinessData = {
        ...current,
        employees: [employee, ...currentEmployees],
      };

      if (
        !persist(nextData, [
          { kind: 'upsert', collection: 'employees', id: employee.id, timestamp: Date.now() },
        ])
      ) {
        return { ok: false, error: 'Failed to add employee.' };
      }
      showToast(`Added employee ${employee.fullName}`);
      return { ok: true, employee };
    },
    [persist, showToast]
  );

  const updateEmployee = useCallback(
    (id: string, updates: Partial<Omit<Employee, 'id'>>): ActionResult => {
      const current = latestDataRef.current;
      const currentEmployees = Array.isArray(current.employees) ? current.employees : [];
      const existing = currentEmployees.find((e) => e.id === id);
      if (!existing) {
        return { ok: false, error: 'Employee record not found.' };
      }

      const nextName =
        updates.fullName !== undefined ? updates.fullName.trim() : existing.fullName;
      const nextRole = updates.role !== undefined ? updates.role.trim() : existing.role;
      const nextSalary =
        updates.monthlySalary !== undefined
          ? Number(updates.monthlySalary)
          : existing.monthlySalary;

      if (!nextName) return { ok: false, error: 'Employee full name is required.' };
      if (!nextRole) return { ok: false, error: 'Role or job title is required.' };
      if (!Number.isFinite(nextSalary) || nextSalary < 0) {
        return { ok: false, error: 'Monthly salary must be zero or greater.' };
      }

      const updated: Employee = {
        ...existing,
        ...updates,
        id,
        fullName: nextName,
        role: nextRole,
        department:
          updates.department !== undefined
            ? updates.department.trim() || 'Operations'
            : existing.department,
        phone: updates.phone !== undefined ? updates.phone.trim() : existing.phone,
        email: updates.email !== undefined ? updates.email.trim() || undefined : existing.email,
        monthlySalary: nextSalary,
        notes: updates.notes !== undefined ? updates.notes.trim() || undefined : existing.notes,
      };

      const nextData: BusinessData = {
        ...current,
        employees: currentEmployees.map((e) => (e.id === id ? updated : e)),
      };
      if (
        !persist(nextData, [{ kind: 'upsert', collection: 'employees', id, timestamp: Date.now() }])
      ) {
        return { ok: false, error: 'Failed to update employee.' };
      }
      showToast(`Updated ${updated.fullName}`);
      return { ok: true };
    },
    [persist, showToast]
  );

  const deleteEmployee = useCallback(
    (id: string): ActionResult => {
      const current = latestDataRef.current;
      const currentEmployees = Array.isArray(current.employees) ? current.employees : [];
      const existing = currentEmployees.find((e) => e.id === id);
      if (!existing) {
        return { ok: false, error: 'Employee record not found.' };
      }
      const nextData: BusinessData = {
        ...current,
        employees: currentEmployees.filter((e) => e.id !== id),
      };
      if (
        !persist(nextData, [{ kind: 'delete', collection: 'employees', id, timestamp: Date.now() }])
      ) {
        return { ok: false, error: 'Failed to remove employee.' };
      }
      showToast(`Removed ${existing.fullName}`, 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  const recordSalaryPayment = useCallback(
    (
      input: Omit<SalaryPayment, 'id' | 'employeeName' | 'role' | 'netAmount' | 'expenseId'>,
      alsoRecordExpense = true
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentEmployees = Array.isArray(current.employees) ? current.employees : [];
      const currentPayments = Array.isArray(current.salaryPayments) ? current.salaryPayments : [];
      const employee = currentEmployees.find((e) => e.id === input.employeeId);
      if (!employee) {
        return { ok: false, error: 'Select a valid employee.' };
      }

      const amount = Number(input.amount);
      const bonus = Number(input.bonus || 0);
      const deductions = Number(input.deductions || 0);
      if (!Number.isFinite(amount) || amount < 0) {
        return { ok: false, error: 'Base salary amount must be zero or greater.' };
      }
      if (!Number.isFinite(bonus) || bonus < 0 || !Number.isFinite(deductions) || deductions < 0) {
        return { ok: false, error: 'Bonus and deductions must be zero or greater.' };
      }
      const netAmount = Math.max(0, amount + bonus - deductions);
      if (netAmount <= 0) {
        return { ok: false, error: 'Net salary payout must be greater than zero.' };
      }

      const now = Date.now();
      const paymentId = generateId('SAL');
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'salaryPayments', id: paymentId, timestamp: now },
      ];

      let nextExpenses = current.expenses;
      let expenseId: string | undefined;
      if (alsoRecordExpense && (input.status === 'paid' || input.status === 'partial')) {
        expenseId = generateId('EXP');
        const expense: Expense = {
          id: expenseId,
          date: input.paymentDate,
          category: 'Salaries',
          description: `Salary (${input.payPeriod}) — ${employee.fullName} (${employee.role})`,
          amount: netAmount,
          paymentMethod: input.paymentMethod,
          notes: input.reference?.trim()
            ? `Ref: ${input.reference.trim()}${input.notes?.trim() ? ` · ${input.notes.trim()}` : ''}`
            : input.notes?.trim() || undefined,
        };
        nextExpenses = [expense, ...current.expenses];
        ops.push({ kind: 'upsert', collection: 'expenses', id: expenseId, timestamp: now });
      }

      const payment: SalaryPayment = {
        id: paymentId,
        employeeId: employee.id,
        employeeName: employee.fullName,
        role: employee.role,
        payPeriod: input.payPeriod,
        amount,
        bonus,
        deductions,
        netAmount,
        paymentDate: input.paymentDate,
        paymentMethod: input.paymentMethod,
        status: input.status,
        reference: input.reference?.trim() || undefined,
        expenseId,
        notes: input.notes?.trim() || undefined,
      };

      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        salaryPayments: [payment, ...currentPayments],
      };

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to record salary payment.' };
      }
      showToast(
        expenseId
          ? `Salary recorded for ${employee.fullName} & added to Expenses`
          : `Salary recorded for ${employee.fullName}`
      );
      return { ok: true };
    },
    [persist, showToast]
  );

  const updateSalaryPayment = useCallback(
    (
      id: string,
      updates: Partial<Omit<SalaryPayment, 'id' | 'employeeId' | 'employeeName' | 'role' | 'expenseId'>>
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentPayments = Array.isArray(current.salaryPayments) ? current.salaryPayments : [];
      const existing = currentPayments.find((p) => p.id === id);
      if (!existing) {
        return { ok: false, error: 'Salary payment record not found.' };
      }

      const amount = updates.amount !== undefined ? Number(updates.amount) : existing.amount;
      const bonus = updates.bonus !== undefined ? Number(updates.bonus) : Number(existing.bonus || 0);
      const deductions =
        updates.deductions !== undefined ? Number(updates.deductions) : Number(existing.deductions || 0);
      if (!Number.isFinite(amount) || amount < 0 || bonus < 0 || deductions < 0) {
        return { ok: false, error: 'Salary values must be zero or greater.' };
      }
      const netAmount = Math.max(0, amount + bonus - deductions);
      if (netAmount <= 0) {
        return { ok: false, error: 'Net salary payout must be greater than zero.' };
      }

      const updated: SalaryPayment = {
        ...existing,
        ...updates,
        id,
        amount,
        bonus,
        deductions,
        netAmount,
        reference:
          updates.reference !== undefined ? updates.reference.trim() || undefined : existing.reference,
        notes: updates.notes !== undefined ? updates.notes.trim() || undefined : existing.notes,
      };

      const now = Date.now();
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'salaryPayments', id, timestamp: now },
      ];

      let nextExpenses = current.expenses;
      if (updated.expenseId) {
        const expExists = current.expenses.some((e) => e.id === updated.expenseId);
        if (expExists) {
          nextExpenses = current.expenses.map((e) =>
            e.id === updated.expenseId
              ? {
                  ...e,
                  date: updated.paymentDate,
                  amount: updated.netAmount,
                  paymentMethod: updated.paymentMethod,
                  description: `Salary (${updated.payPeriod}) — ${updated.employeeName} (${updated.role})`,
                }
              : e
          );
          ops.push({ kind: 'upsert', collection: 'expenses', id: updated.expenseId, timestamp: now });
        }
      }

      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        salaryPayments: currentPayments.map((p) => (p.id === id ? updated : p)),
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to update salary payment.' };
      }
      showToast(`Updated salary payment for ${updated.employeeName}`);
      return { ok: true };
    },
    [persist, showToast]
  );

  const deleteSalaryPayment = useCallback(
    (id: string, removeLinkedExpense = false): ActionResult => {
      const current = latestDataRef.current;
      const currentPayments = Array.isArray(current.salaryPayments) ? current.salaryPayments : [];
      const existing = currentPayments.find((p) => p.id === id);
      if (!existing) {
        return { ok: false, error: 'Salary payment record not found.' };
      }
      const now = Date.now();
      const ops: PendingMutationOp[] = [
        { kind: 'delete', collection: 'salaryPayments', id, timestamp: now },
      ];
      let nextExpenses = current.expenses;
      if (removeLinkedExpense && existing.expenseId) {
        nextExpenses = current.expenses.filter((e) => e.id !== existing.expenseId);
        ops.push({ kind: 'delete', collection: 'expenses', id: existing.expenseId, timestamp: now });
      }
      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        salaryPayments: currentPayments.filter((p) => p.id !== id),
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to delete salary payment.' };
      }
      showToast(`Deleted salary payment ${id}`, 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  // ---------- Tax Management ----------
  const addTaxRecord = useCallback(
    (
      input: Omit<TaxRecord, 'id' | 'expenseId'>,
      alsoRecordExpense = true
    ): ActionResult & { record?: TaxRecord } => {
      const title = input.title.trim();
      const period = input.period.trim();
      if (!title) {
        return { ok: false, error: 'Please enter a title or description for this tax record.' };
      }
      if (!period) {
        return { ok: false, error: 'Please specify the tax period (e.g. 2026-12).' };
      }
      const ratePct = Number(input.ratePct);
      const taxableBase = Number(input.taxableBase);
      const amount = Number(input.amount);
      const amountPaid = Number(input.amountPaid);
      if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 100) {
        return { ok: false, error: 'Tax rate must be between 0% and 100%.' };
      }
      if (!Number.isFinite(taxableBase) || taxableBase < 0) {
        return { ok: false, error: 'Taxable base must be 0 or greater.' };
      }
      if (!Number.isFinite(amount) || amount < 0) {
        return { ok: false, error: 'Tax amount must be 0 or greater.' };
      }
      if (!Number.isFinite(amountPaid) || amountPaid < 0) {
        return { ok: false, error: 'Amount paid must be 0 or greater.' };
      }
      if (!input.dueDate) {
        return { ok: false, error: 'Please choose a due date.' };
      }

      const current = latestDataRef.current;
      const currentTaxes = Array.isArray(current.taxRecords) ? current.taxRecords : [];
      const taxId = generateId('TAX');
      const now = Date.now();
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'taxRecords', id: taxId, timestamp: now },
      ];

      let expenseId: string | undefined;
      let nextExpenses = current.expenses;
      const effectivePaid = input.status === 'paid' ? (amountPaid > 0 ? amountPaid : amount) : amountPaid;
      const paidDate =
        input.status === 'paid' ? input.paidDate || new Date().toISOString() : input.paidDate;

      if (alsoRecordExpense && input.status === 'paid' && effectivePaid > 0) {
        expenseId = generateId('EXP');
        const expense: Expense = {
          id: expenseId,
          date: paidDate || new Date().toISOString(),
          category: 'Other',
          description: `Tax (${input.taxType} · ${period}) — ${title}`,
          amount: Math.round(effectivePaid),
          paymentMethod: input.paymentMethod || 'Bank',
          notes: input.reference ? `Ref: ${input.reference}` : input.notes,
        };
        nextExpenses = [expense, ...current.expenses];
        ops.push({ kind: 'upsert', collection: 'expenses', id: expenseId, timestamp: now });
      }

      const record: TaxRecord = {
        id: taxId,
        taxType: input.taxType,
        title,
        period,
        ratePct: Math.round(ratePct * 100) / 100,
        taxableBase: Math.round(taxableBase),
        amount: Math.round(amount),
        amountPaid: Math.round(effectivePaid),
        dueDate: input.dueDate,
        paidDate,
        status: input.status,
        paymentMethod: input.paymentMethod,
        reference: input.reference?.trim() || undefined,
        expenseId,
        notes: input.notes?.trim() || undefined,
      };

      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        taxRecords: [record, ...currentTaxes],
      };

      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to save tax record.' };
      }
      showToast(`Added ${record.taxType} record (${record.period})`);
      return { ok: true, record };
    },
    [persist, showToast]
  );

  const updateTaxRecord = useCallback(
    (
      id: string,
      updates: Partial<Omit<TaxRecord, 'id' | 'expenseId'>>
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentTaxes = Array.isArray(current.taxRecords) ? current.taxRecords : [];
      const existing = currentTaxes.find((t) => t.id === id);
      if (!existing) {
        return { ok: false, error: 'Tax record not found.' };
      }

      const title = updates.title !== undefined ? updates.title.trim() : existing.title;
      const period = updates.period !== undefined ? updates.period.trim() : existing.period;
      if (!title) {
        return { ok: false, error: 'Tax title cannot be empty.' };
      }
      if (!period) {
        return { ok: false, error: 'Tax period cannot be empty.' };
      }
      const ratePct = updates.ratePct !== undefined ? Number(updates.ratePct) : existing.ratePct;
      const taxableBase =
        updates.taxableBase !== undefined ? Number(updates.taxableBase) : existing.taxableBase;
      const amount = updates.amount !== undefined ? Number(updates.amount) : existing.amount;
      const amountPaid =
        updates.amountPaid !== undefined ? Number(updates.amountPaid) : existing.amountPaid;

      if (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 100) {
        return { ok: false, error: 'Tax rate must be between 0% and 100%.' };
      }
      if (!Number.isFinite(taxableBase) || taxableBase < 0) {
        return { ok: false, error: 'Taxable base must be 0 or greater.' };
      }
      if (!Number.isFinite(amount) || amount < 0) {
        return { ok: false, error: 'Tax amount must be 0 or greater.' };
      }
      if (!Number.isFinite(amountPaid) || amountPaid < 0) {
        return { ok: false, error: 'Amount paid must be 0 or greater.' };
      }

      const nextStatus = updates.status ?? existing.status;
      const effectivePaid =
        nextStatus === 'paid' && amountPaid === 0 && amount > 0 ? amount : amountPaid;
      const paidDate =
        updates.paidDate !== undefined
          ? updates.paidDate
          : nextStatus === 'paid'
          ? existing.paidDate || new Date().toISOString()
          : existing.paidDate;

      const updated: TaxRecord = {
        ...existing,
        ...updates,
        title,
        period,
        ratePct: Math.round(ratePct * 100) / 100,
        taxableBase: Math.round(taxableBase),
        amount: Math.round(amount),
        amountPaid: Math.round(effectivePaid),
        status: nextStatus,
        paidDate,
        reference:
          updates.reference !== undefined ? updates.reference.trim() || undefined : existing.reference,
        notes: updates.notes !== undefined ? updates.notes.trim() || undefined : existing.notes,
      };

      const now = Date.now();
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'taxRecords', id, timestamp: now },
      ];

      let nextExpenses = current.expenses;
      if (updated.expenseId) {
        const expExists = current.expenses.some((e) => e.id === updated.expenseId);
        if (expExists) {
          nextExpenses = current.expenses.map((e) =>
            e.id === updated.expenseId
              ? {
                  ...e,
                  date: updated.paidDate || updated.dueDate,
                  amount: updated.amountPaid > 0 ? updated.amountPaid : updated.amount,
                  paymentMethod: updated.paymentMethod || e.paymentMethod,
                  description: `Tax (${updated.taxType} · ${updated.period}) — ${updated.title}`,
                  notes: updated.reference ? `Ref: ${updated.reference}` : updated.notes,
                }
              : e
          );
          ops.push({ kind: 'upsert', collection: 'expenses', id: updated.expenseId, timestamp: now });
        }
      }

      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        taxRecords: currentTaxes.map((t) => (t.id === id ? updated : t)),
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to update tax record.' };
      }
      showToast(`Updated ${updated.taxType} record (${updated.period})`);
      return { ok: true };
    },
    [persist, showToast]
  );

  const markTaxPaid = useCallback(
    (
      id: string,
      payment: {
        amountPaid?: number;
        paidDate?: string;
        paymentMethod: TaxRecord['paymentMethod'];
        reference?: string;
        notes?: string;
      },
      alsoRecordExpense = true
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentTaxes = Array.isArray(current.taxRecords) ? current.taxRecords : [];
      const existing = currentTaxes.find((t) => t.id === id);
      if (!existing) {
        return { ok: false, error: 'Tax record not found.' };
      }

      const paidAmount =
        payment.amountPaid !== undefined && Number.isFinite(Number(payment.amountPaid))
          ? Math.round(Number(payment.amountPaid))
          : existing.amount;
      if (paidAmount < 0) {
        return { ok: false, error: 'Paid amount must be 0 or greater.' };
      }

      const paidDate = payment.paidDate || new Date().toISOString();
      const method = payment.paymentMethod || existing.paymentMethod || 'Bank';
      const reference =
        payment.reference !== undefined ? payment.reference.trim() || undefined : existing.reference;
      const notes = payment.notes !== undefined ? payment.notes.trim() || undefined : existing.notes;
      const now = Date.now();
      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'taxRecords', id, timestamp: now },
      ];

      let nextExpenses = current.expenses;
      let expenseId = existing.expenseId;

      if (expenseId && current.expenses.some((e) => e.id === expenseId)) {
        nextExpenses = current.expenses.map((e) =>
          e.id === expenseId
            ? {
                ...e,
                date: paidDate,
                amount: paidAmount,
                paymentMethod: method,
                description: `Tax (${existing.taxType} · ${existing.period}) — ${existing.title}`,
                notes: reference ? `Ref: ${reference}` : notes,
              }
            : e
        );
        ops.push({ kind: 'upsert', collection: 'expenses', id: expenseId, timestamp: now });
      } else if (alsoRecordExpense && paidAmount > 0) {
        expenseId = generateId('EXP');
        const expense: Expense = {
          id: expenseId,
          date: paidDate,
          category: 'Other',
          description: `Tax (${existing.taxType} · ${existing.period}) — ${existing.title}`,
          amount: paidAmount,
          paymentMethod: method,
          notes: reference ? `Ref: ${reference}` : notes,
        };
        nextExpenses = [expense, ...current.expenses];
        ops.push({ kind: 'upsert', collection: 'expenses', id: expenseId, timestamp: now });
      }

      const updated: TaxRecord = {
        ...existing,
        status: 'paid',
        amountPaid: paidAmount,
        paidDate,
        paymentMethod: method,
        reference,
        notes,
        expenseId,
      };

      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        taxRecords: currentTaxes.map((t) => (t.id === id ? updated : t)),
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to mark tax record as paid.' };
      }
      showToast(`Marked ${existing.taxType} (${existing.period}) as paid`);
      return { ok: true };
    },
    [persist, showToast]
  );

  const deleteTaxRecord = useCallback(
    (id: string, removeLinkedExpense = false): ActionResult => {
      const current = latestDataRef.current;
      const currentTaxes = Array.isArray(current.taxRecords) ? current.taxRecords : [];
      const existing = currentTaxes.find((t) => t.id === id);
      if (!existing) {
        return { ok: false, error: 'Tax record not found.' };
      }
      const now = Date.now();
      const ops: PendingMutationOp[] = [
        { kind: 'delete', collection: 'taxRecords', id, timestamp: now },
      ];
      let nextExpenses = current.expenses;
      if (removeLinkedExpense && existing.expenseId) {
        nextExpenses = current.expenses.filter((e) => e.id !== existing.expenseId);
        ops.push({ kind: 'delete', collection: 'expenses', id: existing.expenseId, timestamp: now });
      }
      const nextData: BusinessData = {
        ...current,
        expenses: nextExpenses,
        taxRecords: currentTaxes.filter((t) => t.id !== id),
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to delete tax record.' };
      }
      showToast(`Deleted tax record ${existing.title}`, 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  // ---------- Year Planner ----------
  const addYearPlan = useCallback(
    (
      input: Omit<YearPlanItem, 'id' | 'createdAt' | 'updatedAt'>
    ): ActionResult & { item?: YearPlanItem } => {
      const title = input.title.trim();
      if (!title) {
        return { ok: false, error: 'Activity title is required.' };
      }
      const year = Math.round(Number(input.year));
      const month = Math.min(12, Math.max(1, Math.round(Number(input.month))));
      if (!Number.isFinite(year) || year < 2000 || year > 2100) {
        return { ok: false, error: 'Please select a valid year.' };
      }
      const nowIso = new Date().toISOString();
      const id = generateId('yp');
      const progressPct = Math.min(100, Math.max(0, Math.round(Number(input.progressPct) || 0)));
      const item: YearPlanItem = {
        id,
        title,
        description: input.description?.trim() || undefined,
        year,
        month,
        startDate: input.startDate || `${year}-${String(month).padStart(2, '0')}-01`,
        endDate: input.endDate || `${year}-${String(month).padStart(2, '0')}-28`,
        category: input.category,
        priority: input.priority,
        status: progressPct >= 100 ? 'completed' : input.status,
        owner: input.owner?.trim() || undefined,
        targetBudget:
          input.targetBudget !== undefined && Number(input.targetBudget) >= 0
            ? Number(input.targetBudget)
            : 0,
        progressPct: input.status === 'completed' ? 100 : progressPct,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const current = latestDataRef.current;
      const currentPlans = Array.isArray(current.yearPlans) ? current.yearPlans : [];
      const nextData: BusinessData = {
        ...current,
        yearPlans: [item, ...currentPlans],
      };
      if (!persist(nextData, [{ kind: 'upsert', collection: 'yearPlans', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to save planned activity.' };
      }
      showToast(`Added "${item.title}" to ${year} Planner`);
      return { ok: true, item };
    },
    [persist, showToast]
  );

  const updateYearPlan = useCallback(
    (
      id: string,
      updates: Partial<Omit<YearPlanItem, 'id' | 'createdAt' | 'updatedAt'>>
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentPlans = Array.isArray(current.yearPlans) ? current.yearPlans : [];
      const existing = currentPlans.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Planned activity not found.' };
      const nextTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
      if (!nextTitle) return { ok: false, error: 'Activity title cannot be empty.' };
      const rawStatus = updates.status ?? existing.status;
      const rawProgress =
        updates.progressPct !== undefined
          ? Math.min(100, Math.max(0, Math.round(Number(updates.progressPct) || 0)))
          : existing.progressPct;
      const resolvedProgress = rawStatus === 'completed' ? 100 : rawProgress;
      const resolvedStatus =
        updates.status === undefined && rawProgress >= 100 ? 'completed' : rawStatus;

      const updated: YearPlanItem = {
        ...existing,
        ...updates,
        title: nextTitle,
        description:
          updates.description !== undefined
            ? updates.description.trim() || undefined
            : existing.description,
        owner: updates.owner !== undefined ? updates.owner.trim() || undefined : existing.owner,
        month:
          updates.month !== undefined
            ? Math.min(12, Math.max(1, Math.round(Number(updates.month))))
            : existing.month,
        year:
          updates.year !== undefined ? Math.round(Number(updates.year)) : existing.year,
        targetBudget:
          updates.targetBudget !== undefined
            ? Math.max(0, Number(updates.targetBudget) || 0)
            : existing.targetBudget,
        status: resolvedStatus,
        progressPct: resolvedProgress,
        updatedAt: new Date().toISOString(),
      };
      const nextData: BusinessData = {
        ...current,
        yearPlans: currentPlans.map((p) => (p.id === id ? updated : p)),
      };
      if (!persist(nextData, [{ kind: 'upsert', collection: 'yearPlans', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to update planned activity.' };
      }
      showToast(`Updated "${updated.title}"`);
      return { ok: true };
    },
    [persist, showToast]
  );

  const deleteYearPlan = useCallback(
    (id: string): ActionResult => {
      const current = latestDataRef.current;
      const currentPlans = Array.isArray(current.yearPlans) ? current.yearPlans : [];
      const existing = currentPlans.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Planned activity not found.' };
      const nextData: BusinessData = {
        ...current,
        yearPlans: currentPlans.filter((p) => p.id !== id),
      };
      if (!persist(nextData, [{ kind: 'delete', collection: 'yearPlans', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to delete planned activity.' };
      }
      showToast(`Removed "${existing.title}" from Year Planner`, 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  // ---------- Debtors Management ----------
  const resolveDebtorStatus = (
    totalAmount: number,
    amountPaid: number,
    dueDate: string
  ): DebtorRecord['status'] => {
    const balance = Math.max(0, totalAmount - amountPaid);
    if (balance <= 0.001) return 'paid';
    const todayIso = new Date().toISOString().slice(0, 10);
    if (dueDate && dueDate.slice(0, 10) < todayIso) return 'overdue';
    if (amountPaid > 0) return 'partial';
    return 'unpaid';
  };

  const addDebtor = useCallback(
    (
      input: Omit<DebtorRecord, 'id' | 'payments' | 'status' | 'createdAt' | 'updatedAt'>
    ): ActionResult & { debtor?: DebtorRecord } => {
      const customerName = input.customerName.trim();
      if (!customerName) return { ok: false, error: 'Customer name is required.' };
      const totalAmount = Number(input.totalAmount);
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        return { ok: false, error: 'Total debt amount must be greater than zero.' };
      }
      const initialPaid = Math.min(totalAmount, Math.max(0, Number(input.amountPaid) || 0));
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const id = generateId('dbt');
      const issueDate = input.issueDate || todayIso;
      const dueDate = input.dueDate || todayIso;
      const payments: DebtorPayment[] =
        initialPaid > 0
          ? [
              {
                id: generateId('dpay'),
                amount: initialPaid,
                date: issueDate,
                paymentMethod: 'Cash',
                notes: 'Initial deposit / payment',
              },
            ]
          : [];
      const debtor: DebtorRecord = {
        id,
        customerName,
        phone: input.phone?.trim() || undefined,
        email: input.email?.trim() || undefined,
        address: input.address?.trim() || undefined,
        invoiceRef: input.invoiceRef?.trim() || undefined,
        description: input.description.trim() || 'Credit balance',
        totalAmount,
        amountPaid: initialPaid,
        issueDate,
        dueDate,
        status: resolveDebtorStatus(totalAmount, initialPaid, dueDate),
        linkedSaleId: input.linkedSaleId,
        payments,
        notes: input.notes?.trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const current = latestDataRef.current;
      const currentDebtors = Array.isArray(current.debtors) ? current.debtors : [];
      const nextData: BusinessData = {
        ...current,
        debtors: [debtor, ...currentDebtors],
      };
      if (!persist(nextData, [{ kind: 'upsert', collection: 'debtors', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to save debtor record.' };
      }
      showToast(`Added debtor ${debtor.customerName}`);
      return { ok: true, debtor };
    },
    [persist, showToast]
  );

  const updateDebtor = useCallback(
    (
      id: string,
      updates: Partial<Omit<DebtorRecord, 'id' | 'payments' | 'createdAt' | 'updatedAt'>>
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentDebtors = Array.isArray(current.debtors) ? current.debtors : [];
      const existing = currentDebtors.find((d) => d.id === id);
      if (!existing) return { ok: false, error: 'Debtor record not found.' };
      const nextName =
        updates.customerName !== undefined ? updates.customerName.trim() : existing.customerName;
      if (!nextName) return { ok: false, error: 'Customer name cannot be empty.' };
      const nextTotal =
        updates.totalAmount !== undefined ? Number(updates.totalAmount) : existing.totalAmount;
      if (!Number.isFinite(nextTotal) || nextTotal <= 0) {
        return { ok: false, error: 'Total amount must be greater than zero.' };
      }
      const nextPaid = Math.min(
        nextTotal,
        Math.max(
          0,
          updates.amountPaid !== undefined ? Number(updates.amountPaid) : existing.amountPaid
        )
      );
      const nextDueDate = updates.dueDate ?? existing.dueDate;
      const updated: DebtorRecord = {
        ...existing,
        ...updates,
        customerName: nextName,
        phone: updates.phone !== undefined ? updates.phone.trim() || undefined : existing.phone,
        email: updates.email !== undefined ? updates.email.trim() || undefined : existing.email,
        address:
          updates.address !== undefined ? updates.address.trim() || undefined : existing.address,
        invoiceRef:
          updates.invoiceRef !== undefined
            ? updates.invoiceRef.trim() || undefined
            : existing.invoiceRef,
        description:
          updates.description !== undefined
            ? updates.description.trim() || existing.description
            : existing.description,
        notes: updates.notes !== undefined ? updates.notes.trim() || undefined : existing.notes,
        totalAmount: nextTotal,
        amountPaid: nextPaid,
        dueDate: nextDueDate,
        status: resolveDebtorStatus(nextTotal, nextPaid, nextDueDate),
        updatedAt: new Date().toISOString(),
      };
      const nextData: BusinessData = {
        ...current,
        debtors: currentDebtors.map((d) => (d.id === id ? updated : d)),
      };
      if (!persist(nextData, [{ kind: 'upsert', collection: 'debtors', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to update debtor record.' };
      }
      showToast(`Updated debtor ${updated.customerName}`);
      return { ok: true };
    },
    [persist, showToast]
  );

  const recordDebtorPayment = useCallback(
    (
      debtorId: string,
      paymentInput: Omit<DebtorPayment, 'id'>
    ): ActionResult & { payment?: DebtorPayment } => {
      const current = latestDataRef.current;
      const currentDebtors = Array.isArray(current.debtors) ? current.debtors : [];
      const existing = currentDebtors.find((d) => d.id === debtorId);
      if (!existing) return { ok: false, error: 'Debtor record not found.' };
      const amount = Number(paymentInput.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Payment amount must be greater than zero.' };
      }
      const remaining = Math.max(0, existing.totalAmount - existing.amountPaid);
      if (amount > remaining + 0.01) {
        return { ok: false, error: 'Payment amount exceeds remaining balance.' };
      }
      const payment: DebtorPayment = {
        id: generateId('dpay'),
        amount: Math.min(amount, remaining),
        date: paymentInput.date || new Date().toISOString().slice(0, 10),
        paymentMethod: paymentInput.paymentMethod,
        reference: paymentInput.reference?.trim() || undefined,
        notes: paymentInput.notes?.trim() || undefined,
      };
      const nextPayments = [payment, ...(existing.payments || [])];
      const nextPaid = Math.min(
        existing.totalAmount,
        existing.amountPaid + payment.amount
      );
      const updated: DebtorRecord = {
        ...existing,
        amountPaid: nextPaid,
        status: resolveDebtorStatus(existing.totalAmount, nextPaid, existing.dueDate),
        payments: nextPayments,
        updatedAt: new Date().toISOString(),
      };
      const nextData: BusinessData = {
        ...current,
        debtors: currentDebtors.map((d) => (d.id === debtorId ? updated : d)),
      };
      if (
        !persist(nextData, [
          { kind: 'upsert', collection: 'debtors', id: debtorId, timestamp: Date.now() },
        ])
      ) {
        return { ok: false, error: 'Failed to record debtor payment.' };
      }
      showToast(
        updated.status === 'paid'
          ? `${existing.customerName} fully settled balance`
          : `Recorded payment from ${existing.customerName}`
      );
      return { ok: true, payment };
    },
    [persist, showToast]
  );

  const deleteDebtorPayment = useCallback(
    (debtorId: string, paymentId: string): ActionResult => {
      const current = latestDataRef.current;
      const currentDebtors = Array.isArray(current.debtors) ? current.debtors : [];
      const existing = currentDebtors.find((d) => d.id === debtorId);
      if (!existing) return { ok: false, error: 'Debtor record not found.' };
      const nextPayments = (existing.payments || []).filter((p) => p.id !== paymentId);
      if (nextPayments.length === (existing.payments || []).length) {
        return { ok: false, error: 'Payment not found.' };
      }
      const nextPaid = Math.min(
        existing.totalAmount,
        nextPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
      );
      const updated: DebtorRecord = {
        ...existing,
        amountPaid: nextPaid,
        status: resolveDebtorStatus(existing.totalAmount, nextPaid, existing.dueDate),
        payments: nextPayments,
        updatedAt: new Date().toISOString(),
      };
      const nextData: BusinessData = {
        ...current,
        debtors: currentDebtors.map((d) => (d.id === debtorId ? updated : d)),
      };
      if (
        !persist(nextData, [
          { kind: 'upsert', collection: 'debtors', id: debtorId, timestamp: Date.now() },
        ])
      ) {
        return { ok: false, error: 'Failed to remove payment entry.' };
      }
      showToast('Payment entry removed', 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  const deleteDebtor = useCallback(
    (id: string): ActionResult => {
      const current = latestDataRef.current;
      const currentDebtors = Array.isArray(current.debtors) ? current.debtors : [];
      const existing = currentDebtors.find((d) => d.id === id);
      if (!existing) return { ok: false, error: 'Debtor record not found.' };
      const nextData: BusinessData = {
        ...current,
        debtors: currentDebtors.filter((d) => d.id !== id),
      };
      if (!persist(nextData, [{ kind: 'delete', collection: 'debtors', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to delete debtor record.' };
      }
      showToast(`Deleted debtor ${existing.customerName}`, 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  const importCreditSalesToDebtors = useCallback((): ActionResult & { count?: number } => {
    const current = latestDataRef.current;
    const currentDebtors = Array.isArray(current.debtors) ? current.debtors : [];
    const linkedSaleIds = new Set(
      currentDebtors.map((d) => d.linkedSaleId).filter((v): v is string => Boolean(v))
    );
    const creditSales = current.sales.filter(
      (s) => s.paymentMethod === 'Credit' && !linkedSaleIds.has(s.id)
    );
    if (creditSales.length === 0) {
      return { ok: true, count: 0 };
    }
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const newDebtors: DebtorRecord[] = [];
    const ops: PendingMutationOp[] = [];
    for (const sale of creditSales) {
      const issueDate = (sale.dateTime || nowIso).slice(0, 10);
      const due = new Date(`${issueDate}T12:00:00Z`);
      due.setDate(due.getDate() + 30);
      const dueDate = Number.isNaN(due.getTime()) ? issueDate : due.toISOString().slice(0, 10);
      const id = generateId('dbt');
      newDebtors.push({
        id,
        customerName: sale.customerName?.trim() || 'Credit Customer',
        invoiceRef: sale.id.toUpperCase().slice(0, 12),
        description: `Credit Sale: ${sale.productName} (×${sale.quantity})`,
        totalAmount: Number(sale.totalSales) || 0,
        amountPaid: 0,
        issueDate,
        dueDate,
        status: resolveDebtorStatus(Number(sale.totalSales) || 0, 0, dueDate),
        linkedSaleId: sale.id,
        payments: [],
        notes: sale.notes,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      ops.push({ kind: 'upsert', collection: 'debtors', id, timestamp: now });
    }
    const nextData: BusinessData = {
      ...current,
      debtors: [...newDebtors, ...currentDebtors],
    };
    if (!persist(nextData, ops)) {
      return { ok: false, error: 'Failed to import credit sales.' };
    }
    showToast(`Imported ${newDebtors.length} credit sale${newDebtors.length === 1 ? '' : 's'} to Debtors`);
    return { ok: true, count: newDebtors.length };
  }, [persist, showToast]);

  // ---------- Activity Kanban ----------
  const addKanbanTask = useCallback(
    (
      input: Omit<KanbanTask, 'id' | 'order' | 'createdAt' | 'updatedAt'>
    ): ActionResult & { task?: KanbanTask } => {
      const title = input.title.trim();
      if (!title) return { ok: false, error: 'Task title is required.' };
      const current = latestDataRef.current;
      const currentTasks = Array.isArray(current.kanbanTasks) ? current.kanbanTasks : [];
      const sameCol = currentTasks.filter((t) => t.status === input.status);
      const maxOrder = sameCol.reduce((m, t) => Math.max(m, t.order ?? 0), -1);
      const nowIso = new Date().toISOString();
      const id = generateId('kt');
      const task: KanbanTask = {
        id,
        title,
        description: input.description?.trim() || undefined,
        status: input.status,
        priority: input.priority,
        period: input.period?.trim() || nowIso.slice(0, 7),
        assignee: input.assignee?.trim() || undefined,
        category: input.category?.trim() || undefined,
        startDate: input.startDate || undefined,
        dueDate: input.dueDate || undefined,
        order: maxOrder + 1,
        checklist: Array.isArray(input.checklist) ? input.checklist : [],
        yearPlanId: input.yearPlanId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const nextData: BusinessData = {
        ...current,
        kanbanTasks: [...currentTasks, task],
      };
      if (!persist(nextData, [{ kind: 'upsert', collection: 'kanbanTasks', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to create activity card.' };
      }
      showToast(`Added "${task.title}" to Kanban`);
      return { ok: true, task };
    },
    [persist, showToast]
  );

  const updateKanbanTask = useCallback(
    (
      id: string,
      updates: Partial<Omit<KanbanTask, 'id' | 'createdAt' | 'updatedAt'>>
    ): ActionResult => {
      const current = latestDataRef.current;
      const currentTasks = Array.isArray(current.kanbanTasks) ? current.kanbanTasks : [];
      const existing = currentTasks.find((t) => t.id === id);
      if (!existing) return { ok: false, error: 'Activity card not found.' };
      const nextTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
      if (!nextTitle) return { ok: false, error: 'Task title cannot be empty.' };
      const updated: KanbanTask = {
        ...existing,
        ...updates,
        title: nextTitle,
        description:
          updates.description !== undefined
            ? updates.description.trim() || undefined
            : existing.description,
        assignee:
          updates.assignee !== undefined
            ? updates.assignee.trim() || undefined
            : existing.assignee,
        category:
          updates.category !== undefined
            ? updates.category.trim() || undefined
            : existing.category,
        updatedAt: new Date().toISOString(),
      };
      const nextData: BusinessData = {
        ...current,
        kanbanTasks: currentTasks.map((t) => (t.id === id ? updated : t)),
      };
      if (!persist(nextData, [{ kind: 'upsert', collection: 'kanbanTasks', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to update activity card.' };
      }
      return { ok: true };
    },
    [persist]
  );

  const moveKanbanTask = useCallback(
    (id: string, targetStatus: KanbanStatus, targetOrder?: number): ActionResult => {
      const current = latestDataRef.current;
      const currentTasks = Array.isArray(current.kanbanTasks) ? current.kanbanTasks : [];
      const existing = currentTasks.find((t) => t.id === id);
      if (!existing) return { ok: false, error: 'Activity card not found.' };
      const destItems = currentTasks
        .filter((t) => t.status === targetStatus && t.id !== id)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const insertAt =
        targetOrder !== undefined
          ? Math.max(0, Math.min(destItems.length, targetOrder))
          : destItems.length;
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const moved: KanbanTask = {
        ...existing,
        status: targetStatus,
        order: insertAt,
        updatedAt: nowIso,
      };
      destItems.splice(insertAt, 0, moved);
      const reindexedMap = new Map<string, KanbanTask>();
      const ops: PendingMutationOp[] = [];
      destItems.forEach((item, idx) => {
        if (item.id === id || item.order !== idx) {
          reindexedMap.set(item.id, { ...item, order: idx, updatedAt: item.id === id ? nowIso : item.updatedAt });
          ops.push({ kind: 'upsert', collection: 'kanbanTasks', id: item.id, timestamp: now });
        }
      });
      const nextTasks = currentTasks.map((t) => reindexedMap.get(t.id) || t);
      const nextData: BusinessData = {
        ...current,
        kanbanTasks: nextTasks,
      };
      if (!persist(nextData, ops)) {
        return { ok: false, error: 'Failed to move activity card.' };
      }
      return { ok: true };
    },
    [persist]
  );

  const deleteKanbanTask = useCallback(
    (id: string): ActionResult => {
      const current = latestDataRef.current;
      const currentTasks = Array.isArray(current.kanbanTasks) ? current.kanbanTasks : [];
      const existing = currentTasks.find((t) => t.id === id);
      if (!existing) return { ok: false, error: 'Activity card not found.' };
      const nextData: BusinessData = {
        ...current,
        kanbanTasks: currentTasks.filter((t) => t.id !== id),
      };
      if (!persist(nextData, [{ kind: 'delete', collection: 'kanbanTasks', id, timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to delete activity card.' };
      }
      showToast(`Deleted "${existing.title}"`, 'neutral');
      return { ok: true };
    },
    [persist, showToast]
  );

  const updateSettings = useCallback(
    (updates: Partial<BusinessSettings>): ActionResult => {
      const current = latestDataRef.current;
      const normalizedUpdates: Partial<BusinessSettings> = {
        ...updates,
        ...(updates.businessName !== undefined
          ? { businessName: updates.businessName.trim() || activeCompanyNameRef.current || 'My Company' }
          : {}),
        ...(updates.currency !== undefined
          ? { currency: updates.currency.trim().toUpperCase() || 'RWF' }
          : {}),
      };
      const nextSettings: BusinessSettings = {
        ...current.settings,
        ...normalizedUpdates,
      };

      const nextData: BusinessData = {
        ...current,
        settings: nextSettings,
      };

      if (
        !persist(nextData, [{ kind: 'settings', fields: normalizedUpdates, timestamp: Date.now() }])
      ) {
        return { ok: false, error: 'Failed to save settings.' };
      }
      showToast('Business settings saved');
      return { ok: true };
    },
    [persist, showToast]
  );

  const toggleTheme = useCallback(() => {
    const currentTheme = latestDataRef.current.settings.themeMode === 'dark' ? 'dark' : 'light';
    const nextTheme: 'light' | 'dark' = currentTheme === 'dark' ? 'light' : 'dark';
    updateSettings({ themeMode: nextTheme });
  }, [updateSettings]);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) {
      showToast('Offline — changes queued and will sync automatically when online', 'neutral');
      return;
    }

    let token = authTokenRef.current;
    if (!token && offlineUnlocked) {
      const reconnected = await attemptOfflineReconnect();
      if (!reconnected) {
        showToast('Tap Lock and unlock with your PIN to sync across devices', 'neutral');
        return;
      }
      token = authTokenRef.current;
    }

    if (!token) {
      showToast('Unlock workspace with PIN to sync across devices', 'neutral');
      return;
    }

    try {
      await hydrateAndConnect(token);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'REQUEST_SYNC' }));
      }
      await refreshRwandaInflation(true);
      await refreshSubscription();
      if (adminTokenRef.current) {
        await refreshAdminOverview();
      }
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && !reg.installing) {
            await reg.update().catch(() => {});
          }
        } catch {
          // Ignore transient service worker update fetch errors
        }
      }
      showToast('Database & all installed devices are synced');
    } catch {
      showToast('Could not reach sync server right now', 'neutral');
    }
  }, [
    attemptOfflineReconnect,
    hydrateAndConnect,
    offlineUnlocked,
    refreshAdminOverview,
    refreshRwandaInflation,
    refreshSubscription,
    showToast,
  ]);

  const restoreFromBackup = useCallback(
    (backupData: BusinessData): ActionResult => {
      if (!persist(backupData, [{ kind: 'replace-all', timestamp: Date.now() }])) {
        return { ok: false, error: 'Failed to restore backup.' };
      }
      if (authTokenRef.current) {
        void enqueuePush(authTokenRef.current, 'replace');
      }
      showToast('Backup restored & synced across devices');
      return { ok: true };
    },
    [enqueuePush, persist, showToast]
  );

  const mergeFromBackup = useCallback(
    (backupData: BusinessData): ActionResult => {
      const current = latestDataRef.current;
      const merged = mergeBusinessData(
        current,
        normalizeBrandName(backupData, activeCompanyIdRef.current)
      );
      const now = Date.now();
      const ops: PendingMutationOp[] = [];
      const collections: Array<
        | 'products'
        | 'sales'
        | 'purchases'
        | 'expenses'
        | 'stockMovements'
        | 'employees'
        | 'salaryPayments'
        | 'taxRecords'
        | 'yearPlans'
        | 'debtors'
        | 'kanbanTasks'
      > = [
        'products',
        'sales',
        'purchases',
        'expenses',
        'stockMovements',
        'employees',
        'salaryPayments',
        'taxRecords',
        'yearPlans',
        'debtors',
        'kanbanTasks',
      ];
      for (const col of collections) {
        const list = backupData[col];
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          ops.push({ kind: 'upsert', collection: col, id: item.id, timestamp: now });
        }
      }
      ops.push({ kind: 'settings', fields: merged.settings, timestamp: now });
      if (!persist(merged, ops)) {
        return { ok: false, error: 'Failed to merge backup data.' };
      }
      showToast('Mobile/backup data merged & synced across devices');
      return { ok: true };
    },
    [persist, showToast]
  );

  const clearAllData = useCallback(() => {
    const cid = activeCompanyIdRef.current;
    clearAllStoredData(cid);
    const empty = createEmptyBusinessData(
      latestDataRef.current.settings.businessName || activeCompanyNameRef.current || 'My Company',
      latestDataRef.current.settings.currency || 'RWF'
    );
    localMutationSeqRef.current += 1;
    latestDataRef.current = empty;
    setData(empty);
    setStorageError(null);
    if (isOfflineStandaloneMode()) {
      clearPendingOps();
      setPendingOfflineSync(false);
      setPendingSyncCount(0);
    } else {
      appendPendingOps([{ kind: 'replace-all', timestamp: Date.now() }]);
      setPendingOfflineSync(true);
      setPendingSyncCount(getPendingOpsCount());
    }
    bcRef.current?.postMessage({
      sourceClientId: clientIdRef.current,
      companyId: cid,
      data: empty,
    });
    if (authTokenRef.current) {
      void enqueuePush(authTokenRef.current, 'replace');
    }
    showToast('All business records cleared', 'neutral');
  }, [enqueuePush, showToast]);

  return (
    <BusinessContext.Provider
      value={{
        data,
        activeSection,
        setActiveSection,
        storageError,
        toast,
        showToast,
        dismissToast,
        isUnlocked: Boolean(authToken) || offlineUnlocked,
        isOfflineUnlocked: offlineUnlocked,
        hasLocalPin: localPinReady,
        authStatus,
        authLoading,
        authError,
        syncState,
        connectedDevices,
        lastSyncedAt,
        pendingSyncCount,
        syncPulseTick,
        refreshAuthStatus,
        activeCompanyId,
        activeCompanyName,
        authMethod,
        registerCompany,
        loginCompany,
        setupPin,
        unlockWithPin,
        changePin,
        resetLocalPinSetup,
        lockApp,
        isNativeStandalone,
        syncServerUrl,
        testAndSaveSyncServer,
        disconnectSyncServer,
        rwandaInflation,
        inflationLoading,
        inflationError,
        inflationLiveEnabled,
        setInflationLiveEnabled,
        refreshRwandaInflation,
        appBranding,
        subscription,
        subscriptionLoading,
        billingModalOpen,
        setBillingModalOpen,
        refreshSubscription,
        selectSubscriptionPlan,
        cancelSubscription,
        submitSubscriptionPayment,
        adminAuthStatus,
        adminUnlocked: Boolean(adminToken),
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
        adminDevicesOverview,
        adminDevicesLoading,
        refreshAdminDevices,
        adminSetDeviceStatus,
        adminDeleteDevice,
        adminFetchMigrationSql,
        addProduct,
        updateProduct,
        deleteProduct,
        deleteProductsBulk,
        clearProductSellingPrice,
        clearUnsoldSellingPrices,
        recordPurchase,
        updatePurchase,
        deletePurchase,
        recordSale,
        updateSale,
        deleteSale,
        recordExpense,
        updateExpense,
        deleteExpense,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        recordSalaryPayment,
        updateSalaryPayment,
        deleteSalaryPayment,
        addTaxRecord,
        updateTaxRecord,
        markTaxPaid,
        deleteTaxRecord,
        addYearPlan,
        updateYearPlan,
        deleteYearPlan,
        addDebtor,
        updateDebtor,
        recordDebtorPayment,
        deleteDebtorPayment,
        deleteDebtor,
        importCreditSalesToDebtors,
        addKanbanTask,
        updateKanbanTask,
        moveKanbanTask,
        deleteKanbanTask,
        themeMode,
        toggleTheme,
        syncNow,
        updateSettings,
        restoreFromBackup,
        mergeFromBackup,
        clearAllData,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
};

export function useBusiness(): BusinessContextValue {
  const ctx = useContext(BusinessContext);
  if (!ctx) {
    throw new Error('useBusiness must be used within a BusinessProvider');
  }
  return ctx;
}
