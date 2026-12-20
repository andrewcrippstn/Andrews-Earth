"""1.20.1: the faster .osm.pbf reader in a real browser. Old build (1.20.0, own folder) against new build (1.20.1): same buildings, same race tracks, timings from the console line.
   OLD=/home/claude/run/andrews-earth-single-v1_20_0.html NEW=/home/claude/run2/andrews-earth-single-v1_20_1.html W=<w dir> FILE=/tmp/trk.osm.pbf python3 t_osm_speed.py"""
import sys, os, time, json
sys.path.insert(0, '/home/claude/proj/tests-1.14.0')
import e3dboot
from e3dboot import *
FILE = os.environ.get('FILE', '/tmp/trk.osm.pbf'); ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
def run(p, page, label, cores=None):
    e3dboot.PAGE = page
    b, pg, errs = e3dboot.boot(p, hgt=False, eggs=True)
    pg.wait_for_function('window.TrackDayEgg!==undefined && window.Earth3D', timeout=20000)
    lines = []; pg.on('console', lambda m: lines.append(m.text) if '[earth3d]' in m.text else None)
    if cores: pg.evaluate(f'window.__osmCores={cores}')
    t0 = time.time(); pg.set_input_files('input[type=file][accept=".pbf"]', FILE)
    while time.time() - t0 < 240 and not pg.evaluate("Earth3D.osmInfo().count"): pg.wait_for_timeout(300)
    wall_b = time.time() - t0
    t1 = time.time()
    while time.time() - t1 < 240 and not pg.evaluate("TrackDayEgg.debug.tracks().length"): pg.wait_for_timeout(300)
    wall_t = time.time() - t0
    info = pg.evaluate("Earth3D.osmInfo()"); tr = pg.evaluate("TrackDayEgg.debug.tracks().map(t=>[t.name,t.type,Math.round(t.len),t.closed])")
    print(f'[{label}] buildings {info["count"]} in {wall_b:.1f} s; tracks {len(tr)} after {wall_t:.1f} s; console: {lines[-1] if lines else None}')
    pe = [e for e in errs if 'PAGEERROR' in e]; b.close()
    return info, sorted(map(tuple, tr)), pe, lines
with sync_playwright() as p:
    oi, ot, oe, ol = run(p, os.environ.get('OLD', '/home/claude/run/andrews-earth-single-v1_20_0.html'), 'old 1.20.0')
    ni, nt, ne, nl = run(p, os.environ.get('NEW', '/home/claude/run2/andrews-earth-single-v1_20_1.html'), 'new 1.20.1')
    wi, wt, we, wl = run(p, os.environ.get('NEW', '/home/claude/run2/andrews-earth-single-v1_20_1.html'), 'new, 4 cores forced', cores=4)
check('same buildings, count and extent (old, new)', oi['count'] == ni['count'] and oi['bbox'] == ni['bbox'], (oi['count'], ni['count']))
check('same buildings with child workers', wi['count'] == ni['count'] and wi['bbox'] == ni['bbox'], (wi['count'], ni['count']))
check('same race tracks (old, new)', ot == nt and len(nt) > 0, (len(ot), len(nt)))
check('same race tracks with child workers', wt == nt, (len(wt), len(nt)))
check('forced run used child workers', any('3 node readers' in l for l in wl), wl[-1:] )
check('new run skipped node blocks in pass 1', any('not inflated in pass 1' in l and ' 0 of ' not in l for l in nl), nl[-1:])
check('no page errors', not (oe + ne + we), oe + ne + we)
print('ALL PASS' if ok else 'SOME FAILED')
