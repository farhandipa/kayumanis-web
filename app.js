{
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rp=n=>'Rp'+Math.round(+n||0).toLocaleString('id-ID');
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const monday=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());const w=(x.getDay()+6)%7;return addDays(x,-w)};
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const DAYSL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const fmtD=d=>d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const PCOL=['#a4441f','#f0a820','#2d3e6e','#4c7f3f','#7a3e6d','#b8860b','#3d6f8f'];
const DEF_SHIFTS=[{id:'pagi',name:'Pagi',start:'07:00',end:'15:00'},{id:'siang',name:'Siang',start:'11:00',end:'19:00'},{id:'malam',name:'Malam',start:'15:00',end:'23:00'}];
const POST=['Draf','Dipesan','Diterima','Dibatalkan'];
const toast=t=>{const el=$('#toast');el.textContent=t;el.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>el.style.display='none',2800)};
const status=t=>{const el=$('#status');el.textContent=t||'';el.hidden=!t};
const hours=s=>{if(!s)return 0;if(+s.hours>0)return +s.hours;const m=t=>{const [h,mi]=(t||'0:0').split(':').map(Number);return h*60+(mi||0)};let d=m(s.end)-m(s.start);if(d<=0)d+=1440;return d/60};
const waNum=p=>{let n=String(p||'').replace(/\D/g,'');if(n.startsWith('00'))n=n.slice(2);else if(n.startsWith('0'))n='61'+n.slice(1);else if(/^4\d{8}$/.test(n))n='61'+n;return n.replace(/^610/,'61')};
const waShow=p=>{const n=waNum(p);return !n?'':/^61\d{9}$/.test(n)?`+61 ${n.slice(2,5)} ${n.slice(5,8)} ${n.slice(8)}`:'+'+n};

/* Hak akses. role: owner (Farhan), full, manager, staff; null = belum login atau belum di-acc.
   canSched mengikuti restoran yang sedang dibuka: manajer bisa melihat semua jadwal, tapi hanya mengubah restorannya sendiri. */
let db=null,role=null,canMgr=false,canSched=false,myRests=null,rates={};
const isPay=()=>role==='owner';
const syncSched=()=>{canSched=role==='owner'||role==='full'||(role==='manager'&&myRests.includes(rest))};
let staff=[],shifts=DEF_SHIFTS,cfg={name:'Restoran',maxH:48},sched={},suppliers=[],pos=[];
let week=monday(new Date()),unsubSched=null,poFilter='aktif',selPo=null;
const RESTS=[{id:'kayumanis',name:'Kayumanis Modern Indonesia',short:'Kayumanis',wa:'KAYUMANIS',ab:'KYM',mgr:'Farhan'},{id:'dvj',name:'Dapur Van Java',short:'Dapur Van Java',wa:'DAPUR VAN JAVA',ab:'DVJ',mgr:'Demas'},{id:'bali',name:'Bali Corner',short:'Bali Corner',wa:'BALI CORNER',ab:'BC',mgr:'Oka'}];
let rest=(()=>{try{const r=localStorage.getItem('kmRest');return RESTS.some(x=>x.id===r)?r:'kayumanis'}catch(e){return 'kayumanis'}})();
let allStaff=[],schedAll={};
const restOf=id=>RESTS.find(r=>r.id===id)||RESTS[0];
const visRests=()=>myRests?RESTS.filter(r=>myRests.includes(r.id)):RESTS;
const restsOf=st=>st&&Array.isArray(st.rests)&&st.rests.length?st.rests:['kayumanis'];
const rpre=()=>rest==='kayumanis'?'':rest+'-';
const schedPath=st=>'sched/'+rpre()+wk()+'_'+st;
const weekPath=()=>'weeks/'+rpre()+wk();
const schedBody=o=>rest==='kayumanis'?o:{...o,rest};
/* Pengaturan per restoran: config/info dan config/shifts untuk Kayumanis, config/info-{id} dan config/shifts-{id} untuk yang lain.
   Restoran yang belum punya pengaturan sendiri memakai batas jam dan shift Kayumanis. */
let confs={},confReady=false,cfgDirty=false,shDirty=false;
const confKey=(k,r)=>r==='kayumanis'?k:k+'-'+r;
const cfgOf=r=>({name:restOf(r).name,maxH:(confs.info||{}).maxH||48,...confs[confKey('info',r)]});
const shiftsOf=r=>[confs[confKey('shifts',r)],confs.shifts].map(c=>c&&c.list).find(l=>Array.isArray(l)&&l.length)||DEF_SHIFTS;
function applyConf(){cfg=cfgOf(rest);shifts=shiftsOf(rest)}
/* Sebelum Kayumanis diubah, restoran yang masih ikut Kayumanis disalin dulu supaya tidak ikut berubah. */
async function saveConf(k,d){const r=rest,put=(id,v)=>write('config/'+id,()=>db.doc('config/'+id).set(v));
  if(!confReady){toast('Data belum selesai dimuat, coba lagi.');throw 0}
  if(r==='kayumanis')for(const o of RESTS){const id=confKey(k,o.id);if(o.id!==r&&!confs[id])await put(id,k==='info'?cfgOf(o.id):{list:shiftsOf(o.id)})}
  await put(confKey(k,r),d);toast((k==='info'?'Pengaturan ':'Jenis shift ')+restOf(r).short+' disimpan.')}
function applyRest(){applyConf();staff=allStaff.filter(st=>restsOf(st).includes(rest))}
function setRest(r){rest=restOf(r).id;syncSched();cfgDirty=shDirty=false;try{localStorage.setItem('kmRest',r)}catch(e){}applyRest();applyRole();if(typeof stReset==='function')stReset();subSched();renderRestTabs();resetShiftForm();renderPos();renderSuppliers()}
function clashAt(stId,i){const out=[];partsOf(shiftById(daysOf(stId)[i])).forEach(p=>RESTS.forEach(r=>{if(r.id===rest)return;const x=(schedAll[r.id]||{})[stId];const d=x&&Array.isArray(x.days)?x.days[i]:'';if(partsOf(shiftById(d,shiftsOf(r.id)),shiftsOf(r.id)).some(q=>overlap(p,q))&&!out.includes(r))out.push(r)}));return out}
function renderRestTabs(){const ts=$$('.rtabs');if(!ts.length)return;if($('#stRests')&&!$('#stRests').innerHTML)drawStRests([rest]);const tab=r=>`<button type="button" role="tab" aria-selected="${r.id===rest}" data-rest="${r.id}" class="${r.id===rest?'on':''}">${esc(r.short)}<small>${allStaff.filter(x=>restsOf(x).includes(r.id)).length} staf</small></button>`;
  ts.forEach(t=>{const vr=t.id==='restTabs'?RESTS:visRests();t.hidden=vr.length<2;t.innerHTML=vr.map(tab).join('')});renderCfg();$('#restLabel').textContent=cfg.name;if($('#poTitle')&&!$('#poId').value)$('#poTitle').textContent='Order baru untuk '+restOf(rest).short}
function renderOther(){const box=$('#addOther');if(!box)return;if(myRests){box.innerHTML='';return}const o=allStaff.filter(x=>!restsOf(x).includes(rest));
  box.innerHTML=o.length?`<p class="muted" style="margin:0 0 6px">Tambah staf dari restoran lain ke ${esc(restOf(rest).short)}:</p><div class="chips">${o.map(x=>`<button type="button" class="ghost" data-addrest="${esc(x.id)}">+ ${esc(x.name)}</button>`).join('')}</div>`:''}
const staffData=st=>{const {id,...d}=st;return d};
document.addEventListener('click',e=>{const b=e.target.closest('[data-rest],[data-addrest]');if(!b)return;
  if(b.dataset.rest){const r=b.dataset.rest;if(r===rest)return;okDrop('Pindah ke '+restOf(r).short+'?','Ya, pindah').then(y=>y&&(cfgDirty||shDirty)?ask('Pindah ke '+restOf(r).short+'?',`Perubahan pengaturan ${restOf(rest).short} belum disimpan dan akan hilang.`,'Ya, pindah','Tidak jadi'):y).then(y=>{if(y){setRest(r);poReset()}});return}
  const st=allStaff.find(x=>x.id===b.dataset.addrest);if(!st)return;const d={...staffData(st),rests:[...restsOf(st),rest]};
  write('staff/'+st.id,()=>db.doc('staff/'+st.id).set(d)).then(()=>toast(st.name+' ditambahkan ke '+restOf(rest).short)).catch(()=>{})});

