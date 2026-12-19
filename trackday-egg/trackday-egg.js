{   /* BUILD STAMP: on EVERY code change set BUILD_STAMP to the current local time (YYYY-MM-DD HH:MM:SS, Australia/Hobart).
       If no clock is available set BUILD_STAMP = 'unknown' and increment BUILD_VERSION; with a clock set BUILD_VERSION = null. (tools/stamp.py does it.)
       This file is loaded separately from index.html (and can be cached separately), so it has its own pair; it reports to the page footer through addBuild(). */
    const BUILD_STAMP   = '2026-12-20 07:42:13'; // BUILD_STAMP
    const BUILD_VERSION = null;                  // BUILD_VERSION
    const BUILD_NOTE    = 'AI had no clock access — version bumped.';
    try { if (window.addBuild) window.addBuild('trackday-egg.js', BUILD_STAMP, BUILD_VERSION, BUILD_NOTE); } catch (e) { console.debug(e); }
}
/* =====================================================================================================
   TRACK DAY RACE EASTER EGG (optional). Lives OUTSIDE index.html, in ./trackday-egg/trackday-egg.js (this one file).
   The app runs normally without it; the loader in index.html ("EGG-HOOK:BEGIN loader", loadTrackDay) just skips it.
   GENERATED FILE: scripts/build_egg.py splices code taken verbatim from "Track Day 3D" (PBF track finder, car model,
   race simulation) into trackday-egg.template.js. Edit the template or the build script, not this file.

   What it does: tracks (highway=raceway, or leisure=track with a motor sport tag) come from the .osm.pbf the person loads
   (Earth3D tab, or the button in this egg's panel, Alt+Shift+R). When a track is in view and the map or camera is zoomed in
   past the start zoom, ten cars (two on a drag strip) race it. Only ONE race at a time (the track nearest the screen centre).
   The cars stay on the finish line until the track leaves the view (or you zoom out); coming back starts a new race.
   Works in 2D (Leaflet) and in 3D (Earth3D, free and flat): the cars are always drawn TRUE SCALE (a car is about 5.2 m long).

   Needs window.AE_EGG_HOST: map, showToast, getElevation(lat,lng). Optional: window.Earth3D.overlay (3D scene hook).
   three.js r128 is shared with earth3d.js (window.THREE) or loaded from a CDN (window.AE_THREE_URL overrides).
   ===================================================================================================== */
(function () {
'use strict';
const AEH = window.AE_EGG_HOST;
if (!AEH || !AEH.map || !window.L || /[?&](egg|race)=0\b/.test(location.search)) return;
const { map, showToast } = AEH;
const D2R = Math.PI / 180;
let T = null;                                   // three.js, set by loadThree()
const td = new TextDecoder();

/* ===================================== Track Day 3D code (verbatim) ===================================== */
const DS=1,hyp=Math.hypot,wrap=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};

const zz = n => n % 2 ? -(n + 1) / 2 : n / 2;
function walk(b, p, e, cb) {
  while (p < e) {
    let t = 0, m = 1, c;
    do { c = b[p++]; t += (c & 127) * m; m *= 128; } while (c & 128);
    const f = t >>> 3, w = t & 7;
    if (w === 0) { let x = 0; m = 1; do { c = b[p++]; x += (c & 127) * m; m *= 128; } while (c & 128); cb(f, x, 0, 0); }
    else if (w === 2) { let l = 0; m = 1; do { c = b[p++]; l += (c & 127) * m; m *= 128; } while (c & 128); cb(f, null, p, l); p += l; }
    else if (w === 1) p += 8; else if (w === 5) p += 4; else throw new Error('Unexpected data. Is this an .osm.pbf file?');
  }
}
function pk(b, s, l) {
  const o = []; let p = s; const e = s + l;
  while (p < e) { let x = 0, m = 1, c; do { c = b[p++]; x += (c & 127) * m; m *= 128; } while (c & 128); o.push(x); }
  return o;
}
async function inflate(u8) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unzip the file. Use a current Chrome, Edge, Firefox or Safari.');
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function readBlob(f, off) {
  const hl = new DataView(await f.slice(off, off + 4).arrayBuffer()).getUint32(0);
  const hb = new Uint8Array(await f.slice(off + 4, off + 4 + hl).arrayBuffer());
  let type = '', ds = 0;
  walk(hb, 0, hb.length, (k, v, s, l) => { if (k === 1) type = td.decode(hb.subarray(s, s + l)); else if (k === 3) ds = v; });
  const next = off + 4 + hl + ds;
  if (type !== 'OSMData') return {type, next};
  const bb = new Uint8Array(await f.slice(off + 4 + hl, next).arrayBuffer());
  let raw = null, z = null;
  walk(bb, 0, bb.length, (k, v, s, l) => { if (k === 1) raw = bb.subarray(s, s + l); else if (k === 3) z = bb.subarray(s, s + l); });
  return {type, next, data: raw || await inflate(z)};
}
function parseBlock(b) {
  const o = {g:[], gran:100, lo:0, la:0, st:null};
  walk(b, 0, b.length, (f, v, s, l) => {
    if (f === 1) o.st = [s, l]; else if (f === 2) o.g.push([s, l]);
    else if (f === 17) o.gran = v; else if (f === 19) o.la = v; else if (f === 20) o.lo = v;
  });
  return o;
}
function strTable(b, st) {
  const a = []; walk(b, st[0], st[0] + st[1], (f, v, s, l) => { if (f === 1) a.push(td.decode(b.subarray(s, s + l))); });
  return a;
}
const lower = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
const tick = () => new Promise(r => setTimeout(r));


const KEEP=new Set(['highway','leisure','sport','name']), SP=/(motor|kart|speedway|drag|rally)/;
const isTrack=t=>t.highway==='raceway'||(t.leisure==='track'&&SP.test(t.sport||''));
async function processPBF(f,prog){
  const ways=[],ids=[],nb=[];let off=0,n=0;
  while(off<f.size){
    const r=await readBlob(f,off),start=off;off=r.next;if(r.type!=='OSMData')continue;
    const d=r.data,o=parseBlock(d);let st=null,hn=false;
    for(const [s,l] of o.g)walk(d,s,s+l,(k,v,ps,pl)=>{
      if(k===1||k===2)hn=true;else if(k===3){
        let ks,vs,rf;walk(d,ps,ps+pl,(q,x,s2,l2)=>{if(q===2)ks=pk(d,s2,l2);else if(q===3)vs=pk(d,s2,l2);else if(q===8)rf=pk(d,s2,l2)});
        if(!ks||!rf||rf.length<2)return;st=st||strTable(d,o.st);const t={};
        for(let i=0;i<ks.length;i++){const k2=st[ks[i]];if(KEEP.has(k2))t[k2]=st[vs[i]]}
        if(!isTrack(t))return;const full={};for(let i=0;i<ks.length;i++)full[st[ks[i]]]=st[vs[i]];let a=0;const refs=rf.map(x=>a+=zz(x));for(const q of refs)ids.push(q);ways.push([refs,full]);
      }});
    if(hn)nb.push(start);
    if(++n%8===0){prog(off/f.size*60,'Scanning for race tracks… '+ways.length+' found');await tick()}
  }
  if(!ways.length)return [];
  const need=Float64Array.from(ids).sort();let u=0;
  for(let i=0;i<need.length;i++)if(!i||need[i]!==need[i-1])need[u++]=need[i];
  const nd=need.subarray(0,u),cx=new Float64Array(u),cy=new Float64Array(u),has=new Uint8Array(u);
  for(let b=0;b<nb.length;b++){
    const r=await readBlob(f,nb[b]),d=r.data,o=parseBlock(d);
    for(const [s,l] of o.g)walk(d,s,s+l,(k,v,ps,pl)=>{
      if(k!==2)return;let I,A,O;
      walk(d,ps,ps+pl,(q,x,s2,l2)=>{if(q===1)I=[s2,l2];else if(q===8)A=[s2,l2];else if(q===9)O=[s2,l2]});
      let a=0;const idv=pk(d,I[0],I[1]).map(x=>a+=zz(x));let j=lower(nd,idv[0]);
      if(j>=u||nd[j]>idv[idv.length-1])return;
      const la=pk(d,A[0],A[1]),lo=pk(d,O[0],O[1]);let y=0,x=0;
      for(let i=0;i<idv.length;i++){y+=zz(la[i]);x+=zz(lo[i]);while(j<u&&nd[j]<idv[i])j++;
        if(j<u&&nd[j]===idv[i]){cx[j]=1e-9*(o.lo+o.gran*x);cy[j]=1e-9*(o.la+o.gran*y);has[j]=1}}
    });
    if(b%8===0){prog(60+b/nb.length*35,'Reading coordinates…');await tick()}
  }
  const W=[];
  for(const [refs,t] of ways){const p=[];for(const q of refs){const j=lower(nd,q);if(j<u&&nd[j]===q&&has[j])p.push([q,cx[j],cy[j]])}if(p.length>=2)W.push({p,t})}
  prog(97,'Finding the longest route…');await tick();
  return analyse(W);
}
/* ---------- track analysis ---------- */
function analyse(W){
  // components by shared nodes
  const par=W.map((_,i)=>i),find=i=>par[i]===i?i:(par[i]=find(par[i])),seen=new Map();
  W.forEach((w,i)=>w.p.forEach(q=>{const j=seen.get(q[0]);if(j===undefined)seen.set(q[0],i);else par[find(i)]=find(j)}));
  const comps=new Map();W.forEach((w,i)=>{const r=find(i);(comps.get(r)||comps.set(r,[]).get(r)).push(w)});
  let cl=[...comps.values()].map(ws=>{const b=[1e9,1e9,-1e9,-1e9];ws.forEach(w=>w.p.forEach(q=>{b[0]=Math.min(b[0],q[1]);b[1]=Math.min(b[1],q[2]);b[2]=Math.max(b[2],q[1]);b[3]=Math.max(b[3],q[2])}));return{ws,b,comps:[ws]}});
  const E=.0012,ov=(a,b)=>a.b[0]-E<b.b[2]&&b.b[0]-E<a.b[2]&&a.b[1]-E<b.b[3]&&b.b[1]-E<a.b[3];
  for(let ch=true;ch;){ch=false;for(let i=0;i<cl.length&&!ch;i++)for(let j=i+1;j<cl.length;j++)if(ov(cl[i],cl[j])){const a=cl[i],b=cl[j];a.ws=a.ws.concat(b.ws);a.comps=a.comps.concat(b.comps);a.b=[Math.min(a.b[0],b.b[0]),Math.min(a.b[1],b.b[1]),Math.max(a.b[2],b.b[2]),Math.max(a.b[3],b.b[3])];cl.splice(j,1);ch=true;break}}
  const out=[];
  for(const c of cl){
    const lat0=(c.b[1]+c.b[3])/2,lon0=(c.b[0]+c.b[2])/2,kx=111320*Math.cos(lat0*Math.PI/180);
    let best=null;
    for(const ws of c.comps){const r=longest(ws,lon0,lat0,kx);if(r&&(!best||r.len>best.len))best=r}
    if(!best||best.len<100)continue;
    const nm=c.ws.map(w=>w.t.name).find(n=>n&&!/pit/i.test(n))||c.ws.map(w=>w.t.name).find(Boolean),sp=c.ws.map(w=>(w.t.sport||'')+' '+(w.t.name||'')).join(' ');
    const rt=best.pts,chord=Math.hypot(rt[0][0]-rt[rt.length-1][0],rt[0][1]-rt[rt.length-1][1]);
    const closed=best.closed,drag=/drag/i.test(sp)||(!closed&&chord/best.len>.92&&best.len>120&&best.len<2000);
    const extras=c.ws.map(w=>w.p.map(q=>[(q[1]-lon0)*kx,-(q[2]-lat0)*110574]));
    out.push({name:nm||'Unnamed track',type:closed?'circuit':drag?'drag':'sprint',len:best.len,closed,route:rt,extras,lat:lat0,lon:lon0,
      info:{ways:c.ws.length,components:c.comps.length,chord:Math.round(chord),straightness:+(chord/best.len).toFixed(3),dragTag:/drag/i.test(sp),closed},raw:c.ws.map(w=>({tags:w.t,nodes:w.p}))});
  }
  return out.sort((a,b)=>b.len-a.len);
}
const isPit=w=>w.t.service||/pit/i.test(w.t.name||'');
function closedWay(ws,lon0,lat0,kx){let bc=null;for(const w of ws){const p=w.p;if(p.length<10)continue;const m=p.map(q=>[(q[1]-lon0)*kx,-(q[2]-lat0)*110574]);
  if(p[0][0]!==p[p.length-1][0]&&hyp(m[0][0]-m[m.length-1][0],m[0][1]-m[m.length-1][1])>5)continue;let L=0;for(let i=1;i<m.length;i++)L+=hyp(m[i][0]-m[i-1][0],m[i][1]-m[i-1][1]);if(!bc||L>bc.len)bc={pts:m.slice(0,-1),len:L}}return bc}
function longest(ws,lon0,lat0,kx){const keep=ws.filter(w=>!isPit(w)),a=route0(keep.length?keep:ws,lon0,lat0,kx);if(!keep.length||keep.length===ws.length)return a;
  const b=route0(ws,lon0,lat0,kx);return a&&(!b||a.len>=.6*b.len)?a:b}
function route0(ws,lon0,lat0,kx){
  const idx=new Map(),P=[],ed=[];
  const ENDS=[],nid=(q,end)=>{let i=idx.get(q[0]);if(i===undefined){const pt=[(q[1]-lon0)*kx,-(q[2]-lat0)*110574];if(end)for(const j of ENDS)if(hyp(P[j][0]-pt[0],P[j][1]-pt[1])<3){idx.set(q[0],j);return j}i=P.length;idx.set(q[0],i);P.push(pt);if(end)ENDS.push(i)}return i};
  for(const w of ws){for(let i=1;i<w.p.length;i++){const a=nid(w.p[i-1],i===1),b=nid(w.p[i],i===w.p.length-1);if(a!==b)ed.push([a,b,Math.hypot(P[a][0]-P[b][0],P[a][1]-P[b][1])])}}
  if(!ed.length)return null;
  const adj=P.map(()=>[]);ed.forEach((e,i)=>{adj[e[0]].push(i);adj[e[1]].push(i)});
  let J=P.map((_,i)=>i).filter(i=>adj[i].length!==2);if(!J.length)J=[ed[0][0]];
  const isJ=new Set(J),usedE=new Uint8Array(ed.length),ch=[],cadj=new Map(J.map(j=>[j,[]]));
  for(const j of J)for(const e0 of adj[j]){
    if(usedE[e0])continue;let e=e0,cur=j,len=0;const pts=[P[j]];
    for(;;){usedE[e]=1;const nx=ed[e][0]===cur?ed[e][1]:ed[e][0];len+=ed[e][2];pts.push(P[nx]);cur=nx;if(isJ.has(cur))break;const ne=adj[cur].find(x=>!usedE[x]);if(ne===undefined)break;e=ne}
    const id=ch.length;ch.push({a:j,b:cur,len,pts});cadj.get(j).push(id);if(!cadj.has(cur))cadj.set(cur,[]);cadj.get(cur).push(id);
  }
  let best={len:0,path:[]},bestC={len:0,path:[]},steps=0,start=null;const used=new Uint8Array(ch.length),path=[],vis=new Set();
  const dfs=(node,len)=>{
    if(len>best.len)best={len,path:path.slice()};if(++steps>300000)return;
    for(const id of cadj.get(node)||[]){if(used[id])continue;const c=ch[id],fw=c.a===node,nx=fw?c.b:c.a;if(nx===start){const L=len+c.len;if(L>bestC.len)bestC={len:L,path:path.concat([[id,fw]])};continue}if(vis.has(nx))continue;used[id]=1;vis.add(nx);path.push([id,fw]);dfs(nx,len+c.len);path.pop();vis.delete(nx);used[id]=0;if(steps>300000)return}
  };
  for(const j of J){start=j;vis.clear();vis.add(j);dfs(j,0);if(steps>300000)break}
  if(bestC.len>=.75*best.len)best=bestC;
  const bc=closedWay(ws,lon0,lat0,kx);if(bc&&bc.len>=300&&bc.len>=.6*best.len)return{pts:bc.pts,len:bc.len,closed:true};
  let pts=[];for(const [id,fw] of best.path){const p=fw?ch[id].pts:ch[id].pts.slice().reverse();pts=pts.length?pts.concat(p.slice(1)):p.slice()}
  if(pts.length<2)return null;
  const a=pts[0],z=pts[pts.length-1],closed=Math.hypot(a[0]-z[0],a[1]-z[1])<40&&best.len>300;
  if(closed&&pts.length>3&&Math.hypot(a[0]-z[0],a[1]-z[1])<5)pts.pop();
  return{pts,len:best.len,closed};
}
/* ---------- demo tracks ---------- */

function chaikin(p,closed,n=2){for(let k=0;k<n;k++){const o=[],m=p.length,e=closed?m:m-1;if(!closed)o.push(p[0]);
  for(let i=0;i<e;i++){const a=p[i],b=p[(i+1)%m];o.push([.75*a[0]+.25*b[0],.75*a[1]+.25*b[1]],[.25*a[0]+.75*b[0],.25*a[1]+.75*b[1]])}
  if(!closed)o.push(p[m-1]);p=o}return p}
function resample(p,closed){const q=closed?p.concat([p[0]]):p,L=[0];for(let i=1;i<q.length;i++)L.push(L[i-1]+hyp(q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]));
  const tot=L[L.length-1],n=Math.max(4,Math.round(tot/DS)),o=[];let j=1;
  for(let k=0;k<=(closed?n-1:n);k++){const d=k*tot/n;while(j<q.length-1&&L[j]<d)j++;const t=(d-L[j-1])/((L[j]-L[j-1])||1);o.push([q[j-1][0]+(q[j][0]-q[j-1][0])*t,q[j-1][1]+(q[j][1]-q[j-1][1])*t])}
  return o}
