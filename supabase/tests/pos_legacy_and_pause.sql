\set ON_ERROR_STOP off
set timezone='UTC';
create or replace function public.t_ok(p_name text, p_cond boolean, p_detail text default '')
returns void language plpgsql as $$ begin
  raise notice '% | % | %', case when p_cond then 'PASS' else 'FAIL' end, p_name, coalesce(p_detail,'');
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"admin"}}',false);
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into inventory_stock(product_id,variant_id,product_title,variant_label,sku,quantity,low_stock_threshold) values
 ('p-tee','v-tee-m','تيشيرت','M','TST-M',20,2),('p-hood','v-hood-l','هودي','L','HDT-L',20,2),('p-cap','v-cap','كاب','ONE','CAP-1',20,2);
select public.pos_create_sale('11111111-1111-4111-8111-111111111111','RMT-G1',500,0,500,'cash',null,
 '[{"product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":2,"unit_price":200,"line_total":400,"item_discount":0},
   {"product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"unit_price":100,"line_total":100,"item_discount":0}]'::jsonb);
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000e1',
 ('{"exchange_id":"bbbbbbbb-0000-4000-8000-0000000000e1","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"'||current_date||'","difference":200,"cash_action":"collect","method":"cash","out":{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"unit_price":200},"in":{"product_id":"p-hood","variant_id":"v-hood-l","quantity":1,"unit_price":400}}')::jsonb);
select public.t_ok('الحالة: فاتورة 700 ببند تيشيرت 1 وهودي 1 وكاب 1',(select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=700,(select total::text from public.pos_sales where id='11111111-1111-4111-8111-111111111111'));

-- 1) تعديل من نسخة قديمة (بنود قديمة: تيشيرت 2 وكاب 1) → مرفوض
do $$ begin
  begin
    perform public.pos_apply_invoice_edit('cccccccc-0000-4000-8000-000000000001','{"sale_id":"11111111-1111-4111-8111-111111111111","discount":0,"items":[{"product_id":"p-tee","variant_id":"v-tee-m","quantity":2,"unit_price":200},{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":100}]}'::jsonb);
    perform public.t_ok('قديم: تعديل ببنود قديمة على فاتورة فيها استبدال مرفوض',false,'اتقبل غلط');
  exception when others then perform public.t_ok('قديم: تعديل ببنود قديمة على فاتورة فيها استبدال مرفوض',true,sqlerrm);
  end;
end $$;
select public.t_ok('قديم: الفاتورة ما اتغيرتش بعد الرفض',(select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=700);

-- 2) تعديل بنفس البنود الحالية (خصم) → مقبول
select public.pos_apply_invoice_edit('cccccccc-0000-4000-8000-000000000002','{"sale_id":"11111111-1111-4111-8111-111111111111","discount":50,"items":[{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"unit_price":200},{"product_id":"p-hood","variant_id":"v-hood-l","quantity":1,"unit_price":400},{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":100}]}'::jsonb);
select public.t_ok('قديم: تعديل ببنود مطابقة اتمشي (خصم 50)',(select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=650,(select total::text from public.pos_sales where id='11111111-1111-4111-8111-111111111111'));

-- 3) تعديل بيانات عميل بس (من غير بنود) → مقبول
select public.pos_apply_invoice_edit('cccccccc-0000-4000-8000-000000000003','{"sale_id":"11111111-1111-4111-8111-111111111111","customer_name":"عميل","customer_phone":"01000000000"}'::jsonb);
select public.t_ok('قديم: تعديل بيانات العميل بس اتمشي',(select customer_name from public.pos_sales where id='11111111-1111-4111-8111-111111111111')='عميل');

-- 4) مرتجع قديم بند واحد في حدود المتبقي → مقبول
select public.pos_apply_offline_event('dddddddd-0000-4000-8000-000000000001','return','{"sale_id":"11111111-1111-4111-8111-111111111111","return_id":"dddddddd-1111-4000-8000-000000000001","product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"refund_amount":100,"restock":true,"refund_method":"cash"}'::jsonb);
select public.t_ok('قديم: مرتجع كاب 1 اتمشي',(select count(*) from public.pos_returns where sale_id='11111111-1111-4111-8111-111111111111' and product_id='p-cap')=1);

-- 5) نفس الصنف تاني → مرفوض (المتبقي صفر)
do $$ begin
  begin
    perform public.pos_apply_offline_event('dddddddd-0000-4000-8000-000000000002','return','{"sale_id":"11111111-1111-4111-8111-111111111111","return_id":"dddddddd-1111-4000-8000-000000000002","product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"refund_amount":100,"restock":true,"refund_method":"cash"}'::jsonb);
    perform public.t_ok('قديم: مرتجع زيادة عن المتبقي مرفوض',false,'اتقبل غلط');
  exception when others then perform public.t_ok('قديم: مرتجع زيادة عن المتبقي مرفوض',true,sqlerrm);
  end;
end $$;

