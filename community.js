const policy=require('./policy.cjs');
const identity=require('./identity.cjs');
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
  policy.clean(attempts);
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
  const ip=process.env.RENDER==='true'?req.headers['x-forwarded-for']?.split(',').at(-1).trim()||req.socket.remoteAddress:req.socket.remoteAddress;
  if(!policy.permit(attempts,ip))return fail('انتظر دقيقة قبل المحاولة مجددًا',429);
  if(typeof name!=='string'||! /^[\p{L}\p{N}_]{2,24}$/u.test(name)||!policy.passwordOK(action,password))return fail('اسم من ٢ إلى ٢٤ حرفًا أو رقمًا بدون مسافات وكلمة مرور جديدة من ١٢ إلى ١٢٨ حرفًا');
  const lookup=()=>db.users.find(u=>u.name.toLowerCase()===name.toLowerCase());
  let user=lookup();
  const salt=user?.salt||crypto.randomBytes(16).toString('hex');
  const digest=await derive(password,salt,64);
  if(action==='register'){
    if(!identity.validHandle(name))return fail('استخدم حروفًا عربية أو إنجليزية وأرقامًا وشرطة سفلية');
    const taken=value=>identity.key(value)===identity.owner||db.users.some(u=>identity.key(u.name)===identity.key(value));
    if(taken(name))return fail('اسم المستخدم مستخدم بالفعل');
    const display=typeof params.display==='string'?params.display.trim():name;
    if(!identity.validDisplay(display)||taken(display))return fail('اختر اسم عرض صالحًا لا يطابق معرّف شخص آخر');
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
  function fail(message,status=400){res.statusCode=status;res.end(JSON.stringify({message}));}
  try{
    let video,params;
    if(req.url==='/api/upload'){
      if(!account(req))return fail('سجّل الدخول',401);
      const chunks=[];let size=0;
      for await(const part of req){size+=part.length;if(size>150*1024*1024)return fail('الحد ١٥٠ ميجابايت');chunks.push(part)}
      video=Buffer.concat(chunks);params={device:req.headers['x-device'],action:'upload'};
    }else{
      if(req.headers['content-type']!=='application/json')return fail('طلب غير صالح');
      let body='';req.setEncoding('utf8');
      for await(const chunk of req){body+=chunk;if(body.length>150000)return fail('الطلب طويل');}
      params=JSON.parse(body);
      if(!policy.validInput('community',params))return fail('تحقق من البيانات');
    }
    const {action,target,url}=params;
    if(['register','login','logout'].includes(action))return await authenticate(req,res,params,fail);
    if(!account(req))return action==='read'?res.end(JSON.stringify({users:[],posts:[],messages:[],friends:[],requests:[],inbox:[]})):fail('سجّل الدخول',401);
    if(action==='directory'){
      const page=params.page||1,query=policy.normalizeSearch(params.query||''),start=(page-1)*12;
      const rows=db.users.filter(u=>[u.name,u.profile?.name||''].some(v=>policy.normalizeSearch(v).includes(query)));
      return res.end(JSON.stringify(policy.directoryPage(rows.slice(start,start+13),page)));
    }
    const next=action==='read'?db:structuredClone(db);
    const {users,posts}=next;
    const me=users.find(u=>u.name===account(req));
    if(action!=='read'){
      if(!me)return fail('أنشئ ملفك أولًا');
      if(action==='upload'){
        if(!video||video.toString('ascii',4,8)!=='ftyp')return fail('اختر ملف MP4 صالح');
        if(!validDuration(video))return fail('اختر فيديو MP4 غير مجزأ مدته ٥ دقائق أو أقل');
        if(posts.filter(p=>p.url.startsWith('/media/')).length>=50)return fail('اكتملت مساحة المعاينة');
        const id=require('crypto').randomUUID()+'.mp4';
        fs.mkdirSync(media,{recursive:true});fs.writeFileSync(require('path').join(media,id),video);
        posts.unshift({author:me.name,url:'/media/'+id});
      }else{
        const error=require('./social.cjs')(next,me,params,
          url=>fs.existsSync(require('path').join(__dirname,url)),
          url=>fs.rmSync(require('path').join(media,url.slice(7)),{force:true}));
        if(error)return fail(error);
      }
    }
    if(next!==db)save(next);
    res.end(JSON.stringify(policy.communityView(me,users,posts,name=>broadcasts.has(name))));
  }catch{fail('تعذر تحديث المجتمع');}
};

module.exports.attach=server=>require('./live')(server,account,broadcasts);

module.exports.account=account;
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
