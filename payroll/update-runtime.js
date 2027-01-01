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

/* Private dashboard and exports use the same calculation model. */
function rpeWageRanking(records,period,bi){
 const slice=dpSlices(records,bi)[period],unitGroups=divisionData(slice);
 return unitGroups.map(([unit,rs])=>{
  const people=[...grp(rs,r=>r.nik)].map(([nik,rs])=>{
   const last=[...rs].sort((a,b)=>b.month-a.month)[0],matched=rs.filter(r=>r.status==='matched');
   return {nik,name:last.name,job:last.job,months:uniq(rs.map(r=>r.month)).length,matched:matched.length,net:sum(rs,r=>r.net),prem:sum(rs,premium),K:matched.length?sum(matched,r=>r.K):null,M:matched.length?sum(matched,r=>r.M):null};
  });
  const highest=[...people].sort((a,b)=>b.net-a.net||a.nik.localeCompare(b.nik)).slice(0,10);
  const lowest=[...people].sort((a,b)=>a.net-b.net||a.nik.localeCompare(b.nik)).slice(0,10);
  return {unit,count:people.length,highest,lowest};
 });
}
const rankPanel=document.createElement('div');rankPanel.className='panel dp-panel';rankPanel.id='rpeWageRank';
rankPanel.innerHTML='<div class="panel-head"><div><h2>Ranking upah dibayar per AFD / unit</h2><p class="muted">10 tertinggi dan 10 terendah per unit, berdasarkan upah dibayar.</p></div></div><div class="dp-filters no-print"><div><label for="rpeWagePeriod">PERIODE RANKING</label><select id="rpeWagePeriod"><option value="0">BL · Bulan lalu</option><option value="1" selected>BI · Bulan ini</option><option value="2">SBI · Kumulatif</option></select></div><div><label for="rpeWageUnit">AFD / UNIT</label><select id="rpeWageUnit"><option value="">Seluruh RPE</option></select></div></div><p class="muted">Bulan = absensi cocok / bulan payroll. K dan M hanya dari absensi yang cocok.</p><div id="rpeWageRankBody"></div>';
el('payDash').after(rankPanel);
const wageRankHead=['No','NIK / nama','Jabatan','Bulan','K','M','Total premi','Upah dibayar'];
function rpeWageRows(list){return list.map((r,i)=>[i+1,r.nik+' / '+r.name,r.job,r.matched+'/'+r.months,r.K??'—',r.M??'—',rup(r.prem),rup(r.net)])}
function rpeRankingScope(){
 const {a,bi}=dpScopeData(),period=Number(el('rpeWagePeriod').value),unit=el('rpeWageUnit').value,groups=rpeWageRanking(a,period,bi).filter(g=>!unit||g.unit===unit);
 return {bi,period,unit,groups,label:dpPeriodTitles(bi)[period].join(' · ')};
}
function renderRpeWageRanks(){
 const selector=el('rpeWageUnit'),old=selector.value,units=uniq(P.map(r=>r.division)).sort((a,b)=>a.localeCompare(b,'id',{numeric:true}));
 selector.innerHTML=opt('','Seluruh RPE')+units.map(x=>opt(x,x)).join('');selector.value=units.includes(old)?old:'';
 const {groups,label}=rpeRankingScope();
 const table=(list)=>'<div class="scroll"><table><thead><tr>'+wageRankHead.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rpeWageRows(list).map(r=>'<tr>'+r.map((v,i)=>'<td'+(i>=3?' class="num"':'')+'>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 el('rpeWageRankBody').innerHTML=groups.length?groups.map(g=>'<section class="rpe-wage-unit"><h3>'+esc(g.unit)+' · '+esc(label)+' · '+money(g.count)+' TK</h3><div class="rpe-wage-grid"><div><h4>10 upah tertinggi</h4>'+table(g.highest)+'</div><div><h4>10 upah terendah</h4>'+table(g.lowest)+'</div></div>'+(g.count<20?'<p class="muted">Daftar dapat beririsan karena jumlah TK di bawah 20.</p>':'')+'</section>').join(''):'<p class="muted">Belum ada data pada periode/unit ini.</p>';
}
el('rpeWagePeriod').onchange=renderRpeWageRanks;el('rpeWageUnit').onchange=renderRpeWageRanks;
const rpeOldPayrollDashboard=renderPayrollDashboard;
renderPayrollDashboard=function(){rpeOldPayrollDashboard();renderRpeWageRanks()};
el('dpMonth').onchange=renderPayrollDashboard;el('dpJobUnit').onchange=renderPayrollDashboard;

function rpeAddPayrollPages(){
 const {bi,unit,a,j,units,jobs}=dpScopeData(),periods=dpPeriodTitles(bi),pages=[];
 const add=(title,sub,head,rr,widths,n=8,lines=[])=>{
  const count=Math.max(1,Math.ceil(rr.length/n));for(let i=0;i<count;i++)pages.push({title:title+(count>1?' ('+(i+1)+'/'+count+')':''),sub,head,rows:rr.slice(i*n,(i+1)*n),widths,lines:i===0?lines:[]});
 };
 const vals=t=>t?[money(t.n)+' / '+money(t.rows),rup(t.gross),rup(t.prem),rup(t.avgPrem),rup(t.net),rup(t.avg)]:Array(6).fill('—');
 const extreme=v=>v?v.name+' ('+v.nik+') / '+v.months+' bln':'—';
 const metrics=['TK unik / TK-bulan','Gaji kotor','Total premi','Rata-rata premi','Upah dibayar','Rata pendapatan','Upah tertinggi','Nama tertinggi','Upah terendah','Nama terendah'];
 const summary=dpSlices(a,bi).map(b=>{const t=dpStats(b);return [...vals(t),t?rup(t.max.net):'—',t?extreme(t.max):'—',t?rup(t.min.net):'—',t?extreme(t.min):'—']});
 add('Payroll Monitoring · Total RPE','Periode payroll mengikuti pilihan BI pada dashboard.',['Indikator',...periods.map(p=>p.join(' · '))],metrics.map((m,i)=>[m,...summary.map(x=>x[i])]),[.25,.25,.25,.25],10);
 const groupPages=(label,groups,total,sub)=>{
  const all=[['TOTAL',total],...groups];
  periods.forEach((period,i)=>{
   const ps=period.join(' · ');
   add('Payroll '+label+' · '+period[0],sub+' | '+ps,['Kelompok','TK unik / bulan','Gaji kotor','Total premi','Rata premi','Upah dibayar','Rata pendapatan'],all.map(([name,rs])=>[name,...vals(dpStats(dpSlices(rs,bi)[i]))]),[.20,.10,.14,.13,.13,.15,.15],8);
   add('Upah tertinggi & terendah · '+label+' · '+period[0],sub+' | '+ps,['Kelompok','Nama tertinggi / NIK / bulan','Upah tertinggi','Nama terendah / NIK / bulan','Upah terendah'],all.map(([name,rs])=>{const t=dpStats(dpSlices(rs,bi)[i]);return [name,t?extreme(t.max):'—',t?rup(t.max.net):'—',t?extreme(t.min):'—',t?rup(t.min.net):'—']}),[.20,.25,.15,.25,.15],8);
  });
 };
 groupPages('per AFD / unit',units,a,'Seluruh RPE');groupPages('per jabatan',jobs,j,unit||'Total RPE');
 const rank=rpeRankingScope();for(const g of rank.groups){for(const [title,list] of [['10 upah tertinggi',g.highest],['10 upah terendah',g.lowest]])add(title+' · '+g.unit,rank.label+' | '+money(g.count)+' TK',wageRankHead,rpeWageRows(list),[.055,.23,.21,.075,.065,.065,.14,.16],10,['Bulan = bulan absensi cocok / bulan payroll. K dan M hanya dari absensi cocok.',...(g.count<20?['Daftar dapat beririsan karena jumlah TK di bawah 20.']:[])])}
 return pages;
}
reportNames.payroll='Gaji & Premi';
const rpeOldReportPages=reportPages;
reportPages=function(){
 const mode=activeReport();if(mode==='payroll')return rpeAddPayrollPages();if(mode!=='dashboard')return rpeOldReportPages();
 const t=stats(rows()),scope=el('scope').textContent;
 const kpi={title:'Dashboard RPE · Ringkasan',sub:scope,head:['Indikator','Nilai'],rows:[['TK unik',fmt(t.n)],['Hari K',fmt(t.k)],['Hari tidak hadir',fmt(t.abs)],['% hadir / HK*',pct(t.rate)],['% tidak hadir / HK*',pct(t.absRate)],['TK tidak hadir',fmt(t.tkAbs)],['% TK tidak hadir',pct(t.tkRate)],['Total HK terpilih',fmt(t.total)]],widths:[.64,.36],lines:[el('coverage').textContent]};
 const top=el('top'),tableRows=top?.querySelectorAll?[...top.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(c=>c.textContent.trim())):[];
 const topHead=top?.querySelectorAll?[...top.querySelectorAll('thead th')].map(c=>c.textContent.trim()):[];
 const topPages=topHead.length?[0,5].filter(i=>i===0||tableRows.length>i).map(i=>({title:'10 karyawan dengan kode M terbanyak'+(tableRows.length>5?' ('+(i/5+1)+'/2)':''),sub:scope,head:topHead,rows:tableRows.slice(i,i+5),widths:[.05,.075,.14,.07,.09,.22,.075,.07,.07,.07,.07],lines:['Urutan jumlah kode M tercatat; verifikasi dengan HR.']})):[];
 return [kpi,...rpeOldReportPages(),...topPages,...rpeAddPayrollPages()];
};
