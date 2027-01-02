import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type { DebtorRecord, DebtorStatus, PaymentMethod } from '../types/business';
import {
  formatCurrency,
  formatDate,
  toLocalDateInputValue,
} from '../utils/calculations';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

const NON_CREDIT_METHODS: Exclude<PaymentMethod, 'Credit'>[] = [
  'Cash',
  'Mobile Money',
  'Bank',
];

function getEffectiveStatus(debtor: DebtorRecord, todayIso: string): DebtorStatus {
  const balance = Math.max(0, debtor.totalAmount - debtor.amountPaid);
  if (balance <= 0.001) return 'paid';
  if (debtor.dueDate && debtor.dueDate.slice(0, 10) < todayIso) return 'overdue';
  if (debtor.amountPaid > 0) return 'partial';
  return 'unpaid';
}

function daysOverdue(dueDate: string, todayIso: string): number {
  const d = new Date(`${dueDate.slice(0, 10)}T00:00:00Z`);
  const t = new Date(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || Number.isNaN(t.getTime())) return 0;
  return Math.max(0, Math.floor((t.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)));
}

function statusBadge(status: DebtorStatus): { label: string; cls: string } {
  switch (status) {
    case 'paid':
      return {
        label: 'Paid',
        cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      };
    case 'partial':
      return {
        label: 'Partial',
        cls: 'bg-[#D4AF37]/15 text-[#8A6D15] dark:text-[#D4AF37] border-[#D4AF37]/40',
      };
    case 'overdue':
      return {
        label: 'Overdue',
        cls: 'bg-red-500/12 text-red-600 dark:text-red-300 border-red-500/30',
      };
    default:
      return {
        label: 'Unpaid',
        cls: 'bg-[#090909]/8 text-[#090909] dark:bg-[#FFFFFF]/10 dark:text-[#FFFFFF]/85 border-[#090909]/15 dark:border-[#FFFFFF]/15',
      };
  }
}

