import React, { useEffect, useState } from 'react';
import { X, Download, Printer, Loader2 } from 'lucide-react';
import { Language, ShopSettings, StockInvoice } from '../types';
import {
  formatCount,
  formatMoney,
  formatUnitLabel,
  roundStockQty,
  toBnDigits,
} from '../data/translations';
import { downloadStockInvoicePdf } from '../services/pdfInvoiceService';
import { printStockInvoice } from '../services/printInvoiceService';

interface StockInvoiceModalProps {
  invoice: StockInvoice | null;
  onClose: () => void;
  shopSettings: ShopSettings;
  lang: Language;
  autoPrint?: boolean;
  onAutoPrintHandled?: () => void;
}

export const StockInvoiceModal: React.FC<StockInvoiceModalProps> = ({
  invoice,
  onClose,
  shopSettings,
  lang,
  autoPrint = false,
  onAutoPrintHandled,
}) => {
  const [a4Mode, setA4Mode] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handlePrint = () => {
    if (!invoice) return;
    printStockInvoice(invoice, shopSettings, lang, a4Mode);
  };

  useEffect(() => {
    if (!invoice || !autoPrint) return;
    const timer = window.setTimeout(() => {
      printStockInvoice(invoice, shopSettings, lang, a4Mode);
      onAutoPrintHandled?.();
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice, autoPrint, onAutoPrintHandled]);

  if (!invoice) return null;

  const displayLang: Language = lang;
  const isEn = displayLang === 'en';
  const totalQty = roundStockQty(invoice.items.reduce((s, it) => s + Number(it.qty || 0), 0));

  const statusLabel = {
    paid: isEn ? 'Paid' : 'পরিশোধিত',
    partial: isEn ? 'Partial' : 'আংশিক পরিশোধ',
    due: isEn ? 'Due' : 'বাকি',
  }[invoice.paymentStatus];

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadStockInvoicePdf(invoice, shopSettings, displayLang);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col overflow-y-auto print-only-container">
      {/* Top Bar */}
      <div className="no-print bg-[#52050B] text-white px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold truncate">
              {invoice.items[0]?.productName || invoice.invoiceNo}
              {invoice.items.length > 1
                ? ` +${formatCount(invoice.items.length - 1, lang)}`
                : ''}
            </div>
            <div className="text-[11px] text-white/75 font-mono-num truncate">
              {invoice.invoiceNo} · {lang === 'bn' ? 'স্টক ক্রয় / সাপ্লায়ার ইনভয়েস' : 'Stock Purchase Invoice'}
            </div>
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
          >
            {downloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{lang === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF'}</span>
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

      {/* Sheet */}
      <div className="print-paper-wrap flex-1 py-6 px-3 sm:px-6 flex flex-col items-center">
        <div
          className={`print-invoice-sheet bg-white w-full ${
            a4Mode ? 'max-w-[794px]' : 'max-w-[560px]'
          } rounded-2xl shadow-2xl border border-[#E5D8D9] overflow-hidden flex flex-col justify-between`}
        >
          <div>
            <div className="p-5 sm:p-7 space-y-5">
              {/* Shop Header */}
              <div className="flex items-start justify-between gap-4 border-b border-[#EFE3E4] pb-4">
                <div className="min-w-0">
                  <h3 className="text-xl font-extrabold text-[#1F1214] truncate">{shopSettings.shopName}</h3>
                  <div className="text-xs sm:text-sm text-[#4B393B] font-mono-num">
                    {shopSettings.phone}
                    {shopSettings.address ? ` · ${shopSettings.address}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <div className="inline-block px-3 py-0.5 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] text-[11px] font-bold">
                    {isEn ? 'STOCK PURCHASE INVOICE' : 'স্টক ক্রয় ইনভয়েস'}
                  </div>
                  <div className="text-xs text-[#7D6669]">
                    {isEn ? 'Status' : 'অবস্থা'}:{' '}
                    <span
                      className={`font-extrabold ${
                        invoice.dueAmount <= 0
                          ? 'text-emerald-700'
                          : invoice.paidAmount > 0
                          ? 'text-amber-700'
                          : 'text-red-600'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Supplier & Invoice Meta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#E5D8D9] rounded-xl overflow-hidden text-sm">
                <div className="p-3.5 bg-[#FCFAFA] sm:border-r border-b sm:border-b-0 border-[#E5D8D9] space-y-0.5">
                  <div className="text-xs font-medium text-[#7D6669]">
                    {isEn ? 'Supplier' : 'সাপ্লায়ার / সরবরাহকারী'}
                  </div>
                  <div className="font-extrabold text-[#1F1214] text-base">
                    {invoice.supplierName}
                  </div>
                  <div className="text-xs text-[#4B393B] font-mono-num">
                    {invoice.supplierPhone || '-'}
                    {invoice.supplierAddress ? ` · ${invoice.supplierAddress}` : ''}
                  </div>
                </div>

                <div className="p-3.5 bg-white space-y-1">
                  <div className="font-bold text-[#8C0D18] font-mono-num text-sm">
                    {invoice.invoiceNo}
                  </div>
                  <div className="text-xs text-[#4B393B] font-mono-num">
                    {isEn ? `Purchase Date: ${invoice.purchaseDate}` : `ক্রয়ের তারিখ: ${invoice.purchaseDate}`}
                  </div>
                  <div className="text-xs font-bold text-[#4B393B]">
                    {isEn ? 'Payment' : 'পেমেন্ট'}: {invoice.paymentMethod}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-[#E5D8D9] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#FDE8EA] text-[#8C0D18] text-xs font-bold border-b border-[#F3CFD3]">
                      <th className="py-2.5 px-3 w-12">{isEn ? 'SL' : 'নং'}</th>
                      <th className="py-2.5 px-3">{isEn ? 'Product' : 'পণ্যের নাম'}</th>
                      <th className="py-2.5 px-3 text-center">{isEn ? 'Qty' : 'পরিমাণ'}</th>
                      <th className="py-2.5 px-3 text-right">{isEn ? 'Purchase Rate' : 'ক্রয় দর'}</th>
                      <th className="py-2.5 px-3 text-right">{isEn ? 'Total' : 'মোট'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE3E4]">
                    {invoice.items.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="py-3 px-3 text-[#8C0D18] font-bold tabular-nums">
                          {isEn ? idx + 1 : toBnDigits(idx + 1)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#1F1214]">{it.productName}</div>
                          {(() => {
                            const specParts = [
                              it.brand,
                              it.model,
                              it.color ? `${isEn ? 'Color' : 'কালার'}: ${it.color}` : '',
                              it.ram || it.rom ? [it.ram, it.rom].filter(Boolean).join('/') : '',
                              it.imeiOrSerial ? `IMEI/SN: ${it.imeiOrSerial}` : '',
                              it.sku ? `SKU: ${it.sku}` : '',
                            ].filter(Boolean);
                            return specParts.length > 0 ? (
                              <div className="text-xs text-[#6B5B5D] mt-0.5">
                                {specParts.join(' · ')}
                              </div>
                            ) : null;
                          })()}
                        </td>
                        <td className="py-3 px-3 text-center font-semibold tabular-nums">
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

              {/* Totals */}
              <div
                className={`${
                  a4Mode ? 'sm:w-[320px] sm:ml-auto' : 'w-full'
                } border border-[#E5D8D9] rounded-xl p-4 space-y-2 text-sm bg-[#FCFAFA]`}
              >
                <div className="flex justify-between text-[#4B393B]">
                  <span>{isEn ? 'Total Items & Qty' : 'মোট আইটেম ও পরিমাণ'}</span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {isEn
                      ? `${invoice.items.length} Items · ${formatCount(totalQty, 'en')}`
                      : `${toBnDigits(invoice.items.length)}টি পণ্য • ${formatCount(totalQty, 'bn')}`}
                  </span>
                </div>
                <div className="flex justify-between text-[#4B393B]">
                  <span>{isEn ? 'Subtotal' : 'মোট ক্রয় মূল্য'}</span>
                  <span className="font-bold tabular-nums">
                    {formatMoney(invoice.subtotal, displayLang)}
                  </span>
                </div>
                {invoice.discount > 0 && (
                  <div className="flex justify-between text-[#4B393B]">
                    <span>{isEn ? 'Discount' : 'ডিসকাউন্ট'}</span>
                    <span className="font-bold text-[#8C0D18] tabular-nums">
                      -{formatMoney(invoice.discount, displayLang)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-[#E5D8D9] text-base font-extrabold text-[#8C0D18]">
                  <span>{isEn ? 'Total Purchase' : 'সর্বমোট বিল'}</span>
                  <span className="tabular-nums text-lg">
                    {formatMoney(invoice.totalAmount, displayLang)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-emerald-700">
                  <span>{isEn ? 'Paid' : 'পরিশোধিত'}</span>
                  <span className="tabular-nums">{formatMoney(invoice.paidAmount, displayLang)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>{isEn ? 'Due' : 'বাকি'}</span>
                  <span
                    className={`tabular-nums ${
                      invoice.dueAmount > 0 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(invoice.dueAmount, displayLang)}
                  </span>
                </div>
              </div>

              {invoice.notes && (
                <div className="text-xs text-[#4B393B] bg-[#FAF7F7] border border-[#EFE3E4] rounded-xl p-3">
                  <strong>{isEn ? 'Notes:' : 'নোট:'}</strong> {invoice.notes}
                </div>
              )}
            </div>
          </div>

          {/* Signatures */}
          <div className="px-6 sm:px-8 pb-6 pt-12 space-y-6">
            <div className="grid grid-cols-2 gap-8 text-center text-xs text-[#6B5B5D]">
              <div className="border-t border-[#B8A5A7] pt-2">
                {isEn ? 'Supplier Signature' : 'সাপ্লায়ারের স্বাক্ষর'}
              </div>
              <div className="border-t border-[#B8A5A7] pt-2">
                {isEn ? 'Authorized Receiver' : 'গ্রহীতার স্বাক্ষর'}
              </div>
            </div>
            <div className="text-center text-[11px] text-[#8E7B7D]">
              {shopSettings.shopName}
              {shopSettings.phone ? ` · ${shopSettings.phone}` : ''}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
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
