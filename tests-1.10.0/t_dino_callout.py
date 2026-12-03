from aeboot110 import App
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
with App() as a:
    p = a.page
    print(p.evaluate("Object.keys(DinoEgg).join(',')"))
    p.evaluate("DinoEgg.set({zoomTrigger:3})"); p.wait_for_timeout(300)
    p.evaluate("DinoEgg.spawn('hunt')") ; p.wait_for_timeout(1500)
    n0 = p.evaluate("DinoEgg.scenes().length")
    chk('dino scene running', n0 >= 1, n0)
    p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(600)
    st = p.evaluate("DinoEgg.scenes().map(s=>({dying:!!s.dying, dead:s.actors.every(x=>x.dead||x.gone)}))")
    chk('all animals dead (carcass) and scene dying', st and all(x['dying'] and x['dead'] for x in st), st)
    p.wait_for_timeout(5500)
    chk('scene gone after fade', p.evaluate("DinoEgg.scenes().length") == 0, p.evaluate("DinoEgg.scenes().length"))
    # second press hard-clears while still dying
    p.evaluate("DinoEgg.spawn('herd')"); p.wait_for_timeout(1200)
    p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(300); p.keyboard.press('Alt+Shift+A'); p.wait_for_timeout(500)
    chk('second press clears at once', p.evaluate("DinoEgg.scenes().filter(s=>s.type==='herd').length") == 0, p.evaluate("DinoEgg.scenes().map(s=>[s.type,s.dying,s.ended])"))
    # ---- item 4: callout dialog
    p.click('#hdr-view-options') if p.locator('#hdr-view-options').count() else None
    print('opts btn', p.locator('#hdr-opts-btn, #hdr-view-options, [aria-label="View options"]').count())
    print('errors', a.errors); chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
