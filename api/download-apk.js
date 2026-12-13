// تنزيل تطبيق الكاشير للأندرويد من صفحة الموقع.
// بعض المتصفحات (خصوصًا متصفح واتساب) ترفض روابط GitHub وتقول "Unsupported file type"،
// فنرسل الملف من نطاق المتجر نفسه بنوع الملف الصحيح وباسم ينتهي بـ .apk.
const REPO = 'alialaakhader-pixel/REMONTADA-SPORTSWEAR';
const APK_ASSET = 'REMONTADA-POS-Android.apk';
// رابط ثابت كخطة بديلة لو GitHub API مش متاح أو عدّى حد الطلبات.
const FALLBACK_APK_URL = `https://github.com/${REPO}/releases/download/pos-android-v1.0.98/${APK_ASSET}`;

// بنجيب أحدث إصدار pos-android-v* من GitHub، ولو فشل أي حاجة بنرجع للرابط الثابت.
async function resolveApkUrl() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=40`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'remontada-site' },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return FALLBACK_APK_URL;
    const releases = await r.json();
    if (!Array.isArray(releases)) return FALLBACK_APK_URL;
    const version = (tag) => {
      const m = String(tag || '').match(/^pos-android-v(\d+)\.(\d+)\.(\d+)$/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const ranked = releases
      .filter((rel) => rel && !rel.draft && !rel.prerelease)
      .map((rel) => ({ rel, v: version(rel.tag_name) }))
      .filter((x) => x.v)
      .sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]);
    for (const { rel } of ranked) {
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const asset = assets.find((a) => a.name === APK_ASSET) || assets.find((a) => /\.apk$/i.test(a.name || ''));
      if (asset && asset.browser_download_url) return asset.browser_download_url;
    }
  } catch {
    // أي خطأ (شبكة/وقت/JSON) بيرجع للرابط الثابت
  }
  return FALLBACK_APK_URL;
}

export default async function handler(req, res) {
  try {
    const APK_URL = await resolveApkUrl();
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