const at=(p,i,c)=>c?p[(i%p.length+p.length)%p.length]:p[Math.max(0,Math.min(p.length-1,i))];
function head(p,i,c,s=2){const a=at(p,i-s,c),b=at(p,i+s,c);return Math.atan2(b[0]-a[0],b[1]-a[1])}
function gridLine(p,h,W,mat){const lx=Math.cos(h),lz=-Math.sin(h),fx=Math.sin(h),fz=Math.cos(h),y=.1+ELV(p[0],p[1]),hw=W/2,hl=.8;
  const P=[[-hw,-hl],[hw,-hl],[hw,hl],[-hw,hl]].map(([a,b])=>{const x=p[0]+lx*a+fx*b,z=p[1]+lz*a+fz*b;return[x,.1+ELV(x,z),z]}),g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(P.flat(),3));g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));g.setIndex([0,2,1,0,3,2]);g.computeVertexNormals();return new T.Mesh(g,mat)}
function rotateStart(b){const n=b.length,st=[];let best=0,bl=0,run=0,s0=0;
  for(let i=0;i<n;i++)st.push(Math.abs(wrap(head(b,i+2,true,2)-head(b,i-2,true,2)))<.012?1:0);
  for(let i=0;i<2*n;i++){if(st[i%n]){if(!run)s0=i%n;run++;if(run>bl&&run<=n){bl=run;best=s0}}else run=0}
  return bl>=30?b.slice(best).concat(b.slice(0,best)):b}
function offsetPath(p,c,off){return resample(p.map((q,i)=>{const h=head(p,i,c,4);return[q[0]+Math.cos(h)*off,q[1]-Math.sin(h)*off]}),c)}
function ribbon(p,c,w,y,mat){const n=p.length,pos=[],idx=[];
  for(let i=0;i<n;i++){const h=head(p,i,c,1),lx=Math.cos(h)*w/2,lz=-Math.sin(h)*w/2;pos.push(p[i][0]+lx,y+ELV(p[i][0]+lx,p[i][1]+lz),p[i][1]+lz,p[i][0]-lx,y+ELV(p[i][0]-lx,p[i][1]-lz),p[i][1]-lz)}
  for(let i=0;i<(c?n:n-1);i++){const a=2*i,b=2*((i+1)%n);idx.push(a,a+1,b,b,a+1,b+1)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  const m=new T.Mesh(g,mat);m.receiveShadow=true;return m}

function buildRIV() {
const RIV=(()=>{
/*GEO-START*/
const GEO = (() => {
  const lerp = (a, b, t) => a + (b - a) * t, clamp01 = t => Math.max(0, Math.min(1, t));
  function interp(pts, z) {
    if (z <= pts[0][0]) return pts[0][1];
    for (let k = 1; k < pts.length; k++) if (z <= pts[k][0]) {
      const d = pts[k][0] - pts[k - 1][0]; return d < 1e-9 ? pts[k][1] : lerp(pts[k - 1][1], pts[k][1], (z - pts[k - 1][0]) / d);
    }
    return pts[pts.length - 1][1];
  }
  // Plan half-widths (front reference: body 1.05, beltline 0.86, roof 0.61) - calibrated to the drawings, length 5.2 m
  const BODY_PLAN = [[-2.62, .96], [-2.42, 1.02], [-2.0, 1.05], [1.9, 1.05], [2.3, 1.0], [2.5, .92], [2.62, .88]];
  const CAB_PLAN = [[-1.9, .85], [-1.2, .86], [.4, .86], [.95, .84]];
  const tbBody = y => 1 - .165 * clamp01((y - .80) / .30);   // body sides lean in above 0.80
  const tbCab = y => 1 - .29 * clamp01((y - 1.06) / .49);    // cabin tumblehome
  const bodyX = (z, y) => interp(BODY_PLAN, z) * tbBody(y);
  const cabX = (z, y) => interp(CAB_PLAN, z) * tbCab(y);
  // wheels and arches (side reference: axles at z = +/-1.48, tyre radius 0.39, arch top 0.85)
  const WZ = 1.48, WY = .39, WR = .39, AA = .47, AB = .46;
  const ell = (cz, t) => [cz + AA * Math.cos(t), WY + AB * Math.sin(t)];
  const thF = y => Math.asin((y - WY) / AB), thR = y => Math.PI - thF(y);
  function arc(cz, t0, t1, n) { const o = []; for (let i = 0; i <= n; i++) o.push(ell(cz, lerp(t0, t1, i / n))); return o; }
  // Each piece = bottom chain B and top chain T, both [z, y] with z increasing (side profile, front = +Z)
  const upperTop = [[-2.60, .98], [-2.56, 1.03], [-2.45, 1.07], [-1.84, 1.12], [.86, 1.06], [1.4, .97], [2.0, .86], [2.38, .80], [2.46, .72], [2.48, .62]];
  const PIECES = {
    upper: { B: [[-2.60, .69], ...arc(-WZ, thR(.69), thF(.55), 12), ...arc(WZ, thR(.55), thF(.57), 14), [2.48, .57]], T: upperTop },
    lowerFront: { B: [...arc(WZ, thF(.57), 0, 4), [1.96, .14], [2.55, .14], [2.605, .25]], T: [ell(WZ, thF(.57)), [2.56, .57], [2.605, .52]] },
    lowerMid: { B: [...arc(-WZ, thF(.55), 0, 4), [-1.00, .14], [1.00, .14], ...arc(WZ, Math.PI, thR(.55), 4)], T: [ell(-WZ, thF(.55)), ell(WZ, thR(.55))] },
    lowerRear: { B: [[-2.60, .42], [-2.55, .37], [-1.96, .37], ...arc(-WZ, Math.PI, thR(.69), 6)], T: [[-2.60, .69], ell(-WZ, thR(.69))] },
    cabin: { B: [[-1.85, 1.02], [.92, 1.02]], T: [[-1.85, 1.11], [-1.18, 1.51], [-1.05, 1.55], [.05, 1.55], [.17, 1.51], [.86, 1.07], [.92, 1.03]] }
  };
  const topY = z => interp(upperTop, z);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // push a triangle into a soup, wound so its normal agrees with ref
  function tri(soup, a, b, c, ref, ua, ub, uc) {
    const n = cross(sub(b, a), sub(c, a));
    if (Math.hypot(n[0], n[1], n[2]) < 1e-12) return;
    if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; }
    soup.pos.push(...a, ...b, ...c);
    if (ua) soup.uv.push(...ua, ...ub, ...uc);
  }
  const quad = (s, p00, p10, p11, p01, ref, uv) => { tri(s, p00, p10, p11, ref, uv && uv[0], uv && uv[1], uv && uv[2]); tri(s, p00, p11, p01, ref, uv && uv[0], uv && uv[2], uv && uv[3]); };
  // extrude a side profile across X with plan taper and tumblehome; materials chosen per face family
  function columnExtrude(B, T, xFn, mat, o = {}) {
    const N = o.rows || 6, step = o.step || .2;
    const z0 = Math.max(B[0][0], T[0][0]), z1 = Math.min(B[B.length - 1][0], T[T.length - 1][0]);
    let zs = [...B.map(p => p[0]), ...T.map(p => p[0])];
    for (let z = z0; z < z1; z += step) zs.push(z);
    zs = zs.filter(z => z >= z0 - 1e-9 && z <= z1 + 1e-9).sort((a, b) => a - b);
    const Z = []; zs.forEach(z => { if (!Z.length || z - Z[Z.length - 1] > 1e-4) Z.push(z); });
    const col = Z.map(z => { const yb = interp(B, z), yt = interp(T, z), r = []; for (let j = 0; j <= N; j++) r.push([z, lerp(yb, yt, j / N)]); return r; });
    const P = (q, s) => [s * xFn(q[0], q[1]), q[1], q[0]];
    const out = {}, get = k => (out[k] = out[k] || { pos: [], uv: [] });
    const pick = (m, zm, ym) => typeof m === 'function' ? m(zm, ym) : m;
    for (let k = 0; k < Z.length - 1; k++) {
      const a = col[k], b = col[k + 1];
      for (const s of [1, -1]) for (let j = 0; j < N; j++) quad(get(mat.cap), P(a[j], s), P(b[j], s), P(b[j + 1], s), P(a[j + 1], s), [s, 0, 0]);
      const bz = b[0][0] - a[0][0], by = b[0][1] - a[0][1];
      const kb = pick(mat.bottom, (a[0][0] + b[0][0]) / 2, (a[0][1] + b[0][1]) / 2);   // null leaves that strip open
      if (kb) quad(get(kb), P(a[0], 1), P(b[0], 1), P(b[0], -1), P(a[0], -1), [0, -bz, by]);
      const tz = b[N][0] - a[N][0], ty = b[N][1] - a[N][1];
      quad(get(pick(mat.top, (a[N][0] + b[N][0]) / 2, (a[N][1] + b[N][1]) / 2)), P(a[N], 1), P(b[N], 1), P(b[N], -1), P(a[N], -1), [0, tz, -ty]);
    }
    const ends = [[col[0], mat.end0 || mat.cap, -1], [col[col.length - 1], mat.end1 || mat.cap, 1]];
    for (const [c, m, d] of ends) for (let j = 0; j < N; j++) quad(get(m), P(c[j], 1), P(c[j + 1], 1), P(c[j + 1], -1), P(c[j], -1), [0, 0, d]);
    for (const k in out) if (!out[k].pos.length) delete out[k];
    return out;
  }
  // decal patch hugging a body side; u runs front->rear on the left, rear->front on the right so text reads from outside
  function sidePatch(side, zF, zR, yLo, yHi, xFn, nz = 24, ny = 8, eps = .01) {
    const s = { pos: [], uv: [] }, V = [];
    for (let i = 0; i <= nz; i++) {
      const r = [], z = lerp(zF, zR, i / nz), lo = yLo(z), hi = yHi(z);
      for (let j = 0; j <= ny; j++) { const y = lerp(hi, lo, j / ny); r.push({ p: [side * (xFn(z, y) + eps), y, z], uv: [side > 0 ? i / nz : 1 - i / nz, 1 - j / ny] }); }
      V.push(r);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < ny; j++) {
      const a = V[i][j], b = V[i + 1][j], c = V[i + 1][j + 1], d = V[i][j + 1];
      quad(s, a.p, b.p, c.p, d.p, [side, 0, 0], [a.uv, b.uv, c.uv, d.uv]);
    }
    return s;
  }
  // decal patch lying on a top surface; uvFn(ti, tj) with ti along z (zA->zB) and tj across x (-1 -> +1)
  function topPatch(zA, zB, halfFn, yFn, uvFn, nz = 24, nx = 8, eps = .008) {
    const s = { pos: [], uv: [] }, V = [];
    for (let i = 0; i <= nz; i++) {
      const r = [], ti = i / nz, z = lerp(zA, zB, ti), h = halfFn(z), y = yFn(z) + eps;
      for (let j = 0; j <= nx; j++) { const tj = j / nx; r.push({ p: [lerp(-h, h, tj), y, z], uv: uvFn(ti, tj) }); }
      V.push(r);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
      const a = V[i][j], b = V[i + 1][j], c = V[i + 1][j + 1], d = V[i][j + 1];
      quad(s, a.p, b.p, c.p, d.p, [0, 1, 0], [a.uv, b.uv, c.uv, d.uv]);
    }
    return s;
  }
  // flat convex polygon (side glass) projected onto the cabin side
  function sidePoly(side, poly, xFn, eps) {
    const s = { pos: [], uv: [] }, P = poly.map(q => [side * (xFn(q[0], q[1]) + eps), q[1], q[0]]);
    for (let i = 1; i < P.length - 1; i++) tri(s, P[0], P[i], P[i + 1], [side, 0, 0]);
    return s;
  }
  function grow(poly, d) {
    const c = poly.reduce((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]);
    return poly.map(q => { const v = [q[0] - c[0], q[1] - c[1]], L = Math.hypot(v[0], v[1]); return [q[0] + v[0] / L * d, q[1] + v[1] / L * d]; });
  }
  // glass lying on a cabin slope from a=[z,y] to b=[z,y]; x0/x1 trim the width (bars use narrow strips)
  function slopeQuad(a, b, halfAt, off, xc = 0) {
    const dz = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dz, dy);
    let nz = -dy / L, ny = dz / L; if (ny < 0) { nz = -nz; ny = -ny; }
    const s = { pos: [], uv: [] }, q = [a, b].map(p => ({ h: halfAt(p), z: p[0] + nz * off, y: p[1] + ny * off }));
    quad(s, [xc - q[0].h, q[0].y, q[0].z], [xc + q[0].h, q[0].y, q[0].z], [xc + q[1].h, q[1].y, q[1].z], [xc - q[1].h, q[1].y, q[1].z], [0, ny, nz]);
    return s;
  }
  return { interp, BODY_PLAN, CAB_PLAN, tbBody, tbCab, bodyX, cabX, WZ, WY, WR, PIECES, topY, columnExtrude, sidePatch, topPatch, sidePoly, grow, slopeQuad };
})();
/*GEO-END*/

const T = THREE;
const COL = { white: '#ECEEF0', yellow: '#F2C232', red: '#D63A34', dkred: '#7A1A18' };
/* ---- liveries: one body, four paint schemes (colours sampled from the Gemini sheets) ---- */
const LIVERY_KEYS = ['body', 'bonnet', 'roof', 'pillar', 'nose', 'stripe', 'stripe2', 'stripe3', 'spoiler', 'endplate'];
const LIVERIES = {
  hornet33: { name: 'Hornet #33', num: '33',
    body: '#7A3EA2', bonnet: '#F2B43A', roof: '#F2B43A', pillar: '#D8362C', nose: '#F2B43A', stripe: '#D8362C', stripe2: null, stripe3: null,
    spoiler: '#7A3EA2', endplate: '#7A3EA2', fender: ['#F2B43A', '#D8362C'],
    door: ['#D8362C', '#F2B43A'], roofNum: ['#D8362C', '#FFFFFF'], roofBorder: '#D8362C',
    quarter: { text: 'HORNET', fill: '#D8362C', stroke: '#FFFFFF' },
    bonnetEdge: '#D8362C', bonnetBands: [],
    bonnetLines: [['RIVAL', 285, 120, '#7A3EA2', '#FFFFFF', 600], ['RAPTOR', 402, 120, '#FFFFFF', '#7A3EA2', 700],
      ['HORNET', 522, 136, '#D8362C', '#FFFFFF', 780], ['RIVAL', 640, 120, '#7A3EA2', '#FFFFFF', 600]],
    deck: '#7A3EA2', deckText: ['RIVAL', '#FFFFFF', '#D8362C'] },
  rival21: { name: 'Rival Racer #21', num: '21',
    body: COL.white, bonnet: '#2F5DA6', roof: '#2F5DA6', pillar: COL.white, nose: COL.yellow, stripe: COL.yellow, stripe2: null, stripe3: COL.red,
    spoiler: COL.white, endplate: COL.red, fender: ['#2F5DA6', COL.yellow],
    door: [COL.yellow, COL.red], roofNum: [COL.yellow, COL.red], roofBorder: null,
    quarter: { text: 'HORNET RIVAL', fill: '#E8501E', stroke: COL.yellow, sub: 'SPEEDWAY' },
    bonnetEdge: null, bonnetBands: [[COL.yellow, 96], [COL.red, 34]],
    bonnetLines: [['RIVAL', 300, 150, COL.red, COL.yellow, 720], ['RACER', 470, 150, '#FFFFFF', '#1B2F5E', 760]],
    deck: COL.white, deckText: null },
  black25: { name: 'Black Rival #25', num: '25',
    body: '#26282B', bonnet: COL.yellow, roof: COL.yellow, pillar: '#26282B', nose: COL.yellow, stripe: COL.yellow, stripe2: null, stripe3: COL.red,
    spoiler: '#26282B', endplate: '#26282B', fender: [COL.yellow, COL.red],
    door: [COL.red, COL.yellow], roofNum: [COL.red, '#5A1210'], roofBorder: null,
    quarter: { text: 'RIVAL', fill: COL.red, stroke: COL.yellow },
    bonnetEdge: '#26282B', bonnetBands: [], chevrons: [[150, COL.red], [690, COL.red]],
    bonnetLines: [['BLACK', 280, 120, COL.red, '#5A1210', 560], ['RIVAL', 420, 150, COL.red, '#5A1210', 760], ['SPEEDWAY RIVAL', 545, 62, '#5A1210', null, 640]],
    deck: '#26282B', deckText: null },
  red15: { name: 'Red Line #15', num: '15',
    body: COL.red, bonnet: '#EEF0F2', roof: '#EEF0F2', pillar: COL.red, nose: COL.yellow, stripe: COL.red, stripe2: null, stripe3: COL.yellow,
    spoiler: COL.red, endplate: COL.red, fender: [COL.red, COL.yellow],
    door: [COL.yellow, COL.dkred], roofNum: [COL.yellow, COL.dkred], roofBorder: null,
    quarter: { text: 'RED LINE', fill: COL.yellow, stroke: COL.dkred },
    bonnetEdge: COL.red, bonnetBands: [[COL.yellow, 46]], speedBars: [360, [COL.red, COL.yellow, '#2B2B2B', COL.red]],
    bonnetLines: [['RIVAL', 380, 170, COL.red, COL.yellow, 700], ['SPEEDWAY', 530, 78, COL.yellow, COL.red, 520]],
    deck: COL.red, deckText: null }
};
/* The five Dayton cars (ported from the "Dayton Stock Cars" page): roof colour also covers bonnet and deck,
   s1 = upper sill stripe (stripe3), s2 = lower sill stripe (stripe). */
const DC = { blue: '#3E7DAA', navy: '#2B3460', yellow: '#F2B52E', red: '#D13B33', redB: '#D0443F', ink: '#14161A', green: '#2E9A3A', sky: '#4FA6DC', orange: '#EE6A1F', lemon: '#F7D91C' };
function pixelSkyline(g, cx, base, w, col) {
  const hs = [.35, .6, .45, .9, .7, .5, .3]; g.fillStyle = col; const bw = w / hs.length;
  hs.forEach((h, i) => g.fillRect(cx - w / 2 + i * bw, base - h * w * .45, bw * .85, h * w * .45));
}
const HOODS = {
  hornet: sub => (g, w) => {
    g.fillStyle = DC.red; g.font = FONT(44); g.textAlign = 'center'; g.fillText('STACY\u2019S', w * .30, 190);
    pixelSkyline(g, w * .62, 215, 230, DC.yellow);
    word(g, 'HORNET', w / 2, 360, 190, DC.red, DC.yellow, 22, 880);
    word(g, sub, w / 2, 520, 100, DC.yellow, DC.ink, 14, 820);
    g.fillStyle = DC.yellow; g.fillRect(60, 650, 130, 22); g.fillRect(w - 190, 650, 130, 22);
  },
  rival: () => (g, w) => {
    for (const [i, y] of [130, 175, 220].entries()) { g.fillStyle = i === 1 ? DC.yellow : '#FFFFFF'; g.fillRect(150, y, 724, 18); }
    word(g, 'RIVAL', w / 2, 400, 260, DC.yellow, DC.ink, 24, 860);
    word(g, 'RACING', w / 2, 590, 110, '#FFFFFF', DC.ink, 14, 600);
    for (const y of [680, 715]) { g.fillStyle = y === 680 ? DC.yellow : '#FFFFFF'; g.fillRect(150, y, 724, 18); }
  },
  raptor: () => (g, w) => {
    g.strokeStyle = DC.green; g.lineWidth = 22; g.lineJoin = 'miter'; g.beginPath();
    g.moveTo(150, 170); g.lineTo(874, 170); g.lineTo(700, 330); g.lineTo(w / 2, 700); g.lineTo(330, 330); g.closePath(); g.stroke();
    word(g, 'RIVAL', w / 2, 290, 130, DC.red, null, 0, 560);
    word(g, 'RAPTOR', w / 2, 440, 170, DC.red, null, 0, 600);
  },
  orange: () => (g, w) => {
    word(g, 'RAPID', w / 2, 200, 130, DC.yellow, null, 0, 600);
    word(g, 'RACER', w / 2, 340, 150, DC.red, null, 0, 700);
    word(g, 'SPEEDWAY', w / 2, 490, 135, DC.yellow, null, 0, 860);
    word(g, 'SPECIAL', w / 2, 630, 135, DC.yellow, null, 0, 760);
  }
};
function dayton(name, num, side, roofc, nose, wing, s1, s2, n, wd, rn, hood, trim) {
  return { name, num, body: side, bonnet: roofc, roof: roofc, pillar: side, nose, stripe: s2, stripe2: null, stripe3: s1,
    spoiler: wing, endplate: wing, fender: [side, side], door: n, roofNum: rn, roofBorder: trim || null,
    quarter: { text: wd[0], fill: wd[1], stroke: wd[2] }, bonnetEdge: trim || null, bonnetBands: [], bonnetLines: [], hood,
    deck: roofc, deckText: null };
}
Object.assign(LIVERIES, {
  hornet41: dayton('Hornet #41', '41', DC.red, DC.blue, DC.yellow, DC.red, DC.yellow, DC.red, [DC.yellow, DC.ink], ['HORNET', DC.yellow, DC.ink], [DC.yellow, DC.ink], HOODS.hornet('HIGH-CLASS')),
  rival44: dayton('Rival #44', '44', DC.navy, DC.redB, DC.yellow, DC.navy, DC.yellow, DC.red, [DC.yellow, DC.ink], ['RIVAL', DC.yellow, DC.ink], [DC.yellow, DC.ink], HOODS.rival()),
  hornet14: dayton('Hornet #14', '14', DC.yellow, DC.blue, DC.yellow, DC.red, DC.red, DC.yellow, [DC.red, DC.ink], ['HORNET', DC.red, DC.ink], [DC.yellow, DC.red], HOODS.hornet('RIVAL')),
  raptor24: dayton('Raptor #24', '24', DC.green, DC.lemon, DC.green, DC.green, DC.yellow, DC.red, [DC.yellow, DC.red], ['RAPTOR', DC.yellow, '#1C6B2A'], [DC.red, DC.ink], HOODS.raptor(), DC.red),
  orange28: dayton('Orange Crush #28', '28', DC.orange, DC.sky, DC.yellow, DC.orange, DC.yellow, DC.red, [DC.yellow, DC.ink], ['ORANGE CRUSH', DC.yellow, null], [DC.yellow, DC.ink], HOODS.orange())
});
let LV = LIVERIES.hornet33;
const mat = (c, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .5, metalness: .08 }, o));
const M = {
  ...Object.fromEntries(LIVERY_KEYS.map(k => [k, mat(LV[k] || COL.white)])), white: mat(COL.white),
  char: mat('#2D3035', { roughness: .8 }), dark: mat('#151618', { roughness: .9 }),
  glass: mat('#4B5358', { roughness: .2, metalness: 0, side: T.DoubleSide }),
  tire: mat('#26292D', { roughness: .9 }), alloy: mat('#A9ACAF', { metalness: .6, roughness: .35 }),
  gold: mat('#D4A73C', { metalness: .4, roughness: .4 }), plate: mat('#D3D6DA'),
  tail: mat('#E0262A', { emissive: '#E0262A', emissiveIntensity: .5 }),
  steel: mat('#A3A8AE', { metalness: .15, roughness: .45 }), frame: mat('#5A5F66', { roughness: .7 }), floor: mat('#3E4248', { roughness: .85 })
};
Object.entries(M).forEach(([k, m]) => m.name = k);
const shadowed = o => (o.traverse(m => { if (m.isMesh) { m.castShadow = !m.userData.decal; m.receiveShadow = true; } }), o);
function box(parent, m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z); b.rotation.set(rx, ry, rz); parent.add(b); return b;
}
function cyl(parent, m, r, len, seg, x, y, z) {   // axis along X
  const c = new T.Mesh(new T.CylinderGeometry(r, r, len, seg), m); c.rotation.z = Math.PI / 2; c.position.set(x, y, z); parent.add(c); return c;
}
function meshFrom(parent, soup, m, name) {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(soup.pos, 3));
  if (soup.uv && soup.uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(soup.uv, 2));
  g.computeVertexNormals(); const mesh = new T.Mesh(g, m); mesh.name = name || ''; parent.add(mesh); return mesh;
}

