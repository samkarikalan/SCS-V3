const CACHE='scs-v3-shell-0.0.6';
const SHELL=['./','./index.html','./style.css?v=0.0.6','./app.js?v=0.0.6','./tournament.js?v=0.0.6','./scoreboard.js?v=0.0.6','./api.js?v=0.0.6','./auth.js?v=0.0.6','./access.js?v=0.0.6','./database.js?v=0.0.6','./event-setup.js?v=0.0.6','./event-model.js?v=0.0.6','./registration-model.js?v=0.0.6','./registration.js?v=0.0.6','./roster.js?v=0.0.6','./manifest.webmanifest','./icon.svg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('scs-v3-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 if(request.mode==='navigate'){
   event.respondWith(fetch(request).catch(()=>caches.match('./index.html')));return;
 }
 if(SHELL.some(path=>new URL(path,self.registration.scope).href===url.href))
   event.respondWith(caches.match(request).then(cached=>cached||fetch(request)));
});
