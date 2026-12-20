import sys; sys.path.insert(0,'/home/claude/proj/proj/tests-1.14.0')
from e3dboot import *
with sync_playwright() as p:
    b,pg,errs=boot(p,hgt=True)
    pg.wait_for_function("window.EdgeFall!==undefined",timeout=15000)
    pg.click('#e3d-vtog'); pg.wait_for_function("Earth3D.mode()==='free'",timeout=30000); pg.wait_for_timeout(2500)
    print('built', pg.evaluate("!!EdgeFall.debug.built()"))
    pg.evaluate("Earth3D.cam.goto({lat:-39.45,lng:146.0,range:30000,heading:0,pitch:72})"); pg.wait_for_timeout(4000)
    pg.screenshot(path='/tmp/claude-0/fall1.png')
    pg.evaluate("Earth3D.cam.goto({lat:-41.5,lng:146.5,range:900000,heading:0,pitch:55})"); pg.wait_for_timeout(3500)
    pg.screenshot(path='/tmp/claude-0/fall2.png')
    print(errs[:6]); b.close()
