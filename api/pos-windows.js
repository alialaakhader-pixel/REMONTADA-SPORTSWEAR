// تنزيل الكاشير للويندوز من صفحة الموقع.
// بنقرأ آخر إصدار منشور على GitHub بدل ما الرقم يكون مثبت في vercel.json —
// كل إصدار جديد بيتنشر على نفس الـrelease (pos-windows-latest) وأسم الملف فيه رقم النسخة،
// فبنجيب أحدث رقم من الأصول ونحوّل عليه. لو GitHub مش متاح بنرجع للرابط الثابت.
const REPO = 'alialaakhader-pixel/REMONTADA-SPORTSWEAR';
const TAG = 'pos-windows-latest';
const ASSET_PATTERN = /^REMONTADA\.POS\.Setup\.(\d+)\.(\d+)\.(\d+)\.exe$/i;
// خطة بديلة لو GitHub API مش متاح أو عدّى حد الطلبات
const FALLBACK_URL = `https://github.com/${REPO}/releases/download/${TAG}/REMONTADA.POS.Setup.1.2.109.exe`;

function versionOf(name) {
  const m = String(name || '').match(ASSET_PATTERN);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

async function resolveWindowsUrl() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=40`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'remontada-site' },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return FALLBACK_URL;
    const releases = await r.json();
    if (!Array.isArray(releases)) return FALLBACK_URL;
    const candidates = [];
    for (const rel of releases) {
      if (!rel || rel.draft || rel.prerelease) continue;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      for (const asset of assets) {
        const v = versionOf(asset.name);
        if (v && asset.browser_download_url) candidates.push({ v, url: asset.browser_download_url });
      }
    }
    if (!candidates.length) return FALLBACK_URL;
    candidates.sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]);
    return candidates[0].url;
  } catch {
    return FALLBACK_URL;
  }
}

export default async function handler(req, res) {
  const url = await resolveWindowsUrl();
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.redirect(302, url);
}
