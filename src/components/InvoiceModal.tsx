import React, { useEffect, useState } from 'react';
import { X, Download, Printer, Share2, MessageCircle, Check, Loader2 } from 'lucide-react';
import { Language, SaleInvoice, ShopSettings } from '../types';
import {
  formatCount,
  formatMoney,
  formatUnitLabel,
  getInvoiceProductSummary,
  roundStockQty,
  toBnDigits,
} from '../data/translations';
import { downloadSaleInvoicePdf } from '../services/pdfInvoiceService';
import { printSaleInvoice } from '../services/printInvoiceService';

interface InvoiceModalProps {
  invoice: SaleInvoice | null;
  onClose: () => void;
  shopSettings: ShopSettings;
  lang: Language;
  isOwner?: boolean;
  autoPrint?: boolean;
  onAutoPrintHandled?: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice,
  onClose,
  shopSettings,
  lang,
  isOwner = false,
  autoPrint = false,
  onAutoPrintHandled,
}) => {
  const [a4Mode, setA4Mode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handlePrint = () => {
    if (!invoice) return;
    printSaleInvoice(invoice, shopSettings, lang, a4Mode);
  };

  useEffect(() => {
    if (!invoice || !autoPrint) return;
    const timer = window.setTimeout(() => {
      printSaleInvoice(invoice, shopSettings, lang, a4Mode);
      onAutoPrintHandled?.();
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice, autoPrint, onAutoPrintHandled]);

  if (!invoice) return null;

  const isEnA4 = lang === 'en';
  const displayLang: Language = lang;
  const totalQty = roundStockQty(invoice.items.reduce((s, it) => s + Number(it.qty || 0), 0));

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadSaleInvoicePdf(invoice, shopSettings, displayLang);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const whatsappText = encodeURIComponent(
    `*${shopSettings.shopName}*\n` +
      (shopSettings.phone ? `Phone: ${shopSettings.phone}\n` : '') +
      `Invoice: ${invoice.invoiceNo}\n` +
      `Date: ${invoice.saleDate}\n` +
      `Customer: ${invoice.customerName} (${invoice.customerPhone || '-'})\n` +
      `Items:\n` +
      invoice.items
        .map(
          (it, i) =>
            `${i + 1}. ${it.name} x${it.qty} ${formatUnitLabel(it.unit, 'en')} = ৳${it.totalPrice.toLocaleString()}`
        )
        .join('\n') +
      `\nGrand Total: ৳${invoice.grandTotal.toLocaleString()}\n` +
      `Paid: ৳${invoice.paidAmount.toLocaleString()} | Due: ৳${invoice.dueAmount.toLocaleString()}`
  );

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(decodeURIComponent(whatsappText));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col overflow-y-auto print-only-container">
      {/* Top App Bar (Hidden on Print) */}
      <div className="no-print bg-[#52050B] text-white px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/15 cursor-pointer"
            aria-label="Close invoice"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            {(() => {
              const summary = getInvoiceProductSummary(invoice, lang);
              return (
                <>
                  <div className="text-sm sm:text-base font-bold truncate">
                    {summary.title}
                    {summary.extraCount > 0
                      ? ` +${formatCount(summary.extraCount, lang)}`
                      : ''}
                  </div>
                  <div className="text-[11px] text-white/75 font-mono-num truncate">
                    {invoice.invoiceNo} · {lang === 'bn' ? 'ক্যাশ মেমো / ইনভয়েস' : 'Cash Memo / Invoice'}
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setA4Mode(!a4Mode)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
              a4Mode
                ? 'bg-white text-[#8C0D18] border-white'
                : 'bg-transparent text-white border-white/40 hover:bg-white/10'
            }`}
          >
            {lang === 'bn' ? 'A4 ইনভয়েস' : 'A4 Format'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            title={lang === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF'}
          >
            {downloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="p-2 rounded-full bg-amber-300 text-[#1F1214] hover:bg-amber-200 cursor-pointer"
            title={lang === 'bn' ? 'প্রিন্ট' : 'Print'}
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Paper Container */}
      <div className="print-paper-wrap flex-1 py-6 px-3 sm:px-6 flex flex-col items-center">
        <div
          className={`print-invoice-sheet bg-white w-full ${
            a4Mode ? 'max-w-[794px]' : 'max-w-[540px]'
          } rounded-2xl shadow-2xl border border-[#E5D8D9] overflow-hidden flex flex-col justify-between`}
        >
          <div>
            <div className="p-5 sm:p-7 space-y-5">
              {/* Shop Identity */}
              <div className="flex items-center justify-between gap-4 border-b border-[#EFE3E4] pb-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 rounded-2xl border border-[#EFE3E4] bg-[#FCF9F9] flex items-center justify-center shrink-0 overflow-hidden">
                    {shopSettings.logoUrl ? (
                      <img
                        src={shopSettings.logoUrl}
                        alt={shopSettings.shopName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#8C0D18] text-white font-extrabold text-sm flex items-center justify-center">
                        {shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xl font-extrabold text-[#1F1214] truncate">
                      {shopSettings.shopName}
                    </h3>
                    <div className="text-xs sm:text-sm text-[#4B393B] font-mono-num">
                      {isEnA4 ? `Ph: ${shopSettings.phone}` : shopSettings.phone}
                      {shopSettings.address ? ` · ${shopSettings.address}` : ''}
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] text-[11px] font-bold shrink-0">
                  {isEnA4 ? 'CASH MEMO / INVOICE' : 'ক্যাশ মেমো / ইনভয়েস'}
                </span>
              </div>

              {/* Customer & Invoice Meta Box (2 Columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#E5D8D9] rounded-xl overflow-hidden text-sm">
                <div className="p-3.5 bg-[#FCFAFA] sm:border-r border-b sm:border-b-0 border-[#E5D8D9] space-y-0.5">
                  <div className="text-xs font-medium text-[#7D6669]">
                    {isEnA4 ? 'Customer' : 'কাস্টমার'}
                  </div>
                  <div className="font-extrabold text-[#1F1214] text-base">
                    {invoice.customerName}
                  </div>
                  <div className="text-xs text-[#4B393B] font-mono-num">
                    {isEnA4
                      ? `Phone: ${invoice.customerPhone || '-'}`
                      : invoice.customerPhone || '-'}
                  </div>
                </div>

                <div className="p-3.5 bg-white space-y-1">
                  <div className="font-bold text-[#8C0D18] font-mono-num text-sm">
                    {isEnA4 ? `No: ${invoice.invoiceNo}` : invoice.invoiceNo}
                  </div>
                  <div className="text-xs text-[#4B393B] font-mono-num">
                    {isEnA4 ? `Date: ${invoice.saleDate}` : `তারিখ: ${invoice.saleDate}`}
                  </div>
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] text-[11px] font-bold">
                      {invoice.paymentMethod}
                    </span>
                  </div>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border border-[#E5D8D9] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#FDE8EA] text-[#8C0D18] text-xs font-bold border-b border-[#F3CFD3]">
                      <th className="py-2.5 px-3 w-12">{isEnA4 ? 'SL' : 'নং'}</th>
                      <th className="py-2.5 px-3">{isEnA4 ? 'Item' : 'পণ্যের নাম'}</th>
                      <th className="py-2.5 px-3 text-center">{isEnA4 ? 'Qty' : 'পরিমাণ'}</th>
                      <th className="py-2.5 px-3 text-right">{isEnA4 ? 'Rate' : 'দর'}</th>
                      <th className="py-2.5 px-3 text-right">{isEnA4 ? 'Total' : 'মোট'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE3E4]">
                    {invoice.items.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="py-3 px-3 text-[#8C0D18] font-bold tabular-nums">
                          {isEnA4 ? idx + 1 : toBnDigits(idx + 1)}
                        </td>
                        <td className="py-3 px-3 font-bold text-[#1F1214]">{it.name}</td>
                        <td className="py-3 px-3 text-center font-semibold text-[#1F1214] tabular-nums">
                          {formatCount(it.qty, displayLang)} {formatUnitLabel(it.unit, displayLang)}
                        </td>
                        <td className="py-3 px-3 text-right text-[#4B393B] tabular-nums">
                          {formatMoney(it.unitPrice, displayLang)}
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-[#1F1214] tabular-nums">
                          {formatMoney(it.totalPrice, displayLang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Card */}
              <div
                className={`${
                  a4Mode ? 'sm:w-[320px] sm:ml-auto' : 'w-full'
                } border border-[#E5D8D9] rounded-xl p-4 space-y-2 text-sm bg-[#FCFAFA]`}
              >
                <div className="flex justify-between text-[#4B393B]">
                  <span>{isEnA4 ? 'Total Items & Qty' : 'মোট আইটেম ও পরিমাণ'}</span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {isEnA4
                      ? `${invoice.items.length} Items · ${formatCount(totalQty, 'en')}`
                      : `${toBnDigits(invoice.items.length)}টি পণ্য • ${formatCount(totalQty, 'bn')}`}
                  </span>
                </div>
                <div className="flex justify-between text-[#4B393B]">
                  <span>{isEnA4 ? 'Subtotal' : 'মোট মূল্য'}</span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {formatMoney(invoice.subtotal, displayLang)}
                  </span>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex justify-between text-[#4B393B]">
                    <span>{isEnA4 ? 'Discount' : 'ডিসকাউন্ট'}</span>
                    <span className="font-bold text-[#8C0D18] tabular-nums">
                      -{formatMoney(invoice.discount, displayLang)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-center pt-2 border-t border-[#E5D8D9] text-base font-extrabold text-[#8C0D18]">
                  <span>{isEnA4 ? 'Grand Total' : 'সর্বমোট বিল'}</span>
                  <span className="tabular-nums text-lg">
                    {formatMoney(invoice.grandTotal, displayLang)}
                  </span>
                </div>

                <div className="flex justify-between font-bold text-emerald-700">
                  <span>{isEnA4 ? 'Paid' : 'পরিশোধিত'}</span>
                  <span className="tabular-nums">
                    {formatMoney(invoice.paidAmount, displayLang)}
                  </span>
                </div>

                <div className="flex justify-between font-bold text-[#4B393B]">
                  <span>{isEnA4 ? 'Due' : 'বাকি'}</span>
                  <span
                    className={`tabular-nums ${
                      invoice.dueAmount > 0 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(invoice.dueAmount, displayLang)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Signatures & Footer */}
          <div className="px-6 sm:px-8 pb-6 pt-12 space-y-6">
            <div className="grid grid-cols-2 gap-8 text-center text-xs text-[#6B5B5D]">
              <div className="border-t border-[#B8A5A7] pt-2">
                {isEnA4 ? 'Customer Signature' : 'ক্রেতার স্বাক্ষর'}
              </div>
              <div className="border-t border-[#B8A5A7] pt-2">
                {isEnA4 ? 'Seller Signature' : 'বিক্রেতার স্বাক্ষর'}
              </div>
            </div>
            <div className="text-center text-[11px] text-[#8E7B7D]">
              {isEnA4
                ? 'Thank you for your business!'
                : 'আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ'}
            </div>
          </div>
        </div>

        {/* Owner-only Screen Breakdown (NEVER printed on customer invoice) */}
        {isOwner && (() => {
          const itemsCost = invoice.items.reduce(
            (s, it) => s + (Number(it.purchasePrice) || 0) * (Number(it.qty) || 0),
            0
          );
          const totalBuy = invoice.totalCost > 0 ? invoice.totalCost : itemsCost;
          const totalSell = invoice.grandTotal;
          const netProfit =
            invoice.profit !== 0 || totalBuy <= 0 ? invoice.profit : totalSell - totalBuy;
          const isLoss = netProfit < 0;
          return (
            <div className="no-print w-full max-w-[540px] mt-4 bg-white border border-[#EFE3E4] rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#4B393B]">
                  {lang === 'bn'
                    ? 'কেনা, বিক্রি ও লাভ/লসের হিসাব (প্রিন্টে দেখাবে না)'
                    : 'Cost, Sell & Profit Summary (Screen only)'}
                </span>
                <span
                  className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full tabular-nums ${
                    isLoss ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {isLoss
                    ? `${lang === 'bn' ? 'লস' : 'Loss'}: ${formatMoney(Math.abs(netProfit), lang)}`
                    : `${lang === 'bn' ? 'লাভ' : 'Profit'}: ${formatMoney(netProfit, lang)}`}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] p-2.5">
                  <div className="text-[11px] text-[#7D6669]">
                    {lang === 'bn' ? 'মোট বিক্রি' : 'Total Sell'}
                  </div>
                  <div className="text-sm font-extrabold text-[#1F1214] tabular-nums">
                    {formatMoney(totalSell, lang)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] p-2.5">
                  <div className="text-[11px] text-[#7D6669]">
                    {lang === 'bn' ? 'কেনা প্রাইস' : 'Buy Cost'}
                  </div>
                  <div className="text-sm font-extrabold text-[#1F1214] tabular-nums">
                    {formatMoney(totalBuy, lang)}
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-2.5 ${
                    isLoss ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div className="text-[11px] text-[#4B393B]">
                    {isLoss
                      ? lang === 'bn'
                        ? 'মোট লস'
                        : 'Total Loss'
                      : lang === 'bn'
                      ? 'মোট লাভ'
                      : 'Total Profit'}
                  </div>
                  <div
                    className={`text-sm font-extrabold tabular-nums ${
                      isLoss ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(Math.abs(netProfit), lang)}
                  </div>
                </div>
              </div>

              {invoice.items.length > 0 && (
                <div className="divide-y divide-[#F3E9EA] text-xs pt-1">
                  {invoice.items.map((it, i) => {
                    const lineBuy = (Number(it.purchasePrice) || 0) * (Number(it.qty) || 1);
                    const lineSell =
                      it.totalPrice > 0
                        ? it.totalPrice
                        : (Number(it.unitPrice) || 0) * (Number(it.qty) || 1);
                    const lineDiff = lineBuy > 0 ? lineSell - lineBuy : 0;
                    const lineLoss = lineDiff < 0;
                    return (
                      <div key={it.id || i} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1F1214] truncate">{it.name}</span>
                        <span className="text-[11px] text-[#7D6669] tabular-nums shrink-0">
                          {lang === 'bn' ? 'কেনা' : 'Buy'} {formatMoney(lineBuy, lang)} ·{' '}
                          {lang === 'bn' ? 'বিক্রি' : 'Sell'} {formatMoney(lineSell, lang)} ·{' '}
                          <strong className={lineLoss ? 'text-red-600' : 'text-emerald-700'}>
                            {lineLoss ? `-${formatMoney(Math.abs(lineDiff), lang)}` : formatMoney(lineDiff, lang)}
                          </strong>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Bottom 4 Action Buttons */}
        <div className="no-print w-full max-w-[540px] mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="py-3 px-4 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-65 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            {downloadingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {downloadingPdf
                ? lang === 'bn'
                  ? 'PDF তৈরি হচ্ছে...'
                  : 'Generating...'
                : lang === 'bn'
                ? 'PDF ডাউনলোড'
                : 'Download PDF'}
            </span>
          </button>

          <a
            href={`https://wa.me/${invoice.customerPhone.replace(/\D/g, '')}?text=${whatsappText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="py-3 px-4 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{lang === 'bn' ? 'হোয়াটসঅ্যাপ' : 'WhatsApp'}</span>
          </a>

          <button
            type="button"
            onClick={handleCopySummary}
            className="py-3 px-4 rounded-full bg-white border border-[#E7D7D8] text-[#8C0D18] hover:bg-[#FDF0F1] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
            <span>
              {copied
                ? lang === 'bn'
                  ? 'কপি হয়েছে'
                  : 'Copied'
                : lang === 'bn'
                ? 'কপি / শেয়ার'
                : 'Copy / Share'}
            </span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="py-3 px-4 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>{lang === 'bn' ? 'প্রিন্ট (A4)' : 'Print (A4)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
