'use strict';
const CACHE='rpe-public-pwa-v14';
const root=self.registration.scope;
const index=new URL('index.html',root).href;
const data=new URL('data-public.json',root).href;
const payrollIndex=new URL('payroll/index.html',root).href,payrollRoot=new URL('payroll/',root).href;
const assets=['index.html','manifest.webmanifest','icon-192.svg','icon-512.svg','payroll/index.html','payroll/app.js','payroll/dashboard-responsive.css','payroll/update-runtime.js','payroll/icon-192.png','payroll/icon-512.png','payroll/PDFJS-LICENSE.txt','payroll/pdf-0.txt','payroll/pdf-1.txt','payroll/pdf-2.txt','payroll/worker-0.txt','payroll/worker-1.txt','payroll/worker-2.txt','payroll/worker-3.txt','payroll/worker-4.txt','payroll/worker-5.txt','payroll/worker-6.txt'].map(x=>new URL(x,root).href);
const expectedCodes=['K','M','S1','S2','C','P','P1','P3','P4','HM','KM','HL','KL','H1','H2',''];
const nonneg=n=>Number.isSafeInteger(n)&&n>=0;
function valid(d){
 return d&&d.schema===1&&d.year===2026&&JSON.stringify(d.codes)===JSON.stringify(expectedCodes)&&Array.isArray(d.months)&&d.months.length>0&&new Set(d.months.map(x=>x?.m)).size===d.months.length&&d.months.every(x=>x&&Number.isInteger(x.m)&&x.m>=1&&x.m<=12&&typeof x.partial==='boolean'&&nonneg(x.n)&&nonneg(x.absentPeople)&&x.absentPeople<=x.n&&Array.isArray(x.counts)&&x.counts.length===16&&x.counts.every(nonneg)&&Array.isArray(x.divs)&&x.divs.every(r=>Array.isArray(r)&&r.length===4&&typeof r[0]==='string'&&r.slice(1).every(nonneg)));
}
function stamped(r,values){
 const headers=new Headers(r.headers);
 for(const [k,v] of Object.entries(values))headers.set(k,v);
 return new Response(r.body,{status:r.status,statusText:r.statusText,headers});
}
async function fetchFresh(request){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const r=await fetch(request,{cache:'no-store',signal:controller.signal});
  if(!r.ok)throw Error('HTTP '+r.status);
  return r;
 }finally{clearTimeout(timer)}
}
async function updateData(c){
 const r=await fetchFresh(data);
 if(!valid(await r.clone().json()))throw Error('Format data publik tidak valid');
 const fresh=stamped(r,{'X-RPE-Offline':'0','X-RPE-Synced-At':new Date().toISOString(),'X-RPE-Cache-Ready':'1'});
 try{await c.put(data,fresh.clone());return fresh;}
 catch(e){return stamped(fresh,{'X-RPE-Cache-Ready':'0'});}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 // Only explicitly public application assets are cached. No Owner/admin files.
 await c.addAll(assets.map(url=>new Request(url,{cache:'reload'})));
 try{await updateData(c);}catch(e){
  // Retain an older valid snapshot during a failed upgrade; never invent its timestamp.
  for(const name of (await caches.keys()).filter(n=>n.startsWith('rpe-public-pwa-')&&n!==CACHE).reverse()){
   const old=await (await caches.open(name)).match(data);
   if(old){try{if(valid(await old.clone().json())){await c.put(data,old);break;}}catch(e){}}
  }
 }
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('rpe-public-pwa-')&&name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
let inflight=null;
async function publicData(){
 const c=await caches.open(CACHE);
 try{
  if(!inflight)inflight=updateData(c).finally(()=>{inflight=null});
  return (await inflight).clone();
 }catch(e){
  const r=await c.match(data);
  if(r)return stamped(r,{'X-RPE-Offline':'1','X-RPE-Cache-Ready':'1'});
  return new Response('Data publik belum tersedia offline. Hubungkan internet.',{status:503});
 }
}
async function navigation(request){
 const c=await caches.open(CACHE);
 try{
  const r=await fetchFresh(request);
  // A valid navigation can refresh the app shell, without caching unknown pages.
  try{await c.put(index,r.clone());}catch(e){}
  return r;
 }catch(e){
  return (await c.match(index))||new Response('Aplikasi belum tersimpan. Buka kembali saat online.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
 }
}
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url),base=new URL(root);
 if(url.origin!==base.origin)return;
 const path=url.origin+url.pathname;
 if(path===data){event.respondWith(publicData());return;}
 if(req.mode==='navigate'&&(path===payrollRoot||path===payrollIndex)){event.respondWith((async()=>{const c=await caches.open(CACHE);try{return await fetchFresh(req)}catch(e){return (await c.match(payrollIndex))||new Response('Buka menu payroll saat online pertama kali.',{status:503})}})());return;}
 if(req.mode==='navigate'&&(path===root||path===index)){event.respondWith(navigation(req));return;}
 if(assets.includes(path)){event.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(path))||fetch(req);})());}
});

