/* ============================================================================
   earth3d.js : OPTIONAL plug-in for Andrew's Earth (3D view). See README-AI.md.
   Loaded by the EGG-HOOK style loader in index.html ("loadEarth3D"). If this file is missing the app runs normally.
   Needs window.AE_EGG_HOST members: map, mapAreaEl, showToast, getTerrainStore(), getBaseTiles(), openSection(key).
   three.js (r128) is loaded from a CDN the first time 3D is opened (override with window.AE_THREE_URL).
   Modes: 'off' (2D, Leaflet), 'free' (this engine owns the camera, tilt and rotation), 'flat' (straight down, north up,
   slaved to Leaflet so the Easter eggs, which are 2D overlays, line up exactly with the terrain).
   ============================================================================ */
(function () {
'use strict';
const AEH = window.AE_EGG_HOST;
if (!AEH || typeof AEH.getTerrainStore !== 'function' || /[?&]e3d=0\b/.test(location.search)) return;
const { map, mapAreaEl, showToast } = AEH;
const D2R = Math.PI / 180, R_E = 6378137, MERC_MAX = Math.PI * R_E;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lng2mx = lng => lng * D2R * R_E;
const lat2my = lat => Math.log(Math.tan(Math.PI / 4 + clamp(lat, -85.05, 85.05) * D2R / 2)) * R_E;
const mx2lng = mx => mx / R_E / D2R;
const my2lat = my => (2 * Math.atan(Math.exp(my / R_E)) - Math.PI / 2) / D2R;
const wrapLng = l => ((l + 180) % 360 + 360) % 360 - 180;
const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

/* ---------- preferences ---------- */
const PREF_KEY = 'ae.e3d.prefs';
const P = Object.assign({ exag: 1, places: true, imagery: 'map', shade: 0.55, detail: 380, haze: true, buildings: true, bRange: 3000, bScale: 1, bStyle: 'detailed', tileMB: 300, prefetch: true }, (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch (e) { return {}; } })());
if (!P.bStyleSet && P.bStyle === 'plain') P.bStyle = 'detailed';      // 1.29.19: Detailed is the default; a Plain that was only ever the old default is moved over, a deliberate choice (bStyleSet) is kept
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(P)); } catch (e) { console.debug(e); } };

/* ---------- three.js loader ---------- */
let THREE = null, threePromise = null;
function loadThree() {
    if (window.THREE) { THREE = window.THREE; return Promise.resolve(); }
    if (threePromise) return threePromise;
    const urls = [window.AE_THREE_URL, 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'https://unpkg.com/three@0.128.0/build/three.min.js'].filter(Boolean);
    threePromise = (async () => {
        for (const u of urls) {
            try { await new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = () => rej(new Error('x')); document.head.appendChild(s); }); } catch (e) { continue; }
            if (window.THREE) { THREE = window.THREE; return; }
        }
        throw new Error('three.js could not be loaded');
    })();
    threePromise.catch(() => { threePromise = null; });
    return threePromise;
}

/* ---------- terrain sampling straight from the host's HGT store ---------- */
const store = AEH.getTerrainStore();
let cellCache = new Map(), terrainGen = 0;
const tileKey = (la, lo) => (la >= 0 ? 'N' : 'S') + String(Math.abs(la)).padStart(2, '0') + (lo >= 0 ? 'E' : 'W') + String(Math.abs(lo)).padStart(3, '0');
function tileAt(la, lo) { const k = la * 1000 + lo; let t = cellCache.get(k); if (t === undefined) { t = store.get(tileKey(la, lo)) || null; cellCache.set(k, t); } return t; }
function terrainSig() { return store.size + ':' + Array.from(store.keys()).sort().join(','); }
let lastSig = terrainSig();
// metres above sea level, or NaN where no HGT tile covers the point
function heightLL(lat, lng) {
    lng = wrapLng(lng);
    let la = Math.floor(lat), lo = Math.floor(lng), t = tileAt(la, lo);
    if (!t) { if (lat === la && (t = tileAt(la - 1, lo))) la = la - 1; else if (lng === lo && (t = tileAt(la, lo - 1))) lo = lo - 1; }
    if (!t) return NaN;
    const w = t.width, h = t.height, d = t.data;
    const rowF = (1 - clamp(lat - la, 0, 1)) * (h - 1), colF = clamp(lng - lo, 0, 1) * (w - 1);
    const r0 = Math.min(h - 1, Math.floor(rowF)), c0 = Math.min(w - 1, Math.floor(colF)), r1 = Math.min(h - 1, r0 + 1), c1 = Math.min(w - 1, c0 + 1);
    const tr = rowF - r0, tc = colF - c0;
    const a = d[r0 * w + c0], b = d[r0 * w + c1], c = d[r1 * w + c0], e = d[r1 * w + c1];
    const bad = v => v === -32768 || v < -1000 || v > 9000;
    if (bad(a) || bad(b) || bad(c) || bad(e)) { const v = tr < 0.5 ? (tc < 0.5 ? a : b) : (tc < 0.5 ? c : e); return bad(v) ? NaN : v; }
    return (a * (1 - tc) + b * tc) * (1 - tr) + (c * (1 - tc) + e * tc) * tr;
}
const groundLL = (lat, lng) => { const h = heightLL(lat, lng); return h === h ? h : 0; };
const groundMerc = (mx, my) => groundLL(my2lat(my), mx2lng(mx));

/* ---------- world frame: merc metres relative to an origin, horizontal scale k = cos(lat0), elevation scaled by exaggeration ---------- */
const W = { ox: 0, oy: 0, k: 1, ex: P.exag };
const wx = mx => (mx - W.ox) * W.k, wz = my => -(my - W.oy) * W.k;
const m2wx = x => x / W.k + W.ox, m2wz = z => -z / W.k + W.oy;     // world -> merc
const TILE_N = 48, TEX_MAX = 18, GEO_MAX = 17;
const HYPSO = [[0, '#6b9a4f'], [150, '#9db96a'], [500, '#d8cf84'], [1000, '#b99a64'], [1800, '#8f735a'], [2800, '#cfc9c4'], [4500, '#ffffff']];
function hypso(h, out, o) {
    let i = 0; while (i < HYPSO.length - 2 && h > HYPSO[i + 1][0]) i++;
    const a = HYPSO[i], b = HYPSO[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
    const ca = a.c || (a.c = new THREE.Color(a[1]).convertSRGBToLinear()), cb = b.c || (b.c = new THREE.Color(b[1]).convertSRGBToLinear());
    out[o] = ca.r + (cb.r - ca.r) * t; out[o + 1] = ca.g + (cb.g - ca.g) * t; out[o + 2] = ca.b + (cb.b - ca.b) * t;
}

/* ---------- engine state ---------- */
let renderer = null, scene = null, camera = null, root = null, canvas = null, catcher = null, terrainGroup = null, buildGroup = null;
let ambient = null, sun = null, maxAniso = 4, placeGroup = null, pinsEl = null;
let mode = 'off', dirty = true, frameNo = 0, lastT = 0, rafId = 0;
const cam = { tx: 0, ty: 0, th: 0, range: 1000, heading: 0, pitch: 0 };
const goal = { tx: 0, ty: 0, th: 0, range: 1000, heading: 0, pitch: 0 };
let viewW = 800, viewH = 600, focalPx = 600, FOV = 45;
const frustum = () => null;
let frus = null, pvm = null, tmpV = null;

/* ---------- imagery ---------- */
let base = null, texGen = 0, activeLoads = 0;
const texCache = new Map();
const MAX_LOADS = 10;
function refreshBase() {
    const b = AEH.getBaseTiles ? AEH.getBaseTiles() : null;
    const key = b ? b.key + '|' + b.url : '';
    if (!base || base.sig !== key) {
        base = b ? Object.assign({ sig: key }, b) : null;
        texGen++;
        texCache.forEach(e => { if (e.tex) e.tex.dispose(); }); texCache.clear();
        nodes.forEach(n => { n.texEntry = null; if (n.mat) { n.mat.map = null; n.mat.vertexColors = true; n.mat.needsUpdate = true; } });
        dirty = true;
    }
}
function tileUrl(z, x, y) {
    const subs = base.subdomains ? (Array.isArray(base.subdomains) ? base.subdomains : String(base.subdomains).split('')) : ['a'];
    return base.url.replace(/\{s\}/g, subs[(x + y) % subs.length]).replace(/\{z\}/g, z).replace(/\{x\}/g, x).replace(/\{y\}/g, y).replace(/\{-y\}/g, (1 << z) - 1 - y).replace(/\{r\}/g, '');
}
const texMaxZ = () => Math.min(TEX_MAX, (base && base.maxNativeZoom) || 19);
function texEntryFor(n) {
    if (!base) return null;
    const zt = Math.min(n.z, texMaxZ()), dz = n.z - zt, xt = n.x >> dz, yt = n.y >> dz, key = zt + '/' + xt + '/' + yt;
    let e = texCache.get(key);
    if (!e) { e = { key, z: zt, x: xt, y: yt, state: 0, tex: null, prio: 1e18, want: 0, used: 0, gen: texGen }; texCache.set(key, e); }
    return e;
}
/* 1.29.7: imagery tiles are also kept in IndexedDB (a size you set in Settings > 3D, least recently used go first), so revisiting an area, or reloading the page, shows it at once and works offline */
const tc = {
    db: null, total: 0, ready: false, evicting: false, stat: [0, 0],
    open() { return this.db || (this.db = new Promise(res => { try { const r = indexedDB.open('ae-e3d-tiles', 1); r.onupgradeneeded = () => { const d = r.result, o = d.createObjectStore('t', { keyPath: 'k' }); o.createIndex('t', 't') }; r.onsuccess = () => { const d = r.result; let sum = 0; try { const q = d.transaction('t').objectStore('t').openCursor(); q.onsuccess = () => { const c = q.result; if (c) { sum += c.value.n || 0; c.continue() } else { this.total = sum; this.ready = true; res(d) } }; q.onerror = () => res(d) } catch (e) { res(d) } }; r.onerror = () => res(null) } catch (e) { res(null) } })) },
    async get(k) { if (!(P.tileMB > 0)) return null; try { const d = await this.open(); if (!d) return null; return await new Promise(res => { const q = d.transaction('t').objectStore('t').get(k); q.onsuccess = () => { const v = q.result; if (!v || Date.now() - v.t > 30 * 864e5) { res(null); return } if (Date.now() - v.t > 36e5) { try { v.t = Date.now(); d.transaction('t', 'readwrite').objectStore('t').put(v) } catch (e) { /* ignore */ } } res(v.b) }; q.onerror = () => res(null) }) } catch (e) { return null } },
    async put(k, b) { const lim = (P.tileMB || 0) * 1048576; if (!(lim > 0) || !b || b.size > lim / 20) return; try { const d = await this.open(); if (!d) return; await new Promise(res => { const t = d.transaction('t', 'readwrite'); t.objectStore('t').put({ k, b, t: Date.now(), n: b.size }); t.oncomplete = t.onerror = t.onabort = () => res() }); this.total += b.size; if (this.total > lim) this.evict(lim * .85) } catch (e) { /* storage full or unavailable: the tile just is not kept */ } },
    async evict(target) { if (this.evicting) return; this.evicting = true; try { const d = await this.open(); await new Promise(res => { const o = d.transaction('t', 'readwrite').objectStore('t'), q = o.index('t').openCursor(); q.onsuccess = () => { const c = q.result; if (c && this.total > target) { this.total -= c.value.n || 0; c.delete(); c.continue() } else res() }; q.onerror = () => res() }) } catch (e) { /* ignore */ } this.evicting = false },
    async clear() { try { const d = await this.open(); if (d) await new Promise(res => { const t = d.transaction('t', 'readwrite'); t.objectStore('t').clear(); t.oncomplete = t.onerror = () => res() }); this.total = 0 } catch (e) { /* ignore */ } }
};
async function loadTex(e) {
    e.state = 1; activeLoads++;
    const gen = texGen;
    try {
        const url = tileUrl(e.z, e.x, e.y);
        let blob = await tc.get(url); tc.stat[blob ? 0 : 1]++;
        if (!blob) {
            const r = await fetch(url, { mode: 'cors', headers: base.headers || undefined });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            blob = await r.blob(); tc.put(url, blob);
        }
        let img;
        if (window.createImageBitmap) img = await createImageBitmap(blob);
        else img = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(blob); i.onload = () => res(i); i.onerror = rej; i.src = u; });
        if (gen !== texGen) { if (img.close) img.close(); return; }
        const t = new THREE.Texture(img);
        t.flipY = false; t.encoding = THREE.sRGBEncoding; t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = maxAniso; t.needsUpdate = true;
        try { if (renderer && renderer.initTexture) renderer.initTexture(t) } catch (x) { /* ignore */ }   // upload now, while nothing is waiting on it, rather than as a hitch on the frame it first shows
        e.tex = t; e.state = 2;
    } catch (err) { if (gen === texGen) e.state = 3; }
    finally { activeLoads--; dirty = true; }
}
function pumpTextures() {
    if (activeLoads >= MAX_LOADS) return;
    const pend = [];
    texCache.forEach(e => { if (e.state === 0 && e.want >= frameNo - 3) pend.push(e); });
    pend.sort((a, b) => a.prio - b.prio);
    for (const e of pend) { if (activeLoads >= MAX_LOADS) break; loadTex(e); }
    if (texCache.size > 800) {                                  // evict the least recently used textures
        const old = []; texCache.forEach(e => { if (e.used < frameNo - 200 && e.state >= 2 && e.z > 11) old.push(e); });   // (the coarse tiles that stand in for the detailed ones while those load are never dropped)
        old.sort((a, b) => a.used - b.used);
        for (const e of old.slice(0, texCache.size - 650)) { if (e.tex) e.tex.dispose(); texCache.delete(e.key); }
    }
}

