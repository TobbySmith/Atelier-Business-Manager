import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  Edit2,
  Kanban,
  Plus,
  Search,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type {
  KanbanChecklistItem,
  KanbanPriority,
  KanbanStatus,
  KanbanTask,
} from '../types/business';
import {
  formatDate,
  generateId,
  toLocalDateInputValue,
} from '../utils/calculations';
import { ConfirmModal } from './ConfirmModal';

const COLUMNS: { id: KanbanStatus; label: string; accent: string; dot: string }[] = [
  { id: 'backlog', label: 'Backlog', accent: 'border-[#090909]/20 dark:border-[#FFFFFF]/20', dot: 'bg-[#090909]/40 dark:bg-[#FFFFFF]/40' },
  { id: 'todo', label: 'To Do', accent: 'border-[#D4AF37]/60', dot: 'bg-[#D4AF37]' },
  { id: 'in-progress', label: 'In Progress', accent: 'border-blue-500/60', dot: 'bg-blue-500' },
  { id: 'review', label: 'Review', accent: 'border-purple-500/60', dot: 'bg-purple-500' },
  { id: 'done', label: 'Done', accent: 'border-emerald-500/60', dot: 'bg-emerald-500' },
];

const PRIORITIES: KanbanPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

const CATEGORIES = [
  'Operations',
  'Sales',
  'Inventory',
  'Finance',
  'HR',
  'Tax',
  'Marketing',
  'Strategy',
];

