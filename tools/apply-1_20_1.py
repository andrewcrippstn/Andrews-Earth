#!/usr/bin/env python3
"""1.20.1 (history script, run only on a clean 1.20.0 copy): faster .osm.pbf reader in earth3d/earth3d.js. Every anchor must match exactly once."""
import sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = os.path.join(ROOT, 'earth3d/earth3d.js'); s = open(p, encoding='utf-8').read()
def rep(label, old, new):
    global s
    if s.count(old) != 1: sys.exit('ANCHOR FAIL %s: %d' % (label, s.count(old)))
    s = s.replace(old, new)
def rng(label, a, b, new):
    global s
    i = s.find(a)
    if i < 0 or s.count(a) != 1: sys.exit('RANGE START FAIL ' + label)
    j = s.find(b, i)
    if j < 0: sys.exit('RANGE END FAIL ' + label)
    s = s[:i] + new + s[j + len(b):]

HELPERS = r'''    /* ---- speed helpers (1.20.1) ---- */
    function rvSafe(st) { let r = 0, m = 1, x; do { if (st.p >= st.b.length) return null; x = st.b[st.p++]; r += (x & 127) * m; m *= 128; } while (x & 128); return r; }
    // Field number of the first entity in a PrimitiveBlock's first group (1 node, 2 dense nodes, 3 way, 4 relation, 5 changeset), read from the START of the inflated bytes only.
    // null = more bytes are needed, 0 = not understood.
    function firstGroup(buf) {
        const st = { b: buf, p: 0 };
        for (;;) {
            const tag = rvSafe(st); if (tag === null) return null; const f = Math.floor(tag / 8), wt = tag & 7;
            if (wt === 2) {
                const l = rvSafe(st); if (l === null) return null;
                if (f === 2) { const tg = rvSafe(st); return tg === null ? null : Math.floor(tg / 8); }
                st.p += l; if (st.p > buf.length) return null;
            } else if (wt === 0) { if (rvSafe(st) === null) return null; }
            else if (wt === 1) st.p += 8; else if (wt === 5) st.p += 4; else return 0;
        }
    }
    async function peekKind(file, bl) {            // what kind of block this is, without inflating all of it: inflate the first few KB, then stop the stream
        const b = new Uint8Array(await file.slice(bl.start, bl.start + bl.size).arrayBuffer()); let raw = null, zl = null;
        walk(b, 0, b.length, (f, wt, v, s, e) => { if (f === 1 && wt === 2) raw = b.subarray(s, e); else if (f === 3 && wt === 2) zl = b.subarray(s, e); });
        if (raw) { const r = firstGroup(raw); return r === null ? 0 : r; }
        if (!zl || typeof DecompressionStream === 'undefined') return 0;
        const rd = new Blob([zl]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(); let buf = new Uint8Array(0), res = null;
        try {
            for (;;) {
                const { value, done } = await rd.read();
                if (value) { const nb = new Uint8Array(buf.length + value.length); nb.set(buf); nb.set(value, buf.length); buf = nb; res = firstGroup(buf); if (res !== null) break; }
                if (done) break;
            }
        } finally { try { await rd.cancel(); } catch (e) {} }
        return res === null ? 0 : res;
    }
    async function* pipe(items, fn, depth) {       // fn(item) runs up to `depth` items ahead (the browser inflates in other threads meanwhile); results come back in order
        const q = []; let i = 0;
        const fill = () => { while (q.length < depth && i < items.length) { const it = items[i++], pr = fn(it); pr.catch(() => {}); q.push([it, pr]); } };
        fill();
        while (q.length) { const [it, pr] = q.shift(); fill(); yield [it, await pr]; }
    }
    function lowerBound(a, x, n) { let lo = 0, hi = n === undefined ? a.length : n; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
'''
rep('helpers', "    return async function parse(file, progress) {", HELPERS + "    return async function parse(file, progress) {")

