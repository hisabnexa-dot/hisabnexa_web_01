import { Expense, Language, SaleInvoice, ShopSettings, StockInvoice } from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatExpenseCategory,
  formatMoney,
  formatUnitLabel,
  getInvoiceProductSummary,
  roundStockQty,
  toBnDigits,
} from '../data/translations';

export const PRINT_FALLBACK_EVENT = 'hn-print-blocked';

export interface PrintFallbackPayload {
  title: string;
  fileName: string;
  kind: 'sale' | 'stock' | 'daily-report';
  htmlBlobUrl: string;
  saleInvoice?: SaleInvoice;
  stockInvoice?: StockInvoice;
  shopSettings: ShopSettings;
  displayLang: Language;
}

let activeCleanupFn: (() => void) | null = null;

export function clearActivePrintRoot(): void {
  if (activeCleanupFn) {
    activeCleanupFn();
    return;
  }
  const prevRoot = document.getElementById('hn-print-root');
  if (prevRoot && prevRoot.parentNode) {
    prevRoot.parentNode.removeChild(prevRoot);
  }
  document.body.classList.remove('hn-print-active');
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeImageUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^(https?:|data:image\/|\/)/i.test(trimmed)) return escapeHtml(trimmed);
  return '';
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function sanitizeFileName(raw: string): string {
  return (raw || 'invoice')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'invoice';
}

function buildStandalonePrintHtml(
  title: string,
  styles: string,
  bodyHtml: string,
  displayLang: Language
): string {
  const isEn = displayLang === 'en';
  const printBtnLabel = isEn ? 'Print (A4)' : 'প্রিন্ট করুন (A4)';
  const hintText = isEn
    ? 'If the print dialog did not open automatically, click Print or press Ctrl+P.'
    : 'প্রিন্ট উইন্ডো না খুললে ডানপাশের বাটনে ক্লিক করুন বা Ctrl+P চাপুন।';

  return `<!doctype html>
<html lang="${isEn ? 'en' : 'bn'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      background: #F4EEEE;
      font-family: 'Plus Jakarta Sans', 'Hind Siliguri', system-ui, -apple-system, sans-serif;
    }
    .hn-standalone-bar {
      position: sticky;
      top: 0;
      z-index: 100;
      background: #52050B;
      color: #FFFFFF;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
    }
    .hn-standalone-hint {
      font-size: 13px;
      font-weight: 600;
      opacity: 0.92;
    }
    .hn-standalone-print-btn {
      background: #FCD34D;
      color: #1F1214;
      border: 0;
      border-radius: 999px;
      padding: 9px 20px;
      font-size: 14px;
      font-weight: 800;
      cursor: pointer;
      white-space: nowrap;
    }
    .hn-standalone-print-btn:hover { background: #FDE68A; }
    #hn-print-root {
      display: block !important;
      padding: 20px 12px 36px;
    }
    @media print {
      html, body { background: #FFFFFF !important; }
      .hn-standalone-bar { display: none !important; }
      #hn-print-root { padding: 0 !important; }
    }
    ${styles}
  </style>
</head>
<body>
  <div class="hn-standalone-bar">
    <span class="hn-standalone-hint">${escapeHtml(hintText)}</span>
    <button type="button" class="hn-standalone-print-btn" onclick="window.focus(); window.print();">${escapeHtml(printBtnLabel)}</button>
  </div>
  <div id="hn-print-root">
    <div class="hn-print-wrap">${bodyHtml}</div>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try {
          window.focus();
          window.print();
        } catch (e) {}
      }, 250);
    });
  </script>
</body>
</html>`;
}

function dispatchFallback(
  title: string,
  styles: string,
  bodyHtml: string,
  meta: Omit<PrintFallbackPayload, 'title' | 'fileName' | 'htmlBlobUrl'>
): void {
  const standaloneHtml = buildStandalonePrintHtml(title, styles, bodyHtml, meta.displayLang);
  const blob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
  const htmlBlobUrl = URL.createObjectURL(blob);
  const payload: PrintFallbackPayload = {
    ...meta,
    title,
    fileName: sanitizeFileName(title),
    htmlBlobUrl,
  };
  window.dispatchEvent(new CustomEvent<PrintFallbackPayload>(PRINT_FALLBACK_EVENT, { detail: payload }));
}

