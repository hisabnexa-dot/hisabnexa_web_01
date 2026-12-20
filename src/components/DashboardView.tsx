import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Package,
  Calculator,
  ShoppingBag,
  Plus,
  ChevronDown,
  FileText,
  AlertTriangle,
  Wallet,
  TrendingUp,
  TrendingDown,
  Layers,
  CreditCard,
  Receipt,
  CalendarCheck2,
  ShoppingCart,
  PenSquare,
} from 'lucide-react';
import {
  ActiveSession,
  Customer,
  Expense,
  Language,
  NavTab,
  Product,
  SaleInvoice,
  StockInvoice,
} from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  getInvoiceProductSummary,
  getTodayISO,
  roundMoney,
  roundStockQty,
  shiftISODate,
  TEXT,
} from '../data/translations';
import { CalendarDatePicker } from './CalendarDatePicker';

interface DashboardViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  products: Product[];
  invoices: SaleInvoice[];
  stockInvoices?: StockInvoice[];
  customers: Customer[];
  expenses: Expense[];
  session: ActiveSession;
  onNavigate: (tab: NavTab) => void;
  onOpenAddProduct: () => void;
  onOpenAddExpense: () => void;
  onOpenInvoice: (invoice: SaleInvoice) => void;
  onOpenManualSale?: () => void;
  onOpenAddDue?: () => void;
  onOpenProfitLoss?: (mode: 'profit' | 'loss') => void;
  isLoadingData?: boolean;
}

type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'all';

