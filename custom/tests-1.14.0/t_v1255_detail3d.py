import sys; sys.path.insert(0,'/home/claude/proj/proj/tests-1.14.0')
from e3dboot import *
ok=True
def check(n,c,i=''):
    global ok; ok&=bool(c); print(('PASS ' if c else 'FAIL ')+n,i)
M="AE_EGG_HOST.map"
with sync_playwright() as p:
    b,pg,errs=boot(p)
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(500)
    pg.click('#tool-detail'); pg.mouse.move(900,470); pg.mouse.down(); pg.mouse.move(906,474); pg.mouse.up(); pg.wait_for_timeout(1200)
    check('tiny 2D detail (6x4 px) is made, no toast', pg.evaluate("AE_EGG_HOST.getDetails().length")==1 and 'too small' not in pg.inner_text('body'))
    pg.click('#e3d-vtog'); pg.wait_for_timeout(3000)
    check('in 3D', pg.evaluate("Earth3D.mode()")=='free')
    pg.wait_for_timeout(800)
    d=pg.evaluate("[...document.querySelectorAll('.dt-box')].map(e=>getComputedStyle(e).display)"); check('box shown in 3D',d==['flex'],d)
    pg.screenshot(path='/tmp/claude-0/s3d.png')
    ln=pg.evaluate("[...document.querySelectorAll('.dt-ov3 line')].map(l=>[getComputedStyle(l.parentNode).display,l.getAttribute('x1')])"); print('connector',ln)
    # lasso stays in 3D
    pg.click('#tool-lasso'); pg.wait_for_timeout(500)
    check('still 3D after Select', pg.evaluate("Earth3D.mode()")=='free')
    print('at', pg.evaluate("(()=>{const e=document.elementFromPoint(1000,500);return e.id+'/'+e.className})()"))
    pg.mouse.move(1000,500); pg.mouse.down(); pg.mouse.move(1250,520); pg.mouse.move(1250,700); pg.mouse.move(1000,680); pg.mouse.up(); pg.wait_for_timeout(500)
    print('mode',pg.evaluate('Earth3D.mode()'),'lassoOn',pg.evaluate('AE_EGG_HOST.lassoOn&&AE_EGG_HOST.lassoOn()'), pg.evaluate("document.elementFromPoint(300,300).id||document.elementFromPoint(300,300).className"))
    check('lasso finished, still 3D', pg.evaluate("Earth3D.mode()")=='free' and not pg.evaluate("AE_EGG_HOST.lassoOn&&AE_EGG_HOST.lassoOn()"))
    # draw colour
    pg.click('#tool-path'); pg.wait_for_timeout(300)
    check('draw colour', pg.evaluate("AE_EGG_HOST.drawingColor()")=='#4d7c0f')
    print('errors',errs[:6]); print('ALL OK' if ok else 'FAILED'); b.close()
