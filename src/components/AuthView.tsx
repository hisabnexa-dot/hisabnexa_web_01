import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  Database,
  Languages,
  Loader2,
  AlertCircle,
  ArrowRight,
  QrCode,
  RefreshCw,
  Smartphone,
  Copy,
  Check,
  DatabaseZap,
} from 'lucide-react';
import { ActiveSession, Language, ShopSettings, SupabaseConfig } from '../types';
import {
  checkQrLoginSession,
  createQrLoginSession,
  getSupabaseClient,
  HISABNEXA_LOGIN_FIX_SQL,
  LoginDiagnostics,
} from '../services/supabaseService';

interface AuthViewProps {
  lang: Language;
  onToggleLang: () => void;
  supabaseConfig: SupabaseConfig;
  onLogin: (
    phone: string,
    password: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    needsLoginFixSql?: boolean;
    diagnostics?: LoginDiagnostics;
  }>;
  onQrAuthenticated: (
    session: ActiveSession,
    shopSettings?: Partial<ShopSettings>
  ) => void;
  onDemoAccess: () => void;
}

function generateQrToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `HN-WEB-${crypto.randomUUID().toUpperCase()}`;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `HN-WEB-${hex}`;
}

export const AuthView: React.FC<AuthViewProps> = ({
  lang,
  onToggleLang,
  supabaseConfig,
  onLogin,
  onQrAuthenticated,
  onDemoAccess,
}) => {
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showFixSql, setShowFixSql] = useState(false);
  const [copiedFixSql, setCopiedFixSql] = useState(false);
  const [diagnostics, setDiagnostics] = useState<LoginDiagnostics | null>(null);

  // QR Code Login State
  const [qrToken, setQrToken] = useState<string>(() => generateQrToken());
  const [qrStatus, setQrStatus] = useState<'idle' | 'waiting' | 'table_missing' | 'approved'>(
    'idle'
  );

  const isSupabaseConnected = supabaseConfig.enabled;

  const qrPayload = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    return `${base}/#qr_approve=${encodeURIComponent(qrToken)}`;
  }, [qrToken]);

  // Register QR session in Supabase & listen via Realtime Broadcast + postgres_changes + fast polling
  useEffect(() => {
    if (!isSupabaseConnected) {
      setQrStatus('idle');
      return;
    }

    let cancelled = false;
    let handled = false;

    const completeLogin = async (
      sess: ActiveSession,
      shop?: Partial<ShopSettings>,
      accessToken?: string | null,
      refreshToken?: string | null
    ) => {
      if (cancelled || handled) return;
      handled = true;
      setQrStatus('approved');
      const client = getSupabaseClient(supabaseConfig);
      if (client && accessToken && refreshToken) {
        try {
          await client.auth.setSession({
            access_token: String(accessToken),
            refresh_token: String(refreshToken),
          });
        } catch {
          // continue with app session
        }
      }
      onQrAuthenticated(sess, shop);
    };

    const initQr = async () => {
      const res = await createQrLoginSession(supabaseConfig, qrToken);
      if (cancelled) return;
      setQrStatus(res.tableReady ? 'waiting' : 'table_missing');
    };

    initQr();

    const client = getSupabaseClient(supabaseConfig);
    const channel = client
      ? client
          .channel(`qr-login-${qrToken}`)
          .on('broadcast', { event: 'qr-approved' }, async (msg) => {
            const payload = msg?.payload;
            if (payload?.session && !cancelled) {
              await completeLogin(
                payload.session as ActiveSession,
                payload.shopSettings as Partial<ShopSettings> | undefined,
                payload.accessToken,
                payload.refreshToken
              );
            }
          })
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'web_qr_sessions',
              filter: `id=eq.${qrToken}`,
            },
            async () => {
              const check = await checkQrLoginSession(supabaseConfig, qrToken);
              if (!cancelled && check.approved && check.session) {
                await completeLogin(check.session, check.shopSettings);
              }
            }
          )
          .subscribe()
      : null;

    const intervalId = window.setInterval(async () => {
      if (handled) return;
      const check = await checkQrLoginSession(supabaseConfig, qrToken);
      if (!cancelled && check.approved && check.session) {
        await completeLogin(check.session, check.shopSettings);
      }
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (client && channel) {
        client.removeChannel(channel);
      }
    };
  }, [isSupabaseConnected, qrToken, supabaseConfig, onQrAuthenticated]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setDiagnostics(null);
    if (!loginPhone.trim() || !loginPassword) {
      setErrorMsg(
        lang === 'bn'
          ? 'ফোন নাম্বার এবং পাসওয়ার্ড দিন।'
          : 'Please enter phone number and password.'
      );
      return;
    }
    setLoading(true);
    const res = await onLogin(loginPhone.trim(), loginPassword);
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error || (lang === 'bn' ? 'লগইন ব্যর্থ হয়েছে।' : 'Login failed.'));
      if (res.diagnostics) setDiagnostics(res.diagnostics);
      if (res.needsLoginFixSql) setShowFixSql(true);
    }
  };

  const handleCopyFixSql = async () => {
    await navigator.clipboard.writeText(HISABNEXA_LOGIN_FIX_SQL);
    setCopiedFixSql(true);
    setTimeout(() => setCopiedFixSql(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F7] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 bg-[#8C0D18] text-white px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white text-[#8C0D18] font-extrabold text-lg flex items-center justify-center">
            H
          </div>
          <span className="font-bold text-lg tracking-tight">HisabNexa</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onToggleLang}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#1F1214] hover:bg-[#FAF0F0] text-xs font-bold cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5 text-[#8C0D18]" />
            <span>{lang === 'bn' ? 'EN' : 'বাং'}</span>
          </button>

          {isSupabaseConnected && (
            <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-600 text-white">
              <Database className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'লাইভ কানেক্টেড' : 'Live Connected'}</span>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl bg-white border border-[#EFE3E4] rounded-3xl overflow-hidden shadow-lg">
          {/* Top Maroon Banner */}
          <div className="bg-gradient-to-r from-[#52050B] via-[#7A0A14] to-[#99101C] text-white px-6 sm:px-9 py-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-white text-[#8C0D18] font-extrabold text-xl flex items-center justify-center shadow-sm shrink-0">
                B
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold">
                  {lang === 'bn'
                    ? 'HisabNexa ওয়েব লগইন'
                    : 'HisabNexa Web Login'}
                </h1>
                <p className="text-xs sm:text-sm text-white/80">
                  {lang === 'bn'
                    ? 'মোবাইল অ্যাপের ফোন নাম্বার ও পাসওয়ার্ড অথবা QR কোড স্ক্যান করে লগইন করুন'
                    : 'Sign in with your mobile app phone & password or scan QR code from your app'}
                </p>
              </div>
            </div>

          </div>

          {/* Two-Column Login Body: Left Phone+Password | Right QR Code */}
          <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#EFE3E4]">
            {/* Left Side: Phone Number & Password Login */}
            <div className="md:col-span-7 p-6 sm:p-9 space-y-5 flex flex-col justify-center">
              <div>
                <h2 className="text-lg font-bold text-[#1F1214]">
                  {lang === 'bn' ? 'অ্যাকাউন্ট লগইন' : 'Account Login'}
                </h2>
                <p className="text-xs text-[#7D6669] mt-0.5">
                  {lang === 'bn'
                    ? 'অ্যাপে খোলা আপনার ফোন নাম্বার এবং পাসওয়ার্ড দিন'
                    : 'Enter the phone number and password registered in your mobile app'}
                </p>
              </div>

              {!isSupabaseConnected && (
                <div className="p-3.5 rounded-2xl bg-[#FDF0F1] border border-[#EED3D5] text-xs font-medium text-[#6B151D]">
                  {lang === 'bn'
                    ? 'ব্যাকএন্ড এখনও Secrets-এ সেট করা হয়নি। AI Studio Secrets-এ SUPABASE_URL এবং SUPABASE_ANON_KEY যোগ করে রিলোড করুন।'
                    : 'Backend is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Secrets to enable live login.'}
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm space-y-2.5">
                  <div className="font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{errorMsg}</span>
                  </div>

                  {diagnostics && (
                    <div className="text-[11px] text-red-900/80 bg-white/70 rounded-xl p-2.5 space-y-1 font-mono-num">
                      <div>
                        Tables found:{' '}
                        {diagnostics.discoveredTables.length > 0
                          ? diagnostics.discoveredTables.join(', ')
                          : 'None (OpenAPI hidden or empty)'}
                      </div>
                      <div>
                        Readable user tables:{' '}
                        {diagnostics.readableUserTables.length > 0
                          ? diagnostics.readableUserTables.join(', ')
                          : '0 rows (RLS protected)'}
                      </div>
                    </div>
                  )}

                  {isSupabaseConnected && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowFixSql(!showFixSql)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#8C0D18] text-white text-xs font-bold cursor-pointer"
                      >
                        <DatabaseZap className="w-3.5 h-3.5" />
                        <span>
                          {showFixSql
                            ? lang === 'bn'
                              ? 'সেটআপ SQL লুকান'
                              : 'Hide Setup SQL'
                            : lang === 'bn'
                            ? 'ফোন লগইন ও QR সেটআপ (SQL)'
                            : 'Phone Login & QR Setup (SQL)'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {showFixSql && isSupabaseConnected && (
                <div className="p-3.5 rounded-2xl bg-[#FCF8F8] border border-[#E7D7D8] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1F1214]">
                      {lang === 'bn'
                        ? 'Supabase SQL Editor-এ একবার পেস্ট করে Run করুন:'
                        : 'Paste & Run once in Supabase SQL Editor:'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyFixSql}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#8C0D18] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {copiedFixSql ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedFixSql ? 'Copied!' : 'Copy SQL'}</span>
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-xl bg-[#1F1214] text-emerald-300 text-[10px] overflow-x-auto max-h-36 font-mono-num">
                    {HISABNEXA_LOGIN_FIX_SQL}
                  </pre>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1.5">
                    {lang === 'bn' ? 'ফোন নাম্বার *' : 'Phone Number *'}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#7D6669] absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoComplete="username"
                      required
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4B393B] mb-1.5">
                    {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#7D6669] absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full pl-11 pr-11 py-3.5 rounded-2xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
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
                  className="w-full py-3.5 px-6 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-70"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>{lang === 'bn' ? 'লগইন করুন' : 'Login'}</span>
                </button>
              </form>

              <div className="pt-2 border-t border-[#F3E9EA] flex items-center justify-between gap-3">
                <span className="text-xs text-[#7D6669]">
                  {lang === 'bn'
                    ? 'নতুন অ্যাকাউন্ট কেবল মোবাইল অ্যাপ থেকেই খোলা যাবে।'
                    : 'Accounts are created in the mobile app.'}
                </span>
                {!isSupabaseConnected && (
                  <button
                    type="button"
                    onClick={onDemoAccess}
                    className="text-xs font-bold text-[#8C0D18] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'ডেমো দেখুন →' : 'Demo Preview →'}
                  </button>
                )}
              </div>
            </div>

            {/* Right Side: QR Code Login Panel */}
            <div className="md:col-span-5 p-6 sm:p-9 bg-[#FCF8F8] flex flex-col items-center justify-center text-center space-y-4">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-[#8C0D18]">
                <QrCode className="w-4 h-4" />
                <span>{lang === 'bn' ? 'QR কোড দিয়ে লগইন' : 'Login with QR Code'}</span>
              </div>

              <div className="p-4 bg-white rounded-3xl border-2 border-[#EFE3E4] shadow-xs">
                <QRCodeSVG
                  value={qrPayload}
                  size={184}
                  level="M"
                  fgColor="#1F1214"
                  bgColor="#FFFFFF"
                />
              </div>

              <div className="space-y-1.5 max-w-[260px]">
                <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#1F1214]">
                  <Smartphone className="w-4 h-4 text-[#8C0D18]" />
                  <span>
                    {lang === 'bn'
                      ? 'মোবাইল অ্যাপ দিয়ে স্ক্যান করুন'
                      : 'Scan with your HisabNexa App'}
                  </span>
                </div>
                <p className="text-[11px] text-[#7D6669] leading-relaxed">
                  {!isSupabaseConnected
                    ? lang === 'bn'
                      ? 'QR লগইন স্বয়ংক্রিয়ভাবে চালু হবে Secrets-এ Supabase সেট করার পর।'
                      : 'Live QR login activates automatically once Supabase Secrets are set.'
                    : qrStatus === 'waiting'
                    ? lang === 'bn'
                      ? 'মোবাইল অ্যাপ বা ক্যামেরা দিয়ে স্ক্যান করলেই কোনো পাসওয়ার্ড ছাড়াই সাথে সাথে অটো-লগইন হবে।'
                      : 'Scan with your app or phone camera to sign in immediately without a password.'
                    : qrStatus === 'table_missing'
                    ? lang === 'bn'
                      ? 'QR সক্রিয় করতে সুপারবেজে web_qr_sessions টেবিল প্রয়োজন।'
                      : 'web_qr_sessions table is needed in Supabase for live QR login.'
                    : lang === 'bn'
                    ? 'অনুমোদিত হয়েছে! লগইন হচ্ছে...'
                    : 'Approved! Signing in...'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setQrToken(generateQrToken())}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#E7D7D8] hover:bg-[#FDF0F1] text-xs font-bold text-[#8C0D18] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'রিফ্রেশ QR' : 'Refresh QR'}</span>
                </button>

                {qrStatus === 'table_missing' && isSupabaseConnected && (
                  <button
                    type="button"
                    onClick={() => setShowFixSql(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#8C0D18] text-white text-xs font-bold cursor-pointer"
                  >
                    <DatabaseZap className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'QR SQL সেটআপ' : 'Setup QR SQL'}</span>
                  </button>
                )}
              </div>

              <div className="text-[10px] font-mono-num text-[#9B8587]">
                Session ID: {qrToken}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
