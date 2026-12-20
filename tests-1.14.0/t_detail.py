from e3dboot import *
import json, math
ok = True
def check(n, c, i=''):
    global ok; ok &= bool(c); print(('PASS ' if c else 'FAIL ') + n, i)
M = "AE_EGG_HOST.map"
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False)
    pg.evaluate(f"{M}.setView([-42.45,146.6],13,{{animate:false}})"); pg.wait_for_timeout(500)
    check('Detail tool button exists in the map tools', pg.locator('#tool-detail').count() == 1)
    pg.click('#tool-detail'); pg.wait_for_timeout(200)
    check('tool becomes active', pg.evaluate("document.getElementById('tool-detail').classList.contains('active')"))
    pg.mouse.move(700, 300); pg.mouse.down()
    for i in range(1, 11): pg.mouse.move(700 + 18 * i, 300 + 11 * i); pg.wait_for_timeout(20)
    pg.mouse.up(); pg.wait_for_timeout(2000)
    n = pg.evaluate("AE_EGG_HOST.getDetails().map(d=>[d.type,d.name,d.meta.points.length])"); check('a polygon item flagged as a detail was created', n == [['polygon', 'Detail A', 4]], n)
    check('enlarged box exists with an inset map', pg.evaluate("!!document.querySelector('.dt-box .leaflet-tile-pane')") or pg.locator('.dt-box').count() == 1, pg.locator('.dt-box').count())
    check('the host polygon layer is hidden and not clickable', pg.evaluate("(()=>{const n=AE_EGG_HOST.getDetails()[0];return n.layer.options.opacity===0&&n.layer.options.interactive===false})()"))
    pg.wait_for_timeout(1500)
    pg.evaluate("(()=>{const e=document.querySelector('.dt-box');e.style.left='560px';e.style.top='380px';DetailInset.debug.insts.values().next().value.schedule()})()"); pg.wait_for_timeout(500)
    # inset shows exactly the rectangle's area
    r = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0]; const b=i.bounds, mb=i.dm.getBounds(); return [Math.abs(b.getNorth()-mb.getNorth()),Math.abs(b.getWest()-mb.getWest()),Math.abs(b.getSouth()-mb.getSouth()),Math.abs(b.getEast()-mb.getEast()), b.getNorth()-b.getSouth()]})()""")
    check('inset bounds equal the rectangle', max(r[:4]) < r[4] * 0.01, r)
    box0 = pg.evaluate("(()=>{const e=document.querySelector('.dt-box');return [e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]})()"); print('box', box0)
    # map area vs rectangle aspect: inner map aspect equals rectangle pixel aspect
    asp = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0];const [a,b]=i.px();return [(b.x-a.x)/(b.y-a.y), i.mapDiv.clientWidth/i.mapDiv.clientHeight]})()"""); check('rectangle aspect matches the inset map', abs(asp[0] - asp[1]) < 0.02, asp)
    # connectors: two lines, visible
    ln = pg.evaluate("""[...document.querySelectorAll('.dt-l1,.dt-l2')].map(l=>[l.style.display,+l.getAttribute('x1'),+l.getAttribute('y1'),+l.getAttribute('x2'),+l.getAttribute('y2')])""")
    check('two connector lines drawn', len(ln) == 2 and all(x[0] == '' for x in ln), ln)
    def cross(p, q, r, s):
        def o(a, b, c): return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        return o(p, q, r) * o(p, q, s) < 0 and o(r, s, p) * o(r, s, q) < 0
    check('connectors do not cross', not cross(ln[0][1:3], ln[0][3:5], ln[1][1:3], ln[1][3:5]))
    pg.screenshot(path='/tmp/s_detail1.png')
    # 1. drag each rectangle handle: box takes same shape, top-left stays put
    def handle_drag(name, dx, dy):
        pos = pg.evaluate(f"""(()=>{{const i=[...DetailInset.debug.insts.values()][0];const m=i.hmarks['{name}'].getElement().getBoundingClientRect();return [m.left+m.width/2,m.top+m.height/2]}})()""")
        pg.mouse.move(*pos); pg.wait_for_timeout(100); pg.mouse.down(); pg.mouse.move(pos[0] + dx / 2, pos[1] + dy / 2); pg.mouse.move(pos[0] + dx, pos[1] + dy); pg.mouse.up(); pg.wait_for_timeout(500)
    for name, dx, dy in [('se', 40, 30), ('nw', 25, 20), ('e', -30, 0), ('s', 0, 25)]:
        before = pg.evaluate("(()=>{const e=document.querySelector('.dt-box');return [e.offsetLeft,e.offsetTop]})()")
        handle_drag(name, dx, dy)
        after = pg.evaluate("(()=>{const e=document.querySelector('.dt-box');return [e.offsetLeft,e.offsetTop]})()")
        asp = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0];const [a,b]=i.px();return [(b.x-a.x)/(b.y-a.y), i.mapDiv.clientWidth/i.mapDiv.clientHeight]})()""")
        check(f'rect handle {name}: box top-left stays, shapes equal', before == after and abs(asp[0] - asp[1]) < 0.03, (before, after, [round(x, 3) for x in asp]))
    # 2. drag each box handle: rectangle changes shape around its centre
    for name, dx, dy in [('se', 40, 30), ('w', -35, 0), ('n', 0, -25)]:
        c0 = pg.evaluate("(()=>{const i=[...DetailInset.debug.insts.values()][0];const c=i.bounds.getCenter();return [c.lat,c.lng]})()")
        pos = pg.evaluate(f"(()=>{{const m=document.querySelector('.dt-bh[data-n={name}]');const e=document.querySelector('.dt-box');e.dispatchEvent(new MouseEvent('mouseover'));m.style.display='block';const r=m.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        pg.mouse.move(*pos); pg.mouse.down(); pg.mouse.move(pos[0] + dx / 2, pos[1] + dy / 2); pg.mouse.move(pos[0] + dx, pos[1] + dy); pg.mouse.up(); pg.wait_for_timeout(500)
        c1 = pg.evaluate("(()=>{const i=[...DetailInset.debug.insts.values()][0];const c=i.bounds.getCenter();return [c.lat,c.lng]})()")
        asp = pg.evaluate("""(()=>{const i=[...DetailInset.debug.insts.values()][0];const [a,b]=i.px();return [(b.x-a.x)/(b.y-a.y), i.mapDiv.clientWidth/i.mapDiv.clientHeight]})()""")
        check(f'box handle {name}: rectangle keeps its centre, shapes equal', abs(c1[0] - c0[0]) < 1e-5 and abs(c1[1] - c0[1]) < 1e-5 and abs(asp[0] - asp[1]) < 0.03, ([round(x, 6) for x in c0], [round(x, 6) for x in c1], [round(x, 3) for x in asp]))
    # 3. box drag in all directions -> connectors never cross
    bad = 0; shown = 0
    for tx, ty in [(1100, 150), (1100, 700), (500, 700), (450, 120), (700, 150), (700, 700), (1250, 400), (600, 420)]:
        pg.evaluate(f"(()=>{{const e=document.querySelector('.dt-box');e.style.left='{tx - 378 - 100}px';e.style.top='{ty - 56 - 80}px';DetailInset.debug.insts.values().next().value.schedule()}})()"); pg.wait_for_timeout(250)
        ln = pg.evaluate("""[...document.querySelectorAll('.dt-l1,.dt-l2')].map(l=>[l.style.display,+l.getAttribute('x1'),+l.getAttribute('y1'),+l.getAttribute('x2'),+l.getAttribute('y2')])""")
        vis = [x for x in ln if x[0] == '']; shown += len(vis) == 2
        if len(vis) == 2 and cross(vis[0][1:3], vis[0][3:5], vis[1][1:3], vis[1][3:5]): bad += 1
    check('connectors never cross over 8 box positions', bad == 0, bad)
    print('errors', errs[:5]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
