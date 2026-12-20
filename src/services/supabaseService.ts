import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  ActiveSession,
  Customer,
  DiscoveredTable,
  Expense,
  ExpenseCategory,
  InvoicePaymentStatus,
  Product,
  ProductCategoryId,
  ProductUnit,
  SaleInvoice,
  SaleItem,
  Salesman,
  ShopSettings,
  StockInvoice,
  StockPurchaseItem,
  SupabaseConfig,
  SupabaseTableMapping,
} from '../types';
import { roundMoney, roundStockQty, toLocalISODate } from '../data/translations';

export const DEFAULT_TABLE_MAPPING: SupabaseTableMapping = {
  products: 'products',
  sales: 'sales',
  customers: 'customers',
  salesmen: 'salesmen',
  shopSettings: 'shop_settings',
  expenses: 'expenses',
  stockInvoices: 'stock_invoices',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function ensureUuid(val?: string | null): string {
  if (val && isUuid(val)) return val.trim();
  return generateUuid();
}

export const HISABNEXA_SUPABASE_SQL = `-- Run this in Supabase SQL Editor to create or upgrade tables for Web + Mobile sync
create extension if not exists pgcrypto;

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  sku text,
  code_type text default 'none',
  barcode text,
  category text not null default 'mobile',
  brand text not null default '',
  model text not null default '',
  name text not null,
  unit text not null default 'piece',
  ram text,
  rom text,
  colors jsonb default '[]'::jsonb,
  imei_or_serial text,
  purchase_price numeric not null default 0,
  selling_price numeric not null default 0,
  stock_qty numeric(12,3) not null default 0,
  low_stock_threshold numeric(12,3) not null default 5,
  entry_date text not null,
  image_url text,
  issue text,
  notes text,
  user_id uuid,
  business_id uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Safe column upgrades if products table already exists from Mobile App
alter table if exists products add column if not exists sku text;
alter table if exists products add column if not exists code_type text default 'none';
alter table if exists products add column if not exists barcode text;
alter table if exists products add column if not exists unit text default 'piece';
alter table if exists products add column if not exists ram text;
alter table if exists products add column if not exists rom text;
alter table if exists products add column if not exists colors jsonb default '[]'::jsonb;
alter table if exists products add column if not exists imei_or_serial text;
alter table if exists products add column if not exists low_stock_threshold numeric(12,3) not null default 5;
alter table if exists products add column if not exists entry_date text;
alter table if exists products add column if not exists image_url text;
alter table if exists products add column if not exists issue text;
alter table if exists products add column if not exists notes text;
alter table if exists products add column if not exists is_active boolean not null default true;
alter table if exists products add column if not exists is_deleted boolean not null default false;
alter table if exists products add column if not exists deleted_at timestamptz;
alter table if exists products add column if not exists updated_at timestamptz default now();

-- Allow deleting sold products cleanly while preserving historical sale_items records
do $$
begin
  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public' and table_name = 'sale_items' and constraint_name = 'sale_items_product_id_fkey'
  ) then
    alter table public.sale_items alter column product_id drop not null;
    alter table public.sale_items drop constraint sale_items_product_id_fkey;
    alter table public.sale_items add constraint sale_items_product_id_fkey
      foreign key (product_id) references public.products(id) on delete set null;
  end if;
exception when others then
  null;
end $$;

-- Backfill stock_qty from any pre-existing Mobile App quantity columns so stock never shows 0
do $$
declare
  v_col text;
  v_type text;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'stock_qty'
      and data_type in ('integer', 'bigint', 'smallint')
  ) then
    alter table public.products alter column stock_qty type numeric(12,3) using stock_qty::numeric;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'low_stock_threshold'
      and data_type in ('integer', 'bigint', 'smallint')
  ) then
    alter table public.products alter column low_stock_threshold type numeric(12,3) using low_stock_threshold::numeric;
  end if;

  foreach v_col in array array['quantity', 'stock_quantity', 'qty', 'stock', 'available_qty', 'available_stock', 'current_stock', 'total_stock']
  loop
    select data_type into v_type
    from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = v_col;

    if v_type is not null and v_type <> 'boolean' then
      execute format(
        'update public.products set stock_qty = %I::numeric where coalesce(stock_qty, 0) = 0 and coalesce(%I::numeric, 0) > 0',
        v_col, v_col
      );
    end if;
  end loop;
end $$;

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null,
  sale_date text not null,
  created_at timestamptz default now(),
  customer_id uuid,
  customer_name text not null default 'Walk-in Customer',
  customer_phone text default '',
  customer_address text default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  grand_total numeric not null default 0,
  paid_amount numeric not null default 0,
  due_amount numeric not null default 0,
  payment_method text not null default 'CASH',
  total_cost numeric not null default 0,
  profit numeric not null default 0,
  salesman_id uuid,
  salesman_name text,
  user_id uuid,
  business_id uuid,
  notes text
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date text not null,
  name text not null,
  category text not null default 'other',
  description text default '',
  amount numeric not null default 0,
  payment_method text not null default 'CASH',
  user_id uuid,
  business_id uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table if exists expenses drop constraint if exists expenses_payment_method_check;
alter table if exists expenses add column if not exists title text;
alter table if exists expenses add column if not exists notes text;

create table if not exists stock_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null,
  purchase_date text not null,
  supplier_name text not null default 'Supplier',
  supplier_phone text default '',
  supplier_address text default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  total_amount numeric not null default 0,
  paid_amount numeric not null default 0,
  due_amount numeric not null default 0,
  payment_status text not null default 'paid',
  payment_method text not null default 'CASH',
  notes text default '',
  user_id uuid,
  business_id uuid,
  created_at timestamptz default now()
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  address text default '',
  total_purchases numeric not null default 0,
  total_due numeric not null default 0,
  user_id uuid,
  business_id uuid,
  created_at timestamptz default now()
);

create table if not exists salesmen (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  password text not null,
  active boolean not null default true,
  user_id uuid,
  business_id uuid,
  created_at timestamptz default now()
);

create table if not exists shop_settings (
  id text primary key default 'default',
  owner_name text default '',
  shop_name text not null default 'Shop',
  phone text default '',
  password text default '',
  address text default '',
  brand_app_name text default 'HisabNexa',
  logo_text text default 'B',
  logo_url text default '',
  currency_symbol text default '৳',
  low_stock_default integer default 5,
  user_id uuid,
  business_id uuid
);

alter table if exists shop_settings add column if not exists logo_url text default '';

create table if not exists web_qr_sessions (
  id text primary key,
  status text not null default 'pending',
  user_id text,
  phone text,
  owner_name text,
  shop_name text,
  access_token text,
  refresh_token text,
  created_at timestamptz default now(),
  expires_at timestamptz default (now() + interval '5 minutes')
);

-- Strict Row Level Security (RLS): revoke anon access on business tables
revoke all on table products, sales, expenses, stock_invoices, customers, salesmen, shop_settings from anon;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table products, sales, expenses, stock_invoices, customers, salesmen, shop_settings to authenticated;

alter table products enable row level security;
alter table sales enable row level security;
alter table expenses enable row level security;
alter table stock_invoices enable row level security;
alter table customers enable row level security;
alter table salesmen enable row level security;
alter table shop_settings enable row level security;
alter table web_qr_sessions enable row level security;

-- Drop any legacy permissive policies
drop policy if exists "Allow all products" on products;
drop policy if exists "Allow all sales" on sales;
drop policy if exists "Allow all expenses" on expenses;
drop policy if exists "Allow all stock_invoices" on stock_invoices;
drop policy if exists "Allow all customers" on customers;
drop policy if exists "Allow all salesmen" on salesmen;
drop policy if exists "Allow all shop_settings" on shop_settings;
drop policy if exists "Allow all web_qr_sessions" on web_qr_sessions;

-- Strict per-user ownership policies (see /supabase/migrations/rls_user_isolation.sql for full migration)
create policy "products_select_own" on products for select to authenticated using (user_id::text = auth.uid()::text);
create policy "products_insert_own" on products for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "products_update_own" on products for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "products_delete_own" on products for delete to authenticated using (user_id::text = auth.uid()::text);

create policy "sales_select_own" on sales for select to authenticated using (user_id::text = auth.uid()::text);
create policy "sales_insert_own" on sales for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "sales_update_own" on sales for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "sales_delete_own" on sales for delete to authenticated using (user_id::text = auth.uid()::text);

create policy "expenses_select_own" on expenses for select to authenticated using (user_id::text = auth.uid()::text);
create policy "expenses_insert_own" on expenses for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "expenses_update_own" on expenses for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "expenses_delete_own" on expenses for delete to authenticated using (user_id::text = auth.uid()::text);

create policy "stock_invoices_select_own" on stock_invoices for select to authenticated using (user_id::text = auth.uid()::text);
create policy "stock_invoices_insert_own" on stock_invoices for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "stock_invoices_update_own" on stock_invoices for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "stock_invoices_delete_own" on stock_invoices for delete to authenticated using (user_id::text = auth.uid()::text);

create policy "customers_select_own" on customers for select to authenticated using (user_id::text = auth.uid()::text);
create policy "customers_insert_own" on customers for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "customers_update_own" on customers for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "customers_delete_own" on customers for delete to authenticated using (user_id::text = auth.uid()::text);

create policy "salesmen_select_own" on salesmen for select to authenticated using (user_id::text = auth.uid()::text);
create policy "salesmen_insert_own" on salesmen for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "salesmen_update_own" on salesmen for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "salesmen_delete_own" on salesmen for delete to authenticated using (user_id::text = auth.uid()::text);

create policy "shop_settings_select_own" on shop_settings for select to authenticated using (user_id::text = auth.uid()::text);
create policy "shop_settings_insert_own" on shop_settings for insert to authenticated with check (user_id::text = auth.uid()::text);
create policy "shop_settings_update_own" on shop_settings for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "shop_settings_delete_own" on shop_settings for delete to authenticated using (user_id::text = auth.uid()::text);

grant select, insert on table web_qr_sessions to anon;
grant select, insert, update, delete on table web_qr_sessions to authenticated;
create policy "qr_insert_pending" on web_qr_sessions for insert to anon, authenticated with check (status = 'pending' or (auth.uid() is not null and user_id::text = auth.uid()::text));
create policy "qr_select_session" on web_qr_sessions for select to anon, authenticated using (expires_at is null or expires_at > now());
create policy "qr_approve_authenticated" on web_qr_sessions for update to authenticated using (status = 'pending' or user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text);
create policy "qr_delete_own" on web_qr_sessions for delete to authenticated using (user_id::text = auth.uid()::text);

-- Atomic sale deduction scoped to auth.uid() ownership
create or replace function public.complete_sale_atomic(
  p_sale_id uuid,
  p_stock_updates jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_item jsonb;
  v_pid text;
  v_qty numeric;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_stock_updates is null or jsonb_typeof(p_stock_updates) <> 'array' then
    return;
  end if;
  for v_item in select * from jsonb_array_elements(p_stock_updates)
  loop
    v_pid := nullif(v_item->>'product_id', '');
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_pid is not null and v_qty > 0 then
      update public.products
      set stock_qty = greatest(0, coalesce(stock_qty, 0) - v_qty),
          updated_at = now()
      where id::text = v_pid
        and user_id::text = v_uid;
    end if;
  end loop;
end;
$$;

revoke all on function public.complete_sale_atomic(uuid, jsonb) from public, anon;
grant execute on function public.complete_sale_atomic(uuid, jsonb) to authenticated;


create or replace function public.hisabnexa_phone_login_lookup(p_phone text)
returns table(user_id uuid, email text, phone text, owner_name text, shop_name text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\\D', '', 'g');
  v_tail text := right(v_digits, 10);
begin
  if length(v_tail) < 8 then
    return;
  end if;

  return query
  select
    u.id as user_id,
    u.email::text as email,
    coalesce(u.phone, u.raw_user_meta_data->>'phone', '')::text as phone,
    coalesce(u.raw_user_meta_data->>'owner_name', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'full_name', 'Owner')::text as owner_name,
    coalesce(u.raw_user_meta_data->>'shop_name', 'Shop')::text as shop_name
  from auth.users u
  where right(regexp_replace(coalesce(u.phone, ''), '\\D', '', 'g'), 10) = v_tail
     or right(regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\\D', '', 'g'), 10) = v_tail
     or right(regexp_replace(split_part(coalesce(u.email, ''), '@', 1), '\\D', '', 'g'), 10) = v_tail
  limit 1;
end;
$$;

grant execute on function public.hisabnexa_phone_login_lookup(text) to anon, authenticated;
`;

export const HISABNEXA_LOGIN_FIX_SQL = `-- Run once in Supabase SQL Editor to enable Web Phone Login & QR Code Scan Login
create table if not exists public.web_qr_sessions (
  id text primary key,
  status text not null default 'pending',
  user_id text,
  phone text,
  owner_name text,
  shop_name text,
  access_token text,
  refresh_token text,
  created_at timestamptz default now(),
  expires_at timestamptz default (now() + interval '5 minutes')
);

alter table public.web_qr_sessions enable row level security;
drop policy if exists "Allow all web_qr_sessions" on public.web_qr_sessions;
drop policy if exists "qr_insert_pending" on public.web_qr_sessions;
drop policy if exists "qr_select_session" on public.web_qr_sessions;
drop policy if exists "qr_approve_authenticated" on public.web_qr_sessions;
drop policy if exists "qr_delete_own" on public.web_qr_sessions;
revoke all on table public.web_qr_sessions from anon;
grant select, insert on table public.web_qr_sessions to anon;
grant select, insert, update, delete on table public.web_qr_sessions to authenticated;
create policy "qr_insert_pending" on public.web_qr_sessions for insert to anon, authenticated with check (status = 'pending' or (auth.uid() is not null and user_id = auth.uid()::text));
create policy "qr_select_session" on public.web_qr_sessions for select to anon, authenticated using (expires_at is null or expires_at > now());
create policy "qr_approve_authenticated" on public.web_qr_sessions for update to authenticated using (status = 'pending' or user_id = auth.uid()::text) with check (user_id = auth.uid()::text);
create policy "qr_delete_own" on public.web_qr_sessions for delete to authenticated using (user_id = auth.uid()::text);

create or replace function public.hisabnexa_phone_login_lookup(p_phone text)
returns table(user_id uuid, email text, phone text, owner_name text, shop_name text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_tail text := right(v_digits, 10);
begin
  if length(v_tail) < 8 then
    return;
  end if;

  return query
  select
    u.id as user_id,
    u.email::text as email,
    coalesce(u.phone, u.raw_user_meta_data->>'phone', '')::text as phone,
    coalesce(u.raw_user_meta_data->>'owner_name', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'full_name', 'Owner')::text as owner_name,
    coalesce(u.raw_user_meta_data->>'shop_name', 'Shop')::text as shop_name
  from auth.users u
  where right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 10) = v_tail
     or right(regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g'), 10) = v_tail
     or right(regexp_replace(split_part(coalesce(u.email, ''), '@', 1), '\D', '', 'g'), 10) = v_tail
  limit 1;
end;
$$;

grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant execute on function public.hisabnexa_phone_login_lookup(text) to anon, authenticated;
`;

let cachedClient: SupabaseClient | null = null;
let cachedKeySignature = '';
const clientConfigMap = new WeakMap<SupabaseClient, SupabaseConfig>();

export function normalizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    return parsed.origin;
  } catch {
    return withProto.replace(/\/rest\/v1.*$/i, '').replace(/\/+$/, '');
  }
}

export function normalizeSupabaseKey(rawKey: string): string {
  return rawKey.trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
}

export function getEnvSupabaseConfig(): SupabaseConfig {
  const url = normalizeSupabaseUrl(
    String(import.meta.env.VITE_SUPABASE_URL || '')
  );
  const key = normalizeSupabaseKey(
    String(
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        ''
    )
  );
  const isSafePublicKey =
    Boolean(key) &&
    !key.startsWith('sb_secret_') &&
    !key.includes('service_role');

  if (url && isSafePublicKey) {
    return {
      projectUrl: url,
      publishableKey: key,
      enabled: true,
      tableMapping: DEFAULT_TABLE_MAPPING,
    };
  }

  return {
    projectUrl: '',
    publishableKey: '',
    enabled: false,
    tableMapping: DEFAULT_TABLE_MAPPING,
  };
}

function isLegacyJwtKey(key: string): boolean {
  return key.startsWith('eyJ') && key.split('.').length === 3;
}

export function getSupabaseClient(config: SupabaseConfig): SupabaseClient | null {
  const url = normalizeSupabaseUrl(config.projectUrl || '');
  const key = normalizeSupabaseKey(config.publishableKey || '');
  if (!config.enabled || !url || !key) {
    return null;
  }
  const sig = `${url}::${key}`;
  if (!cachedClient || cachedKeySignature !== sig) {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    cachedKeySignature = sig;
  }
  clientConfigMap.set(cachedClient, {
    ...config,
    projectUrl: url,
    publishableKey: key,
  });
  return cachedClient;
}

