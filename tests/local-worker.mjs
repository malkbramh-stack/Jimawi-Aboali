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
  console.log('Local Worker: HTML, registration, login and guest privacy passed');
}finally{await app.stop()}
