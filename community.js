const fs=require('node:fs');
const file=require('node:path').join(process.env.JIMAWI_DATA_DIR||require('node:os').homedir(),'.jimawi-community.json');
const crypto=require('node:crypto');
const derive=require('node:util').promisify(crypto.scrypt);
const sessions=new Map(), attempts=new Map(), broadcasts=new Map();
function account(req){
  const id=req.headers.cookie?.match(/(?:^|; *)jimawi=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session=sessions.get(id);
  if(session?.until>Date.now())return session.name;
}
setInterval(()=>{
  for(const [k,v] of sessions)if(v.until<Date.now())sessions.delete(k);
  attempts.clear();
},60000).unref();
function save(next){fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});fs.renameSync(file+'.tmp',file);db=next;}
async function authenticate(req,res,params,fail){
  const {action,name,password}=params;
  const secure=req.socket.encrypted||req.headers['x-forwarded-proto']==='https'||req.headers.origin?.startsWith('https://');
  const policy=secure&&process.env.ARENA_PREVIEW?'Secure; SameSite=None; Partitioned':`SameSite=Lax${secure?'; Secure':''}`;
  const cookie=value=>res.setHeader('Set-Cookie',`jimawi=${value}; HttpOnly; Path=/; ${policy}; Max-Age=${value?604800:0}`);
  if(action==='logout'){
    sessions.delete(req.headers.cookie?.match(/(?:^|; *)jimawi=([a-f0-9]{64})/)?.[1]);cookie('');return res.end('{}');
  }
  const ip=req.socket.remoteAddress;attempts.set(ip,(attempts.get(ip)||0)+1);
  if(attempts.get(ip)>20)return fail('انتظر دقيقة قبل المحاولة مجددًا');
  if(typeof name!=='string'||! /^[\p{L}\p{N}_]{2,24}$/u.test(name)||typeof password!=='string'||password.length<8||password.length>128)return fail('اسم من ٢ إلى ٢٤ حرفًا أو رقمًا بدون مسافات وكلمة مرور من ٨ إلى ١٢٨ حرفًا');
  const lookup=()=>db.users.find(u=>u.name.toLowerCase()===name.toLowerCase());
  let user=lookup();
  const salt=user?.salt||crypto.randomBytes(16).toString('hex');
  const digest=await derive(password,salt,64);
  if(action==='register'){
    if(lookup())return fail('اسم المستخدم مستخدم بالفعل');
    const display=typeof params.display==='string'?params.display.trim():name;
    if(!display||display.length>32)return fail('اختر اسم عرض حتى ٣٢ حرفًا');
    user={name,profile:{name:display,bio:'',photo:''},salt,digest:digest.toString('hex'),follows:[]};
    save({...db,users:[...db.users,user]});
  }else if(!user?.digest||!crypto.timingSafeEqual(digest,Buffer.from(user.digest,'hex')))return fail('تحقق من اسم المستخدم وكلمة المرور');
  const id=crypto.randomBytes(32).toString('hex');sessions.set(id,{name:user.name,until:Date.now()+604800000});cookie(id);res.end(JSON.stringify({me:user.name}));
}
let db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{users:[],posts:[]};
const media=file+'.media';
function validDuration(buffer){
  try{
    const mp4=require('mp4box').createFile(false);
    let info;
    mp4.onReady=data=>{info=data};
    const bytes=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length);
    bytes.fileStart=0;mp4.appendBuffer(bytes);mp4.flush();
    const valid=t=>t.duration>0&&t.timescale>0&&t.duration/t.timescale<=300;
    return !!info&&!info.isFragmented&&info.videoTracks.length>0&&valid(info)&&info.tracks.every(valid);
  }catch{return false;}
}
module.exports=async function community(req,res){
  if(req.method==='GET'){
    if(!db.posts.some(p=>p.url===req.url))return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'video/mp4','Cache-Control':'no-store'});
    return fs.createReadStream(require('path').join(media,req.url.slice(7))).on('error',()=>res.destroy()).pipe(res);
  }
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  function fail(message){res.statusCode=400;res.end(JSON.stringify({message}));}
  try{
    let video,params;
    if(req.url==='/api/upload'){
      const chunks=[];let size=0;
      for await(const part of req){size+=part.length;if(size>150*1024*1024)return fail('الحد ١٥٠ ميجابايت');chunks.push(part)}
      video=Buffer.concat(chunks);params={device:req.headers['x-device'],action:'upload'};
    }else{
      if(req.headers['content-type']!=='application/json')return fail('طلب غير صالح');
      let body='';req.setEncoding('utf8');
      for await(const chunk of req){body+=chunk;if(body.length>150000)return fail('الطلب طويل');}
      params=JSON.parse(body);
    }
    const {action,target,url}=params;
    if(['register','login','logout'].includes(action))return await authenticate(req,res,params,fail);
    const next=action==='read'?db:structuredClone(db);
    const {users,posts}=next;
    const me=users.find(u=>u.name===account(req));
    if(action!=='read'){
      if(!me)return fail('أنشئ ملفك أولًا');
      const other=users.find(u=>u.name===target&&u!==me);
      const notify=(user,msg)=>{user.inbox=[`${me.name} · ${msg}`,...(user.inbox||[])].slice(0,60)};
      if(action==='request'&&other){
        if(other.noRequests)return fail('طلبات الصداقة مغلقة');
        if(other.requests?.includes(me.name)||me.requests?.includes(target)||me.friends?.includes(target))return fail('يوجد طلب أو صداقة بالفعل');
        (other.requests??=[]).push(me.name);notify(other,'طلب صداقة');
      }else if(['accept','decline'].includes(action)&&other&&me.requests?.includes(target)){
        me.requests=me.requests.filter(n=>n!==target);
        if(action==='accept'){(me.friends??=[]).push(target);(other.friends??=[]).push(me.name);notify(other,'وافق على طلب الصداقة')}
      }else if(action==='message'&&other&&me.friends?.includes(target)){
        if(typeof url!=='string'||!url.trim()||url.length>300)return fail('اكتب رسالة حتى ٣٠٠ حرف');
        if(other.noDM)return fail('الصديق أغلق استقبال الرسائل');
        const entry={from:me.name,to:target,text:url.trim(),time:Date.now()};
        for(const person of [me,other])person.messages=[...(person.messages||[]),entry].slice(-500);
      }else if(action==='preference'&&['noDM','hideLikes','noRequests'].includes(target)){
        me[target]=!me[target];
      }else if(action==='profile'){
        const {display,bio,photo}=params;
        if(typeof display!=='string'||display.length>32||typeof bio!=='string'||bio.length>130||typeof photo!=='string'||(photo&&!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(photo)))return fail('تحقق من بيانات الملف');
        me.profile={name:display,bio,photo};
      }else if(['like','repost'].includes(action)){
        const post=posts.find(p=>p.url===url);
        if(typeof url!=='string'||(!post&&(!/^videos\/[\w-]+\.mp4$/.test(url)||!fs.existsSync(require('path').join(__dirname,url)))))return fail('هذا الفيديو غير منشور بالمجتمع');
        const list=me[action]??=[];
        if(list.includes(url))list.splice(list.indexOf(url),1);
        else {list.unshift(url);if(post&&post.author!==me.name)notify(users.find(u=>u.name===post.author),action==='like'?'أعجب بفيديو لك':'أعاد نشر فيديو لك')}
      }else if(action==='upload'){
        if(!video||video.toString('ascii',4,8)!=='ftyp')return fail('اختر ملف MP4 صالح');
        if(!validDuration(video))return fail('اختر فيديو MP4 غير مجزأ مدته ٥ دقائق أو أقل');
        if(posts.filter(p=>p.url.startsWith('/media/')).length>=50)return fail('اكتملت مساحة المعاينة');
        const id=require('crypto').randomUUID()+'.mp4';
        fs.mkdirSync(media,{recursive:true});fs.writeFileSync(require('path').join(media,id),video);
        posts.unshift({author:me.name,url:'/media/'+id});
      }else if(action==='toggle'&&target!==me.name&&users.some(u=>u.name===target)){
        me.follows=me.follows.includes(target)?me.follows.filter(n=>n!==target):[...me.follows,target];
      }else if(action==='publish'){
        if(typeof url!=='string'||url.length>400||!/^https:\/\/(?:www\.instagram\.com\/(?:reel|p)\/[\w-]+|www\.tiktok\.com\/@[\w.]+\/video\/\d+)$/.test(url))return fail('الرابط غير مدعوم');
        if(posts.some(p=>p.url===url))return fail('الفيديو منشور بالفعل');
        posts.unshift({author:me.name,url});
      }else if(action==='remove'){
        const i=posts.findIndex(p=>p.author===me.name&&p.url===url);if(i<0)return fail('غير متاح');posts.splice(i,1);
        for(const user of users)for(const k of ['like','repost'])user[k]=user[k]?.filter(x=>x!==url);
        if(url.startsWith('/media/'))fs.rmSync(require('path').join(media,url.slice(7)),{force:true});
      }else return fail('حدّث القائمة');
    }
    if(next!==db)save(next);
    res.end(JSON.stringify({me:me?.name,messages:me?.messages||[],prefs:{noDM:!!me?.noDM,hideLikes:!!me?.hideLikes,noRequests:!!me?.noRequests},requests:me?.requests||[],friends:me?.friends||[],inbox:me?.inbox||[],users:users.map(u=>({name:u.name,follows:u.follows,profile:u.profile,live:broadcasts.has(u.name),reposts:u.repost||[],likes:u.hideLikes&&u!==me?[]:u.like||[]})),posts}));
  }catch{fail('تعذر تحديث المجتمع');}
};

