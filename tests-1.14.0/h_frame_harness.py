import re, sys, json
from playwright.sync_api import sync_playwright
SRC='/home/claude/proj/sea-creatures-egg/sea-creatures-egg.js'
src=open(SRC,encoding='utf-8').read()
a=src.index('function drawFrame(){'); b=src.index('    let ZA_TAKEN')
fn=src[a:b]
uref=re.search(r'const UREF = .*?;',src).group(0)
html='''<html><body style="margin:0;background:#789"><div id="m" style="position:relative;width:900px;height:700px;overflow:hidden"></div>
<script src="file:///home/claude/proj/sea-creatures-egg/sea-creatures-assets.js"></script></body></html>'''
open('h.html','w').write(html)
js_setup='''
(()=>{
const R=6378137, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const REG={lat0:-45.4,lat1:-38.6,lon0:141.2,lon1:152};
const INK='#3b2a1a', PAPER='#e6d5a8', BW={none:0,double:20,chequer:26,graduated:38,rope:24,ornate:34,eng:40};
const d2b=u=>{const [hd,dt]=u.split(','),m=/data:([^;]+)/.exec(hd)[1],bin=atob(dt),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return URL.createObjectURL(new Blob([a],{type:m}))};
let BDA={strips:{},corners:{},centres:{},paper:{}}, PXA={edges:{},creases:{},stains:{},leather:{},baize:{},slate:{},cherry:{},parquet:{},darkwood:{},linen:{},burlap:{},curl:{}};
const WITH=window.__assets;
if(WITH){const A=window.TM_ASSETS;BDA=A.BDA;PXA=A.PXA;
 for(const g of ['strips','corners','centres'])for(const k in BDA[g])BDA[g][k].b=d2b(BDA[g][k].url);
 if(BDA.paper&&BDA.paper.url)BDA.paper.b=d2b(BDA.paper.url);
 for(const k in PXA.edges)PXA.edges[k].b=d2b(PXA.edges[k].url);
 for(const k of ['creases','stains','leather','baize','slate','cherry','parquet','darkwood','linen','burlap'])if(PXA[k]&&PXA[k].url)PXA[k].b=d2b(PXA[k].url);}
const el=document.getElementById('m'); const fr=document.createElement('div'); fr.style.cssText='position:absolute;inset:0'; el.appendChild(fr);
let Z=6;
const proj=(lat,lon)=>[R*lon*Math.PI/180, R*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))];
const c0=proj(-42,146.5);
const map={getZoom:()=>Z,getContainer:()=>el,latLngToContainerPoint:([lat,lon])=>{const k=256*2**Z/(2*Math.PI*R),p=proj(lat,lon);return {x:450+(p[0]-c0[0])*k,y:350-(p[1]-c0[1])*k}}};
window.__cfg=null; const cfg=()=>window.__cfg;
'''
fnx=fn.replace('function drawFrame(){','window.__draw=function drawFrame(){')
tail=uref+'\n'
full=js_setup+tail+fnx+'\nwindow.__setZ=z=>{Z=z};window.__fr=fr;\n})();'
open('hjs.js','w').write(full)
with sync_playwright() as p:
    br=p.chromium.launch(); 
    for with_assets in (True,False):
        pg=br.new_page(viewport={'width':900,'height':700}); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.goto('file://'+__import__('os').getcwd()+'/h.html'); pg.wait_for_timeout(500)
        pg.evaluate('w=>{window.__assets=w}',with_assets)
        pg.add_script_tag(content=full)
        cases=[('eng','tornA'),('graduated','burn2'),('rope','deckledP')] if with_assets else [('double','deckled'),('chequer','burnt')]
        for brd,pe in cases:
            for z in (3,4,5,6,7):
                pg.evaluate('''([b,e,z])=>{window.__setZ(z);window.__cfg={brd:b,pe:e,ps:['same','same','same','same'],eg:['acanthus','acanthus','fleur'],rough:1,sh:true,cr:true,stn:true,cu:false,z0:0,z1:7,sf:'leather',col:'#1b140d'};window.__draw();}''',[brd,pe,z])
                pg.wait_for_timeout(250)
                pg.screenshot(path=f'o_{int(with_assets)}_{brd}_{z}.png')
        print(with_assets,'errors',errs)
    br.close()
