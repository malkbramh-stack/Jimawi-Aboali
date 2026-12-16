const test=require('node:test');
const assert=require('node:assert/strict');
const policy=require('../policy.cjs');
test('HTTPS for production, preserve path, never redirect submitted forms',()=>{
  const result=policy.transport('http://example.org/home?a=2','GET');
  assert.equal(result.status,308);assert.equal(result.headers.get('Location'),'https://example.org/home?a=2');
  assert.equal(policy.transport('http://example.org/','POST').status,403);
  assert.equal(policy.transport('https://example.org/','GET'),null);
});
test('new password length and legacy account compatibility',()=>{
  assert.equal(policy.passwordOK('register','a'.repeat(11)),false);
  assert.equal(policy.passwordOK('register','a'.repeat(12)),true);
  assert.equal(policy.passwordOK('login','a'.repeat(8)),true);
});
test('per-client request budget resets after 60 seconds',()=>{
  const map=new Map();
  for(let n=0;n<10;n++)assert.ok(policy.permit(map,'one',0));
  assert.equal(policy.permit(map,'one',59999),false);
  assert.ok(policy.permit(map,'two',59999));assert.ok(policy.permit(map,'one',60000));
});
test('route and field rules',()=>{
  assert.ok(policy.validInput('community',{action:'read'}));
  assert.ok(policy.validInput('vip',{action:'assign',target:'member',phase:'m1',diet:'cut'}));
  assert.ok(policy.validInput('team',{action:'score',text:22}));
  assert.equal(policy.validInput('community',{action:'profile',bio:'x'.repeat(131)}),false);
  assert.equal(policy.validInput('team',null),false);
});
test('private account fields excluded from directory and guest responses',()=>{
  const a={name:'member',messages:['own']},b={name:'friend',digest:'private',messages:['private'],inbox:['private'],profile:{name:'friend',extra:'private'},hideLikes:true,like:['private']};
  const view=policy.communityView(a,[a,b],[],()=>false);
  assert.deepEqual(view.messages,['own']);assert.equal(JSON.stringify(view).includes('private'),false);
  assert.deepEqual(policy.communityView(null,[a,b],[],()=>false).users,[]);
});
test('directory slices pages without private fields',()=>{
  const page=policy.directoryPage(Array.from({length:13},(_,i)=>({name:String(i),messages:['private']})),1);
  assert.equal(page.users.length,12);assert.ok(page.more);assert.ok(!JSON.stringify(page).includes('private'));
  assert.equal(policy.normalizeSearch('@أحمد'),'احمد');
});
