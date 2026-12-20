import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  Search,
  X,
  FileText,
  Printer,
  Calendar,
} from 'lucide-react';
import { ActiveSession, Language, SaleInvoice, ShopSettings } from '../types';
import {
  formatCount,
  formatMoney,
  formatUnitLabel,
  getTodayISO,
  roundMoney,
} from '../data/translations';
import { CalendarDatePicker } from './CalendarDatePicker';

interface MonthlyProfitViewProps {
  lang: Language;
  invoices: SaleInvoice[];
  session: ActiveSession;
  shopSettings: ShopSettings;
  initialMode?: 'profit' | 'loss';
  onBack: () => void;
  onOpenInvoice: (invoice: SaleInvoice, autoPrint?: boolean) => void;
}

interface ProfitLineRow {
  key: string;
  invoice: SaleInvoice;
  date: string;
  invoiceNo: string;
  productName: string;
  qty: number;
  unit: string;
  customerName: string;
  buyPriceTotal: number;
  buyUnitPrice: number;
  sellPriceTotal: number;
  sellUnitPrice: number;
  discountShare: number;
  profit: number;
  isLoss: boolean;
}

const PAGE_SIZE = 30;

export const MonthlyProfitView: React.FC<MonthlyProfitViewProps> = ({
  lang,
  invoices,
  initialMode = 'profit',
  onBack,
  onOpenInvoice,
}) => {
  const [mode, setMode] = useState<'profit' | 'loss'>(initialMode);
  const [yearFilter, setYearFilter] = useState<string>(() => getTodayISO().slice(0, 4));
  const [monthFilter, setMonthFilter] = useState<string>(() => getTodayISO().slice(0, 7));
  const [dateFilter, setDateFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState(1);
  const [selectedRow, setSelectedRow] = useState<ProfitLineRow | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setPage(1);
  }, [initialMode]);

  const availableYears = useMemo(() => {
    const years = new Set<string>([getTodayISO().slice(0, 4)]);
    invoices.forEach((inv) => {
      if (inv.saleDate && inv.saleDate.length >= 4) {
        years.add(inv.saleDate.slice(0, 4));
      }
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [invoices]);

  // Build item-level profit/loss rows so edited selling prices & discounts map 100% accurately
  const allLineRows = useMemo<ProfitLineRow[]>(() => {
    const rows: ProfitLineRow[] = [];

    invoices.forEach((inv) => {
      if (dateFilter && inv.saleDate !== dateFilter) return;
      if (!dateFilter && monthFilter && !inv.saleDate.startsWith(monthFilter)) return;
      if (!dateFilter && !monthFilter && yearFilter && !inv.saleDate.startsWith(yearFilter)) return;

      if (!inv.items || inv.items.length === 0) {
        const sellTotal = roundMoney(inv.grandTotal || 0);
        const buyTotal = roundMoney(inv.totalCost || 0);
        const profit = roundMoney(
          inv.profit !== 0 || buyTotal <= 0 ? inv.profit : sellTotal - buyTotal
        );
        rows.push({
          key: `${inv.id}-summary`,
          invoice: inv,
          date: inv.saleDate,
          invoiceNo: inv.invoiceNo,
          productName: lang === 'bn' ? 'বিক্রয় আইটেম' : 'Sale Item',
          qty: 1,
          unit: 'piece',
          customerName: inv.customerName,
          buyPriceTotal: buyTotal,
          buyUnitPrice: buyTotal,
          sellPriceTotal: sellTotal,
          sellUnitPrice: sellTotal,
          discountShare: roundMoney(inv.discount || 0),
          profit,
          isLoss: profit < 0,
        });
        return;
      }

      const rawItemsTotal = inv.items.reduce(
        (sum, it) => sum + (it.totalPrice > 0 ? it.totalPrice : (it.unitPrice || 0) * (it.qty || 1)),
        0
      );
      const effectiveInvoiceTotal = roundMoney(inv.grandTotal || rawItemsTotal);
      const invDiscount = Math.max(0, roundMoney(inv.discount || 0));

      inv.items.forEach((it, idx) => {
        const qty = Math.max(0, Number(it.qty) || 1);
        const lineGross = roundMoney(
          it.totalPrice > 0 ? it.totalPrice : (it.unitPrice || 0) * qty
        );
        const weight = rawItemsTotal > 0 ? lineGross / rawItemsTotal : 1 / inv.items.length;
        const discountShare = roundMoney(invDiscount * weight);
        const sellPriceTotal = roundMoney(
          rawItemsTotal > 0 ? effectiveInvoiceTotal * weight : lineGross - discountShare
        );
        const buyUnit = Number(it.purchasePrice) || 0;
        const buyPriceTotal = roundMoney(
          buyUnit > 0
            ? buyUnit * qty
            : inv.totalCost > 0
            ? inv.totalCost * weight
            : 0
        );
        const profit =
          buyPriceTotal > 0
            ? roundMoney(sellPriceTotal - buyPriceTotal)
            : roundMoney((inv.profit || 0) * weight);

        rows.push({
          key: `${inv.id}-${it.id || idx}`,
          invoice: inv,
          date: inv.saleDate,
          invoiceNo: inv.invoiceNo,
          productName: it.name || (lang === 'bn' ? 'পণ্য' : 'Product'),
          qty,
          unit: it.unit || 'piece',
          customerName: inv.customerName,
          buyPriceTotal,
          buyUnitPrice: qty > 0 ? roundMoney(buyPriceTotal / qty) : buyUnit,
          sellPriceTotal,
          sellUnitPrice: qty > 0 ? roundMoney(sellPriceTotal / qty) : sellPriceTotal,
          discountShare,
          profit,
          isLoss: profit < 0,
        });
      });
    });

    return rows.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.invoice.createdAt || '').localeCompare(a.invoice.createdAt || '');
    });
  }, [invoices, dateFilter, monthFilter, yearFilter, lang]);

  const summary = useMemo(() => {
    const totalSales = roundMoney(allLineRows.reduce((s, r) => s + r.sellPriceTotal, 0));
    const totalBuy = roundMoney(allLineRows.reduce((s, r) => s + r.buyPriceTotal, 0));
    const totalProfit = roundMoney(
      allLineRows.reduce((s, r) => s + (r.profit > 0 ? r.profit : 0), 0)
    );
    const totalLoss = roundMoney(
      allLineRows.reduce((s, r) => s + (r.profit < 0 ? Math.abs(r.profit) : 0), 0)
    );
    return { totalSales, totalBuy, totalProfit, totalLoss };
  }, [allLineRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allLineRows.filter((r) => {
      if (mode === 'profit' && r.profit < 0) return false;
      if (mode === 'loss' && r.profit >= 0) return false;
      if (q) {
        const hay = `${r.productName} ${r.invoiceNo} ${r.customerName} ${r.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allLineRows, mode, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleResetFilters = () => {
    setDateFilter('');
    setMonthFilter('');
    setYearFilter(getTodayISO().slice(0, 4));
    setSearch('');
    setPage(1);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-8">
      {/* Header + Profit / Loss Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-xl bg-white border border-[#EFE3E4] hover:border-[#8C0D18] text-[#1F1214] flex items-center justify-center cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-[#1F1214]">
              {lang === 'bn' ? 'মাসিক প্রফিট ও লস' : 'Monthly Profit & Loss'}
            </h2>
            <p className="text-xs text-[#7D6669]">
              {lang === 'bn'
                ? 'কেনা প্রাইস, আসল বিক্রি প্রাইস ও প্রতিটি পণ্যের লাভ/লসের হিসাব'
                : 'Purchase cost, actual selling price & per-product profit/loss'}
            </p>
          </div>
        </div>

        {/* Profit / Loss Toggle */}
        <div className="flex items-center gap-1.5 bg-white border border-[#EFE3E4] p-1 rounded-2xl shadow-2xs">
          <button
            type="button"
            onClick={() => {
              setMode('profit');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              mode === 'profit'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B393B] hover:bg-emerald-50 hover:text-emerald-700'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>{lang === 'bn' ? 'লাভ' : 'Profit'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('loss');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              mode === 'loss'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-[#4B393B] hover:bg-red-50 hover:text-red-600'
            }`}
          >
            <TrendingDown className="w-4 h-4" />
            <span>{lang === 'bn' ? 'লস' : 'Loss'}</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 text-center">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট বিক্রি' : 'Total Sales'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#8C0D18] tabular-nums mt-1">
            {formatMoney(summary.totalSales, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 text-center">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট কেনা মূল্য' : 'Total Cost'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#1F1214] tabular-nums mt-1">
            {formatMoney(summary.totalBuy, lang)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setMode('profit');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-4 text-center cursor-pointer transition-colors ${
            mode === 'profit' ? 'border-emerald-500 ring-1 ring-emerald-200' : 'border-[#EFE3E4]'
          }`}
        >
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট লাভ' : 'Total Profit'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
            {formatMoney(summary.totalProfit, lang)}
          </div>
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('loss');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-4 text-center cursor-pointer transition-colors ${
            mode === 'loss' ? 'border-red-500 ring-1 ring-red-200' : 'border-[#EFE3E4]'
          }`}
        >
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট লস' : 'Total Loss'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-red-600 tabular-nums mt-1">
            {formatMoney(summary.totalLoss, lang)}
          </div>
        </button>
      </section>

      {/* Date / Month / Year Filters */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'সার্চ (পণ্য, ইনভয়েস, কাস্টমার)' : 'Search (Product, Invoice, Customer)'}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={lang === 'bn' ? 'লিখে সার্চ করুন...' : 'Search...'}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'বছর' : 'Year'}
          </label>
          <select
            value={yearFilter}
            onChange={(e) => {
              const yr = e.target.value;
              setYearFilter(yr);
              setDateFilter('');
              if (yr && monthFilter && !monthFilter.startsWith(yr)) {
                setMonthFilter('');
              }
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm font-semibold focus:outline-none focus:border-[#8C0D18]"
          >
            <option value="">{lang === 'bn' ? 'সব বছর' : 'All Years'}</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'মাস' : 'Month'}
          </label>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => {
              const m = e.target.value;
              setMonthFilter(m);
              if (m) setYearFilter(m.slice(0, 4));
              setDateFilter('');
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm font-semibold focus:outline-none focus:border-[#8C0D18]"
          />
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
              {lang === 'bn' ? 'নির্দিষ্ট তারিখ' : 'Date'}
            </label>
            <CalendarDatePicker
              lang={lang}
              value={dateFilter || getTodayISO()}
              label={dateFilter || (lang === 'bn' ? 'তারিখ বেছে নিন' : 'Pick date')}
              onChange={(d) => {
                setDateFilter(d);
                setMonthFilter(d.slice(0, 7));
                setYearFilter(d.slice(0, 4));
                setPage(1);
              }}
              buttonClassName="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] hover:border-[#8C0D18] text-sm font-semibold text-[#1F1214] cursor-pointer"
              align="right"
            />
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3 py-2 rounded-xl border border-[#E7D7D8] text-xs font-bold text-[#8C0D18] hover:bg-[#FDF0F1] cursor-pointer shrink-0"
          >
            {lang === 'bn' ? 'রিসেট' : 'Reset'}
          </button>
        </div>
      </section>

      {/* Product-wise Profit/Loss Table */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFE3E4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F1214]">
            {mode === 'profit' ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-red-600" />
            )}
            <span>
              {mode === 'profit'
                ? lang === 'bn'
                  ? `লাভের তালিকা (${formatCount(filteredRows.length, lang)}টি)`
                  : `Profit Items (${filteredRows.length})`
                : lang === 'bn'
                ? `লসের তালিকা (${formatCount(filteredRows.length, lang)}টি)`
                : `Loss Items (${filteredRows.length})`}
            </span>
          </div>
          <span className="text-[11px] text-[#7D6669]">
            {lang === 'bn' ? 'বিস্তারিত দেখতে যেকোনো পণ্যে ক্লিক করুন' : 'Click any row for details'}
          </span>
        </div>

        {pagedRows.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#7D6669]">
            {mode === 'profit'
              ? lang === 'bn'
                ? 'এই সময়ে কোনো লাভের রেকর্ড পাওয়া যায়নি।'
                : 'No profit records found for this period.'
              : lang === 'bn'
              ? 'এই সময়ে কোনো লসের রেকর্ড নেই।'
              : 'No loss records found for this period.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold border-b border-[#EFE3E4]">
                  <th className="py-3 px-4">{lang === 'bn' ? 'পণ্যের নাম ও ইনভয়েস' : 'Product & Invoice'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'কেনা প্রাইস' : 'Buy Price'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'বিক্রি প্রাইস' : 'Sell Price'}</th>
                  <th className="py-3 px-4 text-right">
                    {mode === 'profit'
                      ? lang === 'bn'
                        ? 'লাভ'
                        : 'Profit'
                      : lang === 'bn'
                      ? 'লস'
                      : 'Loss'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {pagedRows.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => setSelectedRow(row)}
                    className="hover:bg-[#FCF8F8] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 max-w-[320px]">
                      <div className="font-bold text-[#1F1214] truncate">{row.productName}</div>
                      <div className="text-[11px] text-[#7D6669] truncate font-mono-num">
                        {row.invoiceNo} · {row.date} · {formatCount(row.qty, lang)}{' '}
                        {formatUnitLabel(row.unit as any, lang)}
                        {row.customerName ? ` · ${row.customerName}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-[#4B393B] tabular-nums whitespace-nowrap">
                      {formatMoney(row.buyPriceTotal, lang)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#1F1214] tabular-nums whitespace-nowrap">
                      {formatMoney(row.sellPriceTotal, lang)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-extrabold tabular-nums whitespace-nowrap ${
                        row.isLoss ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {row.isLoss
                        ? `-${formatMoney(Math.abs(row.profit), lang)}`
                        : formatMoney(row.profit, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#EFE3E4] flex items-center justify-between text-xs">
            <span className="text-[#7D6669]">
              {lang === 'bn'
                ? `পৃষ্ঠা ${formatCount(safePage, lang)} / ${formatCount(totalPages, lang)}`
                : `Page ${safePage} of ${totalPages}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                {lang === 'bn' ? 'পূর্ববর্তী' : 'Prev'}
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                {lang === 'bn' ? 'পরবর্তী' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Product Detail Modal */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#EFE3E4] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#8C0D18] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold truncate">
                  {selectedRow.productName}
                </div>
                <div className="text-[11px] text-white/80 font-mono-num flex items-center gap-1.5 mt-0.5">
                  <Calendar className="w-3 h-3" />
                  <span>
                    {selectedRow.invoiceNo} · {selectedRow.date}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-xs text-[#7D6669] flex items-center justify-between">
                <span>{lang === 'bn' ? 'কাস্টমার' : 'Customer'}</span>
                <span className="font-bold text-[#1F1214]">
                  {selectedRow.customerName || '-'}
                  {selectedRow.invoice.customerPhone ? ` (${selectedRow.invoice.customerPhone})` : ''}
                </span>
              </div>

              <div className="rounded-2xl bg-[#FCF9F9] border border-[#EFE3E4] divide-y divide-[#EFE3E4] text-sm">
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#4B393B]">{lang === 'bn' ? 'পরিমাণ' : 'Quantity'}</span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {formatCount(selectedRow.qty, lang)}{' '}
                    {formatUnitLabel(selectedRow.unit as any, lang)}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#4B393B]">
                    {lang === 'bn' ? 'কেনা প্রাইস' : 'Purchase Price'}
                  </span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {formatMoney(selectedRow.buyPriceTotal, lang)}
                    {selectedRow.qty > 1 && (
                      <span className="text-[11px] font-medium text-[#7D6669] ml-1.5">
                        ({formatMoney(selectedRow.buyUnitPrice, lang)}/
                        {formatUnitLabel(selectedRow.unit as any, lang)})
                      </span>
                    )}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#4B393B]">
                    {lang === 'bn' ? 'বিক্রি প্রাইস' : 'Selling Price'}
                  </span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {formatMoney(selectedRow.sellPriceTotal, lang)}
                    {selectedRow.qty > 1 && (
                      <span className="text-[11px] font-medium text-[#7D6669] ml-1.5">
                        ({formatMoney(selectedRow.sellUnitPrice, lang)}/
                        {formatUnitLabel(selectedRow.unit as any, lang)})
                      </span>
                    )}
                  </span>
                </div>
                {selectedRow.discountShare > 0 && (
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-[#4B393B]">
                      {lang === 'bn' ? 'ডিসকাউন্ট' : 'Discount'}
                    </span>
                    <span className="font-semibold text-[#8C0D18] tabular-nums">
                      -{formatMoney(selectedRow.discountShare, lang)}
                    </span>
                  </div>
                )}
              </div>

              <div
                className={`rounded-2xl px-4 py-3.5 text-center border ${
                  selectedRow.isLoss
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                <div className="text-xs font-semibold">
                  {selectedRow.isLoss
                    ? lang === 'bn'
                      ? 'এই পণ্যে লস হয়েছে'
                      : 'Loss on this item'
                    : lang === 'bn'
                    ? 'এই পণ্যে লাভ হয়েছে'
                    : 'Profit on this item'}
                </div>
                <div className="text-2xl font-extrabold tabular-nums mt-0.5">
                  {formatMoney(Math.abs(selectedRow.profit), lang)}
                </div>
                <div className="text-[11px] opacity-85 mt-1">
                  {lang === 'bn'
                    ? `কেনা ${formatMoney(selectedRow.buyPriceTotal, lang)} • বিক্রি ${formatMoney(
                        selectedRow.sellPriceTotal,
                        lang
                      )}`
                    : `Buy ${formatMoney(selectedRow.buyPriceTotal, lang)} • Sell ${formatMoney(
                        selectedRow.sellPriceTotal,
                        lang
                      )}`}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const inv = selectedRow.invoice;
                    setSelectedRow(null);
                    onOpenInvoice(inv, false);
                  }}
                  className="py-2.5 px-4 rounded-xl bg-[#FDF0F1] hover:bg-[#FBE4E6] text-[#8C0D18] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View Invoice'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const inv = selectedRow.invoice;
                    setSelectedRow(null);
                    onOpenInvoice(inv, true);
                  }}
                  className="py-2.5 px-4 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'প্রিন্ট ইনভয়েস' : 'Print Invoice'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
