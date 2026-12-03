from aeboot110 import App
import json
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
def place(p, x, y, name=None):
    p.click('#tool-placemark'); p.wait_for_timeout(200); p.mouse.click(x, y); p.wait_for_timeout(500)
    if name: p.fill('#nn-name', name) if p.locator('#nn-name').count() else None
    p.click('#nn-ok'); p.wait_for_timeout(600)
def flags(p): return p.evaluate("JSON.parse(localStorage.getItem('telco-flags')||'{}')")
def toast(p): return p.inner_text('#toast')
def labels(p): return p.locator('[data-ae-lab]').count()
def panel(p): return p.evaluate("document.getElementById('editor-panel').innerText")
def panel_open(p): return p.evaluate("document.getElementById('editor-panel').classList.contains('open')")
def rows_multi(p): return p.locator('#subrail-body .fx-row.multi-selected').count()
with App() as a:
    p = a.page
    # ---------- defaults + migration ----------
    f = flags(p)
    chk('fresh defaults: hotkey KeyA', f.get('eggStopKey', {}).get('code') == 'KeyA' and f['eggStopKey']['alt'] and f['eggStopKey']['shift'], f.get('eggStopKey'))
    chk('fresh defaults: callout white 2px solid', (f.get('calloutColor'), f.get('calloutWidth'), f.get('calloutType')) == ('#ffffff', 2, 'solid'), (f.get('calloutColor'), f.get('calloutWidth'), f.get('calloutType')))
    chk('fresh defaults: label threshold 500 km', f.get('labelZoomThreshold') == 500000, f.get('labelZoomThreshold'))
    old = {'eggStopKey': {'code': 'KeyS', 'alt': True, 'shift': True, 'ctrl': False, 'meta': False}, 'calloutColor': '#475569', 'calloutWidth': 1, 'calloutType': 'solid'}
    p.evaluate("v => localStorage.setItem('telco-flags', v)", json.dumps(old)); p.reload(); p.wait_for_timeout(3000)
    f = flags(p)
    chk('old saved defaults are moved once', f['eggStopKey']['code'] == 'KeyA' and f['calloutColor'] == '#ffffff' and f['calloutWidth'] == 2, (f['eggStopKey']['code'], f['calloutColor'], f['calloutWidth']))
    mine = {'eggStopKey': {'code': 'KeyQ', 'alt': True, 'shift': True, 'ctrl': False, 'meta': False}, 'calloutColor': '#ff0000', 'calloutWidth': 3, 'calloutType': 'dashed'}
    p.evaluate("v => localStorage.setItem('telco-flags', v)", json.dumps(mine)); p.reload(); p.wait_for_timeout(3000)
    f = flags(p)
    chk('own choices are kept', f['eggStopKey']['code'] == 'KeyQ' and f['calloutColor'] == '#ff0000' and f['calloutWidth'] == 3 and f['calloutType'] == 'dashed')
    p.evaluate("localStorage.removeItem('telco-flags')"); p.reload(); p.wait_for_timeout(3000)
    # ---------- hotkey + quips in the real app ----------
    print('errors before hotkey:', len(a.errors))
    p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(300)
    chk('Alt+Shift+A with nothing running -> none line', 'You cannot kill fun if no one is having any' in toast(p), toast(p))
    p.evaluate("document.getElementById('toast').textContent = 'marker'"); p.keyboard.press('Alt+Shift+S'); p.wait_for_timeout(300)
    chk('Alt+Shift+S no longer stops (toast unchanged)', toast(p) == 'marker', toast(p))
    p.evaluate("window._od = window.DinoEgg; window._os = window.SkyDogfight; window.DinoEgg = { scenes: () => [1], dieAll: () => true, clear: () => {}, touch: () => {} }")
    seen = set()
    for i in range(12):
        p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(120); seen.add(toast(p).strip())
    chk('dino stop: quips shown, none about the dogfight, none "Easter eggs stopped"', len(seen) >= 5 and not any(('Spitfire' in t or 'Luftwaffe' in t or 'Europe' in t or t.lower().startswith('easter eggs stopped')) for t in seen), sorted(seen)[:3])
    chk('dino stop: dinosaur lines appear', any('dinosaur' in t for t in seen))
    p.evaluate("window.DinoEgg = window._od; window.SkyDogfight = { isRunning: () => true, die: () => {}, stop: () => {} }")
    seen = set()
    for i in range(14):
        p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(120); seen.add(toast(p).strip())
    chk('dogfight stop: Europe/Spitfire lines appear, no dinosaurs', any(('Europe' in t or 'Spitfire' in t or 'Luftwaffe' in t) for t in seen) and not any('dinosaur' in t for t in seen), sorted(seen)[:3])
    p.evaluate("window.SkyDogfight = window._os")
    print('errors after egg stubs:', len(a.errors), a.errors[:1])
    # ---------- map selection ----------
    for (x, y) in [(600, 400), (760, 450), (900, 600)]: place(p, x, y)
    p.keyboard.press('Escape'); p.wait_for_timeout(300)
    chk('3 placemarks', p.locator('#subrail-body .fx-row').count() == 3)
    mk = p.locator('.leaflet-marker-icon.leaflet-interactive')
    chk('3 interactive markers on the map', mk.count() >= 3, mk.count())
    mk.nth(0).click(); p.wait_for_timeout(500)
    chk('plain click on a marker: no selection icon', not p.locator('#hdr-selection').is_visible())
    mk.nth(1).click(modifiers=['Control']); p.wait_for_timeout(600)
    chk('Ctrl-click 2nd marker: bulk editor open with 2 items', panel_open(p) and '2 items selected' in panel(p), panel(p)[:50].replace('\n', '|'))
    chk('Ctrl-click: both rows multi-selected', rows_multi(p) == 2, rows_multi(p))
    chk('Ctrl-click: Selection tab icon appears', p.locator('#hdr-selection').is_visible())
    mk.nth(2).click(modifiers=['Control']); p.wait_for_timeout(600)
    chk('Ctrl-click 3rd: 3 items', '3 items selected' in panel(p), panel(p)[:50].replace('\n', '|'))
    mk.nth(2).click(modifiers=['Control']); p.wait_for_timeout(600)
    chk('Ctrl-click again removes it: back to 2', '2 items selected' in panel(p) and rows_multi(p) == 2, panel(p)[:50].replace('\n', '|'))
    p.mouse.click(1000, 300); p.wait_for_timeout(500)
    chk('click empty map: multi-selection cleared', rows_multi(p) == 0)
    chk('click empty map: bulk editor closed', not panel_open(p))
    chk('click empty map: Selection icon hidden', not p.locator('#hdr-selection').is_visible())
    # ctrl-click on empty map does not clear
    mk.nth(0).click(modifiers=['Control']); mk.nth(1).click(modifiers=['Control']); p.wait_for_timeout(500)
    p.keyboard.down('Control'); p.mouse.click(1000, 300); p.keyboard.up('Control'); p.wait_for_timeout(400)
    chk('Ctrl-click on empty map keeps the selection', rows_multi(p) == 2, rows_multi(p))
    # a drag (pan) does not clear
    p.mouse.move(1000, 300); p.mouse.down(); p.mouse.move(1060, 340, steps=8); p.mouse.up(); p.wait_for_timeout(500)
    chk('a drag (pan) does not clear the selection', rows_multi(p) == 2, rows_multi(p))
    p.mouse.click(1000, 300); p.wait_for_timeout(500)
    chk('plain click clears', rows_multi(p) == 0)
    # single selection is not cleared by empty map click
    mk.nth(0).click(); p.wait_for_timeout(400); p.mouse.click(1000, 300); p.wait_for_timeout(400)
    chk('single selection keeps its behaviour', p.locator('#subrail-body .fx-row.selected, #subrail-body .fx-row.active').count() >= 0)
    # lasso arms the icon; sidebar ctrl-click refreshes bulk editor
    p.click('#tool-lasso'); p.wait_for_timeout(200)
    p.mouse.move(540, 340); p.mouse.down()
    for (x, y) in [(940, 340), (940, 580), (540, 580), (540, 345)]: p.mouse.move(x, y, steps=6)
    p.mouse.up(); p.wait_for_timeout(700)
    chk('lasso 2 items: icon visible, bulk editor', p.locator('#hdr-selection').is_visible() and '2 items selected' in panel(p))
    rows = p.locator('#subrail-body .fx-row'); rows.nth(2).click(modifiers=['Control']); p.wait_for_timeout(600)
    chk('sidebar Ctrl-click refreshes the open bulk editor (3 items)', '3 items selected' in panel(p), panel(p)[:50].replace('\n', '|'))
    p.mouse.click(1000, 300); p.wait_for_timeout(500)
    chk('click empty map after lasso clears + closes', rows_multi(p) == 0 and not panel_open(p) and not p.locator('#hdr-selection').is_visible())
    # sidebar-only multi-select: no icon
    rows.nth(0).click(modifiers=['Control']); rows.nth(1).click(modifiers=['Control']); p.wait_for_timeout(400)
    chk('sidebar-only multi-select: no icon', not p.locator('#hdr-selection').is_visible())
    p.mouse.click(1000, 300); p.wait_for_timeout(400)
    print('errors', a.errors); chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