/* ---------- terrain quadtree aligned to the Web Mercator tile grid ---------- */
const nodes = new Map(); let rootNode = null;
function getNode(z, x, y, parent) {
    const key = z + '/' + x + '/' + y; let n = nodes.get(key); if (n) return n;
    const size = 2 * MERC_MAX / (1 << z), mx0 = -MERC_MAX + x * size, my1 = MERC_MAX - y * size;
    n = { key, z, x, y, size, mx0, my1, my0: my1 - size, cx: mx0 + size / 2, cy: my1 - size / 2, parent: parent || null, children: null, mesh: null, mat: null, ready: false, gen: -1, hmin: parent ? parent.hmin : -100, hmax: parent ? parent.hmax : 9000, texEntry: null, used: 0, queued: false, prio: 0 };
    nodes.set(key, n); return n;
}
function childrenOf(n) {
    if (!n.children) { const z = n.z + 1, x = n.x * 2, y = n.y * 2; n.children = [getNode(z, x, y, n), getNode(z, x + 1, y, n), getNode(z, x, y + 1, n), getNode(z, x + 1, y + 1, n)]; }
    return n.children;
}
function buildNode(n) {
    const N = TILE_N, S = N + 3, V = N + 1, step = n.size / N;
    const lats = new Float64Array(S), lngs = new Float64Array(S);
    for (let i = 0; i < S; i++) { lngs[i] = mx2lng(n.mx0 + (i - 1) * step); lats[i] = my2lat(n.my1 - (i - 1) * step); }
    const hs = new Float32Array(S * S); let hmin = 1e9, hmax = -1e9;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const h = groundLL(lats[j], lngs[i]); hs[j * S + i] = h;
        if (i > 0 && i < S - 1 && j > 0 && j < S - 1) { if (h < hmin) hmin = h; if (h > hmax) hmax = h; }
    }
    n.hmin = hmin; n.hmax = hmax;
    const nv = V * V + 4 * V, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
    const e = texEntryFor(n);
    const zt = e ? e.z : n.z, dz = n.z - zt, sc = 1 / (1 << dz), u0 = (n.x - (n.x >> dz << dz)) * sc, v0 = (n.y - (n.y >> dz << dz)) * sc;
    const depth = Math.max(8, n.size * 0.03);
    const put = (vi, i, j, drop) => {
        const h = hs[(j + 1) * S + (i + 1)];
        pos[vi * 3] = (i / N - 0.5) * n.size; pos[vi * 3 + 1] = h - drop; pos[vi * 3 + 2] = (j / N - 0.5) * n.size;
        const dx = (hs[(j + 1) * S + i + 2] - hs[(j + 1) * S + i]) / (2 * step), dz2 = (hs[(j + 2) * S + i + 1] - hs[j * S + i + 1]) / (2 * step);
        const l = Math.hypot(dx, 1, dz2); nor[vi * 3] = -dx / l; nor[vi * 3 + 1] = 1 / l; nor[vi * 3 + 2] = -dz2 / l;
        uv[vi * 2] = u0 + (i / N) * sc; uv[vi * 2 + 1] = v0 + (j / N) * sc;
        hypso(h, col, vi * 3);
    };
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) put(j * V + i, i, j, 0);
    const idx = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * V + i, b = (j + 1) * V + i, c = j * V + i + 1, d = (j + 1) * V + i + 1; idx.push(a, b, c, c, b, d); }
    const edges = [[...Array(V).keys()].map(i => [i, 0]), [...Array(V).keys()].map(j => [N, j]), [...Array(V).keys()].map(i => [N - i, N]), [...Array(V).keys()].map(j => [0, N - j])];
    let vi = V * V;
    for (const ed of edges) {
        const base0 = vi;
        ed.forEach(([i, j]) => { put(vi++, i, j, depth); });
        for (let q = 0; q < ed.length - 1; q++) { const a = ed[q][1] * V + ed[q][0], b = ed[q + 1][1] * V + ed[q + 1][0], a2 = base0 + q, b2 = base0 + q + 1; idx.push(a, b, a2, b, b2, a2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
    if (n.mesh) { n.mesh.geometry.dispose(); n.mesh.geometry = g; }
    else { n.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); n.mesh = new THREE.Mesh(g, n.mat); n.mesh.frustumCulled = false; n.mesh.userData.node = n; }
    n.gen = terrainGen; n.ready = true; placeNodeMesh(n);
}
function placeNodeMesh(n) { if (!n.mesh) return; n.mesh.position.set(wx(n.cx), 0, wz(n.cy)); n.mesh.scale.set(W.k, W.ex, W.k); n.mesh.updateMatrix(); n.mesh.matrixAutoUpdate = false; }
function placeAll() { nodes.forEach(placeNodeMesh); placeBuildings(); lineList.forEach(placePlaceMesh); dirty = true; }

const buildQueue = [];
const PF = 1e15;                                                 // prefetch work sorts after everything the view actually needs
function request(n, d, pf) {
    const real = n.used === frameNo; n.used = frameNo; if (!pf) n.prio = n.z * 1e9 + d; else if (!real) n.prio = n.z * 1e9 + d + PF;                    // coarse levels first, then nearest first: coverage arrives before detail
    if (!n.ready || n.gen !== terrainGen) { if (!n.queued) { n.queued = true; buildQueue.push(n); } }
    if (P.imagery === 'map' && base) {
        let e = n.texEntry; if (!(e && e.gen === texGen && texCache.get(e.key) === e)) e = n.texEntry = texEntryFor(n);
        e.want = frameNo; e.used = frameNo; const pr = e.z * 1e9 + d + (pf ? PF : 0);
        if (e.pf !== frameNo) { e.pf = frameNo; e.prio = pr; } else if (pr < e.prio) e.prio = pr;
    }
}
function texState(n) { if (P.imagery !== 'map' || !base) return 2; const e = n.texEntry; return e && texCache.get(e.key) === e ? e.state : 0; }
const isReady = n => n.ready && n.gen === terrainGen && texState(n) >= 2;
function attachTexture(n) {
    if (!n.mat) return;
    const want = P.imagery === 'map' && base && n.texEntry && n.texEntry.state === 2 ? n.texEntry.tex : null;
    if (want && n.mat.map !== want) { n.mat.map = want; n.mat.vertexColors = false; n.mat.needsUpdate = true; }
    else if (!want) {                                           // (a tile whose image is being reloaded keeps showing its old image instead of going bare: the ground flashed away while turning the view)
        const keep = n.mat.map && P.imagery === 'map' && base;
        if (!keep && (n.mat.map || !n.mat.vertexColors)) { n.mat.map = null; n.mat.vertexColors = true; n.mat.needsUpdate = true; }
    }
    if (n.texEntry) n.texEntry.used = frameNo;
}
function pumpBuilds(budgetMs) {
    const t0 = performance.now();
    buildQueue.sort((a, b) => a.prio - b.prio);
    while (buildQueue.length && (performance.now() - t0 < budgetMs)) {
        const n = buildQueue.shift(); n.queued = false;
        if (n.used < frameNo - 30) continue;
        try { buildNode(n); } catch (e) { console.warn('earth3d: mesh failed', e); }
        dirty = true;
    }
}
function evictNodes() {
    let count = 0; nodes.forEach(n => { if (n.mesh) count++; });
    if (count < 900) return;
    const old = []; nodes.forEach(n => { if (n.mesh && n.z > 3 && n.used < frameNo - 240) old.push(n); });
    old.sort((a, b) => a.used - b.used);
    for (const n of old.slice(0, count - 700)) { if (drawn.has(n)) continue; n.mesh.geometry.dispose(); if (n.mat) n.mat.dispose(); n.mesh = null; n.mat = null; n.ready = false; n.texEntry = null; }
}

/* ---------- selection of what to draw ---------- */
let drawn = new Set();
const camPos = { x: 0, y: 0, z: 0 };
function nodeSphere(n) {
    const hm = (n.hmin + n.hmax) / 2 * W.ex, cx = wx(n.cx), cz = wz(n.cy), r = 0.5 * Math.hypot(n.size * W.k, n.size * W.k, (n.hmax - n.hmin) * W.ex);
    return { cx, cy: hm, cz, r };
}
function nodeDist(n) {
    const hx = n.size * W.k / 2, hy = (n.hmax - n.hmin) * W.ex / 2, s = nodeSphere(n);
    const dx = Math.max(0, Math.abs(camPos.x - s.cx) - hx), dy = Math.max(0, Math.abs(camPos.y - s.cy) - hy), dz = Math.max(0, Math.abs(camPos.z - s.cz) - hx);
    return Math.max(1, Math.hypot(dx, dy, dz));
}
function nodeVisible(n) {
    const s = nodeSphere(n);
    return frus.intersectsSphere(tmpSphere.set(tmpV.set(s.cx, s.cy, s.cz), s.r));
}
let tmpSphere = null;
function wantSplit(n, d) { return n.z < GEO_MAX && (n.size * W.k / d) * focalPx > P.detail; }
function visit(n, dry, out) {
    if (!nodeVisible(n)) return;
    const d = nodeDist(n), split = wantSplit(n, d);
    if (!split) { request(n, d); if (!dry && n.mesh) out.push(n); return; }
    const ch = childrenOf(n); let all = true;
    for (const c of ch) { if (!nodeVisible(c)) continue; const dc = nodeDist(c); request(c, dc); if (!isReady(c)) all = false; }
    if (all) { for (const c of ch) visit(c, dry, out); }
    else { request(n, d); if (!dry && n.mesh) out.push(n); for (const c of ch) visit(c, true, out); }
}
/* 1.29.7: anticipate where the view is heading: a wider cone than the screen, leaned the way the camera is gliding, is walked at low priority so those tiles and their imagery are already there when the mouse gets to them */
let pfCam = null, pfFrus = null, pfPvm = null, pfBudget = 0;
function pvisit(n) {
    if (pfBudget-- <= 0) return;
    const s = nodeSphere(n); if (!pfFrus.intersectsSphere(tmpSphere.set(tmpV.set(s.cx, s.cy, s.cz), s.r))) return;
    const d = nodeDist(n); request(n, d, true);
    if (!wantSplit(n, d)) return;
    for (const c of childrenOf(n)) pvisit(c);
}
function prefetchPass() {
    if (!P.prefetch || mode !== 'free' || activeLoads > 3 || buildQueue.length > 8 || frameNo % 8) return;
    if (!pfCam) { pfCam = new THREE.PerspectiveCamera(); pfFrus = new THREE.Frustum(); pfPvm = new THREE.Matrix4() }
    pfCam.copy(camera, false); pfCam.fov = Math.min(100, camera.fov * 1.8); pfCam.updateProjectionMatrix();
    const sp = Math.hypot(vel.x, vel.y); if (sp > 1e-6) { const lead = 0.9; pfCam.position.x += vel.x * W.k * lead; pfCam.position.z -= vel.y * W.k * lead }
    pfCam.updateMatrixWorld(true); pfFrus.setFromProjectionMatrix(pfPvm.multiplyMatrices(pfCam.projectionMatrix, pfCam.matrixWorldInverse));
    pfBudget = 500; pvisit(rootNode);
}
function updateTerrainSet() {
    const out = [];
    visit(rootNode, false, out);
    const next = new Set(out);
    drawn.forEach(n => { if (!next.has(n) && n.mesh) terrainGroup.remove(n.mesh); });
    next.forEach(n => { attachTexture(n); if (!drawn.has(n)) terrainGroup.add(n.mesh); });
    drawn = next;
}

/* ---------- styles ---------- */
const css = document.createElement('style');
css.textContent = `
#e3d-root{position:absolute;inset:0;z-index:0;display:none;background:linear-gradient(#5f9bd6,#cfe0ee)}
#e3d-root canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.map-area.inspector-open #e3d-root,.map-area.inspector-open #e3d-catcher{right:var(--inspector-w)}
.map-area.e3d-on #e3d-root{display:block}
.map-area.e3d-on #map,.map-area.e3d-on #map.leaflet-container{background:transparent!important}
.map-area.e3d-free #map .leaflet-pane,.map-area.e3d-free #map .leaflet-marker-icon{visibility:hidden}
.map-area.e3d-flat #map .leaflet-tile-pane{visibility:hidden}
.map-area.e3d-hold #map>*:not(.leaflet-pane):not(.leaflet-control-container){opacity:0!important}
#e3d-catcher{position:absolute;inset:0;z-index:2;display:none;touch-action:none;cursor:grab}
.map-area.e3d-free #e3d-catcher{display:block}
#e3d-catcher.grabbing{cursor:grabbing}
#e3d-catcher.orbit{cursor:move}
#e3d-cluster{--card:var(--surface,#fff);--ink:var(--text-1,#1d2127);--line:var(--border,#d5d9df);--acc:var(--accent,#d9232e);--onacc:#fff;position:absolute;z-index:520;right:calc(4px + var(--ovh,0px));top:calc(10px + env(safe-area-inset-top,0px))}
#e3d-cluster[data-m="earth"],#e3d-cluster[data-m="drone"]{--ovh:19px}   /* the cube letters and the Orbit/Fly north badge swing outside the controls as they turn, so the whole column steps in by that much */
#e3d-cluster button{font:inherit;color:var(--ink);cursor:pointer}
#e3d-cluster select,#e3d-cluster input{font:inherit;color:var(--ink)}
#e3d-cluster select{background:transparent;border:1px solid var(--line);border-radius:6px;padding:6px 10px;cursor:pointer;transition:background .15s,border-color .15s}
#e3d-cluster #e3d-vtog{display:flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:9px 18px 9px 14px;font-weight:700;letter-spacing:.02em;color:var(--onacc);background:linear-gradient(135deg,var(--acc),color-mix(in srgb,var(--acc) 55%,#ff9a3c));box-shadow:0 3px 14px color-mix(in srgb,var(--acc) 45%,transparent);transition:transform .15s,box-shadow .2s}
#e3d-cluster #e3d-vtog:hover{transform:translateY(-1px);box-shadow:0 6px 20px color-mix(in srgb,var(--acc) 55%,transparent)}
#e3d-cluster #e3d-vtog svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
#e3d-cluster,#e3d-cluster *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}   /* the stick arrows, cube letters and zoom signs are never text-selected */
#e3d-cluster{display:flex;flex-direction:column;align-items:center;gap:14px;overflow:visible}   /* every control is centred on one vertical axis */
#e3d-cluster #e3d-pad{display:flex;flex-direction:column;align-items:center;gap:10px;padding:0}
#e3d-cluster .padrow{display:flex;flex-direction:column;align-items:center;gap:12px}
#e3d-cluster #e3d-vtog.ico{padding:0;width:42px;height:42px;justify-content:center;gap:0}
#e3d-cluster #e3d-vtog.ico svg{width:22px;height:22px}
#e3d-cluster #e3d-pad[hidden],#e3d-cluster #e3d-cmp[hidden]{display:none}
#e3d-cluster #e3d-cmp{width:76px;height:76px;padding:0;border:0;border-radius:50%;background:none;cursor:grab;touch-action:none;filter:drop-shadow(0 3px 8px rgba(0,0,0,.45))}
#e3d-cluster #e3d-cmp svg{width:100%;height:100%;display:block;overflow:visible}
#e3d-cluster .zs{height:84px!important}
#e3d-cluster .zread{min-width:54px;text-align:center;font-size:12px;background:var(--card);border-radius:6px;padding:5px 2px}
#e3d-cluster .zb{position:relative;display:block;padding:0;width:34px;height:34px;border-radius:50%;line-height:0;font-size:0}
#e3d-cluster .zb::before,#e3d-cluster .zb.p::after{content:'';position:absolute;left:50%;top:50%;background:currentColor;border-radius:1px}
#e3d-cluster .zb::before{width:12px;height:2px;margin:-1px 0 0 -6px}
#e3d-cluster .zb.p::after{width:2px;height:12px;margin:-6px 0 0 -1px}
#e3d-cluster .zv-classic .zb{background:var(--card);border:1px solid var(--line);color:var(--ink)}
#e3d-cluster .zv-orbit .zb{border:0;background:radial-gradient(circle at 35% 30%,#fff,#aab2bd);box-shadow:0 2px 8px rgba(0,0,0,.4);color:#3b6fd6}
#e3d-cluster .zv-orbit .zs{width:30px;border-radius:15px;background:radial-gradient(circle at 35% 30%,#fff,#aab2bd);box-shadow:0 2px 8px rgba(0,0,0,.4),inset 0 1px 4px rgba(0,0,0,.25)}
#e3d-cluster .zv-orbit .zs .th{left:3px;background:radial-gradient(circle at 35% 30%,#fff,#cdd3da);box-shadow:0 1px 4px rgba(0,0,0,.45)}
#e3d-cluster .zv-orbit .zs .th::after{content:'';position:absolute;left:50%;top:50%;width:8px;height:8px;margin:-4px;border-radius:50%;background:#3b6fd6}
#e3d-cluster .zv-cube .zb{border-radius:4px;border:1px solid #6c7686;background:linear-gradient(135deg,#e6e9ee,#c4cad3);color:#3a424e;box-shadow:inset 0 0 0 .5px rgba(80,90,105,.55)}
#e3d-cluster .zv-cube .zb:hover{background:#8ab8f2;color:#102a4c}
#e3d-cluster .zv-cube .zs{width:30px;box-sizing:border-box;border-radius:4px;border:1px solid #6c7686;background:repeating-linear-gradient(to bottom,#e6e9ee 0,#c4cad3 11px,#6c7686 11px,#6c7686 12px)}
#e3d-cluster .zv-cube .zs .th{left:1px;width:26px;border-radius:3px;background:#8ab8f2;box-shadow:inset 0 0 0 1px #3d6aa8}
#e3d-cluster .zb{background:var(--card)}
#e3d-cluster .stk{position:relative;width:78px;height:78px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#aab2bd);box-shadow:0 2px 8px rgba(0,0,0,.4);color:#3b6fd6;font-size:13px;cursor:grab}
#e3d-cluster .stk i{position:absolute;font-style:normal;line-height:1}
#e3d-cluster .stk .u{top:5px;left:50%;margin-left:-6px}
#e3d-cluster .stk .d{bottom:5px;left:50%;margin-left:-6px}
#e3d-cluster .stk .l{left:6px;top:50%;margin-top:-7px}
#e3d-cluster .stk .r{right:6px;top:50%;margin-top:-7px}
#e3d-cluster .knob{position:absolute;left:50%;top:50%;width:34px;height:34px;margin:-17px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#cdd3da);box-shadow:0 1px 4px rgba(0,0,0,.4);display:grid;place-items:center;color:#3b6fd6}
#e3d-cluster .ring{position:relative;width:98px;height:98px;display:grid;place-items:center;border-radius:50%;border:3px solid var(--line)}
#e3d-cluster .ring .n{position:absolute;inset:-3px;pointer-events:none}
#e3d-cluster .ring .n b{position:absolute;top:-10px;left:50%;margin-left:-10px;width:20px;height:20px;border-radius:50%;background:#111;color:#fff;font-size:11px;display:grid;place-items:center;cursor:pointer;pointer-events:auto}
#e3d-cluster .zs{position:relative;width:26px;height:110px;border-radius:13px;background:var(--line);cursor:pointer}
#e3d-cluster .zs .th{position:absolute;left:1px;top:0;width:24px;height:24px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#bfc6ce);box-shadow:0 1px 4px rgba(0,0,0,.4)}
#e3d-cluster .zb{width:32px;height:32px;border-radius:50%;padding:0;font-size:18px;line-height:1}
#e3d-cluster .bar{display:grid;grid-template-columns:repeat(3,38px);gap:4px}
@media (max-height:780px){#e3d-cluster{transform:scale(.86);transform-origin:top right}}
@media (max-height:640px){#e3d-cluster{transform:scale(.7);transform-origin:top right}}
#e3d-cluster .e3d-btn{width:76px;height:76px}
.map-area.inspector-open #e3d-cluster{right:calc(var(--inspector-w) + 4px + var(--ovh,0px))}
#e3d-hud{position:absolute;left:50%;bottom:44px;transform:translateX(-50%);z-index:510;display:none;pointer-events:none;background:rgba(20,22,16,.62);color:#fff;font:500 .72rem/1.3 system-ui,sans-serif;padding:4px 10px;border-radius:999px;white-space:nowrap}
.map-area.e3d-free #e3d-hud{display:block}
#e3d-pins{position:absolute;inset:0;z-index:3;display:none;pointer-events:none;overflow:hidden}
.map-area.inspector-open #e3d-pins{right:var(--inspector-w)}
.map-area.e3d-free #e3d-pins{display:block}
.e3d-pin{position:absolute;left:0;top:0;will-change:transform}
.e3d-pin .e3d-dot{position:absolute;left:-12px;top:-30px;width:24px;height:24px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--c);border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
.e3d-pin .e3d-dot i{transform:rotate(45deg);color:#fff;font-size:11px}
.e3d-pin .e3d-lab{position:absolute;left:14px;top:-27px;white-space:nowrap;background:rgba(255,255,255,.93);color:#1b1d14;font:600 .72rem system-ui,sans-serif;padding:2px 6px;border-radius:5px;box-shadow:0 1px 3px rgba(0,0,0,.35)}
.e3d-pin.e3d-nolab .e3d-lab{display:none}
.e3d-pin .e3d-icon{position:absolute;pointer-events:none}
.e3d-pin.e3d-ic .e3d-lab{top:-9px}
.e3d-pin.e3d-ic.e3d-hl::before{left:-17px;top:-17px}
.e3d-pin.e3d-hl{z-index:5}.e3d-pin.e3d-hl .e3d-lab{display:block!important}
.e3d-pin.e3d-hl::before{content:'';position:absolute;left:-16px;top:-34px;width:26px;height:26px;border-radius:50%;border:3px solid var(--hl,#65a30d);background:color-mix(in srgb,var(--hl,#65a30d) 20%,transparent);pointer-events:none}
.map-area.e3d-rot #map{position:absolute!important;inset:auto!important;left:calc(var(--rw) / 2)!important;top:50%!important;width:var(--rd)!important;height:var(--rd)!important;transform:translate(-50%,-50%) rotate(var(--rot))!important}
.map-area.e3d-rot #map .leaflet-marker-icon,.map-area.e3d-rot #map .leaflet-tooltip,.map-area.e3d-rot #map [data-ae-lab]{rotate:calc(-1 * var(--rot))}
.map-area.e3d-rot #map .leaflet-marker-icon [data-ae-lab]{rotate:none}
.map-area.e3d-rot #map .leaflet-control-container{display:none}
#e3d-attr{display:none;position:absolute;right:6px;bottom:2px;z-index:500;font:.65rem system-ui,sans-serif;color:#333;background:rgba(255,255,255,.75);padding:0 5px;pointer-events:none}
.map-area.e3d-rot #e3d-attr{display:block}
.map-area.inspector-open #e3d-attr{right:calc(var(--inspector-w) + 6px)}
#e3d-busy{position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:515;display:none;background:rgba(20,22,16,.7);color:#fff;font:500 .78rem system-ui,sans-serif;padding:6px 14px;border-radius:999px}
.e3d-panel .e3d-row{display:flex;align-items:center;gap:10px;padding:8px 4px;font-size:.8rem;color:var(--text-1)}
.e3d-panel .e3d-row label{flex:0 0 112px;color:var(--text-2)}
.e3d-panel .e3d-row input[type=range]{flex:1;min-width:0}
.e3d-panel .e3d-row output{flex:0 0 44px;text-align:right;font-variant-numeric:tabular-nums;color:var(--text-2)}
.e3d-panel select{flex:1;min-width:0;padding:5px 6px;border-radius:7px;border:1px solid var(--border);background:var(--surface);color:var(--text)}
.e3d-panel .e3d-note{font-size:.72rem;color:var(--text-2);line-height:1.45;padding:2px 4px 8px}
.e3d-panel .e3d-help td{padding:2px 6px 2px 0;font-size:.74rem;color:var(--text-2);vertical-align:top}
.e3d-panel .e3d-help td:first-child{color:var(--text-1);white-space:nowrap}
.e3d-panel .e3d-big{width:100%;padding:10px 12px;border-radius:9px;border:1px solid var(--border);background:var(--accent,#4d7c0f);color:#fff;font-weight:600;cursor:pointer;margin:4px 0}
.e3d-panel .e3d-sec{width:100%;padding:9px 12px;border-radius:9px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;margin:4px 0;text-align:left}
`;
document.head.appendChild(css);

/* ---------- DOM: compass, 2D/3D toggle, tilt buttons, HUD ---------- */
const cluster = document.createElement('div'); cluster.id = 'e3d-cluster';
cluster.innerHTML = `<button type="button" id="e3d-vtog" class="vt"></button><button type="button" id="e3d-cmp" class="e3d-btn" aria-label="Compass"></button><div id="e3d-pad"></div>`;
mapAreaEl.appendChild(cluster);
const hud = document.createElement('div'); hud.id = 'e3d-hud'; mapAreaEl.appendChild(hud);
const busyEl = document.createElement('div'); busyEl.id = 'e3d-busy'; mapAreaEl.appendChild(busyEl);
let ptrHud = '';

/* ---------- engine ---------- */
function catcherAnchor() { return document.getElementById('map').nextSibling; }
function ensureEngine() {
    if (renderer) return;
    root = document.createElement('div'); root.id = 'e3d-root';
    mapAreaEl.insertBefore(root, document.getElementById('map'));
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.setClearColor(0x000000, 0);
    canvas = renderer.domElement; root.appendChild(canvas);
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    scene = new THREE.Scene(); scene.fog = new THREE.Fog(new THREE.Color('#cfe0ee').convertSRGBToLinear(), 1e9, 2e9);
    camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 1e9);
    ambient = new THREE.AmbientLight(0xffffff, 0.6); sun = new THREE.DirectionalLight(0xffffff, 0.6); sun.position.set(-1, 1.25, -0.9);
    scene.add(ambient, sun); applyLights();
    terrainGroup = new THREE.Group(); buildGroup = new THREE.Group(); placeGroup = new THREE.Group(); scene.add(terrainGroup, buildGroup, placeGroup);
    pinsEl = document.createElement('div'); pinsEl.id = 'e3d-pins'; mapAreaEl.insertBefore(pinsEl, catcherAnchor());
    frus = new THREE.Frustum(); pvm = new THREE.Matrix4(); tmpV = new THREE.Vector3(); tmpSphere = new THREE.Sphere();
    rootNode = getNode(0, 0, 0);
    catcher = document.createElement('div'); catcher.id = 'e3d-catcher'; mapAreaEl.insertBefore(catcher, document.getElementById('map').nextSibling);
    bindInput();
    new ResizeObserver(resize).observe(root);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); showToast('3D view lost its graphics context', 'fa-cube'); leave(true); });
}
function applyLights() { if (look.on) { dirty = true; return } sun.intensity = P.shade * 1.1; ambient.intensity = Math.max(0.3, 1 - sun.intensity * 0.63); dirty = true; }
function resize() {
    if (!renderer) return;
    viewW = Math.max(1, root.clientWidth); viewH = Math.max(1, root.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(viewW, viewH, false);
    camera.aspect = viewW / viewH; camera.updateProjectionMatrix(); lookResize(); dirty = true;
}

/* ---------- camera ---------- */
function ensureOrigin(mx, my, force) {
    const dist = Math.hypot(mx - W.ox, my - W.oy);
    if (force || (dist > 30000 && cam.range < dist * 0.25)) { W.ox = mx; W.oy = my; W.k = Math.cos(my2lat(my) * D2R); placeAll(); }
}
function applyCameraFree() {
    const c = cam, sp = Math.sin(c.pitch), cp = Math.cos(c.pitch), fe = Math.sin(c.heading), fn = Math.cos(c.heading);
    const tx = wx(c.tx), tz = wz(c.ty), ty = c.th * W.ex;
    let px = tx - fe * c.range * sp, pz = tz + fn * c.range * sp, py = ty + c.range * cp;
    if (c.range < 4e6) {                                          // never go underground: lift the camera and re-derive tilt and range
        const g = groundY(px, pz), clear = 3 + c.range * 0.004;
        if (py < g + clear) {
            py = g + clear; const dy = py - ty, hd = Math.hypot(px - tx, pz - tz);
            c.range = Math.hypot(dy, hd); c.pitch = clamp(Math.atan2(hd, dy), 0.0005, 1.5); goal.range = c.range; goal.pitch = c.pitch;
        }
    }
    camera.fov = FOV; camera.position.set(px, py, pz); camera.up.set(0, 1, 0); camera.lookAt(tx, ty, tz);
    const agl = Math.max(1, py - groundY(px, pz));
    camera.near = clamp(agl * 0.08, 0.2, Math.max(0.5, c.range * 0.05)); camera.far = Math.max(2e5, c.range * 40 + 4e6);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    focalPx = viewH / (2 * Math.tan(FOV * D2R / 2));
}
function applyCameraFlat() {
    const c = map.getCenter(), z = map.getZoom(), s = map.getSize();
    cam.tx = lng2mx(c.lng); cam.ty = lat2my(c.lat); cam.range = 1;
    ensureOrigin(cam.tx, cam.ty, Math.hypot(cam.tx - W.ox, cam.ty - W.oy) > 20000);
    const mpp = 2 * MERC_MAX / (256 * Math.pow(2, z)), vis = mpp * s.y * W.k, D = Math.max(vis * 30, 6e5);
    camera.fov = 2 * Math.atan(vis / 2 / D) / D2R; camera.aspect = s.x / s.y;
    camera.position.set(wx(cam.tx), D, wz(cam.ty)); camera.up.set(0, 0, -1); camera.lookAt(wx(cam.tx), 0, wz(cam.ty));
    camera.near = D * 0.4; camera.far = D * 1.6; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    focalPx = viewH / (2 * Math.tan(camera.fov * D2R / 2));
}
const groundY = (x, z) => groundMerc(m2wx(x), m2wz(z)) * W.ex;
function stepCamera(dt) {
    const k = 1 - Math.exp(-dt * 12);
    const before = [cam.tx, cam.ty, cam.range, cam.heading, cam.pitch, cam.th];
    cam.tx += (goal.tx - cam.tx) * k; cam.ty += (goal.ty - cam.ty) * k;
    cam.range = Math.exp(Math.log(cam.range) + (Math.log(goal.range) - Math.log(cam.range)) * k);
    cam.heading += angDiff(cam.heading, goal.heading) * k; cam.pitch += (goal.pitch - cam.pitch) * k;
    if (Math.abs(goal.range / cam.range - 1) < 1e-4) cam.range = goal.range;
    if (Math.abs(angDiff(cam.heading, goal.heading)) < 1e-4) cam.heading = goal.heading;
    if (Math.abs(goal.pitch - cam.pitch) < 1e-4) cam.pitch = goal.pitch;
    cam.th += (goal.th - cam.th) * k; if (Math.abs(goal.th - cam.th) < 0.01) cam.th = goal.th;
    if (Math.abs(vel.x) + Math.abs(vel.y) > 1e-3) {                     // pan inertia
        const f = Math.exp(-dt * 4.5); cam.tx += vel.x * dt; cam.ty += vel.y * dt; goal.tx = cam.tx; goal.ty = cam.ty; vel.x *= f; vel.y *= f; if (Math.abs(vel.x) + Math.abs(vel.y) < 0.05) vel.x = vel.y = 0;
    }
    cam.pitch = clamp(cam.pitch, 0.0005, 1.5);
    return before[0] !== cam.tx || before[1] !== cam.ty || before[2] !== cam.range || before[3] !== cam.heading || before[4] !== cam.pitch || before[5] !== cam.th;
}
const vel = { x: 0, y: 0 };
function snapGoal() { goal.tx = cam.tx; goal.ty = cam.ty; goal.th = cam.th; goal.range = cam.range; goal.heading = cam.heading; goal.pitch = cam.pitch; }
function metresPerZoom(z) { return 2 * MERC_MAX / (256 * Math.pow(2, z)); }
function leafletToCam() {
    const c = map.getCenter(), s = map.getSize();
    cam.tx = lng2mx(c.lng); cam.ty = lat2my(c.lat); ensureOrigin(cam.tx, cam.ty, true);
    cam.th = groundMerc(cam.tx, cam.ty);
    const vis = metresPerZoom(map.getZoom()) * s.y * W.k;
    cam.range = vis / (2 * Math.tan(FOV * D2R / 2)); cam.heading = 0; cam.pitch = 0.0005; snapGoal();
}
let selfMove = 0;
function camToLeaflet() {
    const vis = 2 * cam.range * Math.cos(cam.pitch) * Math.tan(FOV * D2R / 2);
    const mpp = vis / W.k / Math.max(1, viewH), z = clamp(Math.log2(2 * MERC_MAX / (256 * mpp)), map.getMinZoom(), map.getMaxZoom());
    selfMove++; try { map.setView([my2lat(cam.ty), mx2lng(cam.tx)], z, { animate: false }); } finally { setTimeout(() => { selfMove--; }, 50); }
}

/* ---------- picking ---------- */
function rayAt(nx, ny) {
    tmpV.set(nx, ny, 0.5).unproject(camera); const p = camera.position;
    const dx = tmpV.x - p.x, dy = tmpV.y - p.y, dz = tmpV.z - p.z, l = Math.hypot(dx, dy, dz);
    return { ox: p.x, oy: p.y, oz: p.z, dx: dx / l, dy: dy / l, dz: dz / l };
}
function pickTerrain(r) {
    const at = t => [r.ox + r.dx * t, r.oy + r.dy * t, r.oz + r.dz * t];
    if (r.oy < groundY(r.ox, r.oz)) return null;
    let t = 0.5, prev = 0; const tMax = 8e7;
    while (t < tMax) {
        const [x, y, z] = at(t), gy = groundY(x, z);
        if (y <= gy) {
            let a = prev, b = t; for (let i = 0; i < 16; i++) { const m = (a + b) / 2, [mx, my, mz] = at(m); if (my <= groundY(mx, mz)) b = m; else a = m; }
            const [hx, hy, hz] = at(b); return { x: hx, y: hy, z: hz, t: b };
        }
        if (r.dy >= 0 && y > 9500 * W.ex) return null;
        prev = t; const down = Math.max(0.03, -r.dy);
        t += Math.max(0.5, t * 0.01, Math.min(t * 0.05, (y - gy) / down * 0.35));
    }
    return null;
}
function planeHit(r, y) { if (Math.abs(r.dy) < 1e-6) return null; const t = (y - r.oy) / r.dy; if (t <= 0 || t > 3e8) return null; return { x: r.ox + r.dx * t, y, z: r.oz + r.dz * t, t }; }
const ndcOf = e => { const b = catcher.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height * 2 - 1)]; };
const MIN_RANGE = 6, MAX_RANGE = 2.2e7;
function zoomAtNdc(f, nx, ny) {
    applyCameraFree();
    const nr = clamp(goal.range * f, MIN_RANGE, MAX_RANGE), ff = nr / goal.range;
    const hit = pickTerrain(rayAt(nx, ny));
    if (hit) { const hx = m2wx(hit.x), hy = m2wz(hit.z); goal.tx = hx + (goal.tx - hx) * ff; goal.ty = hy + (goal.ty - hy) * ff; goal.th = (hit.y + (goal.th * W.ex - hit.y) * ff) / W.ex; }
    goal.range = nr; vel.x = vel.y = 0; dirty = true; pokeEggs();
}

/* ---------- input ---------- */
let eggPoke = 0;
function pokeEggs() {       // keep the idle-triggered Easter eggs from starting while the person is flying around
    const now = performance.now(); if (now - eggPoke < 700) return; eggPoke = now;
    try { if (window.DinoEgg && DinoEgg.touch) DinoEgg.touch(); } catch (e) { console.debug(e); }
    try { map.fire('movestart'); } catch (e) { console.debug(e); }
}
const ptrs = new Map(); let drag = null, gesture = null, hudT = 0;
function bindInput() {
    catcher.addEventListener('contextmenu', e => e.preventDefault());
    catcher.addEventListener('pointerdown', e => {
        if (mode !== 'free') return;
        if (e.button === 0 && window.AEDetailTool && AEDetailTool.on()) { detailDrag(e); return; }
        if (e.button === 0 && lassoOn()) { lassoDrag(e); return; }                                   // 1.25.5: Select tool: drag a loop   // 1.25.4: drag out a Detail rectangle instead of panning
        catcher.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); pokeEggs(); userMoved();
        if (ptrs.size === 1) {
            const orbit = e.button === 2 || e.button === 1 || e.ctrlKey || e.metaKey || e.altKey;
            drag = { orbit, x: e.clientX, y: e.clientY, last: performance.now(), P0: null, t0: performance.now(), sx: e.clientX, sy: e.clientY, btn: e.button }; vel.x = vel.y = 0; snapGoal();
            applyCameraFree(); if (orbit) reanchor();
            if (!orbit) { const [nx, ny] = ndcOf(e), r = rayAt(nx, ny); drag.P0 = pickTerrain(r) || planeHit(r, cam.th * W.ex); }
            catcher.classList.add(orbit ? 'orbit' : 'grabbing');
        } else if (ptrs.size === 2) { drag = null; startGesture(); }
    });
    catcher.addEventListener('pointermove', e => {
        if (mode !== 'free') return;
        const p = ptrs.get(e.pointerId);
        if (!p) { hoverPick(e); return; }
        const dxp = e.clientX - p.x, dyp = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
        if (ptrs.size >= 2) { moveGesture(); return; }
        if (!drag) return; pokeEggs();
        if (drag.orbit) {
            cam.heading -= dxp * 0.0052; cam.pitch = clamp(cam.pitch - dyp * 0.0045, 0.0005, 1.5); snapGoal(); applyCameraFree(); dirty = true;
        } else if (drag.P0) {
            const [nx, ny] = ndcOf(e), r = rayAt(nx, ny), h = planeHit(r, drag.P0.y); if (!h) return;
            let ddx = drag.P0.x - h.x, ddz = drag.P0.z - h.z; const m = Math.hypot(ddx, ddz), cap = cam.range * 2; if (m > cap) { ddx *= cap / m; ddz *= cap / m; }
            const now = performance.now(), dt = Math.max(0.008, (now - drag.last) / 1000); drag.last = now;
            const mx = ddx / W.k, my = -ddz / W.k; cam.tx += mx; cam.ty += my; snapGoal();
            vel.x = vel.x * 0.5 + (mx / dt) * 0.5; vel.y = vel.y * 0.5 + (my / dt) * 0.5;
            applyCameraFree(); dirty = true;
        }
    });
    const up = e => {
        if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
        if (e.type === 'pointerup' && drag && !drag.orbit && drag.btn === 0 && ptrs.size === 0 && performance.now() - drag.t0 < 600 && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) { try { clickPick(e); } catch (err) { console.warn('earth3d: click', err); } }
        if (ptrs.size === 0) { catcher.classList.remove('grabbing', 'orbit'); if (drag && !drag.orbit && performance.now() - drag.last > 90) { vel.x = vel.y = 0; } drag = null; gesture = null; }
        else if (ptrs.size === 1) { gesture = null; const q = Array.from(ptrs.values())[0]; drag = { orbit: false, x: q.x, y: q.y, last: performance.now(), P0: null }; snapGoal(); applyCameraFree(); const b = catcher.getBoundingClientRect(), r = rayAt((q.x - b.left) / b.width * 2 - 1, -((q.y - b.top) / b.height * 2 - 1)); drag.P0 = pickTerrain(r) || planeHit(r, cam.th * W.ex); }
    };
    catcher.addEventListener('pointerup', up); catcher.addEventListener('pointercancel', up);
    catcher.addEventListener('wheel', e => {
        if (mode !== 'free') return; e.preventDefault(); userMoved();
        const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), [nx, ny] = ndcOf(e);
        zoomAtNdc(Math.exp(clamp(dy, -400, 400) * 0.0014 * (e.ctrlKey ? 3 : 1)), nx, ny);
    }, { passive: false });
    catcher.addEventListener('dblclick', e => { if (mode !== 'free') return; try { if (drawTool() && AEH.finishDrawing && AEH.finishDrawing()) { e.preventDefault(); return; } } catch (x) {} userMoved(); const [nx, ny] = ndcOf(e); zoomAtNdc(e.shiftKey ? 2.5 : 0.4, nx, ny); });
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', e => {
        if (mode !== 'free') return;
        const z = e.target.closest && e.target.closest('#zoom-in,#zoom-out');
        if (z) { e.stopImmediatePropagation(); e.preventDefault(); userMoved(); zoomAtNdc(z.id === 'zoom-in' ? 0.6 : 1 / 0.6, 0, 0); }
    }, true);
}
function startGesture() {
    const a = Array.from(ptrs.values()), dx = a[1].x - a[0].x, dy = a[1].y - a[0].y;
    gesture = { d: Math.hypot(dx, dy), ang: Math.atan2(dy, dx), mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 }; snapGoal();
}
function moveGesture() {
    if (!gesture) return startGesture();
    const a = Array.from(ptrs.values()), dx = a[1].x - a[0].x, dy = a[1].y - a[0].y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    const mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2, b = catcher.getBoundingClientRect();
    if (Math.abs(d - gesture.d) > 0.5 || Math.abs(angDiff(gesture.ang, ang)) > 0.002) {
        cam.heading -= angDiff(gesture.ang, ang); snapGoal(); applyCameraFree();
        const f = gesture.d / Math.max(10, d); zoomAtNdc(f, (mx - b.left) / b.width * 2 - 1, -((my - b.top) / b.height * 2 - 1)); cam.range = goal.range; cam.tx = goal.tx; cam.ty = goal.ty;
    }
    if (Math.abs(d - gesture.d) < 3) { cam.pitch = clamp(cam.pitch - (my - gesture.my) * 0.005, 0.0005, 1.5); }
    snapGoal(); gesture.d = d; gesture.ang = ang; gesture.mx = mx; gesture.my = my; applyCameraFree(); dirty = true;
}
function hoverPick(e) {
    placeGhostAt(e); setCursorFor(e);
    const now = performance.now(); if (now - hudT < 100) return; hudT = now;
    const [nx, ny] = ndcOf(e), h = pickTerrain(rayAt(nx, ny));
    if (!h) { ptrHud = ''; return; }
    const mx = m2wx(h.x), my = m2wz(h.z), el = heightLL(my2lat(my), mx2lng(mx));
    ptrHud = my2lat(my).toFixed(5) + ', ' + mx2lng(mx).toFixed(5) + (el === el ? '  ·  ' + Math.round(el) + ' m' : '');
}
/* ---- clicking in free 3D: place with the active tool (a marker, path points ...), or select a pin / line of your places ----
   While a drawing tool is on, a ring and a vertical line on the ground show where a click will land. */
let ghost = null;
function lassoOn() { try { return !!(AEH.lassoOn && AEH.lassoOn()); } catch (e) { return false; } }
function projLL(lat, lng) {                       // lat/lng -> pixel in the 3D view (relative to the canvas), null behind the camera
    tmpV.set(wx(lng2mx(lng)), groundLL(lat, lng) * W.ex, wz(lat2my(lat))).project(camera); if (!(tmpV.z < 1 && tmpV.z > -1)) return null;
    return [(tmpV.x * .5 + .5) * viewW, (-tmpV.y * .5 + .5) * viewH];
}
/* 1.25.9: is the ground point at lat/lng in line of sight from the camera, or is terrain in the way? (Select ignores hidden items) */
function visibleLL(lat, lng) {
    const px = wx(lng2mx(lng)), pz = wz(lat2my(lat)), py = groundLL(lat, lng) * W.ex + 2, c = camera.position, N = 24;
    for (let i = 1; i < N; i++) {
        const t = i / N, x = c.x + (px - c.x) * t, y = c.y + (py - c.y) * t, z = c.z + (pz - c.z) * t;
        const mx = x / W.k + W.ox, my = W.oy - z / W.k; if (y < groundLL(my2lat(my), mx2lng(mx)) * W.ex - 1) return false;
    }
    return true;
}
const projVisible = (lat, lng) => visibleLL(lat, lng) ? projLL(lat, lng) : null;
/* 1.25.5: the Select tool in 3D: drag a loop on the screen, whatever has a point inside it is selected */
function lassoDrag(e) {
    e.preventDefault(); e.stopPropagation(); const cb = catcher.getBoundingClientRect(), mb = mapAreaEl.getBoundingClientRect();
    const rel = ev => [ev.clientX - cb.left, ev.clientY - cb.top], pts = [rel(e)], add = e.shiftKey;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.style.cssText = 'position:absolute;z-index:6;pointer-events:none;left:' + (cb.left - mb.left) + 'px;top:' + (cb.top - mb.top) + 'px;width:' + cb.width + 'px;height:' + cb.height + 'px';
    const pg = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); pg.setAttribute('fill', 'rgba(101,163,13,.12)'); pg.setAttribute('stroke', '#65a30d'); pg.setAttribute('stroke-width', '2'); pg.setAttribute('stroke-dasharray', '5 5'); svg.appendChild(pg); mapAreaEl.appendChild(svg);
    const mv = ev => { const p = rel(ev), l = pts[pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 3) return; pts.push(p); pg.setAttribute('points', pts.map(q => q.join(',')).join(' ')); };
    const done = ev => { window.removeEventListener('keydown', esc, true); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', done); window.removeEventListener('pointercancel', done); svg.remove();
        if (!lassoOn() || ev.key === 'Escape') return; try { AEH.lassoDone(pts, add, projVisible); } catch (x) { console.warn('earth3d: select', x); } };
    const esc = ev => { if (ev.key === 'Escape') done(ev); };
    window.addEventListener('keydown', esc, true);
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', done); window.addEventListener('pointercancel', done);
}
const detailOn = () => { try { return !!(window.AEDetailTool && AEDetailTool.on()); } catch (e) { return false; } };
const groundTool = () => drawTool() || (detailOn() ? 'detail' : null);       // 1.25.6: the Detail tool gets the same ground-following ring as the drawing tools
function drawTool() { try { return AEH.drawingTool ? AEH.drawingTool() : null; } catch (e) { return null; } }
function ensureGhost() {
    if (ghost || !THREE || !scene) return ghost;
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: .95, depthTest: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(.72, 1, 48), mat); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 20;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(.18, 20), mat); dot.rotation.x = -Math.PI / 2; dot.renderOrder = 20;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 3.2, 0], 3)); const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xffd400, depthTest: false })); line.renderOrder = 20;
    g.add(ring, dot, line); g.visible = false; g.frustumCulled = false; scene.add(g); ghost = g; return g;
}
let ghostSeen = false;
function ghostTick() {                                   // the moment a tool is chosen the ring appears in the middle of the view (the pointer may be over the toolbar); it follows the pointer once that moves over the 3D view
    if (mode !== 'free') return; const on = !!groundTool(); if (!on) { ghostSeen = false; if (ghost && ghost.visible) { ghost.visible = false; dirty = true; } return; }
    if (!ghostSeen) placeGhostAt(null);
}
function placeGhostAt(e) {
    if (mode !== 'free' || !groundTool()) { ghostSeen = false; if (ghost && ghost.visible) { ghost.visible = false; dirty = true; } return; }
    if (e) ghostSeen = true;
    const gh = ensureGhost(); if (!gh) return; const [nx, ny] = e ? ndcOf(e) : [0, 0], h = pickTerrain(rayAt(nx, ny));
    if (!h) { gh.visible = false; return; }
    const d = Math.hypot(h.x - camera.position.x, h.y - camera.position.y, h.z - camera.position.z), sc = Math.max(.5, d * .012);
    gh.position.set(h.x, h.y, h.z); gh.scale.setScalar(sc); gh.visible = true; dirty = true;
    try { draftTick(); } catch (e2) {}
    const lat = my2lat(m2wz(h.z)), lng = mx2lng(m2wx(h.x)); ptrHud = (drawTool() ? 'Click to place here: ' : 'Drag from here to draw the Detail rectangle: ') + lat.toFixed(5) + ', ' + lng.toFixed(5);
}
/* 1.25.3: the path / polygon / measure being drawn, as a yellow line draped on the ground (the 2D preview is under the 3D view) */
let draft = null, draftOverride = null;
function llAt(e) { const [nx, ny] = ndcOf(e), h = pickTerrain(rayAt(nx, ny)); return h ? [my2lat(m2wz(h.z)), mx2lng(m2wx(h.x))] : null; }
function detailDrag(e) {
    e.preventDefault(); e.stopPropagation(); const a = llAt(e); if (!a) return; let b = a;
    const box = () => [[a[0], a[1]], [a[0], b[1]], [b[0], b[1]], [b[0], a[1]], [a[0], a[1]]];
    const mv = ev => { const q = llAt(ev); if (q) b = q; draftOverride = box(); try { draftTick(); } catch (x) {} };
    const up = ev => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); const q = llAt(ev); if (q) b = q; draftOverride = null; try { draftTick(); } catch (x) {}
        if (Math.abs(b[0] - a[0]) < 1e-6 || Math.abs(b[1] - a[1]) < 1e-6) return; try { AEDetailTool.create([Math.min(a[0], b[0]), Math.min(a[1], b[1])], [Math.max(a[0], b[0]), Math.max(a[1], b[1])]); } catch (x) {} };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}
