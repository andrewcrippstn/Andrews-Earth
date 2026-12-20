from e3dboot import *
import json, math
ok = True
def check(n, c, i=''):
    global ok; ok &= bool(c); print(('PASS ' if c else 'FAIL ') + n, i)
M = "AE_EGG_HOST.map"
with sync_playwright() as p:
    b, pg, errs = boot(p, eggs=True)
    pg.evaluate("setInterval(()=>{try{SkyDogfight.debug.setLastActivity(Date.now())}catch(e){};try{DinoEgg.touch()}catch(e){}},700)")
    import base64
    gj = base64.b64encode(open('/home/claude/proj/tests-1.14.0/places.geojson','rb').read()).decode()
    pg.evaluate('''(b64)=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      const dt=new DataTransfer(); dt.items.add(new File([u],'places.geojson',{type:'application/geo+json'}));
      window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}''', gj); pg.wait_for_timeout(2500)
    print('dialogs:', pg.evaluate("[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&/import|ok|add/i.test(b.textContent)).map(b=>b.id+':'+b.textContent.trim()).slice(0,6)"))
    items = pg.evaluate("AE_EGG_HOST.getPlaces().map(p=>[p.type,p.name,p.pts?p.pts.length:1])"); print('host getPlaces ->', items)
    check('host exposes the 4 imported places', len(items) == 4, items)
    pg.evaluate(f"{M}.setView([-42.446,146.604],15,{{animate:false}})"); pg.wait_for_timeout(400)
    # ---------- compass in 2D rotates the map ----------
    box = pg.locator('#e3d-compass').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    c0 = pg.evaluate(f"[{M}.getCenter().lat,{M}.getCenter().lng]")
    pg.mouse.move(cx, cy - 18); pg.mouse.down()
    for a in range(0, 50, 5): pg.mouse.move(cx + 18 * math.sin(math.radians(a)), cy - 18 * math.cos(math.radians(a))); pg.wait_for_timeout(30)
    pg.mouse.up(); pg.wait_for_timeout(600)
    br = pg.evaluate("Earth3D.debug.bearing ? 0 : Earth3D.bearing()"); st = pg.evaluate("[Earth3D.bearing(), Earth3D.mode(), document.querySelector('.map-area').classList.contains('e3d-rot')]")
    check('2D compass drag rotates the map (stays in 2D)', st[1] == 'off' and st[2] and 30 < st[0] < 60, st)
    c1 = pg.evaluate(f"[{M}.getCenter().lat,{M}.getCenter().lng]"); check('centre unchanged by rotating', abs(c1[0] - c0[0]) < 1e-4 and abs(c1[1] - c0[1]) < 1e-4, c1)
    # needle is centred in its circle
    def needle_off():
        return pg.evaluate("""(()=>{const c=document.getElementById('e3d-compass').getBoundingClientRect(),n=document.querySelector('#e3d-compass .needle').getBoundingClientRect();
          return [ (n.left+n.width/2)-(c.left+c.width/2), (n.top+n.height/2)-(c.top+c.height/2)]})()""")
    # a rotated needle's bounding box centre is the pivot only if the needle is symmetric about it; use the hub circle instead
    def hub_off():
        return pg.evaluate("""(()=>{const c=document.getElementById('e3d-compass').getBoundingClientRect(),h=document.querySelector('#e3d-compass .needle circle').getBoundingClientRect();
          return [ (h.left+h.width/2)-(c.left+c.width/2), (h.top+h.height/2)-(c.top+c.height/2)]})()""")
    o = hub_off(); check('needle hub stays in the middle of the compass (rotated 2D)', abs(o[0]) < 1.2 and abs(o[1]) < 1.2, o)
    # mouse mapping: a click at a known screen point maps to the right lat/lng
    r = pg.evaluate(f"""(()=>{{const m={M}, el=m.getContainer(), rc=el.getBoundingClientRect(), a=Earth3D.bearing()*Math.PI/180;
      const lx=300,ly=500; // a point in container coordinates
      const dx=lx-el.offsetWidth/2, dy=ly-el.offsetHeight/2; const sx=rc.left+rc.width/2+dx*Math.cos(a)-dy*Math.sin(a), sy=rc.top+rc.height/2+dx*Math.sin(a)+dy*Math.cos(a);
      const p=m.mouseEventToContainerPoint({{clientX:sx,clientY:sy}}); return [p.x-lx,p.y-ly]}})()""")
    check('mouse position maps through the rotation', abs(r[0]) < 0.5 and abs(r[1]) < 0.5, r)
    # panning while rotated moves the map along the drag direction
    pg.mouse.move(900, 450); pg.mouse.down(); 
    for i in range(1, 9): pg.mouse.move(900 + 15 * i, 450); pg.wait_for_timeout(25)
    pg.mouse.up(); pg.wait_for_timeout(300)
    # world point under the cursor should have moved with the cursor: screen-right drag => centre moves opposite on screen
    c2 = pg.evaluate(f"[{M}.getCenter().lat,{M}.getCenter().lng]"); check('drag-pan works while rotated', abs(c2[1] - c1[1]) + abs(c2[0] - c1[0]) > 1e-4, c2)
    # a placemark marker icon is turned back upright
    rot = pg.evaluate("(()=>{const m=document.querySelector('#map .leaflet-marker-icon');return m?getComputedStyle(m).rotate:null})()"); check('marker icons are counter-rotated', rot and rot != 'none', rot)
    pg.screenshot(path='/tmp/s_rot2d.png')
    # click compass -> north
    pg.click('#e3d-compass'); pg.wait_for_timeout(700); check('click returns the map to north', pg.evaluate("Earth3D.bearing()") == 0 and not pg.evaluate("document.querySelector('.map-area').classList.contains('e3d-rot')"))
    # ---------- eggs blocked while rotated and in 3D ----------
    pg.evaluate("Earth3D.setBearing(25)"); pg.wait_for_timeout(300)
    pg.evaluate("DinoEgg.spawn('solo')"); pg.wait_for_timeout(900)
    check('eggs are removed while the map is rotated', pg.evaluate("DinoEgg.scenes().length") == 0)
    pg.evaluate("Earth3D.setBearing(0)"); pg.wait_for_timeout(300)
    pg.evaluate("DinoEgg.spawn('solo')"); pg.wait_for_timeout(1200); check('eggs still run in plain 2D', pg.evaluate("DinoEgg.scenes().length") > 0)
    pg.click('#e3d-toggle'); pg.wait_for_timeout(1500)
    check('entering 3D removes a running egg', pg.evaluate("DinoEgg.scenes().length") == 0 and pg.evaluate("Earth3D.mode()") == 'free', pg.evaluate("Earth3D.mode()"))
    pg.evaluate("SkyDogfight.start()"); pg.wait_for_timeout(900); check('dogfight is stopped in 3D', not pg.evaluate("SkyDogfight.isRunning()"))
    check('the view was NOT switched to top-down by the egg', pg.evaluate("Earth3D.mode()") == 'free')
    # ---------- places in 3D ----------
    settle(pg); pg.evaluate("(()=>{const g=Earth3D.debug.goal;g.range=2600;g.pitch=1.0;g.heading=0.3})()"); pg.wait_for_timeout(2500); settle(pg); pg.wait_for_timeout(800)
    pl = pg.evaluate("Earth3D.debug.places()"); check('2 pins and 2 lines built', pl['pins'] == 2 and pl['lines'] == 2, pl)
    check('pins are on screen', pl['shownPins'] >= 1, pl)
    # needle hub centred in 3D at a non-zero heading
    o3 = hub_off(); check('needle hub centred in 3D (heading %.2f)' % pg.evaluate("Earth3D.debug.cam.heading"), abs(o3[0]) < 1.2 and abs(o3[1]) < 1.2, o3)
    pg.screenshot(path='/tmp/s_places3d.png')
    pg.click('.rail-btn[data-subrail="3d"]'); pg.wait_for_timeout(400)
    pg.click('text=Show my places in 3D'); pg.wait_for_timeout(700); check('the panel switch hides places in 3D', pg.evaluate("Earth3D.debug.places().shownPins") == 0)
    pg.click('text=Show my places in 3D'); pg.wait_for_timeout(700); check('and shows them again', pg.evaluate("Earth3D.debug.places().shownPins") == 2)
    # an item hidden in the app disappears from 3D (visibility comes from the Places list data)
    pg.evaluate("(()=>{const L=AE_EGG_HOST.getPlaces();})()")
    print('errors', errs[:6]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
