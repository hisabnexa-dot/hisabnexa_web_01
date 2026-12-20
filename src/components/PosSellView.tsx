import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Package,
  FileText,
  ShoppingCart,
  ReceiptText,
  ScanBarcode,
  QrCode,
  Camera,
  CheckCircle2,
  AlertCircle,
  Printer,
  TrendingUp,
} from 'lucide-react';
import {
  ActiveSession,
  Customer,
  Language,
  PaymentMethod,
  Product,
  ProductUnit,
  SaleInvoice,
  SaleItem,
} from '../types';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  formatShortDateTag,
  formatUnitLabel,
  PRODUCT_UNITS,
  roundMoney,
  roundStockQty,
  TEXT,
} from '../data/translations';
import { generateUuid } from '../services/supabaseService';
import { ProductDetailsModal } from './ProductDetailsModal';
import { CalendarDatePicker } from './CalendarDatePicker';

interface PosSellViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  products: Product[];
  invoices: SaleInvoice[];
  customers: Customer[];
  cart: SaleItem[];
  onChangeCart: React.Dispatch<React.SetStateAction<SaleItem[]>>;
  session: ActiveSession;
  onCreateSale: (invoice: SaleInvoice) => Promise<void> | void;
  onOpenReports: () => void;
  onOpenInvoice: (invoice: SaleInvoice) => void;
}

