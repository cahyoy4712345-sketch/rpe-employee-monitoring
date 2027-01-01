'use strict';
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder(), AAD=enc.encode('RPE-PAYROLL-PWA-v1'), LOCAL_AAD=enc.encode('RPE-LOCAL-v1');
const STORE='rpe-payroll-secure-local-v1', SNAP='rpe-payroll-private-snapshot-v1';let secret=null,installPrompt=null,reg=null,localData=null,saveQueue=Promise.resolve(),snapshot=null;
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
function to64(a){let b='';for(let i=0;i<a.length;i+=8192)b+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(b)}
function status(s){$('status').textContent=s}
function network(){const x=$('network');x.textContent=navigator.onLine?'Online':'Offline';x.className='pill '+(navigator.onLine?'green':'orange')}
function getSnapshot(){if(snapshot)return snapshot;try{const x=localStorage.getItem(SNAP);if(x)snapshot=JSON.parse(x)}catch(e){}return snapshot}
function infoSnapshot(){const m=getSnapshot();$('snapshotInfo').textContent=m?'Data tersedia: '+m.updated:'Belum ada data pada perangkat ini.';$('lastUpdate').textContent=m?'Data: '+m.updated:''}
async function checkedCache(){try{const m=getSnapshot();infoSnapshot();const stamp=await idbGet('updated').catch(()=>null);if(stamp)$('lastUpdate').textContent='Update: '+new Date(stamp).toLocaleString('id-ID');const names=await caches.keys();let ready=false;for(const n of names.filter(n=>n.startsWith('rpe-payroll-shell-'))){const c=await caches.open(n);if(n.endsWith('-v2')&&await c.match(new URL('update-runtime.js',location.href))&&await c.match(new URL('worker-6.txt',location.href))){ready=true;break}}$('cache').textContent=ready?(m?'Offline siap':'PWA siap; impor data'):'Cache dalam proses';$('cache').className='pill '+(ready&&m?'green':'orange');return ready}catch(e){$('cache').textContent='Cache belum siap';return false}}
async function init(){network();if('serviceWorker' in navigator){try{reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});navigator.serviceWorker.ready.then(checkedCache);reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='activated')checkedCache()})});navigator.serviceWorker.addEventListener('controllerchange',checkedCache);await checkedCache()}catch(e){$('cache').textContent='Cache gagal';status('Cache belum berhasil disiapkan. Gunakan HTTPS atau localhost.')}}else $('cache').textContent='Offline tidak didukung'}
window.addEventListener('online',()=>{network();reg?.update().catch(()=>{});checkedCache()});window.addEventListener('offline',network);window.addEventListener('resize',()=>document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px'));
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false});$('install').onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('install').hidden=true};window.addEventListener('appinstalled',()=>{$('install').hidden=true});
function validSnapshot(m){return m&&typeof m.ciphertext==='string'&&m.ciphertext.length<=20000000&&/^[A-Za-z0-9+/=]+$/.test(m.ciphertext)&&typeof m.updated==='string'&&m.updated.length<=60&&/^[a-f0-9]{64}$/.test(m.sha256)}
async function verifiedBytes(m){if(!validSnapshot(m))throw Error('Format snapshot tidak valid.');const all=from64(m.ciphertext);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',all)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==m.sha256)throw Error('Integritas snapshot gagal.');return all}
$('snapshotFile').onchange=async()=>{try{const f=$('snapshotFile').files[0];if(!f)return;if(f.size>22000000)throw Error('File terlalu besar.');const m=JSON.parse(await f.text());await verifiedBytes(m);snapshot=m;try{localStorage.setItem(SNAP,JSON.stringify(m));status('Data terenkripsi tersimpan pada perangkat. Masukkan kunci akses.')}catch(e){status('Data hanya tersedia untuk sesi ini; penyimpanan perangkat tidak tersedia.')}infoSnapshot();checkedCache()}catch(e){status(e.message||'Data tidak dapat dibaca.')}finally{$('snapshotFile').value=''}};
async function readSnapshot(k){
 const m=getSnapshot();if(!m)throw Error('Pilih file RPE_Payroll_Data_Terenkripsi.rpe terlebih dahulu.');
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
 window.addEventListener('message',e=>{if(e.source!==parent)return;const d=e.data;if(d?.type==='RPE_NAV'){if(typeof tab==='function')tab('source');return}if(d?.type!=='RPE_RESULT')return;const item=pending.get(d.id);if(!item)return;clearTimeout(item.timer);pending.delete(d.id);if(d.error)item.reject(Error(d.error));else item.resolve(d.value)});
}
async function secureFrame(raw,items){
 const runtime=await fetchText('update-runtime.js');
 const marker=/renderPayrollDashboard\(\);\s*\}\)\(\);\s*<\/script><\/body><\/html>/;
 if(!marker.test(raw)||!raw.includes("const P=JSON.parse(document.getElementById('payrollData').textContent);"))throw Error('Versi snapshot tidak cocok dengan pembaruan. Gunakan snapshot payroll terbaru.');
 const bridge='<script>('+bridgeRuntime.toString()+')('+JSON.stringify(items).replace(/</g,'\\u003c')+');<\/script>';
 const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' blob:; style-src \'unsafe-inline\'; img-src data: blob:; font-src data: blob:; worker-src blob:; connect-src blob: data:; object-src \'none\'; base-uri \'none\'; form-action \'none\'">';
 return raw.replace(/\blocalStorage\./g,'window.rpeSecureStorage.').replace('<head>','<head>'+csp+bridge)
 .replace(/async function loadPdfJs\(\)\{[^\n]*\}/,'async function loadPdfJs(){return window.rpePdfProxy}')
 .replace('Koneksi internet diperlukan untuk memuat PDF.js.','PDF dibaca secara lokal, termasuk offline setelah cache siap.')
 .replace(' Tersimpan di browser.',' Menyimpan perubahan terenkripsi…')
 .replace("R=candidate.rows;S=candidate.sources;refreshOptions();status.textContent=", "await window.rpeSecureStorage.save('rpe-attendance-v2-2026',JSON.stringify(candidate));R=candidate.rows;S=candidate.sources;refreshOptions();status.textContent=")
 .replace("+persist();$('pdfInput').value=''", "+' Tersimpan terenkripsi.'; $('pdfInput').value=''")
 .replace("const P=JSON.parse(document.getElementById('payrollData').textContent);","const P=JSON.parse(window.rpeSecureStorage.getItem('rpe-payroll-2026')||document.getElementById('payrollData').textContent);")
 .replace('const dpLatest=','let dpLatest=')
 .replace(marker,m=>runtime+'\n'+m);
}
async function openDashboard(k,remember=false){
 const raw=await readSnapshot(k);localItems=await loadLocal(k);const html=await secureFrame(raw,localItems);
 secret=k;generation++;$('app').srcdoc=html;$('login').hidden=true;$('app').hidden=false;$('lock').hidden=false;$('updatePdf').hidden=false;document.body.classList.add('unlocked');document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px');
 $('key').value='';$('keyfile').value='';status('');checkedCache();
 if(remember){try{await idbPut('remembered-key',k)}catch(e){$('cache').textContent='Tidak dapat mengingat perangkat'}}
}
$('form').onsubmit=async e=>{e.preventDefault();const entered=$('key').value.trim();$('unlock').disabled=true;status('Membuka data terenkripsi…');try{
 if(!window.crypto?.subtle)throw Error('Gunakan HTTPS untuk membuka aplikasi.');
 if(!/^[A-Za-z0-9_-]{43}$/.test(entered))throw Error('Format kunci tidak sesuai.');
 const k=await crypto.subtle.importKey('raw',from64(entered),{name:'AES-GCM'},false,['encrypt','decrypt']);await openDashboard(k,$('remember').checked);
 }catch(err){secret=null;status(err.name==='OperationError'?'Kunci akses salah atau data lokal tidak dapat dibuka.':err.message||'Tidak dapat membuka data.')}finally{$('unlock').disabled=false}};