/* ---- livery textures (canvas; the words and sponsor patches are invented stand-ins) ---- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.anisotropy = 8; return t;
}
const FONT = px => `900 ${px}px "Arial Black","Arial Bold",Impact,system-ui,sans-serif`;
function word(g, text, cx, cy, px, fill, stroke, lw, maxW) {
  g.save(); g.font = FONT(px); g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width, sx = maxW && w > maxW ? maxW / w : 1;
  g.translate(cx, cy); g.scale(sx, 1); g.lineJoin = 'round';
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw / sx; g.strokeText(text, 0, 0); }
  g.fillStyle = fill; g.fillText(text, 0, 0); g.restore();
}
const PATCHES = [['#FFFFFF', COL.red, 'SPEED'], ['#1F4FA8', '#FFFFFF', 'VOLT'], ['#F2D23A', COL.red, 'GRIP'], ['#1E8A4C', '#FFFFFF', 'FUEL'],
  ['#111111', '#F2D23A', 'TURBO'], [COL.red, '#FFFFFF', 'BRAKE'], ['#FFFFFF', '#1F4FA8', 'PISTON'], ['#E8742A', '#FFFFFF', 'OIL']];
function patch(g, x, y, w, h, i) {
  const [bg, fg, t] = PATCHES[i % PATCHES.length];
  g.fillStyle = bg; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  word(g, t, x + w / 2, y + h / 2 + 1, h * .55, fg, null, 0, w * .86);
}
const decalMat = (name, tex) => {
  const m = new T.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: .05, flatShading: true, roughness: .5, metalness: .05,
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.name = name; return m;
};
function chevron(g, cx, cy, w, h, col) {   // a double chevron pointing toward the windscreen (canvas top)
  g.fillStyle = col;
  for (const dy of [0, h * .55]) {
    g.beginPath(); g.moveTo(cx - w / 2, cy + dy + h * .35); g.lineTo(cx, cy + dy - h * .15); g.lineTo(cx + w / 2, cy + dy + h * .35);
    g.lineTo(cx + w / 2, cy + dy + h * .55); g.lineTo(cx, cy + dy + h * .05); g.lineTo(cx - w / 2, cy + dy + h * .55); g.closePath(); g.fill();
  }
}
// Each draw reads the current livery LV; buildLiveryCar() sets LV, then makes that car its own canvases.
const DECAL_DRAW = {
  door: [512, 362, (g, w, h) => word(g, LV.num, w / 2, h / 2 + 14, 470, LV.door[0], LV.door[1], 40, 500)],
  quarter: [1024, 168, (g, w, h) => { const q = LV.quarter;
    if (q.sub) { word(g, q.text, w / 2, 62, 118, q.fill, q.stroke, 20, 1010); word(g, q.sub, w / 2, 140, 44, q.fill, q.stroke, 10, 420); }
    else word(g, q.text, w / 2, h / 2 + 6, 205, q.fill, q.stroke, 24, 1010); }],
  sponsorA: [256, 366, g => {
    g.fillStyle = '#F2D23A'; g.fillRect(4, 4, 248, 64); word(g, 'RAPTOR', 128, 37, 46, COL.red, null, 0, 230);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) patch(g, 4 + c * 128, 80 + r * 72, 120, 62, r * 2 + c);
  }],
  sponsorB: [128, 278, g => { for (let r = 0; r < 5; r++) patch(g, 4, 4 + r * 55, 120, 48, r + 3); }],
  fender: [512, 32, (g, w, h) => { g.fillStyle = LV.fender[0]; g.fillRect(0, 0, w, h); g.fillStyle = LV.fender[1]; g.fillRect(0, h - 8, w, 8); }],
  // bonnet canvas: top = windscreen end, bottom = nose, text reads from the front
  bonnet: [1024, 768, (g, w, h) => {
    g.fillStyle = LV.bonnet; g.fillRect(0, 0, w, h);
    let yb = h; [...LV.bonnetBands].reverse().forEach(([c, bh]) => { g.fillStyle = c; g.fillRect(0, yb - bh, w, bh); yb -= bh; });   // listed windscreen-side first
    if (LV.bonnetEdge) { g.fillStyle = LV.bonnetEdge; g.fillRect(0, 0, 51, h); g.fillRect(w - 51, 0, 51, h); }
    if (LV.speedBars) { const [y0, cols] = LV.speedBars; cols.forEach((c, i) => { g.fillStyle = c; g.beginPath();
      const yy = y0 - 70 + i * 34; g.moveTo(170 + i * 20, yy); g.lineTo(860 + i * 20, yy); g.lineTo(840 + i * 20, yy + 22); g.lineTo(150 + i * 20, yy + 22); g.fill(); }); }
    if (LV.hood) LV.hood(g, w, h);
    (LV.chevrons || []).forEach(([cy, c]) => chevron(g, w / 2, cy, 220, 90, c));
    for (const [t, cy, px, fill, stroke, maxW] of LV.bonnetLines) word(g, t, w / 2, cy, px, fill, stroke, stroke ? px * .15 : 0, maxW);
  }],
  roof: [563, 594, (g, w, h) => {
    g.fillStyle = LV.roof; g.fillRect(0, 0, w, h);
    if (LV.roofBorder) { g.strokeStyle = LV.roofBorder; g.lineWidth = 22; g.strokeRect(11, 11, w - 22, h - 22); }
    word(g, LV.num, w / 2, h / 2 + 10, 400, LV.roofNum[0], LV.roofNum[1], 28, 470);
  }],
  deck: [1044, 287, (g, w, h) => { g.fillStyle = LV.deck; g.fillRect(0, 0, w, h); const d = LV.deckText; if (d) word(g, d[0], w / 2, h / 2 + 6, 150, d[1], d[2], 20, 640); }]
};
function makeDecals() {
  const D = {};
  for (const [k, [w, h, draw]] of Object.entries(DECAL_DRAW)) D[k] = decalMat('decal_' + k, canvasTex(w, h, draw));
  return D;
}
// Another livery on the same body: clone the built car (geometry shared) and give it its own paint and decal canvases.
function hideUnused(g, L) {   // stripes a livery does not have are hidden (the export lists them under the livery's "hidden")
  g.traverse(o => { if (o.isMesh && (o.material.name === 'stripe2' || o.material.name === 'stripe3')) o.visible = !!L[o.material.name]; });
}
function buildLiveryCar(base, id) {
  LV = LIVERIES[id];
  const D = makeDecals(), mats = {};
  LIVERY_KEYS.forEach(k => { const m = M[k].clone(); m.color.set(LV[k] || COL.white); m.name = k; mats[k] = m; });
  const g = base.group.clone();
  g.traverse(o => { if (!o.isMesh) return; const n = o.material.name;
    if (mats[n]) o.material = mats[n]; else if (n.startsWith('decal_') && D[n.slice(6)]) o.material = D[n.slice(6)]; });
  const wheels = {};
  for (const k of ['fl', 'fr', 'rl', 'rr']) { const w = g.getObjectByName('wheel_' + k); w.roll = w.getObjectByName('roll'); wheels[k] = w; }
  hideUnused(g, LV); LV = LIVERIES.hornet33;
  return { id, group: g, wheels, chassisGroup: g.getObjectByName('chassisGroup'), aeroGroup: g.getObjectByName('aeroGroup'),
    undercarriageGroup: g.getObjectByName('undercarriageGroup'), decals: D, mats };
}

/* ---- the car ---- */
function wheel(parent, side, z, name) {
  const pivot = new T.Group(); pivot.name = name; pivot.position.set(side * .87, GEO.WR, z);
  const roll = new T.Group(); roll.name = 'roll'; pivot.add(roll); pivot.roll = roll;
  cyl(roll, M.tire, GEO.WR, .32, 18, 0, 0, 0).name = 'tyre';
  cyl(roll, M.gold, .27, .02, 18, side * .158, 0, 0).name = 'rim_ring';
  cyl(roll, M.alloy, .225, .02, 16, side * .166, 0, 0).name = 'rim_disc';
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; box(roll, M.dark, .012, .05, .05, side * .177, Math.cos(a) * .15, Math.sin(a) * .15).name = 'rim_hole'; }
  cyl(roll, M.char, .05, .03, 8, side * .18, 0, 0).name = 'hub';
  parent.add(pivot); return pivot;
}
function buildCar() {
  const g = new T.Group(); g.name = 'car';
  const chassis = new T.Group(), aero = new T.Group(), under = new T.Group();
  chassis.name = 'chassisGroup'; aero.name = 'aeroGroup'; under.name = 'undercarriageGroup'; g.add(chassis, aero, under);
  const P = GEO.PIECES, D = makeDecals();
  const put = (piece, res) => Object.entries(res).forEach(([k, s]) => meshFrom(chassis, s, M[k], piece + '_' + k));
  put('upper', GEO.columnExtrude(P.upper.B, P.upper.T, GEO.bodyX, { cap: 'body', top: z => z > .86 ? 'bonnet' : 'body', bottom: 'char', end0: 'body', end1: 'nose' }));
  // floors left open where the underside shows (bumper lip and arch sides stay closed)
  put('lowerFront', GEO.columnExtrude(P.lowerFront.B, P.lowerFront.T, GEO.bodyX, { cap: 'white', top: 'white', bottom: (z, y) => (y < .15 && z < 2.40) ? null : 'char' }));
  put('lowerMid', GEO.columnExtrude(P.lowerMid.B, P.lowerMid.T, GEO.bodyX, { cap: 'white', top: 'white', bottom: (z, y) => y < .15 ? null : 'char' }));
  put('lowerRear', GEO.columnExtrude(P.lowerRear.B, P.lowerRear.T, GEO.bodyX, { cap: 'white', top: 'white', bottom: 'char' }));
  put('cabin', GEO.columnExtrude(P.cabin.B, P.cabin.T, GEO.cabX, { cap: 'body', top: z => (z > .17 || z < -1.18) ? 'pillar' : 'roof', bottom: 'char' }));

  // side decals and stripes, both sides
  const top = GEO.topY, dec = (soup, m, n) => { const x = meshFrom(chassis, soup, m, n); x.userData.decal = true; return x; };
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    dec(GEO.sidePatch(s, .40, -.60, () => .22, () => .98, GEO.bodyX), D.door, 'decal_door_' + L);
    dec(GEO.sidePatch(s, -.72, -2.20, () => .84, () => 1.07, GEO.bodyX), D.quarter, 'decal_quarter_' + L);
    dec(GEO.sidePatch(s, 1.00, .54, () => .24, () => .90, GEO.bodyX), D.sponsorA, 'decal_sponsorA_' + L);
    dec(GEO.sidePatch(s, 2.14, 1.94, () => .20, () => .70, GEO.bodyX, 6, 8), D.sponsorB, 'decal_sponsorB_' + L);
    dec(GEO.sidePatch(s, 2.40, .90, z => top(z) - .10, z => top(z) - .005, GEO.bodyX, 30, 2), D.fender, 'decal_fender_' + L);
    // layering out from the body: rear-quarter paint, then stripes, then numbers, lettering and stickers on top.
    // body colour down to the sill behind the rear wheel too (every reference shows it), then one stripe layout for all cars:
    // stripe3 .49-.55 at the body/sill line, stripe .43-.49, stripe2 .40-.43; the same heights between the wheels and behind the rear wheel
    const archY = z => { const u = (z + GEO.WZ) / .47; return u > -1 ? GEO.WY + .46 * Math.sqrt(1 - u * u) : 0; };   // rear arch edge height at z
    dec(GEO.sidePatch(s, -1.836, -2.595, z => Math.max(.55, archY(z)), () => .69, GEO.bodyX, 14, 2, .004), M.body, 'rear_quarter_' + L);   // starts at the arch edge: no white sliver
    for (const [z0, z1, n] of [[.99, -.99, 'mid'], [-1.95, -2.595, 'rear']]) for (const [k, lo, hi] of [['stripe3', .49, .55], ['stripe', .43, .49], ['stripe2', .40, .43]])
      dec(GEO.sidePatch(s, z0, z1, () => lo, () => hi, GEO.bodyX, 8, 1, .006), M[k], k + '_' + n + '_' + L);
    // side glass with dark frames
    for (const [n, poly] of [['door', [[.50, 1.06], [.12, 1.45], [-.65, 1.45], [-.65, 1.06]]], ['quarter', [[-.78, 1.06], [-.78, 1.45], [-1.05, 1.45], [-1.40, 1.06]]]]) {
      meshFrom(chassis, GEO.sidePoly(s, GEO.grow(poly, .035), GEO.cabX, .004), M.char, 'frame_' + n + '_' + L);
      meshFrom(chassis, GEO.sidePoly(s, poly, GEO.cabX, .009), M.glass, 'glass_' + n + '_' + L);
    }
  }
  // top decals: bonnet reads from the front, roof 33 from the top view (top toward car-right), deck from the rear
  dec(GEO.topPatch(.90, 2.40, z => GEO.bodyX(z, top(z)), top, (ti, tj) => [tj, 1 - ti]), D.bonnet, 'decal_bonnet');
  dec(GEO.topPatch(.05, -1.05, z => GEO.cabX(z, 1.55), () => 1.55, (ti, tj) => [ti, 1 - tj], 16, 8), D.roof, 'decal_roof');
  dec(GEO.topPatch(-1.86, -2.42, z => GEO.bodyX(z, top(z)), top, (ti, tj) => [1 - tj, 1 - ti], 8, 8), D.deck, 'decal_deck');

  // windscreen and rear glass, four panes each (front/rear references)
  const cabHalf = m => p => GEO.cabX(p[0], p[1]) - m;
  const ws = [[.86, 1.07], [.17, 1.51]], bl = [[-1.18, 1.51], [-1.84, 1.12]];
  for (const [n, [a, b]] of [['windscreen', ws], ['backlight', bl]]) {
    meshFrom(chassis, GEO.slopeQuad(a, b, cabHalf(.07), .012), M.glass, 'glass_' + n);
    [-.38, 0, .38].forEach((x, i) => meshFrom(chassis, GEO.slopeQuad(a, b, () => .018, .018, x), M.char, 'bar_' + n + i));
  }
  // nose and bumpers (front reference)
  box(chassis, M.char, .78, .13, .05, 0, .635, 2.47).name = 'grille';
  [-.48, .48].forEach(x => { box(chassis, M.char, .07, .05, .04, x, .635, 2.475).name = 'lamp'; });
  box(chassis, M.char, 1.34, .07, .02, 0, .435, 2.607).name = 'bumper_slot';
  [-.52, .52].forEach(x => { box(chassis, M.char, .24, .06, .02, x, .355, 2.607).name = 'bumper_vent'; });
  // rear (rear reference and rear three-quarter)
  [-.76, .76].forEach(x => { box(chassis, M.tail, .10, .22, .02, x, .85, -2.607).name = 'taillight'; });
  box(chassis, M.plate, .40, .16, .015, 0, .55, -2.607).name = 'plate';
  cyl(chassis, M.char, .045, .012, 10, GEO.bodyX(-2.24, .93) + .006, .93, -2.24).name = 'fuel_filler';
  // aero: rear spoiler blade leaning back 45 degrees (side reference), front chin
  box(aero, M.spoiler, 1.74, .20, .025, 0, 1.14, -2.46, -Math.PI / 4).name = 'spoiler';
  const plate = new T.Shape([[-2.38, 1.07], [-2.54, 1.22], [-2.57, 1.07]].map(p => new T.Vector2(p[0], p[1])));
  [-1, 1].forEach(s => { const gp = new T.ExtrudeGeometry(plate, { depth: .02, bevelEnabled: false }); gp.rotateY(-Math.PI / 2); gp.translate(s * .87 + .01, 0, 0);
    const m = new T.Mesh(gp, M.endplate); m.name = 'spoiler_endplate'; aero.add(m); });
  box(aero, M.char, 2.0, .05, .10, 0, .165, 2.56).name = 'chin';
  // undercarriage
  buildUnderside(under);

  const wheels = { fl: wheel(g, 1, GEO.WZ, 'wheel_fl'), fr: wheel(g, -1, GEO.WZ, 'wheel_fr'), rl: wheel(g, 1, -GEO.WZ, 'wheel_rl'), rr: wheel(g, -1, -GEO.WZ, 'wheel_rr') };
  shadowed(g); hideUnused(g, LV);
  return { id: 'hornet33', group: g, wheels, chassisGroup: chassis, aeroGroup: aero, undercarriageGroup: under, decals: D,
    mats: Object.fromEntries(LIVERY_KEYS.map(k => [k, M[k]])) };
}

