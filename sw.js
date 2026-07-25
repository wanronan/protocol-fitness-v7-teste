const CACHE='protocol-fitness-v7-2-1';
const ASSETS=[
  './','./index.html','./css/app.css','./js/supabase-lite.js','./js/supabase-config.js','./js/data.js','./js/app.js','./manifest.json',
  './assets/icons/protocol-fitness-logo.png','./assets/icons/icon-192.png','./assets/icons/icon-512.png',
  './assets/covers/quadriceps-card-v3.png','./assets/covers/push-card-v3.png','./assets/covers/posterior-card-v3.png','./assets/covers/pull-card-v3.png','./assets/covers/completo-card-v3.png'
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  event.respondWith(fetch(event.request).then(response=>{
    const copy=response.clone();
    caches.open(CACHE).then(cache=>cache.put(event.request,copy));
    return response;
  }).catch(()=>caches.match(event.request).then(response=>response||caches.match('./index.html'))));
});
