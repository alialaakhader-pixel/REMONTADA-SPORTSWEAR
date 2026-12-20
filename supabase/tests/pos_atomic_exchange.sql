\set ON_ERROR_STOP off
\pset pager off
set timezone = 'UTC';
create or replace function public.t_ok(p_name text, p_cond boolean, p_detail text default '')
returns void language plpgsql as $$ begin
  raise notice '% | % | %', case when p_cond then 'PASS' else 'FAIL' end, p_name, coalesce(p_detail,'');
end $$;

-- ===== seed =====
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"admin"}}',false);
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into public.inventory_stock(product_id,variant_id,product_title,variant_label,sku,quantity,low_stock_threshold) values
 ('p-tee','v-tee-m','تيشيرت','M','TST-M',10,0),
 ('p-hood','v-hood-l','هودي','L','HDT-L',5,0),
 ('p-cap','v-cap','كاب','ONE','CAP-1',8,0);

-- sale 1: عبر دالة البيع (اليوم)
select public.pos_create_sale('11111111-1111-4111-8111-111111111111','RMT-T1',900,0,900,'cash',null,
 '[{"product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":2,"unit_price":200,"line_total":400,"item_discount":0},
   {"product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"unit_price":400,"line_total":400,"item_discount":0},
   {"product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"unit_price":100,"line_total":100,"item_discount":0}]'::jsonb);

-- sale 2: صفوف مكتوبة مباشرة (فاتورة يوم 2026-12-18)
insert into public.pos_sales(id,receipt_number,subtotal,discount,total,payment_method,created_at,created_by)
 values ('22222222-2222-4222-8222-222222222222','RMT-T2',200,0,200,'cash','2026-12-18T10:00:00Z','00000000-0000-4000-8000-000000000001');
insert into public.pos_sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount)
 values ('22222222-2222-4222-8222-222222222222','p-cap','v-cap','كاب','ONE',2,100,200,0);
select public.t_ok('seed: فاتورة اليوم 900 وفاتورة قديمة 200',
  (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=900
  and (select total from public.pos_sales where id='22222222-2222-4222-8222-222222222222')=200);
select public.t_ok('seed: بنود الفاتورتين موجودة',
  (select count(*) from public.pos_sale_items where sale_id='11111111-1111-4111-8111-111111111111')=3
  and (select count(*) from public.pos_sale_items where sale_id='22222222-2222-4222-8222-222222222222')=1);

-- ===== A1 استبدال +200 (نفس اليوم) =====
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000001',
 '{"exchange_id":"bbbbbbbb-0000-4000-8000-000000000001","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20T21:00:00Z","difference":200,"cash_action":"collect","method":"cash","before_total":900,"actor":"test",
   "out":{"product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":1,"unit_price":200,"sku":"TST-M"},
   "in":{"product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"unit_price":400,"sku":"HDT-L"}}'::jsonb);
select public.t_ok('A1 الفاتورة بقت 1100', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=1100);
select public.t_ok('A1 مخزون القديم +1 = 9', (select quantity from public.inventory_stock where product_id='p-tee')=9);
select public.t_ok('A1 مخزون الجديد −1 = 3', (select quantity from public.inventory_stock where product_id='p-hood')=3);
select public.t_ok('A1 سطر فلوس بتاريخ الحركة', (select count(*) from public.pos_exchanges where sale_id='11111111-1111-4111-8111-111111111111' and difference=200 and method='cash')=1);
select public.t_ok('A1 سطر مراجعة واحد', (select count(*) from public.pos_sale_edits where sale_id='11111111-1111-4111-8111-111111111111' and kind='exchange')=1);
select public.t_ok('A1 حدث واحد فقط للحركة', (select count(*) from public.pos_offline_events where event_id='aaaaaaaa-0000-4000-8000-000000000001' and event_type='exchange')=1);

-- ===== A2 إعادة نفس الحدث =====
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000001',
 '{"exchange_id":"bbbbbbbb-0000-4000-8000-000000000001","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20T21:00:00Z","difference":200,"cash_action":"collect","method":"cash","before_total":900,"actor":"test",
   "out":{"product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":1,"unit_price":200,"sku":"TST-M"},
   "in":{"product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"unit_price":400,"sku":"HDT-L"}}'::jsonb);
select public.t_ok('A2 مفيش تكرار فلوس', (select count(*) from public.pos_exchanges)=1);
select public.t_ok('A2 المخزون ما اتغيرش تاني', (select quantity from public.inventory_stock where product_id='p-tee')=9);
select public.t_ok('A2 الفاتورة ما اتغيرتش', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=1100);

-- ===== A3 نفس المعرف بحمولة مختلفة =====
do $$ begin
  begin
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000001','{"sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20","difference":999}'::jsonb);
    perform public.t_ok('A3 نفس المعرف بحمولة مختلفة يترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('A3 نفس المعرف بحمولة مختلفة يترفض', true, sqlerrm);
  end;
end $$;

-- ===== A4 من غير تاريخ =====
do $$ begin
  begin
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000004','{"exchange_id":"bbbbbbbb-0000-4000-8000-000000000004","sale_id":"11111111-1111-4111-8111-111111111111","difference":100,"out":{"product_id":"p-cap","variant_id":"v-cap","quantity":1},"in":{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"unit_price":200}}'::jsonb);
    perform public.t_ok('A4 من غير تاريخ يترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('A4 من غير تاريخ يترفض', true, sqlerrm);
  end;
end $$;
select public.t_ok('A4 مفيش كتابة بعد الرفض', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=1100 and (select count(*) from public.pos_exchanges)=1);

-- ===== A5 كمية أكبر من المتبقي =====
do $$ begin
  begin
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000005','{"exchange_id":"bbbbbbbb-0000-4000-8000-000000000005","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20","difference":0,"out":{"product_id":"p-tee","variant_id":"v-tee-m","quantity":9},"in":{"product_id":"p-hood","variant_id":"v-hood-l","quantity":9,"unit_price":400}}'::jsonb);
    perform public.t_ok('A5 كمية أكبر من المتبقي تترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('A5 كمية أكبر من المتبقي تترفض', true, sqlerrm);
  end;
end $$;
select public.t_ok('A5 مفيش كتابة', (select quantity from public.inventory_stock where product_id='p-tee')=9 and (select count(*) from public.pos_exchanges)=1);

-- ===== A6 فشل بعد أول حركة مخزون (تراجع كامل) =====
do $$ begin
  begin
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000006','{"exchange_id":"bbbbbbbb-0000-4000-8000-000000000006","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20","difference":0,"out":{"product_id":"p-cap","variant_id":"v-cap","quantity":1},"in":{"product_id":"p-ghost","variant_id":"v-ghost","quantity":1,"unit_price":100}}'::jsonb);
    perform public.t_ok('A6 فشل بعد أول حركة مخزون يترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('A6 فشل بعد أول حركة مخزون يترفض', true, sqlerrm);
  end;
end $$;
select public.t_ok('A6 التراجع: مخزون الكاب زي ما هو', (select quantity from public.inventory_stock where product_id='p-cap')=7);
select public.t_ok('A6 التراجع: الفاتورة زي ما هي', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=1100);
select public.t_ok('A6 التراجع: مفيش سطر فلوس ولا حدث', (select count(*) from public.pos_exchanges)=1 and (select count(*) from public.pos_offline_events where event_id='aaaaaaaa-0000-4000-8000-000000000006')=0);

-- ===== A7 مرتجع جماعي بندين =====
select public.pos_apply_return_batch('cccccccc-0000-4000-8000-000000000001',
 '{"batch_id":"dddddddd-0000-4000-8000-000000000001","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20T22:00:00Z","restock":true,"refund_method":"cash","reason":"مقاس",
   "lines":[{"return_id":"eeeeeeee-0000-4000-8000-000000000001","product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"refund_amount":100,"sku":"CAP-1"},
            {"return_id":"eeeeeeee-0000-4000-8000-000000000002","product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"refund_amount":400,"sku":"HDT-L"}]}'::jsonb);
select public.t_ok('A7 سطرين مرتجع بنفس الدفعة', (select count(*) from public.pos_returns where batch_id='dddddddd-0000-4000-8000-000000000001')=2);
select public.t_ok('A7 سطر دفعة واحد بإجمالي 500', (select count(*) from public.pos_return_batches where total_refund=500)=1);
select public.t_ok('A7 المخزون رجع', (select quantity from public.inventory_stock where product_id='p-cap')=8 and (select quantity from public.inventory_stock where product_id='p-hood')=4);
select public.t_ok('A7 حدث واحد للدفعة', (select count(*) from public.pos_offline_events where event_id='cccccccc-0000-4000-8000-000000000001' and event_type='return_batch')=1);

-- ===== A8 إعادة نفس الدفعة =====
select public.pos_apply_return_batch('cccccccc-0000-4000-8000-000000000001',
 '{"batch_id":"dddddddd-0000-4000-8000-000000000001","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20T22:00:00Z","restock":true,"refund_method":"cash","reason":"مقاس",
   "lines":[{"return_id":"eeeeeeee-0000-4000-8000-000000000001","product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"refund_amount":100,"sku":"CAP-1"},
            {"return_id":"eeeeeeee-0000-4000-8000-000000000002","product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"refund_amount":400,"sku":"HDT-L"}]}'::jsonb);
select public.t_ok('A8 مفيش تكرار بعد الإعادة', (select count(*) from public.pos_returns)=2 and (select quantity from public.inventory_stock where product_id='p-cap')=8);

-- ===== A9 بند غلط في الدفعة =====
do $$ begin
  begin
    perform public.pos_apply_return_batch('cccccccc-0000-4000-8000-000000000009',
     '{"batch_id":"dddddddd-0000-4000-8000-000000000009","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20","restock":true,
       "lines":[{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"refund_amount":100},{"product_id":"p-cap","variant_id":"v-cap","quantity":9,"refund_amount":900}]}'::jsonb);
    perform public.t_ok('A9 دفعة فيها بند غلط تترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('A9 دفعة فيها بند غلط تترفض', true, sqlerrm);
  end;
end $$;
select public.t_ok('A9 مفيش نص كتابة', (select count(*) from public.pos_returns)=2 and (select count(*) from public.pos_return_batches)=1);

-- ===== A10 طريقة غير معروفة = NULL مش كاش =====
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000010',
 '{"exchange_id":"bbbbbbbb-0000-4000-8000-000000000010","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20","difference":-100,"cash_action":"refund",
   "out":{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"unit_price":200},"in":{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":100}}'::jsonb);
select public.t_ok('A10 الطريقة غير محددة تبقى NULL', (select method is null from public.pos_exchanges where exchange_id='bbbbbbbb-0000-4000-8000-000000000010'));
select public.t_ok('A10 الفاتورة بقت 1000', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=1000, (select total::text from public.pos_sales where id='11111111-1111-4111-8111-111111111111'));

-- ===== A11 صلاحيات =====
do $$ begin
  begin
    perform set_config('request.jwt.claims','','true');
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-000000000011','{"sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20"}'::jsonb);
    perform public.t_ok('A11 من غير حساب إدارة يترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('A11 من غير حساب إدارة يترفض', true, sqlerrm);
  end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"admin"}}',false);
select public.t_ok('A11 مفيش كتابة من الحساب المرفوض', (select count(*) from public.pos_offline_events where event_id='aaaaaaaa-0000-4000-8000-000000000011')=0);

-- ===== L1 استبدال على فاتورة قديمة (2026-12-18) والفلوس النهاردة =====
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000e1',
 '{"exchange_id":"bbbbbbbb-0000-4000-8000-0000000000e1","sale_id":"22222222-2222-4222-8222-222222222222","business_date":"2026-12-20","difference":100,"cash_action":"collect","method":"cash",
   "out":{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":100},"in":{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"unit_price":200}}'::jsonb);
select public.t_ok('L1 الفاتورة القديمة بقت 300 (200 −100 +200)', (select total from public.pos_sales where id='22222222-2222-4222-8222-222222222222')=300, (select total::text from public.pos_sales where id='22222222-2222-4222-8222-222222222222'));
select public.t_ok('L1 سطر الفلوس بتاريخ النهاردة', (select business_date from public.pos_exchanges where exchange_id='bbbbbbbb-0000-4000-8000-0000000000e1')=current_date);
select public.t_ok('L1 يوم 18 مفيش عليه فروق استبدال', (select coalesce(sum(difference),0) from public.pos_exchanges where business_date='2026-12-18')=0);
