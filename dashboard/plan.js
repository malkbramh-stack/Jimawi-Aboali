// Local entitlement only. There is no remote subscription or cross-device state.
const fit = id => document.getElementById(id);
const vipKey = 'jimawi.vip.v1';
const routineKey = 'jimawi.routines.v1';
const validToken = value => /^(ABOALI-VIP-2026|JIMAWI-[A-Z0-9]{4})$/.test(value);
const hasVip = () => validToken(localStorage.getItem(vipKey));
const tokenBox = fit('tokenDialog');
let pendingAction;
function promptVip(reason, action){
  pendingAction=action;
  const active=hasVip();
  fit('tokenTitle').textContent=active?'اشتراك VIP مفعّل':'تفعيل اشتراك VIP';
  fit('tokenForm').hidden=active;
  fit('relock').hidden=!active;
  fit('tokenValue').value='';
  fit('tokenError').textContent='';
  fit('tokenReason').textContent=active?'كل الشهور وأدوات التخصيص متاحة على هذا الجهاز.':reason||'الشهر الأول مجاني. افتح باقي الشهور وأضف تمارينك الخاصة.';
  tokenBox.showModal();
  if(!active)fit('tokenValue').focus();
}
function requireVip(action){
  if(hasVip())action();else promptVip('أدوات تخصيص الجداول متاحة للمشتركين.',action);
}
function refreshAccess(){
  if(!hasVip()){
    if(activeMonthObj!==monthConfig[0]){
      activeMonthObj=monthConfig[0];activeDay=Object.keys(activeMonthObj.data)[0];
    }
    fit('liftDialog').close();fit('customWorkout').open=false;
  }
  updateBadge();renderMonthTabs();renderDayTabs();renderExercises();
}
fit('tokenBadge').onclick=()=>promptVip();
fit('tokenForm').onsubmit=e=>{
  e.preventDefault();
  const token=fit('tokenValue').value.trim().toUpperCase();
  if(!validToken(token)){fit('tokenError').textContent='الرمز غير صحيح. تأكد من الصيغة وحاول مرة أخرى.';return;}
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
  stopTimer();remainingSec=seconds;restDeadline=Date.now()+seconds*1000;
  if(name){restLength=seconds;restName=name}
  fit('restLabel').textContent=restName;
  fit('restDock').hidden=false;fit('pauseRest').textContent='إيقاف مؤقت';updateTimerText();
  timerInterval=setInterval(()=>{
    remainingSec=Math.max(0,Math.ceil((restDeadline-Date.now())/1000));updateTimerText();
    if(!remainingSec){stopTimer();fit('pauseRest').textContent='إعادة';fit('restLabel').textContent='انتهت الراحة ✓'}
  },250);
}
fit('pauseRest').onclick=()=>{
  if(timerInterval){stopTimer();fit('pauseRest').textContent='استئناف'}
  else runRest(remainingSec||restLength);
};
fit('moreRest').onclick=()=>runRest(remainingSec+15);
fit('endRest').onclick=()=>{stopTimer();fit('restDock').hidden=true};
