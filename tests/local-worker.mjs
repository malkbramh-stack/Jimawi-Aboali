// Isolated local smoke check, never uses the published database.
import {unstable_dev} from 'wrangler';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const app=await unstable_dev('cloud/worker.mjs',{local:true,persist:false,experimental:{disableExperimentalWarning:true}});
const base=`http://127.0.0.1:${app.port}`;
try{
  assert.equal((await fetch(base+'/')).status,200);
  const post=async fields=>fetch(base+'/api/community',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields)});
  const details={name:'test'+randomUUID().replaceAll('-','').slice(0,10),password:randomUUID()};
  const created=await post({...details,action:'register'});
  assert.equal(created.status,200);assert.equal((await created.json()).me,details.name);
  const login=await post({...details,action:'login'});
  assert.equal(login.status,200);assert.equal((await login.json()).me,details.name);
  const guest=await post({action:'read'});assert.deepEqual((await guest.json()).users,[]);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const member=async fields=>(await fetch(base+'/api/community',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(fields)})).json();
  await member({action:'read'});
  const vip=async fields=>(await fetch(base+"/api/vip",{method:"POST",headers:{Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify(fields)})).json();
  assert.equal((await vip({action:"pushKey"})).publicKey.length,87);
  const {ref}=await vip({action:"card"});assert.equal(ref.length,32);assert.equal((await vip({action:"lookup",code:ref})).name,details.name);
  for(const query of ['',details.name]){
    const result=await member({action:'directory',page:1,query});
    assert.equal(result.page,1);assert.ok(result.users.some(u=>u.name===details.name));
  }
  console.log('Local Worker: HTML, registration, login and guest privacy passed');
}finally{await app.stop()}