export async function inspectSupabaseSchema(
  projectUrl: string,
  publishableKey: string
): Promise<{
  ok: boolean;
  normalizedUrl: string;
  tables: DiscoveredTable[];
  rpcs: string[];
  phoneAuthEnabled?: boolean;
  suggestedMapping: SupabaseTableMapping;
  error?: string;
}> {
  const cleanUrl = normalizeSupabaseUrl(projectUrl);
  const cleanKey = normalizeSupabaseKey(publishableKey);

  if (!cleanUrl || !cleanUrl.startsWith('http')) {
    return {
      ok: false,
      normalizedUrl: cleanUrl,
      tables: [],
      rpcs: [],
      suggestedMapping: DEFAULT_TABLE_MAPPING,
      error: 'সঠিক Supabase Project URL দিন (যেমন: https://xxxx.supabase.co)',
    };
  }
  if (!cleanKey) {
    return {
      ok: false,
      normalizedUrl: cleanUrl,
      tables: [],
      rpcs: [],
      suggestedMapping: DEFAULT_TABLE_MAPPING,
      error: 'Supabase Publishable / Anon Key দিন।',
    };
  }

  if (cleanKey.startsWith('sb_secret_') || cleanKey.includes('service_role')) {
    return {
      ok: false,
      normalizedUrl: cleanUrl,
      tables: [],
      rpcs: [],
      suggestedMapping: DEFAULT_TABLE_MAPPING,
      error: 'দয়া করে Secret Key নয়, Supabase Publishable Key (sb_publishable_... বা anon key) ব্যবহার করুন।',
    };
  }

  const headers: Record<string, string> = {
    apikey: cleanKey,
    Accept: 'application/openapi+json',
  };
  // Only attach Authorization Bearer when using a legacy JWT anon key;
  // sb_publishable_ keys are opaque tokens and must ONLY be sent in apikey header.
  if (isLegacyJwtKey(cleanKey)) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }

  try {
    const [res, authRes] = await Promise.all([
      fetch(`${cleanUrl}/rest/v1/`, { headers }),
      fetch(`${cleanUrl}/auth/v1/settings`, { headers: { apikey: cleanKey } }).catch(() => null),
    ]);

    let phoneAuthEnabled: boolean | undefined;
    if (authRes && authRes.ok) {
      try {
        const authJson = await authRes.json();
        if (typeof authJson?.external?.phone === 'boolean') {
          phoneAuthEnabled = authJson.external.phone;
        }
      } catch {
        // ignore
      }
    }

    if (res.ok) {
      const spec = await res.json();
      const definitions = spec?.definitions || spec?.components?.schemas || {};
      const paths = spec?.paths || {};

      const tableMap = new Map<string, string[]>();
      const rpcs: string[] = [];
      Object.keys(paths).forEach((p) => {
        const name = p.replace(/^\//, '');
        if (!name) return;
        if (name.startsWith('rpc/')) {
          rpcs.push(name.slice(4));
          return;
        }
        const def = definitions[name];
        const props = def?.properties || {};
        const cols = Object.keys(props);
        tableMap.set(name, cols);
        if (cols.length > 0) {
          const typeMap = new Map<string, { type?: string; format?: string }>();
          cols.forEach((col) => {
            typeMap.set(col, {
              type: props[col]?.type,
              format: props[col]?.format,
            });
          });
          discoveredColumnTypesCache.set(name, typeMap);
        }
      });

      if (tableMap.size === 0 && Object.keys(definitions).length > 0) {
        Object.entries(definitions).forEach(([name, def]: [string, any]) => {
          const props = def?.properties || {};
          const cols = Object.keys(props);
          tableMap.set(name, cols);
          if (cols.length > 0) {
            const typeMap = new Map<string, { type?: string; format?: string }>();
            cols.forEach((col) => {
              typeMap.set(col, {
                type: props[col]?.type,
                format: props[col]?.format,
              });
            });
            discoveredColumnTypesCache.set(name, typeMap);
          }
        });
      }

      const tables: DiscoveredTable[] = Array.from(tableMap.entries()).map(([name, columns]) => {
        discoveredTablesListCache.add(name);
        if (columns.length > 0) {
          discoveredColumnsCache.set(name, new Set(columns));
        }
        return { name, columns };
      });
      schemaLoadedForProject.add(`${cleanUrl}::${cleanKey}`);

      const findMatch = (candidates: string[], fallback: string) => {
        for (const c of candidates) {
          const found = tables.find((t) => t.name.toLowerCase() === c);
          if (found) return found.name;
        }
        for (const c of candidates) {
          const found = tables.find((t) => t.name.toLowerCase().includes(c));
          if (found) return found.name;
        }
        return fallback;
      };

      const suggestedMapping: SupabaseTableMapping = {
        products: findMatch(['products', 'inventory', 'stock', 'items', 'product'], 'products'),
        sales: findMatch(['sales', 'invoices', 'orders', 'bills', 'sale'], 'sales'),
        customers: findMatch(['customers', 'clients', 'parties', 'customer'], 'customers'),
        salesmen: findMatch(['salesmen', 'salesman', 'staff', 'sellers', 'employees'], 'salesmen'),
        shopSettings: findMatch(
          ['shop_settings', 'shop_info', 'settings', 'shops', 'shop', 'profiles', 'profile'],
          'shop_settings'
        ),
        expenses: findMatch(['expenses', 'expense', 'costs', 'expenditures'], 'expenses'),
        stockInvoices: findMatch(['stock_invoices', 'stock_purchases', 'purchases', 'purchase_invoices'], 'stock_invoices'),
      };

      return {
        ok: true,
        normalizedUrl: cleanUrl,
        tables,
        rpcs,
        phoneAuthEnabled,
        suggestedMapping,
      };
    }

    if (authRes && authRes.ok) {
      return {
        ok: true,
        normalizedUrl: cleanUrl,
        tables: [],
        rpcs: [],
        phoneAuthEnabled,
        suggestedMapping: DEFAULT_TABLE_MAPPING,
      };
    }

    const client = createClient(cleanUrl, cleanKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const probe = await client.from('products').select('*').limit(1);
    if (!probe.error || (probe.status !== 401 && probe.status !== 403)) {
      return {
        ok: true,
        normalizedUrl: cleanUrl,
        tables: [],
        rpcs: [],
        phoneAuthEnabled,
        suggestedMapping: DEFAULT_TABLE_MAPPING,
      };
    }

    return {
      ok: false,
      normalizedUrl: cleanUrl,
      tables: [],
      rpcs: [],
      suggestedMapping: DEFAULT_TABLE_MAPPING,
      error: `Supabase কানেকশন ব্যর্থ হয়েছে (HTTP ${res.status})। Project URL (https://xxx.supabase.co) এবং Publishable Key (sb_publishable_... বা anon key) সঠিক কিনা যাচাই করুন।`,
    };
  } catch (err: any) {
    return {
      ok: false,
      normalizedUrl: cleanUrl,
      tables: [],
      rpcs: [],
      suggestedMapping: DEFAULT_TABLE_MAPPING,
      error: err?.message || 'নেটওয়ার্ক ত্রুটি — Supabase সার্ভারে পৌঁছানো যায়নি।',
    };
  }
}

// --- Row Normalizers (supports both snake_case & camelCase mobile schemas) ---

function parseJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return val ? (val.split(',').map((s) => s.trim()) as unknown as T[]) : [];
    }
  }
  return [];
}

const VALID_UNITS: ProductUnit[] = ['piece', 'kg', 'gram', 'liter', 'ml', 'packet', 'box'];

function normalizeUnitValue(raw: unknown): ProductUnit {
  const s = String(raw || '').trim().toLowerCase();
  if (VALID_UNITS.includes(s as ProductUnit)) return s as ProductUnit;
  if (['pcs', 'pc', 'pieces', 'পিস', 'unit'].includes(s)) return 'piece';
  if (['kilogram', 'kgs', 'কেজি'].includes(s)) return 'kg';
  if (['g', 'gm', 'gms', 'grams', 'গ্রাম'].includes(s)) return 'gram';
  if (['l', 'ltr', 'litre', 'liters', 'লিটার'].includes(s)) return 'liter';
  if (['milliliter', 'mls', 'মিলি'].includes(s)) return 'ml';
  if (['pkt', 'pack', 'packs', 'packets', 'প্যাকেট'].includes(s)) return 'packet';
  if (['bx', 'boxes', 'বক্স'].includes(s)) return 'box';
  return 'piece';
}

// Authoritative quantity extractor across Web & Mobile schemas
const STOCK_QTY_KEYS = [
  'stock_qty',
  'stockQty',
  'stock_quantity',
  'stockQuantity',
  'quantity',
  'qty',
  'stock',
  'available_qty',
  'availableQty',
  'available_stock',
  'availableStock',
  'current_stock',
  'currentStock',
  'current_qty',
  'currentQty',
  'qty_in_stock',
  'stock_count',
  'stockCount',
  'total_stock',
  'totalStock',
  'total_qty',
  'totalQty',
  'remaining_stock',
  'remaining_qty',
  'inventory_qty',
  'stock_balance',
  'closing_stock',
  'opening_stock',
  'stock_in_hand',
  'on_hand',
  'on_hand_qty',
  'qty_available',
  'available',
  'balance',
  'total_pcs',
  'piece_count',
  'in_stock',
  'pcs',
  'pieces',
  'units',
  'count',
];

