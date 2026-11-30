# منصة الإجراءات التشغيلية · ICTD Procedures Platform

🔗 **الصفحة:** https://ictsru.github.io/PROC/

قائمة الإجراءات المشتقة من سياسات الإدارة التنفيذية للاتصالات وتقنية المعلومات (25 سياسة: ICTD-01P … ICTD-025P) في **قالب موحّد**، مع إمكانية تعديل كل إجراء وحفظه.

| الطبقة | التقنية |
|---|---|
| الواجهة (Front-end) | `index.html` — صفحة واحدة RTL على GitHub Pages |
| البيانات (Back-end) | Google Sheet «سجل الإجراءات - ICTD» عبر Apps Script Web App |
| الملفات (Back-end) | مجلد Google Drive «ICTD Procedures» — مجلد فرعي لكل سياسة، وملف PDF لكل إصدار من كل إجراء |

## محتويات الحزمة
```
index.html                 الواجهة (الكتالوج الأولي مضمَّن)
assets/logos/              logo-sru.png · logo-ictd.png · logo-itoc.png (الشعارات الرسمية)
apps-script/Code.gs        الواجهة الخلفية
apps-script/appsscript.json
data/procedures.json       الكتالوج الأولي (116 إجراء)
data/procedures.csv        القائمة بصيغة CSV (تفتح في Excel / Google Sheets)
.github/workflows/deploy.yml   رفع الإصدار + نشر Apps Script + Release تلقائيًا
scripts/bump-version.js    سكربت رفع الإصدار
VERSION                    رقم الإصدار الحالي
CHANGELOG.md
```

## نظام الترميز
`<رمز السياسة>-PR<تسلسل>` — مثال: `ICTD-03P-PR04` = الإجراء الرابع المشتق من سياسة أجهزة الحاسب الآلي.
الإجراءات العامة التي تنطبق على جميع السياسات (طلب الاستثناء — البند 7): `ICTD-GEN-PR01`.

## القالب الموحد (حقول كل إجراء)
الرمز · العنوان (عربي/إنجليزي) · السياسة المرجعية والبند · الحالة · الإصدار · الغرض · النطاق · المالك · قناة الطلب · الموافقات بالترتيب · الخطوات (المسؤول + الإجراء) · المدة المستهدفة · التصعيد · التحقق والإغلاق · السجلات والنماذج · مؤشر الأداء · الإعداد/المراجعة/الاعتماد · تاريخ السريان والمراجعة.

## خطوات التشغيل (مرة واحدة)
1. **Apps Script**: أنشئ مشروعًا جديدًا (script.google.com) والصق `Code.gs` و`appsscript.json`.
   - عدّل `CONFIG.ADMINS` و`CONFIG.GOOGLE_CLIENT_ID` و`CONFIG.ASSETS_BASE` (رابط مجلد الشعارات على GitHub Pages لإظهارها في ملفات PDF).
   - الـ Sheet ومجلد Drive مُنشآن ومربوطان مسبقًا في `CONFIG.SHEET_ID` و`CONFIG.ROOT_ID`. شغّل `setup()` مرة واحدة فقط لمنح الصلاحيات وتثبيت المعرّفات.
     - Sheet: https://docs.google.com/spreadsheets/d/1W-MpIPo0-yIjiPG3cItoRuK-KUxAN2toXmiT6ElXqfQ/edit
     - Drive: https://drive.google.com/drive/folders/1issOhYeySZwJl-ziVkzRYssdVb746a_Q
   - Deploy ← New deployment ← Web app: *Execute as: Me* · *Who has access: Anyone* ← انسخ رابط `/exec`.
     > الوصول «Anyone» مطلوب لأن الصفحة على GitHub؛ الحماية تتم بالتحقق من رمز Google لكل طلب، ورفض أي حساب خارج `@sr.edu.sa`.
