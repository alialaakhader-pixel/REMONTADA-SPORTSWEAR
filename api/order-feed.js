import { neon } from '@neondatabase/serverless';

const SB_URL = process.env.SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';

// مفاتيح قراءة للتطبيقات (أندرويد/ويندوز) — بنخزن الهاش بس، المفتاح نفسه مش في الريبو.
// عشان تغيّر المفتاح: ولّد مفتاح جديد، حط الهاش بتاعه هنا، وابني نسخة جديدة من البرنامج.
import { createHash } from 'node:crypto';
const APP_KEY_HASHES = [
  '603cf0bd17eb58740b2898db8d3c772e74605e28f843a5992ab38c3423344ac7',
];
const keyOk = (given) => !!given && APP_KEY_HASHES.includes(createHash('sha256').update(given).digest('hex'));

// قراءة أوردرات الموقع لبرنامج الإشعارات — مسار محمي بمفتاح، للقراءة فقط.
// المفتاح في متغير بيئة على الموقع (POS_FEED_KEY) ومش موجود في الريبو.
export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  // تطبيق أندرويد بيشتغل من أصل مختلف (https://localhost جوه الويب فيو)، فلازم CORS
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, OPTIONS');
  res.setHeader('access-control-allow-headers', 'authorization, content-type, accept');
  res.setHeader('access-control-max-age', '600');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });

  const expected = process.env.POS_FEED_KEY || '';
  const auth = String(req.headers.authorization || '');
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!given) return res.status(401).json({ error: 'unauthorized' });

  // مفتاح البرنامج، أو جلسة أدمن حقيقية على Supabase (بدون أي مفتاح مشترك)
  let ok = false;
  if (expected && given.length === expected.length && given === expected) ok = true;
  else if (keyOk(given)) ok = true;
  else {
    try {
      const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + given } });
      const user = u.ok ? await u.json().catch(() => null) : null;
      ok = !!user && user.app_metadata && user.app_metadata.role === 'admin';
    } catch { ok = false; }
  }
  if (!ok) return res.status(401).json({ error: 'unauthorized' });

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