function parseNumericMoney(val: unknown): number | null {
  if (val === undefined || val === null || val === '' || typeof val === 'boolean') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const cleaned = val
      .replace(/[৳$€£,\s]/g, '')
      .replace(/^(?:bdt|tk|taka|rs\.?|inr|usd)/i, '')
      .trim();
    if (!cleaned) return null;
    if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

function pickMoneyFromRow(row: Record<string, any>, keys: string[], fallback = 0): number {
  for (const key of keys) {
    const n = parseNumericMoney(row[key]);
    if (n !== null) return n;
  }
  return fallback;
}

function pickPreferredMoneyFromRow(row: Record<string, any>, keys: string[], fallback = 0): number {
  let firstNonNull: number | null = null;
  for (const key of keys) {
    const n = parseNumericMoney(row[key]);
    if (n !== null) {
      if (n > 0) return n;
      if (firstNonNull === null) firstNonNull = n;
    }
  }
  return firstNonNull !== null ? firstNonNull : fallback;
}

function parseNumericQty(val: unknown): number | null {
  if (val === undefined || val === null || val === '' || typeof val === 'boolean') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const trimmed = val.replace(/,/g, '').trim();
    if (!trimmed) return null;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
    const leadMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*(?:pcs|pc|pieces|kg|g|gm|l|ltr|ml|pkt|box|units?|পিস)?$/i);
    if (leadMatch) {
      const n = Number(leadMatch[1]);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

function pickStockQtyFromRow(row: Record<string, any>): number {
  const candidates: number[] = [];
  for (const key of STOCK_QTY_KEYS) {
    const n = parseNumericQty(row[key]);
    if (n !== null) candidates.push(n);
  }
  if (candidates.length === 0) {
    // Fallback for mobile schemas that store quantities inside variants JSON array
    const variants = parseJsonArray<any>(row.variants ?? row.product_variants ?? row.stock_items);
    if (variants.length > 0) {
      let sum = 0;
      let foundVariantQty = false;
      for (const v of variants) {
        if (!v || typeof v !== 'object') continue;
        for (const k of STOCK_QTY_KEYS) {
          const n = parseNumericQty(v[k]);
          if (n !== null) {
            sum += Math.max(0, n);
            foundVariantQty = true;
            break;
          }
        }
      }
      if (foundVariantQty) return roundStockQty(sum);
    }
    return 0;
  }
  // If multiple alias columns exist (e.g. mobile uses `quantity = 10` while newly added `stock_qty = 0`),
  // prefer the non-zero stock value unless all columns are <= 0.
  const positive = candidates.find((n) => n > 0);
  if (positive !== undefined) return roundStockQty(positive);
  return roundStockQty(Math.max(0, candidates[0]));
}

export function normalizeProductRow(row: Record<string, any>): Product {
  const category = (row.category || row.product_type || row.type || 'mobile').toLowerCase() as ProductCategoryId;
  const barcode = String(row.barcode || row.barcode_number || row.qr_code || row.product_code || '');
  const rawCodeType = String(row.code_type || row.codeType || '').toLowerCase();
  const codeType: 'none' | 'barcode' | 'qr' =
    rawCodeType === 'qr' || rawCodeType === 'qrcode'
      ? 'qr'
      : rawCodeType === 'barcode'
      ? 'barcode'
      : barcode
      ? 'barcode'
      : 'none';

  return {
    id: String(row.id ?? row.product_id ?? crypto.randomUUID()),
    sku: row.sku || row.code || row.product_code || '',
    codeType,
    barcode,
    category,
    brand: row.brand || row.brand_name || row.company || row.company_name || '',
    model: row.model || row.model_name || '',
    name:
      row.name ||
      row.product_name ||
      row.item_name ||
      row.title ||
      [row.brand || row.company, row.model || row.model_name].filter(Boolean).join(' ') ||
      'Unnamed Product',
    unit: normalizeUnitValue(row.unit ?? row.product_unit ?? row.unit_name),
    ram: row.ram || '',
    rom: row.rom || row.storage || '',
    colors: parseJsonArray<string>(row.colors ?? row.color),
    imeiOrSerial: row.imei_or_serial || row.imei || row.serial || row.serial_number || '',
    purchasePrice: pickPreferredMoneyFromRow(row, [
      'purchase_price',
      'purchasePrice',
      'buy_price',
      'buying_price',
      'cost_price',
      'unit_cost',
      'purchase_rate',
      'buy_rate',
      'cost_rate',
      'cost',
      'dp',
      'tp',
    ]),
    sellingPrice: pickPreferredMoneyFromRow(row, [
      'selling_price',
      'sellingPrice',
      'sell_price',
      'sale_price',
      'sale_rate',
      'selling_rate',
      'price',
      'unit_price',
      'mrp',
      'rate',
    ]),
    stockQty: pickStockQtyFromRow(row),
    lowStockThreshold: roundStockQty(
      Number(
        row.low_stock_threshold ??
          row.lowStockThreshold ??
          row.min_stock ??
          row.min_qty ??
          row.alert_qty ??
          row.reorder_level ??
          5
      )
    ),
    entryDate: toLocalISODate(row.entry_date ?? row.entryDate ?? row.date ?? row.created_at),
    imageUrl: row.image_url ?? row.imageUrl ?? row.image ?? '',
    issue: row.issue || row.problem || row.defect || row.condition_note || '',
    notes: row.notes || '',
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? row.updatedAt,
  };
}

export function toProductRow(
  p: Product,
  userId?: string,
  businessId?: string,
  tableName = 'products'
): Record<string, any> {
  const cleanQty = Math.max(0, roundStockQty(p.stockQty));
  const cleanLowStock = Math.max(0, roundStockQty(p.lowStockThreshold));
  const nowIso = new Date().toISOString();
  const row: Record<string, any> = {
    id: ensureUuid(p.id),
    sku: p.sku || null,
    code_type: p.codeType || (p.barcode ? 'barcode' : 'none'),
    barcode: p.barcode || null,
    category: p.category,
    brand: p.brand,
    model: p.model,
    name: p.name,
    unit: p.unit || 'piece',
    ram: p.ram || null,
    rom: p.rom || null,
    colors: p.colors,
    imei_or_serial: p.imeiOrSerial || null,
    purchase_price: roundMoney(p.purchasePrice),
    selling_price: roundMoney(p.sellingPrice),
    stock_qty: cleanQty,
    low_stock_threshold: cleanLowStock,
    entry_date: p.entryDate,
    image_url: p.imageUrl || null,
    issue: p.issue || null,
    notes: p.notes || null,
    created_at: p.createdAt,
    updated_at: nowIso,
  };

  // Sync ALL discovered quantity, price, name, visibility & tenant columns so mobile & web stay 100% consistent
  const cols = discoveredColumnsCache.get(tableName);
  const colTypes = discoveredColumnTypesCache.get(tableName);
  const hasDecimalStockCol = Boolean(
    cols &&
      STOCK_QTY_KEYS.some(
        (k) => cols.has(k) && colTypes?.get(k)?.type && colTypes.get(k)?.type !== 'integer'
      )
  );

  if (cols && cols.size > 0) {
    for (const k of STOCK_QTY_KEYS) {
      if (!cols.has(k)) continue;
      const t = colTypes?.get(k)?.type;
      if (t === 'boolean') {
        row[k] = cleanQty > 0;
      } else if (t === 'integer' && !Number.isInteger(cleanQty) && hasDecimalStockCol) {
        row[k] = Math.round(cleanQty);
      } else {
        row[k] = cleanQty;
      }
    }

    // Selling & purchase price aliases
    for (const k of ['selling_price', 'sellingPrice', 'sell_price', 'sale_price', 'price', 'unit_price']) {
      if (cols.has(k)) row[k] = roundMoney(p.sellingPrice);
    }
    for (const k of ['purchase_price', 'purchasePrice', 'buy_price', 'buying_price', 'cost_price', 'cost']) {
      if (cols.has(k)) row[k] = roundMoney(p.purchasePrice);
    }

    // Name, brand, model aliases
    for (const k of ['name', 'product_name', 'title', 'item_name']) {
      if (cols.has(k)) row[k] = p.name;
    }
    for (const k of ['brand', 'brand_name', 'company', 'company_name']) {
      if (cols.has(k)) row[k] = p.brand;
    }
    for (const k of ['model', 'model_name']) {
      if (cols.has(k)) row[k] = p.model;
    }
    for (const k of ['unit', 'product_unit', 'unit_name']) {
      if (cols.has(k)) row[k] = p.unit || 'piece';
    }
    for (const k of ['low_stock_threshold', 'lowStockThreshold', 'min_stock', 'min_qty', 'alert_qty', 'reorder_level']) {
      if (cols.has(k)) {
        const t = colTypes?.get(k)?.type;
        row[k] = t === 'integer' ? Math.round(cleanLowStock) : cleanLowStock;
      }
    }

    if (cols.has('barcode_number') && p.codeType !== 'qr') row.barcode_number = p.barcode || null;
    if (cols.has('qr_code') && p.codeType === 'qr') row.qr_code = p.barcode || null;
    if (cols.has('code') && !cols.has('sku')) row.code = p.sku || null;
    if (cols.has('product_code')) row.product_code = p.barcode || p.sku || null;
    if (cols.has('imei') && !cols.has('imei_or_serial')) row.imei = p.imeiOrSerial || null;
    if (cols.has('serial') && !cols.has('imei_or_serial')) row.serial = p.imeiOrSerial || null;
    if (cols.has('serial_number') && !cols.has('imei_or_serial')) row.serial_number = p.imeiOrSerial || null;
    if (cols.has('storage') && !cols.has('rom')) row.storage = p.rom || null;
    if (cols.has('image') && !cols.has('image_url')) row.image = p.imageUrl || null;
    if (cols.has('entry_date') || cols.has('date')) {
      if (cols.has('date')) row.date = p.entryDate;
    }
    if (cols.has('color')) {
      const t = colTypes?.get('color')?.type;
      row.color = t === 'array' ? p.colors : p.colors.join(', ');
    }

    // Active / visibility flags so mobile queries filtering active products never hide web additions
    if (cols.has('is_active') && colTypes?.get('is_active')?.type === 'boolean') row.is_active = true;
    if (cols.has('active') && colTypes?.get('active')?.type === 'boolean') row.active = true;
    if (cols.has('is_deleted') && colTypes?.get('is_deleted')?.type === 'boolean') row.is_deleted = false;
    if (cols.has('deleted') && colTypes?.get('deleted')?.type === 'boolean') row.deleted = false;
    if (cols.has('is_available') && colTypes?.get('is_available')?.type === 'boolean') row.is_available = cleanQty > 0;

    // Multi-tenant & ownership columns required by mobile app filters
    const effectiveBiz = isUuid(businessId)
      ? businessId
      : resolvedBusinessIdCache || resolvedTenantIdsCache.business_id;
    const effectiveUid = isUuid(userId) ? userId : resolvedTenantIdsCache.user_id || userId;
    if (cols.has('business_id') && effectiveBiz) row.business_id = effectiveBiz;
    if (cols.has('shop_id') && (resolvedTenantIdsCache.shop_id || effectiveBiz)) {
      row.shop_id = resolvedTenantIdsCache.shop_id || effectiveBiz;
    }
    if (cols.has('store_id') && (resolvedTenantIdsCache.store_id || effectiveBiz)) {
      row.store_id = resolvedTenantIdsCache.store_id || effectiveBiz;
    }
    if (cols.has('company_id') && (resolvedTenantIdsCache.company_id || effectiveBiz)) {
      row.company_id = resolvedTenantIdsCache.company_id || effectiveBiz;
    }
    if (cols.has('tenant_id') && (resolvedTenantIdsCache.tenant_id || effectiveBiz)) {
      row.tenant_id = resolvedTenantIdsCache.tenant_id || effectiveBiz;
    }
    if (cols.has('owner_id') && (resolvedTenantIdsCache.owner_id || (isUuid(effectiveUid) ? effectiveUid : null))) {
      row.owner_id = resolvedTenantIdsCache.owner_id || effectiveUid;
    }
    if (cols.has('created_by') && isUuid(effectiveUid)) {
      row.created_by = effectiveUid;
    }
    if (cols.has('user_id') && effectiveUid) {
      row.user_id = effectiveUid;
    }
  } else {
    const effectiveBiz = isUuid(businessId) ? businessId : resolvedBusinessIdCache;
    if (effectiveBiz) row.business_id = effectiveBiz;
    if (userId) row.user_id = userId;
  }

  return row;
}

export function normalizeSaleRow(row: Record<string, any>): SaleInvoice {
  const rawItems = parseJsonArray<any>(
    row.items ?? row.sale_items ?? row.invoice_items ?? row.order_items ?? row.products
  );
  let items: SaleItem[] = rawItems.map((it, idx) => ({
    id: String(it.id ?? `item-${idx}`),
    productId: it.productId ?? it.product_id ?? it.item_id ?? null,
    name: String(
      it.name ?? it.product_name ?? it.productName ?? it.item_name ?? it.title ?? 'Item'
    ).trim() || 'Item',
    brand: it.brand ?? '',
    model: it.model ?? '',
    variant: it.variant ?? '',
    unit: normalizeUnitValue(it.unit ?? it.unit_name),
    qty: roundStockQty(parseNumericQty(it.qty ?? it.quantity ?? it.count) ?? 1),
    unitPrice: pickPreferredMoneyFromRow(it, ['unitPrice', 'unit_price', 'price', 'selling_price', 'sale_price', 'rate']),
    purchasePrice: pickPreferredMoneyFromRow(it, ['purchasePrice', 'purchase_price', 'buy_price', 'buying_price', 'cost_price', 'unit_cost', 'cost']),
    totalPrice: pickPreferredMoneyFromRow(it, ['totalPrice', 'total_price', 'total', 'subtotal', 'line_total', 'amount']),
    isManual: Boolean(it.isManual ?? it.is_manual),
  }));

  const discount = pickMoneyFromRow(row, ['discount', 'discount_amount'], 0);
  const grandTotalFallback = items.reduce((s, it) => s + (it.totalPrice || it.unitPrice * it.qty), 0);
  const subtotal = pickPreferredMoneyFromRow(
    row,
    ['subtotal', 'sub_total', 'total_amount', 'grand_total', 'bill_amount', 'total'],
    grandTotalFallback
  );
  const grandTotal = pickPreferredMoneyFromRow(
    row,
    ['grand_total', 'grandTotal', 'total_amount', 'payable_amount', 'net_amount', 'bill_amount', 'total', 'net_total', 'amount'],
    Math.max(0, subtotal - discount)
  );

  // If mobile app stored a single-item sale directly on the sales row without an items array
  if (items.length === 0) {
    const topName = String(
      row.product_name ?? row.productName ?? row.item_name ?? row.itemName ?? row.product_title ?? ''
    ).trim();
    const topPid = row.product_id ?? row.productId ?? row.item_id ?? null;
    if (topName || topPid) {
      const topQty = roundStockQty(parseNumericQty(row.qty ?? row.quantity ?? row.pcs) ?? 1);
      const topPrice = pickMoneyFromRow(
        row,
        ['unit_price', 'unitPrice', 'selling_price', 'sell_price', 'sale_price', 'price', 'rate'],
        topQty > 0 ? roundMoney(grandTotal / topQty) : grandTotal
      );
      const topBuy = pickMoneyFromRow(
        row,
        ['purchase_price', 'purchasePrice', 'buy_price', 'cost_price', 'unit_cost', 'cost'],
        0
      );
      items = [
        {
          id: `${row.id ?? 'sale'}-item-0`,
          productId: topPid ? String(topPid) : null,
          name: topName || 'Item',
          brand: row.brand ?? '',
          model: row.model ?? '',
          variant: row.variant ?? '',
          unit: normalizeUnitValue(row.unit),
          qty: topQty,
          unitPrice: topPrice,
          purchasePrice: topBuy,
          totalPrice: grandTotal || roundMoney(topPrice * topQty),
        },
      ];
    }
  }

  // Ensure line items have totalPrice computed when missing
  items = items.map((it) => ({
    ...it,
    totalPrice: it.totalPrice > 0 ? it.totalPrice : roundMoney(it.unitPrice * it.qty),
  }));

  const itemsCost = items.reduce((s, it) => s + it.purchasePrice * it.qty, 0);
  const rawDue = pickMoneyFromRow(
    row,
    ['due_amount', 'dueAmount', 'due', 'balance_due', 'remaining_amount', 'credit_amount'],
    NaN
  );
  const rawPaid = pickMoneyFromRow(
    row,
    ['paid_amount', 'paidAmount', 'paid', 'cash_received', 'received_amount', 'amount_paid', 'cash_amount'],
    NaN
  );
  const statusStr = String(row.payment_status ?? row.paymentStatus ?? row.status ?? '').toLowerCase();
  const pm = String(row.payment_method ?? row.paymentMethod ?? row.payment_type ?? '').toLowerCase();
  const isCashOrWallet =
    pm === 'cash' ||
    pm === 'bkash' ||
    pm === 'nagad' ||
    pm === 'rocket' ||
    pm === 'bank' ||
    pm === 'card' ||
    pm === 'online';
  const isDueMethod = pm === 'due' || pm === 'credit' || pm === 'baki' || statusStr === 'due' || statusStr === 'unpaid';

  let paidAmount = Number.isFinite(rawPaid) ? rawPaid : 0;
  let dueAmount = Number.isFinite(rawDue) ? rawDue : 0;
  if (!Number.isFinite(rawPaid) && Number.isFinite(rawDue)) {
    paidAmount = Math.max(0, grandTotal - rawDue);
  } else if (Number.isFinite(rawPaid) && !Number.isFinite(rawDue)) {
    dueAmount = Math.max(0, grandTotal - rawPaid);
  } else if (dueAmount > 0 && paidAmount === 0 && grandTotal > dueAmount && !isDueMethod) {
    paidAmount = Math.max(0, grandTotal - dueAmount);
  } else if (paidAmount > 0 && dueAmount === 0 && paidAmount < grandTotal && statusStr !== 'paid') {
    dueAmount = Math.max(0, grandTotal - paidAmount);
  } else if (paidAmount === 0 && dueAmount === 0 && grandTotal > 0) {
    if (statusStr === 'paid' || (isCashOrWallet && !isDueMethod)) {
      paidAmount = grandTotal;
      dueAmount = 0;
    } else if (isDueMethod) {
      paidAmount = 0;
      dueAmount = grandTotal;
    }
  }

  const rawTotalCost = pickPreferredMoneyFromRow(row, ['total_cost', 'totalCost', 'cost_total', 'purchase_total'], NaN);
  const totalCost = Number.isFinite(rawTotalCost) && rawTotalCost > 0 ? rawTotalCost : itemsCost;
  const rawProfit = pickMoneyFromRow(row, ['profit', 'net_profit', 'gross_profit', 'total_profit'], NaN);
  const rawLoss = pickMoneyFromRow(row, ['loss', 'net_loss', 'total_loss'], NaN);
  let profit = 0;
  if (Number.isFinite(rawProfit) && (rawProfit !== 0 || totalCost <= 0)) {
    profit = rawProfit;
  } else if (Number.isFinite(rawLoss) && rawLoss > 0) {
    profit = -Math.abs(rawLoss);
  } else if (grandTotal > 0 && totalCost > 0) {
    profit = roundMoney(grandTotal - totalCost);
  }

  return {
    id: String(row.id ?? crypto.randomUUID()),
    invoiceNo: String(
      row.invoice_no ?? row.invoiceNo ?? row.invoice_number ?? row.memo_no ?? row.bill_no ?? `HN-${String(row.id).slice(0, 6)}`
    ),
    saleDate: toLocalISODate(
      row.sale_date ?? row.saleDate ?? row.invoice_date ?? row.order_date ?? row.date ?? row.created_at
    ),
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
    customerId: row.customer_id ?? row.customerId ?? null,
    customerName:
      row.customer_name ?? row.customerName ?? row.buyer_name ?? row.client_name ?? row.party_name ?? row.customer ?? 'Walk-in Customer',
    customerPhone: row.customer_phone ?? row.customerPhone ?? row.buyer_phone ?? row.phone ?? '',
    customerAddress: row.customer_address ?? row.customerAddress ?? '',
    items,
    subtotal,
    discount,
    grandTotal,
    paidAmount,
    dueAmount,
    paymentMethod: String(row.payment_method ?? row.paymentMethod ?? row.payment_type ?? 'CASH').toUpperCase() as any,
    totalCost,
    profit,
    salesmanId: row.salesman_id ?? row.salesmanId ?? null,
    salesmanName: row.salesman_name ?? row.salesmanName ?? '',
    notes: row.notes || '',
  };
}

export function toSaleRow(
  s: SaleInvoice,
  userId?: string,
  businessId?: string,
  tableName = 'sales'
): Record<string, any> {
  const row: Record<string, any> = {
    id: ensureUuid(s.id),
    invoice_no: s.invoiceNo,
    sale_date: s.saleDate,
    created_at: s.createdAt,
    customer_id: isUuid(s.customerId) ? s.customerId : null,
    customer_name: s.customerName,
    customer_phone: s.customerPhone,
    customer_address: s.customerAddress || '',
    items: s.items,
    subtotal: s.subtotal,
    discount: s.discount,
    grand_total: s.grandTotal,
    paid_amount: s.paidAmount,
    due_amount: s.dueAmount,
    payment_method: s.paymentMethod,
    total_cost: s.totalCost,
    profit: s.profit,
    salesman_id: isUuid(s.salesmanId) ? s.salesmanId : null,
    salesman_name: s.salesmanName || null,
    notes: s.notes || null,
  };

  // Map common mobile schema aliases when discovered on sales table
  const cols = discoveredColumnsCache.get(tableName);
  if (cols && cols.size > 0) {
    if (!cols.has('invoice_no')) {
      if (cols.has('invoice_number')) row.invoice_number = s.invoiceNo;
      else if (cols.has('memo_no')) row.memo_no = s.invoiceNo;
    }
    if (!cols.has('sale_date') && cols.has('date')) {
      row.date = s.saleDate;
    }
    if (!cols.has('grand_total')) {
      if (cols.has('total_amount')) row.total_amount = s.grandTotal;
      else if (cols.has('total')) row.total = s.grandTotal;
    }
    if (!cols.has('paid_amount') && cols.has('paid')) {
      row.paid = s.paidAmount;
    }
    if (!cols.has('due_amount') && cols.has('due')) {
      row.due = s.dueAmount;
    }
    if (!cols.has('payment_method') && cols.has('payment_type')) {
      row.payment_type = s.paymentMethod;
    }
    if (!cols.has('profit') && cols.has('net_profit')) {
      row.net_profit = s.profit;
    }
  }

  const effectiveBiz = isUuid(businessId) ? businessId : resolvedBusinessIdCache;
  if (effectiveBiz) {
    row.business_id = effectiveBiz;
  }
  if (userId) row.user_id = userId;
  return row;
}

export function normalizeCustomerRow(row: Record<string, any>): Customer {
  return {
    id: String(row.id ?? generateUuid()),
    name: row.name ?? row.customer_name ?? row.client_name ?? row.party_name ?? 'Customer',
    phone: row.phone ?? row.mobile ?? row.customer_phone ?? row.contact ?? '',
    address: row.address ?? row.customer_address ?? '',
    totalPurchases: pickMoneyFromRow(row, ['total_purchases', 'totalPurchases', 'total_spent', 'total_sales', 'total_bill']),
    totalDue: pickMoneyFromRow(row, [
      'total_due',
      'totalDue',
      'due',
      'due_amount',
      'balance_due',
      'customer_due',
      'total_baki',
      'baki',
      'credit_balance',
      'pending_amount',
      'payable_due',
      'balance',
    ]),
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
  };
}

export function toCustomerRow(
  c: Customer,
  userId?: string,
  businessId?: string
): Record<string, any> {
  const row: Record<string, any> = {
    id: ensureUuid(c.id),
    name: c.name,
    phone: c.phone,
    address: c.address || '',
    total_purchases: c.totalPurchases,
    total_due: c.totalDue,
    created_at: c.createdAt,
  };
  const effectiveBiz = isUuid(businessId) ? businessId : resolvedBusinessIdCache;
  if (effectiveBiz) row.business_id = effectiveBiz;
  if (userId) row.user_id = userId;
  return row;
}

export function normalizeSalesmanRow(row: Record<string, any>): Salesman {
  return {
    id: String(row.id ?? generateUuid()),
    name: row.name ?? row.salesman_name ?? 'Salesman',
    phone: row.phone ?? row.mobile ?? '',
    password: row.password ?? '',
    active: row.active !== undefined ? Boolean(row.active) : true,
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
  };
}

export function toSalesmanRow(
  s: Salesman,
  userId?: string,
  businessId?: string
): Record<string, any> {
  const row: Record<string, any> = {
    id: ensureUuid(s.id),
    name: s.name,
    phone: s.phone,
    password: s.password,
    active: s.active,
    created_at: s.createdAt,
  };
  const effectiveBiz = isUuid(businessId) ? businessId : resolvedBusinessIdCache;
  if (effectiveBiz) row.business_id = effectiveBiz;
  if (userId) row.user_id = userId;
  return row;
}

export function normalizeShopSettingsRow(row: Record<string, any>): ShopSettings {
  return {
    shopName: row.shop_name ?? row.shopName ?? '',
    phone: row.phone ?? '',
    address: row.address ?? '',
    brandAppName: '',
    logoText: row.logo_text ?? row.logoText ?? '',
    logoUrl: row.logo_url ?? row.logoUrl ?? '',
    currencySymbol: row.currency_symbol ?? row.currencySymbol ?? '৳',
    lowStockDefault: Number(row.low_stock_default ?? row.lowStockDefault ?? 5),
  };
}

export function normalizeExpenseRow(row: Record<string, any>): Expense {
  return {
    id: String(row.id ?? generateUuid()),
    expenseDate: toLocalISODate(row.expense_date ?? row.expenseDate ?? row.date ?? row.created_at),
    name: String(row.name ?? row.title ?? row.expense_name ?? 'Expense'),
    category: (String(row.category ?? 'other').toLowerCase() as ExpenseCategory) || 'other',
    description: row.description ?? row.notes ?? '',
    amount: roundMoney(pickMoneyFromRow(row, ['amount', 'total', 'cost', 'expense_amount'])),
    paymentMethod: (String(row.payment_method ?? row.paymentMethod ?? 'CASH').toUpperCase() as any) || 'CASH',
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? row.updatedAt,
  };
}

export function toExpenseRow(
  e: Expense,
  userId?: string,
  businessId?: string,
  tableName = 'expenses'
): Record<string, any> {
  const rawMethod = String(e.paymentMethod || 'CASH').trim();
  const style = discoveredPaymentStyleCache.get(tableName);
  const formattedMethod =
    style === 'lower'
      ? rawMethod.toLowerCase()
      : style === 'title'
      ? rawMethod.charAt(0).toUpperCase() + rawMethod.slice(1).toLowerCase()
      : rawMethod;

  const row: Record<string, any> = {
    id: ensureUuid(e.id),
    expense_date: e.expenseDate,
    name: e.name,
    category: e.category || 'other',
    description: e.description || '',
    amount: roundMoney(e.amount),
    payment_method: formattedMethod,
    created_at: e.createdAt,
    updated_at: new Date().toISOString(),
  };

  const cols = discoveredColumnsCache.get(tableName);
  if (cols && cols.size > 0) {
    if (!cols.has('name')) {
      if (cols.has('title')) row.title = e.name;
      else if (cols.has('expense_name')) row.expense_name = e.name;
    }
    if (!cols.has('expense_date') && cols.has('date')) {
      row.date = e.expenseDate;
    }
    if (!cols.has('description') && cols.has('notes')) {
      row.notes = e.description || '';
    }
    if (!cols.has('amount') && cols.has('total')) {
      row.total = roundMoney(e.amount);
    }
  }

  const effectiveBiz = isUuid(businessId) ? businessId : resolvedBusinessIdCache;
  if (effectiveBiz) row.business_id = effectiveBiz;
  if (userId) row.user_id = userId;
  return row;
}

export function normalizeStockInvoiceRow(row: Record<string, any>): StockInvoice {
  const rawItems = parseJsonArray<any>(row.items ?? row.purchase_items ?? row.products);
  const items: StockPurchaseItem[] = rawItems.map((it, idx) => {
    const qty = roundStockQty(Number(it.qty ?? it.quantity ?? 1));
    // Strictly prioritize purchase/buy/cost price over generic unit_price (which mobile often maps to selling price)
    const explicitBuyPrice = pickMoneyFromRow(
      it,
      [
        'purchase_price',
        'purchasePrice',
        'buy_price',
        'buying_price',
        'cost_price',
        'unit_cost',
        'purchase_rate',
        'buy_rate',
        'cost_rate',
        'cost',
      ],
      NaN
    );
    const fallbackUnitPrice = pickMoneyFromRow(it, ['unitPrice', 'unit_price', 'rate', 'price'], 0);
    const buyUnitPrice = roundMoney(
      Number.isFinite(explicitBuyPrice) && explicitBuyPrice > 0 ? explicitBuyPrice : fallbackUnitPrice
    );
    const rawLineTotal = roundMoney(Number(it.totalPrice ?? it.total_price ?? it.total ?? 0));
    const totalPrice =
      Number.isFinite(explicitBuyPrice) && explicitBuyPrice > 0
        ? roundMoney(buyUnitPrice * qty)
        : rawLineTotal > 0
        ? rawLineTotal
        : roundMoney(buyUnitPrice * qty);

    return {
      id: String(it.id ?? `sitem-${idx}`),
      productId: String(it.productId ?? it.product_id ?? ''),
      productName: String(it.productName ?? it.product_name ?? it.name ?? 'Product'),
      sku: it.sku ?? '',
      brand: it.brand ?? '',
      model: it.model ?? '',
      color: Array.isArray(it.colors) ? it.colors.join(', ') : String(it.color ?? it.colour ?? ''),
      ram: it.ram ?? '',
      rom: it.rom ?? '',
      imeiOrSerial: it.imeiOrSerial ?? it.imei_or_serial ?? it.imei ?? it.serial ?? '',
      unit: normalizeUnitValue(it.unit),
      qty,
      unitPrice: buyUnitPrice,
      totalPrice,
    };
  });

  const itemsTotalFallback = items.reduce((s, it) => s + (it.totalPrice || it.unitPrice * it.qty), 0);
  const explicitPurchaseTotal = pickMoneyFromRow(
    row,
    ['purchase_amount', 'total_cost', 'cost_total', 'cost'],
    NaN
  );
  const totalAmount = roundMoney(
    Number.isFinite(explicitPurchaseTotal) && explicitPurchaseTotal > 0
      ? explicitPurchaseTotal
      : pickMoneyFromRow(
          row,
          [
            'total_amount',
            'totalAmount',
            'grand_total',
            'payable_amount',
            'net_amount',
            'bill_amount',
            'subtotal',
            'total',
            'amount',
          ],
          itemsTotalFallback
        )
  );
  const discountVal = roundMoney(Number(row.discount ?? 0));
  const netItemsTotal = Math.max(0, roundMoney(itemsTotalFallback - discountVal));
  const matchesDiscountedItems =
    discountVal > 0 && totalAmount > 0 && Math.abs(netItemsTotal - totalAmount) < 1;
  const effectiveTotalAmount =
    Number.isFinite(explicitPurchaseTotal) && explicitPurchaseTotal > 0
      ? totalAmount
      : matchesDiscountedItems
      ? totalAmount
      : itemsTotalFallback > 0
      ? roundMoney(itemsTotalFallback)
      : totalAmount;
  const paidAmount = roundMoney(pickMoneyFromRow(row, ['paid_amount', 'paidAmount', 'paid', 'amount_paid']));
  const dueAmount = roundMoney(
    pickMoneyFromRow(row, ['due_amount', 'dueAmount', 'due', 'balance_due'], Math.max(0, effectiveTotalAmount - paidAmount))
  );
  const rawStatus = String(row.payment_status ?? row.paymentStatus ?? '').toLowerCase();
  const paymentStatus: InvoicePaymentStatus =
    rawStatus === 'paid' || rawStatus === 'partial' || rawStatus === 'due'
      ? (rawStatus as InvoicePaymentStatus)
      : dueAmount <= 0
      ? 'paid'
      : paidAmount > 0
      ? 'partial'
      : 'due';

  return {
    id: String(row.id ?? generateUuid()),
    invoiceNo: String(row.invoice_no ?? row.invoiceNo ?? `PUR-${String(row.id).slice(0, 6)}`),
    purchaseDate: toLocalISODate(row.purchase_date ?? row.purchaseDate ?? row.date ?? row.created_at),
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
    supplierName: String(row.supplier_name ?? row.supplierName ?? 'Supplier'),
    supplierPhone: String(row.supplier_phone ?? row.supplierPhone ?? ''),
    supplierAddress: String(row.supplier_address ?? row.supplierAddress ?? ''),
    items,
    subtotal: roundMoney(Number(row.subtotal ?? effectiveTotalAmount)),
    discount: roundMoney(Number(row.discount ?? 0)),
    totalAmount: effectiveTotalAmount,
    paidAmount,
    dueAmount,
    paymentStatus,
    paymentMethod: (String(row.payment_method ?? row.paymentMethod ?? 'CASH').toUpperCase() as any) || 'CASH',
    notes: row.notes || '',
  };
}

export function toStockInvoiceRow(
  inv: StockInvoice,
  userId?: string,
  businessId?: string
): Record<string, any> {
  const row: Record<string, any> = {
    id: ensureUuid(inv.id),
    invoice_no: inv.invoiceNo,
    purchase_date: inv.purchaseDate,
    supplier_name: inv.supplierName,
    supplier_phone: inv.supplierPhone || '',
    supplier_address: inv.supplierAddress || '',
    items: inv.items.map((it) => ({
      ...it,
      unitPrice: roundMoney(it.unitPrice),
      purchase_price: roundMoney(it.unitPrice),
      totalPrice: roundMoney(it.totalPrice || it.unitPrice * it.qty),
      total_price: roundMoney(it.totalPrice || it.unitPrice * it.qty),
    })),
    subtotal: roundMoney(inv.subtotal),
    discount: roundMoney(inv.discount),
    total_amount: roundMoney(inv.totalAmount),
    paid_amount: roundMoney(inv.paidAmount),
    due_amount: roundMoney(inv.dueAmount),
    payment_status: inv.paymentStatus,
    payment_method: inv.paymentMethod || 'CASH',
    notes: inv.notes || '',
    created_at: inv.createdAt,
  };
  const effectiveBiz = isUuid(businessId) ? businessId : resolvedBusinessIdCache;
  if (effectiveBiz) row.business_id = effectiveBiz;
  if (userId) row.user_id = userId;
  return row;
}

// Module-level caches for discovered columns, types, tables, constraints, and tenant/business IDs
const discoveredColumnsCache = new Map<string, Set<string>>();
const discoveredColumnTypesCache = new Map<string, Map<string, { type?: string; format?: string }>>();
const discoveredTablesListCache = new Set<string>();
const schemaLoadedForProject = new Set<string>();
const inFlightSchemaMap = new Map<string, Promise<void>>();
const missingColumnsCache = new Map<string, Set<string>>();
const discoveredConstraintSamplesCache = new Map<string, Map<string, string[]>>();
const discoveredPaymentStyleCache = new Map<string, 'lower' | 'upper' | 'title'>();
let resolvedBusinessIdCache: string | null = null;
let lastAuthenticatedUserId: string | null = null;
const resolvedTenantIdsCache: {
  business_id?: string;
  shop_id?: string;
  store_id?: string;
  company_id?: string;
  tenant_id?: string;
  owner_id?: string;
  user_id?: string;
} = {};

export function clearSupabaseTenantCache() {
  resolvedBusinessIdCache = null;
  lastAuthenticatedUserId = null;
  delete resolvedTenantIdsCache.business_id;
  delete resolvedTenantIdsCache.shop_id;
  delete resolvedTenantIdsCache.store_id;
  delete resolvedTenantIdsCache.company_id;
  delete resolvedTenantIdsCache.tenant_id;
  delete resolvedTenantIdsCache.owner_id;
  delete resolvedTenantIdsCache.user_id;
  inFlightFetchMap.clear();
}

export function setResolvedBusinessId(businessId?: string | null) {
  if (businessId && isUuid(businessId)) {
    const clean = businessId.trim();
    resolvedBusinessIdCache = clean;
    resolvedTenantIdsCache.business_id = clean;
  }
}

async function ensureSchemaDiscovered(config?: SupabaseConfig | null): Promise<void> {
  if (!config?.projectUrl || !config?.publishableKey) return;
  const cleanUrl = normalizeSupabaseUrl(config.projectUrl);
  const cleanKey = normalizeSupabaseKey(config.publishableKey);
  if (!cleanUrl || !cleanKey) return;
  const sig = `${cleanUrl}::${cleanKey}`;
  if (schemaLoadedForProject.has(sig)) return;

  const existing = inFlightSchemaMap.get(sig);
  if (existing) return existing;

  const p = (async () => {
    try {
      await inspectSupabaseSchema(cleanUrl, cleanKey);
    } catch {
      // ignore if OpenAPI is restricted
    }
  })();

  inFlightSchemaMap.set(sig, p);
  try {
    await p;
  } finally {
    inFlightSchemaMap.delete(sig);
  }
}

async function ensureSchemaForClient(client: SupabaseClient): Promise<void> {
  const cfg = clientConfigMap.get(client);
  if (cfg) {
    await ensureSchemaDiscovered(cfg);
  }
}

function captureTenantIdsFromRow(row: any, tableName?: string, targetUserId?: string) {
  if (!row || typeof row !== 'object') return;
  if (targetUserId) {
    const rowOwners = [row.user_id, row.owner_id, row.uid].filter((v) => v !== undefined && v !== null && v !== '');
    if (rowOwners.length > 0 && !rowOwners.some((v) => String(v) === String(targetUserId))) {
      return;
    }
  }
  const biz = extractBusinessIdFromRow(row, tableName);
  if (biz && !resolvedTenantIdsCache.business_id) {
    resolvedTenantIdsCache.business_id = biz;
    if (!resolvedBusinessIdCache) resolvedBusinessIdCache = biz;
  }
  if (isUuid(row.shop_id) && !resolvedTenantIdsCache.shop_id) {
    resolvedTenantIdsCache.shop_id = String(row.shop_id).trim();
  } else if (tableName && ['shops', 'shop', 'shop_settings'].includes(tableName.toLowerCase()) && isUuid(row.id) && !resolvedTenantIdsCache.shop_id) {
    resolvedTenantIdsCache.shop_id = String(row.id).trim();
  }
  if (isUuid(row.store_id) && !resolvedTenantIdsCache.store_id) {
    resolvedTenantIdsCache.store_id = String(row.store_id).trim();
  }
  if (isUuid(row.company_id) && !resolvedTenantIdsCache.company_id) {
    resolvedTenantIdsCache.company_id = String(row.company_id).trim();
  }
  if (isUuid(row.tenant_id) && !resolvedTenantIdsCache.tenant_id) {
    resolvedTenantIdsCache.tenant_id = String(row.tenant_id).trim();
  }
  if (isUuid(row.owner_id) && !resolvedTenantIdsCache.owner_id) {
    resolvedTenantIdsCache.owner_id = String(row.owner_id).trim();
  }
  if (isUuid(row.user_id) && !resolvedTenantIdsCache.user_id) {
    resolvedTenantIdsCache.user_id = String(row.user_id).trim();
  }
}

function extractBusinessIdFromRow(row: any, tableName?: string): string | null {
  if (!row || typeof row !== 'object') return null;
  const direct = row.business_id ?? row.businessId;
  if (isUuid(direct)) return String(direct).trim();
  if (
    tableName &&
    ['businesses', 'business', 'shops', 'shop'].includes(tableName.toLowerCase()) &&
    isUuid(row.id)
  ) {
    return String(row.id).trim();
  }
  return null;
}

async function resolveBusinessIdFromClient(
  client: SupabaseClient,
  fallbackUserId?: unknown
): Promise<string | null> {
  if (resolvedBusinessIdCache && isUuid(resolvedBusinessIdCache)) {
    return resolvedBusinessIdCache;
  }

  let authUid: string | null = isUuid(fallbackUserId) ? String(fallbackUserId).trim() : null;
  try {
    const sessRes = await client.auth.getSession();
    const user = sessRes.data?.session?.user;
    if (user) {
      if (!authUid && isUuid(user.id)) authUid = user.id;
      const metaBiz =
        user.user_metadata?.business_id ??
        user.user_metadata?.businessId ??
        user.user_metadata?.shop_id;
      if (isUuid(metaBiz)) {
        const clean = String(metaBiz).trim();
        resolvedBusinessIdCache = clean;
        resolvedTenantIdsCache.business_id = clean;
        return clean;
      }
    }
  } catch {
    // ignore
  }

  await ensureSchemaForClient(client);

  // Only query candidate tables that actually exist if schema is discovered
  const rawCandidates = [
    'businesses',
    'business',
    'business_members',
    'business_users',
    'profiles',
    'users',
    'shops',
    'shop_settings',
    'products',
    'sales',
    'customers',
  ];
  const candidateTables =
    discoveredTablesListCache.size > 0
      ? rawCandidates.filter((t) => discoveredTablesListCache.has(t))
      : rawCandidates;

  const probeOneTable = async (tbl: string): Promise<string | null> => {
    try {
      // Strictly require an authenticated user ID — never probe arbitrary rows
      if (!authUid) return null;
      const rows = await safeQueryScopedRows(client, tbl, [{ col: 'user_id', val: authUid }, { col: 'owner_id', val: authUid }, { col: 'id', val: authUid }, { col: 'created_by', val: authUid }], 5);
      if (rows.length > 0) {
        for (const r of rows) {
          captureTenantIdsFromRow(r, tbl, authUid);
          const found = extractBusinessIdFromRow(r, tbl);
          if (found) return found;
        }
      }
    } catch {
      // ignore missing table or permission error
    }
    return null;
  };

  // Run all probes in parallel so resolving takes 1 round-trip instead of 22 sequential requests
  const results = await Promise.all(candidateTables.map(probeOneTable));
  const found = results.find((r): r is string => Boolean(r));
  if (found) {
    resolvedBusinessIdCache = found;
    resolvedTenantIdsCache.business_id = found;
    return found;
  }

  return null;
}

function filterPayloadToDiscoveredColumns(tableName: string, payload: Record<string, any>) {
  const knownCols = discoveredColumnsCache.get(tableName);
  if (knownCols && knownCols.size > 0) {
    Object.keys(payload).forEach((k) => {
      if (!knownCols.has(k)) {
        delete payload[k];
      }
    });
  }
  const knownMissing = missingColumnsCache.get(tableName);
  if (knownMissing) {
    knownMissing.forEach((col) => {
      if (col in payload) delete payload[col];
    });
  }
}

function buildCheckConstraintCandidates(
  tableName: string,
  col: string,
  currentVal: unknown
): (string | null)[] {
  const candidates: (string | null)[] = [];
  const add = (v: string | null) => {
    if (!candidates.includes(v)) candidates.push(v);
  };

  // Prioritize real values already stored in this Supabase table
  const samples = discoveredConstraintSamplesCache.get(tableName)?.get(col) || [];
  samples.forEach((s) => add(s));

  const raw = String(currentVal ?? '').trim();
  const low = raw.toLowerCase();

  if (col === 'payment_method' || col === 'payment_type') {
    if (low) {
      add(low);
      add(low === 'bkash' ? 'bKash' : low.charAt(0).toUpperCase() + low.slice(1));
      add(low.toUpperCase());
    }
    if (low === 'bkash' || low === 'nagad') {
      [
        'bkash',
        'nagad',
        'mobile_banking',
        'mobile',
        'mfs',
        'online',
        'digital',
        'wallet',
        'bKash',
        'Nagad',
        'Mobile Banking',
        'MOBILE_BANKING',
        'MOBILE',
      ].forEach(add);
    } else if (low === 'card') {
      ['card', 'Card', 'pos', 'bank', 'bank_card', 'debit_card', 'credit_card'].forEach(add);
    } else if (low === 'bank') {
      ['bank', 'Bank', 'bank_transfer', 'transfer', 'cheque', 'online'].forEach(add);
    } else if (low === 'due') {
      ['due', 'Due', 'credit', 'unpaid', 'payable'].forEach(add);
    }
    [
      'cash',
      'Cash',
      'CASH',
      'bank',
      'Bank',
      'bkash',
      'bKash',
      'nagad',
      'card',
      'mobile_banking',
      'mobile',
      'online',
      'other',
      'Other',
      'OTHER',
      null,
    ].forEach(add);
    return candidates;
  }

  if (col === 'category') {
    if (low) {
      add(low);
      add(low.charAt(0).toUpperCase() + low.slice(1));
      add(low.toUpperCase());
    }
    [
      'other',
      'Other',
      'OTHER',
      'general',
      'General',
      'misc',
      'miscellaneous',
      'rent',
      'utilities',
      'utility',
      'salary',
      'transport',
      'maintenance',
      'marketing',
      'stock',
      'purchase',
      'supplies',
      'operational',
      null,
    ].forEach(add);
    return candidates;
  }

  if (col === 'payment_status' || col === 'status') {
    [
      'paid',
      'Paid',
      'PAID',
      'partial',
      'Partial',
      'due',
      'Due',
      'unpaid',
      'pending',
      'completed',
      null,
    ].forEach(add);
    return candidates;
  }

  if (low) {
    add(low);
    add(low.charAt(0).toUpperCase() + low.slice(1));
    add(low.toUpperCase());
  }
  add('other');
  add(null);
  return candidates;
}

// Automatically maps aliases, strips unknown columns, injects tenant IDs, & handles NOT-NULL/CHECK/missing qty cols
export async function smartUpsertRow(
  client: SupabaseClient,
  tableName: string,
  row: Record<string, any>
): Promise<{ error: { message: string } | null; savedId?: string }> {
  // Ensure OpenAPI column definitions are discovered before the first upsert so we sync in 1 HTTP call
  await ensureSchemaForClient(client);

  const payload: Record<string, any> = { ...row };
  const intendedQty =
    'stock_qty' in row && typeof row.stock_qty === 'number'
      ? Math.max(0, roundStockQty(row.stock_qty))
      : null;

  const cols = discoveredColumnsCache.get(tableName);
  const colTypes = discoveredColumnTypesCache.get(tableName);

  // If toProductRow ran before schema discovery completed, hydrate newly discovered quantity/alias/tenant columns now
  if (cols && cols.size > 0) {
    if (intendedQty !== null) {
      const hasDecimalCol = STOCK_QTY_KEYS.some(
        (k) => cols.has(k) && colTypes?.get(k)?.type && colTypes.get(k)?.type !== 'integer'
      );
      for (const k of STOCK_QTY_KEYS) {
        if (!cols.has(k)) continue;
        const t = colTypes?.get(k)?.type;
        if (t === 'boolean') payload[k] = intendedQty > 0;
        else if (t === 'integer' && !Number.isInteger(intendedQty) && hasDecimalCol) payload[k] = Math.round(intendedQty);
        else payload[k] = intendedQty;
      }
    }
    if (row.name !== undefined) {
      for (const k of ['name', 'product_name', 'title', 'item_name']) {
        if (cols.has(k) && payload[k] === undefined) payload[k] = row.name;
      }
    }
    if (row.selling_price !== undefined) {
      for (const k of ['selling_price', 'sellingPrice', 'sell_price', 'sale_price', 'price', 'unit_price']) {
        if (cols.has(k) && payload[k] === undefined) payload[k] = row.selling_price;
      }
    }
    if (row.purchase_price !== undefined) {
      for (const k of ['purchase_price', 'purchasePrice', 'buy_price', 'buying_price', 'cost_price', 'cost']) {
        if (cols.has(k) && payload[k] === undefined) payload[k] = row.purchase_price;
      }
    }
    if (row.brand !== undefined) {
      for (const k of ['brand', 'brand_name', 'company', 'company_name']) {
        if (cols.has(k) && payload[k] === undefined) payload[k] = row.brand;
      }
    }
    if (row.model !== undefined) {
      for (const k of ['model', 'model_name']) {
        if (cols.has(k) && payload[k] === undefined) payload[k] = row.model;
      }
    }
    if (cols.has('is_active') && colTypes?.get('is_active')?.type === 'boolean' && payload.is_active === undefined) {
      payload.is_active = true;
    }
    if (cols.has('active') && colTypes?.get('active')?.type === 'boolean' && payload.active === undefined) {
      payload.active = true;
    }
    if (cols.has('is_deleted') && colTypes?.get('is_deleted')?.type === 'boolean' && payload.is_deleted === undefined) {
      payload.is_deleted = false;
    }
  }

  filterPayloadToDiscoveredColumns(tableName, payload);

  // Ensure auth user_id & all expected tenant columns (business_id, shop_id, owner_id, store_id) are populated
  try {
    const sessRes = await client.auth.getSession();
    const authUid = sessRes.data?.session?.user?.id || resolvedTenantIdsCache.user_id;
    if (authUid && (!payload.user_id || !isUuid(payload.user_id))) {
      if (!cols || cols.has('user_id')) {
        payload.user_id = authUid;
      }
    }
    const needsBiz =
      !payload.business_id ||
      !isUuid(payload.business_id) ||
      (cols?.has('shop_id') && !payload.shop_id) ||
      (cols?.has('store_id') && !payload.store_id);
    if (needsBiz && (!cols || cols.has('business_id') || cols.has('shop_id') || cols.has('store_id'))) {
      const bizId =
        (isUuid(payload.business_id) ? payload.business_id : null) ||
        resolvedBusinessIdCache ||
        (await resolveBusinessIdFromClient(client, authUid));
      if (bizId) {
        if (!cols || cols.has('business_id')) payload.business_id = bizId;
        if (cols?.has('shop_id') && !payload.shop_id) payload.shop_id = resolvedTenantIdsCache.shop_id || bizId;
        if (cols?.has('store_id') && !payload.store_id) payload.store_id = resolvedTenantIdsCache.store_id || bizId;
      }
    }
    if (cols?.has('owner_id') && !payload.owner_id) {
      const ownerUid = resolvedTenantIdsCache.owner_id || (isUuid(authUid) ? authUid : null);
      if (ownerUid) payload.owner_id = ownerUid;
    }
    if (cols?.has('created_by') && !payload.created_by && isUuid(authUid)) {
      payload.created_by = authUid;
    }
  } catch {
    // ignore
  }

  const triedConstraintValues = new Map<string, Set<string>>();
  const triedQtyFallbackCols = new Set<string>(
    Object.keys(payload).filter((k) => STOCK_QTY_KEYS.includes(k))
  );
  let adaptedPaymentMethod = false;

  for (let attempt = 0; attempt < 30; attempt++) {
    const { error } = await client.from(tableName).upsert(payload);
    if (!error) {
      if (adaptedPaymentMethod && typeof payload.payment_method === 'string' && payload.payment_method) {
        const val = payload.payment_method;
        if (val === val.toLowerCase()) discoveredPaymentStyleCache.set(tableName, 'lower');
        else if (val === val.toUpperCase()) discoveredPaymentStyleCache.set(tableName, 'upper');
        else discoveredPaymentStyleCache.set(tableName, 'title');
      }
      // Remember the working quantity column if schema discovery wasn't available
      if (intendedQty !== null) {
        const activeQtyCol = Object.keys(payload).find((k) => STOCK_QTY_KEYS.includes(k));
        if (activeQtyCol) {
          let known = discoveredColumnsCache.get(tableName);
          if (!known) {
            known = new Set<string>(Object.keys(payload));
            discoveredColumnsCache.set(tableName, known);
          } else {
            known.add(activeQtyCol);
          }
        }
      }
      return { error: null, savedId: payload.id ? String(payload.id) : undefined };
    }

    const colMatch =
      error.message.match(/Could not find the '([^']+)' column/i) ||
      error.message.match(/column "([^"]+)" of relation/i);
    if (colMatch && colMatch[1] && colMatch[1] in payload) {
      const missingCol = colMatch[1];
      let set = missingColumnsCache.get(tableName);
      if (!set) {
        set = new Set<string>();
        missingColumnsCache.set(tableName, set);
      }
      set.add(missingCol);
      delete payload[missingCol];

      // CRITICAL: Never strip the only quantity column and silently insert 0!
      // Rotate to the next quantity column alias if schema wasn't discovered via OpenAPI.
      if (intendedQty !== null && STOCK_QTY_KEYS.includes(missingCol)) {
        const stillHasQtyCol = Object.keys(payload).some((k) => STOCK_QTY_KEYS.includes(k));
        if (!stillHasQtyCol) {
          const nextQtyCol = STOCK_QTY_KEYS.find(
            (k) => k !== 'in_stock' && !triedQtyFallbackCols.has(k) && !set!.has(k)
          );
          if (nextQtyCol) {
            triedQtyFallbackCols.add(nextQtyCol);
            payload[nextQtyCol] = intendedQty;
          }
        }
      }
      continue;
    }

    // Handle integer column mismatch on decimals (round mirror int col or surface clear SQL notice)
    if (
      error.message.toLowerCase().includes('invalid input syntax for type integer') &&
      intendedQty !== null &&
      !Number.isInteger(intendedQty)
    ) {
      const valMatch = error.message.match(/integer:\s*"([^"]+)"/i);
      if (valMatch && !Number.isInteger(Number(valMatch[1]))) {
        const qtyColsInPayload = Object.keys(payload).filter(
          (k) => STOCK_QTY_KEYS.includes(k) && typeof payload[k] === 'number' && !Number.isInteger(payload[k])
        );
        if (qtyColsInPayload.length > 1) {
          // Keep stock_qty decimal if it's numeric, round secondary legacy column
          payload[qtyColsInPayload[qtyColsInPayload.length - 1]] = Math.round(intendedQty);
          continue;
        }
        return {
          error: {
            message:
              'দশমিক পরিমাণ সেভ করতে Supabase SQL Editor-এ একবার আপগ্রেড SQL রান করুন (stock_qty integer -> numeric)।',
          },
        };
      }
    }

    // Auto-recover from NOT NULL constraint violations (e.g. business_id, shop_id, owner_id, user_id, title, date)
    const notNullMatch = error.message.match(
      /null value in column "([^"]+)" of relation/i
    );
    if (notNullMatch && notNullMatch[1]) {
      const col = notNullMatch[1];
      let resolvedValue: any = undefined;

      if (col === 'business_id' || col === 'shop_id' || col === 'store_id' || col === 'company_id' || col === 'tenant_id') {
        resolvedValue = await resolveBusinessIdFromClient(client, payload.user_id);
        if (!resolvedValue && isUuid(payload.user_id)) {
          resolvedValue = payload.user_id;
        }
      } else if (col === 'user_id' || col === 'owner_id' || col === 'created_by') {
        if (isUuid(payload.user_id)) {
          resolvedValue = payload.user_id;
        } else {
          const sessRes = await client.auth.getSession();
          const uid = sessRes.data?.session?.user?.id;
          if (uid) resolvedValue = uid;
        }
      } else if (col === 'date') {
        resolvedValue = payload.sale_date || payload.expense_date || payload.purchase_date || String(payload.created_at || '').slice(0, 10);
      } else if (col === 'sale_date' && payload.created_at) {
        resolvedValue = String(payload.created_at).slice(0, 10);
      } else if (col === 'expense_date') {
        resolvedValue = payload.date || String(payload.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
      } else if ((col === 'title' || col === 'expense_name' || col === 'product_name' || col === 'item_name') && payload.name) {
        resolvedValue = payload.name;
      } else if (col === 'name' && (payload.title || payload.expense_name || payload.product_name)) {
        resolvedValue = payload.title || payload.expense_name || payload.product_name;
      } else if ((col === 'total' || col === 'total_amount') && (payload.grand_total !== undefined || payload.amount !== undefined)) {
        resolvedValue = payload.grand_total ?? payload.amount;
      } else if ((col === 'price' || col === 'sell_price' || col === 'selling_price') && (payload.selling_price ?? payload.price ?? payload.sell_price) !== undefined) {
        resolvedValue = payload.selling_price ?? payload.price ?? payload.sell_price ?? 0;
      } else if ((col === 'cost' || col === 'buy_price' || col === 'purchase_price') && (payload.purchase_price ?? payload.cost ?? payload.buy_price) !== undefined) {
        resolvedValue = payload.purchase_price ?? payload.cost ?? payload.buy_price ?? 0;
      } else if (STOCK_QTY_KEYS.includes(col) && intendedQty !== null) {
        resolvedValue = intendedQty;
      } else if (col === 'invoice_number' && payload.invoice_no) {
        resolvedValue = payload.invoice_no;
      } else if (col === 'payment_type' && payload.payment_method) {
        resolvedValue = payload.payment_method;
      } else if (col === 'payment_method') {
        resolvedValue = 'cash';
      } else if (col === 'category') {
        resolvedValue = 'other';
      }

      if (resolvedValue !== undefined && resolvedValue !== null && payload[col] !== resolvedValue) {
        payload[col] = resolvedValue;
        continue;
      }
    }

    // Auto-recover from CHECK constraint violations (e.g. expenses_payment_method_check, expenses_category_check)
    const checkMatch = error.message.match(/violates check constraint "([^"]+)"/i);
    if (checkMatch && checkMatch[1]) {
      const constraintName = checkMatch[1].toLowerCase();
      const tblLower = tableName.toLowerCase();
      let targetCol = '';

      if (constraintName.includes('payment_method')) targetCol = 'payment_method';
      else if (constraintName.includes('payment_type')) targetCol = 'payment_type';
      else if (constraintName.includes('payment_status')) targetCol = 'payment_status';
      else if (constraintName.includes('category')) targetCol = 'category';
      else if (constraintName.includes('code_type')) targetCol = 'code_type';
      else {
        const stripped = constraintName
          .replace(new RegExp(`^${tblLower}_`), '')
          .replace(/_check$/, '');
        if (stripped && stripped in payload) {
          targetCol = stripped;
        }
      }

      if (targetCol && targetCol in payload) {
        let tried = triedConstraintValues.get(targetCol);
        if (!tried) {
          tried = new Set<string>();
          triedConstraintValues.set(targetCol, tried);
        }
        tried.add(payload[targetCol] === null ? '__NULL__' : String(payload[targetCol]));

        const candidates = buildCheckConstraintCandidates(
          tableName,
          targetCol,
          row[targetCol] ?? payload[targetCol]
        );
        const nextCandidate = candidates.find(
          (c) => !tried!.has(c === null ? '__NULL__' : c)
        );
        if (nextCandidate !== undefined) {
          payload[targetCol] = nextCandidate;
          if (targetCol === 'payment_method') adaptedPaymentMethod = true;
          continue;
        }
      }
    }

    // Auto-recover from invalid UUID syntax (Postgres 22P02)
    if (error.message.toLowerCase().includes('invalid input syntax for type uuid')) {
      const badValMatch = error.message.match(/uuid:\s*"([^"]+)"/i);
      const badVal = badValMatch?.[1];
      let fixed = false;
      Object.keys(payload).forEach((k) => {
        const val = payload[k];
        if (typeof val === 'string' && ((badVal && val === badVal) || ((k === 'id' || k.endsWith('_id')) && !isUuid(val)))) {
          if (k === 'id') {
            payload[k] = generateUuid();
          } else {
            payload[k] = null;
          }
          fixed = true;
        }
      });
      if (fixed) continue;
    }

    return { error: { message: error.message } };
  }
  return { error: { message: `Could not sync row to ${tableName}` } };
}

