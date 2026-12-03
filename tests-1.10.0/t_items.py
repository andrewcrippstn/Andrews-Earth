from aeboot110 import App
import json
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
def place(p, x, y):
    p.click('#tool-placemark'); p.wait_for_timeout(200); p.mouse.click(x, y); p.wait_for_timeout(500); p.click('#nn-ok'); p.wait_for_timeout(600)
with App() as a:
    p = a.page
    place(p, 600, 400); place(p, 800, 500)
    # ---- item 2: undo of Hide keeps the edit panel open
    row = p.locator('#subrail-body .fx-row').first
    row.click(button='right'); p.wait_for_timeout(300)
    p.locator('#context-menu >> text=/Edit/').first.click(); p.wait_for_timeout(900)
    chk('editor open on row click', p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    title0 = p.evaluate("document.getElementById('editor-panel-title') ? document.getElementById('editor-panel-title').innerText : document.getElementById('editor-panel').innerText.slice(0,30)")
    row.click(button='right'); p.wait_for_timeout(300)
    p.locator('#context-menu >> text=/^\\s*Hide\\s*$/').first.click(); p.wait_for_timeout(700)
    p.keyboard.press('Escape'); p.mouse.click(1200, 300) if False else None
    p.evaluate("document.body.focus()")
    p.keyboard.press('Control+z'); p.wait_for_timeout(1200)
    chk('editor still open after undo of hide', p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    chk('same item shown', 'New placemark' in p.evaluate("document.getElementById('editor-panel').innerText"))
    chk('row visible again (not hidden-item)', p.locator('#subrail-body .fx-row.hidden-item').count() == 0)
    # ---- item 1: settings rows + hotkey + stop
    p.keyboard.press('Escape')
    p.evaluate("document.getElementById('btn-settings') ? 0 : 0")
    sb = p.locator('[aria-label="Settings"], #btn-settings, #open-settings, #hdr-settings').first
    print('settings opener count', p.locator('[aria-label="Settings"], #btn-settings, #open-settings, #hdr-settings').count())
    print('errors', a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
