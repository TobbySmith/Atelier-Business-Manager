import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  LayoutGrid,
  List,
  Plus,
  Search,
  Target,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type {
  YearPlanCategory,
  YearPlanItem,
  YearPlanPriority,
  YearPlanStatus,
} from '../types/business';
import { formatCurrency, formatDate } from '../utils/calculations';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

const MONTHS = [
  { num: 1, short: 'Jan', name: 'January', q: 1 },
  { num: 2, short: 'Feb', name: 'February', q: 1 },
  { num: 3, short: 'Mar', name: 'March', q: 1 },
  { num: 4, short: 'Apr', name: 'April', q: 2 },
  { num: 5, short: 'May', name: 'May', q: 2 },
  { num: 6, short: 'Jun', name: 'June', q: 2 },
  { num: 7, short: 'Jul', name: 'July', q: 3 },
  { num: 8, short: 'Aug', name: 'August', q: 3 },
  { num: 9, short: 'Sep', name: 'September', q: 3 },
  { num: 10, short: 'Oct', name: 'October', q: 4 },
  { num: 11, short: 'Nov', name: 'November', q: 4 },
  { num: 12, short: 'Dec', name: 'December', q: 4 },
];

const CATEGORIES: YearPlanCategory[] = [
  'Strategy',
  'Sales',
  'Inventory',
  'Finance',
  'HR',
  'Tax',
  'Marketing',
  'Operations',
];

const PRIORITIES: YearPlanPriority[] = ['Low', 'Medium', 'High', 'Critical'];
const STATUSES: YearPlanStatus[] = ['planned', 'in-progress', 'completed', 'deferred'];

type MatchState = 'matched' | 'on-track' | 'behind' | 'over-budget' | 'pending' | 'no-target';

interface PlanMatchEvaluation {
  actualAmount: number;
  targetAmount: number;
  variance: number; // Sales: actual - target; Spend: target - actual
  ratioPct: number;
  kind: 'revenue' | 'budget';
  metricLabel: string;
  state: MatchState;
  stateLabel: string;
  isMatched: boolean;
}

function statusLabel(s: YearPlanStatus): string {
  switch (s) {
    case 'planned':
      return 'Planned';
    case 'in-progress':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'deferred':
      return 'Deferred';
  }
}

function statusBadgeClass(s: YearPlanStatus): string {
  switch (s) {
    case 'completed':
      return 'bg-[#D4AF37]/20 text-[#8A6D15] dark:text-[#D4AF37] border-[#D4AF37]/40';
    case 'in-progress':
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case 'deferred':
      return 'bg-[#090909]/8 text-[#090909]/65 dark:bg-[#FFFFFF]/10 dark:text-[#FFFFFF]/65 border-[#090909]/15 dark:border-[#FFFFFF]/20';
    default:
      return 'bg-[#090909]/5 text-[#090909] dark:bg-[#FFFFFF]/8 dark:text-[#FFFFFF]/85 border-[#090909]/15 dark:border-[#FFFFFF]/15';
  }
}

function matchBadgeClass(state: MatchState): string {
  switch (state) {
    case 'matched':
      return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'on-track':
      return 'bg-[#D4AF37]/15 text-[#8A6D15] dark:text-[#D4AF37] border-[#D4AF37]/35';
    case 'behind':
    case 'over-budget':
      return 'bg-red-500/12 text-red-600 dark:text-red-300 border-red-500/30';
    case 'pending':
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25';
    default:
      return 'bg-[#090909]/6 text-[#090909]/60 dark:bg-[#FFFFFF]/8 dark:text-[#FFFFFF]/60 border-[#090909]/12 dark:border-[#FFFFFF]/12';
  }
}

function priorityDotClass(p: YearPlanPriority): string {
  switch (p) {
    case 'Critical':
      return 'bg-red-500';
    case 'High':
      return 'bg-[#F97316]';
    case 'Medium':
      return 'bg-[#D4AF37]';
    default:
      return 'bg-emerald-500';
  }
}

function defaultMonthBounds(year: number, month: number): { startDate: string; endDate: string } {
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function isoDateOnly(raw?: string): string {
  if (!raw) return '';
  return raw.slice(0, 10);
}

function getDateYearMonth(raw?: string): { year: number; month: number } | null {
  const iso = isoDateOnly(raw);
  const m = iso.match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) };
}

function isDateInPlan(dateStr: string | undefined, plan: YearPlanItem): boolean {
  const iso = isoDateOnly(dateStr);
  if (!iso) return false;
  if (plan.startDate && plan.endDate) {
    return iso >= plan.startDate.slice(0, 10) && iso <= plan.endDate.slice(0, 10);
  }
  const ym = getDateYearMonth(iso);
  return Boolean(ym && ym.year === plan.year && ym.month === plan.month);
}

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(Math.round(val));
}

interface FormState {
  title: string;
  description: string;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  category: YearPlanCategory;
  priority: YearPlanPriority;
  status: YearPlanStatus;
  owner: string;
  targetBudget: string;
  progressPct: number;
}

