\set ON_ERROR_STOP off
\pset pager off
set timezone='UTC';
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{"role":"admin"}}',false);
create or replace function public.t_ok(p_name text, p_cond boolean, p_detail text default '')
returns void language plpgsql as $$ begin
  raise notice '% | % | %', case when p_cond then 'PASS' else 'FAIL' end, p_name, coalesce(p_detail,'');
end $$;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into public.inventory_stock(product_id,variant_id,product_title,variant_label,sku,quantity,low_stock_threshold) values
 ('p-tee','v-tee-m','تيشيرت','M','TST-M',10,0),('p-hood','v-hood-l','هودي','L','HDT-L',10,0),('p-cap','v-cap','كاب','ONE','CAP-1',10,0);
insert into public.pos_sales(id,receipt_number,subtotal,discount,total,payment_method,created_at,created_by)
 values ('11111111-1111-4111-8111-00000000000a','RMT-Y1',200,0,200,'cash',(current_date - 1) + time '10:00','00000000-0000-4000-8000-000000000001');
insert into public.pos_sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount)
 values ('11111111-1111-4111-8111-00000000000a','p-cap','v-cap','كاب','ONE',2,100,200,0);
update public.inventory_stock set quantity = quantity - 2 where product_id='p-cap';
insert into public.pos_sales(id,receipt_number,subtotal,discount,total,payment_method,created_at,created_by)
 values ('22222222-2222-4222-8222-00000000000b','RMT-Y2',400,0,400,'card',(current_date - 1) + time '11:00','00000000-0000-4000-8000-000000000001');
insert into public.pos_sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount)
 values ('22222222-2222-4222-8222-00000000000b','p-hood','v-hood-l','هودي','L',1,400,400,0);
update public.inventory_stock set quantity = quantity - 1 where product_id='p-hood';
select public.pos_create_sale('33333333-3333-4333-8333-00000000000c','RMT-T3',900,0,900,'cash',null,
 '[{"product_id":"p-tee","variant_id":"v-tee-m","product_title":"تيشيرت","variant_label":"M","quantity":2,"unit_price":200,"line_total":400,"item_discount":0},
   {"product_id":"p-hood","variant_id":"v-hood-l","product_title":"هودي","variant_label":"L","quantity":1,"unit_price":400,"line_total":400,"item_discount":0},
   {"product_id":"p-cap","variant_id":"v-cap","product_title":"كاب","variant_label":"ONE","quantity":1,"unit_price":100,"line_total":100,"item_discount":0}]'::jsonb);
insert into public.pos_closings(event_id,closing_id,business_date,orders_count,total_sales,total_returns,total_expenses,net_total,cash_total,instapay_total,wallet_total,note)
 values (gen_random_uuid(),gen_random_uuid(),current_date - 1,2,600,0,0,600,200,400,0,'تقفيلة اختبار');
do $$
declare d text := current_date::text;
begin
  perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000a1', jsonb_build_object(
    'exchange_id','bbbbbbbb-0000-4000-8000-0000000000a1','sale_id','11111111-1111-4111-8111-00000000000a',
    'business_date',d,'difference',100,'cash_action','collect','method','cash',
    'out',jsonb_build_object('product_id','p-cap','variant_id','v-cap','quantity',1,'unit_price',100),
    'in',jsonb_build_object('product_id','p-tee','variant_id','v-tee-m','quantity',1,'unit_price',200)));
  perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000a2', jsonb_build_object(
    'exchange_id','bbbbbbbb-0000-4000-8000-0000000000a2','sale_id','22222222-2222-4222-8222-00000000000b',
    'business_date',d,'difference',-300,'cash_action','refund','method','cash',
    'out',jsonb_build_object('product_id','p-hood','variant_id','v-hood-l','quantity',1,'unit_price',400),
    'in',jsonb_build_object('product_id','p-cap','variant_id','v-cap','quantity',1,'unit_price',100)));
  perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000a3', jsonb_build_object(
    'exchange_id','bbbbbbbb-0000-4000-8000-0000000000a3','sale_id','33333333-3333-4333-8333-00000000000c',
    'business_date',d,'difference',200,'cash_action','collect','method','cash',
    'out',jsonb_build_object('product_id','p-tee','variant_id','v-tee-m','quantity',1,'unit_price',200),
    'in',jsonb_build_object('product_id','p-hood','variant_id','v-hood-l','quantity',1,'unit_price',400)));
  perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000a4', jsonb_build_object(
    'exchange_id','bbbbbbbb-0000-4000-8000-0000000000a4','sale_id','33333333-3333-4333-8333-00000000000c',
    'business_date',d,'difference',100,'cash_action','collect','method','card',
    'out',jsonb_build_object('product_id','p-cap','variant_id','v-cap','quantity',1,'unit_price',100),
    'in',jsonb_build_object('product_id','p-tee','variant_id','v-tee-m','quantity',1,'unit_price',200)));
  perform public.pos_apply_return_batch('cccccccc-0000-4000-8000-0000000000c1', jsonb_build_object(
    'batch_id','dddddddd-0000-4000-8000-0000000000d1','sale_id','11111111-1111-4111-8111-00000000000a',
    'business_date',d,'restock',true,'refund_method','cash','reason','مقاس',
    'lines',jsonb_build_array(jsonb_build_object('product_id','p-tee','variant_id','v-tee-m','quantity',1,'refund_amount',200))));
end $$;
insert into public.pos_expenses(event_id,expense_id,title,amount,category) values (gen_random_uuid(),gen_random_uuid(),'مصروف اختبار',50,'عام');
select public.t_ok('الحالة: الفواتير النهائية 300 و100 و1200',
 (select string_agg(total::text,',' order by receipt_number) from public.pos_sales)='1200.00,300,100',
 (select string_agg(total::text,',' order by receipt_number) from public.pos_sales));
