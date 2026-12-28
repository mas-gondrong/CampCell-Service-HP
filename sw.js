const CACHE_NAME = "campcell-v29";
const APP_FILES = ["./","./index.html","./booking.html","./gallery.html","./contact.html","./style.css","./style.css?v=28","./hero-background.css","./pages.css","./pages.css?v=2","./home-enhancements.css","./home-enhancements.css?v=22","./admin.css","./admin.css?v=25","./app.js","./app.js?v=26","./gallery.js","./gallery.js?v=25","./admin.js","./admin.js?v=25","./firebase-config.js","./manifest.json","./icon.svg","./service.png","./banner.jpg","./og-image.jpg","./admin.html"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(APP_FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch", event => {
 const req=event.request, url=new URL(req.url);
 if(req.method!=="GET" || url.origin!==self.location.origin) return;
 event.respondWith(fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE_NAME).then(c=>c.put(req,copy));}return res;}).catch(async()=>await caches.match(req)||await caches.match("./index.html")));
});
