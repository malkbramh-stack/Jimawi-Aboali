const test=require('node:test');
const assert=require('node:assert/strict');
const {key,validHandle,validDisplay}=require('../identity.cjs');
test('compare normalized handles without changing stored account names',()=>{
  assert.equal(key('ABO_ALI١٢٣'),key('aboali123'));
  assert.equal(key('أحمد_۲'),key('احمد2'));
  assert.equal(key(' @أحـمد '),key('احمد'));
  assert.notEqual(key('نور1'),key('نور2'));
});
test('validate new handles and display names',()=>{
  for(const name of ['أحمد_23','Ahmed','نور١٢'])assert.ok(validHandle(name));
  for(const name of ['____','abc\u200b','ＡＢＣ'])assert.ok(!validHandle(name));
  assert.ok(validDisplay('أحمد علي'));
  assert.ok(!validDisplay(' @ali'));
  assert.ok(!validDisplay('abc\u202e'));
});
