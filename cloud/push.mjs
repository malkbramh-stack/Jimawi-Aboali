import {buildPushPayload} from '@block65/webcrypto-web-push';
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
async function keys(db){
  const read=()=>db.prepare('SELECT publicKey,privateKey FROM push_config WHERE slot=1').first();
  let pair=await read();
  if(!pair){
    const generated=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const pub=encode(new Uint8Array(await crypto.subtle.exportKey('raw',generated.publicKey)));
    const priv=await crypto.subtle.exportKey('jwk',generated.privateKey);
    await db.prepare('INSERT OR IGNORE INTO push_config VALUES(1,?,?)').bind(pub,priv.d).run();
    pair=await read();
  }
  return {...pair,subject:'https://jimawi-aboali.yybhhhvv7777.workers.dev/'};
}
export async function configure(db,id,params){
  if(params.action==='pushKey')return {publicKey:(await keys(db)).publicKey};
  const {endpoint,p256dh,auth}=params;
  if(typeof endpoint!=='string'||endpoint.length>2048||!/^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com|(?:[\w-]+\.)?web\.push\.apple\.com)\/[^\s#]+$/.test(endpoint))return null;
  if(params.action==='unpush'){
    await db.prepare('DELETE FROM push_devices WHERE endpoint=? AND id=?').bind(endpoint,id).run();return {ok:true};
  }
  if(!/^[\w-]{87}$/.test(p256dh)||!/^[\w-]{22}$/.test(auth))return null;
  await db.prepare(`INSERT INTO push_devices(endpoint,id,p256dh,auth) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET id=excluded.id,p256dh=excluded.p256dh,auth=excluded.auth,sent=CASE WHEN id=excluded.id THEN sent ELSE 0 END`).bind(endpoint,id,p256dh,auth).run();
  return {ok:true};
}
export async function dispatch(db,now=Date.now()){
  const {results}=await db.prepare(`SELECT endpoint,id,p256dh,auth,untilMs FROM push_devices JOIN plans USING(id)
    WHERE blocked=0 AND untilMs>? AND untilMs<=? AND sent<>untilMs AND retryAt<=? ORDER BY untilMs LIMIT 12`).bind(now,now+86400000,now).all();
  if(!results.length)return;
  const vapid=await keys(db);
  for(const {endpoint,id,p256dh,auth,untilMs} of results){
    const lock=await db.prepare('UPDATE push_devices SET retryAt=? WHERE endpoint=? AND id=? AND retryAt<=? AND sent<>?').bind(now+900000,endpoint,id,now,untilMs).run();
    if(!lock.meta.changes)continue;
    try{
      const payload=await buildPushPayload({data:JSON.stringify({end:untilMs}),options:{ttl:Math.min(3600,Math.ceil((untilMs-now)/1000))}},{endpoint,expirationTime:null,keys:{p256dh,auth}},vapid);
      const res=await fetch(endpoint,{...payload,redirect:'error',signal:AbortSignal.timeout(5000)});
      if(res.ok)await db.prepare('UPDATE push_devices SET sent=?,retryAt=0 WHERE endpoint=? AND id=?').bind(untilMs,endpoint,id).run();
      else if([404,410].includes(res.status))await db.prepare('DELETE FROM push_devices WHERE endpoint=? AND id=?').bind(endpoint,id).run();
    }catch{/* retry after the lease expires */}
  }
}

// Announcements require separate consent; renewal-only registrations stay private.
export async function sendNotices(db){
  const {results}=await db.prepare(`SELECT q.endpoint,q.stamp,q.body,p.auth,p.p256dh FROM outbox q JOIN push_devices p ON p.id=q.id AND p.endpoint=q.endpoint WHERE q.stamp>? AND q.tries<3 ORDER BY q.stamp LIMIT 10`).bind(Date.now()-86400000).all();
  if(!results.length)return;
  const vapid=await keys(db);
  for(const {endpoint,stamp,body,auth,p256dh} of results){
    const mark=await db.prepare('UPDATE outbox SET tries=tries+1 WHERE endpoint=? AND stamp=?').bind(endpoint,stamp).run();
    if(!mark.meta.changes)continue;
    try{
      const payload=await buildPushPayload({data:JSON.stringify({notice:body,stamp}),options:{ttl:3600}},{endpoint,expirationTime:null,keys:{auth,p256dh}},vapid);
      const res=await fetch(endpoint,{...payload,redirect:'error',signal:AbortSignal.timeout(5000)});
      if(res.ok||[404,410].includes(res.status))await db.prepare('DELETE FROM outbox WHERE endpoint=? AND stamp=?').bind(endpoint,stamp).run();
    }catch{/* bounded retry by scheduled worker */}
  }
}
