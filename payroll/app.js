'use strict';
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder(), AAD=enc.encode('RPE-PAYROLL-PWA-v1'), LOCAL_AAD=enc.encode('RPE-LOCAL-v1');
const STORE='rpe-payroll-secure-local-v1', SNAP='rpe-payroll-private-snapshot-v1';let secret=null,installPrompt=null,reg=null,localData=null,saveQueue=Promise.resolve(),snapshot=null;
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
function to64(a){let b='';for(let i=0;i<a.length;i+=8192)b+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(b)}
function status(s){$('status').textContent=s}
function network(){const x=$('network');x.textContent=navigator.onLine?'Online':'Offline';x.className='pill '+(navigator.onLine?'green':'orange')}
function getSnapshot(){if(snapshot)return snapshot;try{const x=localStorage.getItem(SNAP);if(x)snapshot=JSON.parse(x)}catch(e){}return snapshot}
function infoSnapshot(){const m=getSnapshot();$('snapshotInfo').textContent=m?'Data tersedia: '+m.updated:'Belum ada data pada perangkat ini.';$('lastUpdate').textContent=m?'Data: '+m.updated:''}
async function checkedCache(){try{const m=getSnapshot();infoSnapshot();const stamp=await idbGet('updated').catch(()=>null);if(currentAccount&&!isEditor(currentAccount.role)&&currentAccount.viewUpdated)$('lastUpdate').textContent='Data akun: '+new Date(currentAccount.viewUpdated).toLocaleString('id-ID');else if(stamp)$('lastUpdate').textContent='Update: '+new Date(stamp).toLocaleString('id-ID');const names=await caches.keys();let ready=false;for(const n of names.filter(n=>n.startsWith('rpe-payroll-shell-'))){const c=await caches.open(n);if(n.endsWith('-v5')&&await c.match(new URL('update-runtime.js',location.href))&&await c.match(new URL('worker-6.txt',location.href))&&await c.match(new URL('local-accounts.js',location.href))&&await c.match(new URL('dashboard-responsive.css',location.href))){ready=true;break}}$('cache').textContent=ready?(m?'Offline siap':'PWA siap; impor data'):'Cache dalam proses';$('cache').className='pill '+(ready&&m?'green':'orange');return ready}catch(e){$('cache').textContent='Cache belum siap';return false}}
async function init(){network();if('serviceWorker' in navigator){try{reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});navigator.serviceWorker.ready.then(checkedCache);reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='activated')checkedCache()})});navigator.serviceWorker.addEventListener('controllerchange',checkedCache);await checkedCache()}catch(e){$('cache').textContent='Cache gagal';status('Cache belum berhasil disiapkan. Gunakan HTTPS atau localhost.')}}else $('cache').textContent='Offline tidak didukung'}
window.addEventListener('online',()=>{network();reg?.update().catch(()=>{});checkedCache()});window.addEventListener('offline',network);window.addEventListener('resize',()=>document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px'));
let installedInSession=false,installBusy=false;
const standaloneMode=()=>installedInSession||navigator.standalone===true||!!window.matchMedia?.('(display-mode: standalone)')?.matches||!!window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches;
function updateInstallUI(){const installed=standaloneMode();$('installLabel').textContent=installed?'Aplikasi terpasang':'Instal Aplikasi';$('installCardLabel').textContent=installed?'Panduan':'Instal';$('installCardTitle').textContent=installed?'RPE sudah terpasang':'Instal RPE di HP atau laptop';$('installCardNote').textContent=installed?'Gunakan ikon RPE untuk membuka aplikasi.':'Buka dari ikon aplikasi, termasuk saat offline.';$('nativeInstall').hidden=installed||!installPrompt;$('installInfo').textContent=installed?'RPE sedang berjalan sebagai aplikasi. Berikut panduan memasang di perangkat lain.':installPrompt?'Perangkat mendukung instalasi otomatis. Tekan Instal sekarang.':'Instalasi manual tersedia sesuai perangkat dan browser.'}
function guidePlatform(name){for(const key of ['Android','Iphone','Desktop']){$('guide'+key).hidden=key!==name;$('install'+key).setAttribute('aria-pressed',String(key===name))}}
function devicePlatform(){const ua=navigator.userAgent||'';if(/iPad|iPhone|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))return'Iphone';if(/Android/i.test(ua))return'Android';return'Desktop'}
function showInstallGuide(){updateInstallUI();guidePlatform(devicePlatform());if(!$('installDialog').open)$('installDialog').showModal()}
async function requestInstall(){if(installBusy)return;if(!installPrompt||standaloneMode()){showInstallGuide();return}const prompt=installPrompt;installPrompt=null;installBusy=true;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice?.outcome==='accepted'){installedInSession=true;if($('installDialog').open)$('installDialog').close()}else showInstallGuide()}catch(e){showInstallGuide()}finally{installBusy=false;updateInstallUI()}}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;updateInstallUI()});
$('install').onclick=requestInstall;$('installCard').onclick=requestInstall;$('nativeInstall').onclick=requestInstall;$('closeInstall').onclick=()=>$('installDialog').close();
for(const key of ['Android','Iphone','Desktop'])$('install'+key).onclick=()=>guidePlatform(key);
window.addEventListener('appinstalled',()=>{installedInSession=true;installPrompt=null;updateInstallUI();if($('installDialog').open)$('installDialog').close()});
window.matchMedia?.('(display-mode: standalone)')?.addEventListener?.('change',updateInstallUI);
updateInstallUI();
function validSnapshot(m){return m&&typeof m.ciphertext==='string'&&m.ciphertext.length<=20000000&&/^[A-Za-z0-9+/=]+$/.test(m.ciphertext)&&typeof m.updated==='string'&&m.updated.length<=60&&/^[a-f0-9]{64}$/.test(m.sha256)}
async function verifiedBytes(m){if(!validSnapshot(m))throw Error('Format snapshot tidak valid.');const all=from64(m.ciphertext);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',all)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==m.sha256)throw Error('Integritas snapshot gagal.');return all}
$('snapshotFile').onchange=async()=>{try{const f=$('snapshotFile').files[0];if(!f)return;if((await getAccounts()).length&&getSnapshot())throw Error('Snapshot akun sudah tersedia. Pemulihan menggunakan kunci asli.');if(f.size>22000000)throw Error('File terlalu besar.');const m=JSON.parse(await f.text());await verifiedBytes(m);snapshot=m;try{localStorage.setItem(SNAP,JSON.stringify(m));status('Data terenkripsi tersimpan pada perangkat. Masukkan kunci akses.')}catch(e){status('Data hanya tersedia untuk sesi ini; penyimpanan perangkat tidak tersedia.')}infoSnapshot();checkedCache()}catch(e){status(e.message||'Data tidak dapat dibaca.')}finally{$('snapshotFile').value=''}};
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
 window.addEventListener('message',e=>{if(e.source!==parent)return;const d=e.data;if(d?.type==='RPE_NAV'){if(typeof tab==='function')tab(d.tab==='payroll'?'payroll':'source');return}if(d?.type!=='RPE_RESULT')return;const item=pending.get(d.id);if(!item)return;clearTimeout(item.timer);pending.delete(d.id);if(d.error)item.reject(Error(d.error));else item.resolve(d.value)});
}
async function secureFrame(raw,items){
 const runtime=await fetchText('update-runtime.js');const responsive=await fetchText('dashboard-responsive.css');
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
 .replace(marker,m=>runtime+'\n'+m).replace('</head>','<style>'+responsive+'</style></head>');
}

