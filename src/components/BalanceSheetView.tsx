import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileDown,
  Loader2,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import {
  formatCurrency,
  generateBalanceSheet,
  toLocalDateInputValue,
} from '../utils/calculations';
import { exportBalanceSheetPdf } from '../utils/pdfExport';
import { SYSTEM_LOGO_URL } from '../utils/storage';

interface DesktopPrintBridge {
  isElectron?: boolean;
  printPreview?: (suggestedName?: string) => Promise<{ ok: boolean; mode?: string; error?: string }>;
  savePdf?: (suggestedName?: string) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
}

function getPrintBridge(): DesktopPrintBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { atelierDesktop?: DesktopPrintBridge }).atelierDesktop;
}

export const BalanceSheetView: React.FC = () => {
  const { data, showToast } = useBusiness();
  const { businessName, logoDataUrl, currency, dateFormat } = data.settings;

  const todayStr = toLocalDateInputValue(new Date());
  const [asOfDate, setAsOfDate] = useState<string>(todayStr);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  const sheet = useMemo(() => generateBalanceSheet(data, asOfDate), [data, asOfDate]);

  useEffect(() => {
    setLastUpdatedLabel(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  }, [sheet]);

  const suggestedPdfName = `${businessName}-Balance-Sheet-${sheet.asOfDate}`;
  const desktopBridge = getPrintBridge();
  const isToday = asOfDate === todayStr;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPreviewOpen(true);
        return;
      }
      if (e.key === 'Escape' && previewOpen) {
        setPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewOpen]);

  const handleDownloadPdf = async () => {
    setSavingPdf(true);
    try {
      exportBalanceSheetPdf(sheet, businessName, currency, {
        logoDataUrl,
        dateFormat,
      });
      showToast('Balance Sheet downloaded as PDF.');
    } catch {
      showToast('Could not generate PDF. Please try again.', 'neutral');
    } finally {
      setSavingPdf(false);
    }
  };

  const handleConfirmPrint = async () => {
    if (desktopBridge?.printPreview) {
      setPrinting(true);
      const res = await desktopBridge.printPreview(suggestedPdfName);
      setPrinting(false);
      if (res.ok) {
        if (res.mode === 'saved') {
          showToast('PDF saved — open it in your PDF viewer to print with full preview.');
        } else {
          showToast('Opened print preview in your PDF viewer.');
        }
        return;
      }
      if (res.error) {
        showToast(res.error, 'neutral');
      }
      return;
    }

    if (desktopBridge?.isElectron) {
      // Never call raw window.print() inside Electron — Windows 11 shows "This app doesn't support print preview".
      exportBalanceSheetPdf(sheet, businessName, currency, {
        logoDataUrl,
        dateFormat,
      });
      showToast('PDF saved — open it in Edge or your PDF viewer to print with full preview.');
      return;
    }

    setPreviewOpen(false);
    window.setTimeout(() => window.print(), 60);
  };

  const ratioCurrentText = sheet.currentRatio !== null ? `${sheet.currentRatio.toFixed(2)}x` : 'N/A';
  const ratioDebtEquityText =
    sheet.debtToEquity !== null ? `${sheet.debtToEquity.toFixed(2)}x` : 'N/A';

  return (
    <div className="space-y-6">
      {/* Screen Toolbar (hidden when printing) */}
      <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Balance Sheet
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Real-time statement of financial position — assets, liabilities, and owner&apos;s equity updated live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus-within:border-[#D4AF37]">
            <Calendar className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
            <span className="text-[#090909]/60 dark:text-[#FFFFFF]/60">As of</span>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value || todayStr)}
              aria-label="As of date"
              className="bg-transparent font-mono text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:outline-none"
            />
          </label>

          {!isToday && (
            <button
              type="button"
              onClick={() => setAsOfDate(todayStr)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#D4AF37]" />
              Today
            </button>
          )}

          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Preview
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={savingPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {savingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            {savingPdf ? 'Generating…' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* Summary KPI Strip (screen only) */}
      <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Total Assets
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(sheet.totalAssets, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Cash, receivables &amp; inventory
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Total Liabilities
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(sheet.totalLiabilities, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Payables, salaries &amp; taxes due
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Net Worth / Equity
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#D4AF37]">
            {formatCurrency(sheet.totalEquity, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Capital + retained earnings
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] p-4 shadow-sm text-[#FFFFFF]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
            Working Capital
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#FFFFFF]">
            {formatCurrency(sheet.workingCapital, currency)}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#FFFFFF]/70">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>{sheet.isBalanced ? 'Balanced in real time' : `Diff: ${formatCurrency(sheet.difference, currency)}`}</span>
          </p>
        </div>
      </div>

      {/* Formal Printable Statement Document */}
      <article className="print-container mx-auto max-w-5xl rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] dark:text-[#FFFFFF] p-6 sm:p-10 shadow-sm print:bg-[#FFFFFF] print:text-[#090909] print:border-[#090909]/25 print:shadow-none">
        {/* Document Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b-2 border-[#090909] dark:border-[#D4AF37]/50 print:border-[#090909] pb-6">
          <div className="flex items-center gap-4">
            <img
              src={logoDataUrl || SYSTEM_LOGO_URL}
              alt={businessName}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-xl object-contain p-0.5 border border-[#D4AF37]/60 bg-[#090909]"
            />
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                {businessName}
              </h2>
              <p className="text-sm font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70 print:text-[#090909]/70">
                Statement of Financial Position (Balance Sheet)
              </p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37]">
              AS OF DATE
            </p>
            <p className="mt-0.5 text-lg font-bold text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
              {sheet.asOfLabel}
            </p>
            <p className="text-xs font-mono text-[#090909]/60 dark:text-[#FFFFFF]/60 print:text-[#090909]/60">
              Currency: {currency}
            </p>
          </div>
        </header>

        {/* Two-column Classic Balance Sheet Layout */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2 text-sm">
          {/* LEFT COLUMN: ASSETS */}
          <div className="flex flex-col justify-between space-y-6">
            <section>
              <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                ASSETS — CURRENT ASSETS
              </h3>
              <div className="mt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                    Cash on Hand
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.cashBalance, currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                    Mobile Money Balance
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.mobileMoneyBalance, currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                    Bank Balance
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.bankBalance, currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-dashed border-[#090909]/12 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 pt-2 text-xs font-semibold">
                  <span className="text-[#090909]/70 dark:text-[#FFFFFF]/70 print:text-[#090909]/70">
                    Net Cash &amp; Equivalents
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.totalLiquidCash, currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1 pt-2">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                    Accounts Receivable ({sheet.creditSalesCount} credit sales)
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.accountsReceivable, currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                    Inventory Valuation ({sheet.productsCount} products)
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.productInventoryValue, currency)}
                  </span>
                </div>

                {sheet.customInventoryValue > 0 && (
                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Unsold Custom Purchases
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.customInventoryValue, currency)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pt-2.5 font-semibold">
                  <span className="text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    Total Current Assets
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(sheet.totalCurrentAssets, currency)}
                  </span>
                </div>
              </div>
            </section>

            {/* TOTAL ASSETS highlight */}
            <section className="rounded-xl border border-[#D4AF37]/60 bg-[#D4AF37]/10 dark:bg-[#D4AF37]/12 print:bg-[#FAF5E0] px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    TOTAL ASSETS
                  </p>
                  <p className="text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60 print:text-[#090909]/60">
                    All business resources held
                  </p>
                </div>
                <span className="font-mono text-lg font-bold tabular-nums text-[#9A7812] dark:text-[#D4AF37] print:text-[#9A7812]">
                  {formatCurrency(sheet.totalAssets, currency)}
                </span>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: LIABILITIES & OWNER'S EQUITY */}
          <div className="flex flex-col justify-between space-y-6">
            <div className="space-y-6">
              {/* LIABILITIES */}
              <section>
                <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  LIABILITIES — CURRENT LIABILITIES
                </h3>
                <div className="mt-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Accounts Payable ({sheet.creditPurchasesCount} credit orders)
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.accountsPayable, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Accrued Expenses ({sheet.accruedExpensesCount} unpaid)
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.accruedExpenses, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Salaries Payable ({sheet.unpaidSalariesCount} pending)
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.salariesPayable, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Taxes Payable ({sheet.unpaidTaxesCount} unpaid)
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.taxesPayable, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pt-2.5 font-semibold">
                    <span className="text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      Total Liabilities
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.totalLiabilities, currency)}
                    </span>
                  </div>
                </div>
              </section>

              {/* OWNER'S EQUITY */}
              <section>
                <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  OWNER&apos;S EQUITY
                </h3>
                <div className="mt-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Opening Stock &amp; Owner Capital Contributions
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.openingAndContributedCapital, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                      Retained Earnings (Cumulative Net Profit)
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.retainedEarnings, currency)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pt-2.5 font-semibold">
                    <span className="text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      Total Owner&apos;s Equity
                    </span>
                    <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                      {formatCurrency(sheet.totalEquity, currency)}
                    </span>
                  </div>
                </div>
              </section>
            </div>

            {/* TOTAL LIABILITIES & EQUITY dark highlight */}
            <section className="rounded-xl bg-[#090909] dark:bg-[#181818] dark:border dark:border-[#D4AF37]/40 print:bg-[#090909] print:border-0 px-4 py-4 text-[#FFFFFF]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold tracking-wider text-[#D4AF37]">
                    TOTAL LIABILITIES &amp; EQUITY
                  </p>
                  <p className="text-[11px] text-[#FFFFFF]/70">
                    {sheet.isBalanced
                      ? 'Balanced · Assets = Liabilities + Equity'
                      : `Variance: ${formatCurrency(sheet.difference, currency)}`}
                  </p>
                </div>
                <span className="font-mono text-lg font-bold tabular-nums text-[#D4AF37]">
                  {formatCurrency(sheet.totalLiabilitiesAndEquity, currency)}
                </span>
              </div>
            </section>
          </div>
        </div>

        {/* Financial Health Ratios */}
        <section className="mt-8 text-sm">
          <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
            FINANCIAL HEALTH RATIOS
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 px-4 py-3">
              <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                Working Capital
              </span>
              <span className="font-mono font-bold tabular-nums text-[#9A7812] dark:text-[#D4AF37] print:text-[#9A7812]">
                {formatCurrency(sheet.workingCapital, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 px-4 py-3">
              <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                Current Ratio
              </span>
              <span className="font-mono font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                {ratioCurrentText}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 px-4 py-3">
              <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                Debt-to-Equity
              </span>
              <span className="font-mono font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                {ratioDebtEquityText}
              </span>
            </div>
          </div>
        </section>

        {/* Accounting Note */}
        <p className="mt-5 rounded-xl bg-[#090909]/[0.03] dark:bg-[#FFFFFF]/[0.04] print:bg-[#090909]/[0.03] px-4 py-2.5 text-[11px] leading-relaxed text-[#090909]/65 dark:text-[#FFFFFF]/65 print:text-[#090909]/65">
          Note: Negative cash channel balances indicate expenses or purchases funded prior to recorded cash sales (reflected inside Owner Capital Contributions). Opening stock and manual inventory adjustments are automatically balanced so Total Assets always equals Total Liabilities plus Owner&apos;s Equity.
        </p>

        {/* Footer Note */}
        <footer className="mt-6 border-t border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 print:text-[#090909]/60">
          <span>Prepared by {businessName} · Weighted Average Cost Accounting</span>
          <span className="font-mono">
            Live · Updated {lastUpdatedLabel}
          </span>
        </footer>
      </article>

      {/* In-App A4 Print Preview Modal (always crisp light-mode paper sheet) */}
      {previewOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex flex-col bg-[#090909]/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Balance Sheet Print Preview"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
        >
          {/* Preview Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFFFFF]/12 bg-[#090909] px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#FFFFFF] truncate">
                Print Preview · A4 Portrait
              </h2>
              <p className="text-xs text-[#FFFFFF]/60 truncate">
                {businessName} — Balance Sheet as of {sheet.asOfLabel} ({currency})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={savingPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFFFFF]/20 bg-[#181818] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#D4AF37] disabled:opacity-60 whitespace-nowrap"
              >
                {savingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                {savingPdf ? 'Generating…' : 'Download PDF'}
              </button>

              <button
                type="button"
                onClick={() => void handleConfirmPrint()}
                disabled={printing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] transition-colors hover:bg-[#FFFFFF] disabled:opacity-60 whitespace-nowrap"
              >
                {printing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : desktopBridge?.printPreview ? (
                  <ExternalLink className="h-3.5 w-3.5" />
                ) : desktopBridge?.isElectron ? (
                  <FileDown className="h-3.5 w-3.5" />
                ) : (
                  <Printer className="h-3.5 w-3.5" />
                )}
                {printing
                  ? 'Opening…'
                  : desktopBridge?.printPreview
                    ? 'Open in PDF Viewer'
                    : desktopBridge?.isElectron
                      ? 'Save PDF to Print'
                      : 'Print Now'}
              </button>

              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close print preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#FFFFFF]/20 text-[#FFFFFF]/80 transition-colors hover:border-[#D4AF37] hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Paper Stage */}
          <div
            className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewOpen(false);
            }}
          >
            {desktopBridge?.isElectron && !desktopBridge?.printPreview && (
              <div className="mx-auto mb-4 max-w-[794px] rounded-xl border border-[#D4AF37]/40 bg-[#141414] px-4 py-2.5 text-xs text-[#FFFFFF]/85">
                Click <span className="font-semibold text-[#D4AF37]">Save PDF to Print</span> above, then open the saved PDF in Edge or your PDF viewer to print with full printer preview.
              </div>
            )}

            <div className="mx-auto w-full max-w-[794px] overflow-hidden rounded-lg bg-[#FFFFFF] text-[#090909] shadow-2xl ring-1 ring-[#090909]/10">
              {/* Crisp Print Header Band */}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between bg-[#090909] px-7 py-6 border-b-4 border-[#D4AF37] text-[#FFFFFF]">
                <div className="flex items-center gap-4">
                  <img
                    src={logoDataUrl || SYSTEM_LOGO_URL}
                    alt={businessName}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-lg object-contain p-0.5 border border-[#D4AF37]/70 bg-[#090909]"
                  />
                  <div>
                    <h3 className="font-display text-2xl font-bold leading-tight text-[#FFFFFF]">
                      {businessName}
                    </h3>
                    <p className="text-xs text-[#FFFFFF]/75">
                      Statement of Financial Position (Balance Sheet)
                    </p>
                  </div>
                </div>
                <div className="sm:text-right">
                  <p className="text-[10px] font-bold tracking-widest text-[#D4AF37]">
                    AS OF DATE
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[#FFFFFF]">
                    {sheet.asOfLabel}
                  </p>
                  <p className="text-[11px] font-mono text-[#FFFFFF]/70">
                    Currency: {currency}
                  </p>
                </div>
              </div>

              {/* Paper Body */}
              <div className="space-y-6 px-7 py-8 text-[13px] text-[#090909]">
                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    ASSETS — CURRENT ASSETS
                  </h4>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Cash on Hand</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.cashBalance, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Mobile Money Balance</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.mobileMoneyBalance, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Bank Balance</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.bankBalance, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Accounts Receivable ({sheet.creditSalesCount} credit sales)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.accountsReceivable, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>
                        {sheet.customInventoryValue > 0
                          ? 'Inventory Valuation (Stock + Custom Purchases)'
                          : `Inventory Valuation (${sheet.productsCount} products)`}
                      </span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.inventoryValue, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#090909]/25 pt-2 font-bold">
                      <span>Total Current Assets</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(sheet.totalCurrentAssets, currency)}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-lg border border-[#D4AF37] bg-[#FAF5E0] px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#090909]">TOTAL ASSETS</span>
                    <span className="font-mono text-base font-bold tabular-nums text-[#9A7812]">
                      {formatCurrency(sheet.totalAssets, currency)}
                    </span>
                  </div>
                </section>

                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    LIABILITIES — CURRENT LIABILITIES
                  </h4>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Accounts Payable ({sheet.creditPurchasesCount} credit orders)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.accountsPayable, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Accrued Expenses ({sheet.accruedExpensesCount} unpaid)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.accruedExpenses, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Salaries Payable ({sheet.unpaidSalariesCount} pending)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.salariesPayable, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Taxes Payable ({sheet.unpaidTaxesCount} unpaid)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.taxesPayable, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#090909]/25 pt-2 font-bold">
                      <span>Total Liabilities</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(sheet.totalLiabilities, currency)}
                      </span>
                    </div>
                  </div>
                </section>

                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    OWNER&apos;S EQUITY
                  </h4>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Opening Stock &amp; Owner Capital Contributions</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.openingAndContributedCapital, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Retained Earnings (Cumulative Net Profit)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(sheet.retainedEarnings, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#090909]/25 pt-2 font-bold">
                      <span>Total Owner&apos;s Equity</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(sheet.totalEquity, currency)}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-lg bg-[#090909] px-5 py-3.5 text-[#FFFFFF]">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-[#D4AF37]">
                        TOTAL LIABILITIES &amp; EQUITY
                      </p>
                      <p className="text-[11px] text-[#FFFFFF]/70">
                        {sheet.isBalanced
                          ? 'Balanced · Assets = Liabilities + Equity'
                          : `Variance: ${formatCurrency(sheet.difference, currency)}`}
                      </p>
                    </div>
                    <span className="font-mono text-xl font-bold tabular-nums text-[#D4AF37]">
                      {formatCurrency(sheet.totalLiabilitiesAndEquity, currency)}
                    </span>
                  </div>
                </section>

                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    FINANCIAL HEALTH RATIOS
                  </h4>
                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex items-center justify-between rounded-lg border border-[#090909]/20 px-4 py-2.5">
                      <span className="text-[#090909]/80">Working Capital</span>
                      <span className="font-mono font-bold tabular-nums text-[#9A7812]">
                        {formatCurrency(sheet.workingCapital, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#090909]/20 px-4 py-2.5">
                      <span className="text-[#090909]/80">Current Ratio</span>
                      <span className="font-mono font-bold tabular-nums text-[#090909]">
                        {ratioCurrentText}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#090909]/20 px-4 py-2.5">
                      <span className="text-[#090909]/80">Debt-to-Equity</span>
                      <span className="font-mono font-bold tabular-nums text-[#090909]">
                        {ratioDebtEquityText}
                      </span>
                    </div>
                  </div>
                </section>

                <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-[#090909]/15 pt-4 text-[11px] text-[#090909]/60">
                  <span>Prepared by {businessName} · Weighted Average Cost Accounting</span>
                  <span className="font-mono">Live · Updated {lastUpdatedLabel}</span>
                </footer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
