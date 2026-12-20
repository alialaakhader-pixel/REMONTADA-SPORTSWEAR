// تنزيل الكاشير للويندوز من صفحة الموقع.
// بنقرأ آخر إصدار منشور على GitHub بدل ما الرقم يكون مثبت في vercel.json —
// كل إصدار جديد بيتنشر على نفس الـrelease (pos-windows-latest) وأسم الملف فيه رقم النسخة،
// فبنجيب أحدث رقم من الأصول ونحوّل عليه. لو GitHub مش متاح بنرجع للرابط الثابت.
const REPO = 'alialaakhader-pixel/REMONTADA-SPORTSWEAR';
const TAG = 'pos-windows-latest';
const ASSET_PATTERN = /^REMONTADA\.POS\.Setup\.(\d+)\.(\d+)\.(\d+)\.exe$/i;
// خطة بديلة لو GitHub API مش متاح أو عدّى حد الطلبات
const FALLBACK_URL = `https://github.com/${REPO}/releases/download/${TAG}/REMONTADA.POS.Setup.1.2.110.exe`;

function versionOf(name) {
  const m = String(name || '').match(ASSET_PATTERN);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

const GH_HEADERS = { accept: 'application/vnd.github+json', 'user-agent': 'remontada-site' };

// بنسأل على الـrelease نفسه بالاسم (tags) لأن قائمة الـreleases بتكبر مع كل نسخة أندرويد،
// والـrelease بتاع ويندوز بيفضل مكانه فبيطلع برّه أول صفحة ووقتها الرابط كان بيرجع للنسخة الثابتة القديمة.
async function releaseByTag() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${TAG}`, {
      headers: GH_HEADERS,
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return null;
    const rel = await r.json();
    if (!rel || rel.draft || rel.prerelease) return null;
    return rel;
  } catch {
    return null;
  }
}

function newestAsset(rel) {
  const candidates = [];
  const assets = Array.isArray(rel?.assets) ? rel.assets : [];
  for (const asset of assets) {
    const v = versionOf(asset.name);
    if (v && asset.browser_download_url) candidates.push({ v, url: asset.browser_download_url });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]);
  return candidates[0].url;
}

async function resolveWindowsUrl() {
  const direct = newestAsset(await releaseByTag());
  if (direct) return direct;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=40`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'remontada-site' },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return FALLBACK_URL;
    const releases = await r.json();
    if (!Array.isArray(releases)) return FALLBACK_URL;
    for (const rel of releases) {
      if (!rel || rel.draft || rel.prerelease) continue;
      const url = newestAsset(rel);
      if (url) return url;
    }
  } catch {
    // أي خطأ (شبكة/وقت/JSON) بيرجع للرابط الثابت
  }
  return FALLBACK_URL;
}

export default async function handler(req, res) {
  const url = await resolveWindowsUrl();
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.redirect(302, url);
}
