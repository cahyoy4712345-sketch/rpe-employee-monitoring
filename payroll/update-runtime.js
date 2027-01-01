/* Runtime extension for the existing private 2026 dashboard; no employee data. */
function rpePayrollParse(pages,month,year=2026){
 const english=['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
 const numeric=/^-?\d[\d,]*-?$/;
 function amount(s){if(!numeric.test(s)||s.startsWith('-')&&s.endsWith('-'))throw Error('Angka payroll tidak valid');const n=Number(s.replace(/,/g,'').replace(/-$/,''))*(s.endsWith('-')?-1:1);if(!Number.isSafeInteger(n))throw Error('Angka payroll di luar batas');return n}
 let rows=[],grand=null,gangSum=0,gangTotals=0,ids=new Set();
 for(let i=0;i<pages.length;i++){
 const items=pages[i],lines=[];
 for(const w of items.filter(x=>x.str&&x.str.trim()).sort((a,b)=>b.transform[5]-a.transform[5]||a.transform[4]-b.transform[4])){let l=lines.find(l=>Math.abs(l.y-w.transform[5])<2.6);if(!l)lines.push(l={y:w.transform[5],a:[]});l.a.push(w)}
 const texts=lines.map(l=>l.a.sort((a,b)=>a.transform[4]-b.transform[4]).map(w=>w.str.trim()).join(' ').replace(/\s+/g,' ').trim());
 const txt=texts.join(' '),mm=txt.match(/Bulan\s*:\s*([A-Za-z]+)\s+(\d{4})/i);
 if(!mm||english.indexOf(mm[1].toUpperCase())+1!==month||+mm[2]!==year)throw Error('Bulan/tahun PDF tidak cocok pada halaman '+(i+1)+'.');
 if(!/RAMPA\s+ESTATE/i.test(txt)||!/DAFTAR\s+GAJI\s+BESAR/i.test(txt))throw Error('Bukan Daftar Gaji Besar Rampa Estate pada halaman '+(i+1)+'.');
 const meta=k=>{const l=texts.find(x=>new RegExp('^'+k+'\\s*:', 'i').test(x));return l?l.replace(new RegExp('^'+k+'\\s*:\\s*','i'),''):''};
 const division=meta('Divisi'),gang=meta('Nomor Gang');if(!division||!/^\d{4}$/.test(gang))throw Error('Divisi/gang tidak terbaca halaman '+(i+1));
 for(const text of texts){
 if(/^Gang Total\s+/i.test(text)){const n=amount(text.split(' ').at(-1));if(n!==gangSum)throw Error('Total gang tidak cocok pada halaman '+(i+1)+'.');gangSum=0;gangTotals++;continue}
 if(/^Grand Total\s+/i.test(text)){if(grand!==null)throw Error('Grand Total ganda');grand=amount(text.split(' ').at(-1));continue}
 const m=text.match(/^\d+\s+(\d{3,10})\s+(.+)$/);if(!m)continue;
 const parts=m[2].split(/\s+/),nums=parts.slice(-16),name=parts.slice(0,-16).join(' '),nik=m[1].replace(/^0+(?=\d)/,'');
 if(!name||nums.length!==16||!nums.every(x=>numeric.test(x)))throw Error('Baris payroll tidak terbaca di halaman '+(i+1)+'.');
 const v=nums.map(amount);if(v[9]-v[14]!==v[15])throw Error('Gaji kotor - potongan tidak cocok halaman '+(i+1)+'.');
 if(ids.has(nik))throw Error('NIK ganda di bulan ini');ids.add(nik);
 rows.push({month,nik,name,division,gang,pm:v[0],base:v[1],harvest:v[2],nonharvest:v[3],overtime:v[4],rapel:v[5],bpjs:v[6],thr:v[7],rice:v[8],gross:v[9],tax:v[10],advance:v[11],bpjsTotal:v[12],allowance:v[13],deductions:v[14],net:v[15]});gangSum+=v[15];
 }
 }
 if(!rows.length||!gangTotals||gangSum!==0||grand===null||rows.reduce((a,r)=>a+r.net,0)!==grand)throw Error('Data tidak lengkap atau Grand Total tidak cocok. Data lama tidak diubah.');
 return {rows,grand,gangTotals};
}
const uploadPanel=document.createElement('div');uploadPanel.className='panel no-print';uploadPanel.innerHTML='<h2>Update gaji & premi bulanan dari PDF</h2><p class="muted">Daftar Gaji Besar Rampa Estate • PDF teks • Tahun 2026. Data bulan lain tetap utuh.</p><div class="filters"><div><label>BULAN UPDATE</label><select id="payImportMonth"></select></div><div><label>FILE PDF GAJI</label><input id="payImportFile" type="file" accept="application/pdf,.pdf"></div><div class="filter-actions"><button id="payImport" class="primary">Baca & update gaji</button></div></div><div class="note" id="payImportStatus">Pilih bulan dan PDF gaji.</div>';
el('sourceTab').insertBefore(uploadPanel,el('sourceTab').children[1]);
el('payImportMonth').innerHTML=opt('','Pilih bulan')+dpMonths.map((m,i)=>opt(i+1,m+' 2026')).join('');
el('payImport').onclick=async()=>{const m=+el('payImportMonth').value,f=el('payImportFile').files[0],b=el('payImport'),s=el('payImportStatus');if(!m||!f){s.textContent='Pilih bulan dan PDF gaji.';return}b.disabled=true;try{
 s.textContent='Membaca PDF dan memeriksa total…';const doc=await window.rpePdfProxy.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise, pages=[];for(let p=1;p<=doc.numPages;p++)pages.push((await (await doc.getPage(p)).getTextContent()).items);
 const result=rpePayrollParse(pages,m,2026);if(!confirm('Ganti data gaji '+dpMonthLabel(m)+'?\n'+result.rows.length+' karyawan • '+result.gangTotals+' gang • Upah dibayar '+rup(result.grand)+'\nData bulan lain tidak diubah.')){s.textContent='Dibatalkan. Data tidak berubah.';return}
 const next=P.filter(r=>r.month!==m).concat(result.rows);await window.rpeSecureStorage.save('rpe-payroll-2026',JSON.stringify(next));P.splice(0,P.length,...next);
 dpLatest=Math.max(...P.map(r=>r.month));el('dpMonth').innerHTML=uniq(P.map(r=>r.month)).sort((a,b)=>a-b).map(v=>opt(v,dpMonthLabel(v))).join('');el('dpMonth').value=String(dpLatest);
 el('payDiv').innerHTML=opt('','Total RPE')+uniq(P.map(r=>r.division)).sort().map(v=>opt(v,v)).join('');el('dpJobUnit').innerHTML=el('payDiv').innerHTML;page=0;all=false;renderPayroll();renderPayrollDashboard();s.textContent='Berhasil disimpan terenkripsi: '+dpMonthLabel(m)+' • '+result.rows.length+' karyawan • '+rup(result.grand);el('payImportFile').value='';
 }catch(e){s.textContent='Tidak dapat memperbarui: '+e.message}finally{b.disabled=false}};
