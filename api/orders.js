import { neon } from '@neondatabase/serverless';

// مرآة الطلبات للتقارير الأسبوعية: تخزين فقط، لا تؤثر على مسار الطلب الأساسي.
// القواعد: تحقق كامل من الحقول، حساب الإجمالي على السيرفر، ومنع تكرار نفس الطلب عند إعادة المحاولة.
// لا تغييرات على الجداول من داخل المسار — الـ schema بيتظبط من supabase/migrations.

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const money = (v) => Math.round(num(v) * 100) / 100;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  res.setHeader('cache-control', 'no-store');

  const o = req.body || {};
  const orderNumber = str(o.orderNumber, 40);
  const customerName = str(o.customerName, 120);
  const customerPhone = str(o.customerPhone, 30);
  const phoneDigits = customerPhone.replace(/\D/g, '');

  if (!orderNumber) return res.status(400).json({ error: 'missing order number' });
  if (customerName.length < 2) return res.status(400).json({ error: 'invalid customer name' });
  if (phoneDigits.length < 8 || phoneDigits.length > 20) return res.status(400).json({ error: 'invalid customer phone' });

  const rawItems = Array.isArray(o.items) ? o.items : [];
  if (rawItems.length === 0 || rawItems.length > 50) return res.status(400).json({ error: 'invalid items' });

  const items = [];
  let itemsSubtotal = 0;
  let printingTotal = 0;

  for (const it of rawItems) {
    const qty = Math.trunc(num(it?.qty));
    if (!(qty >= 1 && qty <= 99)) return res.status(400).json({ error: 'invalid item qty' });
    const lineTotal = money(it?.lineTotal);
    if (!(lineTotal >= 0 && lineTotal <= 1e6)) return res.status(400).json({ error: 'invalid item total' });
    const pFee = Math.min(Math.max(num(it?.printingFee), 0), 5000);
    const pQty = Math.min(Math.max(Math.trunc(num(it?.printingQty)), 0), qty);
    const rawPrint = num(it?.printingTotal) || (pFee > 0 && pQty > 0 ? money(pFee * pQty) : 0);
    const pTotal = Math.min(Math.max(rawPrint, 0), money(pFee * pQty));
    items.push({
      t: str(it?.productTitle, 200),
      q: qty,
      p: lineTotal,
      pi: str(it?.productId, 60),
      vi: str(it?.variantId, 60),
      s: str(it?.size, 30),
      c: str(it?.colorName, 40),
    });
    itemsSubtotal += lineTotal;
    printingTotal += pTotal;
  }

  itemsSubtotal = money(itemsSubtotal);
  printingTotal = money(printingTotal);

  const shippingFee = Math.min(Math.max(money(o.shippingFee), 0), 2000);
  const discount = Math.min(Math.max(money(o.discount), 0), itemsSubtotal);
  const expectedTotal = money(itemsSubtotal - discount + shippingFee + printingTotal);

  // المحفوظ دايمًا هو الإجمالي اللي السيرفر حسبه، ولو رقم العميل مختلف بنعلّم الطلب إنه أعيد حسابه.
  const clientTotal = money(o.total);
  const recomputed = clientTotal > 0 && Math.abs(clientTotal - expectedTotal) > 1;
  if (recomputed) console.warn('[orders] total recomputed', { orderNumber, clientTotal, expectedTotal });
  if (!(expectedTotal > 0)) return res.status(400).json({ error: 'invalid total' });

  const lat = Number(o.location?.lat);
  const lng = Number(o.location?.lng);
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  try {
    const sql = neon(process.env.DATABASE_URL);
    // نفس رقم الطلب = نفس الطلب. إعادة المحاولة لا تنشئ صفًا جديدًا ولا تضخّم الأرقام.
    const inserted = await sql`insert into remontada_orders (order_number, customer_name, customer_phone, governorate, city, payment_method, items, subtotal, shipping_fee, discount, total, lat, lng, address, status)
      select ${orderNumber}, ${customerName}, ${customerPhone}, ${str(o.governorate, 80)}, ${str(o.city, 80)}, ${str(o.paymentMethod, 40)},
        ${JSON.stringify(items)}::jsonb, ${itemsSubtotal}, ${shippingFee}, ${discount}, ${expectedTotal},
        ${hasLoc ? lat : null}, ${hasLoc ? lng : null}, ${str(o.address, 300)}, ${str(o.status || 'جديد', 30)}
      where not exists (select 1 from remontada_orders where order_number = ${orderNumber})
      returning order_number`;
    return res.status(200).json({ ok: true, duplicate: inserted.length === 0, total: expectedTotal, recomputed });
  } catch (e) {
    console.error('[orders] insert failed', e?.message || e);
    return res.status(500).json({ error: 'failed' });
  }
}
