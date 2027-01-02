import {
  BackupPayload,
  BusinessData,
  BusinessSettings,
  DebtorRecord,
  Employee,
  Expense,
  KanbanTask,
  Product,
  Purchase,
  SalaryPayment,
  Sale,
  StockMovement,
  TaxRecord,
  YearPlanItem,
} from '../types/business';
import { triggerFileDownload } from './fileDownload';

const BASE_KEYS = {
  products: 'dbm_products_v1',
  sales: 'dbm_sales_v1',
  purchases: 'dbm_purchases_v1',
  expenses: 'dbm_expenses_v1',
  stockMovements: 'dbm_stock_movements_v1',
  employees: 'dbm_employees_v1',
  salaryPayments: 'dbm_salary_payments_v1',
  taxRecords: 'dbm_tax_records_v1',
  yearPlans: 'dbm_year_plans_v1',
  debtors: 'dbm_debtors_v1',
  kanbanTasks: 'dbm_kanban_tasks_v1',
  settings: 'dbm_settings_v1',
} as const;

export const THEME_STORAGE_KEY = 'rafotech_theme_v1';
export const ACTIVE_COMPANY_KEY = 'atelier_active_company_v1';
export const SYSTEM_LOGO_URL = '/assets/aistudio/Screenshot_2026-12-18_194435_c9684e75.png';
export const ADMIN_LOGO_URL = '/assets/aistudio/Atelier_Admin_Console_Icon_05e060b8.png';

let activeCompanyNamespace = 'rafotech';

function normalizeNamespace(companyId?: string | null): string {
  const clean = (companyId || 'rafotech')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  return clean || 'rafotech';
}

export function setActiveStorageNamespace(companyId: string | null | undefined): void {
  activeCompanyNamespace = normalizeNamespace(companyId);
  try {
    localStorage.setItem(ACTIVE_COMPANY_KEY, activeCompanyNamespace);
  } catch {
    // ignore storage quota errors
  }
}

export function getActiveStorageNamespace(): string {
  return activeCompanyNamespace;
}

function getKeys(companyId?: string) {
  const ns = normalizeNamespace(companyId ?? activeCompanyNamespace);
  if (ns === 'rafotech') {
    return BASE_KEYS;
  }
  const prefix = `dbm_c_${ns}_`;
  return {
    products: `${prefix}products_v1`,
    sales: `${prefix}sales_v1`,
    purchases: `${prefix}purchases_v1`,
    expenses: `${prefix}expenses_v1`,
    stockMovements: `${prefix}stock_movements_v1`,
    employees: `${prefix}employees_v1`,
    salaryPayments: `${prefix}salary_payments_v1`,
    taxRecords: `${prefix}tax_records_v1`,
    yearPlans: `${prefix}year_plans_v1`,
    debtors: `${prefix}debtors_v1`,
    kanbanTasks: `${prefix}kanban_tasks_v1`,
    settings: `${prefix}settings_v1`,
  };
}

export const DEFAULT_TAX_SETTINGS = {
  tinNumber: '',
  vatRegistered: false,
  vatRatePct: 18,
  turnoverTaxRatePct: 3,
  filingFrequency: 'Monthly' as const,
};

export function normalizeTaxSettings(raw: unknown): NonNullable<BusinessSettings['taxSettings']> {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const vatRate = Number(src.vatRatePct);
  const turnoverRate = Number(src.turnoverTaxRatePct);
  const freq = src.filingFrequency;
  return {
    tinNumber: typeof src.tinNumber === 'string' ? src.tinNumber.trim() : '',
    vatRegistered: typeof src.vatRegistered === 'boolean' ? src.vatRegistered : false,
    vatRatePct: Number.isFinite(vatRate) && vatRate >= 0 && vatRate <= 100 ? vatRate : DEFAULT_TAX_SETTINGS.vatRatePct,
    turnoverTaxRatePct:
      Number.isFinite(turnoverRate) && turnoverRate >= 0 && turnoverRate <= 100
        ? turnoverRate
        : DEFAULT_TAX_SETTINGS.turnoverTaxRatePct,
    filingFrequency:
      freq === 'Monthly' || freq === 'Quarterly' || freq === 'Annually'
        ? freq
        : DEFAULT_TAX_SETTINGS.filingFrequency,
  };
}

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'Rafotech',
  logoDataUrl: null,
  currency: 'RWF',
  dateFormat: 'YYYY-MM-DD',
  showRwandaInflation: true,
  themeMode: 'light',
  taxSettings: { ...DEFAULT_TAX_SETTINGS },
};

export function createEmptyBusinessData(businessName = 'Rafotech', currency = 'RWF'): BusinessData {
  return {
    products: [],
    sales: [],
    purchases: [],
    expenses: [],
    stockMovements: [],
    employees: [],
    salaryPayments: [],
    taxRecords: [],
    yearPlans: [],
    debtors: [],
    kanbanTasks: [],
    settings: {
      ...DEFAULT_SETTINGS,
      businessName,
      currency,
      taxSettings: { ...DEFAULT_TAX_SETTINGS },
    },
  };
}

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

