"""1.20.0: Imported data page, 3D page tidy-up, first-run prompt, cube ring sections, Easter eggs info view, tile hold.
   PAGE=/home/claude/run/andrews-earth-single-v1_20_0.html W=<w dir> python3 t_v120.py   (trackday-egg/ folder and sea-creatures-assets.js beside the page)"""
import sys, time
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
from e3dboot import *
import mkpbf
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
LAT, LON = -42.88, 147.33
def sq(i, la, lo, d=.0004): return (i, [(la, lo), (la, lo + d), (la + d, lo + d), (la + d, lo), (la, lo)], {'building': 'yes', 'height': '9'})
mkpbf.write('/tmp/b120.osm.pbf', [sq(10 + k, LAT + k * .001, LON) for k in range(5)])
open('/tmp/k120.kml', 'w').write('<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>A</name><Point><coordinates>147.3,-42.8,0</coordinates></Point></Placemark><Placemark><name>B</name><Point><coordinates>147.4,-42.9,0</coordinates></Point></Placemark></Document></kml>')
def open_settings(pg, group):
    if not pg.evaluate("document.getElementById('settings-overlay')&&document.getElementById('settings-overlay').classList.contains('open')"): pg.click('#rail-settings'); pg.wait_for_timeout(400)
    pg.click(f'.settings-nav-btn[data-group="{group}"]'); pg.wait_for_timeout(300)
