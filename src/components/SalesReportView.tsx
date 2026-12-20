import React, { useMemo } from 'react';
import { FileText, Plus, ArrowLeft, Printer } from 'lucide-react';
import { ActiveSession, Language, SaleInvoice } from '../types';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  formatShortDateTag,
  getInvoiceProductSummary,
  roundStockQty,
  TEXT,
} from '../data/translations';

interface SalesReportViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  invoices: SaleInvoice[];
  session: ActiveSession;
  onBack: () => void;
  onNewSale: () => void;
  onOpenInvoice: (invoice: SaleInvoice) => void;
}

export const SalesReportView: React.FC<SalesReportViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  invoices,
  session,
  onBack,
  onNewSale,
  onOpenInvoice,
}) => {
  const t = TEXT[lang];
  const isOwner = session.role === 'owner';

  const dayData = useMemo(() => {
    const dayInvoices = invoices.filter((inv) => inv.saleDate === selectedDate);
    const totalSales = dayInvoices.reduce((s, inv) => s + inv.grandTotal, 0);
    const totalPaid = dayInvoices.reduce((s, inv) => s + inv.paidAmount, 0);
    const totalDue = dayInvoices.reduce((s, inv) => s + inv.dueAmount, 0);
    const totalProfit = dayInvoices.reduce((s, inv) => s + inv.profit, 0);

    const itemMap = new Map<
      string,
      { name: string; qty: number; unit?: string; total: number; billCount: number }
    >();
    let totalPieces = 0;

    dayInvoices.forEach((inv) => {
      inv.items.forEach((it) => {
        totalPieces = roundStockQty(totalPieces + Number(it.qty || 0));
        const key = `${it.name}::${it.unit || 'piece'}`;
        const existing = itemMap.get(key);
        if (existing) {
          existing.qty = roundStockQty(existing.qty + Number(it.qty || 0));
          existing.total += it.totalPrice;
          existing.billCount += 1;
        } else {
          itemMap.set(key, {
            name: it.name,
            qty: roundStockQty(Number(it.qty || 0)),
            unit: it.unit,
            total: it.totalPrice,
            billCount: 1,
          });
        }
      });
    });

    return {
      dayInvoices,
      totalSales,
      totalPaid,
      totalDue,
      totalProfit,
      totalPieces,
      soldItems: Array.from(itemMap.values()),
    };
  }, [invoices, selectedDate]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header (Matches Screenshot 4) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-full hover:bg-white border border-transparent hover:border-[#EFE3E4] cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 text-[#1F1214]" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-[#1F1214]">
              {lang === 'bn' ? 'বিক্রির সামারি ও রিপোর্ট' : 'Sales Summary & Report'}
            </h2>
            <div className="flex items-center gap-2 text-xs text-[#7D6669]">
              <span>{formatShortDateTag(selectedDate, lang)}</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && onChangeDate(e.target.value)}
                className="text-xs border border-[#EFE3E4] rounded px-1.5 py-0.5 bg-white"
              />
            </div>
          </div>
        </div>

        {dayData.dayInvoices.length > 0 && (
          <button
            onClick={() => onOpenInvoice(dayData.dayInvoices[0])}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs sm:text-sm font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{lang === 'bn' ? 'PDF ইনভয়েস' : 'PDF Invoice'}</span>
          </button>
        )}
      </div>

      {/* Maroon Summary Hero Card (Matches Screenshot 4) */}
      <section className="rounded-3xl bg-gradient-to-br from-[#680710] via-[#8C0D18] to-[#A61724] text-white p-6 shadow-md space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm text-white/85 mb-1">{t.todayTotalSales}</div>
            <div className="text-3xl sm:text-4xl font-extrabold tabular-nums">
              {formatMoney(dayData.totalSales, lang)}
            </div>
          </div>
          <span className="px-3.5 py-1.5 rounded-full bg-white/15 text-xs font-bold tabular-nums">
            {formatCount(dayData.dayInvoices.length, lang)}
            {lang === 'bn' ? 'টি ইনভয়েস' : ' Invoices'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-4">
          <div>
            <div className="text-xs text-white/75">{lang === 'bn' ? 'নগদ / আদায়' : 'Cash / Collected'}</div>
            <div className="text-lg sm:text-xl font-extrabold text-[#4ADE80] tabular-nums">
              {formatMoney(dayData.totalPaid, lang)}
            </div>
          </div>
          <div>
            <div className="text-xs text-white/75">{t.due}</div>
            <div className="text-lg sm:text-xl font-extrabold text-white tabular-nums">
              {formatMoney(dayData.totalDue, lang)}
            </div>
          </div>
          <div>
            <div className="text-xs text-white/75">{lang === 'bn' ? 'মোট পণ্য' : 'Total Qty'}</div>
            <div className="text-lg sm:text-xl font-extrabold text-white tabular-nums">
              {formatCount(dayData.totalPieces, lang)} {t.pcs}
            </div>
          </div>
        </div>

        {isOwner && (
          <div className="rounded-2xl bg-black/20 px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-medium text-white/90">
              {dayData.totalProfit < 0
                ? lang === 'bn'
                  ? 'এই দিনের মোট লস'
                  : 'Total Loss'
                : lang === 'bn'
                ? 'এই দিনের মোট লাভ'
                : 'Total Profit'}
            </span>
            <span
              className={`text-lg font-extrabold tabular-nums ${
                dayData.totalProfit < 0 ? 'text-[#FCA5A5]' : 'text-[#4ADE80]'
              }`}
            >
              {formatMoney(Math.abs(dayData.totalProfit), lang)}
            </span>
          </div>
        )}

        {dayData.dayInvoices.length > 0 && (
          <button
            onClick={() => onOpenInvoice(dayData.dayInvoices[0])}
            className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-[#FAF0F1] text-[#8C0D18] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>
              {lang === 'bn'
                ? `সবগুলো ইনভয়েস PDF আকারে দেখুন (${formatCount(dayData.dayInvoices.length, lang)}টি)`
                : `View Invoices as PDF (${dayData.dayInvoices.length})`}
            </span>
          </button>
        )}
      </section>

      {/* What Was Sold Table (কী কী বিক্রি হয়েছে) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#1F1214]">
            {lang === 'bn'
              ? `কী কী বিক্রি হয়েছে (${formatCount(dayData.soldItems.length, lang)}টি পণ্য)`
              : `Items Sold (${dayData.soldItems.length})`}
          </h3>
          <button
            onClick={onNewSale}
            className="inline-flex items-center gap-1 text-sm font-bold text-[#8C0D18] hover:underline cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'নতুন বিক্রি' : 'New Sale'}</span>
          </button>
        </div>

        <div className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FCE7E9] text-[#8C0D18] text-xs font-bold">
                <th className="py-3 px-4 w-12">#</th>
                <th className="py-3 px-4">{lang === 'bn' ? 'পণ্যের বিবরণ' : 'Item Description'}</th>
                <th className="py-3 px-4 text-center">{lang === 'bn' ? 'পরিমাণ' : 'Qty'}</th>
                <th className="py-3 px-4 text-right">{t.total}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E9EA] text-sm">
              {dayData.soldItems.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[#7D6669]">
                    {lang === 'bn' ? 'কোনো পণ্য বিক্রি হয়নি।' : 'No items sold on this date.'}
                  </td>
                </tr>
              ) : (
                dayData.soldItems.map((it, idx) => (
                  <tr key={it.name}>
                    <td className="py-3.5 px-4 text-[#7D6669] font-semibold tabular-nums">
                      {idx + 1}.
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#1F1214]">{it.name}</div>
                      <div className="text-xs text-[#7D6669]">
                        {formatCount(it.billCount, lang)}
                        {lang === 'bn' ? 'টি বিলে বিক্রি' : ' bill(s)'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center font-bold text-[#8C0D18] tabular-nums">
                      {formatQtyWithUnit(it.qty, it.unit, lang)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-extrabold text-[#1F1214] tabular-nums">
                      {formatMoney(it.total, lang)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {dayData.soldItems.length > 0 && (
              <tfoot>
                <tr className="bg-[#FDF8F8] border-t border-[#EFE3E4] font-extrabold text-sm">
                  <td colSpan={2} className="py-3.5 px-4 text-[#1F1214]">
                    {lang === 'bn' ? 'সর্বমোট বিক্রি' : 'Total Sales'}
                  </td>
                  <td className="py-3.5 px-4 text-center text-[#8C0D18] tabular-nums">
                    {formatCount(dayData.totalPieces, lang)} {t.pcs}
                  </td>
                  <td className="py-3.5 px-4 text-right text-[#8C0D18] tabular-nums">
                    {formatMoney(dayData.totalSales, lang)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Invoices List for Selected Day */}
      <section className="space-y-3">
        <h3 className="text-lg font-bold text-[#1F1214]">
          {lang === 'bn'
            ? `বিক্রির ইনভয়েসমূহ (${formatCount(dayData.dayInvoices.length, lang)}টি)`
            : `Sales Invoices (${dayData.dayInvoices.length})`}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {dayData.dayInvoices.map((inv) => {
            const summary = getInvoiceProductSummary(inv, lang);
            const isLoss = inv.profit < 0;
            return (
              <button
                key={inv.id}
                onClick={() => onOpenInvoice(inv)}
                className="bg-white border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-4 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-base font-bold text-[#1F1214] truncate">
                    {summary.title}
                    {summary.extraCount > 0 && (
                      <span className="ml-1.5 text-xs font-semibold text-[#8C0D18]">
                        +{formatCount(summary.extraCount, lang)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono-num text-[#7D6669]">
                    {inv.invoiceNo} · {inv.customerName}
                  </div>
                  <div className="text-xs text-[#7D6669]">{inv.customerPhone || inv.paymentMethod}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-extrabold text-[#1F1214] tabular-nums">
                    {formatMoney(inv.grandTotal, lang)}
                  </div>
                  {isOwner && (
                    <div
                      className={`text-xs font-bold tabular-nums ${
                        isLoss ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {isLoss
                        ? `${lang === 'bn' ? 'লস' : 'Loss'}: ${formatMoney(Math.abs(inv.profit), lang)}`
                        : `${lang === 'bn' ? 'লাভ' : 'Profit'}: ${formatMoney(inv.profit, lang)}`}
                    </div>
                  )}
                  <div className="text-[11px] font-semibold text-[#8C0D18]">
                    {lang === 'bn' ? 'মেমো দেখুন →' : 'View Memo →'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
