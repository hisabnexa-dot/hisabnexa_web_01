import { jsPDF } from 'jspdf';
import { Language, SaleInvoice, ShopSettings, StockInvoice } from '../types';
import {
  formatCount,
  formatMoney,
  formatUnitLabel,
  toBnDigits,
} from '../data/translations';

const PAGE_W = 794; // A4 width at 96 DPI
const PAGE_H = 1123; // A4 height at 96 DPI
const SCALE = 2; // 2x retina DPI for crisp text & Bengali glyphs
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FONT_FAMILY = "'Hind Siliguri', 'Plus Jakarta Sans', system-ui, sans-serif";

function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (ctx.measureText(slice + ch).width > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfLineItem {
  name: string;
  subtext?: string;
  qtyText: string;
  unitPrice: number;
  totalPrice: number;
}

interface NormalizedPdfPayload {
  kind: 'sale' | 'stock';
  invoiceNo: string;
  date: string;
  timeStr: string;
  partyLabel: string;
  partyName: string;
  partyPhone: string;
  partyAddress?: string;
  paymentMethod: string;
  paymentStatusLabel?: string;
  items: PdfLineItem[];
  totalQtySummary: string;
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  notes?: string;
  salesmanOrRecorder?: string;
}

function createPageCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * SCALE;
  canvas.height = PAGE_H * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawPageHeader(
  ctx: CanvasRenderingContext2D,
  payload: NormalizedPdfPayload,
  shopSettings: ShopSettings,
  logoImg: HTMLImageElement | null,
  lang: Language,
  pageNumber: number
): number {
  const isBn = lang === 'bn';

  const badgeText =
    payload.kind === 'stock'
      ? isBn
        ? 'স্টক ক্রয় ইনভয়েস'
        : 'STOCK PURCHASE INVOICE'
      : isBn
      ? 'ক্যাশ মেমো / ইনভয়েস'
      : 'CASH MEMO / INVOICE';

  if (pageNumber > 1) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#4B393B';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillText(
      `${shopSettings.shopName} — ${payload.invoiceNo} (${isBn ? 'পৃষ্ঠা' : 'Page'} ${pageNumber})`,
      MARGIN,
      40
    );
    ctx.strokeStyle = '#EFE3E4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN, 60);
    ctx.lineTo(PAGE_W - MARGIN, 60);
    ctx.stroke();
    return 76;
  }

  let y = 36;

  // Shop identity row (clean white header, no top red bar)
  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, MARGIN, y, 52, 52, 12, '#FCF9F9', '#E5D8D9');
    ctx.clip();
    ctx.drawImage(logoImg, MARGIN, y, 52, 52);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, MARGIN, y, 52, 52, 12, '#8C0D18');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 22px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      (shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase()).slice(0, 2),
      MARGIN + 26,
      y + 26
    );
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1F1214';
  ctx.font = `800 20px ${FONT_FAMILY}`;
  ctx.fillText(shopSettings.shopName || '', MARGIN + 66, y + 4);

  ctx.fillStyle = '#4B393B';
  ctx.font = `500 12.5px ${FONT_FAMILY}`;
  const shopSub = [
    shopSettings.phone ? `${isBn ? 'ফোন' : 'Ph'}: ${shopSettings.phone}` : '',
    shopSettings.address || '',
  ]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText(shopSub, MARGIN + 66, y + 30);

  // Clean subtle badge on the right side of the white header
  ctx.font = `700 11px ${FONT_FAMILY}`;
  const badgeW = ctx.measureText(badgeText).width + 22;
  drawRoundedRect(
    ctx,
    PAGE_W - MARGIN - badgeW,
    y + 12,
    badgeW,
    26,
    13,
    '#FDF0F1',
    '#EED3D5'
  );
  ctx.fillStyle = '#8C0D18';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, PAGE_W - MARGIN - badgeW / 2, y + 25);

  y += 68;
  ctx.strokeStyle = '#EFE3E4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y);
  ctx.lineTo(PAGE_W - MARGIN, y);
  ctx.stroke();

  y += 16;

  // Two-column Party & Invoice metadata box
  const colW = (CONTENT_W - 14) / 2;
  const boxH = 88;
  drawRoundedRect(ctx, MARGIN, y, colW, boxH, 10, '#FCFAFA', '#E5D8D9');
  drawRoundedRect(ctx, MARGIN + colW + 14, y, colW, boxH, 10, '#FFFFFF', '#E5D8D9');

  // Left: Party info
  ctx.fillStyle = '#7D6669';
  ctx.font = `600 11px ${FONT_FAMILY}`;
  ctx.fillText(payload.partyLabel, MARGIN + 14, y + 12);

  ctx.fillStyle = '#1F1214';
  ctx.font = `800 15px ${FONT_FAMILY}`;
  ctx.fillText(payload.partyName.slice(0, 36), MARGIN + 14, y + 29);

  ctx.fillStyle = '#4B393B';
  ctx.font = `500 12px ${FONT_FAMILY}`;
  ctx.fillText(
    `${isBn ? 'ফোন' : 'Phone'}: ${payload.partyPhone || '-'}`,
    MARGIN + 14,
    y + 51
  );
  if (payload.partyAddress) {
    ctx.fillStyle = '#7D6669';
    ctx.font = `400 11px ${FONT_FAMILY}`;
    ctx.fillText(payload.partyAddress.slice(0, 44), MARGIN + 14, y + 68);
  }

  // Right: Invoice meta
  const rightX = MARGIN + colW + 28;
  ctx.fillStyle = '#8C0D18';
  ctx.font = `800 14px ${FONT_FAMILY}`;
  ctx.fillText(
    `${isBn ? 'ইনভয়েস নং' : 'Invoice No'}: ${payload.invoiceNo}`,
    rightX,
    y + 13
  );

  ctx.fillStyle = '#4B393B';
  ctx.font = `500 12px ${FONT_FAMILY}`;
  ctx.fillText(
    `${isBn ? 'তারিখ ও সময়' : 'Date & Time'}: ${payload.date}${payload.timeStr ? ` • ${payload.timeStr}` : ''}`,
    rightX,
    y + 35
  );

  ctx.fillStyle = '#4B393B';
  ctx.font = `600 11.5px ${FONT_FAMILY}`;
  const statusStr = payload.paymentStatusLabel
    ? `${payload.paymentMethod}  •  ${payload.paymentStatusLabel}`
    : payload.paymentMethod;
  ctx.fillText(
    `${isBn ? 'পেমেন্ট' : 'Payment'}: ${statusStr}`,
    rightX,
    y + 56
  );

  if (payload.salesmanOrRecorder) {
    ctx.fillStyle = '#7D6669';
    ctx.font = `400 11px ${FONT_FAMILY}`;
    ctx.fillText(payload.salesmanOrRecorder, rightX, y + 71);
  }

  return y + boxH + 18;
}