function priorityBadge(p: KanbanPriority): string {
  switch (p) {
    case 'Urgent':
      return 'bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/30';
    case 'High':
      return 'bg-[#F97316]/15 text-[#C2410C] dark:text-[#FDBA74] border-[#F97316]/35';
    case 'Medium':
      return 'bg-[#D4AF37]/15 text-[#8A6D15] dark:text-[#D4AF37] border-[#D4AF37]/35';
    default:
      return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
}

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export const KanbanView: React.FC = () => {
  const { data, addKanbanTask, updateKanbanTask, moveKanbanTask, deleteKanbanTask } =
    useBusiness();
  const { dateFormat } = data.settings;
  const todayIso = toLocalDateInputValue();
  const currentPeriod = getCurrentPeriod();

  const tasks = useMemo(
    () => (Array.isArray(data.kanbanTasks) ? data.kanbanTasks : []),
    [data.kanbanTasks]
  );

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([currentPeriod]);
    const y = new Date().getFullYear();
    set.add(`${y}-Q1`);
    set.add(`${y}-Q2`);
    set.add(`${y}-Q3`);
    set.add(`${y}-Q4`);
    for (const t of tasks) {
      if (t.period) set.add(t.period);
    }
    return Array.from(set).sort();
  }, [currentPeriod, tasks]);

  const [periodFilter, setPeriodFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | KanbanPriority>('ALL');
  const [search, setSearch] = useState('');

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanStatus | null>(null);

  const [quickAddCol, setQuickAddCol] = useState<KanbanStatus | null>(null);
  const [quickTitle, setQuickTitle] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<KanbanTask | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KanbanTask | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [newChecklistText, setNewChecklistText] = useState('');

  const [form, setForm] = useState<{
    title: string;
    description: string;
    status: KanbanStatus;
    priority: KanbanPriority;
    period: string;
    assignee: string;
    category: string;
    startDate: string;
    dueDate: string;
    checklist: KanbanChecklistItem[];
  }>({
    title: '',
    description: '',
    status: 'todo',
    priority: 'Medium',
    period: currentPeriod,
    assignee: '',
    category: 'Operations',
    startDate: todayIso,
    dueDate: '',
    checklist: [],
  });

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (periodFilter !== 'ALL' && t.period !== periodFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''} ${t.assignee || ''} ${t.category || ''} ${t.period}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodFilter, priorityFilter, search, tasks]);

  const stats = useMemo(() => {
    const total = filteredTasks.length;
    const inProgress = filteredTasks.filter((t) => t.status === 'in-progress').length;
    const done = filteredTasks.filter((t) => t.status === 'done').length;
    const overdue = filteredTasks.filter(
      (t) => t.status !== 'done' && t.dueDate && t.dueDate.slice(0, 10) < todayIso
    ).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, inProgress, done, overdue, pct };
  }, [filteredTasks, todayIso]);

  const openCreateModal = (status: KanbanStatus = 'todo') => {
    setEditingTask(null);
    setFormError(null);
    setNewChecklistText('');
    setForm({
      title: '',
      description: '',
      status,
      priority: 'Medium',
      period: periodFilter === 'ALL' ? currentPeriod : periodFilter,
      assignee: '',
      category: 'Operations',
      startDate: todayIso,
      dueDate: '',
      checklist: [],
    });
    setModalOpen(true);
  };

  const openEditModal = (task: KanbanTask) => {
    setEditingTask(task);
    setFormError(null);
    setNewChecklistText('');
    setForm({
      title: task.title,
      description: task.description || '',
      status: task.status,
      priority: task.priority,
      period: task.period || currentPeriod,
      assignee: task.assignee || '',
      category: task.category || 'Operations',
      startDate: task.startDate || '',
      dueDate: task.dueDate || '',
      checklist: Array.isArray(task.checklist) ? [...task.checklist] : [],
    });
    setModalOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.title.trim()) {
      setFormError('Activity title is required.');
      return;
    }
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      status: form.status,
      priority: form.priority,
      period: form.period.trim() || currentPeriod,
      assignee: form.assignee.trim() || undefined,
      category: form.category.trim() || undefined,
      startDate: form.startDate || undefined,
      dueDate: form.dueDate || undefined,
      checklist: form.checklist,
    };
    const res = editingTask
      ? updateKanbanTask(editingTask.id, payload)
      : addKanbanTask(payload);
    if (!res.ok) {
      setFormError(res.error || 'Could not save activity.');
      return;
    }
    setModalOpen(false);
  };

  const handleQuickAdd = (status: KanbanStatus) => {
    const title = quickTitle.trim();
    if (!title) return;
    addKanbanTask({
      title,
      status,
      priority: 'Medium',
      period: periodFilter === 'ALL' ? currentPeriod : periodFilter,
      category: 'Operations',
      checklist: [],
    });
    setQuickTitle('');
    setQuickAddCol(null);
  };

  const handleDropOnColumn = (targetStatus: KanbanStatus) => {
    if (draggedId) {
      moveKanbanTask(draggedId, targetStatus);
    }
    setDraggedId(null);
    setDragOverCol(null);
  };

  const handleAddChecklistItem = () => {
    const text = newChecklistText.trim();
    if (!text) return;
    setForm((f) => ({
      ...f,
      checklist: [...f.checklist, { id: generateId('chk'), text, done: false }],
    }));
    setNewChecklistText('');
  };

  const handleToggleChecklistInModal = (id: string) => {
    setForm((f) => ({
      ...f,
      checklist: f.checklist.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      ),
    }));
  };

  const handleRemoveChecklistInModal = (id: string) => {
    setForm((f) => ({
      ...f,
      checklist: f.checklist.filter((item) => item.id !== id),
    }));
  };

  const employeeSuggestions = useMemo(
    () => (data.employees || []).map((e) => e.fullName).filter(Boolean),
    [data.employees]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Execution Board
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Activity Kanban
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Organize, drag, and track company activities across every period in real time.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal('todo')}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#090909] shadow-sm transition-all hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>New Activity</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Total Activities
            </span>
            <Kanban className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {stats.total}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              In Progress
            </span>
            <Clock className="h-4 w-4 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {stats.inProgress}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Overdue
            </span>
            <AlertTriangle className="h-4 w-4 text-red-500" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {stats.overdue}
          </p>
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/35 bg-[#090909] dark:bg-[#181818] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#FFFFFF]/70">Completed</span>
            <CheckCircle2 className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-2xl font-bold font-mono tabular-nums text-[#D4AF37]">
              {stats.done}
            </p>
            <span className="text-xs font-mono text-[#FFFFFF]/70">{stats.pct}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#FFFFFF]/15">
            <div
              className="h-full rounded-full bg-[#D4AF37] transition-all duration-300"
              style={{ width: `${stats.pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-3 rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-3.5 sm:p-4 sm:items-center">
        <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search activities, assignees..."
            className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] py-2 pl-9 pr-3 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
        >
          <option value="ALL">All Periods</option>
          {availablePeriods.map((p) => (
            <option key={p} value={p}>
              Period: {p}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | KanbanPriority)}
          className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
        >
          <option value="ALL">All Priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p} Priority
            </option>
          ))}
        </select>
      </div>

      {/* Kanban Board */}
      <div className="overflow-x-auto pb-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 min-w-0 xl:min-w-[1140px]">
          {COLUMNS.map((col, colIdx) => {
            const colTasks = filteredTasks
              .filter((t) => t.status === col.id)
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            const isOver = dragOverCol === col.id;

            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.id) setDragOverCol(col.id);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.id) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnColumn(col.id);
                }}
                className={`flex flex-col rounded-2xl border-t-4 border border-[#090909]/10 dark:border-[#FFFFFF]/12 ${col.accent} bg-[#090909]/[0.025] dark:bg-[#111111] p-3 min-h-[420px] transition-colors ${
                  isOver ? 'ring-2 ring-[#D4AF37] bg-[#D4AF37]/[0.06]' : ''
                }`}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between px-1 pb-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[#090909] dark:text-[#FFFFFF]">
                      {col.label}
                    </h2>
                    <span className="rounded-md bg-[#090909]/8 dark:bg-[#FFFFFF]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#090909]/70 dark:text-[#FFFFFF]/70">
                      {colTasks.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAddCol(quickAddCol === col.id ? null : col.id);
                      setQuickTitle('');
                    }}
                    className="rounded-lg p-1 text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:bg-[#D4AF37]/20 hover:text-[#D4AF37]"
                    title={`Quick add to ${col.label}`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {/* Inline Quick Add */}
                {quickAddCol === col.id && (
                  <div className="mb-3 rounded-xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#181818] p-2.5 space-y-2 shadow-sm">
                    <input
                      type="text"
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQuickAdd(col.id);
                        } else if (e.key === 'Escape') {
                          setQuickAddCol(null);
                        }
                      }}
                      placeholder="Activity title..."
                      className="w-full rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-transparent px-2.5 py-1.5 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                      autoFocus
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQuickAddCol(null)}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAdd(col.id)}
                        className="rounded-lg bg-[#D4AF37] px-2.5 py-1 text-[11px] font-semibold text-[#090909]"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}

                {/* Cards */}
                <div className="space-y-2.5 flex-1">
                  {colTasks.map((task) => {
                    const isOverdue =
                      task.status !== 'done' &&
                      Boolean(task.dueDate) &&
                      task.dueDate!.slice(0, 10) < todayIso;
                    const checklist = task.checklist || [];
                    const doneChecks = checklist.filter((c) => c.done).length;

                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggedId(task.id)}
                        onDragEnd={() => {
                          setDraggedId(null);
                          setDragOverCol(null);
                        }}
                        className={`group cursor-grab active:cursor-grabbing rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#181818] p-3 shadow-sm transition-all hover:border-[#D4AF37]/70 ${
                          draggedId === task.id ? 'opacity-40' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${priorityBadge(
                              task.priority
                            )}`}
                          >
                            {task.priority}
                          </span>
                          <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              className="rounded p-1 text-[#090909]/50 dark:text-[#FFFFFF]/50 hover:text-[#D4AF37]"
                              title="Edit"
                            >
                              <Edit2 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(task)}
                              className="rounded p-1 text-[#090909]/50 dark:text-[#FFFFFF]/50 hover:text-red-500"
                              title="Delete"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          className="mt-2 block w-full text-left"
                        >
                          <p className="text-xs font-bold leading-snug text-[#090909] dark:text-[#FFFFFF]">
                            {task.title}
                          </p>
                          {task.description && (
                            <p className="mt-1 line-clamp-2 text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                              {task.description}
                            </p>
                          )}
                        </button>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                          {task.period && (
                            <span className="rounded bg-[#090909]/[0.05] dark:bg-[#FFFFFF]/8 px-1.5 py-0.5 font-mono">
                              {task.period}
                            </span>
                          )}
                          {task.category && (
                            <span className="rounded bg-[#D4AF37]/12 px-1.5 py-0.5 text-[#8A6D15] dark:text-[#D4AF37] font-medium">
                              {task.category}
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <div className="flex items-center gap-2 text-[#090909]/55 dark:text-[#FFFFFF]/55 min-w-0">
                            {task.assignee && (
                              <span className="inline-flex items-center gap-1 truncate max-w-[100px]">
                                <User className="h-3 w-3 shrink-0 text-[#D4AF37]" />
                                <span className="truncate">{task.assignee}</span>
                              </span>
                            )}
                            {checklist.length > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <CheckSquare className="h-3 w-3 text-[#D4AF37]" />
                                {doneChecks}/{checklist.length}
                              </span>
                            )}
                          </div>
                          {task.dueDate && (
                            <span
                              className={`inline-flex items-center gap-1 font-mono ${
                                isOverdue
                                  ? 'font-bold text-red-600 dark:text-red-400'
                                  : 'text-[#090909]/55 dark:text-[#FFFFFF]/55'
                              }`}
                            >
                              <Calendar className="h-3 w-3" />
                              {formatDate(task.dueDate, dateFormat)}
                            </span>
                          )}
                        </div>

                        {/* Quick Move Buttons for Mobile / Touch */}
                        <div className="mt-2.5 pt-2 border-t border-[#090909]/8 dark:border-[#FFFFFF]/8 flex items-center justify-between">
                          <button
                            type="button"
                            disabled={colIdx === 0}
                            onClick={() => moveKanbanTask(task.id, COLUMNS[colIdx - 1].id)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/8 dark:hover:bg-[#FFFFFF]/10 disabled:opacity-25 disabled:cursor-not-allowed"
                          >
                            <ArrowLeft className="h-3 w-3" />
                            <span>Prev</span>
                          </button>
                          <button
                            type="button"
                            disabled={colIdx === COLUMNS.length - 1}
                            onClick={() => moveKanbanTask(task.id, COLUMNS[colIdx + 1].id)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#D4AF37]/20 hover:text-[#D4AF37] disabled:opacity-25 disabled:cursor-not-allowed"
                          >
                            <span>Next</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {colTasks.length === 0 && quickAddCol !== col.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddCol(col.id);
                        setQuickTitle('');
                      }}
                      className="flex h-20 w-full items-center justify-center rounded-xl border border-dashed border-[#090909]/15 dark:border-[#FFFFFF]/15 text-xs text-[#090909]/40 dark:text-[#FFFFFF]/40 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
                    >
                      Drop here or + add
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Task Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-4">
              <h2 className="text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingTask ? 'Edit Activity' : 'New Kanban Activity'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="mt-5 space-y-4">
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
                  placeholder="e.g. Complete quarterly stock audit"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Column
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value as KanbanStatus }))
                    }
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Priority
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, priority: e.target.value as KanbanPriority }))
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
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Period
                  </label>
                  <input
                    type="text"
                    list="kanban-periods"
                    value={form.period}
                    onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))}
                    placeholder="2027-01 or 2027-Q1"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <datalist id="kanban-periods">
                    {availablePeriods.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Assignee
                  </label>
                  <input
                    type="text"
                    list="kanban-employees"
                    value={form.assignee}
                    onChange={(e) => setForm((f) => ({ ...f, assignee: e.target.value }))}
                    placeholder="Person or team"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <datalist id="kanban-employees">
                    {employeeSuggestions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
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
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Details, acceptance criteria, or notes..."
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              {/* Subtask Checklist */}
              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                  Checklist ({form.checklist.filter((c) => c.done).length}/{form.checklist.length})
                </label>
                <div className="space-y-1.5 mb-2">
                  {form.checklist.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.02] dark:bg-[#181818] px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleChecklistInModal(item.id)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1"
                      >
                        {item.done ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
                        )}
                        <span
                          className={`truncate ${
                            item.done
                              ? 'line-through text-[#090909]/45 dark:text-[#FFFFFF]/45'
                              : 'text-[#090909] dark:text-[#FFFFFF]'
                          }`}
                        >
                          {item.text}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveChecklistInModal(item.id)}
                        className="p-0.5 text-[#090909]/40 dark:text-[#FFFFFF]/40 hover:text-red-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newChecklistText}
                    onChange={(e) => setNewChecklistText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChecklistItem();
                      }
                    }}
                    placeholder="Add subtask step..."
                    className="flex-1 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-1.5 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddChecklistItem}
                    className="rounded-xl border border-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
                  >
                    Add
                  </button>
                </div>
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
                  {editingTask ? 'Save Changes' : 'Create Activity'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Activity Card"
        message={`Delete "${deleteTarget?.title ?? ''}" from the Activity Kanban board? This updates in real time across all connected devices.`}
        confirmLabel="Delete Activity"
        onConfirm={() => {
          if (deleteTarget) deleteKanbanTask(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
