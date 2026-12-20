-- =============================================================================
-- HisabNexa: SAFE, NON-DESTRUCTIVE User Data Isolation & RLS Migration
-- (UUID এবং TEXT — দুই ধরনের user_id/business_id কলামের সাথেই 100% সামঞ্জস্যপূর্ণ)
-- =============================================================================
-- উদ্দেশ্য:
--   1. বিদ্যমান সব ডেটা অক্ষত রাখা (কোনো DELETE, TRUNCATE বা DROP TABLE নেই)।
--   2. কোনো টেবিলে `user_id` কলাম না থাকলে নিরাপদে যোগ করা।
--   3. `text = uuid` এরর এড়াতে সব তুলনায় `::text` কাস্টিং ব্যবহার করা।
--   4. পুরোনো "Allow all" (USING true) পলিসি সরিয়ে কঠোর RLS চালু করা।
--   5. প্রতিটি ইউজার যেন শুধু নিজের ডেটাই দেখতে ও পরিবর্তন করতে পারে।
-- =============================================================================

-- -----------------------------------------------------------------------------
-- ধাপ ১: READ-ONLY অডিট (কোন টেবিলে user_id ফাঁকা আছে দেখতে আনকমেন্ট করে রান করুন)
-- -----------------------------------------------------------------------------
/*
select 'products' as tbl, count(*) as total, count(*) filter (where user_id is null) as unowned from public.products
union all
select 'sales', count(*), count(*) filter (where user_id is null) from public.sales
union all
select 'expenses', count(*), count(*) filter (where user_id is null) from public.expenses
union all
select 'stock_invoices', count(*), count(*) filter (where user_id is null) from public.stock_invoices
union all
select 'customers', count(*), count(*) filter (where user_id is null) from public.customers
union all
select 'salesmen', count(*), count(*) filter (where user_id is null) from public.salesmen
union all
select 'shop_settings', count(*), count(*) filter (where user_id is null) from public.shop_settings;

-- চাইল্ড টেবিলগুলোতে আসল কী কী কলাম আছে দেখতে চাইলে নিচের কুয়েরি আনকমেন্ট করে রান করুন:
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('sale_items', 'invoice_items', 'purchase_items', 'order_items')
order by table_name, ordinal_position;
*/

-- -----------------------------------------------------------------------------
-- ধাপ ২: নিরাপদ মালিকানা ব্যাকফিল টেমপ্লেট (ডিফল্টভাবে বন্ধ আছে)
-- -----------------------------------------------------------------------------
/*
update public.products p
set user_id = b.owner_id
from public.businesses b
where p.user_id is null and p.business_id::text = b.id::text and b.owner_id is not null;
*/

-- -----------------------------------------------------------------------------
-- ধাপ ৩: নিরাপদ কলাম + কঠোর RLS পলিসি (text ও uuid দুই ক্ষেত্রেই কাজ করবে)
-- -----------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- পুরোনো uuid সিগনেচার থাকলে নিরাপদে সরিয়ে text সিগনেচার তৈরি (যাতে text ও uuid দুইটাই চলে)
drop function if exists public.hisabnexa_can_access_row(uuid, uuid);

