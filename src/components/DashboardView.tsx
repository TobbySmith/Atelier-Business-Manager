import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Landmark,
  Lock,
  Moon,
  Plus,
  Radio,
  Sun,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { PWAInstallButton } from './PWAInstallButton';
import { RwandaInflationPanel } from './RwandaInflationPanel';
import { DateFilterPreset } from '../types/business';
import {
  buildDailyChartSeries,
  buildInventoryPerformance,
  buildMonthlyTrendSeries,
  calculateFinancialSummary,
  calculateTotalInventoryValue,
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  getDateRangeForPreset,
  getLowStockProducts,
  toLocalDateInputValue,
} from '../utils/calculations';
import { exportRealTimeBusinessCsv } from '../utils/csvExport';
import { SYSTEM_LOGO_URL } from '../utils/storage';

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

const LuxuryTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  currency: string;
}> = ({ active, payload, label, currency }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[#D4AF37]/60 bg-[#090909] px-3.5 py-2.5 text-xs text-[#FFFFFF] shadow-xl">
      <p className="mb-1.5 font-semibold text-[#D4AF37]">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="text-[#FFFFFF]/80">{entry.name}</span>
            <span className="font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {formatCurrency(Number(entry.value || 0), currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const DashboardView: React.FC = () => {
  const {
    data,
    setActiveSection,
    syncState,
    connectedDevices,
    syncPulseTick,
    lockApp,
    updateSettings,
    themeMode,
    toggleTheme,
  } = useBusiness();
  const { currency, businessName, logoDataUrl, showRwandaInflation } = data.settings;
  const showInflationPanel = showRwandaInflation !== false;
  const activeLogoSrc = logoDataUrl || SYSTEM_LOGO_URL;
  const isDark = themeMode === 'dark';

  const chartGridStroke = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(9,9,9,0.08)';
  const chartTickFill = isDark ? 'rgba(255,255,255,0.68)' : 'rgba(9,9,9,0.6)';
  const chartAxisStroke = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(9,9,9,0.15)';
  const chartContrastColor = isDark ? '#FFFFFF' : '#090909';

  const [justSynced, setJustSynced] = useState(false);
  useEffect(() => {
    if (syncPulseTick <= 0) return;
    setJustSynced(true);
    const t = window.setTimeout(() => setJustSynced(false), 900);
    return () => window.clearTimeout(t);
  }, [syncPulseTick]);

  const [preset, setPreset] = useState<DateFilterPreset>('month');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(1);
    return toLocalDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toLocalDateInputValue(new Date()));

  const todayRange = useMemo(() => getDateRangeForPreset('today'), []);
  const monthRange = useMemo(() => getDateRangeForPreset('month'), []);
  const activeRange = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const todaySummary = useMemo(
    () => calculateFinancialSummary(data.sales, data.purchases, data.expenses, todayRange),
    [data.sales, data.purchases, data.expenses, todayRange]
  );

  const monthSummary = useMemo(
    () => calculateFinancialSummary(data.sales, data.purchases, data.expenses, monthRange),
    [data.sales, data.purchases, data.expenses, monthRange]
  );

  const filteredSummary = useMemo(
    () => calculateFinancialSummary(data.sales, data.purchases, data.expenses, activeRange),
    [data.sales, data.purchases, data.expenses, activeRange]
  );

  const totalInventoryValue = useMemo(
    () => calculateTotalInventoryValue(data.products),
    [data.products]
  );

  const lowStockItems = useMemo(() => getLowStockProducts(data.products), [data.products]);

  const dailySeries = useMemo(
    () => buildDailyChartSeries(data.sales, data.purchases, data.expenses, activeRange),
    [data.sales, data.purchases, data.expenses, activeRange]
  );

  const monthlySeries = useMemo(
    () => buildMonthlyTrendSeries(data.sales, data.purchases, data.expenses),
    [data.sales, data.purchases, data.expenses]
  );

  const inventoryPerf = useMemo(
    () => buildInventoryPerformance(data.products, data.sales, activeRange).slice(0, 8),
    [data.products, data.sales, activeRange]
  );

  // Real-time cumulative transaction stream across selected period
  const liveStreamSeries = useMemo(() => {
    const events: { ts: number; label: string; salesDelta: number; netDelta: number }[] = [];
    for (const s of data.sales) {
      const ts = new Date(s.dateTime).getTime();
      if (ts >= activeRange.start.getTime() && ts <= activeRange.end.getTime()) {
        events.push({
          ts,
          label: new Date(s.dateTime).toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          salesDelta: s.totalSales,
          netDelta: s.grossProfit,
        });
      }
    }
    for (const e of data.expenses) {
      const ts = new Date(e.date).getTime();
      if (ts >= activeRange.start.getTime() && ts <= activeRange.end.getTime()) {
        events.push({
          ts,
          label: new Date(e.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          salesDelta: 0,
          netDelta: -e.amount,
        });
      }
    }
    events.sort((a, b) => a.ts - b.ts);
    let cumSales = 0;
    let cumNet = 0;
    return events.slice(-24).map((ev, i) => {
      cumSales += ev.salesDelta;
      cumNet += ev.netDelta;
      return {
        idx: `#${i + 1} · ${ev.label}`,
        cumSales,
        cumNet,
      };
    });
  }, [data.sales, data.expenses, activeRange]);

  const paymentSplit = useMemo(() => {
    const methods = ['Cash', 'Mobile Money', 'Bank', 'Credit'] as const;
    const totals = new Map<string, number>();
    methods.forEach((m) => totals.set(m, 0));
    let grand = 0;
    for (const s of data.sales) {
      const ts = new Date(s.dateTime).getTime();
      if (ts >= activeRange.start.getTime() && ts <= activeRange.end.getTime()) {
        totals.set(s.paymentMethod, (totals.get(s.paymentMethod) || 0) + s.totalSales);
        grand += s.totalSales;
      }
    }
    return methods.map((method) => {
      const amount = totals.get(method) || 0;
      return {
        method,
        amount,
        pct: grand > 0 ? (amount / grand) * 100 : 0,
      };
    });
  }, [data.sales, activeRange]);

  const hasAnyTransactions =
    data.sales.length > 0 || data.purchases.length > 0 || data.expenses.length > 0;

  return (
    <div className="space-y-6">
      {/* Header & Date Filter Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div className="flex items-center gap-4">
          <img
            src={activeLogoSrc}
            alt={businessName}
            referrerPolicy="no-referrer"
            className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-2xl border border-[#D4AF37]/70 bg-[#090909] object-cover shadow-sm"
          />
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37]">
              {businessName}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
              Executive Financial Dashboard
            </h1>
            <p className="mt-0.5 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
              Real-time daily sales, cost of goods sold, operating expenses, and net profit in {currency}.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] p-1">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPreset(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  preset === tab.id
                    ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                    : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Start date"
                className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#161616] px-3 py-1.5 text-xs font-mono text-[#090909] dark:text-[#FFFFFF]"
              />
              <span className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="End date"
                className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#161616] px-3 py-1.5 text-xs font-mono text-[#090909] dark:text-[#FFFFFF]"
              />
            </div>
          )}

          <PWAInstallButton variant="header" />

          {/* Synced Dark / Light Mode Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
            title={isDark ? 'Switch to Light Mode (synced across devices)' : 'Switch to Dark Mode (synced across devices)'}
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5 text-[#D4AF37]" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-[#090909]/70" />
            )}
            <span>{isDark ? 'Dark' : 'Light'}</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
                isDark ? 'bg-[#D4AF37]' : 'bg-[#090909]/20'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full transition-transform duration-200 ${
                  isDark ? 'translate-x-3.5 bg-[#090909]' : 'translate-x-0.5 bg-[#FFFFFF]'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={showInflationPanel}
            onClick={() => updateSettings({ showRwandaInflation: !showInflationPanel })}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
            title="Toggle Live Rwanda Inflation Charts"
          >
            <Landmark
              className={`h-3.5 w-3.5 ${showInflationPanel ? 'text-[#D4AF37]' : 'text-[#090909]/45 dark:text-[#FFFFFF]/45'}`}
            />
            <span>Rwanda Inflation</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
                showInflationPanel ? 'bg-[#090909] dark:bg-[#D4AF37]' : 'bg-[#090909]/20 dark:bg-[#FFFFFF]/20'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full transition-transform duration-200 ${
                  showInflationPanel
                    ? 'translate-x-3.5 bg-[#D4AF37] dark:bg-[#090909]'
                    : 'translate-x-0.5 bg-[#FFFFFF]'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => exportRealTimeBusinessCsv(data, activeRange)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Live CSV
          </button>

          <button
            type="button"
            onClick={lockApp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
            aria-label="Lock workspace with PIN"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('sales')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Sale
          </button>
        </div>
      </div>

      {/* Low Stock Alert Banner */}
      {lowStockItems.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#D4AF37] bg-[#090909] dark:bg-[#141414] px-5 py-3.5 text-[#FFFFFF]">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#D4AF37]" />
            <div className="text-sm">
              <span className="font-semibold text-[#D4AF37]">Low Stock Alert:</span>{' '}
              <span>
                {lowStockItems.length} {lowStockItems.length === 1 ? 'product is' : 'products are'} at or below minimum stock level (
                {lowStockItems
                  .slice(0, 3)
                  .map((p) => `${p.name}: ${p.quantity}`)
                  .join(', ')}
                {lowStockItems.length > 3 ? ` +${lowStockItems.length - 3} more` : ''}).
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('inventory')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4AF37] hover:underline whitespace-nowrap shrink-0"
          >
            Manage Inventory
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Primary Today & Asset KPI Grid (All 10 Core Metrics) */}
      <section aria-label="Key Financial Metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {/* 1. Total Sales Today */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Sales Today</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatCurrency(todaySummary.totalSales, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {todaySummary.salesCount} {todaySummary.salesCount === 1 ? 'sale' : 'sales'} today
            </p>
          </div>

          {/* 2. Total Purchases Today */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Purchases Today</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatCurrency(todaySummary.totalPurchases, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {todaySummary.purchasesCount} restock {todaySummary.purchasesCount === 1 ? 'order' : 'orders'}
            </p>
          </div>

          {/* 3. Total Operating Expenses Today */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Operating Expenses Today</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatCurrency(todaySummary.totalExpenses, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {todaySummary.expensesCount} recorded {todaySummary.expensesCount === 1 ? 'entry' : 'entries'}
            </p>
          </div>

          {/* 4. Cost of Goods Sold Today */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Cost of Goods Sold (Today)</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatCurrency(todaySummary.totalCogs, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">Weighted average cost</p>
          </div>

          {/* 5. Gross Profit Today */}
          <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs">
            <p className="text-xs font-medium text-[#090909]/65 dark:text-[#FFFFFF]/65">Gross Profit Today</p>
            <p
              className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                todaySummary.grossProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
              }`}
            >
              {formatCurrency(todaySummary.grossProfit, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              Gross margin: {formatPercent(todaySummary.grossMarginPct)}
            </p>
          </div>

          {/* 6. Net Profit Today */}
          <div className="rounded-2xl border border-[#D4AF37] bg-[#090909] dark:bg-[#161616] p-5 text-[#FFFFFF] shadow-sm">
            <p className="text-xs font-medium text-[#FFFFFF]/70">Net Profit Today</p>
            <p
              className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                todaySummary.netProfit >= 0 ? 'text-[#D4AF37]' : 'text-[#FFFFFF]'
              }`}
            >
              {formatCurrency(todaySummary.netProfit, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#FFFFFF]/65">
              {todaySummary.netProfit > 0
                ? 'Positive daily return'
                : todaySummary.netProfit < 0
                ? 'Net deficit today'
                : 'Break-even'}
            </p>
          </div>

          {/* 7. Daily Profit Margin (%) */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Daily Profit Margin</p>
            <p
              className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                todaySummary.netMarginPct > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
              }`}
            >
              {formatPercent(todaySummary.netMarginPct)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              Gross: {formatPercent(todaySummary.grossMarginPct)}
            </p>
          </div>

          {/* 8. Total Inventory Value */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Inventory Value</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatCurrency(totalInventoryValue, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {data.products.reduce((s, p) => s + p.quantity, 0)} units across {data.products.length} SKUs
            </p>
          </div>

          {/* 9. Total Monthly Sales */}
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-colors hover:border-[#D4AF37]">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Monthly Sales</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
              {formatCurrency(monthSummary.totalSales, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              {monthSummary.salesCount} transactions this month
            </p>
          </div>

          {/* 10. Total Monthly Profit */}
          <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs">
            <p className="text-xs font-medium text-[#090909]/65 dark:text-[#FFFFFF]/65">Total Monthly Net Profit</p>
            <p
              className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                monthSummary.netProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
              }`}
            >
              {formatCurrency(monthSummary.netProfit, currency)}
            </p>
            <p className="mt-1.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
              Margin: {formatPercent(monthSummary.netMarginPct)}
            </p>
          </div>
        </div>
      </section>

      {/* Selected Filter Period Strip (visible when filtering beyond Today or always as quick comparison) */}
      <section className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Filtered Period Breakdown ({preset === 'today' ? 'Today' : preset === 'week' ? 'This Week' : preset === 'month' ? 'This Month' : `${customStart} to ${customEnd}`})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div>
              <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">Sales: </span>
              <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                {formatCurrency(filteredSummary.totalSales, currency)}
              </span>
            </div>
            <div>
              <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">COGS: </span>
              <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                {formatCurrency(filteredSummary.totalCogs, currency)}
              </span>
            </div>
            <div>
              <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">Purchases: </span>
              <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                {formatCurrency(filteredSummary.totalPurchases, currency)}
              </span>
            </div>
            <div>
              <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">Expenses: </span>
              <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                {formatCurrency(filteredSummary.totalExpenses, currency)}
              </span>
            </div>
            <div>
              <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">Net Profit: </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  filteredSummary.netProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                }`}
              >
                {formatCurrency(filteredSummary.netProfit, currency)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Live Rwanda Inflation Panel (Toggled via Dashboard Switch) */}
      {showInflationPanel && (
        <div className="transition-all duration-300 ease-out">
          <RwandaInflationPanel
            mode="dashboard"
            businessNetMarginPct={filteredSummary.netMarginPct}
            businessGrossMarginPct={filteredSummary.grossMarginPct}
            businessNetProfit={filteredSummary.netProfit}
            businessSalesTotal={filteredSummary.totalSales}
          />
        </div>
      )}

      {/* Empty Data Guidance */}
      {!hasAnyTransactions && data.products.length === 0 && (
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#090909] dark:text-[#FFFFFF]">
              Ready to Track Your Business
            </h2>
            <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
              Start by adding products to your inventory, then record purchases, sales, and operating expenses. All charts and statements update live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('inventory')}
              className="rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#D4AF37] dark:text-[#090909] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors whitespace-nowrap"
            >
              Add Products
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('expenses')}
              className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors whitespace-nowrap"
            >
              Record Expense
            </button>
          </div>
        </div>
      )}

      {/* Real-Time Animated Cumulative Stream & Margin Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div
          className={`lg:col-span-2 rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:border-[#D4AF37]/70 ${
            justSynced
              ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/30'
              : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Real-Time Cumulative Sales & Net Profit Stream
                </h2>
              </div>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                {syncState === 'live'
                  ? `Synced across ${connectedDevices} active ${connectedDevices === 1 ? 'device' : 'devices'}`
                  : 'Animating live as transactions update'}
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#D4AF37] tabular-nums">
              {liveStreamSeries.length} live events
            </span>
          </div>

          <div className="h-[240px] w-full">
            {liveStreamSeries.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50">
                Record a sale or expense to stream real-time cumulative profit.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={liveStreamSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="liveCumSalesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="liveCumNetGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartContrastColor} stopOpacity={isDark ? 0.28 : 0.18} />
                      <stop offset="95%" stopColor={chartContrastColor} stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                  <XAxis
                    dataKey="idx"
                    tick={{ fontSize: 10, fill: chartTickFill }}
                    axisLine={{ stroke: chartAxisStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactCurrency(v, '')}
                    tick={{ fontSize: 11, fill: chartTickFill }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<LuxuryTooltip currency={currency} />} />
                  <Area
                    type="monotone"
                    dataKey="cumSales"
                    name="Cumulative Sales"
                    stroke="#D4AF37"
                    strokeWidth={2.5}
                    fill="url(#liveCumSalesGrad)"
                    isAnimationActive={true}
                    animationDuration={650}
                    animationEasing="ease-out"
                  />
                  <Area
                    type="monotone"
                    dataKey="cumNet"
                    name="Cumulative Net Profit"
                    stroke={chartContrastColor}
                    strokeWidth={2}
                    fill="url(#liveCumNetGrad)"
                    isAnimationActive={true}
                    animationDuration={650}
                    animationEasing="ease-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Animated Tailwind Margin & Payment Channels Card */}
        <div
          className={`rounded-2xl border bg-[#090909] dark:bg-[#161616] p-5 text-[#FFFFFF] shadow-sm transition-all duration-500 flex flex-col justify-between ${
            justSynced ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/40' : 'border-[#D4AF37]/40'
          }`}
        >
          <div>
            <h2 className="text-sm font-semibold text-[#D4AF37]">
              Live Margin & Payment Mix
            </h2>
            <p className="text-xs text-[#FFFFFF]/60">
              Animated period efficiency & payment channels
            </p>

            {/* Animated Margin Bars */}
            <div className="mt-4 space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#FFFFFF]/80">Gross Profit Margin</span>
                  <span className="font-mono font-semibold text-[#D4AF37] tabular-nums">
                    {formatPercent(filteredSummary.grossMarginPct)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#FFFFFF]/10">
                  <div
                    className="h-full rounded-full bg-[#D4AF37] transition-all duration-700 ease-out"
                    style={{
                      width: `${Math.min(100, Math.max(0, filteredSummary.grossMarginPct))}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#FFFFFF]/80">Net Profit Margin</span>
                  <span className="font-mono font-semibold text-[#FFFFFF] tabular-nums">
                    {formatPercent(filteredSummary.netMarginPct)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#FFFFFF]/10">
                  <div
                    className="h-full rounded-full bg-[#FFFFFF] transition-all duration-700 ease-out"
                    style={{
                      width: `${Math.min(100, Math.max(0, filteredSummary.netMarginPct))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Animated Payment Channel Bars */}
          <div className="mt-5 pt-4 border-t border-[#FFFFFF]/10 space-y-2.5">
            <p className="text-[11px] font-semibold tracking-wider text-[#FFFFFF]/65">
              PAYMENT CHANNELS
            </p>
            {paymentSplit.map((item) => (
              <div key={item.method} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#FFFFFF]/80">{item.method}</span>
                  <span className="font-mono tabular-nums text-[#D4AF37]">
                    {formatCompactCurrency(item.amount, currency)} ({item.pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#FFFFFF]/10">
                  <div
                    className="h-full rounded-full bg-[#D4AF37] transition-all duration-700 ease-out"
                    style={{ width: `${Math.min(100, Math.max(0, item.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6 Interactive Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Daily Sales Chart */}
        <div
          className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 ${
            justSynced ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]/30' : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">Daily Sales Revenue</h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">Daily sales volume across selected window</p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#D4AF37] tabular-nums">
              {formatCompactCurrency(filteredSummary.totalSales, currency)}
            </span>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="goldSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={{ stroke: chartAxisStroke }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactCurrency(v, '')}
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<LuxuryTooltip currency={currency} />} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Sales"
                  stroke="#D4AF37"
                  strokeWidth={2.5}
                  fill="url(#goldSalesGrad)"
                  isAnimationActive={true}
                  animationDuration={650}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Daily Profit Chart */}
        <div
          className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 ${
            justSynced ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]/30' : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">Daily Gross vs Net Profit</h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                Gold: Gross Profit · {isDark ? 'White' : 'Black'}: Net Profit
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] tabular-nums">
              Net: {formatCompactCurrency(filteredSummary.netProfit, currency)}
            </span>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={{ stroke: chartAxisStroke }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactCurrency(v, '')}
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<LuxuryTooltip currency={currency} />} />
                <Bar
                  dataKey="grossProfit"
                  name="Gross Profit"
                  fill="#D4AF37"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={true}
                  animationDuration={650}
                />
                <Bar
                  dataKey="netProfit"
                  name="Net Profit"
                  fill={chartContrastColor}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={true}
                  animationDuration={650}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Monthly Sales Trend */}
        <div
          className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 ${
            justSynced ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]/30' : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">Monthly Sales Trend</h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">Trailing 6-month revenue trajectory</p>
            </div>
            <span className="font-mono text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70">{currency}</span>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={{ stroke: chartAxisStroke }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactCurrency(v, '')}
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<LuxuryTooltip currency={currency} />} />
                <Line
                  type="monotone"
                  dataKey="sales"
                  name="Monthly Sales"
                  stroke="#D4AF37"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: chartContrastColor, stroke: '#D4AF37', strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: '#D4AF37', stroke: chartContrastColor, strokeWidth: 2 }}
                  isAnimationActive={true}
                  animationDuration={650}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Monthly Profit Trend */}
        <div
          className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 ${
            justSynced ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]/30' : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">Monthly Profit Trend</h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                Gold: Gross Profit · {isDark ? 'White' : 'Black'}: Net Profit
              </p>
            </div>
            <span className="font-mono text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70">{currency}</span>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={{ stroke: chartAxisStroke }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactCurrency(v, '')}
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<LuxuryTooltip currency={currency} />} />
                <Line
                  type="monotone"
                  dataKey="grossProfit"
                  name="Gross Profit"
                  stroke="#D4AF37"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#D4AF37' }}
                  isAnimationActive={true}
                  animationDuration={650}
                />
                <Line
                  type="monotone"
                  dataKey="netProfit"
                  name="Net Profit"
                  stroke={chartContrastColor}
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: chartContrastColor }}
                  isAnimationActive={true}
                  animationDuration={650}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Sales vs Expenses Comparison */}
        <div
          className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 ${
            justSynced ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]/30' : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">Sales vs Operating Expenses</h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                Gold: Sales · {isDark ? 'White' : 'Black'}: Expenses (6-Month View)
              </p>
            </div>
            <span className="font-mono text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70">{currency}</span>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={{ stroke: chartAxisStroke }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactCurrency(v, '')}
                  tick={{ fontSize: 11, fill: chartTickFill }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<LuxuryTooltip currency={currency} />} />
                <Bar
                  dataKey="sales"
                  name="Sales Revenue"
                  fill="#D4AF37"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={true}
                  animationDuration={650}
                />
                <Bar
                  dataKey="expenses"
                  name="Operating Expenses"
                  fill={chartContrastColor}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={true}
                  animationDuration={650}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6. Inventory Performance Chart */}
        <div
          className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 shadow-xs transition-all duration-500 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 ${
            justSynced ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]/30' : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">Inventory Performance by Product</h2>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                Gold: Sales Revenue · {isDark ? 'White' : 'Black'}: Stock Asset Value
              </p>
            </div>
            <span className="font-mono text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70">Top {inventoryPerf.length}</span>
          </div>
          <div className="h-[250px] w-full">
            {inventoryPerf.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <p className="text-sm text-[#090909]/55 dark:text-[#FFFFFF]/55">No inventory items recorded yet.</p>
                <button
                  type="button"
                  onClick={() => setActiveSection('inventory')}
                  className="mt-3 rounded-lg border border-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
                >
                  Add First Product
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={inventoryPerf} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fontSize: 11, fill: chartTickFill }}
                    axisLine={{ stroke: chartAxisStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactCurrency(v, '')}
                    tick={{ fontSize: 11, fill: chartTickFill }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<LuxuryTooltip currency={currency} />} />
                  <Bar
                    dataKey="revenue"
                    name="Sales Revenue"
                    fill="#D4AF37"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={650}
                  />
                  <Bar
                    dataKey="stockValue"
                    name="Stock Value"
                    fill={chartContrastColor}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={650}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
