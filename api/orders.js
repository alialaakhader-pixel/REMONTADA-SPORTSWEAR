import { neon } from '@neondatabase/serverless';

// مرآة الطلبات للتقارير الأسبوعية: تخزين فقط، لا تؤثر على مسار الطلب الأساسي.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  try {
    const o = req.body || {};
    const total = Number(o.total);
    if (!o.customerName || !o.customerPhone || !Number.isFinite(total) || total <= 0) {
      return res.status(400).json({ error: 'invalid order' });
    }
    const items = Array.isArray(o.items)
      ? o.items.slice(0, 50).map((it) => ({
          t: String(it.productTitle || '').slice(0, 200),
          q: Math.max(1, Math.min(99, Number(it.qty) || 1)),
          p: Number(it.lineTotal) || 0,
          pi: String(it.productId || '').slice(0, 60),
          vi: String(it.variantId || '').slice(0, 60),
          s: String(it.size || '').slice(0, 30),
          c: String(it.colorName || '').slice(0, 40),
        }))
      : [];
    const sql = neon(process.env.DATABASE_URL);
    await sql`alter table remontada_orders add column if not exists lat double precision`;
    await sql`alter table remontada_orders add column if not exists lng double precision`;
    await sql`alter table remontada_orders add column if not exists address text`;
    await sql`alter table remontada_orders add column if not exists status text`;
    const lat = Number(o.location?.lat), lng = Number(o.location?.lng);
    const hasLoc = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    await sql`insert into remontada_orders (order_number, customer_name, customer_phone, governorate, city, payment_method, items, subtotal, shipping_fee, discount, total, lat, lng, address, status)
      values (${String(o.orderNumber || '')}, ${String(o.customerName).slice(0, 120)}, ${String(o.customerPhone).slice(0, 30)},
        ${String(o.governorate || '')}, ${String(o.city || '')}, ${String(o.paymentMethod || '')},
        ${JSON.stringify(items)}::jsonb, ${Number(o.subtotal) || 0}, ${Number(o.shippingFee) || 0}, ${Number(o.discount) || 0}, ${total}, ${hasLoc ? lat : null}, ${hasLoc ? lng : null}, ${String(o.address || '').slice(0, 300)}, ${String(o.status || 'جديد').slice(0, 30)})`;
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: 'failed' });
  }
}
