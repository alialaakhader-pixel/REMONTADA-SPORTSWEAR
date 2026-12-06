// تنزيل تطبيق الكاشير للأندرويد من صفحة الموقع.
// بعض المتصفحات (خصوصًا متصفح واتساب) ترفض روابط GitHub وتقول "Unsupported file type"،
// فنرسل الملف من نطاق المتجر نفسه بنوع الملف الصحيح وباسم ينتهي بـ .apk.
const APK_URL =
  'https://github.com/alialaakhader-pixel/REMONTADA-SPORTSWEAR/releases/download/pos-android-v1.0.74/REMONTADA-POS-Android.apk';

export default async function handler(req, res) {
  try {
    const upstream = await fetch(APK_URL, { redirect: 'follow' });
    if (!upstream.ok) {
      return res.status(502).json({ error: 'apk unavailable', status: upstream.status });
    }
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="REMONTADA-POS.apk"');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buffer);
  } catch (error) {
    return res.status(502).json({ error: 'download failed' });
  }
}