let currentAccount=null,accountReady=false,accountOpening=false,ownerRaw=null,loginFailures=0;
function sessionUI(a,html){currentAccount=a;generation++;const frame=$('app');frame.onload=()=>{if(new URL(location.href).searchParams.get('menu')==='gaji')frame.contentWindow.postMessage({type:'RPE_NAV',tab:'payroll'},'*');frame.onload=null};frame.srcdoc=html;$('login').hidden=true;$('app').hidden=false;$('lock').hidden=false;$('activeUser').hidden=false;$('activeUser').textContent=a.displayName+' · '+a.role+(a.afd?' AFD '+a.afd:'');$('lock').textContent='Keluar';$('updatePdf').hidden=!isEditor(a.role);$('manageUsers').hidden=a.role!=='Kasie';document.body.classList.add('unlocked');document.documentElement.style.setProperty('--bar-height',$('bar').offsetHeight+'px');$('key').value='';$('keyfile').value='';$('password').value='';$('ownerPass').value='';$('ownerConfirm').value='';status('');checkedCache()}
async function openEditor(a,k){const raw=await readSnapshot(k),items=await loadLocal(k),html=await secureFrame(raw,items);ownerRaw=raw;localItems=items;secret=k;sessionUI(a,html)}
async function openViewer(a,k){const raw=await decryptView(a,k),html=await secureFrame(raw,{});secret=null;ownerRaw=null;localItems={};const restrict='<style>[data-tab="source"],#sourceTab,#backup,#restoreBtn,#saveHtml,#publicExport,#importPdf,#payImport{display:none!important}</style>';sessionUI(a,html.replace('</head>',restrict+'</head>'));if(a.viewUpdated)$('lastUpdate').textContent='Data akun: '+new Date(a.viewUpdated).toLocaleString('id-ID')}
async function configureLogin(){const accounts=await getAccounts();const existing=accounts.some(a=>a.role==='Kasie');$('accountLogin').hidden=!existing;$('form').hidden=existing;$('recoveryToggle').hidden=!existing;$('firstSetup').hidden=existing;$('ownerUser').required=!existing;$('ownerPass').required=!existing;$('ownerConfirm').required=!existing;$('unlock').textContent=existing?'Pulihkan akses Kasie':'Aktifkan akun Kasie';accountReady=true}
$('recoveryToggle').onclick=()=>{$('form').hidden=!$('form').hidden;$('accountLogin').hidden=!$('form').hidden;status('Kunci asli memberi akses pemulihan Kasie. Jangan bagikan kunci tersebut.')};
$('form').onsubmit=async e=>{e.preventDefault();if(!accountReady||accountOpening)return;accountOpening=true;$('unlock').disabled=true;status('Memeriksa data terenkripsi…');let bytes=null;try{
 const entered=$('key').value.trim();if(!/^[A-Za-z0-9_-]{43}$/.test(entered))throw Error('Format kunci akses tidak sesuai.');
 bytes=from64(entered);const k=await importAES(bytes,true),raw=await readSnapshot(k),items=await loadLocal(k),accounts=await getAccounts();let a=accounts.find(a=>a.role==='Kasie');
 if(!a){if($('ownerPass').value!==$('ownerConfirm').value)throw Error('Ulangan kata sandi tidak cocok.');a=newAccount($('ownerUser').value,'Kasie',null);await provisionAccount(a,$('ownerPass').value,k,raw,items);await saveAccounts([a]);await idbPut('remembered-key',undefined)}else await idbPut('remembered-key',undefined);
 await openEditor(a,k);
 }catch(err){secret=null;status(err.name==='OperationError'?'Kunci akses salah atau data lokal tidak dapat dibuka.':err.message||'Tidak dapat membuka data.')}finally{bytes?.fill(0);$('unlock').disabled=false;accountOpening=false}};
