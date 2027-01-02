import type { BusinessData, BusinessSettings } from '../types/business.ts';

export type SyncCollection =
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
  | 'kanbanTasks';

export type PendingMutationOp =
  | {
      kind: 'upsert';
      collection: SyncCollection;
      id: string;
      timestamp: number;
    }
  | {
      kind: 'delete';
      collection: SyncCollection;
      id: string;
      timestamp: number;
    }
  | {
      kind: 'settings';
      fields: Partial<BusinessSettings>;
      timestamp: number;
    }
  | {
      kind: 'replace-all';
      timestamp: number;
    };

export const PENDING_OPS_STORAGE_KEY = 'rafotech_pending_ops_v1';

export function loadPendingOps(): PendingMutationOp[] {
  try {
    const raw = window.localStorage.getItem(PENDING_OPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingMutationOp[]) : [];
  } catch {
    return [];
  }
}

function coalesceOps(ops: PendingMutationOp[]): PendingMutationOp[] {
  const result: PendingMutationOp[] = [];
  for (const op of ops) {
    if (op.kind === 'replace-all') {
      result.length = 0;
      result.push(op);
      continue;
    }
    if (op.kind === 'settings') {
      const existingIdx = result.findIndex((r) => r.kind === 'settings');
      if (existingIdx >= 0) {
        const prev = result[existingIdx] as Extract<PendingMutationOp, { kind: 'settings' }>;
        result[existingIdx] = {
          kind: 'settings',
          fields: { ...prev.fields, ...op.fields },
          timestamp: op.timestamp,
        };
      } else {
        result.push(op);
      }
      continue;
    }
    const existingIdx = result.findIndex(
      (r) =>
        (r.kind === 'upsert' || r.kind === 'delete') &&
        r.collection === op.collection &&
        r.id === op.id
    );
    if (existingIdx >= 0) {
      result.splice(existingIdx, 1);
    }
    result.push(op);
  }
  return result;
}

export function savePendingOps(ops: PendingMutationOp[]): PendingMutationOp[] {
  const compacted = coalesceOps(ops);
  try {
    if (compacted.length === 0) {
      window.localStorage.removeItem(PENDING_OPS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_OPS_STORAGE_KEY, JSON.stringify(compacted));
    }
  } catch {
    // ignore storage quota errors
  }
  return compacted;
}

export function appendPendingOps(newOps: PendingMutationOp[]): PendingMutationOp[] {
  if (newOps.length === 0) return loadPendingOps();
  return savePendingOps([...loadPendingOps(), ...newOps]);
}

