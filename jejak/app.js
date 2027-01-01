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
  const P=[],L=[];let D=P;const tambah=(v,t)=>{const p=titik(v);t=typeof t==='number'?t:Date.parse(t);if(p&&t&&(p[0]||p[1]))D.push({lat:p[0],lon:p[1],t})};
  const seg=s=>{
    const t0=Date.parse(s.startTime);
    if(s.timelinePath)for(const q of s.timelinePath)
      tambah(q.point,q.time||t0+(+q.durationMinutesOffsetFromStartTime||0)*6e4);
    if(s.activity){tambah(s.activity.start,s.startTime);tambah(s.activity.end,s.endTime)}
    if(s.visit){const l=s.visit.topCandidate&&s.visit.topCandidate.placeLocation;tambah(l,s.startTime);tambah(l,s.endTime)}};
  const obj=o=>{const a=o.activitySegment,v=o.placeVisit;
    if(a&&a.duration){tambah(a.startLocation,a.duration.startTimestamp);
      const w=(a.simplifiedRawPath&&a.simplifiedRawPath.points)||[];for(const q of w)tambah({latitudeE7:q.latE7,longitudeE7:q.lngE7},q.timestamp);
      tambah(a.endLocation,a.duration.endTimestamp)}
    if(v&&v.duration){tambah(v.location,v.duration.startTimestamp);tambah(v.location,v.duration.endTimestamp)}};
  // Records.json bisa berisi jutaan titik: titik yang diam di tempat (di bawah 30 m) tidak disimpan
  const loc=l=>{D=L;const n=L.length;tambah(l,l.timestamp||+l.timestampMs);D=P;if(L.length>n&&n&&jarak(L[n-1],L[n])<.03)L.pop()};
  const raw=o=>{const p=o.position;if(p)tambah(p.LatLng||p.latLng,p.timestamp)};
  return{jenis:{'':seg,semanticSegments:seg,timelineObjects:obj,locations:loc},mentah:{rawSignals:raw},hasil:()=>(P.length?P:L).sort((a,b)=>a.t-b.t)}}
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
function namaTujuan(p){let b=null,n=1e9;const a=Math.floor(p.lat*4),c=Math.floor(p.lon*4);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const q of GRID.get((a+i)+','+(c+j))||[]){const d=jarak(p,q),v=d-(q.r===3?7:q.r===2?4:0);if(d<25&&v<n){n=v;b=q}}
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
    g.hari.push(t);g.km+=t.km;g.t1=ujung[i].t;for(const p of t.pts){const d=jarak(g.dari,p);if(d>g.dj){g.dj=d;g.jauh=p}}});
  for(const j of J){j.nama=namaTujuan(j.jauh);j.kali=1}
  let D=J;
  if(J.length>BARIS){const m=new Map();for(const j of J){const a=m.get(j.nama);if(a){a.km+=j.km;a.kali++;a.hari.push(...j.hari)}else m.set(j.nama,{...j,hari:[...j.hari]})}D=[...m.values()]}
  const pilih=new Set([...D].sort((a,b)=>b.km-a.km).slice(0,BARIS)),ada=D.filter(j=>pilih.has(j)),sisa=D.filter(j=>!pilih.has(j));
  for(const j of sisa)for(const t of j.hari)t.warna=PUDAR;
  const tgl=j=>{if(j.kali>1)return j.kali+' kali';const a=new Date(j.t0),b=new Date(j.t1),A=a.getDate()+' '+BULAN[a.getMonth()],B=b.getDate()+' '+BULAN[b.getMonth()];
    return A===B?A:a.getMonth()===b.getMonth()?a.getDate()+'\u2013'+B:A+' \u2013 '+B};
  const baris=ada.map((j,i)=>{const w=WARNA[i%WARNA.length];for(const t of j.hari)t.warna=w;return{warna:w,nama:j.nama,ket:tgl(j),km:j.km}});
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
    t.pts.forEach((p,j)=>{const x=(p.x-ox)*U,y=(p.y-oy)*U;if(!j)g.moveTo(x,y);else if(j===t.pts.length-1||Math.hypot(x-lx,y-ly)>6)g.lineTo(x,y);else return;lx=x;ly=y});t.path=g});
  // tempat yang dilewati dan kapan
  const lewat=new Map(),besar=new Set();
  trips.forEach((t,i)=>t.pts.forEach((p,j)=>{const cek=(la,lo,d)=>{const q=dekat(la,lo,4.5);if(q&&!lewat.has(q))lewat.set(q,[i,d])};
    cek(p.lat,p.lon,p.d);const q=t.pts[j-1];if(q){const g=p.d-q.d;if(g>3&&g<40)for(let s=3;s<g;s+=3)cek(q.lat+(p.lat-q.lat)*s/g,q.lon+(p.lon-q.lon)*s/g,q.d+s)}}));
  const m=.0006;for(const p of TEMPAT){if(p.r<3)continue;if(p.x>X0-.02&&p.x<X1+.02&&p.y>Y0-.03&&p.y<Y1+.03)besar.add(p)}
  const calon=[...new Set([...lewat.keys(),...besar])].sort((a,b)=>b.r-a.r||(lewat.has(b)-lewat.has(a))||a.i-b.i).slice(0,500);
  return{trips,N,f0,fj,kep,C,maks,ks,ox,oy,U,total,lewat,calon,opsi,rk,nama:'',tempo:-99,alfa:new Map()}}

