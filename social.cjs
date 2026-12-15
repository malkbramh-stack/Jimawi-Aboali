const identity=require('./identity.cjs');
module.exports=function change({users,posts},me,params,hasVideo,removeVideo){
  const {action,target,url}=params;
  const fail=message=>message;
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
    if(!identity.validDisplay(display)||users.some(u=>u!==me&&identity.key(u.name)===identity.key(display))||
       (identity.key(display)===identity.owner&&me.name.toLowerCase()!==identity.owner))return fail('اختر اسم عرض لا يطابق معرّف شخص آخر');
    me.profile={name:display.trim(),bio,photo};
  }else if(['like','repost'].includes(action)){
    const post=posts.find(p=>p.url===url);
    if(typeof url!=='string'||(!post&&(!/^videos\/[\w-]+\.mp4$/.test(url)||!hasVideo(url))))return fail('هذا الفيديو غير منشور بالمجتمع');
    const list=me[action]??=[];
    if(list.includes(url))list.splice(list.indexOf(url),1);
    else {list.unshift(url);if(post&&post.author!==me.name)notify(users.find(u=>u.name===post.author),action==='like'?'أعجب بفيديو لك':'أعاد نشر فيديو لك')}
  }else if(action==='toggle'&&target!==me.name&&users.some(u=>u.name===target)){
    me.follows=me.follows.includes(target)?me.follows.filter(n=>n!==target):[...me.follows,target];
  }else if(action==='publish'){
    if(typeof url!=='string'||url.length>400||!/^https:\/\/(?:www\.instagram\.com\/(?:reel|p)\/[\w-]+|www\.tiktok\.com\/@[\w.]+\/video\/\d+)$/.test(url))return fail('الرابط غير مدعوم');
    if(posts.some(p=>p.url===url))return fail('الفيديو منشور بالفعل');
    posts.unshift({author:me.name,url});
  }else if(action==='remove'){
    const i=posts.findIndex(p=>p.author===me.name&&p.url===url);if(i<0)return fail('غير متاح');posts.splice(i,1);
    for(const user of users)for(const k of ['like','repost'])user[k]=user[k]?.filter(x=>x!==url);
    if(url.startsWith('/media/'))removeVideo(url);
  }else return fail('حدّث القائمة');

};
