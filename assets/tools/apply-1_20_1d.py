#!/usr/bin/env python3
"""1.20.1 part 4 (history, after parts a-c): sorted files: read the relation blocks first so pass 1 already knows the multipolygon member ways and pass 2 is not needed."""
import sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = os.path.join(ROOT, 'earth3d/earth3d.js'); s = open(p, encoding='utf-8').read()
def rep(label, old, new):
    global s
    if s.count(old) != 1: sys.exit('ANCHOR FAIL %s: %d' % (label, s.count(old)))
    s = s.replace(old, new)
rep('vars', "        let scanFrom = 0;   ", "        let scanFrom = 0, relStart = list.length, twoPhase = false;   ")
rep('detect', "            if (ok) scanFrom = lo - 1;                                           // the block just before the boundary is scanned too (a block may hold nodes and ways)",
    """            if (ok) {
                scanFrom = lo - 1;                                               // the block just before the boundary is scanned too (a block may hold nodes and ways)
                let l2 = scanFrom, h2 = list.length; while (l2 < h2) { const mid = (l2 + h2) >> 1; if ((await kind(mid)) === 4) h2 = mid; else l2 = mid + 1; }      // first block that starts with relations
                if (l2 > scanFrom && l2 < list.length && (await kind(l2)) === 4 && (await kind(list.length - 1)) === 4) { relStart = l2; twoPhase = true; }
            }""")
rep('phase R', "        T.skipped = scanFrom; T.blocks = list.length;\n", """        T.skipped = scanFrom; T.blocks = list.length; T.relFirst = twoPhase;
        if (twoPhase) {                                                           // sorted file: the relations are the last blocks, read them FIRST: pass 1 then knows which ways are multipolygon members and pass 2 is not needed
            for await (const [bl, data] of pipe(list.slice(Math.max(scanFrom, relStart - 1)), b => bytes(file, b.start, b.size), 3)) {
                const blk = block(data);
                for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => { if (f === 4 && wt === 2) { const r = relOf(data, s, e, blk.strs); if (r.tags.type === 'multipolygon' && r.tags.building && r.tags.building !== 'no') { bRels.push(r); r.members.forEach(m => memberIds.add(m.id)); } } });
                done += bl.size; await tick('Reading buildings…');
            }
        }
""")
rep('p1 list', "pipe(list.slice(scanFrom), b => bytes(file, b.start, b.size), 3)) {   // pass 1", "pipe(list.slice(scanFrom, relStart), b => bytes(file, b.start, b.size), 3)) {   // pass 1")
rep('way members', "                    if (fl & 6 && (blk.rsid >= 0 || blk.tsid >= 0) &&", "                    if (twoPhase && memberIds.size && memberIds.has(w.id)) { const refs = refsOf(data, w.ra, w.rz); wayRefs.set(w.id, refs); for (const r of refs) needArr.push(r); }\n                    if (fl & 6 && (blk.rsid >= 0 || blk.tsid >= 0) &&")
rep('rel skip', "else if (f === 4 && wt === 2) { const r = relOf(data, s, e, blk.strs); if (r.tags.type === 'multipolygon' && r.tags.building && r.tags.building !== 'no') { bRels.push(r); r.members.forEach(m => memberIds.add(m.id)); } }\n            });\n            infos.push(info);",
    "else if (f === 4 && wt === 2 && !twoPhase) { const r = relOf(data, s, e, blk.strs); if (r.tags.type === 'multipolygon' && r.tags.building && r.tags.building !== 'no') { bRels.push(r); r.members.forEach(m => memberIds.add(m.id)); } }\n            });\n            infos.push(info);")
rep('p2 cond', "        if (memberIds.size) {                                                    // pass 2", "        if (memberIds.size && !twoPhase) {                                       // pass 2 (only when the relations could not be read first)")
open(p, 'w', encoding='utf-8').write(s); print('patched', p)
