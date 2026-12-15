import {DurableObject} from 'cloudflare:workers';
import change from '../social.cjs';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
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
    db.prepare('CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY,id TEXT,expires INTEGER)'),
    db.prepare('CREATE INDEX IF NOT EXISTS expiry ON sessions(expires)')
  ]);
  initialized.add(db);
}
async function login(db,params,token,club,ip){
  const {action,name,password}=params;
  if(action==='logout'){
    await db.prepare('DELETE FROM sessions WHERE digest=?').bind(await hash(token)).run();
    return json({},200,cookie());
  }
  if(typeof name!=='string'||!/^[_\p{L}\p{N}]{2,24}$/u.test(name)||typeof password!=='string'||password.length<8||password.length>128)return fail('تحقق من الاسم وكلمة المرور');
  if(!await club.allow(await hash(ip)))return fail('حاول بعد دقيقة',429);
  const id=name.toLowerCase();
  const old=await db.prepare('SELECT * FROM accounts WHERE id=?').bind(id).first();
  const salt=old?.salt||random();
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const digest=hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
  if(action==='register'){
    const display=typeof params.display==='string'?params.display.trim():name;
    if(!display||display.length>32)return fail('تحقق من اسم العرض');
    const result=await db.prepare('INSERT OR IGNORE INTO accounts VALUES(?,?,?,?,?)').bind(id,name,display,salt,digest).run();
    if(!result.meta.changes)return fail('اسم المستخدم مستخدم بالفعل');
  }else if(!old||!crypto.subtle.timingSafeEqual(enc.encode(old.digest),enc.encode(digest)))return fail('تحقق من بيانات الدخول',401);
  const session=random();
  await db.batch([db.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash(session),id,Date.now()+604800000)]);
  return json({me:old?.name||name},200,cookie(session));
}
export default {
  async fetch(req,env){
    const {pathname,origin}=new URL(req.url);
    try{
      if(req.headers.has('Origin')&&req.headers.get('Origin')!==origin)return fail('غير مسموح',403);
      if(pathname==='/api/music'&&req.method==='GET')return json({songs:[]});
      if(['/api/music','/api/upload'].includes(pathname))return fail('رفع الملفات غير متاح في هذه النسخة. استخدم نشر الفيديو برابط.',501);
      if(pathname==='/api/coach')return fail('المدرب السحابي غير مفعّل',503);
      if(!['/api/community','/api/team','/healthz','/live'].includes(pathname))return fail('غير موجود',404);
      const db=env.DB,club=env.CLUB.getByName('jimawi');
      await init(db);
      if(pathname==='/healthz'){await db.prepare('SELECT 1').first();return json({ok:true})}
      const token=req.headers.get('Cookie')?.match(/(?:^|; *)jimawi=([a-f0-9]{64})/)?.[1]||'';
      const account=token?await db.prepare('SELECT name,display,expires FROM accounts JOIN sessions USING(id) WHERE sessions.digest=? AND expires>?').bind(await hash(token),Date.now()).first():null;
      if(pathname==='/live'){
        if(!account||req.headers.get('Upgrade')!=='websocket'||req.headers.get('Origin')!==origin)return fail('سجّل الدخول',401);
        return club.fetch('https://club.internal/live',{headers:{Upgrade:'websocket',identity:encodeURIComponent(account.name),expires:String(account.expires)}});
      }
      if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||Number(req.headers.get('Content-Length'))>150000)return fail('طلب غير صالح');
      const params=await req.json();
      if(pathname==='/api/team')return json(await club.team(params));
      if(['register','login','logout'].includes(params.action))return await login(db,params,token,club,req.headers.get('CF-Connecting-IP')||'local');
      const result=await club.community(account,params);
      return json(result,result.message?400:200);
    }catch(error){console.error(error.name);return fail('تعذر تنفيذ الطلب. حاول لاحقًا.',503)}
  }
};

export class Club extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS members(name TEXT PRIMARY KEY,body TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,body TEXT,updated INTEGER)');
    this.attempts=new Map();
  }
  allow(ip){
    const minute=Math.floor(Date.now()/60000);
    if(this.minute!==minute){this.minute=minute;this.attempts.clear()}
    const count=(this.attempts.get(ip)||0)+1;this.attempts.set(ip,count);return count<=20;
  }
  community(account,params){
    const rows=this.sql.exec('SELECT body FROM members').toArray();
    const users=rows.map(r=>JSON.parse(r.body));
    let me=account&&users.find(u=>u.name===account.name);
    if(account&&!me){me={name:account.name,profile:{name:account.display,bio:'',photo:''},follows:[]};users.push(me)}
    const posts=this.ctx.storage.kv.get('posts')||[];
    if(params.action!=='read'){
      if(!me)return {message:'سجل الدخول أولًا'};
      const error=change({users,posts},me,params,()=>true,()=>{});
      if(error)return {message:error};
    }
    this.ctx.storage.transactionSync(()=>{
      users.forEach((u,i)=>{
        const body=JSON.stringify(u);
        if(body!==rows[i]?.body)this.sql.exec('INSERT OR REPLACE INTO members VALUES(?,?)',u.name,body);
      });
      if(['publish','remove'].includes(params.action))this.ctx.storage.kv.put('posts',posts);
    });
    const live=new Set(this.ctx.getWebSockets().map(ws=>ws.deserializeAttachment()).filter(a=>a.room===a.name).map(a=>a.name));
    return {me:me?.name,messages:me?.messages||[],prefs:{noDM:!!me?.noDM,hideLikes:!!me?.hideLikes,noRequests:!!me?.noRequests},requests:me?.requests||[],friends:me?.friends||[],inbox:me?.inbox||[],users:users.map(u=>({name:u.name,follows:u.follows,profile:u.profile,live:live.has(u.name),reposts:u.repost||[],likes:u.hideLikes&&u!==me?[]:u.like||[]})),posts};
  }
  async fetch(req){
    const [client,ws]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({name:decodeURIComponent(req.headers.get('identity')),expires:Number(req.headers.get('expires'))});
    return new Response(null,{status:101,webSocket:client});
  }
  webSocketMessage(ws,raw){
    const a=ws.deserializeAttachment();
    if(typeof raw!=='string'||raw.length>65536||a.expires<=Date.now())return ws.close(1008);
    const {action,target,data}=JSON.parse(raw);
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
  team({room,name,text,action,goal}){
    const fail=()=>({message:'طلب غير صالح'});
    if(typeof room!=='string'||! /^[a-f0-9-]{36}$/.test(room))return fail(400);
    const r=JSON.parse(this.sql.exec('SELECT body FROM rooms WHERE id=? AND updated>?',room,Date.now()-86400000).toArray()[0]?.body||'null')||{events:[],goal:'',scores:[]};
    if(action!=='read'){
      if(typeof name!=='string'||!name.trim()||name.length>24)return fail(400);
      this.sql.exec('DELETE FROM rooms WHERE updated<?',Date.now()-86400000);
      let message=text;
      if(action==='challenge' && ['ضغط','سكوات','عقلة'].includes(goal)){
        r.goal=goal;r.scores=[];message='🔥 تحدي جديد: أكبر عدد عدات '+goal;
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