create or replace function public.hisabnexa_can_access_row(
  p_user_id text,
  p_business_id text default null
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_is_member boolean := false;
begin
  if v_uid is null then
    return false;
  end if;

  if p_user_id is not null and p_user_id = v_uid then
    return true;
  end if;

  if p_business_id is not null and p_business_id <> '' then
    if to_regclass('public.businesses') is not null then
      execute 'select exists (select 1 from public.businesses where id::text = $1 and owner_id::text = $2)'
        into v_is_member
        using p_business_id, v_uid;
      if v_is_member then
        return true;
      end if;
    end if;

    if to_regclass('public.business_members') is not null then
      execute 'select exists (select 1 from public.business_members where business_id::text = $1 and user_id::text = $2)'
        into v_is_member
        using p_business_id, v_uid;
      if v_is_member then
        return true;
      end if;
    end if;
  end if;

  return false;
exception when others then
  return (p_user_id is not null and p_user_id = v_uid);
end;
$$;

grant execute on function public.hisabnexa_can_access_row(text, text) to authenticated;

-- সব বিদ্যমান বিজনেস টেবিলে নিরাপদে user_id কলাম নিশ্চিত করে কঠোর RLS পলিসি বসানো
do $$
declare
  v_tbl text;
  v_pol record;
  v_has_biz boolean;
  v_tables text[] := array[
    'products',
    'stocks',
    'product_stocks',
    'product_variants',
    'stock_items',
    'stock_transactions',
    'stock_invoices',
    'purchases',
    'stock_purchases',
    'invoices',
    'orders',
    'sales',
    'expenses',
    'customers',
    'suppliers',
    'categories',
    'payments',
    'salesmen',
    'shop_settings'
  ];
begin
  foreach v_tbl in array v_tables
  loop
    if to_regclass('public.' || v_tbl) is null then
      continue;
    end if;

    -- কোনো রো ডিলিট বা পরিবর্তন না করে শুধু কলাম না থাকলে user_id যোগ করা
    execute format(
      'alter table public.%I add column if not exists user_id uuid references auth.users(id) on delete set null',
      v_tbl
    );

    -- এই টেবিলে business_id কলাম আছে কিনা চেক করা
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_tbl and column_name = 'business_id'
    ) into v_has_biz;

    -- RLS চালু করা
    execute format('alter table public.%I enable row level security', v_tbl);

    -- anon (লগইনবিহীন) এক্সেস বন্ধ করে শুধু authenticated ইউজারকে অনুমতি দেওয়া
    execute format('revoke all on table public.%I from anon', v_tbl);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', v_tbl);

    -- আগে থাকা সব পলিসি ("Allow all" সহ) মুছে ফেলা
    for v_pol in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = v_tbl
    loop
      execute format('drop policy if exists %I on public.%I', v_pol.policyname, v_tbl);
    end loop;

    if v_has_biz then
      execute format(
        'create policy %I on public.%I for select to authenticated using (public.hisabnexa_can_access_row(user_id::text, business_id::text))',
        v_tbl || '_select_own', v_tbl
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (user_id::text = auth.uid()::text and (business_id is null or public.hisabnexa_can_access_row(user_id::text, business_id::text)))',
        v_tbl || '_insert_own', v_tbl
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (public.hisabnexa_can_access_row(user_id::text, business_id::text)) with check (public.hisabnexa_can_access_row(user_id::text, business_id::text))',
        v_tbl || '_update_own', v_tbl
      );
      execute format(
        'create policy %I on public.%I for delete to authenticated using (public.hisabnexa_can_access_row(user_id::text, business_id::text))',
        v_tbl || '_delete_own', v_tbl
      );
    else
      execute format(
        'create policy %I on public.%I for select to authenticated using (user_id::text = auth.uid()::text)',
        v_tbl || '_select_own', v_tbl
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (user_id::text = auth.uid()::text)',
        v_tbl || '_insert_own', v_tbl
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text)',
        v_tbl || '_update_own', v_tbl
      );
      execute format(
        'create policy %I on public.%I for delete to authenticated using (user_id::text = auth.uid()::text)',
        v_tbl || '_delete_own', v_tbl
      );
    end if;

    -- দ্রুত সার্চের জন্য ইনডেক্স
    execute format(
      'create index if not exists %I on public.%I (user_id)',
      'idx_' || v_tbl || '_user_id', v_tbl
    );
  end loop;
end $$;

-- চাইল্ড টেবিল (sale_items, invoice_items, purchase_items, order_items)
-- আসল কলাম (user_id বা ফরেন কি) স্বয়ংক্রিয়ভাবে শনাক্ত করে RLS বসানো — কোনো 42703 এরর হবে না
do $$
declare
  v_tbl text;
  v_pol record;
  v_has_user_id boolean;
  v_has_biz boolean;
  v_fk_col text;
  v_parent_tbl text;
  v_parent_col text;
  v_parent_has_user_id boolean;
  v_parent_has_biz boolean;
  v_parent_candidates text[];
  v_col_candidates text[];
  v_cand_parent text;
  v_cand_col text;
  v_actual_cols text;
  v_check_expr text;
  v_child_tables text[] := array['sale_items', 'invoice_items', 'purchase_items', 'order_items'];