function draftTick() {
    if (!THREE || !scene) return; const tool = drawTool(); let pts = [];
    try { pts = (tool && mode === 'free' && AEH.drawingPoints) ? AEH.drawingPoints() : []; } catch (e) { console.debug(e); }
    if (draftOverride) pts = draftOverride; else if (pts.length && ghost && ghost.visible) pts = pts.concat([[my2lat(m2wz(ghost.position.z)), mx2lng(m2wx(ghost.position.x))]]);
    if (!draftOverride && pts.length > 2 && /poly|area/i.test(tool || '')) pts = pts.concat([pts[0]]);
    if (!draft) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 4000), 3)); g.setDrawRange(0, 0);
        draft = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd400, depthTest: false, transparent: true })); draft.renderOrder = 21; draft.frustumCulled = false; scene.add(draft); }
    { let col = '#4d7c0f'; if (draftOverride) col = '#c92525'; else try { if (AEH.drawingColor) col = AEH.drawingColor() || col; } catch (e) { console.debug(e); } if (draft.userData.col !== col) { draft.userData.col = col; draft.material.color.set(col); } }   // 1.25.5: the line's own colour, as the 2D preview
    const A = draft.geometry.attributes.position.array; let n = 0;
    const put = (la, ln) => { if (n >= 4000) return; const y = groundLL(la, ln) * W.ex; A[n * 3] = (lng2mx(ln) - W.ox) * W.k; A[n * 3 + 1] = (y === y ? y : 0) + .3; A[n * 3 + 2] = -(lat2my(la) - W.oy) * W.k; n++; };
    for (let i = 0; i < pts.length; i++) { if (!i) { put(pts[0][0], pts[0][1]); continue; } const a = pts[i - 1], b = pts[i], k = 24; for (let j = 1; j <= k; j++) put(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k); }
    if (n === 1) n = 0; draft.geometry.setDrawRange(0, n); draft.geometry.attributes.position.needsUpdate = true; draft.visible = n > 1; dirty = true;
}
function distSeg(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0; return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); }
function clickPick(e) {
    const b = catcher.getBoundingClientRect(), cx = e.clientX - b.left, cy = e.clientY - b.top;
    if (drawTool()) {                                                                  // a tool is on: the click lands on the ground under the pointer
        const [nx, ny] = ndcOf(e), h = pickTerrain(rayAt(nx, ny)); if (!h) return;
        if (AEH.clickAt) AEH.clickAt(my2lat(m2wz(h.z)), mx2lng(m2wx(h.x)), e); return;
    }
    if (!P.places || !AEH.selectPlace) return;
    const best = placeAt(cx, cy); if (best != null) AEH.selectPlace(best);
}
/* the pin or line of your places under a screen point (pins first, within 18 px; then lines, within 9 px), or null */
function pinRect(el) {                                  // 1.25.3: the whole drawn pin (icon and label overflow the pin element, so its own box only covered the lower half)
    const r = el.getBoundingClientRect(), u = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (const c of el.querySelectorAll('*')) { const q = c.getBoundingClientRect(); if (!q.width || !q.height) continue; u.left = Math.min(u.left, q.left); u.top = Math.min(u.top, q.top); u.right = Math.max(u.right, q.right); u.bottom = Math.max(u.bottom, q.bottom); }
    u.width = u.right - u.left; u.height = u.bottom - u.top; return u;
}
function placeAt(cx, cy) {
    let best = null, bd = 18;
    const cb = catcher.getBoundingClientRect();
    for (const p of pinList) {
        if (!p.shown) continue; let d = Math.hypot((p.sx || 0) - cx, (p.sy || 0) - cy);
        try { const r = pinRect(p.el); if (r.width && r.height) { const px = cx + cb.left, py = cy + cb.top; if (px >= r.left - 3 && px <= r.right + 3 && py >= r.top - 3 && py <= r.bottom + 3) d = Math.min(d, 1 + Math.hypot(px - (r.left + r.right) / 2, py - (r.top + r.bottom) / 2) * .01); } } catch (e) { console.debug(e); }   // anywhere on the drawn marker (icon and label)
        if (d < bd) { bd = d; best = p.id; }
    }
    if (best == null) {
        bd = 9;
        for (const l of lineList) {
            const dn = l.userData.dense; if (!dn) continue; let prev = null;
            for (let i = 0; i < dn.length; i += 1) {
                tmpV.set(wx(dn[i][0]), groundLL(dn[i][2], dn[i][3]) * W.ex, wz(dn[i][1])).project(camera); const ok = tmpV.z < 1 && tmpV.z > -1, q = ok ? [(tmpV.x * .5 + .5) * viewW, (-tmpV.y * .5 + .5) * viewH] : null;
                if (prev && q) { const d = distSeg(cx, cy, prev[0], prev[1], q[0], q[1]); if (d < bd) { bd = d; best = l.userData.id; } }
                prev = q;
            }
        }
    }
    return best;
}
let curT = 0, curState = '';
function setCursorFor(e) {                                    // a pointer over something you can select, a cross while a drawing tool is on (as on the 2D map)
    const now = performance.now(); if (now - curT < 70) return; curT = now; let c = '';
    if (drawTool() || lassoOn() || detailOn()) c = 'crosshair'; else if (P.places && AEH.selectPlace) { const b = catcher.getBoundingClientRect(); if (placeAt(e.clientX - b.left, e.clientY - b.top) != null) c = 'pointer'; }
    if (c !== curState) { curState = c; catcher.style.cursor = c; }
}
function onKey(e) {
    if (mode !== 'free' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const k = e.key, fe = Math.sin(goal.heading), fn = Math.cos(goal.heading); let used = true;
    if (e.shiftKey || k === 'PageUp' || k === 'PageDown') reanchor();
    const move = (f, r) => { const m = goal.range * 0.14 * Math.max(0.15, Math.sin(Math.max(0.2, goal.pitch)) + 0.35) / W.k; goal.tx += (fe * f + fn * r) * m; goal.ty += (fn * f - fe * r) * m; };
    if (e.shiftKey && k === 'ArrowLeft') goal.heading += 0.14; else if (e.shiftKey && k === 'ArrowRight') goal.heading -= 0.14;
    else if (e.shiftKey && k === 'ArrowUp') goal.pitch = clamp(goal.pitch + 0.1, 0.0005, 1.5); else if (e.shiftKey && k === 'ArrowDown') goal.pitch = clamp(goal.pitch - 0.1, 0.0005, 1.5);
    else if (k === 'ArrowUp') move(1, 0); else if (k === 'ArrowDown') move(-1, 0); else if (k === 'ArrowLeft') move(0, -1); else if (k === 'ArrowRight') move(0, 1);
    else if (k === '+' || k === '=') goal.range = clamp(goal.range * 0.8, MIN_RANGE, MAX_RANGE); else if (k === '-' || k === '_') goal.range = clamp(goal.range / 0.8, MIN_RANGE, MAX_RANGE);
    else if (k === 'PageUp') goal.pitch = clamp(goal.pitch + 0.1, 0.0005, 1.5); else if (k === 'PageDown') goal.pitch = clamp(goal.pitch - 0.1, 0.0005, 1.5);
    else if (k === 'Home') resetView(); else used = false;
    if (used) { e.preventDefault(); vel.x = vel.y = 0; userMoved(); pokeEggs(); dirty = true; }
}
// make the look-at point the ground under the screen centre without moving the camera (the pivot for turning and tilting)
function reanchor() {
    applyCameraFree(); const r = rayAt(0, 0), h = pickTerrain(r); if (!h) return;
    const dx = h.x - r.ox, dy = h.y - r.oy, dz = h.z - r.oz, hd = Math.hypot(dx, dz);
    cam.range = Math.max(MIN_RANGE, Math.hypot(dx, dy, dz)); cam.pitch = clamp(Math.atan2(hd, -dy), 0.0005, 1.5); if (hd > 1e-3) cam.heading = cam.heading + angDiff(cam.heading, Math.atan2(dx, -dz));
    cam.tx = m2wx(h.x); cam.ty = m2wz(h.z); cam.th = h.y / W.ex; snapGoal();
}
function resetView() { reanchor(); goal.heading = cam.heading + angDiff(cam.heading, 0); goal.pitch = 0.95; dirty = true; }

/* ---------- 2D map rotation (the compass rotates the Leaflet map) ----------
   The #map container is made a square big enough to cover the visible area and turned with CSS about its centre.
   Leaflet is told how to read the mouse, markers and labels are turned back upright, panning is done here. */
let bearing = 0, rotAnim = 0, panDrag = null, panSwallow = false, savedDragging = false;
/* Markers and tooltips are turned back upright by the CSS `rotate` property. That turn is applied AFTER Leaflet's own translate3d, so it also swung the translation round the origin and the markers drifted off their places
   (paths, which are drawn inside the map, were fine). The fix: the transform origin of such an element is set to the point that must stay put: its place on the map plus its anchor (a pin's tip) or its centre (a tooltip). */
function aeOrigin(el) {
    const p = el._leaflet_pos; if (!p || !el.classList) return; let ax = 0, ay = 0;
    if (el.classList.contains('leaflet-marker-icon')) { const ml = parseFloat(el.style.marginLeft), mt = parseFloat(el.style.marginTop); ax = isFinite(ml) ? -ml : 0; ay = isFinite(mt) ? -mt : 0; }
    else if (el.classList.contains('leaflet-tooltip')) { ax = el.offsetWidth / 2; ay = el.offsetHeight / 2; } else return;
    el.style.transformOrigin = (p.x + ax) + 'px ' + (p.y + ay) + 'px';
}
if (window.L && L.Marker && !L.Marker.prototype._aeOrigin) { const sp = L.Marker.prototype._setPos; L.Marker.prototype._aeOrigin = true; L.Marker.prototype._setPos = function () { const r = sp.apply(this, arguments); if (this._icon) aeOrigin(this._icon); return r; }; }
if (window.L && L.Tooltip && !L.Tooltip.prototype._aeOrigin) { const sp = L.Tooltip.prototype._setPosition; L.Tooltip.prototype._aeOrigin = true; L.Tooltip.prototype._setPosition = function () { const r = sp.apply(this, arguments); if (this._container) aeOrigin(this._container); return r; }; }
const attrEl = document.createElement('div'); attrEl.id = 'e3d-attr'; mapAreaEl.appendChild(attrEl);
const isRot = () => Math.abs(bearing) > 0.01;
function measureRot() {
    const insp = mapAreaEl.classList.contains('inspector-open') ? (parseFloat(getComputedStyle(mapAreaEl).getPropertyValue('--inspector-w')) || 0) : 0;
    const w = mapAreaEl.clientWidth - insp, h = mapAreaEl.clientHeight;
    mapAreaEl.style.setProperty('--rd', Math.ceil(Math.hypot(w, h)) + 'px'); mapAreaEl.style.setProperty('--rw', w + 'px');
}
function setBearing(deg) {
    const wasRot = isRot(); bearing = ((deg + 180) % 360 + 360) % 360 - 180; if (Math.abs(bearing) < 0.01) bearing = 0;
    const nowRot = isRot();
    if (nowRot !== wasRot) {
        if (nowRot) { try { map.eachLayer(l => { if (l._icon) aeOrigin(l._icon); if (l._tooltip && l._tooltip._container) aeOrigin(l._tooltip._container); }); } catch (e) { console.debug(e); } measureRot(); savedDragging = map.dragging.enabled(); map.dragging.disable(); attrEl.textContent = (document.querySelector('#map .leaflet-control-attribution') || {}).textContent || ''; }
        mapAreaEl.classList.toggle('e3d-rot', nowRot);
        if (!nowRot && savedDragging) map.dragging.enable();
        try { map.invalidateSize({ animate: false }); } catch (e) { console.debug(e); }
    }
    mapAreaEl.style.setProperty('--rot', bearing + 'deg'); updateCompass(); try { map.fire('move'); } catch (e) { console.debug(e); }
}
function animateBearing(to, ms, cb) {
    cancelAnimationFrame(rotAnim); const from = bearing, d = ((to - from + 540) % 360) - 180, t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); setBearing(from + d * e); if (k < 1) rotAnim = requestAnimationFrame(step); else { rotAnim = 0; if (cb) cb(); } };
    rotAnim = requestAnimationFrame(step);
}
const origMTC = map.mouseEventToContainerPoint.bind(map);
map.mouseEventToContainerPoint = function (e) {
    if (!isRot()) return origMTC(e);
    const el = map.getContainer(), r = el.getBoundingClientRect(), a = bearing * D2R, dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    return L.point(dx * Math.cos(a) + dy * Math.sin(a) + el.offsetWidth / 2, -dx * Math.sin(a) + dy * Math.cos(a) + el.offsetHeight / 2);
};
mapAreaEl.addEventListener('pointerdown', e => {                  // panning while rotated (Leaflet's own drag cannot know about the rotation)
    if (!isRot() || mode !== 'off' || e.button !== 0 || !e.target.closest || !e.target.closest('#map') || e.target.closest('.leaflet-marker-icon,.leaflet-control,.dt-rect')) return;
    panDrag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
}, true);
window.addEventListener('pointermove', e => {
    if (!panDrag || e.pointerId !== panDrag.id) return;
    const dx = e.clientX - panDrag.x, dy = e.clientY - panDrag.y;
    if (!panDrag.moved && Math.hypot(dx, dy) < 4) return;
    panDrag.moved = true; panDrag.x = e.clientX; panDrag.y = e.clientY; const a = bearing * D2R;
    map.panBy([-(dx * Math.cos(a) + dy * Math.sin(a)), -(-dx * Math.sin(a) + dy * Math.cos(a))], { animate: false });
});
window.addEventListener('pointerup', e => { if (panDrag && e.pointerId === panDrag.id) { if (panDrag.moved) { panSwallow = true; setTimeout(() => { panSwallow = false; }, 60); } panDrag = null; } });
mapAreaEl.addEventListener('click', e => { if (panSwallow) { e.stopPropagation(); e.preventDefault(); panSwallow = false; } }, true);
new ResizeObserver(() => { if (isRot()) { measureRot(); try { map.invalidateSize({ animate: false }); } catch (e) { console.debug(e); } } }).observe(mapAreaEl);
new MutationObserver(() => { if (isRot()) { measureRot(); try { map.invalidateSize({ animate: false }); } catch (e) { console.debug(e); } } }).observe(mapAreaEl, { attributes: true, attributeFilter: ['class'] });

/* ---------- controls wiring ---------- */
function freeOrWarn() { if (mode === 'free') return true; if (mode === 'flat') { setFree(); return true; } return false; }
/* ---------- view controls: the "2D_and_3D_leaflet_controls" skill (cube, Orbit, Fly, compass skins, zoom column, 2D/3D button) ----------
   The pasted code is the skill's own; only the camera maths (camMap, setDist, north, applyIn) is written for this engine's camera. */
function makeControls() {
const $ = s => cluster.querySelector(s.replace(/#(cmp|pad|vtog)\b/g, '#e3d-$1'));
let PF = {}; try { PF = JSON.parse(localStorage.getItem('ae.e3d.ctl') || '{}') || {}; } catch (e) { console.debug(e); }
const savePF = () => { try { localStorage.setItem('ae.e3d.ctl', JSON.stringify(PF)); } catch (e) { console.debug(e); } };
let mode2D = true, lm = null;
lm = {   // the 2D map as the skill's compass and zoom column see it: bearing = how far the map is turned clockwise
    getBearing: () => ((bearing % 360) + 360) % 360, setBearing: d => { if (mode !== 'off') return; cancelAnimationFrame(rotAnim); setBearing(d); },
    getMinZoom: () => { const v = map.getMinZoom(); return isFinite(v) ? v : 0; }, getMaxZoom: () => { const v = map.getMaxZoom(); return isFinite(v) ? v : 19; },
    getZoom: () => map.getZoom(), setZoom: (z, o) => map.setZoom(z, o)
};
let cubeObj = null, easeId = 0;
const camMap = (() => { const Ls = new Set(); let lb = -1, lp = -1, lastAnchor = 0;   // the 3D camera in the shape the cube expects (bearing = the way the camera looks)
    const anchor = () => { const t = performance.now(); if (t - lastAnchor > 400) reanchor(); lastAnchor = t; };
    const api = {
        getBearing: () => ((cam.heading / D2R) % 360 + 360) % 360, getPitch: () => cam.pitch / D2R, getMaxPitch: () => 1.5 / D2R,
        setBearing(b) { easeId++; anchor(); cam.heading = goal.heading = b * D2R; vel.x = vel.y = 0; dirty = true; },
        setPitch(p) { easeId++; anchor(); cam.pitch = goal.pitch = clamp(p * D2R, 0.0005, 1.5); dirty = true; },
        easeTo(o) { easeId++; reanchor(); lastAnchor = 0; if (o.bearing !== undefined) goal.heading = cam.heading + angDiff(cam.heading, o.bearing * D2R); if (o.pitch !== undefined) goal.pitch = clamp(o.pitch * D2R, 0.0005, 1.5); dirty = true; },
        on(t, f) { if (t === 'move') Ls.add(f); }, off(t, f) { Ls.delete(f); },
        tick() { if (!Ls.size) return; const b = api.getBearing(), p = api.getPitch(); if (Math.abs(b - lb) > .01 || Math.abs(p - lp) > .01) { lb = b; lp = p; Ls.forEach(f => f()); } }
    }; return api; })();
function createOrientationCube(map, host) {
  if (!document.getElementById('oc-css')) {
    const st = document.createElement('style'); st.id = 'oc-css';
    st.textContent = `
.oc-box{position:relative;width:146px;height:146px;perspective:420px;cursor:grab;touch-action:none;user-select:none}
.oc-cube{position:absolute;left:43px;top:43px;width:60px;height:60px;transform-style:preserve-3d}
.oc-face{position:absolute;width:60px;height:60px;display:grid;grid-template:12px 1fr 12px/12px 1fr 12px;backface-visibility:hidden;background:#d5d9df;border:1px solid #6c7686}
.oc-z{display:flex;align-items:center;justify-content:center;font:700 10px system-ui,sans-serif;color:#3a424e;cursor:pointer;box-shadow:inset 0 0 0 .5px rgba(80,90,105,.55)}
.oc-z.k,.oc-z.e{background:linear-gradient(135deg,#e6e9ee,#c4cad3)}
.oc-z.c{background:linear-gradient(135deg,#eef0f3,#cfd4db)}
.oc-z.hl{background:#8ab8f2!important;color:#102a4c}
.oc-f-s{transform:translateZ(30px)}.oc-f-n{transform:rotateY(180deg) translateZ(30px)}
.oc-f-e{transform:rotateY(90deg) translateZ(30px)}.oc-f-w{transform:rotateY(-90deg) translateZ(30px)}
.oc-f-t{transform:rotateX(90deg) translateZ(30px)}.oc-f-b{transform:rotateX(-90deg) translateZ(30px)}
.oc-ring{position:absolute;left:-35px;top:-35px;width:130px;height:130px;box-sizing:border-box;border-radius:50%;border:15px solid rgba(46,54,70,.88);transform:rotateX(90deg) translateZ(-30px);cursor:ew-resize}
.oc-ring b{position:absolute;width:20px;height:20px;margin:-10px;line-height:20px;text-align:center;font:800 16px system-ui,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000;cursor:pointer}
.oc-ring b:hover{color:#8ab8f2}
.oc-ring b:nth-of-type(1){left:50%;top:-8px}.oc-ring b:nth-of-type(2){left:calc(100% + 8px);top:50%}
.oc-ring b:nth-of-type(3){left:50%;top:calc(100% + 8px)}.oc-ring b:nth-of-type(4){left:-8px;top:50%}
.oc-ring i.oc-sec{position:absolute;inset:-15px;background:rgba(255,255,255,.1);cursor:pointer}
.oc-ring i.oc-sec:hover{background:rgba(138,184,242,.62)}`;
    document.head.appendChild(st);
  }
  const NB = {s:{n:'FRONT', up:'t', dn:'b', lf:'w', rt:'e'}, n:{n:'BACK', up:'t', dn:'b', lf:'e', rt:'w'}, e:{n:'RIGHT', up:'t', dn:'b', lf:'s', rt:'n'},
    w:{n:'LEFT', up:'t', dn:'b', lf:'n', rt:'s'}, t:{n:'TOP', up:'n', dn:'s', lf:'w', rt:'e'}, b:{n:'BOTTOM', up:'s', dn:'n', lf:'w', rt:'e'}};
  const FROM = {s:0, w:90, n:180, e:270};
  const box = document.createElement('div'), cube = document.createElement('div'), ring = document.createElement('div');
  box.className = 'oc-box'; cube.className = 'oc-cube'; ring.className = 'oc-ring';
  /* eight 45-degree sections on the ring (N, NE, E ...): a click on one eases the bearing to its centre. Each section is clipped to the band (clip-path), so only the band is clickable; the
     thin gaps between sections are the dividers. Skipped where clip-path: path() is not supported (the four letters still work). */
  if (window.CSS && CSS.supports && CSS.supports('clip-path', 'path("M0 0L1 1Z")')) {
    const R1 = 65, R0 = 50, CC = 65, pt = (r, a) => (CC + r * Math.sin(a * Math.PI / 180)).toFixed(1) + ' ' + (CC - r * Math.cos(a * Math.PI / 180)).toFixed(1);
    ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'].forEach((nm, k) => {
      const a0 = k * 45 - 22.5 + .9, a1 = k * 45 + 22.5 - .9, sec = document.createElement('i'); sec.className = 'oc-sec'; sec.dataset.b = k * 45; sec.title = nm;
      sec.style.clipPath = 'path("M' + pt(R1, a0) + 'A' + R1 + ' ' + R1 + ' 0 0 1 ' + pt(R1, a1) + 'L' + pt(R0, a1) + 'A' + R0 + ' ' + R0 + ' 0 0 0 ' + pt(R0, a0) + 'Z")'; ring.appendChild(sec);
    });
  }
  [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, b]) => { const l = document.createElement('b'); l.textContent = t; l.dataset.b = b; ring.appendChild(l); });
  cube.appendChild(ring);
  for (const f in NB) {
    const face = document.createElement('div'); face.className = 'oc-face oc-f-' + f;
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
      const set = [f]; if (r < 0) set.push(NB[f].up); if (r > 0) set.push(NB[f].dn); if (c < 0) set.push(NB[f].lf); if (c > 0) set.push(NB[f].rt);
      const z = document.createElement('div'); z.className = 'oc-z ' + (r === 0 && c === 0 ? 'c' : r === 0 || c === 0 ? 'e' : 'k');
      z.dataset.k = set.sort().join('');
      if (r === 0 && c === 0) z.textContent = NB[f].n; face.appendChild(z);
    }
    cube.appendChild(face);
  }
  box.appendChild(cube); host.appendChild(box);
  function viewFor(key) {
    if (key === 'b') return null;
    const side = [...key].filter(x => FROM[x] !== undefined); let bearing = map.getBearing();
    if (side.length) { let sx = 0, sy = 0; side.forEach(f => { sx += Math.sin(FROM[f] * Math.PI / 180); sy += Math.cos(FROM[f] * Math.PI / 180); }); bearing = (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360; }
    return [bearing, key.includes('t') ? (side.length ? 50 : 0) : 80];
  }
  const sync = () => { cube.style.transform = 'rotateX(' + (map.getPitch() - 90) + 'deg) rotateY(' + map.getBearing() + 'deg)'; };
  map.on('move', sync); sync();
  let st = null, moved = false, ringDrag = false;
  const hl = (k, on) => cube.querySelectorAll('.oc-z').forEach(z => { if (z.dataset.k === k) z.classList.toggle('hl', on); });
  box.addEventListener('mouseover', e => { const z = e.target.closest('.oc-z'); if (z) hl(z.dataset.k, true); });
  box.addEventListener('mouseout', e => { const z = e.target.closest('.oc-z'); if (z) hl(z.dataset.k, false); });
  box.addEventListener('pointerdown', e => { st = [e.clientX, e.clientY]; moved = false; ringDrag = !!e.target.closest('.oc-ring'); box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => {
    if (!st) return; const dx = e.clientX - st[0], dy = e.clientY - st[1]; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; if (!moved) return; st = [e.clientX, e.clientY];
    map.setBearing(map.getBearing() + dx * .6);
    if (!ringDrag) map.setPitch(Math.max(0, Math.min(map.getMaxPitch(), map.getPitch() - dy * .5)));
  });
  box.addEventListener('pointerup', e => {
    if (st && !moved) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (el && el.dataset.b !== undefined) map.easeTo({bearing:+el.dataset.b, duration:600});
      else if (el && el.classList.contains('oc-z')) { const v = viewFor(el.dataset.k); if (v) map.easeTo({bearing:v[0], pitch:Math.min(map.getMaxPitch(), v[1]), duration:650}); }
    }
    st = null;
  });
  return {destroy() { map.off('move', sync); box.remove(); }};
}
/* ---------- compass skins ---------- */
const P6=(a,r)=>[60+r*Math.sin(a*Math.PI/180),60-r*Math.cos(a*Math.PI/180)].map(v=>+v.toFixed(2));
const star=(n,R,r,f,s)=>{let d='';for(let i=0;i<2*n;i++){const [x,y]=P6(i*180/n,i%2?r:R);d+=(i?'L':'M')+x+' '+y}return '<path d="'+d+'Z" fill="'+f+'"'+(s?' stroke="'+s+'" stroke-width=".7"':'')+'/>'};
const tcks=(c,r1,r2,st,w)=>{let s='';for(let a=0;a<360;a+=st){const [x1,y1]=P6(a,r1),[x2,y2]=P6(a,r2);s+='<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"/>'}return '<g stroke="'+c+'" stroke-width="'+w+'">'+s+'</g>'};
const ltrs=(r,c,fs,so)=>[['N',0],['E',90],['S',180],['W',270]].map(([t,a])=>{const [x,y]=P6(a,r);return '<text x="'+x+'" y="'+y+'" text-anchor="middle" dominant-baseline="central" font-family="system-ui,sans-serif" font-weight="700" font-size="'+fs+'" fill="'+c+'"'+(so?' stroke="'+so+'" stroke-width="1.5" paint-order="stroke"':'')+'>'+t+'</text>'}).join('');
const cc=(r,f,s,w)=>'<circle cx="60" cy="60" r="'+r+'" fill="'+f+'"'+(s?' stroke="'+s+'" stroke-width="'+w+'"':'')+'/>';
const arcs=(r,c,w)=>[0,1,2,3].map(q=>{const [a,b]=P6(q*90+16,r),[x,y]=P6(q*90+74,r);return '<path d="M'+a+' '+b+'A'+r+' '+r+' 0 0 1 '+x+' '+y+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round"/>'}).join('');
const dia=(t,b)=>'<path d="M60 14L67 60H53Z" fill="'+t+'"/><path d="M60 106L67 60H53Z" fill="'+b+'"/>';
let CID=0;const CSK=[['classic','Classic'],['slate','Slate'],['rings','Rings'],['brass','Brass'],['silver','Silver']],CMODES=[['needle','Needle'],['dial','Dial']],LEGACY={needle:['slate','needle'],brassn:['brass','needle']};
const FACE='<rect x="59" y="2" width="2" height="8" fill="#e8453c"/>',BTIP='<path d="M57 1h6l-3 5z" fill="#e8453c"/>',hub=(f,s)=>cc(4,f,s,1);
/* every skin has two modes: 'needle' = fixed dial, the needle turns; 'dial' = the dial turns under a fixed marker, no needle */
function cmpPrefs(){let k=PF.compass||'classic',m=PF.cmode;if(LEGACY[k]){m=m||LEGACY[k][1];k=LEGACY[k][0]}if(!CSK.some(c=>c[0]===k))k='classic';return[k,m==='dial'?'dial':'needle']}
function compassSVG(k,m){const N=m!=='dial';let fx='',dl='',nd='',tp='';
  if(k==='classic'){fx='<circle cx="60" cy="60" r="58" fill="#fff" fill-opacity=".92" stroke="#c9ccd1" stroke-width="2"/>';dl=tcks('#9aa0a6',57,51,45,2)+(N?'':ltrs(42,'#6b7078',12));
    nd=N?'<g transform="scale(2.5)"><path d="M24 6.5L30 24H18Z" fill="#e8453c"/><path d="M24 41.5L30 24H18Z" fill="#b6bac0"/><circle cx="24" cy="24" r="2.2" fill="#fff" stroke="#8a8f96"/><text x="24" y="19.2" text-anchor="middle" font-family="system-ui,sans-serif" font-size="6.5" font-weight="800" fill="#fff">N</text></g>':'';tp=N?'':FACE}
  else if(k==='slate'){fx=cc(58,'#2b3440','#8d939c',3)+cc(52,'#222a34');
    dl=tcks('#9aa4b0',49,53,5,.7)+(N?cc(33,'none','#6f7886',.8)+star(8,31,7,'#59636f'):tcks('#c5ccd5',47,53,45,1.5)+cc(33,'none','#7d8794',.8)+star(8,31,7,'#8c96a3'))+ltrs(41,'#e6e9ee',11);
    nd=N?dia('#e8453c','#f1f3f5')+cc(3.5,'#fff','#8a8f96',1):'';tp=FACE}
  else if(k==='rings'){fx=cc(58,'#f3f5f7','#d5dae0',1);dl=arcs(52,'#3f6592',2.4)+arcs(40,'#3f6592',2)+ltrs(52,'#5c6f87',12)+star(8,34,9,'#6f84a0')+star(4,28,7,'#d9b36c')+(N?'':cc(6,'#fff','#d5dae0',1)+cc(3,'#d9b36c'));
    nd=N?dia('#3f6592','#d9b36c')+hub('#fff','#8a93a0'):'';tp=N?'':FACE}
  else if(k==='brass'){fx=cc(58,'#1d2733','#b08d4a',3)+cc(47,'none','#7a5f2c',.8);dl=star(16,44,14,'#c9a35a','#7a5f2c')+cc(26,'none','#3f7cc0',1.5)+star(8,36,10,'#2f5f96')+ltrs(51,'#e6e9ee',9)+(N?'':cc(8,'#c9a35a','#7a5f2c',1.2)+cc(3,'#7a5f2c'));
    nd=N?'<path d="M60 14L67 60H53Z" fill="#c8402f" stroke="#5a1a12" stroke-width=".9"/><path d="M60 106L67 60H53Z" fill="#c9a35a" stroke="#7a5f2c" stroke-width=".9"/>'+hub('#c9a35a','#7a5f2c'):'';tp=BTIP}
  else{const u='s'+(++CID),G=(id,x2,y2,stops,ex)=>'<'+(ex||'linearGradient')+' id="'+u+id+'" '+(ex?'cx=".38" cy=".3" r=".9"':'x1="0" y1="0" x2="'+x2+'" y2="'+y2+'"')+'>'+stops.map(([o,c])=>'<stop offset="'+o+'" stop-color="'+c+'"/>').join('')+'</'+(ex||'linearGradient')+'>';
    const defs='<defs>'+G('b',1,1,[[0,'#fbfcfd'],[.35,'#9aa4af'],[.6,'#e4e8ed'],[1,'#6e7884']])+G('f',0,0,[[0,'#6f879c'],[.6,'#3f5468'],[1,'#27384a']],'radialGradient')+G('n',1,0,[[0,'#8d99a6'],[.5,'#ffffff'],[1,'#8d99a6']])+G('r',1,0,[[0,'#b3261c'],[.5,'#ff7a6b'],[1,'#b3261c']])+G('h',0,0,[[0,'#ffffff'],[1,'#7d8793']],'radialGradient')+'<filter id="'+u+'s" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="1.3" stdDeviation="1.3" flood-color="#000" flood-opacity=".6"/></filter></defs>';
    const hb=cc(6,'url(#'+u+'h)','#4b5662',.9)+cc(2.2,'#3a4552');
    fx=defs+cc(59,'url(#'+u+'b)')+cc(51.5,'#16202b')+cc(50,'url(#'+u+'f)');
    dl=tcks('#e8eef5',44.5,48.5,10,.9)+tcks('#ffffff',42,48.5,90,1.7)+cc(34,'none','#cfd9e4',.8)+star(8,34,6,'rgba(220,230,240,.18)','#d3dde8')+star(4,24,5,'rgba(255,255,255,.14)','#eef3f8')+ltrs(40,'#ffffff',10,'#16202b');
    nd=N?'<g filter="url(#'+u+'s)"><path d="M60 15L65.5 60L60 105L54.5 60Z" fill="url(#'+u+'n)" stroke="#4d5966" stroke-width=".7"/><path d="M60 15L65.5 60H54.5Z" fill="url(#'+u+'r)" stroke="#7a1a14" stroke-width=".5"/></g>'+hb:'';
    tp='<path d="M60 11l4.4 9.5h-8.8z" fill="url(#'+u+'r)" stroke="#7a1a14" stroke-width=".5"/>'+(N?'':hb)+'<ellipse cx="44" cy="30" rx="30" ry="14" fill="#fff" opacity=".09" transform="rotate(-30 44 30)"/>'}
  return '<svg viewBox="0 0 120 120" aria-hidden="true"><g>'+fx+'</g><g class="dial" style="transform-origin:60px 60px">'+dl+'</g><g class="nd" style="transform-origin:60px 60px">'+nd+'</g><g>'+tp+'</g></svg>'}
function cmpUpdate(deg){const b=$('#cmp'),n=b.querySelector('.nd'),d=b.querySelector('.dial'),t='rotate('+deg+'deg)';if(b.dataset.cm==='dial'){if(d)d.style.transform=t;if(n)n.style.transform=''}else{if(n)n.style.transform=t;if(d)d.style.transform=''}}
function mountCompass(){const b=$('#cmp'),[k,m]=cmpPrefs();b.dataset.sk=k;b.dataset.cm=m;b.innerHTML=compassSVG(k,m);cmpUpdate(lm&&lm.getBearing?lm.getBearing():0)}
function northTween(){const b0=lm.getBearing(),d=((0-b0+540)%360)-180,t0=performance.now(),s=n=>{const k=Math.min(1,(n-t0)/400);lm.setBearing(((b0+d*k)%360+360)%360);if(k<1)requestAnimationFrame(s)};requestAnimationFrame(s)}
(()=>{const b=$('#cmp');let st=null;const ang=e=>{const r=b.getBoundingClientRect();return Math.atan2(e.clientX-r.left-r.width/2,-(e.clientY-r.top-r.height/2))*180/Math.PI};
  b.addEventListener('pointerdown',e=>{if(!lm||!lm.setBearing)return;st={a:ang(e),b:lm.getBearing(),x:e.clientX,y:e.clientY,m:false};b.setPointerCapture(e.pointerId)});
  b.addEventListener('pointermove',e=>{if(!st)return;if(!st.m&&Math.hypot(e.clientX-st.x,e.clientY-st.y)>4)st.m=true;if(st.m)lm.setBearing(((st.b+ang(e)-st.a)%360+360)%360)});
  b.addEventListener('pointerup',()=>{if(st&&!st.m)northTween();st=null})})();
/* ---------- view cube styles (1.29.0, leaflet-2d-3d-view-controls v3, pasted from the skill) ---------- */

/* ---------- cube styles (v2): a registry. make(map, host) draws the cube into host, drives the map through camMap (easeTo, setBearing, setPitch) and returns { destroy() } ---------- */
/* Colours come from the app: the CSS variables --card, --ink, --line, --acc, --onacc on the host (or an ancestor). In Andrew's Earth the control cluster maps them onto the app tokens, so every style follows the light and dark themes and the app accent. */
const CUBES = {};
function cssHex(host, name, fb) {   // any CSS colour (var(), color-mix(), rgb(), names) to #rrggbb through a canvas
  const v = getComputedStyle(host).getPropertyValue(name).trim() || fb, c = document.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d'); x.fillStyle = fb; x.fillStyle = v; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data;
  return '#' + [d[0], d[1], d[2]].map(n => n.toString(16).padStart(2, '0')).join('');
}
function cubeTheme(host) {
  const t = { card: cssHex(host, '--card', '#ffffff'), ink: cssHex(host, '--ink', '#1d2127'), line: cssHex(host, '--line', '#d5d9df'), acc: cssHex(host, '--acc', '#d9232e'), onacc: cssHex(host, '--onacc', '#ffffff') };
  t.hot = '#' + new THREE.Color(t.acc).lerp(new THREE.Color('#ffffff'), .45).getHexString(); return t;
}
function onThemeChange(cb) {   // theme switch (data-theme / class on <html>, or the system colour scheme): repaint
  const mo = new MutationObserver(cb); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  const mq = matchMedia('(prefers-color-scheme:dark)'); mq.addEventListener && mq.addEventListener('change', cb);
  return () => { mo.disconnect(); mq.removeEventListener && mq.removeEventListener('change', cb); };
}
/* A click zone is [x, y, s]: x east+ (-1 west), y up+ (-1 down), s south+ (-1 north). One non-zero = a face, two = an edge, three = a corner. Camera bearing 0 = camera south of the target. */
function zoneView(zn) {
  const x = zn[0], y = zn[1], s = zn[2];
  if (!x && !s) return y > 0 ? { bearing: null, pitch: 0 } : null;   // top keeps the bearing; the bottom has no view
  return { bearing: (Math.atan2(-x, s) * 180 / Math.PI + 360) % 360, pitch: y > 0 ? 50 : 80 };
}
function goZone(map, zn) { const v = zoneView(zn); if (v) map.easeTo({ bearing: v.bearing == null ? map.getBearing() : v.bearing, pitch: Math.min(map.getMaxPitch(), v.pitch), duration: 650 }); }
function goSide(map, angle) { map.easeTo({ bearing: (360 - angle) % 360, duration: 600 }); }   // angle = the compass side you look FROM: 0 south, 90 east, 180 north, 270 west
const zoneName = zn => [zn[1] > 0 ? 'TOP' : zn[1] < 0 ? 'BOTTOM' : '', [zn[2] > 0 ? 'SOUTH' : zn[2] < 0 ? 'NORTH' : '', zn[0] > 0 ? 'EAST' : zn[0] < 0 ? 'WEST' : ''].filter(Boolean).join('-')].filter(Boolean).join(' · ');
const SIDES = ['SOUTH', 'SOUTH-EAST', 'EAST', 'NORTH-EAST', 'NORTH', 'NORTH-WEST', 'WEST', 'SOUTH-WEST'];   // eight ring segments, i * 45 degrees
function camInverse(map, q) {   // the rotation of the map camera, inverted: turns a mini cube so it shows what the camera sees
  const th = -map.getBearing() * Math.PI / 180, ph = Math.max(.02, map.getPitch() * Math.PI / 180);
  const p = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, ph, th));
  return q.setFromRotationMatrix(new THREE.Matrix4().lookAt(p, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))).invert();
}
function dragMap(map, dx, dy, ringOnly) { map.setBearing(map.getBearing() + dx * .6); if (!ringOnly) map.setPitch(Math.max(0, Math.min(map.getMaxPitch(), map.getPitch() - dy * .5))); }
function homeView(map) { map.easeTo({ bearing: 0, pitch: Math.min(map.getMaxPitch(), 50), duration: 650 }); }
function isoView(map) { map.easeTo({ bearing: 315, pitch: Math.min(map.getMaxPitch(), 55), duration: 650 }); }   // from the south-east, raised

