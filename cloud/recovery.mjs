export const recoverySchema=[
  'CREATE TABLE IF NOT EXISTS recovery_mail(id TEXT PRIMARY KEY,email TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS recovery_tokens(id TEXT,kind TEXT,email TEXT,proof TEXT,expires INTEGER,PRIMARY KEY(id,kind))'
];
export async function recover(env,user,p,{random,hash,derive}){
  const q=(sql,...args)=>env.DB.prepare(sql).bind(...args);
  const {action,email,password,code}=p;
  const link=['link','verify'].includes(action);
  const id=(link?user?.name:p.name)?.toLowerCase();
  if(!id||id.length>24||!['link','verify','request','reset'].includes(action))throw Error();
  const kind=link?'link':'reset';
  const account=await q('SELECT salt,digest,email FROM accounts LEFT JOIN recovery_mail USING(id) WHERE id=?',id).first();
  if(link){
    if(!account||typeof password!=='string'||password.length>128||await derive(password,account.salt)!==account.digest||account.email)throw Error();
  }
  if(action==='link'||action==='request'){
    const to=link?email:account?.email;
    if(!link&&!to)return;
    if(typeof to!=='string'||to.length>254||!/^[-a-z0-9._+]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to))throw Error();
    const token=random().slice(0,24),now=Date.now();
    const saved=await q(`INSERT INTO recovery_tokens VALUES(?,?,?,?,?) ON CONFLICT(id,kind) DO UPDATE SET email=excluded.email,proof=excluded.proof,expires=excluded.expires WHERE expires<=?`,id,kind,to,await hash(token),now+600000,now+540000).run();
    if(!saved.meta.changes)return;
    const res=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject:link?'تأكيد بريد جيمّاوي':'استعادة حساب جيمّاوي',text:`رمز ${link?'ربط البريد':'تغيير كلمة المرور'} لحساب @${id} صالح لعشر دقائق. لا تشاركه مع أي شخص.\n${token}`})});
    if(!res.ok&&link)throw Error();
    return;
  }
  if(typeof code!=='string'||!/^[a-f0-9]{24}$/.test(code))throw Error();
  if(!link&&(typeof password!=='string'||password.trim().length<12||password.length>128))throw Error();
  const row=await q('DELETE FROM recovery_tokens WHERE id=? AND kind=? AND proof=? AND expires>? RETURNING email',id,kind,await hash(code),Date.now()).first();
  if(!row)throw Error();
  if(link){await q('INSERT INTO recovery_mail VALUES(?,?)',id,row.email).run();return}
  const salt=random();
  await env.DB.batch([q('UPDATE accounts SET salt=?,digest=? WHERE id=?',salt,await derive(password,salt),id),...['sessions','passkeys','recovery_tokens','push_devices','notice_opt','outbox'].map(table=>q(`DELETE FROM ${table} WHERE id=?`,id))]);
}