select public.t_ok('أمس: مبيعات اليوم الأصلي 600',
 (select sales_total from public.pos_daily_ledger where business_day=current_date-1)=600,
 (select sales_total::text from public.pos_daily_ledger where business_day=current_date-1));
select public.t_ok('أمس: الإجمالي النهائي 400 وعمود تعديلات الفواتير -200',
 (select final_sales_total from public.pos_daily_ledger where business_day=current_date-1)=400
 and (select invoice_amendments from public.pos_daily_ledger where business_day=current_date-1)=-200,
 (select final_sales_total::text from public.pos_daily_ledger where business_day=current_date-1));
select public.t_ok('أمس: مفيش فروق استبدال عليه',
 (select exchange_total from public.pos_daily_ledger where business_day=current_date-1)=0);
select public.t_ok('أمس: صافي 600 وكاش 200',
 (select net_total from public.pos_daily_ledger where business_day=current_date-1)=600
 and (select cash_net from public.pos_daily_ledger where business_day=current_date-1)=200,
 (select cash_net::text from public.pos_daily_ledger where business_day=current_date-1));
select public.t_ok('أمس: التقفيلة المحفوظة 600 والفرق صفر',
 (select close_net from public.pos_daily_ledger where business_day=current_date-1)=600
 and (select close_diff from public.pos_daily_ledger where business_day=current_date-1)=0);
select public.t_ok('النهاردة: مبيعات 900',
 (select sales_total from public.pos_daily_ledger where business_day=current_date)=900,
 (select sales_total::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('النهاردة: الإجمالي النهائي 1200 وتعديلات الفواتير +300',
 (select final_sales_total from public.pos_daily_ledger where business_day=current_date)=1200
 and (select invoice_amendments from public.pos_daily_ledger where business_day=current_date)=300);
select public.t_ok('النهاردة: فروق الاستبدال 100',
 (select exchange_total from public.pos_daily_ledger where business_day=current_date)=100,
 (select exchange_total::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('النهاردة: مرتجعات 200 ومصروفات 50',
 (select returns_total from public.pos_daily_ledger where business_day=current_date)=200
 and (select expenses_total from public.pos_daily_ledger where business_day=current_date)=50);
select public.t_ok('النهاردة: صافي 750',
 (select net_total from public.pos_daily_ledger where business_day=current_date)=750,
 (select net_total::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('النهاردة: كاش 650 (تحويل +100 برة الدرج)',
 (select cash_net from public.pos_daily_ledger where business_day=current_date)=650,
 (select cash_net::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('مجموع الأيام = 1350 = (300+100+1200) − 200 − 50',
 (select sum(net_total) from public.pos_daily_ledger)=1350,
 (select sum(net_total)::text from public.pos_daily_ledger));
select public.t_ok('مجموع الكاش = 850 = (200+100+900+200) − (300+200+50)',
 (select sum(cash_net) from public.pos_daily_ledger)=850,
 (select sum(cash_net)::text from public.pos_daily_ledger));
select public.t_ok('الفروق محسوبة مرة واحدة على الأيام = 100',
 (select sum(exchange_total) from public.pos_daily_ledger)=100);
select public.t_ok('الشهر: صافي 1350، مبيعات أصلية 1500، نهائية 1600',
 (select net_total from public.pos_monthly_ledger)=1350
 and (select sales_total from public.pos_monthly_ledger)=1500
 and (select final_sales_total from public.pos_monthly_ledger)=1600);

-- ===== طرق الدفع: بطاقة/محفظة مش بتدخل الدرج، وطريقة غير مسموحة تترفض =====
do $$
declare d text := current_date::text;
begin
  perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000b1', jsonb_build_object(
    'exchange_id','bbbbbbbb-0000-4000-8000-0000000000b1','sale_id','33333333-3333-4333-8333-00000000000c',
    'business_date',d,'difference',50,'cash_action','collect','method','card',
    'out',jsonb_build_object('product_id','p-tee','variant_id','v-tee-m','quantity',1,'unit_price',200),
    'in',jsonb_build_object('product_id','p-hood','variant_id','v-hood-l','quantity',1,'unit_price',250)));
  begin
    perform public.pos_apply_exchange('aaaaaaaa-0000-4000-8000-0000000000b2', jsonb_build_object(
      'exchange_id','bbbbbbbb-0000-4000-8000-0000000000b2','sale_id','33333333-3333-4333-8333-00000000000c',
      'business_date',d,'difference',10,'method','transfer',
      'out',jsonb_build_object('product_id','p-tee','variant_id','v-tee-m','quantity',1,'unit_price',200),
      'in',jsonb_build_object('product_id','p-hood','variant_id','v-hood-l','quantity',1,'unit_price',210)));
    perform public.t_ok('طريقة دفع غير مسموحة تترفض', false, 'اتقبلت غلط');
  exception when others then perform public.t_ok('طريقة دفع غير مسموحة تترفض', true, sqlerrm);
  end;
end $$;
select public.t_ok('بطاقة: الفرق +50 اتسجل ومش في الدرج',
  (select exchange_total from public.pos_daily_ledger where business_day=current_date)=150
  and (select cash_net from public.pos_daily_ledger where business_day=current_date)=650,
  (select exchange_total::text||' / '||cash_net::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('بطاقة: صافي اليوم 800 والكاش لسه 650',
  (select net_total from public.pos_daily_ledger where business_day=current_date)=800,
  (select net_total::text from public.pos_daily_ledger where business_day=current_date));
