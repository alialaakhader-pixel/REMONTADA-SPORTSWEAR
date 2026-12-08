import json, sys

PATH = 'src/App.tsx'
s = open(PATH, encoding='utf-8').read()

REPL = [
# promo bar + badges
("""<span className="mt-2 block text-xs text-sky-200">خصم {promo.discountType === 'percentage' ? `${promo.discountValue}%` : formatEGP(promo.discountValue)}</span>""",
 """<span className="mt-2 block text-xs text-sky-200">{t("خصم {0}", promo.discountType === 'percentage' ? `${promo.discountValue}%` : formatEGP(promo.discountValue))}</span>"""),
("""{t("باقي")} {totalStock} فقط!""", """{t("باقي {0} فقط!", totalStock)}"""),
("""متاح {totalStock} قطعة""", """{t("متاح {0} قطعة", totalStock)}"""),
("""                خصم {pricing.discountPercent}%""", """                {t("خصم {0}%", pricing.discountPercent)}"""),
("""                    خصم {pricing.discountPercent}%""", """                    {t("خصم {0}%", pricing.discountPercent)}"""),
("""{t("باقي")} {v.stockQty} فقط""", """{t("باقي {0} فقط", v.stockQty)}"""),
# order + size notices
("""notify(`تم تأكيد الطلب بنجاح — رقم الطلب ${newOrd.orderNumber}`);""",
 """notify(t("تم تأكيد الطلب بنجاح — رقم الطلب {0}", newOrd.orderNumber));"""),
("""alt={`واجهة ريمونتادا الرياضية - ${activeSlide.title}`}""",
 """alt={t("واجهة ريمونتادا الرياضية - {0}", activeSlide.title)}"""),
("""aria-label={`الشريحة ${index + 1}`}""", """aria-label={t("الشريحة {0}", index + 1)}"""),
("""notify(`تم اعتماد مقاس الملابس (${apparelRec.size})`);""",
 """notify(t("تم اعتماد مقاس الملابس ({0})", apparelRec.size));"""),
("""notify(`تم اعتماد مقاس الحذاء (EU ${footwearRec.euSize})`);""",
 """notify(t("تم اعتماد مقاس الحذاء (EU {0})", footwearRec.euSize));"""),
("""notify(`تم تفعيل كود الخصم (${found.code})`);""",
 """notify(t("تم تفعيل كود الخصم ({0})", found.code));"""),
("""placeholder={`اسم القطعة ${i + 1}`}""", """placeholder={t("اسم القطعة {0}", i + 1)}"""),
("""notify(`تم تسجيل تقييم "${item.productTitle}" (${chosenRating}/5) وتحديث قائمة الأفضل تقييماً`);""",
 """notify(t('تم تسجيل تقييم "{0}" ({1}/5) وتحديث قائمة الأفضل تقييماً', item.productTitle, chosenRating));"""),
# track order
("""{result.customerFirstName ? `أهلاً ${result.customerFirstName} — ` : ''}""",
 """{result.customerFirstName ? t("أهلاً {0} — ", result.customerFirstName) : ''}"""),
("""${result.city ? `، ${result.city}` : ''}""", """${result.city ? t("، {0}", result.city) : ''}"""),
("""` — مقاس ${it.s || it.size}`""", """t(" — مقاس {0}", it.s || it.size)"""),
# delivery agent
("""notify(`تم تأكيد التوصيل وتحصيل ${formatEGP(ord.total)} للطلب #${ord.orderNumber}`);""",
 """notify(t("تم تأكيد التوصيل وتحصيل {0} للطلب #{1}", formatEGP(ord.total), ord.orderNumber));"""),
("""const msg = `أهلاً ${ord.customerName || ''}، معاك متجر ريمونتادا بخصوص طلبك ${ord.orderNumber} — الحالة الحالية: ${ord.status}.`;""",
 """const msg = t("أهلاً {0}، معاك متجر ريمونتادا بخصوص طلبك {1} — الحالة الحالية: {2}.", ord.customerName || '', ord.orderNumber, t(ord.status));"""),
# analytics chart
("""title={`${d.label}: ${formatEGP(d.total)} (${d.count} طلب)`}""",
 """title={t("{0}: {1} ({2} طلب)", d.label, formatEGP(d.total), d.count)}"""),
# categories admin
("""notify(`تمت إضافة القسم "${clean}"`);""", """notify(t('تمت إضافة القسم "{0}"', clean));"""),
("""notify(`لا يمكن حذف "${cat.name}" لأن فيه ${used} منتج. انقل المنتجات لقسم آخر أولاً.`); return; }""",
 """notify(t('لا يمكن حذف "{0}" لأن فيه {1} منتج. انقل المنتجات لقسم آخر أولاً.', cat.name, used)); return; }"""),
("""if (!window.confirm(`حذف القسم "${cat.name}"؟`)) return;""",
 """if (!window.confirm(t('حذف القسم "{0}"؟', cat.name))) return;"""),
("""notify(`تم حذف القسم "${cat.name}"`);""", """notify(t('تم حذف القسم "{0}"', cat.name));"""),
("""aria-label={`حذف ${cat.name}`}""", """aria-label={t("حذف {0}", cat.name)}"""),
# products admin
("""notify(`تم ضغط وتحميل ${compressedList.length} صورة بنجاح`);""",
 """notify(t("تم ضغط وتحميل {0} صورة بنجاح", compressedList.length));"""),
("""notify(`تمت إضافة "${newProd.title}" للواجهة الرئيسية والمتجر`);""",
 """notify(t('تمت إضافة "{0}" للواجهة الرئيسية والمتجر', newProd.title));"""),
("""title: `${prod.title} (نسخة)`,""", """title: t("{0} (نسخة)", prod.title),"""),
("""notify(`تم نسخ "${prod.title}"`);""", """notify(t('تم نسخ "{0}"', prod.title));"""),
("""{t("إجمالي القطع في هذا المنتج:")} {variants.reduce((sum, item) => sum + Math.max(0, Number(item.stockQty || 0)), 0)} قطعة""",
 """{t("إجمالي القطع في هذا المنتج: {0} قطعة", variants.reduce((sum, item) => sum + Math.max(0, Number(item.stockQty || 0)), 0))}"""),
("""{pr.title}  {t("— خصم")}{' '}
                  {pr.discountType === 'percentage' ? `${pr.discountValue}%` : formatEGP(pr.discountValue)}""",
 """{pr.title} — {t("خصم {0}", pr.discountType === 'percentage' ? `${pr.discountValue}%` : formatEGP(pr.discountValue))}"""),
# orders admin
("""notify(next === 'ملغي' ? 'تم إلغاء الطلب وإعادة الكمية للمخزون إن كان محجوزًا' : `تم تحديث حالة الطلب إلى ${next}`);""",
 """notify(next === 'ملغي' ? t("تم إلغاء الطلب وإعادة الكمية للمخزون إن كان محجوزًا") : t("تم تحديث حالة الطلب إلى {0}", t(next)));"""),
# shipping admin
("""if (window.confirm(`حذف محافظة ${g.name}؟`))""", """if (window.confirm(t("حذف محافظة {0}؟", g.name)))"""),
# receipt whatsapp text
("""`طلب رقم ${order.orderNumber}\\n${order.customerName} - ${order.customerPhone}\\n` +""",
 """t("طلب رقم {0}", order.orderNumber) + `\\n${order.customerName} - ${order.customerPhone}\\n` +"""),
("""`الإجمالي: ${formatEGP(order.total)}`""", """t("الإجمالي: {0}", formatEGP(order.total))"""),
("""`قطعة ${i + 1}: ${name}${it.printNumbers?.[i] ? ' #' + it.printNumbers[i] : ''}`""",
 """t("قطعة {0}: {1}", i + 1, name + (it.printNumbers?.[i] ? ' #' + it.printNumbers[i] : ''))"""),
]