/* ---------- routing ---------- */
function route(){
  let v=(location.hash||'#jadwal').slice(1);
  if(!$('#v-'+v)||(v!=='jadwal'&&!canMgr)||(v==='pengaturan'&&(!canSched||myRests)))v='jadwal';
  if(v!=='jadwal'&&myRests&&!myRests.includes(rest)){setRest(myRests[0]);return}
  $$('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));
  $$('nav a').forEach(a=>a.classList.toggle('on',a.dataset.v===v));
}
addEventListener('hashchange',()=>{route();renderPesan()});
function applyRole(){$('nav').hidden=!canMgr;$$('nav a[data-v="pengaturan"]').forEach(a=>a.classList.toggle('hideR',!!myRests));$$('.mgr').forEach(a=>a.hidden=!canMgr);$$('.mgrOnly').forEach(a=>a.hidden=!canMgr);$$('.schedOnly').forEach(a=>a.hidden=!canSched);route()}

/* ---------- writes: one at a time per doc ---------- */
const q={};
function write(path,fn){const p=(q[path]||Promise.resolve()).then(fn).catch(e=>{toast(e&&e.code==='invalid_argument'?'Anda tidak punya izin mengubah data ini.':e&&e.code==='quota_exceeded'?'Penyimpanan penuh. Hapus data lama dulu.':'Gagal menyimpan, coba lagi.');throw e});q[path]=p.catch(()=>{});return p}

/* ---------- schedule ---------- */
const wk=()=>ymd(week);
const shiftById=(id,list=shifts)=>list.find(s=>s.id===id);
const SCOL={siang:['#ffc84a','#3d2a00'],malam:['#34508f','#fff'],double:['#b9446a','#fff']};
const OFFC=['#e3f1e9','#3b6652'],HOLC=['#fadfea','#8a1c5a'],CLOSEC=['#59645e','#fff'];
const paint=c=>`background:${c[0]};color:${c[1]}`;
const colorOf=id=>{if(SCOL[id])return SCOL[id][0];const i=shifts.findIndex(s=>s.id===id);return PCOL[(i<0?0:i)%PCOL.length]};
const inkOf=id=>SCOL[id]?SCOL[id][1]:'#fff';
const baseShifts=()=>shifts.filter(s=>!Array.isArray(s.parts));
const partsOf=(s,list=shifts)=>!s?[]:Array.isArray(s.parts)?s.parts.map(id=>shiftById(id,list)).filter(Boolean):[s];
const mins=t=>{const [h,mi]=(t||'0:0').split(':').map(Number);return h*60+(mi||0)};
const span=(a,b)=>{let d=mins(b)-mins(a);if(d<=0)d+=1440;return d/60};
const overlap=(a,b)=>{const s=mins(a.start),u=mins(b.start);return s<u+span(b.start,b.end)*60&&u<s+span(a.start,a.end)*60};
const jam=t=>{const [h,m]=(t||'0:0').split(':').map(Number);return 'Jam '+((h%12)||12)+(m?'.'+pad(m):'')};
let weekDoc={closed:{},list:{}};
function daysOf(stId){return (sched[stId]&&Array.isArray(sched[stId].days)?sched[stId].days:[]).concat(Array(7).fill('')).slice(0,7)}
function detOf(stId,i){const d=sched[stId]&&Array.isArray(sched[stId].det)?sched[stId].det[i]:null;return d&&typeof d==='object'?d:{}}
function startOf(stId,i,p){const v=(detOf(stId,i).st||{})[p.id];return v||p.start}
function cellHours(stId,i){const s=shiftById(daysOf(stId)[i]);if(!s)return 0;if(!s.parts&&+s.hours>0)return isClosed(i,s.id)?0:+s.hours;return partsOf(s).filter(p=>!isClosed(i,p.id)).reduce((a,p)=>a+span(startOf(stId,i,p),p.end),0)}
const weekHours=stId=>Math.round(DAYS.reduce((a,_,i)=>a+cellHours(stId,i),0)*100)/100;
const isClosed=(i,pid)=>((weekDoc.closed||{})[i]||[]).includes(pid);
const listOf=()=>'';
const worksPart=(stId,i,pid)=>!isClosed(i,pid)&&partsOf(shiftById(daysOf(stId)[i])).some(p=>p.id===pid);
const dayClosed=i=>baseShifts().length>0&&baseShifts().every(p=>isClosed(i,p.id));
const cellClosed=(stId,i)=>{if(dayClosed(i))return true;const s=shiftById(daysOf(stId)[i]);return !!s&&partsOf(s).length>0&&partsOf(s).every(p=>isClosed(i,p.id))};
const cellColor=(stId,i)=>{const s=shiftById(daysOf(stId)[i]);if(!s)return null;const open=partsOf(s).filter(p=>!isClosed(i,p.id));return s.parts&&open.length===1?open[0].id:s.id};
function cellLabel(stId,i){
  if(cellClosed(stId,i))return {t:'Close',sub:''};
  const s=shiftById(daysOf(stId)[i]);if(!s)return {t:daysOf(stId)[i]==='hol'?'Holiday':'Day off',sub:''};
  const open=partsOf(s).filter(p=>!isClosed(i,p.id));if(s.parts&&open.length<partsOf(s).length)return {t:open[0].name,sub:partsOf(s).filter(p=>isClosed(i,p.id)).map(p=>`<i class="bd">${esc(p.name)} close</i>`).join('')};
  const sh=t=>{const [h,m]=(t||'0:0').split(':').map(Number);return ((h%12)||12)+(m?'.'+pad(m):'')};
  const b=[];partsOf(s).forEach(p=>{const st=startOf(stId,i,p),cu=st!==p.start,L=listOf(i,p.id)===stId;
    if(s.parts){if(cu||L)b.push(`<i class="bd${L?' l':''}">${esc(p.name[0])}${cu?' '+esc(sh(st)):''}${L?' · L':''}</i>`)}
    else{if(cu)b.push(`<i class="bd">Jam ${esc(sh(st))}</i>`);if(L)b.push('<i class="bd l">L</i>')}});
  clashAt(stId,i).forEach(r=>b.push(`<i class="bd warn" title="Juga di ${esc(r.name)}">Bentrok ${esc(r.ab)}</i>`));
  return {t:s.name,sub:b.join('')};
}
function renderSched(){
  const end=addDays(week,6),todayS=ymd(new Date());
  $('#weekTitle').textContent=(wk()===ymd(monday(new Date()))?'Minggu ini, ':'')+fmtD(week)+' – '+fmtD(end)+' '+end.getFullYear();
  renderRestTabs();renderOther();
  $('#legend').innerHTML=shifts.map(s=>`<span><i style="background:${colorOf(s.id)}"></i>${esc(s.name)} ${s.parts?'('+partsOf(s).map(p=>esc(p.name)).join(' + ')+')':esc(s.start)+'–'+esc(s.end)}</span>`).join('')+`<span><i style="background:${OFFC[0]}"></i>Day off</span><span><i style="background:${HOLC[0]}"></i>Holiday</span>`;
  const head=`<thead><tr><th>Staf</th>${DAYS.map((d,i)=>{const dt=addDays(week,i);const cl=baseShifts().filter(p=>isClosed(i,p.id));
    const inner=`${d}<br>${dt.getDate()}${cl.length?`<br><span class="closed">${dayClosed(i)?'Close':cl.map(p=>esc(p.name)).join(', ')+' tutup'}</span>`:''}`;
    return `<th class="${ymd(dt)===todayS?'today':''}">${canSched?`<button class="dayb" data-day="${i}" aria-label="Atur ${DAYSL[i]}">${inner}</button>`:inner}</th>`}).join('')}<th>Jam</th></tr></thead>`;
  if(!staff.length){$('#sched').innerHTML=head+`<tbody><tr><td colspan="9"><div class="empty"><h3>Belum ada staf</h3><p class="muted">${canSched?'Tambahkan staf lewat formulir di bawah, lalu isi shift mereka di tabel ini.':'Jadwal belum dibuat.'}</p></div></td></tr></tbody>`;renderSum();renderDay();showWa();return}
  const body=staff.map(st=>{const d=daysOf(st.id);const h=weekHours(st.id);
    return `<tr><td class="who">${canSched?`<button data-st="${esc(st.id)}"><b>${esc(st.name)}</b><span class="muted">${esc(st.role||'')}</span></button>`:`<b>${esc(st.name)}</b><span class="muted">${esc(st.role||'')}</span>`}</td>
    ${d.map((x,i)=>{const s=shiftById(x);const bg=cellStyle(st.id,i);const l=cellLabel(st.id,i);
      const inner=`<span class="ct">${esc(l.t)}</span>${l.sub?`<span class="bds">${l.sub}</span>`:''}`;
      return `<td>${canSched?`<button class="cell" style="${bg}" data-cell="${esc(st.id)}" data-d="${i}" aria-label="${esc(st.name)} ${DAYSL[i]}">${inner}</button>`:`<div class="cell" style="${bg}">${inner}</div>`}</td>`}).join('')}
    <td class="hrs ${h>(cfg.maxH||48)?'over':''}">${jamN(h)}</td></tr>`}).join('');
  const cov=`<tr class="cov"><td class="muted">Jumlah orang</td>${DAYS.map((_,i)=>`<td>${baseShifts().map(p=>isClosed(i,p.id)?`${esc(p.name)}: tutup`:`${esc(p.name)}: ${staff.filter(st=>worksPart(st.id,i,p.id)).length}`).join('<br>')}</td>`).join('')}<td></td></tr>`;
  $('#sched').innerHTML=head+'<tbody>'+body+cov+'</tbody>';
  renderSum();renderToday();renderDay();showWa();
}

/* HP: tampilan per hari, mulai dari hari ini */
let viewM='day',dayPick={w:'',i:0};
const dayIdx=()=>{if(dayPick.w===wk())return dayPick.i;const i=DAYS.findIndex((_,k)=>ymd(addDays(week,k))===ymd(new Date()));return i<0?0:i};
const cellStyle=(id,i)=>{const x=daysOf(id)[i],s=shiftById(x),c=cellColor(id,i);return cellClosed(id,i)?paint(CLOSEC):x==='hol'?paint(HOLC):s?paint([colorOf(c),inkOf(c)]):paint(OFFC)};
function renderDay(){
  $('#v-jadwal').classList.toggle('dayMode',viewM==='day');$$('#viewSw button').forEach(b=>{const on=b.dataset.vw===viewM;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  const i=dayIdx(),dt=addDays(week,i),today=ymd(new Date()),tag=canSched?'button':'div';
  const strip=DAYS.map((d,k)=>{const x=addDays(week,k),now=ymd(x)===today;return `<button type="button" data-dpick="${k}" class="${k===i?'on':''}${now?' now':''}" aria-pressed="${k===i}" aria-label="${DAYSL[k]} ${fmtD(x)}${now?', hari ini':''}"><small>${d}</small>${x.getDate()}</button>`}).join('');
  const sum=baseShifts().map(p=>isClosed(i,p.id)?p.name+' tutup':p.name+' '+staff.filter(st=>worksPart(st.id,i,p.id)).length+' orang').join(', ');
  const chip=(st,sub)=>{const cl=clashAt(st.id,i).map(r=>r.short).join(', ');return `<${tag} class="${cl?'clash':''}" ${canSched?`type="button" data-cell="${esc(st.id)}" data-d="${i}"`:''}>${esc(st.name)}${sub||cl?`<small>${esc([sub,cl&&'Bentrok dengan '+cl].filter(Boolean).join(', '))}</small>`:''}</${tag}>`};
  const card=(cls,style,title,info,chips)=>`<section class="gcard ${cls}" style="${style}"><h3>${esc(title)}<small>${esc(info)}</small></h3>${chips?`<div class="names">${chips}</div>`:''}</section>`;
  const off=staff.filter(st=>!baseShifts().some(p=>worksPart(st.id,i,p.id)));
  const rows=!staff.length?'':baseShifts().map(p=>{if(isClosed(i,p.id))return card('',`--c:${CLOSEC[0]}e6`,p.name,'Tutup','');
    const who=staff.filter(st=>worksPart(st.id,i,p.id)),ink=inkOf(p.id);
    return card(ink==='#fff'?'':'lt',`--c:${colorOf(p.id)}e6;--i:${ink}`,p.name,p.start+'–'+p.end,who.map(st=>{const t=startOf(st.id,i,p);return chip(st,t!==p.start?jam(t):'')}).join('')||'Belum ada staf')}).join('')
    +(off.length?card('','','Tidak kerja',off.length+' orang',off.map(st=>chip(st,cellLabel(st.id,i).t)).join('')):'');
  $('#dayView').innerHTML=`<div class="dstrip">${strip}</div><div class="dhead"><div><b>${ymd(dt)===today?'Hari ini, ':''}${DAYSL[i]} ${fmtD(dt)}</b><span class="muted">${esc(sum)}</span></div>${canSched?`<button type="button" class="ghost sm" data-day="${i}">Atur tutup</button>`:''}</div>${canSched&&staff.length?'<p class="muted" style="margin:0 0 8px">Tekan nama untuk mengganti shift.</p>':''}${rows||'<p class="muted">Belum ada staf.</p>'}`;
  $('#stList').innerHTML=staff.length?staff.map(st=>`<button type="button" class="ghost" data-st="${esc(st.id)}">${esc(st.name)}</button>`).join(''):'<span class="muted">Belum ada staf.</span>';
}
$('#viewSw').onclick=e=>{const b=e.target.closest('[data-vw]');if(!b)return;viewM=b.dataset.vw;renderDay();const th=viewM==='week'&&$('.sched th.today');if(th)$('.scroll').scrollLeft=th.offsetLeft-th.parentNode.firstElementChild.offsetWidth};
$('#dayView').addEventListener('click',e=>{const b=e.target.closest('[data-dpick]');if(b){const k=+b.dataset.dpick;dayPick={w:wk(),i:k};renderDay();$(`[data-dpick="${k}"]`).focus({preventScroll:true})}});
function renderToday(){
  const box=$('#todayBox');const now=new Date();const i=Math.round((new Date(now.getFullYear(),now.getMonth(),now.getDate())-week)/864e5);
  if(i<0||i>6||!staff.length){box.hidden=true;return}
  box.hidden=false;
  box.innerHTML=`<div class="dt"><span>Hari ini</span><b>${DAYSL[i]}, ${fmtD(now)}</b></div>`+
   baseShifts().map(p=>{const who=staff.filter(st=>worksPart(st.id,i,p.id));
    const ppl=isClosed(i,p.id)?'Tutup':who.length?who.map(st=>{const t=startOf(st.id,i,p);return esc(st.name)+(t!==p.start?`<em>${esc(jam(t))}</em>`:'')}).join(', '):'<span class="muted">Belum ada staf</span>';
    return `<div class="sh" style="--c:${colorOf(p.id)}e6;--i:${inkOf(p.id)}"><h4>${esc(p.name)}<small>${esc(p.start)}–${esc(p.end)}, ${who.length} orang</small></h4><div class="ppl">${ppl}</div></div>`}).join('');
}
const jamN=h=>h.toFixed(Math.round(h*10)===h*10?1:2);
const money=n=>'$'+(Math.round(n*100)/100).toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});
function renderPay(){const box=$('#payBox');if(!box)return;$('#rateWrap').hidden=!isPay();if(!isPay()){box.hidden=true;box.innerHTML='';return}
  box.hidden=false;const rows=staff.map(st=>{const h=weekHours(st.id),r=rates[st.id]||0;return {st,h,r,t:h*r}});const tot=rows.reduce((a,x)=>a+x.t,0),miss=rows.filter(x=>x.h>0&&!x.r);
  box.innerHTML=`<summary><h3>Gaji minggu ini, ${esc(restOf(rest).short)}</h3></summary><p class="muted">Hanya Anda yang bisa melihat bagian ini.</p>
   <table class="payt"><thead><tr><th>Staf</th><th>Jam</th><th>Rate/jam</th><th>Total</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.st.name)}</td><td>${jamN(x.h)}</td><td>${x.r?money(x.r):'<span class="muted">belum diisi</span>'}</td><td><b>${x.r?money(x.t):'–'}</b></td></tr>`).join('')}</tbody>
   <tfoot><tr><td>Total</td><td>${jamN(Math.round(rows.reduce((a,x)=>a+x.h,0)*100)/100)}</td><td></td><td><b>${money(tot)}</b></td></tr></tfoot></table>
   <p class="muted" style="margin:8px 0 0">${miss.length?`Rate belum diisi: ${miss.map(x=>esc(x.st.name)).join(', ')}. `:''}Isi rate lewat Daftar staf di bawah. Gaji tidak ikut di gambar dan pesan WA.</p>`}
function renderSum(){renderPay();
  const tot=staff.map(st=>({st,h:weekHours(st.id),n:daysOf(st.id).filter(x=>shiftById(x)).length}));
  const all=Math.round(tot.reduce((a,t)=>a+t.h,0)*100)/100,mx=Math.max(1,...tot.map(t=>t.h));
  const over=tot.filter(t=>t.h>(cfg.maxH||48));
  const empty=DAYS.map((_,i)=>baseShifts().filter(p=>!isClosed(i,p.id)&&!staff.some(st=>worksPart(st.id,i,p.id))).map(p=>DAYSL[i]+' '+p.name)).flat();
  $('#weekWarn').innerHTML=`${over.length?`<p class="warnt">Lebih dari ${esc(cfg.maxH||48)} jam: ${over.map(t=>esc(t.st.name)).join(', ')}.</p>`:''}
   ${(()=>{const c=[];staff.forEach(st=>DAYS.forEach((_,i)=>clashAt(st.id,i).forEach(r=>c.push(st.name+' '+DAYSL[i]+' (juga di '+r.short+')'))));return c.length?`<p class="warnt">Bentrok dengan restoran lain: ${c.slice(0,12).map(esc).join(', ')}${c.length>12?' dan '+(c.length-12)+' lainnya':''}.</p>`:''})()}`;
  $('#weekSum').innerHTML=staff.length?`<p>Total <strong>${jamN(all)}</strong> jam untuk ${staff.length} staf.</p>
   ${tot.map(t=>`<div class="hb${t.h>(cfg.maxH||48)?' over':''}"><span>${esc(t.st.name)}</span><i style="width:${t.h/mx*100}%"></i><span>${jamN(t.h)} jam, ${t.n} hari</span></div>`).join('')}
   ${empty.length?`<p class="muted">Shift tanpa staf: ${empty.slice(0,12).map(esc).join(', ')}${empty.length>12?' dan '+(empty.length-12)+' lainnya':''}.</p>`:'<p class="muted">Semua shift terisi.</p>'}`:'<p class="muted">Belum ada staf.</p>';
}
let unsubWeek=null;
function subSched(){
  if(unsubSched)unsubSched();if(unsubWeek)unsubWeek();sched={};weekDoc={closed:{},list:{}};renderSched();
  if(!db)return;
  unsubSched=db.collection('sched').where('week','==',wk()).onSnapshot(s=>{sched={};schedAll={};s.docs.forEach(d=>{const x=d.data();const r=x.rest||'kayumanis';(schedAll[r]=schedAll[r]||{})[x.staff]=x});sched=schedAll[rest]||{};renderSched()},()=>status('Jadwal tidak bisa dimuat.'));
  unsubWeek=db.doc(weekPath()).onSnapshot(s=>{const x=s.exists?s.data():{};weekDoc={closed:x.closed||{},list:x.list||{}};renderSched()},()=>{});
}
const saveWeek=()=>{const w=weekPath(),d={closed:{...weekDoc.closed},list:{...weekDoc.list}};return write(w,()=>db.doc(w).set(d))};
function saveCell(st){const days=daysOf(st),det=DAYS.map((_,i)=>detOf(st,i));sched[st]={week:wk(),staff:st,days,det};renderSched();
  return write(schedPath(st),()=>db.doc(schedPath(st)).set(schedBody({week:wk(),staff:st,days,det})))}
/* dialog */
const dlg=$('#dlg');let dCtx=null;
const closeDlg=()=>{dlg.hidden=true;dCtx=null};
$('#dlgCancel').onclick=closeDlg;dlg.addEventListener('click',e=>{if(e.target===dlg)closeDlg()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.hidden)closeDlg()});
/* ---------- pengumuman: ditulis manajer penuh, tampil untuk semua orang di semua restoran ---------- */
let pesan=null,psSeen=0,psMode='';
try{psSeen=+localStorage.getItem('kmPesan')||0}catch(e){}
const canPesan=()=>canSched&&!myRests,psWide=()=>matchMedia('(min-width:1800px)').matches,psOn=()=>!!pesan&&!!(pesan.title||pesan.text);
const psRead=()=>{psSeen=pesan.at;try{localStorage.setItem('kmPesan',psSeen)}catch(e){}};
const psBody=()=>`<div class="pstxt">${pesan.title?`<h3>${esc(pesan.title)}</h3>`:''}${esc(pesan.text).split(/\n\s*\n/).filter(x=>x.trim()).map(x=>`<p>${x.trim().replace(/\*([^*\n]+)\*/g,'<b>$1</b>')}</p>`).join('')}</div>`;
const psBtns=()=>canPesan()?'<div class="row" style="margin-top:16px"><button type="button" class="ghost sm" data-ps="edit">Ubah</button><button type="button" class="ghost sm" data-ps="del">Hapus</button></div>':'';
function renderPesan(){const b=$('#pesan');if(!pesan||(!psOn()&&!canPesan())){b.hidden=true;return}
  b.hidden=false;const on=psOn();b.classList.toggle('open',on&&psSeen!==pesan.at);
  const h=on?`<button type="button" class="psbar" data-ps="open"><span><small>Pengumuman</small>${esc(pesan.title||pesan.text.split('\n')[0].slice(0,80))}</span><u>Baca</u></button><div class="pscard"><div class="pshead">Pengumuman<button type="button" class="ghost sm" data-ps="hide">Tutup</button></div>${psBody()}${psBtns()}</div>`
   :'<button type="button" class="ghost sm" data-ps="edit">Tulis pengumuman</button>';
  if(b.dataset.h!==h){b.dataset.h=h;b.innerHTML=h}
  // Layar tanpa ruang di kanan: muncul sekali untuk tiap pengumuman baru, lalu tinggal baris di atas jadwal.
  if(on&&psSeen!==pesan.at&&!psWide()&&!psMode&&!askDone&&$('#dlg').hidden&&$('#login').hidden&&$('#v-jadwal').classList.contains('on'))psView()}
const psShut=()=>{$('#psDlg').hidden=true;psMode='';renderPesan()};
function psView(){psMode='view';$('#psDlg .dl').innerHTML=`${psBody()}<div class="row" style="margin-top:20px"><button type="button" class="red" data-ps="ok">Mengerti</button>${canPesan()?'<button type="button" class="ghost" data-ps="edit">Ubah</button><button type="button" class="ghost" data-ps="del">Hapus</button>':''}</div>`;
  $('#psDlg').hidden=false;$('#psDlg .dl').scrollTop=0;$('#psDlg .red').focus({preventScroll:true})}
function psEdit(){psMode='edit';$('#psDlg .dl').innerHTML=`<form id="psForm"><h3>${psOn()?'Ubah pengumuman':'Tulis pengumuman'}</h3><p class="muted">Tampil untuk semua orang yang membuka jadwal, di semua restoran.</p><label for="psJudul">Judul</label><input id="psJudul" maxlength="100" required><label for="psIsi">Isi pesan</label><textarea id="psIsi" maxlength="4000" required></textarea><p class="muted" style="margin-top:4px">Untuk huruf tebal, tulis *seperti ini*.</p><div class="row" style="margin-top:16px"><button class="red" type="submit">Simpan dan tampilkan</button><button type="button" class="ghost" data-ps="cancel">Batal</button></div></form>`;
  $('#psJudul').value=pesan.title||'';$('#psIsi').value=pesan.text||'';$('#psDlg').hidden=false;$('#psDlg .dl').scrollTop=0;$('#psJudul').focus({preventScroll:true})}
const psClean=t=>t.replace(/\r/g,'').replace(/^[ \t]*>[ \t]?/gm,'').replace(/\*\*/g,'*').trim();
const psSave=d=>write('config/pesan',()=>db.doc('config/pesan').set(d));
async function psClose(){if(psMode==='view'){psRead();psShut();return}
  if(psMode==='edit'&&($('#psJudul').value!==(pesan.title||'')||$('#psIsi').value!==(pesan.text||''))&&!await ask('Buang tulisan ini?','Pengumuman yang kamu tulis belum disimpan.','Ya, buang','Lanjut menulis'))return;
  psShut()}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-ps]');if(!b){if(e.target===$('#psDlg')&&psMode==='view')psClose();return}
  const a=b.dataset.ps;
  if(a==='open'){if(psWide()){psSeen=0;renderPesan();$('#pesan [data-ps=hide]').focus()}else psView()}
  if(a==='hide'){psRead();renderPesan();$('#pesan .psbar').focus()}
  if(a==='ok'||a==='cancel')psClose();
  if(a==='edit')psEdit();
  if(a==='del'&&await ask('Hapus pengumuman ini?','Pengumuman hilang dari layar semua orang dan tidak bisa dikembalikan.','Ya, hapus','Tidak jadi'))psSave({title:'',text:'',at:Date.now()}).then(()=>{psShut();toast('Pengumuman dihapus.')}).catch(()=>{})});
$('#psDlg').addEventListener('submit',e=>{e.preventDefault();const d={title:psClean($('#psJudul').value).replace(/\*/g,''),text:psClean($('#psIsi').value),at:Date.now()};
  if(!d.title||!d.text){toast('Isi judul dan pesannya dulu.');return}
  const b=$('#psForm .red');b.disabled=true;
  psSave(d).then(()=>{if(!psWide())psRead();psShut();toast('Pengumuman sudah tampil.')}).catch(()=>{b.disabled=false})});
addEventListener('keydown',e=>{if(e.key==='Escape'&&psMode&&!askDone){e.stopImmediatePropagation();psClose()}});
addEventListener('keydown',e=>{if(e.key==='Escape'&&cek&&!askDone){e.stopImmediatePropagation();cekClose()}});
matchMedia('(min-width:1800px)').addEventListener('change',()=>renderPesan());
/* tanya dulu sebelum langkah yang tidak bisa diurungkan */
let askDone=null;
function ask(title,text,yes,no){if(askDone)askDone(false);const from=document.activeElement;$('#askTitle').textContent=title;$('#askText').textContent=text;$('#askYes').textContent=yes;$('#askNo').textContent=no;$('#ask').hidden=false;$('#askNo').focus();
  return new Promise(ok=>{askDone=v=>{askDone=null;$('#ask').hidden=true;if(from&&from.isConnected)from.focus({preventScroll:true});ok(v)}})}
$('#askYes').onclick=()=>askDone&&askDone(true);$('#askNo').onclick=()=>askDone&&askDone(false);
$('#ask').addEventListener('click',e=>{if(e.target===$('#ask')&&askDone)askDone(false)});
addEventListener('keydown',e=>{if(!askDone)return;if(e.key==='Escape')askDone(false);else if(e.key==='Tab'){e.preventDefault();(document.activeElement===$('#askNo')?$('#askYes'):$('#askNo')).focus()}});
function openCell(st,i){
  const s=staff.find(x=>x.id===st);if(!s)return;
  dCtx={type:'cell',st,i,shift:daysOf(st)[i],cl:Object.fromEntries(baseShifts().map(p=>[p.id,isClosed(i,p.id)])),st0:{...(detOf(st,i).st||{})},L:Object.fromEntries(baseShifts().map(p=>[p.id,listOf(i,p.id)===st]))};
  $('#dlgTitle').textContent=s.name+' · '+DAYSL[i]+', '+fmtD(addDays(week,i));drawCell();dlg.hidden=false;$('#dlgBody button')?.focus();
}
function drawCell(){
  const c=dCtx;const s=shiftById(c.shift);
  $('#dlgBody').innerHTML=`<div class="chips">${[{id:'',name:'Day off'},{id:'hol',name:'Holiday'},...shifts].map(x=>`<button type="button" data-pick="${esc(x.id)}" class="${(c.shift||'')===x.id?'on':''}">${esc(x.name)}</button>`).join('')}</div><div class="closerow"><b>Restoran tutup (Close)</b><span class="muted">Pilih shift yang tutup hari ini, untuk semua staf ${esc(restOf(rest).short)}.</span><div class="chips">${baseShifts().map(p=>`<button type="button" data-tcl="${esc(p.id)}" class="closeb ${c.cl[p.id]?'on':''}">${esc(p.name)} close</button>`).join('')}</div></div>
   ${partsOf(s).map(p=>`<div class="prow"><strong>${esc(p.name)}</strong><span class="muted">biasa ${esc(p.start)}–${esc(p.end)}</span>
     <label for="pst-${esc(p.id)}">Jam mulai</label><input type="time" id="pst-${esc(p.id)}" data-pst="${esc(p.id)}" value="${esc(c.st0[p.id]||p.start)}"></div>`).join('')}`;
}
$('#dlgBody').addEventListener('click',e=>{const t=e.target.closest('[data-tcl]');if(t&&dCtx&&dCtx.type==='cell'){dCtx.cl[t.dataset.tcl]=!dCtx.cl[t.dataset.tcl];drawCell();return}const b=e.target.closest('[data-pick]');if(b&&dCtx&&dCtx.type==='cell'){dCtx.shift=b.dataset.pick;drawCell()}});
$('#dlgBody').addEventListener('input',e=>{const t=e.target;if(!dCtx)return;if(t.dataset.pst)dCtx.st0[t.dataset.pst]=t.value;if(t.dataset.pl){dCtx.L[t.dataset.pl]=t.checked;if(t.checked)$$('#dlgBody [data-pl]').forEach(c=>{if(c!==t){c.checked=false;dCtx.L[c.dataset.pl]=false}})}if(t.dataset.cl!=null)dCtx.cl[t.dataset.cl]=t.checked});
function openDay(i){
  dCtx={type:'day',i,cl:Object.fromEntries(baseShifts().map(p=>[p.id,isClosed(i,p.id)]))};
  $('#dlgTitle').textContent=DAYSL[i]+', '+fmtD(addDays(week,i));
  $('#dlgBody').innerHTML=`<p class="muted" style="margin:0">Tandai shift yang tutup di hari ini.</p>${baseShifts().map(p=>`<label class="ck"><input type="checkbox" data-cl="${esc(p.id)}" ${dCtx.cl[p.id]?'checked':''}> ${esc(p.name)} tutup (Close)</label>`).join('')}`;
  dlg.hidden=false;
}
$('#dlgSave').onclick=async()=>{const c=dCtx;if(!c)return;closeDlg();
  if(c.type==='day'){weekDoc.closed={...weekDoc.closed,[c.i]:Object.keys(c.cl).filter(k=>c.cl[k])};renderSched();saveWeek().catch(()=>{});return}
  {const nc=baseShifts().map(p=>p.id).filter(k=>c.cl[k]);if(nc.join()!==baseShifts().map(p=>p.id).filter(k=>isClosed(c.i,k)).join()){weekDoc.closed={...weekDoc.closed,[c.i]:nc};saveWeek().catch(()=>{})}}
  const {st,i}=c;const s=shiftById(c.shift);const days=daysOf(st);days[i]=c.shift||'';
  const st0={};partsOf(s).forEach(p=>{const v=c.st0[p.id];if(v&&v!==p.start)st0[p.id]=v});
  const det=DAYS.map((_,j)=>detOf(st,j));det[i]=Object.keys(st0).length?{st:st0}:{};
  sched[st]={week:wk(),staff:st,days,det};
  let lc=false;const list={...weekDoc.list};
  baseShifts().forEach(p=>{const k=i+'-'+p.id,on=!!c.L[p.id]&&partsOf(s).some(q=>q.id===p.id);if(on&&list[k]!==st){list[k]=st;lc=true}else if(!on&&list[k]===st){delete list[k];lc=true}});
  if(lc)weekDoc.list=list;
  renderSched();
  try{const wp=lc?saveWeek():null;await write(schedPath(st),()=>db.doc(schedPath(st)).set(schedBody({week:wk(),staff:st,days,det})));if(wp)await wp}catch(e){}
};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!b.closest('#sched,#dayView'))return;
  if(b.dataset.cell)openCell(b.dataset.cell,+b.dataset.d);
  if(b.dataset.day!=null)openDay(+b.dataset.day);
});
$('#wPrev').onclick=()=>{week=addDays(week,-7);subSched()};
$('#wNext').onclick=()=>{week=addDays(week,7);subSched()};
$('#wNow').onclick=()=>{dayPick.w='';week=monday(new Date());subSched()};
$('#copyPrev').onclick=async()=>{
  const prev=ymd(addDays(week,-7));
  try{const s=await db.collection('sched').where('week','==',prev).get();
    const from=s.docs.map(d=>d.data()).filter(x=>(x.rest||'kayumanis')===rest&&staff.some(st=>st.id===x.staff));
    if(!from.some(x=>(x.days||[]).some(Boolean))){toast('Minggu lalu belum ada jadwal.');return}
    const filled=staff.filter(st=>daysOf(st.id).some(Boolean)).length;
    if(filled&&!await ask('Timpa jadwal minggu ini?',`Jadwal ${restOf(rest).short} ${fmtD(week)} – ${fmtD(addDays(week,6))} sudah terisi untuk ${filled} staf. Isinya akan diganti dengan jadwal minggu lalu dan tidak bisa dikembalikan.`,'Ya, timpa jadwal','Tidak jadi'))return;
    for(const x of from){const body={week:wk(),staff:x.staff,days:[...(x.days||[])],det:Array.isArray(x.det)?x.det.map(v=>v&&typeof v==='object'?{...v}:{}):[]};await write(schedPath(x.staff),()=>db.doc(schedPath(x.staff)).set(schedBody(body)))}
    toast('Jadwal minggu lalu disalin.')}catch(e){}
};
let clearArm=0;
$('#clearWeek').onclick=async()=>{
  if(Date.now()-clearArm>4000){clearArm=Date.now();toast('Tekan sekali lagi untuk mengosongkan minggu ini.');return}
  clearArm=0;for(const id of Object.keys(sched)){await write(schedPath(id),()=>db.doc(schedPath(id)).delete()).catch(()=>{})}
  weekDoc={closed:{},list:{}};saveWeek().catch(()=>{});toast('Jadwal minggu ini dikosongkan.');
};
/* Pesan grup: per hari, lalu nama dikelompokkan menurut jam masuk. */
function waText(){
  const dm=d=>d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  const IC={siang:'\u2600\uFE0F',malam:'\u{1F319}'};
  const L=[`*JADWAL ${restOf(rest).wa}*`,`${dm(week)} \u2013 ${dm(addDays(week,6))}`];
  DAYS.forEach((_,i)=>{L.push('',`*${DAYSL[i].toUpperCase()} ${dm(addDays(week,i)).toUpperCase()}*`);
    if(dayClosed(i)){L.push('\u274C Close');return}
    baseShifts().forEach(p=>{const head=`${IC[p.id]||'\u{1F552}'} *${p.name}*`;
      if(isClosed(i,p.id)){L.push(`${head}: Close`);return}
      const at=new Map();staff.filter(st=>worksPart(st.id,i,p.id)).forEach(st=>{const t=startOf(st.id,i,p);at.set(t,[...(at.get(t)||[]),st.name])});
      if(!at.size){L.push(`${head}: belum ada`);return}
      L.push(head);[...at].sort((a,b)=>a[0]<b[0]?-1:1).forEach(([t,n])=>L.push(`${jam(t)}: ${n.join(', ')}`))})});
  L.push('','Lihat jadwal di website:','https://kayumanis-web.vercel.app');
  return L.join('\n');
}
const showWa=()=>{$('#waPrev').innerHTML=esc(waText()).replace(/\*([^*\n]+)\*/g,'<b>$1</b>')};
function loadH2C(){return window.html2canvas?Promise.resolve():new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='/vendor/html2canvas-1.4.1.min.js';sc.onload=ok;sc.onerror=no;document.head.appendChild(sc)})}
$('#saveImg').onclick=async()=>{
  const btn=$('#saveImg'),area=$('#shotArea');btn.disabled=true;btn.textContent='Membuat gambar…';
  try{
    await loadH2C();
    const tw=Math.max(860,$('#sched').scrollWidth),W=Math.max(1100,tw+80);
    const cv=await html2canvas(area,{scale:2,backgroundColor:'#0c3825',windowWidth:W,
      onclone:d=>{const a=d.getElementById('shotArea');a.classList.add('shooting');a.style.width=(tw+40)+'px';d.querySelectorAll('#shotArea .scroll').forEach(x=>x.style.overflow='visible');d.querySelectorAll('#shotArea .fold').forEach(x=>{x.open=true;x.querySelectorAll('summary html2canvaspseudoelement').forEach(y=>y.remove())})}});
    const blob=await new Promise(r=>cv.toBlob(r,'image/png'));
    const name='Jadwal '+restOf(rest).short+' '+wk()+'.png',file=new File([blob],name,{type:'image/png'});
    if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file],title:name});toast('Gambar siap disimpan.');return}catch(e){if(e.name==='AbortError')return}
    }
    const u=URL.createObjectURL(blob),l=document.createElement('a');l.href=u;l.download=name;document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);
    toast('Gambar jadwal tersimpan.');
  }catch(e){console.error(e);toast('Gagal membuat gambar. Coba lagi.')}
  finally{btn.disabled=false;btn.textContent='Simpan gambar'}
};
$('#copyText').onclick=()=>{
  const t=waText();let copied=Promise.resolve();
  try{copied=navigator.clipboard.writeText(t)}catch(e){copied=Promise.reject(e)}
  const w=window.open('https://wa.me/?text='+encodeURIComponent(t),'_blank');if(w)try{w.opener=null}catch(e){}
  if(w){copied.catch(()=>{});toast('Pilih grup di WhatsApp, lalu kirim.');return}
  copied.then(()=>toast('WhatsApp tidak terbuka. Jadwal sudah disalin, tempel di grup.')).catch(()=>toast('WhatsApp tidak terbuka. Tekan "Salin pesan".'));
};
$('#copyOnly').onclick=async()=>{
  try{await navigator.clipboard.writeText(waText());toast('Pesan disalin. Tempel di grup WhatsApp.')}
  catch(e){$('#waPrev').textContent=waText();getSelection().selectAllChildren($('#waPrev'));toast('Tidak bisa menyalin otomatis. Teksnya sudah dipilih, salin manual.')}
};
/* staff form */
function drawStRests(sel){const b=$('#stRests');if(b)b.innerHTML=visRests().map(r=>`<label><input type="checkbox" value="${r.id}" ${sel.includes(r.id)?'checked':''}> ${esc(r.short)}</label>`).join('')}
function stReset(){$('#stForm').reset();$('#stRate').value='';$('#stId').value='';$('#stTitle').textContent='Tambah staf';$('#stDel').hidden=true;$('#stDel').textContent='Hapus staf';drawStRests([rest])}
$('#stReset').onclick=stReset;
document.addEventListener('click',e=>{const b=e.target.closest('button[data-st]');if(!b||!b.closest('#sched .who,.stl'))return;
  const st=staff.find(x=>x.id===b.dataset.st);if(!st)return;$('#stId').value=st.id;$('#stRate').value=isPay()&&rates[st.id]?rates[st.id]:'';$('#stName').value=st.name;$('#stRole').value=st.role||'';$('#stPhone').value=st.phone||'';$('#stTitle').textContent='Ubah staf';$('#stDel').hidden=false;drawStRests(restsOf(st));$('#stDel').textContent=restsOf(st).length>1?'Keluarkan dari '+restOf(rest).short:'Hapus staf';$('#stBox').open=true;$('#stForm').scrollIntoView({behavior:'smooth',block:'center'});$('#stName').focus({preventScroll:true})});
$('#stForm').onsubmit=e=>{e.preventDefault();const id=$('#stId').value||('s'+Date.now().toString(36));const prev=allStaff.find(x=>x.id===id);
  const rs=$$('#stRests input:checked').map(x=>x.value);const d={name:$('#stName').value.trim(),role:$('#stRole').value.trim(),phone:$('#stPhone').value.trim(),ord:prev?prev.ord:Date.now(),rests:rs.length?rs:[rest]};
  if(isPay()){const rv=$('#stRate').value.trim(),rn=Math.max(0,+rv||0);if(rn&&rn!==rates[id])write('rates/'+id,()=>db.doc('rates/'+id).set({rate:rn})).catch(()=>{});else if(!rn&&rates[id])write('rates/'+id,()=>db.doc('rates/'+id).delete()).catch(()=>{})}
  write('staff/'+id,()=>db.doc('staff/'+id).set(d)).then(()=>{toast('Staf disimpan');stReset()}).catch(()=>{})};
let delArm='';
$('#stDel').onclick=()=>{const id=$('#stId').value;if(!id)return;if(delArm!==id){delArm=id;toast('Tekan Hapus staf sekali lagi untuk menghapus.');setTimeout(()=>delArm='',4000);return}
  delArm='';const cur=allStaff.find(x=>x.id===id);if(cur&&restsOf(cur).length>1){const d={...staffData(cur),rests:restsOf(cur).filter(r=>r!==rest)};write('staff/'+id,()=>db.doc('staff/'+id).set(d)).then(()=>{toast(cur.name+' dikeluarkan dari '+restOf(rest).short);stReset()}).catch(()=>{});return}
  if(isPay()&&rates[id])write('rates/'+id,()=>db.doc('rates/'+id).delete()).catch(()=>{});
  write('staff/'+id,()=>db.doc('staff/'+id).delete()).then(()=>{toast('Staf dihapus');stReset()}).catch(()=>{})};

/* ---------- suppliers ---------- */
const GROUPS=['Rice & noodles','Flour','Dry goods','Sauces & condiments','Spices & herbs','Fresh produce','Frozen','Meat & poultry','Seafood','Dairy & eggs','Drinks','Snacks & crackers','Packaging & supplies','Cleaning'];
const gIdx=g=>{const i=GROUPS.indexOf(g);return i<0?99:i};
function grouped(items){const m=new Map();items.forEach(x=>{const g=(x.it||x).group||'Lainnya';if(!m.has(g))m.set(g,[]);m.get(g).push(x)});return [...m.entries()].sort((a,b)=>gIdx(a[0])-gIdx(b[0])||a[0].localeCompare(b[0]))}
const parseItems=t=>t.split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(p=>p[0]).map(([name,unit,group])=>({name:name.slice(0,60),unit:(unit||'pcs').slice(0,15),group:(group&&!/^[\d.,\s]+$/.test(group)?group:'').slice(0,30),price:0})).sort((a,b)=>gIdx(a.group)-gIdx(b.group)).slice(0,150);
const supRestsOf=s=>Array.isArray(s.rests)&&s.rests.length?s.rests:RESTS.map(r=>r.id);
const rSups=()=>suppliers.filter(s=>supRestsOf(s).includes(rest));
function drawSpRests(sel){const b=$('#spRests');if(b)b.innerHTML=visRests().map(r=>`<label><input type="checkbox" value="${r.id}" ${sel.includes(r.id)?'checked':''}> ${esc(r.short)}</label>`).join('')}
function renderSuppliers(){
  const qy=($('#spSearch').value||'').toLowerCase();$('#spHead').textContent='Supplier '+restOf(rest).short;if(!$('#spId').value)drawSpRests([rest]);
  const list=rSups().filter(s=>!qy||(s.name+' '+(s.cat||'')+' '+(s.items||[]).map(i=>i.name).join(' ')).toLowerCase().includes(qy));
  $('#spList').innerHTML=list.length?list.map(s=>{const its=(s.items||[]).filter(i=>!qy||s.name.toLowerCase().includes(qy)||i.name.toLowerCase().includes(qy));
   return `<article class="spc"><div class="spc-h"><div><h3>${esc(s.name)}</h3><p class="muted">${esc(s.cat||'')}${s.cat?' · ':''}${esc((s.items||[]).length)} barang${s.contact?' · '+esc(s.contact):''}${s.phone?' · WA '+esc(waShow(s.phone)):' · <span class="warnt">nomor WA belum diisi</span>'}</p></div>
   <div class="row"><button class="red sm" data-neworder="${esc(s.id)}">Order</button><button class="ghost sm" data-spedit="${esc(s.id)}">Ubah</button><button class="ghost sm" data-spdel="${esc(s.id)}">Hapus</button></div></div>
   <details ${qy?'open':''}><summary>Lihat daftar barang</summary><div class="grp">${grouped(its).map(([g,arr])=>`<div><h4>${esc(g)} <small>${arr.length}</small></h4><div class="tags">${arr.map(i=>`<span>${esc(i.name)} <em>${esc(i.unit)}</em></span>`).join('')}</div></div>`).join('')}</div></details></article>`}).join('')
   :`<div class="empty"><h3>${rSups().length?'Tidak ada yang cocok':'Belum ada supplier untuk '+esc(restOf(rest).short)}</h3><p class="muted">${rSups().length?'Coba kata lain.':'Tambahkan supplier dan daftar barangnya lewat formulir di bawah.'}</p></div>`;
  renderSupCards();renderCatalog();
}
const phoneHint=()=>{const v=waShow($('#spPhone').value);$('#spPhoneHint').textContent=v?'WA dikirim ke '+v:'Nomor luar Australia: tulis dengan kode negara, misalnya +62.'};
$('#spPhone').oninput=phoneHint;phoneHint();
function spReset(){$('#spForm').reset();phoneHint();$('#spId').value='';$('#spTitle').textContent='Tambah supplier';drawSpRests([rest])}
$('#spReset').onclick=spReset;
$('#spSearch').oninput=renderSuppliers;
$('#spForm').onsubmit=e=>{e.preventDefault();const id=$('#spId').value||('p'+Date.now().toString(36));
  const d={name:$('#spName').value.trim(),cat:$('#spCat').value.trim(),contact:$('#spContact').value.trim(),phone:$('#spPhone').value.trim(),items:parseItems($('#spItems').value)};
  {const prev=suppliers.find(x=>x.id===id),vis=visRests().map(r=>r.id),keep=prev?supRestsOf(prev).filter(r=>!vis.includes(r)):[],ck=$$('#spRests input:checked').map(x=>x.value);d.rests=[...new Set([...keep,...(ck.length?ck:[rest])])];}
  write('suppliers/'+id,()=>db.doc('suppliers/'+id).set(d)).then(()=>{toast('Supplier disimpan');spReset()}).catch(()=>{})};
let spArm='';
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.spedit){const s=suppliers.find(x=>x.id===b.dataset.spedit);if(!s)return;$('#spId').value=s.id;$('#spName').value=s.name;$('#spCat').value=s.cat||'';$('#spContact').value=s.contact||'';$('#spPhone').value=s.phone||'';phoneHint();$('#spItems').value=(s.items||[]).map(i=>`${i.name} | ${i.unit}${i.group?' | '+i.group:''}`).join('\n');$('#spTitle').textContent='Ubah supplier';drawSpRests(supRestsOf(s));$('#spForm').scrollIntoView({behavior:'smooth',block:'start'});$('#spName').focus({preventScroll:true})}
  if(b.dataset.spdel){const id=b.dataset.spdel;if(spArm!==id){spArm=id;toast('Tekan Hapus sekali lagi untuk menghapus supplier.');setTimeout(()=>spArm='',4000);return}spArm='';write('suppliers/'+id,()=>db.doc('suppliers/'+id).delete()).then(()=>toast('Supplier dihapus')).catch(()=>{})}
  if(b.dataset.neworder)okDrop('Buat order baru?','Ya, buat baru').then(y=>{if(!y)return;poReset();pickSup(b.dataset.neworder);location.hash='#pesanan'})
});

/* ---------- purchase orders ---------- */
let lines=[];
let supOpen=false;const groupOpen=new Map();const isPhone=()=>matchMedia('(max-width:760px)').matches;
function renderSupCards(){
  const cur=$('#poSup').value,sel=suppliers.find(s=>s.id===cur);
  if(sel&&!supOpen){$('#supCards').innerHTML=`<div class="supsel"><span><b>${esc(sel.name)}</b><span class="muted">${esc((sel.items||[]).length)} barang</span></span><button type="button" class="ghost sm" id="supChange">Ganti</button></div>`;$('#step2').hidden=false;return}
  $('#supCards').innerHTML=rSups().length?rSups().map(s=>`<button type="button" class="sc ${s.id===cur?'on':''}" data-pick-sup="${esc(s.id)}"><b>${esc(s.name)}</b><span>${esc(s.cat||'')}${s.cat?' · ':''}${esc((s.items||[]).length)} barang</span></button>`).join(''):'<p class="muted">Belum ada supplier. Tambahkan dulu di menu Supplier.</p>';
  $('#step2').hidden=!cur;
}
function pickSup(id){supOpen=false;groupOpen.clear();$('#poSup').value=id;$('#catQ').value='';renderSupCards();renderCatalog()}
function renderCatalog(){
  const s=suppliers.find(x=>x.id===$('#poSup').value);const q=($('#catQ').value||'').toLowerCase();
  const items=s?(s.items||[]).map((it,i)=>({it,i})).filter(x=>!q||x.it.name.toLowerCase().includes(q)):[];
  $('#poCat').innerHTML=s?(items.length?`<p class="muted" style="margin:8px 0 0">Pilih kategori, lalu tekan + untuk menambah barang.</p><div class="catbox">${grouped(items).map(([g,arr])=>{const n=arr.filter(({it})=>lines.some(l=>l.name===it.name)).length,op=q?true:groupOpen.has(g)?groupOpen.get(g):!(isPhone()&&items.length>12);return `<details class="fold"${op?' open':''}><summary data-g="${esc(g)}">${esc(g)} <small>${arr.length} barang</small>${n?`<span class="pick">${n} dipilih</span>`:''}</summary><div class="crows">${arr.map(({it,i})=>{const l=lines.find(x=>x.name===it.name);return `<div class="crow ${l?'on':''}"><button type="button" class="cn" data-cat="${i}"><b>${esc(it.name)}</b><small>${esc(it.unit)}</small></button>${l?`<div class="q2"><button type="button" data-cdec="${i}" aria-label="Kurangi ${esc(it.name)}">−</button><span>${esc(l.qty)}</span><button type="button" data-cat="${i}" aria-label="Tambah ${esc(it.name)}">+</button></div>`:`<button type="button" class="add" data-cat="${i}" aria-label="Tambah ${esc(it.name)}">+</button>`}</div>`}).join('')}</div></details>`}).join('')}</div>`:'<p class="muted">Barang tidak ditemukan.</p>'):'';
}
function renderLines(){
  $('#poLines').innerHTML=lines.length?'<h4>Order Anda</h4>'+lines.map((l,i)=>`<div class="ln">
   <input class="nm" aria-label="Nama barang" data-l="${i}" data-f="name" value="${esc(l.name)}" placeholder="Nama barang">
   <div class="qty"><button type="button" data-qd="${i}" aria-label="Kurangi">−</button><input aria-label="Jumlah" data-l="${i}" data-f="qty" type="number" min="0" step="any" inputmode="decimal" value="${esc(l.qty)}"><button type="button" data-qi="${i}" aria-label="Tambah">+</button></div>
   <input aria-label="Satuan" data-l="${i}" data-f="unit" value="${esc(l.unit)}" placeholder="kg">
   <button type="button" class="ghost sm" data-rm="${i}" aria-label="Hapus baris">×</button></div>`).join(''):'<p class="muted" style="margin:8px 0 0">Belum ada barang dipilih.</p>';
  poTotal();
}
const poTotal=()=>{$('#poTotal').textContent=lines.filter(l=>l.name.trim()&&+l.qty>0).length+' barang dipilih'};
$('#catQ').oninput=renderCatalog;
$('#poLines').addEventListener('input',e=>{const t=e.target;if(t.dataset.l==null)return;const l=lines[+t.dataset.l];l[t.dataset.f]=t.type==='number'?t.value:t.value;poTotal()});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.cat!=null&&b.closest('#poCat')){const s=suppliers.find(x=>x.id===$('#poSup').value);const it=s&&s.items[+b.dataset.cat];if(!it)return;const ex=lines.find(l=>l.name===it.name);if(ex)ex.qty=(+ex.qty||0)+1;else lines.push({name:it.name,unit:it.unit,qty:1,price:it.price});renderLines();renderCatalog()}
  if(b.dataset.cdec!=null&&b.closest('#poCat')){const sp=suppliers.find(x=>x.id===$('#poSup').value);const it=sp&&sp.items[+b.dataset.cdec];const k=it?lines.findIndex(l=>l.name===it.name):-1;if(k>=0){lines[k].qty=(+lines[k].qty||0)-1;if(lines[k].qty<=0)lines.splice(k,1);renderLines();renderCatalog()}}
  if(b.dataset.pickSup&&b.closest('#supCards')){const id=b.dataset.pickSup;if($('#poSup').value===id)pickSup(id);else okDrop('Ganti supplier?','Ya, ganti').then(y=>{if(!y)return;lines=[];renderLines();pickSup(id)})}
  if(b.dataset.qi!=null&&b.closest('#poLines')){const l=lines[+b.dataset.qi];l.qty=(+l.qty||0)+1;renderLines();renderCatalog()}
  if(b.dataset.qd!=null&&b.closest('#poLines')){const k=+b.dataset.qd,l=lines[k];l.qty=(+l.qty||0)-1;if(l.qty<=0)lines.splice(k,1);renderLines();renderCatalog()}
  if(b.dataset.rm!=null&&b.closest('#poLines')){lines.splice(+b.dataset.rm,1);renderLines();renderCatalog()}
});
$('#poAdd').onclick=()=>{lines.push({name:'',unit:'',qty:1,price:0});renderLines();$$('#poLines .nm').pop()?.focus()};
function poReset(){$('#poForm').reset();$('#poId').value='';$('#poSup').value='';lines=[];supOpen=false;groupOpen.clear();renderSupCards();$('#poTitle').textContent='Order baru untuk '+restOf(rest).short;$('#poDate').value=ymd(addDays(new Date(),1));renderCatalog();renderLines()}
/* order yang belum disimpan jangan hilang diam-diam */
const okDrop=async(title,yes)=>{const n=lines.filter(l=>l.name.trim()).length;if(!n)return true;const s=suppliers.find(x=>x.id===$('#poSup').value);return ask(title,`Order ${restOf(rest).short}${s?' ke '+s.name:''} (${n} barang) belum disimpan dan akan hilang.`,yes,'Tidak jadi')};
$('#poReset').onclick=()=>okDrop('Batalkan order ini?','Ya, batalkan').then(y=>{if(y){poReset();$('#poForm').scrollIntoView({block:'start'})}});
$('#supCards').addEventListener('click',e=>{if(e.target.closest('#supChange')){supOpen=true;renderSupCards()}});
$('#poCat').addEventListener('click',e=>{const s=e.target.closest('summary');if(s)groupOpen.set(s.dataset.g,!s.parentNode.open)});
let poBusy=false;
$('#poForm').onsubmit=e=>{e.preventDefault();if(poBusy)return;
  const send=+(e.submitter?.dataset.st||1)===1;const sup=suppliers.find(x=>x.id===$('#poSup').value);
  const items=lines.filter(l=>l.name.trim()&&+l.qty>0).map(l=>({name:l.name.trim().slice(0,60),unit:(l.unit||'').trim().slice(0,15),qty:+l.qty,price:+l.price||0}));
  if(!sup){toast('Pilih supplier dulu.');return}if(!items.length){toast('Tambahkan minimal satu barang.');return}
  const id=$('#poId').value||('o'+Date.now().toString(36));const prev=pos.find(p=>p.id===id);
  if(prev&&prev.status>1){toast(`Order ini sudah ${POST[prev.status].toLowerCase()}, jadi tidak bisa diubah lagi.`);return}
  // Tetap draf sampai manajer memastikan pesan WA sudah terkirim.
  const d={sup:sup.id,supName:sup.name,items,total:items.reduce((a,i)=>a+i.qty*i.price,0),deliver:$('#poDate').value||'',note:$('#poNote').value.trim(),status:send&&prev&&prev.status===1?1:0,created:prev?prev.created:Date.now(),day:prev?prev.day:ymd(new Date()),rest:prev?(prev.rest||'kayumanis'):rest};
  poBusy=true;const saved=write('po/'+id,()=>db.doc('po/'+id).set(d));
  // WhatsApp dibuka langsung saat tombol ditekan; kalau menunggu simpan selesai, browser HP memblokirnya.
  const link=send?waLink(d):'';let win=null;if(link){win=window.open(link,'_blank');if(win)try{win.opener=null}catch(x){}}
  saved.then(()=>{selPo=id;poReset();location.hash='daftar';route();showMsg();$('#msgBox').scrollIntoView({behavior:'smooth',block:'start'});
    if(!send)toast('Draf disimpan.');else if(!link)toast('Nomor WA belum diisi. Salin pesannya, lalu kirim sendiri.');else if(!win)toast('WhatsApp belum terbuka. Tekan "Buka di WhatsApp".');else if(d.status===1)toast('Perubahan order disimpan.');else askSent(id)},
   ()=>{if(win)ask('Order belum tersimpan','WhatsApp sudah terbuka, tapi order ini gagal disimpan di website. Periksa internet, lalu tekan Simpan lagi.','Mengerti','Tutup')}).finally(()=>{poBusy=false})};
const setPo=(id,to)=>write('po/'+id,()=>db.doc('po/'+id).update({status:to})).then(()=>toast(to===3?'Order dibatalkan.':'Ditandai dipesan.')).catch(()=>{});
async function askSent(id){const p=pos.find(x=>x.id===id);if(!p||p.status!==0)return;
  if(await ask('Pesan WA sudah terkirim?',`Kalau sudah kamu kirim ke ${p.supName}, order ini ditandai Dipesan. Kalau belum, order tetap di Draf.`,'Sudah terkirim','Belum'))setPo(id,1)}
/* ---------- cek barang datang ----------
   Tiap barang di order menyimpan got = jumlah yang benar-benar datang.
   got kosong = belum dicek (order lama yang ditandai diterima sebelum ada fitur ini). */
const num=n=>Math.round(n*1000)/1000;
const isCek=i=>typeof i.got==='number';
const isShort=p=>p.status===2&&(p.items||[]).some(i=>isCek(i)&&i.got<+i.qty);
const gotNote=i=>{if(!isCek(i))return '';const d=num(i.got-i.qty);return i.got===0?'Tidak datang':d<0?`Kurang ${-d} ${i.unit}`:d>0?`Lebih ${d} ${i.unit}`:''};
const poPill=p=>{const it=p.items||[];if(p.status!==2||!isShort(p))return [p.status,POST[p.status]];return it.every(i=>i.got===0)?[4,'Tidak datang']:[1,'Datang sebagian']};
const WHY=['Stok habis','Dikirim besok','Lupa dikirim','Rusak'];
const poLi=p=>i=>{const g=p.status===2?gotNote(i):'';return `<li${g?` class="${i.got===0?'no':'df'}"`:''}><span>${esc(i.name)}${g?`<em>${esc(g)}</em>${i.why?`<small>Alasan: ${esc(i.why)}</small>`:''}`:''}</span><b>${g?esc(i.got)+' dari ':''}${esc(i.qty)} ${esc(i.unit)}</b></li>`};
function poItems(p){const it=p.items||[],li=poLi(p),ol=a=>`<ol class="poi">${a.map(li).join('')}</ol>`;if(it.length<=7)return ol(it);
  const top=it.filter((i,k)=>k<5||(p.status===2&&gotNote(i))),rest=it.filter(i=>!top.includes(i));
  return ol(top)+(rest.length?`<details class="pom"><summary>Lihat ${rest.length} barang lainnya</summary>${ol(rest)}</details>`:'')}
let cek=null;
const cekVal=(m,i)=>m.k==='ok'?+i.qty:m.k==='no'?0:m.k==='df'&&m.v!==''&&+m.v>=0?+m.v:null;
const cekSig=p=>JSON.stringify((p.items||[]).map(i=>[i.name,i.unit,i.qty,i.got,i.why||'']));
function openCek(id){const p=pos.find(x=>x.id===id);if(!p||(p.status!==1&&p.status!==2))return;
  const items=p.items||[];cek={id,items,sig:cekSig(p),dirty:false,from:document.activeElement,m:items.map(i=>({k:!isCek(i)||i.got===+i.qty?'ok':i.got===0?'no':'df',v:isCek(i)&&i.got!==0&&i.got!==+i.qty?String(i.got):'',w:i.why||'',o:!!i.why&&!WHY.includes(i.why)}))};
  $('#cekSub').textContent=`${p.supName}, ${restOf(p.rest||'kayumanis').short}${p.deliver?' · Kirim '+fmtD(parse(p.deliver)):''}`;
  drawCek();$('#cek').hidden=false;$('#cek .dl').scrollTop=0;$('#cekList button')?.focus({preventScroll:true})}
const cekCount=()=>{const n=cek.m.filter((m,k)=>m.k==='no'||(m.k==='df'&&!(cekVal(m,cek.items[k])>=+cek.items[k].qty))).length;$('#cekSave').textContent=n?`Simpan, ${n} bermasalah`:'Simpan, semua lengkap'};
function drawCek(){
  $('#cekList').innerHTML=cek.items.map((i,k)=>{const m=cek.m[k];if(m.k==='ok'&&!m.op)return `<div class="cki ok" data-k="${k}"><button type="button" class="ckr" data-op="1" aria-expanded="false"><span>${esc(i.name)}<small>Order ${esc(i.qty)} ${esc(i.unit)}</small></span><span class="pill p2">✓ Lengkap</span></button></div>`;
   return `<div class="cki" data-k="${k}"><div><b>${esc(i.name)}</b><span>Order ${esc(i.qty)} ${esc(i.unit)}</span></div>
   <div class="ck3" role="group" aria-label="${esc(i.name)}">${[['ok','Lengkap'],['df','Kurang'],['no','Tidak datang']].map(([v,n])=>`<button type="button" data-ck="${v}" aria-pressed="${m.k===v}" class="${m.k===v?'on':''}">${n}</button>`).join('')}</div>
   ${m.k==='df'?`<div class="ckq"><span>Datang</span><div class="qty"><button type="button" data-cq="-1" aria-label="Kurangi">−</button><input type="number" min="0" step="any" inputmode="decimal" aria-label="Jumlah ${esc(i.name)} yang datang" value="${esc(m.v)}"><button type="button" data-cq="1" aria-label="Tambah">+</button></div><span>${esc(i.unit)}</span></div>`:''}
   ${m.k!=='ok'?`<p class="ckw">Kenapa?</p><div class="chips">${WHY.map(w=>`<button type="button" data-cw="${w}" aria-pressed="${!m.o&&m.w===w}" class="${!m.o&&m.w===w?'on':''}">${w}</button>`).join('')}<button type="button" data-cw="" aria-pressed="${m.o}" class="${m.o?'on':''}">Lainnya</button></div>${m.o?`<input data-why maxlength="120" aria-label="Alasan lain" value="${esc(m.w)}" placeholder="Tulis alasannya">`:''}`:''}</div>`}).join('');cekCount()}
const cekShut=()=>{const f=cek&&cek.from;cek=null;$('#cek').hidden=true;if(f&&f.isConnected)f.focus({preventScroll:true})};
async function cekClose(){if(!cek.dirty||await ask('Tutup tanpa menyimpan?','Hasil cek barang ini belum disimpan dan akan hilang.','Ya, tutup','Lanjut cek'))cekShut()}
$('#cekList').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=+b.closest('.cki').dataset.k,m=cek.m[k],d=b.dataset;let foc;
  if(d.op){m.op=true;drawCek();$(`#cekList [data-k="${k}"] [data-ck=df]`).focus({preventScroll:true});return}
  if(d.ck){m.k=d.ck;m.op=false;foc=d.ck==='ok'?'.ckr':`[data-ck=${d.ck}]`}
  else if(d.cq){m.v=String(Math.max(0,num((m.v===''?+cek.items[k].qty:+m.v)+ +d.cq)));foc=`[data-cq="${d.cq}"]`}
  else if(d.cw){const off=!m.o&&m.w===d.cw;m.w=off?'':d.cw;m.o=false;foc=`[data-cw="${d.cw}"]`}
  else{m.o=!m.o;m.w='';foc=m.o?'[data-why]':'[data-cw=""]'}
  cek.dirty=true;drawCek();$(`#cekList [data-k="${k}"]`).querySelector(foc).focus({preventScroll:foc!=='[data-why]'})});
