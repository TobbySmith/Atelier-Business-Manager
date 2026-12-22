import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  CreditCard,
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
    selectSubscriptionPlan,
    cancelSubscription,
    submitSubscriptionPayment,
    refreshSubscription,
  } = useBusiness();

  const [monthsCovered, setMonthsCovered] = useState<1 | 6 | 12>(1);
  const [method, setMethod] = useState<BillingPaymentMethod>('MTN MoMo');
  const [payerPhone, setPayerPhone] = useState<string>('');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [cancelling, setCancelling] = useState<boolean>(false);

  useEffect(() => {
    if (!subscription) return;
    const planLower = (subscription.company.planName || '').toLowerCase();
    const yearly = Number(subscription.config.yearlyPriceRwf || 30_000);
    const sixMo = Number(subscription.config.sixMonthPriceRwf || 15_000);
    if (planLower.includes('year') || Number(subscription.company.monthlyFeeRwf) === yearly) {
      setMonthsCovered(12);
    } else if (planLower.includes('6 month') || Number(subscription.company.monthlyFeeRwf) === sixMo) {
      setMonthsCovered(6);
    } else if (planLower.includes('1 month') || planLower.includes('month')) {
      setMonthsCovered(1);
    }
  }, [
    subscription?.company.id,
    subscription?.company.planName,
    subscription?.company.monthlyFeeRwf,
    subscription?.config.sixMonthPriceRwf,
    subscription?.config.yearlyPriceRwf,
  ]);

  if (!subscription) {
    if (!billingModalOpen) return null;
    return (
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/80 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-sm rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#111111] p-6 text-center space-y-4 shadow-2xl">
          <p className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
            Loading Subscription Details...
          </p>
          <p className="text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Make sure you are online to manage or cancel your subscription in real time.
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void refreshSubscription()}
              className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setBillingModalOpen(false)}
              className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-4 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isExpiredBlocking = subscription.isExpired;
  const isOpen = isExpiredBlocking || billingModalOpen;

  if (!isOpen) return null;

  const monthlyPrice = Number(subscription.config.monthlyPriceRwf || 2_500);
  const sixMonthPrice = Number(subscription.config.sixMonthPriceRwf || 15_000);
  const yearlyPrice = Number(subscription.config.yearlyPriceRwf || 30_000);
  const totalDue =
    monthsCovered === 12 ? yearlyPrice : monthsCovered === 6 ? sixMonthPrice : monthlyPrice;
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
    setSubmitting(true);
    const res = await submitSubscriptionPayment({
      referenceCode: referenceCode.trim() || undefined,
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
              {subscription.effectiveStatus === 'cancelled'
                ? 'Subscription Cancelled'
                : subscription.isExpired
                ? subscription.effectiveStatus === 'suspended'
                  ? 'Account Suspended'
                  : subscription.company.lastPaidAt
                  ? 'Subscription Ended'
                  : 'Your 30-Day Free Trial Has Ended'
                : subscription.effectiveStatus === 'trial'
                ? `30-Day Trial · ${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'Day' : 'Days'} Left`
                : `Active Plan · ${subscription.daysRemaining} ${subscription.daysRemaining === 1 ? 'Day' : 'Days'} Remaining`}
            </h2>
            <p className="mt-1 text-xs text-[#FFFFFF]/70">
              {subscription.effectiveStatus === 'cancelled'
                ? 'Your subscription is cancelled and synced with the Admin Console. Choose a plan below to re-subscribe anytime.'
                : subscription.isExpired
                ? `Access expired on ${endDateStr}. Complete your payment via Mobile Money to continue using your workspace.`
                : `Current period ends on ${endDateStr}. You can renew or cancel anytime.`}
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
                  {subscription.config.momoAccountName} · {formatRwf(monthlyPrice)} / 1m · {formatRwf(sixMonthPrice)} / 6m · {formatRwf(yearlyPrice)} / yr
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
            <div className="space-y-2">
              <p className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                Choose Subscription Plan
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setMonthsCovered(1);
                    void selectSubscriptionPlan(1);
                  }}
                  className={`rounded-xl border-2 p-3 text-left transition-all ${
                    monthsCovered === 1
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                      : 'border-[#090909]/12 dark:border-[#FFFFFF]/12 hover:border-[#D4AF37]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                      1 Month
                    </span>
                    <span className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${monthsCovered === 1 ? 'border-[#D4AF37] bg-[#D4AF37]' : 'border-[#090909]/30 dark:border-[#FFFFFF]/30'}`}>
                      {monthsCovered === 1 && <Check className="h-2.5 w-2.5 text-[#090909]" />}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-base font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatRwf(monthlyPrice)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    1 month access
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMonthsCovered(6);
                    void selectSubscriptionPlan(6);
                  }}
                  className={`rounded-xl border-2 p-3 text-left transition-all ${
                    monthsCovered === 6
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                      : 'border-[#090909]/12 dark:border-[#FFFFFF]/12 hover:border-[#D4AF37]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                      6 Months
                    </span>
                    <span className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${monthsCovered === 6 ? 'border-[#D4AF37] bg-[#D4AF37]' : 'border-[#090909]/30 dark:border-[#FFFFFF]/30'}`}>
                      {monthsCovered === 6 && <Check className="h-2.5 w-2.5 text-[#090909]" />}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-base font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatRwf(sixMonthPrice)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    6 months access
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMonthsCovered(12);
                    void selectSubscriptionPlan(12);
                  }}
                  className={`rounded-xl border-2 p-3 text-left transition-all ${
                    monthsCovered === 12
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                      : 'border-[#090909]/12 dark:border-[#FFFFFF]/12 hover:border-[#D4AF37]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                      1 Year
                    </span>
                    <span className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center ${monthsCovered === 12 ? 'border-[#D4AF37] bg-[#D4AF37]' : 'border-[#090909]/30 dark:border-[#FFFFFF]/30'}`}>
                      {monthsCovered === 12 && <Check className="h-2.5 w-2.5 text-[#090909]" />}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-base font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                    {formatRwf(yearlyPrice)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    12 months access
                  </p>
                </button>
              </div>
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
                  Transaction Reference / ID (Optional)
                </label>
                <input
                  type="text"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  placeholder="Optional — e.g. MP261218.0945..."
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

          {/* Cancel Subscription Panel */}
          {subscription.effectiveStatus !== 'cancelled' &&
            subscription.effectiveStatus !== 'suspended' && (
              <div className="rounded-xl border border-[#F97316]/35 bg-[#F97316]/[0.06] p-4 space-y-3">
                {!confirmCancel ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                        Need to pause or stop?
                      </p>
                      <p className="text-[11px] text-[#090909]/65 dark:text-[#FFFFFF]/65">
                        Cancel anytime. Your status updates in the Admin Console immediately and your data stays safe.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setCancelReason('');
                        setConfirmCancel(true);
                      }}
                      className="rounded-xl border border-[#F97316]/70 bg-[#F97316]/12 px-4 py-2 text-xs font-semibold text-[#F97316] hover:bg-[#F97316] hover:text-[#FFFFFF] transition-colors whitespace-nowrap"
                    >
                      Cancel Subscription
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-[#F97316]">
                      Confirm subscription cancellation for {subscription.company.name}
                    </p>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Optional reason (e.g. Pausing operations, switching plan)"
                      maxLength={200}
                      className="w-full rounded-xl border border-[#F97316]/40 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#F97316] focus:outline-none"
                    />
                    {error && (
                      <p className="text-xs font-medium text-[#DC2626]">{error}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => setConfirmCancel(false)}
                        className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/20 px-3.5 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF]"
                      >
                        Keep Plan
                      </button>
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={async () => {
                          setError(null);
                          setCancelling(true);
                          setBillingModalOpen(true);
                          const res = await cancelSubscription(cancelReason);
                          setCancelling(false);
                          if (!res.ok) {
                            setError(res.error || 'Could not cancel subscription.');
                            return;
                          }
                          setConfirmCancel(false);
                          setCancelReason('');
                        }}
                        className="rounded-xl bg-[#F97316] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:brightness-105 disabled:opacity-50"
                      >
                        {cancelling ? 'Cancelling...' : 'Yes, Cancel Subscription'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

          {subscription.effectiveStatus === 'cancelled' && (
            <div className="rounded-xl border border-[#F97316]/40 bg-[#F97316]/10 px-4 py-3 text-xs space-y-1">
              <p className="font-semibold text-[#F97316]">
                Cancelled on {new Date(subscription.company.updatedAt).toLocaleDateString()} — synced with Admin Console
              </p>
              {subscription.company.notes && (
                <p className="text-[11px] text-[#090909]/70 dark:text-[#FFFFFF]/70">
                  {subscription.company.notes}
                </p>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#090909]/10 dark:border-[#FFFFFF]/12 pt-4">
            <button
              type="button"
              onClick={() => void refreshSubscription()}
              className="text-xs font-medium text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#D4AF37]"
            >
              Refresh Status
            </button>
            <p className="text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
              Status syncs in real time with Admin Console
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
