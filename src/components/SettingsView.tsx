import React, { useEffect, useState } from 'react';
import {
  Store,
  Save,
  CheckCircle2,
  Languages,
  Upload,
  Trash2,
  Palette,
  Check,
} from 'lucide-react';
import { Language, ShopSettings, SupabaseConfig } from '../types';
import { APP_THEMES, ThemeId } from '../utils/theme';

interface SettingsViewProps {
  lang: Language;
  onSetLang: (lang: Language) => void;
  shopSettings: ShopSettings;
  onSaveShopSettings: (settings: ShopSettings) => void;
  supabaseConfig?: SupabaseConfig;
  themeId: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  onSetLang,
  shopSettings,
  onSaveShopSettings,
  themeId,
  onSelectTheme,
}) => {
  const [form, setForm] = useState<ShopSettings>(shopSettings);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setForm(shopSettings);
  }, [shopSettings]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveShopSettings(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        const dataUrl = canvas.toDataURL('image/png');
        const nextSettings = { ...form, logoUrl: dataUrl };
        setForm(nextSettings);
        onSaveShopSettings(nextSettings);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    const nextSettings = { ...form, logoUrl: '' };
    setForm(nextSettings);
    onSaveShopSettings(nextSettings);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Language Settings Card */}
      <section className="bg-white border border-[#EFE3E4] rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center">
            <Languages className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#1F1214]">
              {lang === 'bn' ? 'ভাষা নির্বাচন করুন (Language)' : 'App Language'}
            </h3>
            <p className="text-xs text-[#7D6669]">
              {lang === 'bn'
                ? 'সম্পূর্ণ ওয়েবসাইট বাংলা বা ইংরেজিতে ব্যবহার করুন'
                : 'Switch the entire web app between Bengali and English'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#FAF5F5] p-1 rounded-full border border-[#EFE3E4]">
          <button
            type="button"
            onClick={() => onSetLang('bn')}
            className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              lang === 'bn'
                ? 'bg-[#8C0D18] text-white'
                : 'text-[#4B393B] hover:text-[#1F1214]'
            }`}
          >
            বাংলা
          </button>
          <button
            type="button"
            onClick={() => onSetLang('en')}
            className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              lang === 'en'
                ? 'bg-[#8C0D18] text-white'
                : 'text-[#4B393B] hover:text-[#1F1214]'
            }`}
          >
            English
          </button>
        </div>
      </section>

      {/* Theme Color Picker Card */}
      <section className="bg-white border border-[#EFE3E4] rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#1F1214]">
              {lang === 'bn' ? 'থিম কালার নির্বাচন করুন' : 'App Theme Color'}
            </h3>
            <p className="text-xs text-[#7D6669]">
              {lang === 'bn'
                ? 'পছন্দের রঙ নির্বাচন করুন, সাথে সাথে সম্পূর্ণ ওয়েবসাইটের রঙ পরিবর্তন হবে'
                : 'Pick a color theme to update the entire app immediately'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
          {APP_THEMES.map((theme) => {
            const active = themeId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectTheme(theme.id)}
                className={`flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border transition-all cursor-pointer ${
                  active
                    ? 'border-[#1F1214] bg-[#FAF7F7] shadow-xs ring-2 ring-black/10'
                    : 'border-[#EFE3E4] bg-white hover:bg-[#FCF9F9]'
                }`}
              >
                <span
                  className="w-9 h-9 rounded-full flex items-center justify-center shadow-xs"
                  style={{ backgroundColor: theme.swatch }}
                >
                  {active && <Check className="w-4 h-4 text-white stroke-[3]" />}
                </span>
                <span className="text-[11px] font-bold text-[#1F1214] leading-tight text-center">
                  {lang === 'bn' ? theme.nameBn : theme.nameEn}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Shop Info & Logo Settings (Reflected in Sidebar, Topbar & Invoices) */}
      <section className="bg-white border border-[#EFE3E4] rounded-3xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#1F1214]">
              {lang === 'bn' ? 'দোকান, লোগো ও ইনভয়েসের তথ্য' : 'Shop, Logo & Invoice Details'}
            </h3>
            <p className="text-xs text-[#7D6669]">
              {lang === 'bn'
                ? 'এখানে পরিবর্তন করলে সাইডবার, টপবার এবং প্রতিটি ক্যাশ মেমো / A4 ইনভয়েসে দেখাবে'
                : 'Displayed on the sidebar, topbar and every Cash Memo / A4 Invoice'}
            </p>
          </div>
        </div>

        {/* Shop Logo Uploader & Monogram */}
        <div className="rounded-2xl bg-[#FCF9F9] border border-[#EFE3E4] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl border border-[#E7D7D8] bg-white flex items-center justify-center overflow-hidden shrink-0">
              {form.logoUrl ? (
                <img
                  src={form.logoUrl}
                  alt={form.shopName}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-[#8C0D18] text-white font-extrabold text-xl flex items-center justify-center">
                  {form.logoText || (form.shopName || 'S').charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            <div>
              <div className="text-sm font-bold text-[#1F1214]">
                {lang === 'bn' ? 'দোকানের লোগো' : 'Shop Logo'}
              </div>
              <div className="text-xs text-[#7D6669]">
                {lang === 'bn'
                  ? 'ছবি আপলোড করুন অথবা সংক্ষিপ্ত লোগো অক্ষর দিন (সাথে সাথে সব জায়গায় দেখাবে)'
                  : 'Upload an image or set a short monogram letter (updates everywhere instantly)'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'লোগো আপলোড' : 'Upload Logo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoFileChange}
                className="hidden"
              />
            </label>

            {form.logoUrl && (
              <button
                type="button"
                onClick={handleRemoveLogo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#E7D7D8] bg-white hover:bg-red-50 text-red-700 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'মুছুন' : 'Remove'}</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {lang === 'bn' ? 'দোকানের নাম' : 'Shop Name'}
            </label>
            <input
              type="text"
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone Number'}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {lang === 'bn' ? 'দোকানের ঠিকানা' : 'Address'}
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {lang === 'bn' ? 'লোগো অক্ষর (১–২ অক্ষর)' : 'Logo Monogram (1–2 chars)'}
            </label>
            <input
              type="text"
              maxLength={3}
              value={form.logoText}
              onChange={(e) => setForm({ ...form, logoText: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#4B393B] mb-1">
              {lang === 'bn' ? 'কম স্টক সতর্কতা সীমা (পিস)' : 'Low Stock Alert Limit (Pcs)'}
            </label>
            <input
              type="number"
              min="1"
              value={form.lowStockDefault}
              onChange={(e) =>
                setForm({ ...form, lowStockDefault: Math.max(1, Number(e.target.value) || 5) })
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-bold tabular-nums"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-between pt-2">
            {saved ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                {lang === 'bn' ? 'তথ্য সেভ হয়েছে!' : 'Settings saved!'}
              </span>
            ) : (
              <span />
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{lang === 'bn' ? 'সেভ করুন' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
