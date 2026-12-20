import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X, PackagePlus, Check } from 'lucide-react';
import {
  InvoicePaymentStatus,
  Language,
  PaymentMethod,
  Product,
  ProductCategoryId,
  ProductUnit,
  StockInvoice,
  StockPurchaseItem,
} from '../types';
import { PRODUCT_CATEGORIES } from '../data/electronicsCatalog';
import {
  formatCount,
  formatMoney,
  formatUnitLabel,
  getTodayISO,
  PRODUCT_UNITS,
  roundMoney,
  roundStockQty,
} from '../data/translations';
import { generateUuid } from '../services/supabaseService';

interface StockPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  products: Product[];
  defaultLowStock?: number;
  onCompletePurchase: (
    invoice: StockInvoice,
    newProducts: Product[],
    updatedProducts: Product[]
  ) => Promise<void> | void;
}

interface DraftLine {
  id: string;
  mode: 'existing' | 'new';
  productId: string;
  productName: string;
  brand: string;
  model: string;
  category: ProductCategoryId;
  sku: string;
  unit: ProductUnit;
  qty: number;
  unitPrice: number;
  sellingPrice: number;
}

export const StockPurchaseModal: React.FC<StockPurchaseModalProps> = ({
  isOpen,
  onClose,
  lang,
  products,
  defaultLowStock = 5,
  onCompletePurchase,
}) => {
  const [purchaseDate, setPurchaseDate] = useState(getTodayISO());
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');

  // Item selector state
  const [itemMode, setItemMode] = useState<'existing' | 'new'>('existing');
  const [productSearch, setProductSearch] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategoryId>('other');
  const [itemUnit, setItemUnit] = useState<ProductUnit>('piece');
  const [itemQty, setItemQty] = useState('1');
  const [itemPurchasePrice, setItemPurchasePrice] = useState('');
  const [itemSellingPrice, setItemSellingPrice] = useState('');

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.brand} ${p.sku || ''} ${p.barcode || ''}`.toLowerCase().includes(q);
    });
  }, [products, productSearch]);

  const subtotal = useMemo(
    () => lines.reduce((s, l) => s + roundMoney(l.qty * l.unitPrice), 0),
    [lines]
  );
  const discountVal = Math.max(0, Number(discount) || 0);
  const totalAmount = Math.max(0, roundMoney(subtotal - discountVal));
  const paidVal = paidAmount === '' ? totalAmount : Math.max(0, Number(paidAmount) || 0);
  const dueVal = Math.max(0, roundMoney(totalAmount - paidVal));
  const paymentStatus: InvoicePaymentStatus =
    dueVal <= 0 ? 'paid' : paidVal > 0 ? 'partial' : 'due';

  if (!isOpen) return null;

  const handleSelectExisting = (prod: Product) => {
    setSelectedProdId(prod.id);
    setItemUnit(prod.unit || 'piece');
    setItemPurchasePrice(String(prod.purchasePrice || ''));
    setItemSellingPrice(String(prod.sellingPrice || ''));
  };

  const handleAddLine = () => {
    setErrorMsg('');
    const qty = roundStockQty(Number(itemQty) || 0);
    const buyPrice = roundMoney(Number(itemPurchasePrice) || 0);
    const sellPrice = roundMoney(Number(itemSellingPrice) || 0);

    if (qty <= 0) {
      setErrorMsg(lang === 'bn' ? 'সঠিক পরিমাণ (০ এর বেশি) দিন।' : 'Enter quantity greater than 0.');
      return;
    }
    if (buyPrice <= 0) {
      setErrorMsg(
        lang === 'bn'
          ? 'সঠিক ক্রয় দর (কেনা দাম) দিন।'
          : 'Please enter a valid purchase/buy price.'
      );
      return;
    }

    if (itemMode === 'existing') {
      const prod = products.find((p) => p.id === selectedProdId);
      if (!prod) {
        setErrorMsg(lang === 'bn' ? 'একটি পণ্য সিলেক্ট করুন।' : 'Please select a product.');
        return;
      }
      setLines((prev) => [
        ...prev,
        {
          id: generateUuid(),
          mode: 'existing',
          productId: prod.id,
          productName: prod.name,
          brand: prod.brand,
          model: prod.model,
          category: prod.category,
          sku: prod.sku || '',
          unit: itemUnit,
          qty,
          unitPrice: buyPrice,
          sellingPrice: sellPrice > 0 ? sellPrice : prod.sellingPrice,
        },
      ]);
      setSelectedProdId('');
      setItemQty('1');
      setItemPurchasePrice('');
      setItemSellingPrice('');
    } else {
      if (!newName.trim()) {
        setErrorMsg(lang === 'bn' ? 'নতুন পণ্যের নাম লিখুন।' : 'Enter new product name.');
        return;
      }
      const newId = generateUuid();
      const autoSku = `STK-${purchaseDate.replace(/-/g, '').slice(2)}-${Math.floor(100 + Math.random() * 900)}`;
      setLines((prev) => [
        ...prev,
        {
          id: generateUuid(),
          mode: 'new',
          productId: newId,
          productName: newName.trim(),
          brand: newBrand.trim() || 'Generic',
          model: newName.trim(),
          category: newCategory,
          sku: autoSku,
          unit: itemUnit,
          qty,
          unitPrice: buyPrice,
          sellingPrice: sellPrice > 0 ? sellPrice : buyPrice,
        },
      ]);
      setNewName('');
      setNewBrand('');
      setItemQty('1');
      setItemPurchasePrice('');
      setItemSellingPrice('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (lines.length === 0) {
      setErrorMsg(
        lang === 'bn'
          ? 'ইনভয়েসে অন্তত একটি পণ্য যোগ করুন।'
          : 'Please add at least one product to the purchase invoice.'
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const nowIso = new Date().toISOString();
      const dateStamp = purchaseDate.replace(/-/g, '').slice(2);
      const randCode = Math.random().toString(16).slice(2, 7).toUpperCase();
      const invoiceNo = `PUR-${dateStamp}-${randCode}`;

      const newProducts: Product[] = [];
      const updatedMap = new Map<string, Product>();

      lines.forEach((line) => {
        if (line.mode === 'new') {
          newProducts.push({
            id: line.productId,
            sku: line.sku,
            codeType: 'none',
            category: line.category,
            brand: line.brand,
            model: line.model,
            name: line.productName,
            unit: line.unit,
            colors: ['Black'],
            purchasePrice: line.unitPrice,
            sellingPrice: line.sellingPrice,
            stockQty: line.qty,
            lowStockThreshold: defaultLowStock,
            entryDate: purchaseDate,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        } else {
          const base = updatedMap.get(line.productId) || products.find((p) => p.id === line.productId);
          if (base) {
            updatedMap.set(line.productId, {
              ...base,
              unit: line.unit,
              purchasePrice: line.unitPrice > 0 ? line.unitPrice : base.purchasePrice,
              sellingPrice: line.sellingPrice > 0 ? line.sellingPrice : base.sellingPrice,
              stockQty: roundStockQty(base.stockQty + line.qty),
              updatedAt: nowIso,
            });
          }
        }
      });

      const items: StockPurchaseItem[] = lines.map((l) => ({
        id: l.id,
        productId: l.productId,
        productName: l.productName,
        sku: l.sku,
        brand: l.brand,
        model: l.model,
        unit: l.unit,
        qty: l.qty,
        unitPrice: l.unitPrice,
        totalPrice: roundMoney(l.qty * l.unitPrice),
      }));

      const invoice: StockInvoice = {
        id: generateUuid(),
        invoiceNo,
        purchaseDate,
        createdAt: nowIso,
        supplierName:
          supplierName.trim() || (lang === 'bn' ? 'সরবরাহকারী / সাপ্লায়ার' : 'Supplier'),
        supplierPhone: supplierPhone.trim(),
        supplierAddress: supplierAddress.trim(),
        items,
        subtotal,
        discount: discountVal,
        totalAmount,
        paidAmount: paidVal,
        dueAmount: dueVal,
        paymentStatus,
        paymentMethod: dueVal > 0 && paidVal === 0 ? 'DUE' : paymentMethod,
        notes: notes.trim(),
      };

      await onCompletePurchase(invoice, newProducts, Array.from(updatedMap.values()));

      setLines([]);
      setSupplierName('');
      setSupplierPhone('');
      setSupplierAddress('');
      setDiscount('0');
      setPaidAmount('');
      setNotes('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#FDF8F8] w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl border border-[#EFE3E4] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#8C0D18] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <PackagePlus className="w-5 h-5" />
            <h2 className="text-lg font-bold">
              {lang === 'bn'
                ? 'স্টক ক্রয় ও সাপ্লায়ার ইনভয়েস'
                : 'Stock Purchase & Supplier Invoice'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Supplier & Date Section */}
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
            <div className="text-xs font-bold text-[#8C0D18]">
              {lang === 'bn' ? '১. সাপ্লায়ার ও তারিখ' : '1. Supplier & Purchase Date'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'ক্রয়ের তারিখ *' : 'Purchase Date *'}
                </label>
                <input
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'সাপ্লায়ারের নাম *' : 'Supplier Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: করিম এন্টারপ্রাইজ' : 'Supplier name'}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone'}
                </label>
                <input
                  type="tel"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'ঠিকানা' : 'Address'}
                </label>
                <input
                  type="text"
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                  placeholder={lang === 'bn' ? 'ঠিকানা (ঐচ্ছিক)' : 'Address'}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                />
              </div>
            </div>
          </div>

          {/* Add Product Item Section */}
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#8C0D18]">
                {lang === 'bn' ? '২. পণ্য যোগ করুন (বিদ্যমান বা নতুন)' : '2. Add Product to Stock'}
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#FAF5F5] rounded-xl border border-[#EFE3E4]">
                <button
                  type="button"
                  onClick={() => setItemMode('existing')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    itemMode === 'existing' ? 'bg-[#8C0D18] text-white' : 'text-[#4B393B]'
                  }`}
                >
                  {lang === 'bn' ? 'স্টক থেকে পণ্য বাছাই' : 'Existing Product'}
                </button>
                <button
                  type="button"
                  onClick={() => setItemMode('new')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    itemMode === 'new' ? 'bg-[#8C0D18] text-white' : 'text-[#4B393B]'
                  }`}
                >
                  {lang === 'bn' ? '+ নতুন পণ্য তৈরি' : '+ New Product'}
                </button>
              </div>
            </div>

            {itemMode === 'existing' ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#8C7577] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'পণ্যের নাম বা কোড লিখে খুঁজুন...'
                        : 'Search product by name or SKU...'
                    }
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                  />
                </div>
                <div className="max-h-32 overflow-y-auto border border-[#EFE3E4] rounded-xl divide-y divide-[#F3E9EA]">
                  {filteredProducts.slice(0, 30).map((p) => {
                    const selected = selectedProdId === p.id;
                    return (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => handleSelectExisting(p)}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer ${
                          selected ? 'bg-[#FDF0F1] text-[#8C0D18] font-bold' : 'hover:bg-[#FAF5F5]'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          {p.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-[#7D6669]">
                          {lang === 'bn' ? 'মজুদ:' : 'Stock:'}{' '}
                          {formatCount(p.stockQty, lang)} {formatUnitLabel(p.unit, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'নতুন পণ্যের নাম *' : 'Product Name *'}
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: মিনিকেট চাল / ক্যাবল' : 'Product name'}
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'কোম্পানি / ব্র্যান্ড' : 'Brand'}
                  </label>
                  <input
                    type="text"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    placeholder="Brand"
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as ProductCategoryId)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'bn' ? c.bn : c.en}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Qty, Unit, Purchase Price, Selling Price + Add Button */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end pt-1">
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'পরিমাণ (দশমিকসহ)' : 'Quantity'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  value={itemQty}
                  onChange={(e) => setItemQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'একক' : 'Unit'}
                </label>
                <select
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value as ProductUnit)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold"
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {lang === 'bn' ? u.shortBn : u.shortEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'ক্রয় দর (৳)' : 'Buy Price (৳)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={itemPurchasePrice}
                  onChange={(e) => setItemPurchasePrice(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {lang === 'bn' ? 'বিক্রয় দর (৳)' : 'Sell Price (৳)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={itemSellingPrice}
                  onChange={(e) => setItemSellingPrice(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold tabular-nums"
                />
              </div>

              <button
                type="button"
                onClick={handleAddLine}
                className="py-2.5 px-3 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'bn' ? 'লিস্টে যোগ' : 'Add Item'}</span>
              </button>
            </div>
          </div>

          {/* Purchase Invoice Line Items */}
          {lines.length > 0 && (
            <div className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold">
                    <th className="py-2.5 px-3">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                    <th className="py-2.5 px-3 text-center">{lang === 'bn' ? 'পরিমাণ' : 'Qty'}</th>
                    <th className="py-2.5 px-3 text-right">{lang === 'bn' ? 'ক্রয় দর' : 'Unit Cost'}</th>
                    <th className="py-2.5 px-3 text-right">{lang === 'bn' ? 'মোট' : 'Total'}</th>
                    <th className="py-2.5 px-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E9EA]">
                  {lines.map((line) => (
                    <tr key={line.id}>
                      <td className="py-2.5 px-3 font-semibold text-[#1F1214]">
                        {line.productName}
                        {line.mode === 'new' && (
                          <span className="ml-1.5 text-[10px] font-bold text-emerald-700">
                            ({lang === 'bn' ? 'নতুন' : 'New'})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                        {formatCount(line.qty, lang)} {formatUnitLabel(line.unit, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatMoney(line.unitPrice, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-extrabold text-[#8C0D18] tabular-nums">
                        {formatMoney(line.qty * line.unitPrice, lang)}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((x) => x.id !== line.id))}
                          className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Totals & Payment */}
          <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#4B393B]">
                {lang === 'bn' ? 'পেমেন্ট মাধ্যম ও নোট' : 'Payment Method & Notes'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['CASH', 'BKASH', 'NAGAD', 'BANK', 'CARD'] as PaymentMethod[]).map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setPaymentMethod(m)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                      paymentMethod === m
                        ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                        : 'bg-white text-[#4B393B] border-[#E7D7D8]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={lang === 'bn' ? 'চালান / নোট (ঐচ্ছিক)' : 'Notes (optional)'}
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-xs"
              />
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#4B393B]">{lang === 'bn' ? 'মোট ক্রয় মূল্য' : 'Subtotal'}</span>
                <span className="font-bold tabular-nums">{formatMoney(subtotal, lang)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[#4B393B]">{lang === 'bn' ? 'ডিসকাউন্ট (৳)' : 'Discount'}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-24 px-2 py-1 rounded-lg border border-[#E7D7D8] text-right font-bold tabular-nums text-xs"
                />
              </div>
              <div className="flex justify-between font-extrabold text-[#8C0D18] border-t border-[#F3E9EA] pt-1.5">
                <span>{lang === 'bn' ? 'সর্বমোট বিল' : 'Total Purchase'}</span>
                <span className="tabular-nums">{formatMoney(totalAmount, lang)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-0.5">
                    {lang === 'bn' ? 'পরিশোধিত (৳)' : 'Paid (৳)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder={String(totalAmount)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E7D7D8] font-bold text-emerald-700 tabular-nums text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-0.5">
                    {lang === 'bn' ? 'বাকি (৳)' : 'Due (৳)'}
                  </label>
                  <div className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF7F7] border border-[#EFE3E4] font-bold text-red-600 tabular-nums text-xs">
                    {formatMoney(dueVal, lang)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Submit Buttons */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-full border border-[#E7D7D8] text-[#8C0D18] font-bold text-sm cursor-pointer"
            >
              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting || lines.length === 0}
              className="flex-[1.8] py-3 rounded-full bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 text-white font-bold text-sm cursor-pointer shadow-sm"
            >
              {submitting
                ? lang === 'bn'
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Saving Purchase...'
                : lang === 'bn'
                ? 'স্টক যোগ ও ক্রয় ইনভয়েস সেভ করুন'
                : 'Save Stock & Generate Purchase Invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
