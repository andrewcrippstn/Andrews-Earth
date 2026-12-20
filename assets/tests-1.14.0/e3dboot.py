"""Shared helper: boots the app headless with local Leaflet/three, a fake tile server and optional synthetic HGT."""
import io, math, os, struct, re, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
W = os.environ.get('W', '/home/claude/w')
PAGE = os.environ.get('PAGE', '/home/claude/proj/andrews-earth-single.html')
def tile_png(z, x, y):
    im = Image.new('RGB', (256, 256), (90, 140, 70) if (x + y) % 2 else (150, 190, 110)); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 255, 255], outline=(255, 255, 255)); d.line([0, 0, 255, 255], fill=(200, 60, 60)); d.text((8, 8), f'{z}/{x}/{y}', fill=(0, 0, 0))
    b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()
def make_hgt(lat, lng, n=1201):
    out = bytearray()
    for r in range(n):
        la = lat + 1 - r / (n - 1)
        for c in range(n):
            lo = lng + c / (n - 1)
            h = 600 + 500 * math.sin(la * 40) * math.cos(lo * 35) + 300 * math.sin(la * 90 + lo * 70) + max(0, 700 - 2500 * abs(la - (lat + .5) - 0.2 * (lo - lng - .5)))
            out += struct.pack('>h', int(h))
    return bytes(out)
def boot(p, width=1400, height=850, hgt=True, logs=None, eggs=False, guide=False, init_js=None):   # guide=False adds ?noguide (the 1.19.0 Get started list would otherwise open on a fresh browser)
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': width, 'height': height}); pg = ctx.new_page()
    errs = [] if logs is None else logs
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    def route(r):
        u = r.request.url
        if 'leaflet' in u and u.endswith('.js'): return r.fulfill(path=f'{W}/lf/package/dist/leaflet.js', content_type='application/javascript')
        if 'leaflet' in u and u.endswith('.css'): return r.fulfill(path=f'{W}/lf/package/dist/leaflet.css', content_type='text/css')
        if u.endswith('three.min.js'): return r.fulfill(path=f'{W}/three/package/build/three.min.js', content_type='application/javascript')
        m = re.search(r'/(\d+)/(\d+)/(\d+)(\.\w+)?(\?|$)', u)
        if m and r.request.resource_type in ('fetch', 'image', 'xhr'):
            z, a, c = map(int, m.groups()[:3])
            # arcgis style is z/y/x ; the checker only needs to be consistent, so label as given
            return r.fulfill(body=tile_png(z, a, c), content_type='image/png', headers={'access-control-allow-origin': '*'})
        if u.startswith('http') and not u.startswith('http://localhost') and 'file:' not in u: return r.abort()
        r.continue_()
    pg.route('**/*', route)
    if init_js: ctx.add_init_script(init_js)
    pg.goto('file://' + PAGE + '?skipintro' + ('' if eggs else '&egg=0') + ('' if guide else '&noguide')); pg.wait_for_function('window.Earth3D!==undefined', timeout=20000)
    if hgt:
        os.makedirs('/tmp/hgt', exist_ok=True)
        for k, (la, lo) in {'S43E146': (-43, 146), 'S42E146': (-42, 146)}.items():
            fp = f'/tmp/hgt/{k}.hgt'
            if not os.path.exists(fp): open(fp, 'wb').write(make_hgt(la, lo))
        pg.set_input_files('#file-input', ['/tmp/hgt/S43E146.hgt', '/tmp/hgt/S42E146.hgt']); pg.wait_for_timeout(1500)
    return b, pg, errs
def settle(pg, timeout=90000, quiet=1500):
    """wait until all tile loads and mesh builds are done"""
    import time
    t0 = time.time(); stable = 0
    while (time.time() - t0) * 1000 < timeout:
        st = pg.evaluate("Earth3D.debug.state()")
        if st['activeLoads'] == 0 and st['queue'] == 0:
            stable += 1
            if stable >= 3: return st
        else: stable = 0
        pg.wait_for_timeout(500)
    return pg.evaluate("Earth3D.debug.state()")
