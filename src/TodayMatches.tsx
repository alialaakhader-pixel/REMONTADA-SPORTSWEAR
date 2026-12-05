import { useEffect, useMemo, useState } from 'react';

/**
 * قسم "مباريات اليوم" — بيانات مجانية بدون أي مفتاح أو تسجيل.
 * المصدر: ESPN scoreboards (site.api.espn.com) — مجاني، مفتوح للـ CORS، بدون تسجيل.
 * بيتحدّث كل 60 ثانية، ولو المصدر وقع القسم بيختفي بدل ما يعرض بيانات غلط.
 */

type EspnEvent = {
  id: string;
  date: string;
  name?: string;
  competitions?: Array<{
    competitors?: Array<{
      homeAway?: string;
      score?: string;
      team?: { displayName?: string; shortDisplayName?: string; abbreviation?: string };
    }>;
    status?: { displayClock?: string; type?: { state?: string; shortDetail?: string; detail?: string } };
  }>;
  status?: { displayClock?: string; type?: { state?: string; shortDetail?: string; detail?: string } };
};

type Match = {
  id: string;
  league: string;
  home: string;
  away: string;
  homeScore: string | null;
  awayScore: string | null;
  state: 'pre' | 'in' | 'post';
  clock: string;
  detail: string;
  kickoff: Date;
};

const LEAGUES: Array<{ slug: string; label: string }> = [
  { slug: 'eng.1', label: 'الدوري الإنجليزي' },
  { slug: 'esp.1', label: 'الدوري الإسباني' },
  { slug: 'ita.1', label: 'الدوري الإيطالي' },
  { slug: 'ger.1', label: 'الدوري الألماني' },
  { slug: 'fra.1', label: 'الدوري الفرنسي' },
  { slug: 'uefa.champions', label: 'أبطال أوروبا' },
];

// أسماء عربية للأندية المعروفة — أي فريق مش موجود بيظهر باسمه الإنجليزي
const AR: Record<string, string> = {
  'Real Madrid': 'ريال مادريد',
  Barcelona: 'برشلونة',
  'Atletico Madrid': 'أتلتيكو مادريد',
  Sevilla: 'إشبيلية',
  'Real Betis': 'ريال بيتيس',
  Valencia: 'فالنسيا',
  'Athletic Club': 'أتلتيك بلباو',
  'Real Sociedad': 'ريال سوسيداد',
  Villarreal: 'فياريال',
  'Manchester United': 'مانشستر يونايتد',
  'Manchester City': 'مانشستر سيتي',
  Liverpool: 'ليفربول',
  Chelsea: 'تشيلسي',
  Arsenal: 'أرسنال',
  Tottenham: 'توتنهام',
  'Tottenham Hotspur': 'توتنهام',
  Newcastle: 'نيوكاسل',
  'Aston Villa': 'أستون فيلا',
  Everton: 'إيفرتون',
  'West Ham': 'وست هام',
  'West Ham United': 'وست هام',
  Brighton: 'برايتون',
  'Crystal Palace': 'كريستال بالاس',
  Fulham: 'فولهام',
  'Nottingham Forest': 'نوتنجهام فورست',
  'AFC Bournemouth': 'بورنموث',
  'Wolverhampton Wanderers': 'وولفرهامبتون',
  'Leeds United': 'ليدز يونايتد',
  'Hull City': 'هال سيتي',
  Juventus: 'يوفنتوس',
  'AC Milan': 'ميلان',
  Inter: 'إنتر ميلان',
  'Inter Milan': 'إنتر ميلان',
  Napoli: 'نابولي',
  Roma: 'روما',
  Lazio: 'لاتسيو',
  Atalanta: 'أتالانتا',
  Fiorentina: 'فيورنتينا',
  'Bayern Munich': 'بايرن ميونخ',
  'Borussia Dortmund': 'بوروسيا دورتموند',
  'Bayer Leverkusen': 'باير ليفركوزن',
  'RB Leipzig': 'لايبزيج',
  'Eintracht Frankfurt': 'فرانكفورت',
  'Paris Saint-Germain': 'باريس سان جيرمان',
  'Paris SG': 'باريس سان جيرمان',
  Marseille: 'مارسيليا',
  Lyon: 'ليون',
  Monaco: 'موناكو',
  Lille: 'ليل',
  Benfica: 'بنفيكا',
  Porto: 'بورتو',
  Ajax: 'أياكس',
  PSV: 'آيندهوفن',
  AlAhly: 'الأهلي',
  Zamalek: 'الزمالك',
  Egypt: 'مصر',
};

const arName = (name: string) => AR[name] || name;

const shortName = (name: string) => {
  const ar = arName(name);
  return ar;
};

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '؟';
  if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

const CAIRO = 'Africa/Cairo';

