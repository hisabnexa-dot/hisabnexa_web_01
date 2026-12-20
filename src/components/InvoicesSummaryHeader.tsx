import React, { useMemo } from 'react';
import { FileText, Receipt } from 'lucide-react';
import { Language, NavTab, SaleInvoice, StockInvoice } from '../types';
import { formatCount, formatMoney } from '../data/translations';

interface InvoicesSummaryHeaderProps {
  lang: Language;
  activeSection: 'stock-invoices' | 'sales-invoices';
  onSwitchSection: (tab: NavTab) => void;
  salesInvoices: SaleInvoice[];
  stockInvoices: StockInvoice[];
  isOwner?: boolean;
}

export const InvoicesSummaryHeader: React.FC<InvoicesSummaryHeaderProps> = ({
  lang,
  activeSection,
  onSwitchSection,
  salesInvoices,
  stockInvoices,
  isOwner = false,
}) => {
  const summary = useMemo(() => {
    const totalSalesAmount = salesInvoices.reduce((s, inv) => s + (inv.grandTotal || 0), 0);
    const totalProfit = salesInvoices.reduce((s, inv) => s + (inv.profit || 0), 0);
    const totalStockAmount = stockInvoices.reduce((s, inv) => s + (inv.totalAmount || 0), 0);
    return {
      totalSalesAmount,
      totalProfit,
      salesCount: salesInvoices.length,
      totalStockAmount,
      stockCount: stockInvoices.length,
    };
  }, [salesInvoices, stockInvoices]);

  return (
    <div className="space-y-4">
      {/* Key Invoice Metrics */}
      <div className={`grid grid-cols-2 ${isOwner ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3`}>
        <button
          type="button"
          onClick={() => onSwitchSection('sales-invoices')}
          className={`bg-white border rounded-2xl p-4 text-left transition-colors cursor-pointer ${
            activeSection === 'sales-invoices'
              ? 'border-[#8C0D18]'
              : 'border-[#EFE3E4] hover:border-[#8C0D18]'
          }`}
        >
          <div className="text-xs text-[#7D6669] mb-1">
            {lang === 'bn' ? 'মোট বিক্রি ইনভয়েস পরিমাণ' : 'Total Sales Invoices Amount'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#8C0D18] tabular-nums">
            {formatMoney(summary.totalSalesAmount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSwitchSection('sales-invoices')}
          className={`bg-white border rounded-2xl p-4 text-left transition-colors cursor-pointer ${
            activeSection === 'sales-invoices'
              ? 'border-[#8C0D18]'
              : 'border-[#EFE3E4] hover:border-[#8C0D18]'
          }`}
        >
          <div className="text-xs text-[#7D6669] mb-1">
            {lang === 'bn' ? 'মোট বিক্রি ইনভয়েস সংখ্যা' : 'Total Sales Invoices Count'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatCount(summary.salesCount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSwitchSection('stock-invoices')}
          className={`bg-white border rounded-2xl p-4 text-left transition-colors cursor-pointer ${
            activeSection === 'stock-invoices'
              ? 'border-[#8C0D18]'
              : 'border-[#EFE3E4] hover:border-[#8C0D18]'
          }`}
        >
          <div className="text-xs text-[#7D6669] mb-1">
            {lang === 'bn' ? 'মোট স্টক ক্রয় পরিমাণ' : 'Total Stock Purchase Amount'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatMoney(summary.totalStockAmount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSwitchSection('stock-invoices')}
          className={`bg-white border rounded-2xl p-4 text-left transition-colors cursor-pointer ${
            activeSection === 'stock-invoices'
              ? 'border-[#8C0D18]'
              : 'border-[#EFE3E4] hover:border-[#8C0D18]'
          }`}
        >
          <div className="text-xs text-[#7D6669] mb-1">
            {lang === 'bn' ? 'মোট স্টক ক্রয় ইনভয়েস' : 'Total Stock Invoices Count'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatCount(summary.stockCount, lang)}
          </div>
        </button>

        {isOwner && (
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 text-left">
            <div className="text-xs text-[#7D6669] mb-1">
              {summary.totalProfit < 0
                ? lang === 'bn'
                  ? 'মোট লস'
                  : 'Total Loss'
                : lang === 'bn'
                ? 'মোট লাভ'
                : 'Total Profit'}
            </div>
            <div
              className={`text-lg sm:text-xl font-extrabold tabular-nums ${
                summary.totalProfit < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatMoney(Math.abs(summary.totalProfit), lang)}
            </div>
          </div>
        )}
      </div>

      {/* Dedicated Section Switcher */}
      <div className="inline-flex items-center gap-1.5 p-1 bg-white rounded-xl border border-[#EFE3E4]">
        <button
          type="button"
          onClick={() => onSwitchSection('stock-invoices')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
            activeSection === 'stock-invoices'
              ? 'bg-[#8C0D18] text-white'
              : 'text-[#4B393B] hover:bg-[#FAF5F5]'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>{lang === 'bn' ? 'স্টক ইনভয়েস (ক্রয়)' : 'Stock Invoices'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSwitchSection('sales-invoices')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
            activeSection === 'sales-invoices'
              ? 'bg-[#8C0D18] text-white'
              : 'text-[#4B393B] hover:bg-[#FAF5F5]'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>{lang === 'bn' ? 'বিক্রি ইনভয়েস (কাস্টমার)' : 'Sales Invoices'}</span>
        </button>
      </div>
    </div>
  );
};
