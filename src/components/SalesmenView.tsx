import React, { useState } from 'react';
import { User, Phone, Lock, Eye, EyeOff, Plus, Trash2, X, UserCheck } from 'lucide-react';
import { Language, Salesman } from '../types';
import { formatCount, TEXT } from '../data/translations';
import { generateUuid } from '../services/supabaseService';

interface SalesmenViewProps {
  lang: Language;
  salesmen: Salesman[];
  onAddSalesman: (salesman: Salesman) => void;
  onToggleActive: (id: string) => void;
  onDeleteSalesman: (id: string) => void;
  onLoginAsSalesman: (salesman: Salesman) => void;
}

export const SalesmenView: React.FC<SalesmenViewProps> = ({
  lang,
  salesmen,
  onAddSalesman,
  onToggleActive,
  onDeleteSalesman,
  onLoginAsSalesman,
}) => {
  const t = TEXT[lang];
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || password.length < 6) {
      setError(
        lang === 'bn'
          ? 'নাম, মোবাইল নম্বর এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।'
          : 'Enter name, phone, and a password of at least 6 characters.'
      );
      return;
    }

    onAddSalesman({
      id: generateUuid(),
      name: name.trim(),
      phone: phone.trim(),
      password,
      active: true,
      createdAt: new Date().toISOString(),
    });
    setName('');
    setPhone('');
    setPassword('');
    setError('');
    setModalOpen(false);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.salesmen}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669]">
            {lang === 'bn'
              ? `মোট ${formatCount(salesmen.length, lang)} জন সেলসম্যান · সেলসম্যান লাভ বা ক্রয়মূল্য দেখতে পারবে না`
              : `${salesmen.length} salesmen · Salesmen cannot view purchase price or profit`}
          </p>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{t.addSalesman}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {salesmen.map((sm) => (
          <div
            key={sm.id}
            className="bg-white border border-[#EFE3E4] rounded-2xl p-5 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-base text-[#1F1214] truncate">{sm.name}</div>
                <div className="text-xs text-[#7D6669] font-mono-num">{sm.phone}</div>
                <div className="text-[11px] font-semibold mt-0.5">
                  <span className={sm.active ? 'text-emerald-700' : 'text-red-600'}>
                    {sm.active
                      ? lang === 'bn'
                        ? 'সক্রিয়'
                        : 'Active'
                      : lang === 'bn'
                      ? 'নিষ্ক্রিয়'
                      : 'Inactive'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => onLoginAsSalesman(sm)}
                className="px-3 py-1.5 rounded-lg bg-[#FDF0F1] hover:bg-[#FBE4E6] text-[#8C0D18] text-xs font-bold cursor-pointer"
              >
                {lang === 'bn' ? 'ভিউ দেখুন' : 'Preview'}
              </button>
              <button
                onClick={() => onToggleActive(sm.id)}
                className="px-3 py-1.5 rounded-lg border border-[#E7D7D8] text-xs font-semibold text-[#4B393B] hover:bg-[#FAF7F7] cursor-pointer"
              >
                {sm.active ? (lang === 'bn' ? 'বন্ধ' : 'Disable') : lang === 'bn' ? 'চালু' : 'Enable'}
              </button>
              <button
                onClick={() => onDeleteSalesman(sm.id)}
                className="p-2 rounded-lg hover:bg-red-50 text-[#7D6669] hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add Salesman Modal (Exact Screenshot 7 Style!) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-7 border border-[#EFE3E4] shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-[#8C0D18]">{t.addSalesman}</h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#FAF0F1] text-[#3D2C2E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-[#4B393B] leading-relaxed">
              {lang === 'bn'
                ? 'সেলসম্যানের নাম, মোবাইল নম্বর ও পাসওয়ার্ড দিন। সেলসম্যান এই নম্বর ও পাসওয়ার্ড দিয়ে লগইন করে বিক্রি, কাস্টমার ও পণ্য দেখতে পারবে (লাভ বা ক্রয়মূল্য দেখবে না)।'
                : 'Enter salesman name, mobile number, and password. Salesman can log in to view sales, customers, and products (profit & purchase price stay hidden).'}
            </p>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="relative">
                <User className="w-4 h-4 text-[#5F4C4E] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={lang === 'bn' ? 'সেলসম্যানের নাম *' : 'Salesman Name *'}
                  required
                  className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-[#FCF8F8] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                />
              </div>

              <div className="relative">
                <Phone className="w-4 h-4 text-[#5F4C4E] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={lang === 'bn' ? 'সেলসম্যানের মোবাইল নম্বর *' : 'Salesman Mobile No *'}
                  required
                  className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-[#FCF8F8] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 text-[#5F4C4E] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'নতুন পাসওয়ার্ড দিন (৬+ অক্ষর) *'
                      : 'New Password (6+ chars) *'
                  }
                  required
                  className="w-full pl-11 pr-11 py-3.5 rounded-2xl bg-[#FCF8F8] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5F4C4E] p-1 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  className="w-full py-3.5 px-5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm cursor-pointer shadow-sm"
                >
                  {t.createSalesmanAccount}
                </button>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-6 py-2 rounded-full border border-[#E7D7D8] text-[#8C0D18] font-bold text-xs hover:bg-[#FAF0F1] cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
