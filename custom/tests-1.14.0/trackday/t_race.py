import sys, math, json, time
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
from e3dboot import *
import mkpbf
LAT, LON = -42.88, 147.33
pts = []
for i in range(120):
    a = 2 * math.pi * i / 120
    # stadium-ish oval, 560 m x 280 m semi-axes
    x = 560 * math.cos(a); y = 280 * math.sin(a)
    pts.append((LAT + y / 110574, LON + x / (111320 * math.cos(LAT * math.pi / 180))))
mkpbf.write('/tmp/race.osm.pbf', [(1, pts, {'highway': 'raceway', 'name': 'Test Circuit', 'sport': 'motor'})])
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=True, eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined', timeout=15000)
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/race.osm.pbf'); pg.wait_for_timeout(4000)
    print('tracks', pg.evaluate('TrackDayEgg.debug.tracks().map(t=>[t.name,t.type,Math.round(t.len),t.closed])'))
    pg.evaluate("TrackDayEgg.debug.prefs.laps=1")
    H = 'AE_EGG_HOST.map'
    LON2 = LON + 560 / (111320 * math.cos(LAT * math.pi / 180))
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],15,{{animate:false}})"); pg.wait_for_timeout(1200)
    print('z15 active', pg.evaluate('!!TrackDayEgg.debug.active()'))
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],18,{{animate:false}})"); pg.wait_for_timeout(3000)
    print('z17.5 active', pg.evaluate('!!TrackDayEgg.debug.active()'), pg.evaluate('TrackDayEgg.debug.active()&&TrackDayEgg.debug.active().kind'))
    pg.screenshot(path='/tmp/r_grid.png')
    pg.wait_for_timeout(9000); pg.screenshot(path='/tmp/r_run.png')
    print('race t', pg.evaluate('TrackDayEgg.debug.race().t'), 'modes', pg.evaluate('TrackDayEgg.debug.cars().map(c=>c.mode+":"+Math.round(c.v))'))
    t0 = time.time()
    while time.time() - t0 < 150 and not pg.evaluate('TrackDayEgg.debug.race().over'): pg.wait_for_timeout(2000)
    print('over', pg.evaluate('TrackDayEgg.debug.race().over'), 'elapsed', round(time.time() - t0), 'race t', pg.evaluate('TrackDayEgg.debug.race().t'))
    print('final', pg.evaluate('TrackDayEgg.debug.cars().map(c=>c.mode+" v"+c.v.toFixed(1)+" s"+Math.round(c.s)+" lat"+c.lat.toFixed(1))'), 'L', pg.evaluate('Math.round(TrackDayEgg.debug.S().L)'))
    pg.screenshot(path='/tmp/r_over.png')
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],14,{{animate:false}})"); pg.wait_for_timeout(1200)
    print('zoomed out active', pg.evaluate('!!TrackDayEgg.debug.active()'))
    pg.evaluate(f"{H}.setView([{LAT},{LON2}],18,{{animate:false}})"); pg.wait_for_timeout(3000)
    print('back in: active', pg.evaluate('!!TrackDayEgg.debug.active()'), 'race t', pg.evaluate('TrackDayEgg.debug.race().t'))
    print('ERRORS', errs)
    b.close()
