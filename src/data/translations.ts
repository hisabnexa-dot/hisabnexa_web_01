import { ExpenseCategory, Language, ProductUnit } from '../types';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

export function roundStockQty(val: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1000) / 1000;
}

export function roundMoney(val: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function formatMoney(amount: number, lang: Language = 'bn'): string {
  const num = roundMoney(amount || 0);
  const hasDecimals = Math.abs(num - Math.round(num)) >= 0.01;
  const formatted = num.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return lang === 'bn' ? `৳${toBnDigits(formatted)}` : `৳${formatted}`;
}

export function formatCount(count: number, lang: Language = 'bn'): string {
  const clean = roundStockQty(count || 0);
  const formatted = clean.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
  return lang === 'bn' ? toBnDigits(formatted) : formatted;
}

export const PRODUCT_UNITS: { id: ProductUnit; bn: string; en: string; shortBn: string; shortEn: string }[] = [
  { id: 'piece', bn: 'পিস (Piece)', en: 'Piece', shortBn: 'পিস', shortEn: 'Pcs' },
  { id: 'kg', bn: 'কেজি (KG)', en: 'Kilogram (kg)', shortBn: 'কেজি', shortEn: 'kg' },
  { id: 'gram', bn: 'গ্রাম (Gram)', en: 'Gram (g)', shortBn: 'গ্রাম', shortEn: 'g' },
  { id: 'liter', bn: 'লিটার (Liter)', en: 'Liter (L)', shortBn: 'লিটার', shortEn: 'L' },
  { id: 'ml', bn: 'মিলি (ML)', en: 'Milliliter (ml)', shortBn: 'মিলি', shortEn: 'ml' },
  { id: 'packet', bn: 'প্যাকেট (Packet)', en: 'Packet', shortBn: 'প্যাকেট', shortEn: 'Pkt' },
  { id: 'box', bn: 'বক্স (Box)', en: 'Box', shortBn: 'বক্স', shortEn: 'Box' },
];

export function formatUnitLabel(unit: ProductUnit | string | undefined, lang: Language = 'bn'): string {
  const found = PRODUCT_UNITS.find((u) => u.id === unit) || PRODUCT_UNITS[0];
  return lang === 'bn' ? found.shortBn : found.shortEn;
}

export function formatQtyWithUnit(
  qty: number,
  unit: ProductUnit | string | undefined,
  lang: Language = 'bn'
): string {
  return `${formatCount(qty, lang)} ${formatUnitLabel(unit, lang)}`;
}

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; bn: string; en: string }[] = [
  { id: 'rent', bn: 'দোকান / অফিস ভাড়া', en: 'Shop / Office Rent' },
  { id: 'utilities', bn: 'বিদ্যুৎ, ইন্টারনেট ও বিল', en: 'Electricity, Internet & Utilities' },
  { id: 'salary', bn: 'কর্মচারী বেতন', en: 'Staff Salary' },
  { id: 'transport', bn: 'যাতায়াত ও ডেলিভারি', en: 'Transport & Delivery' },
  { id: 'maintenance', bn: 'মেরামত ও রক্ষণাবেক্ষণ', en: 'Maintenance & Repairs' },
  { id: 'marketing', bn: 'বিজ্ঞাপন ও মার্কেটিং', en: 'Marketing & Ads' },
  { id: 'stock_purchase', bn: 'মালামাল ক্রয় খরচ', en: 'Stock Purchase Expense' },
  { id: 'other', bn: 'অন্যান্য খরচ', en: 'Other Expenses' },
];

export function formatExpenseCategory(cat: ExpenseCategory | string | undefined, lang: Language = 'bn'): string {
  const found = EXPENSE_CATEGORIES.find((c) => c.id === cat) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
  return lang === 'bn' ? found.bn : found.en;
}

const BN_MONTHS = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে',
];

