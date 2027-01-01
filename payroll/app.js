'use strict';
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder(), AAD=enc.encode('RPE-PAYROLL-PWA-v1'), LOCAL_AAD=enc.encode('RPE-LOCAL-v1');
const STORE='rpe-payroll-secure-local-v1', SNAP='rpe-payroll-private-snapshot-v1';let secret=null,installPrompt=null,reg=null,localData=null,saveQueue=Promise.resolve(),snapshot=null;
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
function to64(a){let b='';for(let i=0;i<a.length;i+=8192)b+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(b)}
function status(s){$('status').textContent=s}
function network(){const x=$('network');x.textContent=navigator.onLine?'Online':'Offline';x.className='pill '+(navigator.onLine?'green':'orange')}
function getSnapshot(){if(snapshot)return snapshot;try{const x=localStorage.getItem(SNAP);if(x)snapshot=JSON.parse(x)}catch(e){}return snapshot}
function infoSnapshot(){const m=getSnapshot();$('snapshotInfo').textContent=m?'Data tersedia: '+m.updated:'Belum ada data pada perangkat ini.';$('lastUpdate').textContent=m?'Data: '+m.updated:''}
async function checkedCache(){try{const m=getSnapshot();infoSnapshot();const names=await caches.keys();let ready=false;for(const n of names.filter(n=>n.startsWith('rpe-payroll-shell-'))){const c=await caches.open(n);if(await c.match(new URL('index.html',location.href))&&await c.match(new URL('app.js',location.href))){ready=true;break}}$('cache').textContent=ready?(m?'Offline siap':'PWA siap; impor data'):'Cache dalam proses';$('cache').className='pill '+(ready&&m?'green':'orange');return ready}catch(e){$('cache').textContent='Cache belum siap';return false}}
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
async function loadLocal(k){try{const x=localStorage.getItem(STORE);if(!x)return null;const b=from64(x),out=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:LOCAL_AAD},k,b.slice(12));return dec.decode(out)}catch(e){return null}}
function secureFrame(raw,backup){
 // Cross-origin sandbox prevents the private dashboard from accessing host storage or network.
 // Restore/update only the attendance backup, encrypted by the outer page.
 const bridge='<script>window.rpeSecureStorage={value:'+JSON.stringify(backup).replace(/</g,'\\u003c')+',getItem(){return this.value},setItem(k,v){this.value=v;parent.postMessage({type:"RPE_SAVE",value:v},"*")}};<\/script>';
 const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\' blob:; style-src \'unsafe-inline\'; img-src data: blob:; font-src data: blob:; worker-src blob:; connect-src blob: data:; object-src \'none\'; base-uri \'none\'; form-action \'none\'">';
 return raw.replace(/\blocalStorage\./g,'window.rpeSecureStorage.').replace('<head>','<head>'+csp+bridge);
}
$('form').onsubmit=async e=>{e.preventDefault();const entered=$('key').value.trim();$('unlock').disabled=true;status('Membuka data terenkripsi…');try{
 if(!window.crypto?.subtle)throw Error('Gunakan HTTPS untuk membuka aplikasi.');
 if(!/^[A-Za-z0-9_-]{43}$/.test(entered))throw Error('Format kunci tidak sesuai.');
 secret=await crypto.subtle.importKey('raw',from64(entered),{name:'AES-GCM'},false,['encrypt','decrypt']);
 const raw=await readSnapshot(secret);localData=await loadLocal(secret);$('app').srcdoc=secureFrame(raw,localData);
 $('login').hidden=true;$('app').hidden=false;$('lock').hidden=false;document.body.classList.add('unlocked');document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px');
 $('key').value='';$('keyfile').value='';status('');checkedCache();
 }catch(err){secret=null;status(err.name==='OperationError'?'Kunci akses salah atau snapshot tidak valid.':err.message||'Tidak dapat membuka data.')}finally{$('unlock').disabled=false}};
$('keyfile').onchange=async()=>{const f=$('keyfile').files[0];if(!f)return;const match=(await f.text()).match(/(?:^|\s)([A-Za-z0-9_-]{43})(?=\s|$)/);if(!match){status('File kunci tidak valid.');return}$('key').value=match[1];status('Kunci dibaca dari perangkat. Tekan Buka dashboard.')};
window.addEventListener('message',e=>{if(e.source!==$('app').contentWindow||e.origin!=='null'||!secret||e.data?.type!=='RPE_SAVE'||typeof e.data.value!=='string'||e.data.value.length>30000000)return;
 const str=e.data.value,k=secret;saveQueue=saveQueue.then(async()=>{const iv=crypto.getRandomValues(new Uint8Array(12)),buf=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:LOCAL_AAD},k,enc.encode(str))),all=new Uint8Array(iv.length+buf.length);all.set(iv);all.set(buf,iv.length);localStorage.setItem(STORE,to64(all));$('cache').textContent='Perubahan lokal terenkripsi'}).catch(()=>{$('cache').textContent='Gagal simpan lokal — unduh backup'});});
$('lock').onclick=async()=>{await saveQueue;secret=null;localData=null;$('app').srcdoc='';$('app').hidden=true;$('login').hidden=false;$('lock').hidden=true;document.body.classList.remove('unlocked');status('Dashboard dikunci.');checkedCache()};
infoSnapshot();init();