$('accountLogin').onsubmit=async e=>{e.preventDefault();if(!accountReady||accountOpening)return;accountOpening=true;$('loginAccount').disabled=true;status('Memeriksa akun…');let bytes=null;try{
 const a=(await getAccounts()).find(a=>a.username===normUser($('username').value));if(!a||!a.active)throw Error('Username atau kata sandi salah, atau akun dinonaktifkan.');
 bytes=await unlockAccount(a,$('password').value);const k=await importAES(bytes,isEditor(a.role));if(isEditor(a.role))await openEditor(a,k);else await openViewer(a,k);loginFailures=0;
 }catch(err){loginFailures++;await new Promise(r=>setTimeout(r,Math.min(loginFailures*500,5000)));status(err.name==='OperationError'?'Username atau kata sandi salah.':err.message||'Gagal masuk.')}finally{bytes?.fill(0);$('password').value='';$('loginAccount').disabled=false;accountOpening=false}};
function accountNotice(s){$('accountStatus').textContent=s}
async function drawAccounts(){
 if(currentAccount?.role!=='Kasie')return;
 const accounts=await getAccounts(),tbody=$('accountRows');tbody.replaceChildren();
 for(const a of accounts){const tr=document.createElement('tr');for(const x of [a.displayName,a.role,a.afd?'AFD '+a.afd:'Semua',a.active?'Aktif':'Nonaktif']){const td=document.createElement('td');td.textContent=x;tr.append(td)}const td=document.createElement('td'),reset=document.createElement('button');reset.className='secondary';reset.textContent='Reset kata sandi';reset.onclick=()=>showReset(a.id,a.displayName,a.active);td.append(reset);if(a.role!=='Kasie'){const toggle=document.createElement('button');toggle.className='secondary';toggle.textContent=a.active?'Nonaktifkan':'Aktifkan';toggle.onclick=()=>a.active?manageAccount(a.id,'disable'):showReset(a.id,a.displayName,false);td.append(toggle)}tr.append(td);tbody.append(tr)}
}
let accountBusy=false;
$('manageUsers').onclick=async()=>{if(currentAccount?.role!=='Kasie'||!secret)return;$('accountPanel').hidden=false;accountNotice('');await drawAccounts()};
$('closeAccounts').onclick=()=>{if(!accountBusy){$('accountPanel').hidden=true;$('cancelReset').onclick()}};
$('refreshAccounts').onclick=async()=>{if(currentAccount?.role!=='Kasie'||!secret||accountBusy)return;accountBusy=true;try{await saveQueue;accountNotice('Memperbarui salinan terenkripsi…');await refreshViewerAccounts(secret,ownerRaw,localItems);accountNotice('Salinan akun pembaca berhasil diperbarui.');await drawAccounts()}catch(e){accountNotice(e.message)}finally{accountBusy=false}};
$('newRole').onchange=()=>$('afdField').hidden=$('newRole').value!=='Asisten';
$('createAccount').onsubmit=async e=>{e.preventDefault();if(currentAccount?.role!=='Kasie'||!secret||accountBusy)return;accountBusy=true;$('createBtn').disabled=true;try{
 const a=newAccount($('newUser').value,$('newRole').value,+$('newAfd').value),accounts=await getAccounts();if(a.role==='Kasie'||accounts.some(x=>x.username===a.username))throw Error('Username sudah terdaftar.');accountNotice('Mengenkripsi akun…');await saveQueue;await provisionAccount(a,$('newPass').value,secret,ownerRaw,localItems);accounts.push(a);await saveAccounts(accounts);$('newUser').value='';accountNotice('Akun '+a.displayName+' berhasil dibuat pada perangkat ini.');await drawAccounts()
 }catch(err){accountNotice(err.message)}finally{$('newPass').value='';$('createBtn').disabled=false;accountBusy=false}};
