import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  BusinessData,
  BusinessSettings,
  Expense,
  NavSection,
  Product,
  Purchase,
  Sale,
  StockMovement,
} from '../types/business';
import type { RwandaInflationPayload } from '../types/inflation';
import type {
  AdminOverviewPayload,
  BillingPaymentMethod,
  CompanySubscriptionView,
  PlatformConfig,
  SubscriptionStatus,
  SupabaseDbStatus,
} from '../types/platform';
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

export interface ActionResult {
  ok: boolean;
  error?: string;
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
  submitSubscriptionPayment: (input: {
    referenceCode: string;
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
      action?: 'expire' | 'extend_30d' | 'activate_30d' | 'suspend' | 'restore';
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
  adminUpdateConfig: (updates: Partial<PlatformConfig>) => Promise<ActionResult>;
  adminDbStatus: SupabaseDbStatus | null;
  adminDbLoading: boolean;
  refreshAdminDbStatus: (runWriteProbe?: boolean) => Promise<void>;
  adminSyncDatabaseNow: () => Promise<ActionResult>;

  // Products
  addProduct: (input: Omit<Product, 'id' | 'dateAdded'> & { dateAdded?: string }) => ActionResult & { product?: Product };
  updateProduct: (id: string, updates: Partial<Omit<Product, 'id'>>) => ActionResult;
  deleteProduct: (id: string) => ActionResult;

  // Purchases
  recordPurchase: (input: {
    date: string;
    supplier: string;
    productId: string;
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
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminOverview, setAdminOverview] = useState<AdminOverviewPayload | null>(null);
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;

  const triggerServiceWorkerUpdateIfNew = useCallback((serverVersion?: string | null) => {
    if (!serverVersion) return;
    if (!initialAppVersionRef.current) {
      initialAppVersionRef.current = serverVersion;
      return;
    }
    if (initialAppVersionRef.current !== serverVersion) {
      initialAppVersionRef.current = serverVersion;
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker.getRegistration().then((reg) => {
          void reg?.update();
        });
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
    let active = true;
    const fetchBranding = async () => {
      try {
        const res = await fetch('/api/app/branding', { cache: 'no-store' });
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
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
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

        const res = await fetch(shouldReplace ? '/api/business/state' : '/api/business/merge', {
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
        const res = await fetch('/api/business/state', {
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
    const token = authTokenRef.current;
    if (!token) return;
    setInflationLoading(true);
    setInflationError(null);
    try {
      const res = await fetch(`/api/rwanda/inflation${force ? '?refresh=1' : ''}`, {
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
    const token = authTokenRef.current;
    if (!token) return;
    setSubscriptionLoading(true);
    try {
      const res = await fetch('/api/platform/subscription', {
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

  const submitSubscriptionPayment = useCallback(
    async (input: {
      referenceCode: string;
      payerPhone: string;
      monthsCovered: number;
      method: BillingPaymentMethod;
      notes?: string;
    }): Promise<ActionResult> => {
      const token = authTokenRef.current;
      if (!token) {
        return { ok: false, error: 'Unlock workspace while online to submit payment proof.' };
      }
      try {
        const res = await fetch('/api/platform/payments/submit', {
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
        showToast('MoMo payment reference submitted — awaiting admin verification');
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
      const res = await fetch('/api/admin/auth/status', {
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
      const res = await fetch('/api/admin/overview', {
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
      }
    } catch {
      // ignore
    } finally {
      setAdminLoading(false);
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
        const res = await fetch('/api/admin/auth/setup', {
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
        const res = await fetch('/api/admin/auth/login', {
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
        const res = await fetch('/api/admin/auth/email', {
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
        const res = await fetch(url, {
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
        }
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
        action?: 'expire' | 'extend_30d' | 'activate_30d' | 'suspend' | 'restore';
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
      const res = await fetch(`/api/admin/db-status${runWriteProbe ? '?probe=1' : ''}`, {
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
      const res = await fetch('/api/admin/db-sync', {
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

  useEffect(() => {
    if (!authToken) return;
    void refreshSubscription();
    void refreshAdminAuthStatus();
  }, [authToken, refreshSubscription, refreshAdminAuthStatus]);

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
    if (!offlineUnlocked || authTokenRef.current || !navigator.onLine) {
      return Boolean(authTokenRef.current);
    }
    const rememberedPin = sessionPinRef.current;
    if (!rememberedPin || reconnectingSessionRef.current) {
      return false;
    }

    reconnectingSessionRef.current = true;
    try {
      const statusRes = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!statusRes.ok) return false;
      const status = (await statusRes.json()) as AuthStatusInfo;
      setAuthStatus(status);

      const endpoint = status.hasPin ? '/api/auth/verify-pin' : '/api/auth/setup-pin';
      const authRes = await fetch(endpoint, {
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
    if (!offlineUnlocked) return;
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
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        lastPongAtRef.current = Date.now();
        if (authTokenRef.current) {
          ws.send(
            JSON.stringify({
              type: 'AUTH',
              token: authTokenRef.current,
              clientId: clientIdRef.current,
            })
          );
        } else if (adminTokenRef.current) {
          ws.send(
            JSON.stringify({
              type: 'ADMIN_AUTH',
              token: adminTokenRef.current,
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
            appVersion?: string;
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
              ws.send(JSON.stringify({ type: 'ADMIN_AUTH', token: adminTokenRef.current }));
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
            setAdminOverview(msg.overview);
          } else if (msg.type === 'PONG') {
            lastPongAtRef.current = Date.now();
            if (pongTimeoutTimer) {
              clearTimeout(pongTimeoutTimer);
              pongTimeoutTimer = null;
            }
            setSyncState('live');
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

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (pongTimeoutTimer) {
          clearTimeout(pongTimeoutTimer);
          pongTimeoutTimer = null;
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
      if (!wsOpen) {
        if (authTokenRef.current) {
          void hydrateAndConnect(authTokenRef.current);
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
  }, [adminToken, applyServerSnapshot, authToken, enqueuePush, hydrateAndConnect, showToast]);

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
      try {
        const res = await fetch('/api/auth/register', {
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
      try {
        const res = await fetch('/api/auth/login', {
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
          authMethod?: 'pin' | 'company';
          company?: { id: string; name: string };
          subscription?: CompanySubscriptionView;
        };
        if (!res.ok || !body.token || !body.company) {
          return { ok: false, error: body.error || 'Invalid company details or PIN.' };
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
      try {
        const res = await fetch('/api/auth/setup-pin', {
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
        const res = await fetch('/api/auth/verify-pin', {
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
      if (!authTokenRef.current) {
        return { ok: false, error: 'Unlock online workspace first to change PIN.' };
      }
      try {
        const res = await fetch('/api/auth/change-pin', {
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

      if (ops.length > 0) {
        const queued = appendPendingOps(ops);
        setPendingSyncCount(queued.length);
      } else {
        setPendingSyncCount((prev) => Math.max(prev, getPendingOpsCount() || 1));
      }
      setPendingOfflineSync(true);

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
    (input: Omit<Product, 'id' | 'dateAdded'> & { dateAdded?: string }): ActionResult & { product?: Product } => {
      const name = input.name.trim();
      if (!name) return { ok: false, error: 'Product name is required.' };
      if (input.purchasePrice < 0 || input.sellingPrice < 0) {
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
        sellingPrice: Number(input.sellingPrice),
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

  const recordPurchase = useCallback(
    (input: {
      date: string;
      supplier: string;
      productId: string;
      quantity: number;
      unitPrice: number;
      paymentMethod: Purchase['paymentMethod'];
      notes?: string;
    }): ActionResult => {
      const product = data.products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'Please select a valid product.' };
      if (input.quantity <= 0) return { ok: false, error: 'Quantity purchased must be greater than zero.' };
      if (input.unitPrice < 0) return { ok: false, error: 'Unit purchase price cannot be negative.' };

      const totalAmount = input.quantity * input.unitPrice;
      const newAvgCost = calculateWeightedAverageCost(
        product.quantity,
        product.purchasePrice,
        input.quantity,
        input.unitPrice
      );
      const newQty = product.quantity + input.quantity;
      const purchaseId = generateId('PUR');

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

      const updatedPurchase: Purchase = {
        ...existing,
        date: updates.date,
        supplier: updates.supplier.trim() || existing.supplier,
        quantity: Number(updates.quantity),
        unitPrice: Number(updates.unitPrice),
        totalAmount: newTotal,
        paymentMethod: updates.paymentMethod,
        notes: updates.notes?.trim() || undefined,
      };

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
        stockMovements: nextMovements,
      };

      const ops: PendingMutationOp[] = [
        { kind: 'upsert', collection: 'purchases', id, timestamp: Date.now() },
      ];
      if (product) {
        ops.push({ kind: 'upsert', collection: 'products', id: product.id, timestamp: Date.now() });
      }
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
      const product = data.products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'Please select a valid product.' };
      if (input.quantity <= 0) return { ok: false, error: 'Quantity sold must be greater than zero.' };
      if (input.sellingPrice < 0) return { ok: false, error: 'Selling price cannot be negative.' };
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
          p.id === product.id ? { ...p, quantity: newQty } : p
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
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) void reg.update();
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
      const collections: Array<'products' | 'sales' | 'purchases' | 'expenses' | 'stockMovements'> = [
        'products',
        'sales',
        'purchases',
        'expenses',
        'stockMovements',
      ];
      for (const col of collections) {
        for (const item of backupData[col]) {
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
    appendPendingOps([{ kind: 'replace-all', timestamp: Date.now() }]);
    setPendingOfflineSync(true);
    setPendingSyncCount(getPendingOpsCount());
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
        adminUpdateConfig,
        adminDbStatus,
        adminDbLoading,
        refreshAdminDbStatus,
        adminSyncDatabaseNow,
        addProduct,
        updateProduct,
        deleteProduct,
        recordPurchase,
        updatePurchase,
        deletePurchase,
        recordSale,
        updateSale,
        deleteSale,
        recordExpense,
        updateExpense,
        deleteExpense,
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