$('keyfile').onchange=async()=>{const f=$('keyfile').files[0];if(!f)return;const match=(await f.text()).match(/(?:^|\s)([A-Za-z0-9_-]{43})(?=\s|$)/);if(!match){status('File kunci tidak valid.');return}$('key').value=match[1];status('Kunci dibaca dari perangkat. Tekan Buka dashboard.')};

window.addEventListener('message',async e=>{if(e.source!==$('app').contentWindow||e.origin!=='null'||!secret)return;const d=e.data,g=generation,k=secret;
 if(!d||!Number.isSafeInteger(d.id))return;
 const reply=(value,error)=>{if(g===generation&&secret===k)e.source.postMessage({type:'RPE_RESULT',id:d.id,value,error},'*')};
 if(d.type==='RPE_PDF'){let doc;try{if(!(d.bytes instanceof ArrayBuffer)||d.bytes.byteLength>35000000)throw Error('PDF maksimal 35 MB.');const lib=await pdfLibrary();doc=await lib.getDocument({data:new Uint8Array(d.bytes),disableFontFace:true,isEvalSupported:false,verbosity:0}).promise;if(doc.numPages>150)throw Error('PDF maksimal 150 halaman.');const pages=[];for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),c=await pg.getTextContent();pages.push(c.items.filter(x=>typeof x.str==='string').map(x=>({str:x.str,transform:x.transform,width:x.width})));}reply(pages)}catch(err){reply(null,err.message||'PDF tidak dapat dibaca.')}finally{if(doc)await doc.destroy().catch(()=>{})}return}
 if(d.type!=='RPE_SAVE'||![ATT,PAY].includes(d.key)||typeof d.value!=='string'||d.value.length>30000000)return;
 saveQueue=saveQueue.then(async()=>{if(g!==generation||secret!==k)throw Error('Sesi berakhir.');const next={...localItems,[d.key]:d.value},iv=crypto.getRandomValues(new Uint8Array(12)),buf=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:LOCAL_AAD},k,enc.encode(JSON.stringify({v:2,items:next})))),all=new Uint8Array(iv.length+buf.length);all.set(iv);all.set(buf,iv.length);await idbPut('updates',to64(all));localItems=next;localStorage.removeItem(STORE);const stamp=new Date().toISOString();await idbPut('updated',stamp).catch(()=>{});$('lastUpdate').textContent='Update: '+new Date(stamp).toLocaleString('id-ID');$('cache').textContent='Perubahan lokal terenkripsi';reply(true)}).catch(err=>{reply(null,err.message||'Gagal simpan lokal');$('cache').textContent='Gagal simpan lokal'});
});
$('updatePdf').onclick=()=>$('app').contentWindow.postMessage({type:'RPE_NAV'},'*');
$('lock').onclick=async()=>{await saveQueue;try{await idbPut('remembered-key',undefined)}catch(e){$('cache').textContent='Gagal menghapus ingatan perangkat';return}generation++;secret=null;localItems={};$('app').srcdoc='';$('app').hidden=true;$('login').hidden=false;$('lock').hidden=true;$('updatePdf').hidden=true;$('remember').checked=false;document.body.classList.remove('unlocked');status('Dashboard dikunci. Masukkan kunci untuk membuka kembali.');checkedCache()};
infoSnapshot();init();(async()=>{try{const key=await idbGet('remembered-key');if(key&&getSnapshot()){status('Membuka dashboard perangkat tepercaya…');await openDashboard(key)}}catch(e){status('Masukkan kunci akses untuk membuka dashboard.')}})();