-- 6) دفعة جديدة على نفس الفاتورة (تيشيرت 1) ثم مرتجع قديم تاني للتيشيرت → مرفوض (المتبقي صفر)
select public.pos_apply_return_batch('eeeeeeee-0000-4000-8000-000000000001',('{"batch_id":"ffffffff-0000-4000-8000-000000000001","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"'||current_date||'","restock":true,"refund_method":"cash","reason":"مقاس","lines":[{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"refund_amount":200}]}')::jsonb);
do $$ begin
  begin
    perform public.pos_apply_offline_event('dddddddd-0000-4000-8000-000000000003','return','{"sale_id":"11111111-1111-4111-8111-111111111111","return_id":"dddddddd-1111-4000-8000-000000000003","product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":1,"refund_amount":200,"restock":true,"refund_method":"cash"}'::jsonb);
    perform public.t_ok('قديم: مرتجع بعد دفعة لنفس الصنف مرفوض لو المتبقي صفر',false,'اتقبل غلط');
  exception when others then perform public.t_ok('قديم: مرتجع بعد دفعة لنفس الصنف مرفوض لو المتبقي صفر',true,sqlerrm);
  end;
end $$;

-- 7) عمليات قديمة غير متعلقة: مصروف + توريد → لازم تنجح
select public.pos_apply_offline_event('dddddddd-0000-4000-8000-000000000004','expense','{"expense_id":"dddddddd-2222-4000-8000-000000000004","title":"مصروف","amount":30,"category":"عام"}'::jsonb);
select public.pos_apply_offline_event('dddddddd-0000-4000-8000-000000000005','restock','{"product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","sku":"CAP-1","quantity_delta":5,"note":"توريد"}'::jsonb);
select public.t_ok('قديم: مصروف وتوريد عاديين لسه شغالين',(select count(*) from public.pos_expenses)=1 and (select quantity from public.inventory_stock where product_id='p-cap')=25,(select quantity::text from public.inventory_stock where product_id='p-cap'));

-- ===== بوابة الإيقاف (pause) =====
select public.pos_create_sale('22222222-2222-4222-8222-222222222222','RMT-G2',800,0,800,'cash',null,
 '[{"product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":2,"unit_price":400,"line_total":800,"item_discount":0}]'::jsonb);
revoke execute on function public.pos_apply_exchange(uuid,jsonb) from authenticated;
set role authenticated;
do $$ begin
  begin
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000f1',('{"exchange_id":"bbbbbbbb-0000-4000-8000-0000000000f1","sale_id":"22222222-2222-4222-8222-222222222222","business_date":"'||current_date||'","difference":100,"cash_action":"collect","method":"cash","out":{"product_id":"p-hood","variant_id":"v-hood-l","quantity":1,"unit_price":400},"in":{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":500}}')::jsonb);
    perform public.t_ok('إيقاف: الحركة بترفض وقت الإيقاف',false,'اتقبلت غلط');
  exception when others then perform public.t_ok('إيقاف: الحركة بترفض وقت الإيقاف',true,sqlerrm);
  end;
end $$;
reset role;
select public.t_ok('إيقاف: مفيش أي صف اتكتب للفاتورة الجديدة',not exists(select 1 from public.pos_exchanges where sale_id='22222222-2222-4222-8222-222222222222'));
select public.t_ok('إيقاف: الحدث مش متسجل كمنفذ',not exists(select 1 from public.pos_offline_events where event_id='aaaaaaaa-0000-4000-8000-0000000000f1'));
grant execute on function public.pos_apply_exchange(uuid,jsonb) to authenticated;
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000f1',('{"exchange_id":"bbbbbbbb-0000-4000-8000-0000000000f1","sale_id":"22222222-2222-4222-8222-222222222222","business_date":"'||current_date||'","difference":100,"cash_action":"collect","method":"cash","out":{"product_id":"p-hood","variant_id":"v-hood-l","quantity":1,"unit_price":400},"in":{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":500}}')::jsonb);
select public.t_ok('إعادة التشغيل: الحركة اشتغلت مرة واحدة',(select count(*) from public.pos_exchanges where sale_id='22222222-2222-4222-8222-222222222222')=1);
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000f1',('{"exchange_id":"bbbbbbbb-0000-4000-8000-0000000000f1","sale_id":"22222222-2222-4222-8222-222222222222","business_date":"'||current_date||'","difference":100,"cash_action":"collect","method":"cash","out":{"product_id":"p-hood","variant_id":"v-hood-l","quantity":1,"unit_price":400},"in":{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":500}}')::jsonb);
select public.t_ok('إعادة التشغيل: مفيش تكرار بعد الإعادة',(select count(*) from public.pos_exchanges where sale_id='22222222-2222-4222-8222-222222222222')=1);
select public.t_ok('إعادة التشغيل: الفاتورة الجديدة 900',(select total from public.pos_sales where id='22222222-2222-4222-8222-222222222222')=900,(select total::text from public.pos_sales where id='22222222-2222-4222-8222-222222222222'));
