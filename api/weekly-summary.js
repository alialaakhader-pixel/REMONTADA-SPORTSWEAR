import { neon } from '@neondatabase/serverless';

// ملخص المبيعات الأسبوعي (قراءة فقط، محمي بمفتاح).
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
  res.setHeader('cache-control', 'no-store, private');
  const auth = req.headers.authorization || '';
  if (!process.env.SUMMARY_TOKEN || auth !== `Bearer ${process.env.SUMMARY_TOKEN}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const days = Math.min(31, Math.max(1, Number(req.query?.days) || 7));
  try {
    const sql = neon(process.env.DATABASE_URL);
    const [totals] = await sql`select count(*)::int as orders, coalesce(sum(total),0)::float as revenue,
      min(created_at) as first_order_at, max(created_at) as last_order_at
      from remontada_orders where created_at >= now() - make_interval(days => ${days})`;
    const top = await sql`select it.t as product, sum(it.q)::int as qty, sum(it.p)::float as revenue
      from remontada_orders o cross join lateral jsonb_to_recordset(o.items) as it(t text, q int, p float)
      where o.created_at >= now() - make_interval(days => ${days})
      group by it.t order by qty desc limit 5`;
    const recent = await sql`select order_number, customer_name, governorate, payment_method, total, created_at
      from remontada_orders where created_at >= now() - make_interval(days => ${days})
      order by created_at desc limit 50`;
    // طلبات عدّى عليها يومين: المرآة لا تحفظ حالة التسليم، فهذه "تحتاج مراجعة" وليست بالضرورة متأخرة
    const older = await sql`select order_number, customer_name, governorate, total, created_at
      from remontada_orders where created_at < now() - interval '2 days'
      order by created_at asc limit 50`;
    return res.status(200).json({ days, ...totals, top_products: top, recent_orders: recent,
      orders_older_than_2_days: older,
      note: 'orders_older_than_2_days تعني طلبات قديمة تحتاج مراجعة حالتها في لوحة الإدارة؛ المرآة لا تحفظ حالة التسليم' });
  } catch (e) {
    return res.status(500).json({ error: 'failed' });
  }
}
