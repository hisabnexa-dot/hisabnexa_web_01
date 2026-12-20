import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, FileText, Loader2, Package, Printer, X } from 'lucide-react';
import {
  ActiveSession,
  Customer,
  Expense,
  Language,
  NavTab,
  Product,
  SaleInvoice,
  SaleItem,
  Salesman,
  ShopSettings,
  StockInvoice,
  SupabaseConfig,
} from './types';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  getInvoiceProductSummary,
  getTodayISO,
  roundMoney,
  roundStockQty,
} from './data/translations';
import {
  DEFAULT_SHOP_SETTINGS,
  SEED_CUSTOMERS,
  SEED_EXPENSES,
  SEED_INVOICES,
  SEED_PRODUCTS,
  SEED_SALESMEN,
  SEED_STOCK_INVOICES,
} from './data/seedData';
import {
  broadcastInvoiceEvent,
  clearSupabaseTenantCache,
  completeSaleInSupabase,
  DEFAULT_TABLE_MAPPING,
  ensureUuid,
  fastUpdateStockQty,
  fetchAllSupabaseData,
  generateUuid,
  getEnvSupabaseConfig,
  getSupabaseClient,
  hydrateProfileAfterAuth,
  isUuid,
  loginWithSupabase,
  normalizePhoneVariants,
  normalizeSaleRow,
  normalizeStockInvoiceRow,
  setResolvedBusinessId,
  signOutSupabase,
  smartDeleteProduct,
  smartUpsertRow,
  toCustomerRow,
  toExpenseRow,
  toProductRow,
  toSalesmanRow,
  toStockInvoiceRow,
} from './services/supabaseService';
import { AuthView } from './components/AuthView';
import { QrApproveView } from './components/QrApproveView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DailyReportView } from './components/DailyReportView';
import { DashboardView } from './components/DashboardView';
import { StockView } from './components/StockView';
import { PosSellView } from './components/PosSellView';
import { SalesReportView } from './components/SalesReportView';
import { MonthlySalesView } from './components/MonthlySalesView';
import { MonthlyProfitView } from './components/MonthlyProfitView';
import { MonthlyExpensesView } from './components/MonthlyExpensesView';
import { InvoicesListView } from './components/InvoicesListView';
import { StockInvoicesView } from './components/StockInvoicesView';
import { CustomersView } from './components/CustomersView';
import { SalesmenView } from './components/SalesmenView';
import { SettingsView } from './components/SettingsView';
import { AddProductModal } from './components/AddProductModal';
import { StockPurchaseModal } from './components/StockPurchaseModal';
import { InvoiceModal } from './components/InvoiceModal';
import { StockInvoiceModal } from './components/StockInvoiceModal';
import { RoleSwitchModal } from './components/RoleSwitchModal';
import { PrintFallbackModal } from './components/PrintFallbackModal';
import { ManualSaleModal } from './components/ManualSaleModal';
import { AddDueModal, NewDueInput } from './components/AddDueModal';
import { printSaleInvoice, printStockInvoice } from './services/printInvoiceService';
import { applyTheme, getSavedTheme, ThemeId } from './utils/theme';

const STORAGE_KEYS = {
  lang: 'hisabnexa_lang',
  supabase: 'hisabnexa_supabase_config',
  products: 'hisabnexa_demo_products',
  invoices: 'hisabnexa_demo_invoices',
  expenses: 'hisabnexa_demo_expenses',
  stockInvoices: 'hisabnexa_demo_stock_invoices',
  customers: 'hisabnexa_demo_customers',
  salesmen: 'hisabnexa_demo_salesmen',
  shop: 'hisabnexa_shop_settings',
  session: 'hisabnexa_active_session',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseQrApproveFromUrl(): { token: string | null } {
  if (typeof window === 'undefined') return { token: null };
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);
  const queryParams = new URLSearchParams(window.location.search);

  const token = hashParams.get('qr_approve') || queryParams.get('qr_approve');
  return { token: token || null };
}

