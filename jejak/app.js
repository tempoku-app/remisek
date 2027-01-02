'use strict';
const $=id=>document.getElementById(id);
const W=720,H=1280,FPS=30,CY=600;               // CY: titik tengah peta di video
const WARNA=['#ff8a1f','#b45cff','#ff3fd0','#3f6bff','#2fe39a','#ffe14a','#27d3ff','#ff5a5a','#a6f03c'];
const BULAN=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const km=n=>n>=100?Math.round(n).toLocaleString('id-ID'):n.toLocaleString('id-ID',{maximumFractionDigits:1});
const tunggu=ms=>new Promise(r=>setTimeout(r,ms));

/* ---------- Geometri ---------- */
const mx=lon=>(lon+180)/360;
const my=lat=>{const s=Math.sin(Math.max(-85,Math.min(85,lat))*Math.PI/180);return .5-Math.log((1+s)/(1-s))/(4*Math.PI)};
function jarak(a,b){const R=6371,r=Math.PI/180,dl=(b.lat-a.lat)*r,dn=(b.lon-a.lon)*r;
  const h=Math.sin(dl/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.min(1,Math.sqrt(h)))}

/* ---------- Baca berkas Timeline (Android, iPhone, Takeout) ---------- */
function titik(v){
  if(!v)return null;
  if(typeof v==='object'){
    if(v.latitudeE7!=null)return[v.latitudeE7/1e7,v.longitudeE7/1e7];
    return titik(v.latLng||v.point||v.placeLocation)}
  const m=String(v).match(/-?\d+(?:\.\d+)?/g);if(!m||m.length<2)return null;
  const a=+m[0],b=+m[1];return Math.abs(a)<=90&&Math.abs(b)<=180?[a,b]:null}
// Dibaca sepotong-sepotong: hanya catatan perjalanan yang diurai satu per satu, bagian lain (rawSignals dll.) dilewati,
// jadi file ratusan MB tidak memenuhi memori HP.
function pengumpul(){
  const P=[],L=[],M=[];let D=P;const tambah=(v,t)=>{const p=titik(v);t=typeof t==='number'?t:Date.parse(t);if(p&&t&&(p[0]||p[1]))D.push({lat:p[0],lon:p[1],t})};
  const moda=(a,b,t0,t1,j)=>{a=titik(a);b=titik(b);t0=Date.parse(t0);t1=Date.parse(t1);
    if(a&&b&&t1>t0&&j)M.push({t0,t1,km:jarak({lat:a[0],lon:a[1]},{lat:b[0],lon:b[1]}),j:String(j).toUpperCase().replace(/[^A-Z]+/g,'_')})};
  const seg=s=>{
    const t0=Date.parse(s.startTime);
    if(s.timelinePath)for(const q of s.timelinePath)
      tambah(q.point,q.time||t0+(+q.durationMinutesOffsetFromStartTime||0)*6e4);
    if(s.activity){tambah(s.activity.start,s.startTime);tambah(s.activity.end,s.endTime);
      moda(s.activity.start,s.activity.end,s.startTime,s.endTime,(s.activity.topCandidate||{}).type)}
    if(s.visit){const l=s.visit.topCandidate&&s.visit.topCandidate.placeLocation;tambah(l,s.startTime);tambah(l,s.endTime)}};
  const obj=o=>{const a=o.activitySegment,v=o.placeVisit;
    if(a&&a.duration){tambah(a.startLocation,a.duration.startTimestamp);
      const w=(a.simplifiedRawPath&&a.simplifiedRawPath.points)||[];for(const q of w)tambah({latitudeE7:q.latE7,longitudeE7:q.lngE7},q.timestamp);
      tambah(a.endLocation,a.duration.endTimestamp);
      moda(a.startLocation,a.endLocation,a.duration.startTimestamp,a.duration.endTimestamp,a.activityType)}
    if(v&&v.duration){tambah(v.location,v.duration.startTimestamp);tambah(v.location,v.duration.endTimestamp)}};
  // Records.json bisa berisi jutaan titik: titik yang diam di tempat (di bawah 30 m) tidak disimpan
  const loc=l=>{D=L;const n=L.length;tambah(l,l.timestamp||+l.timestampMs);D=P;if(L.length>n&&n&&jarak(L[n-1],L[n])<.03)L.pop()};
  const raw=o=>{const p=o.position;if(p)tambah(p.LatLng||p.latLng,p.timestamp)};
  return{jenis:{'':seg,semanticSegments:seg,timelineObjects:obj,locations:loc},mentah:{rawSignals:raw},hasil:()=>{const H=(P.length?P:L).sort((a,b)=>a.t-b.t);H.moda=M.sort((a,b)=>a.t0-b.t0);return H}}}
// Kalau catatan perjalanannya kosong, dipakai titik GPS mentah (rawSignals) yang ada di file yang sama.
async function bacaTimeline(b,lapor){const P=await bacaJson(b,lapor,false);if(P.length>1||!P.adaMentah)return P;
  const M=await bacaJson(b,lapor,true).catch(()=>[]);return M.length>P.length?M:P}
async function bacaJson(b,lapor,mentah){
  const K=pengumpul(),JN=mentah?K.mentah:K.jenis;let dikenal=false,utuh=false,adaMentah=false;const dek=new TextDecoder(),UK=4<<20;
  let dlm=0,str=false,esc=false,akar=0,kunci='',ks=-1,ksisa=null,fn=null,dArr=0,mulai=-1,sisa=[];
  for(let o=0;o<b.size;o+=UK){
    const u=new Uint8Array(await b.slice(o,o+UK).arrayBuffer()),n=u.length;
    if(mulai>=0)mulai=0;if(ks>=0)ks=0;
    for(let i=0;i<n;i++){const c=u[i];
      if(str){if(esc)esc=false;else if(c===92)esc=true;else if(c===34){str=false;
          if(ks>=0){kunci=(ksisa||'')+dek.decode(u.subarray(ks,i));ks=-1;ksisa=null}}
        continue}
      if(c===34){str=true;if(dlm===1&&akar===123)ks=i+1}
      else if(c===123||c===91){
        if(!dlm){if(akar)throw Error('asing');akar=c;if(c===91){fn=JN['']||null;dArr=1;dikenal=true}}
        else if(c===91&&dlm===1&&akar===123){fn=kunci&&Object.prototype.hasOwnProperty.call(JN,kunci)?JN[kunci]:null;dArr=2;if(fn)dikenal=true;if(kunci==='rawSignals')adaMentah=true}
        else if(c===123&&fn&&dlm===dArr){mulai=i;sisa=[]}
        dlm++}
      else if(c===125||c===93){dlm--;if(dlm<0)throw Error('putus');
        if(c===125&&mulai>=0&&dlm===dArr){let t=u.subarray(mulai,i+1);
          if(sisa.length){sisa.push(t);t=new Uint8Array(await new Blob(sisa).arrayBuffer());sisa=[]}
          mulai=-1;fn(JSON.parse(dek.decode(t)))}
        else if(c===93&&dlm===dArr-1){if(fn)utuh=true;fn=null}}
      else if(!dlm&&!akar&&c>32&&c!==239&&c!==187&&c!==191)throw Error('bukan')}
    if(mulai>=0)sisa.push(u.slice(mulai));if(ks>=0)ksisa=(ksisa||'')+dek.decode(u.subarray(ks));
    lapor(Math.min(1,(o+n)/b.size))}
  if(!akar)throw Error('bukan');
  const P=K.hasil();P.adaMentah=adaMentah;
  // ekspor terputus masih dipakai kalau bagian perjalanannya sudah lengkap
  if((dlm||str)&&!(utuh&&P.length>1))throw Error('putus');
  if(!dikenal&&!adaMentah)throw Error('asing');
  return P}

function susunTrip(semua,tahun){
  const S=semua.filter(p=>new Date(p.t).getFullYear()===tahun);
  // buang loncatan GPS: titik yang pergi lalu langsung balik dengan kecepatan mustahil
  const B=[];
  for(let i=0;i<S.length;i++){const p=S[i],a=B[B.length-1],c=S[i+1];
    if(a&&c){const d1=jarak(a,p),d2=jarak(p,c),d3=jarak(a,c),j=(p.t-a.t)/36e5||.003;
      if(d1>3&&d1/j>1100)continue;
      if(d1>3&&d2>3&&d3<Math.min(d1,d2)*.3&&(c.t-a.t)<12e5)continue}
    if(a&&jarak(a,p)<.15)continue;
    B.push(p)}
  const trips=[];let cur=null,akhir=null;
  for(const p of B){const dt=new Date(p.t),h=dt.getMonth()*40+dt.getDate();
    if(!cur||cur.h!==h){cur={h,t:p.t,pts:akhir?[{...akhir}]:[]};trips.push(cur)}
    cur.pts.push(p);akhir=p}
  const sel=new Set();
  return trips.filter(t=>{
    let s=0;t.pts.forEach((p,i)=>{if(i)s+=jarak(t.pts[i-1],p);p.d=s;p.x=mx(p.lon);p.y=my(p.lat)});t.km=s;
    if(s<1)return false;
    let baru=0,n=0;for(const p of t.pts){const k=Math.round(p.lat*40)+','+Math.round(p.lon*40);n++;if(!sel.has(k)){sel.add(k);baru++}}
    t.bobot=Math.sqrt(s)*(.2+.8*baru/n);return true})}

