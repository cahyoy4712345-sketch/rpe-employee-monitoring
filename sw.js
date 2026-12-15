'use strict';
const CACHE='rpe-public-pwa-v2';
const root=self.registration.scope;
const index=new URL('index.html',root).href;
const data=new URL('data-public.json',root).href;
const assets=['./','./index.html','./manifest.webmanifest','./icon-192.svg','./icon-512.svg'].map(x=>new URL(x,root).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(assets);try{const r=await fetch(data,{cache:'no-store'});if(r.ok)await c.put(data,r);}catch(e){}await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('rpe-public-pwa-')&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
async function networkFirst(request,key,markOffline){const c=await caches.open(CACHE);try{const r=await fetch(request,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);await c.put(key,r.clone());return r;}catch(e){const r=await c.match(key);if(!r)return new Response('Data belum tersedia offline. Hubungkan internet.',{status:503});if(!markOffline)return r;const headers=new Headers(r.headers);headers.set('X-RPE-Offline','1');return new Response(r.body,{status:r.status,statusText:r.statusText,headers});}}
self.addEventListener('fetch',event=>{const req=event.request;if(req.method!=='GET'||!req.url.startsWith(root))return;const url=new URL(req.url);if(url.pathname===new URL(data).pathname){event.respondWith(networkFirst(req,data,true));return;}if(req.mode==='navigate'){const base=new URL(root);if(url.pathname===base.pathname||url.pathname===new URL(index).pathname)event.respondWith(networkFirst(req,index,false));return;}if(assets.includes(url.href)){event.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(req))||fetch(req);})());}});
