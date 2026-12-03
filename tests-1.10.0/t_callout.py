from aeboot110 import App
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
def place(p, x, y):
    p.click('#tool-placemark'); p.wait_for_timeout(150); p.mouse.click(x, y); p.wait_for_timeout(400); p.click('#nn-ok'); p.wait_for_timeout(500)
with App() as a:
    p = a.page
    import re
    for _ in range(14):                                   # labels hide when zoomed far out (1.10.0), so zoom in first
        t = p.inner_text('#mm-scale').strip(); m = re.match(r'([\d.]+)\s*(m|km|Mm)', t)
        if m and float(m.group(1)) * {'m': 1, 'km': 1000, 'Mm': 1e6}[m.group(2)] <= 20000: break
        p.click('#zoom-in'); p.wait_for_timeout(400)
    p.wait_for_timeout(600)
    for (x, y) in [(700, 400), (703, 402), (706, 404), (709, 406), (712, 408), (715, 410)]: place(p, x, y)
    p.keyboard.press('Escape'); p.wait_for_timeout(900)
    n = p.locator('.ae-leader').count()
    chk('default leaders drawn for colliding labels', n > 0, n)
    css = p.evaluate("(()=>{const e=document.querySelector('.ae-leader'); if(!e) return null; const c=getComputedStyle(e); return [c.borderTopWidth,c.borderTopStyle,c.borderTopColor]})()")
    chk('default look: white 2px solid', css and css[0] == '2px' and css[1] == 'solid' and css[2].startswith('rgb(255, 255, 255'), css)
    p.click('#header-opts-btn'); p.wait_for_timeout(300); p.click('#opts-map-labels-config'); p.wait_for_timeout(400)
    chk('dialog has colour, thickness, type', all(p.locator(s).count() == 1 for s in ['#ml-co-color', '#ml-co-width', '#ml-co-type']))
    chk('type options', p.evaluate("[...document.querySelectorAll('#ml-co-type option')].map(o=>o.value).join()") == 'solid,dashed,dotted,double')
    p.evaluate("(()=>{const c=document.getElementById('ml-co-color'); c.value='#ff0000'; c.dispatchEvent(new Event('input',{bubbles:true})); })()")
    p.fill('#ml-co-width', '4'); p.select_option('#ml-co-type', 'dashed')
    pv = p.evaluate("(()=>{const c=getComputedStyle(document.getElementById('ml-co-preview')); return [c.borderTopWidth,c.borderTopStyle,c.borderTopColor]})()")
    chk('live preview follows', pv[0] == '4px' and pv[1] == 'dashed' and pv[2].startswith('rgb(255, 0, 0'), pv)
    p.click('#ml-save'); p.wait_for_timeout(1200)
    css = p.evaluate("(()=>{const e=document.querySelector('.ae-leader'); if(!e) return null; const c=getComputedStyle(e); return [c.borderTopWidth,c.borderTopStyle,c.borderTopColor]})()")
    chk('leaders redrawn red 4px dashed', css and css[0] == '4px' and css[1] == 'dashed' and css[2].startswith('rgb(255, 0, 0'), css)
    fl = p.evaluate("(()=>{const f=JSON.parse(localStorage.getItem('telco-flags'));return [f.calloutColor,f.calloutWidth,f.calloutType]})()")
    chk('saved in flags', fl == ['#ff0000', 4, 'dashed'], fl)
    p.screenshot(path='/tmp/callout.png', clip={'x': 560, 'y': 330, 'width': 360, 'height': 160})
    print('errors', a.errors); chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
