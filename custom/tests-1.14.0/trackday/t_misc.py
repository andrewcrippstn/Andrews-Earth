import sys, shutil, os
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
exec(open('t_race.py').read().split("with sync_playwright")[0])
LAT, LON = -42.5, 146.5
pts = []
for i in range(120):
    a = 2 * math.pi * i / 120; x = 560 * math.cos(a); y = 280 * math.sin(a)
    pts.append((LAT + y / 110574, LON + x / (111320 * math.cos(LAT * math.pi / 180))))
mkpbf.write('/tmp/race2.osm.pbf', [(1, pts, {'highway': 'raceway', 'name': 'Hill Circuit', 'sport': 'motor'})])
LON2 = LON + 560 / (111320 * math.cos(LAT * math.pi / 180))
# 1. works without the egg file
os.makedirs('/tmp/noegg', exist_ok=True); shutil.copy('/home/claude/proj/andrews-earth-single.html', '/tmp/noegg/a.html')
os.environ['PAGE'] = '/tmp/noegg/a.html'
import e3dboot; e3dboot.PAGE = '/tmp/noegg/a.html'
with sync_playwright() as p:
    b, pg, errs = e3dboot.boot(p, hgt=False, eggs=True); pg.wait_for_timeout(1500)
    print('NO FILE: TrackDayEgg', pg.evaluate('typeof window.TrackDayEgg'), 'Earth3D', pg.evaluate('typeof window.Earth3D'), 'errors', errs)
    pg.keyboard.press('Alt+Shift+R'); pg.wait_for_timeout(600); print('toast', pg.evaluate("[...document.querySelectorAll('.toast,.toast-msg,[class*=toast]')].map(e=>e.textContent).filter(Boolean).slice(-2)"))
    b.close()
# 2. with terrain + panel + stop-all
e3dboot.PAGE = '/home/claude/proj/andrews-earth-single.html'
with sync_playwright() as p:
    b, pg, errs = e3dboot.boot(p, hgt=True, eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined', timeout=15000)
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/race2.osm.pbf'); pg.wait_for_timeout(3000)
    pg.keyboard.press('Alt+Shift+R'); pg.wait_for_timeout(500)
    print('panel open', pg.evaluate('TrackDayEgg.isOpen()'), '| status:', pg.evaluate("document.querySelector('#td-status').textContent"))
    print('defaults', pg.evaluate("JSON.stringify({on:td_on=document.querySelector('#td-on').checked,asp:document.querySelector('#td-asphalt').checked,walls:document.querySelector('#td-walls').checked,laps:document.querySelector('#td-laps').value,inc:document.querySelector('#td-inc').value,zoom:document.querySelector('#td-zoom').value})"))
    pg.screenshot(path='/tmp/r_panel.png')
    pg.keyboard.press('Escape')
    pg.evaluate(f"AE_EGG_HOST.map.setView([{LAT},{LON2}],15,{{animate:false}})"); pg.wait_for_timeout(500)
    pg.evaluate("Earth3D.enter()"); pg.wait_for_function("Earth3D.mode()==='free'", timeout=30000); pg.wait_for_timeout(2500)
    pg.evaluate(f"Earth3D.flyTo({LAT},{LON2},200)"); pg.wait_for_timeout(9000)
    print('3d active', pg.evaluate('(TrackDayEgg.debug.active()||{}).kind'))
    print('car y vs terrain', pg.evaluate("""(()=>{const a=TrackDayEgg.debug.active().tr,o=Earth3D.overlay;return TrackDayEgg.debug.cars().slice(0,3).map(c=>{const g=c.o.group.position,la=a.lat-g.z/110574,lo=a.lon+g.x/a.kx;return [+g.y.toFixed(1),+o.groundAt(la,lo).toFixed(1)]})})()"""))
    pg.screenshot(path='/tmp/r3d_hill.png')
    pg.keyboard.press('Alt+Shift+A'); pg.wait_for_timeout(800)
    print('after Alt+Shift+A running:', pg.evaluate('TrackDayEgg.isRunning()'))
    print('ERRORS', errs); b.close()
