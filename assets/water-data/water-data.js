/* =====================================================================================================
   WATER DATA (optional plug-in). Lives OUTSIDE index.html, in ./water-data/. The app runs normally without this file.
   What it does:
   - ONCE, in the background after the page loads, fetches the OpenFreeMap vector tiles in WATER_REQUEST (20 tiles at zoom 8 over Tasmania),
     keeps the raw tiles in this browser's IndexedDB ("ae-water") and never fetches them again unless asked (Settings > Map display).
   - Decodes the "water" layer (sea, lakes, wide rivers) with its own small vector-tile reader (no libraries).
   - isWater(lat, lng) -> true (water) | false (land) | null (no data for that place). Easter eggs use it (the dinosaurs do not walk on water).
   - show(true) draws the stored water over the map with the tile borders, so you can check it was sourced correctly (Settings toggle).
   Needs from the page: Leaflet (global L) and window.AE_EGG_HOST (map, showToast). Silent if either is missing.
   ===================================================================================================== */
(function () {
    'use strict';
    /* WATER-PURE:START */
    // The request this module makes: exactly the export in water-request-ofm.txt (map zoom 8, this view, 20 tiles).
    const WATER_REQUEST = { zoom: 8, west: 143.64075, south: -43.63608, east: 149.73816, north: -40.62646,
        indexUrl: 'https://tiles.openfreemap.org/planet', layer: 'water' };
    const lngToX = (lng, z) => (lng + 180) / 360 * Math.pow(2, z);
    const latToY = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); };
    const xToLng = (x, z) => x / Math.pow(2, z) * 360 - 180;
    const yToLat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
    function waterTileList(req) {                                          // [{ z, x, y, key }] covering the view, west to east then north to south
        req = req || WATER_REQUEST;
        const z = req.zoom, x0 = Math.floor(lngToX(req.west, z)), x1 = Math.floor(lngToX(req.east, z)), y0 = Math.floor(latToY(req.north, z)), y1 = Math.floor(latToY(req.south, z)), out = [];
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ z, x, y, key: z + '/' + x + '/' + y });
        return out;
    }
    const waterTileUrl = (template, t) => template.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);

    // ---- Mapbox Vector Tile reader (protobuf). Reads only the layer asked for. ----
    function pbfVarint(st) {                                              // returns a Number (exact up to 2^53)
        let r = 0, m = 1, b;
        do { b = st.b[st.p++]; r += (b & 0x7f) * m; m *= 128; } while (b & 0x80 && st.p < st.b.length);
        return r;
    }
    const pbfSkip = (st, wt) => { if (wt === 0) pbfVarint(st); else if (wt === 1) st.p += 8; else if (wt === 2) { const l = pbfVarint(st); st.p += l; } else if (wt === 5) st.p += 4; else throw new Error('bad wire type ' + wt); };
    function pbfString(b, s, e) { let out = ''; for (let i = s; i < e; i++) out += String.fromCharCode(b[i]); try { return decodeURIComponent(escape(out)); } catch (err) { return out; } }
    function mvtValue(b, s, e) {                                           // a Value message -> string | number | boolean
        const st = { b, p: s };
        while (st.p < e) {
            const tag = pbfVarint(st), f = tag >> 3, wt = tag & 7;
            if (f === 1 && wt === 2) { const l = pbfVarint(st), v = pbfString(b, st.p, st.p + l); st.p += l; return v; }
            if (f === 7 && wt === 0) return !!pbfVarint(st);
            if ((f === 4 || f === 5 || f === 6) && wt === 0) { const n = pbfVarint(st); return f === 6 ? (n % 2 ? -(n + 1) / 2 : n / 2) : n; }
            if (f === 3 && wt === 1) { const v = new DataView(b.buffer, b.byteOffset + st.p, 8).getFloat64(0, true); st.p += 8; return v; }
            if (f === 2 && wt === 5) { const v = new DataView(b.buffer, b.byteOffset + st.p, 4).getFloat32(0, true); st.p += 4; return v; }
            pbfSkip(st, wt);
        }
        return null;
    }
    function mvtGeometry(nums) {                                          // command stream -> rings [[x, y], ...] in tile units (rings are not repeated at the end)
        let i = 0, x = 0, y = 0, cur = null; const rings = [];
        while (i < nums.length) {
            const ci = nums[i++], cmd = ci & 7, len = Math.floor(ci / 8);
            for (let k = 0; k < len; k++) {
                if (cmd === 1 || cmd === 2) {
                    const dx = nums[i++], dy = nums[i++];
                    x += (dx % 2 ? -(dx + 1) / 2 : dx / 2); y += (dy % 2 ? -(dy + 1) / 2 : dy / 2);
                    if (cmd === 1) { if (cur) rings.push(cur); cur = [[x, y]]; } else if (cur) cur.push([x, y]);
                }
            }
            if (cmd === 7 && cur) { rings.push(cur); cur = null; }
        }
        if (cur) rings.push(cur);
        return rings;
    }
    // bytes -> { extent, features: [{ type: 1 point | 2 line | 3 polygon, props, rings }] } for one layer, or null if the tile has no such layer
    function decodeMvtLayer(bytes, layerName) {
        const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), st = { b, p: 0 };
        while (st.p < b.length) {
            const tag = pbfVarint(st), f = tag >> 3, wt = tag & 7;
            if (f !== 3 || wt !== 2) { pbfSkip(st, wt); continue; }
            const len = pbfVarint(st), end = st.p + len;
            // peek the layer name (field 1) before decoding the rest
            const ls = { b, p: st.p }; let name = null;
            while (ls.p < end) { const t = pbfVarint(ls), ff = t >> 3, ww = t & 7; if (ff === 1 && ww === 2) { const l = pbfVarint(ls); name = pbfString(b, ls.p, ls.p + l); break; } pbfSkip(ls, ww); }
            if (name !== layerName) { st.p = end; continue; }
            const keys = [], vals = [], feats = []; let extent = 4096;
            const q = { b, p: st.p };
            while (q.p < end) {
                const t = pbfVarint(q), ff = t >> 3, ww = t & 7;
                if (ff === 3 && ww === 2) { const l = pbfVarint(q); keys.push(pbfString(b, q.p, q.p + l)); q.p += l; }
                else if (ff === 4 && ww === 2) { const l = pbfVarint(q); vals.push(mvtValue(b, q.p, q.p + l)); q.p += l; }
                else if (ff === 5 && ww === 0) extent = pbfVarint(q);
                else if (ff === 2 && ww === 2) { const l = pbfVarint(q); feats.push([q.p, q.p + l]); q.p += l; }
                else pbfSkip(q, ww);
            }
            const features = feats.map(([s, e]) => {
                const fs = { b, p: s }; let type = 0, tags = [], geom = [];
                while (fs.p < e) {
                    const t = pbfVarint(fs), ff = t >> 3, ww = t & 7;
                    if (ff === 3 && ww === 0) type = pbfVarint(fs);
                    else if ((ff === 2 || ff === 4) && ww === 2) { const l = pbfVarint(fs), stop = fs.p + l, arr = ff === 2 ? tags : geom; while (fs.p < stop) arr.push(pbfVarint(fs)); }
                    else pbfSkip(fs, ww);
                }
                const props = {}; for (let i = 0; i + 1 < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
                return { type, props, rings: mvtGeometry(geom) };
            });
            return { extent, features };
        }
        return null;
    }
    const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
    // rings -> [{ outer, holes }]. The first ring decides which winding is "outer" (the same rule as Mapbox's own reader); per the spec that is positive area in tile units.
    function groupPolygons(rings) {
        const out = []; let sign = 0;
        for (const r of rings) {
            if (r.length < 3) continue;
            const a = ringArea(r); if (!a) continue;
            if (!sign) sign = a > 0 ? 1 : -1;
            if (a * sign > 0 || !out.length) out.push({ outer: r, holes: [] }); else out[out.length - 1].holes.push(r);
        }
        return out;
    }
    // a decoded layer in tile z/x/y -> polygons in [lng, lat] with a bounding box: [{ cls, bbox:[w,s,e,n], outer, holes }]
    function tilePolygons(layer, z, x, y) {
        const out = [], ext = layer.extent || 4096;
        const ll = (p) => [xToLng(x + p[0] / ext, z), yToLat(y + p[1] / ext, z)];
        for (const f of layer.features) {
            if (f.type !== 3) continue;
            for (const g of groupPolygons(f.rings)) {
                const outer = g.outer.map(ll); let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
                for (const p of outer) { if (p[0] < w) w = p[0]; if (p[0] > e) e = p[0]; if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1]; }
                out.push({ cls: f.props && f.props['class'] || '', bbox: [w, s, e, n], outer, holes: g.holes.map(h => h.map(ll)) });
            }
        }
        return out;
    }
    function pointInRing(ring, lng, lat) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
            if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
        }
        return inside;
    }
    // tiles = Map(key -> { polys }). true = water, false = land, null = no tile stored for that place.
    function waterAt(tiles, z, lat, lng) {
        if (!(lat > -85.05 && lat < 85.05) || !isFinite(lng)) return null;
        const t = tiles.get(z + '/' + Math.floor(lngToX(lng, z)) + '/' + Math.floor(latToY(lat, z)));
        if (!t) return null;
        for (const p of t.polys) {
            const b = p.bbox; if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
            if (!pointInRing(p.outer, lng, lat)) continue;
            let hole = false; for (const h of p.holes) if (pointInRing(h, lng, lat)) { hole = true; break; }
            if (!hole) return true;
        }
        return false;
    }
    /* WATER-PURE:END */
    window.WaterPure = { WATER_REQUEST, waterTileList, waterTileUrl, decodeMvtLayer, groupPolygons, tilePolygons, pointInRing, waterAt, lngToX, latToY, xToLng, yToLat };   // tests

    /* ===== everything below needs the page (IndexedDB, fetch, Leaflet). Silent if anything is missing. ===== */
    const AEH = window.AE_EGG_HOST;
    if (!AEH || !AEH.map || typeof L === 'undefined' || typeof indexedDB === 'undefined' || /[?&]egg=0\b/.test(location.search)) return;
    const map = AEH.map, Z = WATER_REQUEST.zoom, TILES = waterTileList();
    const S = { phase: 'idle', stored: 0, total: TILES.length, polygons: 0, version: '', fetchedAt: 0, message: '' };
    const tiles = new Map(), readyCbs = [], cache = new Map();
    let db = null, loading = null;

    /* ---------- IndexedDB (own database, so the app's own storage is untouched) ---------- */
    const idb = (mode, fn) => new Promise((res, rej) => { const tx = db.transaction('kv', mode), r = fn(tx.objectStore('kv')); tx.oncomplete = () => res(r && r.result); tx.onerror = tx.onabort = () => rej(tx.error); });
    const kvGet = (k) => idb('readonly', (st) => st.get(k)), kvPut = (k, v) => idb('readwrite', (st) => st.put(v, k)), kvClear = () => idb('readwrite', (st) => st.clear());
    const openDb = () => new Promise((res, rej) => { const r = indexedDB.open('ae-water', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const gunzipIfNeeded = async (buf) => {                               // servers normally send tiles already decompressed by the browser; handle raw gzip too
        const u = new Uint8Array(buf);
        if (u[0] === 0x1f && u[1] === 0x8b && typeof DecompressionStream !== 'undefined') return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        return buf;
    };

    function decodeAll(raw) {                                              // Map key -> ArrayBuffer  =>  tiles with polygons
        tiles.clear(); cache.clear(); let n = 0;
        for (const t of TILES) {
            const buf = raw.get(t.key); if (!buf) continue;
            let layer = null; try { layer = decodeMvtLayer(buf, WATER_REQUEST.layer); } catch (e) { layer = null; }
            const polys = layer ? tilePolygons(layer, t.z, t.x, t.y) : [];     // a tile with no water layer is all land
            tiles.set(t.key, { polys }); n += polys.length;
        }
        S.polygons = n;
    }
    async function fetchIndex() {
        const r = await fetch(WATER_REQUEST.indexUrl, { headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error('index ' + r.status);
        const j = await r.json(), tpl = j && j.tiles && j.tiles[0];
        if (!tpl || tpl.indexOf('{z}') < 0 || tpl.indexOf('{x}') < 0 || tpl.indexOf('{y}') < 0) throw new Error('no tile template');
        return tpl;
    }
    async function load(force) {
        if (loading && !force) return loading;
        loading = (async () => {
            S.phase = 'loading'; S.message = '';
            try {
                db = db || await openDb();
                if (force) await kvClear();
                const meta = await kvGet('meta'), raw = new Map();
                for (const t of TILES) { const b = await kvGet('tile:' + t.key); if (b) raw.set(t.key, b); }
                S.stored = raw.size; S.version = meta && meta.version || ''; S.fetchedAt = meta && meta.fetchedAt || 0;
                if (raw.size < TILES.length) {                                // fetch ONLY what is missing
                    if (typeof navigator !== 'undefined' && navigator.onLine === false) { S.phase = 'offline'; S.message = 'Offline: the water data will be fetched when you are online.'; }
                    else {
                        S.phase = 'fetching';
                        let tpl = meta && meta.template || await fetchIndex(), fresh = !(meta && meta.template);
                        const todo = TILES.filter(t => !raw.has(t.key)); let idx = 0;
                        const worker = async () => {
                            while (idx < todo.length) {
                                const t = todo[idx++];
                                let r = await fetch(waterTileUrl(tpl, t));
                                if (r.status === 404 && !fresh) { tpl = await fetchIndex(); fresh = true; r = await fetch(waterTileUrl(tpl, t)); }   // the stored version was retired
                                if (r.status === 404) { raw.set(t.key, new ArrayBuffer(0)); await kvPut('tile:' + t.key, new ArrayBuffer(0)); S.stored = raw.size; continue; }   // no tile there: all land
                                if (!r.ok) throw new Error('tile ' + t.key + ' ' + r.status);
                                const buf = await gunzipIfNeeded(await r.arrayBuffer());
                                await kvPut('tile:' + t.key, buf); raw.set(t.key, buf); S.stored = raw.size;
                            }
                        };
                        await Promise.all([worker(), worker(), worker(), worker()]);
                        const m = /\/planet\/([^/]+)\//.exec(tpl);
                        S.version = m ? m[1] : ''; S.fetchedAt = Date.now();
                        await kvPut('meta', { template: tpl, version: S.version, fetchedAt: S.fetchedAt, zoom: Z, bbox: [WATER_REQUEST.west, WATER_REQUEST.south, WATER_REQUEST.east, WATER_REQUEST.north], tiles: TILES.map(t => t.key) });
                    }
                }
                decodeAll(raw);
                if (S.phase !== 'offline') S.phase = raw.size >= TILES.length ? 'ready' : 'partial';
                if (tiles.size) readyCbs.forEach(cb => { try { cb(); } catch (e) {} });
                redraw();
            } catch (err) {
                S.phase = 'error'; S.message = (err && err.message) || String(err);
                if (tiles.size) { S.phase = 'partial'; }
            }
            loading = null; return S;
        })();
        return loading;
    }

    /* ---------- the lookup (cached: the dinosaurs ask many times a second) ---------- */
    function isWater(lat, lng) {
        if (!tiles.size) return null;
        const k = Math.round(lat * 20000) + ',' + Math.round(lng * 20000);
        let v = cache.get(k); if (v !== undefined) return v;
        v = waterAt(tiles, Z, lat, lng);
        if (cache.size > 6000) cache.clear(); cache.set(k, v); return v;
    }

    /* ---------- the verification layer: stored water in blue, tile borders dashed, each tile labelled z/x/y ---------- */
    let canvas = null, shown = false;
    const pane = map.getPane('aeWater') || (() => { const p = map.createPane('aeWater'); p.style.zIndex = 350; p.style.pointerEvents = 'none'; return p; })();
    function redraw() {
        if (!shown || !canvas) return;
        const size = map.getSize(), dpr = window.devicePixelRatio || 1;
        if (canvas.width !== Math.round(size.x * dpr) || canvas.height !== Math.round(size.y * dpr)) { canvas.width = Math.round(size.x * dpr); canvas.height = Math.round(size.y * dpr); canvas.style.width = size.x + 'px'; canvas.style.height = size.y + 'px'; }
        L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
        const g = canvas.getContext('2d'), tl = map.containerPointToLayerPoint([0, 0]);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size.x, size.y);
        const P = (lng, lat) => { const p = map.latLngToLayerPoint([lat, lng]); return [p.x - tl.x, p.y - tl.y]; };
        for (const t of TILES) {
            const rec = tiles.get(t.key), w = xToLng(t.x, Z), e = xToLng(t.x + 1, Z), n = yToLat(t.y, Z), s = yToLat(t.y + 1, Z);
            const a = P(w, n), b = P(e, n), c = P(e, s), d = P(w, s);
            if (Math.max(a[0], b[0], c[0], d[0]) < 0 || Math.min(a[0], b[0], c[0], d[0]) > size.x || Math.max(a[1], b[1], c[1], d[1]) < 0 || Math.min(a[1], b[1], c[1], d[1]) > size.y) continue;
            g.save(); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); g.clip();      // each tile only paints inside itself: no doubled seams
            if (rec) {
                g.beginPath();
                for (const p of rec.polys) for (const ring of [p.outer].concat(p.holes)) { ring.forEach((q, i) => { const xy = P(q[0], q[1]); if (i) g.lineTo(xy[0], xy[1]); else g.moveTo(xy[0], xy[1]); }); g.closePath(); }
                g.fillStyle = 'rgba(14,165,233,0.38)'; g.fill('evenodd'); g.strokeStyle = 'rgba(3,105,161,0.9)'; g.lineWidth = 1; g.stroke();
            }
            g.restore();
            g.save(); g.setLineDash([6, 5]); g.strokeStyle = rec ? 'rgba(15,23,42,0.55)' : 'rgba(220,38,38,0.8)'; g.lineWidth = 1;
            g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); g.stroke(); g.restore();
            g.font = '11px system-ui, sans-serif'; g.fillStyle = 'rgba(15,23,42,0.85)'; g.fillText(t.key + (rec ? '' : ' (missing)'), a[0] + 6, a[1] + 14);
        }
    }
    function show(on) {
        on = !!on; if (on === shown) return;
        shown = on;
        if (on) {
            canvas = document.createElement('canvas'); canvas.className = 'leaflet-zoom-hide'; canvas.style.position = 'absolute'; pane.appendChild(canvas);
            map.on('moveend zoomend resize', redraw); map.on('zoomstart', () => { if (canvas) canvas.style.opacity = 0; }); map.on('zoomend', () => { if (canvas) canvas.style.opacity = 1; });
            redraw();
        } else {
            map.off('moveend zoomend resize', redraw); if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas); canvas = null;
        }
    }

    window.AEWater = {
        version: 1, isWater, show, isShown: () => shown, status: () => Object.assign({}, S), ready: () => tiles.size > 0, onReady: (cb) => { if (tiles.size) cb(); else readyCbs.push(cb); },
        refetch: () => load(true), load,
        debug: { tiles: () => tiles, request: WATER_REQUEST, tileList: TILES }
    };
    // First page load: fetch in the background once the page has settled. Next loads read the stored tiles from IndexedDB and fetch nothing.
    const start = () => load();
    if (window.requestIdleCallback) setTimeout(() => requestIdleCallback(start, { timeout: 6000 }), 2500); else setTimeout(start, 3500);
})();

