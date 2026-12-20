from e3dboot import *
import json
GROUND = """(a)=>{const D=Earth3D.debug, c=document.getElementById('e3d-catcher').getBoundingClientRect();
 const nx=(a[0]-c.left)/c.width*2-1, ny=-((a[1]-c.top)/c.height*2-1); D.camera().updateMatrixWorld(true);
 const h=D.pickTerrain(D.rayAt(nx,ny)); if(!h) return null; const W=D.W; return [h.x/W.k+W.ox, -h.z/W.k+W.oy, h.y]}"""
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
with sync_playwright() as p:
    b, pg, errs = boot(p)
    pg.evaluate("AE_EGG_HOST.map.setView([-42.45,146.6],13,{animate:false})"); pg.wait_for_timeout(300)
    pg.click('#e3d-toggle'); settle(pg); pg.wait_for_timeout(500)
    cam0 = pg.evaluate("JSON.stringify(Earth3D.debug.cam)"); print('cam0', cam0)
    # 1 pan: ground under cursor stays under cursor
    start = (800, 500); pg.mouse.move(*start); g0 = pg.evaluate(GROUND, list(start))
    pg.mouse.down(); 
    for i in range(1, 11): pg.mouse.move(start[0] + 18 * i, start[1] + 8 * i); pg.wait_for_timeout(30)
    end = (start[0] + 180, start[1] + 80); g1 = pg.evaluate(GROUND, list(end)); pg.mouse.up()
    dist = ((g0[0] - g1[0]) ** 2 + (g0[1] - g1[1]) ** 2) ** .5; rng = pg.evaluate("Earth3D.debug.cam.range")
    check('pan keeps ground under cursor', dist < rng * 0.02, f'drift {dist:.1f} m vs range {rng:.0f}')
    cam1 = pg.evaluate("Earth3D.debug.cam"); check('pan moved the target', abs(cam1['tx'] - json.loads(cam0)['tx']) > 10)
    pg.wait_for_timeout(1200)
    # 2 orbit (right drag): heading and pitch change, target unchanged
    cx,cy=(378+1400)/2,(56+820)/2; gc0=pg.evaluate(GROUND,[cx,cy])
    pg.mouse.move(800, 450); pg.mouse.down(button='right')
    for i in range(1, 9): pg.mouse.move(800 + 25 * i, 450 - 6 * i); pg.wait_for_timeout(30)
    pg.mouse.up(button='right'); c2 = pg.evaluate("Earth3D.debug.cam")
    check('right-drag rotates heading', abs(c2['heading']) > 0.5, f"heading {c2['heading']:.2f}")
    check('right-drag tilts', abs(c2['pitch'] - cam1['pitch']) > 0.01, f"pitch {cam1['pitch']:.2f}->{c2['pitch']:.2f}")
    gc1=pg.evaluate(GROUND,[cx,cy]); dd=((gc0[0]-gc1[0])**2+(gc0[1]-gc1[1])**2)**.5; check('orbit keeps the ground under the screen centre', dd < 117, f'drift {dd:.1f} m')
    # 3 wheel zoom toward the cursor
    pg.mouse.move(1000, 300); gz0 = pg.evaluate(GROUND, [1000, 300]); r0 = pg.evaluate("Earth3D.debug.goal.range")
    for i in range(5): pg.mouse.wheel(0, -120); pg.wait_for_timeout(40)
    pg.wait_for_timeout(1500); gz1 = pg.evaluate(GROUND, [1000, 300]); r1 = pg.evaluate("Earth3D.debug.cam.range")
    d2 = ((gz0[0] - gz1[0]) ** 2 + (gz0[1] - gz1[1]) ** 2) ** .5
    check('wheel zooms in', r1 < r0 * 0.6, f'{r0:.0f}->{r1:.0f}'); check('wheel zoom keeps the point under the cursor', d2 < r0 * 0.03, f'drift {d2:.1f} m')
    # 4 keyboard
    c3 = pg.evaluate("Earth3D.debug.cam"); pg.keyboard.press('ArrowUp'); pg.wait_for_timeout(500)
    c4 = pg.evaluate("Earth3D.debug.cam"); check('arrow up moves forward', (c4['tx'] - c3['tx']) ** 2 + (c4['ty'] - c3['ty']) ** 2 > 100)
    pg.keyboard.press('Home'); pg.wait_for_timeout(1500); c5 = pg.evaluate("Earth3D.debug.cam"); check('Home resets north', abs(c5['heading']) < 0.02 or abs(abs(c5['heading']) - 6.2832) < 0.02, f"{c5['heading']:.3f}")
    # 5 never underground
    pg.evaluate("(()=>{const g=Earth3D.debug.goal; g.range=7; g.pitch=1.4})()"); pg.wait_for_timeout(1500)
    cc = pg.evaluate("(()=>{const D=Earth3D.debug,c=D.camera();const W=D.W;const g=D.groundLL; const mx=c.position.x/W.k+W.ox,my=-c.position.z/W.k+W.oy; const lat=(2*Math.atan(Math.exp(my/6378137))-Math.PI/2)*180/Math.PI, lng=mx/6378137*180/Math.PI; return [c.position.y, g(lat,lng)*W.ex]})()")
    check('camera stays above ground', cc[0] > cc[1] + 1, f'cam {cc[0]:.1f} ground {cc[1]:.1f}')
    pg.screenshot(path='/tmp/s_nav.png'); print('errors', errs[:5]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
