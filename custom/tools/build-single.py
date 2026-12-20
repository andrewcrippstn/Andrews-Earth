#!/usr/bin/env python3
"""Builds the single-file app from the project folders.
   python3 tools/build-single.py [--out andrews-earth-single.html] 
   1. assets/ae-images.js is put inside the <script data-ae-images> block (the line `<script src="assets/ae-images.js">` before it is dropped);
   2. every plug-in file is embedded as <script type="text/plain" data-embedded="NAME"> at the BUILD-EMBED comment. They are INERT text: the lazy loader
      (AE_EGGS in index.html) runs a copy only when an egg is launched, and otherwise loads the file next to index.html;
   3. the build stamp is NOT touched here: run tools/stamp.py first (it is the last edit); the single file embeds the stamped sources as they are.
   Run it from the project folder. Never hand-edit the built file."""
import argparse, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 1.26.0: the easter egg files come from the AE_EGGS.register({... files: [...] }) calls in index.html (a new egg needs no edit here). Order of first appearance is kept
# (sprites before the egg that uses them). Plug-ins that are not eggs are listed in CORE. NOT_EMBEDDED stay separate files next to the single file.
CORE = ['water-data/water-data.js', 'edge-fall/edge-fall.js', 'earth3d/earth3d.js', 'detail-inset/detail-inset.js']
NOT_EMBEDDED = ['trackday-egg/trackday-egg.js']
def plugins_from(index_text):
    out = []
    for m in re.finditer(r"AE_EGGS\.register\(\{.*?files:\s*\[([^\]]*)\]", index_text, re.S):
        for f in re.findall(r"'([^']+)'", m.group(1)):
            if f not in out and f not in NOT_EMBEDDED: out.append(f)
    return out + [c for c in CORE if c not in out]
ap = argparse.ArgumentParser(); ap.add_argument('--out', default=os.path.join(ROOT, 'andrews-earth-single.html')); a = ap.parse_args()
def rd(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()
s = rd('index.html')
def once(old, new, label):
    global s
    if s.count(old) != 1: sys.exit('BUILD ERROR (%s): found %d times' % (label, s.count(old)))
    s = s.replace(old, new)
img = rd('assets/ae-images.js') if os.path.exists(os.path.join(ROOT, 'assets/ae-images.js')) else ''
once('<script src="assets/ae-images.js"></script>\n<script data-ae-images>/*AE-IMAGES-LOADER*/\n', '<script data-ae-images>' + img + '\n', 'ae-images')
PLUGINS = plugins_from(s)
print('embedding', len(PLUGINS), 'plug-in files')
block = ''
for p in PLUGINS:
    code = rd(p)
    if '</script' in code.lower(): sys.exit('BUILD ERROR: %s contains "</script"' % p)
    block += '<script type="text/plain" data-embedded="%s">\n%s</script>\n' % (os.path.basename(p), code if code.endswith('\n') else code + '\n')
once('<!-- BUILD-EMBED: build-single.py puts the plug-in files here (single-file build only) -->\n', block, 'embed')
open(a.out, 'w', encoding='utf-8').write(s); print('written', a.out, len(s))
