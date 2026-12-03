from aeboot110 import App
import re
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
def place(p, x, y):
    p.click('#tool-placemark'); p.wait_for_timeout(200); p.mouse.click(x, y); p.wait_for_timeout(500); p.click('#nn-ok'); p.wait_for_timeout(600)
with App() as a:
    p = a.page
    place(p, 600, 400)
    row = p.locator('#subrail-body .fx-row').first
    row.click(button='right'); p.wait_for_timeout(300); p.locator('#context-menu >> text=/Edit/').first.click(); p.wait_for_timeout(800)
    row.click(button='right'); p.wait_for_timeout(300); p.locator('#context-menu >> text=/^\\s*Hide\\s*$/').first.click(); p.wait_for_timeout(800)
    chk('item really hidden', p.locator('#subrail-body .fx-row.hidden-item').count() == 1)
    chk('editor open while hidden', p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    p.keyboard.press('Control+z'); p.wait_for_timeout(1200)
    chk('hidden gone after undo, editor open', p.locator('#subrail-body .fx-row.hidden-item').count() == 0 and p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    p.keyboard.press('Control+Shift+z'); p.wait_for_timeout(1200)
    chk('redo hides again, editor still open', p.locator('#subrail-body .fx-row.hidden-item').count() == 1 and p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    p.click('#editor-panel .editor-panel-close'); p.wait_for_timeout(300)

    # ---- item 5 street view
    pages = []; a.ctx.on('page', lambda pg: pages.append(pg))
    p.mouse.click(1000, 300, button='right'); p.wait_for_timeout(400)
    chk('Street View in map menu', p.locator('#context-menu >> text=Street View').count() == 1)
    p.locator('#context-menu >> text=Street View').click(); p.wait_for_timeout(1200)
    urls = [pg.url for pg in pages]
    pano = [u for u in a.requests if 'google.com/maps/@' in u]
    chk('new tab opened and asked for the pano url', len(pages) == 1 and len(pano) >= 1 and 'map_action=pano&viewpoint=' in pano[0], pano[:1])
    # ---- item 1: settings
    p.click('#rail-settings'); p.wait_for_timeout(600)
    p.locator('#settings-nav >> text=Map display').click(); p.wait_for_timeout(500)
    body = p.inner_text('#settings-overlay')
    chk('Easter eggs section + hotkey row + button', 'Stop all Easter eggs hotkey' in body and 'Stop Easter eggs' in body and 'Alt+Shift+A' in body)
    cap = p.locator('#settings-overlay button:has-text("Alt+Shift+A")').first
    cap.click(); p.keyboard.press('Meta+Shift+S'); p.wait_for_timeout(300)
    flags0 = p.evaluate("JSON.parse(localStorage.getItem('telco-flags')).eggStopKey")
    chk('Win+Shift+S refused (flags unchanged)', flags0['code'] == 'KeyA' and flags0['alt'] and not flags0['meta'], flags0)
    p.keyboard.press('Control+w'); p.wait_for_timeout(200)
    p.keyboard.press('Control+Alt+KeyJ'); p.wait_for_timeout(400)
    chk('custom combo saved', 'Ctrl+Alt+J' in p.inner_text('#settings-overlay'), re.findall('Ctrl\\+Alt\\+J', p.inner_text('#settings-overlay')))
    flags = p.evaluate("JSON.parse(localStorage.getItem('telco-flags')).eggStopKey")
    chk('saved in flags', flags and flags['code'] == 'KeyJ' and flags['ctrl'] and flags['alt'], flags)
    p.locator('#settings-overlay button:has-text("Reset to default")').click(); p.wait_for_timeout(300)
    flags = p.evaluate("JSON.parse(localStorage.getItem('telco-flags')).eggStopKey")
    chk('reset to default', flags['code'] == 'KeyA' and flags['alt'] and flags['shift'] and not flags['ctrl'], flags)
    # stop button with a running dogfight
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    if p.evaluate("document.getElementById('settings-overlay').classList.contains('open')"): p.click('#settings-close')
    p.wait_for_timeout(300)
    chk('dogfight starts', p.evaluate("SkyDogfight.start()"))
    p.wait_for_timeout(1500)
    p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(600)
    st = p.evaluate("(()=>{const s=SkyDogfight.debug.sim(); return s? s.D.planes.map(x=>x.state):null})()")
    chk('hotkey: planes dying', st and len(st) > 0 and all(x in ('dying', 'dead') for x in st), st)
    p.wait_for_timeout(9000)
    chk('dogfight gone after the crashes', p.evaluate("!SkyDogfight.isRunning()"))
    chk('no winner line', not p.evaluate("document.getElementById('skyegg-result') && document.getElementById('skyegg-result').classList.contains('on')"))
    # button path: start again, press the Settings button
    p.evaluate("SkyDogfight.start()"); p.wait_for_timeout(1200)
    p.click('#rail-settings'); p.wait_for_timeout(500); p.locator('#settings-nav >> text=Map display').click(); p.wait_for_timeout(400)
    p.locator('#settings-overlay button:text-is("Stop Easter eggs")').click(); p.wait_for_timeout(600)
    st = p.evaluate("(()=>{const s=SkyDogfight.debug.sim(); return s? s.D.planes.map(x=>x.state):null})()")
    chk('button: planes dying', st and all(x in ('dying', 'dead') for x in st), st)
    import time; t0 = time.time()
    while time.time() - t0 < 25 and p.evaluate("SkyDogfight.isRunning()"): p.wait_for_timeout(500)
    print('button stop took', round(time.time() - t0, 1), 's')
    chk('dogfight gone (button)', p.evaluate("!SkyDogfight.isRunning()"))
    print('errors', a.errors); chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