/* ---------- Nama tempat ---------- */
let TEMPAT=null,GRID=null;
async function muatTempat(){if(TEMPAT)return;
  const r=await fetch('tempat.json');if(!r.ok)throw Error('tempat');
  TEMPAT=(await r.json()).map((a,i)=>({nama:a[0],lat:a[1],lon:a[2],r:a[3],x:mx(a[2]),y:my(a[1]),i}));
  GRID=new Map();for(const p of TEMPAT){const k=Math.floor(p.lat*4)+','+Math.floor(p.lon*4);GRID.has(k)?GRID.get(k).push(p):GRID.set(k,[p])}}
function dekat(lat,lon,max){let b=null,bd=max;const a=Math.floor(lat*4),c=Math.floor(lon*4),n=max>25?2:1;
  for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(const p of GRID.get((a+i)+','+(c+j))||[]){const d=jarak(p,{lat,lon});if(d<bd){bd=d;b=p}}
  return b}

/* ---------- Kendaraan ---------- */
// Ikon: Material Icons oleh Google (Apache 2.0), kotak 24x24
const MODA={
  pesawat:['Pesawat','M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z'],
  kereta:['Kereta','M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z'],
  kapal:['Kapal','M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.53 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z'],
  bus:['Bus','M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z'],
  mobil:['Mobil','M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z'],
  motor:['Motor','M19.44 9.03L15.41 5H11v2h3.59l2 2H5c-2.8 0-5 2.2-5 5s2.2 5 5 5c2.46 0 4.45-1.69 4.9-4h1.65l2.77-2.77c-.21.54-.32 1.14-.32 1.77 0 2.8 2.2 5 5 5s5-2.2 5-5c0-2.65-1.97-4.77-4.56-4.97zM7.82 15C7.4 16.15 6.28 17 5 17c-1.63 0-3-1.37-3-3s1.37-3 3-3c1.28 0 2.4.85 2.82 2H5v2h2.82zM19 17c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z'],
  sepeda:['Sepeda','M15.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM5 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5zm5.8-10l2.4-2.4.8.8c1.3 1.3 3 2.1 5.1 2.1V9c-1.5 0-2.7-.6-3.6-1.5l-1.9-1.9c-.5-.4-1-.6-1.6-.6s-1.1.2-1.4.6L7.8 8.4c-.4.4-.6.9-.6 1.4 0 .6.2 1.1.6 1.4L11 14v5h2v-6.2l-2.2-2.3zM19 12c-2.8 0-5 2.2-5 5s2.2 5 5 5 5-2.2 5-5-2.2-5-5-5zm0 8.5c-1.9 0-3.5-1.6-3.5-3.5s1.6-3.5 3.5-3.5 3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5z'],
  jalan:['Jalan kaki','M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7'],
  lain:['Tidak terbaca','']};
const KHUSUS={pesawat:1,kereta:1,kapal:1};
const IKON={};for(const k in MODA)if(MODA[k][1])IKON[k]=new Path2D(MODA[k][1]);
function jenisModa(j){return/FLY/.test(j)?'pesawat':/TRAIN|SUBWAY|TRAM|RAIL/.test(j)?'kereta':/FERRY|BOAT|SAIL/.test(j)?'kapal':/BUS/.test(j)?'bus':/MOTORCYCL/.test(j)?'motor':
  /VEHICLE|TAXI|CAR|DRIV/.test(j)?'mobil':/CYCL/.test(j)?'sepeda':/WALK|FOOT|RUN|HIK/.test(j)?'jalan':'lain'}
// Membagi tiap hari jadi ruas per kendaraan, dari catatan aktivitas di file. Ruas di bawah 2 km digabung ke tetangganya.
function bagiRuas(trips,moda){
  let m0=0;
  trips.forEach(t=>{
    const R=[];
    for(let i=1;i<t.pts.length;i++){const a=t.pts[i-1],b=t.pts[i],d=b.d-a.d;let m='lain',n=0;
      while(m0<moda.length&&moda[m0].t1<=a.t)m0++;
      for(let k=m0;k<moda.length&&moda[k].t0<b.t;k++){const q=moda[k],ov=(Math.min(q.t1,b.t)-Math.max(q.t0,a.t))/(q.t1-q.t0);
        if(ov<=0)continue;const v=(q.km+.01)*ov;if(v>n){n=v;m=jenisModa(q.j);if(m==='pesawat'&&q.km<50)m='lain';
          else if(!KHUSUS[m]&&q.km>100&&q.km/((q.t1-q.t0)/36e5)>300)m='pesawat'}}
      if(m==='lain'&&d>100&&d/((b.t-a.t)/36e5||1)>180)m='pesawat';
      const r=R[R.length-1];if(r&&r.moda===m)r.i1=i;else R.push({moda:m,i0:i-1,i1:i})}
    const pj=r=>t.pts[r.i1].d-t.pts[r.i0].d;
    const rapat=()=>{for(let k=R.length-1;k>0;k--)if(R[k].moda===R[k-1].moda){R[k-1].i1=R[k].i1;R.splice(k,1)}};
    for(;;){let b=-1;R.forEach((r,k)=>{if(R.length>1&&(pj(r)<2||r.moda==='lain'&&[R[k-1],R[k+1]].some(q=>q&&q.moda!=='pesawat'))&&(b<0||pj(r)<pj(R[b])))b=k});
      if(b<0)break;const l=R[b-1],r=R[b+1],ke=!l?r:!r?l:l.moda==='pesawat'&&r.moda!=='pesawat'?r:r.moda==='pesawat'&&l.moda!=='pesawat'?l:pj(l)>=pj(r)?l:r;
      if(ke===l)l.i1=R[b].i1;else r.i0=R[b].i0;R.splice(b,1);rapat()}
    t.ruas=R.map((r,k)=>({...r,kunci:t.t+':'+k,t:t.pts[r.i0].t>t.t-432e5?Math.max(t.t,t.pts[r.i0].t):t.t,km:pj(r)}))})}
function namaiRuas(trips){for(const t of trips)for(const r of t.ruas){
  const a=t.pts[r.i0],b=t.pts[r.i1];let j=a,dj=0;for(let i=r.i0;i<=r.i1;i++){const d=jarak(a,t.pts[i]);if(d>dj){dj=d;j=t.pts[i]}}
  const u=r.moda==='pesawat';r.dari=namaTujuan(a,u);r.ke=namaTujuan(b,u);r.pp=false;
  if(r.dari===r.ke){const n=namaTujuan(j);if(n!==r.dari){r.ke=n;r.pp=true}}}}
// Pesawat digambar melengkung; jarak tempuhnya tetap sama dengan aslinya.
function kendarai(trips,moda,ganti){
  bagiRuas(trips,moda);namaiRuas(trips);
  for(const t of trips){const P=[{...t.pts[0]}];let khusus=false;
    for(const r of t.ruas){const baru=ganti&&ganti.get(r.kunci);if(baru)r.moda=baru;if(KHUSUS[r.moda])khusus=true;
      const a=t.pts[r.i0],b=t.pts[r.i1];r.d0=a.d;r.d1=b.d;
      if(r.moda==='pesawat'&&jarak(a,b)>20){
        const dx=b.x-a.x,dy=b.y-a.y,cx=(a.x+b.x)/2+dy*.36,cy=(a.y+b.y)/2-dx*.36,n=36;
        for(let i=1;i<n;i++){const u=i/n,v=1-u,x=v*v*a.x+2*u*v*cx+u*u*b.x,y=v*v*a.y+2*u*v*cy+u*u*b.y;
          P.push({x,y,lon:x*360-180,lat:Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI,d:a.d+(b.d-a.d)*u,t:a.t+(b.t-a.t)*u,terbang:true,udara:true})}
        P.push({...b,udara:true})}
      else for(let i=r.i0+1;i<=r.i1;i++)P.push({...t.pts[i]})}
    t.pts=P;if(khusus)t.bobot*=1.5}
  return trips}

/* ---------- Petak peta satelit ---------- */
const petak=new Map();let gagal=0;
const kunci=(z,x,y)=>z+'/'+y+'/'+x;
async function ambilPetak(k){
  if(petak.has(k))return;petak.set(k,null);
  for(let i=0;i<3;i++){try{
    const r=await fetch('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'+k+'.jpg');
    if(!r.ok)throw Error(r.status);petak.set(k,await createImageBitmap(await r.blob()));return
  }catch(e){await tunggu(500*(i+1))}}
  petak.delete(k);gagal++}
