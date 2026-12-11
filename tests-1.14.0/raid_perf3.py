# Mock harness for the Tasmania raid egg (no Leaflet / three.js here): stub host, map, Earth3D (+ buildings) and THREE.
from playwright.sync_api import sync_playwright
M=open('/home/claude/proj/sky-egg/sky-models.js').read(); import os
R=open('/home/claude/proj/tas-raid-egg/tas-raid-egg.js').read()
V=os.environ.get('V','')
if V=='noplane': R=R.replace('renderPlane(ctx, p.mk','0&&renderPlane(ctx, p.mk').replace('shadowPlane(ctx, p.mk','0&&shadowPlane(ctx, p.mk')
if V=='nosmoke': R=R.replace("if (q.type !== 'smoke' && q.type !== 'puff') continue; const u","continue; const u")
if V=='nopaint1': R=R.replace('for (const b of S.dirtyB) paintOne(b, S.cT, w, h);','')
if V=='nofire': R=R.replace('ctx.drawImage(fspr,','0&&ctx.drawImage(fspr,')

html='<html><body style="margin:0"><div class="map-area" id="ma" style="position:relative;width:1900px;height:1000px"><div id="map" style="position:absolute;inset:0"></div><div id="editor-panel"></div></div></body></html>'
setup='''
window.__mode='off'; window.__dmg=[]; window.__toasts=[];
const ed=document.getElementById('editor-panel');
let zoom=14;
window.AE_EGG_HOST={apiVersion:1,overlayPanelIds:[],mapAreaEl:document.getElementById('ma'),editorPanel:ed,closeEditorPanel(){},syncDock(){},showToast:t=>{window.__toasts.push(t)},
 map:{getSize:()=>({x:1900,y:1000}),getZoom:()=>zoom,getCenter:()=>({lat:-42.8826,lng:147.3257}),on(){},setView(c,z){zoom=z},latLngToContainerPoint:(ll)=>{const la=ll.lat!==undefined?ll.lat:ll[0],lo=ll.lng!==undefined?ll.lng:ll[1],mpp=40075016.686*Math.cos(-42.8826*Math.PI/180)/(256*Math.pow(2,zoom));return {x:950+(lo-147.3257)*81700/mpp,y:500-(la+42.8826)*111320/mpp}}}};
// a fake city: 40x40 buildings of 25 m around the centre
const bl=[];for(let a=-100;a<100;a++)for(let b=-100;b<100;b++){const la=-42.8826+a*0.0004,lo=147.3257+b*0.0005;bl.push({i:bl.length,lat:la,lng:lo,pts:[la-.0001,lo-.0001,la-.0001,lo+.0001,la+.0001,lo+.0001,la+.0001,lo-.0001],h:8,dmg:0})}
class V3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}set(x,y,z){this.x=x;this.y=y;this.z=z;return this}applyMatrix4(){return this}}
class M4{makeBasis(){return this}scale(){return this}setPosition(){return this}copy(){return this}}
class Obj{constructor(g){this.geometry=g;this.children=[];this.rotation={x:0,y:0};this.userData={props:[]};this.matrix={copy(){}};this.position={set(){}}}add(o){this.children.push(o)}remove(o){this.children=this.children.filter(c=>c!==o)}}
class BG{constructor(){this.attributes={}}setAttribute(n,a){this.attributes[n]=a}setDrawRange(a,b){this.dr=[a,b]}dispose(){}}
class BA{constructor(a){this.array=a}}
window.THREE={Vector3:V3,Vector2:class{constructor(x,y){this.x=x;this.y=y}},Matrix4:M4,Group:Obj,Mesh:Obj,Line:Obj,LineSegments:Obj,Points:Obj,BufferGeometry:BG,BufferAttribute:BA,Float32BufferAttribute:class extends BA{constructor(a){super(new Float32Array(a))}},
 LineBasicMaterial:class{},PointsMaterial:class{},ShaderMaterial:class{},NormalBlending:1,AdditiveBlending:2,MeshBasicMaterial:class{},CircleGeometry:class{},PlaneGeometry:class{},DoubleSide:2,ShapeUtils:{triangulateShape:c=>{const r=[];for(let i=1;i<c.length-1;i++)r.push([0,i,i+1]);return r}}};
window.Earth3D={mode:()=>window.__mode,cam:{get:()=>({lat:-42.8826,lng:147.3257,range:3000,heading:0,pitch:50})},
 buildings:{count:()=>bl.length,near:(la,lo,r)=>bl.filter(b=>Math.hypot((b.lat-la)*111320,(b.lng-lo)*81000)<r),damage(l,v){window.__dmg.push([l.length,v])},reset(){return 0}},
 overlay:{ready:()=>true,add(o){window.__ov=o},remove(){window.__ov=null},llToWorld:(la,lo)=>({x:(lo-147)*1e5,y:0,z:-(la+43)*1e5}),scaleAt:()=>1,
  view:()=>({camera:{aspect:1.5,matrixWorldInverse:{},updateMatrixWorld(){}},FOV:50,viewW:1000,viewH:640}),invalidate(){}}};
'''

import sys
Z=float(sys.argv[1]) if len(sys.argv)>1 else 14
pre="""window.__ft=[];const _raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>_raf(t=>{const a=performance.now();f(t);window.__ft.push(performance.now()-a)});"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080},device_scale_factor=2); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.set_content(html); pg.evaluate(setup); pg.evaluate("zoom=%s"%Z) if False else None
    pg.evaluate(pre); pg.evaluate('window.AE_EGG_HOST.map.setView([0,0],%s)'%Z); pg.add_script_tag(content=M); pg.add_script_tag(content=R); pg.wait_for_timeout(300)
    pg.evaluate("TasRaidEgg.debug.P.speed=3")
    print('start',pg.evaluate("TasRaidEgg.start('carrier')"))
    for k in range(10):
        pg.wait_for_timeout(2500)
        r=pg.evaluate("(()=>{const f=window.__ft.splice(0);f.sort((a,b)=>a-b);const D=TasRaidEgg.debug.state();return [f.length,f.length?(f.reduce((a,b)=>a+b,0)/f.length).toFixed(1):0,f.length?f[Math.floor(f.length*.95)].toFixed(1):0,D&&D.parts.length,D&&D.planes.length,D&&D.fires.length]})()")
        print('frames,mean ms,p95 ms,parts,planes,fires',r)
    print(errs[:3]); b.close()
