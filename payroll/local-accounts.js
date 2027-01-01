/* RPE local account encryption. No credentials, employee records, or network calls. */
const ACCOUNT_STORE='local-accounts-v1',ITER=600000,ROLES=['Kasie','Admin','Manager','Askep','Asisten'];
const normUser=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const validUser=v=>/^[a-z0-9 ._-]{3,40}$/.test(normUser(v));
const validPass=v=>typeof v==='string'&&v.length>=12&&v.length<=128;
const b64bytes=s=>from64(s);
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function passwordKey(password,salt){const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITER,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(k,bytes,aad){const iv=random(12),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(aad)},k,bytes));return {iv:to64(iv),ciphertext:to64(cipher)}}
async function unseal(k,packet,aad){return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64bytes(packet.iv),additionalData:enc.encode(aad)},k,b64bytes(packet.ciphertext)))}
const accountAAD=a=>'RPE-ACCOUNT-v1|'+a.id+'|'+a.username+'|'+a.role+'|'+(a.afd||'');
const importAES=(raw,extractable=false)=>crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},extractable,['encrypt','decrypt']);
async function wrapPassword(a,pass,raw){if(!validPass(pass))throw Error('Gunakan kata sandi baru minimal 12 karakter.');const salt=random(16),k=await passwordKey(pass,salt);return {salt:to64(salt),...await seal(k,raw,accountAAD(a))}}
async function unlockAccount(a,pass){if(!a.active)throw Error('Akun tidak aktif. Hubungi Kasie.');const k=await passwordKey(pass,b64bytes(a.password.salt));return unseal(k,a.password,accountAAD(a))}
function newAccount(username,role,afd){if(!validUser(username)||!ROLES.includes(role)||role==='Asisten'&&![1,2,3].includes(afd))throw Error('Username atau hak akses tidak valid.');return {id:crypto.randomUUID(),username:normUser(username),displayName:username.trim(),role,afd:role==='Asisten'?afd:null,active:true}}
async function getAccounts(){const a=await idbGet(ACCOUNT_STORE);return Array.isArray(a)?a:[]}
async function saveAccounts(a){await idbPut(ACCOUNT_STORE,a)}
const isEditor=role=>role==='Kasie'||role==='Admin';
function getJsonScript(html,id){const re=new RegExp('<script id="'+id+'" type="application/json">([\\s\\S]*?)<\\/script>'),m=html.match(re);if(!m)throw Error('Format dashboard belum didukung.');return {re,data:JSON.parse(m[1])}}
function projectSnapshot(raw,items,afd){
 const ds=getJsonScript(raw,'dataset'),py=getJsonScript(raw,'payrollData'),att=items[ATT]?JSON.parse(items[ATT]):ds.data,pay=items[PAY]?JSON.parse(items[PAY]):py.data;
 const match=r=>!afd||String(r.division).trim().toUpperCase()==='DIVISI '+afd;
 const rows=att.rows.filter(match),master=ds.data.master.filter(match),payroll=pay.filter(match);
 const sources=att.sources.map(s=>({...s,rows:rows.filter(r=>r.month===s.month).length,file:'Laporan absensi '+s.month,partial:afd?true:s.partial}));
 const json=x=>JSON.stringify(x).replace(/</g,'\\u003c');
 let html=raw.replace(ds.re,()=>'<script id="dataset" type="application/json">'+json({rows,sources,master})+'</script>').replace(py.re,()=>'<script id="payrollData" type="application/json">'+json(payroll)+'</script>');
 // AFD projections never carry the full dataset or stale full-estate aggregates.
 if(afd){html=html.replace(/<option value="(?:DIVISI [123]|DIVISI KANTOR|DIVISI TRAKSI)">[^<]*<\/option>/g,'');html=html.replace(/const units=\['DIVISI 1','DIVISI 2','DIVISI 3','DIVISI KANTOR','DIVISI TRAKSI'\]/,"const units=['DIVISI "+afd+"']").replace('const totalArea=3365.27;','const totalArea='+({1:1138.23,2:1184.25,3:1042.79}[afd])+';').replaceAll('Total RPE','Total AFD '+afd).replaceAll('Seluruh RPE','AFD '+afd)}
 return html;
}
async function encryptView(a,raw,items,viewerKey){const html=projectSnapshot(raw,items,a.afd),zip=await new Response(new Blob([html]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();return seal(viewerKey,new Uint8Array(zip),'RPE-VIEW-v1|'+a.id)}
async function decryptView(a,key){const zipped=await unseal(key,a.view,'RPE-VIEW-v1|'+a.id);return new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).text()}
async function provisionAccount(a,pass,ownerKey,raw,items){
 if(isEditor(a.role)){const keyBytes=new Uint8Array(await crypto.subtle.exportKey('raw',ownerKey));a.password=await wrapPassword(a,pass,keyBytes);keyBytes.fill(0)}
 else{const keyBytes=random(32),viewKey=await importAES(keyBytes);a.password=await wrapPassword(a,pass,keyBytes);a.ownerWrap=await seal(ownerKey,keyBytes,'RPE-VIEW-OWNER-v1|'+a.id);keyBytes.fill(0);a.view=await encryptView(a,raw,items,viewKey);a.viewUpdated=new Date().toISOString()}
 return a;
}
async function refreshViewerAccounts(ownerKey,raw,items){const accounts=await getAccounts();for(const a of accounts){if(isEditor(a.role)||!a.active)continue;const bytes=await unseal(ownerKey,a.ownerWrap,'RPE-VIEW-OWNER-v1|'+a.id),key=await importAES(bytes);bytes.fill(0);a.view=await encryptView(a,raw,items,key);a.viewUpdated=new Date().toISOString()}await saveAccounts(accounts)}