module.exports.attach=server=>require('./live')(server,account,broadcasts);

module.exports.signedIn=req=>Boolean(account(req));

// Public library is opt-in and independent of the browser's private tracks.
module.exports.music=async function music(req,res){
  const author=account(req);
  res.setHeader('Cache-Control','no-store');
  const reply=(status,message)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(message?{message}:{songs:(db.songs||[]).map(({id,title,owner})=>({id,title,owner,mine:owner===author}))}));
  };
  try{
    const id=req.url.split('/')[3];
    const track=(db.songs||[]).find(s=>s.id===id);
    if(req.method==='GET'&&!id)return reply(200);
    if(id&&!track)return reply(404,'الأغنية غير متاحة');
    const path=require('node:path');
    if(track&&req.method==='GET'){
      const filename=path.join(media,track.id),size=fs.statSync(filename).size;
      let start=0,end=size-1;
      const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
      if(range){
        start=Number(range[1]);if(range[2])end=Math.min(end,Number(range[2]));
        if(start>end)return res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();
        res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
      }
      res.writeHead(range?206:200,{'Content-Type':track.mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes'});
      return fs.createReadStream(filename,{start,end}).on('error',()=>res.destroy()).pipe(res);
    }
    if(!author)return reply(401,'سجّل الدخول أولًا لنشر الأغاني');
    if(track&&req.method==='DELETE'&&track.owner===author){
      save({...db,songs:db.songs.filter(s=>s.id!==id)});
      fs.rmSync(path.join(media,id),{force:true});return reply(200);
    }
    if(id||req.method!=='POST'||req.headers['x-publish']!=='public')return reply(403,'غير مسموح');
    const title=decodeURIComponent(req.headers['x-title']||'').trim();
    if(!title||title.length>100)return reply(400,'اختر عنوانًا حتى ١٠٠ حرف');
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>20*1024*1024)return reply(413,'الحد الأقصى ٢٠ ميجابايت');chunks.push(chunk)}
    const data=Buffer.concat(chunks);
    const {parseBuffer}=await import('music-metadata');
    const {format}=await parseBuffer(data,undefined,{skipCovers:true,skipPostHeaders:true});
    const mime=new Map([['MPEG','audio/mpeg'],['FLAC','audio/flac'],['WAVE','audio/wav'],['Ogg','audio/ogg']]).get(format.container);
    if(!mime||!format.sampleRate)return reply(400,'صيغة غير مدعومة للنشر. جرّب MP3');
    const songs=db.songs||[],hash=crypto.createHash('sha256').update(data).digest('hex');
    if(songs.some(s=>s.hash===hash))return reply(409,'الأغنية منشورة بالفعل');
    if(songs.length>=100||songs.filter(s=>s.owner===author).length>=20)return reply(409,'اكتمل حد الأغاني التجريبي');
    const song={id:crypto.randomUUID(),title,owner:author,mime,hash};
    fs.mkdirSync(media,{recursive:true});fs.writeFileSync(path.join(media,song.id),data);
    save({...db,songs:[song,...songs]});return reply(201);
  }catch{return reply(400,'تعذر الوصول للملف. تأكد من صيغة الصوت والمساحة المتاحة')}
};
