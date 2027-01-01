'use strict';
const EMBEDDED=new URL(location.href).searchParams.get('embedded')==='1'&&window.parent!==window;
if(!EMBEDDED&&window.parent===window)location.replace('../#gaji');
document.body.classList.toggle('embedded',EMBEDDED);
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder(), AAD=enc.encode('RPE-PAYROLL-PWA-v1'), LOCAL_AAD=enc.encode('RPE-LOCAL-v1');
const STORE='rpe-payroll-secure-local-v1', SNAP='rpe-payroll-private-snapshot-v1';let secret=null,reg=null,localData=null,saveQueue=Promise.resolve(),snapshot=null,stagedSnapshot=null,publishedSnapshot=null;
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
function to64(a){let b='';for(let i=0;i<a.length;i+=8192)b+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(b)}
function status(s){$('status').textContent=s}
function network(){const x=$('network');x.textContent=navigator.onLine?'Online':'Offline';x.className='pill '+(navigator.onLine?'green':'orange')}
function getSnapshot(){if(snapshot)return snapshot;try{const x=localStorage.getItem(SNAP);if(x)snapshot=JSON.parse(x)}catch(e){}return snapshot}
function infoSnapshot(){const m=getSnapshot(),available=stagedSnapshot||publishedSnapshot||m;$('snapshotInfo').textContent=available?'Data tersedia: '+available.updated:'Belum ada data pada perangkat ini.';$('snapshotField').hidden=!!available;$('snapshotFile').required=!available;$('snapshotReady').hidden=!available;$('snapshotReady').textContent=publishedSnapshot?'Paket data terbaru tersedia otomatis. Tidak perlu unggah ulang.':available?'Data tersedia pada perangkat ini. Tidak perlu unggah ulang.':'';$('lastUpdate').textContent=m?'Data: '+m.updated:''}
async function checkedCache(){try{const m=getSnapshot();infoSnapshot();const stamp=await idbGet('updated').catch(()=>null);if(stamp)$('lastUpdate').textContent='Update: '+new Date(stamp).toLocaleString('id-ID');const names=await caches.keys();let ready=false;for(const n of names.filter(n=>n.startsWith('rpe-payroll-shell-'))){const c=await caches.open(n);if(n.endsWith('-v13')&&await c.match(new URL('update-runtime.js',location.href))&&await c.match(new URL('worker-6.txt',location.href))&&await c.match(new URL('dashboard-responsive.css',location.href))){ready=true;break}}$('cache').textContent=ready?(m?'Offline siap':'PWA siap; impor data'):'Cache dalam proses';$('cache').className='pill '+(ready&&m?'green':'orange');return ready}catch(e){$('cache').textContent='Cache belum siap';return false}}
async function init(){network();if('serviceWorker' in navigator){try{reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});navigator.serviceWorker.ready.then(checkedCache);reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='activated')checkedCache()})});navigator.serviceWorker.addEventListener('controllerchange',checkedCache);await checkedCache()}catch(e){$('cache').textContent='Cache gagal';status('Cache belum berhasil disiapkan. Gunakan HTTPS atau localhost.')}}else $('cache').textContent='Offline tidak didukung'}
window.addEventListener('online',()=>{network();reg?.update().catch(()=>{});checkedCache()});window.addEventListener('offline',network);window.addEventListener('resize',()=>document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px'));
function validSnapshot(m){return m&&typeof m.ciphertext==='string'&&m.ciphertext.length<=20000000&&/^[A-Za-z0-9+/=]+$/.test(m.ciphertext)&&typeof m.updated==='string'&&m.updated.length<=60&&/^[a-f0-9]{64}$/.test(m.sha256)}
async function verifiedBytes(m){if(!validSnapshot(m))throw Error('Format snapshot tidak valid.');const all=from64(m.ciphertext);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',all)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==m.sha256)throw Error('Integritas snapshot gagal.');return all}
async function rememberSnapshot(m){
 await verifiedBytes(m);
 // Preserve the existing local copy as an independent fallback.
 try{localStorage.setItem(SNAP,JSON.stringify(m))}catch(e){}
 await idbPut('snapshot',m);
}
async function restoreSnapshot(){
 const current=getSnapshot();
 if(current){
  try{await rememberSnapshot(current);return current}catch(e){}
 }
 const saved=await idbGet('snapshot').catch(()=>null);
 if(saved){await verifiedBytes(saved);snapshot=saved;try{localStorage.setItem(SNAP,JSON.stringify(saved))}catch(e){}return saved}
 return current;
}
async function fetchPublishedSnapshot(){
 if(!navigator.onLine)return null;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const url=new URL('../RPE_Payroll_Data_Desember_2026.rpe',location.href);
  const res=await fetch(url,{cache:'no-store',signal:controller.signal,credentials:'same-origin'});
  if(!res.ok)return null;
  const text=await res.text();if(text.length>22000000)return null;
  const next=JSON.parse(text);await verifiedBytes(next);return next;
 }catch(e){return null}finally{clearTimeout(timer)}
}
function payloadCoverage(html){
 const a=html.match(/<script id="dataset" type="application\/json">([\s\S]*?)<\/script>/),p=html.match(/<script id="payrollData" type="application\/json">([\s\S]*?)<\/script>/);
 if(!a||!p)throw Error('Paket data tidak lengkap.');
 const data=JSON.parse(a[1]),pay=JSON.parse(p[1]),months=new Map(),payroll=new Map();
 for(const x of data.sources)months.set(x.month,{rows:x.rows,partial:!!x.partial});
 for(const r of pay)payroll.set(r.month,(payroll.get(r.month)||0)+1);
 return {months,payroll};
}
function extendsCoverage(oldRaw,newRaw){
 const old=payloadCoverage(oldRaw),next=payloadCoverage(newRaw);
 for(const [m,x] of old.months){const y=next.months.get(m);if(!y||y.rows<x.rows||(!x.partial&&y.partial))return false}
 for(const [m,n] of old.payroll)if((next.payroll.get(m)||0)<n)return false;
 return [...next.months].some(([m,y])=>!old.months.has(m)||y.rows>old.months.get(m).rows||(old.months.get(m).partial&&!y.partial))||[...next.payroll].some(([m,n])=>n>(old.payroll.get(m)||0));
}
async function chooseSnapshot(key){
 const current=getSnapshot();
 if(stagedSnapshot){await readSnapshot(key,stagedSnapshot);return stagedSnapshot}
 if(!current){if(!publishedSnapshot)throw Error('Paket data belum tersedia.');await readSnapshot(key,publishedSnapshot);return publishedSnapshot}
 let oldRaw;try{oldRaw=await readSnapshot(key,current)}catch(e){if(publishedSnapshot){await readSnapshot(key,publishedSnapshot);return publishedSnapshot}throw e}
 if(publishedSnapshot&&publishedSnapshot.sha256!==current.sha256){
  try{const raw=await readSnapshot(key,publishedSnapshot);if(extendsCoverage(oldRaw,raw))return publishedSnapshot}catch(e){}
 }
 return current;
}
async function requestPersistence(){
 try{const storage=navigator.storage;if(!storage)return false;
 return (await storage.persisted?.())===true||(await storage.persist?.())===true
 }catch(e){return false}
}
$('snapshotFile').onchange=async()=>{try{const f=$('snapshotFile').files[0];if(!f)return;await restoreSnapshot();if(f.size>22000000)throw Error('File terlalu besar.');const m=JSON.parse(await f.text());await verifiedBytes(m);stagedSnapshot=m;status('Paket dipilih. Data lama tetap aman hingga aktivasi berhasil.');infoSnapshot()}catch(e){status(e.message||'Data tidak dapat dibaca.')}finally{$('snapshotFile').value=''}};
async function readSnapshot(k,m=getSnapshot()){if(!m)throw Error('Pilih file RPE_Payroll_Data_Terenkripsi.rpe terlebih dahulu.');
 const all=await verifiedBytes(m);
 const zip=await crypto.subtle.decrypt({name:'AES-GCM',iv:all.slice(0,12),additionalData:AAD},k,all.slice(12));
 if(!('DecompressionStream' in window))throw Error('Browser belum mendukung dekompresi. Gunakan Chrome/Edge/Safari terbaru.');
 const raw=await new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'))).text();$('lastUpdate').textContent='Data: '+m.updated;return raw;
}

const ATT='rpe-attendance-v2-2026',PAY='rpe-payroll-2026';
let dbPromise, pdfPromise, localItems={}, generation=0;
function db(){return dbPromise ||= new Promise((resolve,reject)=>{const r=indexedDB.open('rpe-payroll-private-v2',1);r.onupgradeneeded=()=>r.result.createObjectStore('private');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function idbGet(key){const d=await db();return new Promise((res,rej)=>{const r=d.transaction('private').objectStore('private').get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function idbPut(key,value){const d=await db();return new Promise((res,rej)=>{const t=d.transaction('private','readwrite');if(value===undefined)t.objectStore('private').delete(key);else t.objectStore('private').put(value,key);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error||Error('Penyimpanan dibatalkan.'))})}
async function loadLocal(k){
 let x=await idbGet('updates').catch(()=>null);if(!x)x=localStorage.getItem(STORE);if(!x)return {};
 const b=from64(x),out=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:LOCAL_AAD},k,b.slice(12));const raw=dec.decode(out),obj=JSON.parse(raw);
 return obj.v===2&&obj.items?obj.items:{[ATT]:raw};
}
async function fetchText(file){const r=await fetch('./'+file);if(!r.ok)throw Error('Berkas aplikasi belum tersedia: '+file);return r.text()}
async function moduleURL(prefix,count){const s=(await Promise.all(Array.from({length:count},(_,i)=>fetchText(prefix+'-'+i+'.txt')))).join('');const code=await new Response(new Blob([from64(s)]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();return URL.createObjectURL(new Blob([code],{type:'text/javascript'}))}
async function pdfLibrary(){return pdfPromise ||= (async()=>{const [url,worker]=await Promise.all([moduleURL('pdf',3),moduleURL('worker',7)]);const lib=await import(url);lib.GlobalWorkerOptions.workerSrc=worker;return lib})().catch(e=>{pdfPromise=null;throw e})}
function bridgeRuntime(items){
 const pending=new Map();let next=0;
 function request(type,data,transfer=[]){return new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(Error('Operasi melewati batas waktu.'))},240000);pending.set(id,{resolve,reject,timer});parent.postMessage({type,id,...data},'*',transfer)})}
 window.rpeSecureStorage={getItem:k=>items[k]??null,setItem(k,v){this.save(k,v).catch(e=>{const s=document.getElementById('importStatus');if(s)s.textContent='Gagal menyimpan lokal: '+e.message})},async save(k,v){await request('RPE_SAVE',{key:k,value:v});items[k]=v}};
 window.rpePdfProxy={getDocument(opts){return {promise:(async()=>{const bytes=opts.data.buffer;const pages=await request('RPE_PDF',{bytes},[bytes]);return {numPages:pages.length,getPage:async p=>({getTextContent:async()=>({items:pages[p-1]})})}})()}}};
 window.addEventListener('message',e=>{if(e.source!==parent)return;const d=e.data;if(d?.type==='RPE_NAV'){if(typeof tab==='function')tab(d.tab==='payroll'?'payroll':d.tab==='dashboard'?'dashboard':'source');return}if(d?.type!=='RPE_RESULT')return;const item=pending.get(d.id);if(!item)return;clearTimeout(item.timer);pending.delete(d.id);if(d.error)item.reject(Error(d.error));else item.resolve(d.value)});
}
function rpeMobileNavigation(){
 const nav=document.getElementById('nav');if(!nav||document.getElementById('rpeMobileMenu'))return;
 const buttons=[...nav.querySelectorAll('button[data-tab]')];if(!buttons.length)return;
 const wrapper=document.createElement('div');wrapper.className='rpe-mobile-nav no-print';
 const label=document.createElement('label');label.htmlFor='rpeMobileMenu';label.textContent='Menu';
 const select=document.createElement('select');select.id='rpeMobileMenu';select.setAttribute('aria-label','Pilih menu dashboard');
 for(const button of buttons){const option=document.createElement('option');option.value=button.dataset.tab;option.textContent=button.textContent.trim();select.append(option)}
 wrapper.append(label,select);nav.before(wrapper);document.body.classList.add('rpe-mobile-menu-ready');
 const sync=()=>{const active=buttons.find(b=>b.classList.contains('active'));if(active)select.value=active.dataset.tab};
 select.addEventListener('change',()=>{const b=buttons.find(b=>b.dataset.tab===select.value);if(b){b.click();window.scrollTo({top:0,behavior:'auto'})}});
 const observer=new MutationObserver(sync);for(const b of buttons)observer.observe(b,{attributes:true,attributeFilter:['class']});sync();
}
async function secureFrame(raw,items){
 const runtime=await fetchText('update-runtime.js');const responsive=await fetchText('dashboard-responsive.css');
 const marker=/renderPayrollDashboard\(\);\s*\}\)\(\);\s*<\/script><\/body><\/html>/;
 if(!marker.test(raw)||!raw.includes("const P=JSON.parse(document.getElementById('payrollData').textContent);"))throw Error('Versi snapshot tidak cocok dengan pembaruan. Gunakan snapshot payroll terbaru.');
 const bridge='<script>('+bridgeRuntime.toString()+')('+JSON.stringify(items).replace(/</g,'\\u003c')+');<\/script>';
 const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' blob:; style-src \'unsafe-inline\'; img-src data: blob:; font-src data: blob:; worker-src blob:; connect-src blob: data:; object-src \'none\'; base-uri \'none\'; form-action \'none\'">';
 return raw.replaceAll('r.month<=11','r.month<=12').replaceAll('months.slice(0,11)','months.slice(0,12)').replaceAll('Jan-Nov','Jan-Des').replaceAll('Jan–Nov','Jan–Des').replaceAll('Januari – November','Januari – Desember').replaceAll('return {m,i,r,s,...stats(r)}','return {...stats(r),m,i,r,s}').replace(/\blocalStorage\./g,'window.rpeSecureStorage.').replace('<head>','<head>'+csp+bridge)
 .replace(/async function loadPdfJs\(\)\{[^\n]*\}/,'async function loadPdfJs(){return window.rpePdfProxy}')
 .replace('Koneksi internet diperlukan untuk memuat PDF.js.','PDF dibaca secara lokal, termasuk offline setelah cache siap.')
 .replace(' Tersimpan di browser.',' Menyimpan perubahan terenkripsi…')
 .replace("R=candidate.rows;S=candidate.sources;refreshOptions();status.textContent=", "await window.rpeSecureStorage.save('rpe-attendance-v2-2026',JSON.stringify(candidate));R=candidate.rows;S=candidate.sources;refreshOptions();status.textContent=")
 .replace("+persist();$('pdfInput').value=''", "+' Tersimpan terenkripsi.'; $('pdfInput').value=''")
 .replace("const P=JSON.parse(document.getElementById('payrollData').textContent);","const P=JSON.parse(window.rpeSecureStorage.getItem('rpe-payroll-2026')||document.getElementById('payrollData').textContent);")
 .replace('const dpLatest=','let dpLatest=')
 .replace(marker,m=>runtime+'\n'+m).replace('</head>','<style>'+responsive+'</style></head>').replace(/<\/body>\s*<\/html>\s*$/,()=>'<script>('+rpeMobileNavigation.toString()+')();<\/script></body></html>');
}


