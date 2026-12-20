import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Users,
  X,
  FileText,
  Printer,
  Phone,
  MapPin,
  Receipt,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import { Customer, Language, SaleInvoice } from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  getInvoiceProductSummary,
  TEXT,
} from '../data/translations';
import { generateUuid } from '../services/supabaseService';

interface CustomersViewProps {
  lang: Language;
  customers: Customer[];
  invoices: SaleInvoice[];
  onSaveCustomer: (customer: Customer) => void;
  onOpenInvoice: (invoice: SaleInvoice, autoPrint?: boolean) => void;
}

interface CustomerSummary {
  key: string;
  id: string;
  name: string;
  phone: string;
  address: string;
  totalSales: number;
  totalPaid: number;
  totalDue: number;
  invoices: SaleInvoice[];
  latestDate: string;
}

const normalizePhoneKey = (phone?: string): string => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 11 ? digits.slice(-11) : digits;
};

const isWalkInName = (name?: string): boolean => {
  const n = String(name || '').trim().toLowerCase();
  return (
    !n ||
    n === 'walk-in customer' ||
    n === 'walk-in' ||
    n === 'খুচরা কাস্টমার' ||
    n === 'নগদ কাস্টমার' ||
    n === 'customer'
  );
};

export const CustomersView: React.FC<CustomersViewProps> = ({
  lang,
  customers,
  invoices,
  onSaveCustomer,
  onOpenInvoice,
}) => {
  const t = TEXT[lang];
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  // Build live customer summaries directly from customers + real sales invoices
  const customerSummaries = useMemo<CustomerSummary[]>(() => {
    const map = new Map<string, {
      key: string;
      id: string;
      name: string;
      phone: string;
      address: string;
      recordPurchases: number;
      recordDue: number;
      invoices: SaleInvoice[];
    }>();

    const keyById = new Map<string, string>();
    const keyByPhone = new Map<string, string>();
    const keyByName = new Map<string, string>();

    customers.forEach((c) => {
      const idKey = String(c.id || '').trim().toLowerCase();
      const phoneKey = normalizePhoneKey(c.phone);
      const nameKey = isWalkInName(c.name) ? '' : c.name.trim().toLowerCase();
      const canonical = phoneKey || idKey || nameKey;
      if (!canonical) return;

      if (idKey) keyById.set(idKey, canonical);
      if (phoneKey) keyByPhone.set(phoneKey, canonical);
      if (nameKey && !keyByName.has(nameKey)) keyByName.set(nameKey, canonical);

      const existing = map.get(canonical);
      if (existing) {
        existing.recordPurchases = Math.max(existing.recordPurchases, c.totalPurchases || 0);
        existing.recordDue = Math.max(existing.recordDue, c.totalDue || 0);
        if (!existing.address && c.address) existing.address = c.address;
        if ((!existing.phone || existing.phone === '-') && c.phone) existing.phone = c.phone;
      } else {
        map.set(canonical, {
          key: canonical,
          id: c.id,
          name: c.name || (lang === 'bn' ? 'কাস্টমার' : 'Customer'),
          phone: c.phone && c.phone !== '-' ? c.phone : '',
          address: c.address || '',
          recordPurchases: c.totalPurchases || 0,
          recordDue: c.totalDue || 0,
          invoices: [],
        });
      }
    });

    invoices.forEach((inv) => {
      const cid = inv.customerId ? String(inv.customerId).trim().toLowerCase() : '';
      const phoneKey = normalizePhoneKey(inv.customerPhone);
      const nameRaw = (inv.customerName || '').trim();
      const nameKey = isWalkInName(nameRaw) ? '' : nameRaw.toLowerCase();

      const matchedKey =
        (cid && keyById.get(cid)) ||
        (phoneKey && keyByPhone.get(phoneKey)) ||
        (nameKey && keyByName.get(nameKey)) ||
        phoneKey ||
        cid ||
        nameKey ||
        `walkin:${inv.id}`;

      const existing = map.get(matchedKey);
      if (existing) {
        existing.invoices.push(inv);
        if (!existing.phone && inv.customerPhone) existing.phone = inv.customerPhone;
        if (!existing.address && inv.customerAddress) existing.address = inv.customerAddress;
      } else {
        if (nameKey && !keyByName.has(nameKey)) keyByName.set(nameKey, matchedKey);
        if (phoneKey && !keyByPhone.has(phoneKey)) keyByPhone.set(phoneKey, matchedKey);
        map.set(matchedKey, {
          key: matchedKey,
          id: inv.customerId || inv.id,
          name: nameRaw || (lang === 'bn' ? 'নগদ কাস্টমার' : 'Walk-in Customer'),
          phone: inv.customerPhone || '',
          address: inv.customerAddress || '',
          recordPurchases: 0,
          recordDue: 0,
          invoices: [inv],
        });
      }
    });

    return Array.from(map.values())
      .map((entry) => {
        const sortedInvoices = [...entry.invoices].sort((a, b) => {
          const tb = new Date(b.createdAt || b.saleDate).getTime() || 0;
          const ta = new Date(a.createdAt || a.saleDate).getTime() || 0;
          return tb - ta;
        });
        const invSales = sortedInvoices.reduce((s, inv) => s + (inv.grandTotal || 0), 0);
        const invPaid = sortedInvoices.reduce((s, inv) => s + (inv.paidAmount || 0), 0);
        const invDue = sortedInvoices.reduce((s, inv) => s + Math.max(0, inv.dueAmount || 0), 0);

        const totalSales =
          sortedInvoices.length > 0 ? Math.max(invSales, entry.recordPurchases) : entry.recordPurchases;
        const totalDue =
          sortedInvoices.length > 0 ? Math.max(invDue, entry.recordDue) : entry.recordDue;
        const totalPaid =
          sortedInvoices.length > 0 ? invPaid : Math.max(0, totalSales - totalDue);

        return {
          key: entry.key,
          id: entry.id,
          name: entry.name,
          phone: entry.phone,
          address: entry.address,
          totalSales,
          totalPaid,
          totalDue,
          invoices: sortedInvoices,
          latestDate: sortedInvoices[0]?.saleDate || '',
        };
      })
      .sort((a, b) => {
        if (b.totalDue !== a.totalDue) return b.totalDue - a.totalDue;
        return b.totalSales - a.totalSales;
      });
  }, [customers, invoices, lang]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerSummaries.filter((c) => {
      if (!q) return true;
      const invText = c.invoices
        .map((inv) => `${inv.invoiceNo} ${inv.items.map((i) => i.name).join(' ')}`)
        .join(' ');
      return `${c.name} ${c.phone} ${c.address} ${invText}`.toLowerCase().includes(q);
    });
  }, [customerSummaries, search]);

  const overallTotals = useMemo(() => {
    return filtered.reduce(
      (acc, c) => {
        acc.totalSales += c.totalSales;
        acc.totalDue += c.totalDue;
        return acc;
      },
      { totalSales: 0, totalDue: 0 }
    );
  }, [filtered]);

  const selectedCustomer = useMemo(
    () => customerSummaries.find((c) => c.key === selectedCustomerKey) || null,
    [customerSummaries, selectedCustomerKey]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    onSaveCustomer({
      id: generateUuid(),
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      totalPurchases: 0,
      totalDue: 0,
      createdAt: new Date().toISOString(),
    });
    setName('');
    setPhone('');
    setAddress('');
    setModalOpen(false);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.customers}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669]">
            {formatCount(filtered.length, lang)}{' '}
            {lang === 'bn'
              ? 'জন কাস্টমার — যেকোনো কাস্টমারের উপর ক্লিক করে ইনভয়েস দেখুন ও প্রিন্ট করুন'
              : 'customers — click any customer to view & print invoices'}
          </p>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'bn' ? 'নতুন কাস্টমার' : 'Add Customer'}</span>
        </button>
      </div>

      {/* Compact Overall Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5 text-center">
          <div className="text-[11px] sm:text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট কাস্টমার' : 'Customers'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#1F1214] tabular-nums mt-0.5">
            {formatCount(filtered.length, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5 text-center">
          <div className="text-[11px] sm:text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট বিক্রি' : 'Total Sales'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-[#8C0D18] tabular-nums mt-0.5">
            {formatMoney(overallTotals.totalSales, lang)}
          </div>
        </div>
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5 text-center">
          <div className="text-[11px] sm:text-xs font-semibold text-[#7D6669]">
            {lang === 'bn' ? 'মোট বাকি' : 'Total Due'}
          </div>
          <div
            className={`text-lg sm:text-xl font-extrabold tabular-nums mt-0.5 ${
              overallTotals.totalDue > 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {formatMoney(overallTotals.totalDue, lang)}
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'কাস্টমারের নাম, মোবাইল বা পণ্যের নাম খুঁজুন...'
                : 'Search customer name, phone, or product...'
            }
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
          />
        </div>
      </div>

      {/* Clickable Customer Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-10 text-center text-sm text-[#7D6669]">
          {lang === 'bn' ? 'কোনো কাস্টমার পাওয়া যায়নি।' : 'No customers found.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setSelectedCustomerKey(c.key)}
              className="bg-white border border-[#EFE3E4] hover:border-[#8C0D18] hover:shadow-md rounded-2xl p-4 flex items-start gap-3.5 text-left transition-all cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-[#1F1214] truncate">{c.name}</div>
                  <ArrowUpRight className="w-4 h-4 text-[#8C0D18] opacity-60 group-hover:opacity-100 shrink-0" />
                </div>
                <div className="text-xs text-[#7D6669] font-mono-num">
                  {c.phone || (lang === 'bn' ? 'ফোন নেই' : 'No phone')}
                </div>
                {c.address && <div className="text-xs text-[#7D6669] truncate">{c.address}</div>}
                <div className="pt-2 border-t border-[#F3E9EA] flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#4B393B]">
                    {lang === 'bn' ? 'মোট বিক্রি:' : 'Total Sales:'}{' '}
                    <strong className="tabular-nums text-[#1F1214]">
                      {formatMoney(c.totalSales, lang)}
                    </strong>
                  </span>
                  <span
                    className={`font-bold tabular-nums ${
                      c.totalDue > 0 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {t.due}: {formatMoney(c.totalDue, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#7D6669] pt-0.5">
                  <span className="tabular-nums">
                    {formatCount(c.invoices.length, lang)}{' '}
                    {lang === 'bn' ? 'টি ইনভয়েস' : 'invoices'}
                  </span>
                  <span className="text-[#8C0D18] font-semibold">
                    {lang === 'bn' ? 'বিস্তারিত দেখুন' : 'View details'}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Customer Detail & Invoices Pop-up Modal */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedCustomerKey(null)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl border border-[#EFE3E4] max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-[#52050B] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold truncate">{selectedCustomer.name}</h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-white/80 mt-0.5">
                  {selectedCustomer.phone && (
                    <span className="inline-flex items-center gap-1 font-mono-num">
                      <Phone className="w-3.5 h-3.5" />
                      {selectedCustomer.phone}
                    </span>
                  )}
                  {selectedCustomer.address && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      {selectedCustomer.address}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerKey(null)}
                className="p-2 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Totals Strip */}
            <div className="grid grid-cols-3 gap-3 p-4 bg-[#FCF7F7] border-b border-[#EFE3E4] shrink-0">
              <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3 text-center">
                <div className="text-[11px] font-semibold text-[#7D6669]">
                  {lang === 'bn' ? 'মোট বিক্রি' : 'Total Sales'}
                </div>
                <div className="text-base sm:text-lg font-extrabold text-[#1F1214] tabular-nums mt-0.5">
                  {formatMoney(selectedCustomer.totalSales, lang)}
                </div>
              </div>
              <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3 text-center">
                <div className="text-[11px] font-semibold text-[#7D6669]">
                  {lang === 'bn' ? 'পরিশোধিত' : 'Paid'}
                </div>
                <div className="text-base sm:text-lg font-extrabold text-emerald-700 tabular-nums mt-0.5">
                  {formatMoney(selectedCustomer.totalPaid, lang)}
                </div>
              </div>
              <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3 text-center">
                <div className="text-[11px] font-semibold text-[#7D6669]">
                  {lang === 'bn' ? 'মোট বাকি' : 'Total Due'}
                </div>
                <div
                  className={`text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${
                    selectedCustomer.totalDue > 0 ? 'text-red-600' : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(selectedCustomer.totalDue, lang)}
                </div>
              </div>
            </div>

            {/* Invoice List */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-[#1F1214] flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#8C0D18]" />
                  <span>
                    {lang === 'bn' ? 'কাস্টমারের ইনভয়েসসমূহ' : 'Customer Invoices'} (
                    {formatCount(selectedCustomer.invoices.length, lang)})
                  </span>
                </h4>
              </div>

              {selectedCustomer.invoices.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#7D6669] bg-[#FCF9F9] border border-[#EFE3E4] rounded-2xl">
                  {lang === 'bn'
                    ? 'এই কাস্টমারের এখনো কোনো বিক্রয় ইনভয়েস পাওয়া যায়নি।'
                    : 'No sales invoices found for this customer yet.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedCustomer.invoices.map((inv) => {
                    const summary = getInvoiceProductSummary(inv, lang);
                    const isPaid = (inv.dueAmount || 0) <= 0;
                    return (
                      <div
                        key={inv.id}
                        className="border border-[#EFE3E4] hover:border-[#8C0D18]/50 rounded-2xl p-4 bg-white space-y-3 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm sm:text-base font-extrabold text-[#1F1214] truncate">
                              {summary.title}
                              {summary.extraCount > 0 && (
                                <span className="ml-1.5 text-xs font-bold text-[#8C0D18]">
                                  +{formatCount(summary.extraCount, lang)}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#7D6669] mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span className="font-mono-num text-[#8C0D18] font-semibold">
                                {inv.invoiceNo}
                              </span>
                              <span>·</span>
                              <span>{formatDisplayDate(inv.saleDate, lang)}</span>
                              <span>·</span>
                              <span className="font-semibold text-[#4B393B]">
                                {inv.paymentMethod}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-base font-extrabold text-[#1F1214] tabular-nums">
                              {formatMoney(inv.grandTotal, lang)}
                            </div>
                            <div
                              className={`text-[11px] font-bold inline-flex items-center gap-1 tabular-nums ${
                                isPaid ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {isPaid && <CheckCircle2 className="w-3 h-3" />}
                              <span>
                                {lang === 'bn' ? 'বাকি' : 'Due'}: {formatMoney(inv.dueAmount, lang)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Item Breakdown Preview */}
                        {inv.items.length > 0 && (
                          <div className="bg-[#FAF7F7] border border-[#F3E9EA] rounded-xl px-3 py-2 space-y-1 text-xs">
                            {inv.items.map((it) => (
                              <div key={it.id} className="flex items-center justify-between gap-2">
                                <span className="text-[#3D2C2E] truncate font-medium">
                                  {it.name} × {formatCount(it.qty, lang)}
                                </span>
                                <span className="font-bold text-[#1F1214] tabular-nums shrink-0">
                                  {formatMoney(it.totalPrice, lang)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="text-xs text-[#4B393B] tabular-nums">
                            {lang === 'bn' ? 'পরিশোধিত:' : 'Paid:'}{' '}
                            <strong className="text-emerald-700">
                              {formatMoney(inv.paidAmount, lang)}
                            </strong>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(inv, false)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#8C0D18] text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-bold cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View Invoice'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(inv, true)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>{lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 space-y-4 border border-[#EFE3E4] shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#8C0D18]">
                {lang === 'bn' ? 'নতুন কাস্টমার যোগ করুন' : 'Add Customer'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#FAF0F1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'bn' ? 'কাস্টমারের নাম *' : 'Customer Name *'}
                className="w-full px-4 py-3 rounded-xl border border-[#E7D7D8] text-sm"
              />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={lang === 'bn' ? 'মোবাইল নম্বর *' : 'Phone Number *'}
                className="w-full px-4 py-3 rounded-xl border border-[#E7D7D8] text-sm font-mono-num"
              />
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={lang === 'bn' ? 'ঠিকানা (ঐচ্ছিক)' : 'Address (Optional)'}
                className="w-full px-4 py-3 rounded-xl border border-[#E7D7D8] text-sm"
              />
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-full border border-[#E7D7D8] text-sm font-bold text-[#8C0D18] cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-full bg-[#8C0D18] text-white text-sm font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'সেভ করুন' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
