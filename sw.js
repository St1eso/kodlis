const VERSION='kodlis-v6-20261215-1';
const RUNTIME='kodlis-python-0.29.2';
const BASE=new URL('./',self.location.href).href;
const ASSETS=['./','./index.html','./styles.css','./program.css','./workshop.css','./app.js','./app.js?v=6','./supabase-client.js','./icons.js','./state.js','./state.js?v=6','./program-state.js','./program-ui.js','./workshop.js','./workshop.js?v=5','./workshop-state.js','./terminal-engine.js','./runtime.js','./python-worker.js','./manifest.webmanifest','./assets/icon.svg','./assets/icon-192.png','./data/python-core.json','./data/python-advanced.json','./data/python-deep.json','./data/cyber.json','./data/cyber-deep.json','./data/program.json','./data/workshop-tools.json','./data/workshop-learning.json','./data/terminal-missions.json','./resources/kodlis-lab-starter.zip','./resources/workshop-labs.zip','./extra.js','./extra.js?v=6','./extra-state.js','./extra-state.js?v=5','./extra.css','./extra.css?v=5','./cube-model.js','./data/extra-books.json','./data/course-cards.json','./data/course-cubing.json','./data/cube-buying.json','./syntax.js','./syntax.js?v=5','./syntax.css','./syntax.css?v=5','./editor-highlight.js','./editor-highlight.js?v=5','./puzzle-models.js','./puzzle-models.js?v=5','./hobby-workshop.js','./hobby-workshop.js?v=6','./hobby-workshop-state.js','./hobby-workshop-state.js?v=5','./hobby-workshop.css','./hobby-workshop.css?v=5','./data/hobby-workshops.json','./program-ui.js?v=6','./roadmap-ui.js?v=6','./card-buying-ui.js?v=6','./roadmap.css?v=6','./card-buying.css?v=6','./data/roadmap.json?v=6','./data/program.json?v=6','./data/course-cards.json?v=6','./data/course-2x2.json','./data/course-pyraminx.json','./data/card-buying.json','./data/exam-courses.json','./data/hobby-workshops.json','./data/terminal-missions.json','./data/workshop-learning.json','./data/workshop-tools.json'].map(path=>new URL(path,BASE).href);
self.addEventListener('install',event=>{event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('kodlis-')&&key!==VERSION&&key!==RUNTIME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url),local=url.origin===self.location.origin;
 if(url.origin==='https://cdn.jsdelivr.net'&&url.pathname.startsWith('/pyodide/v0.29.2/full/')){
  event.respondWith(caches.open(RUNTIME).then(async cache=>{const cached=await cache.match(event.request);if(cached)return cached;const response=await fetch(event.request);if(response.ok)try{await cache.put(event.request,response.clone());}catch{}return response;}));return;
 }
 if(!local)return;
 if(event.request.mode==='navigate'){
  event.respondWith(fetch(event.request).catch(()=>caches.open(VERSION).then(cache=>cache.match(new URL('./index.html',BASE).href))));return;
 }
 if(ASSETS.includes(url.href))event.respondWith(caches.open(VERSION).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});
