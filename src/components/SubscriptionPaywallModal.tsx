import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  CreditCard,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type { BillingPaymentMethod } from '../types/platform';

function formatRwf(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} RWF`;
}

export const SubscriptionPaywallModal: React.FC = () => {
  const {
    subscription,
    billingModalOpen,
    setBillingModalOpen,
    activeSection,
    setActiveSection,
    submitSubscriptionPayment,
    refreshSubscription,
  } = useBusiness();

  const [monthsCovered, setMonthsCovered] = useState<number>(1);
  const [method, setMethod] = useState<BillingPaymentMethod>('MTN MoMo');
  const [payerPhone, setPayerPhone] = useState<string>('');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  if (!subscription) return null;

  const isExpiredBlocking = subscription.isExpired && activeSection !== 'admin';
  const isOpen = isExpiredBlocking || billingModalOpen;

  if (!isOpen) return null;

  const monthlyFee = subscription.company.monthlyFeeRwf || subscription.config.monthlyPriceRwf || 10_000;
  const totalDue = monthlyFee * monthsCovered;
  const momoNumber = subscription.config.momoPaymentNumber || '+250793415218';
  const systemName = subscription.config.systemName || 'Atelier Business Manager';
  const endDateStr = new Date(
    subscription.company.currentPeriodEndsAt || subscription.company.trialEndsAt
  ).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const handleCopyMomo = async () => {
    try {
      await navigator.clipboard.writeText(momoNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittedMsg(null);
    if (referenceCode.trim().length < 3) {
      setError('Enter the MoMo transaction reference ID from your payment SMS.');
      return;
    }
    setSubmitting(true);
    const res = await submitSubscriptionPayment({
      referenceCode: referenceCode.trim(),
      payerPhone: payerPhone.trim(),
      monthsCovered,
      method,
      notes: notes.trim() || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not submit payment proof.');
      return;
    }
    setReferenceCode('');
    setNotes('');
    setSubmittedMsg(
      'Payment confirmation sent! Once verified in the Admin Console, your subscription activates automatically in real time.'
    );
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/80 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
    >
      <div className="my-auto w-full max-w-xl rounded-2xl border border-[#D4AF37]/60 bg-[#FFFFFF] dark:bg-[#111111] text-[#090909] dark:text-[#FFFFFF] shadow-2xl overflow-hidden">
        {/* Top Accent Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] px-6 py-5 text-[#FFFFFF]">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#D4AF37]">
              {systemName} · {subscription.company.name}
            </p>
            <h2
              id="subscription-modal-title"
              className="mt-1 font-display text-2xl font-bold tracking-tight text-[#FFFFFF]"
            >
              {subscription.isExpired
                ? subscription.effectiveStatus === 'suspended'
                  ? 'Account Suspended'
                  : subscription.company.lastPaidAt
                  ? 'Monthly Subscription Ended'
                  : 'Your 30-Day Free Trial Has Ended'
                : subscription.effectiveStatus === 'trial'
                ? `30-Day Trial · ${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'Day' : 'Days'} Left`
                : `Active Plan · ${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'Day' : 'Days'} Remaining`}
            </h2>
            <p className="mt-1 text-xs text-[#FFFFFF]/70">
              {subscription.isExpired
                ? `Access expired on ${endDateStr}. Complete your payment via Mobile Money to continue using your workspace.`
                : `Current period ends on ${endDateStr}. You can renew anytime via Mobile Money.`}
            </p>
          </div>
          {!isExpiredBlocking && (
            <button
              type="button"
              onClick={() => setBillingModalOpen(false)}
              className="rounded-lg p-1.5 text-[#FFFFFF]/65 hover:bg-[#FFFFFF]/10 hover:text-[#FFFFFF]"
              aria-label="Close billing dialog"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* MoMo Payment Details Block */}
          <div className="rounded-xl border border-[#D4AF37]/40 bg-[#090909]/[0.02] dark:bg-[#181818] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#090909] text-[#D4AF37]">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-[#090909]/65 dark:text-[#FFFFFF]/65">
                  Send Payment via MTN MoMo
                </p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                  {momoNumber}
                </p>
                <p className="text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                  {subscription.config.momoAccountName} · {formatRwf(monthlyFee)} / month
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyMomo()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Number'}
            </button>
          </div>

          {/* Pending Payment Notice */}
          {subscription.pendingPayment && (
            <div className="flex items-start gap-3 rounded-xl border border-[#D97706]/40 bg-[#D97706]/10 px-4 py-3 text-xs">
              <Clock className="h-4 w-4 shrink-0 text-[#D97706] mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  Payment Awaiting Verification
                </p>
                <p className="text-[#090909]/75 dark:text-[#FFFFFF]/75 tabular-nums">
                  Ref: <span className="font-mono font-semibold">{subscription.pendingPayment.referenceCode}</span> ·{' '}
                  {formatRwf(subscription.pendingPayment.amountRwf)} ({subscription.pendingPayment.monthsCovered}{' '}
                  {subscription.pendingPayment.monthsCovered === 1 ? 'month' : 'months'}) · Submitted{' '}
                  {new Date(subscription.pendingPayment.submittedAt).toLocaleString()}
                </p>
              </div>
            </div>
          )}

          {/* Confirmation Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                  Subscription Duration
                </label>
                <select
                  value={monthsCovered}
                  onChange={(e) => setMonthsCovered(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value={1}>1 Month — {formatRwf(monthlyFee * 1)}</option>
                  <option value={3}>3 Months — {formatRwf(monthlyFee * 3)}</option>
                  <option value={6}>6 Months — {formatRwf(monthlyFee * 6)}</option>
                  <option value={12}>12 Months — {formatRwf(monthlyFee * 12)}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                  Payment Method
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as BillingPaymentMethod)}
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="MTN MoMo">MTN MoMo</option>
                  <option value="Airtel Money">Airtel Money</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                  Your MoMo Phone Number
                </label>
                <input
                  type="tel"
                  value={payerPhone}
                  onChange={(e) => setPayerPhone(e.target.value)}
                  placeholder="+25078..."
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                  Transaction Reference / ID
                </label>
                <input
                  type="text"
                  required
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  placeholder="e.g. MP261218.0945..."
                  className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Company name or sender name on MoMo"
                className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                {error}
              </div>
            )}

            {submittedMsg && (
              <div className="rounded-xl border border-[#16A34A]/40 bg-[#16A34A]/10 px-3.5 py-2.5 text-xs font-medium text-[#16A34A]">
                {submittedMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#090909] dark:bg-[#D4AF37] py-3 text-sm font-semibold text-[#D4AF37] dark:text-[#090909] border border-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#090909] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] disabled:opacity-50"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Submitting...'
                  : `Confirm Payment of ${formatRwf(totalDue)}`}
              </span>
            </button>
          </form>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#090909]/10 dark:border-[#FFFFFF]/12 pt-4">
            <button
              type="button"
              onClick={() => void refreshSubscription()}
              className="text-xs font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#D4AF37]"
            >
              Refresh Status
            </button>
            <button
              type="button"
              onClick={() => {
                setBillingModalOpen(false);
                setActiveSection('admin');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#090909] dark:text-[#D4AF37] hover:underline"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Open Admin Console</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