NEWPASSES = r'''        const bWays = [], bRels = [], memberIds = new Set(), needArr = [], wayRefs = new Map(), infos = [], list = []; let sorted = false;
        for await (const bl of blobs(file)) {                                   // block list (headers only). The file header says whether the file is sorted nodes, then ways, then relations
            if (bl.type === 'OSMData') list.push(bl);
            else { if (bl.type === 'OSMHeader') { try { const hb = await bytes(file, bl.start, bl.size); walk(hb, 0, hb.length, (f, wt, v, s, e) => { if (f === 5 && wt === 2 && U8.decode(hb.subarray(s, e)) === 'Sort.Type_then_ID') sorted = true; }); } catch (e) {} } done += bl.size; }
        }
        let scanFrom = 0;                                                         // sorted file: the blocks before the node / way boundary hold only nodes, so pass 1 does not inflate them
        if (sorted && list.length > 2) {
            const memo = new Map(), kind = async i => { if (!memo.has(i)) memo.set(i, await peekKind(file, list[i])); return memo.get(i); }, nodeFirst = t => t === 1 || t === 2;
            let lo = 0, hi = list.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (nodeFirst(await kind(mid))) lo = mid + 1; else hi = mid; }
            let ok = lo > 1; for (const i of [0, lo >> 1]) if (ok && !nodeFirst(await kind(i))) ok = false;      // spot checks that the order really is sorted
            if (ok) scanFrom = lo - 1;                                           // the block just before the boundary is scanned too (a block may hold nodes and ways)
        }
        for (let i = 0; i < scanFrom; i++) { infos.push({ start: list[i].start, size: list[i].size, nodes: true, ways: false }); done += list[i].size; }
        T.skipped = scanFrom; T.blocks = list.length;
        for await (const [bl, data] of pipe(list.slice(scanFrom), b => bytes(file, b.start, b.size), 3)) {   // pass 1: building ways and multipolygon relations; remember what each blob holds
            const blk = block(data), info = { start: bl.start, size: bl.size, nodes: false, ways: false };
            for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => {
                if (f === 1 || f === 2) info.nodes = true;
                else if (f === 3 && wt === 2) { info.ways = true; const w = wayHead(data, s, e); if (hasKey(data, w.ks, w.ke, blk.bsid)) { const tags = tagsOf(data, blk.strs, w.ks, w.ke, w.vs, w.ve); if (isB(tags)) { const refs = refsOf(data, w.ra, w.rz); bWays.push({ id: w.id, tags, refs }); for (const r of refs) needArr.push(r); } } }
                else if (f === 4 && wt === 2) { const r = relOf(data, s, e, blk.strs); if (r.tags.type === 'multipolygon' && r.tags.building && r.tags.building !== 'no') { bRels.push(r); r.members.forEach(m => memberIds.add(m.id)); } }
            });
            infos.push(info); done += bl.size; await tick('Reading buildings…');
        }
        T.p1 = performance.now() - t0; t0 = performance.now();
        if (memberIds.size) {                                                    // pass 2: the ways that make up multipolygon buildings
            for (const info of infos) if (!info.ways) done += info.size;
            for await (const [info, data] of pipe(infos.filter(i => i.ways), i => bytes(file, i.start, i.size), 3)) {
                const blk = block(data);
                for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => { if (f === 3 && wt === 2) { const w = wayHead(data, s, e); if (memberIds.has(w.id)) { const refs = refsOf(data, w.ra, w.rz); wayRefs.set(w.id, refs); for (const r of refs) needArr.push(r); } } });
                done += info.size; await tick('Reading buildings…');
            }
        } else done += file.size;
        T.p2 = performance.now() - t0; t0 = performance.now();
        const NI0 = Float64Array.from(needArr); needArr.length = 0; NI0.sort(); let nu = 0;      // the node ids we need, sorted and unique: lookups are a binary search or a merge, no hash table
        for (let i = 0; i < NI0.length; i++) if (i === 0 || NI0[i] !== NI0[i - 1]) NI0[nu++] = NI0[i];
        const NI = NI0.subarray(0, nu), lat = new Float64Array(nu).fill(NaN), lon = new Float64Array(nu).fill(NaN), idxOf = r => { const i = lowerBound(NI, r, nu); return i < nu && NI[i] === r ? i : -1; };
        let idsB = new Float64Array(8192), mp = new Int32Array(8192), mi = new Int32Array(8192);
        for (const info of infos) if (!info.nodes) done += info.size;
        for await (const [info, data] of pipe(infos.filter(i => i.nodes), i => bytes(file, i.start, i.size), 3)) {    // pass 3: coordinates of just the nodes we need
            const blk = block(data), sc = 1e-9 * blk.gran;
            for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => {
                if (f !== 2 || wt !== 2) return; let is = 0, ie = 0, as = 0, os = 0;
                walk(data, s, e, (f2, w2, v2, s2, e2) => { if (w2 !== 2) return; if (f2 === 1) { is = s2; ie = e2; } else if (f2 === 8) as = s2; else if (f2 === 9) os = s2; });
                if (!ie || !as || !os) return;
                const st = { b: data, p: is }; let n = 0, acc = 0, asc = true, prev = -Infinity;
                while (st.p < ie) {                                              // the ids first: most blocks hold few or none of the nodes we need, so lat / lon are decoded only up to the last one needed
                    if (n === idsB.length) { const g = new Float64Array(n * 2); g.set(idsB); idsB = g; mp = new Int32Array(n * 2); mi = new Int32Array(n * 2); }
                    acc += zz(rv(st)); if (!(acc > prev)) asc = false; prev = acc; idsB[n++] = acc;
                }
                if (!n) return; let m = 0;
                if (asc) {                                                       // ids ascend (sorted file): merge with the sorted need list
                    let j = lowerBound(NI, idsB[0], nu); if (j >= nu || NI[j] > idsB[n - 1]) return;
                    for (let i = 0; i < n && j < nu; i++) { const id = idsB[i]; while (j < nu && NI[j] < id) j++; if (j < nu && NI[j] === id) { mp[m] = i; mi[m++] = j; j++; } }
                } else for (let i = 0; i < n; i++) { const j = idxOf(idsB[i]); if (j >= 0) { mp[m] = i; mi[m++] = j; } }
                if (!m) return;
                let last = 0; for (let k = 0; k < m; k++) if (mp[k] > last) last = mp[k];
                const sl = { b: data, p: as }, so = { b: data, p: os }; let a = 0, c = 0, k = 0, ord = true; for (let k2 = 1; k2 < m; k2++) if (mp[k2] < mp[k2 - 1]) ord = false;
                if (ord) { for (let i = 0; i <= last; i++) { a += zz(rv(sl)); c += zz(rv(so)); if (i === mp[k]) { lat[mi[k]] = blk.latOff * 1e-9 + sc * a; lon[mi[k]] = blk.lonOff * 1e-9 + sc * c; k++; } } }
                else { const la = new Float64Array(last + 1), lo = new Float64Array(last + 1); for (let i = 0; i <= last; i++) { a += zz(rv(sl)); c += zz(rv(so)); la[i] = a; lo[i] = c; } for (let q = 0; q < m; q++) { lat[mi[q]] = blk.latOff * 1e-9 + sc * la[mp[q]]; lon[mi[q]] = blk.lonOff * 1e-9 + sc * lo[mp[q]]; } }
            });
            done += info.size; await tick('Reading buildings…');
        }
        T.p3 = performance.now() - t0; t0 = performance.now();
'''
rng('passes', "        const bWays = [], bRels = [], memberIds = new Set(), need = new Map(), wayRefs = new Map(), infos = [];", "        T.p3 = performance.now() - t0; t0 = performance.now();\n", NEWPASSES)
rep('ring lookup', "const i = need.get(r); if (i !== undefined && lat[i] === lat[i]) p.push(lat[i], lon[i]);", "const i = idxOf(r); if (i >= 0 && lat[i] === lat[i]) p.push(lat[i], lon[i]);")
if 'need.get' in s or 'need.size' in s or 'need.has' in s: sys.exit('leftover need.* use')
open(p, 'w', encoding='utf-8').write(s); print('patched', p)
