#!/usr/bin/env python3
"""1.20.1 part 2 (history script, run after apply-1_20_1.py on a clean 1.20.0 copy): pass 3 as a function (scanNodes) that child workers can run on a share of the blocks, and a faster node lookup in the build step."""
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

SCAN = r'''    /* Pass 3 as a function of a list of blocks and the sorted need list, so child workers can run exactly this code on a share of the blocks. Returns the nodes found as sparse arrays
       (ix = index in the need list, la, lo). onDone(size) is called after each block. */
    async function scanNodes(file, blocks, NI, onDone) {
        const nu = NI.length; let idsB = new Float64Array(8192), mp = new Int32Array(8192), mi = new Int32Array(8192), cap = 1 << 16, cnt = 0, rix = new Int32Array(cap), rla = new Float64Array(cap), rlo = new Float64Array(cap);
        const put = (j, a, o) => { if (cnt === cap) { cap *= 2; const x = new Int32Array(cap), y = new Float64Array(cap), z = new Float64Array(cap); x.set(rix); y.set(rla); z.set(rlo); rix = x; rla = y; rlo = z; } rix[cnt] = j; rla[cnt] = a; rlo[cnt] = o; cnt++; };
        for await (const [info, data] of pipe(blocks, i => bytes(file, i.start, i.size), 3)) {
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
                } else for (let i = 0; i < n; i++) { const j = lowerBound(NI, idsB[i], nu); if (j < nu && NI[j] === idsB[i]) { mp[m] = i; mi[m++] = j; } }
                if (!m) return;
                let last = 0; for (let k = 0; k < m; k++) if (mp[k] > last) last = mp[k];
                const sl = { b: data, p: as }, so = { b: data, p: os }; let a = 0, c = 0, k = 0, ord = true; for (let k2 = 1; k2 < m; k2++) if (mp[k2] < mp[k2 - 1]) ord = false;
                if (ord) { for (let i = 0; i <= last; i++) { a += zz(rv(sl)); c += zz(rv(so)); if (i === mp[k]) { put(mi[k], blk.latOff * 1e-9 + sc * a, blk.lonOff * 1e-9 + sc * c); k++; } } }
                else { const la = new Float64Array(last + 1), lo = new Float64Array(last + 1); for (let i = 0; i <= last; i++) { a += zz(rv(sl)); c += zz(rv(so)); la[i] = a; lo[i] = c; } for (let q = 0; q < m; q++) put(mi[q], blk.latOff * 1e-9 + sc * la[mp[q]], blk.lonOff * 1e-9 + sc * lo[mp[q]]); }
            });
            await onDone(info.size);
        }
        return { ix: rix.slice(0, cnt), la: rla.slice(0, cnt), lo: rlo.slice(0, cnt) };
    }
    // Pass 3 on several child workers, each with a share of the node blocks (nested workers; any failure throws and the caller reads the blocks itself). onBytes(size) reports progress.
    async function scanNodesParallel(file, list, NI, K, onBytes) {
        const src = 'const f=(' + osmParserFactory.toString() + ')();self.onmessage=async e=>{try{const r=await f.nodes(e.data.file,e.data.blocks,e.data.NI,sz=>self.postMessage({d:sz}));' +
            'self.postMessage({ok:r},[r.ix.buffer,r.la.buffer,r.lo.buffer]);}catch(err){self.postMessage({err:String(err&&err.message||err)});}}';
        const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' })), ws = [];
        try {
            const total = list.reduce((a, i) => a + i.size, 0), chunks = []; let cur = [], acc = 0;
            for (const i of list) { cur.push(i); acc += i.size; if (acc >= total / K * (chunks.length + 1) && chunks.length < K - 1) { chunks.push(cur); cur = []; } }
            if (cur.length) chunks.push(cur);
            return await Promise.all(chunks.map(ch => new Promise((ok, bad) => {
                const w = new Worker(url); ws.push(w);
                w.onmessage = e => { const m = e.data; if (m.d) onBytes(m.d); else if (m.ok) ok(m.ok); else if (m.err) bad(new Error(m.err)); };
                w.onerror = ev => bad(new Error((ev && ev.message) || 'child worker failed')); w.postMessage({ file, blocks: ch, NI });
            })));
        } finally { ws.forEach(w => w.terminate()); URL.revokeObjectURL(url); }
    }
'''
rep('scan fn', "    return async function parse(file, progress) {", SCAN + "    const parse = async function parse(file, progress) {")

PASS3 = r'''        const NI = NI0.subarray(0, nu), lat = new Float64Array(nu).fill(NaN), lon = new Float64Array(nu).fill(NaN);
        let hint = -2; const idxOf = r => { const h = hint + 1; if (h >= 0 && h < nu && NI[h] === r) { hint = h; return h; } const i = lowerBound(NI, r, nu); if (i < nu && NI[i] === r) { hint = i; return i; } return -1; };      // rings mostly list consecutive ids
        for (const info of infos) if (!info.nodes) done += info.size;
        const nodeInfos = infos.filter(i => i.nodes), done0 = done; let found = null;
        const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2, K = Math.min(4, cores - 1);
        if (K >= 2 && nodeInfos.length >= 8 && typeof Worker !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL && (typeof OSM_NO_PARALLEL === 'undefined')) {
            const iv = setInterval(() => progress('Reading buildings… ' + Math.min(99, Math.round(done / total * 100)) + '%'), 200);      // pass 3 on child workers: the nodes are the bulk of the file and the blocks are independent
            try { found = await scanNodesParallel(file, nodeInfos, NI0.slice(0, nu), K, sz => { done += sz; }); T.workers = K; } catch (e) { found = null; done = done0; } finally { clearInterval(iv); }
        }
        if (!found) found = [await scanNodes(file, nodeInfos, NI, async sz => { done += sz; await tick('Reading buildings…'); })];
        for (const r of found) for (let k = 0; k < r.ix.length; k++) { lat[r.ix[k]] = r.la[k]; lon[r.ix[k]] = r.lo[k]; }
        T.p3 = performance.now() - t0; t0 = performance.now();
'''
rng('pass3', "        const NI = NI0.subarray(0, nu), lat = new Float64Array(nu)", "        T.p3 = performance.now() - t0; t0 = performance.now();\n", PASS3)
rep('tail', "        return { ringStart, owner, hole, coords, id, h, mh, col, timing: T };\n    };\n}\nfunction osmWorkerSource() {", "        return { ringStart, owner, hole, coords, id, h, mh, col, timing: T };\n    };\n    parse.nodes = scanNodes; return parse;\n}\nfunction osmWorkerSource() {")
if 'idsB' in s[s.index('const parse = async function parse'):s.index('function osmWorkerSource')]: sys.exit('old pass 3 leftover')
open(p, 'w', encoding='utf-8').write(s); print('patched', p)