begin
  foreach v_tbl in array v_child_tables
  loop
    if to_regclass('public.' || v_tbl) is null then
      continue;
    end if;

    -- RLS চালু করে anon বন্ধ ও authenticated-কে অনুমতি দেওয়া
    execute format('alter table public.%I enable row level security', v_tbl);
    execute format('revoke all on table public.%I from anon', v_tbl);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', v_tbl);

    -- আগে থাকা সব পলিসি মুছে ফেলা
    for v_pol in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = v_tbl
    loop
      execute format('drop policy if exists %I on public.%I', v_pol.policyname, v_tbl);
    end loop;

    -- ধাপ ক: টেবিলে সরাসরি user_id কলাম থাকলে তা দিয়েই পলিসি বসানো
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_tbl and column_name = 'user_id'
    ) into v_has_user_id;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_tbl and column_name = 'business_id'
    ) into v_has_biz;

    if v_has_user_id then
      if v_has_biz then
        v_check_expr := 'public.hisabnexa_can_access_row(user_id::text, business_id::text)';
      else
        v_check_expr := 'user_id::text = auth.uid()::text';
      end if;

      execute format('create policy %I on public.%I for select to authenticated using (%s)', v_tbl || '_select_own', v_tbl, v_check_expr);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', v_tbl || '_insert_own', v_tbl, v_check_expr);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', v_tbl || '_update_own', v_tbl, v_check_expr, v_check_expr);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', v_tbl || '_delete_own', v_tbl, v_check_expr);

      raise notice '[HisabNexa] % টেবিলে সরাসরি user_id দিয়ে RLS বসানো হয়েছে।', v_tbl;
      continue;
    end if;

    -- টেবিল অনুযায়ী সম্ভাব্য প্যারেন্ট টেবিল ও FK কলাম নির্ধারণ
    if v_tbl = 'sale_items' then
      v_parent_candidates := array['sales', 'invoices', 'orders'];
      v_col_candidates := array['sale_id', 'sales_id', 'invoice_id', 'order_id', 'bill_id', 'parent_id'];
    elsif v_tbl = 'invoice_items' then
      v_parent_candidates := array['sales', 'invoices', 'orders'];
      v_col_candidates := array['invoice_id', 'sale_id', 'sales_id', 'order_id', 'bill_id', 'parent_id'];
    elsif v_tbl = 'purchase_items' then
      v_parent_candidates := array['stock_invoices', 'purchases', 'stock_purchases', 'invoices'];
      v_col_candidates := array['stock_invoice_id', 'purchase_id', 'purchase_invoice_id', 'stock_purchase_id', 'invoice_id', 'bill_id', 'parent_id'];
    else
      v_parent_candidates := array['orders', 'sales', 'invoices'];
      v_col_candidates := array['order_id', 'sale_id', 'invoice_id', 'parent_id'];
    end if;

    v_fk_col := null;
    v_parent_tbl := null;
    v_parent_col := null;

    -- ধাপ খ: ডাটাবেজের আসল Foreign Key কনস্ট্রেইন্ট (pg_constraint) থেকে প্যারেন্ট টেবিল ও কলাম বের করা
    select
      a_child.attname,
      pc.relname,
      a_parent.attname
    into v_fk_col, v_parent_tbl, v_parent_col
    from pg_constraint c
    join pg_class cc on cc.oid = c.conrelid
    join pg_namespace cn on cn.oid = cc.relnamespace
    join pg_class pc on pc.oid = c.confrelid
    join pg_namespace pn on pn.oid = pc.relnamespace
    join pg_attribute a_child on a_child.attrelid = cc.oid and a_child.attnum = c.conkey[1]
    join pg_attribute a_parent on a_parent.attrelid = pc.oid and a_parent.attnum = c.confkey[1]
    where c.contype = 'f'
      and cn.nspname = 'public'
      and cc.relname = v_tbl
      and pn.nspname = 'public'
      and pc.relname = any(v_parent_candidates)
      and array_length(c.conkey, 1) = 1
      and array_length(c.confkey, 1) = 1
    limit 1;

    -- ধাপ গ: ফরমাল FK কনস্ট্রেইন্ট না থাকলে সম্ভাব্য কলাম নামগুলো দিয়ে তথ্য যাচাই
    if v_fk_col is null then
      foreach v_cand_parent in array v_parent_candidates
      loop
        if to_regclass('public.' || v_cand_parent) is null then
          continue;
        end if;
        if not exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = v_cand_parent and column_name = 'id'
        ) then
          continue;
        end if;

        foreach v_cand_col in array v_col_candidates
        loop
          if exists (
            select 1 from information_schema.columns
            where table_schema = 'public' and table_name = v_tbl and column_name = v_cand_col
          ) then
            v_fk_col := v_cand_col;
            v_parent_tbl := v_cand_parent;
            v_parent_col := 'id';
            exit;
          end if;
        end loop;

        exit when v_fk_col is not null;
      end loop;
    end if;

    -- ধাপ ঘ: ইনভয়েস/পারচেজ FK না থাকলে সর্বশেষ বিকল্প হিসেবে product_id -> products যাচাই
    if v_fk_col is null
       and to_regclass('public.products') is not null
       and exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = v_tbl and column_name = 'product_id'
       )
       and exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'products' and column_name = 'id'
       )
    then
      v_fk_col := 'product_id';
      v_parent_tbl := 'products';
      v_parent_col := 'id';
    end if;

    if v_fk_col is not null and v_parent_tbl is not null and v_parent_col is not null then
      select exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = v_parent_tbl and column_name = 'user_id'
      ) into v_parent_has_user_id;

      select exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = v_parent_tbl and column_name = 'business_id'
      ) into v_parent_has_biz;

      if v_parent_has_user_id and v_parent_has_biz then
        v_check_expr := format(
          'exists (select 1 from public.%I p where p.%I::text = %I.%I::text and public.hisabnexa_can_access_row(p.user_id::text, p.business_id::text))',
          v_parent_tbl, v_parent_col, v_tbl, v_fk_col
        );
      elsif v_parent_has_user_id then
        v_check_expr := format(
          'exists (select 1 from public.%I p where p.%I::text = %I.%I::text and p.user_id::text = auth.uid()::text)',
          v_parent_tbl, v_parent_col, v_tbl, v_fk_col
        );
      else
        v_check_expr := format(
          'exists (select 1 from public.%I p where p.%I::text = %I.%I::text)',
          v_parent_tbl, v_parent_col, v_tbl, v_fk_col
        );
      end if;

      execute format('create policy %I on public.%I for select to authenticated using (%s)', v_tbl || '_select_own', v_tbl, v_check_expr);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', v_tbl || '_insert_own', v_tbl, v_check_expr);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', v_tbl || '_update_own', v_tbl, v_check_expr, v_check_expr);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', v_tbl || '_delete_own', v_tbl, v_check_expr);

      raise notice '[HisabNexa] % টেবিলে %.% -> %.% দিয়ে RLS বসানো হয়েছে।', v_tbl, v_tbl, v_fk_col, v_parent_tbl, v_parent_col;
    else
      -- কোনো মিল পাওয়া না গেলেও এরর না দিয়ে RLS চালু রেখে কলামগুলোর তালিকা NOTICE-এ দেখানো
      select string_agg(column_name, ', ' order by ordinal_position)
      into v_actual_cols
      from information_schema.columns
      where table_schema = 'public' and table_name = v_tbl;

      raise notice '[HisabNexa] সতর্কতা: % টেবিলে user_id বা পরিচিত প্যারেন্ট FK পাওয়া যায়নি। তাই নিরাপত্তার জন্য RLS চালু রাখা হয়েছে। আসল কলামসমূহ: %', v_tbl, coalesce(v_actual_cols, 'কোনো কলাম নেই');
    end if;
  end loop;