/* ---- underside, from Gemini bottom view U1 (positions mapped onto the side view's axles; heights estimated) ---- */
function bar(parent, m, a, b, w, h) {   // box from point a to point b (both [x,y,z]), cross-section w x h
  const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const o = new T.Mesh(new T.BoxGeometry(w, h, L), m);
  o.position.copy(A).add(B).multiplyScalar(.5); o.lookAt(B.x, B.y, B.z); parent.add(o); return o;
}
function rod(parent, m, a, b, r = .022) {   // cylinder from a to b
  const A = new T.Vector3(...a), B = new T.Vector3(...b), len = A.distanceTo(B);
  const s = new T.Mesh(new T.CylinderGeometry(r, r, len, 6), m);
  s.position.copy(A).add(B).multiplyScalar(.5);
  s.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize()); parent.add(s); return s;
}
function coil(parent, x, y0, y1, z, r = .07) {
  const n = 5; for (let i = 0; i < n; i++) {
    const t = new T.Mesh(new T.TorusGeometry(r, .014, 4, 10), M.steel); t.rotation.x = Math.PI / 2;
    t.position.set(x, y0 + (y1 - y0) * i / (n - 1), z); t.name = 'spring'; parent.add(t);
  }
}
function buildUnderside(U) {
  const F = M.frame, S = M.steel, Z = GEO.WZ, nm = (o, n) => (o.name = n, o);
  // frame: inner front rails, outer centre rails, rear rails, kick-outs and crossmembers (y 0.13 - 0.19)
  for (const s of [1, -1]) {
    nm(bar(U, F, [s * .46, .16, 2.45], [s * .46, .16, 1.04], .08, .06), 'frame_front');
    nm(bar(U, F, [s * .46, .16, 1.04], [s * .90, .16, .86], .08, .06), 'frame_kick');
    nm(bar(U, F, [s * .90, .16, .86], [s * .90, .16, -1.04], .09, .06), 'frame_side');
    nm(bar(U, F, [s * .90, .16, -1.04], [s * .56, .30, -1.30], .08, .06), 'frame_kick_rear');
    nm(bar(U, F, [s * .56, .33, -1.30], [s * .56, .33, -2.55], .08, .06), 'frame_rear');
    nm(bar(U, F, [s * .46, .17, 2.21], [s * .72, .17, 2.46], .05, .05), 'front_brace');
  }
  for (const z of [1.04, .44, -1.04]) nm(bar(U, F, [-.90, .155, z], [.90, .155, z], .07, .05), 'crossmember');
  nm(bar(U, F, [-.46, .17, 1.88], [.46, .17, 1.88], .08, .07), 'front_crossmember');
  for (const z of [-1.80, -2.32]) nm(bar(U, F, [-.56, .30, z], [.56, .30, z], .07, .06), 'rear_crossmember');
  // floor pan with stiffening ribs, set up inside the sills
  box(U, M.floor, 1.96, .02, 2.08, 0, .27, 0).name = 'floor_pan';
  for (const s of [1, -1]) for (const z of [.30, .12, -.21, -.37, -.52])   // ribs run across the car, as in U1
    nm(bar(U, F, [s * .49, .255, z], [s * .75, .255, z], .035, .02), 'floor_rib');
  // wheelhouses: inner plates so the arches never show through the car
  for (const z of [Z, -Z]) for (const s of [1, -1]) box(U, M.dark, .02, .74, .96, s * .60, .51, z).name = 'wheelhouse';
  // front: radiator, engine block, oil pan, steering
  box(U, M.steel, .80, .40, .06, 0, .36, 2.06).name = 'radiator';
  box(U, M.char, .70, .29, .70, 0, .405, 1.39).name = 'engine_block';
  box(U, M.frame, .26, .15, .70, 0, .185, 1.39).name = 'oil_pan';
  const tr = new T.Mesh(new T.CylinderGeometry(.14, .08, .87, 8), M.steel); tr.rotation.x = -Math.PI / 2; tr.position.set(0, .26, .61); tr.name = 'transmission'; U.add(tr);
  nm(rod(U, S, [0, .24, .17], [0, .24, -1.20], .04), 'driveshaft');
  box(U, M.char, .14, .10, .14, .18, .27, 1.66).name = 'steering_box';
  nm(rod(U, S, [-.46, .19, 1.86], [.46, .19, 1.86], .02), 'anti_roll_bar');
  // front suspension, both sides
  for (const s of [1, -1]) {
    nm(rod(U, S, [s * .46, .20, 1.66], [s * .66, .22, Z], .025), 'lower_arm');
    nm(rod(U, S, [s * .46, .20, 1.30], [s * .66, .22, Z], .025), 'lower_arm');
    coil(U, s * .56, .26, .48, Z + .04);
    nm(rod(U, M.char, [s * .62, .24, Z - .06], [s * .58, .62, Z - .06], .025), 'shock');
    nm(rod(U, S, [s * .12, .25, 1.62], [s * .66, .27, 1.60], .015), 'tie_rod');
    nm(rod(U, S, [s * .46, .19, 1.86], [s * .55, .21, 1.62], .015), 'anti_roll_arm');
  }
  // exhaust: two headers merging into one pipe that exits under the left door (z -0.62, as the side view shows)
  for (const x of [.22, .32]) nm(rod(U, S, [x, .12, 1.33], [.29, .11, .77], .04), 'header');
  nm(rod(U, S, [.29, .11, .77], [.29, .11, .01], .045), 'exhaust');
  nm(rod(U, S, [.29, .11, .01], [.93, .10, -.64], .045), 'exhaust');
  cyl(U, S, .045, .14, 8, .99, .10, -.66).name = 'exhaust_tip';
  // rear axle: housing tube, differential, trailing arms, springs, shocks
  cyl(U, M.frame, .055, 1.40, 8, 0, GEO.WY, -Z).name = 'axle_housing';
  const diff = new T.Mesh(new T.SphereGeometry(.2, 8, 6), M.frame); diff.scale.set(1.3, 1, 1.1); diff.position.set(0, .37, -1.42); diff.name = 'differential'; U.add(diff);
  for (const s of [1, -1]) {
    nm(rod(U, S, [s * .45, .25, -.68], [s * .56, .36, -1.44], .025), 'trailing_arm');
    coil(U, s * .43, .45, .70, -1.36);
    nm(rod(U, M.char, [s * .56, .36, -1.55], [s * .56, .76, -1.55], .025), 'shock');
  }
  // fuel cell between the rear crossmembers (matches the dark block under the rear in the side view)
  box(U, M.char, .98, .15, .50, 0, .295, -2.05).name = 'fuel_cell';
  for (const z of [-1.90, -2.20]) box(U, M.frame, 1.0, .02, .04, 0, .215, z).name = 'fuel_cell_strap';
}


