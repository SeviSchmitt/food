// Offline-Speicher: Fotos aus dem Speicher, alles andere zuerst aus dem Netz
const N='menuapp-2';
self.addEventListener('install',e=>e.waitUntil(caches.open(N).then(c=>c.addAll(['./','app.css','app.js','menus.js'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('menuapp-')&&x!==N).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin)return;
const holen=async()=>{const a=await fetch(r);if(a.ok){const k=a.clone();e.waitUntil(caches.open(N).then(c=>c.put(r,k)))}return a};
e.respondWith(u.pathname.includes('/bilder/')?caches.match(r).then(a=>a||holen()):holen().catch(async()=>(await caches.match(r))||Response.error()))});
