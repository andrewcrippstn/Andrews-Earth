from e3dboot import *
ok = True
def check(n, c, i=''):
    global ok; ok &= bool(c); print(('PASS ' if c else 'FAIL ') + n, i)
M = "AE_EGG_HOST.map"
def make(pg, x0, y0, x1, y1):
    pg.click('#tool-detail'); pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move((x0 + x1) // 2, (y0 + y1) // 2); pg.mouse.move(x1, y1); pg.mouse.up(); pg.wait_for_timeout(1500)
with sync_playwright() as p:
    b, pg, errs = boot(p)
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(500)
    # Esc cancels the tool; another tool cancels it
    pg.click('#tool-detail'); pg.keyboard.press('Escape'); pg.wait_for_timeout(100); check('Esc cancels the Detail tool', not pg.evaluate("document.getElementById('tool-detail').classList.contains('active')"))
    pg.click('#tool-detail'); pg.click('#tool-placemark'); pg.wait_for_timeout(200); check('choosing another tool cancels it', not pg.evaluate("document.getElementById('tool-detail').classList.contains('active')"))
    pg.keyboard.press('Escape'); pg.evaluate("document.getElementById('draw-status-cancel')&&document.getElementById('draw-status-cancel').click()")
    # three details
    make(pg, 900, 470, 1000, 540); make(pg, 480, 480, 600, 550); make(pg, 700, 620, 820, 690)
    n = pg.evaluate("AE_EGG_HOST.getDetails().map(d=>d.name)"); check('three details named A, B, C', n == ['Detail A', 'Detail B', 'Detail C'], n)
    check('three boxes', pg.locator('.dt-box').count() == 3, pg.locator('.dt-box').count())
    check('the app name labels are off for details', pg.evaluate("AE_EGG_HOST.getDetails().every(d=>d.labelVisible===false)"))
    # off screen: pan far away -> boxes go, pan back -> they return
    pg.evaluate(f"{M}.setView([-41.9,147.4],13,{{animate:false}})"); pg.wait_for_timeout(1200)
    check('boxes disappear when their rectangles are off screen', pg.locator('.dt-box').count() == 0)
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(1500)
    check('and return when the rectangles are back on screen', pg.locator('.dt-box').count() == 3)
    # 3D hides them, 2D brings them back
    pg.click('#e3d-toggle'); pg.wait_for_timeout(2500)
    vis = pg.evaluate("[...document.querySelectorAll('.dt-box')].map(e=>getComputedStyle(e).display)"); check('boxes are hidden in the tilted 3D view', all(v == 'none' for v in vis), vis)
    pg.click('#e3d-toggle'); pg.wait_for_timeout(2500)
    vis = pg.evaluate("[...document.querySelectorAll('.dt-box')].map(e=>getComputedStyle(e).display)"); check('and back in 2D', len(vis) == 3 and all(v != 'none' for v in vis), vis)
    # deleting an item removes its box
    pg.evaluate("(()=>{const t=AE_EGG_HOST.getDetails()[1]; t.visible=false})()"); pg.wait_for_timeout(900); check('hiding Detail B removes only its box', pg.locator('.dt-box').count() == 2)
    pg.screenshot(path='/tmp/s_detail_multi.png')
    # performance: frame cost with 3 insets while panning
    t = pg.evaluate("""async()=>{const m=AE_EGG_HOST.map;const t0=performance.now();for(let i=0;i<30;i++){m.panBy([6,3],{animate:false});await new Promise(r=>requestAnimationFrame(r));}return (performance.now()-t0)/30}"""); print('avg ms per panned frame with 2-3 insets (SwiftShader, no GPU):', round(t, 1))
    print('errors', errs[:5]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
