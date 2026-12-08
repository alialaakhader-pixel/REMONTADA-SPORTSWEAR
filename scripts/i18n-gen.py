#!/usr/bin/env python3
"""Generate src/lib/translations.ts from scripts/i18n-en.json (index-keyed)."""
import json, re, subprocess, sys

# 1) ordered unique keys from the strict extractor
out = subprocess.run([sys.executable, 'scripts/i18n-extract.py', 'src/App.tsx', 'list'],
                     capture_output=True, text=True, check=True).stdout
keys = []
for line in out.splitlines():
    m = re.match(r'^(\d+)\. \[([a-z,]+)\] (.*)$', line)
    if m:
        keys.append((int(m.group(1)), m.group(3)))
by_index = dict(keys)

en = json.load(open('scripts/i18n-en.json', encoding='utf-8'))

# strings we never wrap (data values / separators) - translated only where displayed
SKIP = {'،'}
tmpl_indexes = [i for i, k in keys if i in en and False]

missing = []
for idx, key in keys:
    if key in SKIP:
        continue
    if str(idx) not in en:
        missing.append((idx, key))

# manual keys for template strings handled by hand
manual = {
    '{0}: {1} ({2} طلب)': '{0}: {1} ({2} orders)',
    '{0} طلب': '{0} orders',
    'الشريحة {0}': 'Slide {0}',
    'متبقي {0} يوم و {1} ساعة': '{0}d {1}h left',
    'متبقي {0} ساعة و {1} دقيقة': '{0}h {1}m left',
    'تمت إضافة "{0}" إلى السلة': 'Added "{0}" to cart',
    'رجّعنا {0} منتج للسلة — راجع السلة وأكمل طلبك': 'We put {0} item(s) back in your cart — review it and finish your order',
    'غير متوفر حالياً: {0}': 'Currently unavailable: {0}',
    'تم تأكيد الطلب بنجاح — رقم الطلب {0}': 'Order confirmed — order number {0}',
    'واجهة ريمونتادا الرياضية - {0}': 'Remontada Sportswear interface - {0}',
    'تم اعتماد مقاس الملابس ({0})': 'Apparel size set ({0})',
    'تم اعتماد مقاس الحذاء (EU {0})': 'Shoe size set (EU {0})',
    'تمت إضافة القسم "{0}"': 'Category "{0}" added',
    'تم حذف القسم "{0}"': 'Category "{0}" deleted',
    'حذف القسم "{0}"؟': 'Delete category "{0}"?',
    'لا يمكن حذف "{0}" لأن فيه {1} منتج. انقل المنتجات لقسم آخر أولاً.':
        'Can\'t delete "{0}" — it has {1} product(s). Move them to another category first.',
    'تم حذف "{0}"': '"{0}" deleted',
    'تم تحديث حالة الطلب إلى {0}': 'Order status updated to {0}',
    'تم نسخ "{0}"': '"{0}" copied',
    'تمت إضافة "{0}" للواجهة الرئيسية والمتجر': '"{0}" added to the home page and the store',
    'باقي {0} فقط!': 'Only {0} left!',
    'متاح {0} قطعة': '{0} in stock',
    'باقي {0} فقط': 'Only {0} left',
    '{0} تقييم': '{0} reviews',
    '{0} قطعة': '{0} items',
}

lines = []
for idx, key in keys:
    if key in SKIP:
        continue
    if str(idx) in en:
        lines.append((key, en[str(idx)]))
for k, v in manual.items():
    lines.append((k, v))

# de-dup, keep first
seen = set()
pairs = []
for k, v in lines:
    if k in seen:
        continue
    seen.add(k)
    pairs.append((k, v))

def js(s):
    return json.dumps(s, ensure_ascii=False)

body = '\n'.join(f'  {js(k)}: {js(v)},' for k, v in pairs)
ts = f"""// Arabic → English UI dictionary for the storefront.
// Keys are the Arabic strings exactly as they appear in the UI; values are the English text.
// Generated from scripts/i18n-en.json — edit that file and re-run scripts/i18n-gen.py.

export const EN: Record<string, string> = {{
{body}
}};
"""
open('src/lib/translations.ts', 'w', encoding='utf-8').write(ts)
print(f'wrote src/lib/translations.ts with {len(pairs)} entries')
if missing:
    print(f'MISSING {len(missing)}:')
    for idx, key in missing:
        print(f'  {idx}. {key}')