export default function App() {
  const [qrParams] = useState(() => parseQrApproveFromUrl());
  const [qrApproveToken, setQrApproveToken] = useState<string | null>(qrParams.token);

  const [lang, setLang] = useState<Language>(() => readStorage<Language>(STORAGE_KEYS.lang, 'bn'));
  const [themeId, setThemeId] = useState<ThemeId>(() => getSavedTheme());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [profitViewMode, setProfitViewMode] = useState<'profit' | 'loss'>('profit');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    applyTheme(themeId);
  }, [themeId]);

  const [supabaseConfig] = useState<SupabaseConfig>(() => getEnvSupabaseConfig());

  const [products, setProducts] = useState<Product[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Product[]>(STORAGE_KEYS.products, SEED_PRODUCTS)
  );
  const [invoices, setInvoices] = useState<SaleInvoice[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<SaleInvoice[]>(STORAGE_KEYS.invoices, SEED_INVOICES)
  );
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Expense[]>(STORAGE_KEYS.expenses, SEED_EXPENSES)
  );
  const [stockInvoices, setStockInvoices] = useState<StockInvoice[]>(() =>
    supabaseConfig.enabled
      ? []
      : readStorage<StockInvoice[]>(STORAGE_KEYS.stockInvoices, SEED_STOCK_INVOICES)
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Customer[]>(STORAGE_KEYS.customers, SEED_CUSTOMERS)
  );
  const [salesmen, setSalesmen] = useState<Salesman[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Salesman[]>(STORAGE_KEYS.salesmen, SEED_SALESMEN)
  );
  const [shopSettings, setShopSettings] = useState<ShopSettings>(() =>
    supabaseConfig.enabled
      ? DEFAULT_SHOP_SETTINGS
      : readStorage<ShopSettings>(STORAGE_KEYS.shop, DEFAULT_SHOP_SETTINGS)
  );

  const [session, setSession] = useState<ActiveSession | null>(() =>
    supabaseConfig.enabled ? null : readStorage<ActiveSession | null>(STORAGE_KEYS.session, null)
  );
  const [authChecking, setAuthChecking] = useState<boolean>(() => supabaseConfig.enabled);

  const isPlaceholderShopName = (raw?: string): boolean => {
    const s = (raw || '').trim().toLowerCase();
    return (
      !s ||
      s === 'shop' ||
      s === 'my shop' ||
      s === 'owner' ||
      s === 'hisabnexa' ||
      s === 'hisabnexa shop' ||
      s === 'হিসাব নেক্সা' ||
      s === 'দোকান'
    );
  };

  const effectiveShopSettings = useMemo<ShopSettings>(() => {
    const realShopName = !isPlaceholderShopName(shopSettings.shopName)
      ? shopSettings.shopName.trim()
      : !isPlaceholderShopName(session?.shopName)
      ? session!.shopName!.trim()
      : !isPlaceholderShopName(session?.displayName)
      ? session!.displayName!.trim()
      : (session?.phone || shopSettings.phone || (lang === 'bn' ? 'দোকান' : 'Shop')).trim();

    const rawShopPhone = (shopSettings.phone || '').trim();
    const rawSessionPhone = (session?.phone || '').trim();
    const realPhone =
      rawSessionPhone &&
      (!rawShopPhone || (rawShopPhone === '+8801634301325' && rawSessionPhone !== rawShopPhone))
        ? rawSessionPhone
        : rawShopPhone || rawSessionPhone;

    const rawLogo = (shopSettings.logoText || '').trim();
    const realLogoText =
      !rawLogo || rawLogo.toUpperCase() === 'H' || rawLogo.toUpperCase() === 'B'
        ? (realShopName || 'S').charAt(0).toUpperCase()
        : rawLogo;

    return {
      ...shopSettings,
      shopName: realShopName,
      phone: realPhone,
      brandAppName: '',
      logoText: realLogoText,
    };
  }, [shopSettings, session, lang]);

  // Shared POS Cart & Print State
  const [posCart, setPosCart] = useState<SaleItem[]>([]);
  const [autoPrintInvoice, setAutoPrintInvoice] = useState(false);
  const [autoPrintStockInvoice, setAutoPrintStockInvoice] = useState(false);
  const [openExpenseAddOnMount, setOpenExpenseAddOnMount] = useState(false);

  // Modals
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [stockPurchaseOpen, setStockPurchaseOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<SaleInvoice | null>(null);
  const [activeStockInvoice, setActiveStockInvoice] = useState<StockInvoice | null>(null);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [manualSaleOpen, setManualSaleOpen] = useState(false);
  const [addDueOpen, setAddDueOpen] = useState(false);

  // Sync & Notification state
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [saleToast, setSaleToast] = useState<{
    invoice: SaleInvoice;
    remainingSummary: string;
  } | null>(null);
  const [stockToast, setStockToast] = useState<{
    invoice: StockInvoice;
    summaryText: string;
  } | null>(null);

  const lastLocalWriteRef = useRef<number>(0);
  const seenInvoiceIdsRef = useRef<Set<string>>(new Set());

  const makeStockInvoiceNo = () => {
    const d = new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `PUR-${yy}${mm}${dd}-${rand}`;
  };

  // Persist language, config & session
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(lang));
  }, [lang]);

  useEffect(() => {
    if (supabaseConfig.enabled) {
      localStorage.removeItem(STORAGE_KEYS.session);
      return;
    }
    if (session) {
      localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORAGE_KEYS.session);
    }
  }, [session, supabaseConfig.enabled]);

  // Persist local state when in local demo mode
  useEffect(() => {
    if (!supabaseConfig.enabled) {
      localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
      localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(invoices));
      localStorage.setItem(STORAGE_KEYS.expenses, JSON.stringify(expenses));
      localStorage.setItem(STORAGE_KEYS.stockInvoices, JSON.stringify(stockInvoices));
      localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(customers));
      localStorage.setItem(STORAGE_KEYS.salesmen, JSON.stringify(salesmen));
      localStorage.setItem(STORAGE_KEYS.shop, JSON.stringify(shopSettings));
    }
  }, [
    products,
    invoices,
    expenses,
    stockInvoices,
    customers,
    salesmen,
    shopSettings,
    supabaseConfig.enabled,
  ]);

  const clearAllUserData = useCallback(() => {
    setProducts([]);
    setInvoices([]);
    setExpenses([]);
    setStockInvoices([]);
    setCustomers([]);
    setSalesmen([]);
    setShopSettings(DEFAULT_SHOP_SETTINGS);
    setPosCart([]);
    setActiveInvoice(null);
    setActiveStockInvoice(null);
    setSaleToast(null);
    setStockToast(null);
    setActionNotice(null);
    setSyncNotice(null);
    seenInvoiceIdsRef.current.clear();
    clearSupabaseTenantCache();
    [
      STORAGE_KEYS.products,
      STORAGE_KEYS.invoices,
      STORAGE_KEYS.expenses,
      STORAGE_KEYS.stockInvoices,
      STORAGE_KEYS.customers,
      STORAGE_KEYS.salesmen,
      STORAGE_KEYS.shop,
      STORAGE_KEYS.session,
    ].forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore storage error
      }
    });
  }, []);

  // Verify real Supabase Auth session on mount and listen to auth state changes
  useEffect(() => {
    if (!supabaseConfig.enabled) {
      setAuthChecking(false);
      return;
    }

    const client = getSupabaseClient(supabaseConfig);
    if (!client) {
      setAuthChecking(false);
      return;
    }

    let cancelled = false;
    const m = { ...DEFAULT_TABLE_MAPPING, ...(supabaseConfig.tableMapping || {}) };

    const restoreSession = async () => {
      try {
        const { data } = await client.auth.getSession();
        const user = data?.session?.user;
        if (!user) {
          if (!cancelled) {
            clearAllUserData();
            setSession(null);
            setAuthChecking(false);
          }
          return;
        }
        const hydrated = await hydrateProfileAfterAuth(client, user, m, user.phone || '');
        if (!cancelled) {
          setSession(hydrated.session);
          if (hydrated.shopSettings) {
            setShopSettings((prev) => ({ ...prev, ...hydrated.shopSettings }));
          }
          setAuthChecking(false);
        }
      } catch {
        if (!cancelled) {
          clearAllUserData();
          setSession(null);
          setAuthChecking(false);
        }
      }
    };

    restoreSession();

    const { data: authListener } = client.auth.onAuthStateChange((event, nextAuthSession) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT' || !nextAuthSession?.user) {
        clearAllUserData();
        setSession(null);
      }
    });

    return () => {
      cancelled = true;
      authListener?.subscription?.unsubscribe();
    };
  }, [supabaseConfig, clearAllUserData]);

  useEffect(() => {
    if (session?.businessId) {
      setResolvedBusinessId(session.businessId);
    }
  }, [session?.businessId]);

  const syncFromSupabase = useCallback(
    async (
      cfg: SupabaseConfig = supabaseConfig,
      userIdOverride?: string,
      businessIdOverride?: string
    ) => {
      if (!cfg.enabled || !cfg.projectUrl || !cfg.publishableKey) return;
      setIsSyncing(true);
      setIsLoadingData(true);
      try {
        const uid = userIdOverride ?? session?.userId;
        const bizId = businessIdOverride ?? session?.businessId;
        const data = await fetchAllSupabaseData(cfg, uid, bizId);
        setProducts(data.products);
        setInvoices(data.invoices);
        setCustomers(data.customers);
        setSalesmen(data.salesmen);
        if (!data.missingOptionalTables.includes(cfg.tableMapping?.expenses || 'expenses')) {
          setExpenses(data.expenses);
        }
        if (
          !data.missingOptionalTables.includes(
            cfg.tableMapping?.stockInvoices || 'stock_invoices'
          )
        ) {
          setStockInvoices(data.stockInvoices);
        }
        let cachedLogo = '';
        try {
          if (uid) cachedLogo = localStorage.getItem(`hn_shop_logo_${uid}`) || '';
        } catch {
          // ignore storage errors
        }
        if (data.shopSettings) {
          setShopSettings((prev) => ({
            ...prev,
            ...data.shopSettings,
            shopName: !isPlaceholderShopName(data.shopSettings?.shopName)
              ? data.shopSettings!.shopName
              : prev.shopName,
            phone: data.shopSettings?.phone || prev.phone,
            logoUrl: data.shopSettings?.logoUrl || prev.logoUrl || cachedLogo || '',
            brandAppName: '',
          }));
        } else if (cachedLogo) {
          setShopSettings((prev) => (prev.logoUrl ? prev : { ...prev, logoUrl: cachedLogo }));
        }
        if (data.businessId) {
          setSession((prev) =>
            prev && prev.businessId !== data.businessId
              ? { ...prev, businessId: data.businessId }
              : prev
          );
        }

        if (data.warnings.length > 0) {
          setSyncNotice(data.warnings[0]);
        } else if (data.missingOptionalTables.length > 0) {
          setSyncNotice(
            lang === 'bn'
              ? `নতুন ফিচারের (${data.missingOptionalTables.join(', ')}) টেবিল Supabase-এ তৈরি করতে প্রয়োজনীয় SQL রান করুন।`
              : `Run the required SQL in Supabase to create table(s): ${data.missingOptionalTables.join(', ')}.`
          );
        } else {
          setSyncNotice(null);
        }
      } catch (err: any) {
        setSyncNotice(err?.message || 'Supabase sync error');
      } finally {
        setIsSyncing(false);
        setIsLoadingData(false);
      }
    },
    [supabaseConfig, session?.userId, session?.businessId, lang]
  );

  const syncTimerRef = useRef<number | null>(null);
  const isLoggedIn = Boolean(session);
  const sessionUserId = session?.userId;
  const sessionBusinessId = session?.businessId;

  // Auto-sync & Debounced Realtime listener when connected to Supabase
  useEffect(() => {
    if (!supabaseConfig.enabled || !isLoggedIn) return;
    syncFromSupabase(supabaseConfig, sessionUserId, sessionBusinessId);

    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const scheduleSync = () => {
      // Avoid overwriting immediate optimistic state during an active local mutation window
      const elapsed = Date.now() - lastLocalWriteRef.current;
      const delay = elapsed < 1200 ? 1200 - elapsed : 350;
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncFromSupabase(supabaseConfig, sessionUserId, sessionBusinessId);
      }, delay);
    };

    const m = { ...DEFAULT_TABLE_MAPPING, ...(supabaseConfig.tableMapping || {}) };
    const uidFilter =
      sessionUserId && isUuid(sessionUserId) ? `user_id=eq.${sessionUserId}` : undefined;
    const bizFilter =
      sessionBusinessId && isUuid(sessionBusinessId) && sessionBusinessId !== sessionUserId
        ? `business_id=eq.${sessionBusinessId}`
        : undefined;
    const watchedTables = [
      m.products,
      m.sales,
      m.customers,
      m.expenses || 'expenses',
      m.stockInvoices || 'stock_invoices',
    ];
    const stockInvTableName = m.stockInvoices || 'stock_invoices';
    let channel = client.channel(`hisabnexa-live-sync-${sessionUserId || sessionBusinessId || 'anon'}`);

    const handleIncomingSaleRow = (rawRow: any) => {
      if (!rawRow || typeof rawRow !== 'object') return;
      const normalized = normalizeSaleRow(rawRow);
      if (!normalized.id || seenInvoiceIdsRef.current.has(`sale:${normalized.id}`)) return;
      seenInvoiceIdsRef.current.add(`sale:${normalized.id}`);
      const summary = getInvoiceProductSummary(normalized, lang);
      setSaleToast({
        invoice: normalized,
        remainingSummary: `${summary.title} · ${normalized.customerName}`,
      });
    };

    const handleIncomingStockRow = (rawRow: any) => {
      if (!rawRow || typeof rawRow !== 'object') return;
      const normalized = normalizeStockInvoiceRow(rawRow);
      if (!normalized.id || seenInvoiceIdsRef.current.has(`stock:${normalized.id}`)) return;
      seenInvoiceIdsRef.current.add(`stock:${normalized.id}`);
      const first = normalized.items[0];
      const summaryText = first
        ? [
            first.productName,
            `${formatQtyWithUnit(first.qty, first.unit, lang)}`,
            first.color ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${first.color}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : normalized.supplierName;
      setStockToast({ invoice: normalized, summaryText });
    };

    for (const tbl of watchedTables) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: tbl, ...(uidFilter ? { filter: uidFilter } : {}) },
        (payload: any) => {
          if (payload?.eventType === 'INSERT') {
            if (tbl === m.sales) handleIncomingSaleRow(payload.new);
            if (tbl === stockInvTableName) handleIncomingStockRow(payload.new);
          }
          scheduleSync();
        }
      );
      if (bizFilter) {
        channel = channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table: tbl, filter: bizFilter },
          (payload: any) => {
            if (payload?.eventType === 'INSERT') {
              if (tbl === m.sales) handleIncomingSaleRow(payload.new);
              if (tbl === stockInvTableName) handleIncomingStockRow(payload.new);
            }
            scheduleSync();
          }
        );
      }
    }

    channel = channel
      .on('broadcast', { event: 'sale_invoice_created' }, ({ payload }: any) => {
        if (payload?.source === 'web') return;
        if (payload?.invoice) {
          handleIncomingSaleRow(payload.invoice);
        }
        scheduleSync();
      })
      .on('broadcast', { event: 'stock_invoice_created' }, ({ payload }: any) => {
        if (payload?.source === 'web') return;
        if (payload?.invoice) {
          handleIncomingStockRow(payload.invoice);
        }
        scheduleSync();
      });

    channel.subscribe();

    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      client.removeChannel(channel);
    };
  }, [supabaseConfig, isLoggedIn, sessionUserId, sessionBusinessId, syncFromSupabase, lang]);



  // --- Auth Handlers ---

  const handleLogin = async (phone: string, password: string) => {
    const variants = normalizePhoneVariants(phone);

    if (supabaseConfig.enabled) {
      // Clear any previous account's data immediately before authenticating
      clearAllUserData();
      const res = await loginWithSupabase(supabaseConfig, phone, password);
      if (res.ok && res.session) {
        setSession(res.session);
        if (res.shopSettings) {
          setShopSettings((prev) => ({ ...prev, ...res.shopSettings }));
        }
        await syncFromSupabase(supabaseConfig, res.session.userId, res.session.businessId);
        return { ok: true };
      }
      return {
        ok: false,
        error: res.error,
        needsLoginFixSql: res.needsLoginFixSql,
        diagnostics: res.diagnostics,
      };
    }

    const localSm = salesmen.find(
      (s) => s.active && variants.includes(s.phone.trim()) && s.password === password
    );
    if (localSm) {
      setSession({
        role: 'salesman',
        salesmanId: localSm.id,
        displayName: localSm.name,
        phone: localSm.phone,
      });
      return { ok: true };
    }

    return {
      ok: false,
      error:
        lang === 'bn'
          ? 'ব্যাকএন্ড Secrets-এ SUPABASE_URL ও SUPABASE_ANON_KEY সেট করা হয়নি, অথবা ডেমো দেখুন।'
          : 'SUPABASE_URL and SUPABASE_ANON_KEY are not set in Secrets yet, or use Demo Preview.',
    };
  };

  const handleQrAuthenticated = useCallback(
    async (nextSession: ActiveSession, shopPartial?: Partial<ShopSettings>) => {
      clearAllUserData();
      setSession(nextSession);
      if (shopPartial) {
        setShopSettings((prev) => ({ ...prev, ...shopPartial }));
      }
      if (supabaseConfig.enabled) {
        await syncFromSupabase(supabaseConfig, nextSession.userId, nextSession.businessId);
      }
    },
    [supabaseConfig, syncFromSupabase, clearAllUserData]
  );

  const handleLogout = async () => {
    clearAllUserData();
    if (supabaseConfig.enabled) {
      await signOutSupabase(supabaseConfig);
    }
    setSession(null);
    setActiveTab('dashboard');
  };

  // --- CRUD Handlers ---

  useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

  const handleAddProductToCart = (product: Product) => {
    if (product.stockQty <= 0) {
      setActionNotice(
        lang === 'bn' ? `"${product.name}" এর স্টক শেষ!` : `"${product.name}" is out of stock!`
      );
      return;
    }

    const existing = posCart.find((item) => item.productId === product.id);
    if (existing && existing.qty >= product.stockQty) {
      setActionNotice(
        lang === 'bn'
          ? `"${product.name}" এর সবগুলো স্টক (${formatQtyWithUnit(
              product.stockQty,
              product.unit,
              lang
            )}) কার্টে আছে।`
          : `All ${formatQtyWithUnit(product.stockQty, product.unit, lang)} of "${
              product.name
            }" are already in the cart.`
      );
      return;
    }

    const addAmount = Math.min(1, roundStockQty(product.stockQty - (existing?.qty || 0)));

    setPosCart((prev) => {
      const prevItem = prev.find((item) => item.productId === product.id);
      if (prevItem) {
        if (prevItem.qty >= product.stockQty) return prev;
        const nextQty = roundStockQty(Math.min(product.stockQty, prevItem.qty + addAmount));
        return prev.map((item) =>
          item.productId === product.id
            ? {
                ...item,
                qty: nextQty,
                unit: product.unit || item.unit || 'piece',
                totalPrice: roundMoney(nextQty * item.unitPrice),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          id: generateUuid(),
          productId: product.id,
          name: product.name,
          brand: product.brand,
          model: product.model,
          unit: product.unit || 'piece',
          qty: addAmount,
          unitPrice: product.sellingPrice,
          purchasePrice: product.purchasePrice,
          totalPrice: roundMoney(product.sellingPrice * addAmount),
        },
      ];
    });

    const nextRemaining = Math.max(
      0,
      roundStockQty(product.stockQty - ((existing?.qty || 0) + addAmount))
    );
    setActionNotice(
      lang === 'bn'
        ? `কার্টে যোগ হয়েছে: ${product.name} · বাকি স্টক: ${formatQtyWithUnit(
            nextRemaining,
            product.unit,
            lang
          )}`
        : `Added to cart: ${product.name} · Remaining: ${formatQtyWithUnit(
            nextRemaining,
            product.unit,
            lang
          )}`
    );
  };

  const handleSaveProduct = async (prod: Product): Promise<boolean> => {
    lastLocalWriteRef.current = Date.now();
    const prevProd = products.find((p) => p.id === prod.id);
    const stampedProd: Product = {
      ...prod,
      id: ensureUuid(prod.id),
      stockQty: Math.max(0, roundStockQty(prod.stockQty)),
      updatedAt: new Date().toISOString(),
    };
    setProducts((prev) => [stampedProd, ...prev.filter((p) => p.id !== stampedProd.id)]);

    // Auto-create a full Stock Invoice whenever a new product is added or stock qty increases
    const addedQty = prevProd
      ? roundStockQty(stampedProd.stockQty - (prevProd.stockQty || 0))
      : stampedProd.stockQty;
    let autoStockInvoice: StockInvoice | null = null;
    if (addedQty > 0) {
      const colorText = (stampedProd.colors || []).filter(Boolean).join(', ');
      const lineTotal = roundMoney((stampedProd.purchasePrice || 0) * addedQty);
      autoStockInvoice = {
        id: generateUuid(),
        invoiceNo: makeStockInvoiceNo(),
        purchaseDate: stampedProd.entryDate || getTodayISO(),
        createdAt: new Date().toISOString(),
        supplierName: lang === 'bn' ? 'নিজস্ব স্টক এন্ট্রি' : 'Direct Stock Entry',
        supplierPhone: effectiveShopSettings.phone || '',
        supplierAddress: effectiveShopSettings.address || '',
        items: [
          {
            id: generateUuid(),
            productId: stampedProd.id,
            productName: stampedProd.name,
            sku: stampedProd.sku || '',
            brand: stampedProd.brand || '',
            model: stampedProd.model || '',
            color: colorText,
            ram: stampedProd.ram || '',
            rom: stampedProd.rom || '',
            imeiOrSerial: stampedProd.imeiOrSerial || '',
            unit: stampedProd.unit || 'piece',
            qty: addedQty,
            unitPrice: roundMoney(stampedProd.purchasePrice || 0),
            totalPrice: lineTotal,
          },
        ],
        subtotal: lineTotal,
        discount: 0,
        totalAmount: lineTotal,
        paidAmount: lineTotal,
        dueAmount: 0,
        paymentStatus: 'paid',
        paymentMethod: 'CASH',
        notes: stampedProd.notes || '',
      };
      seenInvoiceIdsRef.current.add(`stock:${autoStockInvoice.id}`);
      setStockInvoices((prev) => [autoStockInvoice!, ...prev]);
      const summaryParts = [
        stampedProd.name,
        formatQtyWithUnit(addedQty, stampedProd.unit, lang),
        colorText ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${colorText}` : '',
      ].filter(Boolean);
      setStockToast({
        invoice: autoStockInvoice,
        summaryText: summaryParts.join(' · '),
      });
      setAutoPrintStockInvoice(false);
      setActiveStockInvoice(autoStockInvoice);
    }

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const { error, savedId } = await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.products,
        toProductRow(
          stampedProd,
          session?.userId,
          session?.businessId,
          supabaseConfig.tableMapping.products
        )
      );
      lastLocalWriteRef.current = Date.now();
      if (error) {
        setSyncNotice(`Products sync: ${error.message}`);
        return false;
      }
      if (savedId && savedId !== stampedProd.id) {
        setProducts((prev) =>
          prev.map((p) => (p.id === stampedProd.id ? { ...p, id: savedId } : p))
        );
      }
      if (autoStockInvoice) {
        const finalInv: StockInvoice =
          savedId && savedId !== stampedProd.id
            ? {
                ...autoStockInvoice,
                items: autoStockInvoice.items.map((it) => ({ ...it, productId: savedId })),
              }
            : autoStockInvoice;
        const stockInvTbl = supabaseConfig.tableMapping.stockInvoices || 'stock_invoices';
        const invRes = await smartUpsertRow(
          client,
          stockInvTbl,
          toStockInvoiceRow(finalInv, session?.userId, session?.businessId)
        );
        if (invRes.error) {
          setSyncNotice(`Stock Invoice sync: ${invRes.error.message}`);
        }
        void broadcastInvoiceEvent(
          client,
          'stock_invoice_created',
          { invoice: finalInv },
          session?.userId,
          session?.businessId
        );
      }
      setSyncNotice(null);
      setActionNotice(
        lang === 'bn'
          ? autoStockInvoice
            ? `"${stampedProd.name}" (${formatQtyWithUnit(addedQty, stampedProd.unit, lang)}) স্টকে যোগ হয়েছে ও ইনভয়েস তৈরি হয়েছে (${autoStockInvoice.invoiceNo})`
            : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) দ্রুত Supabase ও মোবাইল অ্যাপে সেভ হয়েছে`
          : autoStockInvoice
          ? `"${stampedProd.name}" added & stock invoice created (${autoStockInvoice.invoiceNo})`
          : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) synced fast to Supabase & mobile app`
      );
      return true;
    }

    setActionNotice(
      lang === 'bn'
        ? autoStockInvoice
          ? `"${stampedProd.name}" স্টকে যোগ হয়েছে ও ইনভয়েস তৈরি হয়েছে (${autoStockInvoice.invoiceNo})`
          : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) স্টকে যোগ হয়েছে`
        : autoStockInvoice
        ? `"${stampedProd.name}" added & stock invoice created (${autoStockInvoice.invoiceNo})`
        : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) saved`
    );
    return true;
  };

  const handleDeleteProduct = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    const removedProd = products.find((p) => p.id === id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const { error, mode } = await smartDeleteProduct(
        client,
        supabaseConfig.tableMapping.products,
        id,
        session?.userId
      );
      lastLocalWriteRef.current = Date.now();
      if (error) {
        if (removedProd) {
          setProducts((prev) => [removedProd, ...prev.filter((p) => p.id !== id)]);
        }
        setSyncNotice(`Delete product: ${error.message}`);
      } else {
        setSyncNotice(null);
        if (removedProd) {
          setActionNotice(
            mode === 'archived'
              ? lang === 'bn'
                ? `"${removedProd.name}" তালিকা থেকে সরানো হয়েছে (পুরোনো বিক্রয় ইনভয়েস সংরক্ষিত আছে)`
                : `"${removedProd.name}" removed from stock (past invoices preserved)`
              : lang === 'bn'
              ? `"${removedProd.name}" মুছে ফেলা হয়েছে`
              : `"${removedProd.name}" deleted`
          );
        }
      }
    }
  };

  const handleAdjustStock = async (id: string, delta: number) => {
    lastLocalWriteRef.current = Date.now();
    const target = products.find((p) => p.id === id);
    if (!target) return;
    const nextQty = Math.max(0, roundStockQty(target.stockQty + delta));
    const adjustedProd: Product = {
      ...target,
      stockQty: nextQty,
      updatedAt: new Date().toISOString(),
    };

    setProducts((prev) => [adjustedProd, ...prev.filter((p) => p.id !== id)]);

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const res = await fastUpdateStockQty(
        client,
        supabaseConfig.tableMapping.products,
        id,
        nextQty,
        session?.userId
      );
      if (res.error) {
        const upRes = await smartUpsertRow(
          client,
          supabaseConfig.tableMapping.products,
          toProductRow(
            adjustedProd,
            session?.userId,
            session?.businessId,
            supabaseConfig.tableMapping.products
          )
        );
        if (upRes.error) {
          setSyncNotice(upRes.error.message);
        } else {
          setSyncNotice(null);
        }
      } else {
        setSyncNotice(null);
      }
      lastLocalWriteRef.current = Date.now();
    }
  };

  const handleCreateSale = async (invoice: SaleInvoice) => {
    lastLocalWriteRef.current = Date.now();
    const cleanInvoice: SaleInvoice = {
      ...invoice,
      id: ensureUuid(invoice.id),
    };
    setInvoices((prev) => [cleanInvoice, ...prev]);

    // Deduct stock quantities cleanly with decimal precision
    const updatedProducts: Product[] = [];
    const nextProductList = products.map((p) => {
      const soldQty = cleanInvoice.items
        .filter((it) => it.productId === p.id)
        .reduce((sum, it) => sum + Number(it.qty || 0), 0);
      if (soldQty <= 0) return p;
      const nextProd: Product = {
        ...p,
        stockQty: Math.max(0, roundStockQty(p.stockQty - soldQty)),
        updatedAt: new Date().toISOString(),
      };
      updatedProducts.push(nextProd);
      return nextProd;
    });
    setProducts(nextProductList);

    const remainingSummary = updatedProducts
      .map((up) =>
        lang === 'bn'
          ? `${up.name}: বাকি ${formatQtyWithUnit(up.stockQty, up.unit, lang)}`
          : `${up.name}: ${formatQtyWithUnit(up.stockQty, up.unit, lang)} left`
      )
      .join(' · ');

    seenInvoiceIdsRef.current.add(`sale:${cleanInvoice.id}`);
    setSaleToast({ invoice: cleanInvoice, remainingSummary });

    // Upsert customer record if phone or non-walkin name provided
    let customerToSync: Customer | null = null;
    const cleanCustPhone = (cleanInvoice.customerPhone || '').trim();
    const hasRealPhone = Boolean(cleanCustPhone && cleanCustPhone !== '-');
    if (
      hasRealPhone ||
      (cleanInvoice.customerName &&
        cleanInvoice.customerName !== 'নগদ কাস্টমার' &&
        cleanInvoice.customerName !== 'Walk-in Customer')
    ) {
      const existing = customers.find(
        (c) =>
          (hasRealPhone && c.phone && c.phone.trim() === cleanCustPhone) ||
          c.name.trim().toLowerCase() === cleanInvoice.customerName.trim().toLowerCase()
      );
      if (existing) {
        customerToSync = {
          ...existing,
          totalPurchases: roundMoney(existing.totalPurchases + cleanInvoice.grandTotal),
          totalDue: roundMoney(existing.totalDue + cleanInvoice.dueAmount),
        };
        setCustomers((prev) =>
          prev.map((c) => (c.id === existing.id ? customerToSync! : c))
        );
      } else {
        customerToSync = {
          id: generateUuid(),
          name: cleanInvoice.customerName,
          phone: cleanInvoice.customerPhone || '-',
          address: cleanInvoice.customerAddress || '',
          totalPurchases: cleanInvoice.grandTotal,
          totalDue: cleanInvoice.dueAmount,
          createdAt: new Date().toISOString(),
        };
        setCustomers((prev) => [customerToSync!, ...prev]);
      }
    }

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const res = await completeSaleInSupabase(
        client,
        supabaseConfig,
        cleanInvoice,
        updatedProducts,
        customerToSync,
        session?.userId,
        session?.businessId
      );
      if (res.error) {
        setSyncNotice(res.error);
      }
      void broadcastInvoiceEvent(
        client,
        'sale_invoice_created',
        { invoice: cleanInvoice },
        session?.userId,
        session?.businessId
      );
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      let q = client.from(supabaseConfig.tableMapping.sales).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      await q;
    }
  };

  // --- Expenses CRUD ---
  const handleSaveExpense = async (expense: Expense) => {
    lastLocalWriteRef.current = Date.now();
    const cleanExp: Expense = {
      ...expense,
      id: ensureUuid(expense.id),
      updatedAt: new Date().toISOString(),
    };
    setExpenses((prev) => [cleanExp, ...prev.filter((e) => e.id !== cleanExp.id)]);

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const expTbl = supabaseConfig.tableMapping.expenses || 'expenses';
      const { error } = await smartUpsertRow(
        client,
        expTbl,
        toExpenseRow(cleanExp, session?.userId, session?.businessId, expTbl)
      );
      if (error) {
        setSyncNotice(`Expenses sync: ${error.message}`);
      } else {
        setSyncNotice(null);
        setActionNotice(
          lang === 'bn'
            ? `"${cleanExp.name}" খরচ সেভ হয়েছে`
            : `Expense "${cleanExp.name}" saved`
        );
      }
    }
  };

  const handleDeleteExpense = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const expTbl = supabaseConfig.tableMapping.expenses || 'expenses';
      let q = client.from(expTbl).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      const { error } = await q;
      if (error) setSyncNotice(`Delete expense: ${error.message}`);
    }
  };

  // --- Stock Purchase & Stock Invoices CRUD ---
  const handleCompleteStockPurchase = async (
    invoice: StockInvoice,
    newProducts: Product[],
    updatedProducts: Product[]
  ) => {
    lastLocalWriteRef.current = Date.now();
    const allProdLookup = new Map<string, Product>();
    [...products, ...newProducts, ...updatedProducts].forEach((p) => {
      allProdLookup.set(p.id, p);
    });
    const cleanInv: StockInvoice = {
      ...invoice,
      id: ensureUuid(invoice.id),
      items: invoice.items.map((it) => {
        const prod = allProdLookup.get(it.productId);
        if (!prod) return it;
        return {
          ...it,
          brand: it.brand || prod.brand || '',
          model: it.model || prod.model || '',
          color: it.color || (prod.colors || []).filter(Boolean).join(', '),
          ram: it.ram || prod.ram || '',
          rom: it.rom || prod.rom || '',
          imeiOrSerial: it.imeiOrSerial || prod.imeiOrSerial || '',
        };
      }),
    };
    seenInvoiceIdsRef.current.add(`stock:${cleanInv.id}`);
    setStockInvoices((prev) => [cleanInv, ...prev]);

    setProducts((prev) => {
      const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
      const replaced = prev.map((p) => updatedMap.get(p.id) || p);
      return [...newProducts, ...replaced];
    });

    const firstPurItem = cleanInv.items[0];
    setStockToast({
      invoice: cleanInv,
      summaryText: firstPurItem
        ? [
            firstPurItem.productName,
            formatQtyWithUnit(firstPurItem.qty, firstPurItem.unit, lang),
            firstPurItem.color ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${firstPurItem.color}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : cleanInv.supplierName,
    });
    setActionNotice(
      lang === 'bn'
        ? `স্টক ক্রয় সম্পন্ন হয়েছে (${cleanInv.invoiceNo}) — স্টক আপডেট করা হয়েছে।`
        : `Stock purchase completed (${cleanInv.invoiceNo}) — inventory updated.`
    );
    setAutoPrintStockInvoice(false);
    setActiveStockInvoice(cleanInv);

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const m = supabaseConfig.tableMapping;
      const stockInvTbl = m.stockInvoices || 'stock_invoices';
      const tasks: Promise<any>[] = [
        smartUpsertRow(
          client,
          stockInvTbl,
          toStockInvoiceRow(cleanInv, session?.userId, session?.businessId)
        ).then(({ error }) => {
          if (error) setSyncNotice(`Stock Invoice sync: ${error.message}`);
        }),
        ...newProducts.map((np) =>
          smartUpsertRow(
            client,
            m.products,
            toProductRow(np, session?.userId, session?.businessId, m.products)
          )
        ),
        ...updatedProducts.map((up) =>
          fastUpdateStockQty(client, m.products, up.id, up.stockQty, session?.userId).then((res) => {
            if (res.error) {
              return smartUpsertRow(
                client,
                m.products,
                toProductRow(up, session?.userId, session?.businessId, m.products)
              );
            }
            return res;
          })
        ),
      ];
      const results = await Promise.all(tasks);
      lastLocalWriteRef.current = Date.now();
      const firstProdErr = results.find((r) => r?.error)?.error?.message;
      if (firstProdErr) {
        setSyncNotice(`Products sync: ${firstProdErr}`);
      }
      void broadcastInvoiceEvent(
        client,
        'stock_invoice_created',
        { invoice: cleanInv },
        session?.userId,
        session?.businessId
      );
    }
  };

  const handleDeleteStockInvoice = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    setStockInvoices((prev) => prev.filter((inv) => inv.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const tbl = supabaseConfig.tableMapping.stockInvoices || 'stock_invoices';
      let q = client.from(tbl).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      const { error } = await q;
      if (error) setSyncNotice(`Delete stock invoice: ${error.message}`);
    }
  };

  const handleSaveCustomer = async (customer: Customer) => {
    lastLocalWriteRef.current = Date.now();
    setCustomers((prev) => [customer, ...prev]);
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.customers,
        toCustomerRow(customer, session?.userId, session?.businessId)
      );
    }
  };

  const handleAddDue = async (data: NewDueInput) => {
    lastLocalWriteRef.current = Date.now();
    const cleanName = data.customerName.trim();
    const cleanPhone = data.customerPhone.trim();
    const hasRealPhone = Boolean(cleanPhone && cleanPhone !== '-');
    const dueAmt = roundMoney(Math.max(0, data.amount));
    if (!cleanName || dueAmt <= 0) return;

    const existing = customers.find(
      (c) =>
        (hasRealPhone && c.phone && c.phone.trim() === cleanPhone) ||
        c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    let savedCustomer: Customer;
    if (existing) {
      savedCustomer = {
        ...existing,
        phone: existing.phone && existing.phone !== '-' ? existing.phone : cleanPhone || '-',
        address: existing.address || data.customerAddress.trim() || data.note.trim(),
        totalDue: roundMoney((existing.totalDue || 0) + dueAmt),
      };
      setCustomers((prev) =>
        prev.map((c) => (c.id === existing.id ? savedCustomer : c))
      );
    } else {
      savedCustomer = {
        id: generateUuid(),
        name: cleanName,
        phone: cleanPhone || '-',
        address: data.customerAddress.trim() || data.note.trim(),
        totalPurchases: 0,
        totalDue: dueAmt,
        createdAt: new Date(`${data.date || getTodayISO()}T12:00:00`).toISOString(),
      };
      setCustomers((prev) => [savedCustomer, ...prev]);
    }

    setActionNotice(
      lang === 'bn'
        ? `${cleanName}-এর ${formatMoney(dueAmt, lang)} নতুন বাকি যোগ হয়েছে এবং বাকি লিস্টে সমন্বয় হয়েছে।`
        : `Added ${formatMoney(dueAmt, lang)} due for ${cleanName} to the customer due list.`
    );

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.customers,
        toCustomerRow(savedCustomer, session?.userId, session?.businessId)
      );
    }
  };

  const handleAddSalesman = async (sm: Salesman) => {
    setSalesmen((prev) => [sm, ...prev]);
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.salesmen,
        toSalesmanRow(sm, session?.userId, session?.businessId)
      );
    }
  };

  const handleToggleSalesman = async (id: string) => {
    let target: Salesman | null = null;
    setSalesmen((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        target = { ...s, active: !s.active };
        return target;
      })
    );
    const client = getSupabaseClient(supabaseConfig);
    if (client && target) {
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.salesmen,
        toSalesmanRow(target, session?.userId, session?.businessId)
      );
    }
  };

  const handleDeleteSalesman = async (id: string) => {
    setSalesmen((prev) => prev.filter((s) => s.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      let q = client.from(supabaseConfig.tableMapping.salesmen).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      await q;
    }
  };

  const handleSaveShopSettings = async (settings: ShopSettings) => {
    setShopSettings(settings);
    try {
      if (session?.userId) {
        if (settings.logoUrl) {
          localStorage.setItem(`hn_shop_logo_${session.userId}`, settings.logoUrl);
        } else {
          localStorage.removeItem(`hn_shop_logo_${session.userId}`);
        }
      }
    } catch {
      // ignore storage errors
    }
    if (!supabaseConfig.enabled) {
      localStorage.setItem(STORAGE_KEYS.shop, JSON.stringify(settings));
    }
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      if (!isUuid(session?.userId)) {
        setSyncNotice(
          lang === 'bn'
            ? 'দোকানের তথ্য সেভ করতে আপনার অ্যাকাউন্টে লগইন করুন।'
            : 'Sign in with your account to save shop settings.'
        );
        return;
      }
      await smartUpsertRow(client, supabaseConfig.tableMapping.shopSettings, {
        id: session!.userId!,
        shop_name: settings.shopName,
        phone: settings.phone,
        address: settings.address,
        brand_app_name: settings.brandAppName || '',
        logo_text: settings.logoText,
        logo_url: settings.logoUrl || '',
        currency_symbol: settings.currencySymbol,
        low_stock_default: settings.lowStockDefault,
        user_id: session!.userId!,
        business_id: isUuid(session?.businessId) ? session!.businessId! : undefined,
      });
    }
  };

  if (qrApproveToken) {
    return (
      <QrApproveView
        lang={lang}
        qrToken={qrApproveToken}
        supabaseConfig={supabaseConfig}
        existingSession={session}
        shopSettings={shopSettings}
        onApprovedLocally={(nextSess, shopPartial) => {
          setSession(nextSess);
          if (shopPartial) {
            setShopSettings((prev) => ({ ...prev, ...shopPartial }));
          }
        }}
        onDoneGoHome={() => {
          setQrApproveToken(null);
          if (typeof window !== 'undefined' && window.location.hash) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        }}
      />
    );
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FAF7F7] flex flex-col items-center justify-center gap-3 text-[#8C0D18]">
        <Loader2 className="w-8 h-8 animate-spin" />
        <p className="text-sm font-bold">
          {lang === 'bn' ? 'অ্যাকাউন্ট যাচাই হচ্ছে...' : 'Verifying your session...'}
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthView
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
        supabaseConfig={supabaseConfig}
        onLogin={handleLogin}
        onQrAuthenticated={handleQrAuthenticated}
        onDemoAccess={() => {
          if (!supabaseConfig.enabled) {
            setSession({ role: 'owner', displayName: 'Owner' });
          }
        }}
      />
    );
  }

  return (
    <>
      {/* Seamless Column-First App Shell: Full-width TopBar above Sidebar + Main Content */}
      <div className="no-print h-screen w-full overflow-hidden flex flex-col bg-[#FAF7F7] text-[#1F1214]">
        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          lang={lang}
          onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          isSupabaseConnected={supabaseConfig.enabled}
          isSyncing={isSyncing}
          onSyncNow={() => syncFromSupabase()}
          shopSettings={effectiveShopSettings}
        />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            lang={lang}
            shopSettings={effectiveShopSettings}
            isSupabaseConnected={supabaseConfig.enabled}
            onOpenAddProduct={() => {
              setEditingProduct(null);
              setAddProductOpen(true);
            }}
            session={session}
            onSwitchRoleClick={() => setRoleModalOpen(true)}
            onLogout={handleLogout}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />

          <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
            {/* Floating Top Sale Invoice Pop-up Notification */}
            {saleToast && (
              <div className="no-print fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-2xl bg-emerald-700 text-white px-4 py-3 rounded-2xl shadow-2xl border border-emerald-500/50 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
                  <div className="min-w-0 text-xs sm:text-sm">
                    {(() => {
                      const summary = getInvoiceProductSummary(saleToast.invoice, lang);
                      return (
                        <div className="font-extrabold truncate">
                          {summary.title}
                          {summary.extraCount > 0
                            ? ` +${formatCount(summary.extraCount, lang)}`
                            : ''}
                          <span className="ml-2 text-xs font-normal text-emerald-100 font-mono-num">
                            ({saleToast.invoice.invoiceNo})
                          </span>
                          {' · '}
                          {formatMoney(saleToast.invoice.grandTotal, lang)}
                        </div>
                      );
                    })()}
                    {saleToast.remainingSummary && (
                      <div className="text-[11px] text-emerald-100 truncate tabular-nums">
                        {saleToast.remainingSummary}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPrintInvoice(false);
                      setActiveInvoice(saleToast.invoice);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-extrabold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View Invoice'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      printSaleInvoice(saleToast.invoice, effectiveShopSettings, lang, false);
                      setAutoPrintInvoice(false);
                      setActiveInvoice(saleToast.invoice);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-300 text-[#1F1214] hover:bg-amber-200 text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaleToast(null)}
                    className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
                    aria-label="Dismiss notification"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Floating Top Stock Invoice Pop-up Notification */}
            {stockToast && (
              <div
                className={`no-print fixed ${
                  saleToast ? 'top-20' : 'top-3'
                } left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-2xl bg-[#8C0D18] text-white px-4 py-3 rounded-2xl shadow-2xl border border-white/20 flex flex-wrap items-center justify-between gap-3`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <Package className="w-5 h-5 text-amber-300 shrink-0" />
                  <div className="min-w-0 text-xs sm:text-sm">
                    <div className="font-extrabold truncate">
                      {lang === 'bn' ? 'স্টক ইনভয়েস তৈরি হয়েছে' : 'Stock Invoice Created'}
                      <span className="ml-2 text-xs font-normal text-white/80 font-mono-num">
                        ({stockToast.invoice.invoiceNo})
                      </span>
                      {' · '}
                      {formatMoney(stockToast.invoice.totalAmount, lang)}
                    </div>
                    {stockToast.summaryText && (
                      <div className="text-[11px] text-white/85 truncate tabular-nums">
                        {stockToast.summaryText}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAutoPrintStockInvoice(false);
                      setActiveStockInvoice(stockToast.invoice);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-extrabold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View Invoice'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      printStockInvoice(stockToast.invoice, effectiveShopSettings, lang, true);
                      setAutoPrintStockInvoice(false);
                      setActiveStockInvoice(stockToast.invoice);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-300 text-[#1F1214] hover:bg-amber-200 text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockToast(null)}
                    className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
                    aria-label="Dismiss stock notification"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {actionNotice && (
              <div className="no-print bg-[#FDF0F1] border-b border-[#EED3D5] px-4 sm:px-6 py-2 text-xs text-[#8C0D18] font-bold flex items-center justify-between gap-3 shrink-0">
                <span>{actionNotice}</span>
                <div className="flex items-center gap-3 shrink-0">
                  {posCart.length > 0 && activeTab !== 'pos' && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('pos')}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#8C0D18] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <span>{lang === 'bn' ? 'কার্ট ও বিক্রি' : 'Checkout'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActionNotice(null)}
                    className="underline cursor-pointer"
                  >
                    {lang === 'bn' ? 'বন্ধ' : 'Close'}
                  </button>
                </div>
              </div>
            )}

            {syncNotice && (
              <div className="no-print bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 flex items-center justify-between gap-4 shrink-0">
                <span>{syncNotice}</span>
                <button
                  type="button"
                  onClick={() => setSyncNotice(null)}
                  className="font-bold underline cursor-pointer shrink-0"
                >
                  {lang === 'bn' ? 'বন্ধ করুন' : 'Dismiss'}
                </button>
              </div>
            )}

            <main
              className={`no-print flex-1 overflow-y-auto ${
                activeTab === 'dashboard' ? 'p-4 sm:p-5' : 'p-4 sm:p-6 lg:p-7'
              }`}
            >
              {activeTab === 'dashboard' && (
                <DashboardView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  products={products}
                  invoices={invoices}
                  stockInvoices={stockInvoices}
                  customers={customers}
                  expenses={expenses}
                  session={session}
                  onNavigate={setActiveTab}
                  onOpenAddProduct={() => {
                    setEditingProduct(null);
                    setAddProductOpen(true);
                  }}
                  onOpenAddExpense={() => {
                    setOpenExpenseAddOnMount(true);
                    setActiveTab('monthly-expenses');
                  }}
                  onOpenInvoice={(inv) => {
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onOpenManualSale={() => setManualSaleOpen(true)}
                  onOpenAddDue={() => setAddDueOpen(true)}
                  onOpenProfitLoss={(mode) => {
                    setProfitViewMode(mode);
                    setActiveTab('monthly-profit');
                  }}
                  isLoadingData={isLoadingData}
                />
              )}

              {activeTab === 'pos' && (
                <PosSellView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  products={products}
                  invoices={invoices}
                  customers={customers}
                  cart={posCart}
                  onChangeCart={setPosCart}
                  session={session}
                  onCreateSale={handleCreateSale}
                  onOpenReports={() => setActiveTab('reports')}
                  onOpenInvoice={(inv) => {
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'stock' && (
                <StockView
                  lang={lang}
                  products={products}
                  cart={posCart}
                  session={session}
                  onOpenAddProduct={() => {
                    setEditingProduct(null);
                    setAddProductOpen(true);
                  }}
                  onOpenStockPurchase={() => setStockPurchaseOpen(true)}
                  onEditProduct={(p) => {
                    setEditingProduct(p);
                    setAddProductOpen(true);
                  }}
                  onDeleteProduct={handleDeleteProduct}
                  onAdjustStock={handleAdjustStock}
                  onAddToCart={handleAddProductToCart}
                  onGoToPos={() => setActiveTab('pos')}
                />
              )}

              {activeTab === 'reports' && (
                <SalesReportView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  invoices={invoices}
                  session={session}
                  onBack={() => setActiveTab('dashboard')}
                  onNewSale={() => setActiveTab('pos')}
                  onOpenInvoice={(inv) => {
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'daily-report' && (
                <DailyReportView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  products={products}
                  invoices={invoices}
                  stockInvoices={stockInvoices}
                  expenses={expenses}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onOpenStockInvoice={(inv, printNow) => {
                    if (printNow) {
                      printStockInvoice(inv, effectiveShopSettings, lang, true);
                    }
                    setAutoPrintStockInvoice(false);
                    setActiveStockInvoice(inv);
                  }}
                  onOpenAddExpense={() => {
                    setOpenExpenseAddOnMount(true);
                    setActiveTab('monthly-expenses');
                  }}
                />
              )}

              {activeTab === 'monthly-sales' && (
                <MonthlySalesView
                  lang={lang}
                  invoices={invoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'monthly-profit' && session.role === 'owner' && (
                <MonthlyProfitView
                  lang={lang}
                  invoices={invoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  initialMode={profitViewMode}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'monthly-expenses' && (
                <MonthlyExpensesView
                  lang={lang}
                  expenses={expenses}
                  onBack={() => setActiveTab('dashboard')}
                  onSaveExpense={handleSaveExpense}
                  onDeleteExpense={handleDeleteExpense}
                  isOwner={session.role === 'owner'}
                  initialOpenAdd={openExpenseAddOnMount}
                  onConsumeInitialOpenAdd={() => setOpenExpenseAddOnMount(false)}
                />
              )}

              {activeTab === 'stock-invoices' && (
                <StockInvoicesView
                  lang={lang}
                  stockInvoices={stockInvoices}
                  salesInvoices={invoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onNavigate={setActiveTab}
                  onOpenStockPurchase={() => setStockPurchaseOpen(true)}
                  onOpenStockInvoice={(inv, printNow) => {
                    if (printNow) {
                      printStockInvoice(inv, effectiveShopSettings, lang, true);
                    }
                    setAutoPrintStockInvoice(false);
                    setActiveStockInvoice(inv);
                  }}
                  onDeleteStockInvoice={handleDeleteStockInvoice}
                />
              )}

              {(activeTab === 'sales-invoices' || activeTab === 'invoices') && (
                <InvoicesListView
                  lang={lang}
                  invoices={invoices}
                  stockInvoices={stockInvoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onNavigate={setActiveTab}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onDeleteInvoice={handleDeleteInvoice}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersView
                  lang={lang}
                  customers={customers}
                  invoices={invoices}
                  onSaveCustomer={handleSaveCustomer}
                  onOpenInvoice={(inv, autoPrint = false) => {
                    if (autoPrint) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'salesmen' && session.role === 'owner' && (
                <SalesmenView
                  lang={lang}
                  salesmen={salesmen}
                  onAddSalesman={handleAddSalesman}
                  onToggleActive={handleToggleSalesman}
                  onDeleteSalesman={handleDeleteSalesman}
                  onLoginAsSalesman={(sm) => {
                    setSession({ role: 'salesman', salesmanId: sm.id, displayName: sm.name });
                    setActiveTab('dashboard');
                  }}
                />
              )}

              {activeTab === 'settings' && session.role === 'owner' && (
                <SettingsView
                  lang={lang}
                  onSetLang={setLang}
                  shopSettings={effectiveShopSettings}
                  onSaveShopSettings={handleSaveShopSettings}
                  supabaseConfig={supabaseConfig}
                  themeId={themeId}
                  onSelectTheme={setThemeId}
                />
              )}
            </main>
          </div>
        </div>
      </div>

      {/* Global Modals rendered outside no-print shell so window.print() captures Invoice cleanly */}
      <AddProductModal
        isOpen={addProductOpen}
        onClose={() => {
          setAddProductOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
        lang={lang}
        editProduct={editingProduct}
        defaultLowStock={shopSettings.lowStockDefault}
      />

      <StockPurchaseModal
        isOpen={stockPurchaseOpen}
        onClose={() => setStockPurchaseOpen(false)}
        lang={lang}
        products={products}
        defaultLowStock={shopSettings.lowStockDefault}
        onCompletePurchase={handleCompleteStockPurchase}
      />

      <InvoiceModal
        invoice={activeInvoice}
        onClose={() => {
          setActiveInvoice(null);
          setAutoPrintInvoice(false);
        }}
        shopSettings={effectiveShopSettings}
        lang={lang}
        isOwner={session?.role === 'owner'}
        autoPrint={autoPrintInvoice}
        onAutoPrintHandled={() => setAutoPrintInvoice(false)}
      />

      <StockInvoiceModal
        invoice={activeStockInvoice}
        onClose={() => {
          setActiveStockInvoice(null);
          setAutoPrintStockInvoice(false);
        }}
        shopSettings={effectiveShopSettings}
        lang={lang}
        autoPrint={autoPrintStockInvoice}
        onAutoPrintHandled={() => setAutoPrintStockInvoice(false)}
      />

      <PrintFallbackModal lang={lang} />

      <ManualSaleModal
        isOpen={manualSaleOpen}
        onClose={() => setManualSaleOpen(false)}
        lang={lang}
        defaultDate={selectedDate}
        isOwner={session.role === 'owner'}
        customers={customers}
        salesmanId={session.salesmanId}
        salesmanName={session.displayName}
        onCreateSale={handleCreateSale}
      />

      <AddDueModal
        isOpen={addDueOpen}
        onClose={() => setAddDueOpen(false)}
        lang={lang}
        defaultDate={selectedDate}
        customers={customers}
        onSaveDue={handleAddDue}
      />



      <RoleSwitchModal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        session={session}
        salesmen={salesmen}
        onSwitchSession={(s) => {
          setSession(s);
          if (s.role === 'salesman' && (activeTab === 'salesmen' || activeTab === 'settings')) {
            setActiveTab('dashboard');
          }
        }}
        lang={lang}
      />
    </>
  );
}
