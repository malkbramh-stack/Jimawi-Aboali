import {cpSync,mkdirSync,rmSync,lstatSync} from 'node:fs';
import {basename} from 'node:path';
// Rebuild only the generated public directory. Never carry stale files forward.
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist',{recursive:true});
for (const name of ['dashboard/gym.js','dashboard/cards.js','dashboard/qrcode.js','dashboard/site-qr.png','dashboard/plan.js','dashboard/request.js','dashboard/style.css','dashboard/cairo.woff2','dashboard/hero.jpg','dashboard/OFL.txt','sw.js','exercise-media.js','ex-img','videos','logo.png','logo-192.png','manifest.webmanifest','_headers','sitemap.xml','robots.txt']) {
  cpSync(name,'dist/'+name,{recursive:true,filter:src=>{
    const stat=lstatSync(src);
    if(stat.isSymbolicLink())return false;
    if(src===name)return true;
    return stat.isFile()&&/^[\w-]+\.(jpg|png|webp|mp4)$/i.test(basename(src));
  }});
}
import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('index.html','utf8').replace('<html ','<html data-worker ')
  .replace('على الخطة المجانية قد تُحذف الحسابات والرسائل والفيديوهات عند إعادة التشغيل.','هذه النسخة منفصلة عن حسابات المعاينة السابقة.');
// Keep full plans in the Worker bundle, not the public HTML.
const start=html.indexOf('const tableOneSchedule =');
const end=html.indexOf('const foodDatabase =',start);
if(start<0||end<0)throw Error('Missing training data');
const source=html.slice(start,end);
writeFileSync('cloud/catalog.generated.mjs',source+'export {monthConfig,dietPlans};');
const {monthConfig}=await import('./catalog.generated.mjs');
const preview=monthConfig.map(m=>({...m,data:Object.fromEntries(Object.keys(m.data).map(day=>[day,[]]))}));
writeFileSync('dist/index.html',html.slice(0,start)+`const monthConfig=${JSON.stringify(preview)},dietPlans={};\n`+html.slice(end));