function mergeMissingAttendance(raw,items){
 if(!items[ATT])return items;
 const base=raw.match(/<script id="dataset" type="application\/json">([\s\S]*?)<\/script>/);
 if(!base)return items;
 const d=JSON.parse(base[1]),local=JSON.parse(items[ATT]),existing=new Set(local.sources.map(s=>s.month));
 const missing=d.sources.filter(s=>!existing.has(s.month));if(!missing.length)return items;
 const months=new Set(missing.map(s=>s.month));
 return {...items,[ATT]:JSON.stringify({rows:[...local.rows,...d.rows.filter(r=>months.has(r.month))],sources:[...local.sources,...missing]})};
}
function notifyInternal(open){if(EMBEDDED)window.parent?.postMessage?.({type:'RPE_INTERNAL_STATE',open},location.origin)}
$('publicBack').onclick=()=>{if(EMBEDDED)window.parent?.postMessage?.({type:'RPE_PUBLIC_BACK'},location.origin);else location.href='../'};
let opening=false;
async function openLocal(k){
 const raw=await readSnapshot(k),items=mergeMissingAttendance(raw,await loadLocal(k)),html=await secureFrame(raw,items);
 localItems=items;secret=k;generation++;const frame=$('app');
 frame.onload=()=>{frame.contentWindow.postMessage({type:'RPE_NAV',tab:'dashboard'},'*');frame.onload=null};
 frame.srcdoc=html;$('login').hidden=true;frame.hidden=false;$('lock').hidden=false;$('updatePdf').hidden=false;$('publicBack').hidden=false;notifyInternal(true);document.body.classList.add('unlocked');document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px');$('keyfile').value='';status('');checkedCache();
}
$('form').onsubmit=async e=>{e.preventDefault();if(opening)return;opening=true;$('unlock').disabled=true;status('Memeriksa file aktivasi…');let bytes=null;try{
 const f=$('keyfile').files[0];if(!f||f.size>10000)throw Error('Pilih file aktivasi yang benar.');
 const match=(await f.text()).match(/(?:^|\s)([A-Za-z0-9_-]{43})(?=\s|$)/);if(!match)throw Error('File aktivasi tidak valid.');
 bytes=from64(match[1]);const key=await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);
 // Validate snapshot and prior encrypted updates before remembering the device.
 const candidate=await chooseSnapshot(key);await loadLocal(key);await rememberSnapshot(candidate);snapshot=candidate;stagedSnapshot=null;await idbPut('remembered-key',key);await requestPersistence();await openLocal(key);
 }catch(err){secret=null;status(err.name==='OperationError'?'File aktivasi tidak cocok dengan data.':err.message||'Data tidak dapat dibuka.')}finally{bytes?.fill(0);$('keyfile').value='';$('unlock').disabled=false;opening=false}};
