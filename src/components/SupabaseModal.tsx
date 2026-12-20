import React, { useState } from 'react';
import {
  X,
  Database,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { DiscoveredTable, Language, SupabaseConfig, SupabaseTableMapping } from '../types';
import {
  DEFAULT_TABLE_MAPPING,
  HISABNEXA_SUPABASE_SQL,
  inspectSupabaseSchema,
  normalizeSupabaseKey,
} from '../services/supabaseService';

interface SupabaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SupabaseConfig;
  onConnect: (newConfig: SupabaseConfig) => Promise<void>;
  onDisconnect: () => void;
  lang: Language;
}

export const SupabaseModal: React.FC<SupabaseModalProps> = ({
  isOpen,
  onClose,
  config,
  onConnect,
  onDisconnect,
  lang,
}) => {
  const [projectUrl, setProjectUrl] = useState(config.projectUrl || '');
  const [publishableKey, setPublishableKey] = useState(config.publishableKey || '');
  const [mapping, setMapping] = useState<SupabaseTableMapping>(
    config.tableMapping || DEFAULT_TABLE_MAPPING
  );
  const [discoveredTables, setDiscoveredTables] = useState<DiscoveredTable[]>([]);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  if (!isOpen) return null;

  const handleTestAndConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setStatusMsg(null);

    const inspection = await inspectSupabaseSchema(projectUrl, publishableKey);
    if (!inspection.ok) {
      setTesting(false);
      setStatusMsg({
        type: 'err',
        text: inspection.error || 'Connection failed.',
      });
      return;
    }

    setDiscoveredTables(inspection.tables);
    const activeMapping =
      inspection.tables.length > 0 && !showAdvanced
        ? inspection.suggestedMapping
        : mapping;
    setMapping(activeMapping);
    setProjectUrl(inspection.normalizedUrl);

    try {
      await onConnect({
        projectUrl: inspection.normalizedUrl,
        publishableKey: normalizeSupabaseKey(publishableKey),
        enabled: true,
        tableMapping: activeMapping,
      });
      setStatusMsg({
        type: 'ok',
        text:
          inspection.tables.length > 0
            ? lang === 'bn'
              ? `সুপারবেজের সাথে সফলভাবে কানেক্ট হয়েছে! (${inspection.tables.length}টি টেবিল পাওয়া গেছে)`
              : `Connected to Supabase! (${inspection.tables.length} tables discovered)`
            : lang === 'bn'
            ? 'সুপারবেজের সাথে সফলভাবে কানেক্ট হয়েছে!'
            : 'Connected to Supabase successfully!',
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: err?.message || 'Failed to load data from Supabase.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(HISABNEXA_SUPABASE_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-xl max-h-[90vh] rounded-3xl shadow-2xl border border-[#EFE3E4] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#8C0D18] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5" />
            <h3 className="text-lg font-bold">
              {lang === 'bn' ? 'সুপারবেজ (Supabase) কানেক্ট করুন' : 'Connect to Supabase'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <p className="text-sm text-[#4B393B] leading-relaxed">
            {lang === 'bn'
              ? 'আপনার মোবাইল অ্যাপ যে সুপারবেজ প্রজেক্টের সাথে যুক্ত, তার Project URL এবং Publishable Key (Anon Key) নিচে দিন। সাথে সাথে অ্যাপের সব স্টক, বিক্রি ও ইনভয়েস ওয়েবসাইটে লাইভ সিঙ্ক হয়ে যাবে।'
              : 'Enter your Supabase Project URL and Publishable Key (Anon Key) used by your mobile app to sync all stock, sales, and invoices live.'}
          </p>

          {statusMsg && (
            <div
              className={`p-3.5 rounded-2xl border text-sm flex items-start gap-2.5 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <span className="font-medium">{statusMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleTestAndConnect} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#1F1214] mb-1.5">
                1. Supabase Project URL *
              </label>
              <input
                type="url"
                required
                value={projectUrl}
                onChange={(e) => setProjectUrl(e.target.value)}
                placeholder="https://your-project-ref.supabase.co"
                className="w-full px-4 py-3 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1F1214] mb-1.5">
                2. Supabase Publishable Key (Anon Key) *
              </label>
              <input
                type="text"
                required
                value={publishableKey}
                onChange={(e) => setPublishableKey(e.target.value)}
                placeholder="sb_publishable_... or eyJhbGciOi..."
                className="w-full px-4 py-3 rounded-xl bg-[#FCF9F9] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            {/* Discovered Tables / Table Mapping */}
            <div className="border border-[#EFE3E4] rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="w-full px-4 py-3 bg-[#FCF8F8] flex items-center justify-between text-xs font-bold text-[#4B393B] cursor-pointer"
              >
                <span>
                  {lang === 'bn'
                    ? 'টেবিল ম্যাপিং ও অটো-ডিটেকশন (ঐচ্ছিক)'
                    : 'Table Mapping & Auto-Detection (Optional)'}
                </span>
                {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showAdvanced && (
                <div className="p-4 space-y-3 bg-white border-t border-[#EFE3E4] text-xs">
                  {discoveredTables.length > 0 && (
                    <div className="text-emerald-700 font-semibold">
                      {lang === 'bn' ? 'পাওয়া টেবিলসমূহ:' : 'Discovered tables:'}{' '}
                      {discoveredTables.map((t) => t.name).join(', ')}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        ['products', 'Products Table'],
                        ['sales', 'Sales / Invoices Table'],
                        ['stockInvoices', 'Stock Invoices Table'],
                        ['expenses', 'Expenses Table'],
                        ['customers', 'Customers Table'],
                        ['salesmen', 'Salesmen Table'],
                        ['shopSettings', 'Shop Settings Table'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label className="block font-semibold text-[#7D6669] mb-1">{label}</label>
                        <input
                          type="text"
                          value={mapping[key] || ''}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E7D7D8] font-mono-num"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={testing}
                className="flex-1 py-3 px-5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              >
                {testing && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {testing
                    ? lang === 'bn'
                      ? 'কানেক্ট হচ্ছে...'
                      : 'Connecting...'
                    : lang === 'bn'
                    ? 'সুপারবেজ কানেক্ট করুন'
                    : 'Connect Supabase'}
                </span>
              </button>

              {config.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    onDisconnect();
                    setStatusMsg(null);
                  }}
                  className="px-4 py-3 rounded-full border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'ডিসকানেক্ট' : 'Disconnect'}
                </button>
              )}
            </div>
          </form>

          {/* Optional SQL Helper */}
          <div className="border-t border-[#F3E9EA] pt-4">
            <button
              type="button"
              onClick={() => setShowSql(!showSql)}
              className="text-xs font-bold text-[#8C0D18] hover:underline cursor-pointer"
            >
              {showSql
                ? lang === 'bn'
                  ? 'SQL স্কিমা লুকান'
                  : 'Hide SQL Schema'
                : lang === 'bn'
                ? 'নতুন টেবিল তৈরি করতে চাইলে SQL দেখুন'
                : 'Need tables? View Supabase SQL Schema'}
            </button>

            {showSql && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#7D6669]">
                    {lang === 'bn'
                      ? 'Supabase SQL Editor-এ পেস্ট করে Run করুন'
                      : 'Paste and Run in Supabase SQL Editor'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold cursor-pointer"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-[#1F1214] text-emerald-300 text-[11px] overflow-x-auto max-h-48 font-mono-num">
                  {HISABNEXA_SUPABASE_SQL}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
