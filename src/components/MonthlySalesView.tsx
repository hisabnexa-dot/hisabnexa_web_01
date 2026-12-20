import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Download,
  FileText,
  Printer,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { ActiveSession, Language, SaleInvoice, ShopSettings } from '../types';
import {
  formatCount,
  formatMoney,
  formatMonthLabel,
  formatUnitLabel,
  getInvoiceProductSummary,
  getTodayISO,
} from '../data/translations';
import { downloadSaleInvoicePdf } from '../services/pdfInvoiceService';

interface MonthlySalesViewProps {
  lang: Language;
  invoices: SaleInvoice[];
  session: ActiveSession;
  shopSettings: ShopSettings;
  onBack: () => void;
  onOpenInvoice: (invoice: SaleInvoice, autoPrint?: boolean) => void;
}

const PAGE_SIZE = 25;

export const MonthlySalesView: React.FC<MonthlySalesViewProps> = ({
  lang,
  invoices,
  session,
  shopSettings,
  onBack,
  onOpenInvoice,
}) => {
  const isOwner = session.role === 'owner';
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayISO().slice(0, 7));
  const [dateFilter, setDateFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState(1);

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    setDateFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const monthlyInvoices = useMemo(
    () =>
      invoices
        .filter((inv) => inv.saleDate.startsWith(selectedMonth))
        .sort((a, b) => b.saleDate.localeCompare(a.saleDate)),
    [invoices, selectedMonth]
  );

  const dailySummary = useMemo(() => {
    const map = new Map<
      string,
      { date: string; count: number; total: number; paid: number; due: number; qty: number }
    >();
    monthlyInvoices.forEach((inv) => {
      const existing = map.get(inv.saleDate);
      const itemQty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
      if (existing) {
        existing.count += 1;
        existing.total += inv.grandTotal;
        existing.paid += inv.paidAmount;
        existing.due += inv.dueAmount;
        existing.qty += itemQty;
      } else {
        map.set(inv.saleDate, {
          date: inv.saleDate,
          count: 1,
          total: inv.grandTotal,
          paid: inv.paidAmount,
          due: inv.dueAmount,
          qty: itemQty,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [monthlyInvoices]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthlyInvoices.filter((inv) => {
      if (dateFilter && inv.saleDate !== dateFilter) return false;
      if (fromDate && inv.saleDate < fromDate) return false;
      if (toDate && inv.saleDate > toDate) return false;
      if (q) {
        const itemsHay = inv.items.map((it) => it.name).join(' ');
        const hay = `${inv.invoiceNo} ${inv.customerName} ${inv.customerPhone} ${itemsHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthlyInvoices, dateFilter, fromDate, toDate, search]);

  const totals = useMemo(() => {
    return {
      totalSales: filteredInvoices.reduce((s, i) => s + i.grandTotal, 0),
      totalPaid: filteredInvoices.reduce((s, i) => s + i.paidAmount, 0),
      totalDue: filteredInvoices.reduce((s, i) => s + i.dueAmount, 0),
      totalProfit: filteredInvoices.reduce((s, i) => s + i.profit, 0),
      count: filteredInvoices.length,
    };
  }, [filteredInvoices]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedInvoices = filteredInvoices.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header + Month Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-full bg-white border border-[#EFE3E4] hover:bg-[#FAF0F1] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#1F1214]" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-[#1F1214]">
              {lang === 'bn' ? 'মাসিক বিক্রির বিস্তারিত হিসাব' : 'Monthly Sales Details'}
            </h2>
            <p className="text-xs text-[#7D6669]">{formatMonthLabel(selectedMonth, lang)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-white border border-[#EFE3E4] rounded-xl px-2 py-1.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-1.5 rounded-lg hover:bg-[#FAF0F1] cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedMonth(e.target.value);
                setDateFilter('');
                setFromDate('');
                setToDate('');
                setPage(1);
              }
            }}
            className="text-sm font-bold text-[#1F1214] bg-transparent focus:outline-none cursor-pointer"
          />
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-1.5 rounded-lg hover:bg-[#FAF0F1] cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Top Monthly Summary Strip */}
      <section className={`grid grid-cols-2 ${isOwner ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3`}>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মাসিক মোট বিক্রি' : 'Total Monthly Sales'}
          </div>
          <div className="text-xl font-extrabold text-[#8C0D18] tabular-nums mt-1">
            {formatMoney(totals.totalSales, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট ইনভয়েস' : 'Total Invoices'}
          </div>
          <div className="text-xl font-extrabold text-[#1F1214] tabular-nums mt-1">
            {formatCount(totals.count, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'নগদ / আদায়' : 'Cash Collected'}
          </div>
          <div className="text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
            {formatMoney(totals.totalPaid, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট বাকি' : 'Total Due'}
          </div>
          <div className="text-xl font-extrabold text-red-600 tabular-nums mt-1">
            {formatMoney(totals.totalDue, lang)}
          </div>
        </div>
        {isOwner && (
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
            <div className="text-xs font-semibold text-[#7D6669]">
              {totals.totalProfit < 0
                ? lang === 'bn'
                  ? 'মোট লস'
                  : 'Total Loss'
                : lang === 'bn'
                ? 'মোট লাভ'
                : 'Total Profit'}
            </div>
            <div
              className={`text-xl font-extrabold tabular-nums mt-1 ${
                totals.totalProfit < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatMoney(Math.abs(totals.totalProfit), lang)}
            </div>
          </div>
        )}
      </section>

      {/* Filters */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'সার্চ (ইনভয়েস, কাস্টমার, পণ্য)' : 'Search (Invoice, Customer, Product)'}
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
            {lang === 'bn' ? 'নির্দিষ্ট তারিখ' : 'Specific Date'}
          </label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
            {lang === 'bn' ? 'তারিখ হতে' : 'From Date'}
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm"
          />
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[11px] font-bold text-[#7D6669] mb-1">
              {lang === 'bn' ? 'তারিখ পর্যন্ত' : 'To Date'}
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm"
            />
          </div>
          {(dateFilter || fromDate || toDate || search) && (
            <button
              type="button"
              onClick={() => {
                setDateFilter('');
                setFromDate('');
                setToDate('');
                setSearch('');
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl border border-[#E7D7D8] text-xs font-bold text-[#8C0D18] hover:bg-[#FDF0F1] cursor-pointer"
            >
              {lang === 'bn' ? 'রিসেট' : 'Reset'}
            </button>
          )}
        </div>
      </section>

      {/* Daily Sales Summary */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFE3E4] flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm text-[#1F1214]">
            <Calendar className="w-4 h-4 text-[#8C0D18]" />
            <span>{lang === 'bn' ? 'দৈনিক বিক্রির সারসংক্ষেপ' : 'Daily Sales Breakdown'}</span>
          </div>
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs font-bold text-[#8C0D18] underline cursor-pointer"
            >
              {lang === 'bn' ? 'সব দিন দেখুন' : 'Show All Days'}
            </button>
          )}
        </div>
        {dailySummary.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#7D6669]">
            {lang === 'bn' ? 'এই মাসে কোনো বিক্রি পাওয়া যায়নি।' : 'No sales recorded this month.'}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-60">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold">
                <tr>
                  <th className="py-2.5 px-4">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-4 text-center">{lang === 'bn' ? 'বিল' : 'Invoices'}</th>
                  <th className="py-2.5 px-4 text-center">{lang === 'bn' ? 'পরিমাণ' : 'Qty'}</th>
                  <th className="py-2.5 px-4 text-right">{lang === 'bn' ? 'মোট বিক্রি' : 'Total Sales'}</th>
                  <th className="py-2.5 px-4 text-right">{lang === 'bn' ? 'আদায়' : 'Paid'}</th>
                  <th className="py-2.5 px-4 text-right">{lang === 'bn' ? 'বাকি' : 'Due'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {dailySummary.map((d) => (
                  <tr
                    key={d.date}
                    onClick={() => {
                      setDateFilter(dateFilter === d.date ? '' : d.date);
                      setPage(1);
                    }}
                    className={`cursor-pointer transition-colors ${
                      dateFilter === d.date ? 'bg-[#FDF0F1]' : 'hover:bg-[#FAF5F5]'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono-num font-bold text-[#1F1214]">{d.date}</td>
                    <td className="py-2.5 px-4 text-center tabular-nums">
                      {formatCount(d.count, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-center tabular-nums">
                      {formatCount(d.qty, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-extrabold text-[#8C0D18] tabular-nums">
                      {formatMoney(d.total, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-emerald-700 font-semibold tabular-nums">
                      {formatMoney(d.paid, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-red-600 font-semibold tabular-nums">
                      {formatMoney(d.due, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* All Sales Transactions */}
      <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFE3E4] flex items-center justify-between">
          <h3 className="font-bold text-sm text-[#1F1214]">
            {lang === 'bn'
              ? `সব বিক্রির লেনদেন (${formatCount(filteredInvoices.length, lang)}টি)`
              : `All Sales Records (${filteredInvoices.length})`}
          </h3>
        </div>

        {pagedInvoices.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#7D6669]">
            {lang === 'bn' ? 'কোনো বিক্রির রেকর্ড পাওয়া যায়নি।' : 'No matching sales records found.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold border-b border-[#EFE3E4]">
                  <th className="py-3 px-4">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'পণ্য ও ইনভয়েস' : 'Product / Invoice'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'কাস্টমার' : 'Customer'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'মোট বিল' : 'Total'}</th>
                  {isOwner && (
                    <th className="py-3 px-4 text-right">{lang === 'bn' ? 'লাভ / লস' : 'Profit / Loss'}</th>
                  )}
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {pagedInvoices.map((inv) => {
                  const summary = getInvoiceProductSummary(inv, lang);
                  const isLoss = inv.profit < 0;
                  const qtySummary = inv.items
                    .slice(0, 2)
                    .map(
                      (it) =>
                        `${it.name} (${formatCount(it.qty, lang)} ${formatUnitLabel(it.unit, lang)})`
                    )
                    .join(', ');

                  return (
                    <tr
                      key={inv.id}
                      onClick={() => onOpenInvoice(inv, false)}
                      className="hover:bg-[#FCF8F8] cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono-num text-xs text-[#4B393B] whitespace-nowrap">
                        {inv.saleDate}
                      </td>
                      <td className="py-3 px-4 max-w-[280px]">
                        <div className="font-bold text-sm sm:text-base text-[#1F1214] truncate">
                          {summary.title}
                          {summary.extraCount > 0 && (
                            <span className="ml-1.5 text-xs font-semibold text-[#8C0D18]">
                              +{formatCount(summary.extraCount, lang)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono-num text-[#7D6669] truncate">
                          {inv.invoiceNo}
                          {qtySummary ? ` · ${qtySummary}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1F1214]">{inv.customerName}</div>
                        <div className="text-xs text-[#7D6669]">{inv.customerPhone || '-'}</div>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-extrabold text-[#1F1214]">
                          {formatMoney(inv.grandTotal, lang)}
                        </div>
                        {isOwner && (
                          <div className="text-[11px] font-medium text-[#7D6669]">
                            {lang === 'bn' ? 'কেনা:' : 'Buy:'}{' '}
                            {formatMoney(
                              inv.totalCost > 0
                                ? inv.totalCost
                                : inv.items.reduce(
                                    (s, it) => s + (it.purchasePrice || 0) * (it.qty || 1),
                                    0
                                  ),
                              lang
                            )}
                          </div>
                        )}
                        {inv.dueAmount > 0 && (
                          <div className="text-[11px] font-semibold text-red-600">
                            {lang === 'bn' ? 'বাকি:' : 'Due:'} {formatMoney(inv.dueAmount, lang)}
                          </div>
                        )}
                      </td>
                      {isOwner && (
                        <td className="py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap">
                          <span className={isLoss ? 'text-red-600' : 'text-emerald-700'}>
                            {isLoss
                              ? `-${formatMoney(Math.abs(inv.profit), lang)}`
                              : formatMoney(inv.profit, lang)}
                          </span>
                          <div className="text-[10px] font-semibold text-[#7D6669]">
                            {isLoss ? (lang === 'bn' ? 'লস' : 'Loss') : lang === 'bn' ? 'লাভ' : 'Profit'}
                          </div>
                        </td>
                      )}
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(inv, false)}
                            className="p-2 rounded-lg bg-[#FDF0F1] text-[#8C0D18] hover:bg-[#FBE4E6] cursor-pointer"
                            title={lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View Invoice'}
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadSaleInvoicePdf(inv, shopSettings, lang)}
                            className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                            title={lang === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF'}
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(inv, true)}
                            className="p-2 rounded-lg bg-[#FAF5F5] text-[#4B393B] hover:bg-[#EFE3E4] cursor-pointer"
                            title={lang === 'bn' ? 'প্রিন্ট' : 'Print'}
                          >
                            <Printer className="w-4 h-4" />
                          </button>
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
    </div>
  );
};
