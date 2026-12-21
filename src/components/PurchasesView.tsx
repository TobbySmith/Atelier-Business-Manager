import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { PaymentMethod, Purchase } from '../types/business';
import {
  calculateWeightedAverageCost,
  formatCurrency,
  formatDate,
  PAYMENT_METHODS,
  toLocalDateTimeInputValue,
} from '../utils/calculations';
import { exportPurchasesCsv } from '../utils/csvExport';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

export const PurchasesView: React.FC = () => {
  const {
    data,
    recordPurchase,
    updatePurchase,
    deletePurchase,
    recordSale,
    setActiveSection,
    showToast,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Purchase | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [purchaseMode, setPurchaseMode] = useState<'inventory' | 'custom'>('inventory');
  const [productId, setProductId] = useState('');
  const [customProductName, setCustomProductName] = useState('');
  const [addToInventory, setAddToInventory] = useState(false);
  const [customCategory, setCustomCategory] = useState('General');
  const [customSellingPrice, setCustomSellingPrice] = useState('');
  const [date, setDate] = useState(() => toLocalDateTimeInputValue());
  const [supplier, setSupplier] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');

  // Quick Sell state for custom purchases
  const [sellTarget, setSellTarget] = useState<Purchase | null>(null);
  const [sellQty, setSellQty] = useState('1');
  const [sellPrice, setSellPrice] = useState('');
  const [sellMethod, setSellMethod] = useState<PaymentMethod>('Cash');
  const [sellCustomer, setSellCustomer] = useState('');
  const [sellNotes, setSellNotes] = useState('');
  const [sellError, setSellError] = useState<string | null>(null);

  const soldByCustomPurchase = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data.sales) {
      if (s.productId.startsWith('CPUR:')) {
        const pid = s.productId.slice(5);
        map.set(pid, (map.get(pid) || 0) + s.quantity);
      }
    }
    return map;
  }, [data.sales]);

  const openQuickSell = (purchase: Purchase) => {
    setSellTarget(purchase);
    setSellQty('1');
    setSellPrice(String(Math.round(purchase.unitPrice)));
    setSellMethod('Cash');
    setSellCustomer('');
    setSellNotes('');
    setSellError(null);
  };

  const handleQuickSellSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellTarget) return;
    setSellError(null);
    const qNum = Number(sellQty) || 0;
    const pNum = Number(sellPrice) || 0;
    if (qNum <= 0) {
      setSellError('Quantity sold must be greater than zero.');
      return;
    }
    if (pNum < 0) {
      setSellError('Selling price cannot be negative.');
      return;
    }
    const res = recordSale({
      dateTime: new Date().toISOString(),
      productId: `CPUR:${sellTarget.id}`,
      quantity: qNum,
      sellingPrice: pNum,
      paymentMethod: sellMethod,
      customerName: sellCustomer,
      notes: sellNotes,
    });
    if (!res.ok) {
      setSellError(res.error || 'Could not record sale.');
      return;
    }
    setSellTarget(null);
  };

  const sortedProducts = useMemo(
    () => [...data.products].sort((a, b) => a.name.localeCompare(b.name)),
    [data.products]
  );

  const selectedProduct = useMemo(
    () => data.products.find((p) => p.id === productId) || null,
    [data.products, productId]
  );

  const openCreateModal = (initialMode?: 'inventory' | 'custom') => {
    setEditingPurchase(null);
    setFormError(null);
    const first = sortedProducts[0];
    const mode = initialMode || (first ? 'inventory' : 'custom');
    setPurchaseMode(mode);
    setProductId(first?.id || '');
    setCustomProductName('');
    setAddToInventory(false);
    setCustomCategory('General');
    setCustomSellingPrice('');
    setDate(toLocalDateTimeInputValue());
    setSupplier(mode === 'inventory' ? first?.supplier || '' : '');
    setQuantity('1');
    setUnitPrice(mode === 'inventory' && first ? String(Math.round(first.purchasePrice)) : '');
    setPaymentMethod('Cash');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (purchase: Purchase) => {
    setEditingPurchase(purchase);
    setFormError(null);
    const isCustom =
      purchase.productId === 'CUSTOM' || !data.products.some((p) => p.id === purchase.productId);
    setPurchaseMode(isCustom ? 'custom' : 'inventory');
    setProductId(purchase.productId);
    setCustomProductName(purchase.productName);
    setAddToInventory(false);
    setCustomCategory('General');
    setCustomSellingPrice('');
    setDate(toLocalDateTimeInputValue(new Date(purchase.date)));
    setSupplier(purchase.supplier);
    setQuantity(String(purchase.quantity));
    setUnitPrice(String(purchase.unitPrice));
    setPaymentMethod(purchase.paymentMethod);
    setNotes(purchase.notes || '');
    setModalOpen(true);
  };

  const handleProductChange = (newId: string) => {
    setProductId(newId);
    const p = data.products.find((item) => item.id === newId);
    if (p) {
      setSupplier(p.supplier || '');
      setUnitPrice(String(Math.round(p.purchasePrice)));
    }
    setFormError(null);
  };

  const qtyNum = Math.max(0, Number(quantity) || 0);
  const priceNum = Math.max(0, Number(unitPrice) || 0);
  const previewTotal = qtyNum * priceNum;
  const previewNewWac = selectedProduct
    ? calculateWeightedAverageCost(
        editingPurchase ? Math.max(0, selectedProduct.quantity - editingPurchase.quantity) : selectedProduct.quantity,
        selectedProduct.purchasePrice,
        qtyNum,
        priceNum
      )
    : priceNum;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingPurchase) {
      if (purchaseMode === 'inventory' && !productId) {
        setFormError('Please select a product, or switch to Custom Purchase.');
        return;
      }
      if (purchaseMode === 'custom' && !customProductName.trim()) {
        setFormError('Please enter a custom purchase item name or description.');
        return;
      }
    } else if (purchaseMode === 'custom' && !customProductName.trim()) {
      setFormError('Purchase item name cannot be empty.');
      return;
    }

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setFormError('Quantity purchased must be greater than zero.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setFormError('Unit purchase price cannot be negative.');
      return;
    }

    const now = new Date();
    const isoDate =
      !editingPurchase && date === toLocalDateTimeInputValue(now)
        ? now.toISOString()
        : new Date(date).toISOString();
    if (editingPurchase) {
      const res = updatePurchase(editingPurchase.id, {
        date: isoDate,
        supplier,
        productName: purchaseMode === 'custom' ? customProductName.trim() : undefined,
        quantity: qtyNum,
        unitPrice: priceNum,
        paymentMethod,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not update purchase.');
        return;
      }
    } else if (purchaseMode === 'custom') {
      const sellNum =
        customSellingPrice.trim() !== '' && Number.isFinite(Number(customSellingPrice))
          ? Math.max(0, Number(customSellingPrice))
          : priceNum;
      const res = recordPurchase({
        date: isoDate,
        supplier,
        customProductName: customProductName.trim(),
        addToInventory,
        category: customCategory.trim() || 'General',
        sellingPrice: sellNum,
        quantity: qtyNum,
        unitPrice: priceNum,
        paymentMethod,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not record custom purchase.');
        return;
      }
    } else {
      const res = recordPurchase({
        date: isoDate,
        supplier,
        productId,
        quantity: qtyNum,
        unitPrice: priceNum,
        paymentMethod,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not record purchase.');
        return;
      }
    }

    setModalOpen(false);
  };

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.purchases.filter((p) => {
      if (!q) return true;
      const isCustom = p.productId === 'CUSTOM';
      return (
        p.id.toLowerCase().includes(q) ||
        p.productName.toLowerCase().includes(q) ||
        p.supplier.toLowerCase().includes(q) ||
        (isCustom && 'custom'.includes(q)) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [data.purchases, search]);

  const totalPurchaseSpend = useMemo(
    () => filteredPurchases.reduce((sum, p) => sum + p.totalAmount, 0),
    [filteredPurchases]
  );

  const totalUnitsPurchased = useMemo(
    () => filteredPurchases.reduce((sum, p) => sum + p.quantity, 0),
    [filteredPurchases]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Purchases
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Record inventory restocks or custom one-off purchases. Inventory restocks automatically update stock quantities and weighted average unit cost.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportPurchasesCsv(filteredPurchases, dateFormat, currency)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Purchases CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('custom')}
            className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/70 bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#090909] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Custom Purchase
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(sortedProducts.length > 0 ? 'inventory' : 'custom')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Record Purchase
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Purchases (Filtered)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {formatCurrency(totalPurchaseSpend, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Units Purchased</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {totalUnitsPurchased}
          </p>
        </div>
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Purchase Orders</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {filteredPurchases.length}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/45 dark:text-[#FFFFFF]/45" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by Purchase ID, product, or supplier..."
          className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] py-2.5 pl-10 pr-4 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
        />
      </div>

      {/* Table / Empty State */}
      {data.purchases.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="No Purchases Recorded"
          description="Record an inventory restock or any custom purchase (materials, supplies, equipment, or one-off items)."
          actionLabel="Record First Purchase"
          onAction={() => openCreateModal(sortedProducts.length > 0 ? 'inventory' : 'custom')}
        />
      ) : filteredPurchases.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Matching Purchases"
          description="Try a different search keyword."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] text-xs font-medium text-[#FFFFFF]">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Purchase ID</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Date</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Supplier</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Product</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Qty</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Unit Cost</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Total Amount</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Payment</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                {filteredPurchases.map((p) => {
                  const isCustom = p.productId === 'CUSTOM';
                  const soldQty = isCustom ? soldByCustomPurchase.get(p.id) || 0 : 0;
                  const leftQty = isCustom ? Math.max(0, p.quantity - soldQty) : 0;
                  return (
                  <tr key={p.id} className="transition-colors hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {p.id}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {formatDate(p.date, dateFormat, true)}
                    </td>
                    <td className="px-4 py-3 text-sm text-[#090909] dark:text-[#FFFFFF]">{p.supplier}</td>
                    <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{p.productName}</span>
                        {isCustom && (
                          <span className="inline-flex items-center rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#B48A1E] dark:text-[#D4AF37]">
                            Custom
                          </span>
                        )}
                      </div>
                      {isCustom && (
                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#090909]/60 dark:text-[#FFFFFF]/60">
                          {leftQty === 0 ? (
                            <span className="text-[#16A34A] font-semibold">Sold out ({soldQty}/{p.quantity})</span>
                          ) : (
                            <span>Sold: {soldQty} · Left: {leftQty}</span>
                          )}
                        </div>
                      )}
                      {p.notes && (
                        <div className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50 truncate max-w-[180px]">
                          {p.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909] dark:text-[#D4AF37]">
                      {isCustom ? p.quantity : `+${p.quantity}`}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {formatCurrency(p.unitPrice, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                      {formatCurrency(p.totalAmount, currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {p.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {isCustom && leftQty > 0 && (
                          <button
                            type="button"
                            onClick={() => openQuickSell(p)}
                            className="rounded-lg bg-[#D4AF37]/15 px-2.5 py-1 text-[11px] font-semibold text-[#B48A1E] dark:text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#090909]"
                            aria-label={`Sell ${p.productName}`}
                          >
                            Sell
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#D4AF37] hover:text-[#D4AF37] dark:hover:text-[#090909]"
                          aria-label={`Edit purchase ${p.id}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                          aria-label={`Delete purchase ${p.id}`}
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

      {/* Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
              <h2 className="font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingPurchase
                  ? `Edit Purchase ${editingPurchase.id}`
                  : purchaseMode === 'custom'
                    ? 'Record Custom Purchase'
                    : 'Record Inventory Purchase'}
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

            {!editingPurchase && (
              <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/5 dark:bg-[#181818] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPurchaseMode('inventory');
                    setFormError(null);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    purchaseMode === 'inventory'
                      ? 'bg-[#090909] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#090909]'
                      : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  Inventory Restock
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPurchaseMode('custom');
                    setFormError(null);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    purchaseMode === 'custom'
                      ? 'bg-[#090909] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#090909]'
                      : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  Custom Purchase
                </button>
              </div>
            )}

            {purchaseMode === 'inventory' && sortedProducts.length === 0 && !editingPurchase ? (
              <div className="py-8 text-center">
                <p className="text-sm text-[#090909]/70 dark:text-[#FFFFFF]/70">
                  No products exist in Inventory yet. Switch to Custom Purchase to record any item right away, or create a product in Inventory first.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPurchaseMode('custom')}
                    className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090909]"
                  >
                    Use Custom Purchase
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
                      {purchaseMode === 'custom' ? 'Item / Purchase Description *' : 'Product *'}
                    </label>
                    {purchaseMode === 'custom' ? (
                      <input
                        type="text"
                        value={customProductName}
                        onChange={(e) => setCustomProductName(e.target.value)}
                        placeholder="e.g., Packaging boxes, raw fabric, printer ink, display stand"
                        required
                        className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
                      />
                    ) : editingPurchase ? (
                      <input
                        type="text"
                        disabled
                        value={editingPurchase.productName}
                        className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#090909]/5 dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF]"
                      />
                    ) : (
                      <select
                        value={productId}
                        onChange={(e) => handleProductChange(e.target.value)}
                        required
                        className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value="">Select a product...</option>
                        {sortedProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — Current Stock: {p.quantity}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {!editingPurchase && purchaseMode === 'custom' && (
                    <div className="sm:col-span-2 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.02] dark:bg-[#181818] p-3.5 space-y-3">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={addToInventory}
                          onChange={(e) => setAddToInventory(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-[#090909]/30 accent-[#D4AF37]"
                        />
                        <div>
                          <span className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF]">
                            Also add this item to Inventory
                          </span>
                          <span className="block text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            Leave unchecked for custom one-off purchases, supplies, or materials not tracked in stock.
                          </span>
                        </div>
                      </label>

                      {addToInventory && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                              Category
                            </label>
                            <input
                              type="text"
                              value={customCategory}
                              onChange={(e) => setCustomCategory(e.target.value)}
                              placeholder="General"
                              className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1">
                              Selling Price ({currency})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={customSellingPrice}
                              onChange={(e) => setCustomSellingPrice(e.target.value)}
                              placeholder={unitPrice || 'Same as unit cost'}
                              className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Date *
                    </label>
                    <input
                      type="datetime-local"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Supplier *
                    </label>
                    <input
                      type="text"
                      value={supplier}
                      onChange={(e) => setSupplier(e.target.value)}
                      placeholder="Supplier name"
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Quantity Purchased *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                      Unit Purchase Price ({currency}) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={unitPrice}
                      onChange={(e) => setUnitPrice(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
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
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Batch or invoice reference"
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Live Valuation Preview */}
                <div className="rounded-xl border border-[#D4AF37]/40 bg-[#090909] dark:bg-[#181818] p-4 text-[#FFFFFF]">
                  <div className="grid grid-cols-2 gap-4 text-center">
                    <div>
                      <p className="text-[11px] text-[#FFFFFF]/65">
                        {purchaseMode === 'custom' ? 'Total Purchase Amount' : 'Total Purchase Asset'}
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#D4AF37]">
                        {formatCurrency(previewTotal, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#FFFFFF]/65">
                        {purchaseMode === 'custom'
                          ? addToInventory && !editingPurchase
                            ? 'New Inventory Stock'
                            : 'Inventory Impact'
                          : 'New Weighted Avg Unit Cost'}
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#FFFFFF]">
                        {purchaseMode === 'custom'
                          ? addToInventory && !editingPurchase
                            ? `+${qtyNum} units`
                            : 'Not tracked in stock'
                          : formatCurrency(previewNewWac, currency)}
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
                    {editingPurchase ? 'Save Changes' : 'Confirm Purchase'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Quick Sell Custom Purchase Modal */}
      {sellTarget && (() => {
        const alreadySold = soldByCustomPurchase.get(sellTarget.id) || 0;
        const maxSellable = Math.max(0, sellTarget.quantity - alreadySold);
        const sq = Math.max(0, Number(sellQty) || 0);
        const sp = Math.max(0, Number(sellPrice) || 0);
        const sTotal = sq * sp;
        const sCogs = sq * sellTarget.unitPrice;
        const sProfit = sTotal - sCogs;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
          >
            <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                    Sell Custom Purchase
                  </h2>
                  <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    {sellTarget.productName} · {maxSellable} of {sellTarget.quantity} left
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSellTarget(null)}
                  className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10"
                  aria-label="Close modal"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleQuickSellSubmit} className="mt-4 space-y-3.5">
                {sellError && (
                  <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-3.5 py-2.5 text-xs font-medium text-[#D4AF37]">
                    {sellError}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Quantity Sold *</label>
                    <input
                      type="number"
                      min="1"
                      max={maxSellable}
                      step="1"
                      value={sellQty}
                      onChange={(e) => setSellQty(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Selling Price ({currency}) *</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={sellPrice}
                      onChange={(e) => setSellPrice(e.target.value)}
                      required
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm font-mono tabular-nums focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Payment Method</label>
                  <select
                    value={sellMethod}
                    onChange={(e) => setSellMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm focus:border-[#D4AF37] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Customer (Optional)</label>
                    <input
                      type="text"
                      value={sellCustomer}
                      onChange={(e) => setSellCustomer(e.target.value)}
                      placeholder="Walk-in"
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Notes (Optional)</label>
                    <input
                      type="text"
                      value={sellNotes}
                      onChange={(e) => setSellNotes(e.target.value)}
                      placeholder="Receipt note"
                      className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3 py-2 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-[#D4AF37]/40 bg-[#090909] dark:bg-[#181818] p-3 text-[#FFFFFF]">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-[10px] text-[#FFFFFF]/65">Total Sale</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums">
                        {formatCurrency(sTotal, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#FFFFFF]/65">COGS</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#FFFFFF]/80">
                        {formatCurrency(sCogs, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#FFFFFF]/65">Profit</p>
                      <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#D4AF37]">
                        {formatCurrency(sProfit, currency)}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSellTarget(null)}
                    className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-4 py-2 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
                  >
                    Record Sale
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Purchase Record"
        message={
          deleteTarget
            ? deleteTarget.productId === 'CUSTOM' || !data.products.some((p) => p.id === deleteTarget.productId)
              ? `Delete custom purchase ${deleteTarget.id} (${deleteTarget.quantity} × ${deleteTarget.productName})? This will not change your inventory stock.`
              : `Delete purchase ${deleteTarget.id} (${deleteTarget.quantity} × ${deleteTarget.productName})? This will deduct ${deleteTarget.quantity} units from inventory.`
            : ''
        }
        onConfirm={() => {
          if (deleteTarget) {
            const res = deletePurchase(deleteTarget.id);
            if (!res.ok && res.error) {
              showToast(res.error, 'neutral');
            }
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
