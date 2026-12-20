import sys; sys.path.insert(0,'/home/claude/proj/proj/tests-1.14.0')
from e3dboot import *
with sync_playwright() as p:
    b,pg,errs=boot(p)
    pg.evaluate("AE_EGG_HOST.map.setView([-42.45,146.6],13,{animate:false})"); pg.wait_for_timeout(500)
    pg.click('#tool-placemark'); pg.mouse.click(1000,500); pg.keyboard.type('Pin A'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500); print([e.get_attribute('id') for e in pg.query_selector_all('.modal-overlay.open, .editor-panel.open')]); pg.wait_for_timeout(800);
    print('places',pg.evaluate('AE_EGG_HOST.getPlaces?AE_EGG_HOST.getPlaces().length:-1'), pg.evaluate('document.body.innerText.slice(0,0)'))
    pg.click('#e3d-vtog'); pg.wait_for_timeout(4500)
    print('icon pins', pg.evaluate("document.querySelectorAll('.e3d-pin.e3d-ic').length"), 'pins', pg.evaluate("document.querySelectorAll('.e3d-pin').length"), pg.evaluate("(document.querySelector('.e3d-icon')||{}).innerHTML"))
    print(errs[:4]); b.close()