const base=buildCar();
return{LIVERIES,make:(num,baseId)=>{const id='v'+num;LIVERIES[id]=Object.assign({},LIVERIES[baseId],{num:String(num)});return buildLiveryCar(base,id)}};
})();

return RIV;
}

const TYPES=[{key:'rival',name:'Rival',wr:.39,wb:2.96,len:5.2,wid:2.1,aMax:7,vMax:70,aLat:11.5,br:11.5}];


/* ===================================== state used by the simulation code ===================================== */
let EL = () => 0, ELV = () => 0;               // EL: real ground height in metres (physics). ELV: height the things are DRAWN at (3D: the terrain mesh incl. exaggeration)
let S = null, cars = [], race = { t: -3, run: false, over: false }, INC = 1, INCe = 1, laps = 3, cur = null, FDT = .016, finN = 0;
let demo = null, armed = null;
const POOL = [], ev = () => {}, director = () => {}, KT = { spin: 'spins off', rollover: 'rolls over', barrel: 'is launched and tumbles', wall: 'hits the barrier' };      // ev/director: Track Day's event log and camera director, not used here
const LIVS = ['hornet33', 'rival21', 'black25', 'red15', 'hornet41', 'rival44', 'hornet14', 'raptor24', 'orange28', 'hornet33'], NUMS = [3, 7, 12, 18, 21, 27, 33, 44, 55, 88];
const LANES = [-4.2, -1.4, 1.4, 4.2];
let RIVc = null; const getRIV = () => RIVc || (RIVc = buildRIV());
let rootG = null, carsG = null, staticG = null, asphaltG = null, wallsG = null, pg = null, pts = null, AS, AX, LN, WM;
const NP = 500, pp = new Float32Array(NP * 3).fill(-1e4), pv = new Float32Array(NP * 3), pl = new Float32Array(NP); let pn = 0;
function puff(x, y, z, n, sp, vx = 0, vz = 0) { y = ELV(x, z); for (; n > 0; n--) { const i = pn++ % NP; pp[3 * i] = x + Math.random() - .5; pp[3 * i + 1] = y + .3; pp[3 * i + 2] = z + Math.random() - .5; pv[3 * i] = vx * .25 + (Math.random() - .5) * sp; pv[3 * i + 1] = Math.random() * sp * .7 + .5; pv[3 * i + 2] = vz * .25 + (Math.random() - .5) * sp; pl[i] = 1 + Math.random() * 1.2; } }
function updP(dt) { for (let i = 0; i < NP; i++) { if (pl[i] <= 0) { pp[3 * i + 1] = -1e4; continue; } pl[i] -= dt; pp[3 * i] += pv[3 * i] * dt; pp[3 * i + 1] += pv[3 * i + 1] * dt; pp[3 * i + 2] += pv[3 * i + 2] * dt; pv[3 * i + 1] *= 1 - 1.2 * dt; } if (pg) pg.attributes.position.needsUpdate = true; }
function getCar(i) { let p = POOL[i]; if (!p) { const m = getRIV().make(NUMS[i], LIVS[i]); carsG.add(m.group); p = POOL[i] = { o: m }; } return p; }
// finishing: the car brakes to a stop in its own lane, behind whoever stopped in that lane before it, so the finishers end up parked on the line
function finMark(k) {
    const drag = cur.type === 'drag', lane = drag ? k.lat : LANES[finN % LANES.length]; finN++;
    let stop = k.s + k.v * k.v / (2 * k.t.br * 1.7) + 4;      // finished cars brake twice as hard as racing cars (patched in the sim below)
    for (const o of cars) if (o !== k && o.fStop !== undefined && Math.abs(o.fLane - lane) < .5) stop = Math.min(stop, o.fStop - 8.5);
    k.fLane = lane; k.fl = lane; k.fStop = Math.max(stop, k.s + 2);
}
const finTarget = (k, c, total, vt) => { const d = k.fStop - k.s; return d <= 0 ? 0 : Math.min(vt, Math.sqrt(2 * k.t.br * 1.7 * d)); };

/* ===================================== race simulation (Track Day 3D, with the finish changed) ===================================== */
const wi=i=>S.c?((i%S.n)+S.n)%S.n:Math.max(0,Math.min(S.n-1,i));
const effW=o=>{const a=o.h-S.hd[wi(Math.floor(o.s/S.ds))];return Math.abs(Math.cos(a))*o.t.wid+Math.abs(Math.sin(a))*o.t.len};
const dd=(a,b)=>{let d=b-a;if(S.c){d=((d%S.L)+S.L)%S.L;if(d>S.L/2)d-=S.L}return d};
function samples(b,c){const n=b.length;let len=0;for(let i=1;i<(c?n+1:n);i++){const a=at(b,i-1,c),q=at(b,i,c);len+=hyp(a[0]-q[0],a[1]-q[1])}
  const ds=len/(c?n:n-1),hd=new Float32Array(n),k0=new Float32Array(n),kap=new Float32Array(n),gr=new Float32Array(n),cl=i=>c?(i%n+n)%n:Math.max(0,Math.min(n-1,i));
  for(let i=0;i<n;i++){hd[i]=head(b,i,c,4);k0[i]=wrap(head(b,i+3,c,2)-head(b,i-3,c,2))/(6*ds)}
  for(let i=0;i<n;i++){let s=0;for(let j=-10;j<=10;j++)s+=k0[cl(i+j)];kap[i]=s/21}
  const ez=b.map(q=>EL(q[0],q[1]));for(let i=0;i<n;i++)gr[i]=(ez[cl(i+8)]-ez[cl(i-8)])/(16*ds);
  const vl=TYPES.map(t=>{const v=new Float32Array(n);for(let i=0;i<n;i++){const a=Math.abs(kap[i]);v[i]=Math.min(t.vMax,a<1e-4?t.vMax:Math.sqrt(t.aLat/a))}
    for(let r=0;r<(c?2:1);r++)for(let i=n-1;i>=0;i--){const nx=c?(i+1)%n:Math.min(i+1,n-1);v[i]=Math.min(v[i],Math.sqrt(v[nx]**2+2*Math.max(3,t.br+9.81*gr[i])*ds))}return v});
  const cs=[];for(let i=0;i<n;i++){const a=Math.abs(kap[i]);if(a<.0045)continue;let ok=true;for(let j=-30;j<=30&&ok;j++){const q=c?(i+j+n)%n:i+j;if(q<0||q>=n||q===i)continue;const w=Math.abs(kap[q]);if(w>a||(w===a&&j<0))ok=false}if(ok)cs.push(i)}
  const cat=new Int32Array(n);for(let i=0;i<n;i++){let b2=-1;for(const q of cs)if(q>=i){b2=q;break}cat[i]=b2>=0?b2:(c&&cs.length?cs[0]:-1)}
  return{n,ds,c,b,hd,kap,gr,L:len,vl,cs,cat,cn:new Map(cs.map((q,i)=>[q,i+1]))}}
function pose(s,lat){const q=s/S.ds,i=Math.floor(q),f=q-i,i0=wi(i),i1=wi(i+1),a=S.b[i0],b=S.b[i1],h0=S.hd[i0],h=h0+wrap(S.hd[i1]-h0)*f,x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f;
  return{x:x+Math.cos(h)*lat,z:z-Math.sin(h)*lat,h,kap:S.kap[i0]*(1-f)+S.kap[i1]*f,i:i0}}
function proj(x,z,s0){const i0=Math.round(s0/S.ds);let bi=i0,bd=1e18;for(let j=-40;j<=40;j++){const p=S.b[wi(i0+j)],d=(p[0]-x)**2+(p[1]-z)**2;if(d<bd){bd=d;bi=i0+j}}
  const i=wi(bi),h=S.hd[i],p=S.b[i],dx=x-p[0],dz=z-p[1];return{s:bi*S.ds+dx*Math.sin(h)+dz*Math.cos(h),lat:dx*Math.cos(h)-dz*Math.sin(h),i}}
function ranking(){const f=[],r=[],d=[];cars.forEach(k=>(k.fin!==null?f:k.mode==='race'?r:d).push(k));f.sort((a,b)=>a.fin-b.fin);r.sort((a,b)=>b.s-a.s);d.sort((a,b)=>b.s-a.s);return f.concat(r,d)}
function startCrash(k,kind,out=0,ys=0){
  if(k.mode!=='race')return;if(!out)out=k.lat>=0?1:-1;
  const p=pose(k.s,k.lat),h=p.h+Math.max(-.2,Math.min(.2,Math.atan2(k.latV,Math.max(k.v,5)))),f=[Math.sin(h),Math.cos(h)],l=[Math.cos(h),-Math.sin(h)],v=k.v,vl=k.latV+out*(kind==='wall'?.4:.2)*v;
  Object.assign(k,{mode:'crash',kind,tc:0,x:p.x,z:p.z,h,vx:f[0]*v+l[0]*vl,vz:f[1]*v+l[1]*vl,yawRate:(ys||(Math.random()<.5?-1:1))*(kind==='wall'?1:3+Math.random()*3),roll:0,rollRate:0,pitch:0,pitchRate:0,air:0,vy:0,tumble:false,rs:1,tripChk:0,wt:0,rec:false,sev:v+({spin:0,wall:12,rollover:15,barrel:30})[kind]});
  if(kind==='barrel'){k.vy=5+Math.random()*4;k.air=.01;k.pitchRate=(Math.random()<.5?-1:1)*(4+Math.random()*3);k.yawRate*=.3}
  const ci=S.cat[p.i],da=ci>=0?((ci-p.i+S.n)%S.n)*S.ds:999;ev('#'+k.num+' '+k.t.name+' '+KT[kind]+(da<140?' at turn '+S.cn.get(ci):' on the straight'));
  puff(p.x,0,p.z,16,4,f[0]*v,f[1]*v);director(k)}
function loseControl(k,kap){const r=Math.random(),v=k.v;let kind=v>42&&r<.45?'rollover':r<.5?'spin':r<.8?'rollover':'wall';if(v<22&&kind==='rollover')kind='spin';if(k.force){kind=k.force;k.force=null}startCrash(k,kind,kap>0?-1:1)}
function stepCrash(k,dt){
  k.tc+=dt;let sp=Math.hypot(k.vx,k.vz);const pr=proj(k.x,k.z,k.s);k.s=pr.s;k.lat=pr.lat;const off=Math.abs(pr.lat)>S.W/2;
  if(k.kind==='rollover'&&!k.tumble&&sp>10&&((off&&k.tc>.3)||k.tc>1.2)){k.tumble=true;k.rs=Math.sign(k.yawRate)||1}
  if(k.kind==='spin'&&!k.tumble&&off&&sp>32&&k.tc>.5&&!k.tripChk){k.tripChk=1;if(Math.random()<.4){k.tumble=true;k.rs=Math.random()<.5?1:-1}}
  const lim=S.W/2+8;
  if(Math.abs(pr.lat)>lim){const hh=S.hd[pr.i],lx=Math.cos(hh),lz=-Math.sin(hh),vn=k.vx*lx+k.vz*lz;
    if(vn*pr.lat>0){const e=k.kind==='wall'?.1:.25;k.vx-=(1+e)*vn*lx;k.vz-=(1+e)*vn*lz;if(k.kind==='wall'){k.vx*=.4;k.vz*=.4}k.yawRate+=(Math.random()-.5)*6;puff(k.x,0,k.z,14,5);
      if(Math.abs(vn)>15&&!k.tumble&&k.kind!=='wall'&&Math.random()<.4){k.tumble=true;k.rs=Math.random()<.5?1:-1}}}
  if(k.air>0||k.vy>0){k.vy-=9.81*dt;k.air+=k.vy*dt;k.pitch+=k.pitchRate*dt;
    if(k.air<=0){k.air=0;if(k.vy<-3){k.vy*=-.3;k.air=.01;puff(k.x,0,k.z,10,4)}else k.vy=0;if(k.kind==='barrel'&&!k.tumble){k.tumble=true;k.rs=Math.random()<.5?1:-1;k.pitch=wrap(k.pitch)}}}
  else{k.pitch+=(0-k.pitch)*Math.min(1,dt*4);const mu=k.tumble?.7:off?.55:.8;sp=Math.max(0,sp-mu*9.81*dt);const o=Math.hypot(k.vx,k.vz)||1;k.vx*=sp/o;k.vz*=sp/o;
    if(sp>3&&Math.random()<.5)puff(k.x,0,k.z,1,2,k.vx,k.vz)}
  k.x+=k.vx*dt;k.z+=k.vz*dt;k.h+=k.yawRate*dt;k.yawRate*=Math.exp(-(k.tumble?.6:.9)*dt)*(sp/(sp+.15));
  if(k.tumble&&k.air===0){k.rollRate=k.rs*Math.min(14,sp+2);k.roll+=k.rollRate*dt}
  if(sp<1.2&&k.air===0&&k.tc>.6){k.mode='wreck';k.wt=0;let rt=0;if(k.tumble){const r=Math.random();rt=r<.45?0:r<.75?Math.PI:(r<.875?1:-1)*Math.PI/2;rt+=Math.round(k.roll/(2*Math.PI))*2*Math.PI}else rt=k.roll;k.rt=rt;k.rec=Math.abs(Math.sin(rt/2))<.2&&k.sev<45;puff(k.x,0,k.z,8,3)}}
