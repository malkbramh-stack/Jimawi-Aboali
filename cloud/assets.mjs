import {cpSync,mkdirSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
for (const name of ['index.html','dashboard','sw.js','exercise-media.js','ex-img','videos','logo.png','logo-192.png','manifest.webmanifest','_headers','sitemap.xml','robots.txt']) {
  cpSync(name,'dist/'+name,{recursive:true});
}
import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('index.html','utf8').replace('<html ','<html data-worker ')
  .replace('على الخطة المجانية قد تُحذف الحسابات والرسائل والفيديوهات عند إعادة التشغيل.','هذه النسخة منفصلة عن حسابات المعاينة السابقة.');
writeFileSync('dist/index.html',html);
