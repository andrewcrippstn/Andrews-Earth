from e3dboot import *
ok=True
def check(n,c,i=''):
    global ok; ok&=bool(c); print(('PASS ' if c else 'FAIL ')+n,i)
M="AE_EGG_HOST.map"
with sync_playwright() as p:
    b,pg,errs=boot(p, eggs=True); logs=[]
    pg.on('console', lambda m: logs.append(m.text))
    pg.evaluate(f"{M}.setView([-42.45,146.6],14,{{animate:false}})"); pg.wait_for_timeout(300)
    c0=pg.evaluate(f"[{M}.getCenter().lat,{M}.getCenter().lng,{M}.getZoom()]")
    pg.evaluate("Earth3D.setBearing(30)"); pg.wait_for_timeout(300)
    pg.click('#e3d-toggle'); settle(pg); pg.wait_for_timeout(500)
    h=pg.evaluate("Earth3D.debug.cam.heading"); check('3D opens with the 2D rotation as its heading', abs(h+0.5236)<0.05 and pg.evaluate("Earth3D.bearing()")==0, h)
    pg.click('#tool-placemark'); pg.wait_for_timeout(3500); check('draw tool flattens the view and activates', pg.evaluate("Earth3D.mode()")=='flat' and pg.evaluate("document.getElementById('tool-placemark').classList.contains('active')"))
    pg.evaluate("document.getElementById('draw-status-cancel')&&document.getElementById('draw-status-cancel').click()")
    pg.click('#e3d-toggle'); pg.wait_for_timeout(1500)
    c1=pg.evaluate(f"[{M}.getCenter().lat,{M}.getCenter().lng,{M}.getZoom(),Earth3D.mode()]")
    check('back to 2D at the same place', c1[3]=='off' and abs(c1[0]-c0[0])<0.004 and abs(c1[1]-c0[1])<0.004, c1)
    check('Leaflet drag/scroll restored', pg.evaluate(f"{M}.dragging.enabled()&&{M}.scrollWheelZoom.enabled()"))
    # idle eggs never start in 3D (eggs enabled, wait well past their idle trigger)
    pg.click('#e3d-toggle'); settle(pg)
    pg.wait_for_timeout(40000); check('no egg starts by itself in 3D after 40 s idle', not pg.evaluate("DinoEgg.scenes().length>0||SkyDogfight.isRunning()") and pg.evaluate("Earth3D.mode()")=='free')
    print('errors',errs[:4]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
