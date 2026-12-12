import sys; sys.path.insert(0,'/home/claude/proj/proj/tests-1.14.0')
from e3dboot import *
T=['tool-lasso','tool-placemark','tool-path','tool-polygon','tool-detail','tool-measure','tool-measure-area','tool-route','tool-los']
with sync_playwright() as p:
    b,pg,errs=boot(p)
    bad=[]
    for mode in ['2D','3D']:
        if mode=='3D': pg.click('#e3d-vtog'); pg.wait_for_timeout(4000)
        for a in ['tool-lasso','tool-detail','tool-polygon','tool-path']:
            for c in ['tool-lasso','tool-detail','tool-polygon','tool-path','tool-measure','tool-route']:
                if a==c: continue
                pg.click('#'+a); pg.wait_for_timeout(30); pg.click('#'+c); pg.wait_for_timeout(30)
                act=pg.evaluate("[...document.querySelectorAll('.map-tool.active')].map(b=>b.id)")
                if act!=[c]: bad.append((mode,a,c,act))
                pg.keyboard.press('Escape'); pg.wait_for_timeout(40)
                pg.evaluate("document.querySelectorAll('.map-tool.active').forEach(b=>b.classList.remove('active'))")
    print('mismatches',len(bad)); print(bad[:20]); print(errs[:3]); b.close()
