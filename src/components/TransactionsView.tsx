import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Download, Search } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import {
  buildUnifiedTransactions,
  formatCurrency,
  formatDate,
  PAYMENT_METHODS,
} from '../utils/calculations';
import { exportTransactionsCsv } from '../utils/csvExport';
import { EmptyState } from './EmptyState';

export const TransactionsView: React.FC = () => {
  const { data } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Sale' | 'Purchase' | 'Expense'>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const allTransactions = useMemo(
    () => buildUnifiedTransactions(data.sales, data.purchases, data.expenses),
    [data.sales, data.purchases, data.expenses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const endMs = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;

    return allTransactions.filter((t) => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
      if (paymentFilter !== 'ALL' && t.paymentMethod !== paymentFilter) return false;

      const tMs = new Date(t.date).getTime();
      if (startMs !== null && tMs < startMs) return false;
      if (endMs !== null && tMs > endMs) return false;

      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.counterparty.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
      );
    });
  }, [allTransactions, search, typeFilter, paymentFilter, startDate, endDate]);

  const summary = useMemo(() => {
    return filtered.reduce(
      (acc, t) => {
        if (t.type === 'Sale') acc.sales += t.displayAmount;
        if (t.type === 'Purchase') acc.purchases += t.displayAmount;
        if (t.type === 'Expense') acc.expenses += t.displayAmount;
        return acc;
      },
      { sales: 0, purchases: 0, expenses: 0 }
    );
  }, [filtered]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Transaction Ledger
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Unified chronological log of all sales, inventory purchases, and operating expenses.
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportTransactionsCsv(filtered, dateFormat, currency)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Export Transactions CSV
        </button>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Matching Entries</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {filtered.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Sales Volume</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#D4AF37]">
            {formatCurrency(summary.sales, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Inventory Purchases</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(summary.purchases, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Operating Expenses</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(summary.expenses, currency)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[230px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/45 dark:text-[#FFFFFF]/45" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, item, or counterparty..."
              className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] py-2 pl-9 pr-3 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] p-1">
            {(['ALL', 'Sale', 'Purchase', 'Expense'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setTypeFilter(tp)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  typeFilter === tp
                    ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                    : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {tp === 'ALL' ? 'All Types' : `${tp}s`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            aria-label="Filter by payment method"
            className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="ALL">All Payment Methods</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Filter from date"
            className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-1.5 text-xs font-mono text-[#090909] dark:text-[#FFFFFF]"
          />
          <span className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Filter to date"
            className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-1.5 text-xs font-mono text-[#090909] dark:text-[#FFFFFF]"
          />
          {(startDate || endDate || search || typeFilter !== 'ALL' || paymentFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setTypeFilter('ALL');
                setPaymentFilter('ALL');
                setStartDate('');
                setEndDate('');
              }}
              className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3 py-2 text-xs font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37] hover:text-[#090909] dark:hover:text-[#FFFFFF]"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      {allTransactions.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title="No Transactions Yet"
          description="Every sale, inventory purchase, and operating expense you record will appear chronologically in this ledger."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Matching Transactions"
          description="Try resetting your date range or type filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] text-xs font-medium text-[#FFFFFF]">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Transaction ID</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Type</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Date & Time</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Description</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Counterparty</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Payment</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                {filtered.map((t) => (
                  <tr key={`${t.type}-${t.id}`} className="transition-colors hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {t.id}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                      <span className={t.type === 'Sale' ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'}>
                        {t.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {formatDate(t.date, dateFormat, true)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">
                      <div>{t.title}</div>
                      {t.notes && (
                        <div className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50 truncate max-w-[240px]">
                          {t.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {t.counterparty}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {t.paymentMethod}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        t.type === 'Sale' ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                      }`}
                    >
                      {t.type === 'Sale' ? '+' : '-'}
                      {formatCurrency(t.displayAmount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
