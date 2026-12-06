import { neon } from '@neondatabase/serverless';

// مزامنة حالة الطلب من لوحة الإدارة إلى مرآة التقارير حتى تظهر للعميل في صفحة «تتبع طلبك».
const SB_URL = process.env.SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';
const ALLOWED = ['جديد', 'قيد التجهيز', 'تم الشحن', 'تم التسليم', 'ملغي'];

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
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'unauthorized' });
  try {
    const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: auth } });
    if (!u.ok) return res.status(401).json({ error: 'unauthorized' });
    const user = await u.json().catch(() => null);
    if (user?.app_metadata?.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const orderNumber = String(req.body?.orderNumber || '').trim().slice(0, 30);
    const status = String(req.body?.status || '').trim();
    if (!orderNumber || !ALLOWED.includes(status)) return res.status(400).json({ error: 'invalid' });
    const sql = neon(process.env.DATABASE_URL);
    const updated = await sql`update remontada_orders set status = ${status} where order_number = ${orderNumber} returning order_number`;
    if (!updated.length) return res.status(404).json({ error: 'order not found' });
    res.setHeader('cache-control', 'no-store');
    return res.status(200).json({ ok: true, orderNumber: updated[0].order_number, status });
  } catch (e) {
    return res.status(500).json({ error: 'failed' });
  }
}
