-- REMONTADA POS: مزامنة تعديل الفواتير (أصناف/أسعار/خصومات/عميل) مع الموقع
-- إضافة جديدة فقط: مش بتلمس دالة المزامنة الحالية pos_apply_offline_event ولا بيانات موجودة.
-- تم تنفيذها على مشروع الإنتاج fkywyxiazbcbzqhlaqfm بتاريخ 2026-12-06 (تم التحقق: الجدول والدالة وأعمدة العميل موجودة).
-- آمنة للتشغيل أكثر من مرة.

alter table public.pos_sales add column if not exists customer_name text not null default '';
alter table public.pos_sales add column if not exists customer_phone text not null default '';

create table if not exists public.pos_invoice_edits (
  event_id uuid primary key,
  sale_id uuid not null references public.pos_sales(id),
  payload jsonb not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.pos_invoice_edits enable row level security;
drop policy if exists "admin pos invoice edits access" on public.pos_invoice_edits;
create policy "admin pos invoice edits access" on public.pos_invoice_edits
  for all to authenticated
  using ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin')
  with check ((select (auth.jwt()->'app_metadata'->>'role')) = 'admin');
grant select, insert on public.pos_invoice_edits to authenticated;
create index if not exists pos_invoice_edits_sale_id_idx on public.pos_invoice_edits(sale_id);

create or replace function public.pos_apply_invoice_edit(p_event_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sale uuid := nullif(p_payload->>'sale_id','')::uuid;
  v_items jsonb := p_payload->'items';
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
    return jsonb_build_object('already_applied', true);
  end if;

  if v_items is not null and jsonb_typeof(v_items) = 'array' and jsonb_array_length(v_items) > 0 then
    delete from public.pos_sale_items where sale_id = v_sale;
    for v_item in select value from jsonb_array_elements(v_items)
    loop
      insert into public.pos_sale_items(sale_id, product_id, variant_id, product_title, variant_label, quantity, unit_price, line_total)
      values (
        v_sale,
        coalesce(v_item->>'product_id',''),
        coalesce(v_item->>'variant_id',''),
        coalesce(v_item->>'product_title',''),
        coalesce(v_item->>'variant_label',''),
        greatest(0, coalesce((v_item->>'quantity')::integer, 0)),
        greatest(0, coalesce((v_item->>'unit_price')::numeric, 0)),
        greatest(0, coalesce((v_item->>'line_total')::numeric, coalesce((v_item->>'quantity')::numeric,0) * coalesce((v_item->>'unit_price')::numeric,0)))
      );
    end loop;
  end if;

  v_subtotal := coalesce((p_payload->>'subtotal')::numeric,
    (select coalesce(sum(line_total),0) from public.pos_sale_items where sale_id = v_sale));
  v_discount := coalesce((p_payload->>'discount')::numeric, 0);
  v_total := coalesce((p_payload->>'total')::numeric, greatest(0, v_subtotal - v_discount));

  update public.pos_sales
     set subtotal = v_subtotal,
         discount = v_discount,
         total = v_total,
         customer_name = coalesce(nullif(p_payload->>'customer_name',''), customer_name),
         customer_phone = coalesce(nullif(p_payload->>'customer_phone',''), customer_phone)
   where id = v_sale;

  return jsonb_build_object('invoice_edited', true, 'sale_id', v_sale);
end;
$function$;

revoke all on function public.pos_apply_invoice_edit(uuid, jsonb) from public, anon;
grant execute on function public.pos_apply_invoice_edit(uuid, jsonb) to authenticated;