// Petak yang tidak dipakai versi ini dilepas supaya memori HP tidak penuh (unduhannya tetap tersimpan di browser)
function lepasPetak(ks){const S=new Set(ks);for(const[k,b]of petak)if(b&&!S.has(k)){b.close&&b.close();petak.delete(k)}}
async function ambilSemua(ks,lapor){let i=0,n=0;gagal=0;
  await Promise.all(Array.from({length:8},async()=>{while(i<ks.length){await ambilPetak(ks[i++]);lapor&&lapor(++n/ks.length)}}));
  if(ks.length&&gagal/ks.length>.3)throw Error('peta')}
function petakUntuk(c,z){const n=2**z,px=c.s/n,o=[];           // c.s = lebar dunia dalam piksel
  const x0=Math.floor((c.x-W/2/c.s)*n),x1=Math.floor((c.x+W/2/c.s)*n),y0=Math.floor((c.y-CY/c.s)*n),y1=Math.floor((c.y+(H-CY)/c.s)*n);
  for(let y=Math.max(0,y0);y<=Math.min(n-1,y1);y++)for(let x=x0;x<=x1;x++)
    o.push({k:kunci(z,((x%n)+n)%n,y),X:(x/n-c.x)*c.s+W/2,Y:(y/n-c.y)*c.s+CY,px});
  return o}
function lapis(c,maks){const z=Math.min(maks,Math.max(2,Math.log2(c.s/256)+.1)),b=Math.floor(z),f=z-b;
  const a=Math.max(0,Math.min(1,(f-.3)/.4));
  return a<=0?[[b,1]]:a>=1?[[b+1,1]]:[[b,1],[b+1,a]]}

/* ---------- Rangkuman di akhir video ---------- */
const BARIS=9,TB=31,DASAR=975,PUDAR='#c4d3cd'; // baris tujuan, tinggi baris, garis dasar baris terakhir
function namaTujuan(p,bandara=p.udara){let b=null,n=1e9;const a=Math.floor(p.lat*4),c=Math.floor(p.lon*4);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const q of GRID.get((a+i)+','+(c+j))||[]){const d=jarak(p,q),v=d-(q.r===3?bandara?18:7:q.r===2?4:0);if(d<25&&v<n){n=v;b=q}}
  b=b||dekat(p.lat,p.lon,60);return b?b.nama:'Tempat lain'}
function rangkum(trips){
  const HARI=864e5,ujung=trips.map(t=>t.pts[t.pts.length-1]);
  const lama=trips.map((t,i)=>Math.min(30,Math.max(.3,((i+1<trips.length?trips[i+1].t:ujung[i].t+HARI)-ujung[i].t)/HARI)));
  // rumah = tempat bermalam paling lama dalam 45 hari sebelum dan sesudahnya (tetap benar kalau pindah rumah)
  const rumah=trips.map((t,i)=>{const m=new Map();let b=null;
    for(let j=i;j>=0&&t.t-trips[j].t<45*HARI;j--)isi(j);for(let j=i+1;j<trips.length&&trips[j].t-t.t<45*HARI;j++)isi(j);
    function isi(j){const p=ujung[j],k=Math.round(p.lat*20)+','+Math.round(p.lon*20),v=m.get(k)||{p,n:0};v.n+=lama[j];m.set(k,v);if(!b||v.n>b.n)b=v}
    return b.p});
  // satu perjalanan = berangkat sampai pulang; menginap berhari-hari tetap dihitung satu
  const J=[];let g=null;
  trips.forEach((t,i)=>{const jeda=i&&(t.t-ujung[i-1].t)/HARI;
    if(!g||jarak(ujung[i-1],rumah[i])<10||jeda>21||jeda>3.5&&jarak(g.dari,rumah[i])>15){g={t0:t.t,km:0,hari:[],dari:t.pts[0],jauh:t.pts[0],dj:-1};J.push(g)}
    g.hari.push(t);g.km+=t.km;g.t1=ujung[i].t;for(const p of t.pts){if(p.terbang)continue;const d=jarak(g.dari,p);if(d>g.dj){g.dj=d;g.jauh=p}}});
  for(const j of J){j.nama=namaTujuan(j.jauh);j.kali=1}
  let D=J;
  if(J.length>BARIS){const m=new Map();for(const j of J){const a=m.get(j.nama);if(a){a.km+=j.km;a.kali++;a.hari.push(...j.hari)}else m.set(j.nama,{...j,hari:[...j.hari]})}D=[...m.values()]}
  const pilih=new Set([...D].sort((a,b)=>b.km-a.km).slice(0,BARIS)),ada=D.filter(j=>pilih.has(j)),sisa=D.filter(j=>!pilih.has(j));
  for(const j of sisa)for(const t of j.hari)t.warna=PUDAR;
  const tgl=j=>{if(j.kali>1)return j.kali+' kali';const a=new Date(j.t0),b=new Date(j.t1),A=a.getDate()+' '+BULAN[a.getMonth()],B=b.getDate()+' '+BULAN[b.getMonth()];
    return A===B?A:a.getMonth()===b.getMonth()?a.getDate()+'\u2013'+B:A+' \u2013 '+B};
  const baris=ada.map((j,i)=>{const w=WARNA[i%WARNA.length];for(const t of j.hari)t.warna=w;
    const m={};for(const t of j.hari)for(const r of t.ruas||[])m[r.moda]=(m[r.moda]||0)+r.d1-r.d0;
    return{warna:w,nama:j.nama,ket:tgl(j),km:j.km,moda:Object.keys(m).sort((a,b)=>m[b]-m[a])[0]}});
  if(sisa.length)baris.push({warna:PUDAR,nama:sisa.length+' tujuan lain',ket:'',km:sisa.reduce((s,j)=>s+j.km,0)});
  return{baris,jumlah:J.length,atas:DASAR-(baris.length-1)*TB-40}}

