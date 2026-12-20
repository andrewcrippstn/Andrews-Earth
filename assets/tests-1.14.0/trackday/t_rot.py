import sys
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
exec(open('t_race.py').read().split("with sync_playwright")[0])
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False, eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined', timeout=15000)
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/race.osm.pbf'); pg.wait_for_timeout(3000)
    LON2 = LON + 560 / (111320 * math.cos(LAT * math.pi / 180))
    pg.evaluate(f"AE_EGG_HOST.map.setView([{LAT},{LON2}],18,{{animate:false}})"); pg.wait_for_timeout(2500)
    pg.evaluate("Earth3D.setBearing(40)"); pg.wait_for_timeout(2500)
    print('active', pg.evaluate('!!TrackDayEgg.debug.active()'))
    pg.screenshot(path='/tmp/r_rot.png', clip={'x':378,'y':56,'width':1022,'height':765}); print(errs); b.close()
