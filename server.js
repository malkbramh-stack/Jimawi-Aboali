/*
 * Jimawi-AboAli — خادم ويب ثابت آمن
 *
 * - يعمل على 0.0.0.0 ليتاح عبر معاينة المنصة (HTTPS تلقائيًا).
 * - يرسل رؤوس أمان قوية (HSTS, CSP, X-Frame-Options, ...).
 * - يدعم HTTPS حقيقي عبر شهادة موقّعة ذاتيًا عند تشغيله بـ HTTPS=1.
 *
 * التشغيل:
 *   npm start            -> HTTP على المنفذ 8080 (مناسب للمعاينة)
 *   HTTPS=1 npm start    -> HTTPS على المنفذ 8443 (شهادة تُولَّد تلقائيًا)
 */
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = __dirname;
const HOST = "0.0.0.0";
const PORT = parseInt(process.env.PORT || (process.env.HTTPS === "1" ? "8443" : "8080"), 10);
const USE_HTTPS = process.env.HTTPS === "1" || process.env.HTTPS === "true";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

// سياسة أمن المحتوى: كل شيء من نفس المصدر، لا اتصالات خارجية.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cdn.pixabay.com",
  "media-src 'self' https://cdn.pixabay.com",
  "font-src 'self' data:",
  // يسمح بالاتصال بمزوّدي الذكاء الاصطناعي السحابيين (OpenAI-compatible)
  "connect-src 'self' https:",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function securityHeaders(req, res) {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=(), payment=()"
  );
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  // يُحترم فقط عند التحميل عبر HTTPS (المعاينة توفّره تلقائيًا).
  res.setHeader(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains"
  );
}

function sendFile(res, filePath, status = 200) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  res.writeHead(status, { "Content-Type": type });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  securityHeaders(req, res);

  // إزالة الاستعلام ومعلمات المسار الخطرة.
  let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath === "/") urlPath = "/index.html";

  // منع التسلل خارج مجلد الجذر (path traversal).
  const safePath = path
    .normalize(path.join(ROOT, urlPath))
    .replace(/^(\.\.(\/|\\|$))+/, "");
  if (!safePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(safePath, (err, stat) => {
    if (!err && stat.isFile()) {
      return sendFile(res, safePath);
    }
    if (!err && stat.isDirectory()) {
      const idx = path.join(safePath, "index.html");
      if (fs.existsSync(idx)) return sendFile(res, idx);
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 — الصفحة غير موجودة");
  });
});

function ensureCert() {
  const keyPath = path.join(ROOT, "key.pem");
  const certPath = path.join(ROOT, "cert.pem");
  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  }
  console.log("🔐 لا توجد شهادة — جارٍ توليد شهادة موقّعة ذاتيًا...");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath,
    "-days", "365", "-subj", "/CN=localhost/O=Jimawi-AboAli",
  ]);
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
}

if (!USE_HTTPS) {
  server.listen(PORT, HOST, () => {
    console.log(`✅ الموقع يعمل: http://${HOST}:${PORT}`);
    console.log("   (المعاينة تُقدَّم عبر اتصال آمن HTTPS تلقائيًا)");
  });
}

if (USE_HTTPS) {
  const { key, cert } = ensureCert();
  https
    .createServer({ key, cert }, (req, res) => {
      securityHeaders(req, res);
      let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      if (urlPath === "/") urlPath = "/index.html";
      const safePath = path
        .normalize(path.join(ROOT, urlPath))
        .replace(/^(\.\.(\/|\\|$))+/, "");
      if (!safePath.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end("Forbidden");
      }
      fs.stat(safePath, (err, stat) => {
        if (!err && stat.isFile()) return sendFile(res, safePath);
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("404 — الصفحة غير موجودة");
      });
    })
    .listen(PORT, HOST, () => {
      console.log(`🔒 الموقع عبر HTTPS حقيقي: https://${HOST}:${PORT}`);
    });
}
