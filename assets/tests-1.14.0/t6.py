import sys; sys.path.insert(0,'/home/claude/proj/tests-1.14.0')
from e3dboot import *
with sync_playwright() as p:
    b,pg,errs=boot(p); W=pg.evaluate("innerWidth")
    pg.click('#e3d-vtog'); pg.wait_for_function("Earth3D.mode()==='free'",timeout=40000); pg.wait_for_timeout(1200)
    for m in ['cube','earth','drone']:
        pg.evaluate("(m)=>{const s=document.createElement('div');document.body.appendChild(s);Earth3D.renderPanel(s);const sel=[...s.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='drone'));sel.value=m;sel.dispatchEvent(new Event('change'));s.remove()}",m); pg.wait_for_timeout(300)
        us=pg.evaluate("[...document.querySelectorAll('#e3d-cluster, #e3d-cluster *')].every(e=>getComputedStyle(e).userSelect==='none')")
        r=pg.evaluate("document.querySelector('#e3d-cluster').getBoundingClientRect().right")
        # double click on a stick and drag across it: nothing selected
        el=pg.locator('#e3d-pad .stk, #e3d-pad .oc-box').first.bounding_box(); pg.mouse.dblclick(el['x']+el['width']/2,el['y']+el['height']/2); pg.mouse.move(el['x']-40,el['y']-5); 
        print(m,'all user-select none',us,'cluster right edge gap',round(W-r,1),'selection text',repr(pg.evaluate("String(getSelection())")))
    print(errs[:3]); b.close()
