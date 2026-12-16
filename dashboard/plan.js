
const fit = id => document.getElementById(id);
const managed=document.documentElement.hasAttribute('data-worker');
let cloudActive=false,isOwner=false;
async function vipRequest(action,fields={}){
  const res=await apiFetch('/api/vip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});
  if([401,403].includes(res.status)&&action==='status')localStorage.removeItem(offlineKey);
  const data=await res.json();
  if(!res.ok)throw Error(data.message||'تعذر الاتصال');
  return data;
}
const allowedMonths=new Set();
const canOpenMonth=m=>hasVip()&&(!managed||allowedMonths.has(m.key));
function packagePicker(parent,selected={}){
  const select=(label,entries,value)=>{
    const field=document.createElement('select');field.setAttribute('aria-label',label);
    for(const [key,text] of entries)field.add(new Option(text,key));
    if(value)field.value=value;
    parent.append(field);return field;
  };
  const phase=select('جدول التدريب',monthConfig.map(m=>[m.key,m.label]),selected.phase);
  const diet=select('النظام الغذائي',[['bulk','تضخيم عضلي'],['cut','تنشيف وحرق دهون'],['maintain','ثبات ولياقة']],selected.diet);
  return ()=>({phase:phase.value,diet:diet.value});
}
const passChoice=packagePicker(fit('passChoice'));
function applyCatalog(months,meals){
  allowedMonths.clear();
  for(const m of monthConfig){
    const source=months.find(x=>x.key===m.key);
    if(source)allowedMonths.add(m.key);
    m.standardLabel??=m.label;m.label=source?.label||m.standardLabel;
    m.data=source?.data||Object.fromEntries(Object.keys(m.data).map(day=>[day,[]]));
  }
  for(const goal of Object.keys(dietPlans))delete dietPlans[goal];
  Object.assign(dietPlans,meals);
  if(!dietPlans[activeDietGoal])activeDietGoal=Object.keys(meals)[0]||'bulk';
  if(months.length&&(!allowedMonths.has(activeMonthObj.key)||!activeMonthObj.data[activeDay])){
    activeMonthObj=monthConfig.find(m=>allowedMonths.has(m.key));
    activeDay=Object.keys(activeMonthObj.data)[0];
    fit('liftDialog').close();
  }
}
function ownerList({users,now}){
  const list=fit('vipUsers');list.replaceChildren();
  const date=t=>new Date(t).toLocaleString('ar-EG');
  const expired=[];
  const soon=users.filter(u=>!u.blocked&&dueSoon(u.untilMs,now)).map(u=>'@'+u.name);
  fit('vipSoon').textContent=soon.length?'تنتهي خلال ٢٤ ساعة: '+soon.join('، '):'';
  for(const u of users){
    const row=document.createElement('article'),title=document.createElement('strong'),info=document.createElement('p');
    title.textContent='@'+u.name+(u.blocked?' · محظور':'');
    const active=u.untilMs>now;
    info.textContent=u.untilMs?`${date(u.sinceMs)} — ${date(u.untilMs)} · `+(active?`متبقي ${Math.ceil((u.untilMs-now)/86400000)} يوم`:'منتهي'):'بدون اشتراك';
    if(u.untilMs&&!active)expired.push(u.name);
    row.append(title,info,actionButton('بطاقة QR',()=>memberQR(u.id)));
    if(u.remaining)info.textContent='مجمّد · '+Math.ceil(u.remaining/86400000)+' يوم متبقي';
    if(u.plan)info.append(' · جدول خاص');
    row.append(actionButton('تسجيل دفعة',()=>gymPayment(u)),actionButton('تخصيص التمارين',()=>gymPersonal(u)));
    const choice=packagePicker(row,u);
    const control=(text,action)=>actionButton(text,async()=>{
      if(!confirm(`${text} — @${u.name}؟`))return;
      try{const result=await vipRequest(action,{target:u.id,...choice()});ownerList(result.users?result:await vipRequest('list'))}catch(e){alert(e.message)}
    });
    if(u.remaining)row.append(control('استئناف','resume'));
    if(active&&!u.blocked)row.append(control('تجميد','freeze'));
    if(!u.remaining&&!u.blocked)row.append(control(active?'تمديد شهر':'تفعيل شهر','grant'));
    if(active&&!u.blocked)row.append(control('حفظ الاختيار بدون تمديد','assign'));
    if(active)row.append(control('إيقاف الاشتراك','stop'));
    row.append(control(u.blocked?'فك الحظر':'حظر الحساب',u.blocked?'allow':'block'));
    list.append(row);
  }
  fit('vipExpired').textContent=expired.length?'انتهى اشتراك: '+expired.join('، '):'';
  fit('ownerBtn').textContent='إدارة الاشتراكات'+(expired.length?` (${expired.length} منتهي)`:'');
  if(expired.length&&sessionStorage.vipAlert!==fit('vipExpired').textContent){
    sessionStorage.vipAlert=fit('vipExpired').textContent;
    alert(sessionStorage.vipAlert);
  }
}
fit('ownerBtn').onclick=()=>{fit('ownerPanel').showModal();vipRequest('list').then(ownerList).catch(e=>alert(e.message))};
fit('issuePass').onclick=async()=>{
  try{fit('issuedPass').value=(await vipRequest('issue',passChoice())).code}catch(e){alert(e.message)}
};
const offlineKey='jimawi.training.offline.v1';
let syncGeneration=0;
function forgetPlan(){
  syncGeneration++;
  localStorage.removeItem(offlineKey);
}
function cachedPlan(){
  try{
    const saved=JSON.parse(localStorage.getItem(offlineKey));
    if(!saved||Date.now()<saved.savedAt)return null;
    const now=saved.now+Date.now()-saved.savedAt;
    if(now>=saved.offlineUntil)return null;
    return {...saved,now,active:true,admin:false};
  }catch{return null}
}
async function getPlan(){
  if(!navigator.onLine)return cachedPlan();
  const status=await vipRequest('status');
  return status;
}
async function syncVip(){
  if(!managed)return;
  const previousPlan=JSON.stringify(activeMonthObj.data);
  const previous=cloudActive,oldChoice=[...allowedMonths].join()+Object.keys(dietPlans).join();
  const seq=++syncGeneration;
  const status=await getPlan().catch(()=>cachedPlan());
  if(seq!==syncGeneration)return;
  try{
    if(!status)throw Error('offline');
    if(!status.savedAt){
      localStorage.removeItem(offlineKey);
      if(status.active&&status.offlineUntil>status.now){
        const {months,meals,now,sinceMs,untilMs,offlineUntil,logoAccount}=status;
        try{localStorage.setItem(offlineKey,JSON.stringify({months,meals,now,sinceMs,untilMs,offlineUntil,logoAccount,savedAt:Date.now()}))}catch{fit('offlineState').textContent='المساحة غير كافية لحفظ الخطة'}
      }
    }
    logoAccount=status.logoAccount;
    fit('gymNoticeBoard').textContent=status.frozen?'اشتراكك مجمّد. تواصل مع المدرب لاستئنافه.':status.notice||'';
    fit('gymNoticeBoard').hidden=!fit('gymNoticeBoard').textContent;
    document.body.classList.toggle('vipMode',status.active);
    showDates(status.sinceMs,status.untilMs);cloudActive=status.active;isOwner=status.admin;
    remindVip(status.admin?0:status.untilMs,status.now);
    applyCatalog(status.months||[],status.meals||{});
    if(isOwner&&!fit('ownerPanel').open)vipRequest('list').then(data=>{if(seq===syncGeneration&&isOwner)ownerList(data)}).catch(()=>{});
  }catch{fit('gymNoticeBoard').hidden=true;document.body.classList.remove('vipMode');remindVip(0);applyCatalog([],{});showDates();cloudActive=false;isOwner=false}
  fit('ownerBtn').hidden=!isOwner;
  renderLogo();
  if(!isOwner){fit('ownerPanel').close();fit('vipUsers').replaceChildren();fit('issuedPass').value='';fit('vipExpired').textContent='';fit('vipSoon').textContent=''}
  if(previousPlan!==JSON.stringify(activeMonthObj.data)||previous!==cloudActive||oldChoice!==[...allowedMonths].join()+Object.keys(dietPlans).join()){
    refreshAccess();
    if(previous&&!cloudActive)promptVip('الاشتراك غير متاح. تحقق من الاتصال وتسجيل الدخول أو تواصل مع المدير.');
  }
}
if(managed){
  setInterval(()=>{if(!document.hidden)syncVip()},60000);
  window.addEventListener('online',syncVip);
  window.addEventListener('offline',syncVip);
  window.addEventListener('storage',e=>{if(e.key===offlineKey&&!e.newValue&&!localStorage.getItem(offlineKey))syncVip()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncVip()});
}
const vipKey = 'jimawi.vip.v1';
const routineKey = 'jimawi.routines.v1';
const validToken = value => /^(ABOALI-VIP-2026|JIMAWI-[A-Z0-9]{4})$/.test(value);
const expiryKey='jimawi.vip.until';
function nextMonth(start=new Date()){
  const end=new Date(start);
  const lastDay=new Date(start.getFullYear(),start.getMonth()+2,0).getDate();
  return end.setMonth(start.getMonth()+1,Math.min(start.getDate(),lastDay));
}
// Legacy tokens without an activation date start their first month here.
if(validToken(localStorage.getItem(vipKey)) && !localStorage.getItem(expiryKey)){
  localStorage.setItem(expiryKey,nextMonth());
}
// Keep the original deadline even after manual deactivation or expiry.
const deadlineKey=token=>'jimawi.vip.deadline.'+token;
const currentToken=localStorage.getItem(vipKey);
if(validToken(currentToken)&&!localStorage.getItem(deadlineKey(currentToken))){
  localStorage.setItem(deadlineKey(currentToken),localStorage.getItem(expiryKey));
}
const hasVip = () => managed?cloudActive:validToken(localStorage.getItem(vipKey)) && Date.now()<Number(localStorage.getItem(expiryKey));
function dueSoon(end,now=Date.now()){
  return end>now&&end-now<=86400000;
}
let reminderEnd=0,reminderClock=0;
function remindVip(end,now=Date.now()){
  reminderEnd=end;reminderClock=Date.now()-now;
  const banner=fit('renewNotice');
  banner.hidden=!dueSoon(end,now);
  if(banner.hidden)return;
  const text='اشتراك VIP هينتهي خلال ٢٤ ساعة. اضغط للتجديد مع كابتن أبو علي.';
  if(banner.textContent!==text)banner.textContent=text;
  if(window.Notification?.permission!=='granted'||!navigator.serviceWorker||(managed&&localStorage.pushOwner===logoAccount))return;
  const key='jimawi.reminder.'+(managed?logoAccount:'local');
  if(localStorage.getItem(key)===String(end))return;
  localStorage.setItem(key,end);
  navigator.serviceWorker.ready.then(reg=>{
    if(reminderEnd===end&&dueSoon(end,Date.now()-reminderClock))return reg.showNotification('تذكير اشتراك جيمّاوي',{body:text,tag:key,icon:'logo-192.png',data:{renew:true}});
  }).catch(()=>{if(localStorage.getItem(key)===String(end))localStorage.removeItem(key)});
}
function checkExpiry(){
  if(managed)return;
  remindVip(hasVip()?Number(localStorage.getItem(expiryKey)):0);
  if(!validToken(localStorage.getItem(vipKey)) || hasVip())return;
  localStorage.removeItem(vipKey);
  refreshAccess();
  promptVip('انتهى اشتراك VIP. تمارينك محفوظة، أدخل كودًا جديدًا للتجديد.');
  if(window.Notification?.permission==='granted' && navigator.serviceWorker){
    navigator.serviceWorker.ready.then(reg=>reg.showNotification('انتهى اشتراك جيمّاوي VIP',{
      body:'افتح جيمّاوي لتجديد اشتراك الشهر الجديد.',tag:'jimawi-expiry',icon:'logo-192.png'
    })).catch(()=>{});
  }
}
if(!managed)setInterval(checkExpiry,1000);
window.addEventListener('pageshow',checkExpiry);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkExpiry()});
async function disablePush(){
  if(!localStorage.pushOwner)return;
  const device=await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if(device){
    await device.unsubscribe();
    await vipRequest('unpush',{endpoint:device.endpoint}).catch(()=>{});
  }
  localStorage.removeItem('pushOwner');
}
function pushLabel(){
  fit('notifyVip').textContent=managed&&logoAccount&&localStorage.pushOwner===logoAccount?'إيقاف إشعارات الجهاز':'تفعيل تذكير قبل انتهاء الاشتراك بيوم';
}
fit('notifyVip').onclick=async()=>{
  const button=fit('notifyVip');button.disabled=true;
  try{
    if(managed&&logoAccount&&localStorage.pushOwner===logoAccount){await disablePush();pushLabel();return}
    if(managed&&!logoAccount){button.textContent='سجّل الدخول أولًا';return}
    if(await Notification.requestPermission()!=='granted'){button.textContent='اسمح بالإشعارات من إعدادات المتصفح';return}
    if(!managed){remindVip(reminderEnd,Date.now()-reminderClock);button.textContent='تم تفعيل الإشعارات';return}
    const [{publicKey},reg]=await Promise.all([vipRequest('pushKey'),navigator.serviceWorker.ready]);
    const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    const {endpoint,keys}=sub.toJSON();
    await vipRequest('push',{endpoint,...keys});localStorage.pushOwner=logoAccount;pushLabel();
  }catch{button.textContent='تعذّر التفعيل، اضغط للمحاولة مجددًا'}finally{button.disabled=false}
};
const tokenBox = fit('tokenDialog');
let pendingAction;
function promptVip(reason, action){
  pendingAction=action;
  const active=hasVip();
  fit('tokenTitle').textContent=active?'اشتراك VIP مفعّل':'تفعيل اشتراك VIP';
  fit('tokenForm').hidden=active;
  fit('relock').hidden=managed||!active;
  fit('tokenValue').value='';
  fit('tokenError').textContent='';
  fit('tokenReason').textContent=active?'اشتراكك مفعّل. لتغيير جدولك أو نظامك الغذائي تواصل مع المدير.':reason||'افتح جدولك ونظامك الغذائي وأضف تمارينك الخاصة.';
  const until=managed?null:active?Number(localStorage.getItem(expiryKey)):nextMonth();
  if(!managed)fit('expiryDate').textContent=(active?'ينتهي اشتراكك في ':'لو فعّلت كودًا جديدًا الآن، ينتهي اشتراكك في ')+new Date(until).toLocaleString('ar-EG',{dateStyle:'long',timeStyle:'short'});
  pushLabel();fit('notifyVip').hidden=!window.Notification||!navigator.serviceWorker||(managed&&!window.PushManager);
  if(!tokenBox.open)tokenBox.showModal();
  tokenBox.scrollTop=0;
}
function requireVip(action){
  if(hasVip())action();else promptVip('أدوات تخصيص الجداول متاحة للمشتركين.',action);
}
function refreshAccess(){
  renderLogo();
  if(!hasVip()){
    fit('liftDialog').close();fit('customWorkout').open=false;
  }
  updateBadge();renderMonthTabs();renderDayTabs();renderExercises();renderDietMeals();
}
fit('tokenBadge').onclick=()=>promptVip();
fit('tokenForm').onsubmit=async e=>{
  e.preventDefault();
  const token=fit('tokenValue').value.trim().toUpperCase();
  if(managed){
    try{
      await vipRequest('redeem',{code:token});await syncVip();
      tokenBox.close();refreshAccess();pendingAction?.();
    }catch(error){fit('tokenError').textContent=error.message}
    return;
  }
  if(!validToken(token)){fit('tokenError').textContent='الرمز غير صحيح. تأكد من الصيغة وحاول مرة أخرى.';return;}
  const deadline=Number(localStorage.getItem(deadlineKey(token))??nextMonth());
  if(!(deadline>Date.now())){
    fit('tokenError').textContent='انتهت صلاحية هذا الكود. استخدم كودًا جديدًا للتجديد.';
    return;
  }
  if(!localStorage.getItem(deadlineKey(token)))localStorage.setItem('jimawi.start.'+token,Date.now());
  localStorage.setItem(deadlineKey(token),deadline);
  localStorage.setItem(expiryKey,deadline);
  localStorage.setItem(vipKey,token);tokenBox.close();refreshAccess();pendingAction?.();
};
fit('relock').onclick=()=>{localStorage.removeItem(vipKey);tokenBox.close();refreshAccess();fit('sec-workout').scrollIntoView()};
fit('customWorkout').querySelector('summary').addEventListener('click',e=>{
  if(!hasVip()){e.preventDefault();requireVip(()=>fit('customWorkout').open=true)}
});

