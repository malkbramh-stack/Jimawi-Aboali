# Cloudflare Workers — تشغيل النسخة المجانية

من Workers & Pages اختر إنشاء Worker من GitHub، وليس Pages. اختر المستودع `Jimawi-Aboali` وفرع `main` واسم `jimawi-aboali`، واترك المجلد الجذر على الإعداد الافتراضي. أمر البناء `npm ci` وأمر النشر `npm run cf:deploy`. استخدم Node 22. لا تفعّل خطة مدفوعة أو R2. راجع تكاليف الحساب قبل التأكيد.

يطلب Wrangler توفير D1 باسم `jimawi-accounts` في أول نشر. إن تعذر ذلك أنشئ قاعدة D1 من لوحة الحساب وأضف `database_id` في كتلة `[[d1_databases]]` داخل `wrangler.toml` قبل النشر. حافظ على نفس الربط عند التحديث. لا ترسل مفاتيح الوصول. يهيئ التطبيق الجداول عند أول طلب. يستخدم Club تخزين Durable Objects من نوع SQLite للمحادثات وبيانات المجتمع وإشارات اللايف. لا تُنسخ الحسابات القديمة تلقائيًا. لا تستخدم هذه النسخة التجريبية لمعلومات حساسة؛ هي مناسبة لمجتمع صغير وليست مصممة للأحمال الكبيرة.

بعد النشر افتح رابط workers.dev ثم `/healthz`. اختبر حسابين جديدين والإضافة والمراسلة والبث عبر جهازين. البث WebRTC بين الأجهزة، وقد تتطلب بعض الشبكات خادم TURN. النسخة المجانية تدعم الفيديوهات المدمجة ونشر الروابط والموسيقى الخاصة فقط دون رفع ملفات المستخدمين أو المدرب السحابي. حدود الخطة المجانية تنطبق وقد تتوقف الطلبات عند بلوغها.

للاختبار المحلي: `npm ci` ثم `npm run cf:dev`. لفحص الحزمة دون نشر: `npm run cf:deploy -- --dry-run`. نسخة Node مستقلة عبر `npm start`.

# تشغيل نسخة تجريبية مجانية على Render

[إنشاء خدمة من المستودع](https://render.com/deploy?repo=https://github.com/malkbramh-stack/Jimawi-Aboali)

استخدم Blueprint من فرع main. تأكد أن الخطة Free ولا يوجد قرص مدفوع قبل التأكيد. إذا ظهرت تكلفة لا تتابع. تغيير الملف لا يلغي اشتراكات قائمة. افتح رابط HTTPS الذي تمنحه المنصة واختبر `/healthz` ثم التسجيل والبث من جهازين.

لا يوجد تخزين دائم على هذه الخطة. استخدم بيانات تجريبية فقط. قد يتوقف الخادم بعد الخمول، وقد تُحذف الحسابات والرسائل والفيديوهات عند إعادة التشغيل أو النشر. البث بين الأجهزة قد لا يعمل على شبكات تتطلب TURN.

## DeepSeek (اختياري، قد تُحسب تكلفة لكل طلب)
ضع DEEPSEEK_API_KEY في إعدادات بيئة الخادم فقط، ولا تضع قيمته في المستودع أو المحادثة. يمكن تغيير النموذج عبر DEEPSEEK_MODEL. بعد إعادة التشغيل اختر DeepSeek أعلى المحادثة. الوضع الافتراضي محلي. التفعيل يتيح لكل حساب استخدام رصيد الخادم؛ حدّد ميزانية لدى المزوّد قبل فتح الخدمة.

للمساعدة في تطوير فرع GitHub محليًا، اضبط المتغير في بيئة التطوير أيضًا. راجع `git diff --cached` أولًا واستبعد أي بيانات خاصة. يشغّل `npm run assist -- "اقترح تحسينات على الواجهة"` مراجعة ترسل التغييرات المرحّلة في index.html وsw.js وexercise-media.js فقط مع طلبك إلى DeepSeek، وتطبع اقتراحات كود دون تنفيذ أو نشر تلقائي.

### Recovery and backups
Set Worker secrets `RESEND_API_KEY` and `MAIL_FROM` (verified sender) outside Git to enable recovery. Users must first confirm their email in their signed-in account using their current password. Single-use codes expire after ten minutes. No existing email is inferred. Reset revokes sessions, push subscriptions and passkeys.

D1 Time Travel is the managed recovery mechanism for the accounts database. Check retention and available timestamps in Cloudflare before relying on it. It does not include Durable Object messages or browser-local data. Optional independent daily D1 exports use the backup workflow with GitHub secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID` and repository variable `BACKUP_RECIPIENT` (age public recipient, not private key). Keep the age private key offline. Test decryption and import into a separate empty database before any production restore. Never commit SQL dumps.
