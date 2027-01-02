import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  Kanban,
  LayoutGrid,
  List,
  Plus,
  Search,
  Target,
  Trash2,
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
    addKanbanTask,
    setActiveSection,
    showToast,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [viewMode, setViewMode] = useState<'grid' | 'timeline' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | YearPlanCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | YearPlanStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | YearPlanPriority>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<YearPlanItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<YearPlanItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const initialBounds = defaultMonthBounds(selectedYear, new Date().getMonth() + 1);
  const [form, setForm] = useState<FormState>({
    title: '',
    description: '',
    year: selectedYear,
    month: new Date().getMonth() + 1,
    startDate: initialBounds.startDate,
    endDate: initialBounds.endDate,
    category: 'Strategy',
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

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearPlans
      .filter((p) => {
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
  }, [categoryFilter, priorityFilter, search, statusFilter, yearPlans]);

  const stats = useMemo(() => {
    const total = yearPlans.length;
    const completed = yearPlans.filter((p) => p.status === 'completed').length;
    const inProgress = yearPlans.filter((p) => p.status === 'in-progress').length;
    const totalBudget = yearPlans.reduce((sum, p) => sum + Number(p.targetBudget || 0), 0);
    const avgProgress =
      total > 0
        ? Math.round(yearPlans.reduce((sum, p) => sum + Number(p.progressPct || 0), 0) / total)
        : 0;
    return { total, completed, inProgress, totalBudget, avgProgress };
  }, [yearPlans]);

  const linkedPlanIds = useMemo(
    () =>
      new Set(
        (data.kanbanTasks || [])
          .map((t) => t.yearPlanId)
          .filter((v): v is string => Boolean(v))
      ),
    [data.kanbanTasks]
  );

  const openCreateModal = (month?: number) => {
    const targetMonth = month ?? new Date().getMonth() + 1;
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
      category: 'Strategy',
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
      setFormError('Please enter a title for the planned activity.');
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
      setFormError(res.error || 'Could not save planned activity.');
      return;
    }
    setModalOpen(false);
  };

  const handleSendToKanban = (item: YearPlanItem) => {
    if (linkedPlanIds.has(item.id)) {
      showToast('Already on the Kanban board — opening board');
      setActiveSection('kanban');
      return;
    }
    const period = `${item.year}-${String(item.month).padStart(2, '0')}`;
    const kanbanPriority = item.priority === 'Critical' ? 'Urgent' : item.priority;
    const kanbanStatus =
      item.status === 'completed'
        ? 'done'
        : item.status === 'in-progress'
        ? 'in-progress'
        : 'todo';
    const res = addKanbanTask({
      title: item.title,
      description: item.description,
      status: kanbanStatus,
      priority: kanbanPriority,
      period,
      assignee: item.owner,
      category: item.category,
      startDate: item.startDate,
      dueDate: item.endDate,
      yearPlanId: item.id,
      checklist: [],
    });
    if (res.ok) {
      showToast(`Sent "${item.title}" to Activity Kanban`);
    }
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
      progressPct: nextStatus === 'completed' ? 100 : nextStatus === 'in-progress' ? Math.max(item.progressPct, 40) : 0,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Strategic Schedule
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Year Planner
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Map out annual company goals, campaigns, budgets, and milestones across all 12 months.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Year Switcher */}
          <div className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212]">
            <button
              type="button"
              onClick={() => setSelectedYear((y) => y - 1)}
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
              onClick={() => setSelectedYear((y) => y + 1)}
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
            <span>Add Planned Activity</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              {selectedYear} Activities
            </span>
            <CalendarDays className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Avg progress: <span className="font-semibold text-[#D4AF37]">{stats.avgProgress}%</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              In Progress
            </span>
            <Clock className="h-4 w-4 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {stats.inProgress}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">Active initiatives</p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Completed
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {stats.completed}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0}% completion
          </p>
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/35 bg-[#090909] dark:bg-[#181818] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#FFFFFF]/70">Planned Budget</span>
            <Target className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#D4AF37] truncate">
            {formatCurrency(stats.totalBudget, currency)}
          </p>
          <p className="mt-1 text-xs text-[#FFFFFF]/55">Allocated for {selectedYear}</p>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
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
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.03] dark:bg-[#181818] p-1 self-start lg:self-auto">
          {(
            [
              { id: 'grid', label: 'Months', icon: LayoutGrid },
              { id: 'timeline', label: 'Timeline', icon: CalendarDays },
              { id: 'list', label: 'List', icon: List },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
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

      {/* Main Content */}
      {viewMode === 'grid' && (
        <div className="space-y-6">
          {[1, 2, 3, 4].map((quarter) => {
            const qMonths = MONTHS.filter((m) => m.q === quarter);
            const qItems = filteredPlans.filter((p) => qMonths.some((m) => m.num === p.month));
            const qBudget = qItems.reduce((sum, p) => sum + Number(p.targetBudget || 0), 0);
            return (
              <section key={quarter} className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-2">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg bg-[#090909] dark:bg-[#D4AF37] px-2.5 py-1 text-xs font-bold text-[#D4AF37] dark:text-[#090909]">
                      Q{quarter}
                    </span>
                    <span className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                      {qMonths[0].name} – {qMonths[2].name} {selectedYear}
                    </span>
                  </div>
                  <div className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60 font-mono tabular-nums">
                    {qItems.length} item{qItems.length === 1 ? '' : 's'}
                    {qBudget > 0 ? ` · ${formatCurrency(qBudget, currency)}` : ''}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {qMonths.map((m) => {
                    const monthItems = filteredPlans.filter((p) => p.month === m.num);
                    const monthBudget = monthItems.reduce(
                      (sum, p) => sum + Number(p.targetBudget || 0),
                      0
                    );
                    const isCurrentMonth =
                      selectedYear === new Date().getFullYear() &&
                      m.num === new Date().getMonth() + 1;

                    return (
                      <div
                        key={m.num}
                        className={`flex flex-col rounded-2xl border p-4 transition-colors ${
                          isCurrentMonth
                            ? 'border-[#D4AF37] bg-[#D4AF37]/[0.04] dark:bg-[#141414]'
                            : 'border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-3">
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
                              {monthItems.length} planned
                              {monthBudget > 0 ? ` · ${formatCurrency(monthBudget, currency)}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openCreateModal(m.num)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
                            aria-label={`Add activity in ${m.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {monthItems.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => openCreateModal(m.num)}
                            className="flex flex-1 min-h-[84px] items-center justify-center rounded-xl border border-dashed border-[#090909]/15 dark:border-[#FFFFFF]/15 text-xs text-[#090909]/45 dark:text-[#FFFFFF]/45 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
                          >
                            + Plan an activity
                          </button>
                        ) : (
                          <div className="space-y-2.5 flex-1">
                            {monthItems.map((item) => (
                              <div
                                key={item.id}
                                className="group rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.015] dark:bg-[#181818] p-3 hover:border-[#D4AF37]/60 transition-colors"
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
                                        title={`Priority: ${item.priority}`}
                                      />
                                      <p className="truncate text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                                        {item.title}
                                      </p>
                                    </div>
                                    <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                                      {item.category}
                                      {item.owner ? ` · ${item.owner}` : ''}
                                    </p>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCycleStatus(item)}
                                    title="Cycle status"
                                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                                      item.status
                                    )}`}
                                  >
                                    {statusLabel(item.status)}
                                  </button>
                                </div>

                                <div className="mt-2.5 flex items-center gap-2">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#090909]/10 dark:bg-[#FFFFFF]/10">
                                    <div
                                      className="h-full rounded-full bg-[#D4AF37] transition-all duration-300"
                                      style={{ width: `${item.progressPct}%` }}
                                    />
                                  </div>
                                  <span className="text-[10px] font-mono tabular-nums text-[#090909]/60 dark:text-[#FFFFFF]/60">
                                    {item.progressPct}%
                                  </span>
                                </div>

                                <div className="mt-2 flex items-center justify-between text-[10px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                                  <span className="font-mono tabular-nums">
                                    {Number(item.targetBudget || 0) > 0
                                      ? formatCurrency(Number(item.targetBudget), currency)
                                      : `${formatDate(item.startDate, dateFormat)}`}
                                  </span>
                                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                                    <button
                                      type="button"
                                      onClick={() => handleSendToKanban(item)}
                                      className="rounded p-1 hover:bg-[#D4AF37]/20 hover:text-[#D4AF37]"
                                      title={
                                        linkedPlanIds.has(item.id)
                                          ? 'Open on Kanban'
                                          : 'Send to Kanban Board'
                                      }
                                    >
                                      {linkedPlanIds.has(item.id) ? (
                                        <Kanban className="h-3 w-3 text-[#D4AF37]" />
                                      ) : (
                                        <ArrowRightCircle className="h-3 w-3" />
                                      )}
                                    </button>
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
                              </div>
                            ))}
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

      {viewMode === 'timeline' && (
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] overflow-hidden">
          {filteredPlans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CalendarDays}
                title={`No activities planned for ${selectedYear}`}
                description="Add strategic initiatives, product launches, tax deadlines, or hiring milestones to visualize your annual timeline."
                actionLabel="Add First Activity"
                onAction={() => openCreateModal()}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[820px]">
                {/* Header */}
                <div className="grid grid-cols-[240px_1fr] border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#181818]">
                  <div className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Activity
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

                {/* Rows */}
                <div className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                  {filteredPlans.map((item) => {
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
                              {item.category} · {item.priority}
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
                            className={`absolute h-7 rounded-lg px-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold shadow-sm transition-transform hover:scale-[1.01] overflow-hidden ${
                              item.status === 'completed'
                                ? 'bg-[#D4AF37] text-[#090909]'
                                : item.status === 'in-progress'
                                ? 'bg-[#090909] text-[#D4AF37] border border-[#D4AF37]'
                                : 'bg-[#090909]/12 dark:bg-[#FFFFFF]/15 text-[#090909] dark:text-[#FFFFFF]'
                            }`}
                          >
                            <span className="truncate">{item.title}</span>
                            <span className="font-mono text-[10px] shrink-0">
                              {item.progressPct}%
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

      {viewMode === 'list' && (
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] overflow-hidden">
          {filteredPlans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CalendarDays}
                title={`No matching activities in ${selectedYear}`}
                description="Try adjusting your filters or add a new activity to your annual roadmap."
                actionLabel="Add Activity"
                onAction={() => openCreateModal()}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#181818] text-xs font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  <tr>
                    <th className="px-4 py-3">Activity</th>
                    <th className="px-4 py-3">Month</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3 text-right">Budget</th>
                    <th className="px-4 py-3">Progress</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                  {filteredPlans.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-[#D4AF37]/[0.03] transition-colors"
                    >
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
                            <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              {formatDate(item.startDate, dateFormat)} →{' '}
                              {formatDate(item.endDate, dateFormat)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#090909] dark:text-[#FFFFFF]">
                        {MONTHS[item.month - 1]?.name}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {item.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {item.owner || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                        {Number(item.targetBudget || 0) > 0
                          ? formatCurrency(Number(item.targetBudget), currency)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 w-32">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#090909]/10 dark:bg-[#FFFFFF]/10">
                            <div
                              className="h-full rounded-full bg-[#D4AF37]"
                              style={{ width: `${item.progressPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] tabular-nums text-[#090909]/70 dark:text-[#FFFFFF]/70">
                            {item.progressPct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleCycleStatus(item)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                            item.status
                          )}`}
                        >
                          {statusLabel(item.status)}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSendToKanban(item)}
                            className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#D4AF37]/15 hover:text-[#D4AF37]"
                            title="Send to Activity Kanban"
                          >
                            <Kanban className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/8 dark:hover:bg-[#FFFFFF]/10"
                            title="Edit"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-red-500/15 hover:text-red-500"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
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
                {editingItem ? 'Edit Planned Activity' : 'New Planned Activity'}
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
                  Activity Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Launch Q2 Seasonal Collection"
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
                    Target Month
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
                    Category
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
                        {c}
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
                    Target Budget ({currency})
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
                    placeholder="e.g. Operations Lead"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                      Progress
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
                  Notes / Key Deliverables
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Outline success metrics, steps, or resources needed..."
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/20 px-4 py-2.5 text-sm font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#090909]/40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] transition-colors"
                >
                  {editingItem ? 'Save Changes' : 'Add to Planner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Planned Activity"
        message={`Remove "${deleteTarget?.title ?? ''}" from the ${selectedYear} Year Planner? This syncs immediately across all connected devices.`}
        confirmLabel="Delete Activity"
        onConfirm={() => {
          if (deleteTarget) deleteYearPlan(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
