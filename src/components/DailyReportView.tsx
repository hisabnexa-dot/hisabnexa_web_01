import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Printer,
  FileDown,
  ChevronDown,
  ChevronUp,
  FileText,
  Wallet,
  Plus,
} from 'lucide-react';
import {
  ActiveSession,
  Expense,
  Language,
  Product,
  SaleInvoice,
  ShopSettings,
  StockInvoice,
} from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatExpenseCategory,
  formatMoney,
  getInvoiceProductSummary,
  getTodayISO,
  roundMoney,
  shiftISODate,
} from '../data/translations';
import {
  DailyReportPrintData,
  printDailyReport,
} from '../services/printInvoiceService';
import { CalendarDatePicker } from './CalendarDatePicker';

interface DailyReportViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  products: Product[];
  invoices: SaleInvoice[];
  stockInvoices: StockInvoice[];
  expenses: Expense[];
  session: ActiveSession;
  shopSettings: ShopSettings;
  onBack: () => void;
  onOpenInvoice: (invoice: SaleInvoice, autoPrint?: boolean) => void;
  onOpenStockInvoice: (invoice: StockInvoice, autoPrint?: boolean) => void;
  onOpenAddExpense: () => void;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  invoices,
  expenses,
  session,
  shopSettings,
  onBack,
  onOpenInvoice,
  onOpenAddExpense,
}) => {
  const isOwner = session.role === 'owner';
  const todayISO = getTodayISO();
  const yesterdayISO = shiftISODate(todayISO, -1);
  const [showDetails, setShowDetails] = useState(false);

  const report = useMemo(() => {
    const dailySalesInvoices = invoices
      .filter((inv) => inv.saleDate === selectedDate)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const totalSales = roundMoney(
      dailySalesInvoices.reduce((s, inv) => s + (inv.grandTotal || 0), 0)
    );
    const totalSalesPaid = roundMoney(
      dailySalesInvoices.reduce((s, inv) => s + (inv.paidAmount || 0), 0)
    );
    const totalSalesDue = roundMoney(
      dailySalesInvoices.reduce((s, inv) => s + Math.max(0, inv.dueAmount || 0), 0)
    );

    // Product costing (COGS) for sold items
    const totalProductCost = roundMoney(
      dailySalesInvoices.reduce((s, inv) => {
        const storedCost = Number(inv.totalCost) || 0;
        if (storedCost > 0) return s + storedCost;
        const itemCost = inv.items.reduce(
          (cSum, it) => cSum + (Number(it.purchasePrice) || 0) * (Number(it.qty) || 0),
          0
        );
        if (itemCost > 0) return s + itemCost;
        const fallbackCost = Math.max(0, (inv.grandTotal || 0) - (inv.profit || 0));
        return s + fallbackCost;
      }, 0)
    );

    // Exact Profit & Loss from invoices
    const grossProfit = roundMoney(
      dailySalesInvoices.reduce((s, inv) => s + (inv.profit > 0 ? inv.profit : 0), 0)
    );
    const grossLoss = roundMoney(
      dailySalesInvoices.reduce((s, inv) => s + (inv.profit < 0 ? Math.abs(inv.profit) : 0), 0)
    );

    // Daily shop expenses
    const dailyExpenses = expenses
      .filter((e) => e.expenseDate === selectedDate)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const totalExpenses = roundMoney(
      dailyExpenses.reduce((s, e) => s + (e.amount || 0), 0)
    );

    // Net Result: মোট বিক্রি − পণ্যের কস্টিং − দৈনিক খরচ (same as দৈনিক লাভ − দৈনিক লস − দৈনিক খরচ)
    const netResult = roundMoney(totalSales - totalProductCost - totalExpenses);
    const cashAfterExpense = roundMoney(totalSalesPaid - totalExpenses);

    const printData: DailyReportPrintData = {
      date: selectedDate,
      salesInvoices: dailySalesInvoices,
      expenses: dailyExpenses,
      totalSales,
      totalSalesPaid,
      totalSalesDue,
      totalProductCost,
      totalExpenses,
      grossProfit,
      grossLoss,
      netResult,
      cashAfterExpense,
    };

    return {
      dailySalesInvoices,
      dailyExpenses,
      totalSales,
      totalSalesPaid,
      totalSalesDue,
      totalProductCost,
      totalExpenses,
      grossProfit,
      grossLoss,
      netResult,
      cashAfterExpense,
      printData,
    };
  }, [invoices, expenses, selectedDate]);

  const handlePrintPdf = () => {
    printDailyReport(report.printData, shopSettings, lang, isOwner);
  };

  const formattedDate = formatDisplayDate(selectedDate, lang);
  const reportNo = `DR-${selectedDate.replace(/-/g, '')}`;

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-xl bg-white border border-[#EFE3E4] hover:border-[#8C0D18] text-[#3D2C2E] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#1F1214] truncate">
              {lang === 'bn' ? 'ডেইলি রিপোর্ট' : 'Daily Report'}
            </h2>
            <p className="text-xs text-[#7D6669] truncate font-mono-num">{reportNo}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePrintPdf}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-bold cursor-pointer shadow-xs whitespace-nowrap"
        >
          <FileDown className="w-4 h-4" />
          <Printer className="w-4 h-4" />
          <span>{lang === 'bn' ? 'PDF / প্রিন্ট' : 'PDF / Print'}</span>
        </button>
      </div>

      {/* Date Filter Bar */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeDate(shiftISODate(selectedDate, -1))}
            className="p-2 rounded-xl hover:bg-[#FAF0F1] border border-[#EFE3E4] text-[#3D2C2E] cursor-pointer"
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4.5 h-4.5" />
          </button>

          <CalendarDatePicker
            lang={lang}
            value={selectedDate}
            label={formattedDate}
            onChange={onChangeDate}
            align="left"
          />

          <button
            type="button"
            onClick={() => onChangeDate(shiftISODate(selectedDate, 1))}
            className="p-2 rounded-xl hover:bg-[#FAF0F1] border border-[#EFE3E4] text-[#3D2C2E] cursor-pointer"
            aria-label="Next day"
          >
            <ChevronRight className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeDate(todayISO)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              selectedDate === todayISO
                ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                : 'bg-white text-[#4B393B] border-[#E7D7D8] hover:bg-[#FAF0F1]'
            }`}
          >
            {lang === 'bn' ? 'আজকে' : 'Today'}
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(yesterdayISO)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              selectedDate === yesterdayISO
                ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                : 'bg-white text-[#4B393B] border-[#E7D7D8] hover:bg-[#FAF0F1]'
            }`}
          >
            {lang === 'bn' ? 'গতকাল' : 'Yesterday'}
          </button>
        </div>
      </div>

      {/* Single Clean Invoice-Style Daily Report Sheet */}
      <section className="bg-white border border-[#E5D8D9] rounded-3xl overflow-hidden shadow-sm">
        {/* Clean Invoice Header */}
        <div className="bg-white px-5 py-4 border-b border-[#EFE3E4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl border border-[#EFE3E4] bg-[#FCF9F9] text-[#8C0D18] font-extrabold text-base flex items-center justify-center shrink-0 overflow-hidden">
              {shopSettings.logoUrl ? (
                <img
                  src={shopSettings.logoUrl}
                  alt={shopSettings.shopName}
                  className="w-full h-full object-cover"
                />
              ) : (
                shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-base sm:text-lg text-[#1F1214] leading-tight truncate">
                {shopSettings.shopName}
              </div>
              <div className="text-[11px] sm:text-xs text-[#4B393B] truncate font-mono-num">
                {shopSettings.phone}
                {shopSettings.address ? ` · ${shopSettings.address}` : ''}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xs font-extrabold px-3 py-1 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18]">
              {lang === 'bn' ? 'ডেইলি রিপোর্ট' : 'DAILY REPORT'}
            </div>
            <div className="text-[11px] text-[#7D6669] mt-1">{formattedDate}</div>
          </div>
        </div>

        {/* Clean Statement Ledger Lines */}
        <div className="p-5 sm:p-7 space-y-1">
          {/* 1. মোট বিক্রি */}
          <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F3E9EA]">
            <div>
              <div className="text-sm sm:text-base font-bold text-[#1F1214]">
                {lang === 'bn' ? 'মোট বিক্রি' : 'Total Sales'}
              </div>
              <div className="text-[11px] text-[#7D6669]">
                {formatCount(report.dailySalesInvoices.length, lang)}{' '}
                {lang === 'bn' ? 'টি বিক্রির বিল' : 'sales invoices'}
              </div>
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-[#1F1214] tabular-nums">
              {formatMoney(report.totalSales, lang)}
            </div>
          </div>

          {isOwner ? (
            <>
              {/* 2. পণ্যের মোট কস্টিং */}
              <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F3E9EA]">
                <div>
                  <div className="text-sm sm:text-base font-bold text-[#1F1214]">
                    {lang === 'bn' ? 'পণ্যের মোট কস্টিং (কেনা মূল্য)' : 'Total Product Cost'}
                  </div>
                  <div className="text-[11px] text-[#7D6669]">
                    {lang === 'bn' ? 'বিক্রিত পণ্যের ক্রয় মূল্য' : 'Cost of goods sold'}
                  </div>
                </div>
                <div className="text-lg sm:text-xl font-bold text-[#4B393B] tabular-nums">
                  {formatMoney(report.totalProductCost, lang)}
                </div>
              </div>

              {/* 3. দৈনিক খরচ */}
              <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F3E9EA]">
                <div>
                  <div className="text-sm sm:text-base font-bold text-[#1F1214]">
                    {lang === 'bn' ? 'দৈনিক খরচ' : 'Daily Expenses'}
                  </div>
                  <div className="text-[11px] text-[#7D6669]">
                    {formatCount(report.dailyExpenses.length, lang)}{' '}
                    {lang === 'bn' ? 'টি খরচের এন্ট্রি (চা-নাস্তা ও অন্যান্য)' : 'expense entries'}
                  </div>
                </div>
                <div className="text-lg sm:text-xl font-bold text-orange-700 tabular-nums">
                  {report.totalExpenses > 0 ? '-' : ''}
                  {formatMoney(report.totalExpenses, lang)}
                </div>
              </div>

              {/* 4. দৈনিক লাভ */}
              <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F3E9EA]">
                <div className="text-sm sm:text-base font-bold text-emerald-800">
                  {lang === 'bn' ? 'দৈনিক লাভ' : 'Daily Profit'}
                </div>
                <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums">
                  {formatMoney(report.grossProfit, lang)}
                </div>
              </div>

              {/* 5. দৈনিক লস */}
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div className="text-sm sm:text-base font-bold text-red-700">
                  {lang === 'bn' ? 'দৈনিক লস' : 'Daily Loss'}
                </div>
                <div className="text-lg sm:text-xl font-extrabold text-red-600 tabular-nums">
                  {report.grossLoss > 0 ? '-' : ''}
                  {formatMoney(report.grossLoss, lang)}
                </div>
              </div>

              {/* Solid Divider Line ("একটা টান") */}
              <div className="border-t-2 border-[#1F1214] my-2" />

              {/* 6. মোট নিট লাভ / ফলাফল */}
              <div
                className={`rounded-2xl px-4 py-4 flex items-center justify-between gap-4 mt-2 ${
                  report.netResult >= 0
                    ? 'bg-emerald-50 border border-emerald-200'
                    : 'bg-red-50 border border-red-200'
                }`}
              >
                <div>
                  <div
                    className={`text-base sm:text-lg font-extrabold ${
                      report.netResult >= 0 ? 'text-emerald-900' : 'text-red-900'
                    }`}
                  >
                    {report.netResult >= 0
                      ? lang === 'bn'
                        ? 'মোট নিট লাভ'
                        : 'Total Net Profit'
                      : lang === 'bn'
                      ? 'মোট নিট লস'
                      : 'Total Net Loss'}
                  </div>
                  <div
                    className={`text-[11px] font-medium ${
                      report.netResult >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {lang === 'bn'
                      ? 'মোট বিক্রি − কস্টিং − দৈনিক খরচ'
                      : 'Total Sales − Cost − Daily Expenses'}
                  </div>
                </div>
                <div
                  className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${
                    report.netResult >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {report.netResult < 0 ? '-' : ''}
                  {formatMoney(Math.abs(report.netResult), lang)}
                </div>
              </div>

              {/* Compact Cash/Due Footer Row */}
              <div className="pt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#6B5B5D] tabular-nums">
                <span>
                  {lang === 'bn' ? 'নগদ আদায়:' : 'Cash Collected:'}{' '}
                  <strong className="text-emerald-700">
                    {formatMoney(report.totalSalesPaid, lang)}
                  </strong>
                </span>
                <span>
                  {lang === 'bn' ? 'আজকের বাকি:' : "Today's Due:"}{' '}
                  <strong className={report.totalSalesDue > 0 ? 'text-red-600' : 'text-emerald-700'}>
                    {formatMoney(report.totalSalesDue, lang)}
                  </strong>
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F3E9EA]">
                <div className="text-sm sm:text-base font-bold text-emerald-800">
                  {lang === 'bn' ? 'নগদ আদায়' : 'Cash Collected'}
                </div>
                <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums">
                  {formatMoney(report.totalSalesPaid, lang)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F3E9EA]">
                <div className="text-sm sm:text-base font-bold text-red-700">
                  {lang === 'bn' ? 'আজকের বাকি' : "Today's Due"}
                </div>
                <div className="text-lg sm:text-xl font-extrabold text-red-600 tabular-nums">
                  {formatMoney(report.totalSalesDue, lang)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div className="text-sm sm:text-base font-bold text-[#1F1214]">
                  {lang === 'bn' ? 'দৈনিক খরচ' : 'Daily Expenses'}
                </div>
                <div className="text-lg sm:text-xl font-bold text-orange-700 tabular-nums">
                  {report.totalExpenses > 0 ? '-' : ''}
                  {formatMoney(report.totalExpenses, lang)}
                </div>
              </div>

              <div className="border-t-2 border-[#1F1214] my-2" />

              <div className="rounded-2xl px-4 py-4 bg-[#FDF0F1] border border-[#EED3D5] flex items-center justify-between gap-4 mt-2">
                <div className="text-base sm:text-lg font-extrabold text-[#8C0D18]">
                  {lang === 'bn' ? 'খরচ বাদে নগদ' : 'Cash After Expenses'}
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-[#8C0D18] tabular-nums">
                  {report.cashAfterExpense < 0 ? '-' : ''}
                  {formatMoney(Math.abs(report.cashAfterExpense), lang)}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Signature Preview */}
        <div className="px-5 sm:px-7 pb-5 flex items-center justify-between gap-3 text-[11px] text-[#7D6669]">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center gap-1.5 font-bold text-[#8C0D18] hover:underline cursor-pointer"
          >
            <span>
              {showDetails
                ? lang === 'bn'
                  ? 'বিস্তারিত তালিকা লুকান'
                  : 'Hide Breakdown'
                : lang === 'bn'
                ? `বিস্তারিত তালিকা দেখুন (বিক্রি ${formatCount(report.dailySalesInvoices.length, lang)} · খরচ ${formatCount(report.dailyExpenses.length, lang)})`
                : `View Breakdown (${report.dailySalesInvoices.length} sales · ${report.dailyExpenses.length} expenses)`}
            </span>
            {showDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAddExpense}
            className="inline-flex items-center gap-1 font-bold text-orange-700 hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'খরচ যোগ করুন' : 'Add Expense'}</span>
          </button>
        </div>
      </section>

      {/* Optional Expandable Detailed Lists */}
      {showDetails && (
        <div className="space-y-4">
          {/* Sales List */}
          <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 py-3 bg-[#FDF0F1] border-b border-[#EFE3E4] flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-[#8C0D18]">
                <FileText className="w-4 h-4" />
                {lang === 'bn' ? 'আজকের বিক্রির তালিকা' : "Today's Sales"}
              </span>
              <span className="text-sm font-extrabold text-[#1F1214] tabular-nums">
                {formatMoney(report.totalSales, lang)}
              </span>
            </div>
            {report.dailySalesInvoices.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#7D6669]">
                {lang === 'bn' ? 'কোনো বিক্রি নেই।' : 'No sales.'}
              </div>
            ) : (
              <div className="divide-y divide-[#F3E9EA]">
                {report.dailySalesInvoices.map((inv) => {
                  const summary = getInvoiceProductSummary(inv, lang);
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => onOpenInvoice(inv, false)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FFF7F7] text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1F1214] truncate">
                          {summary.title}
                          {summary.extraCount > 0 && (
                            <span className="ml-1 text-xs text-[#8C0D18]">
                              +{formatCount(summary.extraCount, lang)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7D6669] truncate">
                          <span className="font-mono-num">{inv.invoiceNo}</span> · {inv.customerName}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-[#1F1214] tabular-nums">
                          {formatMoney(inv.grandTotal, lang)}
                        </div>
                        {isOwner && (
                          <div
                            className={`text-[11px] font-semibold tabular-nums ${
                              inv.profit < 0 ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {inv.profit < 0
                              ? `${lang === 'bn' ? 'লস' : 'Loss'}: ${formatMoney(Math.abs(inv.profit), lang)}`
                              : `${lang === 'bn' ? 'লাভ' : 'Profit'}: ${formatMoney(inv.profit, lang)}`}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Expenses List */}
          <section className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 py-3 bg-orange-50 border-b border-orange-200/70 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-orange-900">
                <Wallet className="w-4 h-4" />
                {lang === 'bn' ? 'আজকের খরচের তালিকা' : "Today's Expenses"}
              </span>
              <span className="text-sm font-extrabold text-orange-800 tabular-nums">
                {formatMoney(report.totalExpenses, lang)}
              </span>
            </div>
            {report.dailyExpenses.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#7D6669]">
                {lang === 'bn' ? 'কোনো খরচ নেই।' : 'No expenses.'}
              </div>
            ) : (
              <div className="divide-y divide-[#F3E9EA]">
                {report.dailyExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1F1214] truncate">{ex.name}</div>
                      <div className="text-[11px] text-[#7D6669] truncate">
                        {formatExpenseCategory(ex.category, lang)}
                        {ex.description ? ` · ${ex.description}` : ''}
                      </div>
                    </div>
                    <div className="text-sm font-extrabold text-orange-700 tabular-nums shrink-0">
                      {formatMoney(ex.amount, lang)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
