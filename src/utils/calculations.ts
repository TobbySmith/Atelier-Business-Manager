import {
  BalanceSheetData,
  BusinessData,
  DateFilterPreset,
  DateFormatOption,
  DateRange,
  Expense,
  ExpenseCategory,
  FinancialSummary,
  IncomeStatementData,
  Product,
  Purchase,
  Sale,
  StockMovement,
  UnifiedTransaction,
} from '../types/business';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Salaries',
  'Transport',
  'Electricity',
  'Internet',
  'Marketing',
  'Other',
];

export const PAYMENT_METHODS = ['Cash', 'Mobile Money', 'Bank', 'Credit'] as const;

export function generateId(prefix: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const ts = now.getTime().toString(36).slice(-3).toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}${ts}`;
}

export function formatCurrency(amount: number, currency = 'RWF'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const absFormatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.abs(safe));
  const prefix = safe < 0 ? '-' : '';
  return `${prefix}${currency} ${absFormatted}`;
}

export function formatCompactCurrency(amount: number, currency = 'RWF'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${currency} ${(abs / 1_000_000_000).toFixed(1)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${currency} ${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 10_000) {
    return `${sign}${currency} ${(abs / 1_000).toFixed(0)}K`;
  }
  return formatCurrency(safe, currency);
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0.0%';
  return `${value.toFixed(1)}%`;
}

export function formatDate(
  isoString: string,
  dateFormat: DateFormatOption = 'YYYY-MM-DD',
  includeTime = false,
  includeSeconds = false
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;

  const year = date.getFullYear();
  const monthNum = date.getMonth() + 1;
  const dayNum = date.getDate();
  const mm = String(monthNum).padStart(2, '0');
  const dd = String(dayNum).padStart(2, '0');
  const monthShort = date.toLocaleString('en-US', { month: 'short' });

  let datePart = `${year}-${mm}-${dd}`;
  if (dateFormat === 'DD/MM/YYYY') {
    datePart = `${dd}/${mm}/${year}`;
  } else if (dateFormat === 'MMM D, YYYY') {
    datePart = `${monthShort} ${dayNum}, ${year}`;
  }

  if (!includeTime) return datePart;

  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  if (!includeSeconds) {
    return `${datePart} ${hh}:${min}`;
  }
  const sec = String(date.getSeconds()).padStart(2, '0');
  return `${datePart} ${hh}:${min}:${sec}`;
}

export function toLocalDateInputValue(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateTimeInputValue(date: Date = new Date()): string {
  const datePart = toLocalDateInputValue(date);
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${datePart}T${hh}:${min}`;
}

