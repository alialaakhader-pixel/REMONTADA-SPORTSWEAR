\set ON_ERROR_STOP off
set timezone='UTC';
select public.pos_apply_offline_event('f1111111-0000-4000-8000-000000000001','return',
 '{"sale_id":"11111111-1111-4111-8111-111111111111","return_id":"f2222222-0000-4000-8000-000000000001","product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"refund_amount":100,"restock":true,"refund_method":"cash","reason":"مقاس"}'::jsonb);
select public.t_ok('قديم: مرتجع بند واحد اشتغل', (select count(*) from public.pos_returns)=1 and (select quantity from public.inventory_stock where product_id='p-cap')=8);
select public.pos_apply_offline_event('f1111111-0000-4000-8000-000000000001','return',
 '{"sale_id":"11111111-1111-4111-8111-111111111111","return_id":"f2222222-0000-4000-8000-000000000001","product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"refund_amount":100,"restock":true,"refund_method":"cash","reason":"مقاس"}'::jsonb);
select public.t_ok('قديم: إعادة نفس الحدث ما كررتش', (select count(*) from public.pos_returns)=1 and (select quantity from public.inventory_stock where product_id='p-cap')=8);
select public.pos_apply_invoice_edit('f3333333-0000-4000-8000-000000000001',
 '{"sale_id":"11111111-1111-4111-8111-111111111111","discount":0,"items":[
   {"product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":1,"unit_price":200,"line_total":200,"item_discount":0},
   {"product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"unit_price":400,"line_total":400,"item_discount":0},
   {"product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"unit_price":100,"line_total":100,"item_discount":0}]}'::jsonb);
select public.t_ok('قديم: تعديل الفاتورة بالمسار العام 700', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=700);
select public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000f1',
 '{"exchange_id":"bbbbbbbb-0000-4000-8000-0000000000f1","sale_id":"11111111-1111-4111-8111-111111111111","business_date":"2026-12-20","difference":0,"method":"cash",
   "out":{"product_id":"p-tee","variant_id":"v-tee-m","quantity":1,"unit_price":200},
   "in":{"product_id":"p-cap","variant_id":"v-cap","quantity":1,"unit_price":100}}'::jsonb);
select public.t_ok('مختلط: الحدث الجديد اشتغل بعد القديم', (select total from public.pos_sales where id='11111111-1111-4111-8111-111111111111')=600, (select total::text from public.pos_sales where id='11111111-1111-4111-8111-111111111111'));
select public.t_ok('مختلط: نوعين الحدوثات موجودين', (select count(distinct event_type) from public.pos_offline_events where event_type in ('return','exchange'))=2);
