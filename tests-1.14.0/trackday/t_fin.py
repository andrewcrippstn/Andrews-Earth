import sys
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
exec(open('t_race.py').read().split("with sync_playwright")[0])
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False, eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined', timeout=15000)
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/race.osm.pbf'); pg.wait_for_timeout(3000)
    LON2 = LON + 560 / (111320 * math.cos(LAT * math.pi / 180))
    for inc in (1, 2.5):
        pg.evaluate(f"TrackDayEgg.debug.prefs.laps=1;TrackDayEgg.debug.prefs.inc={inc}")
        pg.evaluate(f"AE_EGG_HOST.map.setView([{LAT},{LON2}],18,{{animate:false}})"); pg.wait_for_timeout(2500)
        pg.evaluate("TrackDayEgg.debug.advance(150)")
        r = pg.evaluate("({over:TrackDayEgg.debug.race().over,t:TrackDayEgg.debug.race().t,cars:TrackDayEgg.debug.cars().map(c=>c.mode+' v'+c.v.toFixed(1)+' s'+Math.round(c.s-(TrackDayEgg.debug.S().L))+' lane'+(c.fLane===undefined?'-':c.fLane))})")
        print('inc', inc, r['over'], round(r['t']), r['cars'])
        pg.screenshot(path=f'/tmp/r_fin{inc}.png')
        pg.evaluate("TrackDayEgg.stop()"); pg.evaluate(f"AE_EGG_HOST.map.setView([{LAT},{LON2}],14,{{animate:false}})"); pg.wait_for_timeout(1500)
    print('ERRORS', errs); b.close()
