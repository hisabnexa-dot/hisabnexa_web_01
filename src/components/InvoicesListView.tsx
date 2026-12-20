import React, { useMemo, useState } from 'react';
import {
  Search,
  FileText,
  Trash2,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { ActiveSession, Language, NavTab, SaleInvoice, ShopSettings, StockInvoice } from '../types';
import { formatCount, formatMoney, getInvoiceProductSummary, TEXT } from '../data/translations';
import { downloadSaleInvoicePdf } from '../services/pdfInvoiceService';
import { InvoicesSummaryHeader } from './InvoicesSummaryHeader';

interface InvoicesListViewProps {
  lang: Language;
  invoices: SaleInvoice[];
  stockInvoices: StockInvoice[];
  session: ActiveSession;
  shopSettings: ShopSettings;
  onNavigate: (tab: NavTab) => void;
  onOpenInvoice: (invoice: SaleInvoice, autoPrint?: boolean) => void;
  onDeleteInvoice: (id: string) => void;
}

const PAGE_SIZE = 25;

export const InvoicesListView: React.FC<InvoicesListViewProps> = ({
  lang,
  invoices,
  stockInvoices,
  session,
  shopSettings,
  onNavigate,
  onOpenInvoice,
  onDeleteInvoice,
}) => {
  const t = TEXT[lang];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'due'>('all');
  const [customerFilter, setCustomerFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const uniqueCustomers = useMemo(() => {
    const names = new Set<string>();
    invoices.forEach((inv) => {
      if (inv.customerName) names.add(inv.customerName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter === 'paid' && inv.dueAmount > 0) return false;
      if (statusFilter === 'due' && inv.dueAmount <= 0) return false;
      if (customerFilter && inv.customerName !== customerFilter) return false;
      if (fromDate && inv.saleDate < fromDate) return false;
      if (toDate && inv.saleDate > toDate) return false;
      if (q) {
        const itemsHay = inv.items.map((it) => it.name).join(' ');
        const hay = `${inv.invoiceNo} ${inv.customerName} ${inv.customerPhone} ${inv.saleDate} ${itemsHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, search, statusFilter, customerFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.salesInvoices}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669]">
            {formatCount(filtered.length, lang)} {lang === 'bn' ? 'টি বিক্রয় ইনভয়েস' : 'sales invoices'}
          </p>
        </div>
      </div>

      <InvoicesSummaryHeader
        lang={lang}
        activeSection="sales-invoices"
        onSwitchSection={onNavigate}
        salesInvoices={invoices}
        stockInvoices={stockInvoices}
        isOwner={session.role === 'owner'}
      />

      {/* Filters */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                lang === 'bn'
                  ? 'পণ্যের নাম, ইনভয়েস নং, কাস্টমার বা মোবাইল...'
                  : 'Search product, invoice no, customer, phone...'
              }
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#FAF5F5] rounded-xl border border-[#EFE3E4]">
            {(
              [
                { id: 'all', bn: 'সব', en: 'All' },
                { id: 'paid', bn: 'পরিশোধিত', en: 'Paid' },
                { id: 'due', bn: 'বাকি', en: 'Due' },
              ] as const
            ).map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  statusFilter === tab.id ? 'bg-[#8C0D18] text-white' : 'text-[#4B393B]'
                }`}
              >
                {lang === 'bn' ? tab.bn : tab.en}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={customerFilter}
            onChange={(e) => {
              setCustomerFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
          >
            <option value="">{lang === 'bn' ? 'সব কাস্টমার' : 'All Customers'}</option>
            {uniqueCustomers.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4]"
          />
          <span className="text-[#7D6669]">{lang === 'bn' ? 'থেকে' : 'to'}</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4]"
          />

          {(customerFilter || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setCustomerFilter('');
                setFromDate('');
                setToDate('');
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[#FDF0F1] text-[#8C0D18] font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'রিসেট' : 'Reset'}
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#7D6669]">
            {lang === 'bn' ? 'কোনো বিক্রয় ইনভয়েস পাওয়া যায়নি।' : 'No sales invoices found.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold border-b border-[#EFE3E4]">
                  <th className="py-3 px-4">{lang === 'bn' ? 'পণ্য ও ইনভয়েস' : 'Product / Invoice'}</th>
                  <th className="py-3 px-4">{t.date}</th>
                  <th className="py-3 px-4">{t.customer}</th>
                  <th className="py-3 px-4 text-right">{t.totalBill}</th>
                  <th className="py-3 px-4 text-right">{t.paid}</th>
                  <th className="py-3 px-4 text-right">{t.due}</th>
                  {session.role === 'owner' && (
                    <th className="py-3 px-4 text-right">{lang === 'bn' ? 'লাভ / লস' : 'Profit / Loss'}</th>
                  )}
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {paginated.map((inv) => {
                  const summary = getInvoiceProductSummary(inv, lang);
                  const isLoss = inv.profit < 0;
                  return (
                  <tr key={inv.id} className="hover:bg-[#FCF8F8]">
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="font-bold text-sm sm:text-base text-[#1F1214] truncate">
                        {summary.title}
                        {summary.extraCount > 0 && (
                          <span className="ml-1.5 text-xs font-semibold text-[#8C0D18]">
                            +{formatCount(summary.extraCount, lang)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num text-[#7D6669]">
                        {inv.invoiceNo}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B393B] font-mono-num">
                      {inv.saleDate}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#1F1214]">{inv.customerName}</div>
                      <div className="text-xs text-[#7D6669]">{inv.customerPhone || '-'}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                      {formatMoney(inv.grandTotal, lang)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-emerald-700 tabular-nums">
                      {formatMoney(inv.paidAmount, lang)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">
                      <span className={inv.dueAmount > 0 ? 'text-red-600' : 'text-[#7D6669]'}>
                        {formatMoney(inv.dueAmount, lang)}
                      </span>
                    </td>
                    {session.role === 'owner' && (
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
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(inv, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs font-bold cursor-pointer"
                          title={lang === 'bn' ? 'দেখুন' : 'View'}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'দেখুন' : 'View'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadSaleInvoicePdf(inv, shopSettings, lang)}
                          className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                          title={lang === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF'}
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(inv, true)}
                          className="p-1.5 rounded-lg hover:bg-[#FAF5F5] text-[#4B393B] cursor-pointer"
                          title={lang === 'bn' ? 'প্রিন্ট' : 'Print'}
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {session.role === 'owner' && (
                          <button
                            type="button"
                            onClick={() => onDeleteInvoice(inv.id)}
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
    </div>
  );
};