/* style 1: the CAD cube (createOrientationCube, pasted above) */
CUBES.cad = { label: 'CAD cube', make: (map, host) => createOrientationCube(map, host) };

/* styles 2 and 3: WebGL mini scene. 'model' = flat colours, name labels, glow on the zone under the pointer, label under the cube, arrow keys.
   'showroom' = lit faces with a small second line, ISO and HOME buttons, a name tooltip. Both: 26 click zones (6 faces, 12 edges, 8 corners) and an 8-segment clickable compass ring. */
function webglCube(map, host, kind) {
  const showroom = kind === 'showroom', W = showroom ? 150 : 132, H = showroom ? 141 : 126, SIZE = 1.45, RY = -.82, GAP = .05;
  const wrap = document.createElement('div'); wrap.className = 'cv-wrap'; wrap.style.cssText = 'position:relative;width:' + W + 'px;display:flex;flex-direction:column;align-items:center;gap:3px';
  const canvas = document.createElement('canvas'); canvas.tabIndex = 0; canvas.style.cssText = 'display:block;width:' + W + 'px;height:' + H + 'px;cursor:grab;touch-action:none;outline-offset:2px';   // explicit CSS size: setSize(w,h,false) leaves it at the pixel size
  canvas.setAttribute('aria-label', 'View cube. Click a face, edge, corner or ring segment to look from there. Drag or use the arrow keys to turn the map.');
  const label = document.createElement('div'); label.style.cssText = 'font:700 10px system-ui,sans-serif;letter-spacing:.06em;min-height:13px;padding:1px 7px;border-radius:5px'; label.setAttribute('aria-live', 'polite');
  wrap.appendChild(canvas); wrap.appendChild(label);
  if (showroom) {
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:4px;width:' + (W - 20) + 'px';
    [['ISO', 'Isometric 3/4 view', () => isoView(map)], ['HOME', 'Reset the view', () => homeView(map)]].forEach(([t, ti, f]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cv-mini'; b.textContent = t; b.title = ti; b.onclick = f; bar.appendChild(b); });
    wrap.appendChild(bar);
  }
  host.appendChild(wrap);
  if (!document.getElementById('cv-css')) { const st = document.createElement('style'); st.id = 'cv-css'; st.textContent = '.cv-mini{flex:1;padding:3px 4px;border-radius:6px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:700 9.5px system-ui,sans-serif;letter-spacing:.06em;cursor:pointer}.cv-mini:hover{background:var(--acc);border-color:var(--acc);color:var(--onacc)}'; document.head.appendChild(st); }
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(W, H, false);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, W / H, .1, 20), pivot = new THREE.Group(); cam.position.z = 5.5; scene.add(pivot);
  if (showroom) { scene.add(new THREE.AmbientLight('#ffffff', .95)); const d = new THREE.DirectionalLight('#ffffff', 1.1); d.position.set(3, 5, 4); scene.add(d); }
  const FACES = [['EAST', 'RIGHT'], ['WEST', 'LEFT'], ['TOP', 'PLAN'], ['BOTTOM', ''], ['SOUTH', 'FRONT'], ['NORTH', 'BACK']];   // BoxGeometry material order: +x -x +y -y +z -z
  const mats = FACES.map(() => showroom ? new THREE.MeshStandardMaterial({ roughness: .4 }) : new THREE.MeshBasicMaterial()), texs = [];
  const cube = new THREE.Mesh(new THREE.BoxGeometry(SIZE, SIZE, SIZE), mats);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: .55, depthWrite: false })); glow.visible = false; glow.renderOrder = 3; pivot.add(cube, glow);
  const ringG = new THREE.Group(); ringG.rotation.x = -Math.PI / 2; ringG.position.y = RY; pivot.add(ringG);
  const segs = SIDES.map((name, i) => {   // ring angle t maps to world (cos t, 0, -sin t): a side seen from angle a sits at t = a - 90 degrees
    const m = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.34, 8, 1, i * Math.PI / 4 - Math.PI / 2 - Math.PI / 8 + GAP / 2, Math.PI / 4 - GAP), new THREE.MeshBasicMaterial({ transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false }));
    m.userData = { name, angle: i * 45 }; m.renderOrder = 1; ringG.add(m); return m;
  });
  const letters = [['S', 0], ['E', 90], ['N', 180], ['W', 270]].map(([ch, a]) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); sp.userData.ch = ch; sp.scale.set(.34, .34, 1); sp.renderOrder = 2; sp.position.set(Math.sin(a * Math.PI / 180) * 1.2, RY, Math.cos(a * Math.PI / 180) * 1.2); pivot.add(sp); return sp; });
  let th = cubeTheme(host);
  function paint() {   // faces, ring, letters, label: all from the app theme
    th = cubeTheme(host); texs.splice(0).forEach(t => t.dispose());
    FACES.forEach(([name, sub], i) => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
      x.fillStyle = name === 'NORTH' ? '#' + new THREE.Color(th.card).lerp(new THREE.Color(th.acc), .28).getHexString() : th.card; x.fillRect(0, 0, 256, 256);   // the north face is tinted so you can tell which way is north
      x.strokeStyle = th.acc; x.lineWidth = 10; x.strokeRect(8, 8, 240, 240);
      x.fillStyle = th.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold ' + (name.length > 5 ? 42 : 54) + 'px system-ui,sans-serif'; x.fillText(name, 128, sub && showroom ? 118 : 130);
      if (showroom && sub) { x.fillStyle = th.acc; x.font = 'bold 22px system-ui,sans-serif'; x.fillText(sub, 128, 184); }
      const t = new THREE.CanvasTexture(c); texs.push(t); mats[i].map = t; mats[i].needsUpdate = true;
    });
    glow.material.color.set(th.acc);
    segs.forEach(m => m.material.color.set(th.acc));
    letters.forEach(sp => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.font = 'bold 44px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 6; x.strokeStyle = th.card; x.strokeText(sp.userData.ch, 32, 34); x.fillStyle = sp.userData.ch === 'N' ? th.acc : th.ink; x.fillText(sp.userData.ch, 32, 34);
      const t = new THREE.CanvasTexture(c); texs.push(t); sp.material.map = t; sp.material.needsUpdate = true;
    });
    label.style.color = th.acc; label.style.background = showroom ? th.card : 'transparent';
    draw();
  }
  const q = new THREE.Quaternion();
  function draw() { pivot.quaternion.copy(camInverse(map, q)); pivot.updateMatrixWorld(true); gl.render(scene, cam); }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {   // { zone:[x,y,s] } for a face, edge or corner, { seg } for a ring segment, or null
    const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects([cube, ...segs])[0]; if (!hit) return null; if (hit.object !== cube) return { seg: hit.object };
    const l = cube.worldToLocal(hit.point.clone()); return { zone: [l.x, l.y, l.z].map(v => Math.abs(v) > SIZE * .3 ? Math.sign(v) : 0) };   // local z points south
  }
  function hover(p) {
    const zn = p && p.zone; glow.visible = !!zn;
    segs.forEach(m => { const on = !!p && p.seg === m; m.material.opacity = on ? .85 : .3; m.material.color.set(on ? th.hot : th.acc); });
    label.textContent = zn ? zoneName(zn) : p && p.seg ? p.seg.userData.name : ''; canvas.style.cursor = p ? 'pointer' : 'grab';
    if (zn) { glow.position.set(...zn.map(v => v * SIZE * .4)); glow.scale.set(...zn.map(v => v ? SIZE * .22 : SIZE * .58)); }
    gl.render(scene, cam);
  }
  let last = null, moved = false, onRing = false;
  canvas.onpointerdown = e => { last = [e.clientX, e.clientY]; moved = false; onRing = !!(pick(e) || {}).seg; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => { if (!last) return hover(pick(e)); const dx = e.clientX - last[0], dy = e.clientY - last[1]; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; last = [e.clientX, e.clientY]; hover(null); dragMap(map, dx, dy, onRing); };
  canvas.onpointerup = e => { const p = !moved && pick(e); if (last && p) { if (p.seg) goSide(map, p.seg.userData.angle); else goZone(map, p.zone); } last = null; };
  canvas.onpointercancel = () => { last = null; }; canvas.onpointerleave = () => hover(null);
  canvas.onkeydown = e => { const k = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); dragMap(map, k[0], k[1], false); } };
  map.on('move', draw); const offTheme = onThemeChange(paint); paint();
  const proj = v => { const p = v.clone().applyMatrix4(pivot.matrixWorld).project(cam), r = canvas.getBoundingClientRect(); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; };
  return {
    destroy() { map.off('move', draw); offTheme(); texs.forEach(t => t.dispose()); segs.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); gl.dispose(); gl.forceContextLoss(); wrap.remove(); },
    at: zn => proj(new THREE.Vector3(zn[0] * SIZE / 2, zn[1] * SIZE / 2, zn[2] * SIZE / 2)),   // screen position of a zone (for tests)
    atSide: i => proj(new THREE.Vector3(Math.sin(i * Math.PI / 4) * 1.23, RY, Math.cos(i * Math.PI / 4) * 1.23))
  };
}
CUBES.model = { label: 'Model cube', make: (map, host) => webglCube(map, host, 'model') };
CUBES.showroom = { label: 'Showroom cube', make: (map, host) => webglCube(map, host, 'showroom') };

/* style 4: the glass dock. CSS 3D faces (no second WebGL context), N/E/S/W chips on a dashed ring, HOME and ISO buttons, a caption. Faces and chips are clickable; drag the stage to turn the map. */
CUBES.glass = { label: 'Glass dock cube', make(map, host) {
  if (!document.getElementById('gc-css')) { const st = document.createElement('style'); st.id = 'gc-css'; st.textContent = `
.gc-dock{position:relative;width:124px;height:138px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:14px;border:1px solid color-mix(in srgb,var(--acc) 30%,var(--line));background:color-mix(in srgb,var(--card) 86%,transparent);backdrop-filter:blur(14px);box-shadow:0 10px 28px rgba(0,0,0,.35);user-select:none}
.gc-home,.gc-iso{position:absolute;top:7px;height:24px;border-radius:7px;border:1px solid color-mix(in srgb,var(--acc) 35%,var(--line));background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.gc-home{left:7px;width:24px}.gc-iso{right:7px;padding:0 6px;font:700 9.5px system-ui,sans-serif;letter-spacing:.04em}
.gc-home:hover,.gc-iso:hover{background:var(--acc);border-color:var(--acc);color:var(--onacc)}
.gc-stage{position:relative;width:92px;height:92px;margin-top:14px;perspective:360px;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none}
.gc-ring{position:absolute;inset:3px;border-radius:50%;border:1px dashed color-mix(in srgb,var(--acc) 45%,transparent);pointer-events:none}
.gc-chip{position:absolute;z-index:4;padding:1px 4px;border-radius:4px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:800 9px/1.1 system-ui,sans-serif;letter-spacing:.05em;cursor:pointer}
.gc-chip:hover{background:var(--acc);border-color:var(--acc);color:var(--onacc)}.gc-n{top:-2px;left:50%;transform:translateX(-50%);color:var(--acc)}.gc-s{bottom:-2px;left:50%;transform:translateX(-50%)}.gc-e{right:-3px;top:50%;transform:translateY(-50%)}.gc-w{left:-3px;top:50%;transform:translateY(-50%)}
.gc-cube{width:52px;height:52px;position:relative;transform-style:preserve-3d;will-change:transform}
.gc-face{position:absolute;width:52px;height:52px;display:flex;align-items:center;justify-content:center;font:800 9px system-ui,sans-serif;letter-spacing:.06em;color:var(--ink);background:linear-gradient(145deg,color-mix(in srgb,var(--card) 90%,var(--acc)),var(--card));border:1px solid color-mix(in srgb,var(--acc) 50%,var(--line));box-shadow:inset 0 0 10px color-mix(in srgb,var(--acc) 14%,transparent);backface-visibility:visible;cursor:pointer}
.gc-face:hover{background:var(--acc);border-color:var(--acc);color:var(--onacc)}
.gc-f-s{transform:rotateY(0) translateZ(26px)}.gc-f-n{transform:rotateY(180deg) translateZ(26px);color:var(--acc)}.gc-f-e{transform:rotateY(90deg) translateZ(26px)}.gc-f-w{transform:rotateY(-90deg) translateZ(26px)}.gc-f-t{transform:rotateX(90deg) translateZ(26px)}.gc-f-b{transform:rotateX(-90deg) translateZ(26px)}
.gc-cap{font:700 9px system-ui,sans-serif;letter-spacing:.05em;color:var(--ink);opacity:.6;margin-top:3px}`; document.head.appendChild(st); }
  const dock = document.createElement('div'); dock.className = 'gc-dock';
  dock.innerHTML = '<button type="button" class="gc-home" title="Reset the view" aria-label="Reset the view"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></button>'
    + '<button type="button" class="gc-iso" title="Isometric 3/4 view">ISO</button><div class="gc-stage" title="Click a face to look from it, drag to turn the map"><div class="gc-ring"></div>'
    + '<span class="gc-chip gc-n" data-a="180" title="Look from the north">N</span><span class="gc-chip gc-e" data-a="90" title="Look from the east">E</span><span class="gc-chip gc-s" data-a="0" title="Look from the south">S</span><span class="gc-chip gc-w" data-a="270" title="Look from the west">W</span>'
    + '<div class="gc-cube">' + [['s', 'SOUTH', '0,0,1'], ['n', 'NORTH', '0,0,-1'], ['e', 'EAST', '1,0,0'], ['w', 'WEST', '-1,0,0'], ['t', 'TOP', '0,1,0'], ['b', 'LOW', '0,-1,0']].map(f => '<div class="gc-face gc-f-' + f[0] + '" data-z="' + f[2] + '">' + f[1] + '</div>').join('') + '</div></div><div class="gc-cap">VIEW CUBE</div>';
  host.appendChild(dock);
  const cube = dock.querySelector('.gc-cube'), stage = dock.querySelector('.gc-stage');
  dock.querySelector('.gc-home').onclick = () => homeView(map); dock.querySelector('.gc-iso').onclick = () => isoView(map);
  const sync = () => { cube.style.transform = 'rotateX(' + (map.getPitch() - 90) + 'deg) rotateY(' + map.getBearing() + 'deg)'; }; map.on('move', sync); sync();
  let last = null, moved = false;
  stage.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; moved = false; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', e => { if (!last) return; const dx = e.clientX - last[0], dy = e.clientY - last[1]; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; last = [e.clientX, e.clientY]; dragMap(map, dx, dy, false); });
  stage.addEventListener('pointerup', e => {
    if (last && !moved) { const el = document.elementFromPoint(e.clientX, e.clientY);
      if (el && el.dataset.a !== undefined) goSide(map, +el.dataset.a); else if (el && el.dataset.z) goZone(map, el.dataset.z.split(',').map(Number)); }
    last = null; });
  return { destroy() { map.off('move', sync); dock.remove(); } };
} };
function makeCube(map, host) { const c = CUBES[PF.cube] || CUBES.cad; return c.make(map, host); }   // PF.cube = cad | model | showroom | glass (Settings > Controls > View cube)


/* ---------- 3D controls ---------- */
const IN={lx:0,ly:0,mx:0,my:0,zoom:0},MODES=['cube','earth','drone','off'],NAMES={cube:'View cube',earth:'Orbit',drone:'Fly',bar:'Buttons',off:'Mouse only'};
let ctlMode=PF.ctl||'cube',padSync=[];if(!MODES.includes(ctlMode))ctlMode='cube';
const SV='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',EYE=SV+'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>',HAND=SV+'<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';
function setDist(d){goal.range=clamp(d,MIN_RANGE,MAX_RANGE);vel.x=vel.y=0;dirty=true}
function north(){camMap.easeTo({bearing:0,duration:400})}
function stick(kind){const e=document.createElement('div'),kx=kind==='look'?'l':'m';e.className='stk';e.title=kind==='look'?(ctlMode==='drone'?'Look around':'Rotate and tilt'):(ctlMode==='drone'?'Fly':'Pan');
  e.innerHTML='<i class=u>▲</i><i class=d>▼</i><i class=l>◀</i><i class=r>▶</i><div class=knob>'+(kind==='look'?EYE:HAND)+'</div>';
  const kn=e.querySelector('.knob');let id=null;
  const set=ev=>{const r=e.getBoundingClientRect();let dx=(ev.clientX-r.left-r.width/2)/(r.width/2-14),dy=(ev.clientY-r.top-r.height/2)/(r.height/2-14);const m=Math.hypot(dx,dy);if(m>1){dx/=m;dy/=m}kn.style.transform='translate('+dx*22+'px,'+dy*22+'px)';IN[kx+'x']=dx;IN[kx+'y']=-dy};
  const end=()=>{id=null;kn.style.transform='';IN[kx+'x']=0;IN[kx+'y']=0};
  e.onpointerdown=ev=>{id=ev.pointerId;e.setPointerCapture(id);set(ev)};e.onpointermove=ev=>{if(id===ev.pointerId)set(ev)};e.onpointerup=e.onpointercancel=end;return e}
function zoomCol(){const w=document.createElement('div');w.className='zv-'+(ctlMode==='cube'?'classic':'orbit');w.style.cssText='display:flex;flex-direction:column;align-items:center;gap:6px';
  
  const LO=Math.log(MIN_RANGE),HI=Math.log(MAX_RANGE),zr=()=>[lm.getMinZoom(),lm.getMaxZoom()],
    frac=()=>{if(mode2D&&lm){const [a,b]=zr();return Math.max(0,Math.min(1,1-(lm.getZoom()-a)/(b-a)))}return Math.max(0,Math.min(1,(Math.log(goal.range)-LO)/(HI-LO)))},
    setF=f=>{if(mode2D&&lm){const [a,b]=zr();lm.setZoom(a+(1-f)*(b-a),{animate:false});return}easeId++;setDist(Math.exp(LO+f*(HI-LO)))};
  const hold=(b,z)=>{b.onpointerdown=()=>{easeId++;IN.zoom=z};b.onpointerup=b.onpointerleave=()=>IN.zoom=0},mk=(c,ti)=>{const b=document.createElement('button');b.className='zb '+c;b.title=ti;return b};
  const up=mk('p','Zoom in'),dn=mk('m','Zoom out'),zs=document.createElement('div');zs.className='zs';zs.innerHTML='<div class=th></div>';const th=zs.firstChild;let drag=false;
  const place=()=>{th.style.top=frac()*(zs.clientHeight-24)+'px'},setD=ev=>{const r=zs.getBoundingClientRect();setF(Math.max(0,Math.min(1,(ev.clientY-r.top-12)/(r.height-24))));place()};
  zs.onpointerdown=ev=>{drag=true;zs.setPointerCapture(ev.pointerId);setD(ev)};zs.onpointermove=ev=>drag&&setD(ev);zs.onpointerup=()=>drag=false;hold(up,-1);hold(dn,1);w.append(up,zs,dn);padSync.push(place);return w}
function barPad(){const g=document.createElement('div');g.className='bar';
  [['↺','lx',-1,'Rotate left'],['↑','my',1,'Move forward'],['↻','lx',1,'Rotate right'],['←','mx',-1,'Pan left'],['N',0,0,'Face north'],['→','mx',1,'Pan right'],['⇡','ly',1,'Tilt up'],['↓','my',-1,'Move back'],['⇣','ly',-1,'Tilt down'],['+','zoom',-1,'Zoom in'],['',0,0,''],['−','zoom',1,'Zoom out']].forEach(([t,k,v,tt])=>{
    const b=document.createElement('button');b.textContent=t;b.title=tt;if(!tt)b.style.visibility='hidden';
    if(k){b.onpointerdown=()=>IN[k]=v;b.onpointerup=b.onpointerleave=()=>IN[k]=0}else b.onclick=north;g.appendChild(b)});return g}