function printHtmlDocument(
  title: string,
  styles: string,
  bodyHtml: string,
  meta: Omit<PrintFallbackPayload, 'title' | 'fileName' | 'htmlBlobUrl'>
): boolean {
  clearActivePrintRoot();

  const root = document.createElement('div');
  root.id = 'hn-print-root';

  const styleEl = document.createElement('style');
  styleEl.textContent = styles;

  const contentEl = document.createElement('div');
  contentEl.className = 'hn-print-wrap';
  contentEl.innerHTML = bodyHtml;

  root.appendChild(styleEl);
  root.appendChild(contentEl);
  document.body.appendChild(root);

  const prevTitle = document.title;
  if (title) document.title = title;
  document.body.classList.add('hn-print-active');

  let cleaned = false;
  let printEventFired = false;
  let safetyTimer = 0;
  let detectTimer = 0;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(safetyTimer);
    window.clearTimeout(detectTimer);
    document.body.classList.remove('hn-print-active');
    if (title) document.title = prevTitle;
    if (root.parentNode) root.parentNode.removeChild(root);
    window.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('afterprint', onAfterPrint);
    if (activeCleanupFn === cleanup) activeCleanupFn = null;
  };

  const onBeforePrint = () => {
    printEventFired = true;
  };

  const onAfterPrint = () => {
    printEventFired = true;
    cleanup();
  };

  activeCleanupFn = cleanup;
  window.addEventListener('beforeprint', onBeforePrint);
  window.addEventListener('afterprint', onAfterPrint);

  const inIframe = isRunningInIframe();
  let callThrew = false;
  const startMs = Date.now();

  try {
    // Call window.print() synchronously inside the user's click gesture
    window.focus();
    window.print();
  } catch {
    callThrew = true;
  }

  const elapsedMs = Date.now() - startMs;

  if (callThrew) {
    // Keep #hn-print-root active so Ctrl+P still prints the clean A4 sheet
    dispatchFallback(title, styles, bodyHtml, meta);
    return false;
  }

  // If inside an embedded iframe (like AI Studio Preview), browsers silently block window.print()
  // when the host iframe sandbox omits allow-modals. Detect that and show the fallback print sheet.
  if (inIframe && !printEventFired && elapsedMs < 50) {
    detectTimer = window.setTimeout(() => {
      const mediaPrinting =
        typeof window.matchMedia === 'function' && window.matchMedia('print').matches;
      if (!printEventFired && !mediaPrinting && !cleaned) {
        // Keep #hn-print-root mounted so Ctrl+P prints only the clean A4 sheet
        dispatchFallback(title, styles, bodyHtml, meta);
      }
    }, 220);
  } else {
    // Normal browser tab: clean up after afterprint, or generous safety timer when not printing
    safetyTimer = window.setTimeout(() => {
      const mediaPrinting =
        typeof window.matchMedia === 'function' && window.matchMedia('print').matches;
      if (!mediaPrinting) cleanup();
    }, 60000);
  }

  return true;
}

