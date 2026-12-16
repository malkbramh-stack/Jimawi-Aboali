const test=require('node:test'),assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('dashboard/request.js','utf8');
const client=fetch=>new Function('fetch',source+';return apiFetch')(fetch);
const post=action=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});
test('overlapping identical operations share one call and independent JSON replies',async()=>{
  let count=0;
  const api=client(async()=>Response.json(++count));
  for(const action of ['read','grant']){
    const replies=await Promise.all(Array.from({length:5},()=>api('/api/test',post(action)).then(r=>r.json())));
    assert.deepEqual(replies,Array(5).fill(count));
  }
  assert.equal(count,2);
});
test('new reads after a change and retries after failure are independent',async()=>{
  let count=0;const api=client(async()=>{if(++count===1)throw Error('offline');return Response.json(count)});
  await assert.rejects(api('/api/test',post('read')));
  await Promise.all(['read','message','read'].map(action=>api('/api/test',post(action))));
  assert.equal(count,4);
});
test('debounce only uses the latest input',async()=>{
  const debounce=new Function(source+';return debounceSearch')();
  const calls=[],search=debounce(text=>calls.push(text),5);
  search('a');search('ab');search('abc');
  await new Promise(resolve=>setTimeout(resolve,30));assert.deepEqual(calls,['abc']);
});
