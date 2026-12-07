import { neon } from '@neondatabase/serverless';
import { timingSafeEqual } from 'node:crypto';

// مسار تشغيل مرة واحدة لتقوية جدول الطلبات (نفس محتوى supabase/migrations/2026-12-07-orders-hardening.sql).
// محمي بتوكن طويل في الهيدر x-migrate-token (من متغير البيئة MIGRATE_TOKEN).
// آمن لو اتشغّل أكتر من مرة. لازم يتشال بعد ما يتشغّل بنجاح.
// ?verify=1 بيقرا كتالوج قاعدة البيانات بس من غير أي تعديل.

const TOKEN = process.env.MIGRATE_TOKEN || '';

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

  const verifyOnly = String(req.query?.verify || '') === '1';
  const steps = [];
  try {
    const sql = neon(process.env.DATABASE_URL);

    if (!verifyOnly) {
      await sql`alter table remontada_orders add column if not exists lat double precision`;
      await sql`alter table remontada_orders add column if not exists lng double precision`;
      await sql`alter table remontada_orders add column if not exists address text`;
      await sql`alter table remontada_orders add column if not exists status text`;
      steps.push('columns: lat, lng, address, status ready');

      const dupes = await sql`select count(*)::int as n from (select order_number from remontada_orders group by order_number having count(*) > 1) d`;
      const duplicateCount = Number(dupes?.[0]?.n || 0);
      steps.push(`duplicate order numbers: ${duplicateCount}`);

      if (duplicateCount === 0) {
        await sql`create unique index if not exists remontada_orders_order_number_key on remontada_orders (order_number)`;
        steps.push('unique index on order_number: created or already present');
      } else {
        steps.push('unique index skipped: clean duplicates first');
      }

      await sql`create index if not exists remontada_orders_created_at_idx on remontada_orders (created_at desc)`;
      await sql`create index if not exists remontada_orders_order_number_upper_idx on remontada_orders (upper(order_number))`;
      steps.push('reporting indexes ready');
    } else {
      steps.push('verify only: no changes made');
    }

    const indexes = await sql`select indexname, indexdef from pg_indexes where tablename = 'remontada_orders' order by indexname`;
    const columns = await sql`select column_name from information_schema.columns where table_name = 'remontada_orders' order by ordinal_position`;
    const names = indexes.map((r) => r.indexname);
    return res.status(200).json({
      ok: true,
      verifyOnly,
      steps,
      uniqueIndexPresent: names.includes('remontada_orders_order_number_key'),
      indexes,
      columns: columns.map((r) => r.column_name),
    });
  } catch (e) {
    console.error('[migrate-orders] failed', e?.message || e);
    return res.status(500).json({ ok: false, steps, error: String(e?.message || e).slice(0, 300) });
  }
}