// Validate the entire file before committing anything. Only accept known fields.
function normalizeLift(item){
  const text=(key,max,optional=false)=>{
    const value=item[key]??'';
    if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw Error('راجع اسم التمرين والعضلة وطول الحقول.');
    return value.trim();
  };
  const count=(key,max)=>{
    if(!Number.isInteger(item[key])||item[key]<1||item[key]>max)throw Error('قيم المجموعات والعدات والراحة غير صالحة.');
    return item[key];
  };
  const phase=monthConfig.find(p=>p.key===item?.phase);
  if(!phase||typeof item.day!=='string'||!Object.hasOwn(phase.data,item.day)||typeof item.id!=='string'||!/^custom-[a-f0-9-]{36}$/.test(item.id))throw Error('معرّف التمرين أو الجدول غير صالح.');
  const url=text('url',1000,true);
  if(url){
    let link;
    try{link=new URL(url)}catch{}
    if(link?.protocol!=='https:'||link.username||link.password)throw Error('استخدم رابط https صالحًا.');
  }
  return {id:item.id,phase:item.phase,day:item.day,exercise:text('exercise',80),muscle:text('muscle',60),sets:count('sets',50),reps:count('reps',500),rest:count('rest',3600),url,notes:text('notes',700,true)};
}
function loadLifts(){
  try{return JSON.parse(localStorage.getItem(routineKey)||'[]').map(normalizeLift)}
  catch{fit('planNotice').textContent='تعذرت قراءة التمارين المحفوظة.';return []}
}
let lifts=loadLifts();
function commitLifts(next){
  if(!hasVip())throw Error('فعّل الاشتراك أولًا.');
  if(next.length>500)throw Error('الحد الأقصى ٥٠٠ تمرين مخصص.');
  localStorage.setItem(routineKey,JSON.stringify(next));lifts=next;renderExercises();
}
let editingLift;
function editLift(item){
  requireVip(()=>{
    editingLift=item;
    const form=fit('liftForm');form.reset();
    fit('liftError').textContent='';fit('liftTitle').textContent=item?'تعديل التمرين':'إضافة تمرين جديد';
    fit('liftPlace').textContent=`${activeMonthObj.label} · ${activeDay}`;
    if(item)for(const field of form.elements)if(field.name)field.value=item[field.name];
    fit('liftDialog').showModal();form.elements.exercise.focus();
  });
}
fit('newLift').onclick=()=>editLift();
fit('unlockTools').onclick=()=>editLift();
fit('liftForm').onsubmit=e=>{
  e.preventDefault();
  try{
    const fields=Object.fromEntries(new FormData(e.target));
    for(const key of ['sets','reps','rest'])fields[key]=Number(fields[key]);
    const item=normalizeLift({...fields,id:editingLift?.id||'custom-'+crypto.randomUUID(),phase:activeMonthObj.key,day:activeDay});
    commitLifts(editingLift?lifts.map(x=>x.id===item.id?item:x):[...lifts,item]);
    fit('liftDialog').close();fit('planNotice').textContent='تم حفظ التمرين على جهازك.';
    fit(item.id)?.scrollIntoView({block:'center'});
  }catch(error){fit('liftError').textContent=error.message}
};
function removeLift(item){
  if(!hasVip()||!confirm(`حذف ${item.exercise} من هذا اليوم؟`))return;
  commitLifts(lifts.filter(x=>x.id!==item.id));
  doneSet.delete(item.id);delete logsMap[item.id];persistAll();
}
fit('exportLifts').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,exercises:lifts},null,2)],{type:'application/json'}));
  a.download='jimawi-routines.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