export async function fastUpdateStockQty(
  client: SupabaseClient,
  tableName: string,
  id: string,
  nextQty: number,
  ownerUserId?: string
): Promise<{ error: { message: string } | null }> {
  if (!isUuid(id)) {
    return { error: { message: 'Non-UUID local item id; falling back to upsert' } };
  }

  await ensureSchemaForClient(client);

  const nowIso = new Date().toISOString();
  const cleanQty = Math.max(0, roundStockQty(nextQty));
  const cols = discoveredColumnsCache.get(tableName);
  const colTypes = discoveredColumnTypesCache.get(tableName);

  const payload: Record<string, any> = {
    updated_at: nowIso,
  };

  if (cols && cols.size > 0) {
    const hasDecimalCol = STOCK_QTY_KEYS.some(
      (k) => cols.has(k) && colTypes?.get(k)?.type && colTypes.get(k)?.type !== 'integer'
    );
    let anyQtyCol = false;
    for (const k of STOCK_QTY_KEYS) {
      if (!cols.has(k)) continue;
      const t = colTypes?.get(k)?.type;
      if (t === 'boolean') {
        payload[k] = cleanQty > 0;
      } else if (t === 'integer' && !Number.isInteger(cleanQty) && hasDecimalCol) {
        payload[k] = Math.round(cleanQty);
        anyQtyCol = true;
      } else {
        payload[k] = cleanQty;
        anyQtyCol = true;
      }
    }
    if (cols.has('is_available') && colTypes?.get('is_available')?.type === 'boolean') {
      payload.is_available = cleanQty > 0;
    }
    if (!anyQtyCol) payload.stock_qty = cleanQty;
  } else {
    payload.stock_qty = cleanQty;
  }

  filterPayloadToDiscoveredColumns(tableName, payload);

  const triedQtyCols = new Set<string>(
    Object.keys(payload).filter((k) => STOCK_QTY_KEYS.includes(k))
  );

  for (let attempt = 0; attempt < 15; attempt++) {
    let query = client.from(tableName).update(payload).eq('id', id);
    if (ownerUserId && isUuid(ownerUserId) && (!cols || cols.has('user_id'))) {
      query = query.eq('user_id', ownerUserId);
    }
    const res = await query;
    if (!res.error) {
      // Cache whichever quantity column succeeded
      const activeQtyCol = Object.keys(payload).find((k) => STOCK_QTY_KEYS.includes(k));
      if (activeQtyCol) {
        const known = discoveredColumnsCache.get(tableName);
        if (known) known.add(activeQtyCol);
      }
      return { error: null };
    }

    if (
      res.error.message.toLowerCase().includes('invalid input syntax for type integer') &&
      !Number.isInteger(cleanQty)
    ) {
      return {
        error: {
          message:
            'দশমিক পরিমাণ সেভ করতে Supabase SQL Editor-এ একবার আপগ্রেড SQL রান করুন (stock_qty integer -> numeric)।',
        },
      };
    }

    const colMatch =
      res.error.message.match(/Could not find the '([^']+)' column/i) ||
      res.error.message.match(/column "([^"]+)" of relation/i);
    if (colMatch && colMatch[1] && colMatch[1] in payload) {
      const missingCol = colMatch[1];
      let set = missingColumnsCache.get(tableName);
      if (!set) {
        set = new Set<string>();
        missingColumnsCache.set(tableName, set);
      }
      set.add(missingCol);
      delete payload[missingCol];

      if (STOCK_QTY_KEYS.includes(missingCol)) {
        const stillHasQty = Object.keys(payload).some((k) => STOCK_QTY_KEYS.includes(k));
        if (!stillHasQty) {
          const nextQtyCol = STOCK_QTY_KEYS.find(
            (k) => k !== 'in_stock' && !triedQtyCols.has(k) && !set!.has(k)
          );
          if (nextQtyCol) {
            triedQtyCols.add(nextQtyCol);
            payload[nextQtyCol] = cleanQty;
          } else {
            return { error: { message: 'No compatible stock quantity column found on products table.' } };
          }
        }
      }
      continue;
    }

    return { error: { message: res.error.message } };
  }

  return { error: { message: `Could not update stock in ${tableName}` } };
}