export const YearPlannerView: React.FC = () => {
  const {
    data,
    addYearPlan,
    updateYearPlan,
    deleteYearPlan,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthNum = now.getMonth() + 1;

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [viewMode, setViewMode] = useState<'monitor' | 'grid' | 'timeline' | 'list'>('monitor');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | YearPlanCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | YearPlanStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | YearPlanPriority>('ALL');
  const [focusedMonth, setFocusedMonth] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<YearPlanItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<YearPlanItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const initialBounds = defaultMonthBounds(selectedYear, currentMonthNum);
  const [form, setForm] = useState<FormState>({
    title: '',
    description: '',
    year: selectedYear,
    month: currentMonthNum,
    startDate: initialBounds.startDate,
    endDate: initialBounds.endDate,
    category: 'Sales',
    priority: 'Medium',
    status: 'planned',
    owner: '',
    targetBudget: '',
    progressPct: 0,
  });

  const allPlans = useMemo(
    () => (Array.isArray(data.yearPlans) ? data.yearPlans : []),
    [data.yearPlans]
  );

  const yearPlans = useMemo(
    () => allPlans.filter((p) => p.year === selectedYear),
    [allPlans, selectedYear]
  );

  // Real-time evaluation of each plan against actual business records
  const evaluatePlan = useMemo(() => {
    const sales = data.sales || [];
    const purchases = data.purchases || [];
    const expenses = data.expenses || [];
    const salaries = data.salaryPayments || [];
    const taxes = data.taxRecords || [];

    return (plan: YearPlanItem): PlanMatchEvaluation => {
      const targetAmount = Math.max(0, Number(plan.targetBudget || 0));
      let actualAmount = 0;
      let kind: 'revenue' | 'budget' = 'budget';
      let metricLabel = 'Actual Spending';

      if (plan.category === 'Sales') {
        kind = 'revenue';
        metricLabel = 'Actual Sales';
        actualAmount = sales
          .filter((s) => isDateInPlan(s.dateTime, plan))
          .reduce((sum, s) => sum + Number(s.totalSales || 0), 0);
      } else if (plan.category === 'Inventory') {
        metricLabel = 'Actual Purchases';
        actualAmount = purchases
          .filter((p) => isDateInPlan(p.date, plan))
          .reduce((sum, p) => sum + Number(p.totalAmount || 0), 0);
      } else if (plan.category === 'HR') {
        metricLabel = 'Actual Payroll';
        const expSalaries = expenses
          .filter((e) => e.category === 'Salaries' && isDateInPlan(e.date, plan))
          .reduce((sum, e) => sum + Number(e.amount || 0), 0);
        const unlinkedSal = salaries
          .filter((s) => !s.expenseId && (s.status === 'paid' || s.status === 'partial') && isDateInPlan(s.paymentDate, plan))
          .reduce((sum, s) => sum + Number(s.netAmount || 0), 0);
        actualAmount = expSalaries + unlinkedSal;
      } else if (plan.category === 'Tax') {
        metricLabel = 'Taxes Paid';
        actualAmount = taxes
          .filter((t) => Number(t.amountPaid || 0) > 0 && isDateInPlan(t.paidDate || t.dueDate, plan))
          .reduce((sum, t) => sum + Number(t.amountPaid || 0), 0);
      } else if (plan.category === 'Marketing') {
        metricLabel = 'Marketing Spend';
        actualAmount = expenses
          .filter((e) => e.category === 'Marketing' && isDateInPlan(e.date, plan))
          .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      } else {
        metricLabel = 'Operating Expenses';
        actualAmount = expenses
          .filter((e) => isDateInPlan(e.date, plan))
          .reduce((sum, e) => sum + Number(e.amount || 0), 0);
      }

      const ratioPct =
        targetAmount > 0 ? Math.round((actualAmount / targetAmount) * 100) : plan.progressPct;
      const variance = kind === 'revenue' ? actualAmount - targetAmount : targetAmount - actualAmount;

      let state: MatchState = 'no-target';
      let stateLabel = 'Activity Plan';
      let isMatched = false;

      if (targetAmount <= 0) {
        if (plan.status === 'completed') {
          state = 'matched';
          stateLabel = 'Matched';
          isMatched = true;
        } else if (plan.status === 'in-progress') {
          state = 'on-track';
          stateLabel = 'In Progress';
        } else {
          state = 'no-target';
          stateLabel = 'No Target';
        }
      } else if (kind === 'revenue') {
        if (actualAmount >= targetAmount) {
          state = 'matched';
          stateLabel = ratioPct > 100 ? `Matched (${ratioPct}%)` : 'Matched';
          isMatched = true;
        } else if (ratioPct >= 60) {
          state = 'on-track';
          stateLabel = `On Track (${ratioPct}%)`;
        } else {
          state = 'behind';
          stateLabel = `Behind (${ratioPct}%)`;
        }
      } else {
        // Spending / budget target
        if (actualAmount > targetAmount) {
          state = 'over-budget';
          stateLabel = `Over Budget (${ratioPct}%)`;
        } else if (plan.status === 'completed' || ratioPct >= 50) {
          state = 'matched';
          stateLabel = 'Matched';
          isMatched = true;
        } else if (actualAmount > 0) {
          state = 'on-track';
          stateLabel = `Within Budget (${ratioPct}%)`;
        } else {
          state = 'pending';
          stateLabel = 'Awaiting Spend';
        }
      }

      return {
        actualAmount,
        targetAmount,
        variance,
        ratioPct,
        kind,
        metricLabel,
        state,
        stateLabel,
        isMatched,
      };
    };
  }, [data.expenses, data.purchases, data.salaryPayments, data.sales, data.taxRecords]);

  // Map plan id -> match evaluation
  const planMatchMap = useMemo(() => {
    const map = new Map<string, PlanMatchEvaluation>();
    for (const p of yearPlans) {
      map.set(p.id, evaluatePlan(p));
    }
    return map;
  }, [evaluatePlan, yearPlans]);

  // Real-time Monthly Money Totals for selectedYear (Jan - Dec)
  const monthlyFinance = useMemo(() => {
    const rows = MONTHS.map((m) => ({
      ...m,
      sales: 0,
      cogs: 0,
      grossProfit: 0,
      purchases: 0,
      expenses: 0,
      unlinkedPayroll: 0,
      unlinkedTaxes: 0,
      debtorCollected: 0,
      netProfit: 0,
      totalOutflows: 0,
      salesTarget: 0,
      spendBudget: 0,
      planCount: 0,
      matchedCount: 0,
      overBudgetCount: 0,
      behindCount: 0,
    }));

    for (const s of data.sales || []) {
      const ym = getDateYearMonth(s.dateTime);
      if (ym && ym.year === selectedYear && ym.month >= 1 && ym.month <= 12) {
        const r = rows[ym.month - 1];
        r.sales += Number(s.totalSales || 0);
        r.cogs += Number(s.totalCogs || 0);
        r.grossProfit += Number(s.grossProfit || 0);
      }
    }

    for (const p of data.purchases || []) {
      const ym = getDateYearMonth(p.date);
      if (ym && ym.year === selectedYear && ym.month >= 1 && ym.month <= 12) {
        rows[ym.month - 1].purchases += Number(p.totalAmount || 0);
      }
    }

    for (const e of data.expenses || []) {
      const ym = getDateYearMonth(e.date);
      if (ym && ym.year === selectedYear && ym.month >= 1 && ym.month <= 12) {
        rows[ym.month - 1].expenses += Number(e.amount || 0);
      }
    }

    for (const sp of data.salaryPayments || []) {
      if (sp.expenseId || (sp.status !== 'paid' && sp.status !== 'partial')) continue;
      const ym = getDateYearMonth(sp.paymentDate);
      if (ym && ym.year === selectedYear && ym.month >= 1 && ym.month <= 12) {
        rows[ym.month - 1].unlinkedPayroll += Number(sp.netAmount || 0);
      }
    }

    for (const tr of data.taxRecords || []) {
      if (tr.expenseId || Number(tr.amountPaid || 0) <= 0) continue;
      const ym = getDateYearMonth(tr.paidDate || tr.dueDate);
      if (ym && ym.year === selectedYear && ym.month >= 1 && ym.month <= 12) {
        rows[ym.month - 1].unlinkedTaxes += Number(tr.amountPaid || 0);
      }
    }

    for (const d of data.debtors || []) {
      for (const pay of d.payments || []) {
        const ym = getDateYearMonth(pay.date);
        if (ym && ym.year === selectedYear && ym.month >= 1 && ym.month <= 12) {
          rows[ym.month - 1].debtorCollected += Number(pay.amount || 0);
        }
      }
    }

    for (const plan of yearPlans) {
      if (plan.month < 1 || plan.month > 12) continue;
      const r = rows[plan.month - 1];
      r.planCount += 1;
      if (plan.category === 'Sales') {
        r.salesTarget += Number(plan.targetBudget || 0);
      } else {
        r.spendBudget += Number(plan.targetBudget || 0);
      }
      const ev = planMatchMap.get(plan.id);
      if (ev?.isMatched) r.matchedCount += 1;
      if (ev?.state === 'over-budget') r.overBudgetCount += 1;
      if (ev?.state === 'behind') r.behindCount += 1;
    }

    for (const r of rows) {
      const totalOpex = r.expenses + r.unlinkedPayroll + r.unlinkedTaxes;
      r.netProfit = r.grossProfit - totalOpex;
      r.totalOutflows = r.purchases + totalOpex;
    }

    return rows;
  }, [data.debtors, data.expenses, data.purchases, data.salaryPayments, data.sales, data.taxRecords, planMatchMap, selectedYear, yearPlans]);

  // Full Year Real-Time Totals
  const annualTotals = useMemo(() => {
    const totals = monthlyFinance.reduce(
      (acc, r) => {
        acc.sales += r.sales;
        acc.cogs += r.cogs;
        acc.grossProfit += r.grossProfit;
        acc.purchases += r.purchases;
        acc.expenses += r.expenses + r.unlinkedPayroll + r.unlinkedTaxes;
        acc.debtorCollected += r.debtorCollected;
        acc.netProfit += r.netProfit;
        acc.totalOutflows += r.totalOutflows;
        acc.salesTarget += r.salesTarget;
        acc.spendBudget += r.spendBudget;
        acc.matchedPlans += r.matchedCount;
        acc.overBudgetPlans += r.overBudgetCount;
        acc.behindPlans += r.behindCount;
        return acc;
      },
      {
        sales: 0,
        cogs: 0,
        grossProfit: 0,
        purchases: 0,
        expenses: 0,
        debtorCollected: 0,
        netProfit: 0,
        totalOutflows: 0,
        salesTarget: 0,
        spendBudget: 0,
        matchedPlans: 0,
        overBudgetPlans: 0,
        behindPlans: 0,
      }
    );

    const openReceivables = (data.debtors || []).reduce(
      (sum, d) => sum + Math.max(0, Number(d.totalAmount || 0) - Number(d.amountPaid || 0)),
      0
    );

    const totalPlans = yearPlans.length;
    const matchRatePct =
      totalPlans > 0 ? Math.round((totals.matchedPlans / totalPlans) * 100) : 0;

    const salesTargetPct =
      totals.salesTarget > 0 ? Math.round((totals.sales / totals.salesTarget) * 100) : null;

    return {
      ...totals,
      openReceivables,
      totalPlans,
      matchRatePct,
      salesTargetPct,
      netCashFlow: totals.sales + totals.debtorCollected - totals.totalOutflows,
    };
  }, [data.debtors, monthlyFinance, yearPlans.length]);

  const maxChartValue = useMemo(() => {
    let max = 1;
    for (const r of monthlyFinance) {
      max = Math.max(max, r.sales, r.totalOutflows, r.salesTarget, r.spendBudget);
    }
    return max;
  }, [monthlyFinance]);

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearPlans
      .filter((p) => {
        if (focusedMonth !== null && p.month !== focusedMonth) return false;
        if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
        if (priorityFilter !== 'ALL' && p.priority !== priorityFilter) return false;
        if (q) {
          const hay = `${p.title} ${p.description || ''} ${p.owner || ''} ${p.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.month - b.month || a.startDate.localeCompare(b.startDate));
  }, [categoryFilter, focusedMonth, priorityFilter, search, statusFilter, yearPlans]);

  const openCreateModal = (month?: number, defaultCategory: YearPlanCategory = 'Sales') => {
    const targetMonth = month ?? currentMonthNum;
    const bounds = defaultMonthBounds(selectedYear, targetMonth);
    setEditingItem(null);
    setFormError(null);
    setForm({
      title: '',
      description: '',
      year: selectedYear,
      month: targetMonth,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      category: defaultCategory,
      priority: 'Medium',
      status: 'planned',
      owner: '',
      targetBudget: '',
      progressPct: 0,
    });
    setModalOpen(true);
  };

  const openEditModal = (item: YearPlanItem) => {
    setEditingItem(item);
    setFormError(null);
    setForm({
      title: item.title,
      description: item.description || '',
      year: item.year,
      month: item.month,
      startDate: item.startDate,
      endDate: item.endDate,
      category: item.category,
      priority: item.priority,
      status: item.status,
      owner: item.owner || '',
      targetBudget: item.targetBudget ? String(item.targetBudget) : '',
      progressPct: item.progressPct,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.title.trim()) {
      setFormError('Please enter a title for the planned activity or target.');
      return;
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      setFormError('End date cannot be earlier than start date.');
      return;
    }
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      year: Number(form.year),
      month: Number(form.month),
      startDate: form.startDate,
      endDate: form.endDate,
      category: form.category,
      priority: form.priority,
      status: form.status,
      owner: form.owner.trim() || undefined,
      targetBudget: form.targetBudget ? Math.max(0, Number(form.targetBudget) || 0) : 0,
      progressPct: form.status === 'completed' ? 100 : form.progressPct,
    };

    const res = editingItem
      ? updateYearPlan(editingItem.id, payload)
      : addYearPlan(payload);
    if (!res.ok) {
      setFormError(res.error || 'Could not save planned item.');
      return;
    }
    setModalOpen(false);
  };

  const handleCycleStatus = (item: YearPlanItem) => {
    const nextMap: Record<YearPlanStatus, YearPlanStatus> = {
      planned: 'in-progress',
      'in-progress': 'completed',
      completed: 'planned',
      deferred: 'planned',
    };
    const nextStatus = nextMap[item.status];
    updateYearPlan(item.id, {
      status: nextStatus,
      progressPct:
        nextStatus === 'completed'
          ? 100
          : nextStatus === 'in-progress'
          ? Math.max(item.progressPct, 40)
          : 0,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
              Live Business Monitor & Annual Roadmap
            </p>
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Year Planner
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Monitor live money totals across {selectedYear} and verify in real time whether every plan and target is matched.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Year Switcher */}
          <div className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212]">
            <button
              type="button"
              onClick={() => {
                setSelectedYear((y) => y - 1);
                setFocusedMonth(null);
              }}
              className="p-2 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#D4AF37] transition-colors"
              aria-label="Previous year"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {selectedYear}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedYear((y) => y + 1);
                setFocusedMonth(null);
              }}
              className="p-2 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#D4AF37] transition-colors"
              aria-label="Next year"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#090909] shadow-sm transition-all hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Add Plan / Target</span>
          </button>
        </div>
      </div>

      {/* Real-Time Annual Money Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#090909] dark:bg-[#181818] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#FFFFFF]/70">Live Sales</span>
            <TrendingUp className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-[#D4AF37] truncate">
            {formatCurrency(annualTotals.sales, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#FFFFFF]/60 truncate">
            {annualTotals.salesTarget > 0
              ? `${annualTotals.salesTargetPct}% of ${formatCompactMoney(annualTotals.salesTarget)} target`
              : `No sales target set`}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Gross Profit
            </span>
            <ArrowUpRight className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(annualTotals.grossProfit, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {annualTotals.sales > 0
              ? `${Math.round((annualTotals.grossProfit / annualTotals.sales) * 100)}% gross margin`
              : 'Sales − COGS'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Total Spent
            </span>
            <ArrowDownRight className="h-4 w-4 text-red-500" />
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] truncate">
            {formatCurrency(annualTotals.totalOutflows, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55 truncate">
            Pur: {formatCompactMoney(annualTotals.purchases)} · Exp: {formatCompactMoney(annualTotals.expenses)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Net Profit
            </span>
            <Activity className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p
            className={`mt-2 text-lg font-bold font-mono tabular-nums truncate ${
              annualTotals.netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatCurrency(annualTotals.netProfit, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {selectedYear} operating result
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Debtors Collected
            </span>
            <Wallet className="h-4 w-4 text-blue-500" />
          </div>
          <p className="mt-2 text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 truncate">
            {formatCurrency(annualTotals.debtorCollected, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55 truncate">
            Open: {formatCompactMoney(annualTotals.openReceivables)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Plans Matched
            </span>
            <Target className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <p className="text-lg font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {annualTotals.matchedPlans}/{annualTotals.totalPlans}
            </p>
            <span className="text-xs font-mono font-semibold text-[#D4AF37]">
              {annualTotals.matchRatePct}%
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55 truncate">
            {annualTotals.overBudgetPlans + annualTotals.behindPlans > 0
              ? `${annualTotals.overBudgetPlans} over · ${annualTotals.behindPlans} behind`
              : annualTotals.totalPlans > 0
              ? 'No alerts right now'
              : 'Add plans to track'}
          </p>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[190px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search plan, owner, category..."
              className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] py-2 pl-9 pr-3 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | YearPlanCategory)}
            className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | YearPlanStatus)}
            className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | YearPlanPriority)}
            className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="ALL">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {focusedMonth !== null && (
            <button
              type="button"
              onClick={() => setFocusedMonth(null)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2.5 py-1.5 text-xs font-semibold text-[#8A6D15] dark:text-[#D4AF37]"
            >
              <span>{MONTHS[focusedMonth - 1]?.name}</span>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.03] dark:bg-[#181818] p-1 self-start lg:self-auto">
          {(
            [
              { id: 'monitor', label: 'Live Monitor', icon: BarChart3 },
              { id: 'grid', label: 'Months', icon: LayoutGrid },
              { id: 'timeline', label: 'Timeline', icon: CalendarDays },
              { id: 'list', label: 'Plan vs Actual', icon: List },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#090909] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#090909]'
                    : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* VIEW 1: LIVE MONITOR (Annual Bar Chart + Monthly Money Totals + Plan Match Check) */}
      {viewMode === 'monitor' && (
        <div className="space-y-6">
          {/* 12-Month Real-Time Bar Chart */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-5">
              <div>
                <h2 className="text-base font-bold text-[#090909] dark:text-[#FFFFFF]">
                  {selectedYear} Money Flow & Targets (Real Time)
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Monthly live sales compared with total outflows (purchases + expenses) and planned targets. Click any month to filter plans.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#D4AF37]" />
                  Live Sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#090909] dark:bg-[#FFFFFF]/75" />
                  Outflows
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/70" />
                  Sales Target
                </span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="grid grid-cols-12 gap-2 sm:gap-3 min-w-[660px] items-end h-52 pt-4 px-1">
                {monthlyFinance.map((r) => {
                  const salesH = Math.round((r.sales / maxChartValue) * 100);
                  const outH = Math.round((r.totalOutflows / maxChartValue) * 100);
                  const targetH = Math.round((r.salesTarget / maxChartValue) * 100);
                  const isCurrent = selectedYear === currentYear && r.num === currentMonthNum;
                  const isSelected = focusedMonth === r.num;

                  return (
                    <button
                      key={r.num}
                      type="button"
                      onClick={() => setFocusedMonth(isSelected ? null : r.num)}
                      className={`group flex flex-col items-center h-full justify-end rounded-xl p-1 transition-colors ${
                        isSelected
                          ? 'bg-[#D4AF37]/15 ring-1 ring-[#D4AF37]'
                          : 'hover:bg-[#090909]/[0.03] dark:hover:bg-[#FFFFFF]/[0.04]'
                      }`}
                      title={`${r.name}: Sales ${formatCurrency(r.sales, currency)} | Outflows ${formatCurrency(
                        r.totalOutflows,
                        currency
                      )} | Net Profit ${formatCurrency(r.netProfit, currency)}`}
                    >
                      <div className="flex items-end justify-center gap-1 w-full h-[160px] border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-0.5">
                        <div
                          className="w-2.5 sm:w-3 rounded-t bg-[#D4AF37] transition-all duration-300"
                          style={{ height: `${r.sales > 0 ? Math.max(salesH, 4) : 0}%` }}
                        />
                        <div
                          className="w-2.5 sm:w-3 rounded-t bg-[#090909] dark:bg-[#FFFFFF]/75 transition-all duration-300"
                          style={{ height: `${r.totalOutflows > 0 ? Math.max(outH, 4) : 0}%` }}
                        />
                        {r.salesTarget > 0 && (
                          <div
                            className="w-1.5 sm:w-2 rounded-t bg-emerald-500/75 transition-all duration-300"
                            style={{ height: `${Math.max(targetH, 4)}%` }}
                          />
                        )}
                      </div>
                      <span
                        className={`mt-1.5 text-[11px] font-semibold ${
                          isCurrent
                            ? 'text-[#D4AF37]'
                            : 'text-[#090909]/70 dark:text-[#FFFFFF]/70'
                        }`}
                      >
                        {r.short}
                      </span>
                      <span className="h-1.5 w-1.5 rounded-full mt-0.5">
                        {r.planCount > 0 && (
                          <span
                            className={`block h-1.5 w-1.5 rounded-full ${
                              r.overBudgetCount > 0 || r.behindCount > 0
                                ? 'bg-red-500'
                                : r.matchedCount === r.planCount
                                ? 'bg-emerald-500'
                                : 'bg-[#D4AF37]'
                            }`}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Full Jan-Dec Real-Time Money Totals & Match Table */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] overflow-hidden">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 px-4 sm:px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-[#090909] dark:text-[#FFFFFF]">
                  Monthly Money Totals & Plan Matching
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  Live totals pulled directly from Sales, Purchases, Expenses, Payroll, Taxes, and Debtors.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#D4AF37]">
                Net Cash Flow: {formatCurrency(annualTotals.netCashFlow, currency)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#181818] text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <tr>
                    <th className="px-4 py-3">Month</th>
                    <th className="px-3 py-3 text-right">Live Sales</th>
                    <th className="px-3 py-3 text-right">Purchases</th>
                    <th className="px-3 py-3 text-right">Expenses</th>
                    <th className="px-3 py-3 text-right">Debt Collected</th>
                    <th className="px-3 py-3 text-right">Net Profit</th>
                    <th className="px-3 py-3 text-right">Plan Budget</th>
                    <th className="px-4 py-3 text-center">Plan Match</th>
                    <th className="px-3 py-3 text-right">Add</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                  {monthlyFinance.map((r) => {
                    const isCurrent = selectedYear === currentYear && r.num === currentMonthNum;
                    const planTotal = r.salesTarget + r.spendBudget;
                    let badgeText = 'No Plan';
                    let badgeCls =
                      'bg-[#090909]/5 text-[#090909]/50 dark:bg-[#FFFFFF]/8 dark:text-[#FFFFFF]/50 border-transparent';

                    if (r.planCount > 0) {
                      if (r.overBudgetCount > 0 || r.behindCount > 0) {
                        badgeText = `${r.matchedCount}/${r.planCount} · Alert`;
                        badgeCls =
                          'bg-red-500/12 text-red-600 dark:text-red-300 border-red-500/30';
                      } else if (r.matchedCount === r.planCount) {
                        badgeText = `${r.matchedCount}/${r.planCount} Matched`;
                        badgeCls =
                          'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
                      } else {
                        badgeText = `${r.matchedCount}/${r.planCount} Tracking`;
                        badgeCls =
                          'bg-[#D4AF37]/15 text-[#8A6D15] dark:text-[#D4AF37] border-[#D4AF37]/35';
                      }
                    }

                    return (
                      <tr
                        key={r.num}
                        className={`transition-colors hover:bg-[#D4AF37]/[0.04] ${
                          isCurrent ? 'bg-[#D4AF37]/[0.05]' : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setFocusedMonth(r.num);
                              setViewMode('list');
                            }}
                            className="inline-flex items-center gap-2 hover:text-[#D4AF37]"
                          >
                            <span>{r.name}</span>
                            {isCurrent && (
                              <span className="rounded bg-[#D4AF37]/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#8A6D15] dark:text-[#D4AF37]">
                                Now
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#090909] dark:text-[#FFFFFF]">
                          {r.sales > 0 ? formatCurrency(r.sales, currency) : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {r.purchases > 0 ? formatCurrency(r.purchases, currency) : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {r.expenses + r.unlinkedPayroll + r.unlinkedTaxes > 0
                            ? formatCurrency(
                                r.expenses + r.unlinkedPayroll + r.unlinkedTaxes,
                                currency
                              )
                            : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                          {r.debtorCollected > 0
                            ? formatCurrency(r.debtorCollected, currency)
                            : '—'}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono tabular-nums font-semibold ${
                            r.netProfit > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : r.netProfit < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-[#090909]/50 dark:text-[#FFFFFF]/50'
                          }`}
                        >
                          {r.sales > 0 || r.totalOutflows > 0
                            ? formatCurrency(r.netProfit, currency)
                            : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {planTotal > 0 ? formatCurrency(planTotal, currency) : '—'}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badgeCls}`}
                          >
                            {badgeText}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openCreateModal(r.num)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                            title={`Add plan for ${r.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-[#D4AF37]/50 bg-[#090909] dark:bg-[#181818] text-[#FFFFFF] font-mono">
                  <tr>
                    <td className="px-4 py-3.5 font-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      {selectedYear} Total
                    </td>
                    <td className="px-3 py-3.5 text-right font-bold tabular-nums text-[#D4AF37]">
                      {formatCurrency(annualTotals.sales, currency)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold tabular-nums">
                      {formatCurrency(annualTotals.purchases, currency)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold tabular-nums">
                      {formatCurrency(annualTotals.expenses, currency)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold tabular-nums text-blue-300">
                      {formatCurrency(annualTotals.debtorCollected, currency)}
                    </td>
                    <td
                      className={`px-3 py-3.5 text-right font-bold tabular-nums ${
                        annualTotals.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatCurrency(annualTotals.netProfit, currency)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold tabular-nums">
                      {formatCurrency(annualTotals.salesTarget + annualTotals.spendBudget, currency)}
                    </td>
                    <td className="px-4 py-3.5 text-center font-sans text-[11px] font-bold text-[#D4AF37]">
                      {annualTotals.matchedPlans}/{annualTotals.totalPlans} ({annualTotals.matchRatePct}%)
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Live Plan Matching Summary Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#090909] dark:text-[#FFFFFF]">
                Live Plan Matching Check ({filteredPlans.length})
              </h2>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="text-xs font-semibold text-[#D4AF37] hover:underline"
              >
                + Add Plan / Target
              </button>
            </div>

            {filteredPlans.length === 0 ? (
              <EmptyState
                icon={Target}
                title={`No plans added for ${selectedYear} yet`}
                description="Create sales targets, purchase budgets, marketing campaigns, or expense caps to watch in real time if your business matches them."
                actionLabel="Add First Plan / Target"
                onAction={() => openCreateModal()}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredPlans.map((item) => {
                  const match = planMatchMap.get(item.id) || evaluatePlan(item);
                  const barPct = Math.min(100, Math.max(0, match.ratioPct));
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 flex flex-col justify-between gap-3 hover:border-[#D4AF37]/60 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${priorityDotClass(
                                  item.priority
                                )}`}
                              />
                              <h3 className="truncate text-sm font-bold text-[#090909] dark:text-[#FFFFFF]">
                                {item.title}
                              </h3>
                            </div>
                            <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              {MONTHS[item.month - 1]?.name} · {item.category}
                              {item.owner ? ` · ${item.owner}` : ''}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1 ${matchBadgeClass(
                              match.state
                            )}`}
                          >
                            {match.state === 'matched' && <CheckCircle2 className="h-3 w-3" />}
                            {(match.state === 'over-budget' || match.state === 'behind') && (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {match.stateLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#090909]/[0.03] dark:bg-[#181818] p-2.5 text-xs">
                          <div>
                            <p className="text-[10px] uppercase tracking-wider text-[#090909]/50 dark:text-[#FFFFFF]/50">
                              {match.kind === 'revenue' ? 'Target' : 'Budget'}
                            </p>
                            <p className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                              {match.targetAmount > 0
                                ? formatCurrency(match.targetAmount, currency)
                                : '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase tracking-wider text-[#090909]/50 dark:text-[#FFFFFF]/50">
                              {match.metricLabel}
                            </p>
                            <p className="font-mono font-bold tabular-nums text-[#D4AF37]">
                              {formatCurrency(match.actualAmount, currency)}
                            </p>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">
                              {match.targetAmount > 0
                                ? match.variance >= 0
                                  ? match.kind === 'revenue'
                                    ? `Exceeded by ${formatCurrency(match.variance, currency)}`
                                    : `${formatCurrency(match.variance, currency)} remaining`
                                  : match.kind === 'revenue'
                                  ? `${formatCurrency(Math.abs(match.variance), currency)} to target`
                                  : `Over by ${formatCurrency(Math.abs(match.variance), currency)}`
                                : `Manual progress: ${item.progressPct}%`}
                            </span>
                            <span className="font-mono font-bold text-[#090909] dark:text-[#FFFFFF]">
                              {match.ratioPct}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#090909]/10 dark:bg-[#FFFFFF]/10">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                match.state === 'matched'
                                  ? 'bg-emerald-500'
                                  : match.state === 'over-budget' || match.state === 'behind'
                                  ? 'bg-red-500'
                                  : 'bg-[#D4AF37]'
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#090909]/8 dark:border-[#FFFFFF]/8">
                        <button
                          type="button"
                          onClick={() => handleCycleStatus(item)}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                            item.status
                          )}`}
                        >
                          {statusLabel(item.status)}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/8 dark:hover:bg-[#FFFFFF]/10"
                            title="Edit"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-red-500/15 hover:text-red-500"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: 12-MONTH PLAN GRID (with live monthly sales/spent/profit in every card header!) */}
      {viewMode === 'grid' && (
        <div className="space-y-6">
          {[1, 2, 3, 4].map((quarter) => {
            const qMonths = MONTHS.filter((m) => m.q === quarter);
            const qFinance = monthlyFinance.filter((r) => r.q === quarter);
            const qSales = qFinance.reduce((s, r) => s + r.sales, 0);
            const qProfit = qFinance.reduce((s, r) => s + r.netProfit, 0);
            return (
              <section key={quarter} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-2">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg bg-[#090909] dark:bg-[#D4AF37] px-2.5 py-1 text-xs font-bold text-[#D4AF37] dark:text-[#090909]">
                      Q{quarter}
                    </span>
                    <span className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                      {qMonths[0].name} – {qMonths[2].name} {selectedYear}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#090909]/65 dark:text-[#FFFFFF]/65">
                    Sales: <span className="font-bold text-[#D4AF37]">{formatCurrency(qSales, currency)}</span>
                    {' · '}
                    Profit:{' '}
                    <span
                      className={`font-bold ${
                        qProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                      }`}
                    >
                      {formatCurrency(qProfit, currency)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {qMonths.map((m) => {
                    const mFin = monthlyFinance[m.num - 1];
                    const monthItems = filteredPlans.filter((p) => p.month === m.num);
                    const isCurrentMonth =
                      selectedYear === currentYear && m.num === currentMonthNum;

                    return (
                      <div
                        key={m.num}
                        className={`flex flex-col rounded-2xl border p-4 transition-colors ${
                          isCurrentMonth
                            ? 'border-[#D4AF37] bg-[#D4AF37]/[0.04] dark:bg-[#141414]'
                            : 'border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]'
                        }`}
                      >
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-[#090909] dark:text-[#FFFFFF]">
                                {m.name}
                              </h3>
                              {isCurrentMonth && (
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                                  Now
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              {monthItems.length} plan{monthItems.length === 1 ? '' : 's'}
                              {mFin.planCount > 0
                                ? ` · ${mFin.matchedCount}/${mFin.planCount} matched`
                                : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openCreateModal(m.num)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
                            aria-label={`Add plan in ${m.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Live Month Money Strip */}
                        <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[#090909]/[0.03] dark:bg-[#181818] px-2.5 py-2 text-[10px] font-mono tabular-nums">
                          <div>
                            <span className="block font-sans text-[9px] uppercase text-[#090909]/50 dark:text-[#FFFFFF]/50">
                              Sales
                            </span>
                            <span className="font-bold text-[#D4AF37]">
                              {formatCompactMoney(mFin.sales)}
                            </span>
                          </div>
                          <div>
                            <span className="block font-sans text-[9px] uppercase text-[#090909]/50 dark:text-[#FFFFFF]/50">
                              Spent
                            </span>
                            <span className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                              {formatCompactMoney(mFin.totalOutflows)}
                            </span>
                          </div>
                          <div>
                            <span className="block font-sans text-[9px] uppercase text-[#090909]/50 dark:text-[#FFFFFF]/50">
                              Profit
                            </span>
                            <span
                              className={`font-bold ${
                                mFin.netProfit >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-red-500'
                              }`}
                            >
                              {formatCompactMoney(mFin.netProfit)}
                            </span>
                          </div>
                        </div>

                        {monthItems.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => openCreateModal(m.num)}
                            className="flex flex-1 min-h-[76px] items-center justify-center rounded-xl border border-dashed border-[#090909]/15 dark:border-[#FFFFFF]/15 text-xs text-[#090909]/45 dark:text-[#FFFFFF]/45 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
                          >
                            + Add plan or target
                          </button>
                        ) : (
                          <div className="space-y-2 flex-1">
                            {monthItems.map((item) => {
                              const match = planMatchMap.get(item.id) || evaluatePlan(item);
                              return (
                                <div
                                  key={item.id}
                                  className="group rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.015] dark:bg-[#181818] p-2.5 hover:border-[#D4AF37]/60 transition-colors"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(item)}
                                      className="text-left min-w-0 flex-1"
                                    >
                                      <div className="flex items-center gap-1.5">
                                        <span
                                          className={`h-2 w-2 rounded-full shrink-0 ${priorityDotClass(
                                            item.priority
                                          )}`}
                                        />
                                        <p className="truncate text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                                          {item.title}
                                        </p>
                                      </div>
                                      <p className="mt-0.5 text-[10px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                                        {item.category}
                                        {match.targetAmount > 0
                                          ? ` · ${formatCompactMoney(match.actualAmount)} / ${formatCompactMoney(
                                              match.targetAmount
                                            )}`
                                          : ''}
                                      </p>
                                    </button>
                                    <span
                                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold ${matchBadgeClass(
                                        match.state
                                      )}`}
                                    >
                                      {match.isMatched ? 'Matched' : `${match.ratioPct}%`}
                                    </span>
                                  </div>

                                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#090909]/10 dark:bg-[#FFFFFF]/10">
                                    <div
                                      className={`h-full rounded-full transition-all ${
                                        match.state === 'matched'
                                          ? 'bg-emerald-500'
                                          : match.state === 'over-budget' || match.state === 'behind'
                                          ? 'bg-red-500'
                                          : 'bg-[#D4AF37]'
                                      }`}
                                      style={{ width: `${Math.min(100, match.ratioPct)}%` }}
                                    />
                                  </div>

                                  <div className="mt-1.5 flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100">
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(item)}
                                      className="rounded p-1 hover:bg-[#090909]/10 dark:hover:bg-[#FFFFFF]/10"
                                      title="Edit"
                                    >
                                      <Edit2 className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(item)}
                                      className="rounded p-1 hover:bg-red-500/15 hover:text-red-500"
                                      title="Delete"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* VIEW 3: TIMELINE */}
      {viewMode === 'timeline' && (
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] overflow-hidden">
          {filteredPlans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CalendarDays}
                title={`No plans for ${selectedYear}`}
                description="Add sales targets, inventory plans, tax milestones, or budgets to visualize your annual timeline."
                actionLabel="Add First Plan"
                onAction={() => openCreateModal()}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[820px]">
                <div className="grid grid-cols-[240px_1fr] border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#181818]">
                  <div className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Plan / Target
                  </div>
                  <div className="grid grid-cols-12">
                    {MONTHS.map((m) => (
                      <div
                        key={m.num}
                        className="border-l border-[#090909]/8 dark:border-[#FFFFFF]/8 py-3 text-center text-[11px] font-semibold text-[#090909]/70 dark:text-[#FFFFFF]/70"
                      >
                        {m.short}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                  {filteredPlans.map((item) => {
                    const match = planMatchMap.get(item.id) || evaluatePlan(item);
                    const startM = Number((item.startDate || '').slice(5, 7)) || item.month;
                    const endM = Number((item.endDate || '').slice(5, 7)) || item.month;
                    const leftPct = ((Math.max(1, Math.min(12, startM)) - 1) / 12) * 100;
                    const spanMonths = Math.max(1, endM - startM + 1);
                    const widthPct = Math.min(100 - leftPct, (spanMonths / 12) * 100);
                    return (
                      <div
                        key={item.id}
                        className="grid grid-cols-[240px_1fr] items-center hover:bg-[#D4AF37]/[0.03] transition-colors"
                      >
                        <div className="px-4 py-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="text-left w-full"
                          >
                            <p className="truncate text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              {item.category} · {match.stateLabel}
                            </p>
                          </button>
                        </div>
                        <div className="relative h-12 grid grid-cols-12 items-center">
                          {MONTHS.map((m) => (
                            <div
                              key={m.num}
                              className="h-full border-l border-[#090909]/5 dark:border-[#FFFFFF]/5"
                            />
                          ))}
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, 8.33)}%` }}
                            className={`absolute h-7 rounded-lg px-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold shadow-sm overflow-hidden ${
                              match.state === 'matched'
                                ? 'bg-emerald-600 text-white'
                                : match.state === 'over-budget' || match.state === 'behind'
                                ? 'bg-red-600 text-white'
                                : 'bg-[#090909] text-[#D4AF37] border border-[#D4AF37]'
                            }`}
                          >
                            <span className="truncate">{item.title}</span>
                            <span className="font-mono text-[10px] shrink-0">
                              {match.ratioPct}%
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: PLAN VS ACTUAL DETAILED LIST */}
      {viewMode === 'list' && (
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] overflow-hidden">
          {filteredPlans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Clock}
                title={`No matching plans in ${selectedYear}`}
                description="Adjust your filters or add a new target to compare against live business performance."
                actionLabel="Add Plan / Target"
                onAction={() => openCreateModal()}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#181818] text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <tr>
                    <th className="px-4 py-3">Plan / Target</th>
                    <th className="px-3 py-3">Period</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3 text-right">Target / Budget</th>
                    <th className="px-3 py-3 text-right">Live Actual</th>
                    <th className="px-3 py-3 text-right">Variance</th>
                    <th className="px-3 py-3 text-center">Match Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                  {filteredPlans.map((item) => {
                    const match = planMatchMap.get(item.id) || evaluatePlan(item);
                    return (
                      <tr key={item.id} className="hover:bg-[#D4AF37]/[0.03] transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${priorityDotClass(
                                item.priority
                              )}`}
                            />
                            <div>
                              <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                                {item.owner ? `${item.owner} · ` : ''}
                                {formatDate(item.startDate, dateFormat)} →{' '}
                                {formatDate(item.endDate, dateFormat)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">
                          {MONTHS[item.month - 1]?.name}
                        </td>
                        <td className="px-3 py-3 text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {item.category}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                          {match.targetAmount > 0
                            ? formatCurrency(match.targetAmount, currency)
                            : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-[#D4AF37]">
                          {formatCurrency(match.actualAmount, currency)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono tabular-nums font-semibold ${
                            match.targetAmount <= 0
                              ? 'text-[#090909]/45 dark:text-[#FFFFFF]/45'
                              : match.variance >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {match.targetAmount > 0
                            ? `${match.variance >= 0 ? '+' : ''}${formatCurrency(
                                match.variance,
                                currency
                              )}`
                            : '—'}
                        </td>
                        <td className="px-3 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${matchBadgeClass(
                              match.state
                            )}`}
                          >
                            {match.stateLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/8 dark:hover:bg-[#FFFFFF]/10"
                              title="Edit"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-red-500/15 hover:text-red-500"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-4">
              <h2 className="text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingItem ? 'Edit Plan / Target' : 'New Plan / Target'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {formError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-600 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                  Plan / Target Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. January Sales Goal or Stock Restock Budget"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Year
                  </label>
                  <input
                    type="number"
                    min={2000}
                    max={2100}
                    value={form.year}
                    onChange={(e) => {
                      const nextYear = Number(e.target.value) || selectedYear;
                      const b = defaultMonthBounds(nextYear, form.month);
                      setForm((f) => ({ ...f, year: nextYear, ...b }));
                    }}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Month
                  </label>
                  <select
                    value={form.month}
                    onChange={(e) => {
                      const nextMonth = Number(e.target.value);
                      const b = defaultMonthBounds(form.year, nextMonth);
                      setForm((f) => ({ ...f, month: nextMonth, ...b }));
                    }}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {MONTHS.map((m) => (
                      <option key={m.num} value={m.num}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Matches Against
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as YearPlanCategory }))
                    }
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'Sales'
                          ? 'Sales (Revenue)'
                          : c === 'Inventory'
                          ? 'Inventory (Purchases)'
                          : c === 'HR'
                          ? 'HR (Payroll)'
                          : c === 'Tax'
                          ? 'Tax (Paid)'
                          : c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Priority
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, priority: e.target.value as YearPlanPriority }))
                    }
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as YearPlanStatus;
                      setForm((f) => ({
                        ...f,
                        status: nextStatus,
                        progressPct: nextStatus === 'completed' ? 100 : f.progressPct,
                      }));
                    }}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {statusLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    {form.category === 'Sales' ? `Sales Target (${currency})` : `Budget Limit (${currency})`}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.targetBudget}
                    onChange={(e) => setForm((f) => ({ ...f, targetBudget: e.target.value }))}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Responsible Owner
                  </label>
                  <input
                    type="text"
                    value={form.owner}
                    onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
                    placeholder="e.g. Sales Manager"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                      Manual Progress
                    </label>
                    <span className="text-xs font-mono font-bold text-[#D4AF37]">
                      {form.progressPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={form.progressPct}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        progressPct: Number(e.target.value),
                        status: Number(e.target.value) === 100 ? 'completed' : f.status,
                      }))
                    }
                    className="w-full accent-[#D4AF37] mt-1.5"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Key objectives or notes..."
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/20 px-4 py-2.5 text-sm font-medium text-[#090909] dark:text-[#FFFFFF]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] transition-colors"
                >
                  {editingItem ? 'Save Changes' : 'Save Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Planned Item"
        message={`Remove "${deleteTarget?.title ?? ''}" from the ${selectedYear} Year Planner? This syncs immediately across all connected devices.`}
        confirmLabel="Delete Plan"
        onConfirm={() => {
          if (deleteTarget) deleteYearPlan(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
