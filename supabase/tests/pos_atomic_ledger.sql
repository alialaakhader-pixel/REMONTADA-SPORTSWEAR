\set ON_ERROR_STOP off
set timezone = 'UTC';
set test.uid = '00000000-0000-4000-8000-000000000001';
set test.role = 'admin';
select public.t_ok('تقرير: مبيعات النهاردة 1000 (الفاتورة القديمة ما اتضافتش تاني)',
  (select sales_total from public.pos_daily_ledger where business_day=current_date)=1000,
  (select sales_total::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('تقرير: مرتجعات النهاردة 500',
  (select returns_total from public.pos_daily_ledger where business_day=current_date)=500);
select public.t_ok('تقرير: فروق الاستبدال النهاردة 200 (+200 −100 +100)',
  (select exchange_total from public.pos_daily_ledger where business_day=current_date)=200,
  (select exchange_total::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('تقرير: صافي النهاردة 700',
  (select net_total from public.pos_daily_ledger where business_day=current_date)=700,
  (select net_total::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('تقرير: كاش النهاردة 800 (فروق كاش بس، اللي من غير طريقة مش داخل)',
  (select cash_net from public.pos_daily_ledger where business_day=current_date)=800,
  (select cash_net::text from public.pos_daily_ledger where business_day=current_date));
select public.t_ok('تقرير: عمود الطريقة غير المحددة = 1',
  (select exchange_unknown_method from public.pos_daily_ledger where business_day=current_date)=1);
select public.t_ok('تقرير: يوم 18 مبيعاته 300 (بعد التعديل) ومفيش فروق عليه',
  (select sales_total from public.pos_daily_ledger where business_day='2026-12-18')=300
  and (select exchange_total from public.pos_daily_ledger where business_day='2026-12-18')=0);
select public.t_ok('تقرير: مجموع الأيام = 1000 (مفيش ازدواج)',
  (select sum(net_total) from public.pos_daily_ledger)=1000,
  (select sum(net_total)::text from public.pos_daily_ledger));
select public.t_ok('تقرير: كاش يوم 18 بقى 300 بعد التعديل (بيدوّر إقفال سابق)',
  (select cash_net from public.pos_daily_ledger where business_day='2026-12-18')=300,
  (select cash_net::text from public.pos_daily_ledger where business_day='2026-12-18'));
