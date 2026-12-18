import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Receipt, Search, Trash2, X } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { Expense, ExpenseCategory, PaymentMethod } from '../types/business';
import {
  EXPENSE_CATEGORIES,
  formatCurrency,
  formatDate,
  PAYMENT_METHODS,
  toLocalDateInputValue,
} from '../utils/calculations';
import { exportExpensesCsv } from '../utils/csvExport';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

export const ExpensesView: React.FC = () => {
  const { data, recordExpense, updateExpense, deleteExpense } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form
  const [date, setDate] = useState(() => toLocalDateInputValue());
  const [category, setCategory] = useState<ExpenseCategory>('Rent');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');

  const openCreateModal = () => {
    setEditingExpense(null);
    setFormError(null);
    setDate(toLocalDateInputValue());
    setCategory('Rent');
    setDescription('');
    setAmount('');
    setPaymentMethod('Cash');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setFormError(null);
    setDate(toLocalDateInputValue(new Date(exp.date)));
    setCategory(exp.category);
    setDescription(exp.description);
    setAmount(String(exp.amount));
    setPaymentMethod(exp.paymentMethod);
    setNotes(exp.notes || '');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const amtNum = Number(amount);
    if (!description.trim()) {
      setFormError('Description is required.');
      return;
    }
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setFormError('Expense amount must be greater than zero.');
      return;
    }

    const isoDate = new Date(`${date}T12:00:00`).toISOString();

    if (editingExpense) {
      const res = updateExpense(editingExpense.id, {
        date: isoDate,
        category,
        description,
        amount: amtNum,
        paymentMethod,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not update expense.');
        return;
      }
    } else {
      const res = recordExpense({
        date: isoDate,
        category,
        description,
        amount: amtNum,
        paymentMethod,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not record expense.');
        return;
      }
    }
    setModalOpen(false);
  };

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.expenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.id.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        (e.notes || '').toLowerCase().includes(q)
      );
    });
  }, [data.expenses, search, categoryFilter]);

  const totalFiltered = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const byCategory = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const cat of EXPENSE_CATEGORIES) map.set(cat, 0);
    for (const e of filteredExpenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.amount);
    }
    return EXPENSE_CATEGORIES.map((cat) => ({
      category: cat,
      total: map.get(cat) || 0,
    })).filter((c) => c.total > 0);
  }, [filteredExpenses]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Operating Expenses
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Track rent, salaries, transport, electricity, internet, marketing, and other operating costs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportExpensesCsv(filteredExpenses, dateFormat, currency)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Expenses CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Record Expense
          </button>
        </div>
      </div>

      {/* Summary & Category Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#090909] dark:bg-[#161616] p-5 text-[#FFFFFF]">
          <p className="text-xs text-[#FFFFFF]/65">Total Operating Expenses</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#D4AF37]">
            {formatCurrency(totalFiltered, currency)}
          </p>
          <p className="mt-1 text-xs text-[#FFFFFF]/60">
            {filteredExpenses.length} {filteredExpenses.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="lg:col-span-3 rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <p className="text-xs font-semibold text-[#090909]/70 dark:text-[#FFFFFF]/70 mb-3">
            Category Distribution
          </p>
          {byCategory.length === 0 ? (
            <p className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50">No operating expenses in current filter.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {byCategory.map((item) => (
                <div key={item.category} className="rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2">
                  <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">{item.category}</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(item.total, currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/45 dark:text-[#FFFFFF]/45" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, category, description, or notes..."
            className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] py-2.5 pl-10 pr-4 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', ...EXPENSE_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                  : 'border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37]'
              }`}
            >
              {cat === 'ALL' ? 'All Categories' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Empty */}
      {data.expenses.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No Operating Expenses Recorded"
          description="Log rent, staff salaries, utilities, transport, and marketing expenses to calculate true daily and monthly net profit."
          actionLabel="Record First Expense"
          onAction={openCreateModal}
        />
      ) : filteredExpenses.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Matching Expenses"
          description="Try clearing your search or selecting All Categories."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] text-xs font-medium text-[#FFFFFF]">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Expense ID</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Date</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Category</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Description</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Amount</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Payment</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Notes</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                {filteredExpenses.map((e) => (
                  <tr key={e.id} className="transition-colors hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {e.id}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {formatDate(e.date, dateFormat)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                      {e.category}
                    </td>
                    <td className="px-4 py-3 text-[#090909] dark:text-[#FFFFFF]">{e.description}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                      {formatCurrency(e.amount, currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {e.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60 max-w-[200px] truncate">
                      {e.notes || '—'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(e)}
                          className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#D4AF37] hover:text-[#D4AF37] dark:hover:text-[#090909]"
                          aria-label={`Edit expense ${e.id}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(e)}
                          className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                          aria-label={`Delete expense ${e.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
              <h2 className="font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingExpense ? `Edit Expense ${editingExpense.id}` : 'Record Operating Expense'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {formError && (
                <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-4 py-3 text-xs font-medium text-[#D4AF37]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Description *
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Monthly shop rent or MTN fiber internet"
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Amount ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Payment Method *
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Receipt number or vendor details"
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-4 py-2.5 text-sm font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#090909] dark:hover:border-[#D4AF37]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
                >
                  {editingExpense ? 'Save Changes' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Operating Expense"
        message={
          deleteTarget
            ? `Delete expense ${deleteTarget.id} (${deleteTarget.category}: ${deleteTarget.description})? Daily and monthly net profit will update immediately.`
            : ''
        }
        onConfirm={() => {
          if (deleteTarget) {
            deleteExpense(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
