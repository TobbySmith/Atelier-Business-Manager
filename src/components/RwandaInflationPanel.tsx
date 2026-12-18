import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart2,
  Landmark,
  Radio,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBusiness } from '../context/BusinessContext';
import { formatCompactCurrency, formatCurrency } from '../utils/calculations';

type HorizonMode = 'monthly' | 'annual' | 'business-impact';
type ChartStyleMode = 'area' | 'bar';

interface InflationTooltipItem {
  name?: string;
  value?: number | string;
}

const InflationTooltip: React.FC<{
  active?: boolean;
  payload?: InflationTooltipItem[];
  label?: string;
}> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[#D4AF37]/60 bg-[#090909] px-3.5 py-2.5 text-xs text-[#FFFFFF] shadow-xl">
      <p className="mb-1.5 font-semibold text-[#D4AF37]">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const numeric = Number(entry.value);
          return (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="text-[#FFFFFF]/80">{entry.name}</span>
              <span className="font-mono font-semibold tabular-nums text-[#FFFFFF]">
                {Number.isFinite(numeric) ? `${numeric.toFixed(2)}%` : '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

function useAnimatedNumber(target: number, durationMs = 650): number {
  const [display, setDisplay] = useState<number>(target);
  const currentRef = useRef<number>(target);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setDisplay(target);
      return;
    }
    const reduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const from = currentRef.current;
    const diff = target - from;
    if (Math.abs(diff) < 0.005) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + diff * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

interface RwandaInflationPanelProps {
  mode?: 'dashboard' | 'full';
  businessNetMarginPct?: number;
  businessGrossMarginPct?: number;
  businessNetProfit?: number;
  businessSalesTotal?: number;
}

export const RwandaInflationPanel: React.FC<RwandaInflationPanelProps> = ({
  mode = 'dashboard',
  businessNetMarginPct = 0,
  businessGrossMarginPct = 0,
  businessNetProfit = 0,
  businessSalesTotal = 0,
}) => {
  const {
    data,
    rwandaInflation,
    inflationLoading,
    inflationError,
    inflationLiveEnabled,
    setInflationLiveEnabled,
    refreshRwandaInflation,
    syncState,
    themeMode,
  } = useBusiness();

  const isDark = themeMode === 'dark';
  const chartGridStroke = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(9,9,9,0.08)';
  const chartTickFill = isDark ? 'rgba(255,255,255,0.68)' : 'rgba(9,9,9,0.65)';
  const chartAxisStroke = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(9,9,9,0.15)';
  const chartContrastColor = isDark ? '#FFFFFF' : '#090909';

  const [horizon, setHorizon] = useState<HorizonMode>('monthly');
  const [chartStyle, setChartStyle] = useState<ChartStyleMode>('area');
  const [pulseHighlight, setPulseHighlight] = useState(false);

  const pulseTick = rwandaInflation?.pulseTick ?? 0;
  useEffect(() => {
    if (pulseTick <= 0) return;
    setPulseHighlight(true);
    const timer = window.setTimeout(() => setPulseHighlight(false), 900);
    return () => window.clearTimeout(timer);
  }, [pulseTick]);

  const headlineRate = rwandaInflation?.headlineRate ?? 21.5;
  const previousRate = rwandaInflation?.previousRate ?? 19.5;
  const momChange = rwandaInflation?.momChange ?? 4.0;
  const cbRate = rwandaInflation?.cbRate ?? 9.5;
  const realSpread = businessNetMarginPct - headlineRate;

  const animHeadline = useAnimatedNumber(headlineRate);
  const animMom = useAnimatedNumber(momChange);
  const animCbr = useAnimatedNumber(cbRate);
  const animRealSpread = useAnimatedNumber(realSpread);

  const deltaFromPrev = headlineRate - previousRate;
  const bpsDelta = Math.round(deltaFromPrev * 100);

  // Real purchasing power impact on business net profit over an annualized inflation drag
  const monthlyInflationFactor = Math.pow(1 + headlineRate / 100, 1 / 12) - 1;
  const realPurchasingPowerProfit =
    businessNetProfit > 0 ? businessNetProfit / (1 + monthlyInflationFactor) : businessNetProfit;
  const inflationErosionAmount =
    businessNetProfit > 0 ? businessNetProfit - realPurchasingPowerProfit : 0;

  const businessVsInflationSeries = useMemo(() => {
    const monthly = rwandaInflation?.monthlySeries ?? [];
    return monthly.map((m) => ({
      label: m.shortLabel,
      rwandaHeadline: m.urbanYoY,
      businessNetMargin: Number(businessNetMarginPct.toFixed(2)),
      businessGrossMargin: Number(businessGrossMarginPct.toFixed(2)),
      realSpread: Number((businessNetMarginPct - m.urbanYoY).toFixed(2)),
    }));
  }, [rwandaInflation, businessNetMarginPct, businessGrossMarginPct]);

  const activeDataTimestamp = rwandaInflation?.fetchedAt
    ? new Date(rwandaInflation.fetchedAt).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Awaiting sync';

  const isLiveStreaming = inflationLiveEnabled && syncState === 'live';

  return (
    <section
      aria-label="Live Rwanda Inflation Analytics"
      className={`rounded-2xl border bg-[#FFFFFF] dark:bg-[#121212] p-5 sm:p-6 transition-all duration-500 ${
        pulseHighlight
          ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/25'
          : 'border-[#090909]/10 dark:border-[#FFFFFF]/12'
      }`}
    >
      {/* Header & Interactive Toggles */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Landmark className="h-4 w-4 text-[#D4AF37]" />
            <h2
              className={`${
                mode === 'full' ? 'font-display text-2xl sm:text-3xl font-bold' : 'text-base font-semibold'
              } text-[#090909] dark:text-[#FFFFFF] tracking-tight`}
            >
              Rwanda Live Inflation & Macro Monitor
            </h2>
            {isLiveStreaming && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D4AF37] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D4AF37]" />
                </span>
                Real-Time Stream
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
            NISR Urban & Overall CPI · National Bank of Rwanda · World Bank & IMF Live Feed · Updated{' '}
            <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">{activeDataTimestamp}</span>
          </p>
        </div>

        {/* Interactive Controls: Live Feed Toggle, Chart Style Toggle, Sync Button */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Horizon Segmented Tabs */}
          <div
            className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#161616] p-1"
            role="tablist"
            aria-label="Inflation horizon selector"
          >
            {(
              [
                { id: 'monthly', label: '2026 Monthly' },
                { id: 'annual', label: 'World Bank · IMF' },
                { id: 'business-impact', label: 'Margin vs CPI' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={horizon === tab.id}
                onClick={() => setHorizon(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  horizon === tab.id
                    ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                    : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Chart Style Switch (Area vs Bar) */}
          <div
            className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#161616] p-1"
            aria-label="Chart visualization style"
          >
            <button
              type="button"
              onClick={() => setChartStyle('area')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                chartStyle === 'area'
                  ? 'bg-[#D4AF37] text-[#090909]'
                  : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
              }`}
              title="Smooth Area Graph"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Area
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('bar')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                chartStyle === 'bar'
                  ? 'bg-[#D4AF37] text-[#090909]'
                  : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
              }`}
              title="Comparative Bar Graph"
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Bars
            </button>
          </div>

          {/* Live Stream Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={inflationLiveEnabled}
            onClick={() => setInflationLiveEnabled(!inflationLiveEnabled)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#161616] px-3 py-1.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Radio
              className={`h-3.5 w-3.5 ${inflationLiveEnabled ? 'text-[#D4AF37]' : 'text-[#090909]/40 dark:text-[#FFFFFF]/40'}`}
            />
            <span>Live Auto-Sync</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
                inflationLiveEnabled ? 'bg-[#090909] dark:bg-[#D4AF37]' : 'bg-[#090909]/20 dark:bg-[#FFFFFF]/20'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full transition-transform duration-200 ${
                  inflationLiveEnabled
                    ? 'translate-x-3.5 bg-[#D4AF37] dark:bg-[#090909]'
                    : 'translate-x-0.5 bg-[#FFFFFF]'
                }`}
              />
            </span>
          </button>

          {/* Manual Immediate Sync Button */}
          <button
            type="button"
            onClick={() => void refreshRwandaInflation(true)}
            disabled={inflationLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#D4AF37] dark:text-[#090909] transition-colors hover:bg-[#D4AF37] hover:text-[#090909] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${inflationLoading ? 'animate-spin' : ''}`} />
            {inflationLoading ? 'Syncing...' : 'Sync Feed'}
          </button>
        </div>
      </div>

      {inflationError && (
        <div className="mt-4 rounded-xl border border-[#D4AF37]/50 bg-[#090909] dark:bg-[#161616] px-4 py-2.5 text-xs text-[#D4AF37]">
          {inflationError} — Showing latest verified NISR & BNR cached snapshot.
        </div>
      )}

      {/* Animated 4-Metric Macro KPI Strip */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#D4AF37] bg-[#090909] dark:bg-[#161616] p-4 text-[#FFFFFF] transition-transform duration-300 hover:-translate-y-0.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#FFFFFF]/70">
              Rwanda Headline CPI ({rwandaInflation?.headlinePeriod ?? 'Nov 2026'})
            </p>
            <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-[#D4AF37] tabular-nums">
              <ArrowUpRight className="h-3.5 w-3.5" />+{bpsDelta} bps
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#D4AF37]">
            {animHeadline.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-[#FFFFFF]/65 tabular-nums">
            YoY Urban CPI · Prev month {previousRate.toFixed(1)}%
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#161616] p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#D4AF37]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">Monthly CPI Momentum</p>
            <Activity className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            +{animMom.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
            Month-on-Month change · Peak Oct +6.5%
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#161616] p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#D4AF37]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#090909]/60 dark:text-[#FFFFFF]/65">BNR Central Bank Rate</p>
            <Landmark className="h-4 w-4 text-[#090909]/70 dark:text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {animCbr.toFixed(2)}%
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
            Reserve ratio {rwandaInflation?.reserveRatio.toFixed(1) ?? '7.0'}% · Target band 5%–8%
          </p>
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#161616] p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#D4AF37]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#090909]/65 dark:text-[#FFFFFF]/65">{data.settings.businessName || 'Business'} Real Margin Spread</p>
            {realSpread >= 0 ? (
              <ArrowUpRight className="h-4 w-4 text-[#D4AF37]" />
            ) : (
              <ArrowDownRight className="h-4 w-4 text-[#090909] dark:text-[#FFFFFF]" />
            )}
          </div>
          <p
            className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${
              realSpread >= 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
            }`}
          >
            {realSpread >= 0 ? '+' : ''}
            {animRealSpread.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60 tabular-nums">
            {businessSalesTotal > 0
              ? `Net margin ${businessNetMarginPct.toFixed(1)}% vs CPI ${headlineRate.toFixed(1)}%`
              : 'Record sales to benchmark real profit margin'}
          </p>
        </div>
      </div>

      {/* Main Chart + Sector Drivers Split */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Columns: Animated Primary Chart */}
        <div className="lg:col-span-8 rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#161616] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                {horizon === 'monthly'
                  ? 'Rwanda Monthly Consumer Price Inflation Trajectory (2026)'
                  : horizon === 'annual'
                  ? 'Rwanda Annual Inflation History & Forecasts (2016–2027)'
                  : `${data.settings.businessName || 'Business'} Net Profit Margin vs Rwanda Headline Inflation`}
              </h3>
              <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/60">
                {horizon === 'monthly'
                  ? `Gold: Urban CPI YoY (%) · ${isDark ? 'White' : 'Black'}: Food CPI YoY (%) · Dashed: BNR 5.0% Target`
                  : horizon === 'annual'
                  ? `Gold: World Bank FP.CPI.TOTL.ZG · ${isDark ? 'White' : 'Black'}: IMF WEO PCPIPCH (incl. 2026–2027 forecast)`
                  : `Gold: Rwanda Urban CPI (%) · ${isDark ? 'White' : 'Black'}: ${data.settings.businessName || 'Business'} Period Net Margin (%)`}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#090909]/70 dark:text-[#FFFFFF]/70 font-mono tabular-nums">
              <span>
                World Bank:{' '}
                <strong className="text-[#090909] dark:text-[#FFFFFF]">
                  {rwandaInflation?.sources.worldBankLive ? 'Live API' : 'Cached'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                IMF:{' '}
                <strong className="text-[#090909] dark:text-[#FFFFFF]">
                  {rwandaInflation?.sources.imfLive ? 'Live API' : 'Cached'}
                </strong>
              </span>
            </div>
          </div>

          <div className={mode === 'full' ? 'h-[340px] w-full' : 'h-[270px] w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              {horizon === 'monthly' ? (
                chartStyle === 'area' ? (
                  <AreaChart
                    data={rwandaInflation?.monthlySeries ?? []}
                    margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="rwaUrbanGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.42} />
                        <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="rwaFoodGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={chartContrastColor} stopOpacity={isDark ? 0.22 : 0.14} />
                        <stop offset="95%" stopColor={chartContrastColor} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={{ stroke: chartAxisStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <Tooltip content={<InflationTooltip />} />
                    <ReferenceLine
                      y={5}
                      stroke={chartContrastColor}
                      strokeDasharray="4 4"
                      strokeOpacity={0.45}
                      label={{
                        value: 'BNR 5% Target',
                        position: 'insideTopRight',
                        fill: chartTickFill,
                        fontSize: 10,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="urbanYoY"
                      name="Urban CPI (YoY %)"
                      stroke="#D4AF37"
                      strokeWidth={3}
                      fill="url(#rwaUrbanGrad)"
                      dot={{ r: 3.5, fill: chartContrastColor, stroke: '#D4AF37', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#D4AF37', stroke: chartContrastColor, strokeWidth: 2 }}
                      isAnimationActive={true}
                      animationDuration={800}
                      animationEasing="ease-out"
                    />
                    <Area
                      type="monotone"
                      dataKey="foodYoY"
                      name="Food CPI (YoY %)"
                      stroke={chartContrastColor}
                      strokeWidth={2}
                      fill="url(#rwaFoodGrad)"
                      connectNulls={true}
                      isAnimationActive={true}
                      animationDuration={850}
                      animationEasing="ease-out"
                    />
                  </AreaChart>
                ) : (
                  <BarChart
                    data={rwandaInflation?.monthlySeries ?? []}
                    margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={{ stroke: chartAxisStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <Tooltip content={<InflationTooltip />} />
                    <ReferenceLine y={5} stroke={chartContrastColor} strokeDasharray="4 4" strokeOpacity={0.45} />
                    <Bar
                      dataKey="urbanYoY"
                      name="Urban CPI (YoY %)"
                      fill="#D4AF37"
                      radius={[5, 5, 0, 0]}
                      isAnimationActive={true}
                      animationDuration={750}
                    />
                    <Bar
                      dataKey="monthlyChange"
                      name="Monthly Change (MoM %)"
                      fill={chartContrastColor}
                      radius={[5, 5, 0, 0]}
                      isAnimationActive={true}
                      animationDuration={750}
                    />
                  </BarChart>
                )
              ) : horizon === 'annual' ? (
                chartStyle === 'area' ? (
                  <AreaChart
                    data={rwandaInflation?.annualSeries ?? []}
                    margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="wbGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.38} />
                        <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                    <XAxis
                      dataKey="year"
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={{ stroke: chartAxisStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <Tooltip content={<InflationTooltip />} />
                    <ReferenceLine y={5} stroke={chartContrastColor} strokeDasharray="4 4" strokeOpacity={0.45} />
                    <Area
                      type="monotone"
                      dataKey="worldBankCpi"
                      name="World Bank Annual CPI (%)"
                      stroke="#D4AF37"
                      strokeWidth={2.5}
                      fill="url(#wbGrad)"
                      connectNulls={false}
                      isAnimationActive={true}
                      animationDuration={800}
                    />
                    <Area
                      type="monotone"
                      dataKey="imfCpi"
                      name="IMF DataMapper CPI (%)"
                      stroke={chartContrastColor}
                      strokeWidth={2}
                      fillOpacity={0}
                      dot={{ r: 3, fill: chartContrastColor }}
                      isAnimationActive={true}
                      animationDuration={850}
                    />
                  </AreaChart>
                ) : (
                  <BarChart
                    data={rwandaInflation?.annualSeries ?? []}
                    margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                    <XAxis
                      dataKey="year"
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={{ stroke: chartAxisStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: chartTickFill }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <Tooltip content={<InflationTooltip />} />
                    <Bar
                      dataKey="worldBankCpi"
                      name="World Bank Annual CPI (%)"
                      fill="#D4AF37"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={true}
                      animationDuration={750}
                    />
                    <Bar
                      dataKey="imfCpi"
                      name="IMF DataMapper CPI (%)"
                      fill={chartContrastColor}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={true}
                      animationDuration={750}
                    />
                  </BarChart>
                )
              ) : chartStyle === 'area' ? (
                <AreaChart
                  data={businessVsInflationSeries}
                  margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="bizImpactGold" x1="0" y1="0" x2="0" y2="1">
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
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: chartTickFill }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <Tooltip content={<InflationTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="rwandaHeadline"
                    name="Rwanda CPI Inflation (%)"
                    stroke="#D4AF37"
                    strokeWidth={2.5}
                    fill="url(#bizImpactGold)"
                    isAnimationActive={true}
                    animationDuration={800}
                  />
                  <Area
                    type="monotone"
                    dataKey="businessNetMargin"
                    name={`${data.settings.businessName || 'Business'} Net Margin (%)`}
                    stroke={chartContrastColor}
                    strokeWidth={2.5}
                    fillOpacity={0}
                    strokeDasharray="5 3"
                    isAnimationActive={true}
                    animationDuration={800}
                  />
                </AreaChart>
              ) : (
                <BarChart
                  data={businessVsInflationSeries}
                  margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: chartTickFill }}
                    axisLine={{ stroke: chartAxisStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: chartTickFill }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <Tooltip content={<InflationTooltip />} />
                  <Bar
                    dataKey="rwandaHeadline"
                    name="Rwanda CPI Inflation (%)"
                    fill="#D4AF37"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={750}
                  />
                  <Bar
                    dataKey="businessNetMargin"
                    name={`${data.settings.businessName || 'Business'} Net Margin (%)`}
                    fill={chartContrastColor}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={750}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right 4 Columns: Animated Sector CPI Pressures & Purchasing Power Impact */}
        <div className="lg:col-span-4 rounded-2xl border border-[#D4AF37]/45 bg-[#090909] dark:bg-[#161616] p-5 text-[#FFFFFF] flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#D4AF37]">
              Key Rwanda CPI Price Drivers
            </h3>
            <p className="mt-0.5 text-xs text-[#FFFFFF]/60">
              Latest NISR basket components driving cost escalation
            </p>

            <div className="mt-4 space-y-3.5">
              {(rwandaInflation?.sectorDrivers ?? []).map((driver) => {
                const widthPct = Math.min(100, Math.max(8, (driver.annualChange / 35) * 100));
                return (
                  <div key={driver.category} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-[#FFFFFF]/85">{driver.category}</span>
                      <span className="font-mono font-semibold text-[#D4AF37] tabular-nums shrink-0">
                        +{driver.annualChange.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#FFFFFF]/10">
                      <div
                        className="h-full rounded-full bg-[#D4AF37] transition-all duration-700 ease-out"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Purchasing Power & BNR / IMF Outlook */}
          <div className="mt-5 pt-4 border-t border-[#FFFFFF]/12 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#FFFFFF]/65">BNR 2026 Full-Year Outlook</span>
              <span className="font-mono font-semibold text-[#FFFFFF] tabular-nums">
                {(rwandaInflation?.bnr2026Forecast ?? 14.4).toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#FFFFFF]/65">IMF 2026 / 2027 Forecast</span>
              <span className="font-mono font-semibold text-[#D4AF37] tabular-nums">
                {(rwandaInflation?.imf2026Forecast ?? 12.3).toFixed(1)}% /{' '}
                {(rwandaInflation?.imf2027Forecast ?? 7.9).toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-[#FFFFFF]/10">
              <span className="text-[#FFFFFF]/70">Monthly Real Profit ({data.settings.currency})</span>
              <span className="font-mono font-semibold text-[#FFFFFF] tabular-nums">
                {businessNetProfit > 0
                  ? formatCompactCurrency(realPurchasingPowerProfit, data.settings.currency)
                  : formatCurrency(0, data.settings.currency)}
              </span>
            </div>
            {businessNetProfit > 0 && (
              <p className="text-[11px] text-[#FFFFFF]/55 tabular-nums">
                Monthly purchasing-power drag at {headlineRate.toFixed(1)}% annualized CPI:{' '}
                <span className="text-[#D4AF37]">
                  -{formatCompactCurrency(inflationErosionAmount, data.settings.currency)}
                </span>
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
