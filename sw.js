const VERSION='Rev3-008',BASE=new URL('./',self.location.href),PREFIX='scs-repo-cache-'+encodeURIComponent(BASE.pathname)+'-',CACHE=PREFIX+VERSION;
const SHELL=['./index.html','./tournaments/index.html','./scoreboard/index.html','./auth.html?v=Rev3-008','./auth.css?v=Rev3-008','./theme.js?v=Rev3-008','./auth-view.js?v=Rev3-008','./auth.js?v=Rev3-008','./api.js?v=Rev3-008','./scs-icon-192.png','./google-g.svg',...['tournaments','scoreboard'].flatMap(app=>['manifest.json?v=Rev3-008','icon-180.png','icon-192.png','icon-512.png','icon-maskable-512.png'].map(file=>'./'+app+'/'+file))];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&(k.startsWith(PREFIX)||k.startsWith('scs-v3-shell-'))).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))return;
 if(req.mode==='navigate'){const tail=url.pathname.slice(BASE.pathname.length),entry=/^(tournaments|scoreboard)(?:\/|$)/.exec(tail);const fallback=entry?'./'+entry[1]+'/index.html':'./index.html';event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>caches.match(fallback)));return;}
 if(SHELL.some(p=>new URL(p,BASE).href===url.href))event.respondWith(caches.match(req).then(cached=>cached||fetch(req)));
});
