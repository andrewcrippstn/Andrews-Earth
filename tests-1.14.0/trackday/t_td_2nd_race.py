import sys, math
sys.path.insert(0,'/home/claude/proj/proj/tests-1.14.0')
from e3dboot import *
import mkpbf
LAT, LON = -42.88, 147.33
pts=[]
for i in range(120):
    a=2*math.pi*i/120; pts.append((LAT+280*math.sin(a)/110574, LON+560*math.cos(a)/(111320*math.cos(LAT*math.pi/180))))
mkpbf.write('/tmp/race.osm.pbf',[(1,pts,{'highway':'raceway','name':'Test Circuit','sport':'motor'})])
H='AE_EGG_HOST.map'
LON2 = LON + 560/(111320*math.cos(LAT*math.pi/180))
from PIL import Image
import io
def asphalt(pg, tag):
    pts=pg.evaluate("""()=>{const t=TrackDayEgg.debug.tracks()[0], m=AE_EGG_HOST.map, r=document.getElementById('map').getBoundingClientRect(), out=[];
      for(let i=0;i<t.route.length;i+=6){const q=t.route[i], ll=[t.lat-q[1]/110574, t.lon+q[0]/t.kx]; const c=m.latLngToContainerPoint(ll); if(c.x>5&&c.y>5&&c.x<r.width-5&&c.y<r.height-5) out.push([c.x+r.left,c.y+r.top]);} return out}""")
    im=Image.open(io.BytesIO(pg.screenshot())).convert('RGB'); hit=0
    for x,y in pts:
        px=im.getpixel((int(x),int(y))); hit+= (abs(px[0]-px[1])<14 and px[0]<130)
    print(tag,'asphalt hits',hit,'of',len(pts))
def probe(pg, tag):
    r=pg.evaluate("""()=>{const a=TrackDayEgg.debug.active(); const c=document.querySelector('.td-layer'); return {kind:a&&a.kind, vis:c&&getComputedStyle(c).display}}""")
    print(tag, r)
with sync_playwright() as p:
    b,pg,errs=boot(p,hgt=True,eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined',timeout=15000)
    pg.set_input_files('input[type=file][accept=".pbf"]','/tmp/race.osm.pbf'); pg.wait_for_timeout(3000)
    pg.evaluate("TrackDayEgg.debug.prefs.laps=1")
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],15,{{animate:false}})"); pg.wait_for_timeout(800)
    pg.evaluate("Earth3D.enter()"); pg.wait_for_function("Earth3D.mode()==='free'",timeout=30000); pg.wait_for_timeout(1000)
    pg.evaluate(f"Earth3D.flyTo({LAT},{LON2},220)"); pg.wait_for_timeout(6000); probe(pg,'3d')
    pg.click('#e3d-vtog'); pg.wait_for_timeout(3000); probe(pg,'2d after leave'); asphalt(pg,'first')
    pg.screenshot(path='/tmp/claude-0/td1.png')
    pg.evaluate(f"{H}.setView([{LAT+0.2},{LON2}],15,{{animate:false}})"); pg.wait_for_timeout(2500); probe(pg,'away')
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],15,{{animate:false}})"); pg.wait_for_timeout(1200)
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],18,{{animate:false}})"); pg.wait_for_timeout(4000); probe(pg,'back'); asphalt(pg,'second')
    pg.screenshot(path='/tmp/claude-0/td2.png')
    print(errs[:5]); b.close()
