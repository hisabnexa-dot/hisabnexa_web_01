import React, { useEffect, useState } from 'react';
import {
  X,
  Package,
  ShoppingCart,
  Edit3,
  Cpu,
  HardDrive,
  Palette,
  Layers,
  Tag,
  QrCode,
  ScanBarcode,
  Calendar,
  AlertTriangle,
  FileText,
  TrendingUp,
  Smartphone,
  Hash,
} from 'lucide-react';
import { ActiveSession, Language, Product } from '../types';
import { COLOR_OPTIONS, PRODUCT_CATEGORIES } from '../data/electronicsCatalog';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  formatShortDateTag,
  formatUnitLabel,
  roundMoney,
  roundStockQty,
} from '../data/translations';

interface ProductDetailsModalProps {
  lang: Language;
  product: Product | null;
  session: ActiveSession;
  cartQty?: number;
  onClose: () => void;
  onAddToCart?: (product: Product) => void;
  onEditProduct?: (product: Product) => void;
}

const getColorHex = (colorName: string): string | null => {
  const normalized = colorName.trim().toLowerCase();
  const match = COLOR_OPTIONS.find(
    (c) =>
      c.id.toLowerCase() === normalized ||
      c.en.toLowerCase() === normalized ||
      c.bn === colorName.trim() ||
      c.label.toLowerCase() === normalized
  );
  return match?.hex || null;
};

const getColorDisplay = (colorName: string, lang: Language): string => {
  const normalized = colorName.trim().toLowerCase();
  const match = COLOR_OPTIONS.find(
    (c) =>
      c.id.toLowerCase() === normalized ||
      c.en.toLowerCase() === normalized ||
      c.bn === colorName.trim() ||
      c.label.toLowerCase() === normalized
  );
  if (!match) return colorName;
  return lang === 'bn' ? `${match.bn} (${match.en})` : match.en;
};