function buildPad(){const p=$('#pad');if(cubeObj){cubeObj.destroy();cubeObj=null}p.innerHTML='';padSync=[];p.hidden=ctlMode==='off';Object.keys(IN).forEach(k=>IN[k]=0);p.className='';const rw=document.createElement('div');rw.className='padrow';if(mode2D){p.appendChild(rw);rw.appendChild(zoomCol());return}if(ctlMode!=='off')p.appendChild(rw)
  if(ctlMode==='bar'){p.appendChild(barPad());return}if(ctlMode==='off')return;
  if(ctlMode==='cube'){const h=document.createElement('div');rw.appendChild(h);cubeObj=makeCube(camMap,h);rw.appendChild(zoomCol());return}
  const ring=document.createElement('div');ring.className='ring';ring.innerHTML='<div class=n><b title="Face north">N</b></div>';ring.appendChild(stick('look'));
  const nb=ring.querySelector('b'),nn=ring.querySelector('.n');nb.onclick=north;padSync.push(()=>nn.style.transform='rotate('+(-cam.heading)+'rad)');
  rw.append(ring,stick('move'),zoomCol())}
const syncPad=()=>padSync.forEach(f=>f());

let zAcc = null, lookOn = false;
function applyIn(dt) {
    if (mode2D) { if (IN.zoom && mode !== 'free') { if (zAcc == null) zAcc = map.getZoom(); zAcc = clamp(zAcc - IN.zoom * dt * 1.6, lm.getMinZoom(), lm.getMaxZoom()); map.setZoom(zAcc, { animate: false }); } else zAcc = null; return; }
    zAcc = null; if (mode !== 'free') return;
    const mv = IN.mx || IN.my, lk = IN.lx || IN.ly; if (!(mv || lk || IN.zoom)) { lookOn = false; return; }
    if (lk && !lookOn) reanchor(); lookOn = !!lk;                         // turn and tilt about the ground under the screen centre
    if (mv) { vel.x = vel.y = 0; const fe = Math.sin(goal.heading), fn = Math.cos(goal.heading), sp = Math.max(10, goal.range) * .9 * dt / W.k; goal.tx += (fe * IN.my + fn * IN.mx) * sp; goal.ty += (fn * IN.my - fe * IN.mx) * sp; goal.th = groundMerc(goal.tx, goal.ty); }
    if (lk) {
        if (ctlMode === 'drone') {                                            // Fly: the camera stays where it is, the view turns, the look-at point follows
            const h0 = goal.heading, p0 = goal.pitch, r = goal.range, px = wx(goal.tx) - Math.sin(h0) * r * Math.sin(p0), pz = wz(goal.ty) + Math.cos(h0) * r * Math.sin(p0), py = goal.th * W.ex + r * Math.cos(p0);
            const h = h0 + IN.lx * 1.4 * dt, p = clamp(p0 + IN.ly * .9 * dt, Math.PI - 3.05, Math.PI - 1.65);
            goal.heading = h; goal.pitch = p; goal.tx = m2wx(px + Math.sin(h) * r * Math.sin(p)); goal.ty = m2wz(pz - Math.cos(h) * r * Math.sin(p)); goal.th = (py - r * Math.cos(p)) / W.ex;
        } else { goal.heading += IN.lx * 1.6 * dt; goal.pitch = clamp(goal.pitch - IN.ly * dt, .08, 1.5); }   // Orbit
    }
    if (IN.zoom) goal.range = clamp(goal.range * Math.exp(IN.zoom * dt * 1.3), MIN_RANGE, MAX_RANGE);
    dirty = true;
}
const IC3='<svg viewBox="0 0 24 24"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 12l9-5M12 12v10M12 12L3 7"/></svg>',IC2='<svg viewBox="0 0 24 24"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>';
function refreshTog(){const b=$('#vtog'),tx=PF.tog==='text';b.classList.toggle('ico',!tx);b.innerHTML=(mode2D?IC3:IC2)+(tx?(mode2D?'3D view':'2D map'):'');b.title=mode2D?'Switch to the 3D view':'Back to the 2D map';b.setAttribute('aria-label',b.title)}
const buildPadX = () => { buildPad(); cluster.dataset.m = mode2D ? '2d' : ctlMode; };
const setMode2D = m => { mode2D = m; refreshTog(); buildPadX(); const c = $('#cmp'); if (c) c.hidden = mode !== 'off'; };
function setPref(k, v) { PF[k] = v; savePF(); if (k === 'ctl') { ctlMode = MODES.includes(v) ? v : 'cube'; buildPadX(); } else if (k === 'cube') buildPadX(); else if (k === 'tog') refreshTog(); else { mountCompass(); } }
return { PF, setMode2D, setPref, refreshTog, buildPad: buildPadX, mountCompass, cmpUpdate, applyIn, tick: () => { camMap.tick(); syncPad(); }, CSK, CMODES, MODES, NAMES };
}
var C = null;
C = makeControls();
{ const tg = cluster.querySelector('#e3d-vtog'); tg.addEventListener('click', () => { if (mode === 'off') enter(); else leave(); }); }
C.refreshTog(); C.mountCompass(); C.buildPad();
{ let last = performance.now(); (function ctlLoop(now) { requestAnimationFrame(ctlLoop); const dt = Math.min(.05, (now - last) / 1000); last = now; try { C.applyIn(dt); C.tick(); } catch (e) { console.warn('[earth3d] controls', e); } })(last); }


/* ---------- modes ---------- */
let pending = null, handlers = null, savedZoomAnim = true;
function setClasses() {
    mapAreaEl.classList.toggle('e3d-on', mode !== 'off'); mapAreaEl.classList.toggle('e3d-free', mode === 'free'); mapAreaEl.classList.toggle('e3d-flat', mode === 'flat');
    if (C) C.setMode2D(mode !== 'free');
    if (placeGroup) placeGroup.visible = mode === 'free' && P.places;
}
function leafletHandlers(on) {
    const names = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard', 'tapHold'];
    if (!on) { handlers = {}; names.forEach(n => { const h = map[n]; if (h && h.enabled) { handlers[n] = h.enabled(); if (handlers[n]) h.disable(); } }); }
    else if (handlers) { Object.keys(handlers).forEach(n => { if (handlers[n] && map[n] && !(n === 'dragging' && isRot())) map[n].enable(); }); handlers = null; }
}
function zoomAnim(on) { if (!on) { savedZoomAnim = map._zoomAnimated; map._zoomAnimated = false; } else map._zoomAnimated = savedZoomAnim; }
async function enter() {
    if (mode !== 'off') return;
    busyEl.textContent = 'Starting 3D view…'; busyEl.style.display = 'block';
    try { await loadThree(); } catch (e) { busyEl.style.display = 'none'; showToast('Could not load the 3D engine (three.js). Check your internet connection.', 'fa-triangle-exclamation', { error: true }); return; }
    busyEl.style.display = 'none';
    try { ensureEngine(); } catch (e) { console.error(e); showToast('3D view needs WebGL, which this browser could not start. Check that hardware acceleration is on (Edge: Settings > System and performance; Chrome: Settings > System) or try another browser.', 'fa-triangle-exclamation', { error: true, duration: 9000 }); return; }
    if (mode !== 'off') return;
    /* 1.25.5: every tool (point tools and Select) keeps working in 3D: nothing is cancelled on entering */
    const h0 = -bearing * D2R; cancelAnimationFrame(rotAnim); setBearing(0);        // a rotated 2D map opens in 3D with the same heading
    stopEggs(true);                                                                  // eggs do not run in 3D: remove any that are out (the Dogfight stays: it has 3D planes; enter() always ends in the free camera)
    refreshBase(); checkTerrain(true); resize();
    leafletToCam(); cam.heading = goal.heading = h0; snapGoal();
    leafletHandlers(false); mode = 'free'; setClasses();
    goal.pitch = 0.95; goal.range = cam.range * 0.9;
    dirty = true; startLoop(); renderPanelSoon(); syncPlaces(true);
    if (!store.size) showToast('3D view: no HGT terrain loaded yet, so the ground is flat. Import HGT files in Settings > Imported data.', 'fa-mountain', { duration: 5000 });
}
function leave(immediate) {
    if (mode === 'off') return;
    const finish = () => {
        if (mode === 'free') camToLeaflet(); else if (mode === 'flat') zoomAnim(true);
        leafletHandlers(true); mode = 'off'; pending = null; setClasses(); if (root) root.style.translate = ''; renderPanelSoon(); updateCompass();
        try { map.invalidateSize(); } catch (e) { console.debug(e); }
    };
    if (immediate || mode === 'flat') { finish(); return; }
    goal.pitch = 0.0005; goal.heading = cam.heading + angDiff(cam.heading, 0); pending = { ok: () => Math.abs(cam.pitch - 0.0005) < 0.012 && Math.abs(angDiff(cam.heading, 0)) < 0.012, done: finish, t0: performance.now() };
}
function goFlat(cb) {
    if (mode !== 'free') { if (cb) cb(); return; }
    goal.pitch = 0.0005; goal.heading = cam.heading + angDiff(cam.heading, 0); vel.x = vel.y = 0;
    pending = { ok: () => Math.abs(cam.pitch - 0.0005) < 0.012 && Math.abs(angDiff(cam.heading, 0)) < 0.012, done: () => { setFlat(); if (cb) cb(); }, t0: performance.now() };
}
function setFlat() { if (mode !== 'free') return; camToLeaflet(); leafletHandlers(true); zoomAnim(false); mode = 'flat'; setClasses(); dirty = true; }
function setFree() { if (mode !== 'flat') return; zoomAnim(true); leafletToCam(); leafletHandlers(false); mode = 'free'; setClasses(); goal.pitch = 0.95; dirty = true; }
function userMoved() {}
// the drawing tools and the lasso need the flat, north-up 2D map: turn the view straight down / north first, then replay the click
document.addEventListener('click', e => {
    if (e.__e3dReplay || !e.target.closest) return;
    const t = e.target.closest('.map-tool'); if (!t || t.dataset.noNorth) return;
    if (mode === 'free') return;                                                   // placemark, path, polygon, measure, route, link and Select all work on the 3D ground: stay in 3D (1.25.5: Select too)
    if (mode === 'free') { e.stopImmediatePropagation(); e.preventDefault(); showToast('Switched to the top-down view so you can draw', 'fa-pen-ruler'); goFlat(() => replay(t)); }
    else if (mode === 'off' && isRot()) { e.stopImmediatePropagation(); e.preventDefault(); showToast('Turned the map back to north so you can draw', 'fa-pen-ruler'); animateBearing(0, 300, () => replay(t)); }
}, true);
function replay(t) { const ev = new MouseEvent('click', { bubbles: true, cancelable: true }); ev.__e3dReplay = true; t.dispatchEvent(ev); }
map.on('movestart', () => {});

/* ---------- Easter eggs are switched off while 3D is on or the map is rotated (they are flat, north-up drawings) ---------- */
const eggsBlocked = () => mode !== 'off' || isRot();
const skyOk = () => mode !== 'off' && !isRot();                                    // 1.22.1: the Dogfight draws its own 3D planes in the free camera, so it is not switched off there
function eggActive() {
    try { if (window.DinoEgg && typeof DinoEgg.scenes === 'function' && DinoEgg.scenes().length) return true; } catch (e) { console.debug(e); }
    try { if (window.SkyDogfight && SkyDogfight.isRunning()) return true; } catch (e) { console.debug(e); }
    try { if (window.CarEgg && CarEgg.debug && typeof CarEgg.debug.scene === 'function' && CarEgg.debug.scene()) return true; } catch (e) { console.debug(e); }
    return false;
}
function stopEggs(keepSky) {
    let any = false;
    try { if (window.DinoEgg && DinoEgg.scenes && DinoEgg.scenes().length) { DinoEgg.clear(); any = true; } } catch (e) { console.debug(e); }
    try { if (!keepSky && !skyOk() && window.SkyDogfight && SkyDogfight.isRunning()) { SkyDogfight.stop(); any = true; } } catch (e) { console.debug(e); }
    try { const cs = window.CarEgg && CarEgg.debug && CarEgg.debug.scene && CarEgg.debug.scene(); if (cs && !(cs.t3 && mode === 'free')) { CarEgg.stop(); any = true; } } catch (e) { console.debug(e); }      // 1.28.0: the cars draw themselves in the free 3D view
    return any;
}
let eggToastT = 0;
setInterval(() => {
    if (!eggsBlocked()) return;
    try { if (window.DinoEgg && DinoEgg.touch) DinoEgg.touch(); } catch (e) { console.debug(e); }                         // keep the idle triggers from firing
    try { if (!skyOk()) SkyDogfight.debug.setLastActivity(Date.now()); } catch (e) { console.debug(e); }
    if (stopEggs()) { const t = performance.now(); if (t - eggToastT > 4000) { eggToastT = t; showToast(mode !== 'off' ? 'Easter eggs are off in 3D' : 'Easter eggs are off while the map is rotated', 'fa-dragon'); } }
}, 200);