function buildBaseStyles(a4Mode: boolean): string {
  const maxW = a4Mode ? '794px' : '560px';
  return `
    @page { size: A4; margin: 10mm; }
    #hn-print-root, #hn-print-root * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    #hn-print-root .hn-print-wrap {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #1F1214;
      font-family: 'Plus Jakarta Sans', 'Hind Siliguri', 'Noto Sans Bengali', system-ui, -apple-system, sans-serif;
    }
    #hn-print-root .sheet {
      width: 100%;
      max-width: ${maxW};
      margin: 0 auto;
      border: 1px solid #E5D8D9;
      border-radius: 12px;
      overflow: hidden;
      background: #ffffff;
    }
    #hn-print-root .ribbon {
      background: #8C0D18;
      color: #ffffff;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    #hn-print-root .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 16px; }
    #hn-print-root .brand-logo {
      width: 28px; height: 28px; border-radius: 6px; background: #ffffff; color: #8C0D18;
      display: inline-flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; overflow: hidden;
    }
    #hn-print-root .brand-logo img { width: 100%; height: 100%; object-fit: cover; }
    #hn-print-root .badge {
      background: rgba(255,255,255,0.18);
      border-radius: 999px;
      padding: 4px 12px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }
    #hn-print-root .body { padding: 22px 26px; }
    #hn-print-root .shop-row {
      display: flex; align-items: center; justify-content: space-between; gap: 16px;
      border-bottom: 1px solid #EFE3E4; padding-bottom: 14px; margin-bottom: 16px;
    }
    #hn-print-root .shop-left { display: flex; align-items: center; gap: 14px; }
    #hn-print-root .shop-avatar {
      width: 52px; height: 52px; border-radius: 12px; border: 1px solid #EFE3E4; background: #FCF9F9;
      display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0;
      font-weight: 800; color: #8C0D18; font-size: 18px;
    }
    #hn-print-root .shop-avatar img { width: 100%; height: 100%; object-fit: cover; }
    #hn-print-root .shop-name { font-size: 20px; font-weight: 800; margin: 0; color: #1F1214; }
    #hn-print-root .shop-meta { font-size: 12px; color: #4B393B; margin-top: 2px; }
    #hn-print-root .meta-grid {
      display: grid; grid-template-columns: 1fr 1fr;
      border: 1px solid #E5D8D9; border-radius: 10px; overflow: hidden; margin-bottom: 16px;
    }
    #hn-print-root .meta-cell { padding: 12px 14px; font-size: 12px; }
    #hn-print-root .meta-cell.left { background: #FCFAFA; border-right: 1px solid #E5D8D9; }
    #hn-print-root .meta-label { color: #7D6669; font-weight: 600; font-size: 11px; margin-bottom: 2px; }
    #hn-print-root .meta-title { font-size: 15px; font-weight: 800; color: #1F1214; }
    #hn-print-root .inv-no { font-weight: 800; color: #8C0D18; font-size: 13px; }
    #hn-print-root .pill {
      display: inline-block; margin-top: 4px; padding: 2px 10px; border-radius: 999px;
      background: #FDF0F1; border: 1px solid #EED3D5; color: #8C0D18; font-size: 10px; font-weight: 700;
    }
    #hn-print-root table { width: 100%; border-collapse: collapse; border: 1px solid #E5D8D9; border-radius: 10px; overflow: hidden; font-size: 12.5px; }
    #hn-print-root thead tr { background: #FDE8EA; color: #8C0D18; }
    #hn-print-root th { padding: 9px 10px; font-size: 11.5px; font-weight: 700; border-bottom: 1px solid #F3CFD3; }
    #hn-print-root td { padding: 10px; border-bottom: 1px solid #EFE3E4; vertical-align: top; }
    #hn-print-root tbody tr:last-child td { border-bottom: 0; }
    #hn-print-root .sl { color: #8C0D18; font-weight: 700; width: 40px; }
    #hn-print-root .item-name { font-weight: 700; color: #1F1214; }
    #hn-print-root .item-sub { font-size: 11px; color: #6B5B5D; margin-top: 2px; }
    #hn-print-root .num { font-variant-numeric: tabular-nums; }
    #hn-print-root .right { text-align: right; }
    #hn-print-root .center { text-align: center; }
    #hn-print-root .totals {
      width: ${a4Mode ? '320px' : '100%'};
      margin: 16px 0 0 auto;
      border: 1px solid #E5D8D9; border-radius: 10px; background: #FCFAFA; padding: 12px 16px;
      font-size: 12.5px;
    }
    #hn-print-root .tot-row { display: flex; justify-content: space-between; padding: 3px 0; color: #4B393B; }
    #hn-print-root .tot-row strong { color: #1F1214; }
    #hn-print-root .tot-grand {
      display: flex; justify-content: space-between; align-items: center;
      border-top: 1px solid #E5D8D9; margin-top: 6px; padding-top: 8px;
      font-size: 15px; font-weight: 800; color: #8C0D18;
    }
    #hn-print-root .tot-paid { color: #15803D; font-weight: 700; }
    #hn-print-root .tot-due { color: #DC2626; font-weight: 700; }
    #hn-print-root .tot-ok { color: #15803D; font-weight: 700; }
    #hn-print-root .notes {
      margin-top: 14px; padding: 10px 12px; border-radius: 8px;
      background: #FAF7F7; border: 1px solid #EFE3E4; font-size: 11.5px; color: #4B393B;
    }
    #hn-print-root .signs {
      display: grid; grid-template-columns: 1fr 1fr; gap: 36px;
      padding: 46px 26px 16px; text-align: center; font-size: 11.5px; color: #6B5B5D;
    }
    #hn-print-root .sign-line { border-top: 1px solid #B8A5A7; padding-top: 6px; }
    #hn-print-root .footer { text-align: center; padding: 0 20px 16px; font-size: 10.5px; color: #8E7B7D; }
  `;
}

