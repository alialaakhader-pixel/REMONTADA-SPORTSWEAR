import { neon } from '@neondatabase/serverless';

// تتبع الطلب للعميل: يحتاج رقم الطلب + الموبايل معًا، ويعيد بيانات محدودة (بدون عنوان تفصيلي أو موقع).
// لا تغييرات على الجداول من داخل المسار — الـ schema بيتظبط من supabase/migrations.
// الأرقام العربية/الفارسية بتتحول لأرقام إنجليزية قبل أي مقارنة (العميل بيكتب من كيبورد عربي).
const toEnDigits = (v) =>
  String(v ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

const phoneKey = (v) => {
  let d = toEnDigits(v).replace(/\D/g, '');
  if (d.startsWith('20') && d.length > 10) d = d.slice(2);
  return d.slice(-9);
};

// حد بسيط لكل نسخة من الدالة (best effort على السيرفرلس): يمنع تخمين أرقام الطلبات بالسؤال السريع.
const WINDOW_MS = 5 * 60 * 1000;
const MAX_PER_IP = 30;
const MAX_PER_ORDER = 10;
const hits = new Map();

const rateLimited = (key, max) => {
  const now = Date.now();
  const bucket = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  bucket.push(now);
  hits.set(key, bucket);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > WINDOW_MS) hits.delete(k);
  }
  return bucket.length > max;
};

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
  res.setHeader('cache-control', 'no-store');
  const number = toEnDigits(req.query.number || '').trim().toUpperCase();
  const phone = phoneKey(req.query.phone);
  if (!number || number.length > 30 || phone.length < 8) {
    return res.status(400).json({ error: 'invalid query' });
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(`ip:${ip}`, MAX_PER_IP) || rateLimited(`order:${number}`, MAX_PER_ORDER)) {
    res.setHeader('retry-after', '300');
    return res.status(429).json({ error: 'too many requests' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`select order_number, customer_phone, customer_name, governorate, city, payment_method, items, subtotal, shipping_fee, discount, total, status, created_at
      from remontada_orders where upper(order_number) = ${number} order by created_at desc limit 3`;
    const row = rows.find((r) => phoneKey(r.customer_phone) === phone);
    if (!row) return res.status(404).json({ error: 'not found' });
    return res.status(200).json({
      order: {
        orderNumber: row.order_number,
        customerFirstName: String(row.customer_name || '').trim().split(/\s+/)[0] || '',
        governorate: row.governorate || '',
        city: row.city || '',
        paymentMethod: row.payment_method || '',
        items: Array.isArray(row.items) ? row.items : [],
        subtotal: Number(row.subtotal) || 0,
        shippingFee: Number(row.shipping_fee) || 0,
        discount: Number(row.discount) || 0,
        total: Number(row.total) || 0,
        status: row.status || 'جديد',
        createdAt: row.created_at,
      },
    });
  } catch (e) {
    console.error('[track-order] query failed', e?.message || e);
    return res.status(500).json({ error: 'failed' });
  }
}