function drawTableHeader(
  ctx: CanvasRenderingContext2D,
  y: number,
  lang: Language
): number {
  const isBn = lang === 'bn';
  const cols = [MARGIN, MARGIN + 44, MARGIN + 354, MARGIN + 464, MARGIN + 590, PAGE_W - MARGIN];

  ctx.fillStyle = '#FDE8EA';
  ctx.fillRect(MARGIN, y, CONTENT_W, 32);
  ctx.strokeStyle = '#F3CFD3';
  ctx.lineWidth = 1;
  ctx.strokeRect(MARGIN, y, CONTENT_W, 32);

  ctx.fillStyle = '#8C0D18';
  ctx.font = `700 12px ${FONT_FAMILY}`;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText(isBn ? 'নং' : 'SL', cols[0] + 10, y + 16);
  ctx.fillText(isBn ? 'পণ্যের বিবরণ' : 'Item Description', cols[1] + 10, y + 16);

  ctx.textAlign = 'center';
  ctx.fillText(isBn ? 'পরিমাণ' : 'Qty', (cols[2] + cols[3]) / 2, y + 16);

  ctx.textAlign = 'right';
  ctx.fillText(isBn ? 'দর' : 'Unit Price', cols[4] - 10, y + 16);
  ctx.fillText(isBn ? 'মোট' : 'Total', cols[5] - 10, y + 16);

  return y + 32;
}