export async function smartDeleteProduct(
  client: SupabaseClient,
  tableName: string,
  id: string,
  ownerUserId?: string
): Promise<{ error: { message: string } | null; mode?: 'deleted' | 'archived' }> {
  if (!isUuid(id)) {
    return { error: null, mode: 'deleted' };
  }

  await ensureSchemaForClient(client);
  const colsForScope = discoveredColumnsCache.get(tableName);
  const shouldScopeUid = Boolean(
    ownerUserId && isUuid(ownerUserId) && (!colsForScope || colsForScope.has('user_id'))
  );

  // 1. Try direct delete first (scoped by user_id when available + RLS)
  let delQuery = client.from(tableName).delete().eq('id', id);
  if (shouldScopeUid && ownerUserId) {
    delQuery = delQuery.eq('user_id', ownerUserId);
  }
  const firstDel = await delQuery;
  if (!firstDel.error) {
    return { error: null, mode: 'deleted' };
  }

  const errMsg = firstDel.error.message || '';
  const isFkError =
    errMsg.toLowerCase().includes('violates foreign key constraint') ||
    (firstDel.error as any).code === '23503';

  if (!isFkError) {
    return { error: { message: errMsg } };
  }

  // 2. If soft-delete / active flags exist on products table, archive cleanly to preserve past invoices
  const cols = discoveredColumnsCache.get(tableName);
  const colTypes = discoveredColumnTypesCache.get(tableName);
  const hasSoftDeleteCols = Boolean(
    cols &&
      ['is_deleted', 'deleted', 'deleted_at', 'is_active', 'active'].some((c) => cols.has(c))
  );

  if (hasSoftDeleteCols && cols) {
    const archivePayload: Record<string, any> = {};
    if (cols.has('is_deleted')) archivePayload.is_deleted = true;
    if (cols.has('deleted')) archivePayload.deleted = true;
    if (cols.has('deleted_at')) archivePayload.deleted_at = new Date().toISOString();
    if (cols.has('is_active')) archivePayload.is_active = false;
    if (cols.has('active')) archivePayload.active = false;
    if (cols.has('is_available')) archivePayload.is_available = false;
    if (cols.has('updated_at')) archivePayload.updated_at = new Date().toISOString();
    for (const k of STOCK_QTY_KEYS) {
      if (cols.has(k) && colTypes?.get(k)?.type !== 'boolean') {
        archivePayload[k] = 0;
      }
    }
    const archRes = await client.from(tableName).update(archivePayload).eq('id', id);
    if (!archRes.error) {
      return { error: null, mode: 'archived' };
    }
  }

  // 3. Otherwise unlink referencing child items (keep historical invoice line items intact) & remove stock rows, then retry delete
  const fkTableMatch = errMsg.match(/on table "([^"]+)"/i);
  const fkTable = fkTableMatch?.[1];

  const stockChildTables = ['stocks', 'product_stocks', 'inventory', 'product_variants', 'stock_items'].filter(
    (t) => t !== tableName && (discoveredTablesListCache.size === 0 || discoveredTablesListCache.has(t))
  );
  await Promise.all(
    stockChildTables.map(async (t) => {
      try {
        await client.from(t).delete().eq('product_id', id);
      } catch {
        // ignore optional table error
      }
    })
  );

  const invoiceItemTables = Array.from(
    new Set([fkTable, 'sale_items', 'invoice_items', 'purchase_items', 'order_items'].filter(Boolean))
  ) as string[];

  for (const childTbl of invoiceItemTables) {
    if (discoveredTablesListCache.size > 0 && !discoveredTablesListCache.has(childTbl)) continue;
    await client.from(childTbl).update({ product_id: null }).eq('product_id', id);
  }

  const retryDel = await client.from(tableName).delete().eq('id', id);
  if (!retryDel.error) {
    return { error: null, mode: 'deleted' };
  }

  // 4. Final fallback: if status column supports archived/deleted state, mark archived
  if (cols?.has('status')) {
    for (const statusVal of ['deleted', 'archived', 'inactive']) {
      const stRes = await client.from(tableName).update({ status: statusVal }).eq('id', id);
      if (!stRes.error) {
        return { error: null, mode: 'archived' };
      }
    }
  }

  return {
    error: {
      message:
        'এই পণ্যটি আগের বিক্রয় ইনভয়েস (sale_items)-এ যুক্ত আছে, তাই সরাসরি মুছে ফেলা যাচ্ছে না। Supabase-এ sale_items ফরেন কি আপডেট SQL রান করুন অথবা পণ্যটির স্টক ০ করে দিন।',
    },
  };
}

