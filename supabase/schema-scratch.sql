-- Scratch schema reconstructed for the two POS RPCs (PostgreSQL 14, disposable cluster).
-- NOT the live DDL: base tables/functions are reconstructed from how the repo and client use them.
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('app_metadata', jsonb_build_object('role', coalesce(current_setting('test.role', true),''))) $$;

create table public.pos_sales (
  id uuid primary key, receipt_number text unique not null, subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0, total numeric(12,2) not null default 0,
  payment_method text not null default 'cash', customer_name text not null default '', customer_phone text not null default '',
  created_at timestamptz not null default now(), created_by uuid);
create table public.pos_sale_items (
  id serial primary key, sale_id uuid not null references public.pos_sales(id), product_id text not null, variant_id text not null,
  product_title text not null default '', variant_label text not null default '', quantity integer not null,
  unit_price numeric(12,2) not null default 0, line_total numeric(12,2) not null default 0, item_discount numeric(12,2) not null default 0);
create table public.pos_returns (
  event_id uuid primary key, return_id uuid unique not null, sale_id uuid not null references public.pos_sales(id),
  product_id text not null, variant_id text not null, product_title text not null default '', variant_label text not null default '',
  quantity integer not null check (quantity > 0), refund_amount numeric(12,2) not null default 0, restock boolean not null default true,
  reason text not null default '', refund_method text not null default 'cash', batch_id text not null default '',
  created_by uuid, created_at timestamptz not null default now());
create table public.pos_offline_events (
  event_id uuid primary key, event_type text not null, payload jsonb not null,
  applied_at timestamptz, created_at timestamptz not null default now());
alter table public.pos_offline_events add constraint pos_offline_events_event_type_check
  check (event_type = any (array['sale','restock','product_upsert','adjustment','return','expense','customer_payment','closing','purchase','expense_edit']::text[]));
create table public.pos_sale_edits (
  edit_id uuid primary key default gen_random_uuid(), sale_id uuid not null, at timestamptz not null default now(),
  actor text not null default '', kind text not null, detail text not null default '', before_total numeric, after_total numeric);
create table public.pos_invoice_edits (event_id uuid primary key, sale_id uuid not null, payload jsonb not null, created_by uuid, created_at timestamptz default now());
create table public.inventory_stock (
  product_id text not null, variant_id text not null, product_title text not null default '', variant_label text not null default '',
  sku text, quantity integer not null default 0, low_stock_threshold integer, updated_at timestamptz default now(),
  primary key (product_id, variant_id));
create table public.store_state (id int primary key, public_state jsonb, updated_at timestamptz default now());
create table public.pos_expenses (event_id uuid primary key, expense_id uuid unique, title text, amount numeric, category text, note text, created_by uuid, created_at timestamptz default now());
create table public.pos_closings (event_id uuid primary key, closing_id uuid unique, business_date date, total_sales numeric, total_returns numeric, net_total numeric, created_by uuid, created_at timestamptz default now());
create table public.pos_customer_payments (event_id uuid primary key, payment_id uuid unique, customer_name text, customer_phone text, amount numeric, method text, note text, created_by uuid, created_at timestamptz default now());
create table public.pos_purchases (event_id uuid primary key, purchase_id uuid unique, supplier text, total numeric, paid_from text, note text, created_by uuid, created_at timestamptz default now());
create table public.pos_purchase_items (purchase_id uuid, position int, product_id text, variant_id text, product_title text, variant_label text, quantity int, unit_cost numeric, primary key(purchase_id,position));
create table public.pos_variant_costs (product_id text, variant_id text, unit_cost numeric, updated_at timestamptz default now(), primary key(product_id,variant_id));

-- stock movement routine used by every POS write (reconstructed)
create or replace function public.inventory_adjust_stock(p_product_id text, p_variant_id text, p_product_title text, p_variant_label text, p_sku text, p_delta integer, p_reason text, p_note text)
returns void language plpgsql as $$
declare v_qty integer;
begin
  select quantity into v_qty from public.inventory_stock where product_id=p_product_id and variant_id=p_variant_id for update;
  if v_qty is null then raise exception 'الصنف غير موجود في المخزون: % / %', p_product_id, p_variant_id; end if;
  if v_qty + p_delta < 0 then raise exception 'رصيد المخزون لا يكفي'; end if;
  update public.inventory_stock set quantity = quantity + p_delta, updated_at = now() where product_id=p_product_id and variant_id=p_variant_id;
end $$;

create or replace function public.pos_create_sale(p_sale_id uuid, p_receipt text, p_subtotal numeric, p_discount numeric, p_total numeric, p_method text, p_note text, p_items jsonb)
returns void language plpgsql as $$
declare v_item jsonb;
begin
  insert into public.pos_sales(id,receipt_number,subtotal,discount,total,payment_method) values (p_sale_id,p_receipt,p_subtotal,p_discount,p_total,p_method);
  for v_item in select value from jsonb_array_elements(p_items) loop
    insert into public.pos_sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount)
    values (p_sale_id, v_item->>'product_id', v_item->>'variant_id', coalesce(v_item->>'product_title',''), coalesce(v_item->>'variant_label',''),
      (v_item->>'quantity')::int, coalesce((v_item->>'unit_price')::numeric,0), coalesce((v_item->>'line_total')::numeric,0), coalesce((v_item->>'item_discount')::numeric,0));
    perform public.inventory_adjust_stock(v_item->>'product_id', v_item->>'variant_id', coalesce(v_item->>'product_title',''), coalesce(v_item->>'variant_label',''), nullif(v_item->>'sku',''), -((v_item->>'quantity')::int), 'sale', p_receipt);
  end loop;
end $$;

-- stub auth.users for the scratch database
create table if not exists auth.users(id uuid primary key);
do $$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; end $$;
grant usage on schema public to authenticated, anon;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
grant execute on function auth.jwt() to authenticated, anon;

create or replace function public.t_ok(p_name text, p_cond boolean, p_detail text default '')
returns void language plpgsql as $$ begin
  raise notice '% | % | %', case when p_cond then 'PASS' else 'FAIL' end, p_name, coalesce(p_detail,'');
end $$;