function isArrayOfObjects(val: unknown): val is Record<string, unknown>[] {
  return Array.isArray(val) && val.every((item) => item !== null && typeof item === 'object');
}

export function loadBusinessData(companyId?: string): { data: BusinessData; error: string | null } {
  const keys = getKeys(companyId);
  const ns = normalizeNamespace(companyId ?? activeCompanyNamespace);
  try {
    const productsRaw = safeParseJson<unknown>(localStorage.getItem(keys.products), []);
    const salesRaw = safeParseJson<unknown>(localStorage.getItem(keys.sales), []);
    const purchasesRaw = safeParseJson<unknown>(localStorage.getItem(keys.purchases), []);
    const expensesRaw = safeParseJson<unknown>(localStorage.getItem(keys.expenses), []);
    const movementsRaw = safeParseJson<unknown>(localStorage.getItem(keys.stockMovements), []);
    const employeesRaw = safeParseJson<unknown>(localStorage.getItem(keys.employees), []);
    const salaryPaymentsRaw = safeParseJson<unknown>(localStorage.getItem(keys.salaryPayments), []);
    const taxRecordsRaw = safeParseJson<unknown>(localStorage.getItem(keys.taxRecords), []);
    const yearPlansRaw = safeParseJson<unknown>(localStorage.getItem(keys.yearPlans), []);
    const debtorsRaw = safeParseJson<unknown>(localStorage.getItem(keys.debtors), []);
    const kanbanTasksRaw = safeParseJson<unknown>(localStorage.getItem(keys.kanbanTasks), []);
    const fallbackName = ns === 'rafotech' ? DEFAULT_SETTINGS.businessName : 'My Company';
    const settingsRaw = safeParseJson<Partial<BusinessSettings>>(
      localStorage.getItem(keys.settings),
      { ...DEFAULT_SETTINGS, businessName: fallbackName }
    );

    const rawName =
      typeof settingsRaw?.businessName === 'string' && settingsRaw.businessName.trim()
        ? settingsRaw.businessName.trim()
        : fallbackName;

    const settings: BusinessSettings = {
      businessName: rawName === 'Daily Business Manager' ? 'Rafotech' : rawName,
      logoDataUrl: typeof settingsRaw?.logoDataUrl === 'string' ? settingsRaw.logoDataUrl : null,
      currency:
        typeof settingsRaw?.currency === 'string' && settingsRaw.currency.trim()
          ? settingsRaw.currency
          : DEFAULT_SETTINGS.currency,
      dateFormat:
        settingsRaw?.dateFormat === 'DD/MM/YYYY' ||
        settingsRaw?.dateFormat === 'MMM D, YYYY' ||
        settingsRaw?.dateFormat === 'YYYY-MM-DD'
          ? settingsRaw.dateFormat
          : DEFAULT_SETTINGS.dateFormat,
      showRwandaInflation:
        typeof settingsRaw?.showRwandaInflation === 'boolean'
          ? settingsRaw.showRwandaInflation
          : true,
      themeMode:
        settingsRaw?.themeMode === 'dark' || settingsRaw?.themeMode === 'light'
          ? settingsRaw.themeMode
          : localStorage.getItem(THEME_STORAGE_KEY) === 'dark'
          ? 'dark'
          : 'light',
      taxSettings: normalizeTaxSettings(settingsRaw?.taxSettings),
    };

    return {
      data: {
        products: isArrayOfObjects(productsRaw) ? (productsRaw as unknown as Product[]) : [],
        sales: isArrayOfObjects(salesRaw) ? (salesRaw as unknown as Sale[]) : [],
        purchases: isArrayOfObjects(purchasesRaw) ? (purchasesRaw as unknown as Purchase[]) : [],
        expenses: isArrayOfObjects(expensesRaw) ? (expensesRaw as unknown as Expense[]) : [],
        stockMovements: isArrayOfObjects(movementsRaw)
          ? (movementsRaw as unknown as StockMovement[])
          : [],
        employees: isArrayOfObjects(employeesRaw)
          ? (employeesRaw as unknown as Employee[])
          : [],
        salaryPayments: isArrayOfObjects(salaryPaymentsRaw)
          ? (salaryPaymentsRaw as unknown as SalaryPayment[])
          : [],
        taxRecords: isArrayOfObjects(taxRecordsRaw)
          ? (taxRecordsRaw as unknown as TaxRecord[])
          : [],
        yearPlans: isArrayOfObjects(yearPlansRaw)
          ? (yearPlansRaw as unknown as YearPlanItem[])
          : [],
        debtors: isArrayOfObjects(debtorsRaw)
          ? (debtorsRaw as unknown as DebtorRecord[])
          : [],
        kanbanTasks: isArrayOfObjects(kanbanTasksRaw)
          ? (kanbanTasksRaw as unknown as KanbanTask[])
          : [],
        settings,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: createEmptyBusinessData(ns === 'rafotech' ? 'Rafotech' : 'My Company'),
      error:
        err instanceof Error
          ? `Could not access browser storage: ${err.message}`
          : 'Could not access browser storage.',
    };
  }
}

export function saveBusinessData(
  data: BusinessData,
  companyId?: string
): { ok: boolean; error: string | null } {
  const keys = getKeys(companyId);
  try {
    localStorage.setItem(keys.products, JSON.stringify(data.products));
    localStorage.setItem(keys.sales, JSON.stringify(data.sales));
    localStorage.setItem(keys.purchases, JSON.stringify(data.purchases));
    localStorage.setItem(keys.expenses, JSON.stringify(data.expenses));
    localStorage.setItem(keys.stockMovements, JSON.stringify(data.stockMovements));
    localStorage.setItem(keys.employees, JSON.stringify(data.employees || []));
    localStorage.setItem(keys.salaryPayments, JSON.stringify(data.salaryPayments || []));
    localStorage.setItem(keys.taxRecords, JSON.stringify(data.taxRecords || []));
    localStorage.setItem(keys.yearPlans, JSON.stringify(data.yearPlans || []));
    localStorage.setItem(keys.debtors, JSON.stringify(data.debtors || []));
    localStorage.setItem(keys.kanbanTasks, JSON.stringify(data.kanbanTasks || []));
    localStorage.setItem(keys.settings, JSON.stringify(data.settings));
    if (data.settings.themeMode === 'dark' || data.settings.themeMode === 'light') {
      localStorage.setItem(THEME_STORAGE_KEY, data.settings.themeMode);
    }
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Failed to save to LocalStorage: ${err.message}`
          : 'Failed to save data to browser LocalStorage.',
    };
  }
}

export function clearAllStoredData(companyId?: string): void {
  const keys = getKeys(companyId);
  Object.values(keys).forEach((key) => {
    localStorage.removeItem(key);
  });
}

export function exportBackupJson(data: BusinessData): void {
  const payload: BackupPayload = {
    app: 'Atelier Business Manager',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
  const json = JSON.stringify(payload, null, 2);
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  triggerFileDownload(
    `atelier_backup_${ym}.json`,
    json,
    'application/json;charset=utf-8'
  );
}

export function parseBackupJson(rawText: string): {
  data: BusinessData | null;
  error: string | null;
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<BackupPayload> & Partial<BusinessData>;
    const candidate: Partial<BusinessData> | undefined =
      parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object'
        ? parsed.data
        : parsed;

    if (!candidate || typeof candidate !== 'object') {
      return { data: null, error: 'Invalid backup file format.' };
    }

    if (
      !Array.isArray(candidate.products) ||
      !Array.isArray(candidate.sales) ||
      !Array.isArray(candidate.purchases) ||
      !Array.isArray(candidate.expenses)
    ) {
      return {
        data: null,
        error: 'Backup file is missing required business data collections (products, sales, purchases, expenses).',
      };
    }

    const parsedName =
      typeof candidate.settings?.businessName === 'string' &&
      candidate.settings.businessName.trim()
        ? candidate.settings.businessName.trim()
        : DEFAULT_SETTINGS.businessName;

    const settings: BusinessSettings = {
      businessName: parsedName === 'Daily Business Manager' ? 'Rafotech' : parsedName,
      logoDataUrl:
        typeof candidate.settings?.logoDataUrl === 'string'
          ? candidate.settings.logoDataUrl
          : null,
      currency:
        typeof candidate.settings?.currency === 'string' && candidate.settings.currency.trim()
          ? candidate.settings.currency
          : DEFAULT_SETTINGS.currency,
      dateFormat:
        candidate.settings?.dateFormat === 'DD/MM/YYYY' ||
        candidate.settings?.dateFormat === 'MMM D, YYYY' ||
        candidate.settings?.dateFormat === 'YYYY-MM-DD'
          ? candidate.settings.dateFormat
          : DEFAULT_SETTINGS.dateFormat,
      showRwandaInflation:
        typeof candidate.settings?.showRwandaInflation === 'boolean'
          ? candidate.settings.showRwandaInflation
          : true,
      themeMode:
        candidate.settings?.themeMode === 'dark' || candidate.settings?.themeMode === 'light'
          ? candidate.settings.themeMode
          : 'light',
      taxSettings: normalizeTaxSettings(candidate.settings?.taxSettings),
    };

    return {
      data: {
        products: candidate.products,
        sales: candidate.sales,
        purchases: candidate.purchases,
        expenses: candidate.expenses,
        stockMovements: Array.isArray(candidate.stockMovements)
          ? candidate.stockMovements
          : [],
        employees: Array.isArray(candidate.employees) ? candidate.employees : [],
        salaryPayments: Array.isArray(candidate.salaryPayments) ? candidate.salaryPayments : [],
        taxRecords: Array.isArray(candidate.taxRecords) ? candidate.taxRecords : [],
        yearPlans: Array.isArray(candidate.yearPlans) ? candidate.yearPlans : [],
        debtors: Array.isArray(candidate.debtors) ? candidate.debtors : [],
        kanbanTasks: Array.isArray(candidate.kanbanTasks) ? candidate.kanbanTasks : [],
        settings,
      },
      error: null,
    };
  } catch {
    return {
      data: null,
      error: 'Could not parse JSON backup file. Ensure the file is valid JSON.',
    };
  }
}