let resetTarget=null;
function showReset(id,name,active){resetTarget=id;$('resetTitle').textContent=(active?'Reset kata sandi: ':'Aktifkan kembali: ')+name;$('resetPass').value='';$('resetConfirm').value='';$('resetAccountForm').hidden=false;$('resetPass').focus()}
$('cancelReset').onclick=()=>{if(accountBusy)return;resetTarget=null;$('resetPass').value='';$('resetConfirm').value='';$('resetAccountForm').hidden=true};
$('resetAccountForm').onsubmit=async e=>{e.preventDefault();if(!resetTarget||accountBusy)return;const pass=$('resetPass').value;if(pass!==$('resetConfirm').value){accountNotice('Ulangan kata sandi tidak sama.');return}await manageAccount(resetTarget,'reset',pass);$('resetPass').value='';$('resetConfirm').value='';$('resetAccountForm').hidden=true;resetTarget=null};
async function manageAccount(id,action,pass){
 if(currentAccount?.role!=='Kasie'||!secret||accountBusy)return;accountBusy=true;try{await saveQueue;const accounts=await getAccounts(),a=accounts.find(x=>x.id===id);if(!a)throw Error('Akun tidak ditemukan.');
 if(action==='reset'){if(!validPass(pass))throw Error('Kata sandi minimal 12 karakter.');accountNotice('Mengenkripsi ulang akun…');await provisionAccount(a,pass,secret,ownerRaw,localItems);a.active=true}
 else if(action==='disable'&&a.role!=='Kasie'){if(!confirm('Nonaktifkan '+a.displayName+'?'))return;a.active=false;delete a.password;delete a.ownerWrap;delete a.view;delete a.viewUpdated}
 await saveAccounts(accounts);accountNotice('Akun berhasil diperbarui.');await drawAccounts()
 }catch(err){accountNotice(err.message)}finally{accountBusy=false}}
