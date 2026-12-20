import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Phone,
  Lock,
  Eye,
  EyeOff,
  Smartphone,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { ActiveSession, Language, ShopSettings, SupabaseConfig } from '../types';
import {
  approveQrLoginSession,
  getSupabaseClient,
  loginWithSupabase,
} from '../services/supabaseService';

interface QrApproveViewProps {
  lang: Language;
  qrToken: string;
  supabaseConfig: SupabaseConfig;
  existingSession: ActiveSession | null;
  shopSettings: ShopSettings;
  onApprovedLocally: (session: ActiveSession, shopPartial?: Partial<ShopSettings>) => void;
  onDoneGoHome: () => void;
}

export const QrApproveView: React.FC<QrApproveViewProps> = ({
  lang,
  qrToken,
  supabaseConfig,
  existingSession,
  shopSettings,
  onApprovedLocally,
  onDoneGoHome,
}) => {
  const [phone, setPhone] = useState(existingSession?.phone || '');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [autoChecking, setAutoChecking] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [approved, setApproved] = useState(false);
  const autoAttemptedRef = useRef(false);

  const approveSessionImmediately = async (
    sess: ActiveSession,
    shopPartial?: Partial<ShopSettings>,
    saveLocal = false
  ) => {
    setErrorMsg('');
    setLoading(true);
    const res = await approveQrLoginSession(
      supabaseConfig,
      qrToken,
      sess,
      shopPartial || shopSettings
    );
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(
        res.error ||
          (lang === 'bn'
            ? 'অনুমোদন করা যায়নি। web_qr_sessions টেবিল তৈরি আছে কিনা যাচাই করুন।'
            : 'Could not approve session. Check web_qr_sessions table.')
      );
      return false;
    }
    if (saveLocal) {
      onApprovedLocally(sess, shopPartial);
    }
    setApproved(true);
    return true;
  };

  useEffect(() => {
    if (autoAttemptedRef.current) return;
    autoAttemptedRef.current = true;

    const runAutoApprove = async () => {
      if (!supabaseConfig.enabled) {
        setAutoChecking(false);
        return;
      }

      // 1) Instant auto-approve if this browser already has an active HisabNexa session
      if (existingSession) {
        await approveSessionImmediately(existingSession, shopSettings, false);
        setAutoChecking(false);
        return;
      }

      // 2) Instant auto-approve if this device has a live Supabase Auth session
      const client = getSupabaseClient(supabaseConfig);
      if (client) {
        try {
          const { data } = await client.auth.getSession();
          const user = data?.session?.user;
          if (user) {
            const meta = (user.user_metadata || {}) as Record<string, any>;
            const derivedSession: ActiveSession = {
              role: 'owner',
              userId: user.id,
              businessId: meta.business_id ? String(meta.business_id) : undefined,
              displayName: String(
                meta.owner_name || meta.name || meta.full_name || 'Owner'
              ),
              shopName: String(meta.shop_name || shopSettings.shopName || 'Shop'),
              phone: String(user.phone || meta.phone || ''),
            };
            await approveSessionImmediately(
              derivedSession,
              {
                shopName: derivedSession.shopName,
                phone: derivedSession.phone,
              },
              true
            );
          }
        } catch {
          // fall back to manual verification form
        }
      }
      setAutoChecking(false);
    };

    runAutoApprove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrToken, supabaseConfig.enabled]);

  const handleApproveExisting = async () => {
    if (!existingSession) return;
    await approveSessionImmediately(existingSession, shopSettings, false);
  };

  const handleLoginAndApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!phone.trim() || !password) {
      setErrorMsg(
        lang === 'bn'
          ? 'ফোন নাম্বার এবং পাসওয়ার্ড দিন।'
          : 'Please enter phone number and password.'
      );
      return;
    }
    setLoading(true);
    const loginRes = await loginWithSupabase(supabaseConfig, phone.trim(), password);
    if (!loginRes.ok || !loginRes.session) {
      setLoading(false);
      setErrorMsg(loginRes.error || (lang === 'bn' ? 'লগইন ব্যর্থ হয়েছে।' : 'Login failed.'));
      return;
    }

    const approveRes = await approveQrLoginSession(
      supabaseConfig,
      qrToken,
      loginRes.session,
      loginRes.shopSettings
    );
    setLoading(false);
    if (!approveRes.ok) {
      setErrorMsg(
        approveRes.error ||
          (lang === 'bn'
            ? 'লগইন সফল হলেও QR অনুমোদন করা যায়নি (web_qr_sessions টেবিল প্রয়োজন)।'
            : 'Logged in, but failed to approve QR session.')
      );
      return;
    }

    onApprovedLocally(loginRes.session, loginRes.shopSettings);
    setApproved(true);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F7] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#EFE3E4] rounded-3xl overflow-hidden shadow-lg">
        <div className="bg-gradient-to-r from-[#52050B] via-[#7A0A14] to-[#99101C] text-white px-6 py-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white text-[#8C0D18] flex items-center justify-center shrink-0">
            <Smartphone className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold">
              {lang === 'bn' ? 'ওয়েব লগইন অনুমোদন (QR)' : 'Approve Web Login (QR)'}
            </h1>
            <p className="text-xs text-white/80 font-mono-num">Session: {qrToken}</p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {autoChecking ? (
            <div className="text-center space-y-3 py-8">
              <Loader2 className="w-8 h-8 animate-spin text-[#8C0D18] mx-auto" />
              <p className="text-sm font-bold text-[#1F1214]">
                {lang === 'bn'
                  ? 'স্বয়ংক্রিয়ভাবে লগইন অনুমোদন হচ্ছে...'
                  : 'Approving desktop login automatically...'}
              </p>
            </div>
          ) : approved ? (
            <div className="text-center space-y-4 py-4">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-extrabold text-[#1F1214]">
                  {lang === 'bn' ? 'লগইন অনুমোদিত হয়েছে!' : 'Desktop Login Approved!'}
                </h2>
                <p className="text-xs text-[#7D6669] leading-relaxed">
                  {lang === 'bn'
                    ? 'আপনার কম্পিউটার/ওয়েব ব্রাউজারে এখনই স্বয়ংক্রিয়ভাবে লগইন সম্পন্ন হবে।'
                    : 'Your desktop browser will automatically sign in now.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onDoneGoHome}
                className="w-full py-3 px-5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm cursor-pointer"
              >
                {lang === 'bn' ? 'ড্যাশবোর্ডে যান' : 'Open Dashboard'}
              </button>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {existingSession ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#FCF8F8] border border-[#EFE3E4] space-y-1">
                    <div className="text-[11px] font-bold text-[#7D6669]">
                      {lang === 'bn' ? 'বর্তমান সক্রিয় অ্যাকাউন্ট' : 'Active Account'}
                    </div>
                    <div className="text-base font-extrabold text-[#1F1214]">
                      {existingSession.shopName || existingSession.displayName}
                    </div>
                    {existingSession.phone && (
                      <div className="text-xs font-mono-num text-[#7D6669]">
                        {existingSession.phone}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleApproveExisting}
                    className="w-full py-3.5 px-6 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    <span>
                      {lang === 'bn' ? 'লগইন অনুমোদন করুন' : 'Approve Desktop Login'}
                    </span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleLoginAndApprove} className="space-y-4">
                  <p className="text-xs text-[#4B393B] leading-relaxed">
                    {lang === 'bn'
                      ? 'আপনার অ্যাপের ফোন নাম্বার ও পাসওয়ার্ড দিয়ে যাচাই করুন—সাথে সাথে ডেস্কটপেও লগইন হয়ে যাবে।'
                      : 'Verify with your app phone & password to unlock the desktop session.'}
                  </p>

                  <div>
                    <label className="block text-xs font-bold text-[#4B393B] mb-1.5">
                      {lang === 'bn' ? 'ফোন নাম্বার *' : 'Phone Number *'}
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#7D6669] absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="w-full pl-11 pr-4 py-3 rounded-2xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#4B393B] mb-1.5">
                      {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#7D6669] absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full pl-11 pr-11 py-3 rounded-2xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7D6669] p-1 cursor-pointer"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 px-6 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                    <span>
                      {lang === 'bn' ? 'যাচাই ও অনুমোদন করুন' : 'Verify & Approve Login'}
                    </span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
