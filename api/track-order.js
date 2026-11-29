import { neon } from '@neondatabase/serverless';

// تتبع الطلب للعميل: يحتاج رقم الطلب + الموبايل معًا، ويعيد بيانات محدودة (بدون عنوان تفصيلي أو موقع).
const phoneKey = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('20') && d.length > 10) d = d.slice(2);
  return d.slice(-9);
};

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
  const number = String(req.query.number || '').trim().toUpperCase();
  const phone = phoneKey(req.query.phone);
  if (!number || number.length > 30 || phone.length < 8) {
    return res.status(400).json({ error: 'invalid query' });
  }
  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`alter table remontada_orders add column if not exists status text`;
    const rows = await sql`select order_number, customer_phone, customer_name, governorate, city, payment_method, items, subtotal, shipping_fee, discount, total, status, created_at
      from remontada_orders where upper(order_number) = ${number} order by created_at desc limit 3`;
    const row = rows.find((r) => phoneKey(r.customer_phone) === phone);
    if (!row) return res.status(404).json({ error: 'not found' });
    res.setHeader('cache-control', 'no-store');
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
    return res.status(500).json({ error: 'failed' });
  }
}