export function clearPendingOps(): void {
  try {
    window.localStorage.removeItem(PENDING_OPS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getPendingOpsCount(): number {
  return loadPendingOps().length;
}

export type DeletedTombstones = Record<string, number>;

export function isBusinessDataEmpty(d: BusinessData): boolean {
  return (
    d.products.length === 0 &&
    d.sales.length === 0 &&
    d.purchases.length === 0 &&
    d.expenses.length === 0 &&
    (d.employees?.length || 0) === 0 &&
    (d.salaryPayments?.length || 0) === 0 &&
    (d.taxRecords?.length || 0) === 0 &&
    (d.yearPlans?.length || 0) === 0 &&
    (d.debtors?.length || 0) === 0 &&
    (d.kanbanTasks?.length || 0) === 0
  );
}

function mergeSettingsPreserveCustom(
  primary: BusinessSettings,
  secondary: BusinessSettings
): BusinessSettings {
  const isDefaultName = (name?: string) =>
    !name || name === 'Rafotech' || name === 'Daily Business Manager';

  return {
    ...primary,
    businessName: !isDefaultName(primary.businessName)
      ? primary.businessName
      : !isDefaultName(secondary.businessName)
      ? secondary.businessName
      : 'Rafotech',
    logoDataUrl: primary.logoDataUrl || secondary.logoDataUrl || null,
    currency: primary.currency || secondary.currency || 'RWF',
    dateFormat: primary.dateFormat || secondary.dateFormat || 'YYYY-MM-DD',
    showRwandaInflation:
      typeof primary.showRwandaInflation === 'boolean'
        ? primary.showRwandaInflation
        : typeof secondary.showRwandaInflation === 'boolean'
        ? secondary.showRwandaInflation
        : true,
    themeMode:
      primary.themeMode === 'dark' || primary.themeMode === 'light'
        ? primary.themeMode
        : secondary.themeMode === 'dark' || secondary.themeMode === 'light'
        ? secondary.themeMode
        : 'light',
    taxSettings: primary.taxSettings || secondary.taxSettings,
  };
}

function mergeAdditionsById<T extends { id: string }>(
  primary: T[],
  additions: T[],
  tombstones?: DeletedTombstones,
  collection?: SyncCollection
): { items: T[]; addedCount: number } {
  const seen = new Set(primary.map((item) => item.id));
  const extra = additions.filter((item) => {
    if (seen.has(item.id)) return false;
    if (tombstones && collection && tombstones[`${collection}:${item.id}`]) {
      return false;
    }
    return true;
  });
  return {
    items: extra.length > 0 ? [...extra, ...primary] : [...primary],
    addedCount: extra.length,
  };
}

/**
 * Returns true if `localData` contains any record IDs absent from `serverData`
 * (ignoring records explicitly tombstoned as deleted on the server).
 */
export function hasLocalAdditionsAbsentFromServer(
  serverData: BusinessData,
  localData: BusinessData,
  tombstones?: DeletedTombstones
): boolean {
  const collections: SyncCollection[] = [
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
    const serverArr = Array.isArray(serverData[col]) ? (serverData[col] as Array<{ id: string }>) : [];
    const localArr = Array.isArray(localData[col]) ? (localData[col] as Array<{ id: string }>) : [];
    const serverIds = new Set(serverArr.map((x) => x.id));
    for (const item of localArr) {
      if (serverIds.has(item.id)) continue;
      if (tombstones && tombstones[`${col}:${item.id}`]) continue;
      return true;
    }
  }
  return false;
}

/**
 * Non-destructive union merge of two BusinessData snapshots (e.g. importing a
 * mobile JSON backup into the desktop app without overwriting desktop records).
 * Records in `incomingData` take precedence for matching IDs.
 */
export function mergeBusinessData(
  baseData: BusinessData,
  incomingData: BusinessData,
  tombstones?: DeletedTombstones
): BusinessData {
  const mergePreferIncoming = <T extends { id: string }>(
    base: T[],
    incoming: T[],
    collection: SyncCollection
  ): T[] => {
    const map = new Map<string, T>();
    for (const item of base) {
      map.set(item.id, item);
    }
    for (const item of incoming) {
      if (tombstones && tombstones[`${collection}:${item.id}`] && !map.has(item.id)) {
        continue;
      }
      map.set(item.id, item);
    }
    const result: T[] = [];
    const pushed = new Set<string>();
    for (const item of incoming) {
      if (pushed.has(item.id)) continue;
      const val = map.get(item.id);
      if (val) {
        result.push(val);
        pushed.add(item.id);
      }
    }
    for (const item of base) {
      if (pushed.has(item.id)) continue;
      const val = map.get(item.id);
      if (val) {
        result.push(val);
        pushed.add(item.id);
      }
    }
    return result;
  };

  return {
    products: mergePreferIncoming(baseData.products, incomingData.products, 'products'),
    sales: mergePreferIncoming(baseData.sales, incomingData.sales, 'sales'),
    purchases: mergePreferIncoming(baseData.purchases, incomingData.purchases, 'purchases'),
    expenses: mergePreferIncoming(baseData.expenses, incomingData.expenses, 'expenses'),
    stockMovements: mergePreferIncoming(
      baseData.stockMovements,
      incomingData.stockMovements,
      'stockMovements'
    ),
    employees: mergePreferIncoming(
      baseData.employees || [],
      incomingData.employees || [],
      'employees'
    ),
    salaryPayments: mergePreferIncoming(
      baseData.salaryPayments || [],
      incomingData.salaryPayments || [],
      'salaryPayments'
    ),
    taxRecords: mergePreferIncoming(
      baseData.taxRecords || [],
      incomingData.taxRecords || [],
      'taxRecords'
    ),
    yearPlans: mergePreferIncoming(
      baseData.yearPlans || [],
      incomingData.yearPlans || [],
      'yearPlans'
    ),
    debtors: mergePreferIncoming(
      baseData.debtors || [],
      incomingData.debtors || [],
      'debtors'
    ),
    kanbanTasks: mergePreferIncoming(
      baseData.kanbanTasks || [],
      incomingData.kanbanTasks || [],
      'kanbanTasks'
    ),
    settings: mergeSettingsPreserveCustom(incomingData.settings, baseData.settings),
  };
}

/**
 * Reconciles authoritative server/database state with offline mutations performed
 * on an installed app before connectivity returned. Preserves edits, deletions,
 * settings updates, and concurrent creations across devices without resurrecting
 * deleted records.
 */
export function reconcileBusinessData(
  serverData: BusinessData,
  localData: BusinessData,
  ops: PendingMutationOp[],
  tombstones?: DeletedTombstones
): BusinessData {
  if (ops.length === 0) {
    const products = mergeAdditionsById(serverData.products, localData.products, tombstones, 'products');
    const sales = mergeAdditionsById(serverData.sales, localData.sales, tombstones, 'sales');
    const purchases = mergeAdditionsById(serverData.purchases, localData.purchases, tombstones, 'purchases');
    const expenses = mergeAdditionsById(serverData.expenses, localData.expenses, tombstones, 'expenses');
    const stockMovements = mergeAdditionsById(
      serverData.stockMovements,
      localData.stockMovements,
      tombstones,
      'stockMovements'
    );
    const employees = mergeAdditionsById(
      serverData.employees || [],
      localData.employees || [],
      tombstones,
      'employees'
    );
    const salaryPayments = mergeAdditionsById(
      serverData.salaryPayments || [],
      localData.salaryPayments || [],
      tombstones,
      'salaryPayments'
    );
    const taxRecords = mergeAdditionsById(
      serverData.taxRecords || [],
      localData.taxRecords || [],
      tombstones,
      'taxRecords'
    );
    const yearPlans = mergeAdditionsById(
      serverData.yearPlans || [],
      localData.yearPlans || [],
      tombstones,
      'yearPlans'
    );
    const debtors = mergeAdditionsById(
      serverData.debtors || [],
      localData.debtors || [],
      tombstones,
      'debtors'
    );
    const kanbanTasks = mergeAdditionsById(
      serverData.kanbanTasks || [],
      localData.kanbanTasks || [],
      tombstones,
      'kanbanTasks'
    );
    return {
      products: products.items,
      sales: sales.items,
      purchases: purchases.items,
      expenses: expenses.items,
      stockMovements: stockMovements.items,
      employees: employees.items,
      salaryPayments: salaryPayments.items,
      taxRecords: taxRecords.items,
      yearPlans: yearPlans.items,
      debtors: debtors.items,
      kanbanTasks: kanbanTasks.items,
      settings: mergeSettingsPreserveCustom(serverData.settings, localData.settings),
    };
  }

  const hasReplaceAll = ops.some((op) => op.kind === 'replace-all');
  if (hasReplaceAll) {
    return {
      products: [...localData.products],
      sales: [...localData.sales],
      purchases: [...localData.purchases],
      expenses: [...localData.expenses],
      stockMovements: [...localData.stockMovements],
      employees: [...(localData.employees || [])],
      salaryPayments: [...(localData.salaryPayments || [])],
      taxRecords: [...(localData.taxRecords || [])],
      yearPlans: [...(localData.yearPlans || [])],
      debtors: [...(localData.debtors || [])],
      kanbanTasks: [...(localData.kanbanTasks || [])],
      settings: { ...localData.settings },
    };
  }

  // First preserve any unsynced local additions absent from server (not tombstoned)
  const next: BusinessData = {
    products: mergeAdditionsById(serverData.products, localData.products, tombstones, 'products').items,
    sales: mergeAdditionsById(serverData.sales, localData.sales, tombstones, 'sales').items,
    purchases: mergeAdditionsById(serverData.purchases, localData.purchases, tombstones, 'purchases').items,
    expenses: mergeAdditionsById(serverData.expenses, localData.expenses, tombstones, 'expenses').items,
    stockMovements: mergeAdditionsById(
      serverData.stockMovements,
      localData.stockMovements,
      tombstones,
      'stockMovements'
    ).items,
    employees: mergeAdditionsById(
      serverData.employees || [],
      localData.employees || [],
      tombstones,
      'employees'
    ).items,
    salaryPayments: mergeAdditionsById(
      serverData.salaryPayments || [],
      localData.salaryPayments || [],
      tombstones,
      'salaryPayments'
    ).items,
    taxRecords: mergeAdditionsById(
      serverData.taxRecords || [],
      localData.taxRecords || [],
      tombstones,
      'taxRecords'
    ).items,
    yearPlans: mergeAdditionsById(
      serverData.yearPlans || [],
      localData.yearPlans || [],
      tombstones,
      'yearPlans'
    ).items,
    debtors: mergeAdditionsById(
      serverData.debtors || [],
      localData.debtors || [],
      tombstones,
      'debtors'
    ).items,
    kanbanTasks: mergeAdditionsById(
      serverData.kanbanTasks || [],
      localData.kanbanTasks || [],
      tombstones,
      'kanbanTasks'
    ).items,
    settings: mergeSettingsPreserveCustom(serverData.settings, localData.settings),
  };

  for (const op of ops) {
    if (op.kind === 'settings') {
      next.settings = {
        ...next.settings,
        ...op.fields,
      };
      continue;
    }

    if (op.kind === 'delete') {
      const targetList = (next[op.collection] || []) as Array<{ id: string }>;
      (next[op.collection] as Array<{ id: string }>) = targetList.filter(
        (item) => item.id !== op.id
      );
      continue;
    }

    if (op.kind === 'upsert') {
      const localList = (localData[op.collection] || []) as Array<{ id: string }>;
      const localRecord = localList.find((item) => item.id === op.id);
      if (!localRecord) continue;

      const serverList = (next[op.collection] || []) as Array<{ id: string }>;
      const existingIdx = serverList.findIndex((item) => item.id === op.id);
      if (existingIdx >= 0) {
        serverList[existingIdx] = localRecord;
      } else {
        serverList.unshift(localRecord);
      }
      (next[op.collection] as Array<{ id: string }>) = serverList;
    }
  }

  return next;
}
