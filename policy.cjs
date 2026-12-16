// Shared constraints for the two server implementations. Domain-specific
// validation and authorization still happen in the individual handlers.
const actions={
  community:new Set('voice directory read login register logout profile toggle request accept decline message preference like repost publish remove'.split(' ')),
  team:new Set(['read','chat','score','challenge']),
  vip:new Set('consent report payment personal freeze resume visit announce sessions revoke rank board pushKey push unpush card lookup status redeem list issue grant assign block allow stop'.split(' '))
};
const limits={clip:132000,plan:6000,endpoint:2048,p256dh:87,auth:22,action:16,name:24,password:128,display:32,target:24,code:40,phase:8,diet:12,room:36,bio:130,photo:140000,url:400,goal:20,device:128};
function validInput(route,data){
  if(!data||typeof data!=='object'||Array.isArray(data)||!actions[route]?.has(data.action))return false;
  return Object.entries(data).every(([field,value])=>{
    if(field==='page')return Number.isInteger(value)&&value>=1&&value<=10000;
    if(field==='query')return typeof value==='string'&&value.length<=64;
    if(field==='direct')return typeof value==='boolean';
    if(field==='text')return data.action==='score'?Number.isInteger(value):typeof value==='string'&&value.length<=300;
    if(value===null)return field==='target'||field==='url';
    return Object.hasOwn(limits,field)&&typeof value==='string'&&value.length<=limits[field];
  });
}
function passwordOK(action,value){
  return typeof value==='string'&&value.length<=128&&value.length>=(action==='register'?12:8)&&(action!=='register'||value.trim().length>=12);
}
function permit(map,key,now=Date.now()){
  const slot=map.get(key);
  if(!slot||slot.until<=now){map.set(key,{count:1,until:now+60000});return true}
  return ++slot.count<=10;
}
function clean(map){for(const [k,v] of map)if(v.until<=Date.now())map.delete(k)}
function transport(url,method){
  const parsed=new URL(url);
  if(parsed.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(parsed.hostname))return null;
  if(!['GET','HEAD'].includes(method))return new Response(null,{status:403});
  parsed.protocol='https:';return Response.redirect(parsed,308);
}
module.exports={validInput,passwordOK,permit,clean,transport};

// Only the signed-in member gets their own private records. The directory
// deliberately includes public profile and social fields, never whole DB rows.
module.exports.communityView=function(me,users,posts,isLive){
  if(!me)return {users:[],posts:[],messages:[],friends:[],requests:[],inbox:[]};
  return {me:me.name,messages:me.messages||[],friends:me.friends||[],requests:me.requests||[],inbox:me.inbox||[],
    prefs:{noDM:!!me.noDM,noRequests:!!me.noRequests,hideLikes:!!me.hideLikes},
    users:users.map(u=>({name:u.name,follows:u.follows,live:isLive(u.name),
      profile:{name:u.profile?.name,bio:u.profile?.bio,photo:u.profile?.photo},
      reposts:u.repost||[],likes:u.hideLikes&&u!==me?[]:u.like||[]})),posts};
};

module.exports.normalizeSearch=value=>value.normalize('NFKC').toLowerCase().replace(/[@\sـ\u064b-\u065f]/gu,'').replace(/[أإآ]/g,'ا');
module.exports.directoryPage=(rows,page)=>({page,more:rows.length>12,users:rows.slice(0,12).map(u=>({name:u.name,profile:{name:u.profile?.name,photo:u.profile?.photo}}))});