const cairoDateKey = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

const cairoTime = (d: Date) =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: CAIRO, hour: '2-digit', minute: '2-digit', hour12: true }).format(d);

export default function TodayMatches() {
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const results = await Promise.all(
          LEAGUES.map(async (lg) => {
            const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/scoreboard`, { cache: 'no-store' });
            if (!res.ok) throw new Error(String(res.status));
            const data = (await res.json()) as { events?: EspnEvent[] };
            const out: Match[] = [];
            for (const ev of data.events || []) {
              const comp = ev.competitions?.[0];
              if (!comp) continue;
              const home = comp.competitors?.find((c) => c.homeAway === 'home');
              const away = comp.competitors?.find((c) => c.homeAway === 'away');
              if (!home?.team || !away?.team) continue;
              const st = comp.status || ev.status || {};
              const state = (st.type?.state as Match['state']) || 'pre';
              out.push({
                id: ev.id,
                league: lg.label,
                home: home.team.displayName || home.team.shortDisplayName || '',
                away: away.team.displayName || away.team.shortDisplayName || '',
                homeScore: state === 'pre' ? null : home.score ?? null,
                awayScore: state === 'pre' ? null : away.score ?? null,
                state,
                clock: st.displayClock || '',
                detail: st.type?.shortDetail || st.type?.detail || '',
                kickoff: new Date(ev.date),
              });
            }
            return out;
          }),
        );
        if (!alive) return;
        const today = cairoDateKey(new Date());
        const all = results.flat().filter((m) => !Number.isNaN(m.kickoff.getTime()) && cairoDateKey(m.kickoff) === today);
        const order: Record<Match['state'], number> = { in: 0, pre: 1, post: 2 };
        all.sort((a, b) => (order[a.state] - order[b.state]) || (a.kickoff.getTime() - b.kickoff.getTime()));
        setMatches(all);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    };

    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const liveCount = useMemo(() => (matches || []).filter((m) => m.state === 'in').length, [matches]);

  if (failed || (matches !== null && matches.length === 0)) return null;

  return (
    <section id="today-matches" className="mx-auto max-w-7xl scroll-mt-28 px-4 pb-10">
      <div className="rounded-3xl border border-[#0066FF]/25 bg-gradient-to-l from-[#0c2b56] to-[#0a1830] p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black tracking-[.2em] text-sky-400">TODAY'S MATCHES</p>
            <h2 className="mt-2 text-2xl font-black text-white sm:text-3xl">مباريات اليوم</h2>
            <div className="mt-3 h-[3px] w-24 rounded-full bg-gradient-to-l from-[#0066FF] to-transparent" />
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5">
            <span className={`h-2 w-2 rounded-full ${liveCount > 0 ? 'animate-pulse bg-emerald-400' : 'bg-sky-400'}`} />
            <span className="text-[11px] font-black text-sky-200">
              {liveCount > 0 ? `${liveCount} ماتش شغال دلوقتي` : 'بيتحدّث تلقائي'} · توقيت القاهرة
            </span>
          </div>
        </div>

        {matches === null ? (
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2].map((i) => <div key={i} className="h-32 w-56 shrink-0 animate-pulse rounded-2xl bg-white/5" />)}
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2">
            {matches.map((m) => {
              const live = m.state === 'in';
              const done = m.state === 'post';
              return (
                <div
                  key={`${m.league}-${m.id}`}
                  className={`w-56 shrink-0 rounded-2xl border p-3 text-right transition ${live ? 'border-emerald-400/50 bg-emerald-400/10' : 'border-white/12 bg-white/[0.04]'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] font-black text-sky-300">{m.league}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${live ? 'bg-emerald-400 text-[#06121f]' : done ? 'bg-white/10 text-slate-300' : 'bg-[#0066FF] text-white'}`}>
                      {live ? (m.clock ? `${m.clock}` : 'لايف') : done ? 'انتهت' : cairoTime(m.kickoff)}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    {[{ name: m.home, score: m.homeScore }, { name: m.away, score: m.awayScore }].map((side, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0066FF]/20 text-[9px] font-black text-sky-200">
                            {initials(side.name)}
                          </span>
                          <span className="truncate text-[12px] font-extrabold text-white">{shortName(side.name)}</span>
                        </div>
                        {side.score !== null && (
                          <span className={`shrink-0 text-sm font-black ${live ? 'text-emerald-300' : 'text-white'}`}>{side.score}</span>
                        )}
                      </div>
                    ))}
                  </div>

                  {!live && !done && <p className="mt-2 text-[10px] font-bold text-slate-400">انطلاق الماتش {cairoTime(m.kickoff)}</p>}
                  {live && m.detail && <p className="mt-2 text-[10px] font-bold text-emerald-300">{m.detail}</p>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