/* ---------- frame loop ---------- */
function startLoop() { if (!rafId) { lastT = performance.now(); rafId = requestAnimationFrame(frame); } }
function checkTerrain(force) {
    const sig = terrainSig();
    if (force || sig !== lastSig) { lastSig = sig; cellCache = new Map(); terrainGen++; dirty = true; rebuildBuildingsSoon(); renderPanelSoon(); }
}
let slowT = 0;
let ghostT = 0;
function frame(t) {
    if (t - ghostT > 150) { ghostT = t; try { ghostTick(); } catch (e) { console.debug(e); } try { draftTick(); } catch (e) { console.debug(e); } }
    rafId = 0; if (mode === 'off') return;
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t; frameNo++;
    if (t - slowT > 500) { slowT = t; checkTerrain(false); refreshBase(); syncPlaces(false); }
    let moved = false;
    if (mode === 'free') {
        moved = stepCamera(dt); ensureOrigin(cam.tx, cam.ty, false); applyCameraFree();
        if (pending && (pending.ok() || t - pending.t0 > 2200)) { const p = pending; pending = null; p.done(); }
    } else {
        const mp = map.getPane('mapPane'); if (mp && root) root.style.translate = mp.style.translate || '';
        applyCameraFlat(); moved = true;
    }
    overlays.forEach(o => { try { if (o.update) o.update(); } catch (e) { console.error(e); } });
    if (dirty || moved || activeLoads || buildQueue.length) {
        frus.setFromProjectionMatrix(pvm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        camPos.x = camera.position.x; camPos.y = camera.position.y; camPos.z = camera.position.z;
        const tA = performance.now(); updateTerrainSet(); updateBuildings(); updateLines(); updatePins();
        prefetchPass(); pumpBuilds(7); pumpTextures(); evictNodes(); dbgT.sel = performance.now() - tA;
        const d = Math.max(1, camera.position.y - camPos.y + cam.range);
        scene.fog.near = Math.max(3000, cam.range * 1.6); scene.fog.far = Math.max(60000, cam.range * 14);
        if (look.on && look.T) { const k = look.haze * look.T.fk; scene.fog.near = Math.max(250, cam.range * .6) / Math.max(.05, k); scene.fog.far = Math.max(9000, cam.range * 8) / Math.max(.05, k); if (look.haze <= 0) { scene.fog.near = 1e9; scene.fog.far = 2e9 } }
        if (mode === 'flat' || !P.haze) { scene.fog.near = 1e9; scene.fog.far = 2e9; }
        const el = Math.PI / 2 - cam.pitch, hy = viewH / 2 - focalPx * Math.tan(el);
        if (mode === 'free') root.style.background = look.on && look.T ? `linear-gradient(${look.T.zen} 0px,${look.T.hs} ${(clamp(hy, 0, viewH) * .55).toFixed(0)}px,${look.T.hor} ${clamp(hy, 0, viewH).toFixed(0)}px,${look.T.fog} 100%)` : `linear-gradient(#5f9bd6 0px,#cfe0ee ${clamp(hy, 0, viewH).toFixed(0)}px,#cfe0ee 100%)`;
        skyUpdate(); const tB = performance.now(); if (bSt.dirty && bSt.tex) { bSt.tex.needsUpdate = true; bSt.dirty = false; } bU.uTime.value = (performance.now() / 1000) % 1000; if (look.on && look.comp && look.bloom) look.comp.render(); else renderer.render(scene, camera); dbgT.render = performance.now() - tB; dirty = false;
    }
    if (mode === 'free') updateHud(t);
    if (mode === 'free') updateCompass();
}
const dbgT = { sel: 0, render: 0 };
let lastNeedle = -999;
function updateCompass() {
    if (!C) return; const deg = mode === 'off' ? ((bearing % 360) + 360) % 360 : 0;
    if (Math.abs(deg - lastNeedle) > 0.05) { C.cmpUpdate(deg); lastNeedle = deg; }
}
let hudLast = 0;
function updateHud(t) {
    if (t - hudLast < 150) return; hudLast = t;
    const px = camera.position.x, pz = camera.position.z, g = groundY(px, pz) / W.ex, alt = camera.position.y / W.ex - g;
    const hdg = ((cam.heading / D2R) % 360 + 360) % 360;
    hud.textContent = `Eye ${alt >= 1000 ? (alt / 1000).toFixed(1) + ' km' : Math.round(alt) + ' m'}  ·  Tilt ${Math.round(cam.pitch / D2R)}°  ·  Heading ${Math.round(hdg)}°` + (ptrHud ? '  ·  ' + ptrHud : '');
}

/* ============================ BUILDINGS from .osm.pbf ============================
   The reader runs in a Web Worker (the page, with all its places and labels, cannot slow it down). It is a self-contained factory so the same code
   can run on the main thread when workers are unavailable. It returns packed typed arrays that are also what is stored in IndexedDB. */
function osmParserFactory() {
    const U8 = new TextDecoder('utf-8');
    function rv(s) { let r = 0, m = 1, x; do { x = s.b[s.p++]; r += (x & 127) * m; m *= 128; } while (x & 128); return r; }
    const zz = n => (n % 2) ? -(n + 1) / 2 : n / 2;
    function walk(b, s, e, cb) {
        const st = { b, p: s };
        while (st.p < e) {
            const tag = rv(st), f = Math.floor(tag / 8), wt = tag & 7;
            if (wt === 0) cb(f, 0, rv(st), 0, 0);
            else if (wt === 2) { const l = rv(st), a = st.p; st.p += l; cb(f, 2, null, a, a + l); }
            else if (wt === 1) st.p += 8; else if (wt === 5) st.p += 4; else throw new Error('bad protobuf wire type');
        }
    }
    function packed(b, s, e, fn) { const st = { b, p: s }; while (st.p < e) fn(rv(st)); }
    async function* blobs(file) {
        let off = 0;
        while (off + 4 <= file.size) {
            const hl = new DataView(await file.slice(off, off + 4).arrayBuffer()).getUint32(0, false);
            const hb = new Uint8Array(await file.slice(off + 4, off + 4 + hl).arrayBuffer()); let type = '', size = 0;
            walk(hb, 0, hb.length, (f, wt, v, s, e) => { if (f === 1 && wt === 2) type = U8.decode(hb.subarray(s, e)); else if (f === 3 && wt === 0) size = v; });
            const start = off + 4 + hl; yield { type, start, size }; off = start + size;
        }
    }
    async function bytes(file, start, size) {
        const b = new Uint8Array(await file.slice(start, start + size).arrayBuffer()); let raw = null, zl = null;
        walk(b, 0, b.length, (f, wt, v, s, e) => { if (f === 1 && wt === 2) raw = b.subarray(s, e); else if (f === 3 && wt === 2) zl = b.subarray(s, e); });
        if (raw) return raw;
        if (!zl) throw new Error('unsupported blob compression');
        if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot decompress .pbf (DecompressionStream missing)');
        return new Uint8Array(await new Response(new Blob([zl]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    }
    const WANT = new Set(['building', 'building:part', 'height', 'building:levels', 'min_height', 'building:min_level', 'building:colour', 'colour', 'type', 'name']);
    function block(b) {
        const strs = [], groups = []; let gran = 100, latOff = 0, lonOff = 0;
        walk(b, 0, b.length, (f, wt, v, s, e) => {
            if (f === 1 && wt === 2) walk(b, s, e, (f2, w2, v2, s2, e2) => { if (f2 === 1 && w2 === 2) strs.push(U8.decode(b.subarray(s2, e2))); });
            else if (f === 2 && wt === 2) groups.push([s, e]);
            else if (f === 17 && wt === 0) gran = v; else if (f === 19 && wt === 0) latOff = v; else if (f === 20 && wt === 0) lonOff = v;
        });
        return { strs, groups, gran, latOff, lonOff, bsid: strs.indexOf('building'), hsid: strs.indexOf('highway'), lsid: strs.indexOf('leisure'), rsid: strs.indexOf('raceway'), tsid: strs.indexOf('track') };
    }
    function tagsOf(b, strs, ks, ke, vs, ve) {
        const k = [], v = []; packed(b, ks, ke, x => k.push(x)); packed(b, vs, ve, x => v.push(x));
        const t = {}; for (let i = 0; i < k.length; i++) { const key = strs[k[i]]; if (WANT.has(key)) t[key] = strs[v[i]]; } return t;
    }
    function hasKey(b, ks, ke, sid) { let hit = false; if (sid < 0) return false; packed(b, ks, ke, x => { if (x === sid) hit = true; }); return hit; }
    // One pass over a way's keys: bit 1 = has "building", bit 2 = has "highway", bit 4 = has "leisure" (a sid of -1 never matches)
    function wayFlags(b, ks, ke, bs, hs, ls) { let m = 0; packed(b, ks, ke, x => { if (x === bs) m |= 1; else if (x === hs) m |= 2; else if (x === ls) m |= 4; }); return m; }
    // Cheap exact pre-check on the packed key / value ids: does the way carry highway=raceway or leisure=track? (the full tags are decoded only then)
    function trackLike(b, ks, ke, vs, ve, hs, rs, ls, ts) { const A = { b, p: ks }, V = { b, p: vs }; while (A.p < ke && V.p < ve) { const k = rv(A), v = rv(V); if ((k === hs && v === rs) || (k === ls && v === ts)) return true; } return false; }
    const ROAD_CLS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'];
    function roadClass(b, ks, ke, vs, ve, hs, strs) { const A = { b, p: ks }, V = { b, p: vs }; while (A.p < ke && V.p < ve) { const k = rv(A), v = rv(V); if (k === hs) return ROAD_CLS.indexOf(strs[v]); } return -1; }      // 1.29.11: the road class of a highway way (-1 = not a street the Rampage draws)
    function allTags(b, strs, ks, ke, vs, ve) { const k = [], v = []; packed(b, ks, ke, x => k.push(x)); packed(b, vs, ve, x => v.push(x)); const t = {}; for (let i = 0; i < k.length; i++) t[strs[k[i]]] = strs[v[i]]; return t; }
    const isTrack = t => t.highway === 'raceway' || (t.leisure === 'track' && /(motor|kart|speedway|drag|rally)/.test(t.sport || ''));      // the same rule the Track Day egg used when it read the file itself
    function refsOf(b, a, z) { const r = []; let acc = 0; packed(b, a, z, x => { acc += zz(x); r.push(acc); }); return r; }
    function wayHead(b, s, e) {
        const w = { id: 0, ks: 0, ke: 0, vs: 0, ve: 0, ra: 0, rz: 0 };
        walk(b, s, e, (f, wt, v, a, z) => { if (f === 1 && wt === 0) w.id = v; else if (f === 2 && wt === 2) { w.ks = a; w.ke = z; } else if (f === 3 && wt === 2) { w.vs = a; w.ve = z; } else if (f === 8 && wt === 2) { w.ra = a; w.rz = z; } });
        return w;
    }
    function relOf(b, s, e, strs) {
        let id = 0, ks = 0, ke = 0, vs = 0, ve = 0; const roles = [], mem = [], types = [];
        walk(b, s, e, (f, wt, v, a, z) => {
            if (f === 1 && wt === 0) id = v; else if (f === 2 && wt === 2) { ks = a; ke = z; } else if (f === 3 && wt === 2) { vs = a; ve = z; }
            else if (f === 8 && wt === 2) packed(b, a, z, x => roles.push(x));
            else if (f === 9 && wt === 2) { let acc = 0; packed(b, a, z, x => { acc += zz(x); mem.push(acc); }); }
            else if (f === 10 && wt === 2) packed(b, a, z, x => types.push(x));
        });
        const members = []; for (let i = 0; i < mem.length; i++) if (types[i] === 1) members.push({ id: mem[i], role: strs[roles[i]] || '' });
        return { id, tags: tagsOf(b, strs, ks, ke, vs, ve), members };
    }
    const isB = t => t.building && t.building !== 'no' && !t['building:part'];
    function num(s) { if (!s) return NaN; const m = String(s).match(/-?\d+(\.\d+)?/); if (!m) return NaN; let v = parseFloat(m[0]); if (/ft|'/.test(s)) v *= 0.3048; return v; }
    const NAMED = { white: 0xf2f2f2, grey: 0x9a9a9a, gray: 0x9a9a9a, red: 0xb5443a, brown: 0x8a6244, beige: 0xd8c9a8, cream: 0xefe3c2, yellow: 0xe3cf6a, blue: 0x5d7fb0, green: 0x6f9a62, black: 0x3a3a3a, orange: 0xd98a45, pink: 0xe0a3a8, tan: 0xc9ad84, silver: 0xbfc3c7 };
    function colorOf(s) {
        if (!s) return -1; s = String(s).trim().toLowerCase(); let m = s.match(/^#([0-9a-f]{6})$/); if (m) return parseInt(m[1], 16);
        m = s.match(/^#([0-9a-f]{3})$/); if (m) { const c = m[1]; return parseInt(c[0] + c[0] + c[1] + c[1] + c[2] + c[2], 16); } return NAMED[s] !== undefined ? NAMED[s] : -1;
    }
    const DEFAULT_H = { house: 6, detached: 6, semidetached_house: 6, terrace: 7, residential: 9, apartments: 14, dormitory: 12, commercial: 12, office: 16, retail: 7, industrial: 9, warehouse: 8, garage: 3, garages: 3, shed: 3, carport: 3, roof: 4, hut: 3, cabin: 4, church: 14, cathedral: 30, hospital: 16, school: 9, university: 14, hotel: 18, stadium: 20, parking: 9, civic: 10, public: 10, service: 4, barn: 7, greenhouse: 4 };
    function heightsOf(t) {
        let h = num(t.height); const lv = num(t['building:levels']); if (!(h > 0)) h = lv > 0 ? lv * 3.2 + 1 : (DEFAULT_H[t.building] || 7);
        let mh = num(t.min_height); if (!(mh > 0)) { const ml = num(t['building:min_level']); mh = ml > 0 ? ml * 3.2 : 0; } if (mh >= h) mh = 0; return [h, mh];
    }
    function joinRings(segs) {
        const rings = []; segs = segs.filter(s => s.length > 1).map(s => s.slice());
        while (segs.length) {
            let cur = segs.pop();
            for (let g = 0; g < 100000; g++) {
                if (cur.length > 3 && cur[0] === cur[cur.length - 1]) { rings.push(cur); break; }
                const end = cur[cur.length - 1]; let found = -1, rev = false;
                for (let i = 0; i < segs.length; i++) { const s = segs[i]; if (s[0] === end) { found = i; break; } if (s[s.length - 1] === end) { found = i; rev = true; break; } }
                if (found < 0) break; let s = segs.splice(found, 1)[0]; if (rev) s.reverse(); cur = cur.concat(s.slice(1));
            }
        } return rings;
    }
    function inRing(lat, lon, pts) { let ins = false; for (let i = 0, j = pts.length / 2 - 1; i < pts.length / 2; j = i++) { const yi = pts[i * 2], xi = pts[i * 2 + 1], yj = pts[j * 2], xj = pts[j * 2 + 1]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) ins = !ins; } return ins; }
    /* ---- speed helpers (1.20.1) ---- */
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
        } finally { try { await rd.cancel(); } catch (e) { console.debug(e); } }
        return res === null ? 0 : res;
    }
    async function* pipe(items, fn, depth) {       // fn(item) runs up to `depth` items ahead (the browser inflates in other threads meanwhile); results come back in order
        const q = []; let i = 0;
        const fill = () => { while (q.length < depth && i < items.length) { const it = items[i++], pr = fn(it); pr.catch(() => {}); q.push([it, pr]); } };
        fill();
        while (q.length) { const [it, pr] = q.shift(); fill(); yield [it, await pr]; }
    }
    function lowerBound(a, x, n) { let lo = 0, hi = n === undefined ? a.length : n; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
    /* Pass 3 as a function of a list of blocks and the sorted need list, so child workers can run exactly this code on a share of the blocks. Returns the nodes found as sparse arrays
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
                let wd = null; const arm = () => { clearTimeout(wd); wd = setTimeout(() => bad(new Error('a child worker stopped answering')), 15000); }; arm();      // no progress for 15 s: give up on the parallel pass, the caller reads the blocks itself
                w.onmessage = e => { arm(); const m = e.data; if (m.ok || m.err) clearTimeout(wd); if (m.d) onBytes(m.d); else if (m.ok) ok(m.ok); else if (m.err) bad(new Error(m.err)); };
                w.onerror = ev => bad(new Error((ev && ev.message) || 'child worker failed')); w.postMessage({ file, blocks: ch, NI });
            })));
        } finally { ws.forEach(w => w.terminate()); URL.revokeObjectURL(url); }
    }
    const parse = async function parse(file, progress, opts) {
        const tk = !!(opts && opts.tracks), trackWays = [];
        let rBuf = new Float64Array(1 << 20), rn = 0, wOff = new Uint32Array(1 << 15), wCls = new Uint8Array(1 << 15), wn = 0;      // street node ids in one growing typed array (a JS array per way is far slower on a big file)
        const roadPush = (b, ra, rz, rc) => { if (rn > 8e6) return; if (wn + 2 >= wOff.length) { const o = new Uint32Array(wOff.length * 2); o.set(wOff); wOff = o; const c = new Uint8Array(wCls.length * 2); c.set(wCls); wCls = c; } wOff[wn] = rn; wCls[wn++] = rc; let acc = 0; packed(b, ra, rz, x => { acc += zz(x); if (rn >= rBuf.length) { const n = new Float64Array(rBuf.length * 2); n.set(rBuf); rBuf = n; } rBuf[rn++] = acc; }); wOff[wn] = rn; };                       // opts.tracks: also collect race track ways (for the Track Day egg) in the same passes
        const T = { p1: 0, p2: 0, p3: 0, build: 0 }; let t0 = performance.now(), done = 0, lastYield = performance.now(), lastMsg = 0; const total = file.size * 3;
        let stage = 'starting', listing = ''; const list = []; const tick = async (txt) => { const n = performance.now(); if (n - lastMsg > 150) { lastMsg = n; progress(listing ? txt + ' listing blocks ' + listing + ' (' + list.length + ' found)' : txt + ' ' + Math.min(99, Math.round(done / total * 100)) + '% (' + stage + ')'); } if (n - lastYield > 60) { await new Promise(r => setTimeout(r, 0)); lastYield = performance.now(); } };
        const bWays = [], bRels = [], memberIds = new Set(), needArr = [], wayRefs = new Map(), infos = []; let sorted = false;
        for await (const bl of blobs(file)) {                                   // block list (headers only). The file header says whether the file is sorted nodes, then ways, then relations
            listing = Math.round((bl.start + bl.size) / file.size * 100) + '%'; if ((list.length & 15) === 0) await tick('Reading buildings\u2026');      // the block list of a big file can take a while: keep the progress alive
            if (bl.type === 'OSMData') list.push(bl);
            else { if (bl.type === 'OSMHeader') { try { const hb = await bytes(file, bl.start, bl.size); walk(hb, 0, hb.length, (f, wt, v, s, e) => { if (f === 5 && wt === 2 && U8.decode(hb.subarray(s, e)) === 'Sort.Type_then_ID') sorted = true; }); } catch (e) { console.debug(e); } } done += bl.size; }
        }
        listing = ''; let scanFrom = 0, relStart = list.length, twoPhase = false;                                                         // sorted file: the blocks before the node / way boundary hold only nodes, so pass 1 does not inflate them
        if (sorted && list.length > 2) {
            const memo = new Map(), kind = async i => { if (!memo.has(i)) memo.set(i, await peekKind(file, list[i])); return memo.get(i); }, nodeFirst = t => t === 1 || t === 2;
            let lo = 0, hi = list.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (nodeFirst(await kind(mid))) lo = mid + 1; else hi = mid; }
            let ok = lo > 1; for (const i of [0, lo >> 1]) if (ok && !nodeFirst(await kind(i))) ok = false;      // spot checks that the order really is sorted
            if (ok) {
                scanFrom = lo - 1;                                               // the block just before the boundary is scanned too (a block may hold nodes and ways)
                let l2 = scanFrom, h2 = list.length; while (l2 < h2) { const mid = (l2 + h2) >> 1; if ((await kind(mid)) === 4) h2 = mid; else l2 = mid + 1; }      // first block that starts with relations
                if (l2 > scanFrom && l2 < list.length && (await kind(l2)) === 4 && (await kind(list.length - 1)) === 4) { relStart = l2; twoPhase = true; }
            }
        }
        stage = 'sorted check'; for (let i = 0; i < scanFrom; i++) { infos.push({ start: list[i].start, size: list[i].size, nodes: true, ways: false }); done += list[i].size; }
        T.skipped = scanFrom; T.blocks = list.length; T.relFirst = twoPhase;
        stage = 'relations'; if (twoPhase) {                                                           // sorted file: the relations are the last blocks, read them FIRST: pass 1 then knows which ways are multipolygon members and pass 2 is not needed
            for await (const [bl, data] of pipe(list.slice(Math.max(scanFrom, relStart - 1)), b => bytes(file, b.start, b.size), 3)) {
                const blk = block(data);
                for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => { if (f === 4 && wt === 2) { const r = relOf(data, s, e, blk.strs); if (r.tags.type === 'multipolygon' && r.tags.building && r.tags.building !== 'no') { bRels.push(r); r.members.forEach(m => memberIds.add(m.id)); } } });
                done += bl.size; await tick('Reading buildings…');
            }
        }
        stage = 'ways'; for await (const [bl, data] of pipe(list.slice(scanFrom, relStart), b => bytes(file, b.start, b.size), 3)) {   // pass 1: building ways and multipolygon relations; remember what each blob holds
            const blk = block(data), info = { start: bl.start, size: bl.size, nodes: false, ways: false };
            for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => {
                if (f === 1 || f === 2) info.nodes = true;
                else if (f === 3 && wt === 2) {
                    info.ways = true; const w = wayHead(data, s, e), fl = wayFlags(data, w.ks, w.ke, blk.bsid, blk.hsid, tk ? blk.lsid : -1);
                    if (fl & 1) { const tags = tagsOf(data, blk.strs, w.ks, w.ke, w.vs, w.ve); if (isB(tags)) { const refs = refsOf(data, w.ra, w.rz); bWays.push({ id: w.id, tags, refs }); for (const r of refs) needArr.push(r); } }
                    if (twoPhase && memberIds.size && memberIds.has(w.id)) { const refs = refsOf(data, w.ra, w.rz); wayRefs.set(w.id, refs); for (const r of refs) needArr.push(r); }
                    if (fl & 2 && blk.hsid >= 0) { const rc = roadClass(data, w.ks, w.ke, w.vs, w.ve, blk.hsid, blk.strs); if (rc >= 0) roadPush(data, w.ra, w.rz, rc); }
                    if (tk && fl & 6 && (blk.rsid >= 0 || blk.tsid >= 0) && trackLike(data, w.ks, w.ke, w.vs, w.ve, blk.hsid, blk.rsid, blk.lsid, blk.tsid)) { const t = allTags(data, blk.strs, w.ks, w.ke, w.vs, w.ve); if (isTrack(t)) { const refs = refsOf(data, w.ra, w.rz); if (refs.length >= 2) { trackWays.push({ refs, tags: t }); for (const r of refs) needArr.push(r); } } }
                }
                else if (f === 4 && wt === 2 && !twoPhase) { const r = relOf(data, s, e, blk.strs); if (r.tags.type === 'multipolygon' && r.tags.building && r.tags.building !== 'no') { bRels.push(r); r.members.forEach(m => memberIds.add(m.id)); } }
            });
            infos.push(info); done += bl.size; await tick('Reading buildings…');
        }
        T.p1 = performance.now() - t0; t0 = performance.now();
        if (memberIds.size && !twoPhase) {                                       // pass 2 (only when the relations could not be read first): the ways that make up multipolygon buildings
            for (const info of infos) if (!info.ways) done += info.size;
            for await (const [info, data] of pipe(infos.filter(i => i.ways), i => bytes(file, i.start, i.size), 3)) {
                const blk = block(data);
                for (const [gs, ge] of blk.groups) walk(data, gs, ge, (f, wt, v, s, e) => { if (f === 3 && wt === 2) { const w = wayHead(data, s, e); if (memberIds.has(w.id)) { const refs = refsOf(data, w.ra, w.rz); wayRefs.set(w.id, refs); for (const r of refs) needArr.push(r); } } });
                done += info.size; await tick('Reading buildings…');
            }
        } else done += file.size;
        T.p2 = performance.now() - t0; t0 = performance.now();
        stage = 'sorting ids'; await tick('Reading buildings…'); const NI0 = new Float64Array(needArr.length + rn); NI0.set(needArr); NI0.set(rBuf.subarray(0, rn), needArr.length); needArr.length = 0; NI0.sort(); let nu = 0;      // the node ids we need, sorted and unique: lookups are a binary search or a merge, no hash table
        for (let i = 0; i < NI0.length; i++) if (i === 0 || NI0[i] !== NI0[i - 1]) NI0[nu++] = NI0[i];
        const NI = NI0.subarray(0, nu), lat = new Float64Array(nu).fill(NaN), lon = new Float64Array(nu).fill(NaN);
        let hint = -2; const idxOf = r => { const h = hint + 1; if (h >= 0 && h < nu && NI[h] === r) { hint = h; return h; } const i = lowerBound(NI, r, nu); if (i < nu && NI[i] === r) { hint = i; return i; } return -1; };      // rings mostly list consecutive ids
        for (const info of infos) if (!info.nodes) done += info.size;
        const nodeInfos = infos.filter(i => i.nodes), done0 = done; let found = null;
        const cores = (opts && opts.cores) || (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2, K = Math.min(4, cores - 1);      // opts.cores: a test override
        if (K >= 2 && nodeInfos.length >= 8 && typeof Worker !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL && (typeof OSM_NO_PARALLEL === 'undefined')) {
            stage = 'nodes, ' + K + ' readers'; const iv = setInterval(() => progress('Reading buildings… ' + Math.min(99, Math.round(done / total * 100)) + '% (' + stage + ')'), 200);      // pass 3 on child workers: the nodes are the bulk of the file and the blocks are independent
            try { found = await scanNodesParallel(file, nodeInfos, NI0.slice(0, nu), K, sz => { done += sz; }); T.workers = K; } catch (e) { found = null; done = done0; } finally { clearInterval(iv); }
        }
        stage = 'nodes'; if (!found) found = [await scanNodes(file, nodeInfos, NI, async sz => { done += sz; await tick('Reading buildings…'); })];
        for (const r of found) for (let k = 0; k < r.ix.length; k++) { lat[r.ix[k]] = r.la[k]; lon[r.ix[k]] = r.lo[k]; }
        stage = 'building'; T.p3 = performance.now() - t0; t0 = performance.now();
        let ways; if (tk) { ways = []; for (const w of trackWays) { const p = []; for (const q of w.refs) { const i = idxOf(q); if (i >= 0 && lat[i] === lat[i]) p.push([q, lon[i], lat[i]]); } if (p.length >= 2) ways.push({ p, t: w.tags }); } }   // [id, lon, lat] points, as the egg's analyse() wants them
        const ring = refs => { const p = []; for (const r of refs) { const i = idxOf(r); if (i >= 0 && lat[i] === lat[i]) p.push(lat[i], lon[i]); } if (p.length > 4 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p.length -= 2; return new Float64Array(p); };
        const bs = [];
        const add = (id, pts, holes, t) => {
            if (pts.length < 6) return; const m = 111320 * Math.cos(pts[0] * Math.PI / 180); let a = 0; const n = pts.length / 2;
            for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += (pts[i * 2 + 1] * m) * (pts[j * 2] * 110574) - (pts[j * 2 + 1] * m) * (pts[i * 2] * 110574); }
            if (Math.abs(a) / 2 < 4) return; const [h, mh] = heightsOf(t); bs.push({ id, pts, name: t.name || t['addr:housename'] || '', holes: holes && holes.length ? holes : null, h, mh, col: colorOf(t['building:colour'] || t.colour) });
        };
        for (const w of bWays) add(w.id, ring(w.refs), null, w.tags);
        for (const r of bRels) {
            const outer = joinRings(r.members.filter(m => m.role !== 'inner').map(m => wayRefs.get(m.id)).filter(Boolean)), inner = joinRings(r.members.filter(m => m.role === 'inner').map(m => wayRefs.get(m.id)).filter(Boolean)), ins = inner.map(ring);
            outer.forEach(o => { const op = ring(o); add(r.id, op, ins.filter(h => h.length > 5 && inRing(h[0], h[1], op)), r.tags); });
        }
        let nr = 0, nv = 0; bs.forEach(b => { nr += 1 + (b.holes ? b.holes.length : 0); nv += b.pts.length + (b.holes ? b.holes.reduce((s, h) => s + h.length, 0) : 0); });
        const ringStart = new Uint32Array(nr + 1), owner = new Uint32Array(nr), hole = new Uint8Array(nr), coords = new Float64Array(nv), id = new Float64Array(bs.length), h = new Float32Array(bs.length), mh = new Float32Array(bs.length), col = new Int32Array(bs.length);
        let r = 0, v = 0; bs.forEach((b, i) => { id[i] = b.id; h[i] = b.h; mh[i] = b.mh; col[i] = b.col; [b.pts].concat(b.holes || []).forEach((p, q) => { ringStart[r] = v; owner[r] = i; hole[r] = q ? 1 : 0; coords.set(p, v); v += p.length; r++; }); });
        ringStart[nr] = v; T.build = performance.now() - t0;
        const names = {}; bs.forEach((b, i) => { if (b.name) names[i] = b.name; });
        let nrun = 0, npt = 0; const runs = [];      // streets: runs of consecutive nodes that were found, [class, lat, lon, lat, lon, ...]
        for (let wi = 0; wi < wn; wi++) { let run = []; const flush = () => { if (run.length >= 4) { runs.push([wCls[wi], run]); nrun++; npt += run.length; } run = []; }; for (let ri = wOff[wi]; ri < wOff[wi + 1]; ri++) { const q = rBuf[ri]; const i = idxOf(q); if (i >= 0 && lat[i] === lat[i]) run.push(lat[i], lon[i]); else flush(); } flush(); }
        const rStart = new Uint32Array(nrun + 1), rCls = new Uint8Array(nrun), rCoords = new Float64Array(npt); { let a = 0; runs.forEach(([c, p], i) => { rStart[i] = a; rCls[i] = c; rCoords.set(p, a); a += p.length; }); rStart[nrun] = a; }
        return { ringStart, owner, hole, coords, id, h, mh, col, names, rStart, rCls, rCoords, timing: T, ways };
    };
    parse.nodes = scanNodes; return parse;
}
function osmWorkerSource() {
    return 'const parse=(' + osmParserFactory.toString() + ')();self.onmessage=async e=>{self.postMessage({p:\'Reading buildings\u2026 opening the file\'});try{const r=await parse(e.data.file,m=>self.postMessage({p:m}),{tracks:!!e.data.tracks,cores:e.data.cores});' +
        'self.postMessage({done:r},[r.ringStart.buffer,r.owner.buffer,r.hole.buffer,r.coords.buffer,r.id.buffer,r.h.buffer,r.mh.buffer,r.col.buffer,r.rStart.buffer,r.rCls.buffer,r.rCoords.buffer]);}catch(err){self.postMessage({err:String(err&&err.message||err)});}}';
}
async function parseOsm(file, progress, opts) {
    if (window.Worker) {
        let url = null, w = null, parserFailed = false;
        try {
            url = URL.createObjectURL(new Blob([osmWorkerSource()], { type: 'application/javascript' })); w = new Worker(url);
            return await new Promise((ok, bad) => {
                let heard = false, wd = setTimeout(() => { if (!heard) bad(new Error('the reader thread did not start')); }, 7000);      // a worker that never answers (blocked, or a browser that cannot run it) used to leave the progress at 0% forever: read on the main thread instead
                const stop = () => clearTimeout(wd); const ok0 = ok, bad0 = bad; ok = v => { stop(); ok0(v); }; bad = v => { stop(); bad0(v); };
                w.onmessage = e => { heard = true; if (e.data.p) progress(e.data.p); else if (e.data.done) ok(e.data.done); else if (e.data.err) { parserFailed = true; bad(new Error(e.data.err)); } };
                w.onerror = ev => bad(new Error(ev.message || 'worker failed')); w.postMessage({ file, tracks: !!(opts && opts.tracks), cores: window.__osmCores });
            });
        } catch (e) { if (parserFailed) throw e; console.warn('earth3d v1.29.19: worker unavailable, reading on the main thread', e); }
        finally { if (w) w.terminate(); if (url) URL.revokeObjectURL(url); }
    }
    return osmParserFactory()(file, progress, opts);
}
const osm = { buildings: [], grid: new Map(), name: '', count: 0, bbox: null };
const CELL = 0.01;
const cellKey = (lat, lon) => Math.floor(lat / CELL) * 100000 + Math.floor(lon / CELL);
function cellLL(k) { const iy = Math.round(k / 100000), ix = k - iy * 100000; return [(iy + 0.5) * CELL, (ix + 0.5) * CELL]; }   // centre lat, lng (works for negative cells)
function setOsmFromPacked(d, name) {
    osm.buildings = []; osm.grid = new Map(); osm.roads = d.rStart && d.rStart.length > 1 ? { start: d.rStart, cls: d.rCls, coords: d.rCoords } : null;
    const bs = []; for (let i = 0; i < d.id.length; i++) bs.push({ id: d.id[i], pts: null, holes: null, name: (d.names && d.names[i]) || '', h: d.h[i], mh: d.mh[i], col: d.col[i] });
    for (let r = 0; r < d.owner.length; r++) { const p = d.coords.slice(d.ringStart[r], d.ringStart[r + 1]), b = bs[d.owner[r]]; if (d.hole[r]) (b.holes || (b.holes = [])).push(p); else b.pts = p; }
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
    bs.forEach(b => { if (!b.pts) return; const i = osm.buildings.push(b) - 1, k = cellKey(b.pts[0], b.pts[1]); let a = osm.grid.get(k); if (!a) osm.grid.set(k, a = []); a.push(i); la0 = Math.min(la0, b.pts[0]); la1 = Math.max(la1, b.pts[0]); lo0 = Math.min(lo0, b.pts[1]); lo1 = Math.max(lo1, b.pts[1]); });
    osm.name = name; osm.count = osm.buildings.length; osm.bbox = osm.count ? { la0, la1, lo0, lo1 } : null; rebuildBuildingsSoon(); renderPanelSoon();
    setTimeout(() => { try { window.dispatchEvent(new Event('ae:osm')); } catch (e) { console.debug(e); } }, 0);      // the host's Get started list refreshes
}
async function loadOsmFiles(files) {
    const f = Array.from(files).find(x => /\.pbf$/i.test(x.name)); if (!f) { showToast('Choose an .osm.pbf file', 'fa-triangle-exclamation'); return; }
    const t0 = performance.now(); busyEl.textContent = 'Reading buildings… opening the file'; busyEl.style.display = 'block';
    try {
        try { if (window.AE_EGGS && !window.TrackDayEgg) await window.AE_EGGS.load('race', { silent: true }); } catch (e) { console.debug(e); }      // 1.26.0: the race egg is loaded only now, because a .osm.pbf is being read: it keeps the race tracks
        const d = await parseOsm(f, txt => { busyEl.textContent = txt; }, { tracks: !!(window.TrackDayEgg && window.TrackDayEgg.onOsmWays) });      // the race egg's tracks come out of the same passes
        setOsmFromPacked(d, f.name); busyEl.style.display = 'none';
        console.info('[earth3d] ' + f.name + ': ' + osm.count + ' buildings in ' + Math.round(performance.now() - t0) + ' ms (pass 1 ' + Math.round(d.timing.p1) + ', pass 2 ' + Math.round(d.timing.p2) + ', pass 3 ' + Math.round(d.timing.p3) + ', build ' + Math.round(d.timing.build) + ' ms; ' + (d.timing.skipped || 0) + ' of ' + (d.timing.blocks || 0) + ' blocks not inflated in pass 1, ' + (d.timing.workers || 1) + ' node reader' + ((d.timing.workers || 1) > 1 ? 's' : '') + ')');
        showToast(osm.count ? osm.count.toLocaleString() + ' buildings loaded from ' + f.name + ' in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s' : 'No buildings found in ' + f.name, 'fa-city', { duration: 4000 });
        if (osm.count && !P.buildings) { P.buildings = true; savePrefs(); }
        saveOsm(d, f.name).catch(() => {});
        try { const TD = window.TrackDayEgg; if (TD) { if (d.ways && TD.onOsmWays) TD.onOsmWays(f.name, d.ways); else if (TD.onOsmFile) TD.onOsmFile(f); } } catch (e) { console.debug(e); }      // EGG-HOOK: the race egg gets its race tracks from the same passes (an older egg file reads the file itself)
    } catch (e) { console.error(e); busyEl.style.display = 'none'; showToast('Could not read ' + f.name + ': ' + (e && e.message || e), 'fa-triangle-exclamation', { error: true, detail: e }); }
}
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('ae-earth3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function saveOsm(d, name) {
    const db = await idb();
    await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ name, ringStart: d.ringStart, owner: d.owner, hole: d.hole, coords: d.coords, id: d.id, h: d.h, mh: d.mh, col: d.col, names: d.names, rStart: d.rStart, rCls: d.rCls, rCoords: d.rCoords }, 'osm'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
async function restoreOsm() {
    try {
        const db = await idb(), d = await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get('osm'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
        if (d) setOsmFromPacked(d, d.name);
    } catch (e) { /* nothing stored */ }
}
async function clearOsm() { setTimeout(() => { try { window.dispatchEvent(new Event('ae:osm')); } catch (e) { console.debug(e); } }, 0); osm.buildings = []; osm.grid = new Map(); osm.roads = null; osm.count = 0; osm.name = ''; osm.bbox = null; rebuildBuildingsSoon(); renderPanelSoon(); try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').delete('osm'); } catch (e) { console.debug(e); } }

/* ---- rendering: one merged mesh per 0.01 degree cell, built only near the camera ---- */
const chunks = new Map(); let bGen = 0, bFrame = 0;
function rebuildBuildingsSoon() { bGen++; }
function disposeChunk(c) { if (c.mesh) { buildGroup.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); } if (c.ruin) { buildGroup.remove(c.ruin); c.ruin.geometry.dispose(); c.ruin.material.dispose(); } }
function placeBuildings() { chunks.forEach(c => { if (!c.mesh) return; c.mesh.position.set(wx(c.cx), 0, wz(c.cy)); c.mesh.scale.set(W.k, W.ex, W.k); c.mesh.updateMatrix(); if (c.ruin) { c.ruin.position.copy(c.mesh.position); c.ruin.scale.copy(c.mesh.scale); c.ruin.updateMatrix(); } }); }
let bMat = null;
/* ---- building looks.  'plain' = the original flat-shaded boxes.  'detailed' and 'skyline' are the Hobart Rampage engine's own buildings (1.29.4):
   window grids that change with the building's height (glass towers above 26 m), pitched roofs with gables on small rectangular houses, coloured roofs,
   rooftop plant, and for 'skyline' the engine's "Skyline detail" (an upper tier on tall towers, masts).
   Every style can be animated per building through Earth3D.buildings.state(): the engine's collapse (sink, lean, bulge, shake, crumble from the top with a
   hot edge), burning (charred walls, glowing windows) and a rubble mound, all driven from one float texture (r = collapse 0..1, g = burn, b = lean direction, a = lean). */
const hash1 = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
let WALLC_L, ROOFC_L, L_METAL, L_PLANT, L_RUIN;   // made on first use: THREE is loaded lazily
const WALLC_HEX = ['#cbb9a0', '#bfae96', '#d8cfc2', '#b4a48e', '#a8998c', '#c7a98a', '#9d9a94', '#d9d2c3', '#b9b0a6', '#c8bba8', '#a5a29b', '#e0d9cd', '#b28b6b', '#8f8a84']
const ROOFC_HEX = ['#6e3a2c', '#4b4e54', '#7b7f85', '#8f3524', '#3e5a4a', '#5d5750', '#a0502f', '#2f3236'];
const bU = { uState: { value: null }, uStateW: { value: 512 }, uTime: { value: 0 }, uSkyHor: { value: null }, uNight: { value: 0 } };
const bSt = { data: null, tex: null, n: 0, ruin: false, dirty: false };
function ensureState() {
    if (!WALLC_L) { const lin = h => new THREE.Color(h).convertSRGBToLinear(); WALLC_L = WALLC_HEX.map(lin); ROOFC_L = ROOFC_HEX.map(lin); L_METAL = lin(0x8d9299); L_PLANT = lin(0x7d8186); L_RUIN = lin(0x4a4640); if (!bU.uSkyHor.value) bU.uSkyHor.value = new THREE.Color(.45, .58, .75); }
    const n = Math.max(1, osm.buildings.length); if (bSt.tex && bSt.n >= n) return;
    const w = 512, h = Math.ceil(n / w), nd = new Float32Array(w * h * 4); if (bSt.data) nd.set(bSt.data.subarray(0, Math.min(bSt.data.length, nd.length)));
    if (bSt.tex) bSt.tex.dispose();
    bSt.data = nd; bSt.n = w * h; bSt.tex = new THREE.DataTexture(nd, w, h, THREE.RGBAFormat, THREE.FloatType); bSt.tex.minFilter = bSt.tex.magFilter = THREE.NearestFilter; bSt.tex.generateMipmaps = false; bSt.tex.needsUpdate = true;
    bU.uState.value = bSt.tex; bU.uStateW.value = w;
}
const B_VDECL = 'attribute vec2 wuv;attribute vec4 aB;attribute vec3 aInfo;uniform highp sampler2D uState;uniform float uStateW;uniform float uTime;varying vec4 vSt;varying float vT,vKind,vBid,vBH;varying vec2 vWUv;varying vec3 vWp;';
const B_VSET = 'float bid=aB.w;vBid=bid;vKind=aInfo.x;vBH=aInfo.y;vWUv=wuv;vec3 rel=position-aB.xyz;float bh=max(aInfo.y,1.);float tt=clamp(rel.y/bh,0.,1.);vT=tt;';
const B_VMAIN = '{' + B_VSET + 'vec4 st=texelFetch(uState,ivec2(int(mod(bid,uStateW)),int(bid/uStateW)),0);vSt=st;float p=st.r;if(p>0.){transformed.y=aB.y+rel.y*(1.-.5*smoothstep(0.,1.,p));float lm=st.a*tt*tt*p*bh*aInfo.z;transformed.x+=cos(st.b)*lm;transformed.z+=sin(st.b)*lm;transformed.xz+=rel.xz*(.1*sin(p*3.14159)*(.3+tt));float rum=(1.-p)*min(p*10.,1.);transformed.x+=sin(uTime*47.+bid*1.7+rel.y*.8)*.35*rum*aInfo.z;transformed.z+=cos(uTime*53.+bid*2.3+rel.y*.7)*.35*rum*aInfo.z;}vWp=transformed;}';
const B_VRUIN = '{' + B_VSET + 'vec4 st=texelFetch(uState,ivec2(int(mod(bid,uStateW)),int(bid/uStateW)),0);vSt=st;float g=smoothstep(.5,1.,st.r);transformed.y=g<.002?-9999.:aB.y+rel.y*g;vWp=transformed;}';
const B_VNONE = '{' + B_VSET + 'vSt=vec4(0.);vWp=transformed;}';
const B_FCOMMON = 'uniform vec3 uSkyHor;uniform float uTime,uNight;varying vec4 vSt;varying float vT,vKind,vBid,vBH;varying vec2 vWUv;varying vec3 vWp;' +
    'float h11(float n){return fract(sin(n*127.1+311.7)*43758.5453);}float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}' +
    'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}';
const B_FCUT = 'float pc=vSt.r;float hotE=0.;if(pc>0.){float cut=1.-pc*1.12;float nzz=(vn(vWp.xz*.35+vBid)-.5)*.2+(vn(vWp.xz*1.7+vWp.y*.8)-.5)*.06;if(vT>cut+nzz)discard;hotE=smoothstep(.07,0.,cut+nzz-vT);}';
const B_FWIN = `float winM=0.,winLit=0.,burnW=0.;float br=h11(vBid*7.31);
if(vKind<.5){
  float fh=mix(3.0,3.7,br),cw=mix(2.6,3.9,fract(br*13.7)),tower=step(26.,vBH);
  vec2 g=vec2((vWUv.x+br*10.)/cw,vWUv.y/fh);vec2 f=fract(g),id=floor(g),fw=fwidth(g)+1e-4;
  float wx=mix(.15,.03,tower),y0=mix(.3,.1,tower),y1=mix(.78,.92,tower);
  float mx=smoothstep(wx-fw.x,wx+fw.x,f.x)*(1.-smoothstep(1.-wx-fw.x,1.-wx+fw.x,f.x)),my=smoothstep(y0-fw.y,y0+fw.y,f.y)*(1.-smoothstep(y1-fw.y,y1+fw.y,f.y));
  float win=mx*my;win=mix(win,(1.-2.*wx)*(y1-y0),smoothstep(.35,1.,max(fw.x,fw.y)));win*=smoothstep(.8,1.2,vWUv.y)*(1.-smoothstep(vBH-.9,vBH-.4,vWUv.y));
  float r=h21(id+vBid*3.7);
  vec3 glass=mix(vec3(.05,.07,.1),vec3(.38,.5,.62),r*.6)*mix(1.,1.3,tower)+uSkyHor*mix(.05,.32,tower)*(.5+.5*smoothstep(0.,vBH,vWUv.y));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.11,.13),tower*.75);
  diffuseColor.rgb=mix(diffuseColor.rgb*(.9+.1*r)*mix(.78,1.,smoothstep(0.,7.,vWUv.y)),glass,win*.93);
  winM=win;winLit=win*step(mix(.72,.9,tower),r);burnW=win*(.5+.5*h21(id+9.1));
}else if(vKind<1.5){diffuseColor.rgb*=.82+.28*vn(vWUv*.7+vBid);}
else if(vKind<2.5){diffuseColor.rgb*=.78+.22*step(.5,fract(vWUv.y*1.1))+.1*vn(vWUv*.8);}
diffuseColor.rgb*=mix(1.,.28,vSt.g*.85);`;
const B_FWEMIT = 'totalEmissiveRadiance+=vec3(1.,.78,.45)*winLit*uNight*uNight*(1.-vSt.g)*2.2;totalEmissiveRadiance+=vec3(1.,.4,.08)*hotE*1.7;totalEmissiveRadiance+=vec3(1.,.42,.1)*burnW*vSt.g*(1.4+.8*sin(uTime*17.+vBid*3.+vWp.y*.5));totalEmissiveRadiance+=vec3(1.,.3,.05)*vSt.g*.35*step(1.5,vKind)*step(vKind,2.5);';
function bldMaterial(mode) {   // mode: 'plain' | 'detail' | 'ruin'
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), g2 = renderer.capabilities.isWebGL2;
    m.onBeforeCompile = sh => {
        sh.uniforms.uState = bU.uState; sh.uniforms.uStateW = bU.uStateW; sh.uniforms.uTime = bU.uTime; sh.uniforms.uSkyHor = bU.uSkyHor; sh.uniforms.uNight = bU.uNight;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + B_VDECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (g2 ? (mode === 'ruin' ? B_VRUIN : B_VMAIN) : B_VNONE));
        let col = '', emi = '';
        if (mode === 'ruin') { col = 'float rn=vn(vWp.xz*.9)*.6+vn(vWp.xz*3.7)*.4;diffuseColor.rgb*=.5+.8*rn;diffuseColor.rgb*=mix(1.,.4,vSt.g);'; emi = 'float em=smoothstep(.6,.9,vn(vWp.xz*2.3+floor(uTime*3.)*.7))*vSt.g;totalEmissiveRadiance+=vec3(1.,.35,.05)*em*2.8;'; }
        else if (mode === 'detail') { col = B_FCUT + B_FWIN; emi = B_FWEMIT; }
        else { col = B_FCUT + 'float winM=0.,winLit=0.,burnW=0.;diffuseColor.rgb*=mix(1.,.28,vSt.g*.85);'; emi = B_FWEMIT; }
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + B_FCOMMON).replace('#include <color_fragment>', '#include <color_fragment>\n' + col).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emi);
    };
    m.customProgramCacheKey = () => 'ae-b-' + mode + (g2 ? '2' : '1');
    return m;
}
function buildChunk(key) {
    const list = osm.grid.get(key); if (!list) return null;
    ensureState();
    const [la, lo] = cellLL(key); const cx = lng2mx(lo), cy = lat2my(la);
    const pos = [], nor = [], col = [], idx = [], wuv = [], aBa = [], aIa = []; let vc = 0; const sc = P.bScale, c3 = new THREE.Color(), rcol = new THREE.Color();
    const det = P.bStyle === 'detailed' || P.bStyle === 'skyline', land = P.bStyle === 'skyline', kk = Math.cos(la * Math.PI / 180), ikk = 1 / kk;
    const cur = { x: 0, y: 0, z: 0, id: 0, th: 1, thr: 1 };
    const push = (x, y, z, nx, ny, nz, r, g, b, u, v, kind) => { pos.push(x, y, z); nor.push(nx, ny, nz); col.push(r, g, b); wuv.push(u === undefined ? 0 : u, v === undefined ? -1000 : v); aBa.push(cur.x, cur.y, cur.z, cur.id); aIa.push(kind || 0, cur.th, ikk); return vc++; };
    const rp = [], rn = [], rcl = [], ri = [], rw = [], rB = [], rI = []; let rv = 0;      // rubble mounds, drawn only while a collapse animation is wanted
    const rpush = (x, y, z, c) => { rp.push(x, y, z); rn.push(0, 1, 0); rcl.push(c.r, c.g, c.b); rw.push(0, -1000); rB.push(cur.x, cur.y, cur.z, cur.id); rI.push(4, cur.thr, ikk); return rv++; };
    const quadWall = (ax, az, bx, bz, y0, y1, nx, nz, c, u0, u1, v0, v1, kind) => { const A = push(ax, y0, az, nx, 0, nz, c.r, c.g, c.b, u0, v0, kind), B = push(bx, y0, bz, nx, 0, nz, c.r, c.g, c.b, u1, v0, kind), C = push(bx, y1, bz, nx, 0, nz, c.r, c.g, c.b, u1, v1, kind), D = push(ax, y1, az, nx, 0, nz, c.r, c.g, c.b, u0, v1, kind); idx.push(A, B, C, A, C, D); };
    const box = (x, z, hx, hz, y0, y1, c) => {      // a small box (rooftop plant, masts); (x, z) in the chunk's east / south merc units, heights in metres
        const cs = [[x - hx, z - hz], [x + hx, z - hz], [x + hx, z + hz], [x - hx, z + hz]], nm = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        for (let i = 0; i < 4; i++) { const p = cs[i], q = cs[(i + 1) % 4]; quadWall(p[0], p[1], q[0], q[1], y0, y1, nm[i][0], nm[i][1], c, 0, 1, 0, 1, 1); }
        const t = cs.map(p => push(p[0], y1, p[1], 0, 1, 0, c.r, c.g, c.b, 0, 0, 1)); idx.push(t[0], t[1], t[2], t[0], t[2], t[3]);
    };
    for (const bi of list) {
        const b = osm.buildings[bi]; if (!b) continue;
        const rings = [b.pts].concat(b.holes || []);
        const loc = rings.map(p => { const n = p.length / 2, a = new Float64Array(n * 2), g = new Float64Array(n); for (let i = 0; i < n; i++) { a[i * 2] = lng2mx(p[i * 2 + 1]) - cx; a[i * 2 + 1] = lat2my(p[i * 2]) - cy; g[i] = groundLL(p[i * 2], p[i * 2 + 1]); } return { e: a, g }; });   // e: east, north (merc, relative to the cell centre)
        let gLo = 1e9, gHi = -1e9; loc[0].g.forEach(v => { if (v < gLo) gLo = v; if (v > gHi) gHi = v; });     // highest ground under the footprint carries the roof, the walls reach down to the lowest
        const dmg = b.dmg | 0, hv = b.h * sc;                   // 1.23.0 raid damage: 1 scorched, 2 rubble (set through Earth3D.buildings.damage)
        const roof = gHi + (dmg === 2 ? Math.max(.8, hv * .07) : hv), floor = b.mh > 0 && dmg !== 2 ? gHi + b.mh * sc : gLo - 1.5;
        const eng = det && dmg === 0;                            // the engine's palette and roofs
        let rgb = b.col;
        if (eng) { const r = hash1(bi * .37 + 1.3); c3.copy(WALLC_L[Math.floor(r * 997) % WALLC_L.length]).multiplyScalar(.9 + .2 * hash1(bi)); rcol.copy(ROOFC_L[Math.floor(hash1(bi * 1.9) * 997) % ROOFC_L.length]); if (rgb >= 0) c3.setHex(rgb).convertSRGBToLinear(); }
        else { if (rgb < 0) { const j = ((b.id * 2654435761) >>> 0) % 1000 / 1000; const s = 0.88 + j * 0.2; c3.setRGB(0.62 * s, 0.59 * s, 0.55 * s); } else c3.setHex(rgb).convertSRGBToLinear(); }
        if (dmg === 2) c3.setRGB(.07, .06, .055); else if (dmg === 1) c3.setRGB(c3.r * .38, c3.g * .33, c3.b * .3);
        if (!eng) rcol.copy(c3);
        const area = e => { let s = 0, n = e.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += e[i * 2] * e[j * 2 + 1] - e[j * 2] * e[i * 2 + 1]; } return s; };
        const oriented = loc.map((r, q) => { const ccw = area(r.e) > 0; const wantCcw = q === 0; const n = r.e.length / 2, order = []; for (let i = 0; i < n; i++) order.push(i); if (ccw !== wantCcw) order.reverse(); return { r, order }; });
        // footprint as vectors (east, north); the closing duplicate point is dropped
        const contour = [], holes = [], gOut = []; oriented.forEach(({ r, order }, q) => { const arr = q === 0 ? contour : []; order.forEach(i => { arr.push(new THREE.Vector2(r.e[i * 2], r.e[i * 2 + 1])); if (q === 0) gOut.push(r.g[i]); }); if (q > 0) holes.push(arr); });
        if (contour.length > 3 && contour[0].distanceTo(contour[contour.length - 1]) < 1e-9) { contour.pop(); gOut.pop(); }
        const nC = contour.length; let mx = 0, mz = 0, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9; contour.forEach(v => { mx += v.x; mz += v.y; minx = Math.min(minx, v.x); maxx = Math.max(maxx, v.x); miny = Math.min(miny, v.y); maxy = Math.max(maxy, v.y); }); mx /= nC; mz /= nC;
        const areaT = Math.abs(area(contour.flatMap(v => [v.x, v.y]))) / 2 * kk * kk, radT = Math.max(maxx - minx, maxy - miny) / 2 * kk + 1;
        // the engine's roof and landmark rules
        let pitched = false, rh = 0, q4 = null;
        if (eng && !holes.length && nC === 4 && hv <= 11 && areaT < 520) {
            const L = (a, c) => a.distanceTo(c) * kk, e01 = L(contour[0], contour[1]), e12 = L(contour[1], contour[2]);
            const dot = ((contour[1].x - contour[0].x) * (contour[2].x - contour[1].x) + (contour[1].y - contour[0].y) * (contour[2].y - contour[1].y)) * kk * kk;
            if (Math.abs(dot) < .3 * e01 * e12) { pitched = true; rh = Math.min(Math.max(Math.min(e01, e12) * .27, 1.2), 3.4); q4 = e01 >= e12 ? contour.slice() : [contour[1], contour[2], contour[3], contour[0]]; }
        }
        let lm = null; if (land && eng && !holes.length) { if (!pitched && nC <= 6 && hv > 45 && areaT > 500) lm = { t: 'setback', extra: Math.min(hv * .24, 20) + 9 }; else if (hv > 60) lm = { t: 'mast', extra: 13 }; }
        cur.x = mx; cur.z = -mz; cur.y = gLo; cur.id = bi; cur.thr = Math.max(1, roof - gLo); cur.th = (roof - gLo) + rh + (lm ? lm.extra : 0);
        const wk = det ? 1 : .92, cr = c3.r * wk, cg = c3.g * wk, cb = c3.b * wk;
        for (const { r, order } of oriented) {                 // walls (outer ring CCW, holes CW, so normals face away from the solid)
            const n = order.length; let ua = (b.id % 97) * 1.3;
            for (let q = 0; q < n; q++) {
                const i = order[q], j = order[(q + 1) % n]; const ax = r.e[i * 2], an = r.e[i * 2 + 1], bx = r.e[j * 2], bn = r.e[j * 2 + 1];
                const dx = bx - ax, dn = bn - an, l = Math.hypot(dx, dn) || 1, nx = dn / l, nz = dx / l, lmm = l * kk;
                if (l < 1e-9) continue;
                quadWall(ax, -an, bx, -bn, floor, roof, nx, nz, { r: cr, g: cg, b: cb }, ua, ua + lmm, floor - gLo, roof - gLo, 0); ua += lmm;
            }
        }
        // roof
        const flat = contour.concat(...holes);
        if (pitched) {
            const q = q4, m12 = new THREE.Vector2().addVectors(q[1], q[2]).multiplyScalar(.5), m30 = new THREE.Vector2().addVectors(q[3], q[0]).multiplyScalar(.5), ry = roof + rh;
            const slope = (A, B2, C, D) => {   // A, B2 on the eave, C and D on the ridge (east, north)
                const e1 = [B2.x - A.x, 0, -(B2.y - A.y)], e2 = [D.x - A.x, rh, -(D.y - A.y)];
                let gx = e1[1] * e2[2] - e1[2] * e2[1], gy = e1[2] * e2[0] - e1[0] * e2[2], gz = e1[0] * e2[1] - e1[1] * e2[0]; const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl; if (gy < 0) { gx = -gx; gy = -gy; gz = -gz; }
                const l = Math.hypot(B2.x - A.x, B2.y - A.y) * kk, hy = Math.hypot(D.x - A.x, D.y - A.y, 0) * kk, sl = Math.hypot(hy, rh);
                const v0 = push(A.x, roof, -A.y, gx, gy, gz, rcol.r, rcol.g, rcol.b, 0, 0, 2), v1 = push(B2.x, roof, -B2.y, gx, gy, gz, rcol.r, rcol.g, rcol.b, l, 0, 2), v2 = push(C.x, ry, -C.y, gx, gy, gz, rcol.r, rcol.g, rcol.b, l, sl, 2), v3 = push(D.x, ry, -D.y, gx, gy, gz, rcol.r, rcol.g, rcol.b, 0, sl, 2);
                idx.push(v0, v1, v2, v0, v2, v3);
            };
            slope(q[0], q[1], m12, m30); slope(q[2], q[3], m30, m12);
            const gable = (p0, p1, m) => {
                const dx = p1.x - p0.x, dn = p1.y - p0.y, l = Math.hypot(dx, dn) || 1; let nx = dn / l, nz = dx / l; const ex = (p0.x + p1.x) / 2 - (m12.x + m30.x) / 2, ez = -((p0.y + p1.y) / 2 - (m12.y + m30.y) / 2); if (nx * ex + nz * ez < 0) { nx = -nx; nz = -nz; }
                const a = push(p0.x, roof, -p0.y, nx, 0, nz, c3.r, c3.g, c3.b, 0, 0, 3), c = push(p1.x, roof, -p1.y, nx, 0, nz, c3.r, c3.g, c3.b, l * kk, 0, 3), d = push(m.x, ry, -m.y, nx, 0, nz, c3.r, c3.g, c3.b, l * kk / 2, rh, 3); idx.push(a, c, d);
            };
            gable(q[1], q[2], m12); gable(q[3], q[0], m30);
        } else {
            let faces = []; try { faces = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { faces = []; }
            const base = vc; flat.forEach(v => push(v.x, roof, -v.y, 0, 1, 0, rcol.r, rcol.g, rcol.b, v.x, -v.y, 1));
            for (const f of faces) { const a = flat[f[0]], bq = flat[f[1]], c = flat[f[2]]; const s = (bq.x - a.x) * (c.y - a.y) - (c.x - a.x) * (bq.y - a.y); if (s >= 0) idx.push(base + f[0], base + f[1], base + f[2]); else idx.push(base + f[0], base + f[2], base + f[1]); }
        }
        if (eng && !pitched && !holes.length && hv > 14 && areaT > 260) {   // rooftop plant on larger flat roofs
            const w = Math.min(5, radT * .35) / 2 * ikk; box(mx + (hash1(bi * 3) - .5) * radT * .5 * ikk, -(mz + (hash1(bi * 5) - .5) * radT * .5 * ikk), w, w, roof, roof + 2.6, L_PLANT);
        }
        if (lm) {
            const y0 = roof + rh, th2 = hv, mw = .3 * ikk;
            if (lm.t === 'setback') {
                const hh = lm.extra - 9, sp = contour.map(v => [mx + (v.x - mx) * .62, mz + (v.y - mz) * .62]); let ua = 0;
                for (let i = 0; i < sp.length; i++) { const p = sp[i], q = sp[(i + 1) % sp.length], dx = q[0] - p[0], dn = q[1] - p[1], l = Math.hypot(dx, dn); if (l < 1e-9) continue; quadWall(p[0], -p[1], q[0], -q[1], y0, y0 + hh, dn / l, dx / l, c3, ua, ua + l * kk, y0 - gLo, y0 + hh - gLo, 0); ua += l * kk; }
                let tf = []; try { tf = THREE.ShapeUtils.triangulateShape(sp.map(p => new THREE.Vector2(p[0], p[1])), []); } catch (e) { tf = []; }
                const tb = vc; sp.forEach(p => push(p[0], y0 + hh, -p[1], 0, 1, 0, rcol.r, rcol.g, rcol.b, p[0], p[1], 1)); for (const f of tf) { const a = sp[f[0]], bq = sp[f[1]], c = sp[f[2]], s = (bq[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (bq[1] - a[1]); if (s >= 0) idx.push(tb + f[0], tb + f[1], tb + f[2]); else idx.push(tb + f[0], tb + f[2], tb + f[1]); }
                box(mx, -mz, mw, mw, y0 + hh, y0 + lm.extra, L_METAL);
            } else box(mx, -mz, mw, mw, y0, y0 + lm.extra, L_METAL);
        }
        if (bSt.ruin && dmg === 0) {                           // rubble mound: shown by the collapse animation as the building comes down
            const mh = Math.min(Math.max(hv * .16, 1.3), 8), rcc = c3.clone().lerp(L_RUIN, .5), ob = [], ib = [];
            cur.thr = hv;
            contour.forEach((v, i) => ob.push(rpush(v.x, gOut[i] + .2, -v.y, rcc)));
            contour.forEach(v => { const x = mx + (v.x - mx) * .55, z = mz + (v.y - mz) * .55; ib.push(rpush(x, gHi + mh * (.6 + .3 * hash1(x * 3.1 + z)), -z, rcc)); });
            const ctr = rpush(mx, gHi + mh, -mz, rcc);
            for (let i = 0; i < nC; i++) { const j = (i + 1) % nC; ri.push(ob[i], ob[j], ib[j], ob[i], ib[j], ib[i], ib[i], ib[j], ctr); }
        }
    }
    if (!idx.length) return { cx, cy, mesh: null, ruin: null, gen: bGen };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('wuv', new THREE.Float32BufferAttribute(wuv, 2)); g.setAttribute('aB', new THREE.Float32BufferAttribute(aBa, 4)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(aIa, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const mesh = new THREE.Mesh(g, bldMaterial(det ? 'detail' : 'plain')); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    const c = { cx, cy, mesh, ruin: null, gen: bGen }; buildGroup.add(mesh); mesh.position.set(wx(cx), 0, wz(cy)); mesh.scale.set(W.k, W.ex, W.k); mesh.updateMatrix();
    if (ri.length) {
        const rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(rcl, 3));
        rg.setAttribute('wuv', new THREE.Float32BufferAttribute(rw, 2)); rg.setAttribute('aB', new THREE.Float32BufferAttribute(rB, 4)); rg.setAttribute('aInfo', new THREE.Float32BufferAttribute(rI, 3)); rg.setIndex(new THREE.BufferAttribute(new Uint32Array(ri), 1));
        const rm = new THREE.Mesh(rg, bldMaterial('ruin')); rm.frustumCulled = false; rm.matrixAutoUpdate = false; c.ruin = rm; buildGroup.add(rm); rm.position.copy(mesh.position); rm.scale.copy(mesh.scale); rm.updateMatrix();
    }
    return c;
}
function updateBuildings() {
    bFrame++;
    const show = P.buildings && osm.count && (mode === 'free' || mode === 'flat');
    if (!show) { if (chunks.size) { chunks.forEach(disposeChunk); chunks.clear(); dirty = true; } return; }
    const stale = []; chunks.forEach((c, k) => { if (c.gen !== bGen) stale.push(k); });
    stale.forEach(k => { disposeChunk(chunks.get(k)); chunks.delete(k); dirty = true; });
    if (bFrame % 6 && !dirty) return;
    const px = m2wx(camera.position.x), py = m2wz(camera.position.z), cmx = mode === 'flat' ? cam.tx : px, cmy = mode === 'flat' ? cam.ty : py;
    const agl = camera.position.y - groundY(camera.position.x, camera.position.z);
    const R = mode === 'flat' ? Math.max(P.bRange, 1500) : P.bRange;
    if (agl > Math.max(25000, R * 8)) { if (chunks.size) { chunks.forEach(disposeChunk); chunks.clear(); dirty = true; } return; }
    const want = [];
    osm.grid.forEach((l, k) => { const [la, lo] = cellLL(k); const d = Math.hypot(lng2mx(lo) - cmx, lat2my(la) - cmy) * W.k; if (d < R + 800) want.push([d, k]); });
    want.sort((a, b) => a[0] - b[0]);
    const keep = new Set(want.slice(0, 60).map(w => w[1]));
    chunks.forEach((c, k) => { if (!keep.has(k)) { const [la, lo] = cellLL(k); if (Math.hypot(lng2mx(lo) - cmx, lat2my(la) - cmy) * W.k > R * 1.5 + 1500 || !keep.has(k)) { disposeChunk(c); chunks.delete(k); dirty = true; } } });
    const t0 = performance.now();
    for (const [, k] of want.slice(0, 60)) { if (chunks.has(k)) continue; if (performance.now() - t0 > 8) break; try { chunks.set(k, buildChunk(k) || { mesh: null, gen: bGen }); } catch (e) { console.warn('earth3d: buildings', e); chunks.set(k, { mesh: null, gen: bGen }); } dirty = true; }
}

/* ============================ your places in 3D ============================
   Placemarks and links' sites become pins with labels, paths and polygons become lines draped over the terrain (hidden behind hills).
   Data comes from AE_EGG_HOST.getPlaces(), the same visible items the 2D map draws. */
let placeSig = '', placeGen = -1, pinList = [], lineList = [];
/* 1.25.7: marker HTML comes from the 2D icon code; scripts, frames, on* handlers and javascript: links are removed in case a name or icon ever comes from an imported file */
function cleanHTML(h) {
    const t = document.createElement('template'); t.innerHTML = String(h);
    t.content.querySelectorAll('script,iframe,object,embed,link,meta,style').forEach(n => n.remove());
    t.content.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { const v = a.value.trim().toLowerCase(); if (/^on/i.test(a.name) || ((a.name === 'href' || a.name === 'src' || a.name === 'xlink:href') && /^(javascript|vbscript):/.test(v))) n.removeAttribute(a.name); }));
    return t.innerHTML;
}
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LINE_VS = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 oth; attribute float side; uniform float uWidth, uFocal, uLift;
void main(){
  vec3 wp=(modelMatrix*vec4(position,1.0)).xyz; vec3 wq=(modelMatrix*vec4(oth,1.0)).xyz;
  vec3 dh=vec3(wq.x-wp.x,0.0,wq.z-wp.z); float hl=length(dh); dh = hl>1e-6 ? dh/hl : vec3(1.0,0.0,0.0);
  vec3 perp=vec3(dh.z,0.0,-dh.x); float dist=length(wp-cameraPosition); float hw=0.5*uWidth*dist/uFocal;
  wp += perp*side*hw - dh*hw; wp.y += uLift + dist*0.0025;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0);
  #include <logdepthbuf_vertex>
}`;
const LINE_FS = `#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
void main(){
  #include <logdepthbuf_fragment>
  gl_FragColor=vec4(uColor,1.0);
  #include <encodings_fragment>
}`;
function pointLL(p) { return Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lng]; }
function makeLine(item) {
    let pts = item.pts.map(pointLL).filter(p => p[0] === p[0] && p[1] === p[1]); if (item.closed && pts.length > 2) pts.push(pts[0]); if (pts.length < 2) return null;
    const m = pts.map(p => [lng2mx(p[1]), lat2my(p[0]), p[0], p[1]]); let total = 0; for (let i = 1; i < m.length; i++) total += Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]) * Math.cos(m[i][2] * D2R);
    const maxStep = Math.max(15, total / 3000), dense = [m[0]];
    for (let i = 1; i < m.length; i++) {
        const a = m[i - 1], b = m[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.cos(b[2] * D2R), n = clamp(Math.ceil(len / maxStep), 1, 400);
        for (let s = 1; s <= n; s++) { const t = s / n; dense.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]); }
    }
    const cx = dense[0][0], cy = dense[0][1], n = dense.length, pos = [], oth = [], side = [], idx = [];
    const P = dense.map(d => [d[0] - cx, groundLL(d[2], d[3]), -(d[1] - cy)]);
    for (let i = 0; i < n - 1; i++) {
        const A = P[i], B = P[i + 1], o = pos.length / 3;
        pos.push(...A, ...A, ...B, ...B); oth.push(...B, ...B, ...A, ...A); side.push(1, -1, 1, -1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('oth', new THREE.Float32BufferAttribute(oth, 3)); g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const col = new THREE.Color(item.color || '#4d7c0f').convertSRGBToLinear();
    const mat = new THREE.ShaderMaterial({ vertexShader: LINE_VS, fragmentShader: LINE_FS, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Vector3(col.r, col.g, col.b) }, uWidth: { value: clamp(Number(item.w) || 3, 2, 10) }, uFocal: { value: focalPx }, uLift: { value: 1.2 } } });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.userData = { cx, cy, id: item.id, dense: dense.map(d => [d[0], d[1], d[2], d[3]]) };
    return mesh;
}
function placePlaceMesh(mesh) { mesh.position.set(wx(mesh.userData.cx), 0, wz(mesh.userData.cy)); mesh.scale.set(W.k, W.ex, W.k); mesh.updateMatrix(); }
function clearPlaces() {
    lineList.forEach(l => { placeGroup.remove(l); l.geometry.dispose(); l.material.dispose(); }); lineList = [];
    pinList.forEach(p => p.el.remove()); pinList = [];
}
function rebuildPlaces(list) {
    if (!placeGroup) return; clearPlaces(); let pins = 0, lines = 0;
    for (const it of list) {
        if (it.pts) { if (lines >= 800) continue; try { const m = makeLine(it); if (m) { placeGroup.add(m); placePlaceMesh(m); lineList.push(m); lines++; } } catch (e) { console.warn('earth3d: line', e); } }
        else if (it.lat != null && pins < 2500) {
            const el = document.createElement('div'); el.className = 'e3d-pin'; el.style.display = 'none';
            const ic = /^fa-[a-z0-9-]+$/.test(it.icon || '') ? '<i class="fas ' + it.icon + '"></i>' : '';
            let mk = null; if (it.type === 'placemark' && AEH.markerHTML) { try { mk = AEH.markerHTML(it.icon, it.color, it.rr, it.rt); } catch (e) { console.debug(e); } }     // 1.25.5: the same icon as the 2D map
            if (mk && mk.html) {
                el.classList.add('e3d-ic');
                el.innerHTML = '<div class="e3d-icon" style="left:' + (-mk.anchor[0]) + 'px;top:' + (-mk.anchor[1]) + 'px;width:' + mk.size[0] + 'px;height:' + mk.size[1] + 'px">' + cleanHTML(mk.html) + '</div>' + (it.lbl && it.name ? '<div class="e3d-lab" style="left:' + (mk.size[0] - mk.anchor[0] + 4) + 'px">' + escHtml(it.name) + '</div>' : '');
            } else
            el.innerHTML = '<div class="e3d-dot" style="--c:' + escHtml(it.color || '#4d7c0f') + '">' + ic + '</div>' + (it.lbl && it.name ? '<div class="e3d-lab">' + escHtml(it.name) + '</div>' : '');
            pinsEl.appendChild(el); pinList.push({ el, id: it.id, kind: it.type, mx: lng2mx(it.lng), my: lat2my(it.lat), h: groundLL(it.lat, it.lng), shown: false, occ: false, hasLab: !!(it.lbl && it.name) }); pins++;
        }
    }
    applyHover(); dirty = true;
}
function placesSig(list) { let s = list.length + ':'; for (const p of list) s += p.id + '|' + (p.name || '') + '|' + p.color + '|' + (p.rr || 0) + ',' + (p.rt || 0) + '|' + (p.lbl ? 1 : 0) + '|' + (p.icon || '') + '|' + (p.pts ? p.pts.length + ',' + (p.pts.length <= 12 ? p.pts.map(pointLL).join('/') : pointLL(p.pts[0]) + ',' + pointLL(p.pts[p.pts.length - 1])) + ',' + p.w : p.lat + ',' + p.lng) + ';'; return s; }
function syncPlaces(force) {
    if (!placeGroup || !AEH.getPlaces || mode !== 'free' && !force) return;
    let list = []; try { list = AEH.getPlaces() || []; } catch (e) { console.debug(e); }
    const sig = placesSig(list); if (!force && sig === placeSig && placeGen === terrainGen) return;
    placeSig = sig; placeGen = terrainGen; rebuildPlaces(list); renderPanelSoon();
}
/* hovering an item in the Places list highlights it here, like the green ring / thick line on the 2D map (the host calls Earth3D.setHover(node) / setHover(null)) */
let hoverId = null, hoverType = '';
let hoverGreen = null;   // made on first use: three.js is loaded when 3D is first opened
function setHover(node) { hoverId = node && node.id != null && node.type !== 'folder' && node.type !== 'kml' ? node.id : null; hoverType = node ? node.type : ''; applyHover(); }
function applyHover() {
    if (!THREE) return; if (!hoverGreen) hoverGreen = new THREE.Color('#65a30d').convertSRGBToLinear();
    pinList.forEach(p => { const on = hoverId != null && p.id === hoverId; if (p.hl !== on) { p.hl = on; p.el.classList.toggle('e3d-hl', on); p.el.style.setProperty('--hl', hoverType === 'los' ? '#ea580c' : '#65a30d'); } });
    lineList.forEach(l => {
        const on = hoverId != null && l.userData.id === hoverId, u = l.material.uniforms;
        if (on && !l.userData.base) { l.userData.base = { c: u.uColor.value.clone(), w: u.uWidth.value }; u.uColor.value.set(hoverGreen.r, hoverGreen.g, hoverGreen.b); u.uWidth.value = Math.max(l.userData.base.w + 3, 6); }
        else if (!on && l.userData.base) { u.uColor.value.copy(l.userData.base.c); u.uWidth.value = l.userData.base.w; l.userData.base = null; }
    });
    dirty = true;
}
const _pv = { x: 0, y: 0, z: 0 };
function updatePins() {
    if (!pinList.length) return;
    const show = mode === 'free' && P.places, cp = camera.position, f = camera.getWorldDirection(tmpV).clone();
    for (let i = 0; i < pinList.length; i++) {
        const p = pinList[i]; if (!show) { if (p.shown) { p.el.style.display = 'none'; p.shown = false; } continue; }
        const x = wx(p.mx), y = p.h * W.ex, z = wz(p.my), dx = x - cp.x, dy = y - cp.y, dz = z - cp.z, dist = Math.hypot(dx, dy, dz);
        const front = dx * f.x + dy * f.y + dz * f.z > 1;
        let ok = front && dist < 4e5;
        let sx = 0, sy = 0;
        if (ok) { tmpV.set(x, y, z).project(camera); sx = (tmpV.x * 0.5 + 0.5) * viewW; sy = (-tmpV.y * 0.5 + 0.5) * viewH; ok = sx > -40 && sx < viewW + 40 && sy > -20 && sy < viewH + 60; }
        if (ok && (frameNo + i) % 8 === 0) {                                              // is a hill in the way? (checked for a few pins per frame)
            let occ = false; const tol = 2 + dist * 0.004;
            for (let s = 1; s < 20; s++) { const t = s / 20 * 0.97; if (groundY(cp.x + dx * t, cp.z + dz * t) > cp.y + dy * t + tol) { occ = true; break; } }
            p.occ = occ;
        }
        ok = ok && !p.occ;
        if (!ok) { if (p.shown) { p.el.style.display = 'none'; p.shown = false; } continue; }
        if (!p.shown) { p.el.style.display = ''; p.shown = true; }
        p.sx = sx; p.sy = sy; p.el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
        if (p.hasLab) { const near = dist < 12000; if (p.near !== near) { p.near = near; p.el.classList.toggle('e3d-nolab', !near); } }
    }
}
function updateLines() { for (const l of lineList) l.material.uniforms.uFocal.value = focalPx; }

/* ============================ sidebar panel ============================ */
let panelHost = null, panelTimer = 0;
function renderPanelSoon() { if (!panelHost || panelTimer) return; panelTimer = setTimeout(() => { panelTimer = 0; if (panelHost && panelHost.isConnected && panelHost.firstElementChild && panelHost.firstElementChild.id === 'e3d-p-load') renderPanel(panelHost); }, 120); }
const osmInput = document.createElement('input'); osmInput.type = 'file'; osmInput.accept = '.pbf'; osmInput.style.display = 'none'; document.body.appendChild(osmInput);
osmInput.addEventListener('change', () => { if (osmInput.files.length) loadOsmFiles(osmInput.files); osmInput.value = ''; });
/* "Load .osm.pbf file" on the 3D page opens Settings > Imported data (the host answers the event and sets detail.handled); without a host the file chooser opens as before. */
function openImportPage() { const d = { group: 'imported', focus: 'osm', handled: false }; try { window.dispatchEvent(new CustomEvent('ae:open-settings', { detail: d })); } catch (e) { console.debug(e); } if (!d.handled) osmInput.click(); }
function renderPanel(host) {
    panelHost = host; host.innerHTML = ''; host.classList.add('e3d-panel');
    const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
    const load = el(`<button type="button" class="e3d-sec" id="e3d-p-load"><i class="fas fa-file-import"></i> Load .osm.pbf file…</button>`); load.addEventListener('click', openImportPage); host.appendChild(load);
    host.appendChild(el(`<div class="e3d-note">${store.size ? '<b>' + store.size + '</b> HGT tile' + (store.size === 1 ? '' : 's') + ' give the ground its height.' : 'No HGT terrain is loaded, so the ground will be flat. Import HGT files in Settings > Imported data.'}</div>`));
    host.appendChild(el('<div class="static-heading">Terrain</div>'));
    const slider = (label, min, max, step, val, fmt, onch) => {
        const r = el(`<div class="e3d-row"><label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><output>${fmt(val)}</output></div>`), i = r.querySelector('input'), o = r.querySelector('output');
        i.addEventListener('input', () => { o.textContent = fmt(+i.value); onch(+i.value); }); host.appendChild(r);
    };
    const toggle = (label, sub, get, set) => {     // the app's own toggle row: switch, label, sub label
        const r = el(`<div class="toggle-row${get() ? ' active' : ''}" role="switch" aria-checked="${!!get()}" tabindex="0"><div class="toggle-switch"></div><div class="toggle-label"><div class="toggle-label-main">${label}</div><div class="toggle-label-sub">${sub}</div></div></div>`);
        const flip = () => { set(!get()); r.classList.toggle('active', !!get()); r.setAttribute('aria-checked', String(!!get())); };
        r.addEventListener('click', flip); r.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } }); host.appendChild(r);
    };
    slider('Exaggeration', 1, 5, 0.1, P.exag, v => v.toFixed(1) + '×', v => { P.exag = v; W.ex = v; savePrefs(); placeAll(); });
    slider('Relief shading', 0, 1, 0.05, P.shade, v => Math.round(v * 100) + '%', v => { P.shade = v; savePrefs(); if (renderer) applyLights(); });
    slider('Detail', 200, 700, 20, 900 - P.detail, v => v >= 600 ? 'High' : v >= 400 ? 'Med' : 'Low', v => { P.detail = 900 - v; savePrefs(); dirty = true; });
    const im = el(`<div class="e3d-row"><label>Ground colour</label><select><option value="map">Map / imagery</option><option value="elev">Elevation colours</option><option value="plain">Plain relief</option></select></div>`);
    const sel = im.querySelector('select'); sel.value = P.imagery; sel.addEventListener('change', () => { P.imagery = sel.value; savePrefs(); nodes.forEach(n => { n.texEntry = null; if (n.mat) { n.mat.map = null; n.mat.vertexColors = true; n.mat.needsUpdate = true; } }); dirty = true; }); host.appendChild(im);
    if (window.EdgeFall) {         // 1.25.9: the waterfall at the end of the data
        toggle('Edge of the world waterfall', 'Where the map runs out of data (Tasmania region) the sea falls into the abyss', () => EdgeFall.isOn(), v => { EdgeFall.setOn(v); dirty = true; });
        const wf = el('<div class="e3d-row"><label>Waterfall style</label><select>' + EdgeFall.styles().map(s => '<option value="' + s[0] + '"' + (s[0] === EdgeFall.style() ? ' selected' : '') + '>' + s[1] + '</option>').join('') + '</select></div>');
        wf.querySelector('select').addEventListener('change', e => EdgeFall.setStyle(e.target.value)); host.appendChild(wf);
    }
    toggle('Distance haze', 'Fade the far terrain into the sky', () => P.haze, v => { P.haze = v; savePrefs(); dirty = true; });
    host.appendChild(el('<div class="static-heading">Buildings</div>'));
    host.appendChild(el(`<div class="e3d-note">${osm.count ? '<b>' + osm.count.toLocaleString() + '</b> buildings from ' + (osm.name || 'a stored file') + '. Go to or remove them in Settings > Imported data.' : 'Import an OpenStreetMap extract (.osm.pbf, for example from Geofabrik or BBBike) to show 3D buildings. You can also drop the file on the map.'}</div>`));
    toggle('Show buildings', 'Extruded from the footprints and heights in the file', () => P.buildings, v => { P.buildings = v; savePrefs(); dirty = true; });
    slider('View distance', 500, 8000, 250, P.bRange, v => (v / 1000).toFixed(1) + ' km', v => { P.bRange = v; savePrefs(); dirty = true; });
    { const r = el(`<div class="e3d-row"><label>Building style</label><select><option value="plain">Plain (simple blocks)</option><option value="detailed">Detailed (the Hobart Rampage buildings: windows, glass towers, pitched roofs, roof plant)</option><option value="skyline">Skyline (Detailed plus the Rampage tower setbacks and masts)</option></select></div>`), sel = r.querySelector('select'); sel.value = P.bStyle === 'detailed' || P.bStyle === 'skyline' ? P.bStyle : 'plain'; sel.title = 'How the 3D buildings are drawn, on the map and in the eggs that use them'; sel.addEventListener('change', () => { P.bStyle = sel.value; P.bStyleSet = true; savePrefs(); rebuildBuildingsSoon(); dirty = true; }); host.appendChild(r); }
    host.appendChild(el('<div class="static-heading">Map loading</div>'));
    toggle('Load ahead', 'Quietly fetches the map around and ahead of where the view is heading, so it is already there when you pan or turn', () => P.prefetch, v => { P.prefetch = v; savePrefs(); });
    { const r = el(`<div class="e3d-row"><label>Saved map tiles</label><select><option value="0">Off</option><option value="100">100 MB</option><option value="300">300 MB</option><option value="1000">1 GB</option><option value="3000">3 GB</option></select><button type="button" class="e3d-clear" style="margin-left:8px">Clear</button></div>`), sel = r.querySelector('select'), clr = r.querySelector('button');
      sel.value = String([0, 100, 300, 1000, 3000].includes(P.tileMB) ? P.tileMB : 300); sel.title = 'Map imagery kept in this browser so places you have been are instant next time (least recently used are dropped first)';
      sel.addEventListener('change', () => { P.tileMB = +sel.value; savePrefs(); if (P.tileMB > 0) tc.evict(P.tileMB * 1048576 * .85); else tc.clear() });
      clr.addEventListener('click', async () => { clr.disabled = true; await tc.clear(); clr.textContent = 'Cleared'; setTimeout(() => { clr.disabled = false; clr.textContent = 'Clear' }, 1500) }); host.appendChild(r); }
    slider('Height scale', 0.5, 3, 0.1, P.bScale, v => v.toFixed(1) + '×', v => { P.bScale = v; savePrefs(); rebuildBuildingsSoon(); });
    host.appendChild(el('<div class="static-heading">Your places</div>'));
    toggle('Show my places in 3D', 'Placemarks as pins, paths and polygon outlines draped on the ground (what is visible in the Places list)', () => P.places, v => { P.places = v; savePrefs(); if (placeGroup) placeGroup.visible = mode === 'free' && P.places; dirty = true; });
    host.appendChild(el(`<div class="e3d-note">${pinList.length + lineList.length ? '<b>' + pinList.length + '</b> pins and <b>' + lineList.length + '</b> lines shown.' : 'Nothing to show yet: add placemarks or paths on the map.'}</div>`));
    host.appendChild(el('<div class="static-heading">Controls</div>'));
    const pick = (label, key, list, def) => { const r = el(`<div class="e3d-row"><label>${label}</label><select>${list.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>`), s = r.querySelector('select'); s.value = C.PF[key] || def; s.addEventListener('change', () => { C.setPref(key, s.value); lastNeedle = -999; updateCompass(); }); host.appendChild(r); };
    pick('3D controls', 'ctl', C.MODES.map(m => [m, C.NAMES[m]]), 'cube'); pick('View cube', 'cube', [['cad', 'CAD cube (default)'], ['model', 'Model cube'], ['showroom', 'Showroom cube'], ['glass', 'Glass dock cube']], 'cad'); pick('Compass', 'compass', C.CSK, 'classic'); pick('Compass type', 'cmode', [['needle', 'Needle turns'], ['dial', 'Dial turns']], 'needle'); pick('2D / 3D button', 'tog', [['icon', 'Icon'], ['text', 'Text']], 'icon');
    host.appendChild(el('<div class="static-heading">Moving around</div>'));
    host.appendChild(el(`<table class="e3d-help"><tr><td>Drag</td><td>Grab the ground and move it</td></tr><tr><td>Right-drag, Ctrl-drag</td><td>Turn and tilt around the view centre</td></tr><tr><td>Scroll, double-click</td><td>Zoom towards the pointer</td></tr><tr><td>Arrows</td><td>Move (Shift: turn and tilt)</td></tr><tr><td>+ / −, Home</td><td>Zoom, reset the view</td></tr><tr><td>Compass (2D)</td><td>Drag the ring to rotate the map, click for north</td></tr><tr><td>View cube, Orbit, Fly</td><td>The 3D controls (choose them above)</td></tr><tr><td>Touch</td><td>Drag, pinch, twist, two fingers up or down to tilt</td></tr></table>`));
    host.appendChild(el(`<div class="e3d-note">Easter eggs are switched off in 3D and while the map is rotated (they are flat, north-up drawings), except the Track Day race egg, which also runs in 3D.</div>`));
}
function flyTo(lat, lng, range) {
    if (mode === 'flat') { if (!freeOrWarn()) return; }
    if (mode !== 'free') return; vel.x = vel.y = 0; goal.tx = lng2mx(lng); goal.ty = lat2my(lat); goal.th = groundMerc(goal.tx, goal.ty); goal.range = range || goal.range; goal.pitch = Math.max(goal.pitch, 0.9); dirty = true;
    if (Math.hypot(goal.tx - cam.tx, goal.ty - cam.ty) > 5e4) { cam.tx = goal.tx; cam.ty = goal.ty; cam.th = goal.th; ensureOrigin(cam.tx, cam.ty, true); }
}

/* ============================ 3D overlay hook (EGG-HOOK:BEGIN overlay) ============================
   Lets an optional plug-in (the Track Day race egg, trackday-egg/trackday-egg.js) put its own three.js objects into this scene.
   add({ group, update() }) / remove(o): group is added to the scene; update() runs every frame just before the render.
   llToWorld(lat,lng) -> { x, y, z } world position on the terrain (y includes the exaggeration); scaleAt(lat): world units per real metre;
   groundAt(lat,lng): terrain height in world units; view(): camera, FOV, viewW/viewH, ex; invalidate(): ask for a redraw. */
const overlays = new Set();
const overlayApi = {
    ready: () => !!(renderer && scene),
    add(o) { overlays.add(o); if (scene && o.group && o.group.parent !== scene) scene.add(o.group); dirty = true; },
    remove(o) { if (!overlays.delete(o)) return; if (scene && o.group) scene.remove(o.group); dirty = true; },
    llToWorld: (lat, lng) => ({ x: (lng2mx(lng) - W.ox) * W.k, y: groundLL(lat, lng) * W.ex, z: -(lat2my(lat) - W.oy) * W.k }),
    scaleAt: lat => W.k / Math.cos(clamp(lat, -85, 85) * D2R),
    groundAt: (lat, lng) => groundLL(lat, lng) * W.ex,
    view: () => ({ camera, FOV, viewW, viewH, ex: W.ex, mode }),
    invalidate: () => { dirty = true; },
    setClip: planes => { if (renderer) { renderer.clippingPlanes = planes || []; dirty = true; } }      // 1.25.9: global clipping planes (the edge-of-the-world waterfall cuts the ground off at the data edge)
};
/* EGG-HOOK:END overlay */


/* ============================ buildings hook for the Tasmania what-if raids (tas-raid-egg/tas-raid-egg.js, 1.23.0) ============================
   count(); near(lat,lng,radiusM) -> [{ i, lat, lng (centroid), pts (lat,lng pairs), h, dmg }]; damage(indices, level 0|1|2) re-meshes the touched cells; reset() clears all damage. */
const buildingsApi = {
    count: () => osm.count,
    /* 1.29.11: the streets kept from the .osm.pbf, for the Rampage (nothing draws them in the normal map): [{ cls: 'residential', pts: [[lat, lng], ...] }] with at least one point inside the radius */
    roads(lat, lng, rM) {
        const R = osm.roads, out = []; if (!R) return out; const dLa = rM / 111320, dLo = rM / (111320 * Math.cos(lat * D2R)), names = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'];
        for (let i = 0; i < R.cls.length; i++) {
            const a = R.start[i], z = R.start[i + 1]; let hit = false; for (let k = a; k < z; k += 2) if (Math.abs(R.coords[k] - lat) < dLa && Math.abs(R.coords[k + 1] - lng) < dLo) { hit = true; break; }
            if (!hit) continue; const pts = []; for (let k = a; k < z; k += 2) pts.push([R.coords[k], R.coords[k + 1]]); out.push({ cls: names[R.cls[i]], pts });
        }
        return out;
    },
    near(lat, lng, rM) {
        const out = [], dLa = rM / 111320, dLo = rM / (111320 * Math.cos(lat * D2R)), y0 = Math.floor((lat - dLa) / CELL), y1 = Math.floor((lat + dLa) / CELL), x0 = Math.floor((lng - dLo) / CELL), x1 = Math.floor((lng + dLo) / CELL);
        for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
            const l = osm.grid.get(iy * 100000 + ix); if (!l) continue;
            for (const bi of l) {
                const b = osm.buildings[bi]; if (!b || !b.pts) continue; const n = b.pts.length / 2; let sa = 0, so = 0; for (let k = 0; k < n; k++) { sa += b.pts[k * 2]; so += b.pts[k * 2 + 1]; }
                const cla = sa / n, clo = so / n; if (Math.abs(cla - lat) > dLa || Math.abs(clo - lng) > dLo) continue;
                out.push({ i: bi, lat: cla, lng: clo, pts: b.pts, h: b.h || 6, dmg: b.dmg | 0, name: b.name || '' });
            }
        }
        return out;
    },
    damage(list, level) {
        const keys = new Set();
        for (const i of list) { const b = osm.buildings[i]; if (!b || !b.pts) continue; b.dmg = level; keys.add(cellKey(b.pts[0], b.pts[1])); }
        keys.forEach(k => { const c = chunks.get(k); if (c) { disposeChunk(c); chunks.delete(k); } }); dirty = true;
    },
    /* 1.29.4 per-building animation (the Hobart Rampage engine's collapse and burn): state(i, collapse 0..1, burn 0..1, leanDirection radians, lean) draws building i sinking, leaning and crumbling from the top
       with a hot edge, charred with glowing windows while it burns, and (collapse > .5) a rubble mound growing in its place; animate(true) makes the map build the rubble mounds,
       stateReset() puts every building back. Nothing is re-meshed per frame: it all runs from one float texture in the shader. */
    state(i, p, burn, lean, leanA) { ensureState(); if (!(i >= 0 && i < bSt.n)) return; const o = i * 4, d = bSt.data; d[o] = p; d[o + 1] = burn; d[o + 2] = lean; d[o + 3] = leanA; bSt.dirty = true; dirty = true; },
    stateReset() { if (bSt.data) bSt.data.fill(0); bSt.dirty = true; dirty = true; },
    animate(on) { on = !!on; if (bSt.ruin !== on) { bSt.ruin = on; rebuildBuildingsSoon(); } },
    reset() { const keys = new Set(); osm.buildings.forEach(b => { if (b && b.dmg) { b.dmg = 0; keys.add(cellKey(b.pts[0], b.pts[1])); } }); keys.forEach(k => { const c = chunks.get(k); if (c) { disposeChunk(c); chunks.delete(k); } }); dirty = true; return keys.size; }
};

/* ============================ LOOK (1.29.7): time of day, haze and glow ============================
   Earth3D.look.set({ tod: 'dawn'|'day'|'sunset'|'dusk'|'night', bloom: true, bloomStr: .6, haze: 1 }) re-lights the 3D view the way the Hobart Rampage engine does: coloured sun (or moon), sky
   gradient, haze, lit windows at night, a bloom (glow) pass and a vignette. Earth3D.look.off() puts the normal map look back. The glow loads the three.js post-processing scripts on first use
   (needs internet once); without them the rest of the look still applies. */
const TOD = {
    dawn: { elev: 5, az: 95, sun: '#ffb27a', lI: 2.6, zen: '#35527f', hor: '#f4b79a', hs: '#8fa6c8', amb: .55, fog: '#d9b6a3', night: .25, bl: .5, fk: 1 },
    day: { elev: 52, az: 200, sun: '#fff1da', lI: 3.4, zen: '#2c68b4', hor: '#bcd7ee', hs: '#9bbbe0', amb: .62, fog: '#bcd0e0', night: 0, bl: .25, fk: .7 },
    sunset: { elev: 7, az: 262, sun: '#ffae6a', lI: 2.7, zen: '#26396d', hor: '#ff8a55', hs: '#a58bb8', amb: .5, fog: '#d9835c', night: .35, bl: .6, fk: 1.1 },
    dusk: { elev: -2, az: 268, sun: '#ff6a3a', lI: .7, zen: '#10173a', hor: '#7c4666', hs: '#42507e', amb: .42, fog: '#5b3f5e', night: .8, bl: .8, fk: 1.3 },
    night: { elev: -20, az: 262, sun: '#7f9bd6', lI: .55, zen: '#03050e', hor: '#0e1a33', hs: '#25335b', amb: .34, fog: '#0a1226', night: 1, bl: .9, fk: 1.4, moon: [38, 120] }
};
const look = { dome: null, on: false, tod: 'sunset', bloom: true, bloomStr: .6, haze: 1, T: null, saved: null, comp: null, bloomPass: null, loading: null, vig: null, fogC: null };
const lin = h => new THREE.Color(h).convertSRGBToLinear();
function lookApply() {
    const T = TOD[look.tod]; if (!T || !renderer) return; look.T = T;
    if (!look.saved) look.saved = { sc: sun.color.clone(), si: sun.intensity, sp: sun.position.clone(), ac: ambient.color.clone(), ai: ambient.intensity, fc: scene.fog.color.clone() };
    const dir = T.moon && T.elev < -4 ? T.moon : [T.elev, T.az], e = dir[0] * D2R, a = dir[1] * D2R;
    sun.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(1000);
    sun.color.copy(lin(T.sun)); sun.intensity = T.lI / Math.PI * (T.elev > -4 ? 1 : .2) + (T.elev > -4 ? 0 : .05);
    ambient.color.copy(lin(T.hs)).lerp(new THREE.Color(1, 1, 1), .35); ambient.intensity = T.amb;
    look.fogC = lin(T.fog); scene.fog.color.copy(look.fogC);
    if (!bU.uSkyHor.value) bU.uSkyHor.value = new THREE.Color(); bU.uSkyHor.value.copy(lin(T.hor)); bU.uNight.value = T.night;
    if (look.bloomPass) look.bloomPass.strength = look.bloomStr * (.6 + T.bl);
    if (!look.vig) { look.vig = document.createElement('div'); look.vig.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,.4) 100%)'; root.appendChild(look.vig) }
    look.vig.style.display = ''; look.on = true; dirty = true;
}
/* 1.29.10: a real sky dome (the Rampage engine's sky: horizon-to-zenith gradient, sun glow and disc, clouds, stars at night). It is part of the scene, so the glow pass keeps it
   (the old CSS gradient behind a transparent canvas turned black once the glow composited the frame). */
function skyDome() {
    if (look.dome) return look.dome;
    const U = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: bU.uTime, uCloud: { value: .7 } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: U,
        vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec3 vD;uniform vec3 uSun,uZen,uHor,uSunCol,uGround;uniform float uNight,uTime,uCloud;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){vec3 d=normalize(vD);float y=d.y;vec3 col=mix(uHor,uZen,pow(clamp(y,0.,1.),.45));float sd=max(dot(d,uSun),0.);
 col+=uSunCol*(pow(sd,6.)*.16+pow(sd,120.)*.5+smoothstep(.9996,.99985,sd)*1.6);
 if(y<0.)col=mix(uHor,uGround,clamp(-y*5.,0.,1.));
 if(y>.005){vec2 uv=d.xz/(y+.16)*1.3+vec2(uTime*.003,0.);float c=fbm(uv*1.6);c=smoothstep(.46,.82,c)*uCloud*smoothstep(.005,.16,y);
  vec3 cc=mix(uHor*.8+uZen*.2,uSunCol*.9+uHor*.5,pow(sd,3.)*.65+.2);col=mix(col,cc,c*.88);}
 if(uNight>.3&&y>0.){vec2 sp=floor(d.xz/(y+.3)*260.);float s=step(.9972,h21(sp));col+=vec3(s)*uNight*smoothstep(.03,.25,y)*.9;}
 gl_FragColor=vec4(col,1.);}` });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m); mesh.renderOrder = -100; mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
    return look.dome = { mesh, U };
}
function skyUpdate() {
    if (!look.on || !look.T || mode !== 'free') { if (look.dome) look.dome.mesh.visible = false; return; }
    const D = skyDome(), T = look.T, u = D.U; D.mesh.visible = true; D.mesh.position.copy(camera.position); D.mesh.scale.setScalar(Math.min(camera.far * .6, 1e6));
    u.uSun.value.copy(sun.position).normalize(); u.uZen.value.set(T.zen); u.uHor.value.set(T.hor); u.uSunCol.value.set(T.sun); u.uGround.value.set(T.fog).multiplyScalar(.55);   // (written as plain sRGB: a ShaderMaterial adds no output encoding) u.uNight.value = T.night;
}
function lookScript(urls) { return new Promise((res, rej) => { let i = 0; const next = () => { if (i >= urls.length) return rej(new Error('script')); const sc = document.createElement('script'); sc.src = urls[i++]; sc.onload = () => res(); sc.onerror = () => { sc.remove(); next() }; document.head.appendChild(sc) }; next() }); }
async function lookGlow() {
    if (look.comp || !look.bloom || !renderer) return;
    if (!look.loading) look.loading = (async () => {
        try {
            if (!THREE.UnrealBloomPass) for (const f of ['shaders/CopyShader', 'shaders/LuminosityHighPassShader', 'postprocessing/EffectComposer', 'postprocessing/RenderPass', 'postprocessing/ShaderPass', 'postprocessing/UnrealBloomPass'])
                await lookScript(['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/' + f + '.js', 'https://unpkg.com/three@0.128.0/examples/js/' + f + '.js']);
            const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight), pr = renderer.getPixelRatio(), g2 = renderer.capabilities.isWebGL2;
            const rt = g2 ? new THREE.WebGLMultisampleRenderTarget(w * pr, h * pr, { format: THREE.RGBAFormat }) : new THREE.WebGLRenderTarget(w * pr, h * pr, { format: THREE.RGBAFormat });
            rt.texture.encoding = THREE.sRGBEncoding;       // the scene is drawn sRGB-encoded into the buffer, so the final copy needs no conversion
            const comp = new THREE.EffectComposer(renderer, rt); comp.setPixelRatio(pr); comp.setSize(w, h);
            comp.addPass(new THREE.RenderPass(scene, camera));
            const bp = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), look.bloomStr * (.6 + (look.T ? look.T.bl : .5)), .7, .92); comp.addPass(bp);
            comp.addPass(new THREE.ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
                fragmentShader: 'uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);gl_FragColor=vec4(c.rgb,max(c.a,max(c.r,max(c.g,c.b))));}' }));   // (keeps glow over the see-through sky visible)
            look.comp = comp; look.bloomPass = bp; dirty = true;
        } catch (e) { console.warn('earth3d: glow unavailable', e); look.bloom = false }
        look.loading = null;
    })();
    return look.loading;
}
function lookResize() { if (look.comp && root) { const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight); look.comp.setPixelRatio(renderer.getPixelRatio()); look.comp.setSize(w, h); if (look.bloomPass) look.bloomPass.setSize(w, h) } }
function lookOff() {
    if (!look.on) return; look.on = false;
    if (look.saved && sun) { sun.color.copy(look.saved.sc); sun.position.copy(look.saved.sp); ambient.color.copy(look.saved.ac); scene.fog.color.copy(look.saved.fc); look.saved = null; applyLights() }
    bU.uNight.value = 0; if (look.vig) look.vig.style.display = 'none';
    if (look.comp) { try { look.comp.renderTarget1.dispose(); look.comp.renderTarget2.dispose(); if (look.bloomPass) look.bloomPass.dispose() } catch (e) { /* ignore */ } look.comp = null; look.bloomPass = null }
    dirty = true;
}
const lookApi = {
    set(o) { o = o || {}; if (o.tod != null) look.tod = o.tod; if (o.bloom != null) look.bloom = !!o.bloom; if (o.bloomStr != null) look.bloomStr = +o.bloomStr; if (o.haze != null) look.haze = Math.max(0, +o.haze);
        if (look.tod === 'off' || !TOD[look.tod]) { lookOff(); return false }
        if (!renderer) return false; lookApply(); if (look.bloom) lookGlow(); else if (look.comp) { const t = look.T; look.comp.renderTarget1.dispose(); look.comp.renderTarget2.dispose(); look.comp = null; look.bloomPass = null } return true; },
    off: () => lookOff(), isOn: () => look.on, glow: () => !!look.comp, tods: () => Object.keys(TOD)
};