fit('importLifts').onclick=()=>requireVip(()=>fit('liftFile').click());
fit('liftFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>5000000)throw Error('حجم الملف أكبر من المسموح.');
    const data=JSON.parse(await file.text());
    if(data?.version!==1||!Array.isArray(data.exercises)||data.exercises.length>500)throw Error('استخدم ملف تمارين جيمّاوي الصحيح.');
    const incoming=data.exercises.map(normalizeLift);
    const merged=new Map(lifts.map(x=>[x.id,x]));
    if(incoming.some(x=>merged.has(x.id))&&!confirm('تحديث التمارين بنفس المعرّف من النسخة المستوردة؟'))return;
    for(const x of incoming)merged.set(x.id,x);
    commitLifts([...merged.values()]);fit('planNotice').textContent=`تم استيراد ${incoming.length} تمرين. باقي التمارين لم تتغير.`;
  }catch(error){fit('planNotice').textContent=error instanceof SyntaxError?'ملف JSON غير صالح.':error.message}
};
function dayGroups(){
  const defaults=activeMonthObj.data[activeDay];
  if(!hasVip())return defaults;
  const extra=lifts.filter(x=>x.phase===activeMonthObj.key&&x.day===activeDay);
  return extra.length?[...defaults,{group:'تماريني المخصصة',items:extra}]:defaults;
}
function actionButton(label,run){
  const btn=document.createElement('button');btn.type='button';btn.textContent=label;btn.onclick=run;return btn;
}
function customInfo(item,box,controls){
  const detail=document.createElement('div');detail.className='liftDetail';
  detail.textContent=`${item.muscle} · ${item.sets} مجموعات × ${item.reps} عدات`;
  box.append(detail);
  if(item.notes){const note=document.createElement('div');note.textContent=item.notes;box.append(note)}
  if(item.url){
    const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='عرض الفيديو أو الصورة ↗';box.append(link);
  }
  controls.append(actionButton('تعديل',()=>editLift(item)),actionButton('حذف',()=>removeLift(item)));
}
function todayKey(){const date=new Date();return [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-')}
function checkDay(){
  const date=todayKey();
  if(localStorage.jimawiSessionDate!==date){
    if(localStorage.jimawiSessionDate){doneSet.clear();localStorage.setItem(STORAGE_KEYS.done,'[]')}
    localStorage.jimawiSessionDate=date;
  }
  fit('sessionDate').textContent=new Date().toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long'});
}
setInterval(()=>{if(localStorage.jimawiSessionDate!==todayKey())renderExercises()},30000);
window.addEventListener('storage',e=>{
  if([vipKey,routineKey,STORAGE_KEYS.done].includes(e.key)){
    lifts=loadLifts();doneSet=new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.done)||'[]'));refreshAccess();
  }
});
function restorePlan(){
  checkExpiry();
  try{
    const [phase,day]=JSON.parse(localStorage.getItem('jimawi.activeDay')||'[]');
    const target=monthConfig.find(x=>x.key===phase);
    if(target&&Object.hasOwn(target.data,day)){activeMonthObj=target;activeDay=day}
  }catch{/* Keep the default schedule if a stored selection is invalid. */}
  refreshAccess();
  const tabs=fit('dayTabs'),active=tabs.querySelector('.active');
  if(active)tabs.scrollLeft=active.getBoundingClientRect().right-tabs.getBoundingClientRect().right;
}
let restDeadline,restLength,restName;
function runRest(seconds,name){
  prepareBell();stopTimer();remainingSec=seconds;restDeadline=Date.now()+seconds*1000;
  if(name){restLength=seconds;restName=name}
  fit('restLabel').textContent=restName;
  fit('restDock').hidden=false;fit('pauseRest').textContent='إيقاف مؤقت';updateTimerText();
  timerInterval=setInterval(()=>{
    remainingSec=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));updateTimerText();
    if(!remainingSec){ringBell();stopTimer();fit('pauseRest').textContent='إعادة';fit('restLabel').textContent='انتهت الراحة ✓'}
  },250);
}
fit('pauseRest').onclick=()=>{
  if(timerInterval){stopTimer();fit('pauseRest').textContent='استئناف'}
  else runRest(remainingSec||restLength);
};
fit('moreRest').onclick=()=>runRest(remainingSec+15);
fit('endRest').onclick=()=>{stopTimer();fit('restDock').hidden=true};

