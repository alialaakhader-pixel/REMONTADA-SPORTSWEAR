#!/usr/bin/env python3
"""Wrap Arabic UI strings in App.tsx with t() so the store can render in English.

Pure display strings only: data values (order statuses, governorate/category/sport
names, the Arabic comma) are skipped and translated at their render sites instead.
"""
import json, re, sys

PATH = 'src/App.tsx'
APPLY = '--apply' in sys.argv
src = open(PATH, encoding='utf-8').read()
lines = src.split('\n')
AR = re.compile(r'[\u0600-\u06FF]')
BAD = set(";(){}='\"<>")

# module-level default data: display-translated at the render site instead
SKIP_LINE_RANGES = [(40, 160), (3385, 3390)]
SKIP_KEYS = {
    '،',
    'ملغي', 'تم التسليم', 'جديد', 'قيد التجهيز', 'تم الشحن', 'بانتظار التأكيد', 'تم التأكيد',
    'القاهرة', 'الجيزة', 'الإسكندرية', 'المنوفية', 'الدقهلية', 'الشرقية', 'محافظات الصعيد',
    'ترنجات', 'تيشرتات أندية ومنتخبات', 'تراكات', 'أحذية رياضية', 'أدوات رياضية',
    'كرة القدم', 'الجيم واللياقة', 'الجري', 'كرة السلة', 'ملابس رياضية', 'إكسسوارات',
}

# mask comments
masked = list(src)
i, n = 0, len(src)
while i < n:
    if src.startswith('//', i):
        j = src.find('\n', i); j = n if j < 0 else j
        for k in range(i, j):
            if masked[k] != '\n': masked[k] = ' '
        i = j
    elif src.startswith('/*', i):
        j = src.find('*/', i + 2); j = n if j < 0 else j + 2
        for k in range(i, j):
            if masked[k] != '\n': masked[k] = ' '
        i = j
    else:
        i += 1
masked = ''.join(masked)

line_starts = [0]
for idx, ch in enumerate(src):
    if ch == '\n':
        line_starts.append(idx + 1)

def line_of(pos):
    lo, hi = 0, len(line_starts) - 1
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if line_starts[mid] <= pos: lo = mid
        else: hi = mid - 1
    return lo + 1

def skipped_line(pos):
    ln = line_of(pos)
    return any(a <= ln <= b for a, b in SKIP_LINE_RANGES)

edits = []
skipped = []

for m in re.finditer(r"'([^'\n\\]*(?:\\.[^'\n\\]*)*)'|\"([^\"\n\\]*(?:\\.[^\"\n\\]*)*)\"", masked):
    body = m.group(1) if m.group(1) is not None else m.group(2)
    if not AR.search(body): continue
    key = body.strip()
    if key in SKIP_KEYS or skipped_line(m.start()):
        skipped.append((line_of(m.start()), key)); continue
    before = masked[max(0, m.start() - 80):m.start()]
    is_attr = re.search(r'[A-Za-z][A-Za-z0-9_-]*=\s*$', before) is not None
    call = f't({json.dumps(key, ensure_ascii=False)})'
    edits.append((m.start(), m.end(), '{' + call + '}' if is_attr else call, line_of(m.start()), key))

for m in re.finditer(r'>([^<>]*)<', masked):
    body = m.group(1)
    if not AR.search(body): continue
    stripped = body.strip()
    if not stripped or any(c in BAD for c in stripped): 
        if '{' in stripped: skipped.append((line_of(m.start()), 'MIXED: ' + stripped[:80]))
        continue
    if stripped.count('\n') > 3: continue
    if skipped_line(m.start()) or stripped in SKIP_KEYS:
        skipped.append((line_of(m.start()), stripped)); continue
    call = '{t(' + json.dumps(stripped, ensure_ascii=False) + ')}'
    edits.append((m.start() + 1, m.end() - 1, call, line_of(m.start()), stripped))

# templates: report only
for m in re.finditer(r'`([^`\\]*(?:\\.[^`\\]*)*)`', masked):
    if AR.search(m.group(1)) and '${' in m.group(1):
        skipped.append((line_of(m.start()), 'TMPL: ' + re.sub(r'\s+', ' ', m.group(1))[:90]))

edits.sort()
out = []
pos = 0
for s, e, rep, ln, key in edits:
    if s < pos:
        continue
    out.append(src[pos:s]); out.append(rep); pos = e
out.append(src[pos:])
new = ''.join(out)

print(f'edits={len(edits)} skipped={len(skipped)}')
for ln, k in skipped:
    print(f'  SKIP {ln}: {k}')
if APPLY:
    open(PATH, 'w', encoding='utf-8').write(new)
    print('APPLIED')
