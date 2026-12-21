# اختبارات حركة الاستبدال والمرتجع الجماعي

بتشتغل على قاعدة **مؤقتة محلية**، مش على قاعدة المتجر.

1. سطّب PostgreSQL محلي (١٦ أو أحدث). الطريقة المجانية اللي استُخدمت: حزمة npm فيها ملفات PostgreSQL جاهزة:
   `npm i @embedded-postgres/linux-x64` ثم `initdb` و `pg_ctl start` من `node_modules/@embedded-postgres/linux-x64/native/bin`.
2. اعمل قاعدة جديدة، وطبّق `supabase/schema-scratch.sql`، وبعده الهجرات بالترتيب:
   `20261122142000`, `20261206070000`, `20261207020000`, `20261222`.
3. شغّل `pos_atomic_exchange.sql` (٣٤ اختبار)، وبعده `pos_atomic_ledger.sql` (٩ اختبارات تقرير)،
   و`pos_old_client_compat.sql` (٥ اختبارات عميل قديم/مختلط) على قاعدة مزروعة بـ seed الموجود في أول ملف.
4. كل سطر نتيجة بيطلع `PASS` أو `FAIL` مع السبب.

## المخطط المطابق للإنتاج
`pull.py` و`gen.py` بيقروا **وصف المخطط فقط** من مشروع Supabase (أعمدة، قيود، فهارس، سياسات، صلاحيات، ونص الدوال)
عبر Management API بصلاحية قراءة، ويكتبوا `schema-prod.sql` بدون أي صفوف بيانات. بعدها:
`psql -f schema-prod.sql` ثم الهجرة، ثم ملفات الاختبار. أي تعارض بيظهر هنا قبل الإنتاج.

آخر تشغيل على المخطط المطابق: ٣٤/٣٤ قبول، ١٦/١٦ تقرير.
`desktop-pos/vtest.cjs` بيفتح الواجهة في Chrome ويتحقق من صورة الفاتورة والإيصال المطبوع والـ PDF.

## Client sync regression tests

`pos_client_ids.mjs` is a static guard: the queue event ids for exchanges and multi-line returns must be bare
UUIDs (`pos_apply_exchange` / `pos_apply_return_batch` take `p_event_id uuid`), and the pull must not abort when
`pos_exchanges` is missing. Run it with `node supabase/tests/pos_client_ids.mjs`.

`pos_client_sync.mjs` drives the real `syncPending` / `hydrateFromServer` code against a live PostgREST:

    SB_URL=http://127.0.0.1:8141 SB_KEY=<jwt> MODE=migrated node supabase/tests/pos_client_sync.mjs
    SB_URL=http://127.0.0.1:8140 SB_KEY=<jwt> MODE=plain    node supabase/tests/pos_client_sync.mjs

`MODE=migrated` needs a production-shaped database with `20261222_pos_atomic_exchange_return.sql` applied and
must show the exchange uploading. `MODE=plain` needs the same database without the migration and must show the
exchange staying queued while the sale behind it still uploads.