export const ProductDetailsModal: React.FC<ProductDetailsModalProps> = ({
  lang,
  product,
  session,
  cartQty = 0,
  onClose,
  onAddToCart,
  onEditProduct,
}) => {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const isOwner = session.role === 'owner';
  const stockQty = Math.max(0, Number(product.stockQty) || 0);
  const purchasePrice = Number(product.purchasePrice) || 0;
  const sellingPrice = Number(product.sellingPrice) || 0;
  const totalPurchaseValue = roundMoney(purchasePrice * stockQty);
  const totalSellingValue = roundMoney(sellingPrice * stockQty);
  const unitProfit = roundMoney(sellingPrice - purchasePrice);
  const totalPotentialProfit = roundMoney(unitProfit * stockQty);
  const remainingQty = Math.max(0, roundStockQty(stockQty - cartQty));
  const canAddToCart = remainingQty > 0;
  const unitLabel = formatUnitLabel(product.unit, lang);

  const catMeta = PRODUCT_CATEGORIES.find((c) => c.id === product.category);
  const categoryLabel = catMeta
    ? lang === 'bn'
      ? catMeta.bn
      : catMeta.en
    : product.category;

  let statusText = lang === 'bn' ? 'মজুদ আছে' : 'In Stock';
  let statusClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (stockQty <= 0) {
    statusText = lang === 'bn' ? 'স্টক শেষ' : 'Out of Stock';
    statusClass = 'bg-red-50 text-red-700 border-red-200';
  } else if (stockQty <= product.lowStockThreshold) {
    statusText = lang === 'bn' ? 'কম স্টক' : 'Low Stock';
    statusClass = 'bg-amber-50 text-amber-800 border-amber-200';
  }

  const notSetLabel = lang === 'bn' ? 'দেওয়া হয়নি' : 'Not specified';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-details-title"
    >
      <div
        className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl border border-[#EFE3E4] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#FDF0F1] border-b border-[#EFE3E4] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-white border border-[#EFE3E4] text-[#8C0D18] flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
              {product.imageUrl && !imgBroken ? (
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setImgBroken(true)}
                />
              ) : (
                <Package className="w-7 h-7" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <h3
                id="product-details-title"
                className="text-lg sm:text-xl font-extrabold text-[#1F1214] leading-snug break-words"
              >
                {product.name}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#6B5356]">
                {product.brand && <span>{product.brand}</span>}
                {product.brand && product.model && <span>·</span>}
                {product.model && <span>{product.model}</span>}
                {(product.brand || product.model) && <span>·</span>}
                <span className="text-[#8C0D18]">{categoryLabel}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-[#E7D7D8] text-[#4B393B] hover:text-[#8C0D18] hover:border-[#8C0D18] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Stock Quantity & Status */}
          <div className="rounded-2xl bg-[#FCF8F8] border border-[#EFE3E4] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#8C0D18] text-white flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#7D6669]">
                  {lang === 'bn' ? 'মোট স্টকে আছে' : 'Total In Stock'}
                </div>
                <div className="text-xl font-extrabold text-[#1F1214] tabular-nums leading-tight">
                  {formatQtyWithUnit(stockQty, product.unit, lang)}
                </div>
                {cartQty > 0 && (
                  <div className="text-[11px] font-bold text-[#8C0D18] tabular-nums">
                    {lang === 'bn'
                      ? `কার্টে: ${formatCount(cartQty, lang)} ${unitLabel} · বাকি: ${formatCount(remainingQty, lang)} ${unitLabel}`
                      : `In cart: ${formatCount(cartQty, lang)} ${unitLabel} · Left: ${formatCount(remainingQty, lang)} ${unitLabel}`}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border ${statusClass}`}
              >
                {statusText}
              </span>
              {product.lowStockThreshold > 0 && (
                <span className="text-[11px] text-[#7D6669] tabular-nums">
                  {lang === 'bn'
                    ? `কম স্টক সীমা: ${formatCount(product.lowStockThreshold, lang)} ${unitLabel}`
                    : `Low alert: ${formatCount(product.lowStockThreshold, lang)} ${unitLabel}`}
                </span>
              )}
            </div>
          </div>

          {/* Pricing Grid */}
          <div
            className={`grid gap-3 ${
              isOwner ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'
            }`}
          >
            {isOwner && (
              <div className="rounded-2xl bg-white border border-[#EFE3E4] p-3.5 text-center">
                <div className="text-[11px] font-semibold text-[#7D6669] mb-1">
                  {lang === 'bn' ? `কেনা প্রাইস (${unitLabel})` : `Buy Price / ${unitLabel}`}
                </div>
                <div className="text-base font-extrabold text-[#1F1214] tabular-nums">
                  {formatMoney(purchasePrice, lang)}
                </div>
              </div>
            )}

            {isOwner && (
              <div className="rounded-2xl bg-[#FDF0F1] border border-[#F0D3D6] p-3.5 text-center">
                <div className="text-[11px] font-semibold text-[#8C0D18] mb-1">
                  {lang === 'bn' ? 'টোটাল কেনা প্রাইস' : 'Total Buy Value'}
                </div>
                <div className="text-base font-extrabold text-[#8C0D18] tabular-nums">
                  {formatMoney(totalPurchaseValue, lang)}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-white border border-[#EFE3E4] p-3.5 text-center">
              <div className="text-[11px] font-semibold text-[#7D6669] mb-1">
                {lang === 'bn' ? `বিক্রি প্রাইস (${unitLabel})` : `Sell Price / ${unitLabel}`}
              </div>
              <div className="text-base font-extrabold text-[#8C0D18] tabular-nums">
                {formatMoney(sellingPrice, lang)}
              </div>
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-center">
              <div className="text-[11px] font-semibold text-emerald-800 mb-1">
                {lang === 'bn' ? 'টোটাল বিক্রি মূল্য' : 'Total Sell Value'}
              </div>
              <div className="text-base font-extrabold text-emerald-700 tabular-nums">
                {formatMoney(totalSellingValue, lang)}
              </div>
            </div>
          </div>

          {/* Expected Profit Banner (Owner only) */}
          {isOwner && (
            <div
              className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold ${
                unitProfit >= 0
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 shrink-0" />
                {lang === 'bn'
                  ? `প্রতি ${unitLabel}-এ সম্ভাব্য ${unitProfit >= 0 ? 'লাভ' : 'লস'}: ${formatMoney(Math.abs(unitProfit), lang)}`
                  : `Est. ${unitProfit >= 0 ? 'Profit' : 'Loss'} / ${unitLabel}: ${formatMoney(Math.abs(unitProfit), lang)}`}
              </span>
              <span className="tabular-nums">
                {lang === 'bn'
                  ? `মোট সম্ভাব্য ${totalPotentialProfit >= 0 ? 'লাভ' : 'লস'}: ${formatMoney(Math.abs(totalPotentialProfit), lang)}`
                  : `Total Est. ${totalPotentialProfit >= 0 ? 'Profit' : 'Loss'}: ${formatMoney(Math.abs(totalPotentialProfit), lang)}`}
              </span>
            </div>
          )}

          {/* Hardware Specs: RAM, ROM, Color */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#FCF9F9] border border-[#EFE3E4] p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#EFE3E4] text-[#8C0D18] flex items-center justify-center shrink-0">
                <Cpu className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#7D6669]">
                  {lang === 'bn' ? 'র‍্যাম (RAM)' : 'RAM'}
                </div>
                <div className="text-sm font-extrabold text-[#1F1214] truncate">
                  {product.ram || notSetLabel}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#FCF9F9] border border-[#EFE3E4] p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#EFE3E4] text-[#8C0D18] flex items-center justify-center shrink-0">
                <HardDrive className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#7D6669]">
                  {lang === 'bn' ? 'রম / স্টোরেজ (ROM)' : 'ROM / Storage'}
                </div>
                <div className="text-sm font-extrabold text-[#1F1214] truncate">
                  {product.rom || notSetLabel}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#FCF9F9] border border-[#EFE3E4] p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#EFE3E4] text-[#8C0D18] flex items-center justify-center shrink-0">
                <Palette className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#7D6669] mb-1">
                  {lang === 'bn' ? 'কালার (Color)' : 'Color'}
                </div>
                {product.colors && product.colors.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {product.colors.map((c) => {
                      const hex = getColorHex(c);
                      return (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white border border-[#E7D7D8] text-xs font-bold text-[#1F1214]"
                        >
                          {hex && (
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                          )}
                          <span>{getColorDisplay(c, lang)}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-sm font-bold text-[#7D6669]">{notSetLabel}</div>
                )}
              </div>
            </div>
          </div>

          {/* Additional Product Details */}
          <div className="rounded-2xl border border-[#EFE3E4] bg-white divide-y divide-[#F3E9EA] text-sm">
            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#7D6669]">
                <Tag className="w-3.5 h-3.5 text-[#8C0D18]" />
                {lang === 'bn' ? 'ব্র্যান্ড / মডেল' : 'Brand / Model'}
              </span>
              <span className="font-bold text-[#1F1214] text-right">
                {[product.brand, product.model].filter(Boolean).join(' · ') || notSetLabel}
              </span>
            </div>

            <div className="px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#7D6669]">
                <Smartphone className="w-3.5 h-3.5 text-[#8C0D18]" />
                {lang === 'bn' ? 'ক্যাটাগরি / একক' : 'Category / Unit'}
              </span>
              <span className="font-bold text-[#1F1214] text-right">
                {categoryLabel} · {unitLabel}
              </span>
            </div>

            {(product.barcode || product.sku) && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#7D6669]">
                  {product.codeType === 'qr' ? (
                    <QrCode className="w-3.5 h-3.5 text-[#8C0D18]" />
                  ) : (
                    <ScanBarcode className="w-3.5 h-3.5 text-[#8C0D18]" />
                  )}
                  {lang === 'bn' ? 'কোড / SKU / বারকোড' : 'Code / SKU / Barcode'}
                </span>
                <span className="font-mono-num font-bold text-[#1F1214] text-right break-all">
                  {product.barcode || product.sku}
                  {product.barcode && product.sku && product.barcode !== product.sku
                    ? ` (SKU: ${product.sku})`
                    : ''}
                </span>
              </div>
            )}

            {product.imeiOrSerial && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#7D6669]">
                  <Hash className="w-3.5 h-3.5 text-[#8C0D18]" />
                  {lang === 'bn' ? 'IMEI / সিরিয়াল নম্বর' : 'IMEI / Serial No.'}
                </span>
                <span className="font-mono-num font-bold text-[#1F1214] text-right break-all">
                  {product.imeiOrSerial}
                </span>
              </div>
            )}

            {product.entryDate && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#7D6669]">
                  <Calendar className="w-3.5 h-3.5 text-[#8C0D18]" />
                  {lang === 'bn' ? 'স্টক এন্ট্রির তারিখ' : 'Entry Date'}
                </span>
                <span className="font-bold text-[#1F1214] text-right">
                  {formatShortDateTag(product.entryDate, lang)}
                </span>
              </div>
            )}
          </div>

          {/* Issue */}
          {product.issue && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="w-4.5 h-4.5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-amber-900 mb-0.5">
                  {lang === 'bn' ? 'পণ্যের সমস্যা / ইস্যু' : 'Product Issue'}
                </div>
                <div className="text-sm font-medium text-amber-900 break-words">
                  {product.issue}
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          {product.notes && (
            <div className="rounded-2xl bg-[#FCF9F9] border border-[#EFE3E4] p-3.5 flex items-start gap-2.5">
              <FileText className="w-4.5 h-4.5 text-[#8C0D18] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-[#4B393B] mb-0.5">
                  {lang === 'bn' ? 'অতিরিক্ত নোট / বিবরণ' : 'Notes / Description'}
                </div>
                <div className="text-sm text-[#4B393B] whitespace-pre-wrap break-words">
                  {product.notes}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#FCF8F8] border-t border-[#EFE3E4] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white border border-[#E7D7D8] hover:bg-[#FAF0F1] text-sm font-bold text-[#4B393B] cursor-pointer"
          >
            {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          </button>

          {onEditProduct && (
            <button
              type="button"
              onClick={() => {
                const target = product;
                onClose();
                onEditProduct(target);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#8C0D18] text-[#8C0D18] hover:bg-[#FDF0F1] text-sm font-bold cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              <span>{lang === 'bn' ? 'সম্পাদনা করুন' : 'Edit'}</span>
            </button>
          )}

          {onAddToCart && (
            <button
              type="button"
              disabled={!canAddToCart}
              onClick={() => {
                onAddToCart(product);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-bold cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>
                {!canAddToCart
                  ? stockQty <= 0
                    ? lang === 'bn'
                      ? 'স্টক শেষ'
                      : 'Out of Stock'
                    : lang === 'bn'
                    ? 'সব কার্টে আছে'
                    : 'All in Cart'
                  : lang === 'bn'
                  ? 'কার্টে যোগ করুন'
                  : 'Add to Cart'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
