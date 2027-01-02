export type NavSection =
  | 'dashboard'
  | 'inflation'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'expenses'
  | 'employees'
  | 'taxes'
  | 'transactions'
  | 'reports'
  | 'income-statement'
  | 'balance-sheet'
  | 'year-planner'
  | 'debtors'
  | 'kanban'
  | 'settings';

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

export type EmployeeStatus = 'active' | 'inactive';

export type SalaryPaymentStatus = 'paid' | 'pending' | 'partial';

export interface Employee {
  id: string;
  fullName: string;
  role: string;
  department: string;
  phone: string;
  email?: string;
  monthlySalary: number;
  paymentMethod: PaymentMethod;
  startDate: string; // ISO string
  status: EmployeeStatus;
  notes?: string;
}

export interface SalaryPayment {
  id: string;
  employeeId: string;
  employeeName: string;
  role: string;
  payPeriod: string; // YYYY-MM
  amount: number;
  bonus?: number;
  deductions?: number;
  netAmount: number;
  paymentDate: string; // ISO string
  paymentMethod: PaymentMethod;
  status: SalaryPaymentStatus;
  reference?: string;
  expenseId?: string;
  notes?: string;
}

export type TaxType =
  | 'VAT'
  | 'Turnover Tax'
  | 'Income Tax'
  | 'PAYE'
  | 'Withholding Tax'
  | 'RSSB'
  | 'Local Levy'
  | 'Other';

export type TaxStatus = 'pending' | 'filed' | 'paid' | 'overdue';

export type TaxFilingFrequency = 'Monthly' | 'Quarterly' | 'Annually';

export interface TaxSettings {
  tinNumber: string;
  vatRegistered: boolean;
  vatRatePct: number;
  turnoverTaxRatePct: number;
  filingFrequency: TaxFilingFrequency;
}

export interface TaxRecord {
  id: string;
  taxType: TaxType;
  title: string;
  period: string; // e.g. YYYY-MM or YYYY-Q4
  ratePct: number;
  taxableBase: number;
  amount: number;
  amountPaid: number;
  dueDate: string; // ISO string
  paidDate?: string; // ISO string
  status: TaxStatus;
  paymentMethod?: PaymentMethod;
  reference?: string;
  expenseId?: string;
  notes?: string;
}

export interface BusinessSettings {
  businessName: string;
  logoDataUrl: string | null;
  currency: string;
  dateFormat: DateFormatOption;
  showRwandaInflation?: boolean;
  themeMode?: 'light' | 'dark';
  taxSettings?: TaxSettings;
}

export type YearPlanCategory =
  | 'Strategy'
  | 'Sales'
  | 'Inventory'
  | 'Finance'
  | 'HR'
  | 'Tax'
  | 'Marketing'
  | 'Operations';

export type YearPlanPriority = 'Low' | 'Medium' | 'High' | 'Critical';

export type YearPlanStatus = 'planned' | 'in-progress' | 'completed' | 'deferred';

export interface YearPlanItem {
  id: string;
  title: string;
  description?: string;
  year: number;
  month: number; // 1-12
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  category: YearPlanCategory;
  priority: YearPlanPriority;
  status: YearPlanStatus;
  owner?: string;
  targetBudget?: number;
  progressPct: number; // 0-100
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export type DebtorStatus = 'unpaid' | 'partial' | 'paid' | 'overdue';

export interface DebtorPayment {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: Exclude<PaymentMethod, 'Credit'>;
  reference?: string;
  notes?: string;
}

export interface DebtorRecord {
  id: string;
  customerName: string;
  phone?: string;
  email?: string;
  address?: string;
  invoiceRef?: string;
  description: string;
  totalAmount: number;
  amountPaid: number;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: DebtorStatus;
  linkedSaleId?: string;
  payments: DebtorPayment[];
  notes?: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export type KanbanStatus = 'backlog' | 'todo' | 'in-progress' | 'review' | 'done';

export type KanbanPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface KanbanChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface KanbanTask {
  id: string;
  title: string;
  description?: string;
  status: KanbanStatus;
  priority: KanbanPriority;
  period: string; // e.g. '2027-01' or '2027-Q1'
  assignee?: string;
  category?: string;
  startDate?: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  order: number;
  checklist?: KanbanChecklistItem[];
  yearPlanId?: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface BusinessData {
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  stockMovements: StockMovement[];
  employees?: Employee[];
  salaryPayments?: SalaryPayment[];
  taxRecords?: TaxRecord[];
  yearPlans?: YearPlanItem[];
  debtors?: DebtorRecord[];
  kanbanTasks?: KanbanTask[];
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

export interface BalanceSheetData {
  asOfDate: string; // YYYY-MM-DD
  asOfLabel: string; // e.g. December 22, 2026
  // Current Assets
  cashBalance: number;
  mobileMoneyBalance: number;
  bankBalance: number;
  totalLiquidCash: number;
  accountsReceivable: number;
  productInventoryValue: number;
  customInventoryValue: number;
  inventoryValue: number;
  totalCurrentAssets: number;
  totalAssets: number;
  // Current Liabilities
  accountsPayable: number;
  accruedExpenses: number;
  salariesPayable: number;
  taxesPayable: number;
  totalCurrentLiabilities: number;
  totalLiabilities: number;
  // Owner's Equity
  openingAndContributedCapital: number;
  retainedEarnings: number;
  totalEquity: number;
  // Totals & Verification
  totalLiabilitiesAndEquity: number;
  difference: number;
  isBalanced: boolean;
  // Ratios
  workingCapital: number;
  currentRatio: number | null;
  debtToEquity: number | null;
  // Counts
  salesCount: number;
  purchasesCount: number;
  expensesCount: number;
  creditSalesCount: number;
  creditPurchasesCount: number;
  accruedExpensesCount: number;
  unpaidSalariesCount: number;
  unpaidTaxesCount: number;
  productsCount: number;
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
