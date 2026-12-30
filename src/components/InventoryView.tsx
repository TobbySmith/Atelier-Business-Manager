import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Edit2,
  History,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { Product } from '../types/business';
import {
  calculateTotalInventoryValue,
  formatCurrency,
  formatDate,
  getLowStockProducts,
  getMovementTypeLabel,
  toLocalDateInputValue,
} from '../utils/calculations';
import { exportInventoryCsv, exportStockMovementsCsv } from '../utils/csvExport';
import { ConfirmModal } from './ConfirmModal';
import { EmptyState } from './EmptyState';

export const InventoryView: React.FC = () => {
  const {
    data,
    addProduct,
    updateProduct,
    deleteProduct,
    deleteProductsBulk,
    clearProductSellingPrice,
    clearUnsoldSellingPrices,
    setActiveSection,
    showToast,
  } = useBusiness();
  const { currency, dateFormat } = data.settings;

  const [tab, setTab] = useState<'catalog' | 'movements'>('catalog');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteSelected, setConfirmDeleteSelected] = useState(false);
  const [confirmClearAllPrices, setConfirmClearAllPrices] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [supplier, setSupplier] = useState('');
  const [dateAdded, setDateAdded] = useState(() => toLocalDateInputValue());

  const categories = useMemo(() => {
    const set = new Set(data.products.map((p) => p.category).filter(Boolean));
    return ['ALL', ...Array.from(set).sort()];
  }, [data.products]);

  const lowStockItems = useMemo(() => getLowStockProducts(data.products), [data.products]);
  const totalInventoryValue = useMemo(
    () => calculateTotalInventoryValue(data.products),
    [data.products]
  );
  const totalUnits = useMemo(
    () => data.products.reduce((s, p) => s + p.quantity, 0),
    [data.products]
  );
  const soldProductIds = useMemo(
    () => new Set(data.sales.map((s) => s.productId)),
    [data.sales]
  );
  const unsoldPricedProducts = useMemo(
    () => data.products.filter((p) => p.sellingPrice > 0 && !soldProductIds.has(p.id)),
    [data.products, soldProductIds]
  );

  const openAddModal = () => {
    setEditingProduct(null);
    setFormError(null);
    setName('');
    setCategory('');
    setPurchasePrice('');
    setQuantity('0');
    setMinStockLevel('5');
    setSupplier('');
    setDateAdded(toLocalDateInputValue());
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormError(null);
    setName(product.name);
    setCategory(product.category);
    setPurchasePrice(String(Math.round(product.purchasePrice)));
    setQuantity(String(product.quantity));
    setMinStockLevel(String(product.minStockLevel));
    setSupplier(product.supplier);
    setDateAdded(toLocalDateInputValue(new Date(product.dateAdded)));
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const pp = Number(purchasePrice);
    const qty = Number(quantity);
    const min = Number(minStockLevel);

    if (!name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!Number.isFinite(pp) || pp < 0) {
      setFormError('Purchase price must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(min) || min < 0) {
      setFormError('Quantities cannot be negative.');
      return;
    }

    if (editingProduct) {
      const res = updateProduct(editingProduct.id, {
        name,
        category,
        purchasePrice: pp,
        quantity: qty,
        minStockLevel: min,
        supplier,
        dateAdded: new Date(`${dateAdded}T12:00:00`).toISOString(),
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not update product.');
        return;
      }
    } else {
      const res = addProduct({
        name,
        category,
        purchasePrice: pp,
        quantity: qty,
        minStockLevel: min,
        supplier,
        dateAdded: new Date(`${dateAdded}T12:00:00`).toISOString(),
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not add product.');
        return;
      }
    }
    setModalOpen(false);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (stockFilter === 'LOW' && p.quantity > p.minStockLevel) return false;
      if (stockFilter === 'OUT' && p.quantity > 0) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.supplier.toLowerCase().includes(q)
      );
    });
  }, [data.products, search, categoryFilter, stockFilter]);

  // Prune any selected IDs that were removed (locally or on another device in real time)
  useEffect(() => {
    const existingIds = new Set(data.products.map((p) => p.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (existingIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [data.products]);

  const allFilteredSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedIds.has(p.id));
  const someFilteredSelected =
    filteredProducts.some((p) => selectedIds.has(p.id)) && !allFilteredSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const toggleSelectProduct = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const p of filteredProducts) next.delete(p.id);
      } else {
        for (const p of filteredProducts) next.add(p.id);
      }
      return next;
    });
  };

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.stockMovements.filter((m) => {
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.productName.toLowerCase().includes(q) ||
        m.referenceId.toLowerCase().includes(q) ||
        (m.notes || '').toLowerCase().includes(q)
      );
    });
  }, [data.stockMovements, search]);

  const historyPurchases = useMemo(
    () =>
      historyProduct
        ? data.purchases.filter((p) => p.productId === historyProduct.id)
        : [],
    [data.purchases, historyProduct]
  );

  const historySales = useMemo(
    () =>
      historyProduct ? data.sales.filter((s) => s.productId === historyProduct.id) : [],
    [data.sales, historyProduct]
  );

  const historyMovements = useMemo(
    () =>
      historyProduct
        ? data.stockMovements.filter((m) => m.productId === historyProduct.id)
        : [],
    [data.stockMovements, historyProduct]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
            Inventory Management
          </h1>
          <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
            Track products, weighted average unit costs, stock valuations, low-stock alerts, and stock movements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {unsoldPricedProducts.length > 0 && tab === 'catalog' && (
            <button
              type="button"
              onClick={() => setConfirmClearAllPrices(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DC2626]/35 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-xs font-semibold text-[#DC2626] dark:text-[#F87171] transition-colors hover:bg-[#DC2626] hover:text-[#FFFFFF] whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Unsold Prices ({unsoldPricedProducts.length})
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              tab === 'catalog'
                ? exportInventoryCsv(filteredProducts, dateFormat, currency)
                : exportStockMovementsCsv(filteredMovements, dateFormat, currency)
            }
            className="inline-flex items-center gap-2 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-4 py-2.5 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {tab === 'catalog' ? 'Export Inventory CSV' : 'Export Movements CSV'}
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Valuation & Stock KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#090909] dark:bg-[#161616] p-4 text-[#FFFFFF]">
          <p className="text-xs text-[#FFFFFF]/65">Total Inventory Value</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#D4AF37]">
            {formatCurrency(totalInventoryValue, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Total Products (SKUs)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {data.products.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Units Available</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {totalUnits}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/65">Low Stock Alerts</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {lowStockItems.length}
          </p>
        </div>
      </div>

      {/* Low Stock Alert Strip */}
      {lowStockItems.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-[#D4AF37] bg-[#D4AF37]/10 dark:bg-[#D4AF37]/15 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#090909] dark:text-[#D4AF37]" />
            <p className="text-sm text-[#090909] dark:text-[#FFFFFF]">
              <strong>{lowStockItems.length} item(s)</strong> need restocking:{' '}
              {lowStockItems
                .slice(0, 4)
                .map((p) => `${p.name} (${p.quantity} left)`)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('purchases')}
            className="rounded-xl bg-[#090909] dark:bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#D4AF37] dark:text-[#090909] hover:bg-[#D4AF37] hover:text-[#090909] transition-colors whitespace-nowrap shrink-0"
          >
            Record Restock Purchase
          </button>
        </div>
      )}

      {/* Sub-navigation & Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] p-1">
            <button
              type="button"
              onClick={() => setTab('catalog')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'catalog'
                  ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                  : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
              }`}
            >
              Product Catalog ({data.products.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('movements')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'movements'
                  ? 'bg-[#090909] dark:bg-[#D4AF37] text-[#D4AF37] dark:text-[#090909]'
                  : 'text-[#090909]/70 dark:text-[#FFFFFF]/70 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
              }`}
            >
              Stock Movements ({data.stockMovements.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#090909]/45 dark:text-[#FFFFFF]/45" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'catalog' ? 'Search products...' : 'Search stock movements...'}
              className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] py-2 pl-9 pr-3 text-sm text-[#090909] dark:text-[#FFFFFF] placeholder:text-[#090909]/40 dark:placeholder:text-[#FFFFFF]/40 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          {tab === 'catalog' && (
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'ALL' ? 'All Categories' : c}
                  </option>
                ))}
              </select>

              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as 'ALL' | 'LOW' | 'OUT')}
                aria-label="Filter by stock status"
                className="rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="ALL">All Stock Levels</option>
                <option value="LOW">Low Stock Only</option>
                <option value="OUT">Out of Stock Only</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      {tab === 'catalog' ? (
        data.products.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Your Inventory Catalog Is Empty"
            description="Add your products with purchase price and minimum stock levels. You will set the selling price when recording each sale."
            actionLabel="Add First Product"
            onAction={openAddModal}
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No Matching Products"
            description="Try adjusting your search term or category/stock filters."
          />
        ) : (
          <div className="space-y-3">
            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DC2626]/40 bg-[#DC2626]/[0.06] dark:bg-[#DC2626]/12 px-4 py-3">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#090909] dark:text-[#FFFFFF]">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-[#DC2626] px-1.5 font-mono text-xs text-[#FFFFFF]">
                    {selectedIds.size}
                  </span>
                  <span>
                    {selectedIds.size} product{selectedIds.size === 1 ? '' : 's'} selected
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] whitespace-nowrap"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSelected(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-[#FFFFFF] shadow-sm transition-opacity hover:opacity-90 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Selected ({selectedIds.size})
                  </button>
                </div>
              </div>
            )}
            <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] text-xs font-medium text-[#FFFFFF]">
                  <tr>
                    <th className="w-10 px-3 py-3.5 text-center">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Select all visible products"
                        className="h-4 w-4 cursor-pointer rounded border-[#FFFFFF]/40 accent-[#D4AF37]"
                      />
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Product ID</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Product Name</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Category</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Avg Cost</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Last Sale Price</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Qty Available</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Inventory Value</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Supplier</th>
                    <th className="px-4 py-3.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                  {filteredProducts.map((p) => {
                    const invVal = Math.max(0, p.quantity) * Math.max(0, p.purchasePrice);
                    const isOut = p.quantity <= 0;
                    const isLow = p.quantity > 0 && p.quantity <= p.minStockLevel;
                    const isSelected = selectedIds.has(p.id);
                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-[#DC2626]/[0.05] dark:bg-[#DC2626]/10'
                            : 'hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10'
                        }`}
                      >
                        <td className="w-10 px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectProduct(p.id)}
                            aria-label={`Select ${p.name}`}
                            className="h-4 w-4 cursor-pointer rounded border-[#090909]/30 dark:border-[#FFFFFF]/30 accent-[#D4AF37]"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                          {p.id}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">
                          <div>{p.name}</div>
                          <div className="text-xs text-[#090909]/50 dark:text-[#FFFFFF]/50">
                            Added {formatDate(p.dateAdded, dateFormat)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                          {p.category}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                          {formatCurrency(p.purchasePrice, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                          {p.sellingPrice > 0 ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span>{formatCurrency(p.sellingPrice, currency)}</span>
                              {!soldProductIds.has(p.id) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = clearProductSellingPrice(p.id);
                                    if (!res.ok && res.error) showToast(res.error, 'neutral');
                                  }}
                                  title="Delete unused selling price (not sold yet)"
                                  aria-label={`Delete selling price for ${p.name}`}
                                  className="rounded-md p-1 text-[#DC2626]/80 dark:text-[#F87171]/80 transition-colors hover:bg-[#DC2626] hover:text-[#FFFFFF]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="font-sans text-xs text-[#090909]/45 dark:text-[#FFFFFF]/45">
                              Set at sale
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                          {p.quantity}{' '}
                          <span className="text-[11px] font-normal text-[#090909]/50 dark:text-[#FFFFFF]/50">
                            (min {p.minStockLevel})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                          {formatCurrency(invVal, currency)}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {isOut ? (
                            <span className="font-semibold text-[#090909] dark:text-[#FFFFFF]/65">Out of Stock</span>
                          ) : isLow ? (
                            <span className="font-semibold text-[#090909] dark:text-[#D4AF37]">Low Stock</span>
                          ) : (
                            <span className="font-semibold text-[#D4AF37]">In Stock</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                          {p.supplier}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setHistoryProduct(p)}
                              className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#D4AF37] hover:text-[#D4AF37] dark:hover:text-[#090909]"
                              title="View Purchase & Sales History"
                              aria-label={`View history for ${p.name}`}
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#D4AF37] hover:text-[#D4AF37] dark:hover:text-[#090909]"
                              aria-label={`Edit ${p.name}`}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="rounded-lg p-1.5 text-[#090909]/65 dark:text-[#FFFFFF]/65 transition-colors hover:bg-[#090909] dark:hover:bg-[#FFFFFF]/15 hover:text-[#FFFFFF]"
                              aria-label={`Delete ${p.name}`}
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
          </div>
        )
      ) : filteredMovements.length === 0 ? (
        <EmptyState
          icon={History}
          title="No Stock Movements Recorded"
          description="Stock movements are logged automatically whenever products are added, purchased, sold, or adjusted."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909] dark:bg-[#181818] text-xs font-medium text-[#FFFFFF]">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Movement ID</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Date & Time</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Product</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Type</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Qty Change</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Unit Cost</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Asset Change</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Balance After</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                {filteredMovements.map((m) => (
                  <tr key={m.id} className="transition-colors hover:bg-[#D4AF37]/5 dark:hover:bg-[#D4AF37]/10">
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {m.id}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {formatDate(m.date, dateFormat, true)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#090909] dark:text-[#FFFFFF]">{m.productName}</td>
                    <td className="px-4 py-3 text-xs text-[#090909]/80 dark:text-[#FFFFFF]/80 whitespace-nowrap">
                      {getMovementTypeLabel(m.type)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        m.quantityChange > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                      }`}
                    >
                      {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909]/75 dark:text-[#FFFFFF]/75 whitespace-nowrap">
                      {formatCurrency(m.unitCost, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                      {formatCurrency(m.totalValueChange, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] whitespace-nowrap">
                      {m.balanceAfter}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65 whitespace-nowrap">
                      {m.referenceId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
              <h2 className="font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                {editingProduct ? `Edit Product ${editingProduct.id}` : 'Add New Product'}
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

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {formError && (
                <div className="rounded-xl border border-[#090909] dark:border-[#D4AF37]/40 bg-[#090909] px-4 py-3 text-xs font-medium text-[#D4AF37]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Arabica Coffee Beans 1kg"
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Category *
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g., Beverages, Electronics"
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Supplier
                  </label>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Primary supplier"
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Purchase Price / Avg Cost ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    placeholder="Enter unit purchase price"
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[#090909]/55 dark:text-[#FFFFFF]/55">
                    Selling price is entered when you record a sale.
                  </p>
                  {editingProduct &&
                    editingProduct.sellingPrice > 0 &&
                    !soldProductIds.has(editingProduct.id) && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/[0.05] px-3 py-2">
                        <span className="text-xs text-[#090909]/80 dark:text-[#FFFFFF]/80">
                          Old selling price (not sold yet):{' '}
                          <strong className="font-mono">
                            {formatCurrency(editingProduct.sellingPrice, currency)}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const res = clearProductSellingPrice(editingProduct.id);
                            if (res.ok) {
                              setEditingProduct({ ...editingProduct, sellingPrice: 0 });
                            } else if (res.error) {
                              setFormError(res.error);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-[#FFFFFF] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete Price
                        </button>
                      </div>
                    )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Quantity Available *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Minimum Stock Alert Level *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={minStockLevel}
                    onChange={(e) => setMinStockLevel(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] mb-1.5">
                    Date Added *
                  </label>
                  <input
                    type="date"
                    value={dateAdded}
                    onChange={(e) => setDateAdded(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#181818] px-3.5 py-2.5 text-sm font-mono text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
                  />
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
                  {editingProduct ? 'Save Product' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product History Modal */}
      {historyProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#090909] dark:text-[#FFFFFF]">
                  {historyProduct.name} — Product Ledger
                </h2>
                <p className="mt-1 text-xs text-[#090909]/65 dark:text-[#FFFFFF]/65">
                  {historyProduct.id} · Current Stock: {historyProduct.quantity} · Avg Cost:{' '}
                  {formatCurrency(historyProduct.purchasePrice, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryProduct(null)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] mb-2">
                  Purchase History ({historyPurchases.length})
                </h3>
                {historyPurchases.length === 0 ? (
                  <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">No purchases recorded for this item.</p>
                ) : (
                  <div className="space-y-2">
                    {historyPurchases.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#090909] dark:text-[#FFFFFF]">
                            +{p.quantity} units · {p.supplier}
                          </p>
                          <p className="font-mono text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            {formatDate(p.date, dateFormat)} · {p.id}
                          </p>
                        </div>
                        <span className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                          {formatCurrency(p.totalAmount, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] mb-2">
                  Sales History ({historySales.length})
                </h3>
                {historySales.length === 0 ? (
                  <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">No sales recorded for this item.</p>
                ) : (
                  <div className="space-y-2">
                    {historySales.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#090909] dark:text-[#FFFFFF]">
                            -{s.quantity} units · {s.customerName || 'Walk-in'}
                          </p>
                          <p className="font-mono text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            {formatDate(s.dateTime, dateFormat)} · {s.id}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
                            {formatCurrency(s.totalSales, currency)}
                          </p>
                          <p className="font-mono text-[11px] text-[#D4AF37] tabular-nums">
                            GP: {formatCurrency(s.grossProfit, currency)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-sm font-semibold text-[#090909] dark:text-[#FFFFFF] mb-2">
                Stock Movement Timeline ({historyMovements.length})
              </h3>
              {historyMovements.length === 0 ? (
                <p className="text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55">No stock movements logged.</p>
              ) : (
                <div className="max-h-52 overflow-y-auto rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#090909] dark:bg-[#181818] text-[#FFFFFF]">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2 text-right">Change</th>
                        <th className="px-3 py-2 text-right">Balance</th>
                        <th className="px-3 py-2">Ref</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/10">
                      {historyMovements.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-mono text-[#090909] dark:text-[#FFFFFF]">{formatDate(m.date, dateFormat, true)}</td>
                          <td className="px-3 py-2 text-[#090909] dark:text-[#FFFFFF]">{getMovementTypeLabel(m.type)}</td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-semibold ${
                              m.quantityChange > 0 ? 'text-[#D4AF37]' : 'text-[#090909] dark:text-[#FFFFFF]'
                            }`}
                          >
                            {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#090909] dark:text-[#FFFFFF]">{m.balanceAfter}</td>
                          <td className="px-3 py-2 font-mono text-[#090909]/65 dark:text-[#FFFFFF]/65">{m.referenceId}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Product"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}" (${deleteTarget.id}) from your active catalog? Existing historical sales and purchases will remain intact in your financial statements.`
            : ''
        }
        onConfirm={() => {
          if (deleteTarget) {
            deleteProduct(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={confirmClearAllPrices}
        title="Delete Unsold Selling Prices"
        message={`Remove the existing selling price from ${unsoldPricedProducts.length} product${unsoldPricedProducts.length === 1 ? '' : 's'} that have not been sold yet? This updates in real time across all connected devices. Products that already have recorded sales will not be changed.`}
        onConfirm={() => {
          clearUnsoldSellingPrices();
          setConfirmClearAllPrices(false);
        }}
        onCancel={() => setConfirmClearAllPrices(false)}
      />

      <ConfirmModal
        open={confirmDeleteSelected}
        title="Delete Selected Products"
        message={`Delete ${selectedIds.size} selected product${selectedIds.size === 1 ? '' : 's'} from your active inventory catalog? This updates in real time across all connected devices. Existing historical sales and purchases will remain intact in your financial statements.`}
        onConfirm={() => {
          deleteProductsBulk(Array.from(selectedIds));
          setSelectedIds(new Set());
          setConfirmDeleteSelected(false);
        }}
        onCancel={() => setConfirmDeleteSelected(false)}
      />
    </div>
  );
};
