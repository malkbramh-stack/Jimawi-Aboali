// Comparison only; preserve existing account IDs and login spelling.
function key(value){
  return value.normalize('NFKC').toLowerCase().replace(/[٠-٩۰-۹]/gu,c=>String(c.charCodeAt(0)&15))
    .replace(/[أإآٱ]/g,'ا').replace(/[ىی]/g,'ي').replace(/ک/g,'ك')
    .replace(/[\p{M}\p{Cf}\s@._ـ-]/gu,'');
}
function validHandle(name){
  return !!key(name)&&name===name.normalize('NFKC')&&/^[A-Za-z0-9_ء-غف-ي٠-٩۰-۹]+$/u.test(name);
}
function validDisplay(display){
  return typeof display==='string'&&display.trim().length>0&&display.length<=32&&!/[\p{Cc}\p{Cf}@]/u.test(display);
}
module.exports={key,validHandle,validDisplay,owner:'aboali123'};
