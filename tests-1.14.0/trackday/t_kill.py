"""1.18.0: Alt+Shift+A kills only the egg on screen, keeps that kind away for the session, never touches the Track Day race.
   PAGE=/home/claude/run/andrews-earth-single-v1_18_0.html (trackday-egg.js next to it)  python3 t_kill.py"""
import sys, math, time
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
from e3dboot import *
import mkpbf
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra)
    ok = ok and bool(cond)
LAT, LON = -42.88, 147.33
pts = [(LAT + 280 * math.sin(2 * math.pi * i / 120) / 110574, LON + 560 * math.cos(2 * math.pi * i / 120) / (111320 * math.cos(LAT * math.pi / 180))) for i in range(120)]
mkpbf.write('/tmp/race.osm.pbf', [(1, pts, {'highway': 'raceway', 'name': 'Test Circuit', 'sport': 'motor'})])
LON2 = LON + 560 / (111320 * math.cos(LAT * math.pi / 180))
def toast(pg): return pg.evaluate("(()=>{const t=[...document.querySelectorAll('.toast, #toast, [class*=toast]')].map(e=>e.textContent).join(' | ');return t})()")
def key(pg): pg.keyboard.press('Alt+Shift+KeyA'); pg.wait_for_timeout(400)
def waitfor(pg, js, ms=30000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < ms:
        if pg.evaluate(js): return True
        pg.wait_for_timeout(500)
    return False
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False, eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined && window.DinoEgg && window.SkyDogfight && window.CarEgg && window.EggSession', timeout=20000)
    check('EggSession present, empty', pg.evaluate('EggSession.list().length') == 0)
    # 1 nothing on screen
    key(pg)
    check('nothing on screen: nothing killed', pg.evaluate('EggSession.list().length') == 0, toast(pg)[:90])
    # 2 start a real Track Day race (laps high so it keeps running)
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/race.osm.pbf'); pg.wait_for_timeout(3000)
    pg.evaluate("TrackDayEgg.debug.prefs.laps=40")
    pg.evaluate(f"AE_EGG_HOST.map.setView([{LAT},{LON2}],18,{{animate:false}})")
    check('race active', waitfor(pg, '!!TrackDayEgg.debug.active()', 15000))
    key(pg)
    check('race only: hotkey does not stop it', pg.evaluate('TrackDayEgg.isRunning()'))
    check('race only: nothing killed', pg.evaluate('EggSession.list().length') == 0)
    check('race only: race remark shown', 'Track Day cars cannot be killed' in toast(pg), toast(pg)[:100])
    # 3 dogfight on screen with the race running
    pg.evaluate("SkyDogfight.start()"); pg.wait_for_timeout(1500)
    check('dogfight running', pg.evaluate('SkyDogfight.isRunning()'))
    key(pg)
    check('dogfight killed, only sky in list', pg.evaluate('EggSession.list()') == ['sky'], pg.evaluate('EggSession.list()'))
    check('dogfight ended', waitfor(pg, '!SkyDogfight.isRunning()', 25000))
    check('dogfight cannot restart', pg.evaluate('SkyDogfight.start()') is False and not pg.evaluate('SkyDogfight.isRunning()'))
    pg.wait_for_timeout(2500)
    check('dogfight does not auto restart', not pg.evaluate('SkyDogfight.isRunning()'))
    # (Track Day yields to any other egg by design, so the race and these eggs are never on screen together)
    # 4 dino still works (not killed), then kill it
    check('dino ready', waitfor(pg, 'DinoEgg.state().ready', 20000))
    check('dino not killed by the dogfight kill', pg.evaluate('DinoEgg.spawn("solo")') is not False and pg.evaluate('DinoEgg.scenes().length') > 0)
    pg.wait_for_timeout(1500); key(pg)
    check('dino killed, list sky+dino', sorted(pg.evaluate('EggSession.list()')) == ['dino', 'sky'], pg.evaluate('EggSession.list()'))
    check('dino scene goes', waitfor(pg, 'DinoEgg.scenes().length==0', 40000))
    check('dino cannot spawn again', pg.evaluate('DinoEgg.spawn("solo")') is False and pg.evaluate('DinoEgg.scenes().length') == 0)
    # 5 cars: fake one osrm route
    pg.evaluate(f"""(()=>{{ const H=window.AE_EGG_HOST, path=[]; for(let i=0;i<40;i++) path.push([{LAT}+i*0.0004,{LON2}+i*0.0003]);
        H.getRoute=(id)=>({{id,name:'t',source:'osrm',path,visible:true}}); H.lookupRoad=async()=>null; }})()""")
    pg.evaluate("CarEgg.debug.play(1)"); pg.wait_for_timeout(1500)
    check('car drive on screen', pg.evaluate('CarEgg.isRunning()'))
    key(pg)
    check('car killed, list has car', 'car' in pg.evaluate('EggSession.list()') and len(pg.evaluate('EggSession.list()')) == 3, pg.evaluate('EggSession.list()'))
    check('car scene goes', waitfor(pg, '!CarEgg.isRunning()', 40000))
    pg.evaluate("document.getElementById('ce-play').click()"); pg.wait_for_timeout(500)
    check('car Show-now button does not start it', not pg.evaluate('CarEgg.isRunning()'))
    # 6 hub rows
    pg.keyboard.press('Alt+Shift+KeyE'); pg.wait_for_timeout(600)
    rows = pg.evaluate("[...document.querySelectorAll('#eggs-list .eggs-row')].map(r=>[r.dataset.egg, r.querySelector('small').textContent])")
    off = [r[0] for r in rows if 'Off until you close this window' in r[1]]
    check('hub marks dino, sky, car as off; race is not', sorted(off) == ['car', 'dino', 'sky'], off)
    # 7 reload keeps it (same tab); a new window (new context) brings everything back
    pg.reload(); pg.wait_for_function('window.EggSession!==undefined && window.TrackDayEgg!==undefined', timeout=20000)
    check('reload keeps the kills', sorted(pg.evaluate('EggSession.list()')) == ['car', 'dino', 'sky'], pg.evaluate('EggSession.list()'))
    errs1 = list(errs); b.close()
    b2, pg2, errs2 = boot(p, hgt=False, eggs=True)
    pg2.wait_for_function('window.EggSession!==undefined && window.SkyDogfight && window.DinoEgg', timeout=20000)
    check('new window: no kills', pg2.evaluate('EggSession.list().length') == 0)
    rdy = waitfor(pg2, 'DinoEgg.state().ready', 20000); pg2.wait_for_timeout(1500); sp = pg2.evaluate('DinoEgg.spawn("solo")')
    check('new window: dino ready then spawns', rdy and sp is not False, (rdy, sp))
    pg2.evaluate('DinoEgg.clear()')
    check('new window: dogfight starts', pg2.evaluate('SkyDogfight.start()') is True)
    errs2 = list(errs2); b2.close()
    print('ERRORS', errs1, errs2)
    check('no page errors', not [e for e in errs1 + errs2 if 'PAGEERROR' in e])
print('ALL PASS' if ok else 'SOME FAILED')
