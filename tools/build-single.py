#!/usr/bin/env python3
"""Builds the single-file app from the project folders.
   python3 tools/build-single.py [--out andrews-earth-single.html] [--stamp "YYYY-MM-DD HH:MM:SS"]
   1. assets/ae-images.js is put inside the <script data-ae-images> block (the line `<script src="assets/ae-images.js">` before it is dropped);
   2. every plug-in file is embedded as <script type="text/plain" data-embedded="NAME"> at the BUILD-EMBED comment (the loaders in index.html run the
      embedded copy when it exists and otherwise load the file next to index.html);
   3. with --stamp, the BUILD line in the header and the BUILD-FOOTER text are set to that date and time.
   Run it from the project folder. Never hand-edit the built file."""
import argparse, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLUGINS = ['dino-egg/dino-sprites.js', 'dino-egg/dino-egg.js', 'dino-egg/dino-ae-ui.js', 'car-egg/car-sprites.js', 'car-egg/car-egg.js', 'water-data/water-data.js',
           'sky-egg/sky-models.js', 'sky-egg/sky-egg.js', 'tas-raid-egg/tas-raid-egg.js', 'egg-focus/egg-focus.js', 'edge-fall/edge-fall.js', 'earth3d/earth3d.js', 'detail-inset/detail-inset.js', 'sea-creatures-egg/sea-creatures-egg.js']       # order matters (sprites before the egg that uses them)
ap = argparse.ArgumentParser(); ap.add_argument('--out', default=os.path.join(ROOT, 'andrews-earth-single.html')); ap.add_argument('--stamp'); a = ap.parse_args()
def rd(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()
s = rd('index.html')
def once(old, new, label):
    global s
    if s.count(old) != 1: sys.exit('BUILD ERROR (%s): found %d times' % (label, s.count(old)))
    s = s.replace(old, new)
img = rd('assets/ae-images.js') if os.path.exists(os.path.join(ROOT, 'assets/ae-images.js')) else ''
once('<script src="assets/ae-images.js"></script>\n<script data-ae-images>/*AE-IMAGES-LOADER*/\n', '<script data-ae-images>' + img + '\n', 'ae-images')
block = ''
for p in PLUGINS:
    code = rd(p)
    if '</script' in code.lower(): sys.exit('BUILD ERROR: %s contains "</script"' % p)
    block += '<script type="text/plain" data-embedded="%s">\n%s</script>\n' % (os.path.basename(p), code if code.endswith('\n') else code + '\n')
once('<!-- BUILD-EMBED: build-single.py puts the plug-in files here (single-file build only) -->\n', block, 'embed')
if a.stamp:
    s, n = re.subn(r'BUILD: \d{4}-\d\d-\d\d \d\d:\d\d:\d\d \(local\)', 'BUILD: %s (local)' % a.stamp, s, count=1); assert n == 1, 'BUILD line'
    s, n = re.subn(r'(id="sb-build"[^>]*>Build )\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', r'\g<1>' + a.stamp, s, count=1); assert n == 1, 'BUILD-FOOTER'
open(a.out, 'w', encoding='utf-8').write(s); print('written', a.out, len(s))