function extractMissingColumnFromError(errMsg: string): string | null {
  const m1 = errMsg.match(/column\s+(?:[a-z0-9_]+\.)?([a-z0-9_]+)\s+does not exist/i);
  if (m1?.[1]) return m1[1];
  const m2 = errMsg.match(/could not find the ['"]([a-z0-9_]+)['"] column/i);
  if (m2?.[1]) return m2[1];
  return null;
}

function rememberMissingColumn(tableName: string, col: string) {
  let set = missingColumnsCache.get(tableName);
  if (!set) {
    set = new Set<string>();
    missingColumnsCache.set(tableName, set);
  }
  set.add(col);
}

async function safeQueryScopedRows(
  client: SupabaseClient,
  tableName: string,
  filters: Array<{ col: string; val: string }>,
  limit = 5
): Promise<any[]> {
  const cols = discoveredColumnsCache.get(tableName);
  let activeFilters = filters.filter(
    (f) => f.val && (!cols || cols.size === 0 || cols.has(f.col))
  );
  if (activeFilters.length === 0) return [];

  // Deduplicate exact col=val pairs
  const seenKey = new Set<string>();
  activeFilters = activeFilters.filter((f) => {
    const k = `${f.col}=${f.val}`;
    if (seenKey.has(k)) return false;
    seenKey.add(k);
    return true;
  });

  // Try combined .or(...) first, stripping any missing column reported by PostgREST
  let remaining = [...activeFilters];
  while (remaining.length > 0) {
    let q = client.from(tableName).select('*');
    if (remaining.length === 1) {
      q = q.eq(remaining[0].col, remaining[0].val);
    } else {
      q = q.or(remaining.map((f) => `${f.col}.eq.${f.val}`).join(','));
    }
    const res = await q.limit(limit);
    if (!res.error) return res.data || [];

    const missingCol = extractMissingColumnFromError(res.error.message || '');
    if (missingCol) {
      rememberMissingColumn(tableName, missingCol);
      remaining = remaining.filter((f) => f.col.toLowerCase() !== missingCol.toLowerCase());
      continue;
    }
    break;
  }

  return [];
}

async function safeSelectAll(
  client: SupabaseClient,
  tableName: string,
  ownerUserId?: string | null,
  businessId?: string | null
) {
  const cols = discoveredColumnsCache.get(tableName);
  const missingSet = missingColumnsCache.get(tableName);
  const canUseCol = (col: string) => {
    if (missingSet?.has(col)) return false;
    if (cols && cols.size > 0) return cols.has(col);
    return true;
  };

  const tenantCandidates: Array<{ col: string; val: string }> = [];
  if (ownerUserId && isUuid(ownerUserId)) {
    const uid = ownerUserId.trim();
    if (canUseCol('user_id')) tenantCandidates.push({ col: 'user_id', val: uid });
    if (canUseCol('owner_id') && (cols?.has('owner_id') || tableName === 'businesses' || tableName === 'shops' || tableName === 'shop_settings')) {
      tenantCandidates.push({ col: 'owner_id', val: uid });
    }
    if (canUseCol('created_by') && cols?.has('created_by')) {
      tenantCandidates.push({ col: 'created_by', val: uid });
    }
    if (canUseCol('business_id') && businessId && isUuid(businessId)) {
      tenantCandidates.push({ col: 'business_id', val: businessId.trim() });
    }
    if (canUseCol('business_id') && cols?.has('business_id') && (!businessId || businessId.trim() !== uid)) {
      tenantCandidates.push({ col: 'business_id', val: uid });
    }
    if (canUseCol('shop_id')) {
      if (resolvedTenantIdsCache.shop_id && isUuid(resolvedTenantIdsCache.shop_id)) {
        tenantCandidates.push({ col: 'shop_id', val: resolvedTenantIdsCache.shop_id });
      } else if (businessId && isUuid(businessId)) {
        tenantCandidates.push({ col: 'shop_id', val: businessId.trim() });
      }
    }
    if (canUseCol('store_id') && resolvedTenantIdsCache.store_id && isUuid(resolvedTenantIdsCache.store_id)) {
      tenantCandidates.push({ col: 'store_id', val: resolvedTenantIdsCache.store_id });
    }
  }

  // Deduplicate filter clauses
  const seen = new Set<string>();
  let activeFilters = tenantCandidates.filter((f) => {
    const key = `${f.col}=${f.val}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const runAttempt = async (filters: Array<{ col: string; val: string }>, withOrder: boolean) => {
    let q = client.from(tableName).select('*');
    if (filters.length === 1) {
      q = q.eq(filters[0].col, filters[0].val);
    } else if (filters.length > 1) {
      q = q.or(filters.map((f) => `${f.col}.eq.${f.val}`).join(','));
    }
    if (withOrder) {
      q = q.order('created_at', { ascending: false });
    }
    return q.range(0, 4999);
  };

  let withOrder = true;
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await runAttempt(activeFilters, withOrder);
    if (!res.error) return res;

    const msg = (res.error.message || '').toLowerCase();
    if (withOrder && msg.includes('created_at')) {
      withOrder = false;
      continue;
    }

    const missingCol = extractMissingColumnFromError(res.error.message || '');
    if (missingCol) {
      rememberMissingColumn(tableName, missingCol);
      const nextFilters = activeFilters.filter(
        (f) => f.col.toLowerCase() !== missingCol.toLowerCase()
      );
      if (nextFilters.length !== activeFilters.length) {
        activeFilters = nextFilters;
        continue;
      }
      // If table has none of the filtered ownership columns, stop guessing
      return res;
    }

    return res;
  }

  return await runAttempt(activeFilters, false);
}

export function normalizePhoneVariants(rawPhone: string): string[] {
  const digits = rawPhone.replace(/\D/g, '');
  const variants = new Set<string>();
  const trimmed = rawPhone.trim();
  if (trimmed) variants.add(trimmed);
  if (digits) variants.add(digits);
  if (digits.startsWith('880') && digits.length === 13) {
    variants.add(`0${digits.slice(3)}`);
    variants.add(digits.slice(3));
    variants.add(`+${digits}`);
  } else if (digits.startsWith('01') && digits.length === 11) {
    variants.add(digits.slice(1));
    variants.add(`+88${digits}`);
    variants.add(`88${digits}`);
  } else if (digits.startsWith('1') && digits.length === 10) {
    variants.add(`0${digits}`);
    variants.add(`880${digits}`);
    variants.add(`+880${digits}`);
  }
  return Array.from(variants);
}

function getPhoneDigitForms(rawPhone: string): {
  local11: string;
  intl13: string;
  noZero10: string;
} {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) {
    const noZero10 = digits.slice(3, 13);
    return { local11: `0${noZero10}`, intl13: `880${noZero10}`, noZero10 };
  }
  if (digits.startsWith('01') && digits.length >= 11) {
    const noZero10 = digits.slice(1, 11);
    return { local11: `0${noZero10}`, intl13: `880${noZero10}`, noZero10 };
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return { local11: `0${digits}`, intl13: `880${digits}`, noZero10: digits };
  }
  return { local11: digits, intl13: digits, noZero10: digits };
}

function phonesMatch(inputPhone: string, candidatePhone: unknown): boolean {
  if (candidatePhone === null || candidatePhone === undefined) return false;
  const candStr = String(candidatePhone).trim();
  if (!candStr) return false;

  const inputTrim = inputPhone.trim();
  if (inputTrim && candStr === inputTrim) return true;

  const inDigits = inputTrim.replace(/\D/g, '');
  const candDigits = candStr.replace(/\D/g, '');
  if (!inDigits || !candDigits) return false;
  if (inDigits === candDigits) return true;

  // Bangladesh 10-digit subscriber number match (handles 01..., 8801..., +8801..., 1...)
  if (inDigits.length >= 10 && candDigits.length >= 10) {
    const inTail = inDigits.slice(-10);
    const candTail = candDigits.slice(-10);
    if (inTail.startsWith('1') && inTail === candTail) return true;
  }
  return false;
}

const PHONE_COLUMN_KEYS = [
  'phone',
  'mobile',
  'phone_number',
  'owner_phone',
  'shop_phone',
  'contact',
  'contact_no',
  'contact_number',
  'phone_no',
  'mobile_no',
  'mobile_number',
  'user_phone',
  'login_phone',
  'account_phone',
  'owner_mobile',
  'shop_mobile',
  'cell',
  'telephone',
  'whatsapp',
  'tel',
  'username',
];

const EMAIL_COLUMN_KEYS = [
  'email',
  'user_email',
  'auth_email',
  'login_email',
  'owner_email',
  'mail',
];

const PASSWORD_COLUMN_KEYS = [
  'password',
  'pass',
  'pass_word',
  'pwd',
  'pin',
  'pin_code',
  'passcode',
  'user_password',
  'login_password',
  'app_password',
  'password_hash',
  'password_digest',
  'hashed_password',
  'pass_hash',
  'pin_hash',
  'hash',
  'secret',
];

function extractRowPhones(row: Record<string, any>): string[] {
  const found: string[] = [];
  const sources = [row, row.raw_user_meta_data, row.user_metadata, row.metadata].filter(
    (s) => s && typeof s === 'object'
  );
  for (const src of sources) {
    for (const key of PHONE_COLUMN_KEYS) {
      const val = src[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        found.push(String(val).trim());
      }
    }
  }
  return found;
}

function extractRowEmail(row: Record<string, any>): string | null {
  const sources = [row, row.raw_user_meta_data, row.user_metadata, row.metadata].filter(
    (s) => s && typeof s === 'object'
  );
  for (const src of sources) {
    for (const key of EMAIL_COLUMN_KEYS) {
      const val = src[key];
      if (typeof val === 'string' && val.includes('@')) {
        return val.trim();
      }
    }
  }
  return null;
}

async function sha256Hex(text: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // ignore if crypto.subtle unavailable
  }
  return '';
}

async function verifyPasswordAgainstRow(
  row: Record<string, any>,
  password: string
): Promise<{ hasPasswordField: boolean; matched: boolean }> {
  let hasPasswordField = false;
  const trimmedPass = password.trim();
  const hashedPass = await sha256Hex(password);
  const hashedTrimmed = trimmedPass !== password ? await sha256Hex(trimmedPass) : hashedPass;
  let b64 = '';
  try {
    b64 = btoa(password);
  } catch {
    b64 = '';
  }

  for (const key of PASSWORD_COLUMN_KEYS) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val) !== '') {
      hasPasswordField = true;
      const stored = String(val);
      if (
        stored === password ||
        stored === trimmedPass ||
        (hashedPass && stored.toLowerCase() === hashedPass) ||
        (hashedTrimmed && stored.toLowerCase() === hashedTrimmed) ||
        (b64 && stored === b64)
      ) {
        return { hasPasswordField: true, matched: true };
      }
    }
  }
  return { hasPasswordField, matched: false };
}

export async function hydrateProfileAfterAuth(
  client: SupabaseClient,
  user: any,
  mapping: SupabaseTableMapping,
  fallbackPhone: string
): Promise<{
  session: ActiveSession;
  shopSettings?: Partial<ShopSettings>;
}> {
  const meta = user.user_metadata || {};
  let displayName = meta.owner_name || meta.name || meta.full_name || 'Owner';
  let shopName = meta.shop_name || '';
  let phone = user.phone || meta.phone || fallbackPhone;
  let address = meta.address || '';
  let businessId: string | undefined = isUuid(meta.business_id)
    ? String(meta.business_id).trim()
    : undefined;

  const rawLookupTables = Array.from(
    new Set([
      mapping.shopSettings,
      'businesses',
      'business',
      'profiles',
      'shops',
      'users',
      'user_profiles',
      'owners',
    ])
  ).filter((t) => Boolean(t) && (discoveredTablesListCache.size === 0 || discoveredTablesListCache.has(t)));

  const profileRows = await Promise.all(
    rawLookupTables.map(async (tbl) => {
      try {
        const rows = await safeQueryScopedRows(
          client,
          tbl,
          [
            { col: 'id', val: user.id },
            { col: 'user_id', val: user.id },
            { col: 'owner_id', val: user.id },
          ],
          5
        );
        return { tbl, row: rows.length > 0 ? rows[0] : null };
      } catch {
        return { tbl, row: null };
      }
    })
  );

  for (const { tbl, row } of profileRows) {
    if (!row) continue;
    captureTenantIdsFromRow(row, tbl, user.id);
    displayName = row.owner_name || row.name || row.full_name || displayName;
    shopName = row.shop_name || row.store_name || row.business_name || row.name || shopName;
    phone = row.phone || row.mobile || row.owner_phone || phone;
    address = row.address || address;
    const foundBiz = extractBusinessIdFromRow(row, tbl);
    if (foundBiz && !businessId) {
      businessId = foundBiz;
      setResolvedBusinessId(foundBiz);
    }
  }

  if (!businessId) {
    const resolved = await resolveBusinessIdFromClient(client, user.id);
    if (resolved) businessId = resolved;
  }

  return {
    session: {
      role: 'owner',
      userId: user.id,
      businessId,
      displayName: String(displayName || 'Owner'),
      shopName: shopName ? String(shopName) : undefined,
      phone: phone ? String(phone) : undefined,
    },
    shopSettings:
      shopName || address || phone
        ? {
            shopName: String(shopName || 'Shop'),
            phone: String(phone || ''),
            address: String(address || ''),
          }
        : undefined,
  };
}

export interface LoginDiagnostics {
  discoveredTables: string[];
  readableUserTables: string[];
  phoneAuthEnabled?: boolean;
  hasLookupRpc: boolean;
}

export async function loginWithSupabase(
  config: SupabaseConfig,
  rawIdentifier: string,
  password: string
): Promise<{
  ok: boolean;
  session?: ActiveSession;
  shopSettings?: Partial<ShopSettings>;
  error?: string;
  needsLoginFixSql?: boolean;
  diagnostics?: LoginDiagnostics;
}> {
  const client = getSupabaseClient(config);
  if (!client) {
    return { ok: false, error: 'Secrets-এ SUPABASE_URL এবং SUPABASE_ANON_KEY সেট করা হয়নি।' };
  }

  // Always clear previous user's cached tenant IDs before signing in
  clearSupabaseTenantCache();

  const identifier = rawIdentifier.trim();
  const m = config.tableMapping || DEFAULT_TABLE_MAPPING;

  // 0. Direct Email sign-in if an email was entered
  if (identifier.includes('@')) {
    const emailAuth = await client.auth.signInWithPassword({ email: identifier, password });
    if (!emailAuth.error && emailAuth.data?.user) {
      const hydrated = await hydrateProfileAfterAuth(client, emailAuth.data.user, m, '');
      return { ok: true, ...hydrated };
    }
    return {
      ok: false,
      error:
        emailAuth.error?.message?.toLowerCase().includes('invalid')
          ? 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে সঠিক পাসওয়ার্ড দিন।'
          : emailAuth.error?.message || 'ইমেইল দিয়ে লগইন করা যায়নি।',
    };
  }

  const variants = normalizePhoneVariants(identifier);
  const { local11, intl13, noZero10 } = getPhoneDigitForms(identifier);
  let wrongPasswordForFoundAccount = false;
  let matchedTableName = '';

  // Discover schema, RPCs, and phone-auth status up front
  let discoveredTables: DiscoveredTable[] = [];
  let discoveredRpcs: string[] = [];
  let phoneAuthEnabled: boolean | undefined;
  try {
    const inspection = await inspectSupabaseSchema(config.projectUrl, config.publishableKey);
    if (inspection.ok) {
      discoveredTables = inspection.tables;
      discoveredRpcs = inspection.rpcs;
      phoneAuthEnabled = inspection.phoneAuthEnabled;
    }
  } catch {
    // ignore
  }

  // 1. Check Salesman table first (skip if salesmen was mistakenly mapped to 'users')
  if (m.salesmen && m.salesmen.toLowerCase() !== 'users') {
    const smRes = await safeSelectAll(client, m.salesmen);
    if (!smRes.error && smRes.data) {
      for (const r of smRes.data) {
        const rowPhones = extractRowPhones(r);
        if (!rowPhones.some((rp) => phonesMatch(identifier, rp))) continue;
        const rowRole = String(r.role || '').toLowerCase();
        if (rowRole === 'owner' || rowRole === 'admin') continue;

        const passCheck = await verifyPasswordAgainstRow(r, password);
        if (passCheck.matched) {
          if (r.active === false) {
            return { ok: false, error: 'এই সেলসম্যান অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।' };
          }
          return {
            ok: true,
            session: {
              role: 'salesman',
              salesmanId: String(r.id),
              userId: r.user_id || r.owner_id || r.shop_id || undefined,
              displayName: String(r.name ?? r.salesman_name ?? 'Salesman'),
              phone: String(r.phone ?? identifier),
            },
          };
        } else if (passCheck.hasPasswordField) {
          wrongPasswordForFoundAccount = true;
        }
      }
    }
  }

  // 2. Try Supabase Auth Phone Login (when Phone Auth is enabled or unknown)
  if (phoneAuthEnabled !== false) {
    for (const pv of variants) {
      const phoneAuth = await client.auth.signInWithPassword({ phone: pv, password });
      if (!phoneAuth.error && phoneAuth.data?.user) {
        const hydrated = await hydrateProfileAfterAuth(client, phoneAuth.data.user, m, identifier);
        return { ok: true, ...hydrated };
      }
      const msg = phoneAuth.error?.message?.toLowerCase() || '';
      if (msg.includes('disabled') || msg.includes('unsupported') || msg.includes('provider')) {
        break;
      }
    }
  }

  // 3. Try Phone Lookup RPC (works even when RLS protects user tables)
  const rpcCandidates = Array.from(
    new Set([
      'hisabnexa_phone_login_lookup',
      ...discoveredRpcs.filter((fn) =>
        ['phone', 'email', 'login', 'user', 'auth'].some((k) => fn.toLowerCase().includes(k))
      ),
    ])
  );
  const hasLookupRpc = discoveredRpcs.includes('hisabnexa_phone_login_lookup');

  for (const rpcName of rpcCandidates) {
    for (const argPayload of [
      { p_phone: identifier },
      { phone: identifier },
      { phone_number: identifier },
      { p_phone: local11 },
    ]) {
      const rpcRes = await client.rpc(rpcName, argPayload);
      if (!rpcRes.error && rpcRes.data) {
        const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
        if (row && typeof row === 'object') {
          const foundEmail = extractRowEmail(row);
          if (foundEmail) {
            const emailAuth = await client.auth.signInWithPassword({
              email: foundEmail,
              password,
            });
            if (!emailAuth.error && emailAuth.data?.user) {
              const hydrated = await hydrateProfileAfterAuth(
                client,
                emailAuth.data.user,
                m,
                String(row.phone || identifier)
              );
              return {
                ok: true,
                session: {
                  ...hydrated.session,
                  displayName: row.owner_name || hydrated.session.displayName,
                  shopName: row.shop_name || hydrated.session.shopName,
                },
                shopSettings: {
                  shopName: String(row.shop_name || hydrated.shopSettings?.shopName || 'Shop'),
                  phone: String(row.phone || identifier),
                  address: String(hydrated.shopSettings?.address || ''),
                },
              };
            }
            if (emailAuth.error?.message?.toLowerCase().includes('invalid')) {
              wrongPasswordForFoundAccount = true;
            }
          }
        }
        break;
      }
      if (rpcRes.error && !rpcRes.error.message.toLowerCase().includes('could not find the function')) {
        // Function exists with different signature; continue
      } else {
        break; // Function doesn't exist
      }
    }
  }

  // 4. Scan user/profile/shop tables (exclude non-user data tables)
  const excludedTables = new Set([
    'products',
    'sales',
    'invoices',
    'customers',
    'sale_items',
    'invoice_items',
    'web_qr_sessions',
    m.products.toLowerCase(),
    m.sales.toLowerCase(),
    m.customers.toLowerCase(),
  ]);

  const dynamicAuthTables = discoveredTables
    .filter((t) => {
      const lower = t.name.toLowerCase();
      if (excludedTables.has(lower)) return false;
      const hasPhoneOrAuthCol = t.columns.some((c) =>
        ['phone', 'mobile', 'email', 'password', 'pin', 'owner', 'shop', 'user'].some((k) =>
          c.toLowerCase().includes(k)
        )
      );
      const hasUserTableName = [
        'profile',
        'user',
        'owner',
        'shop',
        'store',
        'merchant',
        'account',
        'auth',
        'setting',
        'business',
      ].some((k) => lower.includes(k));
      return hasPhoneOrAuthCol || hasUserTableName;
    })
    .map((t) => t.name);

  const candidateTables = Array.from(
    new Set([
      'profiles',
      'user_profiles',
      'users',
      'app_users',
      'owners',
      'shops',
      'shop_profiles',
      'merchants',
      'accounts',
      'business_profiles',
      'stores',
      m.shopSettings,
      ...dynamicAuthTables,
    ])
  ).filter(Boolean);

  const readableUserTables: string[] = [];

  for (const tbl of candidateTables) {
    const res = await client.from(tbl).select('*').limit(500);
    if (res.error) continue;
    const rows = res.data || [];
    readableUserTables.push(`${tbl} (${rows.length})`);

    let phoneRow = rows.find((r: any) =>
      extractRowPhones(r).some((rp) => phonesMatch(identifier, rp))
    );

    if (!phoneRow && rows.length >= 500 && noZero10.length >= 8) {
      const tableMeta = discoveredTables.find((t) => t.name === tbl);
      const phoneCol =
        tableMeta?.columns.find((c) => PHONE_COLUMN_KEYS.includes(c.toLowerCase())) || 'phone';
      const targeted = await client
        .from(tbl)
        .select('*')
        .ilike(phoneCol, `%${noZero10.slice(-9)}%`)
        .limit(10);
      if (!targeted.error && targeted.data && targeted.data.length > 0) {
        phoneRow = targeted.data.find((r: any) =>
          extractRowPhones(r).some((rp) => phonesMatch(identifier, rp))
        );
      }
    }

    if (phoneRow) {
      matchedTableName = tbl;

      // 4a. Email stored in user/shop row -> Supabase Auth
      const foundEmail = extractRowEmail(phoneRow);
      if (foundEmail) {
        const emailAuth = await client.auth.signInWithPassword({
          email: foundEmail,
          password,
        });
        if (!emailAuth.error && emailAuth.data?.user) {
          const hydrated = await hydrateProfileAfterAuth(
            client,
            emailAuth.data.user,
            m,
            String(extractRowPhones(phoneRow)[0] || identifier)
          );
          return {
            ok: true,
            session: {
              ...hydrated.session,
              displayName:
                phoneRow.owner_name ||
                phoneRow.name ||
                phoneRow.full_name ||
                hydrated.session.displayName,
              shopName:
                phoneRow.shop_name ||
                phoneRow.store_name ||
                hydrated.session.shopName ||
                'Shop',
            },
            shopSettings: {
              shopName: String(
                phoneRow.shop_name ||
                  phoneRow.store_name ||
                  hydrated.shopSettings?.shopName ||
                  'Shop'
              ),
              phone: String(extractRowPhones(phoneRow)[0] || identifier),
              address: String(phoneRow.address || hydrated.shopSettings?.address || ''),
            },
          };
        }
        if (emailAuth.error?.message?.toLowerCase().includes('invalid')) {
          wrongPasswordForFoundAccount = true;
        }
      }

      // 4b. Direct / SHA-256 / Base64 password check on table row
      const passCheck = await verifyPasswordAgainstRow(phoneRow, password);
      if (passCheck.matched) {
        const rowRole =
          String(phoneRow.role || '').toLowerCase() === 'salesman' ? 'salesman' : 'owner';
        const resolvedUid = String(
          phoneRow.user_id ?? phoneRow.owner_id ?? phoneRow.auth_id ?? phoneRow.id ?? ''
        );
        captureTenantIdsFromRow(phoneRow, tbl, resolvedUid || undefined);
        const bizId = extractBusinessIdFromRow(phoneRow, tbl) || resolvedBusinessIdCache || undefined;
        if (bizId) setResolvedBusinessId(bizId);
        return {
          ok: true,
          session: {
            role: rowRole,
            userId: resolvedUid || undefined,
            businessId: bizId,
            salesmanId: rowRole === 'salesman' ? String(phoneRow.id) : undefined,
            displayName: String(
              phoneRow.owner_name ?? phoneRow.name ?? phoneRow.full_name ?? 'Owner'
            ),
            shopName: String(phoneRow.shop_name ?? phoneRow.store_name ?? 'Shop'),
            phone: String(extractRowPhones(phoneRow)[0] ?? identifier),
          },
          shopSettings: {
            shopName: String(phoneRow.shop_name ?? phoneRow.store_name ?? 'Shop'),
            phone: String(extractRowPhones(phoneRow)[0] ?? identifier),
            address: String(phoneRow.address ?? ''),
          },
        };
      } else if (passCheck.hasPasswordField) {
        wrongPasswordForFoundAccount = true;
      }
    }
  }

  // 5. Try common phone-to-email conventions in Supabase Auth (only if no explicit wrong password yet)
  if (!wrongPasswordForFoundAccount && local11) {
    const emailCandidates = Array.from(
      new Set([
        `${local11}@hisabnexa.app`,
        `${intl13}@hisabnexa.app`,
        `${noZero10}@hisabnexa.app`,
        `${local11}@hisabnexa.com`,
        `${intl13}@hisabnexa.com`,
        `${local11}@hisabnexa.bd`,
        `${intl13}@hisabnexa.bd`,
        `${local11}@hisabnexa.local`,
        `${local11}@hisab.app`,
        `${local11}@hisab.com`,
        `${local11}@app.local`,
        `${local11}@phone.local`,
        `${local11}@user.local`,
        `${local11}@gmail.com`,
        `${intl13}@gmail.com`,
        `user_${local11}@hisabnexa.app`,
      ])
    );

    for (const email of emailCandidates) {
      const emailAuth = await client.auth.signInWithPassword({ email, password });
      if (!emailAuth.error && emailAuth.data?.user) {
        const hydrated = await hydrateProfileAfterAuth(client, emailAuth.data.user, m, identifier);
        return { ok: true, ...hydrated };
      }
      if (
        emailAuth.error?.status === 429 ||
        emailAuth.error?.message?.toLowerCase().includes('rate')
      ) {
        break;
      }
    }
  }

  const diagnostics: LoginDiagnostics = {
    discoveredTables: discoveredTables.map((t) => t.name),
    readableUserTables,
    phoneAuthEnabled,
    hasLookupRpc,
  };

  if (wrongPasswordForFoundAccount) {
    return {
      ok: false,
      error: 'পাসওয়ার্ডটি সঠিক নয়। মোবাইল অ্যাপের সঠিক পাসওয়ার্ড দিয়ে আবার চেষ্টা করুন।',
      diagnostics,
    };
  }

  if (matchedTableName) {
    return {
      ok: false,
      error:
        'আপনার ফোন নাম্বারটি ডাটাবেজে পাওয়া গেছে, কিন্তু Supabase Auth লগইন ভেরিফিকেশনের জন্য লুকআপ ফাংশনটি সেটআপ করা নেই। নিচের "ফোন লগইন ও QR সেটআপ" বাটনে ক্লিক করে ১ বার SQL রান করুন অথবা QR কোড স্ক্যান করুন।',
      needsLoginFixSql: !hasLookupRpc,
      diagnostics,
    };
  }

  return {
    ok: false,
    error:
      'অ্যাপের ফোন নাম্বার দিয়ে লগইন সম্পন্ন করতে সুপারবেজে ফোন লগইন লুকআপ ও QR টেবিল সক্রিয় থাকা প্রয়োজন (কারণ অ্যাপের ইউজার টেবিল RLS দ্বারা সুরক্ষিত)। নিচের "ফোন লগইন ও QR সেটআপ (SQL)" বাটনের SQL-টি সুপারবেজে ১ বার Run করলেই ফোন নাম্বার ও QR কোড—দুইভাবেই সাথে সাথে লগইন হবে।',
    needsLoginFixSql: !hasLookupRpc,
    diagnostics,
  };
}

// --- QR Code Web Login Session Helpers ---

export async function createQrLoginSession(
  config: SupabaseConfig,
  qrToken: string
): Promise<{ ok: boolean; tableReady: boolean }> {
  const client = getSupabaseClient(config);
  if (!client) return { ok: false, tableReady: false };

  const { error } = await client.from('web_qr_sessions').upsert({
    id: qrToken,
    status: 'pending',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  });

  if (error) {
    return { ok: false, tableReady: false };
  }
  return { ok: true, tableReady: true };
}

export async function approveQrLoginSession(
  config: SupabaseConfig,
  qrToken: string,
  session: ActiveSession,
  shopSettings?: Partial<ShopSettings>
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient(config);
  if (!client) return { ok: false, error: 'Supabase not connected.' };

  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  try {
    const authSess = await client.auth.getSession();
    if (authSess.data?.session) {
      accessToken = authSess.data.session.access_token;
      refreshToken = authSess.data.session.refresh_token;
    }
  } catch {
    // ignore if non-Supabase Auth session
  }

  const basePayload: Record<string, any> = {
    id: qrToken,
    status: 'approved',
    user_id: session.userId || null,
    phone: session.phone || shopSettings?.phone || null,
    owner_name: session.displayName || 'Owner',
    shop_name: session.shopName || shopSettings?.shopName || 'Shop',
    access_token: accessToken,
    refresh_token: refreshToken,
  };

  let error: { message: string } | null = null;
  if (session.businessId) {
    const withBiz = await client
      .from('web_qr_sessions')
      .upsert({ ...basePayload, business_id: session.businessId });
    if (withBiz.error && withBiz.error.message?.toLowerCase().includes('business_id')) {
      const retry = await client.from('web_qr_sessions').upsert(basePayload);
      error = retry.error;
    } else {
      error = withBiz.error;
    }
  } else {
    const res = await client.from('web_qr_sessions').upsert(basePayload);
    error = res.error;
  }

  // Send instant Realtime Broadcast so desktop logs in immediately even if DB replication is off
  try {
    const channel = client.channel(`qr-login-${qrToken}`, {
      config: { broadcast: { ack: false } },
    });
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 800);
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    await channel.send({
      type: 'broadcast',
      event: 'qr-approved',
      payload: {
        session,
        shopSettings: shopSettings
          ? {
              shopName: shopSettings.shopName || session.shopName || 'Shop',
              phone: shopSettings.phone || session.phone || '',
            }
          : undefined,
        accessToken,
        refreshToken,
      },
    });
    setTimeout(() => {
      client.removeChannel(channel);
    }, 500);
  } catch {
    // fallback polling still catches DB row update
  }

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function checkQrLoginSession(
  config: SupabaseConfig,
  qrToken: string
): Promise<{
  approved: boolean;
  session?: ActiveSession;
  shopSettings?: Partial<ShopSettings>;
}> {
  const client = getSupabaseClient(config);
  if (!client) return { approved: false };

  const { data, error } = await client
    .from('web_qr_sessions')
    .select('*')
    .eq('id', qrToken)
    .maybeSingle();

  if (error || !data) return { approved: false };

  const status = String(data.status || '').toLowerCase();
  const isApprovedStatus =
    status === 'approved' ||
    status === 'authenticated' ||
    status === 'confirmed' ||
    status === 'authorized' ||
    status === 'active' ||
    status === 'completed' ||
    status === 'done' ||
    (status !== 'pending' &&
      status !== 'waiting' &&
      status !== 'expired' &&
      Boolean(data.user_id || data.access_token || data.phone));

  if (!isApprovedStatus) {
    return { approved: false };
  }

  // If mobile app passed Supabase Auth tokens, restore live Supabase Auth session
  if (data.access_token && data.refresh_token) {
    try {
      await client.auth.setSession({
        access_token: String(data.access_token),
        refresh_token: String(data.refresh_token),
      });
    } catch {
      // keep app session alive even if auth token restore fails
    }
  }

  return {
    approved: true,
    session: {
      role: 'owner',
      userId: data.user_id ? String(data.user_id) : undefined,
      businessId: data.business_id ? String(data.business_id) : undefined,
      displayName: String(data.owner_name || 'Owner'),
      shopName: data.shop_name ? String(data.shop_name) : undefined,
      phone: data.phone ? String(data.phone) : undefined,
    },
    shopSettings: data.shop_name || data.phone
      ? {
          shopName: data.shop_name ? String(data.shop_name) : 'Shop',
          phone: data.phone ? String(data.phone) : '',
        }
      : undefined,
  };
}

export async function signOutSupabase(config: SupabaseConfig) {
  clearSupabaseTenantCache();
  const client = getSupabaseClient(config);
  if (client) {
    await client.auth.signOut();
  }
}

// Deduplicate concurrent full fetches so login + mount + realtime don't spam parallel queries
const inFlightFetchMap = new Map<string, Promise<any>>();

function isOptionalTableError(err: { message?: string } | null | undefined): boolean {
  if (!err?.message) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('permission denied') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export async function fetchAllSupabaseData(
  config: SupabaseConfig,
  userId?: string,
  businessIdOverride?: string
): Promise<{
  products: Product[];
  invoices: SaleInvoice[];
  customers: Customer[];
  salesmen: Salesman[];
  expenses: Expense[];
  stockInvoices: StockInvoice[];
  shopSettings: ShopSettings | null;
  businessId?: string;
  warnings: string[];
  missingOptionalTables: string[];
}> {
  const dedupeKey = `${config.projectUrl}::${userId || ''}::${businessIdOverride || ''}`;
  const activePromise = inFlightFetchMap.get(dedupeKey);
  if (activePromise) return activePromise;

  const execPromise = (async () => {
    const client = getSupabaseClient(config);
    if (!client) throw new Error('Supabase client is not configured.');

    // Strictly verify the actual authenticated Supabase Auth user ID
    let authUid: string | null = null;
    try {
      const sessRes = await client.auth.getSession();
      if (sessRes.data?.session?.user?.id && isUuid(sessRes.data.session.user.id)) {
        authUid = sessRes.data.session.user.id;
      } else {
        const userRes = await client.auth.getUser();
        if (userRes.data?.user?.id && isUuid(userRes.data.user.id)) {
          authUid = userRes.data.user.id;
        }
      }
    } catch {
      // ignore network error; fall through to fail-closed check below
    }

    const effectiveUserId = authUid || (userId && isUuid(userId) ? userId.trim() : null);

    // Fail closed: never read any database records without a verified user ID
    if (!effectiveUserId) {
      return {
        products: [],
        invoices: [],
        customers: [],
        salesmen: [],
        expenses: [],
        stockInvoices: [],
        shopSettings: null,
        warnings: ['Please sign in with your account to view your business data.'],
        missingOptionalTables: [],
      };
    }

    // Clear tenant caches immediately when switching accounts
    if (lastAuthenticatedUserId && lastAuthenticatedUserId !== effectiveUserId) {
      clearSupabaseTenantCache();
    }
    lastAuthenticatedUserId = effectiveUserId;

    await ensureSchemaDiscovered(config);

    if (businessIdOverride && isUuid(businessIdOverride)) {
      setResolvedBusinessId(businessIdOverride);
    }

    const m = { ...DEFAULT_TABLE_MAPPING, ...(config.tableMapping || {}) };
    const expensesTable = m.expenses || 'expenses';
    const stockInvoicesTable = m.stockInvoices || 'stock_invoices';

    // Resolve this specific user's business_id BEFORE querying tables
    let discoveredBusinessId: string | null = isUuid(businessIdOverride)
      ? businessIdOverride.trim()
      : resolvedBusinessIdCache;
    if (!discoveredBusinessId) {
      discoveredBusinessId = await resolveBusinessIdFromClient(client, effectiveUserId);
    }

    let [prodRes, saleRes, custRes, smRes, shopRes, expRes, stockInvRes] = await Promise.all([
      safeSelectAll(client, m.products, effectiveUserId, discoveredBusinessId),
      safeSelectAll(client, m.sales, effectiveUserId, discoveredBusinessId),
      safeSelectAll(client, m.customers, effectiveUserId, discoveredBusinessId),
      safeSelectAll(client, m.salesmen, effectiveUserId, discoveredBusinessId),
      safeSelectAll(client, m.shopSettings, effectiveUserId, discoveredBusinessId),
      safeSelectAll(client, expensesTable, effectiveUserId, discoveredBusinessId),
      safeSelectAll(client, stockInvoicesTable, effectiveUserId, discoveredBusinessId),
    ]);

    const cacheRowsCols = (tableName: string, rows: any[] | null | undefined) => {
      if (!rows || rows.length === 0) return;
      const existingSet = discoveredColumnsCache.get(tableName);
      if (!existingSet || existingSet.size === 0) {
        discoveredColumnsCache.set(tableName, new Set(Object.keys(rows[0])));
      } else {
        Object.keys(rows[0]).forEach((k) => existingSet.add(k));
      }
      let colSamples = discoveredConstraintSamplesCache.get(tableName);
      if (!colSamples) {
        colSamples = new Map<string, string[]>();
        discoveredConstraintSamplesCache.set(tableName, colSamples);
      }
      for (const r of rows.slice(0, 30)) {
        for (const col of ['payment_method', 'payment_type', 'category', 'payment_status', 'status']) {
          const val = r?.[col];
          if (typeof val === 'string' && val.trim()) {
            const trimmed = val.trim();
            const list = colSamples.get(col) || [];
            if (!list.includes(trimmed)) {
              list.push(trimmed);
              colSamples.set(col, list);
            }
            if (col === 'payment_method' && !discoveredPaymentStyleCache.has(tableName)) {
              if (trimmed === trimmed.toLowerCase()) discoveredPaymentStyleCache.set(tableName, 'lower');
              else if (trimmed === trimmed.toUpperCase()) discoveredPaymentStyleCache.set(tableName, 'upper');
              else discoveredPaymentStyleCache.set(tableName, 'title');
            }
          }
        }
      }
    };
    cacheRowsCols(m.products, prodRes.data);
    cacheRowsCols(m.sales, saleRes.data);
    cacheRowsCols(m.customers, custRes.data);
    cacheRowsCols(m.salesmen, smRes.data);
    cacheRowsCols(m.shopSettings, shopRes.data);
    cacheRowsCols(expensesTable, expRes.data);
    cacheRowsCols(stockInvoicesTable, stockInvRes.data);

    // Capture tenant IDs strictly from rows verified to belong to effectiveUserId
    const initialBizId = discoveredBusinessId;
    const scanOwnedRowsForBiz = (rows: any[] | null | undefined, tblName: string | undefined) => {
      if (!rows) return;
      for (const r of rows) {
        const ownerCandidates = [r.user_id, r.owner_id, r.uid, r.created_by, r.merchant_id].filter(
          (v) => v !== undefined && v !== null && String(v).trim() !== ''
        );
        const matchesUser = ownerCandidates.some(
          (v) => String(v).trim().toLowerCase() === effectiveUserId.toLowerCase()
        );
        if (!matchesUser) continue;
        captureTenantIdsFromRow(r, tblName, effectiveUserId);
        if (!discoveredBusinessId) {
          const found = extractBusinessIdFromRow(r, tblName);
          if (found) {
            discoveredBusinessId = found;
            setResolvedBusinessId(found);
          }
        }
      }
    };

    scanOwnedRowsForBiz(prodRes.data, m.products);
    scanOwnedRowsForBiz(saleRes.data, m.sales);
    scanOwnedRowsForBiz(shopRes.data, m.shopSettings);
    scanOwnedRowsForBiz(custRes.data, m.customers);
    scanOwnedRowsForBiz(smRes.data, m.salesmen);
    scanOwnedRowsForBiz(expRes.data, expensesTable);
    scanOwnedRowsForBiz(stockInvRes.data, stockInvoicesTable);

    // If a new business_id was discovered from the user's own rows after the initial query,
    // re-fetch once with business_id so mobile rows keyed only by business_id also appear.
    if (!initialBizId && discoveredBusinessId) {
      [prodRes, saleRes, custRes, smRes, shopRes, expRes, stockInvRes] = await Promise.all([
        safeSelectAll(client, m.products, effectiveUserId, discoveredBusinessId),
        safeSelectAll(client, m.sales, effectiveUserId, discoveredBusinessId),
        safeSelectAll(client, m.customers, effectiveUserId, discoveredBusinessId),
        safeSelectAll(client, m.salesmen, effectiveUserId, discoveredBusinessId),
        safeSelectAll(client, m.shopSettings, effectiveUserId, discoveredBusinessId),
        safeSelectAll(client, expensesTable, effectiveUserId, discoveredBusinessId),
        safeSelectAll(client, stockInvoicesTable, effectiveUserId, discoveredBusinessId),
      ]);
      cacheRowsCols(m.products, prodRes.data);
      cacheRowsCols(m.sales, saleRes.data);
      cacheRowsCols(m.customers, custRes.data);
      cacheRowsCols(m.salesmen, smRes.data);
      cacheRowsCols(m.shopSettings, shopRes.data);
      cacheRowsCols(expensesTable, expRes.data);
      cacheRowsCols(stockInvoicesTable, stockInvRes.data);
    }

    const errors: string[] = [];
    const missingOptionalTables: string[] = [];
    if (prodRes.error) errors.push(`${m.products}: ${prodRes.error.message}`);
    if (saleRes.error) errors.push(`${m.sales}: ${saleRes.error.message}`);
    if (custRes.error) errors.push(`${m.customers}: ${custRes.error.message}`);
    if (smRes.error && !isOptionalTableError(smRes.error)) {
      errors.push(`${m.salesmen}: ${smRes.error.message}`);
    }
    if (expRes.error) {
      if (isOptionalTableError(expRes.error)) missingOptionalTables.push(expensesTable);
      else errors.push(`${expensesTable}: ${expRes.error.message}`);
    }
    if (stockInvRes.error) {
      if (isOptionalTableError(stockInvRes.error)) missingOptionalTables.push(stockInvoicesTable);
      else errors.push(`${stockInvoicesTable}: ${stockInvRes.error.message}`);
    }

    // Verified tenant IDs strictly belonging to this authenticated user
    const verifiedTenantIds = new Set<string>();
    if (effectiveUserId) verifiedTenantIds.add(effectiveUserId.toLowerCase());
    if (discoveredBusinessId) verifiedTenantIds.add(discoveredBusinessId.toLowerCase());
    if (resolvedTenantIdsCache.business_id) {
      verifiedTenantIds.add(resolvedTenantIdsCache.business_id.toLowerCase());
    }
    if (resolvedTenantIdsCache.shop_id) {
      verifiedTenantIds.add(resolvedTenantIdsCache.shop_id.toLowerCase());
    }
    if (resolvedTenantIdsCache.store_id) {
      verifiedTenantIds.add(resolvedTenantIdsCache.store_id.toLowerCase());
    }
    if (resolvedTenantIdsCache.company_id) {
      verifiedTenantIds.add(resolvedTenantIdsCache.company_id.toLowerCase());
    }
    if (resolvedTenantIdsCache.tenant_id) {
      verifiedTenantIds.add(resolvedTenantIdsCache.tenant_id.toLowerCase());
    }

    // STRICT FAIL-CLOSED ownership filter (defense-in-depth alongside Supabase RLS)
    // Never returns rows with NULL/missing ownership or rows belonging to other users.
    const filterByUser = (rows: any[], tableName?: string) => {
      if (verifiedTenantIds.size === 0) return [];
      const effLower = effectiveUserId.toLowerCase();
      const tableCols = tableName ? discoveredColumnsCache.get(tableName) : undefined;
      const filtered = rows.filter((r) => {
        const ownerVals = [r.user_id, r.owner_id, r.uid, r.created_by, r.merchant_id].filter(
          (v) => v !== undefined && v !== null && String(v).trim() !== ''
        );
        if (ownerVals.some((v) => String(v).trim().toLowerCase() === effLower)) {
          return true;
        }
        const tenantVals = [
          r.business_id,
          r.businessId,
          r.shop_id,
          r.shopId,
          r.store_id,
          r.storeId,
          r.company_id,
          r.tenant_id,
        ].filter((v) => v !== undefined && v !== null && String(v).trim() !== '');
        if (tenantVals.some((v) => verifiedTenantIds.has(String(v).trim().toLowerCase()))) {
          return true;
        }
        return false;
      });
      if (
        tableName &&
        rows.length > 0 &&
        filtered.length === 0 &&
        (!tableCols ||
          (!tableCols.has('user_id') &&
            !tableCols.has('owner_id') &&
            !tableCols.has('business_id') &&
            !tableCols.has('shop_id') &&
            !tableCols.has('store_id')))
      ) {
        errors.push(
          `${tableName} has records without a user_id ownership column; run the RLS migration SQL.`
        );
      }
      return filtered;
    };

    // Alternate mobile table fallback if primary table returned 0 rows or does not exist
    const tryAlternateTable = async <T extends { data: any[] | null; error: any }>(
      currentRes: T,
      primaryTable: string,
      alternates: string[]
    ): Promise<{ res: T; table: string }> => {
      if (!currentRes.error && currentRes.data && currentRes.data.length > 0) {
        return { res: currentRes, table: primaryTable };
      }
      for (const alt of alternates) {
        if (alt.toLowerCase() === primaryTable.toLowerCase()) continue;
        if (discoveredTablesListCache.size > 0 && !discoveredTablesListCache.has(alt)) continue;
        const altRes = await safeSelectAll(client, alt, effectiveUserId, discoveredBusinessId);
        if (!altRes.error && altRes.data && altRes.data.length > 0) {
          cacheRowsCols(alt, altRes.data);
          return { res: altRes as unknown as T, table: alt };
        }
      }
      return { res: currentRes, table: primaryTable };
    };

    const [altSale, altCust, altExp, altStockInv] = await Promise.all([
      tryAlternateTable(saleRes, m.sales, ['invoices', 'orders', 'bills', 'sale']),
      tryAlternateTable(custRes, m.customers, ['clients', 'parties', 'customer']),
      tryAlternateTable(expRes, expensesTable, ['expense', 'costs', 'expenditures']),
      tryAlternateTable(stockInvRes, stockInvoicesTable, [
        'purchases',
        'stock_purchases',
        'purchase_invoices',
        'purchase',
        'stock_in',
        'stock_entries',
        'stock_history',
      ]),
    ]);
    saleRes = altSale.res;
    const effectiveSalesTable = altSale.table;
    custRes = altCust.res;
    const effectiveCustomersTable = altCust.table;
    expRes = altExp.res;
    const effectiveExpensesTable = altExp.table;
    stockInvRes = altStockInv.res;
    const effectiveStockInvoicesTable = altStockInv.table;

    let rawSales = filterByUser(saleRes.data || [], effectiveSalesTable);
    const ownedSaleIds = rawSales.map((r) => String(r.id)).filter(Boolean);
    const saleHasItems = (r: any) =>
      parseJsonArray<any>(r.items ?? r.sale_items ?? r.invoice_items ?? r.order_items ?? r.products).length > 0;
    const needsChildItems = rawSales.some((r) => !saleHasItems(r));
    if (needsChildItems && ownedSaleIds.length > 0) {
      const ownedSet = new Set(ownedSaleIds);
      const childCandidates: Array<{ tbl: string; fkCols: string[] }> = [
        { tbl: 'sale_items', fkCols: ['sale_id', 'invoice_id', 'sales_id', 'order_id', 'bill_id'] },
        { tbl: 'invoice_items', fkCols: ['invoice_id', 'sale_id', 'order_id', 'bill_id'] },
        { tbl: 'order_items', fkCols: ['order_id', 'sale_id', 'invoice_id'] },
      ];
      for (const { tbl: childTbl, fkCols } of childCandidates) {
        if (discoveredTablesListCache.size > 0 && !discoveredTablesListCache.has(childTbl)) continue;
        let loaded = false;
        for (const fkCol of fkCols) {
          const childCols = discoveredColumnsCache.get(childTbl);
          if (childCols && childCols.size > 0 && !childCols.has(fkCol)) continue;
          const childRes = await client
            .from(childTbl)
            .select('*')
            .in(fkCol, ownedSaleIds.slice(0, 500));
          if (!childRes.error && childRes.data && childRes.data.length > 0) {
            const grouped = new Map<string, any[]>();
            childRes.data.forEach((it: any) => {
              const sid = String(it[fkCol] ?? it.sale_id ?? it.invoice_id ?? it.order_id ?? '');
              if (!sid || !ownedSet.has(sid)) return;
              const arr = grouped.get(sid) || [];
              arr.push(it);
              grouped.set(sid, arr);
            });
            rawSales = rawSales.map((r) => {
              if (saleHasItems(r)) return r;
              const matched = grouped.get(String(r.id));
              return matched && matched.length > 0 ? { ...r, items: matched } : r;
            });
            loaded = true;
            break;
          }
          if (childRes.error) {
            const missingCol = extractMissingColumnFromError(childRes.error.message || '');
            if (missingCol) {
              rememberMissingColumn(childTbl, missingCol);
              continue;
            }
            break;
          }
        }
        if (loaded && rawSales.every(saleHasItems)) break;
      }
    }

    const filterShopRows = (rows: any[]) => {
      if (verifiedTenantIds.size === 0) return [];
      const effLower = effectiveUserId.toLowerCase();
      return rows.filter((r) => {
        const vals = [
          r.user_id,
          r.owner_id,
          r.uid,
          r.id,
          r.business_id,
          r.businessId,
          r.shop_id,
          r.shopId,
          r.store_id,
          r.storeId,
        ].filter((v) => v !== undefined && v !== null && String(v).trim() !== '');
        return vals.some((v) => {
          const s = String(v).trim().toLowerCase();
          return s === effLower || verifiedTenantIds.has(s);
        });
      });
    };

    let shopRows = filterShopRows(shopRes.data || []);
    if (shopRows.length === 0) {
      const shopCandidates = ['businesses', 'shops', 'profiles', 'users', 'shop_settings', 'settings'].filter(
        (tbl) => discoveredTablesListCache.size === 0 || discoveredTablesListCache.has(tbl)
      );
      for (const altShopTbl of shopCandidates) {
        const altRows = await safeQueryScopedRows(
          client,
          altShopTbl,
          [
            { col: 'user_id', val: effectiveUserId },
            { col: 'owner_id', val: effectiveUserId },
            { col: 'id', val: effectiveUserId },
          ],
          10
        );
        if (altRows.length > 0) {
          shopRows = filterShopRows(altRows);
          if (shopRows.length > 0) {
            captureTenantIdsFromRow(shopRows[0], altShopTbl, effectiveUserId);
            if (!discoveredBusinessId) {
              const biz = extractBusinessIdFromRow(shopRows[0], altShopTbl);
              if (biz) {
                discoveredBusinessId = biz;
                setResolvedBusinessId(biz);
              }
            }
            break;
          }
        }
      }
    }

    const activeProductRows = filterByUser(prodRes.data || [], m.products).filter((r) => {
      if (r.is_deleted === true || r.deleted === true || Boolean(r.deleted_at)) return false;
      if (r.is_active === false || r.active === false) return false;
      const st = String(r.status || '').toLowerCase();
      if (st === 'deleted' || st === 'archived' || st === 'inactive') return false;
      return true;
    });

    let normalizedProducts = activeProductRows.map(normalizeProductRow);

    // Companion stock table fallback — strictly scoped to this user's own zero-qty product IDs
    const zeroQtyProductIds = normalizedProducts
      .filter((p) => p.stockQty <= 0 && p.id)
      .map((p) => p.id);
    if (zeroQtyProductIds.length > 0) {
      const ownedProdSet = new Set(zeroQtyProductIds);
      const stockTblCandidates = ['stocks', 'product_stocks', 'inventory', 'product_variants', 'stock_items'].filter(
        (t) =>
          t.toLowerCase() !== m.products.toLowerCase() &&
          (discoveredTablesListCache.size === 0 || discoveredTablesListCache.has(t))
      );
      for (const stTbl of stockTblCandidates) {
        const stRes = await client
          .from(stTbl)
          .select('*')
          .in('product_id', zeroQtyProductIds.slice(0, 500));
        if (!stRes.error && stRes.data && stRes.data.length > 0) {
          const qtyByProdId = new Map<string, number>();
          let matchedAny = false;
          for (const sr of stRes.data) {
            const pid = String(sr.product_id ?? sr.productId ?? sr.item_id ?? '');
            if (!pid || !ownedProdSet.has(pid)) continue;
            const q = pickStockQtyFromRow(sr);
            qtyByProdId.set(pid, roundStockQty((qtyByProdId.get(pid) || 0) + q));
            matchedAny = true;
          }
          if (matchedAny) {
            normalizedProducts = normalizedProducts.map((p) => ({
              ...p,
              stockQty: p.stockQty > 0 ? p.stockQty : (qtyByProdId.get(p.id) ?? p.stockQty),
            }));
          }
        }
      }
    }

    const sortedProducts = normalizedProducts.sort((a, b) => {
      const tb = new Date(b.updatedAt || b.createdAt || b.entryDate).getTime() || 0;
      const ta = new Date(a.updatedAt || a.createdAt || a.entryDate).getTime() || 0;
      return tb - ta;
    });

    // Lookup owned products so sale items missing name or purchasePrice get enriched cleanly
    const productById = new Map<string, Product>();
    sortedProducts.forEach((p) => {
      productById.set(String(p.id).toLowerCase(), p);
    });

    const sortedInvoices = rawSales
      .map(normalizeSaleRow)
      .map((inv) => {
        const enrichedItems = inv.items.map((it) => {
          const prod = it.productId ? productById.get(String(it.productId).toLowerCase()) : undefined;
          if (!prod) return it;
          const isGenericName =
            !it.name ||
            it.name.trim().toLowerCase() === 'item' ||
            it.name.trim().toLowerCase() === 'product';
          return {
            ...it,
            name: isGenericName ? prod.name : it.name,
            brand: it.brand || prod.brand,
            model: it.model || prod.model,
            unit: it.unit || prod.unit,
            purchasePrice: it.purchasePrice > 0 ? it.purchasePrice : prod.purchasePrice,
            unitPrice: it.unitPrice > 0 ? it.unitPrice : prod.sellingPrice,
            totalPrice:
              it.totalPrice > 0
                ? it.totalPrice
                : roundMoney((it.unitPrice > 0 ? it.unitPrice : prod.sellingPrice) * it.qty),
          };
        });
        const itemsCost = enrichedItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0);
        const totalCost = inv.totalCost > 0 ? inv.totalCost : itemsCost;
        const profit =
          inv.profit !== 0 || totalCost <= 0
            ? inv.profit
            : roundMoney(inv.grandTotal - totalCost);
        return {
          ...inv,
          items: enrichedItems,
          totalCost,
          profit,
        };
      })
      .sort((a, b) => {
        const tb = new Date(b.createdAt || b.saleDate).getTime() || 0;
        const ta = new Date(a.createdAt || a.saleDate).getTime() || 0;
        return tb - ta;
      });

    const sortedExpenses = expRes.error
      ? []
      : filterByUser(expRes.data || [], effectiveExpensesTable)
          .map(normalizeExpenseRow)
          .sort((a, b) => {
            if (b.expenseDate !== a.expenseDate) return b.expenseDate.localeCompare(a.expenseDate);
            return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
          });

    let rawStockInvoices = stockInvRes.error
      ? []
      : filterByUser(stockInvRes.data || [], effectiveStockInvoicesTable);
    const ownedPurchaseIds = rawStockInvoices.map((r) => String(r.id)).filter(Boolean);
    const purchaseHasItems = (r: any) =>
      parseJsonArray<any>(r.items ?? r.purchase_items ?? r.products).length > 0;
    if (rawStockInvoices.some((r) => !purchaseHasItems(r)) && ownedPurchaseIds.length > 0) {
      const ownedPurSet = new Set(ownedPurchaseIds);
      const purChildTbl = 'purchase_items';
      if (discoveredTablesListCache.size === 0 || discoveredTablesListCache.has(purChildTbl)) {
        const purFkCols = ['stock_invoice_id', 'purchase_id', 'invoice_id', 'stock_purchase_id'];
        for (const fkCol of purFkCols) {
          const childCols = discoveredColumnsCache.get(purChildTbl);
          if (childCols && childCols.size > 0 && !childCols.has(fkCol)) continue;
          const childRes = await client
            .from(purChildTbl)
            .select('*')
            .in(fkCol, ownedPurchaseIds.slice(0, 500));
          if (!childRes.error && childRes.data && childRes.data.length > 0) {
            const grouped = new Map<string, any[]>();
            childRes.data.forEach((it: any) => {
              const pid = String(
                it[fkCol] ?? it.stock_invoice_id ?? it.purchase_id ?? it.invoice_id ?? ''
              );
              if (!pid || !ownedPurSet.has(pid)) return;
              const arr = grouped.get(pid) || [];
              arr.push(it);
              grouped.set(pid, arr);
            });
            rawStockInvoices = rawStockInvoices.map((r) => {
              if (purchaseHasItems(r)) return r;
              const matched = grouped.get(String(r.id));
              return matched && matched.length > 0 ? { ...r, items: matched } : r;
            });
            break;
          }
          if (childRes.error) {
            const missingCol = extractMissingColumnFromError(childRes.error.message || '');
            if (missingCol) {
              rememberMissingColumn(purChildTbl, missingCol);
              continue;
            }
            break;
          }
        }
      }
    }

    const sortedStockInvoices = rawStockInvoices
      .map(normalizeStockInvoiceRow)
      .map((inv) => {
        let priceAdjusted = false;
        const enrichedItems = inv.items.map((it) => {
          const prod = it.productId ? productById.get(String(it.productId).toLowerCase()) : undefined;
          if (!prod) return it;
          const looksLikeSellingPrice =
            prod.purchasePrice > 0 &&
            prod.sellingPrice > 0 &&
            prod.purchasePrice !== prod.sellingPrice &&
            roundMoney(it.unitPrice) === roundMoney(prod.sellingPrice);
          const nextUnitPrice =
            it.unitPrice <= 0 || looksLikeSellingPrice ? roundMoney(prod.purchasePrice) : it.unitPrice;
          if (nextUnitPrice !== it.unitPrice) priceAdjusted = true;
          const nextTotalPrice =
            nextUnitPrice !== it.unitPrice || it.totalPrice <= 0
              ? roundMoney(nextUnitPrice * it.qty)
              : it.totalPrice;
          return {
            ...it,
            productName:
              !it.productName || it.productName === 'Product' ? prod.name : it.productName,
            brand: it.brand || prod.brand,
            model: it.model || prod.model,
            sku: it.sku || prod.sku || '',
            color: it.color || (prod.colors || []).filter(Boolean).join(', '),
            ram: it.ram || prod.ram || '',
            rom: it.rom || prod.rom || '',
            imeiOrSerial: it.imeiOrSerial || prod.imeiOrSerial || '',
            unit: it.unit || prod.unit || 'piece',
            unitPrice: nextUnitPrice,
            totalPrice: nextTotalPrice,
          };
        });
        if (!priceAdjusted) {
          return { ...inv, items: enrichedItems };
        }
        const nextSubtotal = roundMoney(enrichedItems.reduce((s, it) => s + it.totalPrice, 0));
        const nextTotal = Math.max(0, roundMoney(nextSubtotal - (inv.discount || 0)));
        const wasPaidInFull = inv.dueAmount <= 0 || inv.paymentStatus === 'paid';
        const nextPaid = wasPaidInFull ? nextTotal : Math.min(inv.paidAmount, nextTotal);
        const nextDue = Math.max(0, roundMoney(nextTotal - nextPaid));
        const nextStatus: InvoicePaymentStatus =
          nextDue <= 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'due';
        return {
          ...inv,
          items: enrichedItems,
          subtotal: nextSubtotal,
          totalAmount: nextTotal,
          paidAmount: nextPaid,
          dueAmount: nextDue,
          paymentStatus: nextStatus,
        };
      })
      .sort((a, b) => {
        if (b.purchaseDate !== a.purchaseDate) return b.purchaseDate.localeCompare(a.purchaseDate);
        return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
      });

    return {
      products: sortedProducts,
      invoices: sortedInvoices,
      customers: filterByUser(custRes.data || [], effectiveCustomersTable).map(normalizeCustomerRow),
      salesmen: smRes.error ? [] : filterByUser(smRes.data || [], m.salesmen).map(normalizeSalesmanRow),
      expenses: sortedExpenses,
      stockInvoices: sortedStockInvoices,
      shopSettings: shopRows.length > 0 ? normalizeShopSettingsRow(shopRows[0]) : null,
      businessId: discoveredBusinessId || undefined,
      warnings: errors,
      missingOptionalTables,
    };
  })();

  inFlightFetchMap.set(dedupeKey, execPromise);
  try {
    return await execPromise;
  } finally {
    inFlightFetchMap.delete(dedupeKey);
  }
}

export async function completeSaleInSupabase(
  client: SupabaseClient,
  config: SupabaseConfig,
  invoice: SaleInvoice,
  updatedProducts: Product[],
  customerToSync: Customer | null,
  userId?: string,
  businessId?: string
): Promise<{ error: string | null }> {
  const m = { ...DEFAULT_TABLE_MAPPING, ...(config.tableMapping || {}) };
  const saleRes = await smartUpsertRow(
    client,
    m.sales,
    toSaleRow(invoice, userId, businessId, m.sales)
  );
  if (saleRes.error) {
    return { error: `Sales sync: ${saleRes.error.message}` };
  }

  // Try atomic RPC first, then fall back cleanly to parallel column-synced updates
  const updatesPayload = invoice.items
    .filter((it) => it.productId && isUuid(it.productId) && it.qty > 0)
    .map((it) => ({ product_id: it.productId, qty: roundStockQty(it.qty) }));

  let atomicOk = false;
  if (updatesPayload.length > 0) {
    try {
      const rpcRes = await client.rpc('complete_sale_atomic', {
        p_sale_id: ensureUuid(invoice.id),
        p_stock_updates: updatesPayload,
      });
      if (!rpcRes.error) atomicOk = true;
    } catch {
      atomicOk = false;
    }
  }

  const followUps: Promise<any>[] = [];
  if (!atomicOk) {
    updatedProducts.forEach((up) => {
      followUps.push(
        fastUpdateStockQty(client, m.products, up.id, up.stockQty, userId).then((res) => {
          if (res.error) {
            return smartUpsertRow(
              client,
              m.products,
              toProductRow(up, userId, businessId, m.products)
            );
          }
          return res;
        })
      );
    });
  }
  if (customerToSync) {
    followUps.push(
      smartUpsertRow(
        client,
        m.customers,
        toCustomerRow(customerToSync, userId, businessId)
      )
    );
  }
  const results = await Promise.all(followUps);
  const firstErr = results.find((r) => r?.error)?.error?.message;
  return { error: firstErr || null };
}

export async function broadcastInvoiceEvent(
  client: SupabaseClient,
  event: 'sale_invoice_created' | 'stock_invoice_created',
  payload: Record<string, any>,
  userId?: string,
  businessId?: string
): Promise<void> {
  try {
    const channelKey = `hisabnexa-live-sync-${userId || businessId || 'anon'}`;
    const ch = client.channel(channelKey);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(finish, 1800);
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try {
            await ch.send({
              type: 'broadcast',
              event,
              payload: {
                ...payload,
                source: 'web',
                userId: userId || null,
                businessId: businessId || null,
                sentAt: new Date().toISOString(),
              },
            });
          } catch {
            // Non-blocking broadcast
          }
          clearTimeout(timer);
          finish();
        }
      });
    });
    await client.removeChannel(ch);
  } catch {
    // Non-blocking realtime notification
  }
}