window.addEventListener('message',async e=>{if(e.source!==$('app').contentWindow||e.origin!=='null'||!secret)return;const d=e.data,g=generation,k=secret;
 if(!d||!Number.isSafeInteger(d.id))return;
 const reply=(value,error)=>{if(g===generation&&secret===k)e.source.postMessage({type:'RPE_RESULT',id:d.id,value,error},'*')};
 if(d.type==='RPE_PDF'){let doc;try{if(!(d.bytes instanceof ArrayBuffer)||d.bytes.byteLength>35000000)throw Error('PDF maksimal 35 MB.');const lib=await pdfLibrary();doc=await lib.getDocument({data:new Uint8Array(d.bytes),disableFontFace:true,isEvalSupported:false,verbosity:0}).promise;if(doc.numPages>150)throw Error('PDF maksimal 150 halaman.');const pages=[];for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),c=await pg.getTextContent();pages.push(c.items.filter(x=>typeof x.str==='string').map(x=>({str:x.str,transform:x.transform,width:x.width})));}reply(pages)}catch(err){reply(null,err.message||'PDF tidak dapat dibaca.')}finally{if(doc)await doc.destroy().catch(()=>{})}return}
 if(d.type!=='RPE_SAVE'||![ATT,PAY].includes(d.key)||typeof d.value!=='string'||d.value.length>30000000)return;
 saveQueue=saveQueue.then(async()=>{if(g!==generation||secret!==k)throw Error('Sesi berakhir.');const next={...localItems,[d.key]:d.value},iv=crypto.getRandomValues(new Uint8Array(12)),buf=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:LOCAL_AAD},k,enc.encode(JSON.stringify({v:2,items:next})))),all=new Uint8Array(iv.length+buf.length);all.set(iv);all.set(buf,iv.length);await idbPut('updates',to64(all));await requestPersistence();localItems=next;localStorage.removeItem(STORE);const stamp=new Date().toISOString();await idbPut('updated',stamp).catch(()=>{});$('lastUpdate').textContent='Update: '+new Date(stamp).toLocaleString('id-ID');$('cache').textContent='Perubahan lokal terenkripsi';reply(true)}).catch(err=>{reply(null,err.message||'Gagal simpan lokal');$('cache').textContent='Gagal simpan lokal'});
});
$('updatePdf').onclick=()=>$('app').contentWindow.postMessage({type:'RPE_NAV',tab:'source'},'*');

