-- REMONTADA POS: سجل حركة الاستبدال على السيرفر — هجرة إضافية بحتة (متطبقتش على الإنتاج).
-- آمنة على العملاء القدام: بتضيف نوع حركة جديد وجدول جديد، ولا بتغيّر أي صف موجود.
-- العميل القديم (1.2.110 / 1.0.101) ما بيعرفش النوع ده فمش هيبعته، وبيفضل شغال زي ما هو.
-- العميل الجديد لو كلّم سيرفر لسه ما اتطبّقتش عليه الهجرة، بياخد «الدالة مش موجودة» وبيعامل الحركة كـ«غير مدعومة على السيرفر بعد»
-- ويفضل محفوظة على الجهاز (نفس مسار customer_payment/closing)، فمفيش تعطيل للبيع.

-- step: نوع الحركة الجديد
alter table public.pos_offline_events drop constraint if exists pos_offline_events_event_type_check;
alter table public.pos_offline_events
  add constraint pos_offline_events_event_type_check
  check (event_type = any (array['sale','restock','product_upsert','adjustment','return','expense','customer_payment','closing','purchase','expense_edit','exchange']::text[]));

-- step: جدول الاستبدال — الفلوس بتاريخ الحركة، والفاتورة تفضل بتاريخها
create table if not exists public.pos_exchanges (
  event_id uuid primary key,
  exchange_id uuid not null unique,
  sale_id uuid not null references public.pos_sales(id),
  business_date date not null,
  difference numeric(12,2) not null default 0,
  cash_action text not null default 'none',
  method text not null default 'cash',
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
create index if not exists pos_exchanges_sale_id_idx on public.pos_exchanges(sale_id);
create index if not exists pos_exchanges_date_idx on public.pos_exchanges(business_date desc);

-- step: دالة الاستبدال — مستقلة عن pos_apply_offline_event عشان ما نعيدش كتابة الدالة الكبيرة
create or replace function public.pos_apply_exchange(p_event_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_existing public.pos_offline_events%rowtype;
  v_sale uuid := nullif(p_payload->>'sale_id','')::uuid;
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

  insert into public.pos_offline_events(event_id,event_type,payload)
  values (p_event_id,'exchange',p_payload)
  on conflict (event_id) do nothing;

  select * into v_existing from public.pos_offline_events where event_id = p_event_id for update;
  if v_existing.event_type <> 'exchange' then raise exception 'معرف الحركة مستخدم لنوع آخر'; end if;
  if (v_existing.payload - '_applied') <> p_payload then raise exception 'معرف الحركة مكرر ببيانات مختلفة'; end if;
  if coalesce(v_existing.payload->>'_applied','false') = 'true' then
    return jsonb_build_object('already_applied', true);
  end if;

  insert into public.pos_exchanges(event_id,exchange_id,sale_id,business_date,difference,cash_action,method,out_json,in_json,created_by)
  values (
    p_event_id,
    (p_payload->>'exchange_id')::uuid,
    v_sale,
    coalesce(nullif(p_payload->>'business_date','')::date, current_date),
    coalesce((p_payload->>'difference')::numeric,0),
    coalesce(p_payload->>'cash_action','none'),
    coalesce(p_payload->>'method','cash'),
    coalesce(p_payload->'out','{}'::jsonb),
    coalesce(p_payload->'in','{}'::jsonb),
    auth.uid()
  )
  on conflict (exchange_id) do nothing;

  update public.pos_offline_events
     set payload = p_payload || jsonb_build_object('_applied', true), applied_at = now()
   where event_id = p_event_id;

  return jsonb_build_object('exchange_saved', true, 'sale_id', v_sale);
end;
$function$;
grant execute on function public.pos_apply_exchange(uuid,jsonb) to authenticated;

-- ملاحظة تقارير: التقارير المركزية لازم تضيف سطر «فروق استبدال» من pos_exchanges(business_date) جنب المبيعات والمرتجعات،
-- وإلا هتفضل نسبة الفرق لتاريخ الفاتورة زي دلوقتي. مفيش أي صف قديم بيتغيّر، والتقفيلات المحفوظة بتفضل زي ما هي.
