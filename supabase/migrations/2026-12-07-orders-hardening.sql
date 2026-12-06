-- 2026-12-07 — تقوية جدول الطلبات (مرآة التقارير)
--
-- قبل كده كل مسار API كان بيعمل ALTER TABLE ADD COLUMN IF NOT EXISTS مع كل طلب.
-- ده اتشال من الكود، والـ schema بقى بيتغيّر من هنا مرة واحدة.
--
-- التشغيل: psql "$DATABASE_URL" -f supabase/migrations/2026-12-07-orders-hardening.sql
-- السكربت آمن لو اتشغّل أكتر من مرة.

begin;

-- 1) الأعمدة اللي كانت المسارات بتضيفها في كل طلب
alter table remontada_orders add column if not exists lat double precision;
alter table remontada_orders add column if not exists lng double precision;
alter table remontada_orders add column if not exists address text;
alter table remontada_orders add column if not exists status text;

-- 2) منع تكرار نفس الطلب عند إعادة المحاولة
-- المسار بقى بيستخدم «insert ... where not exists» على order_number،
-- والفهرس ده هو الضمانة الحقيقية على مستوى قاعدة البيانات.
-- لو فيه أرقام طلبات مكررة قديمة، الفهرس مش هيتعمل وبيطلع تنبيه بدل ما يفشل السكربت.
do $$
declare
  dupes int;
begin
  select count(*) into dupes from (
    select order_number from remontada_orders group by order_number having count(*) > 1
  ) d;

  if dupes > 0 then
    raise notice 'فيه % رقم طلب مكرر — نظّفهم الأول وبعدها اعمل الفهرس:', dupes;
    raise notice 'select order_number, count(*) from remontada_orders group by 1 having count(*) > 1 order by 2 desc;';
  else
    create unique index if not exists remontada_orders_order_number_key on remontada_orders (order_number);
  end if;
end $$;

-- 3) فهارس التقارير (أسبوعي + تتبع)
create index if not exists remontada_orders_created_at_idx on remontada_orders (created_at desc);
create index if not exists remontada_orders_order_number_upper_idx on remontada_orders (upper(order_number));

commit;
