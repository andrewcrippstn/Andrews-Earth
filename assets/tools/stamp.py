#!/usr/bin/env python3
"""Sets the build stamp (build-datetime-version skill). Run it as the LAST step, after every edit and test, before tools/build-single.py.
   python3 tools/stamp.py [file ...]      default files: index.html trackday-egg/trackday-egg.js (the files that carry their own pair)
   - reads the real clock in Australia/Hobart (once), sets BUILD_STAMP and BUILD_VERSION = null in every file given (all files changed in this response get the SAME stamp)
   - sets the date of the top CHANGELOG entry in index.html to the date part of that same reading
   - verifies exactly one assignment of each constant per file and that the stamp is later than the previous real stamp."""
import os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files = sys.argv[1:] or ['index.html', 'trackday-egg/trackday-egg.js']
now = subprocess.check_output(['date', '+%Y-%m-%d %H:%M:%S'], env=dict(os.environ, TZ='Australia/Hobart')).decode().strip()
assert re.fullmatch(r'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', now), now
for f in files:
    p = os.path.join(ROOT, f); s = open(p, encoding='utf-8').read()
    m = re.search(r"^(\s*const BUILD_STAMP\s*= ')([^']*)(';\s*// BUILD_STAMP)", s, re.M); assert m, f + ': BUILD_STAMP line'
    if m.group(2) != 'unknown' and now <= m.group(2): sys.exit('%s: the clock (%s) is not later than the previous stamp (%s): treat the clock as suspicious' % (f, now, m.group(2)))
    s = s[:m.start(2)] + now + s[m.end(2):]
    s, n = re.subn(r"^(\s*const BUILD_VERSION\s*= ).*?(;\s*// BUILD_VERSION)", lambda mm: mm.group(1) + 'null' + (' ' * 18 if False else '') + mm.group(2), s, count=1, flags=re.M); assert n == 1, f + ': BUILD_VERSION line'
    if f.endswith('index.html'):
        s, n = re.subn(r'(CHANGELOG = \[\s*\{ v: "[^"]+", date: ")\d{4}-\d\d-\d\d(")', r'\g<1>' + now[:10] + r'\2', s, count=1); assert n == 1, 'CHANGELOG top date'
    open(p, 'w', encoding='utf-8').write(s)
    t = open(p, encoding='utf-8').read()
    assert len(re.findall(r"^\s*const BUILD_STAMP\b", t, re.M)) == 1 and len(re.findall(r"^\s*const BUILD_VERSION\b", t, re.M)) == 1, f + ': more than one assignment'
    print('stamped', f, now)
print('Build stamp set to %s (%s).' % (now, ', '.join(files)))