function recover(k){const W2=S.W/2-.8;Object.assign(k,{mode:'race',rec:false,v:0,latV:0,roll:0,pitch:0,rollRate:0,air:0,err:null,blind:0,fv:undefined,fl:undefined,pend:null,dforce:null,force:null,pass:null,hy:k.h,yb:1.5,hit:1,rejoin:Math.abs(k.lat)>W2+.4});ev('#'+k.num+' gets going again')}
function collide(B,F,ov,ad,half){
  if(B.hit>0||F.hit>0)return;const df=B.dforce?B:F.dforce?F:null;if(df&&F.mode==='race'&&B.mode==='race'){const kd=df.dforce;df.dforce=null;B.hit=F.hit=.6;ev('Contact: #'+B.num+' and #'+F.num);startCrash(df,kd,0,Math.sign(F.lat-B.lat)||1);return}const rel=B.v-(F.mode==='race'?F.v:F.mode==='crash'?Math.hypot(F.vx,F.vz)*.5:0);
  if(F.mode!=='race'){if(INCe>0&&rel>8)startCrash(B,rel>30?'barrel':rel>18?'rollover':'spin');B.v*=.4;B.hit=1;return}
  if(ov>1.1){if(rel>1){const vf=F.v;F.v=vf+rel*.35;B.v=vf+rel*.05;B.hit=.5;F.hit=.5;
    const IE=(B.shunt||F.shunt)?3:INCe;if(IE>0&&rel>6){if(Math.random()<Math.min(1,(rel-5)/12)*IE)startCrash(F,rel>16?'barrel':'spin');if(rel>16&&Math.random()<.35*IE)startCrash(B,'barrel');else if(rel>9&&Math.random()<.3*IE)startCrash(B,'spin')}}}
  else{const sg=Math.sign(F.lat-B.lat)||1,push=(ov+.05)/2*sg;F.lat+=push;B.lat-=push;F.latV+=push*3;B.latV-=push*3;B.v=Math.max(0,B.v-.4);F.v=Math.max(0,F.v-.2);B.hit=.4;F.hit=.4;
    if(INCe>0){if(ad/half>.5&&B.v>25&&Math.random()<.3*INCe)startCrash(F,'spin',0,sg);else if(Math.abs(B.latV-F.latV)>1.5&&B.v>35&&Math.random()<.1*INCe)startCrash(B,'barrel')}
    ev('Contact: #'+B.num+' and #'+F.num)}}
function sim(dt){
  const c=S.c,L=S.L,total=c?L*laps:(S.n-1)*S.ds,W2=S.W/2-.8,O=cars,n=S.n;
  for(const k of O){
    k.hit=Math.max(0,k.hit-dt);k.blind=Math.max(0,k.blind-dt);
    if(k.mode==='crash'){stepCrash(k,dt);continue}
    if(k.mode==='wreck'){k.wt+=dt;k.roll+=(k.rt-k.roll)*Math.min(1,dt*3);if(k.rec&&k.wt>2.5){recover(k);continue}if(k.wt>28){k.mode='out';k.o.group.visible=false}continue}
    if(k.mode==='out')continue;
    if(k.pend){k.pend.t-=dt;if(k.pend.t<=0){const f=k.pend.fn;k.pend=null;f();if(k.mode!=='race')continue}}
    const ic=wi(Math.floor(k.s/S.ds)),kap=S.kap[ic],t=k.t,race_=k.mode==='race';
    const vw=S.vl[k.type][ic]*k.pace;let vt=vw,vmaxE=t.vMax,ahead=null,gapA=1e9;
    if(INCe>0&&race_){const ci=S.cat[ic];if(ci>=0){const da=((ci-ic+n)%n)*S.ds,key=(c?Math.floor(k.s/L):0)*n+ci;if(da<120&&k.ek!==key){k.ek=key;if(!demo&&Math.random()<.0035*k.aggr*INCe){k.err=1.07+Math.random()*.23;k.eci=ci;if((k.err*k.pace)**2>1.25)director(k)}}}}
    if(k.err){const d=(ic-k.eci+n)%n;if(d>25&&d<n/2)k.err=null;else vt=vw*k.err}
    if(k.mode==='fin')vt=finTarget(k,c,total,vt);
    if(race_){
      if(!k.blind)for(const o of O){if(o===k||o.mode==='fin'||o.mode==='out')continue;const d=dd(k.s,o.s);if(d<=0||d>260)continue;const ow=o.mode==='race'?o.t.wid:effW(o),ol=o.mode==='race'?o.t.len:Math.max(o.t.len,ow),dl=Math.abs(o.lat-k.lat),wid=(t.wid+ow)/2,gap=d-(t.len+ol)/2;
        if(o.mode!=='race'&&dl<S.W/2+2){vt=Math.min(vt,26);if(dl<wid+1.2&&!k.pass)vt=Math.min(vt,Math.max(3,gap*.35));else if(k.pass&&gap<60)vt=Math.min(vt,20)}
        if(d<=90&&dl<wid+.3&&gap<gapA){gapA=gap;ahead=o}}
      if(ahead){const va=ahead.mode==='race'?ahead.v:0;vt=Math.min(vt,Math.max(0,va+(gapA-(6+.3*k.v))*.5));if(gapA<40&&gapA>5&&va>5)vmaxE*=1.04;
        const obs=ahead.mode==='wreck';if(!k.pass&&(obs?gapA<75:(gapA<30&&vw>va+1.5&&Math.abs(kap)<.004&&ahead.mode!=='crash'))){const ow=obs?effW(ahead):ahead.t.wid,s1=k.lat>ahead.lat?1:-1;
          for(const sd of [s1,-s1]){const cand=ahead.lat+sd*((t.wid+ow)/2+.9);if(Math.abs(cand)>W2+(obs?2.2:0))continue;let free=true;
            for(const o of O){if(o===k||o===ahead||o.mode==='fin'||o.mode==='out')continue;const d=dd(k.s,o.s);if(d>-14&&d<40&&Math.abs(o.lat-cand)<(t.wid+o.t.wid)/2+.6){free=false;break}}
            if(free){k.pass={j:ahead,lat:cand};break}}}}
      if(k.pass){const o=k.pass.j,d=dd(k.s,o.s);if(d<-(t.len+o.t.len)/2-6||o.mode==='out'||o.mode==='fin')k.pass=null}
    }
    k.latT=k.fl!==undefined?k.fl:k.pass?k.pass.lat:(k.s<k.s0+130?k.gl:k.latPref);
    if(k.fv!==undefined)vt=k.fv;if(k.yb>0){k.yb=Math.max(0,k.yb-dt);vt=Math.min(vt,6)}const acc=t.aMax*Math.max(.05,1-(k.v/vmaxE)**2)-9.81*S.gr[ic];let a;
    if(k.v<vt)a=Math.min(acc,(vt-k.v)*3);else a=-Math.min((t.br+9.81*S.gr[ic])*(k.mode==='fin'?2:1),(k.v-vt)*4);
    k.v=Math.max(0,k.v+a*dt);
    const wv=k.pass&&k.pass.j.mode==='wreck',lv=wv?4:2.4,des=Math.max(-lv,Math.min(lv,(k.latT-k.lat)*1.1));k.latV+=Math.max(-5*dt,Math.min(5*dt,des-k.latV));k.lat+=k.latV*dt;const LM=W2+(wv?2.4:.4);if(k.rejoin){if(Math.abs(k.lat)<=LM)k.rejoin=false}else k.lat=Math.max(-LM,Math.min(LM,k.lat));
    const ratio=k.v*k.v*Math.abs(kap)/t.aLat;
    if(ratio>1.02&&race_){k.lat+=(kap>0?-1:1)*(ratio-1)*8*dt;k.v*=1-(ratio-1)*1.2*dt;if(ratio>1.25&&INCe>0){loseControl(k,kap);continue}}
    k.s+=k.v*dt;
    if(!c&&k.s>total){k.s=total;if(k.mode==='race'){k.fin=race.t;k.mode='fin';finMark(k)}k.v=Math.max(0,k.v-10*dt)}
    if(c&&race_&&k.s>=total){k.fin=race.t;k.mode='fin';finMark(k);ev('#'+k.num+' takes the flag'+(O.every(o=>o.fin===null||o===k)?' and wins':''))}
    if(!c&&k.fin!==null&&k.mode==='fin'&&k.v<.1)k.v=0;
  }
  for(let a=0;a<O.length;a++)for(let b=a+1;b<O.length;b++){const p=O[a],q=O[b];if(p.mode==='out'||q.mode==='out'||p.mode==='fin'||q.mode==='fin'||(p.mode!=='race'&&q.mode!=='race'))continue;
    const d=dd(p.s,q.s),half=(p.t.len+q.t.len)/2,dl=q.lat-p.lat,wid=(p.t.wid+q.t.wid)/2;if(Math.abs(d)>=half||Math.abs(dl)>=wid)continue;
    if(d>0)collide(p,q,wid-Math.abs(dl),Math.abs(d),half);else collide(q,p,wid-Math.abs(dl),Math.abs(d),half)}
  if(!race.over&&O.every(k=>k.mode==='fin'||k.mode==='wreck'||k.mode==='out')){race.over=true;const w=ranking()[0];ev(w.fin!==null?'Race over. Winner: #'+w.num+' '+w.t.name:'Race over: no finishers')}
}
function place(k,rd){
  if(k.mode==='out'){k.o.group.visible=false;return}k.o.group.visible=true;
  if(k.mode==='crash'||k.mode==='wreck'){const g=k.o.group,gy=ELV(k.x,k.z)+.05,lift=.68*(1-Math.cos(k.roll))+.3*Math.abs(Math.sin(k.roll))+.68*(1-Math.cos(k.pitch))+.5*Math.abs(Math.sin(k.pitch));
    g.position.set(k.x,gy+lift+k.air,k.z);g.rotation.set(k.pitch,k.h,k.roll,'YXZ');return}
  const s=S.c?k.s:Math.max(0,Math.min(k.s,(S.n-1)*S.ds)),p=pose(s,k.lat),h=(k.yb>0?k.hy+wrap(p.h-k.hy)*(1-k.yb/1.5):p.h+Math.max(-.2,Math.min(.2,Math.atan2(k.latV,Math.max(k.v,5))))),g=k.o.group,sh=Math.sin(h),ch=Math.cos(h),X=p.x,Z=p.z;
  const hs=Object.values(k.o.wheels).map(w=>{if(w.y0===undefined)w.y0=w.position.y;const lx=w.position.x,lz=w.position.z;return{w,lx,lz,h:ELV(X+ch*lx+sh*lz,Z-sh*lx+ch*lz)}}),n4=hs.length;
  let mz=0,mx=0,mh=0,sz=0,szd=0,sx=0,sxd=0;hs.forEach(o=>{mz+=o.lz/n4;mx+=o.lx/n4;mh+=o.h/n4});
  hs.forEach(o=>{sz+=(o.lz-mz)*(o.h-mh);szd+=(o.lz-mz)**2;sx+=(o.lx-mx)*(o.h-mh);sxd+=(o.lx-mx)**2});sz/=szd||1;sx/=sxd||1;const y0=mh-sz*mz-sx*mx;
  g.rotation.order='YXZ';g.position.set(X,y0+.05,Z);g.rotation.y=h;g.rotation.x=-Math.atan(sz);g.rotation.z=Math.atan(sx);
  hs.forEach(o=>{o.w.position.y=o.w.y0+Math.max(-.15,Math.min(.15,o.h-(y0+sz*o.lz+sx*o.lx)))});
  const d=Math.atan(p.kap*k.t.wb);k.sd+=(d-k.sd)*Math.min(1,FDT*12);k.o.wheels.fl.rotation.y=k.o.wheels.fr.rotation.y=k.sd;
  const r=k.v*rd/k.t.wr;hs.forEach(o=>o.w.roll.rotation.x+=r)}


function initRace() {
    const tr = cur, c = tr.closed, N = tr.type === 'drag' ? 2 : 10; S = samples(tr.base, c); S.W = tr.type === 'drag' ? 16 : 12; INCe = tr.type === 'drag' ? 0 : INC; finN = 0;
    cars.forEach(k => { k.o.group.visible = false; });
    const ids = [...Array(N).keys()], pace = ids.map(() => .955 + .045 * Math.random()), order = ids.map(i => [pace[i] + (Math.random() - .5) * .02, i]).sort((a, b) => b[0] - a[0]).map(x => x[1]), so = c ? 0 : tr.type === 'drag' ? 0 : 50;
    cars = ids.map(i => {
        const p = getCar(i), slot = order.indexOf(i), row = slot >> 1, col = slot & 1, drag = tr.type === 'drag', lat = drag ? (i ? 3.5 : -3.5) : (col ? -2.2 : 2.2);
        return { i, type: 0, t: TYPES[0], o: p.o, num: NUMS[i], pace: pace[i], aggr: .5 + Math.random(), s0: so - (drag ? 0 : row * 9 + (col ? 4.5 : 0)), s: 0, v: 0, lat, gl: lat, latPref: drag ? lat : (Math.random() - .5) * 1.6, latV: 0, latT: lat, mode: 'race', fin: null, pass: null, kind: '', err: null, sd: 0, blind: 0, hit: 0 };
    });
    cars.forEach(k => { k.s = k.s0; k.o.group.visible = true; Object.values(k.o.wheels).forEach(w => { if (w.y0 !== undefined) w.position.y = w.y0; }); });
    race = { t: -3, run: true, over: false }; cars.forEach(k => place(k, 0));
}

/* ===================================== settings ===================================== */
const KEY = 'ae.race.';
const store = { get(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} } };
const P = { on: true /* 1.26.0: the old 'race when a track is in view' switch is gone */, laps: store.get('laps', 3), inc: store.get('inc', 1), asphalt: store.get('asphalt', true) !== false, walls: store.get('walls', true) !== false, zoom: store.get('zoom', 17) };
const CAR_LEN = 5.2, ZGO = 17;      // 1.28.0: no zoom settings any more: a launch / track click flies to the start area at this map zoom (about the same ground per pixel in 3D) and the race starts on arrival
const mppAtZoom = (lat, z) => 156543.03392 * Math.cos(lat * D2R) / Math.pow(2, z);

