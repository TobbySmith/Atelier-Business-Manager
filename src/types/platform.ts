export type SubscriptionStatus = 'trial' | 'active' | 'expired' | 'cancelled' | 'suspended';

export type PaymentStatus = 'pending' | 'verified' | 'rejected';

export type BillingPaymentMethod = 'MTN MoMo' | 'Airtel Money' | 'Bank Transfer' | 'Cash';

export interface PlatformConfig {
  systemName: string;
  monthlyPriceRwf: number;
  sixMonthPriceRwf: number;
  yearlyPriceRwf: number;
  trialDays: number;
  momoPaymentNumber: string;
  momoAccountName: string;
  updatedAt: string;
}

export interface CompanyAccount {
  id: string;
  name: string;
  ownerEmail: string;
  loginEmail?: string;
  hasPassword?: boolean;
  phone: string;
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

export interface SubscriptionPayment {
  id: string;
  companyId: string;
  companyName: string;
  amountRwf: number;
  monthsCovered: number;
  method: BillingPaymentMethod;
  momoNumber: string;
  payerPhone: string;
  referenceCode: string;
  status: PaymentStatus;
  submittedAt: string;
  verifiedAt: string | null;
  verifiedBy?: string;
  notes?: string;
}

export interface PlatformState {
  config: PlatformConfig;
  companies: CompanyAccount[];
  payments: SubscriptionPayment[];
  activeCompanyId: string;
  updatedAt: string;
  version: number;
}

export interface CompanySubscriptionView {
  config: PlatformConfig;
  company: CompanyAccount;
  effectiveStatus: SubscriptionStatus;
  daysRemaining: number;
  hoursRemaining: number;
  isExpired: boolean;
  payments: SubscriptionPayment[];
  pendingPayment: SubscriptionPayment | null;
  serverTime: string;
}

export interface AdminMonthlyPaymentPoint {
  monthKey: string;
  label: string;
  verifiedRevenue: number;
  pendingRevenue: number;
  rejectedRevenue: number;
  cumulativeRevenue: number;
  paymentCount: number;
}

export interface AdminGrowthPoint {
  monthKey: string;
  label: string;
  newCompanies: number;
  totalCompanies: number;
  activePaid: number;
  onTrial: number;
  expiredCount: number;
  cancelledCount: number;
}

export interface AdminPlanBreakdownPoint {
  plan: string;
  companies: number;
  activeCount: number;
  revenueRwf: number;
  color: string;
}

export interface AdminAnalytics {
  totalCompanies: number;
  trialCompanies: number;
  activePaidCompanies: number;
  expiredCompanies: number;
  cancelledCompanies: number;
  suspendedCompanies: number;
  totalCollectedRwf: number;
  pendingApprovalRwf: number;
  pendingApprovalCount: number;
  verifiedPaymentCount: number;
  rejectedPaymentCount: number;
  monthlyRecurringRwf: number;
  monthlyPaymentsSeries: AdminMonthlyPaymentPoint[];
  userGrowthSeries: AdminGrowthPoint[];
  statusBreakdown: Array<{
    name: string;
    key: SubscriptionStatus;
    value: number;
    color: string;
  }>;
  methodBreakdown: Array<{
    method: BillingPaymentMethod;
    verifiedRwf: number;
    pendingRwf: number;
    count: number;
  }>;
  planBreakdown: AdminPlanBreakdownPoint[];
}

export interface AdminOverviewPayload {
  state: PlatformState;
  analytics: AdminAnalytics;
  hasCloudDb: boolean;
  syncProvider: 'supabase' | 'server-ws';
  serverTime: string;
  adminEmail?: string;
  envAdminEmailActive?: boolean;
  deviceSummary?: {
    total: number;
    online: number;
    active: number;
    disabled: number;
  };
}

export interface SupabaseTableStatus {
  table: string;
  ok: boolean;
  count: number | null;
  hasCompanyId: boolean | null;
  missingColumns: string[];
  errorCode: string | null;
  issue: string | null;
}

export interface SupabaseDbStatus {
  configured: boolean;
  keyRole: 'service_role' | 'anon' | 'secret_key' | 'unknown' | 'missing';
  realtimeStatus: string;
  allReady: boolean;
  summary?: string | null;
  lastWriteError: string | null;
  lastWriteAt: string | null;
  writeProbeOk: boolean | null;
  writeProbeError: string | null;
  tables: SupabaseTableStatus[];
}

export type DevicePlatform = 'windows-exe' | 'android-apk' | 'macos-desktop' | 'web';
export type DeviceStatus = 'active' | 'disabled';
export type DeviceAppMode = 'company' | 'admin';

export interface InstalledDevice {
  id: string;
  deviceName: string;
  platform: DevicePlatform;
  appMode: DeviceAppMode;
  companyId: string | null;
  companyName: string | null;
  appVersion: string;
  userAgent: string;
  status: DeviceStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  online?: boolean;
  updatedAt: string;
}

export interface DevicesOverviewPayload {
  devices: InstalledDevice[];
  summary: {
    total: number;
    online: number;
    active: number;
    disabled: number;
  };
  storageMode: 'supabase' | 'local';
  tableMissing?: boolean;
  serverTime: string;
}