$('#cekList').addEventListener('input',e=>{cek.m[+e.target.closest('.cki').dataset.k][e.target.dataset.why!=null?'w':'v']=e.target.value;cek.dirty=true;cekCount()});
$('#cekNo').onclick=()=>cekClose();
$('#cek').addEventListener('click',e=>{if(e.target===$('#cek'))cekClose()});
$('#cekSave').onclick=()=>{
  const got=cek.items.map((i,k)=>cekVal(cek.m[k],i)),miss=got.indexOf(null);
  if(miss>=0){const row=$(`#cekList [data-k="${miss}"]`);row.scrollIntoView({block:'center'});row.querySelector('input').focus({preventScroll:true});toast(`Isi jumlah ${cek.items[miss].name} yang datang.`);return}
  const id=cek.id,p=pos.find(x=>x.id===id);
  if(!p||p.status===3||p.status===0||cekSig(p)!==cek.sig){toast('Order ini baru saja diubah orang lain. Buka lagi cek barangnya.');cekShut();return}
  const items=p.items.map((i,k)=>({...i,got:got[k],why:got[k]===+i.qty?'':cek.m[k].w.trim()})),n=items.filter(i=>i.got<+i.qty).length;$('#cekSave').disabled=true;
  write('po/'+id,()=>db.doc('po/'+id).update({status:2,recv:p.recv||Date.now(),items})).then(()=>{cekShut();toast(n?`Tersimpan. ${n} barang kurang atau tidak datang.`:'Tersimpan. Semua barang lengkap.')}).catch(()=>{}).finally(()=>{$('#cekSave').disabled=false})};
