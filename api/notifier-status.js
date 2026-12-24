import { neon } from '@neondatabase/serverless';
import { cors } from './_keys.js';

const SB_URL = process.env.SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';

const ALLOWED = ['جديد', 'قيد التجهيز', 'تم الشحن', 'تم التسليم', 'ملغي'];

// تغيير حالة أوردر من برنامج الإشعارات — بجلسة أدمن حقيقية فقط.
// ممنوع أي مفتاح مشترك في المسار ده: الصلاحية بتتأكد على السيرفر عند نظام الحسابات
// (Supabase) قبل أي كتابة، وواجهة التطبيق مش بتحدد حاجة.
export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

  const auth = String(req.headers.authorization || '');
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!given) return res.status(401).json({ error: 'unauthorized' });

  let user = null;
  try {
    const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + given } });
    user = u.ok ? await u.json().catch(() => null) : null;
  } catch { user = null; }
  if (!user) return res.status(401).json({ error: 'unauthorized' });
  if (!user.app_metadata || user.app_metadata.role !== 'admin') return res.status(403).json({ error: 'forbidden' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const orderNumber = String((body && body.orderNumber) || '').trim().slice(0, 30);
  const status = String((body && body.status) || '').trim();
  if (!orderNumber || !ALLOWED.includes(status)) return res.status(400).json({ error: 'invalid' });

  try {
    const sql = neon(process.env.DATABASE_URL);
    const updated = await sql`update remontada_orders set status = ${status} where order_number = ${orderNumber} returning order_number, status`;
    if (!updated.length) return res.status(404).json({ error: 'order not found' });
    return res.status(200).json({ ok: true, orderNumber: updated[0].order_number, status: updated[0].status, by: user.email || '' });
  } catch (e) {
    console.error('[notifier-status] update failed', e?.message || e);
    return res.status(500).json({ error: 'failed' });
  }
}