/* ============================ camera hook for the egg camera (EggFocus, 1.21.0) ============================
   cam.get() -> { lat, lng, range (m), heading (deg, compass: the way the camera faces), pitch (deg from straight down) }; cam.goto({lat,lng,alt,range,heading,pitch}) sets the GOAL, the camera glides to it
   (only in free 3D; returns false otherwise). The user's own drag / wheel still win: set range and pitch once, then only the position and heading each frame. */
const camApi = {
    get: () => ({ lat: my2lat(cam.ty), lng: mx2lng(cam.tx), range: cam.range, heading: ((cam.heading / D2R) % 360 + 360) % 360, pitch: cam.pitch / D2R }),
    goto(o) {
        if (mode !== 'free') return false; vel.x = vel.y = 0;
        if (o.lat != null && o.lng != null) { goal.tx = lng2mx(o.lng); goal.ty = lat2my(o.lat); goal.th = groundMerc(goal.tx, goal.ty); }
        if (o.alt != null && o.lat != null) goal.th += o.alt * (W.k / Math.cos(clamp(o.lat, -85, 85) * D2R)) / W.ex;   // aim at the aircraft itself (height in drawn metres), not the ground under it
        if (o.range != null) goal.range = Math.max(MIN_RANGE, o.range);
        if (o.heading != null) goal.heading = cam.heading + angDiff(cam.heading, o.heading * D2R);
        if (o.pitch != null) goal.pitch = clamp(o.pitch * D2R, 0.0005, 1.5);
        if (o.jump) { cam.tx = goal.tx; cam.ty = goal.ty; cam.th = goal.th; cam.range = goal.range; cam.heading = goal.heading; cam.pitch = goal.pitch }   // 1.29.7: jump:true lands at once instead of gliding (used behind a loading screen)
        dirty = true; return true;
    }
};

