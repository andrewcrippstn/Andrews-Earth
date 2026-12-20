# Mock harness for the Tasmania raid egg (no Leaflet / three.js here): stub host, map, Earth3D (+ buildings) and THREE.
from playwright.sync_api import sync_playwright
M=open('/home/claude/proj/sky-egg/sky-models.js').read(); R=open('/home/claude/proj/tas-raid-egg/tas-raid-egg.js').read()
html='<html><body style="margin:0"><div class="map-area" id="ma" style="position:relative;width:1000px;height:640px"><div id="map" style="position:absolute;inset:0"></div><div id="editor-panel"></div></div></body></html>'
setup='''
window.__mode='off'; window.__dmg=[]; window.__toasts=[];
const ed=document.getElementById('editor-panel');
let zoom=14;
window.AE_EGG_HOST={apiVersion:1,overlayPanelIds:[],mapAreaEl:document.getElementById('ma'),editorPanel:ed,closeEditorPanel(){},syncDock(){},showToast:t=>{window.__toasts.push(t)},
 map:{getSize:()=>({x:1000,y:640}),getZoom:()=>zoom,getCenter:()=>({lat:-42.8826,lng:147.3257}),on(){},setView(c,z){zoom=z},latLngToContainerPoint:()=>({x:500,y:320})}};
// a fake city: 40x40 buildings of 25 m around the centre
const bl=[];for(let a=-20;a<20;a++)for(let b=-20;b<20;b++){const la=-42.8826+a*0.0004,lo=147.3257+b*0.0005;bl.push({i:bl.length,lat:la,lng:lo,pts:[la-.0001,lo-.0001,la-.0001,lo+.0001,la+.0001,lo+.0001,la+.0001,lo-.0001],h:8,dmg:0})}
class V3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}set(x,y,z){this.x=x;this.y=y;this.z=z;return this}applyMatrix4(){return this}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}normalize(){return this}}
class M4{makeBasis(){return this}scale(){return this}setPosition(){return this}copy(){return this}}
class Obj{constructor(g){this.geometry=g;this.children=[];this.rotation={x:0,y:0};this.userData={props:[]};this.matrix={copy(){}};this.position={set(){}};this.scale={set(){}};this.quaternion={setFromUnitVectors(){}}}add(o){this.children.push(o)}remove(o){this.children=this.children.filter(c=>c!==o)}}
class BG{constructor(){this.attributes={}}setAttribute(n,a){this.attributes[n]=a}setDrawRange(a,b){this.dr=[a,b]}dispose(){}}
class BA{constructor(a){this.array=a}}
window.THREE={Vector3:V3,Vector2:class{constructor(x,y){this.x=x;this.y=y}},Matrix4:M4,Group:Obj,Mesh:Obj,Line:Obj,LineSegments:Obj,Points:Obj,BufferGeometry:BG,BufferAttribute:BA,Float32BufferAttribute:class extends BA{constructor(a){super(new Float32Array(a))}},
 LineBasicMaterial:class{},PointsMaterial:class{},Color:class{},FrontSide:0,ShaderMaterial:class{},NormalBlending:1,AdditiveBlending:2,MeshBasicMaterial:class{},CylinderGeometry:class{rotateZ(){}},CircleGeometry:class{},PlaneGeometry:class{},DoubleSide:2,ShapeUtils:{triangulateShape:c=>{const r=[];for(let i=1;i<c.length-1;i++)r.push([0,i,i+1]);return r}}};
window.Earth3D={mode:()=>window.__mode,cam:{get:()=>({lat:-42.8826,lng:147.3257,range:3000,heading:0,pitch:50})},
 buildings:{count:()=>bl.length,near:(la,lo,r)=>bl.filter(b=>Math.hypot((b.lat-la)*111320,(b.lng-lo)*81000)<r),damage(l,v){window.__dmg.push([l.length,v])},reset(){return 0}},
 overlay:{ready:()=>true,add(o){window.__ov=o},remove(){window.__ov=null},llToWorld:(la,lo)=>({x:(lo-147)*1e5,y:0,z:-(la+43)*1e5}),scaleAt:()=>1,
  view:()=>({camera:{aspect:1.5,matrixWorldInverse:{},updateMatrixWorld(){}},FOV:50,viewW:1000,viewH:640}),invalidate(){}}};
'''
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1100,'height':700}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.set_content(html); pg.evaluate(setup); pg.add_script_tag(content=M); pg.add_script_tag(content=R); pg.wait_for_timeout(300)
    print('api',pg.evaluate('Object.keys(TasRaidEgg)'))
    print('reason (auto, busy):',pg.evaluate('TasRaidEgg.debug.skyReason()'))
    print('start',pg.evaluate("TasRaidEgg.start('carrier')"))
    pg.evaluate("TasRaidEgg.debug.P.speed=4")
    for i in range(300):
        pg.wait_for_timeout(100); D=pg.evaluate('TasRaidEgg.debug.state()&&TasRaidEgg.debug.state().stats.bombsDropped')
        if D and D>=8: break
    pg.wait_for_timeout(600); pg.screenshot(path='raid2d.png')
    print('objs',pg.evaluate('TasRaidEgg.focusObjects().slice(0,3).map(o=>[o.label,Math.round(o.sx),Math.round(o.sy),o.vis])'))
    pg.evaluate("window.__mode='free'"); 
    for i in range(15):
        pg.wait_for_timeout(100); pg.evaluate('window.__ov&&window.__ov.update()')
    print('3D attached',pg.evaluate('!!window.__ov'),'canvas display',pg.evaluate("document.getElementById('raidegg-canvas').style.display"),'meshes',pg.evaluate('window.__ov?window.__ov.group.children.length:0'),'3D obj ll',pg.evaluate('TasRaidEgg.focusObjects().slice(0,1).map(o=>[o.lat&&+o.lat.toFixed(4),Math.round(o.sx)])'))
    pg.evaluate("TasRaidEgg.setTimeScale&&0"); pg.evaluate("TasRaidEgg.debug.P.speed=4")
    for i in range(600):
        pg.wait_for_timeout(100)
        if not pg.evaluate('TasRaidEgg.isRunning()'): break
        pg.evaluate('window.__ov&&window.__ov.update()')
    print('running at end',pg.evaluate('TasRaidEgg.isRunning()'),'building damage calls',pg.evaluate('window.__dmg.slice(0,3)'),'total',pg.evaluate('window.__dmg.length'))
    print('state',pg.evaluate('(()=>{const D=TasRaidEgg.debug.state();return D&&[D.t.toFixed(0),D.over,D.fires.length,D.planes.filter(p=>p.state!=="gone").map(p=>p.role+":"+p.state).join(",")]})()'))
    print('toasts',[t[:90] for t in pg.evaluate('window.__toasts')])
    print('errors',errs[:6]); b.close()
