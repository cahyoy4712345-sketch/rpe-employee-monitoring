'use strict';
const CACHE='rpe-payroll-shell-2027-01-01-v5';
const SCOPE=self.registration.scope;
const ASSETS=['./','index.html','app.js','manifest.webmanifest','icon-192.png','icon-512.png','update-runtime.js','local-accounts.js','dashboard-responsive.css','PDFJS-LICENSE.txt','pdf-0.txt','pdf-1.txt','pdf-2.txt','worker-0.txt','worker-1.txt','worker-2.txt','worker-3.txt','worker-4.txt','worker-5.txt','worker-6.txt'].map(x=>new URL(x,SCOPE).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const n of await caches.keys())if(n.startsWith('rpe-payroll-shell-')&&n!==CACHE)await caches.delete(n);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url),canonical=u.origin+u.pathname;if(!canonical.startsWith(SCOPE))return;
 if(e.request.mode==='navigate'){e.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(new URL('index.html',SCOPE).href))||fetch(e.request)})());return;}
 if(ASSETS.includes(canonical))e.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(canonical))||fetch(e.request)})());
});