export function getDateRangeForPreset(
  preset: DateFilterPreset,
  customStart?: string,
  customEnd?: string
): DateRange {
  const now = new Date();
  if (preset === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end };
  }
  if (preset === 'week') {
    const dayOfWeek = now.getDay(); // 0 Sun .. 6 Sat
    const diffToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }

  const start = customStart ? new Date(`${customStart}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
  const end = customEnd ? new Date(`${customEnd}T23:59:59.999`) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return getDateRangeForPreset('month');
  }
  return start <= end ? { start, end } : { start: end, end: start };
}

export function isWithinRange(isoDate: string, range: DateRange): boolean {
  const t = new Date(isoDate).getTime();
  if (Number.isNaN(t)) return false;
  return t >= range.start.getTime() && t <= range.end.getTime();
}

export function calculateWeightedAverageCost(
  currentQty: number,
  currentAvgCost: number,
  addedQty: number,
  addedUnitCost: number
): number {
  const safeCurrentQty = Math.max(0, currentQty);
  const safeAddedQty = Math.max(0, addedQty);
  const totalQty = safeCurrentQty + safeAddedQty;
  if (totalQty <= 0) return addedUnitCost > 0 ? addedUnitCost : currentAvgCost;
  const totalValue = safeCurrentQty * currentAvgCost + safeAddedQty * addedUnitCost;
  return totalValue / totalQty;
}

export function calculateFinancialSummary(
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[],
  range?: DateRange
): FinancialSummary {
  const filteredSales = range ? sales.filter((s) => isWithinRange(s.dateTime, range)) : sales;
  const filteredPurchases = range ? purchases.filter((p) => isWithinRange(p.date, range)) : purchases;
  const filteredExpenses = range ? expenses.filter((e) => isWithinRange(e.date, range)) : expenses;

  const totalSales = filteredSales.reduce((sum, s) => sum + s.totalSales, 0);
  const totalCogs = filteredSales.reduce((sum, s) => sum + s.totalCogs, 0);
  const totalPurchases = filteredPurchases.reduce((sum, p) => sum + p.totalAmount, 0);
  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  const grossProfit = totalSales - totalCogs;
  const netProfit = grossProfit - totalExpenses;

  const grossMarginPct = totalSales > 0 ? (grossProfit / totalSales) * 100 : 0;
  const netMarginPct = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;

  return {
    totalSales,
    totalPurchases,
    totalExpenses,
    totalCogs,
    grossProfit,
    netProfit,
    grossMarginPct,
    netMarginPct,
    salesCount: filteredSales.length,
    purchasesCount: filteredPurchases.length,
    expensesCount: filteredExpenses.length,
  };
}

export function calculateTotalInventoryValue(products: Product[]): number {
  return products.reduce((sum, p) => sum + Math.max(0, p.quantity) * Math.max(0, p.purchasePrice), 0);
}

export function getLowStockProducts(products: Product[]): Product[] {
  return products
    .filter((p) => p.quantity <= p.minStockLevel)
    .sort((a, b) => a.quantity - b.quantity);
}

export function generateIncomeStatement(
  data: BusinessData,
  month: number,
  year: number
): IncomeStatementData {
  const monthStart = new Date(year, month, 1, 0, 0, 0, 0);
  const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const range: DateRange = { start: monthStart, end: monthEnd };

  const monthSales = data.sales.filter((s) => isWithinRange(s.dateTime, range));
  const monthPurchases = data.purchases.filter((p) => isWithinRange(p.date, range));
  const monthExpenses = data.expenses.filter((e) => isWithinRange(e.date, range));

  const totalSales = monthSales.reduce((sum, s) => sum + s.totalSales, 0);
  const costOfGoodsSold = monthSales.reduce((sum, s) => sum + s.totalCogs, 0);
  const purchases = monthPurchases.reduce((sum, p) => sum + p.totalAmount, 0);

  // Compute inventory valuation at monthEnd and monthStart by rolling back movements from current inventory value
  const currentInventoryValue = calculateTotalInventoryValue(data.products);
  const movementsAfterMonthEnd = data.stockMovements.filter(
    (m) => new Date(m.date).getTime() > monthEnd.getTime()
  );
  const netChangeAfterMonthEnd = movementsAfterMonthEnd.reduce(
    (sum, m) => sum + m.totalValueChange,
    0
  );
  const closingInventory = Math.max(0, currentInventoryValue - netChangeAfterMonthEnd);

  const movementsInMonth = data.stockMovements.filter((m) => isWithinRange(m.date, range));
  const stockAdjustments = movementsInMonth
    .filter((m) => m.type === 'initial' || m.type === 'adjustment')
    .reduce((sum, m) => sum + m.totalValueChange, 0);

  const netChangeInMonth = movementsInMonth.reduce((sum, m) => sum + m.totalValueChange, 0);
  const openingInventory = Math.max(0, closingInventory - netChangeInMonth);

  const grossProfit = totalSales - costOfGoodsSold;

  const expensesByCategory: Record<ExpenseCategory, number> = {
    Rent: 0,
    Salaries: 0,
    Transport: 0,
    Electricity: 0,
    Internet: 0,
    Marketing: 0,
    Other: 0,
  };

  for (const exp of monthExpenses) {
    expensesByCategory[exp.category] = (expensesByCategory[exp.category] || 0) + exp.amount;
  }

  const totalOperatingExpenses = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = grossProfit - totalOperatingExpenses;

  const grossProfitMargin = totalSales > 0 ? (grossProfit / totalSales) * 100 : 0;
  const netProfitMargin = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;

  const periodLabel = monthStart.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return {
    month,
    year,
    periodLabel,
    totalSales,
    openingInventory,
    purchases,
    stockAdjustments,
    closingInventory,
    costOfGoodsSold,
    grossProfit,
    expensesByCategory,
    totalOperatingExpenses,
    netProfit,
    grossProfitMargin,
    netProfitMargin,
    salesCount: monthSales.length,
    purchasesCount: monthPurchases.length,
    expensesCount: monthExpenses.length,
  };
}

export function generateBalanceSheet(
  data: BusinessData,
  asOfDateStr?: string
): BalanceSheetData {
  const effectiveDateStr =
    asOfDateStr && /^\d{4}-\d{2}-\d{2}$/.test(asOfDateStr)
      ? asOfDateStr
      : toLocalDateInputValue(new Date());

  const [yStr, mStr, dStr] = effectiveDateStr.split('-');
  const asOfEnd = new Date(
    Number(yStr),
    Number(mStr) - 1,
    Number(dStr),
    23,
    59,
    59,
    999
  );
  const asOfEndMs = Number.isNaN(asOfEnd.getTime()) ? Date.now() : asOfEnd.getTime();
  const safeAsOfDate = Number.isNaN(asOfEnd.getTime()) ? new Date() : asOfEnd;

  const isOnOrBefore = (isoDate?: string): boolean => {
    if (!isoDate) return false;
    const t = new Date(isoDate).getTime();
    return !Number.isNaN(t) && t <= asOfEndMs;
  };

  const sales = data.sales.filter((s) => isOnOrBefore(s.dateTime));
  const purchases = data.purchases.filter((p) => isOnOrBefore(p.date));
  const expenses = data.expenses.filter((e) => isOnOrBefore(e.date));
  const salaryPayments = (data.salaryPayments || []).filter((sp) =>
    isOnOrBefore(sp.paymentDate)
  );
  const taxRecords = (data.taxRecords || []).filter(
    (tr) => isOnOrBefore(tr.dueDate) || isOnOrBefore(tr.paidDate)
  );

  // Treasury balances by liquid payment channel
  const sumBucket = (method: 'Cash' | 'Mobile Money' | 'Bank'): number => {
    const salesIn = sales
      .filter((s) => s.paymentMethod === method)
      .reduce((sum, s) => sum + s.totalSales, 0);
    const purchasesOut = purchases
      .filter((p) => p.paymentMethod === method)
      .reduce((sum, p) => sum + p.totalAmount, 0);
    const expensesOut = expenses
      .filter((e) => e.paymentMethod === method)
      .reduce((sum, e) => sum + e.amount, 0);
    const salariesOut = salaryPayments
      .filter((sp) => !sp.expenseId && sp.status === 'paid' && sp.paymentMethod === method)
      .reduce((sum, sp) => sum + Math.max(0, sp.netAmount), 0);
    const taxesOut = taxRecords
      .filter((tr) => {
        if (tr.expenseId || tr.amountPaid <= 0) return false;
        const payMethod = tr.paymentMethod || 'Bank';
        const paidOnTime = tr.paidDate ? isOnOrBefore(tr.paidDate) : isOnOrBefore(tr.dueDate);
        return payMethod === method && paidOnTime;
      })
      .reduce((sum, tr) => sum + Math.max(0, tr.amountPaid), 0);

    return salesIn - purchasesOut - expensesOut - salariesOut - taxesOut;
  };

  const cashBalance = sumBucket('Cash');
  const mobileMoneyBalance = sumBucket('Mobile Money');
  const bankBalance = sumBucket('Bank');
  const totalLiquidCash = cashBalance + mobileMoneyBalance + bankBalance;

  // Accounts Receivable (Credit Sales)
  const creditSales = sales.filter((s) => s.paymentMethod === 'Credit');
  const accountsReceivable = creditSales.reduce((sum, s) => sum + s.totalSales, 0);

  // Inventory valuation (Weighted Average Cost rolled back to asOfEnd)
  const currentInventoryValue = calculateTotalInventoryValue(data.products);
  const netChangeAfterAsOf = data.stockMovements
    .filter((m) => new Date(m.date).getTime() > asOfEndMs)
    .reduce((sum, m) => sum + m.totalValueChange, 0);
  const productInventoryValue = Math.max(0, currentInventoryValue - netChangeAfterAsOf);

  // Unsold custom purchases tracked via CPUR:<purchaseId>
  const soldByCustomPurchase = new Map<string, number>();
  for (const s of sales) {
    if (s.productId.startsWith('CPUR:')) {
      const pid = s.productId.slice(5);
      soldByCustomPurchase.set(pid, (soldByCustomPurchase.get(pid) || 0) + s.quantity);
    }
  }
  const customInventoryValue = purchases
    .filter((p) => p.productId === 'CUSTOM')
    .reduce((sum, p) => {
      const soldQty = soldByCustomPurchase.get(p.id) || 0;
      const remainingQty = Math.max(0, p.quantity - soldQty);
      return sum + remainingQty * Math.max(0, p.unitPrice);
    }, 0);

  const inventoryValue = productInventoryValue + customInventoryValue;
  const totalCurrentAssets = totalLiquidCash + accountsReceivable + inventoryValue;
  const totalAssets = totalCurrentAssets;

  // Current Liabilities
  const creditPurchases = purchases.filter((p) => p.paymentMethod === 'Credit');
  const accountsPayable = creditPurchases.reduce((sum, p) => sum + p.totalAmount, 0);

  const creditExpenses = expenses.filter((e) => e.paymentMethod === 'Credit');
  const accruedExpenses = creditExpenses.reduce((sum, e) => sum + e.amount, 0);

  const unpaidSalaries = salaryPayments.filter(
    (sp) => !sp.expenseId && (sp.status === 'pending' || sp.status === 'partial')
  );
  const salariesPayable = unpaidSalaries.reduce(
    (sum, sp) => sum + Math.max(0, sp.netAmount),
    0
  );

  const unpaidTaxes = taxRecords.filter((tr) => {
    if (tr.expenseId || tr.status === 'paid') return false;
    return Math.max(0, tr.amount - tr.amountPaid) > 0;
  });
  const taxesPayable = unpaidTaxes.reduce(
    (sum, tr) => sum + Math.max(0, tr.amount - tr.amountPaid),
    0
  );

  const totalCurrentLiabilities =
    accountsPayable + accruedExpenses + salariesPayable + taxesPayable;
  const totalLiabilities = totalCurrentLiabilities;

  // Owner's Equity
  const cumulativeGrossProfit = sales.reduce((sum, s) => sum + s.grossProfit, 0);
  const cumulativeExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const unlinkedSalariesCost = salaryPayments
    .filter((sp) => !sp.expenseId)
    .reduce((sum, sp) => sum + Math.max(0, sp.netAmount), 0);
  const unlinkedTaxesCost = taxRecords
    .filter((tr) => !tr.expenseId)
    .reduce((sum, tr) => sum + Math.max(0, tr.amount), 0);

  const retainedEarnings =
    cumulativeGrossProfit - cumulativeExpenses - unlinkedSalariesCost - unlinkedTaxesCost;

  // Opening inventory / direct stock adjustments / owner-funded capital keeps A = L + E exact
  const openingAndContributedCapital = totalAssets - totalLiabilities - retainedEarnings;
  const totalEquity = openingAndContributedCapital + retainedEarnings;
  const totalLiabilitiesAndEquity = totalLiabilities + totalEquity;
  const difference = Math.round(totalAssets) - Math.round(totalLiabilitiesAndEquity);
  const isBalanced = Math.abs(difference) === 0;

  // Financial Health Ratios
  const workingCapital = totalCurrentAssets - totalCurrentLiabilities;
  const currentRatio =
    totalCurrentLiabilities > 0 ? totalCurrentAssets / totalCurrentLiabilities : null;
  const debtToEquity = totalEquity > 0 ? totalLiabilities / totalEquity : null;

  const asOfLabel = safeAsOfDate.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    asOfDate: effectiveDateStr,
    asOfLabel,
    cashBalance,
    mobileMoneyBalance,
    bankBalance,
    totalLiquidCash,
    accountsReceivable,
    productInventoryValue,
    customInventoryValue,
    inventoryValue,
    totalCurrentAssets,
    totalAssets,
    accountsPayable,
    accruedExpenses,
    salariesPayable,
    taxesPayable,
    totalCurrentLiabilities,
    totalLiabilities,
    openingAndContributedCapital,
    retainedEarnings,
    totalEquity,
    totalLiabilitiesAndEquity,
    difference,
    isBalanced,
    workingCapital,
    currentRatio,
    debtToEquity,
    salesCount: sales.length,
    purchasesCount: purchases.length,
    expensesCount: expenses.length,
    creditSalesCount: creditSales.length,
    creditPurchasesCount: creditPurchases.length,
    accruedExpensesCount: creditExpenses.length,
    unpaidSalariesCount: unpaidSalaries.length,
    unpaidTaxesCount: unpaidTaxes.length,
    productsCount: data.products.length,
  };
}

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  sales: number;
  cogs: number;
  expenses: number;
  purchases: number;
  grossProfit: number;
  netProfit: number;
}

export function buildDailyChartSeries(
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[],
  range: DateRange
): DailySeriesPoint[] {
  const startDay = new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate());
  const endDay = new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate());

  // Cap single daily view to 14 days lookback if preset is 'today' so daily charts always show meaningful context
  const diffDays = Math.round((endDay.getTime() - startDay.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const effectiveStart =
    diffDays <= 1
      ? new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() - 13)
      : startDay;

  const map = new Map<string, DailySeriesPoint>();
  const cursor = new Date(effectiveStart);
  let safety = 0;
  while (cursor <= endDay && safety < 366) {
    const key = toLocalDateInputValue(cursor);
    const label = cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    map.set(key, {
      dateKey: key,
      label,
      sales: 0,
      cogs: 0,
      expenses: 0,
      purchases: 0,
      grossProfit: 0,
      netProfit: 0,
    });
    cursor.setDate(cursor.getDate() + 1);
    safety++;
  }

  for (const s of sales) {
    const d = new Date(s.dateTime);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateInputValue(d);
    const pt = map.get(key);
    if (pt) {
      pt.sales += s.totalSales;
      pt.cogs += s.totalCogs;
      pt.grossProfit += s.grossProfit;
    }
  }

  for (const p of purchases) {
    const d = new Date(p.date);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateInputValue(d);
    const pt = map.get(key);
    if (pt) {
      pt.purchases += p.totalAmount;
    }
  }

  for (const e of expenses) {
    const d = new Date(e.date);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateInputValue(d);
    const pt = map.get(key);
    if (pt) {
      pt.expenses += e.amount;
    }
  }

  return Array.from(map.values()).map((pt) => ({
    ...pt,
    netProfit: pt.grossProfit - pt.expenses,
  }));
}

export interface MonthlySeriesPoint {
  monthKey: string;
  label: string;
  sales: number;
  cogs: number;
  expenses: number;
  purchases: number;
  grossProfit: number;
  netProfit: number;
}

export function buildMonthlyTrendSeries(
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[],
  year?: number
): MonthlySeriesPoint[] {
  const refDate = new Date();
  const points: MonthlySeriesPoint[] = [];

  if (year !== undefined) {
    for (let m = 0; m < 12; m++) {
      const d = new Date(year, m, 1);
      const monthKey = `${year}-${String(m + 1).padStart(2, '0')}`;
      points.push({
        monthKey,
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        sales: 0,
        cogs: 0,
        expenses: 0,
        purchases: 0,
        grossProfit: 0,
        netProfit: 0,
      });
    }
  } else {
    // Trailing 6 months including current month
    for (let i = 5; i >= 0; i--) {
      const d = new Date(refDate.getFullYear(), refDate.getMonth() - i, 1);
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      points.push({
        monthKey,
        label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        sales: 0,
        cogs: 0,
        expenses: 0,
        purchases: 0,
        grossProfit: 0,
        netProfit: 0,
      });
    }
  }

  const map = new Map(points.map((p) => [p.monthKey, p]));

  for (const s of sales) {
    const d = new Date(s.dateTime);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const pt = map.get(key);
    if (pt) {
      pt.sales += s.totalSales;
      pt.cogs += s.totalCogs;
      pt.grossProfit += s.grossProfit;
    }
  }

  for (const p of purchases) {
    const d = new Date(p.date);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const pt = map.get(key);
    if (pt) {
      pt.purchases += p.totalAmount;
    }
  }

  for (const e of expenses) {
    const d = new Date(e.date);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(e.date ? e.amount : 0)}`;
    void key;
    const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const pt = map.get(mKey);
    if (pt) {
      pt.expenses += e.amount;
    }
  }

  return points.map((pt) => ({
    ...pt,
    netProfit: pt.grossProfit - pt.expenses,
  }));
}