for old, new in REPL:
    n = s.count(old)
    if n != 1:
        print(f'!! count={n} for: {old[:90]}')
        continue
    s = s.replace(old, new)

open(PATH, 'w', encoding='utf-8').write(s)
print('done')

EXTRA = {
    "خصم {0}": "{0} off",
    "باقي {0} فقط!": "Only {0} left!",
    "باقي {0} فقط": "Only {0} left",
    "متاح {0} قطعة": "{0} in stock",
    "خصم {0}%": "{0}% off",
    "اسم القطعة {0}": "Item {0} name",
    "أهلاً {0} — ": "Hi {0} — ",
    "، {0}": ", {0}",
    " — مقاس {0}": " — size {0}",
    "حذف {0}": "Delete {0}",
    "{0} (نسخة)": "{0} (copy)",
    "حذف محافظة {0}؟": "Delete governorate {0}?",
    "طلب رقم {0}": "Order number {0}",
    "الإجمالي: {0}": "Total: {0}",
    "قطعة {0}: {1}": "Item {0}: {1}",
    "إجمالي القطع في هذا المنتج: {0} قطعة": "Total pieces in this product: {0}",
    "تم تفعيل كود الخصم ({0})": "Discount code {0} applied",
    'تم تسجيل تقييم "{0}" ({1}/5) وتحديث قائمة الأفضل تقييماً': 'Review for "{0}" ({1}/5) recorded and the top-rated list updated',
    "تم تأكيد التوصيل وتحصيل {0} للطلب #{1}": "Delivery confirmed and {0} collected for order #{1}",
    "أهلاً {0}، معاك متجر ريمونتادا بخصوص طلبك {1} — الحالة الحالية: {2}.": "Hi {0}, this is Remontada store about your order {1} — current status: {2}.",
    "تم ضغط وتحميل {0} صورة بنجاح": "Compressed and uploaded {0} image(s)",
    "— خصم": "— off",
}
ts = open('src/lib/translations.ts', encoding='utf-8').read()
have = set()
import re
for m in re.finditer(r'^\s*("(?:[^"\\]|\\.)*"):', ts, re.M):
    have.add(json.loads(m.group(1)))
add = [(k, v) for k, v in EXTRA.items() if k not in have]
body = '\n'.join(f'  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)},' for k, v in add)
ts = ts.replace('\n};\n', '\n' + body + '\n};\n')
open('src/lib/translations.ts', 'w', encoding='utf-8').write(ts)
print('added keys', len(add))
