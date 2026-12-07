import { neon } from '@neondatabase/serverless';

// قراءة أوردرات الموقع لبرنامج الإشعارات — مسار محمي بمفتاح، للقراءة فقط.
// المفتاح في متغير بيئة على الموقع (POS_FEED_KEY) ومش موجود في الريبو.
export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });

  const expected = process.env.POS_FEED_KEY || '';
  if (!expected) return res.status(503).json({ error: 'feed not configured' });
  const auth = String(req.headers.authorization || '');
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!given || given.length !== expected.length || given !== expected) return res.status(401).json({ error: 'unauthorized' });

  const rawSince = String(req.query.since || '').trim();
  const since = rawSince ? new Date(rawSince) : null;
  if (rawSince && Number.isNaN(since.getTime())) return res.status(400).json({ error: 'invalid since' });
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = since
      ? await sql`select order_number, customer_name, customer_phone, governorate, city, address, items, subtotal, shipping_fee, discount, total, payment_method, status, created_at
          from remontada_orders where created_at > ${since.toISOString()} order by created_at asc limit ${limit}`
      : await sql`select order_number, customer_name, customer_phone, governorate, city, address, items, subtotal, shipping_fee, discount, total, payment_method, status, created_at
          from remontada_orders order by created_at desc limit ${limit}`;
    return res.status(200).json({ ok: true, count: rows.length, orders: rows });
  } catch (e) {
    console.error('[order-feed] read failed', e?.message || e);
    return res.status(500).json({ error: 'failed' });
  }
}