async function generatePdfFromPayload(
  payload: NormalizedPdfPayload,
  shopSettings: ShopSettings,
  lang: Language
) {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const logoImg = await loadImageSafe(shopSettings.logoUrl);
  const pages: HTMLCanvasElement[] = [];

  let { canvas, ctx } = createPageCanvas();
  pages.push(canvas);

  let y = drawPageHeader(ctx, payload, shopSettings, logoImg, lang, 1);
  y = drawTableHeader(ctx, y, lang);

  const isBn = lang === 'bn';
  const cols = [MARGIN, MARGIN + 44, MARGIN + 354, MARGIN + 464, MARGIN + 590, PAGE_W - MARGIN];
  const itemTextMaxW = cols[2] - cols[1] - 20;

  payload.items.forEach((it, idx) => {
    ctx.font = `600 12.5px ${FONT_FAMILY}`;
    const nameLines = wrapTextLines(ctx, it.name, itemTextMaxW);
    const subLines = it.subtext
      ? (() => {
          ctx.font = `400 10.5px ${FONT_FAMILY}`;
          return wrapTextLines(ctx, it.subtext, itemTextMaxW);
        })()
      : [];
    const rowH = Math.max(34, nameLines.length * 16 + subLines.length * 13 + 14);

    if (y + rowH > PAGE_H - 90) {
      const next = createPageCanvas();
      canvas = next.canvas;
      ctx = next.ctx;
      pages.push(canvas);
      y = drawPageHeader(ctx, payload, shopSettings, logoImg, lang, pages.length);
      y = drawTableHeader(ctx, y, lang);
    }

    ctx.fillStyle = idx % 2 === 1 ? '#FCF9F9' : '#FFFFFF';
    ctx.fillRect(MARGIN, y, CONTENT_W, rowH);
    ctx.strokeStyle = '#EFE3E4';
    ctx.lineWidth = 1;
    ctx.strokeRect(MARGIN, y, CONTENT_W, rowH);

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#8C0D18';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(isBn ? toBnDigits(idx + 1) : String(idx + 1), cols[0] + 10, y + 9);

    ctx.fillStyle = '#1F1214';
    ctx.font = `600 12.5px ${FONT_FAMILY}`;
    nameLines.forEach((line, li) => {
      ctx.fillText(line, cols[1] + 10, y + 8 + li * 16);
    });
    if (subLines.length > 0) {
      ctx.fillStyle = '#7D6669';
      ctx.font = `400 10.5px ${FONT_FAMILY}`;
      subLines.forEach((line, si) => {
        ctx.fillText(line, cols[1] + 10, y + 8 + nameLines.length * 16 + si * 13);
      });
    }

    ctx.fillStyle = '#1F1214';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(it.qtyText, (cols[2] + cols[3]) / 2, y + 10);

    ctx.fillStyle = '#4B393B';
    ctx.font = `500 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(formatMoney(it.unitPrice, lang), cols[4] - 10, y + 10);

    ctx.fillStyle = '#1F1214';
    ctx.font = `800 12.5px ${FONT_FAMILY}`;
    ctx.fillText(formatMoney(it.totalPrice, lang), cols[5] - 10, y + 10);

    y += rowH;
  });

  // Check space for totals & signatures block (~270px)
  const footerNeed = 265;
  if (y + footerNeed > PAGE_H - 32) {
    const next = createPageCanvas();
    canvas = next.canvas;
    ctx = next.ctx;
    pages.push(canvas);
    y = drawPageHeader(ctx, payload, shopSettings, logoImg, lang, pages.length);
  }

  y += 18;

  // Left: Notes / item count box; Right: Financial totals box
  const summaryW = 310;
  const summaryX = PAGE_W - MARGIN - summaryW;
  const rows: { label: string; value: string; color: string; bold?: boolean; topBorder?: boolean }[] = [
    {
      label: isBn ? 'মোট আইটেম ও পরিমাণ' : 'Total Items & Qty',
      value: payload.totalQtySummary,
      color: '#1F1214',
    },
    {
      label: isBn ? 'মোট মূল্য' : 'Subtotal',
      value: formatMoney(payload.subtotal, lang),
      color: '#1F1214',
    },
  ];
  if (payload.discount > 0) {
    rows.push({
      label: isBn ? 'ডিসকাউন্ট' : 'Discount',
      value: `-${formatMoney(payload.discount, lang)}`,
      color: '#8C0D18',
    });
  }
  rows.push(
    {
      label: isBn ? 'সর্বমোট বিল' : 'Grand Total',
      value: formatMoney(payload.grandTotal, lang),
      color: '#8C0D18',
      bold: true,
      topBorder: true,
    },
    {
      label: isBn ? 'পরিশোধিত' : 'Paid',
      value: formatMoney(payload.paidAmount, lang),
      color: '#15803D',
      bold: true,
    },
    {
      label: isBn ? 'বাকি' : 'Due',
      value: formatMoney(payload.dueAmount, lang),
      color: payload.dueAmount > 0 ? '#DC2626' : '#15803D',
      bold: true,
    }
  );

  const summaryH = rows.length * 26 + 22;
  drawRoundedRect(ctx, summaryX, y, summaryW, summaryH, 10, '#FCFAFA', '#E5D8D9');

  if (payload.notes) {
    const noteW = CONTENT_W - summaryW - 18;
    drawRoundedRect(ctx, MARGIN, y, noteW, summaryH, 10, '#FFFFFF', '#EFE3E4');
    ctx.fillStyle = '#7D6669';
    ctx.font = `700 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(isBn ? 'নোট / মন্তব্য:' : 'Notes:', MARGIN + 12, y + 12);
    ctx.fillStyle = '#4B393B';
    ctx.font = `400 11.5px ${FONT_FAMILY}`;
    wrapTextLines(ctx, payload.notes, noteW - 24)
      .slice(0, 5)
      .forEach((line, i) => {
        ctx.fillText(line, MARGIN + 12, y + 30 + i * 16);
      });
  }

  let ry = y + 12;
  rows.forEach((row) => {
    if (row.topBorder) {
      ctx.strokeStyle = '#E5D8D9';
      ctx.beginPath();
      ctx.moveTo(summaryX + 12, ry - 2);
      ctx.lineTo(summaryX + summaryW - 12, ry - 2);
      ctx.stroke();
      ry += 4;
    }
    ctx.textBaseline = 'top';
    ctx.fillStyle = row.bold ? row.color : '#4B393B';
    ctx.font = `${row.bold ? 800 : 500} ${row.bold ? 13 : 12}px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(row.label, summaryX + 14, ry + 3);

    ctx.fillStyle = row.color;
    ctx.font = `${row.bold ? 800 : 700} ${row.bold ? 13.5 : 12}px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.value, summaryX + summaryW - 14, ry + 3);
    ry += 25;
  });

  // Signatures near bottom of final page
  const sigY = Math.max(y + summaryH + 64, PAGE_H - 96);
  ctx.strokeStyle = '#B8A5A7';
  ctx.lineWidth = 1;

  ctx.beginPath();
  ctx.moveTo(MARGIN + 10, sigY);
  ctx.lineTo(MARGIN + 210, sigY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(PAGE_W - MARGIN - 210, sigY);
  ctx.lineTo(PAGE_W - MARGIN - 10, sigY);
  ctx.stroke();

  ctx.fillStyle = '#6B5B5D';
  ctx.font = `500 12px ${FONT_FAMILY}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  ctx.fillText(
    payload.kind === 'stock'
      ? isBn
        ? 'সাপ্লায়ারের স্বাক্ষর'
        : 'Supplier Signature'
      : isBn
      ? 'ক্রেতার স্বাক্ষর'
      : 'Customer Signature',
    MARGIN + 110,
    sigY + 8
  );
  ctx.fillText(
    isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature',
    PAGE_W - MARGIN - 110,
    sigY + 8
  );

  ctx.fillStyle = '#8E7B7D';
  ctx.font = `500 11px ${FONT_FAMILY}`;
  const footerText = [
    shopSettings.shopName,
    shopSettings.phone ? `${lang === 'bn' ? 'ফোন' : 'Ph'}: ${shopSettings.phone}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText(footerText, PAGE_W / 2, PAGE_H - 34);

  // Build true multi-page A4 PDF
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((pgCanvas, i) => {
    if (i > 0) pdf.addPage();
    const imgData = pgCanvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  });

  pdf.save(`${payload.invoiceNo}.pdf`);
}

function formatTimeFromIso(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export async function downloadSaleInvoicePdf(
  invoice: SaleInvoice,
  shopSettings: ShopSettings,
  lang: Language
): Promise<void> {
  const isBn = lang === 'bn';
  const totalQty = invoice.items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const paymentStatus =
    invoice.dueAmount <= 0
      ? isBn
        ? 'পরিশোধিত'
        : 'Paid'
      : invoice.paidAmount > 0
      ? isBn
        ? 'আংশিক পরিশোধ'
        : 'Partial'
      : isBn
      ? 'বাকি'
      : 'Due';

  await generatePdfFromPayload(
    {
      kind: 'sale',
      invoiceNo: invoice.invoiceNo,
      date: invoice.saleDate,
      timeStr: formatTimeFromIso(invoice.createdAt),
      partyLabel: isBn ? 'কাস্টমার' : 'Customer',
      partyName: invoice.customerName,
      partyPhone: invoice.customerPhone || '-',
      partyAddress: invoice.customerAddress,
      paymentMethod: invoice.paymentMethod,
      paymentStatusLabel: paymentStatus,
      items: invoice.items.map((it) => ({
        name: it.name,
        subtext: it.variant || [it.brand, it.model].filter(Boolean).join(' ') || undefined,
        qtyText: `${formatCount(it.qty, lang)} ${formatUnitLabel(it.unit, lang)}`,
        unitPrice: it.unitPrice,
        totalPrice: it.totalPrice,
      })),
      totalQtySummary: isBn
        ? `${toBnDigits(invoice.items.length)}টি পণ্য • ${formatCount(totalQty, lang)}`
        : `${invoice.items.length} Items • ${formatCount(totalQty, lang)}`,
      subtotal: invoice.subtotal,
      discount: invoice.discount,
      grandTotal: invoice.grandTotal,
      paidAmount: invoice.paidAmount,
      dueAmount: invoice.dueAmount,
      notes: invoice.notes,
      salesmanOrRecorder: invoice.salesmanName
        ? `${isBn ? 'বিক্রেতা' : 'Served by'}: ${invoice.salesmanName}`
        : undefined,
    },
    shopSettings,
    lang
  );
}

export async function downloadStockInvoicePdf(
  invoice: StockInvoice,
  shopSettings: ShopSettings,
  lang: Language
): Promise<void> {
  const isBn = lang === 'bn';
  const totalQty = invoice.items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const statusMap = {
    paid: isBn ? 'পরিশোধিত' : 'Paid',
    partial: isBn ? 'আংশিক পরিশোধ' : 'Partial',
    due: isBn ? 'বাকি' : 'Due',
  };

  await generatePdfFromPayload(
    {
      kind: 'stock',
      invoiceNo: invoice.invoiceNo,
      date: invoice.purchaseDate,
      timeStr: formatTimeFromIso(invoice.createdAt),
      partyLabel: isBn ? 'সাপ্লায়ার / সরবরাহকারী' : 'Supplier',
      partyName: invoice.supplierName,
      partyPhone: invoice.supplierPhone || '-',
      partyAddress: invoice.supplierAddress,
      paymentMethod: invoice.paymentMethod,
      paymentStatusLabel: statusMap[invoice.paymentStatus] || invoice.paymentStatus,
      items: invoice.items.map((it) => ({
        name: it.productName,
        subtext:
          [
            it.brand,
            it.model,
            it.color ? `${lang === 'en' ? 'Color' : 'কালার'}: ${it.color}` : '',
            it.ram || it.rom ? [it.ram, it.rom].filter(Boolean).join('/') : '',
            it.imeiOrSerial ? `IMEI/SN: ${it.imeiOrSerial}` : '',
            it.sku ? `SKU: ${it.sku}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        qtyText: `${formatCount(it.qty, lang)} ${formatUnitLabel(it.unit, lang)}`,
        unitPrice: it.unitPrice,
        totalPrice: it.totalPrice,
      })),
      totalQtySummary: isBn
        ? `${toBnDigits(invoice.items.length)}টি পণ্য • ${formatCount(totalQty, lang)}`
        : `${invoice.items.length} Items • ${formatCount(totalQty, lang)}`,
      subtotal: invoice.subtotal,
      discount: invoice.discount,
      grandTotal: invoice.totalAmount,
      paidAmount: invoice.paidAmount,
      dueAmount: invoice.dueAmount,
      notes: invoice.notes,
    },
    shopSettings,
    lang
  );
}
