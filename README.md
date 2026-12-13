# Jimawi-AboAli | تمارين وتغذية

🌐 **الموقع الحي:** https://malkbramh-stack.github.io/Jimawi-Aboali/

موقع تطبيق ويب تقدمي (PWA) عربي للتمارين والتغذية، يعمل أوفلاين بالكامل.

## الميزات

- **🏋️ قسم التمارين**: جدول تمارين 9 أشهر (6 جداول) — إنجاز يومي، عدّاد تقدّم، ملاحظات لكل شهر.
- **🎬 64 فيديو شرح محلي (بدون يوتيوب)**: 51 فيديو لكل تمرين **يعرض جهازه الصحيح** (بار/دمبل/كيبل/ماكينة) + 23 فيديو أنيميشن احتياطي — كلها مولّدة بـ `generate_videos.py`.
- **📸 102 صورة تمارين حقيقية** من [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (رخصة Unlicense) + دليل شرح خطوة بخطوة لكل تمرين (عضلات، تنفس، أخطاء شائعة).
- **🥗 قسم التغذية**: أنظمة غذائية (تنشيف/تضخيم/ثبات) + حاسبة سعرات بالاسم أو بالصورة + سجل أكل يومي.
- **🧮 قسم الأدوات**: مؤقت راحة بين الجولات + حاسبة الاحتياج اليومي (TDEE) + نسخ احتياطي/استرجاع للبيانات.
- **👤 قسم الحساب**: تسجيل دخول/حساب جديد محلي (localStorage — بدون خادم) يحفظ تقدمك باسمك.
- **🤖 مساعد ذكي**: رد محلي فوري + ربط سحابي بأي مزوّد متوافق مع OpenAI.
- **🔍 SEO كامل**: canonical + Open Graph + Twitter Cards + JSON-LD + robots.txt + سجل التحقق من Google.
- **🔐 أمان**: CSP، HSTS، nosniff، Referrer-Policy (شهادات `key.pem`/`cert.pem` محلية فقط ولا تُرفع).
- وضع داكن/فاتح، تثبيت كتطبيق، وعمل أوفلاين كامل (Service Worker).

## التشغيل محليًا

```bash
npm start          # خادم HTTP على المنفذ 8080
HTTPS=1 npm start  # خادم HTTPS على 8443 (شهادة موقّعة ذاتيًا)
npm run cert       # توليد شهادة يدويًا
python3 generate_videos.py  # إعادة توليد فيديوهات التمارين (51 ملف)
```

## النشر (GitHub Pages)

الموقع منشور تلقائيًا من فرع `main`:
افتح **Settings → Pages** → Branch: `main` / root — البناء يبدأ مع كل دمج.

### تسجيل الموقع في Google Search Console

1. أضف الخاصية: `https://malkbramh-stack.github.io/Jimawi-Aboali/` (URL prefix)
2. طريقة التحقق: **HTML tag** — الوسم موجود بالفعل في `<head>` في `index.html`
3. اضغط Verify ثم أرسل `sitemap.xml` من تبويب Sitemaps

> الوسوم الحالية في `index.html`:
> `LAlZDusZDYPhlHnSyCrAHS4D9A23IktU5PhvS9ICGuw` و `yeEKILsYLg9tqjupXFyqWSL-MqZ0v8rdkH2BaXjh2Sk`

## البنية

| المسار | الوصف |
|---|---|
| `index.html` | التطبيق بالكامل (RTL عربي) |
| `sw.js` | Service Worker (كاش أوفلاين v6) |
| `manifest.webmanifest` | تعريف PWA |
| `exercise-media.js` | خريطة 51 تمرين → صور + فيديو |
| `videos/` | 23 فيديو أنيميشن + `videos/exercises/` (51 فيديو) |
| `ex-img/` | 102 صورة تمارين |
| `generate_videos.py` | مولّد الفيديوهات حسب جهاز كل تمرين |
| `server.js` | خادم محلي بـ CSP ورؤوس أمان |

> ملاحظة: مفتاح API للمساعد السحابي يُحفظ في متصفح المستخدم فقط (localStorage).
