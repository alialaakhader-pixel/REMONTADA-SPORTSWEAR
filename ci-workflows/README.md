# ملفات بناء محتاجة صلاحية workflows

الملفات هنا **مش شغالة** وهي مكانها المؤقت. عشان تشتغل لازم تتنقل إلى `.github/workflows/`،
والخطوة دي محتاجة توكن عنده صلاحية `workflow` (التوكن الحالي بيترفض من جيت هاب).

- `build-notifier-windows.yml` → يبني مثبّت ويندوز لبرنامج الإشعارات (`pos-notifier/`)
  وينشره على إصدار باسم `pos-notifier-v1.0.<رقم التشغيل>`.
  بعد نقله: أي تعديل في `pos-notifier/**` هيبني نسخة جديدة تلقائيًا.

خطوات النقل (لمن عنده الصلاحية):
1. `git mv ci-workflows/build-notifier-windows.yml .github/workflows/build-notifier-windows.yml`
2. `git commit -m "ci: build windows notifier" && git push`

نسخة أندرويد من برنامج الإشعارات محتاجة ملف بناء خاص بيها كمان، وهي لسه مش جاهزة
(محتاجة مشروع Capacitor + خدمة دائمة في الخلفية).

- `build-notifier-android.yml` → يبني APK لبرنامج الإشعارات (`notifier-android/`) بنفس توقيع الكاشير،
  وينشره على إصدار `pos-notifier-android-v1.0.<رقم التشغيل>`.