/* ---------- Rencana gerak kamera ---------- */
function rencana(trips,opsi){
  const intro=opsi.intro,jalan=opsi.jalan,akhir=opsi.akhir,N=Math.round((intro+jalan+akhir)*FPS);
  const f0=Math.round(intro*FPS),fj=Math.round(jalan*FPS);
  let jb=trips.reduce((s,t)=>s+t.bobot,0),a=0,kum=0;
  for(const t of trips){t.a=a/jb;a+=t.bobot;t.b=a/jb;t.awal=kum;kum+=t.km}
  const total=kum,kep=new Array(N);let ti=0;
  for(let f=0;f<N;f++){
    const u=Math.max(0,Math.min(1,(f-f0)/fj));while(ti<trips.length-1&&u>=trips[ti].b)ti++;
    const t=trips[ti],v=Math.max(0,Math.min(1,(u-t.a)/(t.b-t.a||1))),d=v*t.km;
    let lo=0,hi=t.pts.length-1;while(hi-lo>1){const m=(lo+hi)>>1;t.pts[m].d<=d?lo=m:hi=m}
    const p=t.pts[lo],q=t.pts[hi],w=q.d>p.d?Math.min(1,(d-p.d)/(q.d-p.d)):1;
    kep[f]={ti,lo,x:p.x+(q.x-p.x)*w,y:p.y+(q.y-p.y)*w,lat:p.lat+(q.lat-p.lat)*w,lon:p.lon+(q.lon-p.lon)*w,d,km:t.awal+d,u}}
  // ruas dan kartu perjalanan per frame; satu kartu tampil paling sedikit sekitar 1 detik supaya sempat dibaca
  const kartu=new Array(N);
  if(opsi.kendaraan){let k=null,sejak=-99;for(let f=f0;f<=Math.min(N-1,f0+fj);f++){const q=kep[f],t=trips[q.ti];q.ruas=t.ruas.find(r=>q.d<=r.d1)||t.ruas[t.ruas.length-1];
    const r=q.ruas,tahan=r&&KHUSUS[r.moda]&&k&&!KHUSUS[k.r.moda]?12:30;
    if(r&&r.km>=3&&(!k||r!==k.r&&f-sejak>=tahan)){k={r,warna:t,f};sejak=f}kartu[f]=k}}
  // batas seluruh perjalanan
  let X0=9,X1=-9,Y0=9,Y1=-9;for(const t of trips)for(const p of t.pts){X0=Math.min(X0,p.x);X1=Math.max(X1,p.x);Y0=Math.min(Y0,p.y);Y1=Math.max(Y1,p.y)}
  const lebarMin=70/40075/Math.cos(kep[0].lat*Math.PI/180);
  const skala=(w,h)=>Math.min(W*.74/Math.max(w,lebarMin*.74),H*.5/Math.max(h,1e-9));
  const rk=opsi.polos?null:rangkum(trips);
  const cam=new Array(N),J=45;
  for(let f=0;f<N;f++){
    let a0=9,a1=-9,b0=9,b1=-9;
    if(f>=f0+fj+4){a0=X0;a1=X1;b0=Y0;b1=Y1}
    else for(let g=Math.max(0,f-J);g<=Math.min(f0+fj,f+J);g++){const k=kep[g];
      // sertakan simpul yang dilewati agar jalur panjang tidak terpotong
      a0=Math.min(a0,k.x);a1=Math.max(a1,k.x);b0=Math.min(b0,k.y);b1=Math.max(b1,k.y)}
    if(rk&&f>=f0+fj+4){ // sisakan ruang untuk rangkuman di bawah peta
      const s=Math.min(W*.74/Math.max((a1-a0)*1.15,lebarMin*.74),(rk.atas-350)/Math.max((b1-b0)*1.15,1e-9));
      cam[f]=[(a0+a1)/2,(b0+b1)/2+(CY-(330+rk.atas)/2)/s,Math.log(s)];continue}
    cam[f]=[(a0+a1)/2,(b0+b1)/2,Math.log(skala((a1-a0)*1.15,(b1-b0)*1.15))]}
  for(let ul=0;ul<3;ul++)for(let c=0;c<3;c++){const s=cam.map(q=>q[c]),R=14;let j=0;
    const g=i=>s[Math.max(0,Math.min(N-1,i))];for(let i=-R;i<=R;i++)j+=g(i);
    for(let f=0;f<N;f++){cam[f][c]=j/(2*R+1);j+=g(f+R+1)-g(f-R)}}
  const C=cam.map(q=>({x:q[0],y:q[1],s:Math.exp(q[2])}));
  // petak yang dibutuhkan; turunkan detail kalau terlalu banyak untuk HP
  let maks=12,ks;for(;;){const S=new Set();for(let f=0;f<N;f+=2)for(const[z]of lapis(C[f],maks))for(const p of petakUntuk(C[f],z))S.add(p.k);ks=[...S];if(ks.length<=opsi.petakMaks||maks<=4)break;maks--}
  // Path2D per trip, koordinat relatif supaya presisi
  const ox=(X0+X1)/2,oy=(Y0+Y1)/2,U=2**22;
  trips.forEach((t,i)=>{if(!rk)t.warna=WARNA[i%WARNA.length];const g=new Path2D();let lx,ly;
    const h=new Path2D();let ada=false,naik=false;
    t.pts.forEach((p,j)=>{const x=(p.x-ox)*U,y=(p.y-oy)*U;
      if(p.udara){if(!naik){const a=t.pts[j-1];g.lineTo((a.x-ox)*U,(a.y-oy)*U);h.moveTo((a.x-ox)*U,(a.y-oy)*U)}h.lineTo(x,y);ada=naik=true;return}
      if(!j)g.moveTo(x,y);else if(naik){const a=t.pts[j-1];g.moveTo((a.x-ox)*U,(a.y-oy)*U);g.lineTo(x,y)}else if(j===t.pts.length-1||Math.hypot(x-lx,y-ly)>6)g.lineTo(x,y);else return;naik=false;lx=x;ly=y});t.path=g;t.pathUdara=ada?h:null});
  // tempat yang dilewati dan kapan
  const lewat=new Map(),besar=new Set();
  trips.forEach((t,i)=>t.pts.forEach((p,j)=>{const cek=(la,lo,d)=>{const q=dekat(la,lo,4.5);if(q&&!lewat.has(q))lewat.set(q,[i,d])};
    if(p.terbang)return;cek(p.lat,p.lon,p.d);const q=t.pts[j-1];if(q&&!p.udara){const g=p.d-q.d;if(g>3&&g<40)for(let s=3;s<g;s+=3)cek(q.lat+(p.lat-q.lat)*s/g,q.lon+(p.lon-q.lon)*s/g,q.d+s)}}));
  const m=.0006;for(const p of TEMPAT){if(p.r<3)continue;if(p.x>X0-.02&&p.x<X1+.02&&p.y>Y0-.03&&p.y<Y1+.03)besar.add(p)}
  const calon=[...new Set([...lewat.keys(),...besar])].sort((a,b)=>b.r-a.r||(lewat.has(b)-lewat.has(a))||a.i-b.i).slice(0,500);
  return{trips,N,f0,fj,kep,C,maks,ks,ox,oy,U,total,lewat,calon,opsi,rk,kartu,nama:'',tempo:-99,alfa:new Map()}}

/* ---------- Menggambar satu frame ---------- */
function garisUdara(g,path,warna,u){g.strokeStyle=warna;g.lineWidth=9*u;g.globalAlpha=.2;g.stroke(path);
  g.lineCap='butt';g.setLineDash([13*u,8*u]);g.lineWidth=3.4*u;g.globalAlpha=1;g.stroke(path);g.setLineDash([]);g.lineCap='round'}
