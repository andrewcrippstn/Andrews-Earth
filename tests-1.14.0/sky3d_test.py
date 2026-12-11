# Mock harness for the Dogfight 3D view (no Leaflet / three.js here): stubs for the host, Earth3D and the bits of THREE that sky-egg uses.
from playwright.sync_api import sync_playwright
M=open('/home/claude/proj/sky-egg/sky-models.js').read(); S=open('/home/claude/proj/sky-egg/sky-egg.js').read()
html='<html><body style="margin:0"><div class="map-area" id="ma" style="position:relative;width:1000px;height:640px"><div id="map" style="position:absolute;inset:0"></div><div id="editor-panel"></div></div></body></html>'
setup='''
window.__mode='free'; window.__inv=0; window.__added=0;
const ed=document.getElementById('editor-panel');
window.AE_EGG_HOST={apiVersion:1,overlayPanelIds:[],mapAreaEl:document.getElementById('ma'),editorPanel:ed,closeEditorPanel(){},syncDock(){},showToast:t=>{window.__toast=t},
 map:{getSize:()=>({x:1000,y:640,divideBy:k=>({x:500,y:320})}),getZoom:()=>10,on(){},latLngToContainerPoint:()=>({x:500,y:320}),containerPointToLatLng:()=>({lat:-42,lng:146}),project:()=>({subtract:()=>({add:()=>({x:0,y:0})})})}};
class V3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}set(x,y,z){this.x=x;this.y=y;this.z=z;return this}applyMatrix4(){return this}}
class M4{makeBasis(){return this}scale(){return this}setPosition(){return this}copy(){return this}}
class Obj{constructor(g){this.geometry=g;this.children=[];this.rotation={x:0,y:0};this.userData={props:[]};this.matrix={copy(){}};this.position={set(){}}}add(o){this.children.push(o)}remove(o){this.children=this.children.filter(c=>c!==o)}}
class BG{constructor(){this.attributes={}}setAttribute(n,a){this.attributes[n]=a}setDrawRange(a,b){this.dr=[a,b]}dispose(){}}
class BA{constructor(a){this.array=a}}
window.THREE={Vector3:V3,Vector2:class{constructor(x,y){this.x=x;this.y=y}},Matrix4:M4,Group:Obj,Mesh:Obj,Line:Obj,LineSegments:Obj,Points:Obj,BufferGeometry:BG,BufferAttribute:BA,Float32BufferAttribute:class extends BA{constructor(a){super(new Float32Array(a))}},
 LineBasicMaterial:class{},PointsMaterial:class{},Color:class{},FrontSide:0,ShaderMaterial:class{},NormalBlending:1,AdditiveBlending:2,MeshBasicMaterial:class{},CircleGeometry:class{},PlaneGeometry:class{},DoubleSide:2,ShapeUtils:{triangulateShape:c=>{const r=[];for(let i=1;i<c.length-1;i++)r.push([0,i,i+1]);return r}}};
const grp=[];
window.Earth3D={mode:()=>window.__mode,cam:{get:()=>({lat:-42.9,lng:147.3,range:4000,heading:0,pitch:50})},
 overlay:{ready:()=>true,add(o){window.__ov=o;window.__added++},remove(o){window.__ov=null},llToWorld:(la,lo)=>({x:(lo-147)*1e5,y:0,z:-(la+43)*1e5}),scaleAt:()=>1,groundAt:()=>0,
  view:()=>({camera:{aspect:1.5,matrixWorldInverse:{},updateMatrixWorld(){}},FOV:50,viewW:1000,viewH:640,ex:1,mode:'free'}),invalidate(){window.__inv++}}};
'''
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1100,'height':700}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.set_content(html); pg.evaluate(setup); pg.add_script_tag(content=M); pg.add_script_tag(content=S); pg.wait_for_timeout(300)
    print('api',pg.evaluate('typeof SkyDogfight'), pg.evaluate('Object.keys(window.SkyDogfight||{})'))
    r=pg.evaluate('SkyDogfight.start&&SkyDogfight.start()'); print('start',r)
    for i in range(30):
        pg.wait_for_timeout(100); pg.evaluate('window.__ov&&window.__ov.update()')
    print('overlay attached',pg.evaluate('window.__added'),'invalidates',pg.evaluate('window.__inv'),'canvas display',pg.evaluate("document.getElementById('skyegg-canvas').style.display"))
    print('objs',pg.evaluate('SkyDogfight.focusObjects().slice(0,3).map(o=>[o.label,Math.round(o.sx),Math.round(o.sy),Math.round(o.r),o.vis,o.lat&&+o.lat.toFixed(3)])'))
    print('meshes',pg.evaluate('window.__ov.group.children.length'))
    pg.evaluate("window.__mode='off'"); pg.wait_for_timeout(600); print('back to 2D: attached',pg.evaluate('window.__ov'),'canvas',pg.evaluate("document.getElementById('skyegg-canvas').style.display||'shown'"))
    print('errors',errs[:6]); b.close()
