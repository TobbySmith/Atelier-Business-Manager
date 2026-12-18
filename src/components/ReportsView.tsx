import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Download } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import {
  buildDailyChartSeries,
  buildInventoryPerformance,
  buildMonthlyTrendSeries,
  calculateFinancialSummary,
  calculateTotalInventoryValue,
  EXPENSE_CATEGORIES,
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  getDateRangeForPreset,
  isWithinRange,
  toLocalDateInputValue,
} from '../utils/calculations';
import {
  exportDailySummaryCsv,
  exportExpensesCsv,
  exportInventoryCsv,
} from '../utils/csvExport';

type ReportTab =
  | 'periods'
  | 'products'
  | 'profitability'
  | 'inventory'
  | 'expenses';

export const ReportsView: React.FC = () => {
  const { data, themeMode } = useBusiness();
  const { currency, dateFormat } = data.settings;
  const isDark = themeMode === 'dark';

  const chartGridStroke = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(9,9,9,0.08)';
  const chartTickFill = isDark ? 'rgba(255,255,255,0.68)' : 'rgba(9,9,9,0.6)';
  const chartContrastColor = isDark ? '#FFFFFF' : '#090909';

  const now = new Date();
  const [activeTab, setActiveTab] = useState<ReportTab>('periods');
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(now.getFullYear(), now.getMonth(), 1);
    return toLocalDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState(() => toLocalDateInputValue(now));

  const customRange = useMemo(
    () => getDateRangeForPreset('custom', customStart, customEnd),
    [customStart, customEnd]
  );

  const dailySummary = useMemo(
    () =>
      calculateFinancialSummary(
        data.sales,
        data.purchases,
        data.expenses,
        getDateRangeForPreset('today')
      ),
    [data.sales, data.purchases, data.expenses]
  );

  const weeklySummary = useMemo(
    () =>
      calculateFinancialSummary(
        data.sales,
        data.purchases,
        data.expenses,
        getDateRangeForPreset('week')
      ),
    [data.sales, data.purchases, data.expenses]
  );

  const monthlySummary = useMemo(
    () =>
      calculateFinancialSummary(
        data.sales,
        data.purchases,
        data.expenses,
        getDateRangeForPreset('month')
      ),
    [data.sales, data.purchases, data.expenses]
  );

  const annualRange = useMemo(
    () => ({
      start: new Date(selectedYear, 0, 1, 0, 0, 0, 0),
      end: new Date(selectedYear, 11, 31, 23, 59, 59, 999),
    }),
    [selectedYear]
  );

  const annualSummary = useMemo(
    () => calculateFinancialSummary(data.sales, data.purchases, data.expenses, annualRange),
    [data.sales, data.purchases, data.expenses, annualRange]
  );

  const customSummary = useMemo(
    () => calculateFinancialSummary(data.sales, data.purchases, data.expenses, customRange),
    [data.sales, data.purchases, data.expenses, customRange]
  );

  const dailyBreakdown = useMemo(
    () =>
      buildDailyChartSeries(data.sales, data.purchases, data.expenses, customRange).filter(
        (d) => d.sales > 0 || d.purchases > 0 || d.expenses > 0
      ),
    [data.sales, data.purchases, data.expenses, customRange]
  );

  const annualMonthlySeries = useMemo(
    () => buildMonthlyTrendSeries(data.sales, data.purchases, data.expenses, selectedYear),
    [data.sales, data.purchases, data.expenses, selectedYear]
  );

  const productPerf = useMemo(
    () => buildInventoryPerformance(data.products, data.sales, customRange),
    [data.products, data.sales, customRange]
  );

  const expenseBreakdown = useMemo(() => {
    const filtered = data.expenses.filter((e) => isWithinRange(e.date, customRange));
    const total = filtered.reduce((s, e) => s + e.amount, 0);
    return EXPENSE_CATEGORIES.map((category) => {
      const catEntries = filtered.filter((e) => e.category === category);
      const amount = catEntries.reduce((s, e) => s + e.amount, 0);
      return {
        category,
        count: catEntries.length,
        amount,
        share: total > 0 ? (amount / total) * 100 : 0,
      };
    });
  }, [data.expenses, customRange]);

  const totalInventoryVal = useMemo(
    () => calculateTotalInventoryValue(data.products),
    [data.products]
  );

  const yearOptions = useMemo(() => {
    const years = new Set<number>([now.getFullYear(), now.getFullYear() - 1]);
    data.sales.forEach((s) => years.add(new Date(s.dateTime).getFullYear()));
    data.purchases.forEach((p) => years.add(new Date(p.date).getFullYear()));
    data.expenses.forEach((e) => years.add(new Date(e.date).getFullYear()));
    return Array.from(years)
      .filter((y) => !Number.isNaN(y))
      .sort((a, b) => b - a);
  }, [data.sales, data.purchases, data.expenses, now]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Reports & Analytics
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Daily, weekly, monthly, and annual financial performance, product profitability, inventory valuation, and expense breakdown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              aria-label="Report start date"
              className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
            />
            <span className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              aria-label="Report end date"
              className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              exportDailySummaryCsv(
                data.sales,
                data.purchases,
                data.expenses,
                currency,
                customStart,
                customEnd,
                dateFormat
              )
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Daily Summary CSV
          </button>
        </div>
      </div>

      {/* Report Section Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-3">
        {(
          [
            { id: 'periods', label: 'Daily / Weekly / Monthly / Annual' },
            { id: 'products', label: 'Product Sales Performance' },
            { id: 'profitability', label: 'Profitability Analysis' },
            { id: 'inventory', label: 'Inventory Valuation' },
            { id: 'expenses', label: 'Expense Breakdown' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === t.id
                ? 'bg-[#090909] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#090909]'
                : 'border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] text-[#090909]/70 dark:text-[#FFFFFF]/75 hover:border-[#D4AF37]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Period Reports */}
      {activeTab === 'periods' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Financial Period Comparison
            </h2>
            <div className="flex items-center gap-2">
              <label className="text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">Annual Year:</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-1.5 text-xs font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#090909] dark:bg-[#181818] dark:border-b dark:border-[#FFFFFF]/12 text-xs font-medium text-[#FFFFFF]">
                  <tr>
                    <th className="px-4 py-3.5">Report Period</th>
                    <th className="px-4 py-3.5 text-right">Sales</th>
                    <th className="px-4 py-3.5 text-right">COGS</th>
                    <th className="px-4 py-3.5 text-right">Gross Profit</th>
                    <th className="px-4 py-3.5 text-right">Expenses</th>
                    <th className="px-4 py-3.5 text-right">Net Profit</th>
                    <th className="px-4 py-3.5 text-right">Net Margin</th>
                    <th className="px-4 py-3.5 text-right">Purchases (Asset)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                  {[
                    { label: 'Daily Report (Today)', s: dailySummary },
                    { label: 'Weekly Report (This Week)', s: weeklySummary },
                    { label: 'Monthly Report (This Month)', s: monthlySummary },
                    { label: `Annual Report (${selectedYear})`, s: annualSummary },
                    { label: `Custom Range (${customStart} → ${customEnd})`, s: customSummary },
                  ].map((row) => (
                    <tr key={row.label} className="hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                      <td className="px-4 py-3.5 font-medium text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums dark:text-[#FFFFFF]">
                        {formatCurrency(row.s.totalSales, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#090909]/70 dark:text-[#FFFFFF]/70">
                        {formatCurrency(row.s.totalCogs, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                        {formatCurrency(row.s.grossProfit, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75">
                        {formatCurrency(row.s.totalExpenses, currency)}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-mono font-semibold tabular-nums ${
                          row.s.netProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                        }`}
                      >
                        {formatCurrency(row.s.netProfit, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums dark:text-[#FFFFFF]/85">
                        {formatPercent(row.s.netMarginPct)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#090909]/70 dark:text-[#FFFFFF]/70">
                        {formatCurrency(row.s.totalPurchases, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Annual Monthly Breakdown Chart */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  {selectedYear} Monthly Performance Overview
                </h3>
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                  Gold: Sales Revenue · {isDark ? 'White' : 'Black'}: Net Profit
                </p>
              </div>
            </div>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={annualMonthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: chartTickFill }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => formatCompactCurrency(v, '')} tick={{ fontSize: 11, fill: chartTickFill }} axisLine={false} tickLine={false} width={54} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#090909',
                      borderColor: '#D4AF37',
                      borderRadius: '12px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="sales" name="Sales" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="netProfit" name="Net Profit" fill={chartContrastColor} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Daily Activity Log for Custom Range */}
          <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
            <div className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Active Days in Custom Range ({dailyBreakdown.length} days)
              </h3>
            </div>
            {dailyBreakdown.length === 0 ? (
              <p className="p-6 text-sm text-[#090909]/55 dark:text-[#FFFFFF]/55">
                No financial activity recorded inside the selected custom date range.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#090909]/5 dark:bg-[#181818] text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Sales</th>
                      <th className="px-4 py-3 text-right">COGS</th>
                      <th className="px-4 py-3 text-right">Gross Profit</th>
                      <th className="px-4 py-3 text-right">Expenses</th>
                      <th className="px-4 py-3 text-right">Net Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                    {dailyBreakdown.map((d) => (
                      <tr key={d.dateKey} className="hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                        <td className="px-4 py-2.5 font-mono text-xs dark:text-[#FFFFFF]">{d.dateKey}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums dark:text-[#FFFFFF]">
                          {formatCurrency(d.sales, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#090909]/70 dark:text-[#FFFFFF]/70">
                          {formatCurrency(d.cogs, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums dark:text-[#FFFFFF]">
                          {formatCurrency(d.grossProfit, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75">
                          {formatCurrency(d.expenses, currency)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                            d.netProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                          }`}
                        >
                          {formatCurrency(d.netProfit, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Product Sales Performance */}
      {activeTab === 'products' && (
        <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
          <div className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 px-5 py-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Product Sales Performance ({customStart} to {customEnd})
              </h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                Ranked by revenue and gross profit contribution
              </p>
            </div>
          </div>
          {productPerf.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#090909]/55 dark:text-[#FFFFFF]/55">
              No product sales data in this date range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#090909] dark:bg-[#181818] dark:border-b dark:border-[#FFFFFF]/12 text-xs font-medium text-[#FFFFFF]">
                  <tr>
                    <th className="px-4 py-3.5">Product</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5 text-right">Units Sold</th>
                    <th className="px-4 py-3.5 text-right">Sales Revenue</th>
                    <th className="px-4 py-3.5 text-right">Gross Profit</th>
                    <th className="px-4 py-3.5 text-right">Gross Margin</th>
                    <th className="px-4 py-3.5 text-right">Remaining Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                  {productPerf.map((p) => {
                    const gm = p.revenue > 0 ? (p.grossProfit / p.revenue) * 100 : 0;
                    return (
                      <tr key={p.productId} className="hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                        <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">{p.name}</td>
                        <td className="px-4 py-3 text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70">{p.category}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]">{p.unitsSold}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums dark:text-[#FFFFFF]">
                          {formatCurrency(p.revenue, currency)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                            p.grossProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                          }`}
                        >
                          {formatCurrency(p.grossProfit, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]/85">
                          {formatPercent(gm)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]">
                          {p.quantityAvailable}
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

      {/* Tab 3: Profitability Analysis */}
      {activeTab === 'profitability' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Margin & Cost Structure ({customStart} → {customEnd})
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between border-b border-[#090909]/8 dark:border-[#FFFFFF]/10 pb-2">
                <span className="text-[#090909]/70 dark:text-[#FFFFFF]/70">Total Revenue</span>
                <span className="font-mono font-semibold tabular-nums dark:text-[#FFFFFF]">
                  {formatCurrency(customSummary.totalSales, currency)}
                </span>
              </div>
              <div className="flex justify-between border-b border-[#090909]/8 dark:border-[#FFFFFF]/10 pb-2">
                <span className="text-[#090909]/70 dark:text-[#FFFFFF]/70">Cost of Goods Sold (COGS)</span>
                <span className="font-mono tabular-nums dark:text-[#FFFFFF]/85">
                  {formatCurrency(customSummary.totalCogs, currency)}
                </span>
              </div>
              <div className="flex justify-between border-b border-[#090909]/8 dark:border-[#FFFFFF]/10 pb-2">
                <span className="font-medium text-[#090909] dark:text-[#FFFFFF]">Gross Profit</span>
                <span className="font-mono font-semibold tabular-nums text-[#D4AF37]">
                  {formatCurrency(customSummary.grossProfit, currency)} ({formatPercent(customSummary.grossMarginPct)})
                </span>
              </div>
              <div className="flex justify-between border-b border-[#090909]/8 dark:border-[#FFFFFF]/10 pb-2">
                <span className="text-[#090909]/70 dark:text-[#FFFFFF]/70">Operating Expenses</span>
                <span className="font-mono tabular-nums dark:text-[#FFFFFF]/85">
                  {formatCurrency(customSummary.totalExpenses, currency)}
                </span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="font-semibold text-[#090909] dark:text-[#FFFFFF]">Net Profit</span>
                <span
                  className={`font-mono text-base font-bold tabular-nums ${
                    customSummary.netProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                  }`}
                >
                  {formatCurrency(customSummary.netProfit, currency)} ({formatPercent(customSummary.netMarginPct)})
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#090909] dark:bg-[#121212] p-6 text-[#FFFFFF] flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#D4AF37]">
                <BarChart3 className="h-5 w-5" />
                <h2 className="text-base font-semibold">Profitability Health Indicators</h2>
              </div>
              <p className="mt-2 text-xs text-[#FFFFFF]/65 leading-relaxed">
                Calculated using perpetual weighted average cost accounting. Unsold inventory remains capitalized as an asset and is excluded from operating expenses until sold.
              </p>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#FFFFFF]/15 p-4">
                <p className="text-xs text-[#FFFFFF]/65">Gross Margin</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#D4AF37]">
                  {formatPercent(customSummary.grossMarginPct)}
                </p>
              </div>
              <div className="rounded-xl border border-[#FFFFFF]/15 p-4">
                <p className="text-xs text-[#FFFFFF]/65">Net Margin</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#FFFFFF]">
                  {formatPercent(customSummary.netMarginPct)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Inventory Valuation */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4AF37]/40 bg-[#090909] dark:bg-[#121212] p-5 text-[#FFFFFF]">
            <div>
              <p className="text-xs text-[#FFFFFF]/65">Total Capitalized Inventory Asset Value</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#D4AF37]">
                {formatCurrency(totalInventoryVal, currency)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportInventoryCsv(data.products, dateFormat, currency)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] hover:bg-[#FFFFFF] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export Valuation CSV
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#090909] dark:bg-[#181818] dark:border-b dark:border-[#FFFFFF]/12 text-xs font-medium text-[#FFFFFF]">
                  <tr>
                    <th className="px-4 py-3.5">Product</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5 text-right">Qty Available</th>
                    <th className="px-4 py-3.5 text-right">Weighted Avg Cost</th>
                    <th className="px-4 py-3.5 text-right">Total Cost Value</th>
                    <th className="px-4 py-3.5 text-right">Retail Value</th>
                    <th className="px-4 py-3.5 text-right">Share of Asset</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                  {data.products.map((p) => {
                    const costVal = Math.max(0, p.quantity) * Math.max(0, p.purchasePrice);
                    const retailVal = Math.max(0, p.quantity) * Math.max(0, p.sellingPrice);
                    const share = totalInventoryVal > 0 ? (costVal / totalInventoryVal) * 100 : 0;
                    return (
                      <tr key={p.id} className="hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                        <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">{p.name}</td>
                        <td className="px-4 py-3 text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70">{p.category}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]">{p.quantity}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]/85">
                          {formatCurrency(p.purchasePrice, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                          {formatCurrency(costVal, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#D4AF37]">
                          {formatCurrency(retailVal, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]/85">
                          {formatPercent(share)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Expense Breakdown */}
      {activeTab === 'expenses' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                exportExpensesCsv(
                  data.expenses.filter((e) => isWithinRange(e.date, customRange)),
                  dateFormat,
                  currency
                )
              }
              className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Export Filtered Expenses CSV
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#090909] dark:bg-[#181818] dark:border-b dark:border-[#FFFFFF]/12 text-xs font-medium text-[#FFFFFF]">
                  <tr>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5 text-right">Entries</th>
                    <th className="px-4 py-3.5 text-right">Total Amount</th>
                    <th className="px-4 py-3.5 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                  {expenseBreakdown.map((row) => (
                    <tr key={row.category} className="hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                      <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">{row.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums dark:text-[#FFFFFF]/85">{row.count}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums dark:text-[#FFFFFF]">
                        {formatCurrency(row.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#D4AF37]">
                        {formatPercent(row.share)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
              <h3 className="mb-4 text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Expense Distribution by Category
              </h3>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={expenseBreakdown} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => formatCompactCurrency(v, '')} tick={{ fontSize: 11, fill: chartTickFill }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="category" tick={{ fontSize: 11, fill: chartContrastColor }} axisLine={false} tickLine={false} width={80} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#090909',
                        borderColor: '#D4AF37',
                        borderRadius: '12px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="amount" name="Amount" fill={chartContrastColor} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
