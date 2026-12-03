from aeboot110 import App
import re, json, math
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
def osrm(r, u):
    m = re.search(r'driving/([-\d.]+),([-\d.]+);([-\d.]+),([-\d.]+)', u)
    if not m: return False
    x1, y1, x2, y2 = map(float, m.groups())
    pts = [[x1 + (x2 - x1) * i / 20, y1 + (y2 - y1) * i / 20] for i in range(21)]
    km = math.hypot((x2 - x1) * 111 * math.cos(math.radians(y1)), (y2 - y1) * 111)
    r.fulfill(body=json.dumps({'code': 'Ok', 'routes': [{'distance': km * 1000, 'duration': km * 60, 'geometry': {'coordinates': pts}}], 'waypoints': []}), content_type='application/json'); return True
with App(extra=osrm) as a:
    p = a.page
    p.evaluate("AE_EGG_HOST.onRouteChange(i => { window._rid = i.id; window._rs = i.source; })")
    p.click('#tool-route'); p.wait_for_timeout(300)
    p.mouse.click(520, 300); p.wait_for_timeout(500); p.mouse.click(900, 650); p.wait_for_timeout(500)
    for _ in range(20):
        if p.evaluate("window._rid && window._rs === 'osrm'"): break
        p.wait_for_timeout(500)
    print('route', p.evaluate("[window._rid, window._rs]"), a.errors)
    chk('route created via fake OSRM', p.evaluate("window._rs === 'osrm'"))
    CE = "CarEgg.debug"
    p.evaluate("CarEgg.debug.play(window._rid)")
    for _ in range(30):
        if p.evaluate("(CarEgg.debug.scene()||{}).go"): break
        p.wait_for_timeout(300)
    sc = p.evaluate("(()=>{const s=CarEgg.debug.scene(); return s? {go:s.go, hasX:!!s.xc, dMain:s.dMain, dCross:s.dCross, total:s.hero.total}:null})()")
    print(sc)
    chk('scene running with a crossing car', sc and sc['go'] and sc['hasX'])
    if sc and sc['hasX']:
        r = sc['dCross'] / sc['dMain']
        chk('both cars travel roughly the same distance', 0.75 <= r <= 1.33, round(r, 2))
    # stop mid-drive: both crash where they are
    pre = p.evaluate("!!(CarEgg.debug.scene()||{}).hit")
    p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(200)
    k = p.evaluate("(()=>{const s=CarEgg.debug.scene(); return s? {kill:!!s.kill, hit:s.hit, fx:!!s.fx}:null})()")
    chk('stop: scene crashes now (kill phase, boom shown)', k and (k['kill'] and k['hit'] and k['fx'] if not pre else True), (pre, k))
    t0 = 0
    for _ in range(20):
        if not p.evaluate("!!CarEgg.debug.scene()"): break
        p.wait_for_timeout(400)
    chk('then it disappears', not p.evaluate("!!CarEgg.debug.scene()") and p.locator('.ce-car').count() == 0)
        # second run: stop AFTER the crash has happened -> wrecks stay briefly (hurry), then go
    p.evaluate("CarEgg.debug.play(window._rid)")
    for _ in range(40):
        if p.evaluate("!!(CarEgg.debug.scene()||{}).hit"): break
        p.wait_for_timeout(250)
    p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(300)
    h = p.evaluate("(()=>{const s=CarEgg.debug.scene(); return s? {hurry:s.hurry, hit:s.hit}:null})()")
    chk('stop after crash: wrecks hurried along', h and h['hit'] and h['hurry'], h)
    for _ in range(20):
        if not p.evaluate("!!CarEgg.debug.scene()"): break
        p.wait_for_timeout(400)
    chk('wrecks gone', not p.evaluate("!!CarEgg.debug.scene()"))
    print('errors', a.errors); chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
