import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  Package,
  Minus,
  QrCode,
  ScanBarcode,
  ShoppingCart,
  ArrowRight,
  PackagePlus,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Boxes,
  Layers,
  Ban,
  Wallet,
} from 'lucide-react';
import { ActiveSession, Language, Product, ProductCategoryId, SaleItem } from '../types';
import { PRODUCT_CATEGORIES } from '../data/electronicsCatalog';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  formatUnitLabel,
  getTodayISO,
  roundStockQty,
  TEXT,
} from '../data/translations';
import { ProductDetailsModal } from './ProductDetailsModal';
import { CalendarDatePicker } from './CalendarDatePicker';

interface StockViewProps {
  lang: Language;
  products: Product[];
  cart: SaleItem[];
  session: ActiveSession;
  onOpenAddProduct: () => void;
  onOpenStockPurchase: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onAdjustStock: (id: string, delta: number) => void;
  onAddToCart: (product: Product) => void;
  onGoToPos: () => void;
}

type StockStatusTab = 'all' | 'available' | 'low' | 'out' | 'issue';
type StockSortMode = 'newest' | 'name' | 'qty_asc' | 'qty_desc' | 'value_desc';

const PAGE_SIZE = 25;

export const StockView: React.FC<StockViewProps> = ({
  lang,
  products,
  cart,
  session,
  onOpenAddProduct,
  onOpenStockPurchase,
  onEditProduct,
  onDeleteProduct,
  onAdjustStock,
  onAddToCart,
  onGoToPos,
}) => {
  const t = TEXT[lang];
  const isOwner = session.role === 'owner';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategoryId>('all');
  const [stockFilter, setStockFilter] = useState<StockStatusTab>('all');
  const [minQty, setMinQty] = useState('');
  const [maxQty, setMaxQty] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<StockSortMode>('newest');
  const [page, setPage] = useState(1);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) || null : null),
    [products, selectedProductId]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const overview = useMemo(() => {
    let totalQty = 0;
    let totalPurchaseVal = 0;
    let totalSellingVal = 0;
    let availableCount = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of products) {
      const qty = Math.max(0, Number(p.stockQty) || 0);
      totalQty += qty;
      totalPurchaseVal += (Number(p.purchasePrice) || 0) * qty;
      totalSellingVal += (Number(p.sellingPrice) || 0) * qty;
      if (qty <= 0) {
        outCount += 1;
      } else if (qty <= (Number(p.lowStockThreshold) || 0)) {
        lowCount += 1;
      } else {
        availableCount += 1;
      }
    }

    return {
      totalProducts: products.length,
      totalQty: roundStockQty(totalQty),
      totalPurchaseVal,
      totalSellingVal,
      availableCount,
      lowCount,
      outCount,
    };
  }, [products]);

  const cartStats = useMemo(() => {
    const qty = roundStockQty(cart.reduce((s, it) => s + it.qty, 0));
    const total = cart.reduce((s, it) => s + it.totalPrice, 0);
    return { qty, total };
  }, [cart]);

  const filtered = useMemo(() => {
    const minVal = minQty !== '' ? Number(minQty) : null;
    const maxVal = maxQty !== '' ? Number(maxQty) : null;

    const list = products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (stockFilter === 'available' && p.stockQty <= 0) return false;
      if (stockFilter === 'low' && !(p.stockQty > 0 && p.stockQty <= p.lowStockThreshold)) {
        return false;
      }
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (stockFilter === 'issue' && !p.issue) return false;

      if (minVal !== null && Number.isFinite(minVal) && p.stockQty < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && p.stockQty > maxVal) return false;
      if (monthFilter && !(p.entryDate || '').startsWith(monthFilter)) return false;
      if (dateFilter && p.entryDate !== dateFilter) return false;

      if (debouncedSearch) {
        const hay = `${p.name} ${p.brand} ${p.model} ${p.sku || ''} ${p.barcode || ''} ${
          p.imeiOrSerial || ''
        } ${p.issue || ''}`.toLowerCase();
        if (!hay.includes(debouncedSearch)) return false;
      }
      return true;
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'qty_asc') {
      return [...list].sort((a, b) => a.stockQty - b.stockQty);
    }
    if (sortBy === 'qty_desc') {
      return [...list].sort((a, b) => b.stockQty - a.stockQty);
    }
    if (sortBy === 'value_desc') {
      return [...list].sort(
        (a, b) => b.purchasePrice * b.stockQty - a.purchasePrice * a.stockQty
      );
    }
    return list;
  }, [products, debouncedSearch, catFilter, stockFilter, minQty, maxQty, sortBy, monthFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const filteredSummary = useMemo(() => {
    const qty = roundStockQty(filtered.reduce((s, p) => s + p.stockQty, 0));
    const cost = filtered.reduce((s, p) => s + p.purchasePrice * p.stockQty, 0);
    const sell = filtered.reduce((s, p) => s + p.sellingPrice * p.stockQty, 0);
    return { qty, cost, sell };
  }, [filtered]);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header & CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.stockProducts}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669] tabular-nums">
            {formatCount(filtered.length, lang)} {t.items} · {formatCount(filteredSummary.qty, lang)}{' '}
            {lang === 'bn' ? 'মোট পরিমাণ' : 'Total Qty'}
            {isOwner && ` · ${t.totalStockValue}: ${formatMoney(filteredSummary.cost, lang)}`}
            {` · ${t.sellingValue}: ${formatMoney(filteredSummary.sell, lang)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenStockPurchase}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#8C0D18] text-[#8C0D18] hover:bg-[#FDF0F1] text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <PackagePlus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'স্টক ক্রয় / ইনভয়েস' : 'Stock Purchase'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddProduct}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addProduct}</span>
          </button>
        </div>
      </div>

      {/* 6 Top Overview Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => {
            setStockFilter('all');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'all' ? 'border-[#8C0D18]' : 'border-[#EFE3E4] hover:border-[#8C0D18]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'মোট পণ্য' : 'Total Products'}</span>
            <Boxes className="w-4 h-4 text-[#8C0D18]" />
          </div>
          <div className="text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatCount(overview.totalProducts, lang)}
          </div>
        </button>

        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'মোট স্টক পরিমাণ' : 'Total Quantity'}</span>
            <Layers className="w-4 h-4 text-[#8C0D18]" />
          </div>
          <div className="text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatCount(overview.totalQty, lang)}
          </div>
        </div>

        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{isOwner ? t.totalStockValue : t.sellingValue}</span>
            <Wallet className="w-4 h-4 text-[#8C0D18]" />
          </div>
          <div className="text-lg font-extrabold text-[#8C0D18] tabular-nums truncate">
            {formatMoney(isOwner ? overview.totalPurchaseVal : overview.totalSellingVal, lang)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setStockFilter('available');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'available'
              ? 'border-emerald-600'
              : 'border-[#EFE3E4] hover:border-emerald-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'পর্যাপ্ত স্টক' : 'In Stock'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
            {formatCount(overview.availableCount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStockFilter('low');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'low'
              ? 'border-amber-600'
              : 'border-[#EFE3E4] hover:border-amber-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'কম স্টক' : 'Low Stock'}</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-extrabold text-amber-700 tabular-nums">
            {formatCount(overview.lowCount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStockFilter('out');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'out' ? 'border-red-600' : 'border-[#EFE3E4] hover:border-red-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'স্টক শেষ' : 'Out of Stock'}</span>
            <Ban className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-xl font-extrabold text-red-600 tabular-nums">
            {formatCount(overview.outCount, lang)}
          </div>
        </button>
      </section>

      {/* Quick Cart Checkout Bar when items added from Stock */}
      {cart.length > 0 && (
        <div className="rounded-2xl bg-[#8C0D18] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 text-sm font-bold tabular-nums">
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'bn'
                ? `কার্টে ${formatCount(cartStats.qty, lang)} পরিমাণ পণ্য যুক্ত আছে · মোট বিল: ${formatMoney(cartStats.total, lang)}`
                : `${formatCount(cartStats.qty, lang)} qty in cart · Subtotal: ${formatMoney(cartStats.total, lang)}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToPos}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-extrabold cursor-pointer"
          >
            <span>{lang === 'bn' ? 'বিক্রি ও বিল করুন' : 'Go to Checkout'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filters, Quantity Range, Sorting & Search */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t.search}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF5F5] rounded-xl border border-[#EFE3E4]">
            {(
              [
                { id: 'all', bn: 'সব', en: 'All' },
                { id: 'available', bn: 'মজুদ আছে', en: 'Available' },
                { id: 'low', bn: 'কম স্টক', en: 'Low' },
                { id: 'out', bn: 'স্টক শেষ', en: 'Out' },
                { id: 'issue', bn: 'সমস্যা', en: 'Issues' },
              ] as const
            ).map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => {
                  setStockFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  stockFilter === tab.id
                    ? 'bg-[#8C0D18] text-white'
                    : 'text-[#4B393B] hover:text-[#1F1214]'
                }`}
              >
                {lang === 'bn' ? tab.bn : tab.en}
              </button>
            ))}
          </div>
        </div>

        {/* Qty Range + Sort + Category */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
            <button
              type="button"
              onClick={() => {
                setCatFilter('all');
                setPage(1);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap border ${
                catFilter === 'all'
                  ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                  : 'bg-white text-[#4B393B] border-[#E7D7D8] hover:bg-[#FAF0F1]'
              }`}
            >
              {lang === 'bn' ? 'সব ধরন' : 'All'}
            </button>
            {PRODUCT_CATEGORIES.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => {
                  setCatFilter(c.id);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap border ${
                  catFilter === c.id
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-white text-[#4B393B] border-[#E7D7D8] hover:bg-[#FAF0F1]'
                }`}
              >
                {lang === 'bn' ? c.bn : c.en}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setDateFilter('');
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
              title={lang === 'bn' ? 'মাস অনুযায়ী স্টক ফিল্টার' : 'Filter stock by month'}
            />

            <CalendarDatePicker
              lang={lang}
              value={dateFilter || getTodayISO()}
              label={
                dateFilter
                  ? formatDisplayDate(dateFilter, lang)
                  : lang === 'bn'
                  ? 'তারিখ বেছে নিন'
                  : 'Pick Date'
              }
              onChange={(d) => {
                setDateFilter(d);
                setMonthFilter('');
                setPage(1);
              }}
              buttonClassName={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                dateFilter
                  ? 'bg-[#FDF0F1] border-[#8C0D18] text-[#8C0D18]'
                  : 'bg-[#FCF9F9] border-[#EFE3E4] text-[#4B393B] hover:bg-[#FAF0F1]'
              }`}
              align="left"
            />

            {(monthFilter || dateFilter) && (
              <button
                type="button"
                onClick={() => {
                  setMonthFilter('');
                  setDateFilter('');
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] text-[#8C0D18] font-bold cursor-pointer"
              >
                {lang === 'bn' ? 'সব তারিখ' : 'All Dates'}
              </button>
            )}

            <input
              type="number"
              step="any"
              min="0"
              value={minQty}
              onChange={(e) => {
                setMinQty(e.target.value);
                setPage(1);
              }}
              placeholder={lang === 'bn' ? 'সর্বনিম্ন' : 'Min Qty'}
              className="w-22 px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] tabular-nums"
            />
            <span className="text-[#7D6669]">-</span>
            <input
              type="number"
              step="any"
              min="0"
              value={maxQty}
              onChange={(e) => {
                setMaxQty(e.target.value);
                setPage(1);
              }}
              placeholder={lang === 'bn' ? 'সর্বোচ্চ' : 'Max Qty'}
              className="w-22 px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] tabular-nums"
            />
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as StockSortMode);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
            >
              <option value="newest">{lang === 'bn' ? 'নতুন আগে' : 'Newest First'}</option>
              <option value="name">{lang === 'bn' ? 'নাম (A-Z)' : 'Name (A-Z)'}</option>
              <option value="qty_asc">{lang === 'bn' ? 'কম পরিমাণ আগে' : 'Lowest Qty'}</option>
              <option value="qty_desc">{lang === 'bn' ? 'বেশি পরিমাণ আগে' : 'Highest Qty'}</option>
              {isOwner && (
                <option value="value_desc">
                  {lang === 'bn' ? 'বেশি স্টক মূল্য' : 'Highest Value'}
                </option>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Responsive 10-column Product Table */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" />
            </div>
            <div className="text-sm font-semibold text-[#4B393B]">
              {lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No products found'}
            </div>
            <button
              type="button"
              onClick={onOpenAddProduct}
              className="px-4 py-2 rounded-xl bg-[#8C0D18] text-white text-xs font-semibold cursor-pointer"
            >
              + {t.addProduct}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold border-b border-[#EFE3E4]">
                  <th className="py-3 px-3.5">{lang === 'bn' ? 'পণ্যের নাম' : 'Product Name'}</th>
                  <th className="py-3 px-3">{lang === 'bn' ? 'কোড / SKU' : 'Code / SKU'}</th>
                  <th className="py-3 px-3">{lang === 'bn' ? 'ধরন' : 'Category'}</th>
                  {isOwner && (
                    <th className="py-3 px-3 text-right">{lang === 'bn' ? 'ক্রয় দর' : 'Purchase'}</th>
                  )}
                  <th className="py-3 px-3 text-right">{lang === 'bn' ? 'বিক্রয় দর' : 'Selling'}</th>
                  <th className="py-3 px-3 text-center">{lang === 'bn' ? 'পরিমাণ' : 'Available Qty'}</th>
                  <th className="py-3 px-3 text-center">{lang === 'bn' ? 'একক' : 'Unit'}</th>
                  {isOwner && (
                    <th className="py-3 px-3 text-right">
                      {lang === 'bn' ? 'স্টক মূল্য' : 'Stock Value'}
                    </th>
                  )}
                  <th className="py-3 px-3">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-3.5 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA] text-sm">
                {paginatedRows.map((p) => {
                  const inCart = cart.find((c) => c.productId === p.id);
                  const remainingQty = Math.max(0, roundStockQty(p.stockQty - (inCart?.qty || 0)));
                  const canAdd = remainingQty > 0;
                  const unitLabel = formatUnitLabel(p.unit, lang);
                  const stockVal = (p.purchasePrice || 0) * (p.stockQty || 0);

                  let statusText = lang === 'bn' ? 'মজুদ আছে' : 'Available';
                  let statusClass = 'text-emerald-700';
                  if (p.stockQty <= 0) {
                    statusText = lang === 'bn' ? 'স্টক শেষ' : 'Out of Stock';
                    statusClass = 'text-red-600';
                  } else if (p.stockQty <= p.lowStockThreshold) {
                    statusText = lang === 'bn' ? 'কম স্টক' : 'Low Stock';
                    statusClass = 'text-amber-700';
                  }

                  const showImage = Boolean(p.imageUrl && !brokenImages[p.id]);

                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedProductId(p.id)}
                      className={`transition-colors cursor-pointer hover:bg-[#FFF6F6] ${
                        canAdd ? '' : 'opacity-85'
                      } ${inCart ? 'bg-[#FFF9F9]' : ''}`}
                      title={lang === 'bn' ? 'বিস্তারিত দেখতে ক্লিক করুন' : 'Click to view details'}
                    >
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0 overflow-hidden border border-[#EFE3E4]">
                            {showImage ? (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenImages((prev) => ({ ...prev, [p.id]: true }))
                                }
                              />
                            ) : (
                              <Package className="w-4.5 h-4.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-[#1F1214] truncate max-w-[230px]">
                              {p.name}
                            </div>
                            <div className="text-xs text-[#7D6669] truncate">
                              {p.brand}
                              {p.colors.length > 0 ? ` · ${p.colors.join(', ')}` : ''}
                            </div>
                            {inCart && (
                              <div className="text-[11px] font-bold text-[#8C0D18] tabular-nums">
                                {lang === 'bn'
                                  ? `কার্টে: ${formatCount(inCart.qty, lang)} ${unitLabel}`
                                  : `In cart: ${formatCount(inCart.qty, lang)} ${unitLabel}`}
                              </div>
                            )}
                            {p.issue && (
                              <div className="text-[11px] font-semibold text-amber-800">
                                {lang === 'bn' ? 'ইস্যু:' : 'Issue:'} {p.issue}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-xs font-mono-num text-[#4B393B]">
                        {p.barcode || p.sku ? (
                          <span className="inline-flex items-center gap-1">
                            {p.codeType === 'qr' ? (
                              <QrCode className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                            ) : (
                              <ScanBarcode className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                            )}
                            <span>{p.barcode || p.sku}</span>
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>

                      <td className="py-3 px-3 text-xs text-[#4B393B] capitalize">
                        {p.category}
                      </td>

                      {isOwner && (
                        <td className="py-3 px-3 text-right font-semibold tabular-nums text-[#4B393B]">
                          {formatMoney(p.purchasePrice, lang)}
                        </td>
                      )}

                      <td className="py-3 px-3 text-right font-extrabold tabular-nums text-[#8C0D18]">
                        {formatMoney(p.sellingPrice, lang)}
                      </td>

                      <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col items-center gap-0.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onAdjustStock(p.id, -1)}
                              className="w-6.5 h-6.5 rounded-lg border border-[#E7D7D8] hover:bg-[#FAF0F1] flex items-center justify-center cursor-pointer"
                              title="-1"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span
                              className={`min-w-[44px] text-center font-bold tabular-nums text-xs ${
                                remainingQty <= 0
                                  ? 'text-red-600'
                                  : remainingQty <= p.lowStockThreshold
                                  ? 'text-amber-700'
                                  : 'text-[#1F1214]'
                              }`}
                            >
                              {formatCount(remainingQty, lang)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAdjustStock(p.id, 1)}
                              className="w-6.5 h-6.5 rounded-lg border border-[#E7D7D8] hover:bg-[#FAF0F1] flex items-center justify-center cursor-pointer"
                              title="+1"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          {inCart && (
                            <span className="text-[10px] font-semibold text-[#7D6669] tabular-nums">
                              {lang === 'bn'
                                ? `(মোট ${formatCount(p.stockQty, lang)})`
                                : `(Total ${formatCount(p.stockQty, lang)})`}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center text-xs font-semibold text-[#4B393B]">
                        {unitLabel}
                      </td>

                      {isOwner && (
                        <td className="py-3 px-3 text-right font-bold tabular-nums text-[#1F1214]">
                          {formatMoney(stockVal, lang)}
                        </td>
                      )}

                      <td className="py-3 px-3 text-xs font-bold whitespace-nowrap">
                        <span className={statusClass}>{statusText}</span>
                      </td>

                      <td className="py-3 px-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canAdd}
                            onClick={() => onAddToCart(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-200 disabled:text-gray-400 text-white text-xs font-bold cursor-pointer"
                            title={lang === 'bn' ? 'কার্টে নিন' : 'Add to Cart'}
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'কার্ট' : 'Cart'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="p-1.5 rounded-lg hover:bg-[#FDF0F1] text-[#4B393B] hover:text-[#8C0D18] cursor-pointer"
                            title={lang === 'bn' ? 'সম্পাদনা' : 'Edit'}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => onDeleteProduct(p.id)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-[#7D6669] hover:text-red-600 cursor-pointer"
                              title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#EFE3E4] flex items-center justify-between text-xs text-[#4B393B]">
            <span className="tabular-nums">
              {lang === 'bn'
                ? `পৃষ্ঠা ${formatCount(safePage, lang)} / ${formatCount(totalPages, lang)}`
                : `Page ${safePage} of ${totalPages}`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ProductDetailsModal
        lang={lang}
        product={selectedProduct}
        session={session}
        cartQty={
          selectedProduct
            ? cart.find((c) => c.productId === selectedProduct.id)?.qty || 0
            : 0
        }
        onClose={() => setSelectedProductId(null)}
        onAddToCart={onAddToCart}
        onEditProduct={onEditProduct}
      />
    </div>
  );
};
