# CHANGELOG — ICTD Procedures Platform

## v1.7 — 2026-11-30
- إعادة تنسيق صفحة الإجراء: تضمين الشعارات داخل الصفحة وترويسة منظمة وعناوين أقسام مرقّمة بدل الشريط الممتد

## v1.6 — 2026-11-30
- تسجيل الدخول عبر تطبيق Apps Script المقيّد بنطاق sr.edu.sa بدلًا من GOOGLE_CLIENT_ID، مع بناء Index.html تلقائيًا من index.html

## v1.5 — 2026-11-30
- إصلاح نشر وسم الإصدار قبل إنشاء GitHub Release

## v1.4 — 2026-11-30
- إضافة الشعارات الرسمية (SRU · ICTD · ITOC) في assets/logos وإظهار شعار ITOC داخل إطار أبيض في التذييل ربط شعارات ملفات PDF في Drive بصفحة GitHub (ASSETS_BASE) إضافة سير عمل الإصدار والنشر التلقائي وملفات VERSION وscripts و.gitignore الوضع التجريبي يعمل محليًا عند عدم ضبط GOOGLE_CLIENT_ID

## v1.3 — 2026-11-30
- أتمتة التحديث: GitHub Actions يرفع الإصدار تلقائيًا مع كل push (قاعدة 1.9 → 2.0) ويحدّث VERSION وشارة الصفحة وCode.gs وCHANGELOG من رسائل الـ commits.
- نشر تلقائي إلى Apps Script على نفس الـ Deployment (رابط /exec ثابت) عبر clasp وأسرار المستودع.
- إنشاء GitHub Release تلقائيًا مع حزمة ICTD-Procedures-vX.Y.zip.
- إضافة ملفات VERSION وscripts/bump-version.js و.gitignore.

## v1.2 — 2026-11-30
- تثبيت رابط Apps Script Web App في `CONFIG.API_URL` داخل index.html (تعمل الصفحة متصلة بالـ Sheet وDrive مباشرة).

## v1.1 — 2026-11-30
- إنشاء Google Sheet «سجل الإجراءات - ICTD» (6 أوراق) محمَّلًا بالكتالوج: 116 إجراء و434 خطوة و25 سياسة.
- إنشاء مجلد Drive «ICTD Procedures» و26 مجلدًا فرعيًا (مجلد لكل سياسة + ICTD-GEN) وربطها في عمود FolderUrl.
- Code.gs: إضافة SHEET_ID وROOT_ID في CONFIG — لا حاجة لإنشاء ملفات جديدة عند تشغيل setup().

## v1.0 — 2026-11-30
- الإصدار الأول.
- كتالوج أولي من 116 إجراءً مقترحًا مشتقًا من 25 سياسة (ICTD-01P … ICTD-025P) + إجراء عام لطلب الاستثناء.
- نظام ترميز موحد `<رمز السياسة>-PR<nn>` و`ICTD-GEN-PR<nn>`.
- قالب موحد للإجراء (10 أقسام) مع معاينة حية وطباعة/PDF.
- محرر: لوحة التعديل يمين الشاشة والوثيقة يسارها، خطوات قابلة للإضافة والترتيب، موافقات وسجلات ديناميكية.
- واجهة خلفية Apps Script: أوراق Procedures / Steps / Policies / History / AccessLog / Users، ومجلد Drive لكل سياسة مع PDF لكل إصدار.
- تسجيل دخول بحسابات @sr.edu.sa فقط عبر شاشة ITOC، وتسجيل الدخول في AccessLog.
- أدوار admin / editor / viewer، وزيادة الإصدار تلقائيًا (1.9 → 2.0).
- تصدير CSV/JSON واستيراد JSON، وعرض التغطية حسب السياسة.
