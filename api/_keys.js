import { createHash } from 'node:crypto';

// مفتاح قراءة قديم — للنسخ اللي اتركبت قبل ما ننقل القراءة لجلسة الأدمن.
// مفيش نسخة ثابتة في الكود: الهاش بييجي من متغير بيئة (LEGACY_READ_KEY_HASH)،
// ولو المتغير مش موجود المفتاح مرفوض تلقائيًا. لما الأجهزة القديمة تخلص، امسح المتغير.
const LEGACY_READ_HASHES = [process.env.LEGACY_READ_KEY_HASH]
  .map((v) => String(v || '').trim().toLowerCase())
  .filter((v) => /^[a-f0-9]{64}$/.test(v));

export function legacyReadOk(given) {
  if (!given || LEGACY_READ_HASHES.length === 0) return false;
  const hash = createHash('sha256').update(String(given)).digest('hex');
  return LEGACY_READ_HASHES.includes(hash);
}

// CORS: بنسمح للدومينات بتاعتنا بس. التطبيقات الأصلية (الإشعارات/POS) مش بتبعت Origin
// وأصلاً مش بتعمل preflight، فهي مش متأثرة.
const ALLOWED_ORIGINS = [
  'https://remontada-sportswear.vercel.app',
  'https://remontada-admin.vercel.app',
  // تطبيقات Capacitor (الإشعارات/التابلت) بتبعت أصل محلي، مش دومين الموقع
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
];

export function cors(req, res) {
  const origin = String((req && req.headers && req.headers.origin) || '');
  if (ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
  }
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'authorization, content-type, accept');
  res.setHeader('access-control-max-age', '600');
}