2. **Google Cloud**: أنشئ OAuth Client ID من نوع *Web application* وأضف نطاق GitHub Pages في *Authorized JavaScript origins*.
3. **index.html**: رابط `API_URL` مثبّت مسبقًا (v1.2). ضع `GOOGLE_CLIENT_ID` في كائن `CONFIG`، (الشعارات الثلاثة مضافة في `assets/logos/`).
4. الكتالوج مرفوع مسبقًا إلى الـ Sheet (لا حاجة لخطوة «رفع الكتالوج الأولي»).
5. (اختياري) شغّل `generateAllPdfs()` لإنشاء ملفات PDF لكل الإجراءات دفعة واحدة في Drive.

## طريقة تسجيل الدخول (بدون OAuth Client ID)
- صفحة GitHub تعرض شاشة ITOC ثم تنقل المستخدم إلى تطبيق Apps Script (زر «تسجيل الدخول بحساب الجامعة»).
- التطبيق منشور بصلاحية **Anyone within Sulaiman Al Rajhi University** (`"access": "DOMAIN"`)، فيتولى Google تسجيل الدخول ولا يقبل إلا حسابات `@sr.edu.sa`.
- تُبنى `apps-script/Index.html` تلقائيًا من `index.html` أثناء النشر (`scripts/make-gas-index.js`) — مصدر واحد للواجهة.
- يظل خيار `GOOGLE_CLIENT_ID` متاحًا مستقبلًا للعمل المباشر من صفحة GitHub.

## الأدوار
| الدور | الصلاحيات |
|---|---|
| admin | كل شيء + الحذف + التهيئة والاستيراد/التصدير + سجل التعديلات |
| editor | إنشاء الإجراءات وتعديلها |
| viewer | عرض وطباعة فقط (الافتراضي لأي حساب @sr.edu.sa) |

تُدار الأدوار من ورقة **Users**، ويُسجَّل كل دخول (البريد، التاريخ، الوقت) في ورقة **AccessLog** (متوافقة مع ITOC Access Monitor).

## الإصدارات
- إصدار كل إجراء يزيد تلقائيًا عند كل حفظ يتضمن تغييرًا: `1.0 → 1.1 … 1.9 → 2.0`.
- يحفظ كل إصدار PDF باسم `<الرمز>_v<الإصدار>.pdf` في مجلد السياسة على Drive، ويُسجَّل في ورقة **History**.

## الوضع التجريبي
إذا كان `API_URL` فارغًا تعمل الصفحة محليًا (التعديلات تُحفظ في المتصفح فقط) لتجربة الواجهة قبل الربط.

## ملاحظة على المصدر
استُخرجت الإجراءات من ملف «ICTD-Policies-All-2026-11-30.pdf» (159 صفحة مصوّرة) بقراءة آلية (OCR) للبند 6 «الإجراءات» وبنود الأحكام ذات الطابع الإجرائي، ثم صيغت في القالب الموحد. حالة جميع الإجراءات «مقترح» وتحتاج مراجعة مالكيها قبل الاعتماد.

## التحديث التلقائي (GitHub Actions)
مع كل `push` إلى `main`:
1. يُرفع الإصدار تلقائيًا (`1.3 → 1.4 … 1.9 → 2.0`) في `VERSION` وشارة `index.html` و`Code.gs`.
2. تُضاف رسائل الـ commits كبند جديد في `CHANGELOG.md`، ويُنشأ وسم `vX.Y`.
3. يُنشر `apps-script/` إلى Apps Script على **نفس الـ Deployment** (رابط `/exec` لا يتغير).
4. يُنشأ GitHub Release مرفقًا به `ICTD-Procedures-vX.Y.zip`.

الأسرار المطلوبة: `CLASPRC_JSON` · `SCRIPT_ID` · `DEPLOYMENT_ID`.
لا تعدّل رقم الإصدار يدويًا؛ اكتب رسالة commit واضحة لأنها تصبح سطر السجل. لتخطي الإصدار أضف `[skip ci]` للرسالة.
