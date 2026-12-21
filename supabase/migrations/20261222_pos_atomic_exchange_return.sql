-- REMONTADA POS — استبدال ومرتجع جماعي في معاملة واحدة على السيرفر.
-- ملف مُعد ومُراجَع، **مش متطبق ولا مُنفَّذ** على أي قاعدة (مفيش Postgres في بيئة الاختبار المعزولة).
-- إضافي بالكامل: نوعي حركة جديدين، جدولين جديدين، ودالتين جديدتين. مفيش أي صف قديم بيتغيّر،
-- ومفيش إعادة كتابة لـ pos_apply_invoice_edit ولا لمسار تعديل الفواتير العام.

-- step: أنواع الحركات (زيادة فقط — أي عميل قديم ما بيعرفهاش)
alter table public.pos_offline_events drop constraint if exists pos_offline_events_event_type_check;
alter table public.pos_offline_events
  add constraint pos_offline_events_event_type_check
  check (event_type = any (array['sale','restock','product_upsert','adjustment','return','expense','customer_payment','closing','purchase','expense_edit','exchange','return_batch']::text[]));

-- step: سجل الاستبدال (فلوس بتاريخ الحركة)
create table if not exists public.pos_exchanges (
  event_id uuid primary key,
  exchange_id uuid not null unique,
  sale_id uuid not null references public.pos_sales(id),
  business_date date not null,
  difference numeric(12,2) not null default 0,
  cash_action text not null default 'none',
  method text,                        -- NULL لما العميل القديم ما يبعتهاش (بنعرضها «غير محددة» مش كاش)
  out_json jsonb not null default '{}'::jsonb,
  in_json jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.pos_exchanges enable row level security;
drop policy if exists "admin pos exchanges access" on public.pos_exchanges;
create policy "admin pos exchanges access" on public.pos_exchanges
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');
grant select, insert, update, delete on public.pos_exchanges to authenticated;
create index if not exists pos_exchanges_date_idx on public.pos_exchanges(business_date desc);

-- طرق الفرق المسموحة: نفس قيم الدفع في المتجر، و NULL معناها «غير محددة» مش «كاش»
alter table public.pos_exchanges drop constraint if exists pos_exchanges_method_check;
alter table public.pos_exchanges add constraint pos_exchanges_method_check
  check (method is null or method in ('cash','card','wallet','other'));

-- عمود ربط المرتجع بدفعته (إضافي: الجدول في الإنتاج مفيهوش العمود ده)
alter table public.pos_returns add column if not exists batch_id uuid;

-- سجل تعديلات الفاتورة على السيرفر (إضافي: مش موجود في الإنتاج، والعميل عنده نسخة محلية بنفس الشكل)
create table if not exists public.pos_sale_edits (
  edit_id uuid primary key default gen_random_uuid(),
  sale_id uuid not null,
  at timestamptz not null default now(),
  actor text not null default '',
  kind text not null,
  detail text not null default '',
  before_total numeric,
  after_total numeric
);
create index if not exists pos_sale_edits_sale_idx on public.pos_sale_edits(sale_id, at desc);
alter table public.pos_sale_edits enable row level security;
drop policy if exists pos_sale_edits_admin_all on public.pos_sale_edits;
create policy pos_sale_edits_admin_all on public.pos_sale_edits for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
grant select, insert on public.pos_sale_edits to authenticated;

-- step: دفعة مرتجع متعدد البنود
create table if not exists public.pos_return_batches (
  event_id uuid primary key,
  batch_id uuid not null unique,
  sale_id uuid not null references public.pos_sales(id),
  business_date date not null,
  total_refund numeric(12,2) not null default 0,
  refund_method text,                 -- NULL = غير محددة، مش «كاش»
  reason text not null default '',
  lines_json jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.pos_return_batches enable row level security;
drop policy if exists "admin pos return batches access" on public.pos_return_batches;
create policy "admin pos return batches access" on public.pos_return_batches
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');
grant select, insert, update, delete on public.pos_return_batches to authenticated;

-- step: استبدال في معاملة واحدة = بنود الفاتورة + حركتين مخزون + سطر مراجعة + سطر فلوس بتاريخ الحركة
create or replace function public.pos_apply_exchange(p_event_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pos_offline_events%rowtype;
  v_sale uuid := nullif(p_payload->>'sale_id','')::uuid;
  v_out jsonb := coalesce(p_payload->'out','{}'::jsonb);
  v_in jsonb := coalesce(p_payload->'in','{}'::jsonb);
  v_qty integer := greatest(1, coalesce((v_out->>'quantity')::integer, 1));
  v_old_product text := coalesce(v_out->>'product_id','');
  v_old_variant text := coalesce(v_out->>'variant_id','');
  v_new_product text := coalesce(v_in->>'product_id','');
  v_new_variant text := coalesce(v_in->>'variant_id','');
  v_new_price numeric := greatest(0, coalesce((v_in->>'unit_price')::numeric, 0));
  v_difference numeric := coalesce((p_payload->>'difference')::numeric, 0);
  v_business_date date := nullif(p_payload->>'business_date','')::date;
  v_method text := nullif(p_payload->>'method','');
  v_sold integer;
  v_returned integer;
  v_subtotal numeric;
  v_item_disc numeric;
  v_discount numeric;
  v_total numeric;
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'غير مصرح: يلزم حساب إدارة';
  end if;
  if v_sale is null or v_old_product = '' or v_new_product = '' then
    raise exception 'بيانات الاستبدال ناقصة';
  end if;
  if v_business_date is null then
    raise exception 'تاريخ الحركة مطلوب — مفيش تخمين لتاريخ الفلوس';
  end if;

  -- نقفل صف الفاتورة الأول: أي حركة تانية على نفس الفاتورة تستنى، فمفيش ضياع تحديث على الإجمالي
  perform 1 from public.pos_sales where id = v_sale for update;

  insert into public.pos_offline_events(event_id,event_type,payload)
  values (p_event_id,'exchange',p_payload)
  on conflict (event_id) do nothing;
  select * into v_existing from public.pos_offline_events where event_id = p_event_id for update;
  if v_existing.event_type <> 'exchange' then raise exception 'معرف الحركة مستخدم لنوع آخر'; end if;
  if (v_existing.payload - '_applied') <> p_payload then raise exception 'معرف الحركة مكرر ببيانات مختلفة'; end if;
  if coalesce(v_existing.payload->>'_applied','false') = 'true' then
    return jsonb_build_object('already_applied', true);
  end if;

  -- الكمية المباعة المتبقية على البند الأصلي (بعد المرتجعات السابقة)
  select coalesce(sum(quantity),0) into v_sold from public.pos_sale_items
    where sale_id = v_sale and product_id = v_old_product and variant_id = v_old_variant;
  select coalesce(sum(quantity),0) into v_returned from public.pos_returns
    where sale_id = v_sale and product_id = v_old_product and variant_id = v_old_variant;
  if v_qty > v_sold - v_returned then
    raise exception 'الكمية المتبقية من الصنف أقل من كمية الاستبدال';
  end if;

  -- 1) البند القديم: لو الكمية هتخلص نشيل السطر الأول (الجدول عنده CHECK quantity > 0)،
  --    وبعدين نقلل الكمية في باقي الحالات
  delete from public.pos_sale_items
   where sale_id = v_sale and product_id = v_old_product and variant_id = v_old_variant
     and quantity <= v_qty;
  update public.pos_sale_items
     set quantity = quantity - v_qty,
         line_total = unit_price * (quantity - v_qty)
   where sale_id = v_sale and product_id = v_old_product and variant_id = v_old_variant;

  -- 2) البند الجديد: نضيفه أو نزوّد لو موجود
  -- ندمج مع سطر موجود بنفس السعر بس؛ لو السعر مختلف بنكتب سطر جديد
  -- (عشان إجمالي الفاتورة يتغير بمقدار الفرق بالظبط، وما نغيّرش سعر قطع اتباعت قبل كده)
  if exists (select 1 from public.pos_sale_items where sale_id = v_sale and product_id = v_new_product and variant_id = v_new_variant and unit_price = v_new_price) then
    update public.pos_sale_items
       set quantity = quantity + v_qty, line_total = unit_price * (quantity + v_qty)
     where sale_id = v_sale and product_id = v_new_product and variant_id = v_new_variant and unit_price = v_new_price;
  else
    insert into public.pos_sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount)
    values (v_sale, v_new_product, v_new_variant, coalesce(v_in->>'product_title',''), coalesce(v_in->>'variant_label',''), v_qty, v_new_price, v_new_price * v_qty, 0);
  end if;

  -- 3) إعادة حساب إجمالي الفاتورة (نفس منطق pos_apply_invoice_edit، من غير لمس الدالة نفسها)
  v_subtotal := (select coalesce(sum(line_total),0) from public.pos_sale_items where sale_id = v_sale);
  v_item_disc := (select coalesce(sum(item_discount),0) from public.pos_sale_items where sale_id = v_sale);
  v_discount := greatest(0, coalesce((select discount from public.pos_sales where id = v_sale), 0));
  if v_discount + v_item_disc > v_subtotal then v_discount := greatest(0, v_subtotal - v_item_disc); end if;
  v_total := greatest(0, v_subtotal - v_discount - v_item_disc);
  update public.pos_sales set subtotal = v_subtotal, discount = v_discount, total = v_total where id = v_sale;

  -- 4) حركتا المخزون (نفس الدالة المستخدمة في كل حركات المخزون)
  perform public.inventory_adjust_stock(v_old_product, v_old_variant, coalesce(v_out->>'product_title',''), coalesce(v_out->>'variant_label',''), nullif(v_out->>'sku',''), v_qty, 'adjustment', 'استبدال: رجوع');
  perform public.inventory_adjust_stock(v_new_product, v_new_variant, coalesce(v_in->>'product_title',''), coalesce(v_in->>'variant_label',''), nullif(v_in->>'sku',''), -v_qty, 'adjustment', 'استبدال: صرف');

  -- 5) سطر مراجعة + سطر فلوس بتاريخ الحركة (method NULL لو العميل ما بعتوش)
  insert into public.pos_sale_edits(sale_id, at, actor, kind, detail, before_total, after_total)
  values (v_sale, now(), coalesce(p_payload->>'actor',''), 'exchange',
          'استبدال: رجع ' || coalesce(v_out->>'product_title','') || ' ← خد ' || coalesce(v_in->>'product_title',''),
          coalesce((p_payload->>'before_total')::numeric, null), v_total);
  insert into public.pos_exchanges(event_id,exchange_id,sale_id,business_date,difference,cash_action,method,out_json,in_json,created_by)
  values (p_event_id, (p_payload->>'exchange_id')::uuid, v_sale, v_business_date, v_difference,
          coalesce(p_payload->>'cash_action','none'), v_method, v_out, v_in, auth.uid())
  on conflict (exchange_id) do nothing;

  update public.pos_offline_events set payload = p_payload || jsonb_build_object('_applied',true), applied_at = now() where event_id = p_event_id;
  return jsonb_build_object('exchange_saved', true, 'sale_id', v_sale, 'total', v_total);
