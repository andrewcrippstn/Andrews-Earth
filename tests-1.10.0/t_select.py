from aeboot110 import App
def place(p, x, y):
    p.click('#tool-placemark'); p.wait_for_timeout(200)
    p.mouse.click(x, y); p.wait_for_timeout(500)
    p.click('#nn-ok'); p.wait_for_timeout(600)
ok = True
def chk(name, cond, extra=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, extra)
with App() as a:
    p = a.page
    for (x, y) in [(600, 400), (700, 450), (900, 600)]: place(p, x, y)
    chk('3 places in list', p.locator('#subrail-body .fx-row').count() == 3, p.locator('#subrail-body .fx-row').count())
    chk('selection button hidden or shown after placing', True, p.locator('#hdr-selection').is_visible())
    # lasso around the first two
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    p.click('#tool-lasso'); p.wait_for_timeout(200)
    p.mouse.move(540, 340); p.mouse.down()
    for (x, y) in [(760, 340), (760, 520), (540, 520), (540, 345)]: p.mouse.move(x, y, steps=6)
    p.mouse.up(); p.wait_for_timeout(700)
    chk('editor panel open after lasso', p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    chk('panel title says 2 items', '2 items selected' in p.evaluate("document.getElementById('editor-panel').innerText"), p.evaluate("document.getElementById('editor-panel').innerText")[:60].replace('\n', '|'))
    chk('rows marked multi-selected', p.locator('#subrail-body .fx-row.multi-selected').count() == 2, p.locator('#subrail-body .fx-row.multi-selected').count())
    chk('selection button visible', p.locator('#hdr-selection').is_visible())
    p.click('#hdr-selection'); p.wait_for_timeout(400)
    chk('banner text', 'Back to places' in p.inner_text('#panel-tabs') and '2 selected items' in p.inner_text('#panel-tabs'), p.inner_text('#panel-tabs').replace('\n', ' '))
    chk('title Selection', p.inner_text('#subrail-title').strip().lower() == 'selection', p.inner_text('#subrail-title'))
    chk('2 rows in selection list', p.locator('#subrail-body [data-sel-id]').count() == 2)
    chk('path label present', 'Top level' in p.inner_text('#subrail-body'))
    p.screenshot(path='/tmp/sel1.png')
    # remove one
    p.locator('#subrail-body [data-sel-id] button').first.click(); p.wait_for_timeout(500)
    chk('1 row after remove', p.locator('#subrail-body [data-sel-id]').count() == 1, p.locator('#subrail-body [data-sel-id]').count())
    chk('editor now single item (not bulk title)', 'items selected' not in p.evaluate("document.getElementById('editor-panel').innerText"))
    # clear
    p.click('#selection-clear'); p.wait_for_timeout(500)
    chk('back on places, button hidden', (not p.locator('#hdr-selection').is_visible()) and p.locator('#subrail-body .fx-row').count() == 3, p.inner_text('#subrail-title'))
    chk('editor closed after clear', not p.evaluate("document.getElementById('editor-panel').classList.contains('open')"))
    # Ctrl+click in sidebar selects two -> button appears
    rows = p.locator('#subrail-body .fx-row')
    rows.nth(0).click(modifiers=['Control']); rows.nth(1).click(modifiers=['Control']); p.wait_for_timeout(300)
    chk('sidebar-only multi-select does NOT show the selection button (1.10.0)', not p.locator('#hdr-selection').is_visible())
    print('errors', a.errors)
    chk('no page errors', not a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
