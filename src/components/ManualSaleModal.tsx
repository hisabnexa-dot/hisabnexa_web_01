import React, { useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2, ShoppingBag, CheckCircle2 } from 'lucide-react';
import { Customer, Language, PaymentMethod, SaleInvoice, SaleItem } from '../types';
import { formatMoney, getTodayISO, roundMoney, roundStockQty } from '../data/translations';
import { generateUuid } from '../services/supabaseService';

interface ManualLineItem {
  id: string;
  name: string;
  qty: string;
  purchasePrice: string;
  unitPrice: string;
}

interface ManualSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  defaultDate: string;
  isOwner: boolean;
  customers: Customer[];
  salesmanId?: string;
  salesmanName?: string;
  onCreateSale: (invoice: SaleInvoice) => Promise<void> | void;
}

function makeEmptyLine(): ManualLineItem {
  return {
    id: generateUuid(),
    name: '',
    qty: '1',
    purchasePrice: '',
    unitPrice: '',
  };
}

function makeInvoiceNo(dateStr: string): string {
  const cleanDate = (dateStr || getTodayISO()).replace(/-/g, '').slice(2);
  const rand = Math.floor(100 + Math.random() * 900);
  return `INV-${cleanDate}-${rand}`;
}

export const ManualSaleModal: React.FC<ManualSaleModalProps> = ({
  isOpen,
  onClose,
  lang,
  defaultDate,
  isOwner,
  customers,
  salesmanId,
  salesmanName,
  onCreateSale,
}) => {
  const isBn = lang === 'bn';
  const [lines, setLines] = useState<ManualLineItem[]>([makeEmptyLine()]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [discount, setDiscount] = useState('');
  const [paidInput, setPaidInput] = useState('');
  const [paidTouched, setPaidTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [saleDate, setSaleDate] = useState(defaultDate || getTodayISO());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLines([makeEmptyLine()]);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setDiscount('');
    setPaidInput('');
    setPaidTouched(false);
    setPaymentMethod('CASH');
    setSaleDate(defaultDate || getTodayISO());
    setNotes('');
    setError('');
    setSaving(false);
  }, [isOpen, defaultDate]);

  const totals = useMemo(() => {
    const subtotal = roundMoney(
      lines.reduce((sum, l) => {
        const qty = Math.max(0, Number(l.qty) || 0);
        const rate = Math.max(0, Number(l.unitPrice) || 0);
        return sum + qty * rate;
      }, 0)
    );
    const totalCost = roundMoney(
      lines.reduce((sum, l) => {
        const qty = Math.max(0, Number(l.qty) || 0);
        const cost = Math.max(0, Number(l.purchasePrice) || 0);
        return sum + qty * cost;
      }, 0)
    );
    const disc = Math.max(0, Math.min(subtotal, Number(discount) || 0));
    const grandTotal = roundMoney(Math.max(0, subtotal - disc));
    const paidAmount = paidTouched
      ? Math.max(0, Math.min(grandTotal, Number(paidInput) || 0))
      : grandTotal;
    const dueAmount = roundMoney(Math.max(0, grandTotal - paidAmount));
    const profit = roundMoney(grandTotal - totalCost);
    return { subtotal, totalCost, disc, grandTotal, paidAmount, dueAmount, profit };
  }, [lines, discount, paidInput, paidTouched]);

  if (!isOpen) return null;

  const updateLine = (id: string, patch: Partial<ManualLineItem>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addLine = () => {
    setLines((prev) => [...prev, makeEmptyLine()]);
  };

  const removeLine = (id: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  };

  const handleSelectExistingCustomer = (name: string) => {
    setCustomerName(name);
    const found = customers.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (found) {
      if (found.phone && found.phone !== '-') setCustomerPhone(found.phone);
      if (found.address) setCustomerAddress(found.address);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const validLines = lines.filter((l) => l.name.trim() && Number(l.unitPrice) > 0 && Number(l.qty) > 0);
    if (validLines.length === 0) {
      setError(
        isBn
          ? 'অন্তত একটি পণ্যের নাম, পরিমাণ এবং বিক্রয় দাম লিখুন।'
          : 'Enter at least one item name, quantity, and selling price.'
      );
      return;
    }

    const saleItems: SaleItem[] = validLines.map((l) => {
      const qty = roundStockQty(Number(l.qty) || 1);
      const unitPrice = roundMoney(Number(l.unitPrice) || 0);
      const purchasePrice = Math.max(0, roundMoney(Number(l.purchasePrice) || 0));
      return {
        id: generateUuid(),
        productId: '',
        name: l.name.trim(),
        qty,
        unit: 'piece',
        purchasePrice,
        unitPrice,
        totalPrice: roundMoney(qty * unitPrice),
        isManual: true,
      };
    });

    const subtotal = roundMoney(saleItems.reduce((s, it) => s + it.totalPrice, 0));
    const totalCost = roundMoney(saleItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0));
    const disc = Math.max(0, Math.min(subtotal, roundMoney(Number(discount) || 0)));
    const grandTotal = roundMoney(Math.max(0, subtotal - disc));
    const paidAmount = paidTouched
      ? Math.max(0, Math.min(grandTotal, roundMoney(Number(paidInput) || 0)))
      : grandTotal;
    const dueAmount = roundMoney(Math.max(0, grandTotal - paidAmount));
    const profit = roundMoney(grandTotal - totalCost);

    const trimmedName = customerName.trim();
    const finalCustomerName =
      trimmedName || (isBn ? 'নগদ কাস্টমার' : 'Walk-in Customer');

    const invoice: SaleInvoice = {
      id: generateUuid(),
      invoiceNo: makeInvoiceNo(saleDate),
      saleDate: saleDate || getTodayISO(),
      createdAt: new Date().toISOString(),
      customerName: finalCustomerName,
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      items: saleItems,
      subtotal,
      discount: disc,
      grandTotal,
      paidAmount,
      dueAmount,
      totalCost,
      profit,
      paymentMethod,
      notes: notes.trim() || (isBn ? 'হাতে যোগ করা বিক্রি' : 'Manual sale'),
      salesmanId,
      salesmanName,
    };

    setSaving(true);
    try {
      await onCreateSale(invoice);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white rounded-2xl border border-[#E5D8D9] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#8C0D18] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold truncate">
                {isBn ? 'হাতে বিক্রি যোগ করি' : 'Add Manual Sale'}
              </h3>
              <p className="text-[11px] text-white/80 truncate">
                {isBn
                  ? 'বাইরে থেকে আনা যেকোনো পণ্যের নাম লিখে সরাসরি বিল করুন'
                  : 'Enter any custom or outside item name to create a bill'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 text-xs font-bold">
              {error}
            </div>
          )}

          {/* Items Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#1F1214]">
                {isBn ? 'পণ্যের বিবরণ' : 'Items'}
              </span>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FDF0F1] hover:bg-[#FBE4E6] text-[#8C0D18] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isBn ? 'আরও পণ্য' : 'Add Row'}</span>
              </button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={line.id}
                className="rounded-xl border border-[#EFE3E4] bg-[#FCF9F9] p-3 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-[#FDF0F1] text-[#8C0D18] text-xs font-extrabold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={line.name}
                    onChange={(e) => updateLine(line.id, { name: e.target.value })}
                    placeholder={
                      isBn
                        ? 'পণ্যের নাম লিখুন (যেমন: চার্জার, ব্যাক কভার...)'
                        : 'Enter item name...'
                    }
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white border border-[#E7D7D8] text-sm font-semibold focus:outline-none focus:border-[#8C0D18]"
                    required={idx === 0}
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLine(line.id)}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className={`grid gap-2 ${isOwner ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'পরিমাণ' : 'Qty'}
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={line.qty}
                      onChange={(e) => updateLine(line.id, { qty: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#E7D7D8] text-sm font-mono-num"
                    />
                  </div>
                  {isOwner && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                        {isBn ? 'কেনা দাম (ঐচ্ছিক)' : 'Cost (Optional)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={line.purchasePrice}
                        onChange={(e) => updateLine(line.id, { purchasePrice: e.target.value })}
                        placeholder="0"
                        className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#E7D7D8] text-sm font-mono-num"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'বিক্রি দাম (৳) *' : 'Sell Price (৳) *'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })}
                      placeholder="0"
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-[#E7D7D8] text-sm font-bold font-mono-num"
                      required={idx === 0}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Customer Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                {isBn ? 'কাস্টমারের নাম' : 'Customer Name'}
              </label>
              <input
                type="text"
                list="hn-manual-sale-customers"
                value={customerName}
                onChange={(e) => handleSelectExistingCustomer(e.target.value)}
                placeholder={isBn ? 'নগদ কাস্টমার' : 'Walk-in Customer'}
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
              />
              <datalist id="hn-manual-sale-customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                {isBn ? 'মোবাইল নম্বর' : 'Phone'}
              </label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                {isBn ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
              />
            </div>
          </div>

          {/* Payment Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                {isBn ? 'ডিসকাউন্ট (৳)' : 'Discount (৳)'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                {isBn ? 'নগদ আদায় (৳)' : 'Paid Amount (৳)'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={paidTouched ? paidInput : String(totals.grandTotal || '')}
                onChange={(e) => {
                  setPaidTouched(true);
                  setPaidInput(e.target.value);
                }}
                placeholder="0"
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold text-emerald-700 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                {isBn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-semibold"
              >
                <option value="CASH">{isBn ? 'ক্যাশ' : 'Cash'}</option>
                <option value="BKASH">{isBn ? 'বিকাশ' : 'bKash'}</option>
                <option value="NAGAD">{isBn ? 'নগদ' : 'Nagad'}</option>
                <option value="CARD">{isBn ? 'কার্ড' : 'Card'}</option>
                <option value="BANK">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                <option value="DUE">{isBn ? 'বাকি' : 'Due'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
              {isBn ? 'নোট (ঐচ্ছিক)' : 'Notes (Optional)'}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isBn ? 'কোনো বাড়তি তথ্য থাকলে লিখুন' : 'Any optional note...'}
              className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
            />
          </div>

          {/* Live Summary */}
          <div className="rounded-xl border border-[#EFE3E4] bg-[#FCFAFA] p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[11px] text-[#7D6669]">{isBn ? 'সর্বমোট বিল' : 'Grand Total'}</div>
              <div className="text-base font-extrabold text-[#1F1214] tabular-nums">
                {formatMoney(totals.grandTotal, lang)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#7D6669]">{isBn ? 'নগদ আদায়' : 'Paid'}</div>
              <div className="text-base font-extrabold text-emerald-700 tabular-nums">
                {formatMoney(totals.paidAmount, lang)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[11px] text-[#7D6669]">{isBn ? 'বাকি' : 'Due'}</div>
              <div
                className={`text-base font-extrabold tabular-nums ${
                  totals.dueAmount > 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {formatMoney(totals.dueAmount, lang)}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#E5D8D9] bg-white hover:bg-[#FAF5F5] text-sm font-bold text-[#4B393B] cursor-pointer"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] disabled:opacity-65 text-white text-sm font-bold cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {saving
                  ? isBn
                    ? 'সেভ হচ্ছে...'
                    : 'Saving...'
                  : isBn
                  ? 'বিল তৈরি করুন'
                  : 'Create Bill'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
