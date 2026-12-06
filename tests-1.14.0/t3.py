import sys; sys.path.insert(0,'/home/claude/p/tests-1.14.0')
from e3dboot import *
import json
with sync_playwright() as p:
    b,pg,errs=boot(p)
    # 3 places via the app's file drop is complex: add through host API if available
    r=pg.evaluate("typeof createNode")
    print('createNode global?',r)
    # tool icon / tooltip
    print('detail tool',pg.evaluate("(()=>{const b=document.getElementById('tool-detail');const i=b.querySelector('i');const cs=getComputedStyle(i);return {title:b.title,aria:b.getAttribute('aria-label'),w:cs.width,mask:(cs.webkitMaskImage||cs.maskImage||'').slice(0,20)}})()"))
    pg.screenshot(path='/tmp/tools.png',clip={'x':0,'y':0,'width':900,'height':80})
    # settings has 3D group, rail has no 3d tab
    print('rail 3d btn',pg.locator('.rail-btn[data-subrail="3d"]').count())
    pg.click('#rail-settings'); pg.wait_for_timeout(400)
    pg.click('.settings-nav-btn[data-group="3d"]'); pg.wait_for_timeout(600)
    print('settings 3d rows',pg.locator('#settings-box .e3d-row').count(),'toggle',pg.locator('#settings-box #e3d-p-toggle').count(),'title',pg.inner_text('#settings-pane-title'))
    pg.click('.settings-nav-btn[data-group="display"]'); pg.wait_for_timeout(300)
    print('after other group, 3d rows leaked:',pg.locator('#settings-box .e3d-row').count())
    pg.keyboard.press('Escape'); print(errs[:5]); pg.screenshot(path='/tmp/settings3d.png'); b.close()