$('keyfile').onchange=async()=>{const f=$('keyfile').files[0];if(!f)return;const match=(await f.text()).match(/(?:^|\s)([A-Za-z0-9_-]{43})(?=\s|$)/);if(!match){status('File kunci tidak valid.');return}$('key').value=match[1];status('Kunci dibaca dari perangkat. Tekan tombol aktivasi atau pemulihan.')};

window.addEventListener('message',async e=>{if(e.source!==$('app').contentWindow||e.origin!=='null'||!secret||!isEditor(currentAccount?.role))return;const d=e.data,g=generation,k=secret;
 if(!d||!Number.isSafeInteger(d.id))return;
 const reply=(value,error)=>{if(g===generation&&secret===k)e.source.postMessage({type:'RPE_RESULT',id:d.id,value,error},'*')};
 if(d.type==='RPE_PDF'){let doc;try{if(!(d.bytes instanceof ArrayBuffer)||d.bytes.byteLength>35000000)throw Error('PDF maksimal 35 MB.');const lib=await pdfLibrary();doc=await lib.getDocument({data:new Uint8Array(d.bytes),disableFontFace:true,isEvalSupported:false,verbosity:0}).promise;if(doc.numPages>150)throw Error('PDF maksimal 150 halaman.');const pages=[];for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),c=await pg.getTextContent();pages.push(c.items.filter(x=>typeof x.str==='string').map(x=>({str:x.str,transform:x.transform,width:x.width})));}reply(pages)}catch(err){reply(null,err.message||'PDF tidak dapat dibaca.')}finally{if(doc)await doc.destroy().catch(()=>{})}return}
 if(d.type!=='RPE_SAVE'||![ATT,PAY].includes(d.key)||typeof d.value!=='string'||d.value.length>30000000)return;
 saveQueue=saveQueue.then(async()=>{if(g!==generation||secret!==k)throw Error('Sesi berakhir.');const next={...localItems,[d.key]:d.value},iv=crypto.getRandomValues(new Uint8Array(12)),buf=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:LOCAL_AAD},k,enc.encode(JSON.stringify({v:2,items:next})))),all=new Uint8Array(iv.length+buf.length);all.set(iv);all.set(buf,iv.length);await idbPut('updates',to64(all));localItems=next;localStorage.removeItem(STORE);const stamp=new Date().toISOString();await idbPut('updated',stamp).catch(()=>{});$('lastUpdate').textContent='Update: '+new Date(stamp).toLocaleString('id-ID');$('cache').textContent='Perubahan lokal terenkripsi';reply(true);try{await refreshViewerAccounts(k,ownerRaw,localItems)}catch(e){$('cache').textContent='Data tersimpan; akun pembaca belum diperbarui'}}).catch(err=>{reply(null,err.message||'Gagal simpan lokal');$('cache').textContent='Gagal simpan lokal'});
});
$('updatePdf').onclick=()=>$('app').contentWindow.postMessage({type:'RPE_NAV'},'*');
$('lock').onclick=async()=>{if(accountBusy)return;await saveQueue;try{await idbPut('remembered-key',undefined)}catch(e){$('cache').textContent='Gagal menghapus ingatan perangkat';return}generation++;secret=null;ownerRaw=null;currentAccount=null;localItems={};$('app').srcdoc='';$('app').hidden=true;$('login').hidden=false;$('lock').hidden=true;$('updatePdf').hidden=true;$('manageUsers').hidden=true;$('activeUser').hidden=true;$('accountPanel').hidden=true;$('cancelReset').onclick();document.body.classList.remove('unlocked');await configureLogin();status('Sesi telah keluar.');checkedCache()};
infoSnapshot();init();(async()=>{try{await idbPut('remembered-key',undefined);await configureLogin()}catch(e){status('Penyimpanan akun lokal belum tersedia. Gunakan browser terbaru dan izinkan penyimpanan.')}})();