/* ===================================== tracks (from the .osm.pbf), kept in IndexedDB ===================================== */
let tracks = [], srcName = '', parsing = false, note = '';
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('ae-trackday', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function saveTracks() { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ name: srcName, tracks: tracks.map(t => ({ name: t.name, type: t.type, len: t.len, closed: t.closed, route: t.route, extras: t.extras, lat: t.lat, lon: t.lon, info: t.info })) }, 'tracks'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function restoreTracks() { try { const db = await idb(), d = await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get('tracks'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); if (d && d.tracks) { srcName = d.name || ''; setTracks(d.tracks); } } catch (e) {} }
async function clearTracks() { stopRace(); tracks = []; srcName = ''; try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').delete('tracks'); } catch (e) {} status(); }
function setTracks(a) {
    tracks = a.map(t => {
        const kx = 111320 * Math.cos(t.lat * D2R), samp = [], q = t.route; let acc = 1e9, lat0 = 1e9, lat1 = -1e9, lon0 = 1e9, lon1 = -1e9;
        const ll = p => [t.lat - p[1] / 110574, t.lon + p[0] / kx];
        const eat = p => { const a = ll(p); lat0 = Math.min(lat0, a[0]); lat1 = Math.max(lat1, a[0]); lon0 = Math.min(lon0, a[1]); lon1 = Math.max(lon1, a[1]); };
        q.forEach((p, i) => { eat(p); if (i) acc += Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]); if (acc >= 40 || !i) { acc = 0; samp.push(ll(p)); } });
        (t.extras || []).forEach(e => e.forEach(eat));
        return Object.assign(t, { kx, samp, bb: L.latLngBounds([lat0, lon0], [lat1, lon1]), hold: false, base: null });
    });
    status();
}
async function finishTracks(r, name) {
    r.forEach(t => { delete t.raw; }); stopRace(); srcName = name; setTracks(r); await saveTracks().catch(() => {});
    note = ''; showToast(r.length ? r.length + ' race track' + (r.length > 1 ? 's' : '') + ' found in ' + name : 'No race tracks found in ' + name, 'fa-flag-checkered', { duration: 4000 });
}
// 1.20.1: the building reader (earth3d) collects the race track ways and their coordinates while it reads the file, and hands them over here ready for analyse(): the file is read once.
async function onOsmWays(name, W) {
    if (parsing) return; parsing = true; note = 'Looking for race tracks in ' + name + '\u2026'; status();
    try { await finishTracks(W.length ? analyse(W) : [], name); } catch (e) { console.error(e); note = 'Could not read race tracks: ' + (e && e.message || e); }
    parsing = false; status();
}
async function onOsmFile(f) {
    if (parsing) return; parsing = true; note = 'Looking for race tracks in ' + f.name + '\u2026'; status();
    try {
        const r = await processPBF(f, (p, t) => { note = 'Race tracks: ' + t + ' ' + Math.round(p) + '%'; status(); });
        await finishTracks(r, f.name);
    } catch (e) { console.error(e); note = 'Could not read race tracks: ' + (e && e.message || e); }
    parsing = false; status();
}

/* ===================================== three.js, scenes, static track meshes ===================================== */
let threePromise = null;
function loadThree() {
    if (window.THREE) return Promise.resolve();
    if (threePromise) return threePromise;
    const urls = [window.AE_THREE_URL, 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'https://unpkg.com/three@0.128.0/build/three.min.js'].filter(Boolean);
    threePromise = (async () => { for (const u of urls) { try { await new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = () => rej(new Error('x')); document.head.appendChild(s); }); } catch (e) { continue; } if (window.THREE) return; } throw new Error('three.js could not be loaded'); })();
    threePromise.catch(() => { threePromise = null; });
    return threePromise;
}
function checker() { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16; const g = cv.getContext('2d'); for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(i * 4, j * 4, 4, 4); } const t = new T.CanvasTexture(cv); t.magFilter = T.NearestFilter; return new T.MeshStandardMaterial({ map: t, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); }
function wall(p, c, h) {
    const n = p.length, pos = [], idx = []; for (let i = 0; i < n; i++) { const y = ELV(p[i][0], p[i][1]); pos.push(p[i][0], y, p[i][1], p[i][0], y + h, p[i][1]); }
    for (let i = 0; i < (c ? n : n - 1); i++) { const a = 2 * i, b = 2 * ((i + 1) % n); idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return new T.Mesh(g, WM);
}
/* Walls are the track's offset curves: where one part of a track passes close to another part (a hairpin, two straights side by side) a wall would cut across the other part's asphalt.
   A wall point is dropped when it is nearer than `clear` metres to a base point that is a long way along the track from the point's own place; the wall is then drawn in runs. */
function wallRuns(wp, base, c, clear) {
    const n = base.length, cum = new Float64Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]);
    const total = cum[n - 1] + (c ? Math.hypot(base[0][0] - base[n - 1][0], base[0][1] - base[n - 1][1]) : 0), G = Math.max(10, clear), grid = new Map(), key = (x, z) => Math.floor(x / G) * 73856093 ^ Math.floor(z / G) * 19349663;
    for (let i = 0; i < n; i++) { const k = key(base[i][0], base[i][1]); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
    const near = (x, z, f) => { const cx = Math.floor(x / G), cz = Math.floor(z / G); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get((cx + a) * 73856093 ^ (cz + b) * 19349663); if (l) for (const i of l) f(i, Math.hypot(base[i][0] - x, base[i][1] - z)); } };
    const sep = (i, j) => { const d = Math.abs(cum[i] - cum[j]); return c ? Math.min(d, total - d) : d; };
    const ok = wp.map(q => { let j0 = -1, bd = 1e9; near(q[0], q[1], (i, d) => { if (d < bd) { bd = d; j0 = i; } }); if (j0 < 0) return true; let bad = false; near(q[0], q[1], (i, d) => { if (d < clear && sep(i, j0) > 90) bad = true; }); return !bad; });
    const runs = []; let cur = []; for (let i = 0; i < wp.length; i++) { if (ok[i]) cur.push(wp[i]); else { if (cur.length > 1) runs.push(cur); cur = []; } } if (cur.length > 1) runs.push(cur);
    if (c && ok[0] && ok[wp.length - 1] && runs.length > 1) { const last = runs.pop(); runs[0] = last.concat(runs[0]); }       // a closed wall's first and last runs are one
    return { runs, whole: ok.every(Boolean) };
}
function ensureAssets() {
    if (rootG) return; T = window.THREE;
    const po = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    AS = new T.MeshStandardMaterial(Object.assign({ color: '#34373c', roughness: .95 }, po)); AX = new T.MeshStandardMaterial(Object.assign({ color: '#4a4d52', roughness: .95 }, po)); LN = new T.MeshStandardMaterial({ color: '#f2f2f2', roughness: .8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    WM = new T.MeshStandardMaterial({ color: '#b9bdc2', side: T.DoubleSide, roughness: .8 });
    rootG = new T.Group(); staticG = new T.Group(); carsG = new T.Group(); rootG.add(staticG, carsG);
    pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pp, 3));
    pts = new T.Points(pg, new T.PointsMaterial({ color: '#c9c0aa', size: 1.8, transparent: true, opacity: .55, depthWrite: false })); pts.frustumCulled = false; rootG.add(pts);
    getRIV();
}
function disposeTree(o) { o.traverse(m => { if (m.geometry) m.geometry.dispose(); }); }
function buildStatic(tr) {
    staticG.children.slice().forEach(o => { staticG.remove(o); disposeTree(o); });
    const c = tr.closed, base = tr.base, W = tr.type === 'drag' ? 16 : 12;
    asphaltG = new T.Group(); wallsG = new T.Group();
    tr.extras.forEach(e => { if (e.length > 1) asphaltG.add(ribbon(resample(chaikin(e, false, 1), false), false, 7, .02, AX)); });
    asphaltG.add(ribbon(base, c, W, .04, AS));
    [-1, 1].forEach(s => asphaltG.add(ribbon(offsetPath(base, c, s * (W / 2 - .5)), c, .25, .06, LN)));
    if (tr.type === 'drag') asphaltG.add(ribbon(offsetPath(base, c, 0), c, .2, .06, LN));
    [-1, 1].forEach(s => { const wp = offsetPath(base, c, s * (W / 2 + 8)), r = wallRuns(wp, base, c, W / 2 + 10); if (r.whole) wallsG.add(wall(wp, c, 1.1)); else r.runs.forEach(run => wallsG.add(wall(run, false, 1.1))); });
    const chk = checker(); asphaltG.add(gridLine(base[0], head(base, 0, c), W, chk));
    if (tr.type !== 'circuit' && tr.len > 402.3) { const k = Math.round(402.3 / DS); asphaltG.add(gridLine(base[k], head(base, k, c), W, chk)); }
    asphaltG.visible = P.asphalt; wallsG.visible = P.walls; staticG.add(asphaltG, wallsG);
}
function ensureBase(tr) { if (tr.base) return; const c = tr.closed, b0 = resample(chaikin(tr.route, c, c ? 3 : 1), c); tr.base = c ? rotateStart(b0) : b0; }
const llOf = (tr, x, z) => [tr.lat - z / 110574, tr.lon + x / tr.kx];
function makeEL(tr) { return (x, z) => { const a = llOf(tr, x, z); let e = null; try { e = AEH.getElevation(a[0], a[1]); } catch (err) {} return e == null || !isFinite(e) ? 0 : e; }; }

/* ----- 2D: a transparent three.js canvas over the Leaflet map, an orthographic camera that follows the map ----- */
let R2 = null, scene2 = null, cam2 = null, canvas2 = null, size2 = [0, 0];
function ensure2D() {
    if (R2) return; R2 = new T.WebGLRenderer({ antialias: true, alpha: true }); R2.setClearColor(0x000000, 0); R2.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    canvas2 = R2.domElement; canvas2.className = 'td-layer'; map.getContainer().appendChild(canvas2);
    map.on('move zoom', () => { if (act && act.kind === '2d' && R2 && canvas2.style.display !== 'none') { try { render2D(); } catch (e) {} } });      // redraw the instant the map moves (the egg camera pans it): otherwise the cars lag one frame behind and the selection ring seems to miss the car
    scene2 = new T.Scene(); scene2.add(new T.HemisphereLight('#ffffff', '#6d7a64', .85)); const sun = new T.DirectionalLight('#fff', .9); sun.position.set(50, 90, 35); scene2.add(sun);
    cam2 = new T.OrthographicCamera(-1, 1, 1, -1, .1, 4000); cam2.up.set(0, 0, -1); cam2.position.set(0, 1500, 0); cam2.lookAt(0, 0, 0);
}
function render2D() {
    const c = map.getContainer(), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    if (size2[0] !== w || size2[1] !== h) { R2.setSize(w, h, false); canvas2.style.width = w + 'px'; canvas2.style.height = h + 'px'; size2 = [w, h]; }
    const P0 = map.latLngToContainerPoint([cur.lat, cur.lon]), Px = map.latLngToContainerPoint([cur.lat, cur.lon + .001]), Py = map.latLngToContainerPoint([cur.lat - .001, cur.lon]);
    const ppx = (Px.x - P0.x) / (.001 * cur.kx), ppy = (Py.y - P0.y) / (.001 * 110574); if (!(ppx > 0) || !(ppy > 0)) return;
    cam2.left = -P0.x / ppx; cam2.right = (w - P0.x) / ppx; cam2.top = P0.y / ppy; cam2.bottom = -(h - P0.y) / ppy; cam2.updateProjectionMatrix(); R2.render(scene2, cam2);
}

/* ----- 3D: the group goes into Earth3D's own scene (Earth3D.overlay, see earth3d.js) ----- */
const E3 = () => { const E = window.Earth3D; return E && E.overlay && E.overlay.ready && E.overlay.ready() && E.mode && E.mode() !== 'off' ? E.overlay : null; };
const ov = { get group() { return rootG; }, update() { if (!act || act.kind !== '3d') return; const o = E3(); if (!o) return; const w = o.llToWorld(cur.lat, cur.lon), s = o.scaleAt(cur.lat); rootG.position.set(w.x, 0, w.z); rootG.scale.set(s, 1, s); } };

/* ===================================== the one race ===================================== */
let act = null, activating = false, rafId = 0, lastT = 0;
const viewKind = () => (E3() ? '3d' : '2d');
function attach(kind) {
    detach(); act.kind = kind; const o = E3();
    if (kind === '3d' && o) { act.ex = o.view().ex; ELV = (x, z) => { const a = llOf(cur, x, z); return o.groundAt(a[0], a[1]) + .3; }; o.add(ov); }
    else { act.kind = '2d'; ensure2D(); ELV = () => 0; rootG.position.set(0, 0, 0); rootG.scale.set(1, 1, 1); /* 1.25.5: the 3D view had moved and scaled the group to world coordinates */ scene2.add(rootG); canvas2.style.display = 'block'; }
    buildStatic(cur); if (act.kind === '3d') ov.update();
}
function detach() { try { const o = window.Earth3D && window.Earth3D.overlay; if (o && o.remove) o.remove(ov); } catch (e) {} if (scene2 && rootG) scene2.remove(rootG); if (canvas2) canvas2.style.display = 'none'; }
async function startRace(tr) {
    if (act || activating) return; activating = true;
    const LD = AEH.loading, showLd = !!(LD && !window.THREE); if (showLd) LD.begin('Track Day race', 'Loading the 3D engine\u2026');
    try { await loadThree(); ensureAssets(); } catch (e) { activating = false; note = 'three.js could not be loaded'; status(); return; } finally { if (showLd) LD.end(); }
    activating = false; if (act) return;
    ensureBase(tr); cur = tr; EL = makeEL(tr); laps = +P.laps || 3; INC = +P.inc; act = { tr, kind: null, ex: 0 };
    attach(viewKind()); initRace(); status(); startLoop();
}
function stopRace() {
    if (!act) return false; const tr = act.tr; act = null; detach(); cars.forEach(k => { k.o.group.visible = false; }); cars = []; S = null; cur = null; pl.fill(0); updP(0);
    tr.hold = true; status(); return true;          // hold: the same track does not restart until it has left the view (or you zoomed out) once
}
function startLoop() { if (!rafId) { lastT = performance.now(); rafId = requestAnimationFrame(loop); } }
function loop(now) {
    rafId = 0; if (!act) return; rafId = requestAnimationFrame(loop);
    const dt = Math.min(.05, (now - lastT) / 1000); lastT = now; FDT = dt;
    const k = viewKind(), o = E3(); if (k !== act.kind || (k === '3d' && o && o.view().ex !== act.ex)) attach(k);
    const live = race.run && (!race.over || cars.some(c => c.mode === 'fin' && c.v > .05));      // keep simulating until the finishers have stopped
    if (live) { let rem = dt; while (rem > 1e-6) { const h = Math.min(rem, 1 / 60); race.t += h; if (race.t > 0) sim(h); rem -= h; } }
    const rd = live && race.t > 0 ? dt : 0; cars.forEach(c => place(c, rd)); updP(dt);
    if (act.kind === '3d') { ov.update(); const o2 = E3(); if (o2) o2.invalidate(); } else { rootG.position.set(0, 0, 0); rootG.scale.set(1, 1, 1); render2D(); }      // 1.25.6: the 2D group is always at the origin at scale 1
    pokeOthers(now);
}