end;
$function$;
revoke all on function public.pos_apply_exchange(uuid,jsonb) from public;
grant execute on function public.pos_apply_exchange(uuid,jsonb) to authenticated;

-- step: مرتجع متعدد البنود في معاملة واحدة
create or replace function public.pos_apply_return_batch(p_event_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.pos_offline_events%rowtype;
  v_sale uuid := nullif(p_payload->>'sale_id','')::uuid;
  v_batch uuid := nullif(p_payload->>'batch_id','')::uuid;
  v_business_date date := nullif(p_payload->>'business_date','')::date;
  v_method text := nullif(p_payload->>'refund_method','');
  v_line jsonb;
  v_qty integer;
  v_sold integer;
  v_returned integer;
  v_total numeric := 0;
  v_count integer := 0;
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'غير مصرح: يلزم حساب إدارة';
  end if;
  if v_sale is null or v_batch is null or v_business_date is null then
    raise exception 'بيانات المرتجع ناقصة';
  end if;

  -- نقفل صف الفاتورة الأول (نفس سبب الاستبدال)
  perform 1 from public.pos_sales where id = v_sale for update;
  if jsonb_typeof(coalesce(p_payload->'lines','[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_payload->'lines','[]'::jsonb)) = 0 then
    raise exception 'مفيش بنود في المرتجع';
  end if;

  insert into public.pos_offline_events(event_id,event_type,payload)
  values (p_event_id,'return_batch',p_payload)
  on conflict (event_id) do nothing;
  select * into v_existing from public.pos_offline_events where event_id = p_event_id for update;
  if v_existing.event_type <> 'return_batch' then raise exception 'معرف الحركة مستخدم لنوع آخر'; end if;
  if (v_existing.payload - '_applied') <> p_payload then raise exception 'معرف الحركة مكرر ببيانات مختلفة'; end if;
  if coalesce(v_existing.payload->>'_applied','false') = 'true' then
    return jsonb_build_object('already_applied', true);
  end if;

  -- أول حاجة: نتحقق من كل البنود قبل أي كتابة (أي بند غلط يلغي الدفعة كلها)
  for v_line in select value from jsonb_array_elements(p_payload->'lines')
  loop
    v_qty := coalesce((v_line->>'quantity')::integer, 0);
    if v_qty <= 0 then raise exception 'كمية غير صحيحة في المرتجع'; end if;
    select coalesce(sum(quantity),0) into v_sold from public.pos_sale_items
      where sale_id = v_sale and product_id = v_line->>'product_id' and variant_id = v_line->>'variant_id';
    select coalesce(sum(quantity),0) into v_returned from public.pos_returns
      where sale_id = v_sale and product_id = v_line->>'product_id' and variant_id = v_line->>'variant_id';
    if v_qty > v_sold - v_returned then raise exception 'كمية المرتجع أكبر من المتبقي في الصنف'; end if;
  end loop;

  for v_line in select value from jsonb_array_elements(p_payload->'lines')
  loop
    v_qty := (v_line->>'quantity')::integer;
    if coalesce((p_payload->>'restock')::boolean, true) then
      perform public.inventory_adjust_stock(v_line->>'product_id', v_line->>'variant_id',
        coalesce(v_line->>'product_title',''), coalesce(v_line->>'variant_label',''), nullif(v_line->>'sku',''),
        v_qty, 'return', coalesce(p_payload->>'reason','مرتجع جماعي'));
    end if;
    insert into public.pos_returns(event_id,return_id,sale_id,product_id,variant_id,product_title,variant_label,quantity,refund_amount,restock,reason,created_by,batch_id,refund_method)
    values (gen_random_uuid(), coalesce(nullif(v_line->>'return_id','')::uuid, gen_random_uuid()), v_sale,
            v_line->>'product_id', v_line->>'variant_id', coalesce(v_line->>'product_title',''), coalesce(v_line->>'variant_label',''),
            v_qty, coalesce((v_line->>'refund_amount')::numeric,0), coalesce((p_payload->>'restock')::boolean,true),
            coalesce(p_payload->>'reason','مرتجع جماعي'), auth.uid(), v_batch, v_method);
    v_total := v_total + coalesce((v_line->>'refund_amount')::numeric,0);
    v_count := v_count + 1;
  end loop;

  insert into public.pos_return_batches(event_id,batch_id,sale_id,business_date,total_refund,refund_method,reason,lines_json,created_by)
  values (p_event_id, v_batch, v_sale, v_business_date, v_total, v_method, coalesce(p_payload->>'reason',''), p_payload->'lines', auth.uid())
  on conflict (batch_id) do nothing;

  update public.pos_offline_events set payload = p_payload || jsonb_build_object('_applied',true), applied_at = now() where event_id = p_event_id;
  return jsonb_build_object('batch_saved', true, 'lines', v_count, 'total_refund', v_total);
end;
$function$;
revoke all on function public.pos_apply_return_batch(uuid,jsonb) from public;
grant execute on function public.pos_apply_return_batch(uuid,jsonb) to authenticated;

-- ===== استعلام التقرير المركزي (بدل ما الفرق يتنسب لتاريخ الفاتورة) =====
-- لكل يوم: مبيعات اليوم + مرتجعات اليوم − مصروفات اليوم + فروق استبدال اتحركت في اليوم ده.
-- create or replace view public.pos_daily_ledger as
-- select d.day,
--   coalesce(s.sales_total,0)   as sales_total,
--   coalesce(r.returns_total,0) as returns_total,
--   coalesce(e.expenses_total,0) as expenses_total,
--   coalesce(x.exchange_total,0) as exchange_total,
--   coalesce(s.sales_total,0) - coalesce(r.returns_total,0) - coalesce(e.expenses_total,0) + coalesce(x.exchange_total,0) as net_total,
--   coalesce(x.cash_exchange,0) as cash_exchange
-- from (select business_date as day from public.pos_sales union select business_date from public.pos_returns
--       union select business_date from public.pos_expenses union select business_date from public.pos_exchanges) d
-- left join (select created_at::date business_date, sum(total) sales_total from public.pos_sales group by 1) s using (business_date)
-- ...
-- (الاستعلام الكامل بيتكتب وقت التطبيق؛ اللي فوق هيكل مقترح، مش منفَّذ.)

-- ===== اختبارات القبول (بتتشاف على قاعدة اختبار، مش على الإنتاج) =====
-- A1 استبدال +200 على فاتورة 900 → الفاتورة 1100، مخزون القديم +1 والجديد −1، سطر pos_exchanges بتاريخ الحركة، وسطر مراجعة.
-- A2 نفس الحدث مرتين بنفس الحمولة → already_applied، ومفيش صفوف مكررة ولا مخزون اتغير تاني.
-- A3 نفس الحدث بحمولة مختلفة → رفض «معرف الحركة مكرر ببيانات مختلفة».
-- A4 حمولة ناقصة (من غير business_date) → رفض، ومفيش أي كتابة (الفاتورة والمخزون زي ما هم).
-- A5 استبدال كمية أكبر من المتبقي → رفض، ومفيش أي كتابة.
-- A6 مرتجع جماعي بندين → صفوف مرتجعات بنفس batch_id + صف دفعة واحد + مخزون لكل بند + إجمالي = مجموع البنود.
-- A7 مرتجع جماعي فيه بند غلط → الدفعة كلها مرفوضة، ومفيش صف واحد اتكتب (atomicity).
-- A8 مرتجع جماعي نفس الحدث مرتين → already_applied، ومفيش تكرار.
-- A9 عميل قديم (بيع/مرتجع/تعديل فاتورة) بعد تطبيق الهجرة → نفس السلوك بالحرف.
-- A10 عميل جديد على سيرفر غير مُهاجَر → الحدث يفضل في طابور الجهاز برسالة «غير مدعوم»، والبيع شغال.

-- التقرير المركزي (نسخة سياسة الكاش): يوم الفاتورة الأصلية يفضل زي ما هو، وفرق الاستبدال على يوم الحركة مرة واحدة.
-- عمود منفصل للإجمالي النهائي للفاتورة.
drop view if exists public.pos_monthly_ledger;
drop view if exists public.pos_daily_ledger;
create or replace view public.pos_daily_ledger as
with x as (
  select e.sale_id, e.business_date, e.difference, e.method from public.pos_exchanges e
),
amend as (   -- كل فروق الاستبدال على الفاتورة بتتشال من يومها الأصلي وتتحسب على يوم الحركة
  select sale_id, sum(difference) as d from x group by 1
),
s as (
  select ps.created_at::date as business_day,
         sum(ps.total - coalesce(l.d,0)) as sales_total,
         sum(ps.total) as final_sales_total,
         sum(case when ps.payment_method='cash' then ps.total - coalesce(l.d,0) else 0 end) as cash_sales
  from public.pos_sales ps left join amend l on l.sale_id = ps.id
  group by 1
),
ret as (
  select coalesce(b.business_date, r.created_at::date) as business_day, r.refund_amount, r.refund_method
  from public.pos_returns r left join public.pos_return_batches b on b.batch_id::text = r.batch_id::text
),
r as (select business_day, sum(refund_amount) returns_total,
             sum(case when refund_method='cash' then refund_amount else 0 end) cash_refunds
      from ret group by 1),
e as (select created_at::date business_day, sum(amount) expenses_total from public.pos_expenses group by 1),
xr as (select business_date business_day, sum(difference) exchange_total,
              sum(case when method='cash' then difference else 0 end) cash_exchange,
              count(*) filter (where method is null) exchange_unknown_method
       from x group by 1),
c as (select business_date business_day, sum(net_total) close_net from public.pos_closings group by 1),
days as (select business_day from s union select business_day from r union select business_day from e
         union select business_day from xr union select business_day from c)
select d.business_day,
  coalesce(s.sales_total,0) sales_total,
  coalesce(s.final_sales_total,0) final_sales_total,
  coalesce(s.final_sales_total,0) - coalesce(s.sales_total,0) invoice_amendments,
  coalesce(r.returns_total,0) returns_total,
  coalesce(e.expenses_total,0) expenses_total,
  coalesce(xr.exchange_total,0) exchange_total,
  coalesce(s.sales_total,0) - coalesce(r.returns_total,0) - coalesce(e.expenses_total,0) + coalesce(xr.exchange_total,0) net_total,
  coalesce(s.cash_sales,0) - coalesce(r.cash_refunds,0) - coalesce(e.expenses_total,0) + coalesce(xr.cash_exchange,0) cash_net,
  coalesce(xr.exchange_unknown_method,0) exchange_unknown_method,
  c.close_net,
  case when c.close_net is null then null else coalesce(s.sales_total,0) - coalesce(r.returns_total,0) - c.close_net end close_diff
from days d
left join s using (business_day) left join r using (business_day) left join e using (business_day)
left join xr using (business_day) left join c using (business_day);

-- التقرير يقرأ بصلاحيات اللي بيستدعيه، فـ RLS بيطبّق على الجداول الأساسية
alter view public.pos_daily_ledger set (security_invoker = true);
revoke all on public.pos_daily_ledger from public, anon;
grant select on public.pos_daily_ledger to authenticated;

create or replace view public.pos_monthly_ledger as
select date_trunc('month', business_day)::date as month,
       sum(sales_total) sales_total, sum(final_sales_total) final_sales_total,
       sum(returns_total) returns_total, sum(expenses_total) expenses_total,
       sum(exchange_total) exchange_total, sum(net_total) net_total, sum(cash_net) cash_net
from public.pos_daily_ledger group by 1;

alter view public.pos_monthly_ledger set (security_invoker = true);
revoke all on public.pos_monthly_ledger from public, anon;
grant select on public.pos_monthly_ledger to authenticated;

-- ===== بوابة توافق للعملاء القدامى (محدودة: بتمنع الكتابة الغلط بس) =====

-- 1) تعديل فاتورة من نسخة قديمة على فاتورة فيها استبدال: لازم البنود المبعوتة تطابق بنود الفاتورة الحالية،
--    وإلا التعديل هيمسح أثر الاستبدال (نفس اليوم أو يوم تاني). التعديل اللي بيطابق الحالة الحالية بيمر عادي.
create or replace function public.pos_guard_invoice_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_items jsonb := new.payload->'items';
  v_extra int;
begin
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    return new; -- تعديل بيانات عميل/خصم من غير بنود: مفيش تعارض
  end if;
  if not exists (select 1 from public.pos_exchanges e where e.sale_id = new.sale_id) then
    return new; -- مفيش استبدال على الفاتورة: السلوك القديم زي ما هو
  end if;
  select
    (select count(*) from (
        select product_id, variant_id, quantity, unit_price from public.pos_sale_items where sale_id = new.sale_id
        except
        select x->>'product_id', x->>'variant_id', (x->>'quantity')::int, (x->>'unit_price')::numeric from jsonb_array_elements(v_items) x
     ) a)
    +
    (select count(*) from (
        select x->>'product_id', x->>'variant_id', (x->>'quantity')::int, (x->>'unit_price')::numeric from jsonb_array_elements(v_items) x
        except
        select product_id, variant_id, quantity, unit_price from public.pos_sale_items where sale_id = new.sale_id
     ) b)
  into v_extra;
  if v_extra > 0 then
    raise exception 'الفاتورة فيها استبدال — التعديل ده جاي من نسخة قديمة من البرنامج ومرفوض. حدّث البرنامج على الجهاز وعدّل تاني';
  end if;
  return new;
end $$;
drop trigger if exists pos_guard_invoice_edit on public.pos_invoice_edits;
create trigger pos_guard_invoice_edit before insert on public.pos_invoice_edits
  for each row execute function public.pos_guard_invoice_edit();

-- 2) المرتجع (بند واحد قديم أو دفعة): الكمية لازم تكون في حدود المتبقي = المباع − كل المرتجعات
create or replace function public.pos_guard_return_qty()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_sold int;
  v_returned int;
begin
  select coalesce(sum(quantity),0) into v_sold from public.pos_sale_items
    where sale_id = new.sale_id and product_id = new.product_id and variant_id = new.variant_id;
  select coalesce(sum(quantity),0) into v_returned from public.pos_returns
    where sale_id = new.sale_id and product_id = new.product_id and variant_id = new.variant_id;
  if new.quantity > v_sold - v_returned then
    raise exception 'كمية المرتجع أكبر من المتبقي في الصنف (متبقي %)', greatest(0, v_sold - v_returned);
  end if;
  return new;
end $$;
drop trigger if exists pos_guard_return_qty on public.pos_returns;
create trigger pos_guard_return_qty before insert on public.pos_returns
  for each row execute function public.pos_guard_return_qty();
