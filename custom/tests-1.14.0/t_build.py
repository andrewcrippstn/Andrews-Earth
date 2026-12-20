from e3dboot import *
import json
with sync_playwright() as p:
    b, pg, errs = boot(p)
    pg.evaluate("AE_EGG_HOST.map.setView([-42.447,146.603],16,{animate:false})"); pg.wait_for_timeout(300)
    pg.click('.rail-btn[data-subrail="3d"]'); pg.wait_for_timeout(300)
    print('panel title:', pg.inner_text('#subrail-title'), '| has load button:', pg.locator('.e3d-sec').count())
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/test.osm.pbf'); pg.wait_for_timeout(1500)
    print('buildings', pg.evaluate("Earth3D.debug.osm.count"), 'cells', pg.evaluate("Earth3D.debug.osm.grid.size"), 'bbox', pg.evaluate("JSON.stringify(Earth3D.debug.osm.bbox)"))
    holes = pg.evaluate("Earth3D.debug.osm.buildings.filter(b=>b.holes).length"); print('buildings with holes', holes)
    pg.click('#e3d-p-toggle'); settle(pg); pg.wait_for_timeout(1500)
    print('chunks', pg.evaluate("Earth3D.debug.chunks.size"), 'meshes', pg.evaluate("[...Earth3D.debug.chunks.values()].filter(c=>c.mesh).length"))
    pg.screenshot(path='/tmp/s_b1.png')
    # lower and tilt for a street-level-ish look
    pg.evaluate("(()=>{const g=Earth3D.debug.goal;g.range=420;g.pitch=1.15;g.heading=0.6})()"); pg.wait_for_timeout(3000); settle(pg)
    pg.screenshot(path='/tmp/s_b2.png'); print('errors', errs[:5]); b.close()
