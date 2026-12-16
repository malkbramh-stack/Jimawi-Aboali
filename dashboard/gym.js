// Shared dialog for short member tasks. Only server responses confer permissions.
const gymDialog=fit('gymDialog'),gymPanel=fit('gymPanel');
const gymDate=t=>new Date(t).toLocaleString('ar-EG',{dateStyle:'short',timeStyle:'short'});
function gymOpen(title){
  fit('gymTitle').textContent=title;gymPanel.replaceChildren();
  if(!gymDialog.open)gymDialog.showModal();gymDialog.scrollTop=0;
}
function gymLine(text,tag='p'){
  const item=document.createElement(tag);item.textContent=text;gymPanel.append(item);return item;
}
function gymButton(label,fn){
  const b=actionButton(label,async()=>{b.disabled=true;try{await fn()}catch(e){alert(e.message)}finally{b.disabled=false}});
  gymPanel.append(b);return b;
}
function gymInput(label,type='text'){
  const item=document.createElement(type==='textarea'?'textarea':'input');
  if(type!=='textarea')item.type=type;
  gymLine(label,'label').append(item);return item;
}
function gymPayment(user){
  gymOpen('تسجيل دفعة · @'+user.name);
  gymLine('سجّل المبلغ بعد استلامه. هذا لا يخصم أموالًا ولا يغيّر مدة الاشتراك.');
  const amount=gymInput('المبلغ بالجنيه المصري','number');amount.min='0.01';amount.step='0.01';
  const method=gymLine('','select');for(const choice of ['كاش','فودافون كاش','إنستاباي'])method.add(new Option(choice,choice));
  const room=crypto.randomUUID();
  gymButton('تأكيد استلام الدفعة',async()=>{
    if(!amount.value||!amount.checkValidity())throw Error('راجع المبلغ');
    await vipRequest('payment',{target:user.id,room,code:String(Math.round(Number(amount.value)*100)),text:method.value});
    gymDialog.close();alert('تم تسجيل الدفعة');
  });
}
function gymPersonal(user){
  gymOpen('جدول خاص · @'+user.name);
  gymLine('اكتب كل يوم في سطر، وافصل التمارين بعلامة |. بحد أقصى ٧ أيام و١٢ تمرينًا لليوم. الخطة الخاصة تحل محل الجدول العادي حتى تستعيده.');
  const plan=gymInput('أيام التمرين','textarea');plan.rows=6;plan.maxLength=6000;
  plan.placeholder='اسكوات | سحب جالس | بار فلات\nدفع | أكتاف بار | سحب عالي';
  if(user.plan)plan.value=JSON.parse(user.plan).map(day=>day.join(' | ')).join('\n');
  const save=async value=>{
    await vipRequest('personal',{target:user.id,plan:value});gymDialog.close();ownerList(await vipRequest('list'));
  };
  gymButton('حفظ الجدول',()=>{if(!plan.value.trim())throw Error('أضف تمرينًا أولًا');return save(plan.value.trim())});
  if(user.plan)gymButton('استعادة الجدول العادي',()=>save(''));
}
async function gymReport(){
  gymOpen('إدارة الجيم');const wait=gymLine('جارٍ تحميل التقرير…');
  try{
    const r=await vipRequest('report');if(!wait.isConnected)return;wait.remove();
    const money=n=>((n||0)/100).toLocaleString('ar-EG')+' ج.م';
    gymLine('المتحصلات · بتوقيت القاهرة','h3');
    gymLine(`اليوم ${money(r.cash.today)}\nآخر ٧ أيام ${money(r.cash.week)}\nالشهر الحالي ${money(r.cash.month)}`,'strong');
    gymLine('حضور اليوم · '+r.visits.length,'h3');gymLine(r.visits.map(x=>`@${x.id} · ${gymDate(x.stamp)}`).join('\n')||'لا يوجد حضور مسجل');
    gymLine('غائبون منذ أسبوع على الأقل','h3');gymLine(r.missing.map(x=>'@'+x.id).join('، ')||'لا يوجد');
    const msg=gymInput('إعلان يظهر للأعضاء داخل الموقع','textarea');msg.maxLength=300;
    gymButton('نشر الإعلان',async()=>{await vipRequest('announce',{text:msg.value});msg.value='';alert('تم نشر الإعلان')});
    gymLine('آخر ٣٠ دفعة','h3');for(const x of r.ledger)gymLine(`${gymDate(x.stamp)} · @${x.id} · ${money(x.amount)} · ${x.method}`);
    gymLine('سجل نشاط الإدارة · آخر ٥٠ عملية','h3');for(const x of r.history)gymLine(`${gymDate(x.stamp)} · @${x.id} · ${x.kind}`);
  }catch(e){wait.textContent=e.message}
}
async function gymDevices(){
  gymOpen('جلسات تسجيل الدخول');const wait=gymLine('جارٍ التحقق…');
  gymLine('إدارة مفاتيح المرور متاحة خلال ٥ دقائق من تسجيل الدخول. استخدم بصمة أو وجه أو رمز قفل الجهاز حسب المتاح.');gymButton('إضافة مفتاح مرور',()=>gymKey('enroll'));gymButton('إزالة مفاتيح المرور',()=>gymKey('clearKeys'));
  try{
    const [{devices},consent]=await Promise.all([vipRequest('sessions'),vipRequest('consent')]);if(!wait.isConnected)return;wait.remove();
    gymLine('للإشعارات فعّل تنبيهات الجهاز من VIP أولًا، ثم اختر استقبال الإعلانات وتنبيهات تسجيل الدخول.');
    gymButton(consent.enabled?'إلغاء إشعارات الإعلانات والدخول':'تفعيل إشعارات الإعلانات والدخول',async()=>{await vipRequest('consent',{code:consent.enabled?'off':'on'});await gymDevices()});
    for(const d of devices){
      gymLine(`${d.label||'متصفح'} ${d.current?'· هذا الجهاز':''}\n${d.created?gymDate(d.created):'جلسة سابقة'} · تنتهي ${gymDate(d.expires)}`);
      if(!d.current&&d.ref)gymButton('إنهاء الجلسة',async()=>{await vipRequest('revoke',{code:d.ref});await gymDevices()});
    }
    gymButton('الخروج من كل الأجهزة',async()=>{
      if(!confirm('إنهاء كل الجلسات بما فيها هذه الجلسة؟'))return;
      await vipRequest('revoke',{code:'all'});forgetPlan();location.reload();
    });
  }catch(e){wait.textContent=e.message}
}
function localKey(kind){return 'gym.'+kind+'.'+(logoAccount||'guest')}
function historyRows(kind){try{return JSON.parse(localStorage.getItem(localKey(kind))||'[]')}catch{return []}}
function storeRows(kind,rows){localStorage.setItem(localKey(kind),JSON.stringify(rows))}
function recordSet(id,name){
  if(!doneSet.has(id))return;
  const now=Date.now(),day=todayKey(),log=logsMap[id]||{},kg=Number(log.kg)||0;
  const rows=historyRows('sets').filter(r=>r.id!==id||r.day!==day);
  const best=Math.max(0,...rows.filter(r=>r.name===name).map(r=>r.kg));
  storeRows('sets',[{id,name,day,now,kg,reps:log.reps||'—'},...rows].slice(0,1500));
  if(kg>best&&best>0)fit('planNotice').textContent=`رقم قياسي جديد · ${name} ${kg} كجم!`;
}
function scores(){
  const rows=historyRows('sets'),days=new Set(rows.map(r=>r.day));
  return {rows,days:days.size,xp:rows.length*10};
}
function showStats(){
  gymOpen('تقدّمك');const {rows,days,xp}=scores();
  gymLine(`${xp} XP   ·   المستوى ${1+Math.floor(xp/250)}   ·   ${days} يوم تدريب`,'strong');
  gymLine(days>=30?'🏆 بطل الشهر':days>=7?'⭐ أسبوع من التمرين':days?'🏅 أول خطوة':'سجّل إتمام تمرين للحصول على أول شارة');
  const today=rows.filter(r=>r.day===todayKey()).length;
  const week=new Set(rows.filter(r=>r.now>Date.now()-7*86400000).map(r=>r.day)).size;
  gymLine(`تحدي اليوم: ${Math.min(5,today)} / ٥ تمارين · آخر ٧ أيام: ${Math.min(3,week)} / ٣ أيام`);
  gymButton('مشاركة إنجاز اليوم',()=>shareTraining(today,xp));
  if(managed)gymButton('الترتيب الاختياري',()=>gymRanking());
  gymLine('الأرقام القياسية · كجم','h3');const records=new Map();
  for(const row of rows)if(row.kg>0)records.set(row.name,Math.max(records.get(row.name)||0,row.kg));
  for(const [name,weight] of records)gymLine(`${name} · ${weight}`);
  gymLine('آخر ٥٠ تمرينًا مسجلًا','h3');
  for(const row of rows.slice(0,50))gymLine(`${gymDate(row.now)} · ${row.name} · ${row.kg||'—'} كجم × ${row.reps}`);
}
async function shareTraining(today,xp){
  const c=document.createElement('canvas');c.width=1080;c.height=1080;const ctx=c.getContext('2d');
  ctx.fillStyle='#12181b';ctx.fillRect(0,0,1080,1080);ctx.textAlign='center';ctx.font='bold 68px sans-serif';ctx.fillStyle='#bafa4a';ctx.fillText('JIMAWI • ABOALI',540,220);
  ctx.fillStyle='white';ctx.fillText(`أنجزت ${today} تمارين اليوم`,540,490);ctx.fillText(`${xp} XP`,540,650);ctx.font='42px sans-serif';ctx.fillText(new Date().toLocaleDateString('ar-EG'),540,870);
  const file=new File([await new Promise(resolve=>c.toBlob(resolve))],'jimawi.png',{type:'image/png'});
  if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file]});
  const link=document.createElement('a');link.download=file.name;link.href=c.toDataURL();link.click();
}
async function gymRanking(code){
  const {rows}=await vipRequest('rank',{code});gymOpen('ترتيب الأعضاء');gymLine('النقاط من سجل هذا الجهاز وغير موثّقة. النشر اختياري ويظهر اسم المستخدم.');
  gymButton('نشر أو تحديث نقاطي',()=>gymRanking(String(scores().xp)));gymButton('إخفاء اسمي',()=>gymRanking('hide'));
  rows.forEach((u,i)=>gymLine(`${i+1} · @${u.id} — ${u.points} XP`));
}
function bodyStats(){
  gymOpen('القياسات والاستشفاء');gymLine('القياسات والصور محفوظة في هذا المتصفح فقط. تجنّب الأجهزة المشتركة.');
  const rows=historyRows('body');const fields={};
  for(const [key,label,max] of [['weight','الوزن (كجم)',500],['height','الطول (سم)',260],['waist','الخصر (سم)',300],['arm','الذراع (سم)',150],['goal','الوزن المستهدف (كجم)',500],['sleep','ساعات النوم',24]]){
    const input=fields[key]=gymInput(label,'number');input.min=0;input.max=max;input.step='0.1';input.value=rows[0]?.[key]??'';
  }
  gymButton('حفظ قياسات اليوم',()=>{
    const entry={day:todayKey()};for(const [key,input] of Object.entries(fields)){
      if(!input.checkValidity()||key==='weight'&&Number(input.value)<=0)throw Error('راجع القياسات وأدخل وزنك');
      entry[key]=input.value;
    }
    storeRows('body',[entry,...rows.filter(r=>r.day!==entry.day)].slice(0,365));bodyStats();
  });
  if(rows.length){
    gymLine('تغيّر الوزن · آخر ١٢ تسجيلًا','h3');const max=Math.max(...rows.map(r=>+r.weight));
    for(const r of rows.slice(0,12)){
      gymLine(`${r.day} · ${r.weight} كجم · نوم ${r.sleep||'—'} س · خصر ${r.waist||'—'} · ذراع ${r.arm||'—'}`);
      const bar=gymLine('','progress');bar.max=max;bar.value=+r.weight;
    }
    if(rows[0].goal)gymLine('الفرق عن الهدف: '+Math.abs(rows[0].goal-rows[0].weight).toFixed(1)+' كجم');
  }
  for(const label of ['قبل','بعد']){
    const file=gymInput('صورة '+label,'file');file.accept='image/*';const key=localKey(label);
    file.onchange=async()=>{
      if(!file.files[0])return;
      try{const img=await createImageBitmap(file.files[0]);const c=document.createElement('canvas'),ratio=Math.min(1,640/Math.max(img.width,img.height));c.width=img.width*ratio;c.height=img.height*ratio;c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();localStorage.setItem(key,c.toDataURL('image/jpeg',.75));bodyStats()}catch{alert('تعذر حفظ الصورة')}
    };
    if(localStorage.getItem(key)){const pic=gymLine('','img');pic.src=localStorage.getItem(key);pic.alt=label;gymButton('حذف الصورة',()=>{localStorage.removeItem(key);bodyStats()})}
  }
  gymButton('مسح القياسات',()=>{if(confirm('مسح سجل القياسات؟')){storeRows('body',[]);bodyStats()}});
}
async function gymBoard(topic='story'){
  gymOpen(topic==='story'?'قصص الأعضاء · ٢٤ ساعة':'التعليقات والردود');const wait=gymLine('جارٍ التحميل…');
  try{
    const {rows}=await vipRequest('board',{url:topic});if(!wait.isConnected)return;wait.remove();
    const text=gymInput('رسالة عامة للأعضاء','textarea');text.maxLength=300;let code;
    const reply=gymLine('');gymButton('نشر',async()=>{await vipRequest('board',{url:topic,text:text.value,code});await gymBoard(topic)});
    for(const row of rows){gymLine(`#${row.seq} @${row.author} · ${gymDate(row.stamp)}${row.parent?' · رد على #'+row.parent:''}\n${row.body}`);
      if(topic!=='story')gymButton('رد',()=>{code=String(row.seq);reply.textContent='رد على @'+row.author;text.focus()});}
  }catch(e){wait.textContent=e.message}
}
let bell;
function prepareBell(){try{bell??=new AudioContext();bell.resume().catch(()=>{})}catch{}}
function ringBell(){
  if(localStorage.quietGym==='1')return;
  navigator.vibrate?.([120,70,120]);
  if(bell){const tone=bell.createOscillator(),volume=bell.createGain();volume.gain.value=.09;tone.frequency.value=770;tone.connect(volume).connect(bell.destination);tone.start();tone.stop(bell.currentTime+.35)}
}
function muscleGuide(){
  gymOpen('اختار العضلة');
  const groups=new Map();
  for(const name of Object.keys(EXERCISE_MEDIA)){
    const category=getExerciseGuide(name).cat;
    if(!groups.has(category))groups.set(category,[]);groups.get(category).push(name);
  }
  const map=document.createElementNS('http://www.w3.org/2000/svg','svg');map.setAttribute('viewBox','0 0 300 260');map.style.cssText='width:100%;max-height:300px;display:block';
  const region=(name,path,x)=>{
    const part=document.createElementNS(map.namespaceURI,'path');part.setAttribute('d',path);part.setAttribute('transform',`translate(${x},0)`);part.setAttribute('fill','var(--accent,#b4f655)');part.setAttribute('stroke','#172021');part.style.cursor='pointer';part.setAttribute('aria-label',name);part.setAttribute('role','button');part.setAttribute('tabindex','0');
    part.onclick=()=>{const names=Object.keys(EXERCISE_MEDIA).filter(k=>name==='الجذع'?/قطنية|بطن|بلانك/.test(k):getExerciseGuide(k).cat.includes(name));gymOpen('تمارين '+name);for(const n of names)gymButton(n,()=>{gymDialog.close();openExerciseGuideModal(n)});gymButton('رجوع للخريطة',muscleGuide)};
    part.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')part.onclick()};map.append(part);
  };
  for(const x of [75,225]){
    const head=document.createElementNS(map.namespaceURI,'circle');head.setAttribute('cx',x);head.setAttribute('cy',20);head.setAttribute('r',16);head.setAttribute('fill','#839098');map.append(head);
    region('أكتاف','M-28 40 Q-50 38 -50 68 L-30 62Z M28 40 Q50 38 50 68 L30 62Z',x);
    region(x===75?'باي':'تراي','M-50 68L-30 62 -47 123 -59 122Z M50 68L30 62 47 123 59 122Z',x);
    region(x===75?'صدر':'ظهر','M-28 40H28L32 65 0 80 -32 65Z',x);
    region(x===75?'الجذع':'ظهر','M-30 68L0 80 30 68 21 122H-21Z',x);
    region('أرجل','M-21 122H21L29 174 10 188 0 143 -10 188 -29 174Z',x);
    region('سمانة','M-29 174L-10 188 -14 246 -26 246Z M29 174L10 188 14 246 26 246Z',x);
  }
  gymPanel.append(map);
  for(const [category,names] of groups){
    gymButton(category,()=>{
      gymOpen(category);gymButton('كل العضلات',muscleGuide);
      for(const name of names)gymButton(name,()=>{gymDialog.close();openExerciseGuideModal(name)});
    });
  }
}
function gymSettings(){
  gymOpen('تفضيلات التمرين');
  const option=(title,key,change)=>{
    const label=gymLine(title,'label'),box=document.createElement('input');box.type='checkbox';box.checked=localStorage[key]==='1';box.onchange=()=>{localStorage[key]=box.checked?'1':'0';change(box.checked)};label.prepend(box);
  };
  option('كتم تنبيه المؤقت والاهتزاز','quietGym',()=>{});
  option('توفير البيانات والبطارية · إيقاف الخلفية والتشغيل التلقائي للريلز','stopAuto',checked=>{motion=!checked;localStorage.gymMotion=motion?'on':'off';playFilm()});
  if(hasVip()){
    gymLine('ألوان VIP');
    for(const [name,value] of [['ليموني',''],['ذهبي','gold'],['سماوي','aqua']])gymButton(name,()=>{localStorage.gymColor=value;document.body.dataset.gymColor=value});
  }
}
document.body.dataset.gymColor=localStorage.gymColor||'';
function budgetMeals(){
  gymOpen('وجبات مصرية حسب ميزانيتك');
  gymLine('اكتب ميزانية الوجبة وعدّل أسعار الحصص حسب منطقتك. الأسعار أمثلة وليست أسعار السوق الحالية.');
  const budget=gymInput('الميزانية بالجنيه','number');budget.value=40;
  const meals=[['فول وعيش بلدي وسلطة',25],['عدس وأرز وخضار',30],['بيض وجبنة قريش وعيش',45],['فراخ وأرز وسلطة',75]];
  const prices=meals.map(([name,value])=>{const field=gymInput(name,'number');field.value=value;return field});
  gymButton('اقترح وجبة',()=>{result.textContent=meals.filter((_,i)=>+prices[i].value>0&&+prices[i].value<=+budget.value).map(([name])=>name).join(' • ')||'لا توجد وجبات بالسعر المحدد'});
  const result=gymLine('','strong');gymLine('بدائل متقاربة في السعرات وليست متساوية في البروتين: ١٠٠ جم أرز مطبوخ ≈ ١٥٠ جم بطاطس مسلوقة، و٣٠ جم شوفان ≈ ٤٠ جم عيش بلدي.');
}
async function gymKey(action){
  async function send(data){
    const res=await apiFetch('/api/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const result=await res.json();if(!res.ok)throw Error(result.message);return result;
  }
  try{
    if(action==='clearKeys'){
      if(confirm('حذف كل مفاتيح المرور من حسابك؟ تأكد من حفظ كلمة المرور أولًا.')){await send({action});alert('تم حذف المفاتيح')}
      return;
    }
    if(!window.PublicKeyCredential?.parseRequestOptionsFromJSON)throw Error('استخدم متصفحًا حديثًا يدعم مفاتيح المرور');
    const {options,ref}=await send({action});const enroll=action==='enroll';
    const credential=enroll?await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)}):await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
    await send({action:enroll?'confirmKey':'confirmLogin',ref,response:credential.toJSON()});
    if(enroll)alert('تم ربط مفتاح المرور');else{forgetPlan();location.reload()}
  }catch(e){alert(e.message)}
}
function recoveryForm(link){
  gymOpen(link?'ربط بريد الاسترجاع':'استعادة الحساب');
  const field=(label,type,autocomplete)=>{
    const el=document.createElement('input');el.placeholder=label;el.type=type;el.autocomplete=autocomplete;el.dir='ltr';el.setAttribute('aria-label',label);gymPanel.append(el);return el;
  };
  const address=field(link?'البريد الإلكتروني':'اسم المستخدم',link?'email':'text',link?'email':'username');
  const password=field(link?'كلمة المرور الحالية':'كلمة جديدة · ١٢ حرفًا على الأقل','password',link?'current-password':'new-password');
  const send=async action=>{
    const data={action,[link?'email':'name']:address.value.trim()};
    if(action!=='request')data.password=password.value;
    if(['verify','reset'].includes(action))data.code=code.value.trim();
    const res=await apiFetch('/api/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    if(!res.ok)throw Error((await res.json()).message);
  };
  gymButton('إرسال رمز التأكيد',async()=>{await send(link?'link':'request');alert('لو البيانات صحيحة والبريد مسجل هيوصلك رمز صالح لعشر دقائق. انتظر دقيقة قبل إعادة الإرسال.')});
  const code=field('رمز البريد','text','one-time-code');
  if(!link)gymLine('تغيير كلمة المرور ينهي كل الجلسات ويحذف مفاتيح المرور واشتراكات الإشعارات.');
  gymButton(link?'تأكيد البريد':'تغيير كلمة المرور',async()=>{await send(link?'verify':'reset');password.value='';gymDialog.close();alert(link?'تم تأكيد البريد':'تم التغيير. سجّل الدخول بكلمة المرور الجديدة.')});
}
