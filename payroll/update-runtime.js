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

/* Dashboard-quality, entirely local, vector PDF. Financial and attendance values use the live dashboard model. */
function rpeVisualDashboardPdf(){
 const W=842,H=595,M=24,CW=W-2*M,BOTTOM=553;
 const C={red:'0.56 0.075 0.135',red2:'0.65 0.12 0.18',dark:'0.105 0.15 0.21',muted:'0.35 0.40 0.46',green:'0.06 0.45 0.31',ink:'0.12 0.17 0.23',line:'0.86 0.88 0.90',bg:'0.945 0.95 0.96',white:'1 1 1',rose:'0.995 0.955 0.957',soft:'0.975 0.98 0.985',gold:'0.94 0.66 0.40'};
 let pages=[],stream='',section='',sub='',Y=0;
 const n=x=>Number(x.toFixed(2));
 const clean=v=>String(v??'—').replace(/[—–]/g,'-').replace(/·|•/g,' / ').replace(/÷/g,'/').replace(/[^\x20-\x7e]/g,' ');
 const escPdf=v=>clean(v).replace(/[\\()]/g,'\\$&');
 // Conservative Helvetica widths for amount labels and variable-length names.
 const width=(v,size,bold=false)=>[...clean(v)].reduce((s,c)=>s+(c===' '?0.278:/[ilI.,:;!|']/.test(c)?0.27:/[MW@%]/.test(c)?0.90:/[A-Z]/.test(c)?0.69:/[0-9]/.test(c)?0.56:0.54),0)*size*(bold?1.05:1);
 function wrap(v,w,size,bold=false){
  const words=clean(v).split(/\s+/),out=[];let line='';
  for(let word of words){while(width(word,size,bold)>w&&word.length>1){let i=1;while(i<word.length&&width(word.slice(0,i+1),size,bold)<=w)i++;if(line){out.push(line);line=''}out.push(word.slice(0,i));word=word.slice(i)}
   if(line&&width(line+' '+word,size,bold)>w){out.push(line);line=word}else line+=(line?' ':'')+word;
  }if(line||!out.length)out.push(line);return out;
 }
 function rect(x,y,w,h,fill,stroke=null){if(w<=0||h<=0)return;stream+='q '+fill+' rg '+(stroke?stroke+' RG 0.55 w ':'')+n(x)+' '+n(H-y-h)+' '+n(w)+' '+n(h)+' re '+(stroke?'B':'f')+' Q\n'}
 function text(x,y,v,size=10,b=false,col=C.ink,align='left',max=Infinity){let a=clean(v);while(width(a,size,b)>max&&size>6.5)size-=0.25;let xx=align==='right'?x-width(a,size,b):align==='center'?x-width(a,size,b)/2:x;stream+='BT '+col+' rg /F'+(b?2:1)+' '+n(size)+' Tf 1 0 0 1 '+n(xx)+' '+n(H-y)+' Tm ('+escPdf(a)+') Tj ET\n'}
 function lines(x,y,v,w,size=9,b=false,col=C.ink,leading=size+3){for(const l of wrap(v,w,size,b)){text(x,y,l,size,b,col);y+=leading}return y}
 function line(x,y,w,col=C.line){rect(x,y,w,.65,col)}
 function finish(){if(stream)pages.push(stream);stream=''}
 function page(title,description=''){
  finish();section=title;sub=description;
  rect(0,0,W,H,C.bg);rect(0,0,W,57,C.red);rect(W-8,0,8,57,C.gold);
  text(M,16,'PT PARIPURNA SWAKARSA  /  RAMPA ESTATE',9,true,C.white);text(M,41,title,21,true,C.white,'left',CW-120);text(W-M-7,18,'INTERNAL',9,true,C.white,'right');text(W-M-7,39,'RPE.',20,true,C.white,'right');
  Y=70;if(description)Y=lines(M,Y,description,CW,9,false,C.muted,11);Y+=9;
 }
 function room(h){if(Y+h>BOTTOM&&Y>95)page(section+' - lanjutan',sub)}
 function panelTitle(title,subline=''){text(M,Y,title,13,true,C.dark);Y+=16;if(subline){Y=lines(M,Y,subline,CW,8.3,false,C.muted,11);Y+=5}}
 function card(x,y,w,h,fill=C.white){rect(x,y,w,h,fill,C.line)}
 function kpiGrid(cards,cols=4){
  const g=7,w=(CW-g*(cols-1))/cols,h=60;for(let i=0;i<cards.length;i++){const [label,val,desc,col]=cards[i];const x=M+(i%cols)*(w+g),y=Y+Math.floor(i/cols)*(h+g);card(x,y,w,h);rect(x+10,y+9,25,2.5,col||C.red);text(x+10,y+22,label,8,true,C.muted,'left',w-20);text(x+10,y+42,val,21,true,col||C.dark,'left',w-20);text(x+10,y+54,desc,7.3,false,C.muted,'left',w-20)}Y+=Math.ceil(cards.length/cols)*(h+g);
 }
 function valueRow(x,y,w,label,value,col=C.ink,size=8.3){text(x,y,label,7.8,false,C.muted,'left',w*.49);text(x+w,y,value,size,true,col,'right',w*.52)}
 function extremeRow(x,y,w,t,label,isHigh){valueRow(x,y,w,label,rup(t.net),isHigh?C.green:C.red,8.3);text(x,y+10,t.name+' / '+t.months+' bln',7.3,false,C.muted,'left',w);return y+21}
 function financial(x,y,w,t,large=false){
  if(!t){text(x,y+12,'Belum ada data',9,false,C.muted);return}
  if(large){text(x,y+7,'Total gaji kotor',8,false,C.muted);text(x,y+24,rup(t.gross),17,true,C.dark,'left',w);y+=39}
  else{valueRow(x,y,w,'TK unik / TK-bulan',money(t.n)+' / '+money(t.rows));y+=11;valueRow(x,y,w,'Gaji kotor',rup(t.gross));y+=11}
  valueRow(x,y,w,'Total premi',rup(t.prem));y+=11;valueRow(x,y,w,'Rata-rata premi',rup(t.avgPrem));y+=11;
  line(x,y-4,w);y+=4;valueRow(x,y,w,'Upah dibayar',rup(t.net));y+=11;valueRow(x,y,w,'Rata pendapatan',rup(t.avg));y+=11;
  if(large){valueRow(x,y,w,'TK unik / TK-bulan',money(t.n)+' / '+money(t.rows));y+=13}
  y=extremeRow(x,y,w,t.max,'Tertinggi',true);extremeRow(x,y,w,t.min,'Terendah',false);
 }
 const {a,j,bi,unit,units,jobs}=dpScopeData(),periods=dpPeriodTitles(bi),scope=el('scope').textContent,t=stats(rows());
 page('Dashboard RPE',scope);
 const cover=el('coverage').textContent;Y=lines(M,Y,cover,CW,8.2,false,C.muted,10);Y+=6;
 kpiGrid([['TK UNIK',fmt(t.n),'NIK tercatat'],['HARI K',fmt(t.k),'Kode kerja',C.green],['HARI TIDAK HADIR',fmt(t.abs),'M + sakit + cuti + izin',C.red],['% HADIR / HK*',pct(t.rate),'K / HK terpilih',C.green],['% TIDAK HADIR / HK*',pct(t.absRate),'TH / HK terpilih',C.red],['TK TIDAK HADIR',fmt(t.tkAbs),'Minimal satu kode TH'],['% TK TIDAK HADIR',pct(t.tkRate),'TK TH / TK unik'],['TOTAL HK TERPILIH',fmt(t.total),'K + seluruh kode TH*']]);
 Y+=6;panelTitle('Payroll Monitoring','Rekap Rampa Estate - Rupiah | BI: '+periods[1][1]);
 const gap=8,w=(CW-gap*2)/3,cardH=190;
 dpSlices(a,bi).forEach((rs,i)=>{const x=M+i*(w+gap);card(x,Y,w,cardH,i===1?C.rose:C.white);text(x+12,Y+17,periods[i][0],12,true,C.red);text(x+41,Y+17,periods[i][1],9,true,C.muted,'left',w-52);financial(x+12,Y+28,w-24,dpStats(rs),true)});Y+=cardH+12;
 lines(M,Y,'Rata-rata = total / TK-bulan (termasuk premi nol). SBI tertinggi/terendah = total upah per NIK hingga BI. Nilai nol/negatif mengikuti sumber; verifikasi HR.',CW,8,false,C.muted,10);

 function groupTable(title,items,total,subtitle){
  const groupRows=[[title.includes('AFD')?'TOTAL RPE':'TOTAL',total],...items],labelW=138,periodW=(CW-labelW)/3,rh=122,hdr=36;
  let offset=0;
  while(offset<groupRows.length){
   page(title+(offset?' - lanjutan':''),subtitle);
   const top=Y;rect(M,top,CW,hdr,C.dark);text(M+9,top+21,'KELOMPOK',9,true,C.white);
   for(let i=0;i<3;i++){const x=M+labelW+i*periodW;rect(x,top,periodW,hdr,i===1?C.red:C.dark);text(x+9,top+14,periods[i][0],10,true,C.white);text(x+9,top+27,periods[i][1],8.1,false,C.white,'left',periodW-16)}
   Y+=hdr;
   let count=0;
   while(offset<groupRows.length&&Y+rh<=BOTTOM-8){
    const [name,rs]=groupRows[offset],isTotal=offset===0,base=isTotal?'0.91 0.95 0.93':offset%2?C.white:C.soft;
    card(M,Y,CW,rh,base);rect(M+labelW+periodW,Y,periodW,rh,isTotal?'0.93 0.945 0.94':C.rose);
    lines(M+9,Y+18,name,labelW-18,10,true,C.dark,12);
    dpSlices(rs,bi).forEach((slice,i)=>{let x=M+labelW+i*periodW;rect(x,Y,.5,rh,C.line);financial(x+8,Y+13,periodW-16,dpStats(slice),false)});
    Y+=rh;offset++;count++;
   }if(!count)throw Error('Ukuran halaman laporan terlalu kecil.');
  }
 }
 groupTable('Payroll per AFD / unit',units,a,'BL, BI dan SBI berdampingan - Seluruh RPE');
 groupTable('Payroll per jabatan',jobs,j,(unit||'Total RPE')+' - Jabatan berdasarkan master Desember 2026, bukan riwayat mutasi.');

 function tableHeight(head,rr,ws,fs=8.4,compact=false){let h=Math.max(compact?24:26,...head.map((s,i)=>wrap(s,ws[i]-12,fs,true).length*(fs+2)+10));for(const r of rr)h+=Math.max(compact?15.5:18,...r.map((s,i)=>wrap(s,ws[i]-12,fs,false).length*(fs+2)+(compact?4:7)));return h}
 function tableDraw(head,rr,weights,options={}){
  const fs=options.fs||8.4,ws=weights.map(x=>x*CW),hh=Math.max(options.rank?24:26,...head.map((s,i)=>wrap(s,ws[i]-12,fs,true).length*(fs+2)+10));let x=M;
  rect(M,Y,CW,hh,options.headColor||C.dark);
  for(let i=0;i<head.length;i++){lines(x+6,Y+fs+5,head[i],ws[i]-12,fs,true,C.white,fs+2);x+=ws[i]}Y+=hh;
  for(let k=0;k<rr.length;k++){const r=rr[k],rh=Math.max(options.rank?15.5:18,...r.map((s,i)=>wrap(s,ws[i]-12,fs,false).length*(fs+2)+(options.rank?4:7)));rect(M,Y,CW,rh,k%2===0?C.white:C.soft);x=M;
   for(let i=0;i<r.length;i++){const col=options.rank&&i===r.length-1?(options.headColor===C.green?C.green:C.red):C.ink;lines(x+6,Y+fs+3,r[i],ws[i]-12,fs,options.rank&&i===r.length-1,col,fs+2);x+=ws[i]}
   line(M,Y+rh,CW);Y+=rh;
  }
 }
 const rank=rpeRankingScope(),rankW=[.045,.235,.218,.073,.055,.055,.15,.169];
 for(const g of rank.groups){
  const highest=rpeWageRows(g.highest),lowest=rpeWageRows(g.lowest),rankSub=rank.label+' - '+money(g.count)+' TK | Bulan = absensi cocok / bulan payroll. K dan M hanya dari absensi cocok.';
  page('Ranking upah - '+g.unit,rankSub);
  const fs=8.0;
  panelTitle('10 upah tertinggi');tableDraw(wageRankHead,highest,rankW,{fs,rank:true,headColor:C.green});Y+=14;
  if(Y+18+tableHeight(wageRankHead,lowest,rankW.map(v=>v*CW),fs,true)>BOTTOM)page('Ranking upah - '+g.unit+' (terendah)',rankSub);
  panelTitle('10 upah terendah');tableDraw(wageRankHead,lowest,rankW,{fs,rank:true,headColor:C.red});
  if(g.count<20&&Y+16<BOTTOM)lines(M,Y+12,'Daftar dapat beririsan karena jumlah TK di bawah 20.',CW,8,false,C.muted);
 }

 // Active attendance details and actual dashboard chart. Merge older page fragments into continuous tables.
 const attendance=rpeOldReportPages();
 const merged=[];for(const p of attendance){const base=p.title.replace(/ \(\d+\/\d+\)$/,'');const prev=merged[merged.length-1];if(prev&&!p.chart&&!prev.chart&&prev.title===base&&JSON.stringify(prev.head)===JSON.stringify(p.head)){prev.rows.push(...p.rows)}else merged.push({...p,title:base,rows:p.rows?[...p.rows]:[]})}
 const chart=merged.find(p=>p.chart);
 if(chart){
  page('Grafik bulanan & distribusi absensi',chart.sub||scope);
  panelTitle(chart.title, 'Grafik mengikuti filter selain periode. Parsial berwarna emas.');
  const chartY=Y,chartH=185,slot=(CW-22)/chart.chart.length,max=Math.max(1,...chart.chart.map(x=>x[1]||0));card(M,chartY,CW,chartH+36);
  for(let z=0;z<=4;z++)line(M+9,chartY+16+z*40,CW-18,'0.90 0.91 0.93');
  chart.chart.forEach(([label,v,partial],i)=>{const x=M+11+i*slot,h=v==null?0:Math.max(1,150*v/max),base=chartY+176;rect(x+slot*.27,base-h,slot*.46,h,partial?C.gold:C.red2);text(x+slot/2,base-h-5,v==null?'--':chart.chartPercent?pct(v):fmt(v),8,true,C.dark,'center',slot-3);text(x+slot/2,base+15,label+(partial?' *':''),8,false,C.muted,'center')});
  Y=chartY+chartH+50;panelTitle('Distribusi seluruh kode','Persentase seluruh sel tanggal, termasuk kosong.');
  const gg=[['Kerja (K)',t.k,C.green],['Tidak hadir (HK*)',t.abs,C.red],['Kode lainnya',Math.max(0,(t.calendar||0)-t.total-(t.c?.['']||0)),'0.41 0.50 0.62'],['Sel kosong',t.c?.['']||0,'0.76 0.80 0.84']];
  let x=M;for(const [name,v,c] of gg){const ww=t.calendar?CW*v/t.calendar:0;rect(x,Y,ww,18,c);x+=ww}Y+=29;
  gg.forEach(([name,v,c],i)=>{let xx=M+(i%2)*(CW/2),yy=Y+Math.floor(i/2)*24;rect(xx,yy-8,9,9,c);text(xx+15,yy,name,9,true);text(xx+CW/2-13,yy,fmt(v)+' / '+(t.calendar?pct(v/t.calendar*100):'--'),9,true,C.ink,'right')});
 }
 // Annual KPI block mirrors the dashboard (only if the actual annual functions are present).
 if(typeof v4Annual==='function'&&typeof v4Avg==='function'){
  const ar=v4Annual(),at=stats(ar),av=v4Avg(ar);page('Evaluasi keseluruhan Jan - Des', 'Mengikuti filter selain bulan aktif.');
  kpiGrid([['% HADIR (HK*)',pct(at.rate),fmt(at.k)+' hari K',C.green],['% TIDAK HADIR (HK*)',pct(at.absRate),fmt(at.abs)+' hari TH',C.red],['RATA TK TH/BULAN',v4Decimal(av.tk),'Dari '+av.full+' laporan estate'],['RATA % TK TH',pct(av.tkRate),'Rasio bulanan'],['TK PERNAH TH',fmt(at.tkAbs)+' / '+fmt(at.n),pct(at.tkRate)+' NIK unik'],['TOTAL KALENDER',fmt(at.calendar),'Semua kode + kosong']],3);
  Y+=4;Y=lines(M,Y,el('v4AvgNote').textContent,CW,8.5,false,C.muted,11);Y+=12;
  const monthly=merged.find(p=>p.title.startsWith('Evaluasi bulanan')&&p.head&&p.rows);
  if(monthly){monthly.head=['Bulan','Cakupan','TK','TK TH','% TK TH','Kalender','K','TH','% K','% TH'];monthly.rows=v4Monthly(ar).map(x=>[months[x.i],!x.r.length?'Tidak ada':x.s?.partial?'Parsial':'Estate',...(x.r.length?[fmt(x.n),fmt(x.tkAbs),pct(x.tkRate),fmt(x.calendar),fmt(x.k),fmt(x.abs),pct(x.rate),pct(x.absRate)]:Array(8).fill('--'))]).concat([['Jan-Des','Data tersedia',fmt(at.n),fmt(at.tkAbs),pct(at.tkRate),fmt(at.calendar),fmt(at.k),fmt(at.abs),pct(at.rate),pct(at.absRate)]]);monthly.widths=[.085,.11,.08,.08,.105,.12,.11,.105,.105,.10];const ww=monthly.widths||Array(monthly.head.length).fill(1/monthly.head.length),ws=ww.map(v=>v*CW);panelTitle('Evaluasi bulanan');let taken=[];while(monthly.rows.length&&Y+tableHeight(monthly.head,[...taken,monthly.rows[0]],ws,8.2)<=BOTTOM)taken.push(monthly.rows.shift());if(taken.length)tableDraw(monthly.head,taken,ww,{fs:8.2});if(!monthly.rows.length)merged.splice(merged.indexOf(monthly),1)}
 }
 for(const p of merged.filter(p=>!p.chart&&p.head&&p.rows)){
  let weights=p.widths||Array(p.head.length).fill(1/p.head.length);const sumW=weights.reduce((s,v)=>s+v,0);weights=weights.map(v=>v/sumW);
  const fs=p.head.length>=9?7.8:8.7,ws=weights.map(v=>v*CW),rr=p.rows;
  let offset=0,first=true;
  do{
   page(p.title+(offset?' - lanjutan':''),p.sub||scope);
   if(first){for(const note of p.lines||[]){Y=lines(M,Y,note,CW,8.3,false,C.muted,11);Y+=2}Y+=4}
   let chunk=[];while(offset<rr.length&&Y+tableHeight(p.head,[...chunk,rr[offset]],ws,fs)<=BOTTOM){chunk.push(rr[offset++])}
   if(!chunk.length&&offset<rr.length)chunk.push(rr[offset++]);tableDraw(p.head,chunk,weights,{fs});first=false;
  }while(offset<rr.length);
 }
 // Retain visible top absentee table, including all rows; no invented payroll or attendance.
 const top=el('top');
 if(top?.querySelectorAll){const hh=[...top.querySelectorAll('thead th')].map(x=>x.textContent.trim()),rr=[...top.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(c=>c.textContent.trim()));if(hh.length&&rr.length){const ww=[.05,.075,.14,.07,.09,.22,.075,.07,.07,.07,.07];let at=0;while(at<rr.length){page('10 karyawan dengan kode M terbanyak'+(at?' - lanjutan':''),scope+' - Verifikasi bukti absensi bersama HR.');let chunk=[];while(at<rr.length&&Y+tableHeight(hh,[...chunk,rr[at]],ww.map(v=>v*CW),7.4)<=BOTTOM)chunk.push(rr[at++]);if(!chunk.length)chunk.push(rr[at++]);tableDraw(hh,chunk,ww,{fs:7.4})}}}
 finish();
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];const refs=[];
 for(let i=0;i<pages.length;i++){
  stream=pages[i];line(M,568,CW);text(M,582,'RPE Employee & Payroll Monitoring  /  INTERNAL MANAJEMEN',7.5,true,C.muted);text(W-M,582,(i+1)+' / '+pages.length,8,true,C.muted,'right');
  const content=objects.length+1;objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  refs.push(objects.length+1);objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+content+' 0 R >>');
 }
 objects[1]='<< /Type /Pages /Count '+refs.length+' /Kids ['+refs.map(i=>i+' 0 R').join(' ')+'] >>';
 let str='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(str.length);str+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n'}const start=str.length;str+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
 return new Blob([str],{type:'application/pdf'});
}
const rpePreviousPDF=el('pdfOut').onclick;
el('pdfOut').onclick=function(e){if(activeReport()!=='dashboard')return rpePreviousPDF?.call(this,e);try{download(rpeVisualDashboardPdf(),reportFile('pdf'))}catch(err){alert('Ekspor PDF dashboard gagal: '+err.message)}};