export const PosSellView: React.FC<PosSellViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  products,
  invoices,
  customers,
  cart,
  onChangeCart,
  session,
  onCreateSale,
  onOpenReports,
  onOpenInvoice,
}) => {
  const t = TEXT[lang];
  const isOwner = session.role === 'owner';
  const setCart = onChangeCart;

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(40);

  const [scanCode, setScanCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const cartPanelRef = useRef<HTMLDivElement | null>(null);
  const lastScannedAtRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Manual Entry Modal state
  const [manualOpen, setManualOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualCost, setManualCost] = useState('0');
  const [manualQty, setManualQty] = useState('1');
  const [manualUnit, setManualUnit] = useState<ProductUnit>('piece');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) || null : null),
    [products, selectedProductId]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setVisibleLimit(40);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const dayInvoices = useMemo(
    () => invoices.filter((i) => i.saleDate === selectedDate),
    [invoices, selectedDate]
  );

  const dailySummary = useMemo(() => {
    const total = dayInvoices.reduce((s, i) => s + i.grandTotal, 0);
    const cash = dayInvoices.reduce((s, i) => s + i.paidAmount, 0);
    const due = dayInvoices.reduce((s, i) => s + i.dueAmount, 0);
    const profit = dayInvoices.reduce((s, i) => s + i.profit, 0);
    const pcs = roundStockQty(
      dayInvoices.reduce(
        (s, i) => s + i.items.reduce((isum, it) => isum + Number(it.qty || 0), 0),
        0
      )
    );
    return { count: dayInvoices.length, total, cash, due, profit, pcs };
  }, [dayInvoices]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (!debouncedSearch) return true;
      return `${p.name} ${p.brand} ${p.model} ${p.sku || ''} ${p.barcode || ''} ${
        p.imeiOrSerial || ''
      }`
        .toLowerCase()
        .includes(debouncedSearch);
    });
  }, [products, debouncedSearch]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleLimit),
    [filteredProducts, visibleLimit]
  );

  const addToCart = (product: Product, addQty = 1) => {
    if (product.stockQty <= 0) {
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `"${product.name}" স্টক শেষ!`
            : `"${product.name}" is out of stock!`,
      });
      return false;
    }

    const existing = cart.find((item) => item.productId === product.id);
    if (existing && existing.qty >= product.stockQty) {
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `"${product.name}" এর সবগুলো স্টক (${formatQtyWithUnit(
                product.stockQty,
                product.unit,
                lang
              )}) ইতিমধ্যেই কার্টে যোগ হয়েছে!`
            : `All ${formatQtyWithUnit(product.stockQty, product.unit, lang)} of "${
                product.name
              }" are already in the cart!`,
      });
      return false;
    }

    setCart((prev) => {
      const prevItem = prev.find((item) => item.productId === product.id);
      if (prevItem) {
        if (prevItem.qty >= product.stockQty) return prev;
        const nextQty = roundStockQty(Math.min(product.stockQty, prevItem.qty + addQty));
        return prev.map((item) =>
          item.productId === product.id
            ? {
                ...item,
                qty: nextQty,
                unit: product.unit || item.unit || 'piece',
                totalPrice: roundMoney(nextQty * item.unitPrice),
              }
            : item
        );
      }
      const initialQty = roundStockQty(Math.min(product.stockQty, Math.max(0.001, addQty)));
      return [
        ...prev,
        {
          id: generateUuid(),
          productId: product.id,
          name: product.name,
          brand: product.brand,
          model: product.model,
          unit: product.unit || 'piece',
          qty: initialQty,
          unitPrice: product.sellingPrice,
          purchasePrice: product.purchasePrice,
          totalPrice: roundMoney(product.sellingPrice * initialQty),
        },
      ];
    });
    return true;
  };

  const findProductByCode = (raw: string): Product | undefined => {
    const code = raw.trim().toLowerCase();
    if (!code) return undefined;
    return products.find((p) => {
      const candidates = [p.barcode, p.sku, p.imeiOrSerial, p.id]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase());
      return candidates.includes(code);
    });
  };

  const handleScanCodeSubmit = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    const match = findProductByCode(trimmed);
    if (!match) {
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `"${trimmed}" কোডের কোনো পণ্য স্টকে পাওয়া যায়নি`
            : `No product matched code "${trimmed}"`,
      });
      return;
    }

    const ok = addToCart(match, Math.min(1, match.stockQty));
    if (ok) {
      const itemProfit = match.sellingPrice - match.purchasePrice;
      setScanFeedback({
        type: 'success',
        message: isOwner
          ? lang === 'bn'
            ? `কার্টে যোগ হয়েছে: ${match.name} · ক্রয় ${formatMoney(
                match.purchasePrice,
                lang
              )} · বিক্রয় ${formatMoney(match.sellingPrice, lang)} · লাভ ${formatMoney(
                itemProfit,
                lang
              )}`
            : `Added: ${match.name} · Buy ${formatMoney(
                match.purchasePrice,
                lang
              )} · Sell ${formatMoney(match.sellingPrice, lang)} · Profit ${formatMoney(
                itemProfit,
                lang
              )}`
          : lang === 'bn'
          ? `কার্টে যোগ হয়েছে: ${match.name} (${formatMoney(match.sellingPrice, lang)})`
          : `Added: ${match.name} (${formatMoney(match.sellingPrice, lang)})`,
      });
      setScanCode('');
    }
  };

  useEffect(() => {
    if (!scanFeedback) return;
    const timer = setTimeout(() => setScanFeedback(null), 3500);
    return () => clearTimeout(timer);
  }, [scanFeedback]);

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            lang === 'bn'
              ? 'ক্যামেরা সাপোর্ট পাওয়া যায়নি। USB/Bluetooth স্ক্যানার বক্সে ব্যবহার করুন।'
              : 'Camera unavailable. Use the USB/Bluetooth scan input box.'
          );
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        const DetectorCtor = (window as any).BarcodeDetector;
        if (!DetectorCtor) {
          setCameraError(
            lang === 'bn'
              ? 'এই ব্রাউজারে অটো ক্যামেরা স্ক্যানার নেই। USB বারকোড/QR স্ক্যানার দিয়ে স্ক্যান করুন।'
              : 'Browser lacks BarcodeDetector API. Use a USB Barcode/QR scanner.'
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'],
        });

        const loop = async () => {
          if (cancelled) return;
          try {
            if (videoRef.current && videoRef.current.readyState >= 2) {
              const found = await detector.detect(videoRef.current);
              if (found && found.length > 0 && found[0].rawValue) {
                const rawVal = String(found[0].rawValue).trim();
                const now = Date.now();
                if (
                  lastScannedAtRef.current.code !== rawVal ||
                  now - lastScannedAtRef.current.ts > 1400
                ) {
                  lastScannedAtRef.current = { code: rawVal, ts: now };
                  handleScanCodeSubmit(rawVal);
                }
              }
            }
          } catch {
            // ignore detection error
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        setCameraError(
          lang === 'bn'
            ? 'ক্যামেরার অনুমতি মেলেনি। ব্রাউজার পারমিশন দিন অথবা USB স্ক্যানার ব্যবহার করুন।'
            : 'Camera permission denied. Allow camera or use USB scanner.'
        );
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [cameraOpen, lang, products]);

  const updateCartQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const prod = item.productId
            ? products.find((p) => p.id === item.productId)
            : null;
          const maxQty = prod ? prod.stockQty : 99999;
          const nextQty = roundStockQty(Math.min(maxQty, item.qty + delta));
          if (nextQty <= 0) return null;
          return {
            ...item,
            qty: nextQty,
            totalPrice: roundMoney(nextQty * item.unitPrice),
          };
        })
        .filter(Boolean) as SaleItem[]
    );
  };

  const setCartQtyExact = (id: string, rawVal: string) => {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const prod = item.productId
          ? products.find((p) => p.id === item.productId)
          : null;
        const maxQty = prod ? prod.stockQty : 99999;
        const clamped = roundStockQty(Math.min(maxQty, Math.max(0.001, parsed)));
        if (prod && parsed > prod.stockQty) {
          setScanFeedback({
            type: 'error',
            message:
              lang === 'bn'
                ? `"${prod.name}" এর সর্বোচ্চ স্টক ${formatQtyWithUnit(
                    prod.stockQty,
                    prod.unit,
                    lang
                  )}!`
                : `Maximum available stock for "${prod.name}" is ${formatQtyWithUnit(
                    prod.stockQty,
                    prod.unit,
                    lang
                  )}.`,
          });
        }
        return {
          ...item,
          qty: clamped,
          totalPrice: roundMoney(clamped * item.unitPrice),
        };
      })
    );
  };

  const updateCartPrice = (id: string, price: number) => {
    const clean = Math.max(0, Number.isFinite(price) ? price : 0);
    setCart((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, unitPrice: clean, totalPrice: roundMoney(clean * item.qty) }
          : item
      )
    );
  };

  const updateCartCost = (id: string, cost: number) => {
    const clean = Math.max(0, Number.isFinite(cost) ? cost : 0);
    setCart((prev) =>
      prev.map((item) => (item.id === id ? { ...item, purchasePrice: clean } : item))
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    const price = roundMoney(Number(manualPrice) || 0);
    const qty = Math.max(0.001, roundStockQty(Number(manualQty) || 1));
    const cost = roundMoney(Number(manualCost) || 0);
    if (price <= 0) return;

    setCart((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        productId: null,
        name: manualName.trim() || 'Manual Sale Entry',
        unit: manualUnit,
        qty,
        unitPrice: price,
        purchasePrice: cost,
        totalPrice: roundMoney(price * qty),
        isManual: true,
      },
    ]);
    setManualName('');
    setManualPrice('');
    setManualCost('0');
    setManualQty('1');
    setManualUnit('piece');
    setManualOpen(false);
  };

  const subtotal = useMemo(
    () => roundMoney(cart.reduce((s, item) => s + item.totalPrice, 0)),
    [cart]
  );
  const totalCartCost = useMemo(
    () => roundMoney(cart.reduce((s, item) => s + item.purchasePrice * item.qty, 0)),
    [cart]
  );
  const discountVal = Math.max(0, roundMoney(Number(discount) || 0));
  const grandTotal = Math.max(0, roundMoney(subtotal - discountVal));
  const estimatedProfit = roundMoney(grandTotal - totalCartCost);
  const paidVal =
    paidAmount === '' ? grandTotal : Math.max(0, roundMoney(Number(paidAmount) || 0));
  const dueVal = Math.max(0, roundMoney(grandTotal - paidVal));

  const handleCompleteSale = async () => {
    if (cart.length === 0 || isSubmitting) return;

    // Validate stock limits across all non-manual cart items
    for (const item of cart) {
      if (item.productId) {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) continue;
        if (item.qty > prod.stockQty + 0.0001) {
          setScanFeedback({
            type: 'error',
            message:
              lang === 'bn'
                ? `"${prod.name}" এর পর্যাপ্ত স্টক নেই (মজুদ: ${formatQtyWithUnit(
                    prod.stockQty,
                    prod.unit,
                    lang
                  )})।`
                : `Insufficient stock for "${prod.name}" (available: ${formatQtyWithUnit(
                    prod.stockQty,
                    prod.unit,
                    lang
                  )}).`,
          });
          return;
        }
      }
    }

    setIsSubmitting(true);
    try {
      const totalCost = roundMoney(cart.reduce((s, item) => s + item.purchasePrice * item.qty, 0));
      const profit = roundMoney(grandTotal - totalCost);
      const dateStamp = selectedDate.replace(/-/g, '').slice(2);
      const randCode = Math.random().toString(16).slice(2, 7).toUpperCase();
      const invoiceNo = `HN-${dateStamp}-${randCode}`;

      const matchedCust = customers.find(
        (c) => customerPhone.trim() && c.phone === customerPhone.trim()
      );

      const newInvoice: SaleInvoice = {
        id: generateUuid(),
        invoiceNo,
        saleDate: selectedDate,
        createdAt: new Date().toISOString(),
        customerId: matchedCust?.id || null,
        customerName:
          customerName.trim() || (lang === 'bn' ? 'নগদ কাস্টমার' : 'Walk-in Customer'),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        items: cart,
        subtotal,
        discount: discountVal,
        grandTotal,
        paidAmount: paidVal,
        dueAmount: dueVal,
        paymentMethod: dueVal > 0 && paidVal === 0 ? 'DUE' : paymentMethod,
        totalCost,
        profit,
        salesmanId: session.salesmanId || null,
        salesmanName: session.displayName,
      };

      await onCreateSale(newInvoice);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setDiscount('0');
      setPaidAmount('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 lg:pb-6">
      {/* Top POS Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold text-[#1F1214]">{t.sellProduct}</h2>
        <CalendarDatePicker
          lang={lang}
          value={selectedDate}
          label={formatShortDateTag(selectedDate, lang)}
          onChange={onChangeDate}
          buttonClassName="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#EFE3E4] text-sm font-bold text-[#1F1214] cursor-pointer hover:bg-[#FAF0F1]"
          align="right"
        />
      </div>

      {/* Blush Summary Banner */}
      <div className="rounded-2xl bg-[#FDECEC] border border-[#F6D3D5] p-4 flex flex-wrap items-center justify-between gap-4">
        <div onClick={onOpenReports} className="cursor-pointer space-y-0.5">
          <div className="text-base sm:text-lg font-extrabold text-[#8C0D18] tabular-nums">
            {formatShortDateTag(selectedDate, lang)}{' '}
            {lang === 'bn' ? 'এর বিক্রি:' : 'Sales:'} {formatMoney(dailySummary.total, lang)}
            {isOwner && (
              <span className="ml-3 text-xs sm:text-sm font-bold text-emerald-700">
                ({lang === 'bn' ? 'লাভ:' : 'Profit:'} {formatMoney(dailySummary.profit, lang)})
              </span>
            )}
          </div>
          <div className="text-xs font-semibold text-[#8C0D18]/85">
            {formatCount(dailySummary.count, lang)}
            {lang === 'bn'
              ? `টি ইনভয়েস (${formatCount(dailySummary.pcs, lang)} পরিমাণ) · রিপোর্ট দেখতে ট্যাপ করুন`
              : ` invoices (${formatCount(dailySummary.pcs, lang)} total qty) — click for full report`}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenReports}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
        >
          <ReceiptText className="w-4 h-4" />
          <span>{lang === 'bn' ? 'রিপোর্ট' : 'Report'}</span>
        </button>
      </div>

      {/* Auto-Scan Barcode / QR Code Bar */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <ScanBarcode className="w-4 h-4 text-[#8C0D18] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={scanInputRef}
              type="text"
              value={scanCode}
              onChange={(e) => {
                const val = e.target.value;
                setScanCode(val);
                const exact = findProductByCode(val);
                if (exact) {
                  handleScanCodeSubmit(val);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleScanCodeSubmit(scanCode);
                }
              }}
              placeholder={
                lang === 'bn'
                  ? 'বারকোড / QR কোড স্ক্যান করুন (USB স্ক্যানার বা Enter চাপলেই কার্টে যোগ হবে)...'
                  : 'Scan Barcode / QR Code (auto-adds directly to cart)...'
              }
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setCameraError('');
              setCameraOpen((v) => !v);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              cameraOpen
                ? 'bg-[#1F1214] text-white'
                : 'bg-[#8C0D18] hover:bg-[#700912] text-white'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>
              {cameraOpen
                ? lang === 'bn'
                  ? 'ক্যামেরা বন্ধ করুন'
                  : 'Close Scanner'
                : lang === 'bn'
                ? 'ক্যামেরা স্ক্যান (QR / বারকোড)'
                : 'Scan Camera'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            + {lang === 'bn' ? 'ম্যানুয়াল বিক্রি' : 'Manual Sale'}
          </button>
        </div>

        {scanFeedback && (
          <div
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${
              scanFeedback.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-red-50 border border-red-200 text-red-700'
            }`}
          >
            {scanFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{scanFeedback.message}</span>
          </div>
        )}

        {cameraOpen && (
          <div className="rounded-xl border border-[#EFE3E4] bg-black/95 p-3 space-y-2 text-white">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">
                {lang === 'bn'
                  ? 'পণ্যটির বারকোড বা QR কোড ক্যামেরার সামনে ধরুন — সাথে সাথে কার্টে যোগ হবে'
                  : 'Hold Barcode or QR code in front of camera — adds straight to cart'}
              </span>
              <button
                type="button"
                onClick={() => setCameraOpen(false)}
                className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer font-bold"
              >
                {lang === 'bn' ? 'বন্ধ' : 'Close'}
              </button>
            </div>
            <video
              ref={videoRef}
              muted
              playsInline
              className="w-full max-h-52 rounded-lg object-cover bg-black"
            />
            {cameraError && <div className="text-xs text-amber-300">{cameraError}</div>}
          </div>
        )}
      </div>

      {/* Main Split: Left Stock Grid + Right Checkout Cart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Stock Product List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchInput.trim()) {
                  e.preventDefault();
                  const exact = findProductByCode(searchInput);
                  if (exact) {
                    handleScanCodeSubmit(searchInput);
                    setSearchInput('');
                  } else if (filteredProducts.length === 1) {
                    addToCart(filteredProducts[0], Math.min(1, filteredProducts[0].stockQty));
                    setSearchInput('');
                  }
                }
              }}
              placeholder={t.search}
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          <div className="text-base font-bold text-[#1F1214]">
            {t.stockProducts} ({formatCount(filteredProducts.length, lang)})
          </div>

          <div className="space-y-3">
            {visibleProducts.map((p) => {
              const inCart = cart.find((c) => c.productId === p.id);
              const remainingQty = Math.max(0, roundStockQty(p.stockQty - (inCart?.qty || 0)));
              const outOfStock = p.stockQty <= 0;
              const maxedOut = remainingQty <= 0;
              const unitShort = formatUnitLabel(p.unit, lang);
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedProductId(p.id)}
                  className={`bg-white border rounded-2xl p-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    outOfStock ? 'opacity-75' : ''
                  } ${
                    inCart ? 'border-[#8C0D18] bg-[#FFFBFB]' : 'border-[#EFE3E4] hover:border-[#D7B6B9]'
                  }`}
                  title={lang === 'bn' ? 'বিস্তারিত দেখতে ক্লিক করুন' : 'Click to view details'}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0 overflow-hidden">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Package className="w-6 h-6" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-bold text-[#1F1214] truncate">
                        {p.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
                        <span className={remainingQty <= 0 ? 'text-red-600' : 'text-[#D94854]'}>
                          {lang === 'bn' ? 'বাকি স্টক:' : 'Stock:'}{' '}
                          {formatQtyWithUnit(remainingQty, p.unit, lang)}
                        </span>
                        {inCart && (
                          <span className="text-[11px] font-bold text-emerald-700">
                            (
                            {lang === 'bn'
                              ? `কার্টে ${formatCount(inCart.qty, lang)} · মোট ${formatCount(
                                  p.stockQty,
                                  lang
                                )}`
                              : `${formatCount(inCart.qty, lang)} in cart · ${formatCount(
                                  p.stockQty,
                                  lang
                                )} total`}
                            )
                          </span>
                        )}
                        {(p.barcode || p.sku) && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[#6B5B5D] bg-[#FAF5F5] px-1.5 py-0.5 rounded border border-[#EFE3E4]">
                            {p.codeType === 'qr' ? (
                              <QrCode className="w-3 h-3 text-[#8C0D18]" />
                            ) : (
                              <ScanBarcode className="w-3 h-3 text-[#8C0D18]" />
                            )}
                            {p.barcode || p.sku}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="text-sm font-extrabold text-[#8C0D18] tabular-nums">
                          {formatMoney(p.sellingPrice, lang)} / {unitShort}
                        </span>
                        {isOwner && (
                          <span className="text-[11px] font-semibold text-[#7D6669] tabular-nums">
                            ({lang === 'bn' ? 'ক্রয়:' : 'Buy:'} {formatMoney(p.purchasePrice, lang)})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Sell & Inline Stepper Controls */}
                  {outOfStock ? (
                    <span className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-500 text-xs font-bold shrink-0">
                      {lang === 'bn' ? 'স্টক শেষ' : 'Out'}
                    </span>
                  ) : inCart ? (
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => updateCartQty(inCart.id, -1)}
                        className="w-9 h-9 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] hover:bg-[#FBE4E6] flex items-center justify-center cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="min-w-[36px] text-center text-sm font-extrabold text-[#8C0D18] tabular-nums">
                        {formatCount(inCart.qty, lang)}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToCart(p, Math.min(1, remainingQty))}
                        disabled={maxedOut}
                        className="w-9 h-9 rounded-full bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 text-white flex items-center justify-center cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {p.stockQty >= 0.5 && p.unit && p.unit !== 'piece' && (
                        <button
                          type="button"
                          onClick={() => addToCart(p, 0.5)}
                          className="px-2.5 py-2 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs font-bold cursor-pointer"
                          title={lang === 'bn' ? '০.৫ যোগ করুন' : 'Add 0.5'}
                        >
                          +0.5
                        </button>
                      )}
                      {p.stockQty >= 2 && (!p.unit || p.unit === 'piece') && (
                        <button
                          type="button"
                          onClick={() => addToCart(p, 2)}
                          className="px-2.5 py-2 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs font-bold cursor-pointer"
                          title={lang === 'bn' ? '২ যোগ করুন' : 'Add 2'}
                        >
                          +2
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => addToCart(p, Math.min(1, p.stockQty))}
                        className="px-3.5 h-10 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                        aria-label="Add to cart"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'কার্ট' : 'Cart'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {filteredProducts.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 40)}
                className="w-full py-2.5 rounded-xl bg-white border border-[#EFE3E4] hover:border-[#8C0D18] text-xs font-bold text-[#8C0D18] cursor-pointer"
              >
                {lang === 'bn'
                  ? `আরও পণ্য দেখুন (${formatCount(filteredProducts.length - visibleLimit, lang)}টি বাকি)`
                  : `Show more (${filteredProducts.length - visibleLimit} remaining)`}
              </button>
            )}
          </div>
        </div>

        {/* Right Checkout Cart Panel */}
        <div
          ref={cartPanelRef}
          className="lg:col-span-5 bg-white border border-[#EFE3E4] rounded-3xl p-5 space-y-4 lg:sticky lg:top-2"
        >
          <div className="flex items-center justify-between border-b border-[#F3E9EA] pb-3">
            <div className="flex items-center gap-2 font-bold text-base text-[#1F1214]">
              <ShoppingCart className="w-5 h-5 text-[#8C0D18]" />
              <span>{lang === 'bn' ? 'বিক্রির বিল / কার্ট' : 'Billing Cart'}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#8C0D18] tabular-nums">
                {formatCount(
                  roundStockQty(cart.reduce((s, i) => s + i.qty, 0)),
                  lang
                )}{' '}
                {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-[11px] font-bold text-[#7D6669] hover:text-red-600 underline cursor-pointer"
                >
                  {lang === 'bn' ? 'খালি করুন' : 'Clear'}
                </button>
              )}
            </div>
          </div>

          {cart.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#7D6669]">
              {lang === 'bn'
                ? 'বাম পাশ থেকে পণ্যের "কার্ট" বাটনে ক্লিক করুন অথবা বারকোড/QR স্ক্যান করুন। পণ্যের ওপর ক্লিক করলে বিস্তারিত দেখা যাবে।'
                : 'Click "Cart" on any product or scan Barcode/QR to add it to the bill. Click a product to view details.'}
            </div>
          ) : (
            <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
              {cart.map((item) => {
                const lineProfit = (item.unitPrice - item.purchasePrice) * item.qty;
                const unitShort = formatUnitLabel(item.unit, lang);
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl bg-[#FCF8F8] border border-[#EFE3E4] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-[#1F1214] leading-snug">
                        {item.name}{' '}
                        <span className="text-xs font-normal text-[#7D6669]">({unitShort})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        className="text-[#9B8587] hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Decimal-capable Quantity stepper + Quick 0.5 / 1 / 2 presets */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, item.qty > 1 ? -1 : -0.5)}
                          className="w-7 h-7 rounded-lg bg-white border border-[#E7D7D8] hover:bg-[#FAF0F1] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          value={item.qty}
                          onChange={(e) => setCartQtyExact(item.id, e.target.value)}
                          className="w-16 py-1 px-1 text-center text-xs font-bold tabular-nums bg-white border border-[#E7D7D8] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, 1)}
                          className="w-7 h-7 rounded-lg bg-white border border-[#E7D7D8] hover:bg-[#FAF0F1] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {[0.5, 1, 2].map((preset) => (
                          <button
                            type="button"
                            key={preset}
                            onClick={() => setCartQtyExact(item.id, String(preset))}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer border ${
                              Math.abs(item.qty - preset) < 0.001
                                ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                                : 'bg-white text-[#4B393B] border-[#E7D7D8]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <span className="text-sm font-extrabold text-[#8C0D18] tabular-nums">
                        {formatMoney(item.totalPrice, lang)}
                      </span>
                    </div>

                    {/* Sell Price & Owner-Only Purchase Price + Profit */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EFE3E4]/70 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#7D6669] font-semibold">
                          {lang === 'bn' ? 'বিক্রয়:' : 'Sell:'}
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={item.unitPrice}
                          onChange={(e) => updateCartPrice(item.id, Number(e.target.value))}
                          className="w-24 px-2 py-1 rounded-lg bg-white border border-[#E7D7D8] text-xs font-bold text-right tabular-nums"
                        />
                      </div>

                      {isOwner && (
                        <>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#7D6669] font-semibold">
                              {lang === 'bn' ? 'ক্রয়:' : 'Buy:'}
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={item.purchasePrice}
                              onChange={(e) => updateCartCost(item.id, Number(e.target.value))}
                              className="w-22 px-2 py-1 rounded-lg bg-white border border-[#E7D7D8] text-xs font-bold text-right tabular-nums"
                            />
                          </div>
                          <span
                            className={`font-bold tabular-nums ${
                              lineProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {lang === 'bn' ? 'লাভ:' : 'Profit:'} {formatMoney(lineProfit, lang)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Customer Info */}
          <div className="space-y-2.5 pt-2 border-t border-[#F3E9EA]">
            <div className="text-xs font-bold text-[#4B393B]">
              {lang === 'bn' ? 'কাস্টমারের তথ্য' : 'Customer Info'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={lang === 'bn' ? 'কাস্টমারের নাম' : 'Customer Name'}
                className="px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerPhone(val);
                  const found = customers.find((c) => c.phone === val.trim());
                  if (found && !customerName) setCustomerName(found.name);
                }}
                placeholder={lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone Number'}
                className="px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
              />
            </div>
          </div>

          {/* Payment Method */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#4B393B]">
              {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'] as PaymentMethod[]).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setPaymentMethod(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                    paymentMethod === m
                      ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                      : 'bg-white text-[#4B393B] border-[#E7D7D8]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Totals, Cost/Profit (Owner) & Paid/Due */}
          <div className="space-y-2 pt-2 border-t border-[#F3E9EA] text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#4B393B]">{t.subtotal}</span>
              <span className="font-bold tabular-nums">{formatMoney(subtotal, lang)}</span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[#4B393B]">
                {lang === 'bn' ? 'ডিসকাউন্ট (৳)' : 'Discount (৳)'}
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-28 px-2.5 py-1 rounded-lg border border-[#E7D7D8] text-right font-bold tabular-nums text-sm"
              />
            </div>

            <div className="flex items-center justify-between text-base font-extrabold text-[#8C0D18] pt-1 border-t border-[#F3E9EA]">
              <span>{t.totalBill}</span>
              <span className="tabular-nums text-xl">{formatMoney(grandTotal, lang)}</span>
            </div>

            {isOwner && cart.length > 0 && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center justify-between text-xs font-bold">
                <span className="text-[#4B393B] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
                  {lang === 'bn' ? 'ক্রয়' : 'Cost'}: {formatMoney(totalCartCost, lang)}
                </span>
                <span className={estimatedProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                  {lang === 'bn' ? 'সম্ভাব্য লাভ:' : 'Est. Profit:'}{' '}
                  {formatMoney(estimatedProfit, lang)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {t.paid} (৳)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  placeholder={String(grandTotal)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E7D7D8] font-bold tabular-nums text-sm text-emerald-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {t.due} (৳)
                </label>
                <div className="w-full px-3 py-2 rounded-xl bg-[#FAF7F7] border border-[#EFE3E4] font-bold tabular-nums text-sm text-[#8C0D18]">
                  {formatMoney(dueVal, lang)}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCompleteSale}
            disabled={cart.length === 0 || isSubmitting}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
          >
            <FileText className="w-4 h-4" />
            <span>
              {isSubmitting
                ? lang === 'bn'
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Completing Sale...'
                : lang === 'bn'
                ? 'বিক্রি সম্পন্ন ও ক্যাশ মেমো তৈরি করুন'
                : 'Complete Sale & Generate Invoice'}
            </span>
          </button>
        </div>
      </div>

      {/* Today's Sales List & Totals directly on POS Sell Screen */}
      <section className="bg-white border border-[#EFE3E4] rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3E9EA] pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#1F1214]">
              {lang === 'bn'
                ? `আজকের বিক্রির লিস্ট (${formatShortDateTag(selectedDate, lang)})`
                : `Sales List (${formatShortDateTag(selectedDate, lang)})`}
            </h3>
            <p className="text-xs text-[#7D6669] tabular-nums">
              {formatCount(dailySummary.count, lang)} {lang === 'bn' ? 'টি ইনভয়েস' : 'Invoices'} ·{' '}
              {formatCount(dailySummary.pcs, lang)} {lang === 'bn' ? 'পরিমাণ' : 'Qty'} · {t.sales}:{' '}
              <strong className="text-[#8C0D18]">{formatMoney(dailySummary.total, lang)}</strong> ·{' '}
              {t.paid}: <strong className="text-emerald-700">{formatMoney(dailySummary.cash, lang)}</strong> ·{' '}
              {t.due}: <strong className="text-red-600">{formatMoney(dailySummary.due, lang)}</strong>
              {isOwner && (
                <>
                  {' '}
                  · {t.netProfit}:{' '}
                  <strong className="text-emerald-700">{formatMoney(dailySummary.profit, lang)}</strong>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenReports}
            className="px-3.5 py-1.5 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] text-xs font-bold hover:bg-[#FBE4E6] cursor-pointer"
          >
            {lang === 'bn' ? 'বিস্তারিত রিপোর্ট' : 'Full Report'}
          </button>
        </div>

        {dayInvoices.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#7D6669]">
            {lang === 'bn'
              ? 'এই তারিখে এখনো কোনো বিক্রি হয়নি।'
              : 'No sales recorded for this date yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#F3E9EA]">
            {dayInvoices.map((inv) => (
              <div
                key={inv.id}
                onClick={() => onOpenInvoice(inv)}
                className="py-3 px-2 hover:bg-[#FCF8F8] rounded-xl flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#1F1214] font-mono-num">
                      {inv.invoiceNo}{' '}
                      <span className="font-sans font-semibold text-[#4B393B]">
                        · {inv.customerName}
                      </span>
                    </div>
                    <div className="text-xs text-[#7D6669] truncate">
                      {inv.items
                        .map(
                          (it) =>
                            `${it.name} (${formatQtyWithUnit(it.qty, it.unit, lang)})`
                        )
                        .join(', ')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-extrabold text-[#8C0D18] tabular-nums">
                      {formatMoney(inv.grandTotal, lang)}
                    </div>
                    <div className="text-[11px] font-semibold text-[#7D6669] tabular-nums">
                      {inv.paymentMethod}
                      {inv.dueAmount > 0
                        ? ` · ${t.due}: ${formatMoney(inv.dueAmount, lang)}`
                        : isOwner
                        ? ` · ${lang === 'bn' ? 'লাভ:' : 'Profit:'} ${formatMoney(inv.profit, lang)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenInvoice(inv);
                    }}
                    className="p-2 rounded-lg bg-[#FAF5F5] hover:bg-[#FDF0F1] text-[#8C0D18] cursor-pointer"
                    title={lang === 'bn' ? 'মেমো দেখুন ও প্রিন্ট' : 'View & Print Memo'}
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sticky Mobile / Tablet Checkout Bar */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EFE3E4] px-4 py-3 shadow-lg flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold text-[#7D6669]">
              {formatCount(
                roundStockQty(cart.reduce((s, i) => s + i.qty, 0)),
                lang
              )}{' '}
              {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
            </div>
            <div className="text-lg font-extrabold text-[#8C0D18] tabular-nums">
              {formatMoney(grandTotal, lang)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => cartPanelRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="px-3.5 py-2.5 rounded-full border border-[#E7D7D8] text-[#8C0D18] text-xs font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'কার্ট দেখুন' : 'View Cart'}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleCompleteSale}
              className="px-4 py-2.5 rounded-full bg-[#8C0D18] disabled:bg-gray-300 text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              {isSubmitting
                ? lang === 'bn'
                  ? 'হচ্ছে...'
                  : 'Saving...'
                : lang === 'bn'
                ? 'বিক্রি সম্পন্ন'
                : 'Complete Sale'}
            </button>
          </div>
        </div>
      )}

      {/* Manual Sale Entry Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 space-y-4 border border-[#EFE3E4] shadow-2xl">
            <h3 className="text-lg font-bold text-[#8C0D18]">
              {lang === 'bn' ? 'ম্যানুয়াল বিক্রি এন্ট্রি' : 'Manual Sale Entry'}
            </h3>
            <form onSubmit={handleAddManualItem} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'বিবরণ / পণ্যের নাম' : 'Item Description'}
                </label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Manual Sale Entry"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7D7D8] text-sm"
                />
              </div>
              <div className={`grid ${isOwner ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2.5`}>
                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'দর (৳) *' : 'Price (৳) *'}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7D7D8] text-sm font-bold tabular-nums"
                  />
                </div>
                {isOwner && (
                  <div>
                    <label className="block text-xs font-bold text-[#4B393B] mb-1">
                      {lang === 'bn' ? 'ক্রয় (৳)' : 'Cost (৳)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={manualCost}
                      onChange={(e) => setManualCost(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#E7D7D8] text-sm font-bold tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
                  </label>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    value={manualQty}
                    onChange={(e) => setManualQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E7D7D8] text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'একক' : 'Unit'}
                  </label>
                  <select
                    value={manualUnit}
                    onChange={(e) => setManualUnit(e.target.value as ProductUnit)}
                    className="w-full px-2 py-2 rounded-xl border border-[#E7D7D8] text-sm font-bold"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u.id} value={u.id}>
                        {lang === 'bn' ? u.shortBn : u.shortEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="flex-1 py-2.5 rounded-full border border-[#E7D7D8] text-sm font-bold text-[#8C0D18] cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-full bg-[#8C0D18] text-white text-sm font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'বিলে যোগ করুন' : 'Add to Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ProductDetailsModal
        lang={lang}
        product={selectedProduct}
        session={session}
        cartQty={
          selectedProduct
            ? cart.find((c) => c.productId === selectedProduct.id)?.qty || 0
            : 0
        }
        onClose={() => setSelectedProductId(null)}
        onAddToCart={(prod) => {
          const inCartItem = cart.find((c) => c.productId === prod.id);
          const rem = Math.max(0, roundStockQty(prod.stockQty - (inCartItem?.qty || 0)));
          if (rem > 0) addToCart(prod, Math.min(1, rem));
        }}
      />
    </div>
  );
};
