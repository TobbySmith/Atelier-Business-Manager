import React, { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, FileDown, Loader2, Printer, X } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import {
  EXPENSE_CATEGORIES,
  formatCurrency,
  formatPercent,
  generateIncomeStatement,
} from '../utils/calculations';
import { exportIncomeStatementCsv } from '../utils/csvExport';
import { exportIncomeStatementPdf } from '../utils/pdfExport';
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

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const IncomeStatementView: React.FC = () => {
  const { data, showToast } = useBusiness();
  const { businessName, logoDataUrl, currency } = data.settings;

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([now.getFullYear(), now.getFullYear() - 1, now.getFullYear() + 1]);
    data.sales.forEach((s) => years.add(new Date(s.dateTime).getFullYear()));
    data.purchases.forEach((p) => years.add(new Date(p.date).getFullYear()));
    data.expenses.forEach((e) => years.add(new Date(e.date).getFullYear()));
    return Array.from(years)
      .filter((y) => !Number.isNaN(y))
      .sort((a, b) => b - a);
  }, [data.sales, data.purchases, data.expenses, now]);

  const statement = useMemo(
    () => generateIncomeStatement(data, selectedMonth, selectedYear),
    [data, selectedMonth, selectedYear]
  );

  const suggestedPdfName = `${businessName}-Income-Statement-${MONTHS[selectedMonth]}-${selectedYear}`;
  const desktopBridge = getPrintBridge();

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

  const handleSavePdf = async () => {
    setSavingPdf(true);
    try {
      if (desktopBridge?.savePdf) {
        const res = await desktopBridge.savePdf(suggestedPdfName);
        if (res.ok) {
          showToast('Income Statement saved as PDF.');
        } else if (!res.canceled && res.error) {
          showToast(res.error, 'neutral');
        }
        return;
      }
      exportIncomeStatementPdf(statement, businessName, currency, {
        logoDataUrl,
        dateFormat: data.settings.dateFormat,
      });
      showToast('Income Statement downloaded as PDF.');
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
      // Never invoke raw window.print() inside Electron, because older Windows wrappers show
      // Windows 11's "This app doesn't support print preview" dialog.
      exportIncomeStatementPdf(statement, businessName, currency, {
        logoDataUrl,
        dateFormat: data.settings.dateFormat,
      });
      showToast('PDF saved — open it in Edge or your PDF viewer to print with full preview.');
      return;
    }

    setPreviewOpen(false);
    window.setTimeout(() => window.print(), 60);
  };

  return (
    <div className="space-y-6">
      {/* Screen Toolbar (hidden when printing) */}
      <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Monthly Income Statement
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Formal profit & loss statement with opening inventory, purchases, closing inventory, COGS, and operating expenses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            aria-label="Select month"
            className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            aria-label="Select year"
            className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-mono font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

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
            onClick={() => void handleSavePdf()}
            disabled={savingPdf}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {savingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            {savingPdf ? 'Saving…' : 'Save PDF'}
          </button>

          <button
            type="button"
            onClick={() =>
              exportIncomeStatementCsv(statement, businessName, currency, {
                products: data.products,
                sales: data.sales,
                dateFormat: data.settings.dateFormat,
              })
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Formal Printable Statement Document */}
      <article className="print-container mx-auto max-w-4xl rounded-2xl border border-[#D4AF37]/45 bg-[#FFFFFF] dark:bg-[#121212] dark:text-[#FFFFFF] p-6 sm:p-10 shadow-sm print:bg-[#FFFFFF] print:text-[#090909] print:border-[#090909]/25 print:shadow-none">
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
                Statement of Profit or Loss (Income Statement)
              </p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37]">
              REPORTING PERIOD
            </p>
            <p className="mt-0.5 text-lg font-bold text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
              {statement.periodLabel}
            </p>
            <p className="text-xs font-mono text-[#090909]/60 dark:text-[#FFFFFF]/60 print:text-[#090909]/60">
              Currency: {currency}
            </p>
          </div>
        </header>

        {/* Statement Sections */}
        <div className="mt-8 space-y-8 text-sm">
          {/* REVENUE */}
          <section>
            <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
              REVENUE
            </h3>
            <div className="mt-3 flex items-center justify-between py-1.5">
              <span className="text-[#090909]/85 dark:text-[#FFFFFF]/85 print:text-[#090909]/85">
                Total Sales ({statement.salesCount} transactions)
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                {formatCurrency(statement.totalSales, currency)}
              </span>
            </div>
          </section>

          {/* COST OF SALES */}
          <section>
            <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
              COST OF SALES
            </h3>
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between py-1">
                <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                  Opening Inventory (Start of Month)
                </span>
                <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  {formatCurrency(statement.openingInventory, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                  Add: Inventory Purchases ({statement.purchasesCount} orders)
                </span>
                <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  {formatCurrency(statement.purchases, currency)}
                </span>
              </div>
              {Math.round(statement.stockAdjustments) !== 0 && (
                <div className="flex items-center justify-between py-1">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                    Direct Stock Additions / Adjustments
                  </span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(statement.stockAdjustments, currency)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between py-1">
                <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                  Less: Closing Inventory (Unsold Inventory Asset)
                </span>
                <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  ({formatCurrency(statement.closingInventory, currency)})
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pt-2.5 font-semibold">
                <span className="text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  Cost of Goods Sold (COGS)
                </span>
                <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  {formatCurrency(statement.costOfGoodsSold, currency)}
                </span>
              </div>
            </div>
          </section>

          {/* GROSS PROFIT */}
          <section className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/8 dark:bg-[#D4AF37]/12 print:bg-[#D4AF37]/10 px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                GROSS PROFIT (Sales − COGS)
              </span>
              <span
                className={`font-mono text-base font-bold tabular-nums ${
                  statement.grossProfit > 0
                    ? 'text-[#D4AF37]'
                    : 'text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]'
                }`}
              >
                {formatCurrency(statement.grossProfit, currency)}
              </span>
            </div>
          </section>

          {/* OPERATING EXPENSES */}
          <section>
            <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
              OPERATING EXPENSES
            </h3>
            <div className="mt-3 space-y-2">
              {EXPENSE_CATEGORIES.map((cat) => (
                <div key={cat} className="flex items-center justify-between py-1">
                  <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">{cat}</span>
                  <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                    {formatCurrency(statement.expensesByCategory[cat] || 0, currency)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pt-2.5 font-semibold">
                <span className="text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  Total Operating Expenses ({statement.expensesCount} entries)
                </span>
                <span className="font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  {formatCurrency(statement.totalOperatingExpenses, currency)}
                </span>
              </div>
            </div>
          </section>

          {/* NET PROFIT */}
          <section className="rounded-xl bg-[#090909] dark:bg-[#181818] dark:border dark:border-[#D4AF37]/40 print:bg-[#090909] print:border-0 px-5 py-4 text-[#FFFFFF]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37]">NET PROFIT</p>
                <p className="text-xs text-[#FFFFFF]/65">
                  Gross Profit − Operating Expenses
                </p>
              </div>
              <span
                className={`font-mono text-xl font-bold tabular-nums ${
                  statement.netProfit >= 0 ? 'text-[#D4AF37]' : 'text-[#FFFFFF]'
                }`}
              >
                {formatCurrency(statement.netProfit, currency)}
              </span>
            </div>
          </section>

          {/* PROFITABILITY */}
          <section>
            <h3 className="border-b border-[#090909]/15 dark:border-[#FFFFFF]/15 print:border-[#090909]/15 pb-2 text-xs font-bold tracking-wider text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
              PROFITABILITY RATIOS
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 px-4 py-3">
                <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                  Gross Profit Margin
                </span>
                <span className="font-mono font-bold tabular-nums text-[#D4AF37]">
                  {formatPercent(statement.grossProfitMargin)}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 px-4 py-3">
                <span className="text-[#090909]/80 dark:text-[#FFFFFF]/80 print:text-[#090909]/80">
                  Net Profit Margin
                </span>
                <span className="font-mono font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF] print:text-[#090909]">
                  {formatPercent(statement.netProfitMargin)}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Footer Note */}
        <footer className="mt-8 border-t border-[#090909]/10 dark:border-[#FFFFFF]/12 print:border-[#090909]/15 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55 print:text-[#090909]/60">
          <span>Prepared by {businessName} · Weighted Average Cost Accounting</span>
          <span className="font-mono">Generated {new Date().toISOString().slice(0, 10)}</span>
        </footer>
      </article>

      {/* In-App A4 Print Preview Modal (always crisp light-mode paper sheet) */}
      {previewOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex flex-col bg-[#090909]/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Income Statement Print Preview"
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
                {businessName} — {statement.periodLabel} ({currency})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSavePdf()}
                disabled={savingPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFFFFF]/20 bg-[#181818] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#D4AF37] disabled:opacity-60 whitespace-nowrap"
              >
                {savingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                {savingPdf ? 'Saving…' : 'Save as PDF'}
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
                      Statement of Profit or Loss (Income Statement)
                    </p>
                  </div>
                </div>
                <div className="sm:text-right">
                  <p className="text-[10px] font-bold tracking-widest text-[#D4AF37]">
                    REPORTING PERIOD
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[#FFFFFF]">
                    {statement.periodLabel}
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
                    REVENUE
                  </h4>
                  <div className="mt-2.5 flex items-center justify-between py-1 font-semibold">
                    <span>Total Sales ({statement.salesCount} transactions)</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(statement.totalSales, currency)}
                    </span>
                  </div>
                </section>

                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    COST OF SALES
                  </h4>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Opening Inventory (Start of Month)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(statement.openingInventory, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Add: Inventory Purchases ({statement.purchasesCount} orders)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        {formatCurrency(statement.purchases, currency)}
                      </span>
                    </div>
                    {Math.round(statement.stockAdjustments) !== 0 && (
                      <div className="flex items-center justify-between text-[#090909]/75">
                        <span>Direct Stock Additions / Adjustments</span>
                        <span className="font-mono tabular-nums text-[#090909]">
                          {formatCurrency(statement.stockAdjustments, currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[#090909]/75">
                      <span>Less: Closing Inventory (Unsold Inventory Asset)</span>
                      <span className="font-mono tabular-nums text-[#090909]">
                        ({formatCurrency(statement.closingInventory, currency)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#090909]/25 pt-2 font-bold">
                      <span>Cost of Goods Sold (COGS)</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(statement.costOfGoodsSold, currency)}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-lg border border-[#D4AF37] bg-[#FAF5E0] px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#090909]">
                      GROSS PROFIT (Sales − COGS)
                    </span>
                    <span
                      className={`font-mono text-base font-bold tabular-nums ${
                        statement.grossProfit > 0 ? 'text-[#9A7812]' : 'text-[#090909]'
                      }`}
                    >
                      {formatCurrency(statement.grossProfit, currency)}
                    </span>
                  </div>
                </section>

                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    OPERATING EXPENSES
                  </h4>
                  <div className="mt-2.5 space-y-1.5">
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <div key={cat} className="flex items-center justify-between text-[#090909]/75">
                        <span>{cat}</span>
                        <span className="font-mono tabular-nums text-[#090909]">
                          {formatCurrency(statement.expensesByCategory[cat] || 0, currency)}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between border-t border-[#090909]/25 pt-2 font-bold">
                      <span>Total Operating Expenses ({statement.expensesCount} entries)</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(statement.totalOperatingExpenses, currency)}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-lg bg-[#090909] px-5 py-3.5 text-[#FFFFFF]">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-[#D4AF37]">
                        NET PROFIT
                      </p>
                      <p className="text-[11px] text-[#FFFFFF]/70">
                        Gross Profit − Operating Expenses
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xl font-bold tabular-nums ${
                        statement.netProfit >= 0 ? 'text-[#D4AF37]' : 'text-[#FFFFFF]'
                      }`}
                    >
                      {formatCurrency(statement.netProfit, currency)}
                    </span>
                  </div>
                </section>

                <section>
                  <h4 className="border-b border-[#090909] pb-1.5 text-[11px] font-bold tracking-wider text-[#090909]">
                    PROFITABILITY RATIOS
                  </h4>
                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-center justify-between rounded-lg border border-[#090909]/20 px-4 py-2.5">
                      <span className="text-[#090909]/80">Gross Profit Margin</span>
                      <span className="font-mono font-bold tabular-nums text-[#9A7812]">
                        {formatPercent(statement.grossProfitMargin)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-[#090909]/20 px-4 py-2.5">
                      <span className="text-[#090909]/80">Net Profit Margin</span>
                      <span className="font-mono font-bold tabular-nums text-[#090909]">
                        {formatPercent(statement.netProfitMargin)}
                      </span>
                    </div>
                  </div>
                </section>

                <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-[#090909]/15 pt-4 text-[11px] text-[#090909]/60">
                  <span>Prepared by {businessName} · Weighted Average Cost Accounting</span>
                  <span className="font-mono">Generated {new Date().toISOString().slice(0, 10)}</span>
                </footer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
