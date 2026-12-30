// Never intercept GitHub requests or cache private data.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 if(e.request.mode==='navigate' && e.request.url.startsWith(self.registration.scope)){
 e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>滤见</title><main style="margin:14vh 7%;font:16px/1.7 system-ui"><h1>滤见</h1>当前离线。连接网络后再打开私人日报。<p><a href="./">重试</a></p></main>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})))}
});