/* ===================================== when does a race start / end? ===================================== */
let lastPoke = 0;
function pokeOthers(now) {      // while a race runs the idle-triggered eggs are held off
    if (now - lastPoke < 1000) return; lastPoke = now;
    try { if (window.DinoEgg && DinoEgg.touch) DinoEgg.touch(); } catch (e) {} try { if (window.SkyDogfight && SkyDogfight.debug && SkyDogfight.debug.setLastActivity) SkyDogfight.debug.setLastActivity(Date.now()); } catch (e) {}
}
function othersRunning() {
    try { if (window.DinoEgg && DinoEgg.scenes && DinoEgg.scenes().length) return true; } catch (e) {} try { if (window.SkyDogfight && SkyDogfight.isRunning()) return true; } catch (e) {} try { if (window.TasRaidEgg && TasRaidEgg.isRunning()) return true; } catch (e) {}
    try { if (window.CarEgg && CarEgg.debug && CarEgg.debug.scene && CarEgg.debug.scene()) return true; } catch (e) {} return false;
}
// how a track looks from here: is any part of it on screen, how far from the screen centre, and how many metres one pixel is
function look(tr) {
    const o = E3();
    if (o) {
        const v = o.view(), cam = v.camera, th = Math.tan(v.FOV * D2R / 2), asp = cam.aspect, p = new window.THREE.Vector3(); let best = null;
        cam.updateMatrixWorld();
        for (const s of tr.samp) { const w = o.llToWorld(s[0], s[1]); p.set(w.x, w.y, w.z).applyMatrix4(cam.matrixWorldInverse); if (p.z >= -1) continue; const d = -p.z, nx = p.x / d / (th * asp), ny = p.y / d / th; if (Math.abs(nx) > 1 || Math.abs(ny) > 1) continue; const dist = Math.hypot(nx * v.viewW / 2, ny * v.viewH / 2); if (!best || dist < best.dist) best = { dist, mpp: 2 * d * th / v.viewH }; }
        return best;
    }
    if (!map.getBounds().intersects(tr.bb)) return null;
    const sz = map.getSize(), hw = sz.x / 2, hh = sz.y / 2; let best = null;
    for (const s of tr.samp) { const q = map.latLngToContainerPoint(s); if (q.x < 0 || q.y < 0 || q.x > sz.x || q.y > sz.y) continue; const dist = Math.hypot(q.x - hw, q.y - hh); if (!best || dist < best.dist) best = { dist, mpp: mppAtZoom(s[0], map.getZoom()) }; }
    return best;
}
function monitor() {      // 1.28.0: only ends races now: a race starts when the view arrives at a track (goTrack), never by zoom
    if (!tracks.length || !act) return;
    if (document.hidden || othersRunning()) { stopRace(); return; }
    if (window.EggFocus && EggFocus.holds && EggFocus.holds('TrackDayEgg')) return;
    const l = look(act.tr); if (!l || l.mpp > mppAtZoom(act.tr.lat, ZGO) * 4) stopRace();      // the track left the view, or you zoomed well out
}
setInterval(monitor, 250);

/* ===================================== panel (Alt+Shift+R) ===================================== */
const css = document.createElement('style');
css.textContent = `
.td-layer { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 450; display: none; }
.editor-panel.race-panel { z-index: 1601; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s linear 0.3s; visibility: hidden; }
.editor-panel.race-panel.open { visibility: visible; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s; }
.td-row { display: flex; gap: 8px; align-items: flex-start; margin: 4px 0 8px; color: var(--text-2); line-height: 1.35; cursor: pointer; }
.td-field { margin: 0 0 8px; }
.td-field > label { display: block; margin-bottom: 4px; color: var(--text-2); }
.td-field select { width: 100%; padding: 4px 6px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--border-hi); border-radius: 6px; }
.td-val { display: flex; align-items: center; gap: 10px; }
.td-val input[type=range] { flex: 1; min-width: 0; }
.td-val span { min-width: 3.2em; text-align: right; font-variant-numeric: tabular-nums; color: var(--text-2); }
.td-note { margin: 4px 0 8px; color: var(--text-3); font-size: .72rem; line-height: 1.35; }
.td-btns { display: flex; gap: 6px; }
.td-btn { flex: 1; padding: 6px 8px; font: inherit; color: var(--text-2); background: var(--surface); border: 1px solid var(--border-hi); border-radius: 8px; cursor: pointer; }
.td-btn:hover { background: var(--surface-soft); }
.td-status { margin-top: 8px; min-height: 1.2em; color: var(--text-3); font-size: .72rem; }
.race-panel .td-h{font-size:.72rem;font-weight:600;margin:10px 0 5px}.race-panel .td-tracks{display:flex;flex-direction:column;gap:5px;max-height:220px;overflow:auto;margin-bottom:8px}.race-panel .td-track{text-align:left;flex:none}
.race-panel :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }`;
document.head.appendChild(css);
const panel = document.createElement('div'); panel.className = 'editor-panel egg-slot race-panel'; panel.id = 'race-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Track Day race easter egg');
panel.innerHTML = '<div class="editor-panel-header"><div class="editor-panel-title">Track Day race<small>Easter egg \u00b7 Alt+Shift+R to close</small></div><button type="button" class="editor-panel-close td-x" aria-label="Close (Esc)" title="Close (Esc)"><i class="fas fa-times"></i></button></div><div class="editor-panel-body">'
    + '<div class="td-field"><label for="td-laps">Laps</label><select id="td-laps"><option>1</option><option>3</option><option>5</option><option>10</option></select></div>'
    + '<div class="td-field"><label for="td-inc">Crashes</label><select id="td-inc"><option value="0">Off</option><option value=".4">Rare</option><option value="1">Normal</option><option value="2.5">Chaos</option></select></div>'
    + '<label class="td-row"><input type="checkbox" id="td-asphalt"><span>Draw the asphalt (track surface, lines, finish line)</span></label>'
    + '<label class="td-row"><input type="checkbox" id="td-walls"><span>Draw the walls</span></label>'
    + '<p class="td-note">Tracks come from the .osm.pbf file. Pick a track (or press Launch for the nearest one): the view flies there, in 2D or 3D, and the race starts when it arrives. Laps and crashes apply to the next race. Move away or zoom well out to end it.</p>'
    + '<div class="td-h">Race tracks</div><div id="td-tracks" class="td-tracks"></div>'
    + '<div class="td-btns"><button type="button" class="td-btn" id="td-load">Load .osm.pbf\u2026</button><button type="button" class="td-btn" id="td-clear">Forget tracks</button></div>'
    + '<div class="td-status" id="td-status" role="status"></div><p class="td-note" style="margin-top:10px;opacity:.7">trackday-egg.js 1.25.6</p></div>';
(document.querySelector('.map-area') || document.body).appendChild(panel);   // the properties slot, like the Cars, Dino and Dogfight panels
const fileIn = document.createElement('input'); fileIn.type = 'file'; fileIn.accept = '.pbf'; fileIn.style.display = 'none'; document.body.appendChild(fileIn);
const $ = id => panel.querySelector('#' + id);
let opener = null, ticker = 0;
const isOpen = () => panel.classList.contains('open');
let listSig = '';
function trackList() {                                  // every race track found in the .osm.pbf: click one to go there (2D or 3D)
    const box = $('td-tracks'), sig = tracks.map(t => t.name + '|' + t.lat).join(';'); if (sig === listSig) return; listSig = sig; box.textContent = '';
    if (!tracks.length) { const e = document.createElement('div'); e.className = 'td-note'; e.textContent = 'None yet.'; box.appendChild(e); return; }
    tracks.forEach((tr, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'td-btn td-track'; b.title = 'Go to this track'; b.innerHTML = '<i class="fas fa-flag-checkered"></i> '; b.append(tr.name || ('Race track ' + (i + 1)));
        b.addEventListener('click', () => { goTrack(tr); showToast('Heading to ' + (tr.name || ('race track ' + (i + 1))), 'fa-flag-checkered'); }); box.appendChild(b); });   // 1.27.0: always a toast, so a click is never silent
}
let goSeq = 0;
function stopOthers() {      // the race is the egg you asked for: any other egg that is running is stopped (a race never runs beside another egg)
    try { ((window.AE_EGGS && window.AE_EGGS.defs) || []).forEach((d) => { if (d.key === 'race' || d.always || d.util) return; const a = window[d.global]; if (a && a.isRunning && a.isRunning()) (a.stop || a.die || (() => {})).call(a); }); } catch (e) { console.debug(e); }
}
async function goTrack(tr) {      // go to the track (2D map or 3D camera, whichever is up), then start the race as soon as the view has arrived
    const my = ++goSeq;
    try {
        if (act && act.tr !== tr) stopRace(); tr.hold = false; note = ''; stopOthers(); status();
        const size = tr.bb ? Math.max(120, map.distance(tr.bb.getSouthWest(), tr.bb.getNorthEast())) : 800, s0 = tr.samp && tr.samp[0] ? tr.samp[0] : [tr.lat, tr.lon];      // the start/finish area, not the middle of the infield
        const o = E3(), v = o ? o.view() : null, need = v ? mppAtZoom(tr.lat, ZGO) * v.viewH / (2 * Math.tan(v.FOV * D2R / 2)) * .7 : 0;
        if (AEH.goTo) await AEH.goTo(s0, { zoom: ZGO, pitch: 50, range: v ? Math.max(80, Math.min(size * 1.1, need)) : undefined });
        else map.setView(s0, ZGO, { animate: true });
        for (let n = 0; n < 40 && othersRunning(); n++) await new Promise((r) => setTimeout(r, 250));      // a dying dinosaur scene still counts as running for a few seconds
        if (my !== goSeq || act || activating) return;
        startRace(tr);
    } catch (e) { console.debug(e); }
}
function status() {
    if (!isOpen()) return; trackList(); let t = note;
    if (!t) { if (act) t = (act.tr.name || 'Track') + ': ' + (race.over ? 'finished, cars parked until you leave the view' : race.t < 0 ? 'on the grid' : 'racing'); else if (tracks.length && P.on && othersRunning()) t = 'Waiting: another egg is running'; else if (tracks.length) t = tracks.length + ' race track' + (tracks.length > 1 ? 's' : '') + (srcName ? ' from ' + srcName : '') + '. Pick one to race on it.'; else t = 'No race tracks yet. Press Load .osm.pbf\u2026 and choose your Tasmania file.'; }
    $('td-status').textContent = t;
}
function syncUI() { $('td-laps').value = String(P.laps); $('td-inc').value = String(P.inc); $('td-asphalt').checked = P.asphalt; $('td-walls').checked = P.walls; }
function open() { if (isOpen()) return; opener = document.activeElement; syncUI(); if (AEH.closeEditorPanel) { try { AEH.closeEditorPanel(); } catch (e) {} } panel.classList.add('open'); if (AEH.syncDock) AEH.syncDock(); status(); clearInterval(ticker); ticker = setInterval(status, 1000); }
function close() { if (!isOpen()) return; panel.classList.remove('open'); if (AEH.syncDock) AEH.syncDock(); clearInterval(ticker); if (opener && opener.focus && document.contains(opener)) { try { opener.focus(); } catch (e) {} } opener = null; }
const toggle = () => (isOpen() ? close() : open());
panel.querySelector('.td-x').addEventListener('click', close);
$('td-laps').addEventListener('change', e => { P.laps = +e.target.value; store.set('laps', P.laps); });
$('td-inc').addEventListener('change', e => { P.inc = +e.target.value; store.set('inc', P.inc); });
$('td-asphalt').addEventListener('change', e => { P.asphalt = e.target.checked; store.set('asphalt', P.asphalt); if (asphaltG) asphaltG.visible = P.asphalt; });
$('td-walls').addEventListener('change', e => { P.walls = e.target.checked; store.set('walls', P.walls); if (wallsG) wallsG.visible = P.walls; });
$('td-load').addEventListener('click', () => fileIn.click());
$('td-clear').addEventListener('click', () => { clearTracks(); });
fileIn.addEventListener('change', () => { const fs = fileIn.files; if (fs && fs.length) { const E = window.Earth3D; if (E && E.loadOsmFiles) E.loadOsmFiles(fs); else onOsmFile(fs[0]); } fileIn.value = ''; });     // Earth3D reads the buildings and hands the same file to onOsmFile
window.addEventListener('keydown', e => {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyR') { e.preventDefault(); e.stopPropagation(); toggle(); return; }
    if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopPropagation(); close(); }
}, true);

window.TrackDayEgg = {
    version: 1, rev: 3, toggle, open, close, isOpen, onOsmFile, onOsmWays, stop: stopRace, die: stopRace, isDying: () => false, isRunning: () => !!act || activating,
    // objects the egg camera (egg-focus/egg-focus.js) can select and track: screen px for the current view (2D map or Earth3D), plus lat / lng for the camera
    focusObjects: () => {
        if (!act || !cur || !cars.length) return [];
        const o = act.kind === '3d' ? E3() : null, out = [], z = map.getZoom();
        for (const k of cars) {
            if (k.mode === 'out' || !k.o || !k.o.group) continue;
            const g = k.o.group, ll = llOf(cur, g.position.x, g.position.z); let sx, sy, r, vis = true;
            if (o) {
                const v = o.view(), w = new g.position.constructor(); g.getWorldPosition(w); const d = v.camera.position.distanceTo(w); w.project(v.camera);
                sx = (w.x * .5 + .5) * v.viewW; sy = (-w.y * .5 + .5) * v.viewH; vis = w.z > -1 && w.z < 1 && sx > -40 && sy > -40 && sx < v.viewW + 40 && sy < v.viewH + 40;
                r = Math.max(12, 4.2 * v.viewH / (2 * Math.max(d, 1) * Math.tan(v.FOV * Math.PI / 360)));
            } else { const p = map.latLngToContainerPoint(ll), mpp = 40075016 * Math.cos(ll[0] * Math.PI / 180) / (256 * Math.pow(2, z)); sx = p.x; sy = p.y; r = Math.max(12, 4.2 / mpp); }
            out.push({ ref: k, label: 'Car ' + (k.num != null ? k.num : k.i + 1), sub: Math.round((k.v || 0) * 3.6) + ' km/h', sx, sy, r, vis, lat: ll[0], lng: ll[1] });
        }
        return out;
    },
    debug: { advance(sec) { if (!act) return; for (let t = 0; t < sec; t += 1 / 60) { race.t += 1 / 60; if (race.t > 0 && (!race.over || cars.some(c => c.mode === 'fin' && c.v > .05))) sim(1 / 60); } cars.forEach(c => place(c, 0)); }, prefs: P, tracks: () => tracks, setTracks, active: () => act, cars: () => cars, race: () => race, S: () => S, look, monitor, mppAtZoom, startRace, stopRace, scene2: () => scene2 }
};
const restoredP = restoreTracks();
// launch: used by the Easter eggs list / button / hotkey. Opens the panel and flies to the track nearest the view; the race starts when the track is close enough.
async function launch() {
    open();
    const LD = AEH.loading; if (LD) LD.begin('Track Day race', 'Reading saved race tracks\u2026');
    try { await restoredP; } catch (e) {} finally { if (LD) LD.end(); }
    if (!tracks.length) { note = 'No race tracks yet. Press Load .osm.pbf\u2026 and choose your Tasmania file; the tracks are remembered after that.'; status(); showToast('Track Day needs race tracks from your .osm.pbf: press Load .osm.pbf\u2026 in the panel', 'fa-flag-checkered', { duration: 6000 }); return false; }
    const o = E3(), c = o && window.Earth3D.cam ? window.Earth3D.cam.get() : map.getCenter(), lat = c.lat, lng = c.lng !== undefined ? c.lng : c.lon;
    let best = null, bd = 1e18; for (const tr of tracks) { const d = map.distance([lat, lng], [tr.lat, tr.lon]); if (d < bd) { bd = d; best = tr; } }
    note = ''; goTrack(best); showToast('Heading to ' + (best.name || 'the nearest race track'), 'fa-flag-checkered'); return true;
}
window.TrackDayEgg.launch = launch; window.TrackDayEgg.goTrack = goTrack;
})();