function showDates(start,end){
  const date=t=>new Date(t).toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric'});
  const line=fit('myDates');
  line.hidden=!end;
  line.textContent=end?`${start?'بداية الاشتراك: '+date(start)+' • ':''}${end>Date.now()?'ينتهي':'انتهى'}: ${date(end)}`:'';
  if(managed)fit('expiryDate').textContent=line.textContent;
}
const film=fit('gymFilm'),filmButton=fit('filmToggle');
let motion=localStorage.gymMotion==='on'||(!localStorage.gymMotion&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData);
function playFilm(){
  if(motion&&!document.hidden&&!fit('sportViewer').open&&!fit('guideModal').classList.contains('open'))film.play().catch(()=>{});else film.pause();
}
film.onplay=film.onpause=()=>{
  filmButton.textContent=film.paused?'▶':'Ⅱ';
  filmButton.setAttribute('aria-label',film.paused?'تشغيل فيديو الخلفية':'إيقاف فيديو الخلفية');
};
filmButton.onclick=()=>{motion=film.paused;localStorage.gymMotion=motion?'on':'off';playFilm()};
document.addEventListener('visibilitychange',playFilm);
const filmVisibility=new MutationObserver(playFilm);
filmVisibility.observe(fit('sportViewer'),{attributes:true,attributeFilter:['open']});
filmVisibility.observe(fit('guideModal'),{attributes:true,attributeFilter:['class']});
playFilm();
function gymView(wide){
  document.body.classList.toggle('gymWide',wide);
  fit('wideGym').setAttribute('aria-pressed',String(wide));
  fit('wideGym').textContent=wide?'ملء الشاشة':'عرض الجيم كاملًا';
}
gymView(localStorage.gymView==='wide');
fit('wideGym').onclick=()=>{
  const wide=!document.body.classList.contains('gymWide');
  localStorage.gymView=wide?'wide':'cover';gymView(wide);
};

