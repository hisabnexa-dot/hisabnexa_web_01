import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Loader2, Printer, X } from 'lucide-react';
import { Language } from '../types';
import {
  clearActivePrintRoot,
  PRINT_FALLBACK_EVENT,
  PrintFallbackPayload,
} from '../services/printInvoiceService';
import { downloadSaleInvoicePdf, downloadStockInvoicePdf } from '../services/pdfInvoiceService';

interface PrintFallbackModalProps {
  lang: Language;
}

export const PrintFallbackModal: React.FC<PrintFallbackModalProps> = ({ lang }) => {
  const [payload, setPayload] = useState<PrintFallbackPayload | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    const handleFallback = (ev: Event) => {
      const customEv = ev as CustomEvent<PrintFallbackPayload>;
      if (!customEv.detail) return;
      setPayload((prev) => {
        if (prev?.htmlBlobUrl) {
          try {
            URL.revokeObjectURL(prev.htmlBlobUrl);
          } catch {
            // ignore
          }
        }
        return customEv.detail;
      });
    };

    window.addEventListener(PRINT_FALLBACK_EVENT, handleFallback);
    return () => {
      window.removeEventListener(PRINT_FALLBACK_EVENT, handleFallback);
    };
  }, []);

  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleClose = (delayRevokeMs = 0) => {
    const urlToRevoke = payload?.htmlBlobUrl;
    if (urlToRevoke) {
      const revoke = () => {
        try {
          URL.revokeObjectURL(urlToRevoke);
        } catch {
          // ignore
        }
      };
      if (delayRevokeMs > 0) {
        window.setTimeout(revoke, delayRevokeMs);
      } else {
        revoke();
      }
    }
    setPayload(null);
    clearActivePrintRoot();
  };

  if (!payload) return null;

  const isBn = lang === 'bn';
  const hasPdfExport = Boolean(payload.saleInvoice || payload.stockInvoice);

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      if (payload.saleInvoice) {
        await downloadSaleInvoicePdf(
          payload.saleInvoice,
          payload.shopSettings,
          payload.displayLang
        );
      } else if (payload.stockInvoice) {
        await downloadStockInvoicePdf(
          payload.stockInvoice,
          payload.shopSettings,
          payload.displayLang
        );
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const currentAppUrl = typeof window !== 'undefined' ? window.location.href : '#';

  return (
    <div
      className="no-print fixed inset-0 z-[80] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => handleClose()}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#E5D8D9] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#8C0D18] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-amber-300 text-[#1F1214] flex items-center justify-center shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {isBn ? 'প্রিন্ট অপশন' : 'Print Options'}
              </h3>
              <p className="text-[11px] text-white/80 font-mono-num truncate">
                {payload.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleClose()}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <p className="text-sm text-[#4B393B] leading-relaxed">
            {isBn
              ? 'এই প্রিভিউ উইন্ডোর নিরাপত্তা কারণে ব্রাউজার সরাসরি প্রিন্ট পপ-আপ ব্লক করেছে। নিচের যেকোনো বাটনে ক্লিক করে সাথে সাথে প্রিন্ট করুন:'
              : 'This preview window blocks direct print pop-ups. Use any button below to print immediately:'}
          </p>

          <div className="space-y-2.5">
            {/* Open standalone printable A4 sheet in a new browser tab */}
            <a
              href={payload.htmlBlobUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleClose(5000)}
              className="w-full py-3 px-4 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <Printer className="w-4 h-4" />
              <span>
                {isBn ? 'নতুন ট্যাবে প্রিন্ট করুন (A4)' : 'Open Print Page (A4)'}
              </span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>

            {/* Download PDF (for sale/stock invoices) or standalone printable HTML */}
            {hasPdfExport ? (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-65 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {downloadingPdf
                    ? isBn
                      ? 'PDF তৈরি হচ্ছে...'
                      : 'Generating PDF...'
                    : isBn
                    ? 'PDF ডাউনলোড করে প্রিন্ট করুন'
                    : 'Download PDF to Print'}
                </span>
              </button>
            ) : (
              <a
                href={payload.htmlBlobUrl}
                download={`${payload.fileName}.html`}
                className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>
                  {isBn
                    ? 'প্রিন্ট ফাইল ডাউনলোড করুন (.html)'
                    : 'Download Printable File (.html)'}
                </span>
              </a>
            )}

            {/* Open full app outside embedded preview */}
            <a
              href={currentAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-xl bg-white border border-[#E5D8D9] hover:bg-[#FDF0F1] text-[#8C0D18] font-bold text-sm flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>
                {isBn
                  ? 'অ্যাপটি নতুন ব্রাউজার ট্যাবে খুলুন'
                  : 'Open App in New Browser Tab'}
              </span>
            </a>
          </div>

          <div className="rounded-xl bg-[#FAF7F7] border border-[#EFE3E4] px-3.5 py-2.5 text-xs text-[#6B5B5D] text-center">
            {isBn ? (
              <>
                কীবোর্ড থেকে সরাসরি <strong className="text-[#1F1214]">Ctrl + P</strong>{' '}
                (Mac: <strong className="text-[#1F1214]">⌘ + P</strong>) চাপলেও এই
                ইনভয়েসটি পরিষ্কার A4 পেজে প্রিন্ট হবে।
              </>
            ) : (
              <>
                Or press <strong className="text-[#1F1214]">Ctrl + P</strong> (Mac:{' '}
                <strong className="text-[#1F1214]">⌘ + P</strong>) to print this clean A4
                sheet directly.
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
