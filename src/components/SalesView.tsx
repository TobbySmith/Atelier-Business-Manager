import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Search, Trash2, TrendingUp, X } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { PaymentMethod, Sale } from '../types/business';
import {
  formatCurrency,
  formatDate,
  PAYMENT_METHODS,
  toLocalDateTimeInputValue,
} from '../utils/calculations';
import { exportSalesCsv } from '../utils/csvExport';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

export const SalesView: React.FC = () => {
  const { data, recordSale, updateSale, deleteSale, setActiveSection } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Sale | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form State
  const [productId, setProductId] = useState('');
  const [dateTime, setDateTime] = useState(() => toLocalDateTimeInputValue());
  const [quantity, setQuantity] = useState('1');
  const [sellingPrice, setSellingPrice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');

  const availableProducts = useMemo(
    () => [...data.products].sort((a, b) => a.name.localeCompare(b.name)),
    [data.products]
  );

  const customPurchaseOptions = useMemo(() => {
    const soldMap = new Map<string, number>();
    for (const s of data.sales) {
      if (s.productId.startsWith('CPUR:')) {
        const pid = s.productId.slice(5);
        soldMap.set(pid, (soldMap.get(pid) || 0) + s.quantity);
      }
    }
    return data.purchases
      .filter((p) => p.productId === 'CUSTOM')
      .map((p) => {
        const sold = soldMap.get(p.id) || 0;
        const remaining = Math.max(0, p.quantity - sold);
        return {
          key: `CPUR:${p.id}`,
          purchase: p,
          sold,
          remaining,
        };
      })
      .sort((a, b) => new Date(b.purchase.date).getTime() - new Date(a.purchase.date).getTime());
  }, [data.purchases, data.sales]);

  const selectedProduct = useMemo(
    () => data.products.find((p) => p.id === productId) || null,
    [data.products, productId]
  );

  const selectedCustomPurchase = useMemo(
    () =>
      productId.startsWith('CPUR:')
        ? customPurchaseOptions.find((item) => item.key === productId) || null
        : null,
    [customPurchaseOptions, productId]
  );

  const openCreateModal = () => {
    setEditingSale(null);
    setFormError(null);
    const firstInStock = availableProducts.find((p) => p.quantity > 0);
    const firstCustom = customPurchaseOptions.find((c) => c.remaining > 0);
    if (firstInStock) {
      setProductId(firstInStock.id);
      setSellingPrice(firstInStock.sellingPrice > 0 ? String(firstInStock.sellingPrice) : '');
    } else if (firstCustom) {
      setProductId(firstCustom.key);
      setSellingPrice('');
    } else {
      const fallbackProd = availableProducts[0];
      setProductId(fallbackProd?.id || customPurchaseOptions[0]?.key || '');
      setSellingPrice(fallbackProd && fallbackProd.sellingPrice > 0 ? String(fallbackProd.sellingPrice) : '');
    }
    setDateTime(toLocalDateTimeInputValue());
    setQuantity('1');
    setPaymentMethod('Cash');
    setCustomerName('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (sale: Sale) => {
    setEditingSale(sale);
    setFormError(null);
    setProductId(sale.productId);
    setDateTime(toLocalDateTimeInputValue(new Date(sale.dateTime)));
    setQuantity(String(sale.quantity));
    setSellingPrice(String(sale.sellingPrice));
    setPaymentMethod(sale.paymentMethod);
    setCustomerName(sale.customerName || '');
    setNotes(sale.notes || '');
    setModalOpen(true);
  };

  const handleProductChange = (newId: string) => {
    setProductId(newId);
    if (newId.startsWith('CPUR:')) {
      setSellingPrice('');
    } else {
      const p = data.products.find((item) => item.id === newId);
      setSellingPrice(p && p.sellingPrice > 0 ? String(p.sellingPrice) : '');
    }
    setFormError(null);
  };

  const qtyNum = Math.max(0, Number(quantity) || 0);
  const priceNum = Math.max(0, Number(sellingPrice) || 0);
  const costUnit = editingSale
    ? editingSale.costPrice
    : selectedProduct
    ? selectedProduct.purchasePrice
    : selectedCustomPurchase
    ? selectedCustomPurchase.purchase.unitPrice
    : 0;
  const previewTotalSales = qtyNum * priceNum;
  const previewCogs = qtyNum * costUnit;
  const previewGrossProfit = previewTotalSales - previewCogs;

  const maxAllowedQty = editingSale
    ? selectedProduct
      ? selectedProduct.quantity + editingSale.quantity
      : selectedCustomPurchase
      ? selectedCustomPurchase.remaining + editingSale.quantity
      : editingSale.quantity
    : selectedProduct
    ? selectedProduct.quantity
    : selectedCustomPurchase
    ? selectedCustomPurchase.remaining
    : 0;

  const hasAnySellable = availableProducts.length > 0 || customPurchaseOptions.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingSale && !productId) {
      setFormError('Please select a product or custom purchase.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setFormError('Quantity sold must be greater than zero.');
      return;
    }
    if (sellingPrice.trim() === '' || !Number.isFinite(priceNum) || priceNum < 0) {
      setFormError('Please enter a valid non-negative selling price.');
      return;
    }
    if (selectedProduct && qtyNum > maxAllowedQty) {
      setFormError(
        `Insufficient stock for "${selectedProduct.name}". Available: ${maxAllowedQty}.`
      );
      return;
    }
    if (selectedCustomPurchase && qtyNum > maxAllowedQty) {
      setFormError(
        `Insufficient quantity for "${selectedCustomPurchase.purchase.productName}". Available: ${maxAllowedQty}.`
      );
      return;
    }

    const now = new Date();
    const isoDateTime =
      !editingSale && dateTime === toLocalDateTimeInputValue(now)
        ? now.toISOString()
        : new Date(dateTime).toISOString();
    if (editingSale) {
      const res = updateSale(editingSale.id, {
        dateTime: isoDateTime,
        quantity: qtyNum,
        sellingPrice: priceNum,
        paymentMethod,
        customerName,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not update sale.');
        return;
      }
    } else {
      const res = recordSale({
        dateTime: isoDateTime,
        productId,
        quantity: qtyNum,
        sellingPrice: priceNum,
        paymentMethod,
        customerName,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not record sale.');
        return;
      }
    }

    setModalOpen(false);
  };

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.sales.filter((s) => {
      if (paymentFilter !== 'ALL' && s.paymentMethod !== paymentFilter) return false;
      if (!q) return true;
      const isCustom = s.productId.startsWith('CPUR:');
      return (
        s.id.toLowerCase().includes(q) ||
        s.productName.toLowerCase().includes(q) ||
        (isCustom && 'custom'.includes(q)) ||
        (s.customerName || '').toLowerCase().includes(q) ||
        (s.notes || '').toLowerCase().includes(q)
      );
    });
  }, [data.sales, search, paymentFilter]);

  const totals = useMemo(() => {
    return filteredSales.reduce(
      (acc, s) => {
        acc.revenue += s.totalSales;
        acc.cogs += s.totalCogs;
        acc.profit += s.grossProfit;
        acc.units += s.quantity;
        return acc;
      },
      { revenue: 0, cogs: 0, profit: 0, units: 0 }
    );
  }, [filteredSales]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Sales Management
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Record customer sales with automatic stock deduction and COGS profit calculation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportSalesCsv(filteredSales, dateFormat, currency)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Sales CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Record Sale
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Sales (Filtered)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(totals.revenue, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Cost of Goods Sold</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(totals.cogs, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Gross Profit</p>
          <p
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              totals.profit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
            }`}
          >
            {formatCurrency(totals.profit, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Units Sold</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {totals.units}
          </p>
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
            placeholder="Search by ID, product, customer, or notes..."
            className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] py-2.5 pl-10 pr-4 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', ...PAYMENT_METHODS].map((pm) => (
            <button
              key={pm}
              type="button"
              onClick={() => setPaymentFilter(pm)}
              className={`rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                paymentFilter === pm
                  ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                  : 'border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:border-[#D4AF37]'
              }`}
            >
              {pm === 'ALL' ? 'All Payments' : pm}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Empty State */}
      {data.sales.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No Sales Recorded Yet"
          description={
            !hasAnySellable
              ? 'Add products to Inventory or record a Custom Purchase first, then record your sales here.'
              : 'Record your first sale to automatically track available quantities, COGS, and gross profit.'
          }
          actionLabel={!hasAnySellable ? 'Go to Purchases' : 'Record First Sale'}
          onAction={!hasAnySellable ? () => setActiveSection('purchases') : openCreateModal}
        />
      ) : filteredSales.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Matching Sales"
          description="Try clearing your search query or switching the payment method filter."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] text-xs font-medium text-[#FFFFFF]">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Transaction ID</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Date & Time</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Product</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Qty</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Unit Price</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Total Sales</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">COGS</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Gross Profit</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Payment</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Customer</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="transition-colors hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {s.id}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {formatDate(s.dateTime, dateFormat, true)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">
                      <div className="flex items-center gap-2">
                        <span>{s.productName}</span>
                        {s.productId.startsWith('CPUR:') && (
                          <span className="inline-flex items-center rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#B48A1E] dark:text-[#D4AF37]">
                            Custom
                          </span>
                        )}
                      </div>
                      {s.notes && (
                        <div className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50 truncate max-w-[180px]">
                          {s.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                      {s.quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {formatCurrency(s.sellingPrice, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                      {formatCurrency(s.totalSales, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909]/70 dark:text-[#FFFFFF]/70 whitespace-nowrap">
                      {formatCurrency(s.totalCogs, currency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        s.grossProfit > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                      }`}
                    >
                      {formatCurrency(s.grossProfit, currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {s.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {s.customerName || 'Walk-in'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#D4AF37] hover:text-[#D4AF37] dark:hover:text-[#090909]"
                          aria-label={`Edit sale ${s.id}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                          aria-label={`Delete sale ${s.id}`}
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

      {/* Create / Edit Sale Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
              <h2 className="font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingSale ? `Edit Sale ${editingSale.id}` : 'Record New Sale'}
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

            {!hasAnySellable && !editingSale ? (
              <div className="py-8 text-center">
                <p className="text-sm text-[#090909]/70 dark:text-[#FFFFFF]/70">
                  No inventory products or custom purchases exist yet. Add a product in Inventory or record a Custom Purchase before recording a sale.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setActiveSection('purchases');
                    }}
                    className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090909]"
                  >
                    Go to Purchases
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setActiveSection('inventory');
                    }}
                    className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-5 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]"
                  >
                    Go to Inventory
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {formError && (
                  <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-4 py-3 text-xs font-medium text-[#D4AF37]">
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Product / Custom Purchase *
                    </label>
                    {editingSale ? (
                      <input
                        type="text"
                        disabled
                        value={editingSale.productName}
                        className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#090909]/5 dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF]"
                      />
                    ) : (
                      <select
                        value={productId}
                        onChange={(e) => handleProductChange(e.target.value)}
                        required
                        className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value="">Select an item to sell...</option>
                        {availableProducts.length > 0 && (
                          <optgroup label="Inventory Products">
                            {availableProducts.map((p) => (
                              <option key={p.id} value={p.id} disabled={p.quantity <= 0}>
                                {p.name} — Stock: {p.quantity} (Cost: {formatCurrency(p.purchasePrice, currency)})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {customPurchaseOptions.length > 0 && (
                          <optgroup label="Custom Purchases">
                            {customPurchaseOptions.map((c) => (
                              <option key={c.key} value={c.key} disabled={c.remaining <= 0}>
                                [Custom] {c.purchase.productName} — Left: {c.remaining}/{c.purchase.quantity} (Cost: {formatCurrency(c.purchase.unitPrice, currency)})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    )}
                    {(selectedProduct || selectedCustomPurchase) && (
                      <p className="mt-1.5 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65 tabular-nums">
                        {selectedCustomPurchase ? 'Custom Purchase Remaining: ' : 'Available Stock: '}
                        <strong className="text-[#090909] dark:text-[#FFFFFF]">{maxAllowedQty}</strong> · Unit Cost:{' '}
                        <span className="font-mono">{formatCurrency(costUnit, currency)}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Date & Time *
                    </label>
                    <input
                      type="datetime-local"
                      value={dateTime}
                      onChange={(e) => setDateTime(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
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

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Quantity Sold *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      max={selectedProduct || selectedCustomPurchase ? maxAllowedQty : undefined}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Selling Price per Unit ({currency}) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={sellingPrice}
                      onChange={(e) => setSellingPrice(e.target.value)}
                      placeholder="Enter selling price"
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                    {(selectedProduct || selectedCustomPurchase || editingSale) && (
                      <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55 tabular-nums">
                        Purchase cost: <span className="font-mono">{formatCurrency(costUnit, currency)}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Customer Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Walk-in or client name"
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Invoice or receipt note"
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Live Calculation Preview */}
                <div className="rounded-xl border border-[#D4AF37]/40 bg-[#090909] dark:bg-[#181818] p-4 text-[#FFFFFF]">
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div>
                      <p className="text-[11px] text-[#FFFFFF]/65">Total Sales</p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#FFFFFF]">
                        {formatCurrency(previewTotalSales, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#FFFFFF]/65">Total COGS</p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#FFFFFF]/85">
                        {formatCurrency(previewCogs, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#FFFFFF]/65">Gross Profit</p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#D4AF37]">
                        {formatCurrency(previewGrossProfit, currency)}
                      </p>
                    </div>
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
                    {editingSale ? 'Save Changes' : 'Complete Sale'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Sale Record"
        message={
          deleteTarget
            ? deleteTarget.productId.startsWith('CPUR:')
              ? `Delete custom purchase sale ${deleteTarget.id} (${deleteTarget.quantity} × ${deleteTarget.productName})? This will restore ${deleteTarget.quantity} unit(s) back to the custom purchase.`
              : `Delete sale ${deleteTarget.id} (${deleteTarget.quantity} × ${deleteTarget.productName})? This will restore ${deleteTarget.quantity} units back into inventory.`
            : ''
        }
        onConfirm={() => {
          if (deleteTarget) {
            deleteSale(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