export const DebtorsView: React.FC = () => {
  const {
    data,
    addDebtor,
    updateDebtor,
    recordDebtorPayment,
    deleteDebtorPayment,
    deleteDebtor,
    importCreditSalesToDebtors,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;
  const todayIso = toLocalDateInputValue();
  const currentMonth = todayIso.slice(0, 7);

  const debtors = useMemo(
    () => (Array.isArray(data.debtors) ? data.debtors : []),
    [data.debtors]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DebtorStatus>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDebtor, setEditingDebtor] = useState<DebtorRecord | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<DebtorRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DebtorRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  const [form, setForm] = useState({
    customerName: '',
    phone: '',
    email: '',
    address: '',
    invoiceRef: '',
    description: '',
    totalAmount: '',
    amountPaid: '',
    issueDate: todayIso,
    dueDate: (() => {
      const d = new Date();
      d.setDate(d.getDate() + 30);
      return d.toISOString().slice(0, 10);
    })(),
    notes: '',
  });

  const [payForm, setPayForm] = useState<{
    amount: string;
    date: string;
    paymentMethod: Exclude<PaymentMethod, 'Credit'>;
    reference: string;
    notes: string;
  }>({
    amount: '',
    date: todayIso,
    paymentMethod: 'Cash',
    reference: '',
    notes: '',
  });

  const unlinkedCreditSalesCount = useMemo(() => {
    const linked = new Set(
      debtors.map((d) => d.linkedSaleId).filter((v): v is string => Boolean(v))
    );
    return data.sales.filter((s) => s.paymentMethod === 'Credit' && !linked.has(s.id)).length;
  }, [data.sales, debtors]);

  const metrics = useMemo(() => {
    let totalOutstanding = 0;
    let overdueBalance = 0;
    let collectedThisMonth = 0;
    let activeCount = 0;
    const aging = { current: 0, d30: 0, d60: 0, d60plus: 0 };

    for (const d of debtors) {
      const bal = Math.max(0, d.totalAmount - d.amountPaid);
      if (bal > 0.001) {
        activeCount += 1;
        totalOutstanding += bal;
        const ov = daysOverdue(d.dueDate, todayIso);
        if (ov <= 0) {
          aging.current += bal;
        } else {
          overdueBalance += bal;
          if (ov <= 30) aging.d30 += bal;
          else if (ov <= 60) aging.d60 += bal;
          else aging.d60plus += bal;
        }
      }
      for (const p of d.payments || []) {
        if ((p.date || '').slice(0, 7) === currentMonth) {
          collectedThisMonth += Number(p.amount || 0);
        }
      }
    }
    return { totalOutstanding, overdueBalance, collectedThisMonth, activeCount, aging };
  }, [currentMonth, debtors, todayIso]);

  const filteredDebtors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return debtors
      .filter((d) => {
        const eff = getEffectiveStatus(d, todayIso);
        if (statusFilter !== 'ALL' && eff !== statusFilter) return false;
        if (q) {
          const hay = `${d.customerName} ${d.phone || ''} ${d.email || ''} ${d.invoiceRef || ''} ${d.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const balA = Math.max(0, a.totalAmount - a.amountPaid);
        const balB = Math.max(0, b.totalAmount - b.amountPaid);
        if (balA > 0 && balB <= 0) return -1;
        if (balA <= 0 && balB > 0) return 1;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [debtors, search, statusFilter, todayIso]);

  const openCreateModal = () => {
    const due = new Date();
    due.setDate(due.getDate() + 30);
    setEditingDebtor(null);
    setFormError(null);
    setForm({
      customerName: '',
      phone: '',
      email: '',
      address: '',
      invoiceRef: '',
      description: '',
      totalAmount: '',
      amountPaid: '0',
      issueDate: todayIso,
      dueDate: due.toISOString().slice(0, 10),
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (debtor: DebtorRecord) => {
    setEditingDebtor(debtor);
    setFormError(null);
    setForm({
      customerName: debtor.customerName,
      phone: debtor.phone || '',
      email: debtor.email || '',
      address: debtor.address || '',
      invoiceRef: debtor.invoiceRef || '',
      description: debtor.description,
      totalAmount: String(debtor.totalAmount),
      amountPaid: String(debtor.amountPaid),
      issueDate: debtor.issueDate,
      dueDate: debtor.dueDate,
      notes: debtor.notes || '',
    });
    setModalOpen(true);
  };

  const openPaymentModal = (debtor: DebtorRecord) => {
    const remaining = Math.max(0, debtor.totalAmount - debtor.amountPaid);
    setPaymentTarget(debtor);
    setPayError(null);
    setPayForm({
      amount: String(remaining),
      date: todayIso,
      paymentMethod: 'Cash',
      reference: '',
      notes: '',
    });
  };

  const handleSaveDebtor = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const total = Number(form.totalAmount);
    if (!form.customerName.trim()) {
      setFormError('Customer name is required.');
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setFormError('Please enter a valid positive debt amount.');
      return;
    }
    const payload = {
      customerName: form.customerName.trim(),
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      address: form.address.trim() || undefined,
      invoiceRef: form.invoiceRef.trim() || undefined,
      description: form.description.trim() || 'Credit balance',
      totalAmount: total,
      amountPaid: Math.max(0, Number(form.amountPaid) || 0),
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      notes: form.notes.trim() || undefined,
    };
    const res = editingDebtor
      ? updateDebtor(editingDebtor.id, payload)
      : addDebtor(payload);
    if (!res.ok) {
      setFormError(res.error || 'Could not save debtor.');
      return;
    }
    setModalOpen(false);
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    setPayError(null);
    const amt = Number(payForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a payment amount greater than zero.');
      return;
    }
    const res = recordDebtorPayment(paymentTarget.id, {
      amount: amt,
      date: payForm.date,
      paymentMethod: payForm.paymentMethod,
      reference: payForm.reference.trim() || undefined,
      notes: payForm.notes.trim() || undefined,
    });
    if (!res.ok) {
      setPayError(res.error || 'Could not record payment.');
      return;
    }
    setPaymentTarget(null);
  };

  const totalAgingDenom = Math.max(
    1,
    metrics.aging.current + metrics.aging.d30 + metrics.aging.d60 + metrics.aging.d60plus
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Accounts Receivable
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Debtors Management
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Track customer credit balances, due dates, partial repayments, and overdue aging in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {unlinkedCreditSalesCount > 0 && (
            <button
              type="button"
              onClick={() => importCreditSalesToDebtors()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37] bg-[#090909] dark:bg-[#181818] px-4 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Import Credit Sales ({unlinkedCreditSalesCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#090909] shadow-sm transition-all hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Add Debtor</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[#D4AF37]/35 bg-[#090909] dark:bg-[#181818] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#FFFFFF]/70">Total Outstanding</span>
            <Wallet className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#D4AF37] truncate">
            {formatCurrency(metrics.totalOutstanding, currency)}
          </p>
          <p className="mt-1 text-xs text-[#FFFFFF]/55">Receivable balance</p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Overdue Balance
            </span>
            <AlertTriangle className="h-4 w-4 text-red-500" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 truncate">
            {formatCurrency(metrics.overdueBalance, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">Past due date</p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Collected This Month
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(metrics.collectedThisMonth, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Payments received
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Active Debtors
            </span>
            <Users className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {metrics.activeCount}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Of {debtors.length} total accounts
          </p>
        </div>
      </div>

      {/* Aging Summary Bar */}
      {metrics.totalOutstanding > 0 && (
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#090909]/65 dark:text-[#FFFFFF]/65">
              Receivables Aging Breakdown
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#090909]/60 dark:text-[#FFFFFF]/60">
              {formatCurrency(metrics.totalOutstanding, currency)} open
            </span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#090909]/8 dark:bg-[#FFFFFF]/10">
            <div
              className="bg-emerald-500 h-full transition-all"
              style={{ width: `${(metrics.aging.current / totalAgingDenom) * 100}%` }}
              title="Current (Not Due)"
            />
            <div
              className="bg-[#D4AF37] h-full transition-all"
              style={{ width: `${(metrics.aging.d30 / totalAgingDenom) * 100}%` }}
              title="1–30 Days Overdue"
            />
            <div
              className="bg-[#F97316] h-full transition-all"
              style={{ width: `${(metrics.aging.d60 / totalAgingDenom) * 100}%` }}
              title="31–60 Days Overdue"
            />
            <div
              className="bg-red-500 h-full transition-all"
              style={{ width: `${(metrics.aging.d60plus / totalAgingDenom) * 100}%` }}
              title="60+ Days Overdue"
            />
          </div>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {[
              { label: 'Current', color: 'bg-emerald-500', value: metrics.aging.current },
              { label: '1–30d Overdue', color: 'bg-[#D4AF37]', value: metrics.aging.d30 },
              { label: '31–60d Overdue', color: 'bg-[#F97316]', value: metrics.aging.d60 },
              { label: '60+d Overdue', color: 'bg-red-500', value: metrics.aging.d60plus },
            ].map((b) => (
              <div key={b.label} className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${b.color}`} />
                <div className="min-w-0">
                  <p className="text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">{b.label}</p>
                  <p className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] truncate">
                    {formatCurrency(b.value, currency)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3 rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-3.5 sm:p-4 sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, phone, invoice..."
            className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] py-2 pl-9 pr-3 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'unpaid', 'partial', 'overdue', 'paid'] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#090909] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#090909]'
                    : 'bg-[#090909]/[0.04] dark:bg-[#181818] text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#D4AF37]'
                }`}
              >
                {st === 'ALL' ? 'All' : statusBadge(st).label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Debtors Ledger */}
      <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] overflow-hidden">
        {filteredDebtors.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Wallet}
              title={debtors.length === 0 ? 'No debtors recorded yet' : 'No matching debtors'}
              description={
                debtors.length === 0
                  ? 'Add customers who owe your business money or import existing credit sales to track repayments.'
                  : 'Adjust your search or status filter to see matching accounts.'
              }
              actionLabel={debtors.length === 0 ? 'Add First Debtor' : undefined}
              onAction={debtors.length === 0 ? openCreateModal : undefined}
            />
          </div>
        ) : (
          <div className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
            {filteredDebtors.map((debtor) => {
              const effStatus = getEffectiveStatus(debtor, todayIso);
              const badge = statusBadge(effStatus);
              const balance = Math.max(0, debtor.totalAmount - debtor.amountPaid);
              const pctPaid =
                debtor.totalAmount > 0
                  ? Math.min(100, Math.round((debtor.amountPaid / debtor.totalAmount) * 100))
                  : 0;
              const overdueDays = balance > 0 ? daysOverdue(debtor.dueDate, todayIso) : 0;
              const isExpanded = expandedId === debtor.id;

              return (
                <div key={debtor.id} className="transition-colors hover:bg-[#D4AF37]/[0.025]">
                  <div className="p-4 sm:p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[#090909] dark:text-[#FFFFFF]">
                          {debtor.customerName}
                        </h3>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                          {overdueDays > 0 ? ` · ${overdueDays}d` : ''}
                        </span>
                        {debtor.invoiceRef && (
                          <span className="font-mono text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            #{debtor.invoiceRef}
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-[#090909]/70 dark:text-[#FFFFFF]/70">
                        {debtor.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                        {debtor.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-[#D4AF37]" />
                            {debtor.phone}
                          </span>
                        )}
                        <span>Issued: {formatDate(debtor.issueDate, dateFormat)}</span>
                        <span
                          className={
                            overdueDays > 0 ? 'font-semibold text-red-600 dark:text-red-400' : ''
                          }
                        >
                          Due: {formatDate(debtor.dueDate, dateFormat)}
                        </span>
                      </div>

                      <div className="max-w-sm pt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#090909]/10 dark:bg-[#FFFFFF]/10">
                          <div
                            className={`h-full rounded-full transition-all ${
                              effStatus === 'paid' ? 'bg-emerald-500' : 'bg-[#D4AF37]'
                            }`}
                            style={{ width: `${pctPaid}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-[#090909]/60 dark:text-[#FFFFFF]/60">
                          {pctPaid}% paid
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 lg:shrink-0">
                      <div className="grid grid-cols-3 sm:flex sm:items-center gap-4 text-left sm:text-right">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-[#090909]/50 dark:text-[#FFFFFF]/50">
                            Total
                          </p>
                          <p className="font-mono text-xs font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                            {formatCurrency(debtor.totalAmount, currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-[#090909]/50 dark:text-[#FFFFFF]/50">
                            Paid
                          </p>
                          <p className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(debtor.amountPaid, currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-[#090909]/50 dark:text-[#FFFFFF]/50">
                            Balance
                          </p>
                          <p
                            className={`font-mono text-sm font-bold tabular-nums ${
                              balance > 0
                                ? 'text-[#090909] dark:text-[#D4AF37]'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {formatCurrency(balance, currency)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {balance > 0.001 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(debtor)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] transition-colors whitespace-nowrap"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            <span>Pay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : debtor.id)}
                          className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 p-2 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                          title="Payment History"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(debtor)}
                          className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 p-2 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-[#D4AF37] hover:text-[#D4AF37]"
                          title="Edit Debtor"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(debtor)}
                          className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 p-2 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-red-500/50 hover:text-red-500"
                          title="Delete Debtor"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expandable Payment Ledger */}
                  {isExpanded && (
                    <div className="border-t border-[#090909]/8 dark:border-[#FFFFFF]/8 bg-[#090909]/[0.02] dark:bg-[#161616] px-4 sm:px-6 py-4">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#090909]/65 dark:text-[#FFFFFF]/65">
                          Payment History ({debtor.payments?.length || 0})
                        </h4>
                        {balance > 0.001 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(debtor)}
                            className="text-xs font-semibold text-[#D4AF37] hover:underline"
                          >
                            + Record Payment
                          </button>
                        )}
                      </div>
                      {(!debtor.payments || debtor.payments.length === 0) ? (
                        <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                          No payments recorded for this account yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {debtor.payments.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[#090909]/8 dark:border-[#FFFFFF]/8 bg-[#FFFFFF] dark:bg-[#121212] px-3.5 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                  {formatCurrency(p.amount, currency)}
                                </span>
                                <span className="mx-2 text-[#090909]/30 dark:text-[#FFFFFF]/30">
                                  ·
                                </span>
                                <span className="font-medium text-[#090909] dark:text-[#FFFFFF]">
                                  {p.paymentMethod}
                                </span>
                                <span className="mx-2 text-[#090909]/30 dark:text-[#FFFFFF]/30">
                                  ·
                                </span>
                                <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">
                                  {formatDate(p.date, dateFormat)}
                                </span>
                                {p.reference && (
                                  <span className="ml-2 font-mono text-[11px] text-[#090909]/50 dark:text-[#FFFFFF]/50">
                                    Ref: {p.reference}
                                  </span>
                                )}
                                {p.notes && (
                                  <p className="mt-0.5 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                                    {p.notes}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => deleteDebtorPayment(debtor.id, p.id)}
                                className="rounded-lg p-1.5 text-[#090909]/45 dark:text-[#FFFFFF]/45 hover:bg-red-500/15 hover:text-red-500"
                                title="Reverse / Remove Payment"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {debtor.notes && (
                        <p className="mt-3 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                          <span className="font-semibold">Account Notes:</span> {debtor.notes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Debtor Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-4">
              <h2 className="text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingDebtor ? 'Edit Debtor Account' : 'Add New Debtor'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDebtor} className="mt-5 space-y-4">
              {formError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-600 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Customer / Company Name *
                  </label>
                  <input
                    type="text"
                    value={form.customerName}
                    onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                    placeholder="e.g. Kigali Boutique Ltd"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="e.g. +250 788 000 000"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Invoice / Reference #
                  </label>
                  <input
                    type="text"
                    value={form.invoiceRef}
                    onChange={(e) => setForm((f) => ({ ...f, invoiceRef: e.target.value }))}
                    placeholder="e.g. INV-2027-004"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="billing@customer.com"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                  Description / Goods Supplied *
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="e.g. Wholesale fabric order delivered on credit"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Total Debt ({currency}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={form.totalAmount}
                    onChange={(e) => setForm((f) => ({ ...f, totalAmount: e.target.value }))}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    {editingDebtor ? 'Amount Paid So Far' : 'Initial Deposit'} ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.amountPaid}
                    onChange={(e) => setForm((f) => ({ ...f, amountPaid: e.target.value }))}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={form.issueDate}
                    onChange={(e) => setForm((f) => ({ ...f, issueDate: e.target.value }))}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                    Due Date *
                  </label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1.5">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Agreed payment terms, reminder notes..."
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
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
                  {editingDebtor ? 'Save Changes' : 'Create Debtor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                  Record Repayment
                </h2>
                <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  {paymentTarget.customerName} · Balance:{' '}
                  <span className="font-mono font-semibold text-[#D4AF37]">
                    {formatCurrency(
                      Math.max(0, paymentTarget.totalAmount - paymentTarget.amountPaid),
                      currency
                    )}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="mt-4 space-y-3.5">
              {payError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-300">
                  {payError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Payment Amount ({currency}) *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPayForm((f) => ({
                        ...f,
                        amount: String(
                          Math.max(0, paymentTarget.totalAmount - paymentTarget.amountPaid)
                        ),
                      }))
                    }
                    className="text-[11px] font-semibold text-[#D4AF37] hover:underline"
                  >
                    Pay Full Balance
                  </button>
                </div>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={payForm.amount}
                  onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2.5 text-sm font-mono font-bold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={payForm.date}
                    onChange={(e) => setPayForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1">
                    Method
                  </label>
                  <select
                    value={payForm.paymentMethod}
                    onChange={(e) =>
                      setPayForm((f) => ({
                        ...f,
                        paymentMethod: e.target.value as Exclude<PaymentMethod, 'Credit'>,
                      }))
                    }
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {NON_CREDIT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1">
                  Reference / Receipt #
                </label>
                <input
                  type="text"
                  value={payForm.reference}
                  onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))}
                  placeholder="MoMo TXN, bank slip, receipt..."
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={payForm.notes}
                  onChange={(e) => setPayForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Optional payment note"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentTarget(null)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/20 px-4 py-2 text-sm font-medium text-[#090909] dark:text-[#FFFFFF]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] transition-colors"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Debtor Account"
        message={`Delete "${deleteTarget?.customerName ?? ''}" and its payment history? This updates in real time across all connected devices.`}
        confirmLabel="Delete Debtor"
        onConfirm={() => {
          if (deleteTarget) deleteDebtor(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
