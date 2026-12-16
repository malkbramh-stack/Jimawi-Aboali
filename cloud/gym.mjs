const DAY=86400000;
export const gymSchema=[
  'CREATE TABLE IF NOT EXISTS notice_opt(id TEXT PRIMARY KEY)',
  'CREATE TABLE IF NOT EXISTS outbox(endpoint TEXT,id TEXT,stamp INTEGER,body TEXT,tries INTEGER DEFAULT 0,PRIMARY KEY(endpoint,stamp))',
  'CREATE INDEX IF NOT EXISTS outbox_time ON outbox(stamp)',
  'CREATE TABLE IF NOT EXISTS visits(id TEXT,day TEXT,stamp INTEGER,PRIMARY KEY(id,day))',
  'CREATE INDEX IF NOT EXISTS visit_time ON visits(stamp)',
  'CREATE TABLE IF NOT EXISTS payments(ref TEXT PRIMARY KEY,id TEXT,amount INTEGER,method TEXT,day TEXT,stamp INTEGER)',
  'CREATE INDEX IF NOT EXISTS payments_day ON payments(day)',
  'CREATE TABLE IF NOT EXISTS freezes(id TEXT PRIMARY KEY,remaining INTEGER)',
  'CREATE TABLE IF NOT EXISTS personal(id TEXT PRIMARY KEY,plan TEXT)',
  'CREATE TABLE IF NOT EXISTS activity(seq INTEGER PRIMARY KEY,id TEXT,kind TEXT,stamp INTEGER)',
  'CREATE TABLE IF NOT EXISTS devices(digest TEXT PRIMARY KEY,label TEXT,created INTEGER,ref TEXT UNIQUE)',
  'CREATE TABLE IF NOT EXISTS notices(stamp INTEGER PRIMARY KEY,body TEXT)',
  'CREATE TABLE IF NOT EXISTS board(seq INTEGER PRIMARY KEY,author TEXT,topic TEXT,body TEXT,stamp INTEGER,parent INTEGER)',
  'CREATE INDEX IF NOT EXISTS board_time ON board(topic,stamp)',
  'CREATE TABLE IF NOT EXISTS ranking(id TEXT PRIMARY KEY,points INTEGER,stamp INTEGER)',
  `CREATE TRIGGER IF NOT EXISTS log_plan AFTER UPDATE ON plans BEGIN INSERT INTO activity(id,kind,stamp) VALUES(NEW.id,CASE WHEN NEW.blocked=1 THEN 'حظر' WHEN OLD.blocked=1 THEN 'فك الحظر' WHEN NEW.untilMs=0 THEN 'إيقاف' ELSE 'تعديل الاشتراك' END,unixepoch()*1000); END`,
  `CREATE TRIGGER IF NOT EXISTS log_start AFTER INSERT ON plans BEGIN INSERT INTO activity(id,kind,stamp) VALUES(NEW.id,CASE WHEN NEW.blocked=1 THEN 'حظر' ELSE 'تفعيل' END,unixepoch()*1000); END`,
  `CREATE TRIGGER IF NOT EXISTS log_assignment AFTER INSERT ON assignments BEGIN INSERT INTO activity(id,kind,stamp) VALUES(NEW.id,'تخصيص جدول ونظام',unixepoch()*1000); END`,
  `CREATE TRIGGER IF NOT EXISTS clean_device AFTER DELETE ON sessions BEGIN DELETE FROM devices WHERE digest=OLD.digest; END`
];
const dayKey=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo'}).format(t);
export async function gym(db,id,admin,p,now,session){
  const {action,target,code,text,url,room}=p;
  const q=(sql,...values)=>db.prepare(sql).bind(...values);
  const error=message=>({message});
  const audit=(kind,who=target)=>q('INSERT INTO activity(id,kind,stamp) VALUES(?,?,?)',who,kind,now);
  if(action==='consent'){
    if(code==='on')await q('INSERT OR IGNORE INTO notice_opt VALUES(?)',id).run();
    else if(code==='off')await db.batch([q('DELETE FROM notice_opt WHERE id=?',id),q('DELETE FROM outbox WHERE id=?',id)]);
    return {enabled:!!await q('SELECT 1 FROM notice_opt WHERE id=?',id).first()};
  }
  if(action==='sessions'){
    const {results}=await q(`SELECT ref,label,created,expires,sessions.digest=? AS current FROM sessions LEFT JOIN devices USING(digest) WHERE id=? AND expires>? ORDER BY expires DESC`,session,id,now).all();
    return {devices:results};
  }
  if(action==='revoke'){
    if(code==='all')await q('DELETE FROM sessions WHERE id=?',id).run();
    else if(code)await q('DELETE FROM sessions WHERE id=? AND digest IN (SELECT digest FROM devices WHERE ref=?)',id,code).run();
    else return error('اختر جهازًا');
    return {ok:true};
  }
  if(action==='rank'){
    if(code==='hide')await q('DELETE FROM ranking WHERE id=?',id).run();
    else if(code!==undefined){
      if(!/^\d{1,6}$/.test(code))return error('نقاط غير صالحة');
      await q('INSERT OR REPLACE INTO ranking VALUES(?,?,?)',id,+code,now).run();
    }
    return {rows:(await q('SELECT id,points FROM ranking ORDER BY points DESC,stamp LIMIT 30').all()).results};
  }
  if(action==='board'){
    if(!url||!(url==='story'||/^videos\/[\w-]+\.mp4$/.test(url)||url.startsWith('https://')))return error('اختر فيديو');
    const min=url==='story'?now-DAY:0;
    if(text!==undefined){
      if(!text.trim())return error('اكتب رسالة');
      if(code&&!await q('SELECT 1 FROM board WHERE seq=? AND topic=? AND stamp>?',code,url,min).first())return error('التعليق غير متاح');
      const result=await q(`INSERT INTO board(author,topic,body,stamp,parent) SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM board WHERE author=? AND topic=? AND stamp>?)`,id,url,text.trim(),now,code||null,id,url,now-3000).run();
      if(!result.meta.changes)return error('انتظر ثواني قبل النشر مجددًا');
    }
    return {rows:(await q('SELECT seq,author,body,stamp,parent FROM board WHERE topic=? AND stamp>? ORDER BY stamp DESC LIMIT 50',url,min).all()).results};
  }
  if(!admin)return error('المدير فقط');
  const day=dayKey(now);
  if(action==='report'){
    const week=dayKey(now-6*DAY),month=day.slice(0,7)+'-01';
    const [cash,visits,history,missing,ledger]=await db.batch([
      q(`SELECT SUM(CASE WHEN day=? THEN amount ELSE 0 END) today,SUM(CASE WHEN day>=? THEN amount ELSE 0 END) week,SUM(CASE WHEN day>=? THEN amount ELSE 0 END) month FROM payments WHERE day>=?`,day,week,month,week<month?week:month),
      q('SELECT id,stamp FROM visits WHERE day=? ORDER BY stamp DESC',day),
      q('SELECT id,kind,stamp FROM activity ORDER BY seq DESC LIMIT 50'),
      q(`SELECT id FROM plans WHERE blocked=0 AND untilMs>? AND sinceMs<=? AND NOT EXISTS(SELECT 1 FROM visits WHERE visits.id=plans.id AND stamp>?)`,now,now-7*DAY,now-7*DAY),
      q('SELECT id,amount,method,stamp FROM payments ORDER BY stamp DESC LIMIT 30')]);
    return {cash:cash.results[0],visits:visits.results,history:history.results,missing:missing.results,ledger:ledger.results};
  }
  if(action==='announce'&&text?.trim()){
    await db.batch([q('INSERT INTO notices VALUES(?,?)',now,text.trim()),q('INSERT OR IGNORE INTO outbox(endpoint,id,stamp,body) SELECT endpoint,id,?,? FROM push_devices JOIN notice_opt USING(id) LEFT JOIN plans USING(id) WHERE COALESCE(blocked,0)=0',now,text.trim()),audit('إعلان للأعضاء',id)]);return {ok:true};
  }
  if(action==='visit'&&code){
    const r=await q(`INSERT OR IGNORE INTO visits SELECT id,?,? FROM member_cards JOIN plans USING(id) WHERE ref=? AND blocked=0 AND untilMs>?`,day,now,code,now).run();
    return r.meta.changes?{ok:true}:error('الحضور مسجل اليوم أو الاشتراك غير نشط');
  }
  if(!target||!await q('SELECT 1 FROM accounts WHERE id=?',target).first())return error('اختر مشتركًا');
  if(action==='payment'&&['كاش','فودافون كاش','إنستاباي'].includes(text)&&/^\d{1,8}$/.test(code)&&+code>0&&/^[a-f0-9-]{36}$/.test(room)){
    await db.batch([q('INSERT INTO payments VALUES(?,?,?,?,?,?)',room,target,+code,text,day,now),audit(`استلام ${+code/100} ج.م · ${text}`)]);return {ok:true};
  }
  if(action==='freeze'){
    const [r]=await db.batch([q('INSERT OR IGNORE INTO freezes SELECT id,untilMs-? FROM plans WHERE id=? AND untilMs>? AND blocked=0',now,target,now),q('UPDATE plans SET untilMs=0 WHERE id=? AND EXISTS(SELECT 1 FROM freezes WHERE id=?)',target,target),audit('طلب تجميد')]);
    return r.meta.changes?{ok:true}:error('لا يوجد اشتراك نشط');
  }
  if(action==='resume'){
    const [r]=await db.batch([q('UPDATE plans SET untilMs=?+(SELECT remaining FROM freezes WHERE id=?) WHERE id=? AND EXISTS(SELECT 1 FROM freezes WHERE id=?)',now,target,target,target),q('DELETE FROM freezes WHERE id=?',target),audit('طلب استئناف')]);
    return r.meta.changes?{ok:true}:error('الاشتراك غير مجمد');
  }
  if(action==='personal'&&typeof p.plan==='string'){
    if(!p.plan){await db.batch([q('DELETE FROM personal WHERE id=?',target),audit('استعادة الجدول')]);return {ok:true}}
    const days=p.plan.trim().split('\n').map(line=>line.split('|').map(e=>e.trim()));
    if(days.length>7||days.some(items=>items.length>12||items.some(x=>!x||x.length>70||/[<>]/.test(x))))return error('راجع أسماء التمارين، ٧ أيام و١٢ تمرينًا يوميًا بحد أقصى');
    await db.batch([q('INSERT OR REPLACE INTO personal VALUES(?,?)',target,JSON.stringify(days)),audit('حفظ خطة خاصة')]);return {ok:true};
  }
  return error('راجع البيانات');
}