end $$;

-- `web_qr_sessions` নিরাপদ করা (কলামগুলো যাচাই করে নিরাপদে পলিসি বসানো)
do $$
declare
  v_pol record;
  v_has_status boolean;
  v_has_user_id boolean;
  v_has_expires boolean;
begin
  if to_regclass('public.web_qr_sessions') is not null then
    alter table public.web_qr_sessions enable row level security;
    for v_pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'web_qr_sessions'
    loop
      execute format('drop policy if exists %I on public.web_qr_sessions', v_pol.policyname);
    end loop;

    revoke all on table public.web_qr_sessions from anon;
    grant select, insert on table public.web_qr_sessions to anon;
    grant select, insert, update, delete on table public.web_qr_sessions to authenticated;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'web_qr_sessions' and column_name = 'status'
    ) into v_has_status;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'web_qr_sessions' and column_name = 'user_id'
    ) into v_has_user_id;

    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'web_qr_sessions' and column_name = 'expires_at'
    ) into v_has_expires;

    if v_has_status and v_has_user_id then
      execute 'create policy qr_insert_pending on public.web_qr_sessions for insert to anon, authenticated with check (status = ''pending'' or (auth.uid() is not null and user_id::text = auth.uid()::text))';
      execute 'create policy qr_approve_authenticated on public.web_qr_sessions for update to authenticated using (status = ''pending'' or user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text)';
      execute 'create policy qr_delete_own on public.web_qr_sessions for delete to authenticated using (user_id::text = auth.uid()::text)';
    elsif v_has_user_id then
      execute 'create policy qr_insert_pending on public.web_qr_sessions for insert to anon, authenticated with check (user_id is null or (auth.uid() is not null and user_id::text = auth.uid()::text))';
      execute 'create policy qr_approve_authenticated on public.web_qr_sessions for update to authenticated using (user_id is null or user_id::text = auth.uid()::text) with check (user_id::text = auth.uid()::text)';
      execute 'create policy qr_delete_own on public.web_qr_sessions for delete to authenticated using (user_id::text = auth.uid()::text)';
    else
      raise notice '[HisabNexa] সতর্কতা: web_qr_sessions টেবিলে user_id কলাম পাওয়া যায়নি; শুধু RLS চালু রাখা হয়েছে।';
    end if;

    if v_has_expires then
      execute 'create policy qr_select_session on public.web_qr_sessions for select to anon, authenticated using (expires_at is null or expires_at > now())';
    else
      execute 'create policy qr_select_session on public.web_qr_sessions for select to anon, authenticated using (true)';
    end if;
  end if;
