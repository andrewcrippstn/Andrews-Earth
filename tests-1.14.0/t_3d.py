from e3dboot import *
import json
with sync_playwright() as p:
    b, pg, errs = boot(p)
    pg.evaluate("AE_EGG_HOST.map.setView([-42.45,146.6],11,{animate:false})"); pg.wait_for_timeout(300)
    pg.click('#e3d-toggle'); print('settled', json.dumps(settle(pg)))
    pg.screenshot(path='/tmp/s_3d_a.png')
    print('errors', errs[:8]); b.close()