function ikon(g,m,x,y,uk,warna,putar){const p=IKON[m];if(!p)return;g.save();g.translate(x,y);if(putar)g.rotate(putar);g.scale(uk/24,uk/24);g.translate(-12,-12);g.fillStyle=warna;g.fill(p);g.restore()}
const KY=985,KT=112; // kartu perjalanan: posisi atas dan tinggi
const F=(w,s)=>w+' '+s+'px Overpass, sans-serif';
function gambar(g,R,f){
  const c=R.C[f],k=R.kep[f],t=R.trips[k.ti],selesai=f>R.f0+R.fj;
  g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
  g.fillStyle='#0b1c22';g.fillRect(0,0,W,H);
  for(const[z,a]of lapis(c,R.maks)){g.globalAlpha=a;for(const p of petakUntuk(c,z)){const b=petak.get(p.k);if(b)g.drawImage(b,Math.floor(p.X),Math.floor(p.Y),Math.ceil(p.px)+1,Math.ceil(p.px)+1)}}
  g.globalAlpha=1;g.fillStyle='rgba(2,12,14,.36)';g.fillRect(0,0,W,H);
  // jalur
  const s=c.s/R.U,tx=(R.ox-c.x)*c.s+W/2,ty=(R.oy-c.y)*c.s+CY;g.lineCap=g.lineJoin='round';
  const garis=[[15,.16],[8,.3],[3.6,1]];
  g.setTransform(s,0,0,s,tx,ty);
  const n=selesai?R.trips.length:k.ti;
  for(const[w,a]of garis){g.lineWidth=w/s;g.globalAlpha=a;for(let i=0;i<n;i++){g.strokeStyle=R.trips[i].warna;g.stroke(R.trips[i].path)}}
  for(let i=0;i<n;i++){const t=R.trips[i];if(t.pathUdara)garisUdara(g,t.pathUdara,t.warna,1/s)}
  g.setTransform(1,0,0,1,0,0);
  const X=x=>(x-c.x)*c.s+W/2,Y=y=>(y-c.y)*c.s+CY,hx=X(k.x),hy=Y(k.y);
  if(!selesai&&f>=R.f0){const darat=new Path2D(),udara=new Path2D();let naik=null;
    for(let i=1;i<=k.lo+1;i++){const a=t.pts[i-1],b=t.pts[i];if(!b)break;const q=b.udara?udara:darat,akhir=i===k.lo+1;
      if(naik!==q){q.moveTo(X(a.x),Y(a.y));naik=q}q.lineTo(akhir?hx:X(b.x),akhir?hy:Y(b.y))}
    g.strokeStyle=t.warna;for(const[w,a]of garis){g.lineWidth=w;g.globalAlpha=a;g.stroke(darat)}
    garisUdara(g,udara,t.warna,1)}
  g.globalAlpha=1;
  const teks=(s,x,y,font,al,warna,garis)=>{g.font=font;g.textAlign=al;g.lineJoin='round';g.lineWidth=garis||6;g.strokeStyle='rgba(0,14,14,.62)';g.strokeText(s,x,y);g.fillStyle=warna||'#fff';g.fillText(s,x,y)};
  // nama tempat
  const rs=!selesai&&k.ruas,mk=rs&&IKON[rs.moda]?rs.moda:null,kt=!selesai&&!R.opsi.polos&&R.kartu[f],rh=mk?30:14;
  const kotak=[[60,110,660,325],[0,H-70,W,H]];if(!selesai)kotak.push([hx-rh,hy-rh,hx+rh,hy+rh]);
  if(R.opsi.kendaraan&&!selesai)kotak.push([36,KY-8,644,KY+KT+8]);
  if(selesai&&R.rk)kotak.push([0,R.rk.atas-14,W,H]);
  if(R.opsi.polos)kotak.length=0;
  let jml=0;
  for(const p of R.calon){
    const x=X(p.x),y=Y(p.y);let ok=x>30&&x<W-30&&y>90&&y<H-60&&jml<34;
    const l=R.lewat.get(p),dilewati=l&&(selesai||l[0]<k.ti||l[0]===k.ti&&l[1]<=k.d);
    if(!dilewati&&p.r<3)ok=false;
    const uk=p.r===3?27:p.r===2?23:17;
    if(ok){if(p.w==null){g.font=F(p.r>1?900:700,uk);p.w=g.measureText(p.nama).width}
      const b=[x-p.w/2-6,y-6,x+p.w/2+6,y+uk+12];ok=b[0]>8&&b[2]<W-8&&!kotak.some(q=>b[0]<q[2]&&b[2]>q[0]&&b[1]<q[3]&&b[3]>q[1]);if(ok){kotak.push(b);jml++}}
    let a=R.alfa.get(p)||0;a=Math.max(0,Math.min(1,a+(ok?.1:-.14)));R.alfa.set(p,a);
    if(a>0&&x>-80&&x<W+80&&y>-40&&y<H+40){g.globalAlpha=a;g.beginPath();g.arc(x,y,p.r===3?5:4,0,7);g.fillStyle='#fff';g.fill();teks(p.nama,x,y+uk+5,F(p.r>1?900:700,uk),'center','#fff',p.r>1?6:4)}}
  g.globalAlpha=1;
  if(!selesai){g.globalAlpha=.35;g.fillStyle=t.warna;g.beginPath();g.arc(hx,hy,17+2*Math.sin(f/5),0,7);g.fill();g.globalAlpha=1;g.fillStyle='#fff';g.beginPath();g.arc(hx,hy,mk?25:8,0,7);g.fill();
    if(mk){let arah=0;if(mk==='pesawat'){const a=t.pts[k.lo],b=t.pts[k.lo+1]||a;arah=Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2}ikon(g,mk,hx,hy,33,'#10231c',arah)}
    if(f>=R.f0&&(t.b-t.a)*R.fj>=12&&!R.opsi.polos)teks('+'+km(k.d)+' km',hx+(hx>W-190?-1:1)*(mk?32:18),hy-14,F(900,26),hx>W-190?'right':'left')}
  if(R.opsi.polos)return;
  // judul dan penghitung
  if(f-R.tempo>=9||f<R.tempo){const q=dekat(k.lat,k.lon,40);if(q)R.nama=q.nama;R.tempo=f}
  const d=new Date(t.t),gr=g.createLinearGradient(0,0,0,360);gr.addColorStop(0,'rgba(0,16,14,.6)');gr.addColorStop(1,'rgba(0,16,14,0)');g.fillStyle=gr;g.fillRect(0,0,W,360);
  if(R.judul)teks(R.judul,W/2,150,F(700,28),'center');
  teks(km(selesai?R.total:k.km)+' km',W/2,238,F(900,88),'center','#fff',9);
  if(kt){const r=kt.r,w=kt.warna.warna,x0=44,x1=636;g.globalAlpha=Math.min(1,(f-kt.f+3)/8);
    g.fillStyle='rgba(0,26,20,.86)';g.beginPath();g.roundRect?g.roundRect(x0,KY,x1-x0,KT,16):g.rect(x0,KY,x1-x0,KT);g.fill();g.strokeStyle=w;g.lineWidth=3;g.stroke();
    g.fillStyle=w;g.beginPath();g.arc(x0+56,KY+KT/2,32,0,7);g.fill();
    if(IKON[r.moda])ikon(g,r.moda,x0+56,KY+KT/2,42,'#10231c');else{g.fillStyle='#10231c';g.beginPath();g.arc(x0+56,KY+KT/2,10,0,7);g.fill()}
    const xt=x0+106,sama=r.dari===r.ke,pp=r.pp?' PP':'',jt=km(r.km)+' km',dt=new Date(r.t),tk=(s,x,y,c,al)=>{g.textAlign=al||'left';g.fillStyle=c;g.fillText(s,x,y)};
    let uk=31,A=sama?'Sekitar '+r.dari:r.dari,B=sama?'':r.ke+pp;const lebar=()=>{g.font=F(900,uk);return g.measureText(A).width+(B?46+g.measureText(B).width:0)},mx=x1-22-xt;
    while(uk>23&&lebar()>mx)uk--;
    while(lebar()>mx&&(A.length>6||B.length>6)){const q=A.length>=B.length;const pd=z=>z.replace(/\u2026$/,'').slice(0,-1).trimEnd()+'\u2026';if(q)A=pd(A);else B=pd(B)}
    const ya=KY+49;tk(A,xt,ya,'#fff');
    if(B){const xa=xt+g.measureText(A).width+10,yp=ya-uk*.32;g.strokeStyle=w;g.lineWidth=4;g.beginPath();g.moveTo(xa,yp);g.lineTo(xa+25,yp);g.moveTo(xa+16,yp-8);g.lineTo(xa+25,yp);g.lineTo(xa+16,yp+8);g.stroke();tk(B,xa+36,ya,'#fff')}
    g.font=F(700,24);tk((r.moda==='lain'?'':MODA[r.moda][0]+', ')+dt.getDate()+' '+BULAN[dt.getMonth()],xt,KY+86,'#c4d3cd');g.font=F(900,27);tk(jt,x1-22,KY+87,w,'right');g.globalAlpha=1}
  const g2=Math.max(0,Math.min(1,(f-R.f0-R.fj-24)/20));
  if(g2<1){g.globalAlpha=1-g2;teks((R.nama?R.nama+', ':'')+BULAN[d.getMonth()]+' '+d.getFullYear(),W/2,290,F(700,30),'center')}
  if(g2>0){g.globalAlpha=g2;teks(R.rk.jumlah+' perjalanan, '+R.lewat.size+' tempat',W/2,290,F(700,30),'center');
    const y0=R.rk.atas,gb=g.createLinearGradient(0,y0-90,0,y0+50);gb.addColorStop(0,'rgba(0,16,14,0)');gb.addColorStop(1,'rgba(0,16,14,.66)');g.fillStyle=gb;g.fillRect(0,y0-90,W,H-y0+90);
    // kolom km berhenti di x=622 supaya tidak tertutup tombol TikTok/Reels
    R.rk.baris.forEach((b,i)=>{const v=Math.max(0,Math.min(1,(f-R.f0-R.fj-30-i*4)/10));if(!v)return;const y=y0+40+i*TB;g.globalAlpha=v;
      if(R.opsi.kendaraan&&IKON[b.moda])ikon(g,b.moda,60,y-9,28,b.warna);else{g.fillStyle=b.warna;g.fillRect(48,y-17,24,17)}teks(km(b.km)+' km',622,y,F(900,23),'right',b.warna,5);const lk=g.measureText(km(b.km)+' km').width;
      const ket=b.ket?', '+b.ket:'';g.font=F(700,23);let n=b.nama;while(n.length>4&&g.measureText(n+ket).width>622-lk-14-86)n=n.slice(0,-2).trimEnd()+'\u2026';
      teks(n+ket,86,y,F(700,23),'left','#fff',5)})}
  g.globalAlpha=1;
  teks('remisek.my.id/jejak',W/2,H-45,F(700,17),'center','#fff',3);
  teks('Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH',W/2,H-27,F(400,12),'center','#fff',2);
  teks('(Contains modified Copernicus Sentinel data 2016 & 2017), GeoNames',W/2,H-12,F(400,12),'center','#fff',2);
}