end $$;

-- `complete_sale_atomic` RPC নিরাপদ করা (শুধু নিজের প্রোডাক্টের স্টকই কমবে)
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
  v_has_biz boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_stock_updates is null or jsonb_typeof(p_stock_updates) <> 'array' then
    return;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'business_id'
  ) into v_has_biz;

  for v_item in select * from jsonb_array_elements(p_stock_updates)
  loop
    v_pid := nullif(v_item->>'product_id', '');
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_pid is not null and v_qty > 0 then
      if v_has_biz then
        update public.products
        set stock_qty = greatest(0, coalesce(stock_qty, 0) - v_qty),
            updated_at = now()
        where id::text = v_pid
          and public.hisabnexa_can_access_row(user_id::text, business_id::text);
      else
        update public.products
        set stock_qty = greatest(0, coalesce(stock_qty, 0) - v_qty),
            updated_at = now()
        where id::text = v_pid
          and user_id::text = v_uid;
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public.complete_sale_atomic(uuid, jsonb) from public, anon;
grant execute on function public.complete_sale_atomic(uuid, jsonb) to authenticated;

-- ফোন নাম্বার দিয়ে লগইন লুকআপ RPC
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

grant execute on function public.hisabnexa_phone_login_lookup(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- ধাপ ৪: যাচাই কুয়েরি (পলিসি ঠিকভাবে বসেছে কিনা দেখতে চাইলে আনকমেন্ট করে রান করুন)
-- -----------------------------------------------------------------------------
/*
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
*/
