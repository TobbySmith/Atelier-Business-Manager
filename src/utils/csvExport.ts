import {
  BusinessData,
  DateFormatOption,
  DateRange,
  Expense,
  IncomeStatementData,
  Product,
  Purchase,
  Sale,
  StockMovement,
  UnifiedTransaction,
} from '../types/business';
import {
  buildDailyChartSeries,
  buildUnifiedTransactions,
  EXPENSE_CATEGORIES,
  formatDate,
  getDateRangeForPreset,
  getMovementTypeLabel,
  toLocalDateInputValue,
} from './calculations';
import { triggerFileDownload } from './fileDownload';

type CsvCell = string | number | boolean | null | undefined;

function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function getMonthSlug(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getRealTimeFileSlug(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}_${hh}-${min}-${sec}`;
}

export function getRealTimeTimestamp(dateFormat: DateFormatOption = 'YYYY-MM-DD'): string {
  return formatDate(new Date().toISOString(), dateFormat, true, true);
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: CsvCell[][]
): void {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  const csvContent = [headerLine, ...bodyLines].join('\r\n');
  // UTF-8 BOM for seamless Excel compatibility
  const bom = '\uFEFF';
  triggerFileDownload(filename, `${bom}${csvContent}`, 'text/csv;charset=utf-8');
}

export function exportSalesCsv(
  sales: Sale[],
  dateFormat: DateFormatOption,
  currency: string,
  filenameSlug = getRealTimeFileSlug()
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const headers = [
    'Transaction ID',
    'Date & Time',
    'Product ID',
    'Product Name',
    'Quantity Sold',
    `Selling Price (${currency})`,
    `Total Sales (${currency})`,
    `Cost Price (${currency})`,
    `Total COGS (${currency})`,
    `Gross Profit (${currency})`,
    'Payment Method',
    'Customer Name',
    'Notes',
    'Exported At (Real-Time)',
  ];

  const rows = sales.map((s) => [
    s.id,
    formatDate(s.dateTime, dateFormat, true, true),
    s.productId,
    s.productName,
    s.quantity,
    Math.round(s.sellingPrice),
    Math.round(s.totalSales),
    Math.round(s.costPrice),
    Math.round(s.totalCogs),
    Math.round(s.grossProfit),
    s.paymentMethod,
    s.customerName || '',
    s.notes || '',
    exportedAt,
  ]);

  downloadCsv(`sales_${filenameSlug}.csv`, headers, rows);
}

export function exportPurchasesCsv(
  purchases: Purchase[],
  dateFormat: DateFormatOption,
  currency: string,
  filenameSlug = getRealTimeFileSlug()
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const headers = [
    'Purchase ID',
    'Date & Time',
    'Supplier',
    'Product ID',
    'Product Name',
    'Quantity Purchased',
    `Unit Purchase Price (${currency})`,
    `Total Purchase Amount (${currency})`,
    'Payment Method',
    'Notes',
    'Exported At (Real-Time)',
  ];

  const rows = purchases.map((p) => [
    p.id,
    formatDate(p.date, dateFormat, true, true),
    p.supplier,
    p.productId,
    p.productName,
    p.quantity,
    Math.round(p.unitPrice),
    Math.round(p.totalAmount),
    p.paymentMethod,
    p.notes || '',
    exportedAt,
  ]);

  downloadCsv(`purchases_${filenameSlug}.csv`, headers, rows);
}

export function exportExpensesCsv(
  expenses: Expense[],
  dateFormat: DateFormatOption,
  currency: string,
  filenameSlug = getRealTimeFileSlug()
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const headers = [
    'Expense ID',
    'Date & Time',
    'Category',
    'Description',
    `Amount (${currency})`,
    'Payment Method',
    'Notes',
    'Exported At (Real-Time)',
  ];

  const rows = expenses.map((e) => [
    e.id,
    formatDate(e.date, dateFormat, true, true),
    e.category,
    e.description,
    Math.round(e.amount),
    e.paymentMethod,
    e.notes || '',
    exportedAt,
  ]);

  downloadCsv(`expenses_${filenameSlug}.csv`, headers, rows);
}

export function exportInventoryCsv(
  products: Product[],
  dateFormat: DateFormatOption,
  currency: string,
  filenameSlug = getRealTimeFileSlug()
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const headers = [
    'Product ID',
    'Product Name',
    'Category',
    `Average Purchase Price (${currency})`,
    `Selling Price (${currency})`,
    'Quantity Available',
    'Minimum Stock Level',
    `Inventory Value (${currency})`,
    'Stock Status',
    'Supplier',
    'Date Added',
    'Exported At (Real-Time)',
  ];

  const rows = products.map((p) => [
    p.id,
    p.name,
    p.category,
    Math.round(p.purchasePrice),
    Math.round(p.sellingPrice),
    p.quantity,
    p.minStockLevel,
    Math.round(Math.max(0, p.quantity) * Math.max(0, p.purchasePrice)),
    p.quantity <= 0 ? 'Out of Stock' : p.quantity <= p.minStockLevel ? 'Low Stock' : 'In Stock',
    p.supplier,
    formatDate(p.dateAdded, dateFormat, true, true),
    exportedAt,
  ]);

  downloadCsv(`inventory_${filenameSlug}.csv`, headers, rows);
}

export function exportStockMovementsCsv(
  movements: StockMovement[],
  dateFormat: DateFormatOption,
  currency: string,
  filenameSlug = getRealTimeFileSlug()
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const headers = [
    'Movement ID',
    'Date & Time',
    'Product ID',
    'Product Name',
    'Movement Type',
    'Quantity Change',
    `Unit Cost (${currency})`,
    `Value Change (${currency})`,
    'Balance After',
    'Reference ID',
    'Notes',
    'Exported At (Real-Time)',
  ];

  const rows = movements.map((m) => [
    m.id,
    formatDate(m.date, dateFormat, true, true),
    m.productId,
    m.productName,
    getMovementTypeLabel(m.type),
    m.quantityChange,
    Math.round(m.unitCost),
    Math.round(m.totalValueChange),
    m.balanceAfter,
    m.referenceId,
    m.notes || '',
    exportedAt,
  ]);

  downloadCsv(`stock_movements_${filenameSlug}.csv`, headers, rows);
}

export function exportDailySummaryCsv(
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[],
  currency: string,
  startDateStr?: string,
  endDateStr?: string,
  dateFormat: DateFormatOption = 'YYYY-MM-DD'
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const range =
    startDateStr && endDateStr
      ? getDateRangeForPreset('custom', startDateStr, endDateStr)
      : getDateRangeForPreset('month');

  const series = buildDailyChartSeries(sales, purchases, expenses, range);

  // Aggregate per-day product names & quantities sold/purchased
  const soldByDay = new Map<string, Map<string, number>>();
  for (const s of sales) {
    const key = toLocalDateInputValue(new Date(s.dateTime));
    if (!soldByDay.has(key)) soldByDay.set(key, new Map());
    const prodMap = soldByDay.get(key)!;
    prodMap.set(s.productName, (prodMap.get(s.productName) || 0) + s.quantity);
  }

  const boughtByDay = new Map<string, Map<string, number>>();
  for (const p of purchases) {
    const key = toLocalDateInputValue(new Date(p.date));
    if (!boughtByDay.has(key)) boughtByDay.set(key, new Map());
    const prodMap = boughtByDay.get(key)!;
    prodMap.set(p.productName, (prodMap.get(p.productName) || 0) + p.quantity);
  }

  const formatProdSummary = (map?: Map<string, number>): { text: string; totalQty: number } => {
    if (!map || map.size === 0) return { text: '', totalQty: 0 };
    let totalQty = 0;
    const parts: string[] = [];
    for (const [name, qty] of map.entries()) {
      totalQty += qty;
      parts.push(`${name} (x${qty})`);
    }
    return { text: parts.join('; '), totalQty };
  };

  const headers = [
    'Date',
    'Products Sold (Name & Quantity)',
    'Total Units Sold',
    'Products Purchased (Name & Quantity)',
    'Total Units Purchased',
    `Total Sales (${currency})`,
    `Total Purchases (${currency})`,
    `Cost of Goods Sold (${currency})`,
    `Gross Profit (${currency})`,
    `Operating Expenses (${currency})`,
    `Net Profit (${currency})`,
    'Gross Margin (%)',
    'Net Margin (%)',
    'Exported At (Real-Time)',
  ];

  const rows = series.map((pt) => {
    const gm = pt.sales > 0 ? (pt.grossProfit / pt.sales) * 100 : 0;
    const nm = pt.sales > 0 ? (pt.netProfit / pt.sales) * 100 : 0;
    const soldInfo = formatProdSummary(soldByDay.get(pt.dateKey));
    const boughtInfo = formatProdSummary(boughtByDay.get(pt.dateKey));
    return [
      pt.dateKey,
      soldInfo.text,
      soldInfo.totalQty,
      boughtInfo.text,
      boughtInfo.totalQty,
      Math.round(pt.sales),
      Math.round(pt.purchases),
      Math.round(pt.cogs),
      Math.round(pt.grossProfit),
      Math.round(pt.expenses),
      Math.round(pt.netProfit),
      Number(gm.toFixed(1)),
      Number(nm.toFixed(1)),
      exportedAt,
    ];
  });

  downloadCsv(`daily_summary_${getRealTimeFileSlug()}.csv`, headers, rows);
}

export function exportIncomeStatementCsv(
  statement: IncomeStatementData,
  businessName: string,
  currency: string,
  extras?: {
    products?: Product[];
    sales?: Sale[];
    dateFormat?: DateFormatOption;
  }
): void {
  const dateFormat = extras?.dateFormat || 'YYYY-MM-DD';
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const slug = `${statement.year}-${String(statement.month + 1).padStart(2, '0')}`;
  const headers = [
    'Section',
    'Line Item / Product Name',
    'Quantity',
    `Amount (${currency})`,
    'Date / Margin / Note',
  ];

  const rows: CsvCell[][] = [
    ['Header', 'Business Name', '', '', businessName],
    ['Header', 'Period', '', '', statement.periodLabel],
    ['Header', 'Exported At (Real-Time)', '', '', exportedAt],
    ['REVENUE', 'Total Sales', '', Math.round(statement.totalSales), `${statement.salesCount} transactions`],
    ['COST OF SALES', 'Opening Inventory', '', Math.round(statement.openingInventory), 'Asset balance at start'],
    ['COST OF SALES', 'Purchases', '', Math.round(statement.purchases), `${statement.purchasesCount} purchases`],
  ];

  if (Math.round(statement.stockAdjustments) !== 0) {
    rows.push([
      'COST OF SALES',
      'Direct Stock Additions / Adjustments',
      '',
      Math.round(statement.stockAdjustments),
      'Non-purchase stock adjustments',
    ]);
  }

  rows.push(
    ['COST OF SALES', 'Closing Inventory', '', Math.round(statement.closingInventory), 'Unsold inventory asset'],
    ['COST OF SALES', 'Cost of Goods Sold (COGS)', '', Math.round(statement.costOfGoodsSold), 'Recognized on sold units'],
    ['GROSS PROFIT', 'Gross Profit (Sales - COGS)', '', Math.round(statement.grossProfit), `${statement.grossProfitMargin.toFixed(1)}% margin`]
  );

  for (const cat of EXPENSE_CATEGORIES) {
    rows.push([
      'OPERATING EXPENSES',
      cat,
      '',
      Math.round(statement.expensesByCategory[cat] || 0),
      '',
    ]);
  }

  rows.push(
    ['OPERATING EXPENSES', 'Total Operating Expenses', '', Math.round(statement.totalOperatingExpenses), `${statement.expensesCount} entries`],
    ['NET PROFIT', 'Net Profit (Gross Profit - Operating Expenses)', '', Math.round(statement.netProfit), `${statement.netProfitMargin.toFixed(1)}% margin`],
    ['PROFITABILITY', 'Gross Profit Margin (%)', '', Number(statement.grossProfitMargin.toFixed(2)), '%'],
    ['PROFITABILITY', 'Net Profit Margin (%)', '', Number(statement.netProfitMargin.toFixed(2)), '%']
  );

  if (extras?.sales && extras.sales.length > 0) {
    const periodSales = extras.sales.filter((s) => {
      const d = new Date(s.dateTime);
      return d.getMonth() === statement.month && d.getFullYear() === statement.year;
    });
    const byProduct = new Map<string, { qty: number; revenue: number; lastDate: string }>();
    for (const s of periodSales) {
      const cur = byProduct.get(s.productName) || { qty: 0, revenue: 0, lastDate: s.dateTime };
      cur.qty += s.quantity;
      cur.revenue += s.totalSales;
      if (new Date(s.dateTime).getTime() > new Date(cur.lastDate).getTime()) {
        cur.lastDate = s.dateTime;
      }
      byProduct.set(s.productName, cur);
    }
    for (const [productName, info] of byProduct.entries()) {
      rows.push([
        'PRODUCT SALES BREAKDOWN',
        productName,
        info.qty,
        Math.round(info.revenue),
        formatDate(info.lastDate, dateFormat, true, true),
      ]);
    }
  }

  if (extras?.products && extras.products.length > 0) {
    for (const p of extras.products) {
      rows.push([
        'LIVE INVENTORY SNAPSHOT',
        p.name,
        p.quantity,
        Math.round(Math.max(0, p.quantity) * Math.max(0, p.purchasePrice)),
        exportedAt,
      ]);
    }
  }

  downloadCsv(`income_statement_${slug}_${getRealTimeFileSlug()}.csv`, headers, rows);
}

export function exportTransactionsCsv(
  transactions: UnifiedTransaction[],
  dateFormat: DateFormatOption,
  currency: string,
  filenameSlug = getRealTimeFileSlug()
): void {
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const headers = [
    'Transaction ID',
    'Type',
    'Date & Time',
    'Product Name',
    'Quantity',
    'Description',
    'Counterparty / Category',
    'Payment Method',
    `Amount (${currency})`,
    `Profit Impact (${currency})`,
    'Notes',
    'Exported At (Real-Time)',
  ];

  const rows = transactions.map((t) => [
    t.id,
    t.type,
    formatDate(t.date, dateFormat, true, true),
    t.productName || '',
    t.quantity !== undefined ? t.quantity : '',
    t.title,
    t.counterparty,
    t.paymentMethod,
    Math.round(t.displayAmount),
    t.profitImpact !== undefined ? Math.round(t.profitImpact) : '',
    t.notes || '',
    exportedAt,
  ]);

  downloadCsv(`transactions_${filenameSlug}.csv`, headers, rows);
}

export function exportRealTimeBusinessCsv(
  data: BusinessData,
  range?: DateRange
): void {
  const { dateFormat, currency } = data.settings;
  const exportedAt = getRealTimeTimestamp(dateFormat);
  const activeRange = range || getDateRangeForPreset('month');

  const inRange = (iso: string): boolean => {
    const t = new Date(iso).getTime();
    return t >= activeRange.start.getTime() && t <= activeRange.end.getTime();
  };

  const filteredSales = data.sales.filter((s) => inRange(s.dateTime));
  const filteredPurchases = data.purchases.filter((p) => inRange(p.date));
  const filteredExpenses = data.expenses.filter((e) => inRange(e.date));
  const transactions = buildUnifiedTransactions(filteredSales, filteredPurchases, filteredExpenses);

  const headers = [
    'Record Category',
    'Reference ID',
    'Date & Time',
    'Product Name',
    'Quantity',
    'Unit / Current Stock Qty',
    `Amount (${currency})`,
    'Payment / Status',
    'Counterparty / Notes',
    'Exported At (Real-Time)',
  ];

  const stockById = new Map(data.products.map((p) => [p.id, p.quantity]));
  const rows: CsvCell[][] = [];

  for (const t of transactions) {
    let stockLeft: CsvCell = '';
    if (t.type === 'Sale') {
      const sale = filteredSales.find((s) => s.id === t.id);
      if (sale) stockLeft = stockById.get(sale.productId) ?? '';
    } else if (t.type === 'Purchase') {
      const pur = filteredPurchases.find((p) => p.id === t.id);
      if (pur) stockLeft = stockById.get(pur.productId) ?? '';
    }
    rows.push([
      t.type,
      t.id,
      formatDate(t.date, dateFormat, true, true),
      t.productName || t.title,
      t.quantity !== undefined ? t.quantity : '',
      stockLeft,
      Math.round(t.displayAmount),
      t.paymentMethod,
      t.notes ? `${t.counterparty} — ${t.notes}` : t.counterparty,
      exportedAt,
    ]);
  }

  for (const p of data.products) {
    rows.push([
      'Live Inventory',
      p.id,
      formatDate(p.dateAdded, dateFormat, true, true),
      p.name,
      p.quantity,
      p.quantity,
      Math.round(Math.max(0, p.quantity) * Math.max(0, p.purchasePrice)),
      p.quantity <= 0 ? 'Out of Stock' : p.quantity <= p.minStockLevel ? 'Low Stock' : 'In Stock',
      p.supplier,
      exportedAt,
    ]);
  }

  downloadCsv(`live_business_export_${getRealTimeFileSlug()}.csv`, headers, rows);
}
