# Minimal boot helper for the 1.10.0 real-app tests: serves the project over http, loads Leaflet from a local copy, aborts every other external request.
import os, subprocess, time, mimetypes, sys
from playwright.sync_api import sync_playwright
PROJ = os.environ.get('PROJ', '/home/claude/proj/Andrews-Earth-main')
PORT = int(os.environ.get('PORT', '8123'))
PAGE = os.environ.get('PAGE', 'index.html')
LF = '/tmp/lf/package/dist/'
def serve():
    return subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=PROJ, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
class App:
    def __init__(self, hide=(), extra=None):
        self.extra = extra; self.hide = hide; self.errors = []; self.logs = []
    def __enter__(self):
        self.srv = serve(); time.sleep(1)
        self.pw = sync_playwright().start()
        self.b = self.pw.chromium.launch()
        self.ctx = self.b.new_context(viewport={'width': 1400, 'height': 900})
        self.page = self.ctx.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: self.logs.append(m.text) if m.type in ('error',) else None)
        def route(r):
            u = r.request.url
            if u.startswith('http://127.0.0.1:%d' % PORT):
                path = u.split('?')[0].replace('http://127.0.0.1:%d/' % PORT, '')
                if any(path.startswith(h + '/') for h in self.hide): return r.fulfill(status=404, body='')
                return r.continue_()
            if self.extra and self.extra(r, u): return
            if 'leaflet.js' in u: return r.fulfill(body=open(LF + 'leaflet.js', 'rb').read(), content_type='application/javascript')
            if 'leaflet.css' in u: return r.fulfill(body=open(LF + 'leaflet.css', 'rb').read(), content_type='text/css')
            r.abort()
        self.requests = []
        self.ctx.on('request', lambda rq: self.requests.append(rq.url))
        self.ctx.route('**/*', route)
        self.page.goto('http://127.0.0.1:%d/%s?skipintro' % (PORT, PAGE))
        self.page.wait_for_timeout(3500)
        return self
    def __exit__(self, *a):
        try: self.b.close(); self.pw.stop()
        finally: self.srv.kill()
