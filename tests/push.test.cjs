const test=require('node:test'),assert=require('node:assert/strict');
test('scheduled reminder is encrypted and queued once per expiry',async t=>{
  const {configure,dispatch}=await import('../cloud/push.mjs');
  const sql=new(require('node:sqlite').DatabaseSync)(':memory:');
  sql.exec(`CREATE TABLE push_config(slot INTEGER PRIMARY KEY,publicKey TEXT,privateKey TEXT);
    CREATE TABLE push_devices(endpoint TEXT PRIMARY KEY,id TEXT,p256dh TEXT,auth TEXT,sent INTEGER DEFAULT 0,retryAt INTEGER DEFAULT 0);
    CREATE TABLE plans(id TEXT PRIMARY KEY,blocked INTEGER,untilMs INTEGER);`);
  const db={prepare(query){const q=sql.prepare(query);return {first:()=>q.get(),bind(...args){return {run:()=>({meta:q.run(...args)}),all:()=>({results:q.all(...args)})}}}}};
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const p256dh=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url');
  const auth=require('node:crypto').randomBytes(16).toString('base64url');
  const now=Date.now();sql.prepare('INSERT INTO plans VALUES(?,?,?)').run('test',0,now+86400000);
  await configure(db,'test',{action:'push',endpoint:'https://fcm.googleapis.com/fake',auth,p256dh});
  let sent=0;t.mock.method(global,'fetch',async(_,init)=>{if(init.body)sent++;return new Response(null,{status:201})});
  await dispatch(db,now-1);assert.equal(sent,0);
  await dispatch(db,now);await dispatch(db,now+300000);assert.equal(sent,1);sql.close();
});
