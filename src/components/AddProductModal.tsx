import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Calendar,
  ChevronDown,
  Smartphone,
  Search,
  Check,
  QrCode,
  ScanBarcode,
  Sparkles,
  Camera,
  Loader2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Language, Product, ProductCategoryId, ProductUnit } from '../types';
import {
  BRANDS_BY_CATEGORY,
  COLOR_OPTIONS,
  MODELS_BY_BRAND_AND_CATEGORY,
  PRODUCT_CATEGORIES,
  RAM_OPTIONS,
  ROM_OPTIONS,
} from '../data/electronicsCatalog';
import { getTodayISO, PRODUCT_UNITS, roundStockQty, shiftISODate } from '../data/translations';
import { ensureUuid } from '../services/supabaseService';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (product: Product) => Promise<boolean | void> | void;
  lang: Language;
  editProduct?: Product | null;
  defaultLowStock?: number;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  isOpen,
  onClose,
  onSave,
  lang,
  editProduct,
  defaultLowStock = 5,
}) => {
  const today = getTodayISO();
  const yesterday = shiftISODate(today, -1);

  const [category, setCategory] = useState<ProductCategoryId>('mobile');
  const [entryDate, setEntryDate] = useState<string>(today);
  const [brand, setBrand] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [ram, setRam] = useState<string>('');
  const [rom, setRom] = useState<string>('');
  const [colors, setColors] = useState<string[]>(['Black']);
  const [customColorInput, setCustomColorInput] = useState<string>('');
  const [customName, setCustomName] = useState<string>('');
  const [purchasePrice, setPurchasePrice] = useState<string>('');
  const [sellingPrice, setSellingPrice] = useState<string>('');
  const [stockQty, setStockQty] = useState<string>('1');
  const [unit, setUnit] = useState<ProductUnit>('piece');
  const [lowStockThreshold, setLowStockThreshold] = useState<string>(String(defaultLowStock));
  const [imeiOrSerial, setImeiOrSerial] = useState<string>('');
  const [codeType, setCodeType] = useState<'none' | 'barcode' | 'qr'>('none');
  const [barcode, setBarcode] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [issue, setIssue] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Camera Scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Pickers (Screenshot 8 style)
  const [brandPickerOpen, setBrandPickerOpen] = useState(false);
  const [brandSearch, setBrandSearch] = useState('');
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editProduct) {
      setCategory(editProduct.category);
      setEntryDate(editProduct.entryDate || today);
      setBrand(editProduct.brand);
      setModel(editProduct.model);
      setRam(editProduct.ram || '');
      setRom(editProduct.rom || '');
      setColors(editProduct.colors.length ? editProduct.colors : ['Black']);
      setCustomName(editProduct.name);
      setPurchasePrice(String(editProduct.purchasePrice));
      setSellingPrice(String(editProduct.sellingPrice));
      setStockQty(String(editProduct.stockQty));
      setUnit(editProduct.unit || 'piece');
      setLowStockThreshold(String(editProduct.lowStockThreshold || defaultLowStock));
      setImeiOrSerial(editProduct.imeiOrSerial || '');
      setCodeType(editProduct.codeType || (editProduct.barcode ? 'barcode' : 'none'));
      setBarcode(editProduct.barcode || '');
      setImageUrl(editProduct.imageUrl || '');
      setIssue(editProduct.issue || '');
    } else {
      setCategory('mobile');
      setEntryDate(today);
      setBrand('');
      setModel('');
      setRam('');
      setRom('');
      setColors(['Black']);
      setCustomColorInput('');
      setCustomName('');
      setPurchasePrice('');
      setSellingPrice('');
      setStockQty('1');
      setUnit('piece');
      setLowStockThreshold(String(defaultLowStock));
      setImeiOrSerial('');
      setCodeType('none');
      setBarcode('');
      setImageUrl('');
      setIssue('');
    }
    setErrorMsg('');
    setIsSaving(false);
    setScannerOpen(false);
    setScannerError('');
  }, [isOpen, editProduct, today, defaultLowStock]);

  // Camera Barcode/QR Scanner loop
  useEffect(() => {
    if (!scannerOpen) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setScannerError(
            lang === 'bn'
              ? 'এই ব্রাউজারে ক্যামেরা অ্যাক্সেস পাওয়া যায়নি। USB স্ক্যানার দিয়ে স্ক্যান করুন বা কোড লিখুন।'
              : 'Camera access is not available here. Use a USB scanner or type the code.'
          );
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        const DetectorCtor = (window as any).BarcodeDetector;
        if (!DetectorCtor) {
          setScannerError(
            lang === 'bn'
              ? 'ব্রাউজারের অটো-ক্যামেরা ডিটেক্টর নেই। USB/Bluetooth স্ক্যানার দিয়ে ইনপুট বক্সে স্ক্যান করুন।'
              : 'Camera BarcodeDetector is unsupported in this browser. Use a USB/Bluetooth scanner in the box.'
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'],
        });

        const scanTick = async () => {
          if (cancelled) return;
          try {
            if (videoRef.current && videoRef.current.readyState >= 2) {
              const found = await detector.detect(videoRef.current);
              if (found && found.length > 0 && found[0].rawValue) {
                const rawVal = String(found[0].rawValue).trim();
                const fmt = String(found[0].format || '').toLowerCase();
                setBarcode(rawVal);
                setCodeType(fmt.includes('qr') ? 'qr' : 'barcode');
                setScannerOpen(false);
                return;
              }
            }
          } catch {
            // ignore frame detection errors
          }
          rafId = requestAnimationFrame(scanTick);
        };
        rafId = requestAnimationFrame(scanTick);
      } catch {
        setScannerError(
          lang === 'bn'
            ? 'ক্যামেরার অনুমতি পাওয়া যায়নি। ব্রাউজার পারমিশন দিন অথবা USB স্ক্যানার ব্যবহার করুন।'
            : 'Camera permission denied. Allow camera access or use a USB scanner.'
        );
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [scannerOpen, lang]);

  const activeCategoryMeta = useMemo(
    () => PRODUCT_CATEGORIES.find((c) => c.id === category) || PRODUCT_CATEGORIES[0],
    [category]
  );

  const availableBrands = useMemo(() => {
    const list = BRANDS_BY_CATEGORY[category] || [];
    if (!brandSearch.trim()) return list;
    const q = brandSearch.toLowerCase();
    return list.filter((b) => b.toLowerCase().includes(q));
  }, [category, brandSearch]);

  const availableModels = useMemo(() => {
    const catModels = MODELS_BY_BRAND_AND_CATEGORY[category] || {};
    const list = catModels[brand] || [];
    if (!modelSearch.trim()) return list;
    const q = modelSearch.toLowerCase();
    return list.filter((m) => m.toLowerCase().includes(q));
  }, [category, brand, modelSearch]);

  const toggleColor = (colorId: string) => {
    setColors((prev) =>
      prev.includes(colorId) ? prev.filter((c) => c !== colorId) : [...prev, colorId]
    );
  };

  const generatedName = useMemo(() => {
    const base = [brand, model].filter(Boolean).join(' ').trim();
    const specParts: string[] = [];
    if (ram || rom) {
      specParts.push([ram, rom].filter(Boolean).join('/'));
    }
    if (colors.length > 0) {
      specParts.push(colors.join(', '));
    }
    if (!base) return '';
    return specParts.length > 0 ? `${base} (${specParts.join(', ')})` : base;
  }, [brand, model, ram, rom, colors]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const finalBrand = brand.trim();
    const finalModel = model.trim();
    const finalName = (customName.trim() || generatedName || `${finalBrand} ${finalModel}`).trim();

    if (!finalBrand) {
      setErrorMsg(lang === 'bn' ? 'কোম্পানির নাম নির্বাচন করুন।' : 'Please select a brand/company.');
      return;
    }
    if (!finalModel && !finalName) {
      setErrorMsg(lang === 'bn' ? 'মডেল নির্বাচন বা লিখুন।' : 'Please select or enter a model.');
      return;
    }

    const pPrice = Number(purchasePrice) || 0;
    const sPrice = Number(sellingPrice) || 0;
    const qty = Math.max(0, roundStockQty(Number(stockQty) || 0));

    if (pPrice <= 0) {
      setErrorMsg(
        lang === 'bn'
          ? 'সঠিক ক্রয় মূল্য (কেনা দাম) দিন।'
          : 'Please enter a valid purchase/buy price.'
      );
      return;
    }
    if (sPrice <= 0) {
      setErrorMsg(lang === 'bn' ? 'সঠিক বিক্রয় মূল্য দিন।' : 'Please enter a valid selling price.');
      return;
    }

    const allColors = [...colors];
    if (customColorInput.trim() && !allColors.includes(customColorInput.trim())) {
      allColors.push(customColorInput.trim());
    }

    const trimmedCode = barcode.trim();
    const generatedFallbackCode =
      codeType !== 'none' && !trimmedCode
        ? `HN${entryDate.replace(/-/g, '').slice(2)}${Math.floor(1000 + Math.random() * 9000)}`
        : trimmedCode;

    const product: Product = {
      id: ensureUuid(editProduct?.id),
      sku:
        editProduct?.sku ||
        (generatedFallbackCode || `STK-${entryDate.replace(/-/g, '').slice(2)}-${Math.floor(100 + Math.random() * 900)}`),
      codeType,
      barcode: codeType === 'none' ? undefined : generatedFallbackCode || undefined,
      category,
      brand: finalBrand,
      model: finalModel || finalName,
      name: finalName,
      unit,
      ram: ram || undefined,
      rom: rom || undefined,
      colors: allColors.length > 0 ? allColors : ['Black'],
      imeiOrSerial: imeiOrSerial.trim() || undefined,
      purchasePrice: pPrice,
      sellingPrice: sPrice,
      stockQty: qty,
      lowStockThreshold: Math.max(0, roundStockQty(Number(lowStockThreshold) || defaultLowStock)),
      entryDate,
      imageUrl: imageUrl.trim() || undefined,
      issue: issue.trim() || undefined,
      createdAt: editProduct?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setIsSaving(true);
    setErrorMsg('');
    try {
      const result = await onSave(product);
      if (result === false) {
        setErrorMsg(
          lang === 'bn'
            ? 'Supabase-এ সিঙ্ক করতে সমস্যা হয়েছে। উপরের নোটিশ দেখুন অথবা আবার চেষ্টা করুন।'
            : 'Failed to sync product to Supabase. Please check the connection notice and try again.'
        );
        return;
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#FDF8F8] w-full max-w-2xl max-h-[92vh] rounded-3xl shadow-2xl border border-[#EFE3E4] flex flex-col overflow-hidden">
        {/* Header (Screenshot 2 style) */}
        <div className="px-6 py-4 bg-white border-b border-[#EFE3E4] flex items-center justify-between shrink-0">
          <h2 className="text-xl font-bold text-[#8C0D18]">
            {editProduct
              ? lang === 'bn'
                ? 'পণ্য সম্পাদনা করুন'
                : 'Edit Product'
              : lang === 'bn'
              ? 'নতুন পণ্য যোগ করুন'
              : 'Add New Product'}
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#FAF0F1] text-[#3D2C2E] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {errorMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {/* Category Tabs (পণ্যের ধরন) */}
          <div>
            <label className="block text-sm font-bold text-[#1F1214] mb-2">
              {lang === 'bn' ? 'পণ্যের ধরন' : 'Product Category'}
            </label>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {PRODUCT_CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    type="button"
                    key={cat.id}
                    onClick={() => {
                      setCategory(cat.id);
                      if (!editProduct) {
                        setBrand('');
                        setModel('');
                      }
                    }}
                    className={`px-4 py-2 rounded-full text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                      active
                        ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                        : 'bg-white text-[#3D2C2E] border-[#E7D7D8] hover:bg-[#FAF0F1]'
                    }`}
                  >
                    {lang === 'bn' ? cat.bn : cat.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Entry Date Card (এন্ট্রি তারিখ *) */}
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-bold text-[#1F1214]">
                <Calendar className="w-4 h-4 text-[#8C0D18]" />
                <span>{lang === 'bn' ? 'এন্ট্রি তারিখ *' : 'Entry Date *'}</span>
              </div>
              <span className="px-3 py-1 rounded-full border border-[#E7D7D8] bg-[#FCF7F7] text-xs font-semibold text-[#1F1214]">
                {entryDate === today
                  ? `${lang === 'bn' ? 'আজ' : 'Today'} (${entryDate})`
                  : entryDate}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setEntryDate(today)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ${
                  entryDate === today
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-white text-[#3D2C2E] border-[#E7D7D8]'
                }`}
              >
                {lang === 'bn' ? 'আজকে' : 'Today'}
              </button>
              <button
                type="button"
                onClick={() => setEntryDate(yesterday)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ${
                  entryDate === yesterday
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-white text-[#3D2C2E] border-[#E7D7D8]'
                }`}
              >
                {lang === 'bn' ? 'গতকাল' : 'Yesterday'}
              </button>
              <label className="relative px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer border bg-white text-[#3D2C2E] border-[#E7D7D8] hover:bg-[#FAF0F1]">
                <span>{lang === 'bn' ? 'ক্যালেন্ডার' : 'Calendar'}</span>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => e.target.value && setEntryDate(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Brand / Company Selector (কোম্পানির নাম সিলেক্ট করুন *) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setBrandPickerOpen(true)}
              className="w-full bg-white border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#7D6669]">
                  {lang === 'bn' ? 'কোম্পানির নাম সিলেক্ট করুন *' : 'Select Brand / Company *'}
                </div>
                <div className={`text-sm font-bold truncate ${brand ? 'text-[#1F1214]' : 'text-[#9B8587]'}`}>
                  {brand || (lang === 'bn' ? 'ব্র্যান্ড বাছাই করুন' : 'Choose brand')}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8C0D18] shrink-0">
                <span className="w-5 h-5 rounded-full bg-[#8C0D18] text-white flex items-center justify-center">
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
                <span>{lang === 'bn' ? 'লিস্ট' : 'List'}</span>
              </span>
            </button>

            {/* Model Selector (মডেল সিলেক্ট করুন *) */}
            <button
              type="button"
              onClick={() => setModelPickerOpen(true)}
              className="w-full bg-white border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#7D6669]">
                  {lang === 'bn' ? 'মডেল সিলেক্ট করুন *' : 'Select Model *'}
                </div>
                <div className={`text-sm font-bold truncate ${model ? 'text-[#1F1214]' : 'text-[#9B8587]'}`}>
                  {model || (lang === 'bn' ? 'মডেল বাছাই করুন' : 'Choose model')}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8C0D18] shrink-0">
                <Smartphone className="w-4 h-4" />
                <span>{lang === 'bn' ? 'মডেল' : 'Model'}</span>
              </span>
            </button>
          </div>

          {/* RAM & ROM Options (When applicable) */}
          {activeCategoryMeta.hasRamRom && (
            <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
              <div>
                <div className="text-xs font-bold text-[#4B393B] mb-2">
                  {lang === 'bn' ? 'র‍্যাম (RAM)' : 'RAM'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {RAM_OPTIONS.map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setRam(ram === r ? '' : r)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer border ${
                        ram === r
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-[#FAF7F7] text-[#3D2C2E] border-[#E7D7D8] hover:bg-[#FDF0F1]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-bold text-[#4B393B] mb-2">
                  {lang === 'bn' ? 'রম / স্টোরেজ (ROM)' : 'ROM / Storage'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ROM_OPTIONS.map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setRom(rom === r ? '' : r)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer border ${
                        rom === r
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-[#FAF7F7] text-[#3D2C2E] border-[#E7D7D8] hover:bg-[#FDF0F1]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Colors Multi-Select (কালার / রঙ সিলেক্ট করুন *) */}
          <div>
            <label className="block text-sm font-bold text-[#1F1214] mb-2">
              {lang === 'bn'
                ? 'কালার / রঙ সিলেক্ট করুন * (একাধিক কালার দিতে পারবেন)'
                : 'Select Color(s) * (Multi-select supported)'}
            </label>
            <div className="flex flex-wrap gap-2 mb-2.5">
              {COLOR_OPTIONS.map((c) => {
                const selected = colors.includes(c.id);
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => toggleColor(c.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer border transition-colors ${
                      selected
                        ? 'bg-[#FDF0F1] border-[#8C0D18] text-[#8C0D18]'
                        : 'bg-white border-[#E7D7D8] text-[#3D2C2E] hover:bg-[#FAF7F7]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{lang === 'bn' ? c.label : c.en}</span>
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={customColorInput}
              onChange={(e) => setCustomColorInput(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'অন্যান্য কালার / রঙ লিখুন (ঐচ্ছিক)'
                  : 'Custom color (optional)'
              }
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          {/* Pricing, Quantity, Unit & Low Stock Threshold */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {lang === 'bn' ? 'ক্রয় মূল্য (৳) *' : 'Purchase Price (৳) *'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm font-bold tabular-nums focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {lang === 'bn' ? 'বিক্রয় মূল্য (৳) *' : 'Selling Price (৳) *'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="0"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm font-bold tabular-nums focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {lang === 'bn' ? 'স্টক পরিমাণ *' : 'Stock Qty *'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm font-bold tabular-nums focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {lang === 'bn' ? 'একক (Unit)' : 'Unit'}
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ProductUnit)}
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm font-bold focus:outline-none focus:border-[#8C0D18]"
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {lang === 'bn' ? u.bn : u.en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {lang === 'bn' ? 'পণ্যের পূর্ণ নাম (স্বয়ংক্রিয়)' : 'Full Display Name'}
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={generatedName || 'e.g. Oppo Reno 12 (6GB/128GB, Black)'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {lang === 'bn' ? 'IMEI / সিরিয়াল নম্বর (ঐচ্ছিক)' : 'IMEI / Serial No (Optional)'}
              </label>
              <input
                type="text"
                value={imeiOrSerial}
                onChange={(e) => setImeiOrSerial(e.target.value)}
                placeholder="e.g. 35482910..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#EFE3E4] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
              />
            </div>
          </div>

          {/* Barcode or QR Code Selection & Live Preview */}
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#4B393B]">
                {lang === 'bn'
                  ? 'বারকোড / QR কোড নির্বাচন করুন'
                  : 'Select Barcode / QR Code Option'}
              </label>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'none', bn: 'কোনোটিই নয়', en: 'None' },
                    { id: 'barcode', bn: 'বারকোড', en: 'Barcode' },
                    { id: 'qr', bn: 'QR কোড', en: 'QR Code' },
                  ] as const
                ).map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    onClick={() => {
                      setCodeType(opt.id);
                      if (opt.id !== 'none' && !barcode.trim()) {
                        setBarcode(
                          `HN${entryDate.replace(/-/g, '').slice(2)}${Math.floor(1000 + Math.random() * 9000)}`
                        );
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer border transition-colors ${
                      codeType === opt.id
                        ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                        : 'bg-[#FAF7F7] text-[#3D2C2E] border-[#E7D7D8] hover:bg-[#FDF0F1]'
                    }`}
                  >
                    {opt.id === 'barcode' && <ScanBarcode className="w-3.5 h-3.5" />}
                    {opt.id === 'qr' && <QrCode className="w-3.5 h-3.5" />}
                    <span>{lang === 'bn' ? opt.bn : opt.en}</span>
                  </button>
                ))}
              </div>
            </div>

            {codeType !== 'none' && (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                    placeholder={
                      codeType === 'qr'
                        ? lang === 'bn'
                          ? 'QR কোড স্ক্যান বা লিখুন...'
                          : 'Scan or enter QR code...'
                        : lang === 'bn'
                        ? 'বারকোড নম্বর স্ক্যান বা লিখুন...'
                        : 'Scan or enter barcode number...'
                    }
                    className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num font-semibold focus:outline-none focus:border-[#8C0D18]"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setBarcode(
                        `HN${entryDate.replace(/-/g, '').slice(2)}${Math.floor(1000 + Math.random() * 9000)}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] text-xs font-bold hover:bg-[#FBE4E6] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'অটো কোড' : 'Auto Code'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setScannerError('');
                      setScannerOpen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#8C0D18] text-white text-xs font-bold hover:bg-[#700912] cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ক্যামেরা স্ক্যান' : 'Scan Cam'}</span>
                  </button>
                </div>

                {scannerOpen && (
                  <div className="rounded-xl border border-[#EFE3E4] bg-black/90 p-3 space-y-2 text-white">
                    <div className="flex items-center justify-between text-xs">
                      <span>
                        {lang === 'bn'
                          ? 'ক্যামেরার সামনে বারকোড বা QR কোড ধরুন'
                          : 'Hold Barcode or QR code in front of camera'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScannerOpen(false)}
                        className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 cursor-pointer"
                      >
                        {lang === 'bn' ? 'বন্ধ' : 'Close'}
                      </button>
                    </div>
                    <video
                      ref={videoRef}
                      muted
                      playsInline
                      className="w-full max-h-44 rounded-lg object-cover bg-black"
                    />
                    {scannerError && (
                      <div className="text-[11px] text-amber-300">{scannerError}</div>
                    )}
                  </div>
                )}

                {barcode.trim() && (
                  <div className="flex items-center justify-between gap-4 p-3 rounded-xl bg-[#FAF7F7] border border-[#EFE3E4]">
                    <div className="text-xs space-y-0.5 min-w-0">
                      <div className="font-bold text-[#8C0D18]">
                        {codeType === 'qr'
                          ? lang === 'bn'
                            ? 'QR কোড প্রিভিউ'
                            : 'QR Code Preview'
                          : lang === 'bn'
                          ? 'বারকোড প্রিভিউ'
                          : 'Barcode Preview'}
                      </div>
                      <div className="font-mono-num text-[#1F1214] font-semibold truncate">
                        {barcode.trim()}
                      </div>
                      <div className="text-[11px] text-[#7D6669]">
                        {lang === 'bn'
                          ? 'বিক্রির পেজে স্ক্যান করলেই সরাসরি কার্টে যোগ হবে'
                          : 'Scanning this in POS adds directly to cart'}
                      </div>
                    </div>

                    {codeType === 'qr' ? (
                      <div className="p-1.5 bg-white rounded-lg border border-[#E7D7D8] shrink-0">
                        <QRCodeSVG value={barcode.trim()} size={64} level="M" />
                      </div>
                    ) : (
                      <div className="px-3 py-2 bg-white rounded-lg border border-[#E7D7D8] shrink-0 flex flex-col items-center">
                        <svg width="120" height="36" viewBox="0 0 120 36" aria-hidden="true">
                          {Array.from(barcode.trim()).map((ch, idx) => {
                            const code = ch.charCodeAt(0);
                            const x = (idx * 9) % 108;
                            const w = (code % 3) + 1.5;
                            return (
                              <g key={`${ch}-${idx}`}>
                                <rect x={x + 2} y={2} width={w} height={26} fill="#1F1214" />
                                <rect x={x + 6} y={2} width={1} height={26} fill="#1F1214" />
                              </g>
                            );
                          })}
                        </svg>
                        <span className="text-[10px] font-mono-num text-[#1F1214] tracking-wider">
                          {barcode.trim()}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Product Issue / Condition Field */}
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-2.5">
            <label className="block text-xs font-bold text-[#4B393B]">
              {lang === 'bn'
                ? 'পণ্যের সমস্যা / ইস্যু (যদি থাকে)'
                : 'Product Issue / Condition (Optional)'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(lang === 'bn'
                ? ['বক্স নেই', 'ডিসপ্লে ইস্যু', 'ব্যাটারি ইস্যু', 'স্ক্র্যাচ / দাগ', 'ওয়ারেন্টি ক্লেইম']
                : ['No Box', 'Display Issue', 'Battery Issue', 'Scratch / Dent', 'Warranty Claim']
              ).map((tag) => (
                <button
                  type="button"
                  key={tag}
                  onClick={() => setIssue(issue === tag ? '' : tag)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer border ${
                    issue === tag
                      ? 'bg-amber-100 border-amber-400 text-amber-900'
                      : 'bg-[#FAF7F7] border-[#E7D7D8] text-[#4B393B] hover:bg-[#FDF0F1]'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'যেমন: ডিসপ্লে হালকা দাগ, চার্জার নেই ইত্যাদি লিখুন...'
                  : 'Describe any defect, missing accessory, or issue...'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          {/* Footer Buttons */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="flex-1 py-3 px-4 rounded-full bg-white border border-[#E7D7D8] text-[#8C0D18] font-bold text-sm hover:bg-[#FAF0F1] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-[1.6] py-3 px-4 rounded-full bg-[#8C0D18] hover:bg-[#700912] disabled:opacity-70 text-white font-bold text-sm cursor-pointer transition-colors shadow-sm inline-flex items-center justify-center gap-2"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{lang === 'bn' ? 'দ্রুত সিঙ্ক হচ্ছে...' : 'Syncing...'}</span>
                </>
              ) : (
                <span>{lang === 'bn' ? 'পণ্য সেভ করুন' : 'Save Product'}</span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Brand Picker Nested Modal (Screenshot 8 exact style!) */}
      {brandPickerOpen && (
        <div className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md max-h-[82vh] rounded-3xl shadow-2xl border border-[#EFE3E4] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F3E9EA] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#8C0D18]">
                {lang === 'bn' ? 'কোম্পানি / ব্র্যান্ড নির্বাচন করুন' : 'Select Company / Brand'}
              </h3>
              <button
                type="button"
                onClick={() => setBrandPickerOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#FAF0F1] text-[#3D2C2E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#F3E9EA]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brandSearch}
                  onChange={(e) => setBrandSearch(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'কোম্পানির নাম লিখুন বা সার্চ করুন...'
                      : 'Type or search brand name...'
                  }
                  autoFocus
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {brandSearch.trim() &&
                !availableBrands.some(
                  (b) => b.toLowerCase() === brandSearch.trim().toLowerCase()
                ) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBrand(brandSearch.trim());
                      setModel('');
                      setBrandPickerOpen(false);
                      setBrandSearch('');
                    }}
                    className="w-full px-4 py-3 rounded-xl bg-[#FDF0F1] text-[#8C0D18] text-sm font-bold text-left hover:bg-[#FBE4E6] cursor-pointer"
                  >
                    + "{brandSearch.trim()}" {lang === 'bn' ? 'ব্যবহার করুন' : 'Use custom brand'}
                  </button>
                )}

              {availableBrands.map((b) => (
                <button
                  type="button"
                  key={b}
                  onClick={() => {
                    setBrand(b);
                    setModel('');
                    setBrandPickerOpen(false);
                    setBrandSearch('');
                  }}
                  className={`w-full px-4 py-3 rounded-xl text-sm font-semibold text-left flex items-center justify-between cursor-pointer transition-colors ${
                    brand === b
                      ? 'bg-[#8C0D18] text-white'
                      : 'bg-[#FCF8F8] text-[#1F1214] hover:bg-[#FDF0F1]'
                  }`}
                >
                  <span>{b}</span>
                  {brand === b && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <div className="p-3 border-t border-[#F3E9EA] flex justify-end">
              <button
                type="button"
                onClick={() => setBrandPickerOpen(false)}
                className="px-5 py-2 rounded-full border border-[#E7D7D8] text-xs font-bold text-[#8C0D18] hover:bg-[#FAF0F1] cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Model Picker Nested Modal */}
      {modelPickerOpen && (
        <div className="fixed inset-0 z-[60] bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md max-h-[82vh] rounded-3xl shadow-2xl border border-[#EFE3E4] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F3E9EA] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#8C0D18]">
                {brand
                  ? `${brand} ${lang === 'bn' ? 'মডেল নির্বাচন করুন' : 'Select Model'}`
                  : lang === 'bn'
                  ? 'মডেল নির্বাচন করুন'
                  : 'Select Model'}
              </h3>
              <button
                type="button"
                onClick={() => setModelPickerOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#FAF0F1] text-[#3D2C2E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#F3E9EA]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'মডেলের নাম লিখুন বা সার্চ করুন...'
                      : 'Type or search model name...'
                  }
                  autoFocus
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {modelSearch.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setModel(modelSearch.trim());
                    setModelPickerOpen(false);
                    setModelSearch('');
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-[#FDF0F1] text-[#8C0D18] text-sm font-bold text-left hover:bg-[#FBE4E6] cursor-pointer"
                >
                  + "{modelSearch.trim()}" {lang === 'bn' ? 'মডেল হিসেবে ব্যবহার করুন' : 'Use custom model'}
                </button>
              )}

              {availableModels.length === 0 && !modelSearch.trim() && (
                <div className="py-8 text-center text-xs text-[#7D6669]">
                  {brand
                    ? lang === 'bn'
                      ? 'উপরে মডেলের নাম লিখে সরাসরি যোগ করুন।'
                      : 'Type the model name above to add it.'
                    : lang === 'bn'
                    ? 'প্রথমে কোম্পানি নির্বাচন করুন অথবা উপরে মডেলের নাম লিখুন।'
                    : 'Select a brand first or type a custom model above.'}
                </div>
              )}

              {availableModels.map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => {
                    setModel(m);
                    setModelPickerOpen(false);
                    setModelSearch('');
                  }}
                  className={`w-full px-4 py-3 rounded-xl text-sm font-semibold text-left flex items-center justify-between cursor-pointer transition-colors ${
                    model === m
                      ? 'bg-[#8C0D18] text-white'
                      : 'bg-[#FCF8F8] text-[#1F1214] hover:bg-[#FDF0F1]'
                  }`}
                >
                  <span>{m}</span>
                  {model === m && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <div className="p-3 border-t border-[#F3E9EA] flex justify-end">
              <button
                type="button"
                onClick={() => setModelPickerOpen(false)}
                className="px-5 py-2 rounded-full border border-[#E7D7D8] text-xs font-bold text-[#8C0D18] hover:bg-[#FAF0F1] cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
