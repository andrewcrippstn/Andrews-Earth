from e3dboot import *
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False); M="AE_EGG_HOST.map"
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(300)
    pg.click('#tool-detail'); pg.mouse.move(700,300); pg.mouse.down(); pg.mouse.move(800,360); pg.mouse.move(880,420); pg.mouse.up(); pg.wait_for_timeout(2500)
    print(pg.evaluate("""JSON.stringify({d:AE_EGG_HOST.getDetails().map(n=>({id:n.id,hasLayer:!!n.layer,cls:n.layer&&n.layer.options&&n.layer.options.className,el:!!(n.layer&&n.layer.getElement&&n.layer.getElement()),onMap:!!(n.layer&&AE_EGG_HOST.map.hasLayer(n.layer))})), shapes:document.querySelectorAll('.ae-detail-shape').length, paths:document.querySelectorAll('#map path').length})"""))
    print(errs[:3]); b.close()