box = "document.getElementById('settings-box')"
with sync_playwright() as p:
    # ---------------- A. Imported data
    b, pg, errs = boot(p, hgt=True)
    pg.click('#rail-settings'); pg.wait_for_timeout(400)
    order = pg.evaluate("[...document.querySelectorAll('.settings-nav-btn')].map(b=>b.dataset.group)")
    check('Imported data is listed just above About', order.index('imported') == order.index('about') - 1, order)
    pg.click('.settings-nav-btn[data-group="imported"]'); pg.wait_for_timeout(300)
    check('title', pg.evaluate("document.getElementById('settings-pane-title').textContent") == 'Imported data')
    labels = pg.evaluate(f"[...{box}.querySelectorAll('.static-item-label')].map(e=>e.textContent)")
    check('three import buttons first', labels[:3] == ['Import KML files…', 'Import HGT files…', 'Import an .osm.pbf file…'], labels[:4])
    txt = pg.evaluate(f"{box}.innerText")
    check('terrain details: 2 tiles, names', 'Tiles' in txt and 'S43E146' in txt and 'S42E146' in txt, txt[txt.find('Terrain'):][:160].replace('\n', ' | '))
    check('no places yet', 'Nothing imported yet' in txt)
    pg.set_input_files('#kml-input', '/tmp/k120.kml'); pg.wait_for_timeout(2500)
    txt = pg.evaluate(f"{box}.innerText")
    check('KML details: placemarks and the file', 'Placemarks' in txt and 'k120.kml' in txt, txt[txt.find('Places'):][:200].replace('\n', ' | '))
    # osm
    pg.set_input_files('input[type=file][accept=".pbf"]', '/tmp/b120.osm.pbf')
    t0 = time.time()
    while time.time() - t0 < 30 and not pg.evaluate("Earth3D.osmInfo().count"): pg.wait_for_timeout(500)
    pg.wait_for_timeout(500)
    cnt = pg.evaluate("Earth3D.osmInfo().count"); txt = pg.evaluate(f"{box}.innerText")
    check('buildings loaded and page refreshed', cnt == 5 and 'Buildings' in txt and 'b120.osm.pbf' in txt and 'Go to the buildings' in txt and 'Remove the buildings' in txt, (cnt, txt[txt.find('Buildings (.osm'):][:220].replace('\n', ' | ')))
    # ---------------- B. 3D page
    pg.click('.settings-nav-btn[data-group="3d"]'); pg.wait_for_timeout(500)
    r = pg.evaluate(f"""(()=>{{const h={box};return {{toggleBtn:!!h.querySelector('#e3d-p-toggle'),firstId:h.firstElementChild.id,
        rows:[...h.querySelectorAll('.toggle-row')].map(r=>[r.querySelector('.toggle-label-main')&&r.querySelector('.toggle-label-main').textContent,!!r.querySelector('.toggle-switch'),!!r.querySelector('.toggle-label-sub')]),
        text:h.innerText}}}})()""")
    check('no Enter 3D view button, Load .osm.pbf is first', not r['toggleBtn'] and r['firstId'] == 'e3d-p-load' and 'Enter 3D view' not in r['text'] and 'Back to 2D' not in r['text'], r['firstId'])
    check('no Fly / Remove on the 3D page', 'Fly to the buildings' not in r['text'] and 'Remove the buildings' not in r['text'])
    check('three toggles in the app markup', r['rows'] == [['Distance haze', True, True], ['Show buildings', True, True], ['Show my places in 3D', True, True]], r['rows'])
    before = pg.evaluate("Earth3D.debug.P.haze"); pg.click('#settings-box .toggle-row >> nth=0'); pg.wait_for_timeout(200)
    check('toggle works and shows state', pg.evaluate("Earth3D.debug.P.haze") != before and (pg.evaluate(f"{box}.querySelector('.toggle-row').classList.contains('active')") == (not before)))
    pg.evaluate("window.__fc=0"); pg.on('filechooser', lambda fc: pg.evaluate("window.__fc++"))
    pg.click('#e3d-p-load'); pg.wait_for_timeout(600)
    check('Load .osm.pbf opens Imported data (no file chooser)', pg.evaluate("document.querySelector('.settings-nav-btn.on').dataset.group") == 'imported' and pg.evaluate("window.__fc") == 0)
    # ---------------- remove via the page
    pg.once('dialog', lambda d: d.accept())
    pg.click("#settings-box .static-item:has-text('Remove the buildings')"); pg.wait_for_timeout(1500)
    check('remove works from Imported data', pg.evaluate("Earth3D.osmInfo().count") == 0 and 'No buildings imported yet' in pg.evaluate(f"{box}.innerText"))
    errsA = list(errs); b.close()
    # ---------------- C. first-run prompt
    b, pg, errs = boot(p, hgt=False, guide=True)
    pg.wait_for_selector('#data-prompt', timeout=8000)
    check('prompt shown on the first load', True)
    r = pg.evaluate("""(()=>{const d=document.getElementById('draw-status');d.classList.add('show');const pr=document.getElementById('data-prompt').getBoundingClientRect(),ds=d.getBoundingClientRect();
        const out={promptTop:pr.top,drawBottom:ds.bottom,promptDisp:getComputedStyle(document.getElementById('data-prompt')).display,overlap:!(pr.bottom<=ds.top||pr.top>=ds.bottom||pr.right<=ds.left||pr.left>=ds.right)};d.classList.remove('show');return out})()""")
    check('does not clash with #draw-status', not r['overlap'], r)
    check('old Get started icon is gone', pg.evaluate("!document.getElementById('rail-start')"))
    pg.click('#data-prompt .dp-later'); pg.wait_for_timeout(200)
    check('dismissed', pg.evaluate("!document.getElementById('data-prompt')"))
    pg.reload(); pg.wait_for_function('window.Earth3D!==undefined', timeout=20000); pg.wait_for_timeout(3500)
    check('not shown again on reload', pg.evaluate("!document.getElementById('data-prompt')"))
    b.close()
    b, pg, errs = boot(p, hgt=False, guide=True)
    pg.wait_for_selector('#data-prompt', timeout=8000); pg.click('#data-prompt .dp-go'); pg.wait_for_timeout(500)
    check('Import data button opens Imported data', pg.evaluate("document.querySelector('.settings-nav-btn.on').dataset.group") == 'imported' and pg.evaluate("!document.getElementById('data-prompt')"))
    b.close()
    # ---------------- D. cube ring sections
    b, pg, errs = boot(p, hgt=False)
    pg.click('#e3d-vtog'); pg.wait_for_function("Earth3D.mode()==='free'", timeout=40000); pg.wait_for_timeout(1500)
    pg.evaluate("Earth3D.debug.goal.pitch=Earth3D.debug.cam.pitch=0.35"); pg.wait_for_timeout(500)       # looking steeply down: the whole ring is in view (at a low tilt the far side is behind the cube, as the N letter always was)
    SCAN = """(()=>{const bx=document.querySelector('.oc-box').getBoundingClientRect(),seen={};
      for(let x=Math.floor(bx.left)-40;x<bx.right+40;x+=2)for(let y=Math.floor(bx.top)-40;y<bx.bottom+40;y+=2){const e=document.elementFromPoint(x,y);
        if(e&&e.classList.contains('oc-sec')&&!seen[e.dataset.b])seen[e.dataset.b]=[x,y]}return seen})()"""
    seen = pg.evaluate(SCAN); secs = sorted(int(k) for k in seen)
    check('all eight sections can be hit', secs == [0, 45, 90, 135, 180, 225, 270, 315], secs)
    for want in (45, 270):
        seen = pg.evaluate(SCAN)            # the ring turns with the view, so find the section again before each click
        x, y = seen[str(want)]; pg.mouse.click(x, y); pg.wait_for_timeout(300)
        hd = pg.evaluate("Earth3D.debug.goal.heading * 180 / Math.PI"); hd = ((hd % 360) + 360) % 360
        check(f'clicking the section at {want} deg turns the view to {want}', abs(hd - want) < 1.5, round(hd, 2))
        pg.wait_for_timeout(900)
    errsD = list(errs); b.close()
    # ---------------- E. Easter eggs info view  (+ F. tile hold, same boot: assets file is beside the page)
    HOLD = "(()=>{window.__hold=[];const t0=performance.now();new MutationObserver(()=>{const c=document.querySelector('.leaflet-container');if(!c)return;const h=c.classList.contains('sc-hold'),l=window.__hold[window.__hold.length-1];if(!l||l[1]!==h)window.__hold.push([Math.round(performance.now()-t0),h])}).observe(document,{subtree:true,attributes:true,attributeFilter:['class'],childList:true})})()"
    b, pg, errs = boot(p, hgt=False, eggs=True, init_js=HOLD)
    t0 = time.time()
    while time.time() - t0 < 20:
        h = pg.evaluate("window.__hold"); 
        if h and h[-1][1] is False: break
        pg.wait_for_timeout(500)
    h = pg.evaluate("window.__hold"); print('hold timeline [ms since load, held]', h)
    check('tiles were held at start and then released', len(h) >= 2 and h[0][1] is True and h[-1][1] is False, h)
    check('released within the 12 s safety limit', len(h) >= 2 and h[-1][0] - h[0][0] <= 13000, h)
    pg.wait_for_timeout(1200)       # the reveal fades in over .6 s
    r = pg.evaluate("({tiles:document.querySelectorAll('.leaflet-tile-loaded').length,op:getComputedStyle(document.querySelector('.leaflet-tile-pane')).opacity,frame:!!document.querySelector('#sc-frame svg')})")
    check('tiles loaded and visible afterwards, frame drawn', r['tiles'] > 0 and r['op'] == '1' and r['frame'], r)
    pg.keyboard.press('Alt+Shift+KeyE'); pg.wait_for_timeout(600)
    pg.click('#eggs-info'); pg.wait_for_timeout(400)
    r = pg.evaluate("({rows:document.querySelectorAll('#eggs-info-view .ei-row').length,now:!!document.querySelector('#eggs-info-view .ei-now'),vis:!document.getElementById('eggs-info-view').hidden,listHidden:document.getElementById('eggs-list').hidden,sub:document.getElementById('eggs-sub').textContent,text:document.getElementById('eggs-info-view').innerText})")
    check('info view shows ruler rows and the now marker', r['rows'] == 5 and r['now'] and r['vis'] and r['listHidden'] and r['sub'] == 'When each egg appears', {k: r[k] for k in ('rows', 'now', 'sub')})
    check('rules mention live numbers', 'zoom 17' in r['text'] and 'Who yields to whom' in r['text'] and 'Alt+Shift+A' in r['text'])
    pg.click('#eggs-info'); pg.wait_for_timeout(300)
    check('info button toggles back to the list', pg.evaluate("document.getElementById('eggs-info-view').hidden && !document.getElementById('eggs-list').hidden"))
    errsE = list(errs); b.close()
    allerr = [e for e in errsA + errsD + errsE if 'PAGEERROR' in e]
    print('PAGE ERRORS', allerr)
    check('no page errors', not allerr)
print('ALL PASS' if ok else 'SOME FAILED')
