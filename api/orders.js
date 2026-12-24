import { neon } from '@neondatabase/serverless';

// مرآة الطلبات للتقارير والإشعارات: تخزين فقط، لا تؤثر على مسار الطلب الأساسي.
// القواعد: تحقق كامل من الحقول، السعر والكمية والإجمالي بيتحسبوا هنا من كتالوج المتجر
// نفسه (store_state.public_state) مش من رقم العميل، ومنع تكرار نفس الطلب عند إعادة المحاولة.
// لا تغييرات على الجداول من داخل المسار — الـ schema بيتظبط من supabase/migrations.

const SB_URL = process.env.SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const money = (v) => Math.round(num(v) * 100) / 100;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// ---------- حد الطلبات (best effort لكل نسخة من الدالة، زي /api/track-order) ----------
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_IP = 20;
const MAX_PER_PHONE = 5;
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

// ---------- كتالوج المتجر (الجزء العام بس من store_state) ----------
let catalogCache = { at: 0, data: null };
const CATALOG_TTL_MS = 60 * 1000;

async function loadCatalog() {
  if (catalogCache.data && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.data;
  const r = await fetch(`${SB_URL}/rest/v1/store_state?select=public_state&id=eq.1`, {
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error('catalog fetch failed ' + r.status);
  const rows = await r.json().catch(() => null);
  const ps = Array.isArray(rows) ? rows[0] && rows[0].public_state : null;
  if (!ps) throw new Error('catalog empty');
  const data = {
    products: Array.isArray(ps.products) ? ps.products : [],
    promotions: Array.isArray(ps.promotions) ? ps.promotions : [],
    coupons: Array.isArray(ps.coupons) ? ps.coupons : [],
    governorates: Array.isArray(ps.governorates) ? ps.governorates : [],
    settings: ps.settings && typeof ps.settings === 'object' ? ps.settings : {},
  };
  catalogCache = { at: Date.now(), data };
  return data;
}

// نفس معادلة الموقع بالحرف: أقل سعر بين الأساسي والعروض السارية على المنتج/الرياضة/الكل.
export function promoPrice(basePrice, productId, sportId, promotions) {
  const base = num(basePrice);
  let best = base;
  const now = new Date();
  for (const p of promotions) {
    if (!p || p.isActive !== true) continue;
    if (p.startsAt && now < new Date(p.startsAt)) continue;
    if (p.endsAt && now > new Date(p.endsAt)) continue;
    const inScope =
      p.scope === 'all' ||
      (p.scope === 'product' && String(p.targetId) === String(productId)) ||
      (p.scope === 'sport' && !!sportId && String(p.targetId) === String(sportId));
    if (!inScope) continue;
    const v =
      p.discountType === 'percentage'
        ? Math.max(0, base * (1 - num(p.discountValue) / 100))
        : Math.max(0, base - num(p.discountValue));
    if (v < best) best = v;
  }
  return money(best);
}

// أعلى خصم ممكن من كوبون ساري على هذا الإجمالي (الكوبونات بتتنشر في الكتالوج العام).
export function maxCouponDiscount(coupons, subtotal) {
  let max = 0;
  for (const c of coupons) {
    if (!c || c.isActive !== true) continue;
    const v =
      c.discountType === 'percentage'
        ? Math.round(subtotal * (num(c.discountValue) / 100))
        : Math.min(subtotal, num(c.discountValue));
    if (num(v) > max) max = num(v);
  }
  return money(max);
}

const normGov = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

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

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(`ip:${ip}`, MAX_PER_IP) || rateLimited(`phone:${phoneDigits}`, MAX_PER_PHONE)) {
    res.setHeader('retry-after', '600');
    return res.status(429).json({ error: 'too many orders, try again later', code: 'rate_limited' });
  }

  const rawItems = Array.isArray(o.items) ? o.items : [];
  if (rawItems.length === 0 || rawItems.length > 50) return res.status(400).json({ error: 'invalid items' });

  let catalog;
  try {
    catalog = await loadCatalog();
  } catch (e) {
    console.error('[orders] catalog unavailable', e && e.message);
    return res.status(503).json({ error: 'catalog unavailable, try again', code: 'catalog_unavailable' });
  }

  const productMap = new Map(catalog.products.map((p) => [String(p && p.id), p]));
  const printFee = Math.max(0, num(catalog.settings.namePrintingFee));

  const items = [];
  let itemsSubtotal = 0;
  let printingTotal = 0;
  let priceAdjusted = false;

  for (const it of rawItems) {
    const qty = Math.trunc(num(it && it.qty));
    if (!(qty >= 1 && qty <= 99)) return res.status(400).json({ error: 'invalid item qty' });

    const productId = str(it && it.productId, 60);
    const product = productMap.get(productId);
    if (!product) {
      return res.status(400).json({
        error: 'المنتج مش موجود في المتجر — حدّث الصفحة وجرب تاني',
        code: 'unknown_product',
        productId,
      });
    }

    const variants = Array.isArray(product.variants) ? product.variants : [];
    const variant = variants.find((v) => String(v && v.id) === String(it && it.variantId));
    if (!variant) {
      return res.status(400).json({
        error: 'المقاس أو اللون ده مش متوفر — حدّث الصفحة واختار تاني',
        code: 'unknown_variant',
        productId,
      });
    }

    const unitPrice = promoPrice(product.basePrice, product.id, product.sportId, catalog.promotions);
    const lineTotal = money(unitPrice * qty);
    const clientLine = money(it && it.lineTotal);
    // سعر العميل بيتجاهل خالص. الفرق بيتسجل بس، والطلب بيتحفظ بسعر الكتالوج
    // (المتجر مش بيعرض للمستخدم خطأ لو المسار رفض، فالرفض هنا كان هيضيّع طلب حقيقي).
    if (Math.abs(clientLine - lineTotal) > 0.05) priceAdjusted = true;

    let pQty = clamp(Math.trunc(num(it && it.printingQty)), 0, qty);
    if (pQty > 0 && product.supportsNamePrinting !== true) {
      return res.status(400).json({ error: 'المنتج ده مش بيقبل طباعة الاسم', code: 'printing_not_allowed', productId });
    }
    if (printFee <= 0) pQty = 0;
    const pTotal = money(printFee * pQty);

    items.push({
      t: str(product.title, 200),
      q: qty,
      p: lineTotal,
      pi: productId,
      vi: str(it && it.variantId, 60),
      s: str(variant.size, 30),
      c: str(variant.colorName, 40),
    });
    itemsSubtotal += lineTotal;
    printingTotal += pQty > 0 ? pTotal : 0;
  }

  itemsSubtotal = money(itemsSubtotal);
  printingTotal = money(printingTotal);

  // الخصم: بس بكود كوبون ساري، وبيتحسب من الكوبون نفسه مش من رقم العميل.
  const couponCode = str(o.couponCode, 40).trim().toUpperCase();
  const coupon = couponCode
    ? catalog.coupons.find((c) => c && c.isActive === true && String(c.code || '').trim().toUpperCase() === couponCode)
    : null;
  const couponDiscount = coupon
    ? money(
        coupon.discountType === 'percentage'
          ? Math.round(itemsSubtotal * (num(coupon.discountValue) / 100))
          : Math.min(itemsSubtotal, num(coupon.discountValue))
      )
    : 0;
  const clientDiscount = money(num(o.discount));
  const discount = money(clamp(couponDiscount, 0, itemsSubtotal));
  if (Math.abs(discount - clientDiscount) > 0.05) priceAdjusted = true;
  const couponInvalid = !!couponCode && !coupon;

  // الشحن: بيتحدد من محافظة الطلب في الكتالوج، ومجاني فوق حد الشحن المجاني.
  const govName = normGov(o.governorate);
  const gov =
    catalog.governorates.find((g) => normGov(g && g.name) === govName) ||
    catalog.governorates.find((g) => String(g && g.id) === String(o.governorateId || ''));
  if (!gov) {
    return res.status(400).json({ error: 'المحافظة غير معروفة — اختار محافظة من القايمة', code: 'unknown_governorate' });
  }
  const baseShipping = Math.max(1, num(gov.fee) || 65);
  const freeMin = num(catalog.settings.freeShippingMin);
  const afterDiscount = money(itemsSubtotal - discount);
  const shippingFee = freeMin > 0 && afterDiscount > freeMin ? 0 : money(baseShipping);

  const expectedTotal = money(Math.max(0, afterDiscount) + shippingFee + printingTotal);
  if (!(expectedTotal > 0)) return res.status(400).json({ error: 'invalid total' });

  // إجمالي السيرفر هو اللي بيتحفظ دايمًا، ورقم العميل بيتسجل للمراجعة بس.
  const clientTotal = money(o.total);
  const recomputed = clientTotal > 0 && Math.abs(clientTotal - expectedTotal) > 0.05;
  if (recomputed) console.warn('[orders] total recomputed', { orderNumber, clientTotal, expectedTotal });

  const lat = Number(o.location && o.location.lat);
  const lng = Number(o.location && o.location.lng);
  const hasLoc = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  try {
    const sql = neon(process.env.DATABASE_URL);
    // نفس رقم الطلب = نفس الطلب. إعادة المحاولة لا تنشئ صفًا جديدًا ولا تضخّم الأرقام.
    const inserted = await sql`insert into remontada_orders (order_number, customer_name, customer_phone, governorate, city, payment_method, items, subtotal, shipping_fee, discount, total, lat, lng, address, status)
      select ${orderNumber}, ${customerName}, ${customerPhone}, ${govName}, ${str(o.city, 80)}, ${str(o.paymentMethod, 40)},
        ${JSON.stringify(items)}::jsonb, ${itemsSubtotal}, ${shippingFee}, ${discount}, ${expectedTotal},
        ${hasLoc ? lat : null}, ${hasLoc ? lng : null}, ${str(o.address, 300)}, ${str(o.status || 'جديد', 30)}
      where not exists (select 1 from remontada_orders where order_number = ${orderNumber})
      returning order_number`;
    return res.status(200).json({ ok: true, duplicate: inserted.length === 0, total: expectedTotal, recomputed, priceAdjusted, couponApplied: !!coupon, couponInvalid });
  } catch (e) {
    console.error('[orders] insert failed', e && e.message);
    return res.status(500).json({ error: 'failed' });
  }
}