const BN_FULL_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function getTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalISODate(raw: unknown): string {
  if (!raw) return getTodayISO();
  const s = String(raw).trim();
  if (!s) return getTodayISO();
  // Pure YYYY-MM-DD date string: keep exact calendar day
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // ISO timestamp with timezone (Z or +/-HH:MM): convert to user's local calendar date
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const day = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  const leadDate = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (leadDate) return leadDate[1];
  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    const y = fallback.getFullYear();
    const m = String(fallback.getMonth() + 1).padStart(2, '0');
    const day = String(fallback.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return getTodayISO();
}

export function getInvoiceProductSummary(
  invoice: { items?: Array<{ name?: string }>; invoiceNo?: string },
  lang: Language = 'bn'
): { title: string; extraCount: number; hasNamedItems: boolean } {
  const names = (invoice.items || [])
    .map((it) => String(it?.name || '').trim())
    .filter((n) => n && n.toLowerCase() !== 'item' && n.toLowerCase() !== 'product');
  const fallbackNames = (invoice.items || [])
    .map((it) => String(it?.name || '').trim())
    .filter(Boolean);
  const effective = names.length > 0 ? names : fallbackNames;
  if (effective.length === 0) {
    return {
      title: lang === 'bn' ? 'বিক্রিত পণ্য' : 'Sold Product',
      extraCount: 0,
      hasNamedItems: false,
    };
  }
  return {
    title: effective[0],
    extraCount: Math.max(0, effective.length - 1),
    hasNamedItems: true,
  };
}

export function shiftISODate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + deltaDays);
  const ny = date.getFullYear();
  const nm = String(date.getMonth() + 1).padStart(2, '0');
  const nd = String(date.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function getPrevMonthISO(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  const dt = new Date(y, m - 2, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthStr: string, lang: Language = 'bn'): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthStr;
  if (lang === 'bn') {
    return `${BN_FULL_MONTHS[m - 1]} ${toBnDigits(y)}`;
  }
  return `${EN_FULL_MONTHS[m - 1]} ${y}`;
}

export function formatDisplayDate(dateStr: string, lang: Language = 'bn'): string {
  const today = getTodayISO();
  const yesterday = shiftISODate(today, -1);
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;

  if (lang === 'bn') {
    const label = `${toBnDigits(d)} ${BN_MONTHS[m - 1]} ${toBnDigits(y)}`;
    if (dateStr === today) return `আজ • ${label}`;
    if (dateStr === yesterday) return `গতকাল • ${label}`;
    return label;
  } else {
    const label = `${d} ${EN_MONTHS[m - 1]} ${y}`;
    if (dateStr === today) return `Today • ${label}`;
    if (dateStr === yesterday) return `Yesterday • ${label}`;
    return label;
  }
}

export function formatShortDateTag(dateStr: string, lang: Language = 'bn'): string {
  const today = getTodayISO();
  if (lang === 'bn') {
    return dateStr === today ? `আজ (${dateStr})` : dateStr;
  }
  return dateStr === today ? `Today (${dateStr})` : dateStr;
}

export const TEXT = {
  bn: {
    home: 'হোম',
    sell: 'বিক্রি',
    stock: 'স্টক',
    reports: 'বিক্রির রিপোর্ট',
    monthlySales: 'মাসিক বিক্রি',
    monthlyProfit: 'মাসিক প্রফিট',
    monthlyExpenses: 'মাসিক খরচ',
    stockInvoices: 'স্টক ইনভয়েস',
    salesInvoices: 'বিক্রি ইনভয়েস',
    invoices: 'ইনভয়েস',
    salesmen: 'সেলসম্যান',
    customers: 'কাস্টমার',
    dailyReport: 'ডেইলি রিপোর্ট',
    settings: 'সেটিংস',
    addProduct: 'নতুন পণ্য যোগ করুন',
    sellProduct: 'পণ্য বিক্রি করুন',
    accountStatement: 'হিসাব বিবরণী',
    daily: 'দৈনিক',
    weekly: 'সাপ্তাহিক',
    monthly: 'মাসিক',
    allTime: 'সব',
    sales: 'বিক্রয়',
    cashCollected: 'নগদ আদায়',
    netProfit: 'নিট লাভ',
    totalStockValue: 'মোট স্টকের মূল্য',
    sellingValue: 'বিক্রয় মূল্য',
    todayTotalSales: 'আজকের মোট বিক্রি',
    todayTotalPurchase: 'আজকের মোট খরচ / ক্রয়',
    thisMonthTotalSales: 'এই মাসের মোট বিক্রি',
    thisMonthTotalExpenses: 'এই মাসের মোট খরচ',
    totalCustomers: 'মোট কাস্টমার',
    monthlyCustomers: 'মাসিক কাস্টমার',
    customerDue: 'কাস্টমার বাকি',
    productsInStock: 'স্টকে থাকা পণ্য',
    month: 'মাস',
    monthStock: 'মাসে স্টক',
    low: 'কম',
    out: 'শেষ',
    pcs: 'পিস',
    items: 'টি পণ্য',
    search: 'সার্চ করুন',
    stockProducts: 'স্টকের পণ্যসমূহ',
    totalBill: 'সর্বমোট বিল',
    cashMemo: 'ক্যাশ মেমো / ইনভয়েস',
    a4Invoice: 'A4 ইনভয়েস',
    customer: 'কাস্টমার',
    date: 'তারিখ',
    sl: 'নং',
    itemName: 'পণ্যের নাম',
    qty: 'পরিমাণ',
    rate: 'দর',
    total: 'মোট',
    totalItemQty: 'মোট আইটেম ও পরিমাণ',
    subtotal: 'মোট মূল্য',
    paid: 'পরিশোধিত',
    due: 'বাকি',
    customerSignature: 'ক্রেতার স্বাক্ষর',
    sellerSignature: 'বিক্রেতার স্বাক্ষর',
    download: 'PDF ডাউনলোড',
    whatsapp: 'হোয়াটসঅ্যাপ',
    pdfShare: 'PDF শেয়ার',
    print: 'প্রিন্ট',
    saveProduct: 'পণ্য সেভ করুন',
    cancel: 'বাতিল',
    addSalesman: 'সেলসম্যান যোগ',
    createSalesmanAccount: 'সেলসম্যান অ্যাকাউন্ট তৈরি করুন',
    connectSupabase: 'সুপারবেজ কানেক্ট করুন',
    connectedLive: 'সুপারবেজ লাইভ কানেক্টেড',
    localDemoMode: 'লোকাল ডেমো মোড',
  },
  en: {
    home: 'Home',
    sell: 'POS / Sell',
    stock: 'Stock',
    reports: 'Sales Report',
    monthlySales: 'Monthly Sales',
    monthlyProfit: 'Monthly Profit',
    monthlyExpenses: 'Monthly Expenses',
    stockInvoices: 'Stock Invoices',
    salesInvoices: 'Sales Invoices',
    invoices: 'Invoices',
    salesmen: 'Salesmen',
    customers: 'Customers',
    dailyReport: 'Daily Report',
    settings: 'Settings',
    addProduct: 'Add New Product',
    sellProduct: 'Sell Products',
    accountStatement: 'Account Statement',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
    allTime: 'All Time',
    sales: 'Sales',
    cashCollected: 'Cash Collected',
    netProfit: 'Net Profit',
    totalStockValue: 'Total Stock Value',
    sellingValue: 'Selling Value',
    todayTotalSales: "Today's Total Sales",
    todayTotalPurchase: "Today's Total Expenses",
    thisMonthTotalSales: "This Month's Total Sales",
    thisMonthTotalExpenses: "This Month's Total Expenses",
    totalCustomers: 'Total Customers',
    monthlyCustomers: 'Monthly Customers',
    customerDue: 'Customer Due',
    productsInStock: 'Products in Stock',
    month: 'Month',
    monthStock: 'Month Stock',
    low: 'Low',
    out: 'Out',
    pcs: 'Pcs',
    items: 'Items',
    search: 'Search products...',
    stockProducts: 'Products in Stock',
    totalBill: 'Grand Total',
    cashMemo: 'CASH MEMO / INVOICE',
    a4Invoice: 'A4 Invoice',
    customer: 'Customer',
    date: 'Date',
    sl: 'SL',
    itemName: 'Item',
    qty: 'Qty',
    rate: 'Rate',
    total: 'Total',
    totalItemQty: 'Total Items & Qty',
    subtotal: 'Subtotal',
    paid: 'Paid',
    due: 'Due',
    customerSignature: 'Customer Signature',
    sellerSignature: 'Seller Signature',
    download: 'Download PDF',
    whatsapp: 'WhatsApp',
    pdfShare: 'Share PDF',
    print: 'Print',
    saveProduct: 'Save Product',
    cancel: 'Cancel',
    addSalesman: 'Add Salesman',
    createSalesmanAccount: 'Create Salesman Account',
    connectSupabase: 'Connect Supabase',
    connectedLive: 'Supabase Connected',
    localDemoMode: 'Local Demo Mode',
  },
} as const;
