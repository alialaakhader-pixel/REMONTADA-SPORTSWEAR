import { neon } from '@neondatabase/serverless';

const SB_URL = process.env.SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';

import { legacyReadOk, cors } from './_keys.js';

// قراءة أوردرات الموقع لبرنامج الإشعارات — للقراءة فقط.
// يقبل مفتاح القراءة (قراءة بس) أو جلسة أدمن حقيقية. الكتابة مش هنا.
export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });

  const auth = String(req.headers.authorization || '');
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!given) return res.status(401).json({ error: 'unauthorized' });

  // جلسة أدمن حقيقية على Supabase، أو مفتاح القراءة القديم (مؤقت، قراءة بس)
  let ok = legacyReadOk(given);
  if (!ok) {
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
