const official='https://jimawi-aboali.yybhhhvv7777.workers.dev/';
let cardSequence=0;
function openCard(title){
  fit('scanVisit')?.remove();
  fit('qrTitle').textContent=title;
  fit('qrInfo').textContent='جارٍ التحميل…';
  for(const id of ['qrActions','qrCanvas','qrLogin'])fit(id).hidden=true;
  if(!fit('qrBox').open)fit('qrBox').showModal();
  return ++cardSequence;
}
function renderQr(canvas,link){
  const qr=qrcode(0,'Q');qr.addData(link);qr.make();
  const size=qr.getModuleCount(),scale=16;
  canvas.width=canvas.height=(size+8)*scale;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
}
function drawCard(link){
  const canvas=fit('qrCanvas');renderQr(canvas,link);
  canvas.hidden=fit('qrActions').hidden=false;
  fit('qrSave').onclick=()=>{const a=document.createElement('a');a.download='jimawi-qr.png';a.href=canvas.toDataURL();a.click()};
  fit('qrCopy').textContent='نسخ الرابط';
  fit('qrCopy').onclick=async()=>{
    try{await navigator.clipboard.writeText(link);fit('qrCopy').textContent='تم النسخ'}catch{prompt('انسخ الرابط',link)}
  };
}
fit('siteQR').onclick=()=>{openCard('رمز الموقع');fit('qrInfo').textContent='امسح الرمز لفتح جيمّاوي';drawCard(official)};
fit('myQR').hidden=!managed;
fit('myQR').onclick=()=>memberQR();
async function memberQR(target,ref){
  const seq=openCard('بطاقة العضوية');
  try{
    const code=ref||(await vipRequest('card',{target})).ref;
    const u=await vipRequest('lookup',{code});
    if(seq!==cardSequence)return;
    const date=t=>new Date(t).toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    const active=u.untilMs>u.now&&!u.blocked;
    const lines=[`${u.display} · @${u.name}`,`اليوم: ${date(u.now)}`,u.blocked?'الحساب موقوف':u.untilMs?(active?'VIP نشط':'انتهى الاشتراك'):'بدون اشتراك نشط'];
    if(u.sinceMs)lines.push('البداية: '+date(u.sinceMs));
    if(u.untilMs)lines.push('النهاية: '+date(u.untilMs));
    if(active&&u.admin){
      const check=actionButton('تأكيد حضور اليوم',async()=>{
        check.disabled=true;
        try{await vipRequest('visit',{code});check.textContent='تم تسجيل الحضور ✓'}catch(err){check.textContent=err.message;check.disabled=false}
      });check.id='scanVisit';fit('qrInfo').after(check);
    }
    if(active){
      lines.push(monthConfig.find(m=>m.key===(u.phase||'m1'))?.label,({bulk:'تضخيم عضلي',cut:'تنشيف',maintain:'ثبات ولياقة'})[u.diet||'bulk']);
      if(u.admin)lines.push(`المتبقي: ${Math.ceil((u.untilMs-u.now)/86400000)} يوم`);
    }
    fit('qrInfo').textContent=lines.join('\n');drawCard(official+'#member='+code);
  }catch(e){
    if(seq!==cardSequence)return;
    fit('qrInfo').textContent=e.message;
    fit('qrLogin').hidden=!e.message.includes('الدخول');
  }
}
fit('qrLogin').onclick=()=>{fit('qrBox').close();fit('joinGym').click();fit('memberSwitch').click()};
function scanLink(){
  const match=location.hash.match(/^#member=([a-f0-9]{32})$/);
  if(managed&&match)memberQR(null,match[1]);
}
window.addEventListener('hashchange',scanLink);scanLink();

const waLink=fit('vipWhats').href;
fit('vipWhats').href=waLink+'?text='+encodeURIComponent('السلام عليكم يا كابتن أبو علي، عايز أشترك في VIP لمدة شهر.');
renderQr(fit('waCanvas'),waLink);
fit('vipScan').onclick=()=>{
  openCard('واتساب كابتن أبو علي');
  fit('qrInfo').textContent='امسح الرمز لفتح محادثة الاشتراك على واتساب.';
  drawCard(waLink);
};