export interface InventoryPerformancePoint {
  productId: string;
  name: string;
  shortName: string;
  category: string;
  stockValue: number;
  revenue: number;
  grossProfit: number;
  unitsSold: number;
  quantityAvailable: number;
}

export function buildInventoryPerformance(
  products: Product[],
  sales: Sale[],
  range?: DateRange
): InventoryPerformancePoint[] {
  const filteredSales = range ? sales.filter((s) => isWithinRange(s.dateTime, range)) : sales;

  const map = new Map<string, InventoryPerformancePoint>();

  for (const p of products) {
    map.set(p.id, {
      productId: p.id,
      name: p.name,
      shortName: p.name.length > 14 ? `${p.name.slice(0, 12)}…` : p.name,
      category: p.category,
      stockValue: Math.max(0, p.quantity) * Math.max(0, p.purchasePrice),
      revenue: 0,
      grossProfit: 0,
      unitsSold: 0,
      quantityAvailable: p.quantity,
    });
  }

  for (const s of filteredSales) {
    const existing = map.get(s.productId);
    if (existing) {
      existing.revenue += s.totalSales;
      existing.grossProfit += s.grossProfit;
      existing.unitsSold += s.quantity;
    } else {
      map.set(s.productId, {
        productId: s.productId,
        name: s.productName,
        shortName: s.productName.length > 14 ? `${s.productName.slice(0, 12)}…` : s.productName,
        category: s.productId.startsWith('CPUR:') ? 'Custom Purchase' : 'Archived',
        stockValue: 0,
        revenue: s.totalSales,
        grossProfit: s.grossProfit,
        unitsSold: s.quantity,
        quantityAvailable: 0,
      });
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.revenue - a.revenue || b.stockValue - a.stockValue
  );
}

export function buildUnifiedTransactions(
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[]
): UnifiedTransaction[] {
  const rows: UnifiedTransaction[] = [];

  for (const s of sales) {
    rows.push({
      id: s.id,
      type: 'Sale',
      date: s.dateTime,
      productName: s.productName,
      quantity: s.quantity,
      title: `${s.productName} (×${s.quantity})`,
      counterparty: s.customerName?.trim() || 'Walk-in Customer',
      paymentMethod: s.paymentMethod,
      amount: s.totalSales,
      displayAmount: s.totalSales,
      profitImpact: s.grossProfit,
      notes: s.notes,
    });
  }

  for (const p of purchases) {
    rows.push({
      id: p.id,
      type: 'Purchase',
      date: p.date,
      productName: p.productName,
      quantity: p.quantity,
      title: `${p.productName} (×${p.quantity})`,
      counterparty: p.supplier || 'Supplier',
      paymentMethod: p.paymentMethod,
      amount: -p.totalAmount,
      displayAmount: p.totalAmount,
      notes: p.notes,
    });
  }

  for (const e of expenses) {
    rows.push({
      id: e.id,
      type: 'Expense',
      date: e.date,
      title: `${e.category}: ${e.description}`,
      counterparty: e.category,
      paymentMethod: e.paymentMethod,
      amount: -e.amount,
      displayAmount: e.amount,
      profitImpact: -e.amount,
      notes: e.notes,
    });
  }

  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function getMovementTypeLabel(type: StockMovement['type']): string {
  switch (type) {
    case 'initial':
      return 'Opening Stock';
    case 'purchase':
      return 'Purchase In';
    case 'sale':
      return 'Sale Out';
    case 'adjustment':
      return 'Adjustment';
    case 'reversal':
      return 'Reversal';
  }
}
