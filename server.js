/*
 * Jimawi-AboAli — خادم تطوير/معاينة لملفات الموقع الثابتة.
 * لا تستخدمه كخادم إنتاج مكشوف للإنترنت؛ GitHub Pages هو مضيف الموقع الحالي.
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
  ".woff2": "font/woff2",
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
  ".xml": "application/xml; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const CSP = [
  "default-src 'self'",
  // 'unsafe-inline' is still needed by the current single-file UI; remove it when
  // inline scripts, styles, and event handlers have been migrated.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cdn.pixabay.com",
  "media-src 'self' blob: https://cdn.pixabay.com",
  "font-src 'self' data:",
  "frame-src https://www.instagram.com https://www.tiktok.com",
  "connect-src 'self' wss: https:",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function securityHeaders(res) {
  res.setHeader("Content-Security-Policy", process.env.ARENA_PREVIEW ? CSP.replace("frame-ancestors 'none'", "") : CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!process.env.ARENA_PREVIEW) res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(self), camera=(self), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  // يُحترم فقط عند التحميل عبر HTTPS.
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
}

function resolvePublicPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl || "/", "http://localhost").pathname);
  } catch {
    return null;
  }

  if (pathname.includes("\\") || pathname.includes("\0")) return null;
  if (pathname === "/") pathname = "/index.html";

  // Never expose VCS metadata, dotfiles, or development TLS credentials.
  const segments = pathname.split("/").filter(Boolean);
  if (segments.some((segment) => segment.startsWith("."))) return null;
  if (["key.pem", "cert.pem"].includes(path.basename(pathname).toLowerCase())) return null;

  if(!/^(?:\/(?:index\.html|sw\.js|exercise-media\.js|manifest\.webmanifest|logo(?:-192)?\.png|robots\.txt|sitemap\.xml)|\/(?:videos|ex-img|dashboard)\/[\w.-]+\.(?:jpg|png|webp|mp4|css|js|woff2))$/.test(pathname))return null;
  const candidate = path.resolve(ROOT, `.${pathname}`);
  const relative = path.relative(ROOT, candidate);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return null;
  return candidate;
}

function sendFile(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  if (req.method === "HEAD") return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  });
  stream.pipe(res);
}

// Temporary invitation rooms. Only the latest 60 events are retained.
const rooms = new Map();
setInterval(()=>{
  for(const [key,r] of rooms) if(Date.now()-r.updated>86400000 && !(r.ends>Date.now())) rooms.delete(key);
},600000).unref();
async function team(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  const fail=code=>{res.statusCode=code;res.end('{}')};
  if(req.headers['content-type']!=='application/json')return fail(400);
  try {
    let body='';req.setEncoding('utf8');
    for await(const part of req){body+=part;if(body.length>2048)return fail(413);}
    const params=JSON.parse(body);
    if(!require('./policy.cjs').validInput('team',params))return fail(400);
    const {room,text,action,goal,code}=params;
    const name=require('./community').account(req);
    if(!name)return fail(401);
    if(typeof room!=='string'||! /^[a-f0-9-]{36}$/.test(room))return fail(400);
    const r=rooms.get(room)||{events:[],goal:'',scores:[]};
    if(r.ends<=Date.now()){r.goal='';r.scores=[];delete r.ends}
    if(action!=='read'){
      if(typeof name!=='string'||!name.trim()||name.length>24)return fail(400);
      if(!rooms.has(room)&&rooms.size>=500)return fail(503);
      let message=text;
      if(action==='challenge' && ['ضغط','سكوات','عقلة'].includes(goal)){
        r.ends=Date.now()+(code==='week'?7:1)*86400000;r.goal=goal;r.scores=[];message='🔥 تحدي جديد: أكبر عدد عدات '+goal;
      }else if(action==='score' && r.goal && goal===r.goal && Number.isInteger(text)&&text>0&&text<=999){
        r.scores=r.scores.filter(s=>s.name!==name).slice(0,49);
        r.scores.push({name,value:text});r.scores.sort((a,b)=>b.value-a.value);
        message=`سجّل ${text} عدة ${goal}`;
      }else if(action!=='chat'||typeof text!=='string'||!text.trim()||text.length>300)return fail(400);
      r.events.push({name,message});r.events=r.events.slice(-60);r.updated=Date.now();rooms.set(room,r);
    }
    res.end(JSON.stringify(r));
  }catch{fail(400)}
}
function handleRequest(req, res) {
  securityHeaders(res);
  if(req.url!=='/healthz'&&process.env.NODE_ENV==='production'&&!req.socket.encrypted&&
    !(process.env.RENDER==='true'&&req.headers['x-forwarded-proto']==='https')){
    return res.writeHead(403).end('HTTPS required');
  }
  if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.origin){
    const hosts=[req.headers.host];
    if(process.env.ARENA_PREVIEW)hosts.push(req.headers['x-forwarded-host']?.split(',')[0].trim());
    if(!hosts.some(h=>h&&(req.headers.origin==='https://'+h||
      (process.env.NODE_ENV!=='production'&&req.headers.origin==='http://'+h))))return res.writeHead(403).end();
  }
  if(/^\/api\/music(?:\/[a-f0-9-]{36})?$/.test(req.url))return require("./community").music(req,res);
  if(req.url==='/healthz' && req.method==='GET'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    return res.end('{"ok":true}');
  }
  if((req.url==="/api/upload" && req.method==="POST")||(req.method==="GET" && /^\/media\/[a-f0-9-]{36}\.mp4$/.test(req.url))) return require("./community")(req,res);
  if(req.url==="/api/community" && req.method==="POST") return require("./community")(req,res);
  if(req.url==="/api/coach" && req.method==="POST") return require("./deepseek")(req,res);
  if(req.url==="/api/team" && req.method==="POST") return team(req,res);
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Method Not Allowed");
  }

  const filePath = resolvePublicPath(req.url);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("404 — الصفحة غير موجودة");
  }

  // realpath check also prevents serving a symlink that points outside ROOT.
  fs.realpath(filePath, (realpathError, realPath) => {
    if (realpathError) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 — الصفحة غير موجودة");
    }
    const relative = path.relative(ROOT, realPath);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 — الصفحة غير موجودة");
    }
    fs.stat(realPath, (statError, stat) => {
      if (statError || !stat.isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("404 — الصفحة غير موجودة");
      }
      sendFile(req, res, realPath);
    });
  });
}

function ensureCert() {
  // Store local development certificates outside the static document root.
  const certDir = path.join(require("os").tmpdir(), "jimawi-aboali-dev-certs");
  fs.mkdirSync(certDir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(certDir, 0o700); } catch {}
  const keyPath = path.join(certDir, "key.pem");
  const certPath = path.join(certDir, "cert.pem");
  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  }
  console.log("🔐 لا توجد شهادة تطوير — جارٍ توليد شهادة موقّعة ذاتيًا...");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath,
    "-days", "365", "-subj", "/CN=localhost/O=Jimawi-AboAli",
  ], { stdio: "ignore" });
  try { fs.chmodSync(keyPath, 0o600); } catch {}
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
}

const server = USE_HTTPS
  ? https.createServer(ensureCert(), handleRequest)
  : http.createServer(handleRequest);

require("./community").attach(server);
server.listen(PORT, HOST, () => {
  console.log(`${USE_HTTPS ? "🔒 HTTPS" : "✅ HTTP"} يعمل على المنفذ ${PORT}`);
  if (!USE_HTTPS) console.log("   (المعاينة تُقدَّم عبر اتصال آمن HTTPS تلقائيًا)");
});
