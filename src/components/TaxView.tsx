import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Edit2,
  Plus,
  Scale,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type {
  PaymentMethod,
  TaxFilingFrequency,
  TaxRecord,
  TaxStatus,
  TaxType,
} from '../types/business';
import {
  formatCurrency,
  formatDate,
  PAYMENT_METHODS,
  toLocalDateInputValue,
} from '../utils/calculations';
import { normalizeTaxSettings } from '../utils/storage';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

const TAX_TYPES: TaxType[] = [
  'VAT',
  'Turnover Tax',
  'Income Tax',
  'PAYE',
  'Withholding Tax',
  'RSSB',
  'Local Levy',
  'Other',
];

const FILING_FREQUENCIES: TaxFilingFrequency[] = ['Monthly', 'Quarterly', 'Annually'];

const TAX_STATUS_OPTIONS: TaxStatus[] = ['pending', 'filed', 'paid', 'overdue'];

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getDefaultDueDateForPeriod(period: string): string {
  const match = period.match(/^(\d{4})-(\d{2})$/);
  if (!match) return toLocalDateInputValue();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-15`;
}

function formatPeriodLabel(period: string): string {
  const match = period.match(/^(\d{4})-(\d{2})$/);
  if (!match) return period;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (!y || !m) return period;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

function getDateMonth(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getEffectiveStatus(record: TaxRecord, todayIso: string): TaxStatus {
  if (record.status === 'paid') return 'paid';
  const due = (record.dueDate || '').slice(0, 10);
  if (due && due < todayIso) return 'overdue';
  return record.status;
}

export const TaxView: React.FC = () => {
  const {
    data,
    addTaxRecord,
    updateTaxRecord,
    markTaxPaid,
    deleteTaxRecord,
    updateSettings,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const taxSettings = useMemo(
    () => normalizeTaxSettings(data.settings.taxSettings),
    [data.settings.taxSettings]
  );

  const taxRecords = useMemo(
    () => (Array.isArray(data.taxRecords) ? data.taxRecords : []),
    [data.taxRecords]
  );

  const todayIso = toLocalDateInputValue();
  const currentMonth = getCurrentMonth();

  const [tab, setTab] = useState<'records' | 'estimator'>('records');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TaxType>('ALL');
  const [periodFilter, setPeriodFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaxStatus>('ALL');

  // Tax Configuration (RRA) modal state
  const [taxSettingsOpen, setTaxSettingsOpen] = useState(false);
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [cfgTin, setCfgTin] = useState(taxSettings.tinNumber);
  const [cfgVatRegistered, setCfgVatRegistered] = useState(taxSettings.vatRegistered);
  const [cfgVatRate, setCfgVatRate] = useState(String(taxSettings.vatRatePct));
  const [cfgTurnoverRate, setCfgTurnoverRate] = useState(String(taxSettings.turnoverTaxRatePct));
  const [cfgFrequency, setCfgFrequency] = useState<TaxFilingFrequency>(taxSettings.filingFrequency);

  // Estimator state (synced live with saved RRA Tax Settings)
  const [estPeriod, setEstPeriod] = useState<string>(() => currentMonth);
  const [vatRate, setVatRate] = useState<string>(() => String(taxSettings.vatRatePct));
  const [turnoverTaxRate, setTurnoverTaxRate] = useState<string>(() =>
    String(taxSettings.turnoverTaxRatePct)
  );
  const [incomeTaxRate, setIncomeTaxRate] = useState<string>('30');
  const [withholdingRate, setWithholdingRate] = useState<string>('15');
  const [rssbRate, setRssbRate] = useState<string>('8');
  const [payeRate, setPayeRate] = useState<string>('20');
  const [vatInclusive, setVatInclusive] = useState<boolean>(false);

  useEffect(() => {
    setVatRate(String(taxSettings.vatRatePct));
    setTurnoverTaxRate(String(taxSettings.turnoverTaxRatePct));
  }, [taxSettings.vatRatePct, taxSettings.turnoverTaxRatePct]);

  useEffect(() => {
    if (!taxSettingsOpen) return;
    setCfgTin(taxSettings.tinNumber);
    setCfgVatRegistered(taxSettings.vatRegistered);
    setCfgVatRate(String(taxSettings.vatRatePct));
    setCfgTurnoverRate(String(taxSettings.turnoverTaxRatePct));
    setCfgFrequency(taxSettings.filingFrequency);
  }, [
    taxSettings.filingFrequency,
    taxSettings.tinNumber,
    taxSettings.turnoverTaxRatePct,
    taxSettings.vatRatePct,
    taxSettings.vatRegistered,
    taxSettingsOpen,
  ]);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<TaxRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formType, setFormType] = useState<TaxType>('VAT');
  const [formTitle, setFormTitle] = useState('');
  const [formPeriod, setFormPeriod] = useState(() => currentMonth);
  const [formBase, setFormBase] = useState('');
  const [formRate, setFormRate] = useState('18');
  const [formAmount, setFormAmount] = useState('');
  const [formAmountManual, setFormAmountManual] = useState(false);
  const [formPaid, setFormPaid] = useState('0');
  const [formDueDate, setFormDueDate] = useState(() => getDefaultDueDateForPeriod(currentMonth));
  const [formStatus, setFormStatus] = useState<TaxStatus>('pending');
  const [formMethod, setFormMethod] = useState<PaymentMethod>('Bank');
  const [formReference, setFormReference] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formRecordExpense, setFormRecordExpense] = useState(true);

  // Quick Mark Paid modal state
  const [payTarget, setPayTarget] = useState<TaxRecord | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [payDate, setPayDate] = useState(() => todayIso);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Bank');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payRecordExpense, setPayRecordExpense] = useState(true);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<TaxRecord | null>(null);

  // Live Tax Estimator calculations from actual workspace data
  const liveEstimate = useMemo(() => {
    const vRate = Math.max(0, Number(vatRate) || 0);
    const tRate = Math.max(0, Number(turnoverTaxRate) || 0);
    const incRate = Math.max(0, Number(incomeTaxRate) || 0);
    const whRate = Math.max(0, Number(withholdingRate) || 0);
    const rsRate = Math.max(0, Number(rssbRate) || 0);
    const pyRate = Math.max(0, Number(payeRate) || 0);

    const monthSales = data.sales
      .filter((s) => getDateMonth(s.dateTime) === estPeriod)
      .reduce((acc, s) => acc + (Number(s.totalSales) || 0), 0);

    const monthCogs = data.sales
      .filter((s) => getDateMonth(s.dateTime) === estPeriod)
      .reduce((acc, s) => acc + (Number(s.totalCogs) || 0), 0);

    const monthPurchases = data.purchases
      .filter((p) => getDateMonth(p.date) === estPeriod)
      .reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0);

    const monthExpenses = data.expenses
      .filter((e) => getDateMonth(e.date) === estPeriod)
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

    const monthPayroll = (Array.isArray(data.salaryPayments) ? data.salaryPayments : [])
      .filter((p) => p.payPeriod === estPeriod && p.status !== 'pending')
      .reduce((acc, p) => acc + (Number(p.netAmount) || 0), 0);

    const outputVat = vatInclusive
      ? Math.round(monthSales - monthSales / (1 + vRate / 100))
      : Math.round((monthSales * vRate) / 100);
    const inputVat = vatInclusive
      ? Math.round(monthPurchases - monthPurchases / (1 + vRate / 100))
      : Math.round((monthPurchases * vRate) / 100);
    const netVat = Math.max(0, outputVat - inputVat);
    const estTurnoverTax = Math.max(0, Math.round((monthSales * tRate) / 100));

    const netProfitBeforeTax = Math.round(monthSales - monthCogs - monthExpenses);
    const estIncomeTax = Math.max(0, Math.round((netProfitBeforeTax * incRate) / 100));
    const estPaye = Math.max(0, Math.round((monthPayroll * pyRate) / 100));
    const estRssb = Math.max(0, Math.round((monthPayroll * rsRate) / 100));
    const estWithholding = Math.max(0, Math.round((monthExpenses * whRate) / 100));

    return {
      monthSales,
      monthCogs,
      monthPurchases,
      monthExpenses,
      monthPayroll,
      outputVat,
      inputVat,
      netVat,
      estTurnoverTax,
      netProfitBeforeTax,
      estIncomeTax,
      estPaye,
      estRssb,
      estWithholding,
      vRate,
      tRate,
      incRate,
      whRate,
      rsRate,
      pyRate,
    };
  }, [
    data.expenses,
    data.purchases,
    data.salaryPayments,
    data.sales,
    estPeriod,
    incomeTaxRate,
    payeRate,
    rssbRate,
    turnoverTaxRate,
    vatInclusive,
    vatRate,
    withholdingRate,
  ]);

  const currentMonthPrimaryEstimate = useMemo(() => {
    const mSales = data.sales
      .filter((s) => getDateMonth(s.dateTime) === currentMonth)
      .reduce((acc, s) => acc + (Number(s.totalSales) || 0), 0);

    if (!taxSettings.vatRegistered) {
      const tRate = Math.max(0, taxSettings.turnoverTaxRatePct);
      return Math.max(0, Math.round((mSales * tRate) / 100));
    }

    const vRate = Math.max(0, taxSettings.vatRatePct);
    const mPurchases = data.purchases
      .filter((p) => getDateMonth(p.date) === currentMonth)
      .reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0);
    const out = vatInclusive
      ? Math.round(mSales - mSales / (1 + vRate / 100))
      : Math.round((mSales * vRate) / 100);
    const inp = vatInclusive
      ? Math.round(mPurchases - mPurchases / (1 + vRate / 100))
      : Math.round((mPurchases * vRate) / 100);
    return Math.max(0, out - inp);
  }, [
    currentMonth,
    data.purchases,
    data.sales,
    taxSettings.turnoverTaxRatePct,
    taxSettings.vatRatePct,
    taxSettings.vatRegistered,
    vatInclusive,
  ]);

  const summary = useMemo(() => {
    let unpaidBalance = 0;
    let paidThisPeriod = 0;
    let overdueCount = 0;
    let overdueAmount = 0;

    for (const r of taxRecords) {
      const eff = getEffectiveStatus(r, todayIso);
      const balance = Math.max(0, r.amount - r.amountPaid);
      if (eff !== 'paid') {
        unpaidBalance += balance;
      }
      if (eff === 'overdue') {
        overdueCount += 1;
        overdueAmount += balance;
      }
      if (r.status === 'paid' && (r.period === currentMonth || getDateMonth(r.paidDate) === currentMonth)) {
        paidThisPeriod += r.amountPaid > 0 ? r.amountPaid : r.amount;
      }
    }
    return {
      unpaidBalance,
      paidThisPeriod,
      overdueCount,
      overdueAmount,
    };
  }, [currentMonth, taxRecords, todayIso]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const r of taxRecords) {
      if (r.period) set.add(r.period);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [taxRecords]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...taxRecords]
      .filter((r) => {
        const eff = getEffectiveStatus(r, todayIso);
        if (typeFilter !== 'ALL' && r.taxType !== typeFilter) return false;
        if (periodFilter !== 'ALL' && r.period !== periodFilter) return false;
        if (statusFilter !== 'ALL' && eff !== statusFilter) return false;
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.taxType.toLowerCase().includes(q) ||
          r.period.toLowerCase().includes(q) ||
          (r.reference || '').toLowerCase().includes(q) ||
          (r.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  }, [periodFilter, search, statusFilter, taxRecords, todayIso, typeFilter]);

  const openCreateModal = (prefill?: {
    taxType: TaxType;
    title: string;
    period: string;
    taxableBase: number;
    ratePct: number;
    amount: number;
    notes?: string;
  }) => {
    setEditingRecord(null);
    setFormError(null);
    const period = prefill?.period || currentMonth;
    setFormType(prefill?.taxType || 'VAT');
    setFormTitle(prefill?.title || `${prefill?.taxType || 'VAT'} Return — ${formatPeriodLabel(period)}`);
    setFormPeriod(period);
    setFormBase(prefill ? String(Math.round(prefill.taxableBase)) : '');
    setFormRate(prefill ? String(prefill.ratePct) : '18');
    setFormAmount(prefill ? String(Math.round(prefill.amount)) : '');
    setFormAmountManual(Boolean(prefill && prefill.taxType === 'VAT'));
    setFormPaid('0');
    setFormDueDate(getDefaultDueDateForPeriod(period));
    setFormStatus('pending');
    setFormMethod('Bank');
    setFormReference('');
    setFormNotes(prefill?.notes || '');
    setFormRecordExpense(true);
    setModalOpen(true);
  };

  const openEditModal = (record: TaxRecord) => {
    setEditingRecord(record);
    setFormError(null);
    setFormType(record.taxType);
    setFormTitle(record.title);
    setFormPeriod(record.period);
    setFormBase(String(record.taxableBase));
    setFormRate(String(record.ratePct));
    setFormAmount(String(record.amount));
    setFormAmountManual(true);
    setFormPaid(String(record.amountPaid));
    setFormDueDate((record.dueDate || todayIso).slice(0, 10));
    setFormStatus(record.status);
    setFormMethod(record.paymentMethod || 'Bank');
    setFormReference(record.reference || '');
    setFormNotes(record.notes || '');
    setFormRecordExpense(Boolean(record.expenseId));
    setModalOpen(true);
  };

  const handleBaseOrRateChange = (nextBase: string, nextRate: string) => {
    setFormBase(nextBase);
    setFormRate(nextRate);
    if (!formAmountManual) {
      const b = Number(nextBase);
      const r = Number(nextRate);
      if (Number.isFinite(b) && Number.isFinite(r) && b >= 0 && r >= 0) {
        setFormAmount(String(Math.round((b * r) / 100)));
      }
    }
  };

  const handleRecalculateAmount = () => {
    const b = Number(formBase) || 0;
    const r = Number(formRate) || 0;
    setFormAmount(String(Math.round((Math.max(0, b) * Math.max(0, r)) / 100)));
    setFormAmountManual(false);
  };

  const handleSaveRecord = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const payload = {
      taxType: formType,
      title: formTitle.trim(),
      period: formPeriod.trim(),
      ratePct: Number(formRate) || 0,
      taxableBase: Number(formBase) || 0,
      amount: Number(formAmount) || 0,
      amountPaid: Number(formPaid) || 0,
      dueDate: formDueDate,
      status: formStatus,
      paymentMethod: formMethod,
      reference: formReference.trim() || undefined,
      notes: formNotes.trim() || undefined,
    };

    const result = editingRecord
      ? updateTaxRecord(editingRecord.id, payload)
      : addTaxRecord(payload, formRecordExpense);

    if (!result.ok) {
      setFormError(result.error || 'Could not save tax record.');
      return;
    }
    setModalOpen(false);
  };

  const openPayModal = (record: TaxRecord) => {
    setPayTarget(record);
    setPayError(null);
    setPayDate(todayIso);
    const remaining = Math.max(0, record.amount - record.amountPaid);
    setPayAmount(String(remaining > 0 ? remaining : record.amount));
    setPayMethod(record.paymentMethod || 'Bank');
    setPayReference(record.reference || '');
    setPayNotes(record.notes || '');
    setPayRecordExpense(!record.expenseId);
  };

  const handleConfirmPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPayError(null);
    const totalPaid =
      payTarget.amountPaid > 0 && Number(payAmount) < payTarget.amount
        ? payTarget.amountPaid + (Number(payAmount) || 0)
        : Number(payAmount) || payTarget.amount;
    const result = markTaxPaid(
      payTarget.id,
      {
        amountPaid: totalPaid,
        paidDate: payDate ? `${payDate}T12:00:00.000Z` : new Date().toISOString(),
        paymentMethod: payMethod,
        reference: payReference.trim() || undefined,
        notes: payNotes.trim() || undefined,
      },
      payRecordExpense
    );
    if (!result.ok) {
      setPayError(result.error || 'Failed to record tax payment.');
      return;
    }
    setPayTarget(null);
  };

  const openTaxSettingsModal = () => {
    setCfgError(null);
    setCfgTin(taxSettings.tinNumber);
    setCfgVatRegistered(taxSettings.vatRegistered);
    setCfgVatRate(String(taxSettings.vatRatePct));
    setCfgTurnoverRate(String(taxSettings.turnoverTaxRatePct));
    setCfgFrequency(taxSettings.filingFrequency);
    setTaxSettingsOpen(true);
  };

  const handleSaveTaxSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setCfgError(null);
    const parsedVat = Number(cfgVatRate);
    const parsedTurnover = Number(cfgTurnoverRate);
    if (!Number.isFinite(parsedVat) || parsedVat < 0 || parsedVat > 100) {
      setCfgError('VAT Rate (%) must be between 0 and 100.');
      return;
    }
    if (!Number.isFinite(parsedTurnover) || parsedTurnover < 0 || parsedTurnover > 100) {
      setCfgError('Turnover Tax Rate (%) must be between 0 and 100.');
      return;
    }
    const nextTaxSettings = normalizeTaxSettings({
      tinNumber: cfgTin.trim(),
      vatRegistered: cfgVatRegistered,
      vatRatePct: parsedVat,
      turnoverTaxRatePct: parsedTurnover,
      filingFrequency: cfgFrequency,
    });
    const res = updateSettings({ taxSettings: nextTaxSettings });
    if (!res.ok) {
      setCfgError(res.error || 'Could not save tax settings.');
      return;
    }
    setVatRate(String(nextTaxSettings.vatRatePct));
    setTurnoverTaxRate(String(nextTaxSettings.turnoverTaxRatePct));
    setTaxSettingsOpen(false);
  };

  const renderStatusBadge = (status: TaxStatus) => {
    switch (status) {
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            Paid
          </span>
        );
      case 'filed':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
            Filed
          </span>
        );
      case 'overdue':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/12 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
            Overdue
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-[#D4AF37]/15 px-2 py-0.5 text-[11px] font-semibold text-[#9a7b16] dark:text-[#D4AF37]">
            Pending
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Compliance &amp; Filings
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Tax Management
          </h1>
          <p className="mt-1 text-sm text-[#090909]/60 dark:text-[#FFFFFF]/60">
            Track VAT, Turnover Tax, PAYE, Income Tax, RSSB, and filings with real-time device sync.
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {taxSettings.tinNumber ? (
              <span className="font-mono font-semibold text-[#090909]/80 dark:text-[#FFFFFF]/80">
                TIN: {taxSettings.tinNumber}
              </span>
            ) : (
              <span>TIN not set</span>
            )}
            <span>·</span>
            <span className="font-semibold text-[#9a7b16] dark:text-[#D4AF37]">
              {taxSettings.vatRegistered
                ? `VAT Registered (${taxSettings.vatRatePct}%)`
                : `Turnover Tax (${taxSettings.turnoverTaxRatePct}%)`}
            </span>
            <span>·</span>
            <span>{taxSettings.filingFrequency}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openTaxSettingsModal}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
          >
            <Settings2 className="h-4 w-4 text-[#D4AF37]" />
            <span>Tax Settings</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('estimator')}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
          >
            <Calculator className="h-4 w-4 text-[#D4AF37]" />
            <span>Quick Estimate</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#FFFFFF] dark:text-[#090909] hover:opacity-90 transition-opacity"
          >
            <Plus className="h-4 w-4 text-[#D4AF37] dark:text-[#090909]" />
            <span>Add Tax Record</span>
          </button>
        </div>
      </div>

      {/* 4-Card Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Total Unpaid / Due
            </p>
            <Clock className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(summary.unpaidBalance, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Pending, filed &amp; overdue balance
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Paid ({formatPeriodLabel(currentMonth)})
            </p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(summary.paidThisPeriod, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            Settled for current month
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              Overdue Items
            </p>
            <AlertTriangle
              className={`h-4 w-4 ${
                summary.overdueCount > 0 ? 'text-rose-500' : 'text-[#D4AF37]'
              }`}
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              summary.overdueCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-[#090909] dark:text-[#FFFFFF]'
            }`}
          >
            {summary.overdueCount}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {summary.overdueCount > 0
              ? `${formatCurrency(summary.overdueAmount, currency)} past due`
              : 'All filings on schedule'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
              {taxSettings.vatRegistered
                ? `Est. Net VAT (${formatPeriodLabel(currentMonth)})`
                : `Est. Turnover Tax (${formatPeriodLabel(currentMonth)})`}
            </p>
            <Scale className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(currentMonthPrimaryEstimate, currency)}
          </p>
          <p className="mt-1 text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
            {taxSettings.vatRegistered
              ? `Live Output − Input VAT (${taxSettings.vatRatePct}%)`
              : `Live Sales × ${taxSettings.turnoverTaxRatePct}% (${taxSettings.filingFrequency})`}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between gap-4 border-b border-[#090909]/10 dark:border-[#FFFFFF]/12">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab('records')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
              tab === 'records'
                ? 'border-[#D4AF37] text-[#090909] dark:text-[#FFFFFF]'
                : 'border-transparent text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            Tax Records ({taxRecords.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('estimator')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
              tab === 'estimator'
                ? 'border-[#D4AF37] text-[#090909] dark:text-[#FFFFFF]'
                : 'border-transparent text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
            }`}
          >
            Live Tax Estimator
          </button>
        </div>
      </div>

      {/* TAX RECORDS TAB */}
      {tab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/40 dark:text-[#FFFFFF]/40" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, tax type, period, or RRA reference..."
                className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] pl-9 pr-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | TaxType)}
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="ALL">All Tax Types</option>
                {TAX_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value)}
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="ALL">All Periods</option>
                {availablePeriods.map((p) => (
                  <option key={p} value={p}>
                    {formatPeriodLabel(p)} ({p})
                  </option>
                ))}
              </select>

              {(['ALL', ...TAX_STATUS_OPTIONS] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors capitalize ${
                    statusFilter === st
                      ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#FFFFFF] dark:text-[#090909]'
                      : 'border border-[#090909]/15 dark:border-[#FFFFFF]/15 text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37]'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>
          </div>

          {filteredRecords.length === 0 ? (
            <EmptyState
              icon={Scale}
              title={taxRecords.length === 0 ? 'No tax records yet' : 'No matching tax records'}
              description={
                taxRecords.length === 0
                  ? 'Add a tax filing manually or open the Live Tax Estimator to generate VAT, PAYE, RSSB, or Income Tax records from your live workspace figures.'
                  : 'Adjust your search or filters to see other filings.'
              }
              actionLabel={taxRecords.length === 0 ? 'Add First Tax Record' : undefined}
              onAction={taxRecords.length === 0 ? () => openCreateModal() : undefined}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#FFFFFF]/[0.04] text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                      <th className="px-4 py-3">Period / Due</th>
                      <th className="px-4 py-3">Tax Type &amp; Title</th>
                      <th className="px-4 py-3 text-right">Base / Rate</th>
                      <th className="px-4 py-3 text-right">Tax Due</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
                    {filteredRecords.map((record) => {
                      const eff = getEffectiveStatus(record, todayIso);
                      const balance = Math.max(0, record.amount - record.amountPaid);
                      return (
                        <tr
                          key={record.id}
                          className="hover:bg-[#090909]/[0.02] dark:hover:bg-[#FFFFFF]/[0.03] transition-colors"
                        >
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                              {record.period}
                            </p>
                            <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              Due {formatDate(record.dueDate, dateFormat)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9a7b16] dark:text-[#D4AF37]">
                                {record.taxType}
                              </span>
                              {record.expenseId && (
                                <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                  · Linked Expense
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                              {record.title}
                            </p>
                            {(record.reference || record.notes) && (
                              <p className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50 truncate max-w-xs">
                                {record.reference ? `Ref: ${record.reference}` : ''}
                                {record.reference && record.notes ? ' · ' : ''}
                                {record.notes || ''}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <p className="font-mono text-xs tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                              {formatCurrency(record.taxableBase, currency)}
                            </p>
                            <p className="font-mono text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                              {record.ratePct}%
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#090909] dark:text-[#FFFFFF]">
                            {formatCurrency(record.amount, currency)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(record.amountPaid, currency)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#090909] dark:text-[#FFFFFF]">
                            {formatCurrency(balance, currency)}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {renderStatusBadge(eff)}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {eff !== 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => openPayModal(record)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#D4AF37]/15 px-2.5 py-1.5 text-xs font-semibold text-[#9a7b16] dark:text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Pay</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditModal(record)}
                                aria-label={`Edit ${record.title}`}
                                className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/12 p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(record)}
                                aria-label={`Delete ${record.title}`}
                                className="rounded-lg border border-[#090909]/12 dark:border-[#FFFFFF]/12 p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:border-rose-500 hover:text-rose-500 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* LIVE TAX ESTIMATOR TAB */}
      {tab === 'estimator' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 flex-1">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Period
                  </span>
                  <input
                    type="month"
                    value={estPeriod}
                    onChange={(e) => setEstPeriod(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
                {taxSettings.vatRegistered ? (
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                      VAT %
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={vatRate}
                      onChange={(e) => setVatRate(e.target.value)}
                      className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </label>
                ) : (
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                      Turnover %
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={turnoverTaxRate}
                      onChange={(e) => setTurnoverTaxRate(e.target.value)}
                      className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </label>
                )}
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Income Tax %
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={incomeTaxRate}
                    onChange={(e) => setIncomeTaxRate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    PAYE %
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={payeRate}
                    onChange={(e) => setPayeRate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    RSSB %
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={rssbRate}
                    onChange={(e) => setRssbRate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Withholding %
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={withholdingRate}
                    onChange={(e) => setWithholdingRate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#090909]/8 dark:border-[#FFFFFF]/8 pt-4">
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                <span>
                  Sales:{' '}
                  <strong className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthSales, currency)}
                  </strong>
                </span>
                <span>
                  Purchases:{' '}
                  <strong className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthPurchases, currency)}
                  </strong>
                </span>
                <span>
                  Expenses:{' '}
                  <strong className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthExpenses, currency)}
                  </strong>
                </span>
                <span>
                  Payroll:{' '}
                  <strong className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthPayroll, currency)}
                  </strong>
                </span>
              </div>

              {taxSettings.vatRegistered ? (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#090909]/75 dark:text-[#FFFFFF]/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vatInclusive}
                    onChange={(e) => setVatInclusive(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#D4AF37]"
                  />
                  <span>Sales &amp; purchases are VAT-inclusive</span>
                </label>
              ) : (
                <span className="text-xs font-medium text-[#090909]/55 dark:text-[#FFFFFF]/55">
                  Turnover Tax applies (change in{' '}
                  <button
                    type="button"
                    onClick={openTaxSettingsModal}
                    className="font-semibold text-[#D4AF37] hover:underline"
                  >
                    Tax Settings
                  </button>
                  )
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {/* Primary RRA Regime Card (VAT or Turnover Tax) */}
            {taxSettings.vatRegistered ? (
              <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 flex flex-col justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                    Value Added Tax ({liveEstimate.vRate}%)
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.netVat, currency)}
                  </p>
                  <div className="mt-3 space-y-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                    <div className="flex justify-between">
                      <span>Output VAT (Sales)</span>
                      <span className="font-mono">{formatCurrency(liveEstimate.outputVat, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Input VAT Credit (Purchases)</span>
                      <span className="font-mono">-{formatCurrency(liveEstimate.inputVat, currency)}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal({
                      taxType: 'VAT',
                      title: `VAT Return — ${formatPeriodLabel(estPeriod)}`,
                      period: estPeriod,
                      taxableBase: liveEstimate.monthSales,
                      ratePct: liveEstimate.vRate,
                      amount: liveEstimate.netVat,
                      notes: `Output VAT ${formatCurrency(liveEstimate.outputVat, currency)} minus Input VAT ${formatCurrency(liveEstimate.inputVat, currency)}`,
                    })
                  }
                  className="w-full rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] dark:text-[#090909] hover:opacity-90 transition-opacity"
                >
                  Create VAT Tax Record
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 flex flex-col justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                    Turnover Tax ({liveEstimate.tRate}%)
                  </p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.estTurnoverTax, currency)}
                  </p>
                  <div className="mt-3 space-y-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                    <div className="flex justify-between">
                      <span>Gross Sales ({formatPeriodLabel(estPeriod)})</span>
                      <span className="font-mono">{formatCurrency(liveEstimate.monthSales, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Filing Frequency</span>
                      <span className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                        {taxSettings.filingFrequency}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal({
                      taxType: 'Turnover Tax',
                      title: `Turnover Tax — ${formatPeriodLabel(estPeriod)}`,
                      period: estPeriod,
                      taxableBase: liveEstimate.monthSales,
                      ratePct: liveEstimate.tRate,
                      amount: liveEstimate.estTurnoverTax,
                      notes: `Non-VAT regime: ${liveEstimate.tRate}% of sales for ${formatPeriodLabel(estPeriod)} (${taxSettings.filingFrequency})`,
                    })
                  }
                  className="w-full rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] dark:text-[#090909] hover:opacity-90 transition-opacity"
                >
                  Create Turnover Tax Record
                </button>
              </div>
            )}

            {/* Income Tax Card */}
            <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                  Income / Corporate Tax ({liveEstimate.incRate}%)
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                  {formatCurrency(liveEstimate.estIncomeTax, currency)}
                </p>
                <div className="mt-3 space-y-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                  <div className="flex justify-between">
                    <span>Net Profit Before Tax</span>
                    <span className="font-mono">
                      {formatCurrency(liveEstimate.netProfitBeforeTax, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>COGS + Operating Expenses</span>
                    <span className="font-mono">
                      {formatCurrency(liveEstimate.monthCogs + liveEstimate.monthExpenses, currency)}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    taxType: 'Income Tax',
                    title: `Income Tax Provision — ${formatPeriodLabel(estPeriod)}`,
                    period: estPeriod,
                    taxableBase: Math.max(0, liveEstimate.netProfitBeforeTax),
                    ratePct: liveEstimate.incRate,
                    amount: liveEstimate.estIncomeTax,
                    notes: `Based on live Net Profit Before Tax for ${formatPeriodLabel(estPeriod)}`,
                  })
                }
                className="w-full rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] dark:text-[#090909] hover:opacity-90 transition-opacity"
              >
                Create Income Tax Record
              </button>
            </div>

            {/* PAYE Card */}
            <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                  PAYE Payroll Tax ({liveEstimate.pyRate}%)
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                  {formatCurrency(liveEstimate.estPaye, currency)}
                </p>
                <p className="mt-3 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                  Calculated on{' '}
                  <span className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthPayroll, currency)}
                  </span>{' '}
                  paid/partial payroll for {formatPeriodLabel(estPeriod)}.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    taxType: 'PAYE',
                    title: `PAYE Return — ${formatPeriodLabel(estPeriod)}`,
                    period: estPeriod,
                    taxableBase: liveEstimate.monthPayroll,
                    ratePct: liveEstimate.pyRate,
                    amount: liveEstimate.estPaye,
                    notes: `Payroll PAYE estimate from ${formatPeriodLabel(estPeriod)} salary payments`,
                  })
                }
                className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
              >
                Create PAYE Record
              </button>
            </div>

            {/* RSSB Card */}
            <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                  RSSB Contribution ({liveEstimate.rsRate}%)
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                  {formatCurrency(liveEstimate.estRssb, currency)}
                </p>
                <p className="mt-3 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                  Social security contribution estimate on{' '}
                  <span className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthPayroll, currency)}
                  </span>{' '}
                  payroll.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    taxType: 'RSSB',
                    title: `RSSB Contribution — ${formatPeriodLabel(estPeriod)}`,
                    period: estPeriod,
                    taxableBase: liveEstimate.monthPayroll,
                    ratePct: liveEstimate.rsRate,
                    amount: liveEstimate.estRssb,
                    notes: `Based on live payroll for ${formatPeriodLabel(estPeriod)}`,
                  })
                }
                className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
              >
                Create RSSB Record
              </button>
            </div>

            {/* Withholding Tax Card */}
            <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                  Withholding Tax ({liveEstimate.whRate}%)
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                  {formatCurrency(liveEstimate.estWithholding, currency)}
                </p>
                <p className="mt-3 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                  Indicative ceiling on{' '}
                  <span className="font-mono text-[#090909] dark:text-[#FFFFFF]">
                    {formatCurrency(liveEstimate.monthExpenses, currency)}
                  </span>{' '}
                  operating expenses. Adjust base before filing.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  openCreateModal({
                    taxType: 'Withholding Tax',
                    title: `Withholding Tax — ${formatPeriodLabel(estPeriod)}`,
                    period: estPeriod,
                    taxableBase: liveEstimate.monthExpenses,
                    ratePct: liveEstimate.whRate,
                    amount: liveEstimate.estWithholding,
                    notes: `Verify applicable vendor payments before filing`,
                  })
                }
                className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37] transition-colors"
              >
                Create Withholding Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT TAX RECORD MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#090909]/10 dark:border-[#FFFFFF]/10">
              <div>
                <h2 className="font-display text-xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                  {editingRecord ? 'Edit Tax Record' : 'Add Tax Record'}
                </h2>
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                  Changes sync immediately across all connected devices.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Tax Type
                  </span>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as TaxType)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {TAX_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Period (YYYY-MM or label)
                  </span>
                  <input
                    type="text"
                    required
                    value={formPeriod}
                    onChange={(e) => setFormPeriod(e.target.value)}
                    placeholder="2026-12"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                  Title / Description
                </span>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Monthly VAT Declaration"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Taxable Base ({currency})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formBase}
                    onChange={(e) => handleBaseOrRateChange(e.target.value, formRate)}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Rate (%)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={formRate}
                    onChange={(e) => handleBaseOrRateChange(formBase, e.target.value)}
                    placeholder="18"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                      Tax Due ({currency})
                    </span>
                    <button
                      type="button"
                      onClick={handleRecalculateAmount}
                      className="text-[10px] font-semibold text-[#D4AF37] hover:underline"
                    >
                      Auto-calc
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={formAmount}
                    onChange={(e) => {
                      setFormAmountManual(true);
                      setFormAmount(e.target.value);
                    }}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Due Date
                  </span>
                  <input
                    type="date"
                    required
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Status
                  </span>
                  <select
                    value={formStatus}
                    onChange={(e) => {
                      const next = e.target.value as TaxStatus;
                      setFormStatus(next);
                      if (next === 'paid' && (Number(formPaid) || 0) === 0 && Number(formAmount) > 0) {
                        setFormPaid(formAmount);
                      }
                    }}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm capitalize text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {TAX_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Amount Paid ({currency})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formPaid}
                    onChange={(e) => setFormPaid(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Payment Method
                  </span>
                  <select
                    value={formMethod}
                    onChange={(e) => setFormMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Reference (RRA / EBM / Receipt)
                  </span>
                  <input
                    type="text"
                    value={formReference}
                    onChange={(e) => setFormReference(e.target.value)}
                    placeholder="Optional acknowledgement number"
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                  Notes
                </span>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional filing details, exemptions, or remarks"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </label>

              {!editingRecord && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#090909]/75 dark:text-[#FFFFFF]/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formRecordExpense}
                    onChange={(e) => setFormRecordExpense(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#D4AF37]"
                  />
                  <span>Also record as operating expense when marked paid</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-sm font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 hover:border-[#D4AF37]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#FFFFFF] dark:text-[#090909] hover:opacity-90"
                >
                  {editingRecord ? 'Save Changes' : 'Save Tax Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MARK PAID MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#090909]/10 dark:border-[#FFFFFF]/10">
              <div>
                <h2 className="font-display text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                  Mark Tax as Paid
                </h2>
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">
                  {payTarget.taxType} · {payTarget.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg p-1.5 text-[#090909]/55 dark:text-[#FFFFFF]/55 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPay} className="mt-4 space-y-3.5">
              {payError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {payError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Paid Date
                  </span>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                    Amount ({currency})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                  Payment Method
                </span>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                  RRA / Payment Reference
                </span>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder="Receipt or acknowledgement number"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75">
                  Notes
                </span>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional payment note"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#090909] px-3 py-2 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </label>

              {!payTarget.expenseId && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#090909]/75 dark:text-[#FFFFFF]/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={payRecordExpense}
                    onChange={(e) => setPayRecordExpense(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#D4AF37]"
                  />
                  <span>Also record as operating expense</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-4 py-2 text-sm font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 hover:border-[#D4AF37]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#FFFFFF] dark:text-[#090909] hover:opacity-90"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAX CONFIGURATION (RRA) MODAL */}
      {taxSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-2xl border border-[#D4AF37]/25 bg-[#FFFFFF] dark:bg-[#0D0D0D] p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#090909]/10 dark:border-[#FFFFFF]/10">
              <h2 className="font-display text-lg font-bold text-[#090909] dark:text-[#FFFFFF]">
                Tax Configuration (RRA)
              </h2>
              <button
                type="button"
                onClick={() => setTaxSettingsOpen(false)}
                aria-label="Close tax settings"
                className="rounded-lg p-1.5 text-[#090909]/55 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTaxSettings} className="mt-5 space-y-4">
              {cfgError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {cfgError}
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#090909]/80 dark:text-[#FFFFFF]/85">
                  TIN Number (RRA)
                </span>
                <input
                  type="text"
                  value={cfgTin}
                  onChange={(e) => setCfgTin(e.target.value)}
                  placeholder="1000000000"
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#141414] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/35 dark:placeholder:text-[#FFFFFF]/30 focus:border-[#D4AF37] focus:outline-none"
                />
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#090909]/[0.02] dark:bg-[#141414] p-3.5 cursor-pointer hover:border-[#D4AF37]/50 transition-colors">
                <input
                  type="checkbox"
                  checked={cfgVatRegistered}
                  onChange={(e) => setCfgVatRegistered(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#D4AF37]"
                />
                <div className="space-y-0.5">
                  <span className="block text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                    VAT Registered
                  </span>
                  <span className="block text-xs leading-relaxed text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    When enabled, estimates use Output VAT minus Input VAT. When disabled, Turnover
                    Tax applies.
                  </span>
                </div>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#090909]/80 dark:text-[#FFFFFF]/85">
                    VAT Rate (%)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    required
                    value={cfgVatRate}
                    onChange={(e) => setCfgVatRate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#141414] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#090909]/80 dark:text-[#FFFFFF]/85">
                    Turnover Tax Rate (%)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    required
                    value={cfgTurnoverRate}
                    onChange={(e) => setCfgTurnoverRate(e.target.value)}
                    className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#141414] px-3.5 py-2.5 font-mono text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#090909]/80 dark:text-[#FFFFFF]/85">
                  Filing Frequency
                </span>
                <select
                  value={cfgFrequency}
                  onChange={(e) => setCfgFrequency(e.target.value as TaxFilingFrequency)}
                  className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#141414] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                >
                  {FILING_FREQUENCIES.map((freq) => (
                    <option key={freq} value={freq}>
                      {freq}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setTaxSettingsOpen(false)}
                  className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-transparent dark:bg-[#1A1A1A] px-4 py-2.5 text-sm font-semibold text-[#090909]/80 dark:text-[#FFFFFF]/85 hover:border-[#D4AF37] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#090909] hover:brightness-105 transition-all"
                >
                  Save Tax Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Tax Record"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}" (${deleteTarget.taxType} · ${deleteTarget.period})?${
                deleteTarget.expenseId
                  ? ' Its linked operating expense entry will also be removed.'
                  : ''
              }`
            : ''
        }
        confirmLabel="Delete Record"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteTaxRecord(deleteTarget.id, Boolean(deleteTarget.expenseId));
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