/* ============================ public API ============================ */
window.Earth3D = {
    ver: '1.29.19',      // index.html compares this with APP_VERSION: a stale earth3d folder beside a newer index.html is reported
    overlay: overlayApi, cam: camApi, buildings: buildingsApi, look: lookApi,
    refreshPlaces: (id) => { try {       // 1.25.7: with an id only that one line is rebuilt (the Detail rectangle follows the pointer); without, all places
        if (id == null || !placeGroup) { syncPlaces(true); return; }
        const list = AEH.getPlaces() || [], it = list.find(x => x.id === id), i = lineList.findIndex(l => l.userData && l.userData.id === id);
        if (!it || !it.pts || i < 0) { syncPlaces(true); return; }
        const m = makeLine(it); if (!m) { syncPlaces(true); return; }
        const old = lineList[i]; placeGroup.remove(old); old.geometry.dispose(); old.material.dispose(); placeGroup.add(m); placePlaceMesh(m); lineList[i] = m; placeSig = placesSig(list); dirty = true;
    } catch (e) { console.debug('earth3d: refreshPlaces', e); } },
    pick: (x, y) => { if (mode !== 'free' || !camera || !catcher) return null; const q = llAt({ clientX: x, clientY: y }); return q ? { lat: q[0], lng: q[1] } : null; },   // 1.25.6: lat/lng of the terrain under a client pixel
    project: (lat, lng) => { if (mode !== 'free' || !camera || !catcher) return null; const q = projLL(lat, lng); if (!q) return null; const b = catcher.getBoundingClientRect(); return { x: b.left + q[0], y: b.top + q[1] }; },   // 1.25.5: client pixel of a lat/lng in the free 3D view (the Detail box connector)
    version: 1, enter: () => enter(), leave: () => leave(), toggle: () => (mode === 'off' ? enter() : leave()), isOn: () => mode !== 'off', mode: () => mode,
    renderPanel, loadOsmFiles, osmInfo: () => ({ count: osm.count, name: osm.name, bbox: osm.bbox ? Object.assign({}, osm.bbox) : null }), pickOsm: () => osmInput.click(),
    flyToBuildings: async () => { if (!osm.bbox) return false; if (mode === 'off') await enter(); flyTo((osm.bbox.la0 + osm.bbox.la1) / 2, (osm.bbox.lo0 + osm.bbox.lo1) / 2, 2500); return true; }, removeOsm: () => clearOsm(), flyTo, setHover, setBearing: d => setBearing(d), bearing: () => bearing,
    debug: { tc, hoverState: () => lineList.map(l => [l.userData.id, l.material.uniforms.uWidth.value]), cam, goal, P, osm, W, nodes, drawn: () => drawn, chunks, state: () => ({ mode, frameNo, times: dbgT, activeLoads, queue: buildQueue.length, tex: texCache.size, nodesDrawn: drawn.size }), scene: () => scene, camera: () => camera, three: () => THREE, groundLL, heightLL, pickCentre: () => { applyCameraFree(); return pickTerrain(rayAt(0, 0)); }, rayAt, pickTerrain, parseOsm, eggActive, eggsBlocked, stopEggs, syncPlaces, places: () => ({ pins: pinList.length, lines: lineList.length, shownPins: pinList.filter(p => p.shown).length }), pins: () => pinList, lines: () => lineList, base: () => base }
};
restoreOsm();
})();

