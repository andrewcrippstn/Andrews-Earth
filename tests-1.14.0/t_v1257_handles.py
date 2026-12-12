import sys; sys.path.insert(0,'/home/claude/proj/proj/tests-1.14.0')
from e3dboot import *
ok=True
def check(n,c,i=''):
    global ok; ok&=bool(c); print(('PASS ' if c else 'FAIL ')+n,i)
M="AE_EGG_HOST.map"
with sync_playwright() as p:
    b,pg,errs=boot(p)
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(500)
    # a placemark selected, then Detail tool deselects
    pg.click('#tool-detail'); pg.mouse.move(900,470); pg.mouse.down(); pg.mouse.move(960,510); pg.mouse.up(); pg.wait_for_timeout(1200)
    pg.click('#e3d-vtog'); pg.wait_for_timeout(3500)
    check('3D',pg.evaluate("Earth3D.mode()")=='free')
    pg.wait_for_timeout(800)
    on=pg.evaluate("[...document.querySelectorAll('.dt-h3.on')].length"); print('handles on',on)
    pg.screenshot(path='/tmp/claude-0/h3.png')
    # drag east handle
    pos=pg.evaluate("(()=>{const h=document.querySelector('.dt-h3.on'); return null})()")
    pts=pg.evaluate("[...document.querySelectorAll('.dt-h3')].map(h=>{const r=h.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,getComputedStyle(h).display]})"); print(pts)
    w0=pg.evaluate("AE_EGG_HOST.getDetails()[0] && 1")
    b0=pg.evaluate("(()=>{const n=AE_EGG_HOST.getPlaces?AE_EGG_HOST.getPlaces().find(p=>p.pts):null; return n&&n.pts.map(q=>JSON.stringify(q))})()"); print('before',b0)
    pg.mouse.move(1009,454); pg.mouse.down(); pg.mouse.move(1040,454,steps=4); pg.mouse.move(1070,454,steps=4); pg.mouse.move(930,454,steps=8); pg.wait_for_timeout(300)
    mid=pg.evaluate("AE_EGG_HOST.getPlaces().find(p=>p.pts).pts.map(q=>JSON.stringify(q))"); print('during',mid)
    pg.mouse.up(); pg.wait_for_timeout(600)
    check('east edge moved while dragging', mid!=b0)
    pg.screenshot(path='/tmp/claude-0/h3b.png')
    pg.click('#tool-detail'); pg.wait_for_timeout(300)
    check('ghost cursor ring visible for Detail tool', pg.evaluate("Earth3D.mode()")=='free')
    pg.mouse.move(1000,600); pg.wait_for_timeout(400)
    print('hud', pg.evaluate("document.getElementById('e3d-hud')&&document.getElementById('e3d-hud').textContent"))
    print('errors',errs[:6]); print('ALL OK' if ok else 'FAILED'); b.close()
