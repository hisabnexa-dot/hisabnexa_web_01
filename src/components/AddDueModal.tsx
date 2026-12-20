import React, { useEffect, useState } from 'react';
import { X, CreditCard, CheckCircle2 } from 'lucide-react';
import { Customer, Language } from '../types';
import { formatMoney, getTodayISO } from '../data/translations';

export interface NewDueInput {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  amount: number;
  date: string;
  note: string;
}

interface AddDueModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  defaultDate: string;
  customers: Customer[];
  onSaveDue: (data: NewDueInput) => Promise<void> | void;
}

export const AddDueModal: React.FC<AddDueModalProps> = ({
  isOpen,
  onClose,
  lang,
  defaultDate,
  customers,
  onSaveDue,
}) => {
  const isBn = lang === 'bn';
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(defaultDate || getTodayISO());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setAmount('');
    setDate(defaultDate || getTodayISO());
    setNote('');
    setError('');
    setSaving(false);
  }, [isOpen, defaultDate]);

  if (!isOpen) return null;

  const matchedCustomer = customers.find((c) => {
    const cleanPhone = customerPhone.trim();
    const cleanName = customerName.trim().toLowerCase();
    if (cleanPhone && cleanPhone !== '-' && c.phone && c.phone.trim() === cleanPhone) {
      return true;
    }
    return Boolean(cleanName && c.name.trim().toLowerCase() === cleanName);
  });

  const handleSelectName = (val: string) => {
    setCustomerName(val);
    const found = customers.find((c) => c.name.trim().toLowerCase() === val.trim().toLowerCase());
    if (found) {
      if (found.phone && found.phone !== '-') setCustomerPhone(found.phone);
      if (found.address) setCustomerAddress(found.address);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = customerName.trim();
    const numAmount = Number(amount);

    if (!cleanName) {
      setError(isBn ? 'কাস্টমারের নাম লিখুন।' : 'Please enter customer name.');
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError(isBn ? 'সঠিক বাকির পরিমাণ লিখুন।' : 'Please enter a valid due amount.');
      return;
    }

    setSaving(true);
    try {
      await onSaveDue({
        customerName: cleanName,
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        amount: numAmount,
        date: date || getTodayISO(),
        note: note.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const numericAmount = Math.max(0, Number(amount) || 0);

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#E5D8D9] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#8C0D18] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CreditCard className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold truncate">
                {isBn ? 'নতুন বাকি যোগ করি' : 'Add New Due'}
              </h3>
              <p className="text-[11px] text-white/80 truncate">
                {isBn
                  ? 'সরাসরি কাস্টমারের বাকি লিস্টে যোগ ও সমন্বয় হবে'
                  : 'Added directly to the customer due list'}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 text-xs font-bold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {isBn ? 'কাস্টমারের নাম *' : 'Customer Name *'}
            </label>
            <input
              type="text"
              list="hn-add-due-customers"
              value={customerName}
              onChange={(e) => handleSelectName(e.target.value)}
              placeholder={isBn ? 'কাস্টমারের নাম লিখুন বা বেছে নিন' : 'Type or pick a customer'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-semibold focus:outline-none focus:border-[#8C0D18]"
              required
            />
            <datalist id="hn-add-due-customers">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {isBn ? 'মোবাইল নম্বর' : 'Phone Number'}
              </label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4B393B] mb-1">
                {isBn ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {isBn ? 'বাকির পরিমাণ (৳) *' : 'Due Amount (৳) *'}
            </label>
            <input
              type="number"
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-base font-extrabold text-red-600 font-mono-num focus:outline-none focus:border-[#8C0D18]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {isBn ? 'ঠিকানা / নোট (ঐচ্ছিক)' : 'Address / Note (Optional)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isBn ? 'যেমন: পূর্বের বাকি / পণ্যের নাম' : 'e.g. Previous due / item'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
            />
          </div>

          {matchedCustomer && (
            <div className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#4B393B] flex items-center justify-between gap-2">
              <span>
                {isBn ? 'পূর্বের বাকি:' : 'Previous due:'}{' '}
                <strong className="text-red-600 tabular-nums">
                  {formatMoney(matchedCustomer.totalDue || 0, lang)}
                </strong>
              </span>
              <span>
                {isBn ? 'যোগের পর:' : 'New total:'}{' '}
                <strong className="text-red-700 tabular-nums">
                  {formatMoney((matchedCustomer.totalDue || 0) + numericAmount, lang)}
                </strong>
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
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
                  ? 'বাকি যোগ করুন'
                  : 'Save Due'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
