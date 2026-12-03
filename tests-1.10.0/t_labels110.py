from aeboot110 import App
import re
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
def labels(p): return p.locator('[data-ae-lab]').count()
def mm_meters(p):
    t = p.inner_text('#mm-scale').strip(); m = re.match(r'([\d.]+)\s*(m|km|Mm)', t)
    return float(m.group(1)) * {'m': 1, 'km': 1000, 'Mm': 1e6}[m.group(2)] if m else None
def flags(p): return p.evaluate("JSON.parse(localStorage.getItem('telco-flags')||'{}')")
with App() as a:
    p = a.page
    # zoom in first (nothing placed yet) so the markers go down at a close zoom
    for i in range(14):
        if (mm_meters(p) or 1e9) <= 20000: break
        p.click('#zoom-in'); p.wait_for_timeout(450)
    p.wait_for_timeout(800)
    cx, cy = p.evaluate("(()=>{const r=document.getElementById('map').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
    for (dx, dy) in [(-60, -30), (0, 20), (70, 40)]:
        p.click('#tool-placemark'); p.wait_for_timeout(200); p.mouse.click(cx + dx, cy + dy); p.wait_for_timeout(500); p.click('#nn-ok'); p.wait_for_timeout(600)
    p.keyboard.press('Escape'); p.wait_for_timeout(300)
    p.locator('.leaflet-marker-icon.leaflet-interactive').nth(2).click(modifiers=['Control']); p.wait_for_timeout(500)   # Ctrl-click takes the last-placed marker out of the selection: nothing selected
    p.mouse.move(cx + 300, cy - 200); p.wait_for_timeout(500)
    print('start scale', p.inner_text('#mm-scale'))
    rows = []
    for i in range(14):
        m = mm_meters(p); n = labels(p); txt = p.inner_text('#mm-scale').strip()
        nice = next((c for c in [1,2,5,10,20,50,100,200,500,1000,2000,5000,10000,20000,50000,100000,200000,500000,1000000,2000000,5000000] if m <= c * 1.2), m)
        rows.append((txt, n))
        chk('scale %s: labels %s as the minimap figure says' % (txt, 'shown' if nice <= 500000 else 'hidden'), (n > 0) == (nice <= 500000), n)
        p.click('#zoom-out'); p.wait_for_timeout(700)
    chk('both states were exercised', any(n > 0 for _, n in rows) and any(n == 0 for _, n in rows), rows)
    p.wait_for_timeout(500)
    chk('now zoomed far out, labels hidden', labels(p) == 0, labels(p))
    p.locator('#subrail-body .fx-row').nth(0).hover(); p.wait_for_timeout(700)
    chk('hovered Places item keeps its label', labels(p) == 1, labels(p))
    p.mouse.move(cx + 300, cy - 200); p.wait_for_timeout(700)
    chk('label goes when the hover ends', labels(p) == 0, labels(p))
    # Settings > Map display slider: live, saved, 'no limit' at the last stop
    p.click('#rail-settings'); p.wait_for_timeout(500)
    p.click('#settings-nav [data-group="display"]'); p.wait_for_timeout(400)
    sl = p.locator('#settings-overlay input[aria-label="Label zoom threshold"]')
    chk('settings has the Label zoom threshold slider', sl.count() == 1, sl.count())
    chk('slider reads 500 km by default', '500 km' in p.inner_text('#settings-overlay'), '')
    chk('help text present', 'Labels appear once you zoom in past this level, so they stay hidden when zoomed out.' in p.inner_text('#settings-overlay'))
    sl.evaluate("e => { e.value = 20; e.dispatchEvent(new Event('input', {bubbles: true})); }"); p.wait_for_timeout(500)
    chk('slider max stop saved as 5 000 000', flags(p).get('labelZoomThreshold') == 5000000, flags(p).get('labelZoomThreshold'))
    p.keyboard.press('Escape'); p.wait_for_timeout(500)
    p.mouse.move(cx + 300, cy - 200); p.wait_for_timeout(900)
    chk('no limit: labels show even zoomed far out', labels(p) == 3, labels(p))
    p.click('#rail-settings'); p.wait_for_timeout(500); p.click('#settings-nav [data-group="display"]'); p.wait_for_timeout(300)
    sl = p.locator('#settings-overlay input[aria-label="Label zoom threshold"]')
    sl.evaluate("e => { e.value = 17; e.dispatchEvent(new Event('input', {bubbles: true})); }"); p.wait_for_timeout(400)
    chk('back to 500 km: saved', flags(p).get('labelZoomThreshold') == 500000, flags(p).get('labelZoomThreshold'))
    p.keyboard.press('Escape'); p.wait_for_timeout(900)
    chk('labels hidden again', labels(p) == 0, labels(p))
    # Label settings dialog has the same slider and applies on Save
    p.click('#header-opts-btn'); p.wait_for_timeout(300); p.click('#opts-map-labels-config'); p.wait_for_timeout(400)
    dl = p.locator('#ml-lzt-host input[type=range]')
    chk('Label settings dialog has the slider', dl.count() == 1)
    dl.evaluate("e => { e.value = 20; e.dispatchEvent(new Event('input', {bubbles: true})); }")
    chk('not applied until Save', flags(p).get('labelZoomThreshold') == 500000)
    p.click('#ml-save'); p.wait_for_timeout(900)
    chk('applied on Save', flags(p).get('labelZoomThreshold') == 5000000 and labels(p) == 3, (flags(p).get('labelZoomThreshold'), labels(p)))
    p.click('#header-opts-btn'); p.wait_for_timeout(300); p.click('#opts-map-labels-config'); p.wait_for_timeout(400)
    p.locator('#ml-lzt-host input[type=range]').evaluate("e => { e.value = 17; e.dispatchEvent(new Event('input', {bubbles: true})); }")
    p.click('#ml-save'); p.wait_for_timeout(900)
    chk('threshold back to 500 km, labels hidden', labels(p) == 0, labels(p))
    p.locator('#subrail-body .fx-row').nth(1).click(); p.wait_for_timeout(900)
    chk('selected item keeps its label', labels(p) == 1, labels(p))
    print('errors', a.errors); chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