/* ---------- Membuat MP4 ---------- */
let kerja=0;   // nomor pekerjaan; pekerjaan lama berhenti kalau nomornya berubah
async function rekam(R,kanvas,lapor,id){
  const g=kanvas.getContext('2d',{alpha:false});R.alfa.clear();R.tempo=-99;R.nama='';
  let cfg=null;
  if('VideoEncoder'in window)cari:for(const hw of['no-preference','prefer-software'])for(const codec of['avc1.640028','avc1.4d0028','avc1.42002a','avc1.42001f']){
    const c={codec,width:W,height:H,bitrate:6e6,framerate:FPS,hardwareAcceleration:hw,avc:{format:'avc'}};
    try{if((await VideoEncoder.isConfigSupported(c)).supported){cfg=c;break cari}}catch(e){}}
  if(cfg){
    const mux=new Mp4Muxer.Muxer({target:new Mp4Muxer.ArrayBufferTarget(),video:{codec:'avc',width:W,height:H,frameRate:FPS},fastStart:'in-memory'});
    let salah=null;const enc=new VideoEncoder({output:(c,m)=>mux.addVideoChunk(c,m),error:e=>salah=e});enc.configure(cfg);
    for(let f=0;f<R.N;f++){
      if(id!==kerja){enc.close();throw Error('batal')}if(salah)throw salah;
      gambar(g,R,f);const v=new VideoFrame(kanvas,{timestamp:Math.round(f*1e6/FPS),duration:Math.round(1e6/FPS)});enc.encode(v,{keyFrame:f%60===0});v.close();
      while(enc.encodeQueueSize>4&&!salah)await tunggu(4);
      if(f%5===0){lapor(f/R.N);await tunggu(0)}}
    await enc.flush();if(salah)throw salah;mux.finalize();return new Blob([mux.target.buffer],{type:'video/mp4'})}
  // cadangan: rekam langsung (peramban tanpa WebCodecs)
  if(!kanvas.captureStream||!window.MediaRecorder)throw Error('peramban');
  const tipe=['video/mp4','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  const mr=new MediaRecorder(kanvas.captureStream(FPS),{mimeType:tipe,videoBitsPerSecond:6e6}),bag=[];mr.ondataavailable=e=>bag.push(e.data);
  const usai=new Promise(r=>mr.onstop=r);mr.start(1000);const t0=performance.now();let l=-1;
  for(;;){if(id!==kerja){mr.stop();throw Error('batal')}const f=Math.floor((performance.now()-t0)/1000*FPS);if(f>=R.N)break;if(f!==l){gambar(g,R,f);lapor(f/R.N);l=f}await new Promise(requestAnimationFrame)}
  mr.stop();await usai;return new Blob(bag,{type:tipe.split(';')[0]})}

/* ---------- Data contoh ---------- */
function contoh(){
  const K={jog:[-7.8014,110.3647],mgl:[-7.4706,110.2178],mun:[-7.5811,110.2928],sle:[-7.7156,110.3556],tem:[-7.32,110.18],won:[-7.3632,109.9027],kla:[-7.7058,110.6064],pra:[-7.75,110.4942],sol:[-7.5561,110.8317],wno:[-7.9656,110.6036],btl:[-7.8881,110.3289],par:[-8.02,110.33],sal:[-7.33,110.5],ung:[-7.13,110.41],smg:[-6.9931,110.4208],mdn:[-7.6298,111.5239],ngw:[-7.4,111.45],dps:[-8.7467,115.1668],sby:[-7.2492,112.7508],mjk:[-7.47,112.43],pwt:[-7.4214,109.2344],kbm:[-7.67,109.65],ptr:[-7.72,110.0],bdg:[-6.9222,107.6069],tsk:[-7.3274,108.2207]};
  const rute=[[1,12,'jog sle mun mgl'],[1,20,'mgl mun sle jog btl par'],[2,8,'par btl jog pra kla sol'],[3,3,'sol kla pra jog wno'],[4,14,'wno jog sle mun mgl tem won'],[5,2,'won tem mgl sal ung smg'],[6,18,'smg ung sal sol'],[7,9,'sol ngw mdn mjk sby'],[8,17,'sby mjk mdn ngw sol kla jog'],[9,11,'jog dps','pesawat'],[9,15,'dps jog','pesawat'],[10,4,'jog ptr kbm pwt tsk bdg','kereta'],[11,22,'bdg tsk pwt kbm ptr jog','kereta'],[12,24,'jog pra kla']];
  const P=[],M=[],JN={kereta:'IN_TRAIN',pesawat:'FLYING'};let s=7;const acak=()=>(s=(s*16807)%2147483647)/2147483647-.5;
  for(const[b,h,r,v]of rute){let t=new Date(2026,b-1,h,7).getTime();const a=r.split(' ').map(k=>K[k]),t0=t;
    for(let i=0;i<a.length;i++){if(i){const n=Math.ceil(jarak({lat:a[i-1][0],lon:a[i-1][1]},{lat:a[i][0],lon:a[i][1]})/5),bx=acak()*.07,by=acak()*.07;
      if(v==='pesawat')t+=6e6;else for(let j=1;j<n;j++){const u=j/n,w=Math.sin(u*Math.PI);t+=36e4;P.push({lat:a[i-1][0]+(a[i][0]-a[i-1][0])*u+by*w+acak()*.007,lon:a[i-1][1]+(a[i][1]-a[i-1][1])*u+bx*w+acak()*.007,t})}}
      t+=36e4;P.push({lat:a[i][0],lon:a[i][1],t})}
    M.push({t0,t1:t,km:jarak({lat:a[0][0],lon:a[0][1]},{lat:a[a.length-1][0],lon:a[a.length-1][1]}),j:JN[v]||'IN_PASSENGER_VEHICLE'})}
  P.moda=M;return P}

/* ---------- Cuplikan di atas halaman ---------- */
let demoJalan=false;
async function demo(){
  try{await Promise.all([muatTempat(),document.fonts.load('900 20px Overpass'),document.fonts.load('700 20px Overpass')]);
    const R=(c=>rencana(kendarai(susunTrip(c,2026),c.moda),{intro:.3,jalan:22,akhir:3,petakMaks:110,polos:true,kendaraan:true}))(contoh());await ambilSemua(R.ks);
    const kv=$('demo'),g=kv.getContext('2d',{alpha:false});let f=0,l=0;demoJalan=true;kv.classList.add('siap');
    const diam=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(diam){for(let i=0;i<14;i++)gambar(g,R,R.N-1);return}
    (function putar(w){if(!demoJalan)return;if(w-l>32&&!document.hidden){l=w;gambar(g,R,f);if(++f>=R.N){f=0;R.alfa.clear()}}requestAnimationFrame(putar)})(0)
  }catch(e){/* cuplikan gagal tidak menghalangi alat */}}

/* ---------- Penghitung pemakaian ---------- */
// Hanya menambah angka per langkah, sekali per HP per hari. Tidak mengirim file, lokasi, atau identitas.
// Kunci ini memang kunci publik; yang bisa dilakukannya di tabel penghitung hanya menambah 1. Buka dengan ?cek=1 supaya tidak ikut terhitung.
let sudahCatat=null;
function catat(l){try{
  if(location.hostname!=='remisek.my.id'||/[?&]cek=/.test(location.search))return;
  const h=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'});
  if(!sudahCatat){try{sudahCatat=JSON.parse(localStorage.getItem('jejak-catat'))}catch(e){}}
  if(!sudahCatat||sudahCatat.h!==h||!Array.isArray(sudahCatat.l))sudahCatat={h,l:[]};
  if(sudahCatat.l.includes(l))return;sudahCatat.l.push(l);
  try{localStorage.setItem('jejak-catat',JSON.stringify(sudahCatat))}catch(e){}
  fetch('https://pxuyqlhglajtbinejint.supabase.co/rest/v1/rpc/jejak_catat',{method:'POST',keepalive:true,credentials:'omit',
    headers:{apikey:'sb_publishable_G62RTNn94UXw3TpJRHH2wQ_PUN6GMjG','Content-Type':'application/json'},body:JSON.stringify({p_langkah:l})}).catch(()=>{})
}catch(e){/* penghitung tidak boleh mengganggu alat */}}

/* ---------- Langkah-langkah ---------- */
let semua=null,video=null,urlVideo=null,versi='biasa',V={},ganti=new Map(),pv=0,jeda=false,isContoh=false,bangun=null;
const HARGA={biasa:'Rp5.000',kendaraan:'Rp10.000'};
function ke(n){pv++;if(n>1)$('masih').hidden=true;if(n===3){$('atur').hidden=false;$('proses').hidden=true}document.querySelectorAll('.langkah').forEach(e=>e.hidden=e.id!=='l'+n);
  [...$('rel').children].forEach((e,i)=>{e.className=i+1<n?'lewat':i+1===n?'kini':'';i+1===n?e.setAttribute('aria-current','step'):e.removeAttribute('aria-current')});
  $('atas').hidden=n>2;if(n>2)demoJalan=false;scrollTo(0,0);const h=document.querySelector('#l'+n+' h2');if(h)h.focus({preventScroll:true});if(n===4)bukaVersi(versi)}
const pesan=(id,s)=>{$(id).textContent=s;$(id).hidden=!s};
document.querySelectorAll('[data-ke]').forEach(b=>b.onclick=()=>{kerja++;$('buat').disabled=false;if(b.dataset.ke==='5')tanyaYakin(false);ke(+b.dataset.ke)});
document.querySelectorAll('[data-hp]').forEach(b=>b.onclick=()=>pilihHp(b.dataset.hp));
function pilihHp(h){document.querySelectorAll('[data-hp]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.hp===h));$('android').hidden=h!=='android';$('iphone').hidden=h!=='iphone'}
function siapkanTahun(){
  const y={};for(const p of semua){const t=new Date(p.t).getFullYear();y[t]=(y[t]||0)+1}
  const th=Object.keys(y).map(Number).sort((a,b)=>b-a);
  $('tahun').innerHTML=th.map(t=>'<option>'+t+'</option>').join('');$('tahun').value=th.includes(2026)?2026:th[0];
  isiJudul();pesan('salah3','');$('atur').hidden=false;$('proses').hidden=true;ke(3)}
let judulAsli=true;const isiJudul=()=>{if(judulAsli)$('judul').value='Perjalanan '+$('tahun').value};
$('tahun').onchange=isiJudul;$('judul').oninput=()=>judulAsli=false;
$('berkas').onchange=async e=>{const b=e.target.files[0];e.target.value='';if(!b)return;
  pesan('salah2','');$('nol').open=false;catat('pilih_file');$('pilih').classList.add('sibuk');$('pilihteks').textContent='Membaca file…';await tunggu(60);
  try{let d;if(!b.size)throw Error('nol');try{d=await bacaTimeline(b,a=>{$('pilihteks').textContent='Membaca file… '+Math.round(a*100)+'%'})}catch(x){console.error(x);throw Error(x instanceof RangeError?'besar':x instanceof SyntaxError?'putus':/^(bukan|asing|putus)$/.test(x.message)?x.message:'baca')}
    semua=d;isContoh=false;if(semua.length<2)throw Error('kosong');siapkanTahun()}
  catch(x){if(x.message==='nol')catat('file_nol');else{catat('file_gagal');catat('gagal_'+(/^(bukan|asing|putus|besar|baca|kosong)$/.test(x.message)?x.message:'lain'))}pesan('salah2',{nol:'File ini masih kosong (0 MB), jadi belum bisa dibuat video. Ikuti langkah di bawah ini, lalu pilih filenya lagi.',bukan:'Ini bukan file Linimasa. Pilih file yang namanya Linimasa.json atau Timeline.json (iPhone: location-history.json). File yang kamu pilih: '+b.name,
    asing:'File ini tidak berisi catatan perjalanan. Yang dibutuhkan file hasil tombol Ekspor data Linimasa. File yang kamu pilih: '+b.name,
    putus:'Ekspor file ini terputus di tengah jalan. Ulangi Ekspor data Linimasa, tunggu sampai selesai, lalu pilih file yang paling baru.',
    baca:'File ini tidak bisa dibuka. Kalau tersimpan di Google Drive, pindahkan dulu ke folder Download, lalu pilih lagi.',besar:'File ini terlalu besar untuk memori HP ini. Coba buka halaman ini di laptop.'}[x.message]||'Belum ada perjalanan di file ini. Kemungkinan Linimasa di Google Maps belum pernah dinyalakan.');
    if(x.message==='nol'){$('nol').open=true;$('salah2').scrollIntoView({behavior:'smooth',block:'start'})}}
  $('pilih').classList.remove('sibuk');$('pilihteks').textContent='Pilih file'};
document.querySelectorAll('[data-contoh]').forEach(b=>b.onclick=()=>{semua=contoh();isContoh=true;catat('contoh');siapkanTahun()});
$('buat').onclick=async()=>{
  pesan('salah3','');const id=++kerja;$('buat').disabled=true;
  try{
    await Promise.all([muatTempat(),document.fonts.load('900 20px Overpass'),document.fonts.load('700 20px Overpass'),document.fonts.load('400 20px Overpass')]);
    if(!susunTrip(semua,+$('tahun').value).length)throw Error('kosong');
    for(const k in V)buang(k);ganti=new Map();versi='biasa';
    $('atur').hidden=true;$('proses').hidden=false;const lapor=a=>{if(id!==kerja)return;$('isi').style.transform='scaleX('+a+')';$('persen').textContent=Math.round(a*100)+'%'};
    lapor(0);scrollTo(0,0);await tunggu(30);if(id!==kerja)throw Error('batal');
    const R=siapkan('biasa');lepasPetak(R.ks);await ambilSemua(R.ks,lapor);if(id!==kerja)throw Error('batal');
    $('ringkas').textContent=km(R.total)+' km, '+R.rk.jumlah+' perjalanan, '+R.lewat.size+' tempat.';
    siapkan('kendaraan');isiKendaraan();ke(4);if(!isContoh)catat('video_jadi')
  }catch(x){if(x.message!=='batal'&&id===kerja){console.error(x);if(!isContoh)catat('video_gagal');$('atur').hidden=false;$('proses').hidden=true;
    pesan('salah3',{kosong:'Tidak ada perjalanan lebih dari 1 km di tahun itu. Coba pilih tahun lain.',peta:'Peta satelit gagal dimuat. Cek internetmu, lalu tekan Buat video lagi.'}[x.message]||'Video gagal dibuat di HP ini. Tutup aplikasi lain, lalu tekan Buat video lagi.')}}
  if(id===kerja)$('buat').disabled=false};

/* ---------- Dua versi: biasa dan kendaraan ---------- */
// Preview digambar langsung di layar. MP4 baru dibuat setelah versinya dipilih, jadi tidak perlu menunggu dua video.
function buang(k){if(V[k]&&V[k].url)URL.revokeObjectURL(V[k].url);delete V[k]}
function siapkan(k){if(V[k])return V[k].R;
  const trips=susunTrip(semua,+$('tahun').value),n=trips.length;if(k==='kendaraan')kendarai(trips,semua.moda||[],ganti);
  const R=rencana(trips,k==='kendaraan'?{intro:1,jalan:Math.min(29,9+n*1.3),akhir:7,petakMaks:340,kendaraan:true}:{intro:1,jalan:Math.min(23,8+n*1.1),akhir:7,petakMaks:340});
  R.judul=$('judul').value.trim();V[k]={R};return R}
async function bukaVersi(k){
  const id=++pv;versi=k;jeda=false;$('jeda').textContent='Jeda';pesan('salah4','');
  document.querySelectorAll('[data-versi]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.versi===k));$('infokendaraan').hidden=k!=='kendaraan';
  $('lanjut').textContent='Pilih versi '+(k==='biasa'?'biasa':'kendaraan')+', '+HARGA[k];$('lanjut').disabled=true;
  const kv=$('pratinjau');kv.classList.add('sibuk');$('muat').hidden=false;
  try{await tunggu(30);if(id!==pv)return;const R=siapkan(k);lepasPetak(R.ks);await ambilSemua(R.ks,a=>{if(id===pv)$('muat').textContent='Memuat peta '+Math.round(a*100)+'%'});if(id!==pv)return;
    $('lanjut').disabled=false;putarPratinjau(R,id)}
  catch(x){if(id!==pv)return;console.error(x);pesan('salah4',x.message==='peta'?'Peta satelit gagal dimuat. Cek internetmu, lalu tekan versi yang kamu mau lagi.':'Preview gagal dibuka. Tutup aplikasi lain, lalu coba lagi.')}
  kv.classList.remove('sibuk');$('muat').hidden=true;$('muat').textContent='Memuat peta'}
function putarPratinjau(R,id){const g=$('pratinjau').getContext('2d',{alpha:false});R.alfa.clear();R.tempo=-99;R.nama='';let w0=0,ms=0,l=-1;
  (function maju(w){if(id!==pv)return;if(w0&&!jeda&&!document.hidden)ms+=Math.max(0,Math.min(200,w-w0));w0=w;
    const f=Math.floor(ms/1000*FPS)%R.N;if(f!==l){if(f<l){R.alfa.clear();R.tempo=-99}l=f;gambar(g,R,f)}requestAnimationFrame(maju)})(performance.now())}
document.querySelectorAll('[data-versi]').forEach(b=>b.onclick=()=>{if(b.dataset.versi==='kendaraan'&&!isContoh)catat('lihat_kendaraan');bukaVersi(b.dataset.versi)});
$('pratinjau').onclick=$('jeda').onclick=()=>{jeda=!jeda;$('jeda').textContent=jeda?'Putar':'Jeda'};
$('pratinjau').oncontextmenu=e=>e.preventDefault();
const semuaRuas=()=>V.kendaraan.R.trips.flatMap(t=>t.ruas);
function isiKendaraan(){const S=semuaRuas(),h={};for(const r of S)if(r.km>=3)h[r.moda]=(h[r.moda]||0)+1;
  const ada=Object.keys(MODA).filter(m=>h[m]&&m!=='lain').map(m=>h[m]+' kali '+MODA[m][0].toLowerCase());
  $('ketemu').textContent=ada.length?'Terbaca di filemu: '+ada.join(', ')+'.':'Jenis kendaraan tidak tercatat di filemu. Kamu bisa mengisinya sendiri di bawah ini.';
  const atas=[...S].sort((a,b)=>b.km-a.km).slice(0,40).filter(r=>r.km>=3).sort((a,b)=>a.t-b.t),kt=$('ruas');kt.textContent='';
  for(const r of atas){const l=document.createElement('label'),s=document.createElement('span'),p=document.createElement('select'),d=new Date(r.t);
    s.textContent=(r.dari===r.ke?'Sekitar '+r.dari:r.dari+' ke '+r.ke+(r.pp?' PP':''))+', '+d.getDate()+' '+BULAN[d.getMonth()]+', '+km(r.km)+' km';
    for(const m in MODA){const o=document.createElement('option');o.value=m;o.textContent=MODA[m][0];p.append(o)}
    p.value=r.moda;p.onchange=()=>{ganti.set(r.kunci,p.value);ubahKendaraan()};l.append(s,p);kt.append(l)}
  $('semuamotor').hidden=!h.mobil}
function ubahKendaraan(){buang('kendaraan');siapkan('kendaraan');isiKendaraan();bukaVersi('kendaraan')}
$('semuamotor').onclick=()=>{for(const r of semuaRuas())if(r.moda==='mobil')ganti.set(r.kunci,'motor');ubahKendaraan()};
function mode4(buat){$('pilihan').hidden=buat;$('kendali').hidden=buat;$('proses4').hidden=!buat}
$('lanjut').onclick=async()=>{const k=versi,v=V[k],id=++kerja;if(!v)return;
  const lanjut=()=>{video=v.video;urlVideo=v.url;$('sudah').hidden=true;pulih=false;pasangHarga();tanyaYakin(false);ke(5);titip();if(!isContoh){catat('qris');catat('pilih_'+k)}};
  if(v.video)return lanjut();
  pv++;pesan('salah4','');mode4(true);scrollTo(0,0);const lapor=a=>{if(id!==kerja)return;$('isi4').style.transform='scaleX('+a+')';$('persen4').textContent=Math.round(a*100)+'%'};lapor(0);
  try{try{bangun=await navigator.wakeLock.request('screen')}catch(e){}
    const b=await rekam(v.R,$('pratinjau'),lapor,id);if(id!==kerja)throw Error('batal');v.video=b;v.url=URL.createObjectURL(b);mode4(false);lanjut()}
  catch(x){if(id===kerja){mode4(false);console.error(x);if(!isContoh)catat('video_gagal');bukaVersi(k);
    pesan('salah4',x.message==='peramban'?'Browser ini belum bisa membuat video. Buka halaman ini di Chrome.':'Video gagal dibuat di HP ini. Tutup aplikasi lain, lalu coba lagi.')}}
  if(bangun&&id===kerja){bangun.release().catch(()=>{});bangun=null}};
$('batal4').onclick=()=>{kerja++;if(bangun){bangun.release().catch(()=>{});bangun=null}mode4(false);bukaVersi(versi)};
/* ---------- Video terakhir disimpan di HP ini ---------- */
// HP sering memuat ulang halaman saat orang pindah ke aplikasi pembayaran. Videonya dititipkan di penyimpanan browser
// (tidak dikirim ke mana pun) supaya bisa langsung dilanjutkan tanpa membuat ulang, lalu dihapus setelah 24 jam.
let pulih=false,titipan=null;
const simpanan=(m,f)=>new Promise((ok,no)=>{const r=indexedDB.open('jejak',1);r.onupgradeneeded=()=>r.result.createObjectStore('video');r.onerror=()=>no(r.error);
  r.onsuccess=()=>{const d=r.result,t=d.transaction('video',m),q=f(t.objectStore('video'));t.oncomplete=()=>{d.close();ok(q.result)};t.onerror=t.onabort=()=>{d.close();no(t.error)}}});
let antre=Promise.resolve();const titip=u=>antre=antre.then(()=>titipkan(u));
async function titipkan(ubah){try{if(ubah)titipan={...titipan,...ubah};else titipan=null,titipan={buf:await video.arrayBuffer(),tipe:video.type,nama:namaVideo(),versi,isContoh,t:Date.now(),tahap:5};
  if(titipan.buf)await simpanan('readwrite',s=>s.put(titipan,'akhir'))}catch(e){/* tanpa titipan alat tetap jalan */}}
function lanjutkan(){const a=titipan;pulih=true;versi=a.versi;isContoh=a.isContoh;video=new Blob([a.buf],{type:a.tipe});urlVideo=URL.createObjectURL(video);$('masih').hidden=true;$('sudah').hidden=true;pasangHarga();tanyaYakin(false);ke(a.tahap)}
async function cekTitipan(){try{const a=await simpanan('readonly',s=>s.get('akhir'));if(!a)return;const umur=Date.now()-a.t;
  if(umur>864e5){await simpanan('readwrite',s=>s.delete('akhir'));return}
  if(semua||$('l1').hidden)return;titipan=a;if(umur<36e5&&!a.unduh)lanjutkan();else $('masih').hidden=false}catch(e){}}
$('lanjutkan').onclick=lanjutkan;
$('baru').onclick=async()=>{try{await simpanan('readwrite',s=>s.delete('akhir'))}catch(e){}location.reload()};
// Sebelum download, ditanya sekali lagi dengan QRIS yang masih tampil
const teksBayar=['',$('teksbayar').textContent];
function pasangHarga(){teksBayar[0]='Sawer minimal '+HARGA[versi]+' untuk download video'+(versi==='kendaraan'?' versi kendaraan':'')}
pasangHarga();
function tanyaYakin(y){$('judulbayar').textContent=y?'Yakin sudah kirim sawer???':teksBayar[0];
  $('teksbayar').textContent=y?'Download hanya untuk yang sudah kirim sawer minimal '+HARGA[versi]+'. Kalau belum, scan QRIS ini dulu.':teksBayar[1];
  $('sudahbayar').hidden=y;$('yakin').hidden=!y;$('lihatlagi').hidden=y||pulih;$('baru').hidden=!pulih;if(y||!$('l5').hidden){scrollTo(0,0);$('judulbayar').focus({preventScroll:true})}}
$('sudahbayar').onclick=()=>{if(!isContoh)catat('sudah_bayar');tanyaYakin(true)};
// iPhone: simpan lewat menu Bagikan, karena download biasa sering tidak menyimpan apa-apa di sana
const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
let bisaBagi=false;try{bisaBagi=!!(navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.mp4',{type:'video/mp4'})]}))}catch(e){}
const namaVideo=()=>pulih?titipan.nama:'jejak-'+$('tahun').value+(versi==='kendaraan'?'-kendaraan':'')+'.'+(video.type.includes('webm')?'webm':'mp4');
const ulang=ios?'Kalau tetap tidak ada, buka remisek.my.id/jejak di Safari dan buat lagi videonya. Sawermu tetap berlaku, tidak perlu bayar lagi.':'Kalau tidak ada, buka remisek.my.id/jejak di Chrome dan buat lagi videonya. Sawermu tetap berlaku, tidak perlu bayar lagi.';
function kabar(judul,isi){$('sudah').innerHTML='<b></b><br><span></span>';$('sudah').firstChild.textContent=judul;$('sudah').lastChild.textContent=isi;$('sudah').hidden=false;$('sudah').scrollIntoView({behavior:'smooth',block:'nearest'})}
$('yakin').addEventListener('click',()=>titip({tahap:6}));
function unduh(){titip({unduh:true});if(!isContoh)catat('download');const a=document.createElement('a');a.href=urlVideo;a.download=namaVideo();document.body.append(a);a.click();a.remove();
  kabar(ios?'Cek aplikasi File, folder Download.':'Cek folder Download atau galeri HP-mu.',(ios&&bisaBagi?'Kalau videonya tidak ada, tekan Simpan ke galeri. ':'')+ulang)}
async function bagikan(){titip({unduh:true});if(!isContoh)catat('download');
  try{await navigator.share({files:[new File([video],namaVideo(),{type:video.type})]});
    if(ios)kabar('Cek aplikasi Foto.','Videonya ada di sana kalau tadi kamu pilih Simpan Video. Kalau belum, tekan Simpan ke galeri lagi. '+ulang)}
  catch(e){if(e.name==='AbortError'){if(ios)kabar('Videonya belum tersimpan.','Tekan Simpan ke galeri lagi, lalu pilih Simpan Video.')}
    else kabar('Menu Bagikan tidak bisa dibuka.','Coba tombol '+(ios?'Download sebagai file. ':'Download video. ')+ulang)}}
if(ios&&bisaBagi){$('simpan').textContent='Simpan ke galeri';$('bagi').textContent='Download sebagai file';$('petunjuksimpan').hidden=false;$('simpan').onclick=bagikan;$('bagi').onclick=unduh}
else{$('simpan').onclick=unduh;$('bagi').onclick=bagikan}
$('bagi').hidden=!bisaBagi;
{const c=$('nol').cloneNode(true);c.removeAttribute('id');document.querySelector('#l1 details').before(c)} // panduan yang sama di langkah 1
pilihHp(ios?'iphone':'android');
if(/TikTok|musical_ly|BytedanceWebview|trill|Instagram|FBAN|FBAV|Threads|Barcelona|GSA\//i.test(ua)){if(ios){$('pindah').textContent='Buka di Safari dulu.';$('pindahke').textContent='Safari'}$('dalamapp').hidden=false;catat('buka_dalam_app')}
$('salin').onclick=async()=>{try{await navigator.clipboard.writeText('https://remisek.my.id/jejak');$('salin').textContent='Tersalin'}catch(e){$('salin').textContent='remisek.my.id/jejak'}};
demo();
cekTitipan();
catat('buka');
