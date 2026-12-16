const CACHE='my-finance-pwa-v10';
const FILES=['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','../icon.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith('/finance/'))return;
  event.respondWith(
    fetch(request).then(response=>{
      if(response&&response.ok){
        const copy=response.clone();
        caches.open(CACHE).then(cache=>cache.put(request,copy)).catch(()=>{});
      }
      return response;
    }).catch(()=>{const offlineUrl=new URL(request.url);offlineUrl.search='';return caches.match(offlineUrl).then(cached=>cached||caches.match(new URL('./index.html',self.registration.scope).href))})
  );
});