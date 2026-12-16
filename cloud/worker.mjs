import {recover,recoverySchema} from './recovery.mjs';
import {passkey,keySchema} from './keys.mjs';
import {gymSchema,gym} from './gym.mjs';
import {configure,dispatch,sendNotices} from './push.mjs';
import {redis} from './cache.mjs';
import policy from '../policy.cjs';
import {monthConfig,dietPlans} from './catalog.generated.mjs';
import identity from '../identity.cjs';
import {DurableObject} from 'cloudflare:workers';
import change from '../social.cjs';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff',...headers}});
const fail=(message,status=400)=>json({message},status);
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async text=>hex(await crypto.subtle.digest('SHA-256',enc.encode(text)));
const cookie=(token='')=>({'Set-Cookie':`jimawi=${token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${token?604800:0}`});
const initialized=new WeakSet();
async function init(db){
  if(initialized.has(db))return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY,name TEXT UNIQUE,display TEXT,salt TEXT,digest TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS handles(id TEXT PRIMARY KEY,canonical TEXT NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS handle_lookup ON handles(canonical)'),
    db.prepare('CREATE TABLE IF NOT EXISTS member_cards(id TEXT PRIMARY KEY,ref TEXT UNIQUE NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS push_config(slot INTEGER PRIMARY KEY,publicKey TEXT,privateKey TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS push_devices(endpoint TEXT PRIMARY KEY,id TEXT,p256dh TEXT,auth TEXT,sent INTEGER DEFAULT 0,retryAt INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS device_owner ON push_devices(id)'),
    db.prepare('CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY,id TEXT,expires INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,sinceMs INTEGER,untilMs INTEGER,blocked INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS plan_end ON plans(untilMs)'),
    db.prepare('CREATE TABLE IF NOT EXISTS passes(digest TEXT PRIMARY KEY,usedBy TEXT,started INTEGER,ends INTEGER)'),
    db.prepare(`CREATE TRIGGER IF NOT EXISTS apply_pass AFTER UPDATE OF usedBy ON passes BEGIN
      INSERT INTO plans(id,sinceMs,untilMs) VALUES(NEW.usedBy,NEW.started,NEW.ends)
      ON CONFLICT(id) DO UPDATE SET sinceMs=excluded.sinceMs,untilMs=excluded.untilMs; END`),
    db.prepare('CREATE TABLE IF NOT EXISTS assignments(id TEXT PRIMARY KEY,phase TEXT,diet TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS packages(digest TEXT PRIMARY KEY,phase TEXT,diet TEXT)'),
    db.prepare(`CREATE TRIGGER IF NOT EXISTS assign_pass AFTER UPDATE OF usedBy ON passes BEGIN
      INSERT INTO assignments(id,phase,diet) VALUES(NEW.usedBy,
        COALESCE((SELECT phase FROM packages WHERE digest=NEW.digest),'m1'),
        COALESCE((SELECT diet FROM packages WHERE digest=NEW.digest),'bulk'))
      ON CONFLICT(id) DO UPDATE SET phase=excluded.phase,diet=excluded.diet; END`),
    db.prepare('CREATE INDEX IF NOT EXISTS sessions_by_account ON sessions(id)'),
    ...[...keySchema,...recoverySchema,...gymSchema].map(sql=>db.prepare(sql)),
    db.prepare('CREATE INDEX IF NOT EXISTS expiry ON sessions(expires)')
  ]);
  // Backfill legacy accounts without renaming or merging any existing users.
  const missing=await db.prepare('SELECT id,name FROM accounts WHERE NOT EXISTS (SELECT 1 FROM handles WHERE handles.id=accounts.id)').all();
  for(let i=0;i<missing.results.length;i+=50){
    const batch=missing.results.slice(i,i+50).map(u=>[u.id,identity.key(u.name)]);
    await db.prepare(`INSERT OR IGNORE INTO handles SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)`).bind(JSON.stringify(batch)).run();
  }
  initialized.add(db);
}
const owner=identity.owner;
function monthAfter(ms){
  const d=new Date(ms),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+2,0));
  return d.setUTCMonth(d.getUTCMonth()+1,Math.min(d.getUTCDate(),last.getUTCDate()));
}
async function subscriptions(db,account,params,club,session){
  const {action,target,code,phase,diet}=params;
  if(!account)return fail('سجّل الدخول أولًا',401);
  const id=account.name.toLowerCase(),admin=id===owner,now=Date.now();
  if(['consent','report','payment','personal','freeze','resume','visit','announce','sessions','revoke','rank','board'].includes(action)){
    const data=await gym(db,id,admin,params,now,session);
    return data.message?fail(data.message):json(data);
  }
  if(['pushKey','push','unpush'].includes(action)){
    const result=await configure(db,id,params);return result?json(result):fail('تعذر تسجيل الجهاز');
  }
  if(action==='card'){
    const member=target||id;
    if(member!==id&&!admin)return fail('غير مسموح',403);
    await db.prepare('INSERT OR IGNORE INTO member_cards SELECT id,? FROM accounts WHERE id=?').bind(random().slice(0,32),member).run();
    const card=await db.prepare('SELECT ref FROM member_cards WHERE id=?').bind(member).first();
    return card?json(card):fail('الحساب غير موجود',404);
  }
  if(action==='lookup'){
    if(typeof code!=='string'||!/^\w{32}$/.test(code))return fail('بطاقة غير صالحة');
    const row=await db.prepare(`SELECT name,display,sinceMs,untilMs,blocked,phase,diet FROM member_cards
      JOIN accounts USING(id) LEFT JOIN plans USING(id) LEFT JOIN assignments USING(id)
      WHERE ref=? AND (id=? OR ?=1)`).bind(code,id,Number(admin)).first();
    if(!row)return fail('البطاقة متاحة لصاحب الحساب والمدير فقط',403);
    row.display=await club.cardName(row.name)||row.display;
    return json({...row,now,admin});
  }
  if(action==='status'){
    const active=admin||account.untilMs>now;
    const choice=account;
    const selected=choice?.phase||'m1',goal=choice?.diet||'bulk';
    const months=!active?[]:admin?monthConfig:monthConfig.filter(m=>m.key===selected);
    const personal=active&&!admin&&account.plan;
    if(personal)months[0]={...months[0],label:'جدولي الخاص',data:Object.fromEntries(JSON.parse(personal).map((items,i)=>['اليوم '+(i+1),[{group:'خطة المدرب',items}]]))};
    return json({notice:account.notice,frozen:!!account.remaining,admin,active,now,offlineUntil:Math.min(account.expires,admin?account.expires:account.untilMs||0),logoAccount:id,sinceMs:account.sinceMs,untilMs:account.untilMs,
      months,
      meals:!active?{}:admin?dietPlans:{[goal]:dietPlans[goal]}});
  }
  if(action==='redeem'){
    if(admin||typeof code!=='string'||!/^JIMAWI-[A-F0-9]{24}$/.test(code))return fail('كود غير صالح');
    if(account.remaining)return fail('الاشتراك مجمد');
    const r=await db.prepare(`UPDATE passes SET usedBy=?,started=?,ends=? WHERE digest=? AND usedBy IS NULL
      AND NOT EXISTS(SELECT 1 FROM plans WHERE id=? AND (blocked=1 OR untilMs>?))`)
      .bind(id,now,monthAfter(now),await hash(code),id,now).run();
    return r.meta.changes?json({active:true}):fail('الكود غير صالح أو مستخدم أو الاشتراك ما زال ساريًا');
  }
  if(!admin)return fail('للمدير فقط',403);
  if(['grant','assign','issue'].includes(action)&&(!monthConfig.some(m=>m.key===phase)||!['bulk','cut','maintain'].includes(diet)))return fail('اختر جدولًا ونظامًا غذائيًا');
  if(action==='issue'){
    const value='JIMAWI-'+random().slice(0,24).toUpperCase();
    const digest=await hash(value);
    await db.batch([db.prepare('INSERT INTO passes(digest) VALUES(?)').bind(digest),
      db.prepare('INSERT INTO packages VALUES(?,?,?)').bind(digest,phase,diet)]);
    return json({code:value});
  }
  if(action!=='list'){
    if(typeof target!=='string'||target===owner||!['assign','grant','stop','block','allow'].includes(action))return fail('طلب غير صالح');
    const user=await db.prepare('SELECT name,untilMs,remaining FROM accounts LEFT JOIN plans USING(id) LEFT JOIN freezes USING(id) WHERE id=?').bind(target).first();
    if(!user)return fail('الحساب غير موجود');
    if(user.remaining&&['grant','assign'].includes(action))return fail('استأنف الاشتراك أولًا');
    const assign=()=>db.prepare('INSERT OR REPLACE INTO assignments VALUES(?,?,?)').bind(target,phase,diet);
    if(action==='assign'){
      if(!(user.untilMs>now))return fail('الاشتراك غير نشط');
      await assign().run();
    }else if(action==='grant'){
      const end=monthAfter(Math.max(now,user.untilMs||0));
      await db.batch([db.prepare(`INSERT INTO plans(id,sinceMs,untilMs) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET sinceMs=CASE WHEN untilMs>? THEN sinceMs ELSE excluded.sinceMs END,untilMs=excluded.untilMs`).bind(target,now,end,now),assign()]);
    }else if(action==='stop')await db.prepare('UPDATE plans SET untilMs=0 WHERE id=?').bind(target).run();
    else{
      const block=action==='block';
      const ops=[db.prepare('INSERT INTO plans(id,blocked) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET blocked=excluded.blocked').bind(target,Number(block))];
      if(block)ops.push(db.prepare('DELETE FROM sessions WHERE id=?').bind(target));
      await db.batch(ops);
      if(block)await club.disconnect(user.name);
    }
  }
  const {results}=await db.prepare('SELECT id,name,sinceMs,untilMs,blocked,phase,diet,remaining,plan FROM accounts LEFT JOIN plans USING(id) LEFT JOIN assignments USING(id) LEFT JOIN freezes USING(id) LEFT JOIN personal USING(id) WHERE id<>? ORDER BY name').bind(owner).all();
  return json({users:results,now});
}
async function derive(password,salt){
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
}
async function login(db,params,token,club,ip,agent){
  const {action,name,password}=params;
  if(action==='logout'){
    await db.prepare('DELETE FROM sessions WHERE digest=?').bind(await hash(token)).run();
    return json({},200,cookie());
  }
  if(typeof name!=='string'||!/^[_\p{L}\p{N}]{2,24}$/u.test(name)||!policy.passwordOK(action,password))return fail('تحقق من الاسم وكلمة المرور');
  if(!await club.allow(await hash(ip)))return fail('حاول بعد دقيقة',429);
  const id=name.toLowerCase();
  if(action==='register'&&(!identity.validHandle(name)||identity.key(name)===owner))return fail('اسم محجوز');
  const old=await db.prepare('SELECT name,salt,digest FROM accounts WHERE id=?').bind(id).first();
  const salt=old?.salt||random();
  const digest=await derive(password,salt);
  if(action==='register'){
    const display=typeof params.display==='string'?params.display.trim():name;
    if(!identity.validDisplay(display)||identity.key(display)===owner)return fail('تحقق من اسم العرض');
    // D1 serializes the check and both inserts in one transaction.
    const [result]=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO accounts SELECT ?,?,?,?,? WHERE NOT EXISTS
        (SELECT 1 FROM handles WHERE canonical IN (?,?))`).bind(id,name,display,salt,digest,identity.key(name),identity.key(display)),
      db.prepare('INSERT OR IGNORE INTO handles SELECT id,? FROM accounts WHERE id=? AND salt=?').bind(identity.key(name),id,salt)
    ]);
    if(!result.meta.changes)return fail('اسم المستخدم مستخدم بالفعل');
  }else if(!old||!crypto.subtle.timingSafeEqual(enc.encode(old.digest),enc.encode(digest)))return fail('تحقق من بيانات الدخول',401);
  if(await db.prepare('SELECT 1 FROM plans WHERE id=? AND blocked=1').bind(id).first())return fail('الحساب موقوف',403);
  return createSession(db,old?.name||name,agent);
}
async function createSession(db,name,agent){
  const id=name.toLowerCase(),session=random();
  const fingerprint=await hash(session),stamp=Date.now();
  const device=agent.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/i)?.[0]||'متصفح';
  await db.batch([db.prepare(`INSERT OR IGNORE INTO outbox(endpoint,id,stamp,body) SELECT endpoint,id,?,? FROM push_devices JOIN notice_opt USING(id) WHERE id=?`).bind(stamp,'تسجيل دخول جديد من '+device+' · راجع الجلسات من حسابك',id),db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(fingerprint,id,stamp+604800000),
    db.prepare('INSERT INTO devices VALUES(?,?,?,?)').bind(fingerprint,device,stamp,random().slice(0,24))]);
  return json({me:name},200,cookie(session));
}
export default {
  async scheduled(event,env){await init(env.DB);await dispatch(env.DB);await sendNotices(env.DB);await env.DB.prepare('DELETE FROM outbox WHERE stamp<? OR tries>=3').bind(Date.now()-86400000).run()},
  async fetch(req,env,ctx){
    const redirect=policy.transport(req.url,req.method);
    if(redirect)return redirect;
    const {pathname,origin}=new URL(req.url);
    if(!pathname.startsWith('/api/')&&!['/live','/healthz'].includes(pathname))return env.ASSETS.fetch(req);
    try{
      if(req.headers.has('Origin')&&req.headers.get('Origin')!==origin)return fail('غير مسموح',403);
      if(pathname==='/api/music'&&req.method==='GET')return json({songs:[]});
      if(['/api/music','/api/upload'].includes(pathname))return fail('رفع الملفات غير متاح في هذه النسخة. استخدم نشر الفيديو برابط.',501);
      if(pathname==='/api/coach')return fail('المدرب السحابي غير مفعّل',503);
      if(!['/api/recovery','/api/voice','/api/keys','/api/avatar','/api/vip','/api/community','/api/team','/healthz','/live'].includes(pathname))return fail('غير موجود',404);
      const db=env.DB,club=env.CLUB.getByName('jimawi');
      await init(db);
      if(pathname==='/healthz'){await db.prepare('SELECT 1').first();return json({ok:true})}
      const token=req.headers.get('Cookie')?.match(/(?:^|; *)jimawi=([a-f0-9]{64})/)?.[1]||'';
      const sessionSQL=pathname==='/api/vip'
        ?'SELECT name,expires,sinceMs,untilMs,phase,diet,plan,remaining,(SELECT body FROM notices ORDER BY stamp DESC LIMIT 1) AS notice FROM accounts JOIN sessions USING(id) LEFT JOIN plans USING(id) LEFT JOIN assignments USING(id) LEFT JOIN personal USING(id) LEFT JOIN freezes USING(id)'
        :'SELECT name,display,expires FROM accounts JOIN sessions USING(id) LEFT JOIN plans USING(id)';
      const account=token?await db.prepare(sessionSQL+' WHERE COALESCE(blocked,0)=0 AND sessions.digest=? AND expires>?').bind(await hash(token),Date.now()).first():null;
      if(pathname==='/api/voice'){
        const ref=new URL(req.url).searchParams.get('clip');
        if(!account||req.method!=='GET'||ref?.length!==36)return fail('غير متاح',403);
        const note=await club.note(account.name,ref);
        if(!note)return fail('انتهت مدة التسجيل',404);
        return new Response(Uint8Array.from(atob(note.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':note.slice(5,note.indexOf(';')),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
      }
      if(pathname==='/api/avatar'){
        const name=new URL(req.url).searchParams.get('name');
        if(!account||req.method!=='GET'||!name||name.length>24)return fail('غير متاح',403);
        const photo=await club.avatar(name);
        if(!photo)return fail('غير متاح',404);
        return new Response(Uint8Array.from(atob(photo.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=60','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
      }
      if(pathname==='/live'){
        if(!account||req.headers.get('Upgrade')!=='websocket'||req.headers.get('Origin')!==origin)return fail('سجّل الدخول',401);
        return club.fetch('https://club.internal/live',{headers:{Upgrade:'websocket',identity:encodeURIComponent(account.name),expires:String(account.expires)}});
      }
      if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||Number(req.headers.get('Content-Length'))>150000)return fail('طلب غير صالح');
      const reader=req.body?.getReader();
      if(!reader)return fail('طلب غير صالح');
      const decoder=new TextDecoder();let raw='',bytes=0,params;
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        bytes+=value.byteLength;
        if(bytes>150000){await reader.cancel();return fail('الطلب طويل',413)}
        raw+=decoder.decode(value,{stream:true});
      }
      try{params=JSON.parse(raw+decoder.decode())}catch{return fail('طلب غير صالح')}
      if(pathname==='/api/recovery'){
        if(!env.RESEND_API_KEY||!env.MAIL_FROM)return fail('خدمة البريد غير مفعّلة حاليًا',503);
        if(!await club.allow(await hash(req.headers.get('CF-Connecting-IP')||'local')))return fail('حاول بعد دقيقة',429);
        try{await recover(env,account,params,{random,hash,derive});return json({ok:true})}
        catch{return params?.action==='request'?json({ok:true}):fail('تحقق من البيانات وصلاحية الرمز. لا يمكن استبدال بريد مؤكد.')}
      }
      if(pathname==='/api/keys'){
        if(!await club.allow(await hash(req.headers.get('CF-Connecting-IP')||'local')))return fail('حاول بعد دقيقة',429);
        try{
          const result=await passkey(db,params,account,origin,await hash(token));
          if(result.login)return await createSession(db,result.login,req.headers.get('User-Agent')||'');
          return json(result);
        }catch{return fail('تعذر التحقق. لإدارة المفاتيح سجّل الدخول من جديد خلال آخر خمس دقائق.')}
      }
      if(!policy.validInput(pathname.slice(5),params))return fail('تحقق من البيانات');
      if(pathname==='/api/vip')return await subscriptions(db,account,params,club,await hash(token));
      if(account){delete account.untilMs;delete account.sinceMs;delete account.phase;delete account.diet;}
      if(pathname==='/api/team'){
        if(!account)return fail('سجّل الدخول',401);
        return json(await club.team({...params,name:account?.name}));
      }
      if(params.action==='profile'&&account&&typeof params.display==='string'&&
        await db.prepare('SELECT 1 FROM handles WHERE canonical=? AND id<>?').bind(identity.key(params.display),account.name.toLowerCase()).first())return fail('اسم العرض يطابق معرّف شخص آخر');
      if(['register','login','logout'].includes(params.action))return await login(db,params,token,club,req.headers.get('CF-Connecting-IP')||'local',req.headers.get('User-Agent')||'');
      if(!account)return params.action==='read'?json({users:[],posts:[],messages:[],friends:[],requests:[],inbox:[]}):fail('سجّل الدخول',401);
      if(params.action==='directory'){
        const page=params.page||1,query=policy.normalizeSearch(params.query||'');
        // Do not cache searches or personal state. Only shared, unfiltered directory pages.
        const key=!query&&page<=5&&env.UPSTASH_REDIS_REST_TOKEN?`jimawi:${origin}:directory2:${await club.directoryVersion()}:${page}`:null;
        const hit=key&&await redis(env,['GET',key]);
        if(hit){try{return json(JSON.parse(hit))}catch{/* miss */}}
        const data=await club.directory(query,page);
        if(key)ctx.waitUntil(redis(env,['SET',key,JSON.stringify(data),'EX',60]));
        return json(data);
      }
      const result=await club.community(account,params);
      if(params.action==='voice'&&!result.message)await club.scheduleCleanup();
      return json(result,result.message?400:200);
    }catch{return fail('تعذر تنفيذ الطلب. حاول لاحقًا.',503)}
  }
};

export class Club extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS members(name TEXT PRIMARY KEY,body TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,body TEXT,updated INTEGER)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS rooms_updated ON rooms(updated)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS notes(ref TEXT PRIMARY KEY,sender TEXT,recipient TEXT,stamp INTEGER,clip TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS notes_time ON notes(stamp)');
    this.attempts=new Map();
  }
  // Durable, coalesced maintenance queue: one alarm per burst of logins.
  async alarm(){
    const now=Date.now();
    await this.env.DB.prepare('DELETE FROM board WHERE topic=? AND stamp<=?').bind('story',now-86400000).run();
    const result=await this.env.DB.prepare('DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions WHERE expires<=? LIMIT 250)').bind(now).run();
    this.sql.exec('DELETE FROM rooms WHERE updated<? AND coalesce(json_extract(body,\'$.ends\'),0)<?',now-86400000,now);
    this.sql.exec('DELETE FROM notes WHERE stamp<=?',now-604800000);
    if(this.sql.exec('SELECT 1 FROM notes LIMIT 1').toArray().length)await this.ctx.storage.setAlarm(now+3600000);
    if(result.meta.changes===250)await this.ctx.storage.setAlarm(now+1000);
  }
  note(name,ref){
    return this.sql.exec('SELECT clip FROM notes WHERE ref=? AND (sender=? OR recipient=?) AND stamp>?',ref,name,name,Date.now()-604800000).toArray()[0]?.clip;
  }
  cardName(name){return this.sql.exec(`SELECT json_extract(body,'$.profile.name') AS display FROM members WHERE name=?`,name).toArray()[0]?.display}
  avatar(name){return this.sql.exec(`SELECT json_extract(body,'$.profile.photo') AS photo FROM members WHERE name=?`,name).toArray()[0]?.photo}
  directoryVersion(){return this.ctx.storage.kv.get('directoryVersion')||0}
  directory(query,page){
    const avatarProfile=u=>{
      const profile=JSON.parse(u.profile);
      profile.photo=profile.photo?'/api/avatar?name='+encodeURIComponent(u.name):'';
      return profile;
    };
    if(!query){
      const rows=this.sql.exec(`SELECT name,json_object('name',json_extract(body,'$.profile.name'),'photo',length(json_extract(body,'$.profile.photo'))) AS profile FROM members ORDER BY name LIMIT 13 OFFSET ?`,(page-1)*12).toArray();
      return policy.directoryPage(rows.map(u=>({name:u.name,profile:avatarProfile(u)})),page);
    }
    const rows=this.sql.exec(`SELECT name,json_extract(body,'$.profile.name') AS display FROM members ORDER BY name`).toArray();
    const matches=query?rows.filter(u=>[u.name,u.display||''].some(v=>policy.normalizeSearch(v).includes(query))):rows;
    const offset=(page-1)*12,names=matches.slice(offset,offset+13).map(u=>u.name);
    const found=this.sql.exec(`SELECT name,json_object('name',json_extract(body,'$.profile.name'),'photo',length(json_extract(body,'$.profile.photo'))) AS profile FROM members WHERE name IN (SELECT value FROM json_each(?)) ORDER BY name`,JSON.stringify(names)).toArray();
    return policy.directoryPage(found.map(u=>({name:u.name,profile:avatarProfile(u)})),page);
  }
  async scheduleCleanup(){if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+3600000)}
  async allow(ip){
    if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+60000);
    const minute=Math.floor(Date.now()/60000);
    if(this.minute!==minute){this.minute=minute;policy.clean(this.attempts)}
    return policy.permit(this.attempts,ip);
  }
  // Chat refreshes need only the caller's record. Sending touches two rows.
  direct(account,params){
    if(!account||typeof params.target!=='string'||params.target.length>24)return {message:'تحقق من الحساب'};
    const voice=params.action==='voice',send=voice||params.action==='message';
    if(voice){
      if(typeof params.clip!=='string'||!/^data:audio\/(webm|ogg|mp4);base64,[A-Za-z0-9+/]+=*$/.test(params.clip))return {message:'صيغة صوت غير صالحة'};
      if(this.sql.exec('SELECT 1 FROM notes WHERE sender=? AND stamp>? LIMIT 1',account.name,Date.now()-10000).toArray().length)return {message:'انتظر ١٠ ثوانٍ'};
    }
    const users=this.sql.exec('SELECT body FROM members WHERE name IN (?,?)',account.name,send?params.target:account.name).toArray().map(row=>JSON.parse(row.body));
    const me=users.find(u=>u.name===account.name);
    if(!me)return {message:'سجل الدخول أولًا'};
    if(send){
      const error=change({users,posts:[]},me,voice?{action:'message',target:params.target,url:'رسالة صوتية · متاحة ٧ أيام'}:params,()=>false,()=>{});
      if(error)return {message:error};
      this.ctx.storage.transactionSync(()=>{
        if(voice){
          const ref=crypto.randomUUID();
          this.sql.exec('INSERT INTO notes VALUES(?,?,?,?,?)',ref,account.name,params.target,Date.now(),params.clip);
          for(const user of users)user.messages.at(-1).voice=ref;
        }
        for(const user of users)this.sql.exec('UPDATE members SET body=? WHERE name=?',JSON.stringify(user),user.name);
      });
    }
    return {messages:(me.messages||[]).filter(m=>m.from===params.target||m.to===params.target)};
  }
  community(account,params){
    if(params.action==='voice'||(params.direct===true&&['read','message'].includes(params.action)))return this.direct(account,params);
    // Exclude other members' private history and photos on directory reads.
    const rows=params.action==='read'?this.sql.exec(`SELECT CASE WHEN name=? THEN body ELSE
      json_object('name',name,'profile',json_object('name',json_extract(body,'$.profile.name'),'bio',json_extract(body,'$.profile.bio'),
      'photo',CASE WHEN length(json_extract(body,'$.profile.photo'))>0 THEN 'avatar' ELSE '' END),
      'follows',json_extract(body,'$.follows'),'repost',json_extract(body,'$.repost'),'hideLikes',json_extract(body,'$.hideLikes'),'like',json_extract(body,'$.like')) END AS body FROM members`,account.name).toArray():this.sql.exec('SELECT body FROM members').toArray();
    const users=rows.map(r=>JSON.parse(r.body));
    let me=account&&users.find(u=>u.name===account.name);
    const newMember=account&&!me;
    if(newMember){me={name:account.name,profile:{name:account.display,bio:'',photo:''},follows:[]};users.push(me)}
    const posts=this.ctx.storage.kv.get('posts')||[];
    if(params.action!=='read'){
      if(!me)return {message:'سجل الدخول أولًا'};
      const error=change({users,posts},me,params,()=>true,()=>{});
      if(error)return {message:error};
    }
    if(newMember||params.action!=='read')this.ctx.storage.transactionSync(()=>{
      if(newMember||params.action==='profile')this.ctx.storage.kv.put('directoryVersion',this.directoryVersion()+1);
      users.forEach((u,i)=>{
        if(params.action==='read'&&u!==me)return;
        const body=JSON.stringify(u);
        if(body!==rows[i]?.body)this.sql.exec('INSERT OR REPLACE INTO members VALUES(?,?)',u.name,body);
      });
      if(['publish','remove'].includes(params.action))this.ctx.storage.kv.put('posts',posts);
    });
    const live=new Set(this.ctx.getWebSockets().map(ws=>ws.deserializeAttachment()).filter(a=>a.room===a.name).map(a=>a.name));
    const view=policy.communityView(me,users,posts,name=>live.has(name));
    for(const u of view.users)if(u.name!==account.name&&u.profile.photo)u.profile.photo='/api/avatar?name='+encodeURIComponent(u.name);
    return view;
  }
  async fetch(req){
    const [client,ws]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({name:decodeURIComponent(req.headers.get('identity')),expires:Number(req.headers.get('expires'))});
    return new Response(null,{status:101,webSocket:client});
  }
  disconnect(name){
    for(const ws of this.ctx.getWebSockets())if(ws.deserializeAttachment()?.name===name)ws.close(1008);
  }
  webSocketMessage(ws,raw){
    const a=ws.deserializeAttachment();
    if(typeof raw!=='string'||raw.length>65536||a.expires<=Date.now())return ws.close(1008);
    let event;try{event=JSON.parse(raw)}catch{return ws.close(1008)}
    if(!event||typeof event.action!=="string"||(event.target!=null&&(typeof event.target!=="string"||event.target.length>24)))return ws.close(1008);
    const {action,target,data}=event;
    const sockets=this.ctx.getWebSockets().filter(s=>s.readyState===1);
    const find=(room,name)=>sockets.find(s=>{const b=s.deserializeAttachment();return b.room===room&&b.name===name});
    if(!a.room){
      if(action==='start'&&!find(a.name,a.name)){
        ws.serializeAttachment({...a,room:a.name});ws.send(JSON.stringify({action:'ready'}));return;
      }
      const host=typeof target==='string'&&find(target,target);
      if(action!=='watch'||!host||find(target,a.name)||sockets.filter(s=>s.deserializeAttachment().room===target).length>=9)return ws.close(1008);
      ws.serializeAttachment({...a,room:target});host.send(JSON.stringify({action:'join',from:a.name}));return;
    }
    if(action==='signal')find(a.room,a.name===a.room?target:a.room)?.send(JSON.stringify({action,from:a.name,data}));
  }
  webSocketClose(ws){
    const a=ws.deserializeAttachment();if(!a.room)return;
    for(const s of this.ctx.getWebSockets()){
      const b=s.deserializeAttachment();if(s===ws||b.room!==a.room||s.readyState!==1)continue;
      if(a.room===a.name)s.close(1000);else if(b.room===b.name)s.send(JSON.stringify({action:'leave',from:a.name}));
    }
  }
  team({room,name,text,action,goal,code}){
    const fail=()=>({message:'طلب غير صالح'});
    if(typeof room!=='string'||! /^[a-f0-9-]{36}$/.test(room))return fail(400);
    const r=JSON.parse(this.sql.exec('SELECT body FROM rooms WHERE id=? AND (updated>? OR json_extract(body,\'$.ends\')>?)',room,Date.now()-86400000,Date.now()).toArray()[0]?.body||'null')||{events:[],goal:'',scores:[]};
    if(r.ends<=Date.now()){r.goal='';r.scores=[];delete r.ends}
    if(action!=='read'){
      if(typeof name!=='string'||!name.trim()||name.length>24)return fail(400);

      let message=text;
      if(action==='challenge' && ['ضغط','سكوات','عقلة'].includes(goal)){
        r.ends=Date.now()+(code==='week'?7:1)*86400000;r.goal=goal;r.scores=[];message='🔥 تحدي جديد: أكبر عدد عدات '+goal;
      }else if(action==='score' && r.goal && goal===r.goal && Number.isInteger(text)&&text>0&&text<=999){
        r.scores=r.scores.filter(s=>s.name!==name).slice(0,49);
        r.scores.push({name,value:text});r.scores.sort((a,b)=>b.value-a.value);
        message=`سجّل ${text} عدة ${goal}`;
      }else if(action!=='chat'||typeof text!=='string'||!text.trim()||text.length>300)return fail(400);
      r.events.push({name,message});r.events=r.events.slice(-60);r.updated=Date.now();this.sql.exec('INSERT OR REPLACE INTO rooms VALUES(?,?,?)',room,JSON.stringify(r),r.updated);
    }
    return r;
  }
}
