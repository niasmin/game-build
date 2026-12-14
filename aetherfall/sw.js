const key='aetherfall-v10-realism-2'
const root=new URL('./',self.location.href).href
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const res=await fetch(root,{cache:'reload'})
 if(res.ok&&(await res.clone().text()).includes('window.assets='))await (await caches.open(key)).put(root,res)
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 if(e.request.mode!=='navigate'||e.request.url.split('?')[0]!==root)return
 e.respondWith(fetch(e.request).catch(async()=>await (await caches.open(key)).match(root)||Response.error()))
})