/* ---------- Menggambar satu frame ---------- */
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
  g.setTransform(1,0,0,1,0,0);
  const X=x=>(x-c.x)*c.s+W/2,Y=y=>(y-c.y)*c.s+CY,hx=X(k.x),hy=Y(k.y);
  if(!selesai&&f>=R.f0){g.beginPath();g.moveTo(X(t.pts[0].x),Y(t.pts[0].y));for(let i=1;i<=k.lo;i++)g.lineTo(X(t.pts[i].x),Y(t.pts[i].y));g.lineTo(hx,hy);
    g.strokeStyle=t.warna;for(const[w,a]of garis){g.lineWidth=w;g.globalAlpha=a;g.stroke()}}
  g.globalAlpha=1;
  const teks=(s,x,y,font,al,warna,garis)=>{g.font=font;g.textAlign=al;g.lineJoin='round';g.lineWidth=garis||6;g.strokeStyle='rgba(0,14,14,.62)';g.strokeText(s,x,y);g.fillStyle=warna||'#fff';g.fillText(s,x,y)};
  // nama tempat
  const kotak=[[60,110,660,325],[0,H-70,W,H]];if(!selesai)kotak.push([hx-14,hy-14,hx+14,hy+14]);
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
  if(!selesai){g.globalAlpha=.35;g.fillStyle=t.warna;g.beginPath();g.arc(hx,hy,17+2*Math.sin(f/5),0,7);g.fill();g.globalAlpha=1;g.fillStyle='#fff';g.beginPath();g.arc(hx,hy,8,0,7);g.fill();
    if(f>=R.f0&&(t.b-t.a)*R.fj>=12&&!R.opsi.polos)teks('+'+km(k.d)+' km',hx+(hx>W-190?-18:18),hy-14,F(900,26),hx>W-190?'right':'left')}
  if(R.opsi.polos)return;
  // judul dan penghitung
  if(f-R.tempo>=9||f<R.tempo){const q=dekat(k.lat,k.lon,40);if(q)R.nama=q.nama;R.tempo=f}
  const d=new Date(t.t),gr=g.createLinearGradient(0,0,0,360);gr.addColorStop(0,'rgba(0,16,14,.6)');gr.addColorStop(1,'rgba(0,16,14,0)');g.fillStyle=gr;g.fillRect(0,0,W,360);
  if(R.judul)teks(R.judul,W/2,150,F(700,28),'center');
  teks(km(selesai?R.total:k.km)+' km',W/2,238,F(900,88),'center','#fff',9);
  const g2=Math.max(0,Math.min(1,(f-R.f0-R.fj-24)/20));
  if(g2<1){g.globalAlpha=1-g2;teks((R.nama?R.nama+', ':'')+BULAN[d.getMonth()]+' '+d.getFullYear(),W/2,290,F(700,30),'center')}
  if(g2>0){g.globalAlpha=g2;teks(R.rk.jumlah+' perjalanan, '+R.lewat.size+' tempat',W/2,290,F(700,30),'center');
    const y0=R.rk.atas,gb=g.createLinearGradient(0,y0-90,0,y0+50);gb.addColorStop(0,'rgba(0,16,14,0)');gb.addColorStop(1,'rgba(0,16,14,.66)');g.fillStyle=gb;g.fillRect(0,y0-90,W,H-y0+90);
    // kolom km berhenti di x=622 supaya tidak tertutup tombol TikTok/Reels
    R.rk.baris.forEach((b,i)=>{const v=Math.max(0,Math.min(1,(f-R.f0-R.fj-30-i*4)/10));if(!v)return;const y=y0+40+i*TB;g.globalAlpha=v;
      g.fillStyle=b.warna;g.fillRect(48,y-17,24,17);teks(km(b.km)+' km',622,y,F(900,23),'right',b.warna,5);const lk=g.measureText(km(b.km)+' km').width;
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
  const K={jog:[-7.8014,110.3647],mgl:[-7.4706,110.2178],mun:[-7.5811,110.2928],sle:[-7.7156,110.3556],tem:[-7.32,110.18],won:[-7.3632,109.9027],kla:[-7.7058,110.6064],pra:[-7.75,110.4942],sol:[-7.5561,110.8317],wno:[-7.9656,110.6036],btl:[-7.8881,110.3289],par:[-8.02,110.33],sal:[-7.33,110.5],ung:[-7.13,110.41],smg:[-6.9931,110.4208],mdn:[-7.6298,111.5239],ngw:[-7.4,111.45],sby:[-7.2492,112.7508],mjk:[-7.47,112.43],pwt:[-7.4214,109.2344],kbm:[-7.67,109.65],ptr:[-7.72,110.0],bdg:[-6.9222,107.6069],tsk:[-7.3274,108.2207]};
  const rute=[[1,12,'jog sle mun mgl'],[1,20,'mgl mun sle jog btl par'],[2,8,'par btl jog pra kla sol'],[3,3,'sol kla pra jog wno'],[4,14,'wno jog sle mun mgl tem won'],[5,2,'won tem mgl sal ung smg'],[6,18,'smg ung sal sol'],[7,9,'sol ngw mdn mjk sby'],[8,17,'sby mjk mdn ngw sol kla jog'],[10,4,'jog ptr kbm pwt tsk bdg'],[11,22,'bdg tsk pwt kbm ptr jog'],[12,24,'jog pra kla']];
  const P=[];let s=7;const acak=()=>(s=(s*16807)%2147483647)/2147483647-.5;
  for(const[b,h,r]of rute){let t=new Date(2026,b-1,h,7).getTime();const a=r.split(' ').map(k=>K[k]);
    for(let i=0;i<a.length;i++){if(i){const n=Math.ceil(jarak({lat:a[i-1][0],lon:a[i-1][1]},{lat:a[i][0],lon:a[i][1]})/5),bx=acak()*.07,by=acak()*.07;
      for(let j=1;j<n;j++){const u=j/n,w=Math.sin(u*Math.PI);t+=36e4;P.push({lat:a[i-1][0]+(a[i][0]-a[i-1][0])*u+by*w+acak()*.007,lon:a[i-1][1]+(a[i][1]-a[i-1][1])*u+bx*w+acak()*.007,t})}}
      t+=36e4;P.push({lat:a[i][0],lon:a[i][1],t})}}
  return P}

/* ---------- Cuplikan di atas halaman ---------- */
let demoJalan=false;
async function demo(){
  try{await Promise.all([muatTempat(),document.fonts.load('900 20px Overpass'),document.fonts.load('700 20px Overpass')]);
    const R=rencana(susunTrip(contoh(),2026),{intro:.3,jalan:20,akhir:3,petakMaks:110,polos:true});await ambilSemua(R.ks);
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
let semua=null,video=null,urlVideo=null,isContoh=false,bangun=null;
function ke(n){if(n===3){$('atur').hidden=false;$('proses').hidden=true}document.querySelectorAll('.langkah').forEach(e=>e.hidden=e.id!=='l'+n);
  [...$('rel').children].forEach((e,i)=>{e.className=i+1<n?'lewat':i+1===n?'kini':'';i+1===n?e.setAttribute('aria-current','step'):e.removeAttribute('aria-current')});
  $('atas').hidden=n>2;if(n>2)demoJalan=false;scrollTo(0,0);const h=document.querySelector('#l'+n+' h2');if(h)h.focus({preventScroll:true})}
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
  const lapor=(a,s)=>{if(id!==kerja)return;$('isi').style.transform='scaleX('+a+')';$('persen').textContent=Math.round(a*100)+'%';if(s)$('status').textContent=s};
  try{
    await Promise.all([muatTempat(),document.fonts.load('900 20px Overpass'),document.fonts.load('700 20px Overpass'),document.fonts.load('400 20px Overpass')]);
    const th=+$('tahun').value,trips=susunTrip(semua,th);if(!trips.length)throw Error('kosong');
    $('atur').hidden=true;$('proses').hidden=false;lapor(0,'Mengambil peta satelit');scrollTo(0,0);await tunggu(30);if(id!==kerja)throw Error('batal');
    try{bangun=await navigator.wakeLock.request('screen')}catch(e){}
    const R=rencana(trips,{intro:1,jalan:Math.min(23,8+trips.length*1.1),akhir:7,petakMaks:340});R.judul=$('judul').value.trim();
    await ambilSemua(R.ks,a=>lapor(a*.3));if(id!==kerja)throw Error('batal');
    lapor(.3,'Menggambar perjalananmu');
    video=await rekam(R,$('kanvas'),a=>lapor(.3+a*.7),id);
    if(urlVideo)URL.revokeObjectURL(urlVideo);urlVideo=URL.createObjectURL(video);
    $('hasil').src=urlVideo;$('ringkas').textContent=km(R.total)+' km, '+R.rk.jumlah+' perjalanan, '+R.lewat.size+' tempat.';
    ke(4);if(!isContoh)catat('video_jadi')
  }catch(x){if(x.message!=='batal'&&id===kerja){console.error(x);if(!isContoh)catat('video_gagal');$('atur').hidden=false;$('proses').hidden=true;
    pesan('salah3',{kosong:'Tidak ada perjalanan lebih dari 1 km di tahun itu. Coba pilih tahun lain.',peta:'Peta satelit gagal dimuat. Cek internetmu, lalu tekan Buat video lagi.',peramban:'Browser ini belum bisa membuat video. Buka halaman ini di Chrome.'}[x.message]||'Video gagal dibuat di HP ini. Tutup aplikasi lain, lalu tekan Buat video lagi.')}}
  if(id===kerja)$('buat').disabled=false;if(bangun){bangun.release().catch(()=>{});bangun=null}};
// Sebelum download, ditanya sekali lagi dengan QRIS yang masih tampil
const teksBayar=[$('judulbayar').textContent,$('teksbayar').textContent];
function tanyaYakin(y){$('judulbayar').textContent=y?'Yakin sudah kirim sawer???':teksBayar[0];
  $('teksbayar').textContent=y?'Download hanya untuk yang sudah kirim sawer minimal Rp5.000. Kalau belum, scan QRIS ini dulu.':teksBayar[1];
  $('sudahbayar').hidden=y;$('yakin').hidden=!y;$('lihatlagi').hidden=y;if(y||!$('l5').hidden){scrollTo(0,0);$('judulbayar').focus({preventScroll:true})}}
$('sudahbayar').onclick=()=>{if(!isContoh)catat('sudah_bayar');tanyaYakin(true)};
$('hasil').oncontextmenu=e=>e.preventDefault();
$('lanjut').onclick=()=>{$('sudah').hidden=true;$('hasil').pause();tanyaYakin(false);ke(5);if(!isContoh)catat('qris')};
// iPhone: simpan lewat menu Bagikan, karena download biasa sering tidak menyimpan apa-apa di sana
const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
let bisaBagi=false;try{bisaBagi=!!(navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.mp4',{type:'video/mp4'})]}))}catch(e){}
const namaVideo=()=>'jejak-'+$('tahun').value+'.'+(video.type.includes('webm')?'webm':'mp4');
const ulang=ios?'Kalau tetap tidak ada, buka remisek.my.id/jejak di Safari dan buat lagi videonya. Sawermu tetap berlaku, tidak perlu bayar lagi.':'Kalau tidak ada, buka remisek.my.id/jejak di Chrome dan buat lagi videonya. Sawermu tetap berlaku, tidak perlu bayar lagi.';
function kabar(judul,isi){$('sudah').innerHTML='<b></b><br><span></span>';$('sudah').firstChild.textContent=judul;$('sudah').lastChild.textContent=isi;$('sudah').hidden=false;$('sudah').scrollIntoView({behavior:'smooth',block:'nearest'})}
function unduh(){if(!isContoh)catat('download');const a=document.createElement('a');a.href=urlVideo;a.download=namaVideo();document.body.append(a);a.click();a.remove();
  kabar(ios?'Cek aplikasi File, folder Download.':'Cek folder Download atau galeri HP-mu.',(ios&&bisaBagi?'Kalau videonya tidak ada, tekan Simpan ke galeri. ':'')+ulang)}
async function bagikan(){if(!isContoh)catat('download');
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
catat('buka');
