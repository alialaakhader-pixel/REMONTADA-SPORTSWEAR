import { neon } from '@neondatabase/serverless';
import { timingSafeEqual } from 'node:crypto';

// مسار تشغيل مرة واحدة لتوسيع مزامنة الكاشير (نفس محتوى supabase/migrations/20261207020000_pos_sync_extensions.sql).
// محمي بتوكن طويل في الهيدر x-migrate-token (من متغير البيئة POS_MIGRATE_TOKEN أو MIGRATE_TOKEN).
// كل SQL هنا إضافي وآمن لو اتشغّل أكتر من مرة. لازم يتشال بعد ما يتشغّل بنجاح.

const TOKEN = process.env.POS_MIGRATE_TOKEN || process.env.MIGRATE_TOKEN || '';

const sameToken = (given) => {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(TOKEN);
  if (!TOKEN || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  res.setHeader('cache-control', 'no-store, private');
  if (!TOKEN) return res.status(503).json({ error: 'migration token not configured' });
  if (!sameToken(req.headers['x-migrate-token'])) return res.status(401).json({ error: 'unauthorized' });

  const steps = [];
  try {
    const sql = neon(process.env.DATABASE_URL);

    await sql`alter table public.pos_sales add column if not exists customer_name text not null default '';`;
    steps.push("أعمدة الفواتير (اسم/تليفون العميل)");
    await sql`alter table public.pos_sales add column if not exists customer_phone text not null default '';`;
    steps.push("step");
    await sql`alter table public.pos_sale_items add column if not exists item_discount numeric(12,2) not null default 0;`;
    steps.push("عمود خصم الصنف في بنود الفاتورة");
    await sql`alter table public.pos_returns add column if not exists refund_method text not null default 'cash';`;
    steps.push("طريقة رد المبلغ في المرتجعات");
    await sql`alter table public.pos_expenses add column if not exists paid_from text not null default 'cash';`;
    steps.push("مصدر دفع المصروف");
    await sql`create table if not exists public.pos_customer_payments (
  event_id uuid primary key,
  payment_id uuid not null unique,
  customer_name text not null default '',
  customer_phone text not null default '',
  amount numeric(12,2) not null check (amount >= 0),
  method text not null default 'cash',
  note text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);`;
    steps.push("جدول دفعات العملاء");
    await sql`alter table public.pos_customer_payments enable row level security;`;
    steps.push("step");
    await sql`drop policy if exists "admin pos customer payments access" on public.pos_customer_payments;`;
    steps.push("step");
    await sql`create policy "admin pos customer payments access" on public.pos_customer_payments
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');`;
    steps.push("step");
    await sql`grant select, insert, update, delete on public.pos_customer_payments to authenticated;`;
    steps.push("step");
    await sql`create index if not exists pos_customer_payments_created_at_idx on public.pos_customer_payments(created_at desc);`;
    steps.push("step");
    await sql`create index if not exists pos_customer_payments_phone_idx on public.pos_customer_payments(customer_phone);`;
    steps.push("step");
    await sql`create table if not exists public.pos_closings (
  event_id uuid primary key,
  closing_id uuid not null unique,
  business_date date not null,
  orders_count integer not null default 0,
  total_sales numeric(12,2) not null default 0,
  total_returns numeric(12,2) not null default 0,
  total_expenses numeric(12,2) not null default 0,
  net_total numeric(12,2) not null default 0,
  cash_total numeric(12,2) not null default 0,
  instapay_total numeric(12,2) not null default 0,
  wallet_total numeric(12,2) not null default 0,
  note text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);`;
    steps.push("جدول تقفيل اليوم");
    await sql`alter table public.pos_closings enable row level security;`;
    steps.push("step");
    await sql`drop policy if exists "admin pos closings access" on public.pos_closings;`;
    steps.push("step");
    await sql`create policy "admin pos closings access" on public.pos_closings
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');`;
    steps.push("step");
    await sql`grant select, insert, update, delete on public.pos_closings to authenticated;`;
    steps.push("step");
    await sql`create index if not exists pos_closings_date_idx on public.pos_closings(business_date desc);`;
    steps.push("step");
    await sql`create table if not exists public.pos_purchases (
  event_id uuid primary key,
  purchase_id uuid not null unique,
  supplier text not null default '',
  total numeric(12,2) not null default 0,
  paid_from text not null default 'cash',
  note text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);`;
    steps.push("جدول المشتريات وبنودها");
    await sql`alter table public.pos_purchases enable row level security;`;
    steps.push("step");
    await sql`drop policy if exists "admin pos purchases access" on public.pos_purchases;`;
    steps.push("step");
    await sql`create policy "admin pos purchases access" on public.pos_purchases
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');`;
    steps.push("step");
    await sql`grant select, insert, update, delete on public.pos_purchases to authenticated;`;
    steps.push("step");
    await sql`create index if not exists pos_purchases_created_at_idx on public.pos_purchases(created_at desc);`;
    steps.push("step");
    await sql`create table if not exists public.pos_purchase_items (
  purchase_id uuid not null references public.pos_purchases(purchase_id) on delete cascade,
  position integer not null default 0,
  product_id text not null default '',
  variant_id text not null default '',
  product_title text not null default '',
  variant_label text not null default '',
  quantity integer not null default 0,
  unit_cost numeric(12,2) not null default 0,
  primary key (purchase_id, position)
);`;
    steps.push("step");
    await sql`alter table public.pos_purchase_items enable row level security;`;
    steps.push("step");
    await sql`drop policy if exists "admin pos purchase items access" on public.pos_purchase_items;`;
    steps.push("step");
    await sql`create policy "admin pos purchase items access" on public.pos_purchase_items
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');`;
    steps.push("step");
    await sql`grant select, insert, update, delete on public.pos_purchase_items to authenticated;`;
    steps.push("step");
    await sql`create table if not exists public.pos_variant_costs (
  product_id text not null,
  variant_id text not null,
  unit_cost numeric(12,2) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (product_id, variant_id)
);`;
    steps.push("جدول تكلفة الأصناف");
    await sql`alter table public.pos_variant_costs enable row level security;`;
    steps.push("step");
    await sql`drop policy if exists "admin pos variant costs access" on public.pos_variant_costs;`;
    steps.push("step");
    await sql`create policy "admin pos variant costs access" on public.pos_variant_costs
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');`;
    steps.push("step");
    await sql`grant select, insert, update, delete on public.pos_variant_costs to authenticated;`;
    steps.push("step");
    await sql`alter table public.pos_offline_events drop constraint if exists pos_offline_events_event_type_check;`;
    steps.push("أنواع الحركات الجديدة في جدول المزامنة");
    await sql`alter table public.pos_offline_events
  add constraint pos_offline_events_event_type_check
  check (event_type = any (array['sale','restock','product_upsert','adjustment','return','expense','customer_payment','closing','purchase','expense_edit']::text[]));`;
    steps.push("step");
    await sql`create or replace function public.pos_apply_invoice_edit(p_event_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sale uuid := nullif(p_payload->>'sale_id','')::uuid;
  v_items jsonb := p_payload->'items';
  v_existing jsonb;
  v_subtotal numeric;
  v_discount numeric;
  v_total numeric;
  v_item jsonb;
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'غير مصرح: يلزم حساب إدارة';
  end if;
  if v_sale is null then
    raise exception 'الفاتورة غير محددة';
  end if;
  if not exists (select 1 from public.pos_sales where id = v_sale) then
    raise exception 'الفاتورة غير موجودة على السيرفر بعد';
  end if;

  insert into public.pos_invoice_edits(event_id, sale_id, payload, created_by)
  values (p_event_id, v_sale, p_payload, auth.uid())
  on conflict (event_id) do nothing;
  if not found then
    select payload into v_existing from public.pos_invoice_edits where event_id = p_event_id;
    if v_existing is distinct from p_payload then
      raise exception 'معرف الحركة مكرر ببيانات مختلفة';
    end if;
    return jsonb_build_object('already_applied', true);
  end if;

  if v_items is not null and jsonb_typeof(v_items) = 'array' and jsonb_array_length(v_items) > 0 then
    delete from public.pos_sale_items where sale_id = v_sale;
    for v_item in select value from jsonb_array_elements(v_items)
    loop
      insert into public.pos_sale_items(sale_id, product_id, variant_id, product_title, variant_label, quantity, unit_price, line_total, item_discount)
      values (
        v_sale,
        coalesce(v_item->>'product_id',''),
        coalesce(v_item->>'variant_id',''),
        coalesce(v_item->>'product_title',''),
        coalesce(v_item->>'variant_label',''),
        greatest(0, coalesce((v_item->>'quantity')::integer, 0)),
        greatest(0, coalesce((v_item->>'unit_price')::numeric, 0)),
        greatest(0, coalesce((v_item->>'line_total')::numeric, coalesce((v_item->>'quantity')::numeric,0) * coalesce((v_item->>'unit_price')::numeric,0))),
        greatest(0, coalesce((v_item->>'item_discount')::numeric, 0))
      );
    end loop;
  end if;

  v_subtotal := (select coalesce(sum(line_total),0) from public.pos_sale_items where sale_id = v_sale);
  v_discount := greatest(0, coalesce((p_payload->>'discount')::numeric, 0));
  if v_discount > v_subtotal then v_discount := v_subtotal; end if;
  v_total := v_subtotal - v_discount;

  update public.pos_sales
     set subtotal = v_subtotal,
         discount = v_discount,
         total = v_total,
         customer_name = case when p_payload ? 'customer_name' then coalesce(p_payload->>'customer_name','') else customer_name end,
         customer_phone = case when p_payload ? 'customer_phone' then coalesce(p_payload->>'customer_phone','') else customer_phone end
   where id = v_sale;

  return jsonb_build_object('invoice_edited', true, 'sale_id', v_sale, 'subtotal', v_subtotal, 'discount', v_discount, 'total', v_total);
end;
$function$;`;
    steps.push("دالة تعديل الفاتورة (خصم الصنف + مقارنة البيانات + إمكانية مسح بيانات العميل)");
    await sql`revoke all on function public.pos_apply_invoice_edit(uuid, jsonb) from public, anon;`;
    steps.push("صلاحيات دالة تعديل الفاتورة");
    await sql`grant execute on function public.pos_apply_invoice_edit(uuid, jsonb) to authenticated;`;
    steps.push("step");
    await sql`create or replace function public.pos_apply_offline_event(p_event_id uuid, p_event_type text, p_payload jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_existing public.pos_offline_events%rowtype;
  v_result jsonb;
  v_product jsonb;
  v_products jsonb;
  v_next_products jsonb;
  v_variant jsonb;
  v_sold integer;
  v_returned integer;
  v_qty integer;
  v_sale_id uuid;
  v_purchase_id uuid;
  v_line jsonb;
  v_pos integer := 0;
  v_total numeric := 0;
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'غير مصرح: يلزم حساب إدارة';
  end if;
  if p_event_type not in ('sale','restock','product_upsert','adjustment','return','expense','customer_payment','closing','purchase','expense_edit') then
    raise exception 'نوع الحركة غير مدعوم';
  end if;
  insert into public.pos_offline_events(event_id,event_type,payload)
  values (p_event_id,p_event_type,p_payload)
  on conflict (event_id) do nothing;
  select * into v_existing from public.pos_offline_events where event_id=p_event_id for update;
  if v_existing.event_type <> p_event_type then raise exception 'معرف الحركة مستخدم لنوع آخر'; end if;
  if (v_existing.payload - '_applied') <> p_payload then raise exception 'معرف الحركة مكرر ببيانات مختلفة'; end if;
  if coalesce(v_existing.payload->>'_applied','false')='true' then
    return jsonb_build_object('already_applied',true);
  end if;

  if p_event_type='sale' then
    perform public.pos_create_sale(
      (p_payload->>'sale_id')::uuid,p_payload->>'receipt_number',
      coalesce((p_payload->>'subtotal')::numeric,0),coalesce((p_payload->>'discount')::numeric,0),
      coalesce((p_payload->>'total')::numeric,0),coalesce(p_payload->>'payment_method','cash'),
      p_payload->>'cashier_note',coalesce(p_payload->'items','[]'::jsonb)
    );
    if p_payload ? 'customer_name' or p_payload ? 'customer_phone' then
      update public.pos_sales
         set customer_name = coalesce(p_payload->>'customer_name',''),
             customer_phone = coalesce(p_payload->>'customer_phone','')
       where id = (p_payload->>'sale_id')::uuid;
    end if;
    v_result := jsonb_build_object('sale_id',p_payload->>'sale_id');
  elsif p_event_type in ('restock','adjustment') then
    perform public.inventory_adjust_stock(
      p_payload->>'product_id',p_payload->>'variant_id',p_payload->>'product_title',
      coalesce(p_payload->>'variant_label',''),p_payload->>'sku',
      (p_payload->>'quantity_delta')::integer,
      case when p_event_type='restock' then 'restock' else 'adjustment' end,
      coalesce(p_payload->>'note','حركة مخزون من برنامج الكاشير')
    );
    v_result := jsonb_build_object('inventory_updated',true);
  elsif p_event_type='product_upsert' then
    v_product := p_payload->'product';
    if jsonb_typeof(v_product) <> 'object' or coalesce(v_product->>'id','') = '' then
      raise exception 'بيانات المنتج غير مكتملة';
    end if;
    select coalesce(public_state->'products','[]'::jsonb) into v_products
      from public.store_state where id=1 for update;
    select coalesce(jsonb_agg(case when item->>'id'=v_product->>'id' then item || v_product else item end),'[]'::jsonb)
      into v_next_products from jsonb_array_elements(v_products) item;
    if not exists (select 1 from jsonb_array_elements(v_products) item where item->>'id'=v_product->>'id') then
      v_next_products := v_next_products || jsonb_build_array(v_product);
    end if;
    update public.store_state
      set public_state=jsonb_set(coalesce(public_state,'{}'::jsonb),'{products}',v_next_products,true),updated_at=now()
      where id=1;
    for v_variant in select value from jsonb_array_elements(coalesce(v_product->'variants','[]'::jsonb))
    loop
      insert into public.inventory_stock(product_id,variant_id,product_title,variant_label,sku,quantity)
      values (v_product->>'id',v_variant->>'id',coalesce(v_product->>'title','منتج'),
        coalesce(v_variant->>'label',concat_ws(' / ',v_variant->>'size',v_variant->>'colorName')),
        coalesce(v_variant->>'sku',v_variant->>'variantCode'),greatest(0,coalesce((v_variant->>'stockQty')::integer,0)))
      on conflict (product_id,variant_id) do update
        set product_title=excluded.product_title,variant_label=excluded.variant_label,sku=excluded.sku,updated_at=now();
    end loop;
    v_result := jsonb_build_object('product_id',v_product->>'id','saved',true);
  elsif p_event_type='return' then
    v_sale_id := (p_payload->>'sale_id')::uuid;
    v_qty := (p_payload->>'quantity')::integer;
    select coalesce(sum(quantity),0) into v_sold from public.pos_sale_items
      where sale_id=v_sale_id and product_id=p_payload->>'product_id' and variant_id=p_payload->>'variant_id';
    select coalesce(sum(quantity),0) into v_returned from public.pos_returns
      where sale_id=v_sale_id and product_id=p_payload->>'product_id' and variant_id=p_payload->>'variant_id';
    if v_qty <= 0 or v_qty > v_sold-v_returned then raise exception 'كمية المرتجع تتجاوز الكمية المباعة المتبقية'; end if;
    if coalesce((p_payload->>'restock')::boolean,true) then
      perform public.inventory_adjust_stock(p_payload->>'product_id',p_payload->>'variant_id',
        p_payload->>'product_title',coalesce(p_payload->>'variant_label',''),p_payload->>'sku',
        v_qty,'return',coalesce(p_payload->>'reason','مرتجع من الكاشير'));
    end if;
    insert into public.pos_returns(event_id,return_id,sale_id,product_id,variant_id,product_title,variant_label,quantity,refund_amount,restock,reason,refund_method,created_by)
    values (p_event_id,(p_payload->>'return_id')::uuid,v_sale_id,p_payload->>'product_id',p_payload->>'variant_id',
      coalesce(p_payload->>'product_title',''),coalesce(p_payload->>'variant_label',''),v_qty,
      coalesce((p_payload->>'refund_amount')::numeric,0),coalesce((p_payload->>'restock')::boolean,true),
      coalesce(p_payload->>'reason',''),coalesce(p_payload->>'refund_method','cash'),auth.uid());
    v_result := jsonb_build_object('returned',true);
  elsif p_event_type='expense' then
    insert into public.pos_expenses(event_id,expense_id,title,amount,category,note,paid_from,created_by)
    values (p_event_id,(p_payload->>'expense_id')::uuid,coalesce(p_payload->>'title','مصروف'),
      (p_payload->>'amount')::numeric,coalesce(p_payload->>'category','عام'),coalesce(p_payload->>'note',''),
      coalesce(p_payload->>'paid_from','cash'),auth.uid());
    v_result := jsonb_build_object('expense_saved',true);
  elsif p_event_type='expense_edit' then
    update public.pos_expenses
       set title = coalesce(nullif(p_payload->>'title',''), title),
           amount = coalesce((p_payload->>'amount')::numeric, amount),
           category = coalesce(nullif(p_payload->>'category',''), category),
           note = coalesce(p_payload->>'note', note),
           paid_from = coalesce(nullif(p_payload->>'paid_from',''), paid_from)
     where expense_id = (p_payload->>'expense_id')::uuid;
    if not found then raise exception 'المصروف غير موجود على السيرفر'; end if;
    v_result := jsonb_build_object('expense_edited',true);
  elsif p_event_type='customer_payment' then
    insert into public.pos_customer_payments(event_id,payment_id,customer_name,customer_phone,amount,method,note,created_by)
    values (p_event_id,(p_payload->>'payment_id')::uuid,coalesce(p_payload->>'customer_name',''),
      coalesce(p_payload->>'customer_phone',''),greatest(0,coalesce((p_payload->>'amount')::numeric,0)),
      coalesce(p_payload->>'method','cash'),coalesce(p_payload->>'note',''),auth.uid());
    v_result := jsonb_build_object('customer_payment_saved',true);
  elsif p_event_type='closing' then
    insert into public.pos_closings(event_id,closing_id,business_date,orders_count,total_sales,total_returns,total_expenses,net_total,cash_total,instapay_total,wallet_total,note,created_by)
    values (p_event_id,(p_payload->>'closing_id')::uuid,(p_payload->>'business_date')::date,
      coalesce((p_payload->>'orders_count')::integer,0),coalesce((p_payload->>'total_sales')::numeric,0),
      coalesce((p_payload->>'total_returns')::numeric,0),coalesce((p_payload->>'total_expenses')::numeric,0),
      coalesce((p_payload->>'net_total')::numeric,0),coalesce((p_payload->>'cash_total')::numeric,0),
      coalesce((p_payload->>'instapay_total')::numeric,0),coalesce((p_payload->>'wallet_total')::numeric,0),
      coalesce(p_payload->>'note',''),auth.uid());
    v_result := jsonb_build_object('closing_saved',true);
  elsif p_event_type='purchase' then
    v_purchase_id := (p_payload->>'purchase_id')::uuid;
    v_total := 0;
    for v_line in select value from jsonb_array_elements(coalesce(p_payload->'items','[]'::jsonb))
    loop
      v_total := v_total + greatest(0,coalesce((v_line->>'quantity')::numeric,0) * coalesce((v_line->>'unit_cost')::numeric,0));
    end loop;
    insert into public.pos_purchases(event_id,purchase_id,supplier,total,paid_from,note,created_by)
    values (p_event_id,v_purchase_id,coalesce(p_payload->>'supplier',''),v_total,
      coalesce(p_payload->>'paid_from','cash'),coalesce(p_payload->>'note',''),auth.uid());
    v_pos := 0;
    for v_line in select value from jsonb_array_elements(coalesce(p_payload->'items','[]'::jsonb))
    loop
      insert into public.pos_purchase_items(purchase_id,position,product_id,variant_id,product_title,variant_label,quantity,unit_cost)
      values (v_purchase_id,v_pos,coalesce(v_line->>'product_id',''),coalesce(v_line->>'variant_id',''),
        coalesce(v_line->>'product_title',''),coalesce(v_line->>'variant_label',''),
        greatest(0,coalesce((v_line->>'quantity')::integer,0)),greatest(0,coalesce((v_line->>'unit_cost')::numeric,0)));
      if coalesce(v_line->>'product_id','') <> '' and coalesce(v_line->>'variant_id','') <> '' then
        insert into public.pos_variant_costs(product_id,variant_id,unit_cost,updated_at)
        values (v_line->>'product_id',v_line->>'variant_id',greatest(0,coalesce((v_line->>'unit_cost')::numeric,0)),now())
        on conflict (product_id,variant_id) do update set unit_cost=excluded.unit_cost,updated_at=now();
      end if;
      v_pos := v_pos + 1;
    end loop;
    v_result := jsonb_build_object('purchase_saved',true,'total',v_total);
  end if;
  update public.pos_offline_events set payload=p_payload || jsonb_build_object('_applied',true),applied_at=now()
    where event_id=p_event_id;
  return coalesce(v_result,'{}'::jsonb);
end;
$function$;`;
    steps.push("دالة المزامنة الموحدة مع أنواع الحركات الجديدة");
    await sql`grant execute on function public.pos_apply_offline_event(uuid,text,jsonb) to authenticated;`;
    steps.push("صلاحيات دالة المزامنة");

    const tables = await sql`select table_name from information_schema.tables where table_schema='public' and table_name like 'pos%' order by table_name`;
    const columns = await sql`select table_name || '.' || column_name as col from information_schema.columns where table_schema='public' and ((table_name='pos_sale_items' and column_name='item_discount') or (table_name='pos_returns' and column_name='refund_method') or (table_name='pos_expenses' and column_name='paid_from') or (table_name='pos_sales' and column_name in ('customer_name','customer_phone'))) order by col`;
    const funcs = await sql`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('pos_apply_offline_event','pos_apply_invoice_edit') order by p.proname`;
    const check = await sql`select pg_get_constraintdef(oid) as def from pg_constraint where conname='pos_offline_events_event_type_check'`;

    return res.status(200).json({
      ok: true,
      steps,
      tables: tables.map((r) => r.table_name),
      columns: columns.map((r) => r.col),
      functions: funcs.map((r) => r.proname),
      eventTypes: check?.[0]?.def || null,
    });
  } catch (e) {
    console.error('[migrate-pos] failed', e?.message || e);
    return res.status(500).json({ ok: false, steps, error: String(e?.message || e).slice(0, 400) });
  }
}