function renderPos(){
  const now=new Date(),mk=now.getFullYear()+'-'+pad(now.getMonth()+1);
  const rpos=pos.filter(p=>(p.rest||'kayumanis')===rest);
  const month=rpos.filter(p=>(p.day||'').startsWith(mk)&&p.status!==3);
  const spend=month.reduce((a,p)=>a+(+p.total||0),0);
  const open=rpos.filter(p=>p.status===1);
  const todayS=ymd(now);const late=open.filter(p=>p.deliver&&p.deliver<todayS),short=month.filter(isShort);
  $('#poStats').innerHTML=[['order bulan ini',month.length],['menunggu datang',open.length],['terlambat',late.length,late.length?' late':''],['kurang barang',short.length,short.length?' late':'']].map(([k,v,c])=>`<div class="stat${c||''}"><b>${esc(v)}</b> ${k}</div>`).join('');
  const tabs=[['aktif','Aktif'],['0','Draf'],['1','Dipesan'],['2','Diterima'],['kurang','Kurang'],['semua','Semua']];
  $('#poTabs').innerHTML=tabs.map(([k,n])=>`<button class="${poFilter===k?'on':''}" data-pof="${k}">${n}</button>`).join('');
  const list=rpos.filter(p=>poFilter==='semua'||(poFilter==='aktif'?p.status<2:poFilter==='kurang'?isShort(p):String(p.status)===poFilter)).sort((a,b)=>b.created-a.created);
  $('#poList').innerHTML=list.length?`<div class="pocards">${list.slice(0,100).map(p=>{const it=p.items||[],lateP=p.status===1&&p.deliver&&p.deliver<todayS,[pc,pn]=poPill(p),old=p.status===2&&!it.some(isCek);return `<article class="poc${lateP?' late':''}">
   <header><div><b>${esc(p.supName)}</b><span>Kirim: <strong>${p.deliver?fmtD(parse(p.deliver)):'–'}</strong>${lateP?' · <em>Terlambat</em>':''}</span><span class="muted">Dibuat ${p.day?fmtD(parse(p.day)):''} · ${esc(it.length)} barang</span>${p.status===2&&p.recv?`<span class="muted">Datang ${fmtD(new Date(p.recv))}${old?' · belum dicek per barang':''}</span>`:''}</div><span class="pill p${esc(pc)}">${esc(pn)}</span></header>
   ${poItems(p)}${p.note?`<p class="muted" style="margin:8px 0 0">Catatan: ${esc(p.note)}</p>`:''}
   <div class="poa">${p.status===0?`<button class="red" data-post="${esc(p.id)}" data-to="1">Tandai dipesan</button>`:''}${p.status===1?`<button class="red" data-cek="${esc(p.id)}">Cek barang datang</button>`:''}${p.status===2?`<button class="ghost" data-cek="${esc(p.id)}">${old?'Cek per barang':'Ubah hasil cek'}</button>`:''}<button class="ghost" data-msg="${esc(p.id)}">Pesan WA</button>${p.status<2?`<button class="ghost" data-poedit="${esc(p.id)}">Ubah</button><button class="ghost" data-post="${esc(p.id)}" data-to="3">Batal</button>`:''}</div></article>`}).join('')}</div>`
   :`<div class="empty"><h3>Belum ada order di sini</h3><p class="muted">${suppliers.length?'Buat order baru di menu Order baru.':'Tambahkan supplier dulu di halaman Supplier.'}</p></div>`;
  if(selPo)showMsg();
}
/* ---------- rekap bulanan ke Excel ----------
   Satu file: satu lembar per restoran supaya tidak campur, plus lembar gabungan kalau restorannya lebih dari satu. Dihitung: order yang sudah dipesan atau diterima, menurut tanggal order (day). */
