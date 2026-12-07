import { neon } from '@neondatabase/serverless';

// الأكثر مبيعًا من الطلبات الحقيقية فقط. بيانات عامة: عناوين منتجات المتجر نفسه.
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
  try {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      console.error('[bestsellers] DATABASE_URL is not configured for this deployment');
      res.setHeader('cache-control', 'no-store');
      return res.status(503).json({ top: [], degraded: true, code: 'DATABASE_URL_MISSING' });
    }
    const sql = neon(databaseUrl);
    const rows = await sql`select items from remontada_orders order by created_at desc limit 300`;
    const agg = new Map();
    for (const r of rows) {
      for (const it of r.items || []) {
        if (it && it.t) agg.set(it.t, (agg.get(it.t) || 0) + (Number(it.q) || 1));
      }
    }
    const top = [...agg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
    res.setHeader('cache-control', 'public, max-age=300');
    return res.status(200).json({ top });
  } catch (e) {
    console.error('[bestsellers] query failed', e?.message || e);
    res.setHeader('cache-control', 'no-store');
    return res.status(503).json({ top: [], degraded: true });
  }
}
