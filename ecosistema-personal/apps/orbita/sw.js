const cacheName='orbita-library-v2-4';
const files=['./','./index.html','./app.js','./metadata.js','./style.css','./manifest.webmanifest','./assets/icon-48.png','./assets/fondo-orbita.jpg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method==='POST' && url.href===new URL('share',self.registration.scope).href){
    e.respondWith((async()=>{
      const form=await e.request.formData();
      const params=new URLSearchParams();
      for(const name of ['title','url','text'])params.set(name,String(form.get(name)||'').slice(0,12000));
      return Response.redirect(new URL('./#'+params.toString(),self.registration.scope).href,303);
    })());
    return;
  }
  if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  if(url.search && e.request.mode==='navigate'){
    e.respondWith(caches.match(new URL('./',self.registration.scope).href).then(r=>r||fetch('./')));
    return;
  }
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{
    if(r.ok && !url.search){
      const copy=r.clone();
      e.waitUntil(caches.open(cacheName).then(c=>c.put(e.request,copy)));
    }
    return r;
  }).catch(()=>caches.match(e.request)));
});
