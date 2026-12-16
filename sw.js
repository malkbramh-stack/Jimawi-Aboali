/*
 * Jimawi-AboAli Service Worker
 * يوفر العمل أوفلاين (Offline-First) للتطبيق.
 * يتطلب سياقًا آمنًا (HTTPS أو http://localhost) ليعمل.
 */
const CACHE_NAME = "jimawi-aboali-offline-v79";
const CACHE_PREFIX = "jimawi-aboali-offline-";
const ASSETS = [
  "./",
  "./dashboard/gym.js", "./dashboard/cards.js", "./dashboard/qrcode.js",
  "./dashboard/request.js", "./dashboard/plan.js", "./dashboard/style.css", "./dashboard/cairo.woff2", "./dashboard/hero.jpg",
  "./sw.js",
  "./manifest.webmanifest",
  "./exercise-media.js",
  "./logo.png",
  "./videos/gym-background-poster.jpg",
  "./logo-192.png",
];

const MEDIA_CACHE='jimawi-aboali-media-v1';
const MEDIA = [
  "videos/gymcut1.mp4","videos/gymcut2.mp4","videos/gymcut3.mp4","videos/gymcut4.mp4",
  "ex-img/10_0.jpg",
  "ex-img/10_1.jpg",
  "ex-img/11_0.jpg",
  "ex-img/11_1.jpg",
  "ex-img/12_0.jpg",
  "ex-img/12_1.jpg",
  "ex-img/13_0.jpg",
  "ex-img/13_1.jpg",
  "ex-img/14_0.jpg",
  "ex-img/14_1.jpg",
  "ex-img/15_0.jpg",
  "ex-img/15_1.jpg",
  "ex-img/16_0.jpg",
  "ex-img/16_1.jpg",
  "ex-img/17_0.jpg",
  "ex-img/17_1.jpg",
  "ex-img/18_0.jpg",
  "ex-img/18_1.jpg",
  "ex-img/19_0.jpg",
  "ex-img/19_1.jpg",
  "ex-img/1_0.jpg",
  "ex-img/1_1.jpg",
  "ex-img/20_0.jpg",
  "ex-img/20_1.jpg",
  "ex-img/21_0.jpg",
  "ex-img/21_1.jpg",
  "ex-img/22_0.jpg",
  "ex-img/22_1.jpg",
  "ex-img/23_0.jpg",
  "ex-img/23_1.jpg",
  "ex-img/24_0.jpg",
  "ex-img/24_1.jpg",
  "ex-img/25_0.jpg",
  "ex-img/25_1.jpg",
  "ex-img/26_0.jpg",
  "ex-img/26_1.jpg",
  "ex-img/27_0.jpg",
  "ex-img/27_1.jpg",
  "ex-img/28_0.jpg",
  "ex-img/28_1.jpg",
  "ex-img/29_0.jpg",
  "ex-img/29_1.jpg",
  "ex-img/2_0.jpg",
  "ex-img/2_1.jpg",
  "ex-img/30_0.jpg",
  "ex-img/30_1.jpg",
  "ex-img/31_0.jpg",
  "ex-img/31_1.jpg",
  "ex-img/32_0.jpg",
  "ex-img/32_1.jpg",
  "ex-img/33_0.jpg",
  "ex-img/33_1.jpg",
  "ex-img/34_0.jpg",
  "ex-img/34_1.jpg",
  "ex-img/35_0.jpg",
  "ex-img/35_1.jpg",
  "ex-img/36_0.jpg",
  "ex-img/36_1.jpg",
  "ex-img/37_0.jpg",
  "ex-img/37_1.jpg",
  "ex-img/38_0.jpg",
  "ex-img/38_1.jpg",
  "ex-img/39_0.jpg",
  "ex-img/39_1.jpg",
  "ex-img/3_0.jpg",
  "ex-img/3_1.jpg",
  "ex-img/40_0.jpg",
  "ex-img/40_1.jpg",
  "ex-img/41_0.jpg",
  "ex-img/41_1.jpg",
  "ex-img/42_0.jpg",
  "ex-img/42_1.jpg",
  "ex-img/43_0.jpg",
  "ex-img/43_1.jpg",
  "ex-img/44_0.jpg",
  "ex-img/44_1.jpg",
  "ex-img/45_0.jpg",
  "ex-img/45_1.jpg",
  "ex-img/46_0.jpg",
  "ex-img/46_1.jpg",
  "ex-img/47_0.jpg",
  "ex-img/47_1.jpg",
  "ex-img/48_0.jpg",
  "ex-img/48_1.jpg",
  "ex-img/49_0.jpg",
  "ex-img/49_1.jpg",
  "ex-img/4_0.jpg",
  "ex-img/4_1.jpg",
  "ex-img/50_0.jpg",
  "ex-img/50_1.jpg",
  "ex-img/51_0.jpg",
  "ex-img/51_1.jpg",
  "ex-img/5_0.jpg",
  "ex-img/5_1.jpg",
  "ex-img/6_0.jpg",
  "ex-img/6_1.jpg",
  "ex-img/7_0.jpg",
  "ex-img/7_1.jpg",
  "ex-img/8_0.jpg",
  "ex-img/8_1.jpg",
  "ex-img/9_0.jpg",
  "ex-img/9_1.jpg",
  "videos/ar10.mp4",
  "videos/ar11.mp4",
  "videos/ar12.mp4",
  "videos/ar2.mp4",
  "videos/ar20.mp4",
  "videos/ar21.mp4",
  "videos/ar31.mp4",
  "videos/ar32.mp4",
  "videos/ar33.mp4",
  "videos/ar34.mp4",
  "videos/ar39.mp4",
  "videos/ar40.mp4",
  "videos/ar43.mp4",
  "videos/ar46.mp4",
  "videos/ar47.mp4",
  "videos/ar48.mp4",
  "videos/ar5.mp4",
  "videos/ar50.mp4",
  "videos/ar8.mp4",
  "videos/ar9.mp4",
  "videos/athlete.mp4",
  "videos/core.mp4",
  "videos/fit1.mp4",
  "videos/fit11.mp4",
  "videos/fit2.mp4",
  "videos/fit5.mp4",
  "videos/fit8.mp4",
  "videos/fit9.mp4",
  "videos/football0.mp4",
  "videos/football1.mp4",
  "videos/football2.mp4",
  "videos/football3.mp4",
  "videos/football4.mp4",
  "videos/football5.mp4",
  "videos/football6.mp4",
  "videos/football7.mp4",
  "videos/football8.mp4",
  "videos/football9.mp4",
  "videos/gym-background.mp4",
  "videos/move0.mp4",
  "videos/move1.mp4",
  "videos/move2.mp4",
  "videos/move3.mp4",
  "videos/move4.mp4",
  "videos/move5.mp4",
  "videos/ropes.mp4",
  "videos/wall.mp4"
];
self.addEventListener('install', event => event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  await cache.addAll(ASSETS.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
  // Small batches keep mobile connections responsive. Optional media failures
  // must not prevent the core workout app from installing.
  // Reuse unchanged media across shell releases instead of downloading it again.
  if(self.location.hostname==="malkbramh-stack.github.io"){await self.skipWaiting();return;}
  const mediaCache=await caches.open(MEDIA_CACHE);
  const previous=await caches.has(CACHE_PREFIX+'v57')?await caches.open(CACHE_PREFIX+'v57'):null;
  const saved=new Set((await mediaCache.keys()).map(req=>req.url));
  const missing=MEDIA.filter(path=>!path.startsWith('ex-img/')&&!saved.has(new URL(path,self.registration.scope).href));
  for(let i=0;i<missing.length;i+=3){
    await Promise.allSettled(missing.slice(i,i+3).map(async path=>{
      const old=await previous?.match(path);
      if(old)await mediaCache.put(path,old);else await mediaCache.add(path);
    }));
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request,scope=self.registration.scope;
  if(req.method!=='GET'||!req.url.startsWith(scope))return;
  const path=new URL(req.url).pathname.slice(new URL(scope).pathname.length);
  const home=path===''||path==='index.html';
  if(!home&&!MEDIA.includes(path)&&!ASSETS.includes('./'+path))return;
  event.respondWith((async()=>{
    const cache=await caches.open(MEDIA.includes(path)?MEDIA_CACHE:CACHE_NAME);
    const key=new URL(home?'./':path,scope).href;
    const hit=await cache.match(key);
    if(!hit){
      const res=await fetch(req);
      if(res.status===200)await cache.put(key,res.clone()).catch(()=>{});
      return res;
    }
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range')||'');
    if(!range||!path.endsWith('.mp4'))return hit;
    const blob=await hit.blob(),start=Number(range[1]);
    const last=Math.min(blob.size-1,range[2]?Number(range[2]):blob.size-1);
    if(last<start)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${blob.size}`}});
    return new Response(blob.slice(start,last+1),{status:206,headers:{
      'Content-Range':`bytes ${start}-${last}/${blob.size}`,'Accept-Ranges':'bytes',
      'Content-Length':String(last-start+1),'Content-Type':'video/mp4'
    }});
  })());
});
self.addEventListener('notificationclick',event=>{
  if(!event.notification.data?.renew)return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('#renewVIP',self.registration.scope).href));
});
self.addEventListener('push',event=>{
  const {notice,stamp,end}=event.data?.json()||{};
  if(notice){
    event.waitUntil(self.registration.showNotification('جيمّاوي',{body:notice,icon:'logo-192.png',tag:'gym-'+stamp}));return;
  }
  if(!Number.isFinite(end)||end<=Date.now())return;
  event.waitUntil(self.registration.showNotification('تذكير اشتراك جيمّاوي',{
    body:'اشتراك VIP هينتهي خلال ٢٤ ساعة. اضغط للتجديد مع كابتن أبو علي.',
    tag:'vip-renew-'+end,icon:'logo-192.png',data:{renew:true}
  }));
});
self.addEventListener('message',event=>{
  if(event.data!=='save-gym-media'||!event.ports[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    const cache=await caches.open(MEDIA_CACHE);
    const saved=new Set((await cache.keys()).map(r=>r.url));
    const missing=MEDIA.filter(path=>!saved.has(new URL(path,self.registration.scope).href));
    let count=MEDIA.length-missing.length;
    for(let i=0;i<missing.length;i+=4){
      const batch=await Promise.allSettled(missing.slice(i,i+4).map(path=>cache.add(path)));
      count+=batch.filter(r=>r.status==='fulfilled').length;
      port.postMessage({count,total:MEDIA.length});
    }
    port.postMessage({count,total:MEDIA.length,done:true});
  })().catch(()=>port.postMessage({done:true,error:true})));
});
