#!/usr/bin/env python3
"""1.20.1 part 3 (history, after apply-1_20_1.py and apply-1_20_1b.py): the race tracks come out of the building reader's own passes (no second read of the file by Track Day)."""
import sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def edit(path, pairs):
    p = os.path.join(ROOT, path); s = open(p, encoding='utf-8').read()
    for label, old, new in pairs:
        if s.count(old) != 1: sys.exit('ANCHOR FAIL %s / %s: %d' % (path, label, s.count(old)))
        s = s.replace(old, new)
    open(p, 'w', encoding='utf-8').write(s); print('patched', path)
edit('earth3d/earth3d.js', [
 ('block sids', "return { strs, groups, gran, latOff, lonOff, bsid: strs.indexOf('building') };", "return { strs, groups, gran, latOff, lonOff, bsid: strs.indexOf('building'), hsid: strs.indexOf('highway'), lsid: strs.indexOf('leisure'), rsid: strs.indexOf('raceway'), tsid: strs.indexOf('track') };"),
 ('way flags', "    function refsOf(b, a, z) {", r"""    // One pass over a way's keys: bit 1 = has "building", bit 2 = has "highway", bit 4 = has "leisure" (a sid of -1 never matches)
    function wayFlags(b, ks, ke, bs, hs, ls) { let m = 0; packed(b, ks, ke, x => { if (x === bs) m |= 1; else if (x === hs) m |= 2; else if (x === ls) m |= 4; }); return m; }
    function allTags(b, strs, ks, ke, vs, ve) { const k = [], v = []; packed(b, ks, ke, x => k.push(x)); packed(b, vs, ve, x => v.push(x)); const t = {}; for (let i = 0; i < k.length; i++) t[strs[k[i]]] = strs[v[i]]; return t; }
    const isTrack = t => t.highway === 'raceway' || (t.leisure === 'track' && /(motor|kart|speedway|drag|rally)/.test(t.sport || ''));      // the same rule the Track Day egg used when it read the file itself
    function refsOf(b, a, z) {"""),
 ('parse sig', "    const parse = async function parse(file, progress) {", "    const parse = async function parse(file, progress, opts) {\n        const tk = !!(opts && opts.tracks), trackWays = [];                       // opts.tracks: also collect race track ways (for the Track Day egg) in the same passes"),
 ('way pass1', "else if (f === 3 && wt === 2) { info.ways = true; const w = wayHead(data, s, e); if (hasKey(data, w.ks, w.ke, blk.bsid)) { const tags = tagsOf(data, blk.strs, w.ks, w.ke, w.vs, w.ve); if (isB(tags)) { const refs = refsOf(data, w.ra, w.rz); bWays.push({ id: w.id, tags, refs }); for (const r of refs) needArr.push(r); } } }",
  """else if (f === 3 && wt === 2) {
                    info.ways = true; const w = wayHead(data, s, e), fl = wayFlags(data, w.ks, w.ke, blk.bsid, tk ? blk.hsid : -1, tk ? blk.lsid : -1);
                    if (fl & 1) { const tags = tagsOf(data, blk.strs, w.ks, w.ke, w.vs, w.ve); if (isB(tags)) { const refs = refsOf(data, w.ra, w.rz); bWays.push({ id: w.id, tags, refs }); for (const r of refs) needArr.push(r); } }
                    if (fl & 6 && ((fl & 2 && blk.rsid >= 0) || (fl & 4 && blk.tsid >= 0))) { const t = allTags(data, blk.strs, w.ks, w.ke, w.vs, w.ve); if (isTrack(t)) { const refs = refsOf(data, w.ra, w.rz); if (refs.length >= 2) { trackWays.push({ refs, tags: t }); for (const r of refs) needArr.push(r); } } }
                }"""),
 ('tracks result', "        T.p3 = performance.now() - t0; t0 = performance.now();\n        const ring = refs =>", """        T.p3 = performance.now() - t0; t0 = performance.now();
        let ways; if (tk) { ways = []; for (const w of trackWays) { const p = []; for (const q of w.refs) { const i = idxOf(q); if (i >= 0 && lat[i] === lat[i]) p.push([q, lon[i], lat[i]]); } if (p.length >= 2) ways.push({ p, t: w.tags }); } }   // [id, lon, lat] points, as the egg's analyse() wants them
        const ring = refs =>"""),
 ('return', "return { ringStart, owner, hole, coords, id, h, mh, col, timing: T };", "return { ringStart, owner, hole, coords, id, h, mh, col, timing: T, ways };"),
 ('worker src', "const r=await parse(e.data.file,m=>self.postMessage({p:m}));", "const r=await parse(e.data.file,m=>self.postMessage({p:m}),{tracks:!!e.data.tracks});"),
 ('parseOsm sig', "async function parseOsm(file, progress) {", "async function parseOsm(file, progress, opts) {"),
 ('parseOsm post', "w.postMessage({ file });", "w.postMessage({ file, tracks: !!(opts && opts.tracks) });"),
 ('parseOsm main', "return osmParserFactory()(file, progress);", "return osmParserFactory()(file, progress, opts);"),
 ('load call', "const d = await parseOsm(f, txt => { busyEl.textContent = txt; });", "const d = await parseOsm(f, txt => { busyEl.textContent = txt; }, { tracks: !!(window.TrackDayEgg && window.TrackDayEgg.onOsmWays) });      // the race egg's tracks come out of the same passes"),
 ('timing log', "', build ' + Math.round(d.timing.build) + ' ms)');", "', build ' + Math.round(d.timing.build) + ' ms; ' + (d.timing.skipped || 0) + ' of ' + (d.timing.blocks || 0) + ' blocks not inflated in pass 1, ' + (d.timing.workers || 1) + ' node reader' + ((d.timing.workers || 1) > 1 ? 's' : '') + ')');"),
 ('hook', "try { if (window.TrackDayEgg && window.TrackDayEgg.onOsmFile) window.TrackDayEgg.onOsmFile(f); } catch (e) {}      // EGG-HOOK: the race egg reads its race tracks from the same file",
  "try { const TD = window.TrackDayEgg; if (TD) { if (d.ways && TD.onOsmWays) TD.onOsmWays(f.name, d.ways); else if (TD.onOsmFile) TD.onOsmFile(f); } } catch (e) {}      // EGG-HOOK: the race egg gets its race tracks from the same passes (an older egg file reads the file itself)"),
])
edit('trackday-egg/trackday-egg.js', [
 ('onOsmWays', "async function onOsmFile(f) {", """async function finishTracks(r, name) {
    r.forEach(t => { delete t.raw; }); stopRace(); srcName = name; setTracks(r); await saveTracks().catch(() => {});
    note = ''; showToast(r.length ? r.length + ' race track' + (r.length > 1 ? 's' : '') + ' found in ' + name : 'No race tracks found in ' + name, 'fa-flag-checkered', { duration: 4000 });
}
// 1.20.1: the building reader (earth3d) collects the race track ways and their coordinates while it reads the file, and hands them over here ready for analyse(): the file is read once.
async function onOsmWays(name, W) {
    if (parsing) return; parsing = true; note = 'Looking for race tracks in ' + name + '\\u2026'; status();
    try { await finishTracks(W.length ? analyse(W) : [], name); } catch (e) { console.error(e); note = 'Could not read race tracks: ' + (e && e.message || e); }
    parsing = false; status();
}
async function onOsmFile(f) {"""),
 ('onOsmFile tail', "        r.forEach(t => { delete t.raw; }); stopRace(); srcName = f.name; setTracks(r); await saveTracks().catch(() => {});\n        note = ''; showToast(r.length ? r.length + ' race track' + (r.length > 1 ? 's' : '') + ' found in ' + f.name : 'No race tracks found in ' + f.name, 'fa-flag-checkered', { duration: 4000 });\n", "        await finishTracks(r, f.name);\n"),
 ('api', "version: 1, toggle, open, close, isOpen, onOsmFile, stop: stopRace,", "version: 1, toggle, open, close, isOpen, onOsmFile, onOsmWays, stop: stopRace,"),
])