const BLN=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const BL=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const rkName=mk=>BLN[+mk.slice(5)-1]+' '+mk.slice(0,4);
/* Di minggu pertama, yang dicari biasanya rekap bulan lalu. */
function renderRk(){const n=new Date(),m=[...Array(12)].map((_,k)=>ymd(new Date(n.getFullYear(),n.getMonth()-k,1)).slice(0,7));
  $('#rkM').innerHTML=m.map((k,i)=>`<option value="${k}"${i===(n.getDate()<=7?1:0)?' selected':''}>${rkName(k)}</option>`).join('')}
renderRk();
function rekapRows(list,mk,rs=[]){
  const by=new Map(),bl=BL[+mk.slice(5)-1];
  [...list].sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:0).forEach(p=>(p.items||[]).forEach(i=>{
    const sup=String(p.supName||'').trim(),name=String(i.name||'').trim(),unit=String(i.unit||'').trim(),qty=+i.qty||0,k=[sup,name,unit].join('|').toLowerCase(),d=+p.day.slice(8);
    if(!by.has(k))by.set(k,{sup,name,unit,days:new Map(),qty:0,got:0,cek:0,belum:0,kurang:0,why:[],per:rs.map(()=>0)});
    const x=by.get(k),ri=rs.findIndex(r=>r.id===(p.rest||'kayumanis'));x.qty+=qty;if(ri>=0)x.per[ri]+=qty;x.days.set(d,(x.days.get(d)||0)+qty);
    if(p.status!==2||!isCek(i)){x.belum++;return}
    x.cek++;x.got+=i.got;if(i.got<qty){x.kurang+=qty-i.got;if(i.why)x.why.push(`${d} ${bl} ${ri>=0?rs[ri].short+': ':''}${i.why}`)}
  }));
  return [...by.values()].sort((a,b)=>a.sup.localeCompare(b.sup)||a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit)).map(x=>{
    const belum=x.belum?`${x.belum} order belum dicek`:'',kr=num(x.kurang);
    return {sup:x.sup,name:x.name,tgl:[...x.days].map(([d,q])=>`${d} ${bl} (${num(q)})`).join(', '),qty:num(x.qty),unit:x.unit,per:x.per.map(q=>num(q)||'-'),got:x.cek?num(x.got):'-',kurang:kr||'-',
      ket:kr?`Kurang ${kr}${x.why.length?` (${x.why.join(', ')})`:''}${belum?', '+belum:''}`:belum||'Lengkap'}});
}
/* Penulis .xlsx kecil: zip tanpa kompresi, tanpa library tambahan. */
const CRC=[...Array(256)].map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0});
const crc32=b=>{let c=~0;for(const x of b)c=CRC[(c^x)&255]^(c>>>8);return ~c>>>0};
function zip(files){
  const en=new TextEncoder(),out=[],dir=[];let at=0;
  const le=(...v)=>{const b=[];v.forEach(([n,size])=>{for(let k=0;k<size;k++)b.push((n>>>(8*k))&255)});return new Uint8Array(b)};
  files.forEach(([name,text])=>{const n=en.encode(name),d=en.encode(text),c=crc32(d),inf=[[20,2],[0x800,2],[0,2],[0,2],[33,2],[c,4],[d.length,4],[d.length,4],[n.length,2],[0,2]];
    out.push(le([0x04034b50,4],...inf),n,d);dir.push(le([0x02014b50,4],[20,2],...inf,[0,2],[0,2],[0,2],[0,4],[at,4]),n);at+=30+n.length+d.length});
  const size=dir.reduce((a,b)=>a+b.length,0);
  return new Blob([...out,...dir,le([0x06054b50,4],[0,4],[files.length,2],[files.length,2],[size,4],[at,4],[0,2])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
/* Gaya sel: 0 biasa, 1 judul, 2 subjudul, 3 kepala tabel, 4 isi, 5 isi tebal, 6 merah, 7 belum dicek */
const XSTY=`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="7">${[['11'],['18',1],['12',1,'1F9D55'],['11',1,'FFFFFF'],['11',1],['11',1,'B3261E'],['11',0,'8A6100']].map(([z,b,c])=>`<font>${b?'<b/>':''}<sz val="${z}"/><color rgb="FF${c||'000000'}"/><name val="Arial"/></font>`).join('')}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['1F9D55','FDE7E5'].map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/></patternFill></fill>`).join('')}</fills><borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FFD5DED9"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8">${[[0,0,0],[1,0,0],[2,0,0],[3,2,0],[0,0,1],[4,0,1],[5,3,1],[6,0,1]].map(([f,l,b],k)=>`<xf numFmtId="0" fontId="${f}" fillId="${l}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="${k===3?'center':'top'}"${k>3?' wrapText="1"':''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
function rekapXlsx(mk,sheets){
  const X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',M='http://schemas.openxmlformats.org/spreadsheetml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006/';
  const txt=v=>esc(String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,''));
  const row=(n,cells,h)=>`<row r="${n}"${h?` ht="${h}" customHeight="1"`:''}>${cells.map(([v,s],k)=>{const ref='ABCDEFGHIJK'[k]+n;return typeof v==='number'?`<c r="${ref}" s="${s}"><v>${v}</v></c>`:`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${txt(v)}</t></is></c>`}).join('')}</row>`;
  const body=sheets.map(({r,rows,orders,draf,rs=[]})=>{
    const sup=new Set(rows.map(x=>x.sup.toLowerCase())).size,kr=rows.filter(x=>x.kurang!=='-').length;
    const info=(orders?`${orders} order, ${sup} supplier, ${rows.length} jenis barang. Kurang atau tidak datang: ${kr} barang.`:'Belum ada order di bulan ini.')+(draf?` ${draf} draf tidak dihitung.`:'');
    return `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${[28,34,40,12,10,...rs.map(()=>16),10,10,44].map((w,k)=>`<col min="${k+1}" max="${k+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${
      row(1,[['Rekap Order Bulanan',1]])+row(2,[[`${r.name}, ${rkName(mk)}`,2]])+row(3,[[info,0]])+
      row(5,['Nama supplier','Nama barang','Tanggal order (jumlah)','Total order','Satuan',...rs.map(x=>x.short),'Datang','Kurang','Keterangan'].map(h=>[h,3]),24)+
      rows.map((x,k)=>{const bad=x.kurang!=='-';return row(6+k,[[x.sup,4],[x.name,5],[x.tgl,4],[x.qty,5],[x.unit,4],...x.per.map(q=>[q,4]),[x.got,4],[x.kurang,bad?6:4],[x.ket,bad?6:x.ket==='Lengkap'?4:7]])}).join('')
    }</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`});
  const ids=sheets.map((_,k)=>k+1),rel=(id,t,to)=>`<Relationship Id="${id}" Type="${R}/${t}" Target="${to}"/>`;
  return zip([
    ['[Content_Types].xml',`${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ids.map(i=>`<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels',`${X}<Relationships xmlns="${P}relationships">${rel('rId1','officeDocument','xl/workbook.xml')}</Relationships>`],
    ['xl/workbook.xml',`${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${ids.map(i=>`<sheet name="${esc(sheets[i-1].r.short)}" sheetId="${i}" r:id="rId${i}"/>`).join('')}</sheets><definedNames>${ids.map(i=>`<definedName name="_xlnm.Print_Titles" localSheetId="${i-1}">'${esc(sheets[i-1].r.short)}'!$5:$5</definedName>`).join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels',`${X}<Relationships xmlns="${P}relationships">${ids.map(i=>rel('rId'+i,'worksheet',`worksheets/sheet${i}.xml`)).join('')}${rel('rId'+(ids.length+1),'styles','styles.xml')}</Relationships>`],
    ['xl/styles.xml',X+XSTY],...body.map((b,k)=>[`xl/worksheets/sheet${k+1}.xml`,b])]);
}
$('#rkGo').onclick=async()=>{
  const btn=$('#rkGo'),mk=$('#rkM').value;btn.disabled=true;btn.textContent='Menyiapkan…';
  try{
    // Ambil langsung dari server supaya semua order bulan itu ikut, bukan hanya yang sedang tampil.
    const q=await SBC.from('docs').select('path,data').eq('col','po').gte('data->>day',mk+'-01').lte('data->>day',mk+'-31');if(q.error)throw q.error;
    const all=q.data.map(x=>x.data),vr=visRests();
    const sheet=(r,ids,rs)=>{const mine=all.filter(p=>ids.includes(p.rest||'kayumanis')),sent=mine.filter(p=>p.status===1||p.status===2);return {r,rs,rows:rekapRows(sent,mk,rs),orders:sent.length,draf:mine.filter(p=>!p.status).length}};
    const sheets=vr.map(r=>sheet(r,[r.id]));
    if(vr.length>1)sheets.unshift(sheet({name:`Gabungan ${vr.length} restoran`,short:`Gabungan ${vr.length} resto`},vr.map(r=>r.id),vr));
    if(!sheets.some(s=>s.orders)){toast(`Belum ada order terkirim di ${rkName(mk)}.`);return}
    const u=URL.createObjectURL(rekapXlsx(mk,sheets)),l=document.createElement('a');l.href=u;l.download=`Rekap order ${rkName(mk)}.xlsx`;document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
    toast(`Rekap ${rkName(mk)} diunduh.`);
  }catch(e){console.error(e);toast('Rekap belum bisa dibuat. Periksa koneksi internet, lalu coba lagi.')}
  finally{btn.disabled=false;btn.textContent='Download Excel'}
};
function poText(p){
  const s=suppliers.find(x=>x.id===p.sup)||{};
  const dl=p.deliver?parse(p.deliver).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}):'';
  return [`Hi ${s.contact||s.name||''},`,`This is ${cfgOf(p.rest||'kayumanis').name}. We would like to order:`,'',...(p.items||[]).map((i,k)=>`${k+1}. ${i.name} - ${i.qty} ${i.unit}`.trim()),'',...(dl?[`Please deliver on ${dl}.`]:[]),...(p.note?[`Note: ${p.note}`]:[]),'Thank you \u{1F64F}',`${restOf(p.rest||'kayumanis').mgr} - ${restOf(p.rest||'kayumanis').short}`].join('\n');
}
const supPhone=p=>(suppliers.find(x=>x.id===p.sup)||{}).phone||'';
const waLink=p=>{const n=waNum(supPhone(p));return n?'https://wa.me/'+n+'?text='+encodeURIComponent(poText(p)):''};
function showMsg(){
  const p=pos.find(x=>x.id===selPo);if(!p){$('#msgBox').hidden=true;return}
  const link=waLink(p);
  $('#msgText').textContent=poText(p);$('#msgBox').hidden=false;
  $('#msgWa').hidden=!link;$('#msgWa').href=link||'#';$('#msgSent').hidden=p.status!==0;
  $('#msgPhone').textContent=link?'Dikirim ke '+waShow(supPhone(p)):'Nomor WA supplier belum diisi';
}
$('#msgWa').addEventListener('click',()=>{const id=selPo;setTimeout(()=>askSent(id),300)});
$('#msgSent').onclick=()=>setPo(selPo,1);
$('#msgCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('#msgText').textContent);toast('Pesan disalin.')}catch(e){toast('Tidak bisa menyalin di tampilan ini.')}};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.pof){poFilter=b.dataset.pof;renderPos()}
  if(b.dataset.cek)openCek(b.dataset.cek);
  if(b.dataset.msg){selPo=b.dataset.msg;showMsg();$('#msgBox').scrollIntoView({behavior:'smooth',block:'nearest'})}
  if(b.dataset.post){const id=b.dataset.post,to=+b.dataset.to,p=pos.find(x=>x.id===id);
    if(to===3)ask('Batalkan order ini?',`Order ke ${p?p.supName:'supplier'} akan dibatalkan dan tidak bisa diaktifkan lagi.${p&&p.status===1?' Supplier tidak otomatis diberi tahu.':''}`,'Ya, batalkan order','Tidak jadi').then(y=>{if(y)setPo(id,3)});else setPo(id,to)}
  if(b.dataset.poedit)okDrop('Ubah order lain?','Ya, lanjut').then(y=>{if(!y)return;location.hash='pesanan';route();const p=pos.find(x=>x.id===b.dataset.poedit);if(!p)return;$('#poId').value=p.id;pickSup(p.sup);lines=(p.items||[]).map(i=>({...i}));renderLines();$('#poDate').value=p.deliver||'';$('#poNote').value=p.note||'';$('#poTitle').textContent='Ubah order';$('#poForm').scrollIntoView({behavior:'smooth'})})
});

/* ---------- settings ---------- */
let shEdit=[];
function resetShiftForm(){shDirty=false;shEdit=shifts.map(s=>({...s}));renderShiftForm()}
$('#cfgForm').addEventListener('input',()=>{cfgDirty=true});
function renderShiftForm(){$('#shRows').innerHTML=shEdit.map((s,i)=>`<div class="ln shr"><input aria-label="Nama shift" data-sh="${i}" data-f="name" value="${esc(s.name)}"><input aria-label="Mulai" type="time" data-sh="${i}" data-f="start" value="${esc(s.start)}"><input aria-label="Selesai" type="time" data-sh="${i}" data-f="end" value="${esc(s.end)}"><button type="button" class="ghost sm" data-shrm="${i}" aria-label="Hapus shift">×</button></div>`).join('')}
$('#shRows').addEventListener('input',e=>{const t=e.target;if(t.dataset.sh!=null)shDirty=true,shEdit[+t.dataset.sh][t.dataset.f]=t.value});
$('#shRows').addEventListener('click',e=>{const b=e.target.closest('[data-shrm]');if(b){shDirty=true;shEdit.splice(+b.dataset.shrm,1);renderShiftForm()}});
$('#shAdd').onclick=()=>{shDirty=true;shEdit.push({id:'sh'+Date.now().toString(36),name:'Shift baru',start:'09:00',end:'17:00'});renderShiftForm()};
$('#shForm').onsubmit=e=>{e.preventDefault();const list=shEdit.filter(s=>s.name.trim()).map(s=>({id:s.id,name:s.name.trim().slice(0,20),start:s.start,end:s.end,...(+s.hours>0?{hours:+s.hours}:{}),...(Array.isArray(s.parts)?{parts:s.parts}:{})}));if(!list.length){toast('Minimal satu shift.');return}
  const r=rest;saveConf('shifts',{list}).then(()=>{if(rest===r)resetShiftForm()}).catch(()=>{})};
$('#cfgForm').onsubmit=e=>{e.preventDefault();const d={name:$('#cName').value.trim()||restOf(rest).name,maxH:Math.max(1,Math.min(100,+$('#cMax').value||48))};
  const r=rest;saveConf('info',d).then(()=>{if(rest===r){cfgDirty=false;renderCfg()}}).catch(()=>{})};
function renderCfg(){const R=restOf(rest),isK=rest==='kayumanis',nm=String(cfg.name||R.name).trim(),sp=isK?nm.indexOf(' '):-1;$('#rname').textContent=sp>0?nm.slice(0,sp):nm;$('#rsub').textContent=[sp>0?nm.slice(sp+1):'',$('#rsub').dataset.role].filter(Boolean).join(' · ');$('#footName').textContent=R.short;document.title=nm+' · Manajer';$('#cfgHead').textContent='Restoran '+R.short;$('#shHead').textContent='Jenis shift '+R.short;if(!cfgDirty){$('#cName').value=cfg.name||'';$('#cMax').value=cfg.maxH||48}}


/* ---------- boot ---------- */
if(!isPhone())$$('.fold').forEach(d=>d.open=true);
$('#poDate').value=ymd(addDays(new Date(),1));
function markDD(){const v=$('#poDate').value;document.querySelectorAll('[data-dd]').forEach(b=>b.classList.toggle('on',v===ymd(addDays(new Date(),+b.dataset.dd))))}
document.addEventListener('click',e=>{const b=e.target.closest('[data-dd]');if(b){$('#poDate').value=ymd(addDays(new Date(),+b.dataset.dd))}setTimeout(markDD,0)});
$('#poDate').addEventListener('input',markDD);
markDD();

applyRole();renderCfg();renderSched();renderLines();resetShiftForm();

/* ---------- Supabase adapter (same API as the Claude version) ---------- */
const SB_URL='https://extiwwsohgzazujyohmb.supabase.co',SB_KEY='sb_publishable_ygAVmbMRkb7r5C_NGBFV-g_Pzfq0YOW';
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const deepMerge=(a,b)=>{const o={...(isObj(a)?a:{})};for(const k in b)o[k]=isObj(b[k])&&isObj(o[k])?deepMerge(o[k],b[k]):b[k];return o};
function makeDb(SB){
  const cache=new Map(),subs=new Set();let ready=false,sig='';
  const colOf=p=>p.split('/').slice(0,-1).join('/'),idOf=p=>p.split('/').pop();
  const meta=()=>({fromCache:!ready,hasPendingWrites:false});
  const snapDoc=p=>({id:idOf(p),exists:cache.has(p),data:()=>cache.get(p),metadata:meta()});
  const notify=()=>subs.forEach(f=>{try{f()}catch(e){console.error(e)}});
  const err=e=>({code:e&&(e.code==='42501'||/row-level|permission/i.test(e.message||''))?'invalid_argument':'unavailable',message:(e&&e.message)||''});
  // Ringan: saat buka hanya jadwal ~9 minggu terakhir; minggu lama diambil saat dibuka.
  // Tiap 20 detik hanya mengambil data yang berubah; muat penuh tiap 5 menit.
  const CUT=(()=>{const d=new Date();d.setDate(d.getDate()-63);return d.toISOString().slice(0,10)})();
  let lastTs='',fullAt=0;const fetched=new Map();
  const apply=rows=>{let ch=false;rows.forEach(r=>{if(JSON.stringify(cache.get(r.path))!==JSON.stringify(r.data)){cache.set(r.path,r.data);ch=true}if(r.updated_at&&r.updated_at>lastTs)lastTs=r.updated_at});return ch};
  async function load(full){
    if(!ready||full||!lastTs||Date.now()-fullAt>300000){
      let r=await SB.from('docs').select('path,data,updated_at').or('col.neq.sched,data->>week.gte.'+CUT);
      if(r.error)r=await SB.from('docs').select('path,data,updated_at');
      if(r.error)throw err(r.error);
      fullAt=Date.now();const s=JSON.stringify(r.data);if(ready&&s===sig)return;sig=s;
      const old=[...cache.entries()].filter(([k,v])=>colOf(k)==='sched'&&((v||{}).week||'')<CUT);
      cache.clear();old.forEach(([k,v])=>cache.set(k,v));lastTs='';apply(r.data);ready=true;notify();return}
    const r=await SB.from('docs').select('path,data,updated_at').gt('updated_at',lastTs);if(r.error)throw err(r.error);
    if(apply(r.data)){sig='';notify()}}
  function ensureWeek(w){if(!w||w>=CUT)return Promise.resolve();if(!fetched.has(w))fetched.set(w,SB.from('docs').select('path,data,updated_at').eq('col','sched').eq('data->>week',w).then(r=>{if(!r.error&&apply(r.data))notify()}).catch(()=>{}));return fetched.get(w)}
  load().catch(e=>{console.error(e);status('Data belum bisa dimuat. Periksa koneksi internet.')});
  try{SB.channel('docs-live').on('postgres_changes',{event:'*',schema:'public',table:'docs'},pl=>{
    if(pl.eventType==='DELETE'){if(pl.old&&pl.old.path)cache.delete(pl.old.path)}else if(pl.new&&pl.new.path)cache.set(pl.new.path,pl.new.data);sig='';notify()}).subscribe()}catch(e){}
  setInterval(()=>{if(document.visibilityState==='visible')load().catch(()=>{})},20000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')load().catch(()=>{})});
  function doc(p){return {id:idOf(p),path:p,
    get:async()=>{if(!ready)await load();return snapDoc(p)},
    set:async d=>{const {error}=await SB.from('docs').upsert({path:p,col:colOf(p),data:d,updated_at:new Date().toISOString()});if(error)throw err(error);cache.set(p,d);sig='';notify()},
    update:async d=>{if(!cache.has(p))throw {code:'invalid_argument',message:'missing'};return doc(p).set(deepMerge(cache.get(p),d))},
    delete:async()=>{const {error}=await SB.from('docs').delete().eq('path',p);if(error)throw err(error);cache.delete(p);sig='';notify()},
    onSnapshot:cb=>{const f=()=>{if(ready)cb(snapDoc(p))};subs.add(f);f();return()=>subs.delete(f)},
    collection:c=>col(p+'/'+c)}}
  function query(c,fl,ord,lim){
    const oldWeek=()=>{const w=c==='sched'&&fl.find(x=>x[0]==='week'&&x[1]==='==');return w?ensureWeek(w[2]):Promise.resolve()};
    const run=()=>{let a=[...cache.keys()].filter(k=>colOf(k)===c).map(k=>({k,d:cache.get(k)||{}}));
      fl.forEach(([f,op,v])=>{a=a.filter(x=>{const y=x.d[f];return op==='=='?y===v:op==='!='?y!==v:op==='>='?y>=v:op==='<='?y<=v:op==='>'?y>v:op==='<'?y<v:op==='in'?v.includes(y):true})});
      if(ord)a.sort((x,y)=>{const u=x.d[ord[0]],w=y.d[ord[0]];const r=u<w?-1:u>w?1:0;return ord[1]==='desc'?-r:r});else a.sort((x,y)=>x.k<y.k?-1:1);
      if(lim)a=a.slice(0,lim);const docs=a.map(x=>snapDoc(x.k));return {docs,size:docs.length,empty:!docs.length,metadata:meta(),docChanges:()=>[]}};
    return {where:(f,op,v)=>query(c,[...fl,[f,op,v]],ord,lim),orderBy:(f,d)=>query(c,fl,[f,d||'asc'],lim),limit:n=>query(c,fl,ord,n),
      get:async()=>{if(!ready)await load();await oldWeek();return run()},
      onSnapshot:cb=>{oldWeek();const f=()=>{if(ready)cb(run())};subs.add(f);f();return()=>subs.delete(f)}}}
  function col(c){return {...query(c,[],null,0),path:c,doc:id=>doc(c+'/'+(id||('d'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)))),add:async d=>{const r=col(c).doc();await r.set(d);return r}}}
  return {doc,collection:col};
}
/* ---------- login & akun ----------
   Login pakai username; di belakang layar jadi email username@kayumanis-web.vercel.app karena Supabase butuh email.
   Akun lama yang memakai email tetap bisa masuk dengan emailnya. Hak akses dijaga aturan database, bukan halaman ini. */
let SBC=null,acc=null,signed=false,shutSite=false,lgUp=false;
/* Verifikasi Cloudflare Turnstile. TS_KEY = site key (boleh publik); kosong = tanpa verifikasi.
   Secret key hanya disimpan di Supabase, yang memeriksa token setiap kali ada yang masuk atau daftar. */
const TS_KEY='';
let tsLib=null,lgTs=null;
const tsLoad=()=>tsLib||(tsLib=new Promise((ok,no)=>{if(window.turnstile)return ok();const c=document.createElement('script');c.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';c.onload=ok;c.onerror=()=>{tsLib=null;c.remove();no(Error('turnstile'))};document.head.append(c)}));
/* token(): menunggu sampai lolos, lalu token itu dipakai sekali saja. */
function tsMount(el){let tok='',wait=[],id=null;const give=(k,v)=>{const w=wait;wait=[];w.forEach(x=>x[k](v))};
  const draw=()=>tsLoad().then(()=>{if(id===null)id=window.turnstile.render(el,{sitekey:TS_KEY,theme:'dark',size:'flexible',language:'id',callback:t=>{tok=t;give('ok',t)},'expired-callback':()=>{tok=''},'error-callback':()=>{tok='';give('no',Error('turnstile'));return true}})}).catch(e=>give('no',e));
  draw();
  return {token:()=>tok?Promise.resolve(tok):new Promise((ok,no)=>{wait.push({ok,no});if(id===null)draw();setTimeout(()=>no(Error('turnstile')),60000)}),
    reset:()=>{tok='';if(id!==null)window.turnstile.reset(id)},off:()=>{if(id!==null)window.turnstile.remove(id)}}}
const TSFAIL='Verifikasi Cloudflare belum lolos. Muat ulang halaman, lalu coba lagi.';
const mailOf=u=>u.includes('@')?u:u+'@kayumanis-web.vercel.app';
function lgMode(up){lgUp=up;$$('#lgSw button').forEach(b=>b.classList.toggle('on',(b.dataset.lg==='up')===up));$('#lgGo').textContent=up?'Daftar':'Masuk';$('#lgT').textContent=up?'Buat akun baru':'Masuk ke akun';$('#lgErr').textContent='';
  $('#lgHint').textContent=up?'Username pakai huruf dan angka, tanpa spasi. Password minimal 8 karakter.':'Belum punya akun? Pilih Daftar.';$('#lgPass').autocomplete=up?'new-password':'current-password'}
function openLogin(){const wait=signed&&!role;$('#lgForm').hidden=wait;$('#lgWait').hidden=!wait;$('#lgCancel').hidden=$('#lgSee').hidden=shutSite;
  if(wait){const off=acc&&acc.status==='off';$('#lgT').textContent=off?'Akun dimatikan':'Menunggu acc';$('#lgWaitT').textContent=off?'Akun ini sudah dimatikan. Hubungi Farhan kalau masih perlu akses.':`Akun ${acc?acc.username:''} sudah terdaftar. Kabari Farhan supaya di-acc. Halaman ini terbuka sendiri setelah itu.`}
  else{lgMode(lgUp);if(TS_KEY&&!lgTs)lgTs=tsMount($('#lgTs'))}
  $('#login').hidden=false;if(!wait&&!shutSite)$('#lgUser').focus()}
$('#authBtn').onclick=()=>{if(!SBC)return;if(signed&&role)signOut();else openLogin()};
/* scope local: satu akun staf dipakai banyak HP, jadi keluar di satu HP tidak mengeluarkan yang lain. */
const signOut=async()=>{await SBC.auth.signOut({scope:'local'});location.reload()};
$('#lgOut').onclick=signOut;
$('#lgCancel').onclick=$('#lgSee').onclick=()=>{$('#login').hidden=true};
$('#lgSw').onclick=e=>{const b=e.target.closest('[data-lg]');if(b)lgMode(b.dataset.lg==='up')};
$('#lgShow').onchange=e=>{$('#lgPass').type=e.target.checked?'text':'password'};
$('#lgForm').onsubmit=async e=>{e.preventDefault();const er=t=>{$('#lgErr').textContent=t},u=$('#lgUser').value.trim().toLowerCase(),password=$('#lgPass').value,b=$('#lgGo');er('');
  if(lgUp&&!/^[a-z0-9]{3,20}$/.test(u)){er('Username 3 sampai 20 huruf atau angka, tanpa spasi.');return}
  if(lgUp&&password.length<8){er('Password minimal 8 karakter.');return}
  b.disabled=true;
  let captchaToken;if(lgTs){b.textContent='Memeriksa…';try{captchaToken=await lgTs.token()}catch(x){er(TSFAIL)}b.textContent=lgUp?'Daftar':'Masuk';if(!captchaToken){lgTs.reset();b.disabled=false;return}}
  try{const {data,error}=await SBC.auth[lgUp?'signUp':'signInWithPassword']({email:mailOf(u),password,options:{captchaToken}});
    if(!error&&data.session){location.reload();return}
    const c=error&&error.code;
    er(c==='captcha_failed'?TSFAIL:lgUp?(c==='user_already_exists'||c==='email_exists'?'Username ini sudah dipakai. Coba yang lain.':c==='weak_password'?'Password terlalu mudah ditebak.':'Pendaftaran belum bisa. Hubungi Farhan.')
      :c==='invalid_credentials'?'Username atau password salah.':'Belum bisa masuk. Periksa koneksi internet, lalu coba lagi.')}
  catch(x){er('Belum bisa. Periksa koneksi internet, lalu coba lagi.')}
  if(lgTs)lgTs.reset();b.disabled=false};
/* Kalau Farhan acc, mengubah, atau mematikan akun ini, halaman menyesuaikan sendiri. */
const accKey=a=>JSON.stringify(a&&[a.role,a.rests,a.status]);
async function checkAcc(){if(document.visibilityState!=='visible')return;
  const [m,c]=await Promise.all([signed?SBC.rpc('me'):{data:null},SBC.rpc('site_closed')]);
  if(m.error||c.error)return;if(accKey(m.data)!==accKey(acc)||(!role&&c.data!==shutSite))location.reload()}

/* Kelola akun: hanya Farhan */
const ROLES={full:'Full akses',manager:'Manajer',staff:'Staf'};
let akuns=[],akEdit={},akHtml='';
const akRpc=async(fn,a,ok)=>{const {error}=await SBC.rpc(fn,a);if(error){console.error(error);toast('Gagal menyimpan, coba lagi.');return false}if(ok)toast(ok);await loadAkun();return true};
async function loadAkun(){const {data,error}=await SBC.rpc('akun_list');if(error||!Array.isArray(data))return;akuns=data;renderAkun()}
const akChip=(k,v,t,on)=>`<button type="button" data-ak="${k}" data-v="${v}" aria-pressed="${on}" class="${on?'on':''}">${esc(t)}</button>`;
const ROLEX={full:'Bisa mengubah jadwal, order, dan pengaturan di semua restoran.',manager:'Bisa mengubah jadwal dan order restorannya. Jadwal restoran lain cuma bisa dilihat.',staff:'Bisa order dan cek barang restorannya. Jadwal cuma bisa dilihat.'};
const akPick=ed=>`<label>Jabatan</label><div class="chips" role="group" aria-label="Jabatan">${Object.entries(ROLES).map(([k,t])=>akChip('role',k,t,ed.role===k)).join('')}</div>
    ${ed.role&&ed.role!=='full'?`<label>Restoran</label><div class="chips" role="group" aria-label="Restoran">${RESTS.map(r=>akChip('rest',r.id,r.short,ed.rests.includes(r.id))).join('')}</div>`:''}${ed.role?`<p class="muted" style="margin:10px 0 0">${ROLEX[ed.role]}</p>`:''}`;
const akPass=()=>{const A='abcdefghjkmnpqrstuvwxyz23456789';return [...crypto.getRandomValues(new Uint32Array(10))].map(x=>A[x%A.length]).join('')};
const akRow=a=>{const w=a.status==='pending',ed=w?(akEdit[a.id]||(akEdit[a.id]={role:'',rests:[]})):akEdit[a.id],id=esc(a.id);
  const desc=a.role==='owner'?'Pemilik akun utama':[ROLES[a.role],a.role==='full'?'semua restoran':a.rests.length===RESTS.length?'semua restoran':a.rests.map(r=>restOf(r).short).join(', ')].filter(Boolean).join(', ');
  return `<div class="akr" data-id="${id}"><div class="akh"><div><b>${esc(a.username)}</b><span class="muted${w?' wait':''}">${w?'Menunggu acc':esc(desc)+(a.status==='off'?' (dimatikan)':'')}</span></div>${w||a.role==='owner'?'':`<button type="button" class="ghost sm" data-ak="edit">${ed?'Tutup':'Ubah'}</button>`}</div>${ed&&ed.pass?`
    <div class="akp"><dl><dt>Username</dt><dd>${esc(a.username)}</dd><dt>Password</dt><dd>${esc(ed.pass)}</dd></dl><p class="muted" style="margin:0 0 12px">Salin sekarang, password ini tidak bisa dilihat lagi nanti.</p><button type="button" class="red" data-ak="copy">Salin untuk dikirim</button></div>`:ed?`
    ${akPick(ed)}
    <div class="row">${w?'<button type="button" class="red" data-ak="save">Acc</button><button type="button" class="ghost" data-ak="del">Tolak</button>'
      :`<button type="button" class="red" data-ak="save">${a.status==='off'?'Simpan dan nyalakan':'Simpan'}</button><button type="button" class="ghost" data-ak="pass">Reset password</button>${a.status==='off'?'<button type="button" class="ghost" data-ak="del">Hapus akun</button>':'<button type="button" class="ghost" data-ak="off">Matikan akun</button>'}`}</div>`:''}</div>`};
function renderAkun(){const b=$('#akBox'),n=akuns.filter(a=>a.status==='pending').length,ord={pending:0,active:1,off:2};b.hidden=role!=='owner';$('#akCnt').hidden=!n;$('#akCnt').textContent=n;
  const nw=akEdit.baru,add=nw?`<form class="akr" id="akNew" data-id="baru"><b>Akun baru</b><div class="spgrid"><div><label for="akU">Username</label><input id="akU" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" required value="${esc(nw.u)}"></div><div><label for="akP">Password</label><input id="akP" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="72" required value="${esc(nw.p)}"></div></div>
    ${akPick(nw)}<div class="ts" id="akTs"></div><div class="row"><button class="red" type="submit">Buat akun</button><button type="button" class="ghost" data-ak="nobaru">Batal</button></div></form>`:'';
  const h=`<div class="akh"><h3>Akun</h3>${nw?'':'<button type="button" class="ghost sm" data-ak="baru">+ Tambah akun</button>'}</div>${add}<div class="akr akh"><div><b>${shutSite?'Website tertutup':'Website masih terbuka'}</b><span class="muted">${shutSite?'Harus login untuk melihat jadwal.':'Jadwal bisa dilihat tanpa login. Tutup setelah semua akun siap.'}</span></div><button type="button" class="ghost sm" data-ak="site">${shutSite?'Buka lagi':'Tutup website'}</button></div>${[...akuns].sort((x,y)=>ord[x.status]-ord[y.status]||(y.role==='owner')-(x.role==='owner')).map(akRow).join('')}`;
  if(h!==akHtml){akHtml=h;b.innerHTML=h}}
$('#akBox').onclick=async e=>{const b=e.target.closest('[data-ak]');if(!b)return;const k=b.dataset.ak,v=b.dataset.v;
  if(k==='site'){if(!shutSite&&!await ask('Tutup website?','Yang belum punya akun aktif tidak bisa lihat jadwal lagi. Bisa dibuka lagi kapan saja.','Ya, tutup','Tidak jadi'))return;
    if(await akRpc('set_closed',{v:!shutSite},shutSite?'Website dibuka.':'Website ditutup.')){shutSite=!shutSite;renderAkun()}return}
  if(k==='baru'){akEdit.baru={role:'',rests:[],u:'',p:akPass()};renderAkun();$('#akU').focus();return}
  if(k==='nobaru'){delete akEdit.baru;renderAkun();return}
  const id=b.closest('[data-id]').dataset.id,a=id==='baru'?{}:akuns.find(x=>x.id===id);if(!a)return;const ed=akEdit[id];
  if(k==='edit'){if(ed)delete akEdit[id];else akEdit[id]={role:a.role,rests:[...a.rests]};renderAkun();return}
  if(k==='copy'){try{await navigator.clipboard.writeText(`${location.origin}\nUsername: ${a.username}\nPassword: ${ed.pass}`);toast('Disalin. Tinggal tempel di WhatsApp.')}catch(x){toast('Tidak bisa menyalin. Catat passwordnya.')}return}
  if(k==='role'){ed.role=v;renderAkun();return}
  if(k==='rest'){ed.rests=ed.rests.includes(v)?ed.rests.filter(r=>r!==v):[...ed.rests,v];renderAkun();return}
  if(k==='save'){if(!ed.role){toast('Pilih jabatannya dulu.');return}if(ed.role!=='full'&&!ed.rests.length){toast('Pilih restorannya dulu.');return}
    b.disabled=true;const was=a.status;delete akEdit[id];if(!await akRpc('akun_set',{target:id,new_role:ed.role,new_rests:ed.rests,new_status:'active'},was==='pending'?a.username+' sudah di-acc.':'Akun disimpan.')){akEdit[id]=ed;b.disabled=false}}
  if(k==='off'&&await ask('Matikan akun '+a.username+'?','Akun ini langsung tidak bisa dipakai di semua HP. Bisa dinyalakan lagi.','Ya, matikan','Tidak jadi')){delete akEdit[id];await akRpc('akun_set',{target:id,new_role:a.role,new_rests:a.rests,new_status:'off'},'Akun dimatikan.')}
  if(k==='del'&&await ask((a.status==='pending'?'Tolak ':'Hapus ')+a.username+'?','Akun ini dihapus. Orangnya bisa daftar lagi.','Ya, hapus','Tidak jadi'))await akRpc('akun_hapus',{target:id},'Akun dihapus.');
  if(k==='pass'&&await ask('Reset password '+a.username+'?','Password lama tidak berlaku lagi, dan semua HP yang memakai akun ini harus masuk ulang.','Ya, reset','Tidak jadi')){
    const p=akPass();
    if(await akRpc('akun_reset',{target:id,new_pass:p},'Password diganti.')){(akEdit[id]=akEdit[id]||{role:a.role,rests:[...a.rests]}).pass=p;renderAkun()}}};

$('#akBox').addEventListener('input',e=>{const n=akEdit.baru;if(!n)return;if(e.target.id==='akU')n.u=e.target.value;if(e.target.id==='akP')n.p=e.target.value});
$('#akBox').addEventListener('submit',async e=>{e.preventDefault();const n=akEdit.baru,u=n.u.trim().toLowerCase(),b=e.target.querySelector('.red');
  if(!/^[a-z0-9]{3,20}$/.test(u)){toast('Username 3 sampai 20 huruf atau angka, tanpa spasi.');return}
  if(n.p.length<8){toast('Password minimal 8 karakter.');return}
  if(!n.role){toast('Pilih jabatannya dulu.');return}if(n.role!=='full'&&!n.rests.length){toast('Pilih restorannya dulu.');return}
  b.disabled=true;
  let captchaToken;if(TS_KEY){const t=tsMount($('#akTs'));try{captchaToken=await t.token()}catch(x){}t.off();if(!captchaToken){toast(TSFAIL);b.disabled=false;return}}
  /* Klien terpisah tanpa simpan sesi, supaya Farhan tidak ikut keluar dari akunnya. */
  try{const c=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:false,autoRefreshToken:false,storageKey:'km-baru'}}),{data,error}=await c.auth.signUp({email:mailOf(u),password:n.p,options:{captchaToken}});
    if(error||!data.session){toast(error&&/exists/.test(error.code||'')?'Username ini sudah dipakai.':'Akun belum bisa dibuat. Coba lagi.');b.disabled=false;return}
    delete akEdit.baru;if(!await akRpc('akun_set',{target:data.user.id,new_role:n.role,new_rests:n.rests,new_status:'active'},'Akun '+u+' siap dipakai.'))akEdit[data.user.id]={role:n.role,rests:n.rests};else akEdit[data.user.id]={role:n.role,rests:n.rests,pass:n.p};await loadAkun();const el=$(`#akBox [data-id="${data.user.id}"]`);if(el)el.scrollIntoView({block:'center'})}
  catch(x){toast('Periksa koneksi internet, lalu coba lagi.');b.disabled=false}});

(async()=>{
  SBC=window.supabase&&SB_URL.startsWith('https')?window.supabase.createClient(SB_URL,SB_KEY):null;
  if(!SBC){status('Website belum terhubung ke database.');return}
  const {data:{session}}=await SBC.auth.getSession();signed=!!session;
  /* Yang sudah login: data diambil bersamaan dengan cek akun supaya cepat. Database tetap hanya memberi yang boleh dilihat. */
  const early=signed?makeDb(SBC):null;
  const [m,c]=await Promise.all([signed?SBC.rpc('me'):{data:null},SBC.rpc('site_closed')]);
  if(m.error||c.error){console.error(m.error||c.error);status('Data belum bisa dijangkau. Periksa koneksi internet, lalu muat ulang.');return}
  acc=m.data;shutSite=c.data===true;
  if(acc&&acc.status==='active'){role=acc.role;canMgr=true;if(role==='manager'||role==='staff')myRests=RESTS.map(r=>r.id).filter(r=>(acc.rests||[]).includes(r))}
  $('#authBtn').textContent=role?'Keluar':'Masuk';
  setInterval(()=>checkAcc().catch(()=>{}),role?60000:10000);
  if(!role&&shutSite){$('#authBtn').hidden=true;document.body.classList.add('shut');cfg.name=restOf('kayumanis').name;rest='kayumanis';renderCfg();openLogin();return}
  if(signed&&!role)openLogin();
  if(myRests&&!myRests.includes(rest))rest=myRests[0];
  syncSched();applyRest();drawStRests([rest]);
  if(role==='owner'){loadAkun();setInterval(()=>{if(document.visibilityState==='visible')loadAkun()},30000)}
  $('#rsub').dataset.role=role==='manager'?'Manajer '+visRests().map(r=>r.short).join(', '):role==='staff'?'Staf':role?'Full akses':'';renderCfg();
  applyRole();renderSched();
  db=early||makeDb(SBC);
  const need=new Set(['staff','cfg']);if(canMgr){need.add('sup');need.add('po')}
  const timer=setTimeout(()=>{if(need.size)status('Data belum bisa dijangkau. Periksa koneksi internet.')},10000);
  const got=k=>{need.delete(k);if(!need.size){clearTimeout(timer);status('')}};
  const fail=t=>()=>{clearTimeout(timer);status(t)};
  if(isPay())db.collection('rates').onSnapshot(s=>{rates={};s.docs.forEach(d=>{rates[d.id]=+(d.data().rate)||0});renderPay()},()=>{});
  db.collection('staff').onSnapshot(s=>{allStaff=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.ord||0)-(b.ord||0));applyRest();if(!s.metadata.fromCache)got('staff');renderSched()},fail('Data staf tidak bisa dimuat.'));
  db.collection('config').onSnapshot(s=>{confs=Object.fromEntries(s.docs.map(d=>[d.id,d.data()]));applyConf();if(!s.metadata.fromCache){confReady=true;got('cfg')}if(!shDirty)resetShiftForm();renderCfg();renderSched()},()=>got('cfg'));
  db.doc('config/pesan').onSnapshot(s=>{if(s.metadata.fromCache)return;pesan={title:'',text:'',at:1,...(s.exists?s.data():{})};if(psMode!=='edit')renderPesan()},()=>{});
  subSched();
  /* Data rusak dari satu akun tidak boleh membuat halaman orang lain error. */
  const safeItems=d=>{const x={id:d.id,...d.data()};x.items=Array.isArray(x.items)?x.items.filter(isObj):[];return x};
  if(canMgr){
    db.collection('suppliers').onSnapshot(s=>{suppliers=s.docs.map(safeItems).sort((a,b)=>String(a.name).localeCompare(String(b.name)));if(!s.metadata.fromCache)got('sup');renderSuppliers();renderPos()},fail('Data supplier tidak bisa dimuat.'));
    db.collection('po').orderBy('created','desc').limit(500).onSnapshot(s=>{pos=s.docs.map(safeItems);if(!s.metadata.fromCache)got('po');renderPos()},fail('Data pesanan tidak bisa dimuat.'));
  }
})();
}
