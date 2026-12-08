#!/usr/bin/env python3
"""Strict extraction of Arabic UI strings for the Remontada i18n codemod."""
import json, re, sys

PATH = sys.argv[1] if len(sys.argv) > 1 else 'src/App.tsx'
src = open(PATH, encoding='utf-8').read()
AR = re.compile(r'[\u0600-\u06FF]')
BAD = set(";(){}='\"<>")

# ---- mask comments (keep offsets/newlines) ----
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

items = []
# string literals
for m in re.finditer(r"'([^'\n\\]*(?:\\.[^'\n\\]*)*)'|\"([^\"\n\\]*(?:\\.[^\"\n\\]*)*)\"", masked):
    body = m.group(1) if m.group(1) is not None else m.group(2)
    if not AR.search(body): continue
    before = masked[max(0, m.start() - 80):m.start()]
    is_attr = re.search(r'[A-Za-z][A-Za-z0-9_-]*=\s*$', before) is not None
    items.append((m.start(), m.end(), 'attr' if is_attr else 'str', body))

# jsx text nodes (strict: no code punctuation)
for m in re.finditer(r'>([^<>]*)<', masked):
    body = m.group(1)
    if not AR.search(body): continue
    stripped = body.strip()
    if any(c in BAD for c in stripped): continue
    if stripped.count('\n') > 3: continue
    items.append((m.start() + 1, m.end() - 1, 'jsxtext', body))

# template literals with ${} -> manual list
for m in re.finditer(r'`([^`\\]*(?:\\.[^`\\]*)*)`', masked):
    body = m.group(1)
    if AR.search(body) and '${' in body:
        items.append((m.start(), m.end(), 'tmpl', body))

uniq = {}
for s, e, kind, body in items:
    ctx = re.sub(r'\s+', ' ', src[max(0, s - 90):min(len(src), e + 50)])
    key = body.strip()
    d = uniq.setdefault(key, {'kinds': set(), 'count': 0, 'ctx': [], 'raw': body})
    d['kinds'].add(kind); d['count'] += 1
    if len(d['ctx']) < 2: d['ctx'].append(ctx)

mode = sys.argv[2] if len(sys.argv) > 2 else 'list'
if mode == 'ctx':
    for k, v in uniq.items():
        print(f"### {k}\n    kinds={sorted(v['kinds'])} n={v['count']}")
        for c in v['ctx']: print('    >', c)
else:
    for idx, (k, v) in enumerate(sorted(uniq.items()), 1):
        print(f"{idx}. [{','.join(sorted(v['kinds']))}] {k}")
    print(f"\nTOTAL {len(uniq)}")