$('lock').onclick=async()=>{await saveQueue;try{await idbPut('remembered-key',undefined)}catch(e){$('cache').textContent='Gagal menghapus aktivasi';return}generation++;secret=null;localItems={};$('app').srcdoc='';$('app').hidden=true;$('login').hidden=false;$('lock').hidden=true;$('updatePdf').hidden=true;$('publicBack').hidden=true;notifyInternal(false);document.body.classList.remove('unlocked');status('Data dikunci; pilih file aktivasi untuk membuka kembali.');checkedCache()};
infoSnapshot();init();(async()=>{opening=true;$('unlock').disabled=true;status('Menyiapkan data payroll…');try{await restoreSnapshot();publishedSnapshot=await fetchPublishedSnapshot();infoSnapshot();const k=await idbGet('remembered-key').catch(()=>null);if(k&&(getSnapshot()||publishedSnapshot)){const candidate=await chooseSnapshot(k);await loadLocal(k);if(candidate.sha256!==getSnapshot()?.sha256){await rememberSnapshot(candidate);snapshot=candidate}await openLocal(k);await requestPersistence()}else status('')}catch(e){status('Data belum terbuka. Gunakan file aktivasi asli satu kali.')}finally{opening=false;$('unlock').disabled=false;infoSnapshot()}})();

