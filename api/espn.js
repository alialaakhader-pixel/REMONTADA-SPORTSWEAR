// وسيط ESPN — المتصفح ممنوع يكلم site.api.espn.com مباشرة (CORS)، فالطلب بيتم من السيرفر.
// بيخدم حاجتين: نتائج/مباريات اليوم (scoreboard) وترتيب الدوري (standings).

const LEAGUE_RE = /^[a-z]{2,8}(\.[a-z0-9]{1,12}){1,2}$/;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });

  const kind = String(req.query.kind || 'scoreboard');
  const league = String(req.query.league || '');

  if (!LEAGUE_RE.test(league)) return res.status(400).json({ error: 'bad league' });
  if (kind !== 'scoreboard' && kind !== 'standings') return res.status(400).json({ error: 'bad kind' });

  const url = kind === 'standings'
    ? `https://site.api.espn.com/apis/v2/sports/soccer/${league}/standings`
    : `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard`;

  try {
    const upstream = await fetch(url, {
      headers: { 'user-agent': 'remontada-store/1.0', accept: 'application/json' },
    });
    if (!upstream.ok) {
      return res.status(200).json({ error: `upstream ${upstream.status}`, events: [], children: [] });
    }
    const data = await upstream.json();
    res.setHeader('cache-control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=240');
    return res.status(200).json(data);
  } catch {
    return res.status(200).json({ error: 'upstream failed', events: [], children: [] });
  }
}
