import { neon } from '@neondatabase/serverless';

// قراءة للإدارة فقط: يتحقق من جلسة إدارة Supabase ثم يعيد موقع العنوان وتاريخ كل طلب من قاعدة الطلبات.
const SB_URL = process.env.SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';

export default async function handler(req, res) {
  // السماح لموقع الإدارة المنفصل فقط (الطلب يحتاج توكن إدارة صالح على أي حال)
  const origin = req.headers.origin || '';
  if (origin === 'https://remontada-admin.vercel.app') {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'unauthorized' });
  try {
    const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: auth } });
    if (!u.ok) return res.status(401).json({ error: 'unauthorized' });
    const user = await u.json().catch(() => null);
    if (user?.app_metadata?.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const sql = neon(process.env.DATABASE_URL);
    await sql`alter table remontada_orders add column if not exists lat double precision`;
    await sql`alter table remontada_orders add column if not exists lng double precision`;
    await sql`alter table remontada_orders add column if not exists address text`;
    const rows = await sql`select order_number, lat, lng, address, created_at from remontada_orders order by created_at desc limit 500`;
    res.setHeader('cache-control', 'no-store');
    return res.status(200).json({ orders: rows });
  } catch (e) {
    return res.status(500).json({ error: 'failed' });
  }
}
