from e3dboot import *
import json, math
ok = True
def check(n, c, i=''):
    global ok; ok &= bool(c); print(('PASS ' if c else 'FAIL ') + n, i)
M = "AE_EGG_HOST.map"
def make(pg, x0, y0, x1, y1):
    pg.click('#tool-detail'); pg.mouse.move(x0, y0); pg.mouse.down()
    pg.mouse.move((x0 + x1) // 2, (y0 + y1) // 2); pg.mouse.move(x1, y1); pg.mouse.up(); pg.wait_for_timeout(1800)
def place_box(pg, x, y, i=0):
    pg.evaluate(f"(()=>{{const i=[...DetailInset.debug.insts.values()][{i}];i.box.style.left='{x}px';i.box.style.top='{y}px';i.schedule()}})()"); pg.wait_for_timeout(400)
LINES = """(i=0)=>[...document.querySelectorAll('.dt-svg')][i] ? [...[...document.querySelectorAll('.dt-svg')][i].querySelectorAll('.dt-l1,.dt-l2,.dt-l3')].map(l=>[l.style.display,+l.getAttribute('x1'),+l.getAttribute('y1'),+l.getAttribute('x2'),+l.getAttribute('y2')]) : null"""
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False)
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(500)
    make(pg, 700, 300, 880, 420); place_box(pg, 560, 380)
    pg.screenshot(path='/tmp/s_detail_a.png')
    # ---- zoom return effect (zoom animation stays on) ----
    check('zoom animation is still on app-wide', pg.evaluate(f"{M}._zoomAnimated"))
    pg.evaluate(f"{M}.setZoom(14)")
    pg.wait_for_timeout(60); mid = pg.evaluate(LINES, 0); check('lines are hidden while the zoom runs', all(x[0] == 'none' for x in mid), mid)
    seen_join = False; seen_partial = False
    for _ in range(40):
        pg.wait_for_timeout(25); st = pg.evaluate(LINES, 0)
        if st and st[2][0] == '' : seen_join = True
        if st and st[0][0] == '' and st[2][0] == '': seen_partial = True
    pg.wait_for_timeout(800); fin = pg.evaluate(LINES, 0)
    check('a temporary joining line appeared during the effect', seen_join)
    check('the joining line is gone when the effect ends', fin[2][0] == 'none', fin)
    check('both lines are attached after the zoom', fin[0][0] == '' and fin[1][0] == '', fin)
    # attached: line ends equal rectangle corner / box corner in screen space
    att = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0]; const sv=document.querySelector('.dt-svg'); const ls=[...sv.querySelectorAll('.dt-l1,.dt-l2')];
       const el=map=document.getElementById('map'); const r=document.getElementById('map').getBoundingClientRect(); const lp=(x,y)=>{const c=AE_EGG_HOST.map.layerPointToContainerPoint(L.point(x,y));return [r.left+c.x,r.top+c.y]};
       const corners=['getNorthWest','getNorthEast','getSouthEast','getSouthWest'].map(k=>{const c=AE_EGG_HOST.map.latLngToContainerPoint(i.bounds[k]());return [r.left+c.x,r.top+c.y]});
       const bb=i.box.getBoundingClientRect(), t=i.thick/2, bc=[[bb.left+t,bb.top+t],[bb.right-t,bb.top+t],[bb.right-t,bb.bottom-t],[bb.left+t,bb.bottom-t]];
       const near=(p,L)=>Math.min(...L.map(q=>Math.hypot(p[0]-q[0],p[1]-q[1])));
       return ls.map(l=>[near(lp(+l.getAttribute('x1'),+l.getAttribute('y1')),corners), near(lp(+l.getAttribute('x2'),+l.getAttribute('y2')),bc)])})()""")
    check('lines end on the rectangle corner and on the box border corner (within 1.5 px)', all(a < 1.5 and c < 1.5 for a, c in att), att)
    # ---- rotated 2D map ----
    pg.evaluate("Earth3D.setBearing(40)"); pg.wait_for_timeout(700)
    place_box(pg, 560, 400)
    rot = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0]; const m=AE_EGG_HOST.map, el=m.getContainer(), rc=el.getBoundingClientRect(), a=Earth3D.bearing()*Math.PI/180;
       const scr=cp=>({x:rc.left+rc.width/2+(cp.x-el.offsetWidth/2)*Math.cos(a)-(cp.y-el.offsetHeight/2)*Math.sin(a), y:rc.top+rc.height/2+(cp.x-el.offsetWidth/2)*Math.sin(a)+(cp.y-el.offsetHeight/2)*Math.cos(a)});
       const corners=['getNorthWest','getNorthEast','getSouthEast','getSouthWest'].map(k=>scr(m.latLngToContainerPoint(i.bounds[k]())));
       const bb=i.box.getBoundingClientRect(), t=i.thick/2, bc=[{x:bb.left+t,y:bb.top+t},{x:bb.right-t,y:bb.top+t},{x:bb.right-t,y:bb.bottom-t},{x:bb.left+t,y:bb.bottom-t}];
       const sv=document.querySelector('.dt-svg'); const ls=[...sv.querySelectorAll('.dt-l1,.dt-l2')].filter(l=>l.style.display==='');
       const lp=(x,y)=>{const c=m.layerPointToContainerPoint(L.point(x,y));return scr(c)};
       const near=(p,Lx)=>Math.min(...Lx.map(q=>Math.hypot(p.x-q.x,p.y-q.y)));
       const boxStaysNorthUp = getComputedStyle(i.box).transform==='none' || i.box.style.transform==='';
       return {lines:ls.length, ends:ls.map(l=>[near(lp(+l.getAttribute('x1'),+l.getAttribute('y1')),corners), near(lp(+l.getAttribute('x2'),+l.getAttribute('y2')),bc)]), boxUpright:boxStaysNorthUp, tl:i.dm.getBounds().getNorth()-i.bounds.getNorth()}})()""")
    check('rotated 40°: both connector lines drawn', rot['lines'] == 2, rot)
    check('rotated 40°: lines end on the tilted rectangle corners and the box corners', all(a < 1.5 and c < 1.5 for a, c in rot['ends']), rot['ends'])
    check('rotated 40°: the enlarged box stays north up (not rotated)', rot['boxUpright'])
    pg.screenshot(path='/tmp/s_detail_rot.png')
    # drag the rectangle while rotated: moves with the pointer
    c0 = pg.evaluate("(()=>{const c=[...DetailInset.debug.insts.values()][0].bounds.getCenter();return [c.lat,c.lng]})()")
    cen = pg.evaluate("(()=>{const i=[...DetailInset.debug.insts.values()][0];const m=AE_EGG_HOST.map,el=m.getContainer(),rc=el.getBoundingClientRect(),a=Earth3D.bearing()*Math.PI/180;const cp=m.latLngToContainerPoint(i.bounds.getCenter());return [rc.left+rc.width/2+(cp.x-el.offsetWidth/2)*Math.cos(a)-(cp.y-el.offsetHeight/2)*Math.sin(a), rc.top+rc.height/2+(cp.x-el.offsetWidth/2)*Math.sin(a)+(cp.y-el.offsetHeight/2)*Math.cos(a)]})()")
    pg.mouse.move(*cen); pg.mouse.down(); pg.mouse.move(cen[0] + 20, cen[1] + 10); pg.mouse.move(cen[0] + 60, cen[1] + 30); pg.mouse.up(); pg.wait_for_timeout(500)
    cen2 = pg.evaluate("(()=>{const i=[...DetailInset.debug.insts.values()][0];const m=AE_EGG_HOST.map,el=m.getContainer(),rc=el.getBoundingClientRect(),a=Earth3D.bearing()*Math.PI/180;const cp=m.latLngToContainerPoint(i.bounds.getCenter());return [rc.left+rc.width/2+(cp.x-el.offsetWidth/2)*Math.cos(a)-(cp.y-el.offsetHeight/2)*Math.sin(a), rc.top+rc.height/2+(cp.x-el.offsetWidth/2)*Math.sin(a)+(cp.y-el.offsetHeight/2)*Math.cos(a)]})()")
    check('dragging the rectangle on a rotated map follows the pointer', abs(cen2[0] - cen[0] - 60) < 3 and abs(cen2[1] - cen[1] - 30) < 3, [cen, cen2])
    pg.evaluate("Earth3D.setBearing(0)"); pg.wait_for_timeout(500)
    # ---- properties panel ----
    pg.evaluate("(()=>{const i=[...DetailInset.debug.insts.values()][0];DetailInset.debug.select(i)})()"); pg.wait_for_timeout(300)
    check('Map properties panel opens', pg.evaluate("document.querySelector('.map-area').classList.contains('dt-panel-open')") and 'Map properties' in pg.inner_text('#dt-panel'))
    labels = ['Show enlarged detail', 'Detail header text', 'Show detail header', 'Header text size', 'Show header on small rectangle', 'Small rectangle header', 'Colour', 'Outline thickness', 'Fill opacity', 'Connection style', 'Shade zoom cone between lines', 'Cone opacity', 'Arrowheads pointing to detail', 'Return effect after a zoom', 'Temporary line joining the growing ends']
    txt = pg.inner_text('#dt-panel'); miss = [l for l in labels if l not in txt]; check('every property of the skill table is present', not miss, miss)
    pg.evaluate("(()=>{const e=document.querySelector('#dt-panel [data-k=\"@thick\"]');e.value=12;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); pg.wait_for_timeout(500)
    asp = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0];const [a,b]=i.px();return [(b.x-a.x)/(b.y-a.y), i.mapDiv.clientWidth/i.mapDiv.clientHeight, getComputedStyle(i.box).borderTopWidth]})()""")
    check('12 px outline: box border changes and shapes stay equal', asp[2] == '12px' and abs(asp[0] - asp[1]) < 0.03, asp)
    pg.evaluate("(()=>{const e=document.querySelector('#dt-panel [data-k=\"showHdr\"]');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(600)
    asp = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0];const [a,b]=i.px();return [(b.x-a.x)/(b.y-a.y), i.mapDiv.clientWidth/i.mapDiv.clientHeight]})()"""); check('header hidden: shapes still equal', abs(asp[0] - asp[1]) < 0.03, asp)
    place_box(pg, 640, 430)
    print('lines before cone/arrows:', pg.evaluate(LINES, 0))
    for k, v in [('cone', True), ('arrows', True)]:
        pg.evaluate(f"(()=>{{const e=document.querySelector('#dt-panel [data-k=\"{k}\"]');e.checked={str(v).lower()};e.dispatchEvent(new Event('change',{{bubbles:true}}))}})()")
    pg.wait_for_timeout(500); cone = pg.evaluate("document.querySelector('.dt-cone').getAttribute('d')"); mk = pg.evaluate("document.querySelector('.dt-l1').getAttribute('marker-end')")
    check('cone and arrowheads appear when switched on', bool(cone) and bool(mk), (bool(cone), mk))
    pg.screenshot(path='/tmp/s_detail_panel.png')
    pg.click('#dt-reset'); pg.wait_for_timeout(500); check('Reset look restores defaults', pg.evaluate("[...DetailInset.debug.insts.values()][0].thick") == 3 and not pg.evaluate("[...DetailInset.debug.insts.values()][0].d.cone"))
    pg.evaluate("document.querySelector('#dt-hide').click()")
    # ---- persistence across a reload ----
    pg.wait_for_timeout(1500); box_before = pg.evaluate("(()=>{const e=document.querySelector('.dt-box');return [e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]})()")
    pg.reload(); pg.wait_for_function('window.DetailInset!==undefined'); pg.wait_for_timeout(2500)
    n = pg.evaluate("AE_EGG_HOST.getDetails().length"); check('the detail is restored after a reload', n == 1, n)
    pg.wait_for_timeout(1500); check('its box is back with an inset map', pg.locator('.dt-box').count() == 1)
    box_after = pg.evaluate("(()=>{const e=document.querySelector('.dt-box');return e?[e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]:null})()"); check('box position and size restored', box_after and all(abs(a - b2) <= 2 for a, b2 in zip(box_before, box_after)), (box_before, box_after))
    # ---- visibility, off-screen, 3D ----
    pg.evaluate("AE_EGG_HOST.getDetails()[0].visible=false"); pg.wait_for_timeout(900); check('hiding the item removes box and rectangle', pg.locator('.dt-box').count() == 0)
    pg.evaluate("(()=>{const n=[...DetailInset.debug.insts.keys()];})()"); pg.evaluate("window.__n=null")
    print('errors', errs[:5]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
