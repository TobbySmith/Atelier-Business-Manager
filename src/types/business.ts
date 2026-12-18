export type NavSection =
  | 'dashboard'
  | 'inflation'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'expenses'
  | 'transactions'
  | 'reports'
  | 'income-statement'
  | 'settings'
  | 'admin';

export type PaymentMethod = 'Cash' | 'Mobile Money' | 'Bank' | 'Credit';

export type ExpenseCategory =
  | 'Rent'
  | 'Salaries'
  | 'Transport'
  | 'Electricity'
  | 'Internet'
  | 'Marketing'
  | 'Other';

export type DateFormatOption = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MMM D, YYYY';

export type DateFilterPreset = 'today' | 'week' | 'month' | 'custom';

export interface Product {
  id: string;
  name: string;
  category: string;
  purchasePrice: number; // Weighted average purchase cost per unit (RWF)
  sellingPrice: number;
  quantity: number;
  minStockLevel: number;
  supplier: string;
  dateAdded: string; // ISO string
}

export interface Sale {
  id: string;
  dateTime: string; // ISO string
  productId: string;
  productName: string;
  quantity: number;
  sellingPrice: number;
  totalSales: number;
  costPrice: number;
  totalCogs: number;
  grossProfit: number;
  paymentMethod: PaymentMethod;
  customerName?: string;
  notes?: string;
}

export interface Purchase {
  id: string;
  date: string; // ISO string
  supplier: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  notes?: string;
}

export interface Expense {
  id: string;
  date: string; // ISO string
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  notes?: string;
}

export type StockMovementType =
  | 'initial'
  | 'purchase'
  | 'sale'
  | 'adjustment'
  | 'reversal';

export interface StockMovement {
  id: string;
  date: string; // ISO string
  productId: string;
  productName: string;
  type: StockMovementType;
  quantityChange: number;
  unitCost: number;
  totalValueChange: number;
  balanceAfter: number;
  referenceId: string;
  notes?: string;
}

export interface BusinessSettings {
  businessName: string;
  logoDataUrl: string | null;
  currency: string;
  dateFormat: DateFormatOption;
  showRwandaInflation?: boolean;
  themeMode?: 'light' | 'dark';
}

export interface BusinessData {
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  stockMovements: StockMovement[];
  settings: BusinessSettings;
}

export interface BackupPayload {
  app: 'Atelier Business Manager' | 'Rafotech' | 'Daily Business Manager';
  version: number;
  exportedAt: string;
  data: BusinessData;
}

export interface DateRange {
  start: Date;
  end: Date;
}

export interface FinancialSummary {
  totalSales: number;
  totalPurchases: number;
  totalExpenses: number;
  totalCogs: number;
  grossProfit: number;
  netProfit: number;
  grossMarginPct: number;
  netMarginPct: number;
  salesCount: number;
  purchasesCount: number;
  expensesCount: number;
}

export interface IncomeStatementData {
  month: number; // 0-11
  year: number;
  periodLabel: string;
  totalSales: number;
  openingInventory: number;
  purchases: number;
  stockAdjustments: number;
  closingInventory: number;
  costOfGoodsSold: number;
  grossProfit: number;
  expensesByCategory: Record<ExpenseCategory, number>;
  totalOperatingExpenses: number;
  netProfit: number;
  grossProfitMargin: number;
  netProfitMargin: number;
  salesCount: number;
  purchasesCount: number;
  expensesCount: number;
}

export interface UnifiedTransaction {
  id: string;
  type: 'Sale' | 'Purchase' | 'Expense';
  date: string;
  productName?: string;
  quantity?: number;
  title: string;
  counterparty: string;
  paymentMethod: PaymentMethod;
  amount: number; // Signed cashflow impact or gross amount
  displayAmount: number;
  profitImpact?: number;
  notes?: string;
}
