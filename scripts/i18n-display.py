import re
PATH = 'src/App.tsx'
s = open(PATH, encoding='utf-8').read()

REPL = [
    # announcement + hero content
    ('<span>{store.settings.announcementText}</span>', '<span>{t(store.settings.announcementText)}</span>'),
    ('{activeSlide.title}\n              </h1>', '{pick(activeSlide.title, activeSlide.titleEn)}\n              </h1>'),
    ('{activeSlide.subtitle}</p>', '{pick(activeSlide.subtitle, activeSlide.subtitleEn)}</p>'),
    (': activeSlide.cta} <span aria-hidden="true">', ': pick(activeSlide.cta, activeSlide.ctaEn)} <span aria-hidden="true">'),
    # categories / sports / governorates
    ('alt={category.name}', 'alt={t(category.name)}'),
    ('leading-[13px]">{category.name}</span>', 'leading-[13px]">{t(category.name)}</span>'),
    ('hover:bg-[#0066FF]/15">{c.name}</button>', 'hover:bg-[#0066FF]/15">{t(c.name)}</button>'),
    ('{t("الزرار يودي على:")} {c.name}', '{t("الزرار يودي على:")} {t(c.name)}'),
    ('<option key={category.id} value={category.id}>{category.name}</option>', '<option key={category.id} value={category.id}>{t(category.name)}</option>'),
    ('<option key={s.id} value={s.id}>{s.name}</option>', '<option key={s.id} value={s.id}>{t(s.name)}</option>'),
    ('{g.name}  {t("— الشحن:")}', '{t(g.name)}  {t("— الشحن:")}'),
    ('<option key={g.id} value={g.id}>{g.name} ({formatEGP(g.fee)})</option>', '<option key={g.id} value={g.id}>{t(g.name)} ({formatEGP(g.fee)})</option>'),
    ('{t("طلب #")}{ord.orderNumber}  {t("— الحالة:")} {ord.status}', '{t("طلب #")}{ord.orderNumber}  {t("— الحالة:")} {t(ord.status)}'),
    ('| {result.governorate}{result.city ? t("، {0}", result.city) : \'\'}', '| {placeLabel(result.governorate, result.city)}'),
    ('{result.status}\n            </span>', '{t(result.status)}\n            </span>'),
    ('{ord.governorate}، {ord.city} — {ord.address}', '{placeLabel(ord.governorate, ord.city)} — {ord.address}'),
    ('{ord.status}\n                  </div>', '{t(ord.status)}\n                  </div>'),
    ('<div className="font-black text-[#0066FF]">{cat.name}</div>', '<div className="font-black text-[#0066FF]">{t(cat.name)}</div>'),
    ('<option key={c.id} value={c.id}>{c.name}</option>', '<option key={c.id} value={c.id}>{t(c.name)}</option>'),
    ('{ord.governorate}، {ord.city}  {t("| الإجمالي:")}', '{placeLabel(ord.governorate, ord.city)}  {t("| الإجمالي:")}'),
    ('<option key={s} value={s}>{s}</option>', '<option key={s} value={s}>{t(s)}</option>'),
    ('<span className="font-bold">{g.name}</span>', '<span className="font-bold">{t(g.name)}</span>'),
    ('{t("العنوان:")} {order.governorate}، {order.city} — {order.address}', '{t("العنوان:")} {placeLabel(order.governorate, order.city)} — {order.address}'),
    ('{st}\n                        </div>', '{t(st)}\n                        </div>'),
    ('{idx + 1}. {st}', '{idx + 1}. {t(st)}'),
]

for old, new in REPL:
    c = s.count(old)
    if c != 1:
        print(f'!! count={c}: {old[:80]}')
        continue
    s = s.replace(old, new)

# placeLabel helper next to formatEGP
helper = '''
// اسم المحافظة + المدينة بلغة الموقع (الفاصلة العربية في العربي، وفاصلة عادية في الإنجليزي)
function placeLabel(governorate, city) {
  const gov = t(governorate || '');
  const town = String(city || '').trim();
  if (!town) return gov;
  return `${gov}${getLang() === 'en' ? ', ' : '، '}${town}`;
}
'''
anchor = "// ضغط وتصغير الصور تلقائياً"
if 'function placeLabel' not in s:
    s = s.replace(anchor, helper.strip() + '\n\n' + anchor, 1)

open(PATH, 'w', encoding='utf-8').write(s)
print('done')
