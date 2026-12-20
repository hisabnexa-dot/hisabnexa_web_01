export type Language = 'bn' | 'en';

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'stock'
  | 'reports'
  | 'daily-report'
  | 'monthly-sales'
  | 'monthly-profit'
  | 'monthly-expenses'
  | 'stock-invoices'
  | 'sales-invoices'
  | 'invoices'
  | 'salesmen'
  | 'customers'
  | 'settings';

export type ProductCategoryId =
  | 'mobile'
  | 'laptop'
  | 'computer'
  | 'monitor'
  | 'tv'
  | 'tablet'
  | 'smartwatch'
  | 'accessories'
  | 'other';

export type ProductUnit =
  | 'piece'
  | 'kg'
  | 'gram'
  | 'liter'
  | 'ml'
  | 'packet'
  | 'box';

export interface Product {
  id: string;
  sku?: string;
  codeType?: 'none' | 'barcode' | 'qr';
  barcode?: string;
  category: ProductCategoryId;
  brand: string;
  model: string;
  name: string;
  unit?: ProductUnit;
  ram?: string;
  rom?: string;
  colors: string[];
  imeiOrSerial?: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  entryDate: string; // YYYY-MM-DD
  imageUrl?: string;
  issue?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SaleItem {
  id: string;
  productId?: string | null;
  name: string;
  brand?: string;
  model?: string;
  variant?: string;
  unit?: ProductUnit;
  qty: number;
  unitPrice: number;
  purchasePrice: number;
  totalPrice: number;
  isManual?: boolean;
}

export type PaymentMethod = 'CASH' | 'BKASH' | 'NAGAD' | 'CARD' | 'BANK' | 'DUE';

export interface SaleInvoice {
  id: string;
  invoiceNo: string; // e.g., HN-261218-4FE79
  saleDate: string; // YYYY-MM-DD
  createdAt: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  totalCost: number;
  profit: number;
  salesmanId?: string | null;
  salesmanName?: string;
  notes?: string;
}

export type ExpenseCategory =
  | 'rent'
  | 'utilities'
  | 'salary'
  | 'transport'
  | 'maintenance'
  | 'marketing'
  | 'stock_purchase'
  | 'other';

export interface Expense {
  id: string;
  expenseDate: string; // YYYY-MM-DD
  name: string;
  category: ExpenseCategory;
  description?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  updatedAt?: string;
}

export interface StockPurchaseItem {
  id: string;
  productId: string;
  productName: string;
  sku?: string;
  brand?: string;
  model?: string;
  color?: string;
  ram?: string;
  rom?: string;
  imeiOrSerial?: string;
  unit: ProductUnit;
  qty: number;
  unitPrice: number;
  totalPrice: number;
}

export type InvoicePaymentStatus = 'paid' | 'partial' | 'due';

export interface StockInvoice {
  id: string;
  invoiceNo: string; // e.g., PUR-261218-4FE79
  purchaseDate: string; // YYYY-MM-DD
  createdAt: string;
  supplierName: string;
  supplierPhone: string;
  supplierAddress?: string;
  items: StockPurchaseItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: InvoicePaymentStatus;
  paymentMethod: PaymentMethod;
  notes?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  totalPurchases: number;
  totalDue: number;
  createdAt: string;
}

export interface Salesman {
  id: string;
  name: string;
  phone: string;
  password: string;
  active: boolean;
  createdAt: string;
}

export interface ShopSettings {
  shopName: string;
  phone: string;
  address: string;
  brandAppName: string;
  logoText: string;
  logoUrl?: string;
  currencySymbol: string;
  lowStockDefault: number;
}

export interface SupabaseTableMapping {
  products: string;
  sales: string;
  customers: string;
  salesmen: string;
  shopSettings: string;
  expenses?: string;
  stockInvoices?: string;
}

export interface SupabaseConfig {
  projectUrl: string;
  publishableKey: string;
  enabled: boolean;
  tableMapping: SupabaseTableMapping;
}

export interface DiscoveredTable {
  name: string;
  columns: string[];
}

export type UserRole = 'owner' | 'salesman';

export interface ActiveSession {
  role: UserRole;
  userId?: string;
  businessId?: string;
  salesmanId?: string;
  displayName: string;
  shopName?: string;
  phone?: string;
}