interface DashboardCardItem {
  key: string;
  title: string;
  value: string;
  subText: string;
  icon: React.ReactNode;
  iconWrapClass: string;
  valueClass?: string;
  valueSizeClass?: string;
  onClick: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  products,
  invoices,
  stockInvoices = [],
  customers,
  expenses,
  session,
  onNavigate,
  onOpenAddProduct,
  onOpenAddExpense,
  onOpenInvoice,
  onOpenManualSale,
  onOpenAddDue,
  onOpenProfitLoss,
  isLoadingData = false,
}) => {
  const t = TEXT[lang];
  const [period, setPeriod] = useState<PeriodMode>('daily');
  const isOwner = session.role === 'owner';

  const stats = useMemo(() => {
    const todayISO = getTodayISO();
    const currentMonth = todayISO.slice(0, 7);
    const currentYear = todayISO.slice(0, 4);

    const isInPeriod = (dateStr: string) => {
      if (period === 'daily') return dateStr === selectedDate;
      if (period === 'monthly') return dateStr.startsWith(selectedDate.slice(0, 7));
      if (period === 'weekly') {
        const minDate = shiftISODate(selectedDate, -6);
        return dateStr >= minDate && dateStr <= selectedDate;
      }
      return true;
    };

    const isInMonth = (dateStr: string) => Boolean(dateStr && dateStr.startsWith(currentMonth));
    const isInYear = (dateStr: string) => Boolean(dateStr && dateStr.startsWith(currentYear));

    // Helper: compute TRUE purchase amount combining stock invoices, uncovered direct product entries,
    // and non-duplicate stock_purchase expenses without double-counting.
    const calcPurchases = (matchDate: (d: string) => boolean) => {
      const siRows = stockInvoices.filter((si) => matchDate(si.purchaseDate));
      const siAmount = siRows.reduce((sum, si) => sum + (si.totalAmount || 0), 0);

      const coveredProdIds = new Set<string>();
      const coveredProdNames = new Set<string>();
      const siDateAmounts = new Set<string>();
      siRows.forEach((si) => {
        siDateAmounts.add(`${si.purchaseDate}:${Math.round(si.totalAmount || 0)}`);
        si.items.forEach((it) => {
          if (it.productId) coveredProdIds.add(String(it.productId).trim().toLowerCase());
          if (it.productName) coveredProdNames.add(it.productName.trim().toLowerCase());
        });
      });

      // Uncovered products entered in this period without a matching stock invoice
      const uncoveredProds = products.filter((p) => {
        if (!matchDate(p.entryDate)) return false;
        const pid = p.id ? String(p.id).trim().toLowerCase() : '';
        const pname = (p.name || '').trim().toLowerCase();
        if (pid && coveredProdIds.has(pid)) return false;
        if (pname && coveredProdNames.has(pname)) return false;
        return true;
      });

      let uncoveredProdCost = 0;
      if (uncoveredProds.length > 0) {
        const uncoveredById = new Map<string, Product>();
        const uncoveredByName = new Map<string, Product>();
        uncoveredProds.forEach((p) => {
          uncoveredProdCost += (p.purchasePrice || 0) * Math.max(0, p.stockQty || 0);
          if (p.id) uncoveredById.set(String(p.id).trim().toLowerCase(), p);
          if (p.name) uncoveredByName.set(p.name.trim().toLowerCase(), p);
        });
        // Add back units sold on or after entryDate for those uncovered products
        invoices.forEach((inv) => {
          inv.items.forEach((it) => {
            const matched =
              (it.productId ? uncoveredById.get(String(it.productId).trim().toLowerCase()) : undefined) ||
              (it.name ? uncoveredByName.get(it.name.trim().toLowerCase()) : undefined);
            if (!matched) return;
            if (inv.saleDate < matched.entryDate) return;
            const unitCost = it.purchasePrice > 0 ? it.purchasePrice : matched.purchasePrice || 0;
            uncoveredProdCost += unitCost * Math.max(0, it.qty || 0);
          });
        });
      }

      // Non-duplicate manual stock_purchase expenses
      const uncoveredExpAmount = expenses
        .filter((e) => {
          if (!matchDate(e.expenseDate) || e.category !== 'stock_purchase') return false;
          const sig = `${e.expenseDate}:${Math.round(e.amount || 0)}`;
          return !siDateAmounts.has(sig);
        })
        .reduce((sum, e) => sum + (e.amount || 0), 0);

      return roundMoney(siAmount + uncoveredProdCost + uncoveredExpAmount);
    };

    // Helper: compute TRUE live stock directly from products table (matching mobile app stock)
    const calcLiveStock = (matchDate: (d: string) => boolean) => {
      const activeProds = products.filter(
        (p) => matchDate(p.entryDate) && (p.stockQty || 0) > 0
      );
      const qty = roundStockQty(activeProds.reduce((sum, p) => sum + Math.max(0, p.stockQty || 0), 0));
      const costValue = roundMoney(
        activeProds.reduce((sum, p) => sum + (p.purchasePrice || 0) * Math.max(0, p.stockQty || 0), 0)
      );
      const sellValue = roundMoney(
        activeProds.reduce((sum, p) => sum + (p.sellingPrice || 0) * Math.max(0, p.stockQty || 0), 0)
      );
      return {
        itemCount: activeProds.length,
        qty,
        costValue,
        sellValue,
      };
    };

    // --- Red Hero Card (respects selectedDate & period selector) ---
    const periodInvoices = invoices.filter((inv) => isInPeriod(inv.saleDate));
    const dailyInvoices = invoices.filter((inv) => inv.saleDate === selectedDate);
    const periodSales = periodInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
    const periodCash = periodInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0);
    const periodDue = periodInvoices.reduce((sum, inv) => sum + Math.max(0, inv.dueAmount || 0), 0);
    const periodProfit = periodInvoices.reduce(
      (sum, inv) => sum + (inv.profit > 0 ? inv.profit : 0),
      0
    );
    const periodLoss = periodInvoices.reduce(
      (sum, inv) => sum + (inv.profit < 0 ? Math.abs(inv.profit) : 0),
      0
    );
    const periodPurchases = calcPurchases(isInPeriod);

    // --- Fixed Current Month & Current Year Stats (NOT affected by selectedDate) ---
    const thisMonthInvoices = invoices.filter((inv) => isInMonth(inv.saleDate));
    const thisYearInvoices = invoices.filter((inv) => isInYear(inv.saleDate));

    const thisMonthSales = thisMonthInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
    const thisYearSales = thisYearInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0);

    const thisMonthProfit = thisMonthInvoices.reduce(
      (sum, inv) => sum + (inv.profit > 0 ? inv.profit : 0),
      0
    );
    const thisYearProfit = thisYearInvoices.reduce(
      (sum, inv) => sum + (inv.profit > 0 ? inv.profit : 0),
      0
    );

    const thisMonthLoss = thisMonthInvoices.reduce(
      (sum, inv) => sum + (inv.profit < 0 ? Math.abs(inv.profit) : 0),
      0
    );
    const thisYearLoss = thisYearInvoices.reduce(
      (sum, inv) => sum + (inv.profit < 0 ? Math.abs(inv.profit) : 0),
      0
    );

    const thisMonthPurchases = calcPurchases(isInMonth);
    const thisYearPurchases = calcPurchases(isInYear);

    const monthStockStats = calcLiveStock(isInMonth);
    const yearStockStats = calcLiveStock(isInYear);

    // Expenses: todayExpenses follows selectedDate; thisMonthExpenses stays on currentMonth
    const todayExpenseRows = expenses.filter((e) => e.expenseDate === selectedDate);
    const todayExpenses = todayExpenseRows.reduce((sum, e) => sum + (e.amount || 0), 0);
    const thisMonthExpenses = expenses
      .filter((e) => isInMonth(e.expenseDate))
      .reduce((sum, e) => sum + (e.amount || 0), 0);

    // Dues
    const dailyDue = dailyInvoices.reduce((sum, inv) => sum + Math.max(0, inv.dueAmount || 0), 0);
    const monthDue = thisMonthInvoices.reduce(
      (sum, inv) => sum + Math.max(0, inv.dueAmount || 0),
      0
    );

    // Live Total Stock (for inner hero sub-card) — active in-stock products only
    const activeAllProducts = products.filter((p) => (p.stockQty || 0) > 0);
    const totalStockQty = roundStockQty(
      activeAllProducts.reduce((sum, p) => sum + Math.max(0, p.stockQty || 0), 0)
    );
    const totalStockCost = roundMoney(
      activeAllProducts.reduce((sum, p) => sum + (p.purchasePrice || 0) * Math.max(0, p.stockQty || 0), 0)
    );
    const totalStockSell = roundMoney(
      activeAllProducts.reduce((sum, p) => sum + (p.sellingPrice || 0) * Math.max(0, p.stockQty || 0), 0)
    );

    // Due Customers List (deduplicated across customers table & due sales invoices)
    interface DueCustomerEntry {
      key: string;
      name: string;
      phone: string;
      dueAmount: number;
      invoiceCount: number;
      latestDate: string;
      dueInvoices: SaleInvoice[];
    }
    const dueMap = new Map<string, DueCustomerEntry>();
    const isWalkIn = (name: string) => {
      const n = name.trim().toLowerCase();
      return !n || n === 'walk-in customer' || n === 'walk-in' || n === 'খুচরা কাস্টমার' || n === 'customer';
    };
    const customerKeyById = new Map<string, string>();
    const customerKeyByPhone = new Map<string, string>();

    customers.forEach((c) => {
      const phoneKey = (c.phone || '').trim().toLowerCase();
      const idKey = (c.id || '').trim().toLowerCase();
      const key = phoneKey || idKey || (c.name || '').trim().toLowerCase();
      if (!key) return;
      if (idKey) customerKeyById.set(idKey, key);
      if (phoneKey) customerKeyByPhone.set(phoneKey, key);
      if ((c.totalDue || 0) > 0) {
        dueMap.set(key, {
          key,
          name: c.name || (lang === 'bn' ? 'কাস্টমার' : 'Customer'),
          phone: c.phone || '',
          dueAmount: c.totalDue || 0,
          invoiceCount: 0,
          latestDate: c.createdAt ? c.createdAt.slice(0, 10) : '',
          dueInvoices: [],
        });
      }
    });

    const invDueByKey = new Map<
      string,
      { total: number; invoices: SaleInvoice[]; name: string; phone: string }
    >();
    invoices.forEach((inv) => {
      if ((inv.dueAmount || 0) <= 0) return;
      const cid = inv.customerId ? String(inv.customerId).trim().toLowerCase() : '';
      const phoneKey = (inv.customerPhone || '').trim().toLowerCase();
      const nameStr = (inv.customerName || '').trim();
      const mappedKey =
        (cid && customerKeyById.get(cid)) ||
        (phoneKey && customerKeyByPhone.get(phoneKey)) ||
        phoneKey ||
        cid ||
        (isWalkIn(nameStr) ? `walkin:${inv.id}` : nameStr.toLowerCase());
      const prev = invDueByKey.get(mappedKey) || {
        total: 0,
        invoices: [],
        name: nameStr || (lang === 'bn' ? 'খুচরা কাস্টমার' : 'Walk-in Customer'),
        phone: inv.customerPhone || '',
      };
      prev.total += inv.dueAmount;
      prev.invoices.push(inv);
      if (!prev.phone && inv.customerPhone) prev.phone = inv.customerPhone;
      invDueByKey.set(mappedKey, prev);
    });

    invDueByKey.forEach((invData, key) => {
      const existing = dueMap.get(key);
      const latestDate = invData.invoices.reduce(
        (max, inv) => (inv.saleDate > max ? inv.saleDate : max),
        existing?.latestDate || ''
      );
      if (existing) {
        existing.dueAmount = Math.max(existing.dueAmount, invData.total);
        existing.invoiceCount = invData.invoices.length;
        existing.dueInvoices = invData.invoices;
        existing.latestDate = latestDate;
        if (!existing.phone && invData.phone) existing.phone = invData.phone;
      } else {
        dueMap.set(key, {
          key,
          name: invData.name,
          phone: invData.phone,
          dueAmount: invData.total,
          invoiceCount: invData.invoices.length,
          latestDate,
          dueInvoices: invData.invoices,
        });
      }
    });

    const dueCustomers = Array.from(dueMap.values()).sort((a, b) => b.dueAmount - a.dueAmount);
    const totalCustomerDue = dueCustomers.reduce((s, c) => s + c.dueAmount, 0);
    const totalDueInvoicesCount = invoices.filter((inv) => (inv.dueAmount || 0) > 0).length;

    return {
      periodSales,
      periodCash,
      periodDue,
      periodPurchases,
      periodProfit,
      periodLoss,
      thisMonthSales,
      thisYearSales,
      thisMonthPurchases,
      thisYearPurchases,
      thisMonthStockValue: isOwner ? monthStockStats.costValue : monthStockStats.sellValue,
      thisYearStockValue: isOwner ? yearStockStats.costValue : yearStockStats.sellValue,
      thisMonthStockItems: monthStockStats.itemCount,
      thisMonthStockQty: monthStockStats.qty,
      thisYearStockQty: yearStockStats.qty,
      todayExpenses,
      thisMonthExpenses,
      todaySales: dailyInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0),
      dailyDue,
      monthDue,
      thisMonthProfit,
      thisYearProfit,
      thisMonthLoss,
      thisYearLoss,
      totalStockQty,
      totalProductCount: activeAllProducts.length,
      totalStockCost,
      totalStockSell,
      dueCustomers,
      totalCustomerDue,
      totalDueInvoicesCount,
      dailyInvoices,
    };
  }, [invoices, products, stockInvoices, customers, expenses, period, selectedDate, isOwner, lang]);

  const periodLabels: Record<PeriodMode, string> = {
    daily: t.daily,
    weekly: t.weekly,
    monthly: t.monthly,
    all: t.allTime,
  };

  const lowStockItems = useMemo(
    () => products.filter((p) => p.stockQty <= p.lowStockThreshold).slice(0, 6),
    [products]
  );

  const v = (text: string) => (isLoadingData ? '...' : text);

  const orderedCards = useMemo<DashboardCardItem[]>(() => {
    const yearLabel = lang === 'bn' ? 'বছর' : 'Year';
    const monthLabel = lang === 'bn' ? 'মাস' : 'Month';

    const list: DashboardCardItem[] = [
      // 1. এই মাসের মোট বিক্রি
      {
        key: 'month-sales',
        title: lang === 'bn' ? 'এই মাসের মোট বিক্রি' : "This Month's Sales",
        value: v(formatMoney(stats.thisMonthSales, lang)),
        subText: v(`${yearLabel}: ${formatMoney(stats.thisYearSales, lang)}`),
        icon: <Calculator className="w-4.5 h-4.5" />,
        iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
        onClick: () => onNavigate('monthly-sales'),
      },
      // 2. এই মাসের মোট ক্রয় (owner only)
      ...(isOwner
        ? [
            {
              key: 'month-purchases',
              title: lang === 'bn' ? 'এই মাসের মোট ক্রয়' : "This Month's Purchases",
              value: v(formatMoney(stats.thisMonthPurchases, lang)),
              subText: v(`${yearLabel}: ${formatMoney(stats.thisYearPurchases, lang)}`),
              icon: <ShoppingBag className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-amber-50 text-amber-700',
              onClick: () => onNavigate('stock-invoices'),
            } as DashboardCardItem,
          ]
        : []),
      // 3. এই মাসের মোট স্টক মূল্য
      {
        key: 'month-stock-value',
        title: lang === 'bn' ? 'এই মাসের মোট স্টক মূল্য' : "This Month's Stock Value",
        value: v(formatMoney(stats.thisMonthStockValue, lang)),
        subText: v(`${yearLabel}: ${formatMoney(stats.thisYearStockValue, lang)}`),
        icon: <Wallet className="w-4.5 h-4.5" />,
        iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
        onClick: () => onNavigate('stock'),
      },
      // 4. এই মাসের মোট স্টক (কম্প্যাক্ট ফন্টে আইটেম ও পিস, নিচে শুধু বছরের পিস)
      {
        key: 'month-stock-items',
        title: lang === 'bn' ? 'এই মাসের মোট স্টক' : "This Month's Stock",
        value: v(
          `${formatCount(stats.thisMonthStockItems, lang)} ${lang === 'bn' ? 'আইটেম' : 'items'} • ${formatCount(
            stats.thisMonthStockQty,
            lang
          )} ${t.pcs}`
        ),
        subText: v(`${yearLabel}: ${formatCount(stats.thisYearStockQty, lang)} ${t.pcs}`),
        icon: <Layers className="w-4.5 h-4.5" />,
        iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
        valueSizeClass: 'text-sm sm:text-[15px] whitespace-nowrap',
        onClick: () => onNavigate('stock'),
      },
      // 5. দৈনিক খরচ (ONLY white card driven by selectedDate; exact same size!)
      {
        key: 'daily-expenses',
        title: lang === 'bn' ? 'দৈনিক খরচ' : 'Daily Expenses',
        value: v(formatMoney(stats.todayExpenses, lang)),
        subText: v(`${monthLabel}: ${formatMoney(stats.thisMonthExpenses, lang)}`),
        icon: <CreditCard className="w-4.5 h-4.5" />,
        iconWrapClass: 'bg-orange-50 text-orange-700',
        onClick: () => onNavigate('monthly-expenses'),
      },
      // 6-7: This Month Profit & Loss (owner only)
      ...(isOwner
        ? [
            {
              key: 'month-profit',
              title: lang === 'bn' ? 'এই মাসের লাভ' : "This Month's Profit",
              value: v(formatMoney(stats.thisMonthProfit, lang)),
              subText: v(`${yearLabel}: ${formatMoney(stats.thisYearProfit, lang)}`),
              icon: <TrendingUp className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-emerald-50 text-emerald-700',
              valueClass: 'text-emerald-700',
              onClick: () =>
                onOpenProfitLoss ? onOpenProfitLoss('profit') : onNavigate('monthly-profit'),
            } as DashboardCardItem,
            {
              key: 'month-loss',
              title: lang === 'bn' ? 'এই মাসের লস' : "This Month's Loss",
              value: v(formatMoney(stats.thisMonthLoss, lang)),
              subText: v(`${yearLabel}: ${formatMoney(stats.thisYearLoss, lang)}`),
              icon: <TrendingDown className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-red-50 text-red-600',
              valueClass: 'text-red-600',
              onClick: () =>
                onOpenProfitLoss ? onOpenProfitLoss('loss') : onNavigate('monthly-profit'),
            } as DashboardCardItem,
          ]
        : []),
      // 8. মোট বাকি (completes exact 4x2 symmetrical grid for owner!)
      {
        key: 'total-due',
        title: lang === 'bn' ? 'মোট বাকি' : 'Total Due',
        value: v(formatMoney(stats.totalCustomerDue, lang)),
        subText: v(
          `${lang === 'bn' ? 'আজকের বাকি' : "Today's due"}: ${formatMoney(stats.dailyDue, lang)}`
        ),
        icon: <Receipt className="w-4.5 h-4.5" />,
        iconWrapClass:
          stats.totalCustomerDue > 0 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700',
        valueClass: stats.totalCustomerDue > 0 ? 'text-red-600' : 'text-emerald-700',
        onClick: () => onNavigate('customers'),
      },
      // For salesman (no purchase/profit/loss), add Daily Report as 6th card for symmetrical 3x2 grid
      ...(!isOwner
        ? [
            {
              key: 'daily-report-summary',
              title: lang === 'bn' ? 'ডেইলি রিপোর্ট' : 'Daily Report',
              value: v(formatMoney(stats.todaySales, lang)),
              subText: v(
                `${lang === 'bn' ? 'ব্যয়' : 'Exp'}: ${formatMoney(stats.todayExpenses, lang)}`
              ),
              icon: <CalendarCheck2 className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
              valueClass: 'text-[#8C0D18]',
              onClick: () => onNavigate('daily-report'),
            } as DashboardCardItem,
          ]
        : []),
    ];

    return list;
  }, [stats, isOwner, isLoadingData, lang, onNavigate, t.pcs]);

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* Date Navigator Bar */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl px-4 py-2 flex items-center justify-between shadow-2xs">
        <button
          onClick={() => onChangeDate(shiftISODate(selectedDate, -1))}
          className="p-1.5 rounded-xl hover:bg-[#FAF0F1] text-[#3D2C2E] transition-colors cursor-pointer"
          aria-label="Previous day"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <CalendarDatePicker
          lang={lang}
          value={selectedDate}
          label={formatDisplayDate(selectedDate, lang)}
          onChange={onChangeDate}
          buttonClassName="flex items-center gap-2.5 text-sm sm:text-base font-bold text-[#1F1214] cursor-pointer px-3 py-1 rounded-xl hover:bg-[#FAF5F5] transition-colors"
          align="center"
        />

        <button
          onClick={() => onChangeDate(shiftISODate(selectedDate, 1))}
          className="p-1.5 rounded-xl hover:bg-[#FAF0F1] text-[#3D2C2E] transition-colors cursor-pointer"
          aria-label="Next day"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Hero Maroon Gradient Account Statement Card */}
      <section className="rounded-3xl bg-gradient-to-br from-[#52050B] via-[#7A0A14] to-[#99101C] text-white p-4 sm:p-5 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="text-sm sm:text-base font-medium text-white/90">
            {formatDisplayDate(selectedDate, lang)} • {t.accountStatement}
          </div>

          <div className="relative">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodMode)}
              className="appearance-none bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold rounded-full pl-4 pr-8 py-1.5 cursor-pointer focus:outline-none"
            >
              {(['daily', 'weekly', 'monthly', 'all'] as PeriodMode[]).map((p) => (
                <option key={p} value={p} className="text-[#1F1214] bg-white">
                  {periodLabels[p]}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-white/80 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        {isOwner ? (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 text-center mb-4">
            <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
              <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                {period === 'daily'
                  ? lang === 'bn'
                    ? 'আজকের বিক্রি'
                    : "Today's Sales"
                  : lang === 'bn'
                  ? 'বিক্রি'
                  : 'Sales'}
              </div>
              <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-white">
                {isLoadingData ? '...' : formatMoney(stats.periodSales, lang)}
              </div>
            </div>

            <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
              <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                {period === 'daily'
                  ? lang === 'bn'
                    ? 'আজকের ক্রয়'
                    : "Today's Purchase"
                  : lang === 'bn'
                  ? 'ক্রয়'
                  : 'Purchase'}
              </div>
              <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-amber-200">
                {isLoadingData ? '...' : formatMoney(stats.periodPurchases, lang)}
              </div>
            </div>

            <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
              <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                {period === 'daily'
                  ? lang === 'bn'
                    ? 'আজকের লাভ'
                    : "Today's Profit"
                  : lang === 'bn'
                  ? 'লাভ'
                  : 'Profit'}
              </div>
              <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-[#4ADE80]">
                {isLoadingData ? '...' : formatMoney(stats.periodProfit, lang)}
              </div>
            </div>

            <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
              <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                {period === 'daily'
                  ? lang === 'bn'
                    ? 'আজকের লস'
                    : "Today's Loss"
                  : lang === 'bn'
                  ? 'লস'
                  : 'Loss'}
              </div>
              <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-[#FCA5A5]">
                {isLoadingData ? '...' : formatMoney(stats.periodLoss, lang)}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 text-center mb-4">
            <div>
              <div className="text-xs sm:text-sm text-white/75 mb-0.5">{t.sales}</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-white">
                {isLoadingData ? '...' : formatMoney(stats.periodSales, lang)}
              </div>
            </div>
            <div>
              <div className="text-xs sm:text-sm text-white/75 mb-0.5">{t.cashCollected}</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-[#4ADE80]">
                {isLoadingData ? '...' : formatMoney(stats.periodCash, lang)}
              </div>
            </div>
          </div>
        )}

        {/* Inner Total Stock Value Sub-card */}
        <button
          onClick={() => onNavigate('stock')}
          className="w-full text-left rounded-2xl bg-black/20 hover:bg-black/25 border border-white/15 px-4 py-3 flex items-center justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#9F1522] border border-white/15 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-white truncate">
                {isOwner ? t.totalStockValue : t.productsInStock}
              </div>
              <div className="text-xs text-white/75 tabular-nums">
                {isLoadingData
                  ? '...'
                  : `${formatCount(stats.totalStockQty, lang)} ${t.pcs} • ${formatCount(
                      stats.totalProductCount,
                      lang
                    )} ${t.items}`}
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            {isOwner ? (
              <>
                <div className="text-lg font-extrabold text-white tabular-nums">
                  {isLoadingData ? '...' : formatMoney(stats.totalStockCost, lang)}
                </div>
                <div className="text-xs font-semibold text-[#4ADE80] tabular-nums">
                  {t.sellingValue}{' '}
                  {isLoadingData ? '...' : formatMoney(stats.totalStockSell, lang)}
                </div>
              </>
            ) : (
              <div className="text-lg font-extrabold text-[#4ADE80] tabular-nums">
                {isLoadingData ? '...' : formatMoney(stats.totalStockSell, lang)}
              </div>
            )}
          </div>
        </button>
      </section>

      {/* Uniform Summary Cards (4x2 for Owner, 3x2 for Salesman — all exact same size) */}
      <section
        className={`grid grid-cols-2 ${
          isOwner ? 'md:grid-cols-4' : 'md:grid-cols-3'
        } gap-3 items-stretch`}
      >
        {orderedCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={card.onClick}
            className="h-full min-h-[118px] bg-white border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 sm:p-4 flex flex-col items-center justify-center text-center transition-colors cursor-pointer shadow-2xs"
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 shrink-0 ${card.iconWrapClass}`}
            >
              {card.icon}
            </div>
            <div className="text-xs font-semibold text-[#4B393B] leading-snug mb-1">
              {card.title}
            </div>
            <div
              className={`font-extrabold tabular-nums tracking-tight leading-tight ${
                card.valueSizeClass || 'text-base sm:text-lg'
              } ${card.valueClass || 'text-[#1F1214]'}`}
            >
              {card.value}
            </div>
            <div className="text-[11px] font-medium text-[#7D6669] tabular-nums mt-1 leading-snug max-w-full truncate">
              {card.subText}
            </div>
          </button>
        ))}
      </section>

      {/* Uniform Action Cards Row (all 4 cards identical height, width & style) */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="h-full min-h-[96px] bg-white hover:bg-[#FDF0F1] border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4.5 h-4.5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
            {lang === 'bn' ? 'পণ্য বিক্রি করুন' : 'Sell Products'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('daily-report')}
          className="h-full min-h-[96px] bg-white hover:bg-[#FDF0F1] border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1 cursor-pointer shadow-2xs transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-4.5 h-4.5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
            {lang === 'bn' ? 'ডেইলি রিপোর্ট' : 'Daily Report'}
          </span>
          <span className="text-[11px] font-medium text-[#7D6669] tabular-nums truncate max-w-full">
            {isLoadingData
              ? '...'
              : `${lang === 'bn' ? 'বিক্রি' : 'Sale'}: ${formatMoney(stats.todaySales, lang)}`}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenManualSale}
          className="h-full min-h-[96px] bg-white hover:bg-[#FDF0F1] border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
            <PenSquare className="w-4.5 h-4.5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
            {lang === 'bn' ? 'হাতে বিক্রি যোগ করি' : 'Add Manual Sale'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenAddDue}
          className="h-full min-h-[96px] bg-white hover:bg-[#FEF2F2] border border-[#EFE3E4] hover:border-red-400 rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <CreditCard className="w-4.5 h-4.5" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
            {lang === 'bn' ? 'নতুন বাকি যোগ করি' : 'Add New Due'}
          </span>
        </button>
      </section>

      {/* Quick Actions & Today's Activity Split */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Invoices for Selected Date */}
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm sm:text-base font-bold text-[#1F1214]">
              {lang === 'bn' ? 'আজকের বিক্রির ইনভয়েসসমূহ' : "Selected Date's Invoices"} (
              {formatCount(stats.dailyInvoices.length, lang)})
            </h2>
            <button
              onClick={() => onNavigate('pos')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8C0D18] hover:bg-[#730912] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নতুন বিক্রি' : 'New Sale'}</span>
            </button>
          </div>

          {stats.dailyInvoices.length === 0 ? (
            <div className="py-6 text-center text-sm text-[#7D6669]">
              {lang === 'bn'
                ? 'এই তারিখে কোনো বিক্রি রেকর্ড করা হয়নি।'
                : 'No sales recorded on this date.'}
            </div>
          ) : (
            <div className="divide-y divide-[#F3E9EA] max-h-[210px] overflow-y-auto pr-1">
              {stats.dailyInvoices.map((inv) => {
                const summary = getInvoiceProductSummary(inv, lang);
                const isLoss = inv.profit < 0;
                return (
                  <button
                    key={inv.id}
                    onClick={() => onOpenInvoice(inv)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 hover:bg-[#FCF7F7] px-2 rounded-lg transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1F1214] truncate">
                          {summary.title}
                          {summary.extraCount > 0 && (
                            <span className="ml-1.5 text-[11px] font-semibold text-[#8C0D18]">
                              +{formatCount(summary.extraCount, lang)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7D6669] truncate">
                          <span className="font-mono-num text-[#8C0D18]/80">{inv.invoiceNo}</span>
                          {' · '}
                          {inv.customerName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-extrabold text-[#1F1214] tabular-nums">
                        {formatMoney(inv.grandTotal, lang)}
                      </div>
                      {isOwner ? (
                        <div
                          className={`text-[11px] font-semibold tabular-nums ${
                            isLoss ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {isLoss
                            ? `${lang === 'bn' ? 'লস' : 'Loss'}: ${formatMoney(Math.abs(inv.profit), lang)}`
                            : `${lang === 'bn' ? 'লাভ' : 'Profit'}: ${formatMoney(inv.profit, lang)}`}
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-emerald-700">
                          {inv.paymentMethod}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Low Stock Alert & Quick Product Entry */}
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm sm:text-base font-bold text-[#1F1214] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>{lang === 'bn' ? 'কম স্টক সতর্কতা' : 'Low Stock Alerts'}</span>
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={onOpenAddExpense}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] hover:bg-[#FBE4E6] text-[#8C0D18] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'খরচ' : 'Expense'}</span>
              </button>
              <button
                onClick={onOpenAddProduct}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#8C0D18] text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'পণ্য যোগ করুন' : 'Add Product'}</span>
              </button>
            </div>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="py-6 text-center text-sm text-[#7D6669]">
              {lang === 'bn' ? 'সব পণ্যের পর্যাপ্ত স্টক রয়েছে।' : 'All products are well stocked.'}
            </div>
          ) : (
            <div className="divide-y divide-[#F3E9EA] max-h-[190px] overflow-y-auto pr-1">
              {lowStockItems.map((prod) => (
                <div
                  key={prod.id}
                  className="py-2.5 px-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1214] truncate">{prod.name}</div>
                    <div className="text-xs text-[#7D6669] truncate">
                      {prod.brand} · {formatMoney(prod.sellingPrice, lang)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        prod.stockQty <= 0 ? 'text-red-600' : 'text-amber-700'
                      }`}
                    >
                      {prod.stockQty <= 0
                        ? lang === 'bn'
                          ? 'স্টক শেষ'
                          : 'Out of stock'
                        : `${formatCount(prod.stockQty, lang)} ${t.pcs}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
