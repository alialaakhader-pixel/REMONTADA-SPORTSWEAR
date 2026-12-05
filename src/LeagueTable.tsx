import { useEffect, useState } from 'react';

/**
 * جدول ترتيب الدوري — نفس المصدر المجاني (ESPN) بدون مفتاح أو تسجيل.
 * لو المصدر وقع القسم بيختفي بدل ما يعرض أرقام غلط.
 */

type Stat = { name?: string; displayValue?: string };
type Entry = { team?: { displayName?: string; shortDisplayName?: string }; stats?: Stat[] };

const LEAGUES = [
  { slug: 'eng.1', label: 'الإنجليزي' },
  { slug: 'esp.1', label: 'الإسباني' },
  { slug: 'ita.1', label: 'الإيطالي' },
  { slug: 'ger.1', label: 'الألماني' },
  { slug: 'fra.1', label: 'الفرنسي' },
];

const AR: Record<string, string> = {
  'Real Madrid': 'ريال مادريد',
  Barcelona: 'برشلونة',
  'Atletico Madrid': 'أتلتيكو مادريد',
  'Athletic Club': 'أتلتيك بلباو',
  'Real Sociedad': 'ريال سوسيداد',
  Villarreal: 'فياريال',
  'Real Betis': 'ريال بيتيس',
  Sevilla: 'إشبيلية',
  Valencia: 'فالنسيا',
  'Manchester United': 'مانشستر يونايتد',
  'Manchester City': 'مانشستر سيتي',
  Liverpool: 'ليفربول',
  Chelsea: 'تشيلسي',
  Arsenal: 'أرسنال',
  'Tottenham Hotspur': 'توتنهام',
  Newcastle: 'نيوكاسل',
  'Aston Villa': 'أستون فيلا',
  Everton: 'إيفرتون',
  'West Ham United': 'وست هام',
  Brighton: 'برايتون',
  'Crystal Palace': 'كريستال بالاس',
  Fulham: 'فولهام',
  'Nottingham Forest': 'نوتنجهام فورست',
  'AFC Bournemouth': 'بورنموث',
  'Wolverhampton Wanderers': 'وولفرهامبتون',
  'Leeds United': 'ليدز يونايتد',
  'Hull City': 'هال سيتي',
  'Sunderland': 'سندرلاند',
  'Burnley': 'بيرنلي',
  Juventus: 'يوفنتوس',
  'AC Milan': 'ميلان',
  Inter: 'إنتر ميلان',
  'Inter Milan': 'إنتر ميلان',
  Napoli: 'نابولي',
  Roma: 'روما',
  Lazio: 'لاتسيو',
  Atalanta: 'أتالانتا',
  Fiorentina: 'فيورنتينا',
  Bologna: 'بولونيا',
  'Bayern Munich': 'بايرن ميونخ',
  'Borussia Dortmund': 'بوروسيا دورتموند',
  'Bayer Leverkusen': 'باير ليفركوزن',
  'RB Leipzig': 'لايبزيج',
  'Eintracht Frankfurt': 'فرانكفورت',
  'VfB Stuttgart': 'شتوتجارت',
  'Paris Saint-Germain': 'باريس سان جيرمان',
  Marseille: 'مارسيليا',
  Lyon: 'ليون',
  Monaco: 'موناكو',
  Lille: 'ليل',
  Nice: 'نيس',
  Lens: 'لانس',
};

const arName = (n: string) => AR[n] || n;

const val = (entry: Entry, key: string) => {
  const s = (entry.stats || []).find((x) => x.name === key);
  return s?.displayValue ?? '0';
};

export default function LeagueTable() {
  const [slug, setSlug] = useState('eng.1');
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setFailed(false);
    (async () => {
      try {
        const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { children?: Array<{ standings?: { entries?: Entry[] } }>; standings?: { entries?: Entry[] } };
        const entries = data.children?.[0]?.standings?.entries || data.standings?.entries || [];
        if (!alive) return;
        setRows(entries.slice(0, 10));
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [slug]);

  if (failed || (rows !== null && rows.length === 0)) return null;

  return (
    <section id="league-table" className="mx-auto max-w-7xl scroll-mt-28 px-4 pb-10">
      <div className="rounded-3xl border border-[#0066FF]/25 bg-gradient-to-l from-[#0c2b56] to-[#0a1830] p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black tracking-[.2em] text-sky-400">LEAGUE TABLE</p>
            <h2 className="mt-2 text-2xl font-black text-white sm:text-3xl">ترتيب الدوري</h2>
            <div className="mt-3 h-[3px] w-24 rounded-full bg-gradient-to-l from-[#0066FF] to-transparent" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {LEAGUES.map((lg) => (
              <button
                key={lg.slug}
                onClick={() => setSlug(lg.slug)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-black transition ${slug === lg.slug ? 'bg-[#0066FF] text-white' : 'border border-white/15 bg-white/5 text-sky-200 hover:bg-white/10'}`}
              >
                {lg.label}
              </button>
            ))}
          </div>
        </div>

        {rows === null ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-9 animate-pulse rounded-xl bg-white/5" />)}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-right">
              <thead>
                <tr className="text-[10px] font-black text-sky-300">
                  <th className="py-2 pe-2 font-black">#</th>
                  <th className="py-2 font-black">الفريق</th>
                  <th className="py-2 text-center font-black">لعب</th>
                  <th className="py-2 text-center font-black">فاز</th>
                  <th className="py-2 text-center font-black">تعادل</th>
                  <th className="py-2 text-center font-black">خسر</th>
                  <th className="py-2 text-center font-black">نقاط</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e, i) => {
                  const name = e.team?.displayName || e.team?.shortDisplayName || '';
                  const rank = val(e, 'rank') || String(i + 1);
                  return (
                    <tr key={`${name}-${i}`} className="border-t border-white/8 text-white">
                      <td className="py-2 pe-2 text-[11px] font-black text-sky-300">{rank}</td>
                      <td className="py-2 text-[12px] font-extrabold">{arName(name)}</td>
                      <td className="py-2 text-center text-[11px] font-bold text-slate-300">{val(e, 'gamesPlayed')}</td>
                      <td className="py-2 text-center text-[11px] font-bold text-slate-300">{val(e, 'wins')}</td>
                      <td className="py-2 text-center text-[11px] font-bold text-slate-300">{val(e, 'ties')}</td>
                      <td className="py-2 text-center text-[11px] font-bold text-slate-300">{val(e, 'losses')}</td>
                      <td className="py-2 text-center text-[12px] font-black text-white">{val(e, 'points')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[10px] font-bold text-slate-400">أول ١٠ فرق · بيتحدّث مع كل فتحة للصفحة</p>
      </div>
    </section>
  );
}
