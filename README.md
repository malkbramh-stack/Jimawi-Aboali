# Jimawi-AboAli | تمارين وتغذية

موقع عربي للتمارين والتغذية بشكل تطبيق ويب تقدمي (PWA)، بيشتغل أوفلاين بعد أول زيارة.

**الموقع الحي:** https://malkbramh-stack.github.io/Jimawi-Aboali/

## المحتوى

- جدول تمارين 9 أشهر (6 جداول) بإنجاز يومي وعدّاد تقدّم وملاحظات لكل شهر.
- 51 فيديو شرح — كل تمرين فيديو بيعرض جهازه (بار، دمبل، كيبل، ماكينة) + 23 فيديو أنيميشن احتياطي، كلها مولّدة محليًا بـ `generate_videos.py` بدون يوتيوب.
- 102 صورة تمارين حقيقية من [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (رخصة Unlicense) مع شرح خطوة بخطوة لكل تمرين.
- أنظمة غذائية (تنشيف/تضخيم/ثبات)، حاسبة سعرات بالاسم أو بالصورة، وسجل أكل يومي.
- مؤقت راحة، حاسبة الاحتياج اليومي (TDEE)، ونسخ احتياطي/استرجاع للبيانات.
- تسجيل دخول محلي (localStorage بدون خادم) يحفظ تقدمك باسمك على نفس الجهاز.
- مساعد محادثة: رد محلي فوري، وربط سحابي اختياري بأي مزوّد متوافق مع OpenAI.
- SEO: canonical و Open Graph و JSON-LD و robots.txt و sitemap، ومعاين مسجّل في Google Search Console.
- وضع داكن/فاتح، تثبيت كتطبيق، وService Worker للأوفلاين.

## التشغيل محليًا

```bash
npm start          # خادم HTTP على المنفذ 8080
HTTPS=1 npm start  # خادم HTTPS على 8443 (شهادة موقّعة ذاتيًا)
npm run cert       # توليد شهادة يدويًا
python3 generate_videos.py  # إعادة توليد فيديوهات التمارين
```

## النشر

النشر على GitHub Pages تلقائي من فرع `main` (Settings → Pages → Branch: `main` / root)، وكل دمج جديد بيبدأ بناء.

لو عدّلت وسم التحقق في `index.html`، خلّيه في `<head>` قبل ما تضغط Verify في Search Console، وابعت `sitemap.xml` من تبويب Sitemaps.

## بنية الملفات

| المسار | الوصف |
|---|---|
| `index.html` | التطبيق بالكامل (RTL عربي) |
| `sw.js` | Service Worker (كاش أوفلاين) |
| `manifest.webmanifest` | تعريف PWA |
| `exercise-media.js` | خريطة التمارين → صور + فيديو |
| `videos/` | فيديوهات الأنيميشن + `videos/exercises/` (51 فيديو) |
| `ex-img/` | صور التمارين |
| `generate_videos.py` | مولّد الفيديوهات حسب جهاز كل تمرين |
| `server.js` | خادم محلي بـ CSP ورؤوس أمان |

ملاحظة: مفتاح API للمساعد السحابي بيتخزن في متصفح المستخدم فقط (localStorage) وما بيتبعتش لخادمنا.
