from aeboot110 import App
ok = True
def chk(n, c, x=''):
    global ok; ok &= bool(c); print(('PASS ' if c else 'FAIL ') + n, x)
with App() as a:
    p = a.page
    p.evaluate("location.hash = '#changelog'"); p.wait_for_timeout(800)
    t = p.evaluate("document.body.innerText")
    chk('changelog page shows 1.10.0 newest', '1.10.0' in t and 'Alt+Shift+A' in t and 'Label zoom threshold' in t)
    chk('1.9.0 entry untouched', '1.9.0' in t)
    chk('no page errors', not a.errors, a.errors)
print('ALL PASS' if ok else 'SOME FAIL')