export function printSaleInvoice(
  invoice: SaleInvoice,
  shopSettings: ShopSettings,
  displayLang: Language,
  a4Mode = true
): boolean {
  const isEn = displayLang === 'en';
  const totalQty = roundStockQty(invoice.items.reduce((s, it) => s + Number(it.qty || 0), 0));
  const logoSrc = safeImageUrl(shopSettings.logoUrl);
  const logoMarkup = logoSrc
    ? `<img src="${logoSrc}" alt="${escapeHtml(shopSettings.shopName)}" />`
    : escapeHtml(shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase());

  const rowsHtml = invoice.items
    .map((it, idx) => {
      const subParts = [it.brand, it.model, it.variant].filter(Boolean).join(' · ');
      return `<tr>
        <td class="sl num">${isEn ? idx + 1 : toBnDigits(idx + 1)}</td>
        <td>
          <div class="item-name">${escapeHtml(it.name)}</div>
          ${subParts ? `<div class="item-sub">${escapeHtml(subParts)}</div>` : ''}
        </td>
        <td class="center num">${escapeHtml(formatCount(it.qty, displayLang))} ${escapeHtml(formatUnitLabel(it.unit, displayLang))}</td>
        <td class="right num">${escapeHtml(formatMoney(it.unitPrice, displayLang))}</td>
        <td class="right num"><strong>${escapeHtml(formatMoney(it.totalPrice, displayLang))}</strong></td>
      </tr>`;
    })
    .join('');

  const body = `
    <div class="sheet">
      <div class="body">
        <div class="shop-row">
          <div class="shop-left">
            <div class="shop-avatar">${logoMarkup}</div>
            <div>
              <h1 class="shop-name">${escapeHtml(shopSettings.shopName)}</h1>
              <div class="shop-meta">${escapeHtml(shopSettings.phone)}${shopSettings.address ? ` · ${escapeHtml(shopSettings.address)}` : ''}</div>
            </div>
          </div>
          <div class="right">
            <span class="pill" style="margin-top:0">${isEn ? 'CASH MEMO / INVOICE' : 'ক্যাশ মেমো / ইনভয়েস'}</span>
          </div>
        </div>
        <div class="meta-grid">
          <div class="meta-cell left">
            <div class="meta-label">${isEn ? 'Customer' : 'কাস্টমার'}</div>
            <div class="meta-title">${escapeHtml(invoice.customerName)}</div>
            <div class="shop-meta">${escapeHtml(invoice.customerPhone || '-')}</div>
          </div>
          <div class="meta-cell">
            <div class="inv-no">${escapeHtml(invoice.invoiceNo)}</div>
            <div class="shop-meta">${isEn ? 'Date' : 'তারিখ'}: ${escapeHtml(invoice.saleDate)}</div>
            <span class="pill">${escapeHtml(invoice.paymentMethod)}</span>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th class="sl">${isEn ? 'SL' : 'নং'}</th>
              <th style="text-align:left">${isEn ? 'Item' : 'পণ্যের নাম'}</th>
              <th class="center">${isEn ? 'Qty' : 'পরিমাণ'}</th>
              <th class="right">${isEn ? 'Rate' : 'দর'}</th>
              <th class="right">${isEn ? 'Total' : 'মোট'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="totals">
          <div class="tot-row"><span>${isEn ? 'Total Items & Qty' : 'মোট আইটেম ও পরিমাণ'}</span><strong class="num">${isEn ? `${invoice.items.length} Items · ${formatCount(totalQty, 'en')}` : `${toBnDigits(invoice.items.length)}টি পণ্য • ${formatCount(totalQty, 'bn')}`}</strong></div>
          <div class="tot-row"><span>${isEn ? 'Subtotal' : 'মোট মূল্য'}</span><strong class="num">${escapeHtml(formatMoney(invoice.subtotal, displayLang))}</strong></div>
          ${invoice.discount > 0 ? `<div class="tot-row"><span>${isEn ? 'Discount' : 'ডিসকাউন্ট'}</span><strong class="num">-${escapeHtml(formatMoney(invoice.discount, displayLang))}</strong></div>` : ''}
          <div class="tot-grand"><span>${isEn ? 'Grand Total' : 'সর্বমোট বিল'}</span><span class="num">${escapeHtml(formatMoney(invoice.grandTotal, displayLang))}</span></div>
          <div class="tot-row tot-paid"><span>${isEn ? 'Paid' : 'পরিশোধিত'}</span><span class="num">${escapeHtml(formatMoney(invoice.paidAmount, displayLang))}</span></div>
          <div class="tot-row ${invoice.dueAmount > 0 ? 'tot-due' : 'tot-ok'}"><span>${isEn ? 'Due' : 'বাকি'}</span><span class="num">${escapeHtml(formatMoney(invoice.dueAmount, displayLang))}</span></div>
        </div>
        ${invoice.notes ? `<div class="notes"><strong>${isEn ? 'Notes:' : 'নোট:'}</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
      </div>
      <div class="signs">
        <div class="sign-line">${isEn ? 'Customer Signature' : 'ক্রেতার স্বাক্ষর'}</div>
        <div class="sign-line">${isEn ? 'Seller Signature' : 'বিক্রেতার স্বাক্ষর'}</div>
      </div>
      <div class="footer">${isEn ? 'Thank you for your business!' : 'আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ'}</div>
    </div>
  `;

  return printHtmlDocument(invoice.invoiceNo, buildBaseStyles(a4Mode), body, {
    kind: 'sale',
    saleInvoice: invoice,
    shopSettings,
    displayLang,
  });
}

export function printStockInvoice(
  invoice: StockInvoice,
  shopSettings: ShopSettings,
  displayLang: Language,
  a4Mode = true
): boolean {
  const isEn = displayLang === 'en';
  const totalQty = roundStockQty(invoice.items.reduce((s, it) => s + Number(it.qty || 0), 0));
  const statusLabel = {
    paid: isEn ? 'Paid' : 'পরিশোধিত',
    partial: isEn ? 'Partial' : 'আংশিক পরিশোধ',
    due: isEn ? 'Due' : 'বাকি',
  }[invoice.paymentStatus];
  const logoSrc = safeImageUrl(shopSettings.logoUrl);
  const logoMarkup = logoSrc
    ? `<img src="${logoSrc}" alt="${escapeHtml(shopSettings.shopName)}" />`
    : escapeHtml(shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase());

  const rowsHtml = invoice.items
    .map((it, idx) => {
      const details = [
        it.brand,
        it.model,
        it.color ? `${isEn ? 'Color' : 'কালার'}: ${it.color}` : '',
        it.ram || it.rom ? [it.ram, it.rom].filter(Boolean).join('/') : '',
        it.imeiOrSerial ? `IMEI/SN: ${it.imeiOrSerial}` : '',
        it.sku ? `SKU: ${it.sku}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return `<tr>
        <td class="sl num">${isEn ? idx + 1 : toBnDigits(idx + 1)}</td>
        <td>
          <div class="item-name">${escapeHtml(it.productName)}</div>
          ${details ? `<div class="item-sub">${escapeHtml(details)}</div>` : ''}
        </td>
        <td class="center num">${escapeHtml(formatCount(it.qty, displayLang))} ${escapeHtml(formatUnitLabel(it.unit, displayLang))}</td>
        <td class="right num">${escapeHtml(formatMoney(it.unitPrice, displayLang))}</td>
        <td class="right num"><strong>${escapeHtml(formatMoney(it.totalPrice, displayLang))}</strong></td>
      </tr>`;
    })
    .join('');

  const body = `
    <div class="sheet">
      <div class="body">
        <div class="shop-row">
          <div class="shop-left">
            <div class="shop-avatar">${logoMarkup}</div>
            <div>
              <h1 class="shop-name">${escapeHtml(shopSettings.shopName)}</h1>
              <div class="shop-meta">${escapeHtml(shopSettings.phone)}${shopSettings.address ? ` · ${escapeHtml(shopSettings.address)}` : ''}</div>
            </div>
          </div>
          <div class="right">
            <span class="pill" style="margin-top:0;margin-bottom:4px">${isEn ? 'STOCK PURCHASE INVOICE' : 'স্টক ক্রয় ইনভয়েস'}</span>
            <div class="meta-label" style="margin-top:4px">${isEn ? 'Status' : 'অবস্থা'}: <strong style="color:${invoice.dueAmount <= 0 ? '#15803D' : invoice.paidAmount > 0 ? '#B45309' : '#DC2626'}">${escapeHtml(statusLabel)}</strong></div>
          </div>
        </div>
        <div class="meta-grid">
          <div class="meta-cell left">
            <div class="meta-label">${isEn ? 'Supplier' : 'সাপ্লায়ার / সরবরাহকারী'}</div>
            <div class="meta-title">${escapeHtml(invoice.supplierName)}</div>
            <div class="shop-meta">${escapeHtml(invoice.supplierPhone || '-')}${invoice.supplierAddress ? ` · ${escapeHtml(invoice.supplierAddress)}` : ''}</div>
          </div>
          <div class="meta-cell">
            <div class="inv-no">${escapeHtml(invoice.invoiceNo)}</div>
            <div class="shop-meta">${isEn ? 'Purchase Date' : 'ক্রয়ের তারিখ'}: ${escapeHtml(invoice.purchaseDate)}</div>
            <span class="pill">${escapeHtml(invoice.paymentMethod)}</span>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th class="sl">${isEn ? 'SL' : 'নং'}</th>
              <th style="text-align:left">${isEn ? 'Product & Details' : 'পণ্যের নাম ও বিবরণ'}</th>
              <th class="center">${isEn ? 'Qty' : 'পরিমাণ'}</th>
              <th class="right">${isEn ? 'Purchase Rate' : 'ক্রয় দর'}</th>
              <th class="right">${isEn ? 'Total' : 'মোট'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="totals">
          <div class="tot-row"><span>${isEn ? 'Total Items & Qty' : 'মোট আইটেম ও পরিমাণ'}</span><strong class="num">${isEn ? `${invoice.items.length} Items · ${formatCount(totalQty, 'en')}` : `${toBnDigits(invoice.items.length)}টি পণ্য • ${formatCount(totalQty, 'bn')}`}</strong></div>
          <div class="tot-row"><span>${isEn ? 'Subtotal' : 'মোট ক্রয় মূল্য'}</span><strong class="num">${escapeHtml(formatMoney(invoice.subtotal, displayLang))}</strong></div>
          ${invoice.discount > 0 ? `<div class="tot-row"><span>${isEn ? 'Discount' : 'ডিসকাউন্ট'}</span><strong class="num">-${escapeHtml(formatMoney(invoice.discount, displayLang))}</strong></div>` : ''}
          <div class="tot-grand"><span>${isEn ? 'Total Purchase' : 'সর্বমোট বিল'}</span><span class="num">${escapeHtml(formatMoney(invoice.totalAmount, displayLang))}</span></div>
          <div class="tot-row tot-paid"><span>${isEn ? 'Paid' : 'পরিশোধিত'}</span><span class="num">${escapeHtml(formatMoney(invoice.paidAmount, displayLang))}</span></div>
          <div class="tot-row ${invoice.dueAmount > 0 ? 'tot-due' : 'tot-ok'}"><span>${isEn ? 'Due' : 'বাকি'}</span><span class="num">${escapeHtml(formatMoney(invoice.dueAmount, displayLang))}</span></div>
        </div>
        ${invoice.notes ? `<div class="notes"><strong>${isEn ? 'Notes:' : 'নোট:'}</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
      </div>
      <div class="signs">
        <div class="sign-line">${isEn ? 'Supplier Signature' : 'সাপ্লায়ারের স্বাক্ষর'}</div>
        <div class="sign-line">${isEn ? 'Authorized Receiver' : 'গ্রহীতার স্বাক্ষর'}</div>
      </div>
      <div class="footer">${escapeHtml(shopSettings.shopName)}${shopSettings.phone ? ` · ${escapeHtml(shopSettings.phone)}` : ''}</div>
    </div>
  `;

  return printHtmlDocument(invoice.invoiceNo, buildBaseStyles(a4Mode), body, {
    kind: 'stock',
    stockInvoice: invoice,
    shopSettings,
    displayLang,
  });
}

export interface DailyReportPrintData {
  date: string;
  salesInvoices: SaleInvoice[];
  expenses: Expense[];
  totalSales: number;
  totalSalesPaid: number;
  totalSalesDue: number;
  totalProductCost: number;
  totalExpenses: number;
  grossProfit: number;
  grossLoss: number;
  netResult: number;
  cashAfterExpense: number;
}

export function printDailyReport(
  data: DailyReportPrintData,
  shopSettings: ShopSettings,
  displayLang: Language,
  isOwner: boolean
): boolean {
  const isEn = displayLang === 'en';
  const reportNo = `DR-${data.date.replace(/-/g, '')}`;
  const formattedDate = formatDisplayDate(data.date, displayLang);
  const logoSrc = safeImageUrl(shopSettings.logoUrl);
  const logoMarkup = logoSrc
    ? `<img src="${logoSrc}" alt="${escapeHtml(shopSettings.shopName)}" />`
    : escapeHtml(shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase());

  const extraStyles = `
    #hn-print-root .ledger-box {
      border: 1px solid #E5D8D9;
      border-radius: 12px;
      padding: 10px 22px 18px;
      background: #FFFFFF;
      margin-bottom: 18px;
    }
    #hn-print-root .ledger-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 0;
      border-bottom: 1px solid #EFE3E4;
      font-size: 14px;
    }
    #hn-print-root .ledger-label { font-weight: 700; color: #1F1214; }
    #hn-print-root .ledger-sub { font-size: 11px; color: #7D6669; font-weight: 500; margin-top: 2px; }
    #hn-print-root .ledger-val { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; color: #1F1214; }
    #hn-print-root .ledger-line { border-top: 2px solid #1F1214; margin: 10px 0 12px; }
    #hn-print-root .ledger-result {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 16px;
      border-radius: 10px;
      font-size: 17px;
      font-weight: 800;
    }
    #hn-print-root .ledger-result.pos { background: #F0FDF4; border: 1px solid #BBF7D0; color: #15803D; }
    #hn-print-root .ledger-result.neg { background: #FEF2F2; border: 1px solid #FECACA; color: #DC2626; }
    #hn-print-root .ledger-result.brand { background: #FDF0F1; border: 1px solid #EED3D5; color: #8C0D18; }
    #hn-print-root .ledger-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      color: #6B5B5D;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px dashed #E5D8D9;
    }
    #hn-print-root .dr-sec-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin: 16px 0 6px;
      padding-bottom: 4px;
      border-bottom: 1.5px solid #8C0D18;
      font-size: 12.5px;
      font-weight: 800;
      color: #8C0D18;
    }
  `;

  const salesRowsHtml = data.salesInvoices
    .map((inv, idx) => {
      const summary = getInvoiceProductSummary(inv, displayLang);
      const label = summary.extraCount > 0 ? `${summary.title} (+${summary.extraCount})` : summary.title;
      return `<tr>
        <td class="sl num">${isEn ? idx + 1 : toBnDigits(idx + 1)}</td>
        <td>
          <div class="item-name">${escapeHtml(label)}</div>
          <div class="item-sub">${escapeHtml(inv.invoiceNo)} · ${escapeHtml(inv.customerName)}</div>
        </td>
        <td class="right num tot-paid">${escapeHtml(formatMoney(inv.paidAmount, displayLang))}</td>
        <td class="right num ${inv.dueAmount > 0 ? 'tot-due' : ''}">${escapeHtml(formatMoney(inv.dueAmount, displayLang))}</td>
        <td class="right num"><strong>${escapeHtml(formatMoney(inv.grandTotal, displayLang))}</strong></td>
      </tr>`;
    })
    .join('');

  const expenseRowsHtml = data.expenses
    .map((ex, idx) => `<tr>
      <td class="sl num">${isEn ? idx + 1 : toBnDigits(idx + 1)}</td>
      <td>
        <div class="item-name">${escapeHtml(ex.name)}</div>
        ${ex.description ? `<div class="item-sub">${escapeHtml(ex.description)}</div>` : ''}
      </td>
      <td>${escapeHtml(formatExpenseCategory(ex.category, displayLang))}</td>
      <td class="right num"><strong>${escapeHtml(formatMoney(ex.amount, displayLang))}</strong></td>
    </tr>`)
    .join('');

  const ledgerContent = isOwner
    ? `
      <div class="ledger-row">
        <div>
          <div class="ledger-label">${isEn ? 'Total Sales' : 'মোট বিক্রি'}</div>
          <div class="ledger-sub">${escapeHtml(formatCount(data.salesInvoices.length, displayLang))} ${isEn ? 'invoices' : 'টি বিক্রির বিল'}</div>
        </div>
        <div class="ledger-val">${escapeHtml(formatMoney(data.totalSales, displayLang))}</div>
      </div>
      <div class="ledger-row">
        <div>
          <div class="ledger-label">${isEn ? 'Total Product Cost' : 'পণ্যের মোট কস্টিং (কেনা মূল্য)'}</div>
          <div class="ledger-sub">${isEn ? 'Cost of goods sold' : 'বিক্রিত পণ্যের ক্রয় মূল্য'}</div>
        </div>
        <div class="ledger-val" style="color:#4B393B">${escapeHtml(formatMoney(data.totalProductCost, displayLang))}</div>
      </div>
      <div class="ledger-row">
        <div>
          <div class="ledger-label">${isEn ? 'Daily Expenses' : 'দৈনিক খরচ'}</div>
          <div class="ledger-sub">${escapeHtml(formatCount(data.expenses.length, displayLang))} ${isEn ? 'entries' : 'টি খরচের এন্ট্রি'}</div>
        </div>
        <div class="ledger-val" style="color:#C2410C">${data.totalExpenses > 0 ? '-' : ''}${escapeHtml(formatMoney(data.totalExpenses, displayLang))}</div>
      </div>
      <div class="ledger-row">
        <div class="ledger-label" style="color:#15803D">${isEn ? 'Daily Profit' : 'দৈনিক লাভ'}</div>
        <div class="ledger-val" style="color:#15803D">${escapeHtml(formatMoney(data.grossProfit, displayLang))}</div>
      </div>
      <div class="ledger-row" style="border-bottom:0">
        <div class="ledger-label" style="color:#DC2626">${isEn ? 'Daily Loss' : 'দৈনিক লস'}</div>
        <div class="ledger-val" style="color:#DC2626">${data.grossLoss > 0 ? '-' : ''}${escapeHtml(formatMoney(data.grossLoss, displayLang))}</div>
      </div>
      <div class="ledger-line"></div>
      <div class="ledger-result ${data.netResult >= 0 ? 'pos' : 'neg'}">
        <span>${data.netResult >= 0 ? (isEn ? 'Total Net Profit' : 'মোট নিট লাভ') : isEn ? 'Total Net Loss' : 'মোট নিট লস'}</span>
        <span class="num">${data.netResult < 0 ? '-' : ''}${escapeHtml(formatMoney(Math.abs(data.netResult), displayLang))}</span>
      </div>
      <div class="ledger-meta">
        <span>${isEn ? 'Cash Collected' : 'নগদ আদায়'}: <strong style="color:#15803D">${escapeHtml(formatMoney(data.totalSalesPaid, displayLang))}</strong></span>
        <span>${isEn ? "Today's Due" : 'আজকের বাকি'}: <strong style="color:${data.totalSalesDue > 0 ? '#DC2626' : '#15803D'}">${escapeHtml(formatMoney(data.totalSalesDue, displayLang))}</strong></span>
      </div>
    `
    : `
      <div class="ledger-row">
        <div class="ledger-label">${isEn ? 'Total Sales' : 'মোট বিক্রি'}</div>
        <div class="ledger-val">${escapeHtml(formatMoney(data.totalSales, displayLang))}</div>
      </div>
      <div class="ledger-row">
        <div class="ledger-label" style="color:#15803D">${isEn ? 'Cash Collected' : 'নগদ আদায়'}</div>
        <div class="ledger-val" style="color:#15803D">${escapeHtml(formatMoney(data.totalSalesPaid, displayLang))}</div>
      </div>
      <div class="ledger-row">
        <div class="ledger-label" style="color:#DC2626">${isEn ? "Today's Due" : 'আজকের বাকি'}</div>
        <div class="ledger-val" style="color:#DC2626">${escapeHtml(formatMoney(data.totalSalesDue, displayLang))}</div>
      </div>
      <div class="ledger-row" style="border-bottom:0">
        <div class="ledger-label">${isEn ? 'Daily Expenses' : 'দৈনিক খরচ'}</div>
        <div class="ledger-val" style="color:#C2410C">${data.totalExpenses > 0 ? '-' : ''}${escapeHtml(formatMoney(data.totalExpenses, displayLang))}</div>
      </div>
      <div class="ledger-line"></div>
      <div class="ledger-result brand">
        <span>${isEn ? 'Cash After Expenses' : 'খরচ বাদে নগদ'}</span>
        <span class="num">${data.cashAfterExpense < 0 ? '-' : ''}${escapeHtml(formatMoney(Math.abs(data.cashAfterExpense), displayLang))}</span>
      </div>
    `;

  const body = `
    <div class="sheet">
      <div class="body">
        <div class="shop-row">
          <div class="shop-left">
            <div class="shop-avatar">${logoMarkup}</div>
            <div>
              <h1 class="shop-name">${escapeHtml(shopSettings.shopName)}</h1>
              <div class="shop-meta">${escapeHtml(shopSettings.phone)}${shopSettings.address ? ` · ${escapeHtml(shopSettings.address)}` : ''}</div>
            </div>
          </div>
          <div class="right">
            <span class="pill" style="margin-top:0">${isEn ? 'DAILY REPORT' : 'ডেইলি রিপোর্ট'}</span>
            <div class="inv-no" style="margin-top:4px">${escapeHtml(reportNo)}</div>
            <div class="shop-meta">${isEn ? 'Date' : 'তারিখ'}: <strong>${escapeHtml(formattedDate)}</strong></div>
          </div>
        </div>

        <div class="ledger-box">${ledgerContent}</div>

        ${
          data.salesInvoices.length > 0
            ? `<div class="dr-sec-head">
                <span>${isEn ? 'Sales List' : 'আজকের বিক্রির তালিকা'}</span>
                <span>${escapeHtml(formatMoney(data.totalSales, displayLang))}</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th class="sl">${isEn ? 'SL' : 'নং'}</th>
                    <th style="text-align:left">${isEn ? 'Product / Invoice / Customer' : 'পণ্য / ইনভয়েস / কাস্টমার'}</th>
                    <th class="right">${isEn ? 'Paid' : 'নগদ'}</th>
                    <th class="right">${isEn ? 'Due' : 'বাকি'}</th>
                    <th class="right">${isEn ? 'Total' : 'মোট'}</th>
                  </tr>
                </thead>
                <tbody>${salesRowsHtml}</tbody>
              </table>`
            : ''
        }

        ${
          data.expenses.length > 0
            ? `<div class="dr-sec-head">
                <span>${isEn ? 'Expenses List' : 'আজকের খরচের তালিকা'}</span>
                <span>${escapeHtml(formatMoney(data.totalExpenses, displayLang))}</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th class="sl">${isEn ? 'SL' : 'নং'}</th>
                    <th style="text-align:left">${isEn ? 'Item / Note' : 'খরচের বিবরণ'}</th>
                    <th style="text-align:left">${isEn ? 'Category' : 'ধরন'}</th>
                    <th class="right">${isEn ? 'Amount' : 'পরিমাণ'}</th>
                  </tr>
                </thead>
                <tbody>${expenseRowsHtml}</tbody>
              </table>`
            : ''
        }
      </div>

      <div class="signs">
        <div class="sign-line">${isEn ? 'Prepared By / Cashier' : 'হিসাবরক্ষক / ক্যাশিয়ার'}</div>
        <div class="sign-line">${isEn ? 'Owner Signature' : 'মালিকের স্বাক্ষর'}</div>
      </div>
      <div class="footer">${escapeHtml(shopSettings.shopName)} · ${escapeHtml(formattedDate)}</div>
    </div>
  `;

  return printHtmlDocument(reportNo, `${buildBaseStyles(true)}\n${extraStyles}`, body, {
    kind: 'daily-report',
    shopSettings,
    displayLang,
  });
}