// Keep one video decoder for the background and advance on completion.
const gymPlaylist=['gymcut3','gymcut1','gymcut2','gym-background'];
let gymIndex=0;
film.loop=false;
film.onended=()=>{
  gymIndex=(gymIndex+1)%gymPlaylist.length;
  film.muted=true;
  film.src=`videos/${gymPlaylist[gymIndex]}.mp4`;
  film.style.objectPosition=gymIndex===3?'19% center':'50% center';
  playFilm();
};
film.style.objectPosition='50% center';
let logoAccount=managed?null:'local';
function renderLogo(){
  const enabled=hasVip()&&!!logoAccount;
  const src=enabled&&localStorage.getItem('jimawi.logo.'+logoAccount);
  fit('logoTools').hidden=!enabled;
  fit('personalLogo').hidden=!src;
  if(src)fit('personalLogo').src=src;
  else fit('personalLogo').removeAttribute('src');
  fit('resetLogo').disabled=!src;
}
fit('chooseLogo').onclick=()=>{if(hasVip())fit('logoFile').click()};
fit('resetLogo').onclick=()=>{
  if(!hasVip())return;
  localStorage.removeItem('jimawi.logo.'+logoAccount);renderLogo();
  fit('logoMessage').textContent='تمت استعادة الشعار الأصلي.';
};
fit('logoFile').onchange=async e=>{
  const file=e.target.files[0],account=logoAccount;e.target.value='';
  if(!file||!hasVip()||!account)return;
  const msg=fit('logoMessage');
  if(file.size>5242880||!['image/jpeg','image/png','image/webp'].includes(file.type)){
    msg.textContent='اختر صورة PNG أو JPG أو WebP حتى ٥ ميجابايت.';return;
  }
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const size=Math.min(image.width,image.height);
    canvas.getContext('2d').drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,128,128);
    if(!hasVip()||account!==logoAccount)return;
    localStorage.setItem('jimawi.logo.'+account,canvas.toDataURL('image/png'));
    renderLogo();msg.textContent='تم تغيير شعارك.';
  }catch{msg.textContent='تعذر حفظ الشعار. جرّب صورة أصغر.'}
  finally{URL.revokeObjectURL(url)}
};
function openRenewal(){
  if(location.hash==='#renewVIP'){
    history.replaceState(null,'',location.pathname+location.search);
    promptVip('للتجديد تواصل مع كابتن أبو علي على واتساب.');
  }
}
window.addEventListener('hashchange',openRenewal);
window.addEventListener('load',openRenewal);
const saveMedia=fit('offlineSave'),offlineState=fit('offlineState');
if(!('serviceWorker' in navigator)){
  saveMedia.disabled=true;offlineState.textContent='افتح الموقع باستخدام HTTPS في متصفح يدعم وضع الأوفلاين';
}else{
  offlineState.textContent=navigator.onLine?'احفظ المحتوى قبل فصل الإنترنت':'بدون إنترنت · المحتوى المحفوظ فقط';
  saveMedia.onclick=async()=>{
    saveMedia.disabled=true;offlineState.textContent='جارٍ تجهيز النسخة…';
    const channel=new MessageChannel();
    let timeout;
    function finish(text){clearTimeout(timeout);offlineState.textContent=text;channel.port1.close();saveMedia.disabled=false}
    function resetTimeout(){clearTimeout(timeout);timeout=setTimeout(()=>finish('لم يكتمل الحفظ، جرّب مرة أخرى'),120000)}
    resetTimeout();
    channel.port1.onmessage=({data:{count,total,done,error}})=>{
      resetTimeout();
      if(error)return finish('تعذّر الحفظ، راجع مساحة الجهاز');
      if(done)return finish(count===total?'الصور والفيديوهات جاهزة بدون نت ✓':`تم حفظ ${count} من ${total}، أعد المحاولة بالإنترنت`);
      offlineState.textContent=`تم حفظ ${count} من ${total}`;
    };
    try{(await navigator.serviceWorker.ready).active.postMessage('save-gym-media',[channel.port2])}
    catch{finish('تعذّر الحفظ، افتح الموقع بالإنترنت أولًا')}
  };
}
function updateNextExercise(){
  const list=fit('workoutList'),filter=fit('pendingOnly');
  const rows=[...list.querySelectorAll('.exercise-item')];
  const next=rows.find(row=>!row.classList.contains('done'));
  if(!next)filter.checked=false;
  filter.disabled=!next;
  for(const row of rows)row.hidden=filter.checked&&row.classList.contains('done');
  let heading;
  for(const item of list.children){
    if(item.classList.contains('group-title')){heading=item;heading.hidden=true}
    if(heading&&item.classList.contains('exercise-item')&&!item.hidden)heading.hidden=false;
  }
  const remaining=rows.filter(row=>!row.classList.contains('done')).length;
  fit('nextLabel').textContent=next?`التمرين التالي · المتبقي ${remaining}`:'اكتملت الجلسة ✓';
  fit('nextName').textContent=next?next.querySelector('strong').textContent:'عاش يا بطل! خلصت كل تمارين اليوم';
  fit('jumpLift').textContent=next?(remaining===rows.length?'ابدأ التمرين':'كمّل تمرينك'):'راجع إنجازك';
  fit('jumpLift').onclick=()=>{
    const target=next||fit('dayHeader');
    target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    next?.querySelector('input[type=checkbox]')?.focus({preventScroll:true});
  };
}
fit('pendingOnly').onchange=updateNextExercise;
function connectionChip(){
  const chip=fit('connectionChip');
  chip.textContent=navigator.onLine?'● متصل':'● بدون إنترنت';
  chip.classList.toggle('offline',!navigator.onLine);
}
connectionChip();
for(const event of ['online','offline'])window.addEventListener(event,()=>{
  connectionChip();
  if(!saveMedia.disabled)offlineState.textContent=navigator.onLine?'الاتصال رجع':'المحتوى المحفوظ فقط';
});
