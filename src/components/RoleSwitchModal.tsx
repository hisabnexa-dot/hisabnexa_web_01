import React, { useState } from 'react';
import { X, ShieldCheck, UserCheck } from 'lucide-react';
import { ActiveSession, Language, Salesman } from '../types';

interface RoleSwitchModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: ActiveSession;
  salesmen: Salesman[];
  onSwitchSession: (session: ActiveSession) => void;
  lang: Language;
}

export const RoleSwitchModal: React.FC<RoleSwitchModalProps> = ({
  isOpen,
  onClose,
  session,
  salesmen,
  onSwitchSession,
  lang,
}) => {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');

  if (!isOpen) return null;

  const handleSalesmanLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const match = salesmen.find(
      (s) => s.active && s.phone.trim() === phone.trim() && s.password === password
    );
    if (!match) {
      setErr(
        lang === 'bn'
          ? 'সঠিক মোবাইল নম্বর বা পাসওয়ার্ড দিন (অথবা সেলসম্যান নিষ্ক্রিয়)।'
          : 'Invalid salesman phone or password.'
      );
      return;
    }
    onSwitchSession({
      role: 'salesman',
      salesmanId: match.id,
      displayName: match.name,
    });
    setPhone('');
    setPassword('');
    setErr('');
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-3xl p-6 space-y-5 border border-[#EFE3E4] shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#8C0D18]">
            {lang === 'bn' ? 'অ্যাকাউন্ট / রোল পরিবর্তন' : 'Switch Account / Role'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-[#FAF0F1]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <button
          onClick={() => {
            onSwitchSession({ role: 'owner', displayName: 'Owner' });
            onClose();
          }}
          className={`w-full p-4 rounded-2xl border flex items-center gap-3 text-left cursor-pointer ${
            session.role === 'owner'
              ? 'bg-[#FDF0F1] border-[#8C0D18] text-[#8C0D18]'
              : 'bg-[#FCF9F9] border-[#EFE3E4] hover:bg-[#FAF0F1]'
          }`}
        >
          <ShieldCheck className="w-5 h-5 shrink-0" />
          <div>
            <div className="font-bold text-sm">
              {lang === 'bn' ? 'মালিক (Owner Mode)' : 'Owner Mode'}
            </div>
            <div className="text-xs text-[#7D6669]">
              {lang === 'bn'
                ? 'লাভ, ক্রয়মূল্য, স্টক ও সব সেটিংস দেখা যাবে'
                : 'Full access including purchase price & profit'}
            </div>
          </div>
        </button>

        <div className="border-t border-[#F3E9EA] pt-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F1214]">
            <UserCheck className="w-4 h-4 text-[#8C0D18]" />
            <span>{lang === 'bn' ? 'সেলসম্যান লগইন' : 'Salesman Login'}</span>
          </div>

          {err && <div className="text-xs font-semibold text-red-600">{err}</div>}

          <form onSubmit={handleSalesmanLogin} className="space-y-2.5">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={lang === 'bn' ? 'সেলসম্যানের মোবাইল নম্বর' : 'Salesman Phone'}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7D7D8] text-sm font-mono-num"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={lang === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7D7D8] text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-full bg-[#8C0D18] text-white text-sm font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'সেলসম্যান হিসেবে লগইন করুন' : 'Login as Salesman'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
