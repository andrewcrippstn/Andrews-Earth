/* =====================================================================================================
   CAR EASTER EGG (optional). Lives OUTSIDE index.html, in ./car-egg/ (car-sprites.js + this file).
   The app runs normally without either file; the loader in index.html ("EGG-HOOK:BEGIN loader") just skips it.

   What it does: 30 s after a ROUTE (Measure > Route) is created or changed, one workman's ute drives that route once while a second car
   drives a crossing road; they meet at the crossing and crash. It plays once per change, then clears itself.
   Cars are ALWAYS the same size on screen, at every zoom level (the size is set in the panel, Alt+Shift+C).

   Needs only the optional host members added in apiVersion 1 (window.AE_EGG_HOST): onRouteChange(cb), getRoute(id), lookupRoad(a,b).
   Everything else is Leaflet (global L) and the DOM. If any piece is missing the file returns quietly.
   ===================================================================================================== */
(function () {
    'use strict';
    /* CAR-PURE:START */
    const CAR_REF_LEN = 5.3;                                           // metres: the workman's ute. Every other car is drawn relative to it.
    const CAR_SPEC = {
        work: { k: 'work', len: 5.3 },                                 // the ute that drives the route
        hyper: { k: 'hyper', len: 4.6 }, tuner: { k: 'tuner', len: 4.5 }, muscle: { k: 'muscle', len: 4.9 },
        drift: { k: 'drift', len: 4.7 }, ute: { k: 'ute', len: 5.2 }, rally: { k: 'rally', len: 4.0 }
    };
    const CAR_RACERS = ['hyper', 'tuner', 'muscle', 'drift', 'ute', 'rally'];
    const CAR_PX_MIN = 16, CAR_PX_MAX = 240, CAR_PX_DEFAULT = 64;
    const carClamp = (v, a, b) => Math.max(a, Math.min(b, v));
    // on-screen length of the reference car, in px (the setting). Anything unusable falls back to the default.
    function carClampPx(v) { v = +v; return isFinite(v) && v > 0 ? carClamp(Math.round(v), CAR_PX_MIN, CAR_PX_MAX) : CAR_PX_DEFAULT; }
    // on-screen width of one car: the setting scaled by its real length relative to the ute. NOT a function of the map zoom.
    function carWidthPx(spec, carPx) { return carPx * spec.len / CAR_REF_LEN; }
    // seconds a scene takes: the cars cover the route at about 140 px per second of screen, between 7 and 22 s
    function carSceneSeconds(totalM, mpp) { return carClamp((totalM / Math.max(mpp, 1e-6)) / 140, 7, 22); }
    function carDist(a, b) {                                           // metres between two [lat, lng]
        const R = 6371008.8, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    function carPath(path) {                                           // a polyline with running distances
        const cum = [0];
        for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + carDist(path[i - 1], path[i]));
        return { path, cum, total: cum[cum.length - 1], i: 0 };
    }
    function carPointAt(r, d) {                                        // [lat, lng] d metres along the path
        d = Math.max(0, Math.min(r.total, d));
        while (r.i > 0 && r.cum[r.i] > d) r.i--;
        while (r.i < r.path.length - 2 && r.cum[r.i + 1] < d) r.i++;
        const a = r.path[r.i], b = r.path[r.i + 1], seg = r.cum[r.i + 1] - r.cum[r.i], f = seg ? (d - r.cum[r.i]) / seg : 0;
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    const carOffsetLL = (p, dx, dy) => [p[0] + dy / 111320, p[1] + dx / (111320 * Math.cos(p[0] * Math.PI / 180))];
    // Where the main route (hp) and a cross road (cp) meet at a real angle, nearest to P ([lat, lng]). Distances along each, in metres.
    function carCrossPoint(hp, cp, P) {
        const k = Math.cos(P[0] * Math.PI / 180), xy = q => [(q[1] - P[1]) * k * 111320, (q[0] - P[0]) * 111320];
        const H = hp.path.map(xy), C = cp.path.map(xy);
        let best = null;
        for (let i = 0; i < H.length - 1; i++) for (let j = 0; j < C.length - 1; j++) {
            const a = H[i], c = C[j], r = [H[i + 1][0] - a[0], H[i + 1][1] - a[1]], s = [C[j + 1][0] - c[0], C[j + 1][1] - c[1]];
            const den = r[0] * s[1] - r[1] * s[0], lr = Math.hypot(r[0], r[1]), ls = Math.hypot(s[0], s[1]);
            if (!lr || !ls || Math.abs(den) / (lr * ls) < 0.6) continue;           // skip roads that run nearly parallel
            const u = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, v = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
            if (u < 0 || u > 1 || v < 0 || v > 1) continue;
            const dist = Math.hypot(a[0] + u * r[0], a[1] + u * r[1]);
            if (!best || dist < best.dist) best = { dist, i, j, u, v };
        }
        return best && {
            dMain: hp.cum[best.i] + best.u * (hp.cum[best.i + 1] - hp.cum[best.i]),
            dCross: cp.cum[best.j] + best.v * (cp.cum[best.j + 1] - cp.cum[best.j])
        };
    }
    // The crossing car should travel about as far as the ute before they meet. A road can be driven either way, so pick the direction whose run to the crossing is closest to the ute's.
    // Returns { cross (the path to drive), dCross (metres to the crossing along it), ratio (dCross / dMain) }.
    function carCrossChoice(hit, cp) {
        const fwd = { cross: cp, dCross: hit.dCross }, back = { cross: null, dCross: cp.total - hit.dCross };
        const score = (c) => Math.abs(Math.log(Math.max(c.dCross, 1) / Math.max(hit.dMain, 1)));
        let pick = fwd;
        if (score(back) < score(fwd)) { back.cross = carPath(cp.path.slice().reverse()); pick = back; }
        return { cross: pick.cross, dCross: pick.dCross, ratio: pick.dCross / Math.max(hit.dMain, 1) };
    }
    const CAR_RATIO_MIN = 0.75, CAR_RATIO_MAX = 1.33;                   // "roughly the same distance"
    /* CAR-PURE:END */
    window.CarEggPure = { carClampPx, carWidthPx, carSceneSeconds, carDist, carPath, carPointAt, carCrossPoint, carCrossChoice, CAR_RATIO_MIN, CAR_RATIO_MAX, carOffsetLL, CAR_SPEC, CAR_REF_LEN, CAR_PX_MIN, CAR_PX_MAX, CAR_PX_DEFAULT };   // tests

    /* ===== everything below needs the app (map, DOM, sprites). If anything is missing, stay silent. ===== */
    const AEH = window.AE_EGG_HOST, SPR = window.CAR_SPRITES;
    if (!AEH || AEH.apiVersion !== 1 || typeof AEH.onRouteChange !== 'function' || typeof AEH.getRoute !== 'function' || typeof AEH.lookupRoad !== 'function') return;
    if (!SPR || typeof L === 'undefined' || /[?&]egg=0\b/.test(location.search)) return;
    const { map, showToast } = AEH;
    if (!map) return;

    const KEY = 'ae.car.';
    const store = {
        get(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} }
    };
    const P = { on: store.get('on', true) !== false, size: carClampPx(store.get('size', CAR_PX_DEFAULT)) };
    let DELAY_MS = 30000;                                                // "30 seconds after a route is created or modified"
    const HOLD_CRASH_S = 6, HOLD_CLEAR_S = 1.2, KILL_HOLD_S = 1.6, FADE_S = .8, CRASH_MAX_TRIES = [0.5, 0.35, 0.65, 0.22, 0.78];

    /* ---------- styles ---------- */
    const css = document.createElement('style');
    css.textContent = `
    .ce-fx { overflow: visible; }
    .ce-fxs { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
    .ce-fxs > * { position: absolute; left: 0; top: 0; }
    .ce-flash { width: 12px; height: 12px; margin: -6px; border-radius: 50%; background: radial-gradient(#fff, #ffb300 45%, rgba(255,80,0,0) 70%); animation: ce-flash .45s ease-out forwards; }
    .ce-spark { width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: #ffd54f; animation: ce-spark .5s ease-out forwards; }
    .ce-puff { width: 14px; height: 14px; margin: -7px; border-radius: 50%; background: rgba(50,50,50,.6); opacity: 0; animation: ce-puff 2.7s ease-out 3; }
    @keyframes ce-flash { to { transform: scale(7); opacity: 0; } }
    @keyframes ce-spark { to { transform: translate(var(--x), var(--y)) scale(.2); opacity: 0; } }
    @keyframes ce-puff { 0% { transform: translate(0,0) scale(.4); opacity: .75; } 100% { transform: translate(var(--dx), -52px) scale(2.6); opacity: 0; } }
    .ce-car { transition: opacity ${FADE_S}s ease; }
    .editor-panel.car-panel { z-index: 1601; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s linear 0.3s; visibility: hidden; }
    .editor-panel.car-panel.open { visibility: visible; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s; }
    .ce-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
    .ce-head b { font-size: .85rem; }
    .ce-x { padding: 0 8px; border: 0; background: transparent; font-size: 18px; line-height: 22px; color: var(--text-3); cursor: pointer; border-radius: 6px; }
    .ce-x:hover { background: var(--surface-2); color: var(--text); }
    .ce-row { display: flex; gap: 8px; align-items: flex-start; margin: 4px 0 10px; color: var(--text-2); line-height: 1.35; cursor: pointer; }
    .ce-field label { display: block; margin-bottom: 4px; color: var(--text-2); }
    .ce-val { display: flex; align-items: center; gap: 10px; }
    .ce-val input[type=range] { flex: 1; min-width: 0; }
    .ce-val span { min-width: 3.2em; text-align: right; font-variant-numeric: tabular-nums; color: var(--text-2); }
    .ce-note { margin: 6px 0 10px; color: var(--text-3); font-size: .72rem; line-height: 1.35; }
    .ce-btn { width: 100%; padding: 6px 8px; font: inherit; color: var(--text-2); background: var(--surface); border: 1px solid var(--border-hi); border-radius: 8px; cursor: pointer; }
    .ce-btn:hover { background: var(--surface-soft); }
    .ce-status { margin-top: 8px; min-height: 1.2em; color: var(--text-3); font-size: .72rem; }
    .ce-h { font-size: .72rem; font-weight: 600; margin: 2px 0 6px; }
    .ce-routes { display: flex; flex-direction: column; gap: 5px; max-height: 300px; overflow: auto; margin-bottom: 10px; }
    .ce-route { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 9px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--border-hi); border-radius: 8px; cursor: pointer; }
    .ce-route:hover:not(:disabled) { background: var(--surface-soft); border-color: var(--accent); }
    .ce-route:disabled { opacity: .5; cursor: not-allowed; }
    .ce-route.on { border-color: var(--accent); }
    .ce-route i { color: var(--accent); }
    .ce-route .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ce-route small { color: var(--text-3); white-space: nowrap; }
    .car-panel :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    `;
    document.head.appendChild(css);

    /* ---------- scene ---------- */
    const metresPerPx = () => 40075016 * Math.cos(map.getCenter().lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom()));
    const racer = () => CAR_SPEC[CAR_RACERS[Math.floor(Math.random() * CAR_RACERS.length)]];
    let layer = null, frameId = 0, scene = null, token = 0, lastId = null;
    const timers = new Map();                                           // route id -> { h: timeout, due: ms }

    /* ---------- 3D (1.28.0): in the free 3D view the cars lie on the ground as three.js planes (Earth3D.overlay hook) and keep their on-screen size, like the flat drawing ---------- */
    const E3 = () => { const E = window.Earth3D; return E && E.overlay && E.overlay.ready && E.overlay.ready() && E.mode && E.mode() === 'free' && window.THREE && E.cam ? E : null; };
    let g3 = null; const TEX = {};
    const rad = (a) => a * Math.PI / 180;
    function mppNow() { const e = E3(); if (e) { const v = e.overlay.view(), g = e.cam.get(); return Math.max(.05, 2 * g.range * Math.tan(rad(v.FOV || 45) / 2) / (v.viewH || 600)); } return metresPerPx(); }
    function upx(pos) { const e = E3(); if (!e) return 1; const v = e.overlay.view(), cm = v.camera; return 2 * cm.position.distanceTo(pos) * Math.tan(rad(cm.fov || v.FOV || 45) / 2) / (v.viewH || 600); }      // world units per screen px at a position
    const w3 = (ll) => { const q = Array.isArray(ll) ? ll : [ll.lat, ll.lng]; return E3().overlay.llToWorld(q[0], q[1]); };
    function glow(kind) {
        if (TEX[kind]) return TEX[kind];
        const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        if (kind === 'flash') { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,179,0,.9)'); g.addColorStop(.7, 'rgba(255,80,0,0)'); }
        else if (kind === 'spark') { g.addColorStop(0, 'rgba(255,213,79,1)'); g.addColorStop(1, 'rgba(255,213,79,0)'); }
        else { g.addColorStop(0, 'rgba(60,60,60,.8)'); g.addColorStop(1, 'rgba(60,60,60,0)'); }
        x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (TEX[kind] = new THREE.CanvasTexture(cv));
    }
    function carTex(k) { if (!TEX[k]) { TEX[k] = new THREE.TextureLoader().load(SPR[k].src, () => { try { E3().overlay.invalidate(); } catch (e) {} }); } return TEX[k]; }
    function mkCar3(spec, at) {
        const c = SPR[spec.k], mat = new THREE.MeshBasicMaterial({ map: carTex(spec.k), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.rotation.order = 'YXZ'; mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 20; mesh.frustumCulled = false;
        g3.group.add(mesh);
        const car = { t3: true, mesh, mat, spec, ratio: c.h / c.w, ang: 0, first: true, base: L.latLng(at), pos: new THREE.Vector3(), op: 0 }; place3(car, car.base); return car;
    }
    function place3(c, ll, dx, dz) { const w = w3(ll), u = upx(c.pos.set(w.x, w.y, w.z)); c.pos.set(w.x + (dx || 0) * u, w.y + 2 * u, w.z + (dz || 0) * u); c.mesh.position.copy(c.pos); return u; }
    function setOp(c, v) { if (c.t3) c.op = v; else c.img.style.opacity = v; }
    function fade3(c, dt) { const d = (c.op - c.mat.opacity); c.mat.opacity = Math.abs(d) < .01 ? c.op : c.mat.opacity + Math.sign(d) * Math.min(Math.abs(d), dt / FADE_S); }
    function boom3(at) {
        const grp = new THREE.Group(), items = []; g3.group.add(grp);
        const mk = (kind) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(kind), transparent: true, depthTest: false, depthWrite: false })); sp.renderOrder = 30; grp.add(sp); return sp; };
        const flash = mk('flash'); const sparks = [], puffs = [];
        for (let i = 0; i < 10; i++) { const a = Math.random() * 6.283, r = 24 + Math.random() * 28; sparks.push({ sp: mk('spark'), x: Math.cos(a) * r, y: Math.sin(a) * r }); }
        for (let i = 0; i < 6; i++) puffs.push({ sp: mk('puff'), dx: (Math.random() - .5) * 30, d: .5 + i * .45 });
        const f = { t3: true, group: grp, t0: null, getElement: () => null, base: L.latLng(at),
            update(now) {
                if (f.t0 === null) f.t0 = now; const t = (now - f.t0) / 1000, k = P.size / 50, w = w3(f.base), pos = new THREE.Vector3(w.x, w.y, w.z), u = upx(pos);
                const place = (sp, px, ox, oy, op) => { sp.scale.set(px * u * k, px * u * k, 1); sp.position.set(pos.x + ox * u * k, pos.y + (oy + 6) * u * k, pos.z); sp.material.opacity = Math.max(0, op); };
                const e = Math.min(1, t / .45); place(flash, 12 * (1 + 6 * e) * 2, 0, 0, 1 - e);
                const es = Math.min(1, t / .5); sparks.forEach((q) => place(q.sp, 4 * 3, q.x * es, -q.y * es * .6, 1 - es));
                puffs.forEach((q) => { const tt = (t - q.d) % 2.7; if (t < q.d || t > q.d + 3 * 2.7) { q.sp.material.opacity = 0; return; } const ph = tt / 2.7; place(q.sp, 14 * (.4 + 2.2 * ph) * 2, q.dx * ph, 52 * ph, .75 * (1 - ph)); });
            } };
        return f;
    }
    function fxHide(f) { if (!f) return; if (f.t3) f.group.visible = false; else { const el = f.getElement(); if (el) el.style.opacity = 0; } }

    function mkCar(spec, at) {
        if (g3) return mkCar3(spec, at);
        const c = SPR[spec.k];
        const icon = L.divIcon({ className: '', iconSize: [0, 0], html: `<img class="ce-car" alt="" src="${c.src}" style="position:absolute;left:0;top:0;display:block;opacity:0">` });
        const m = L.marker(at, { icon, interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(layer);
        return { m, img: m.getElement().querySelector('img'), spec, ratio: c.h / c.w, ang: 0, first: true, base: L.latLng(at) };
    }
    function sizeCar(c) {
        if (c.t3) { const w = carWidthPx(c.spec, P.size), u = upx(c.pos); c.mesh.scale.set(w * u, w * c.ratio * u, 1); return; }
        const w = carWidthPx(c.spec, P.size), h = w * c.ratio, st = c.img.style;
        st.width = w + 'px'; st.height = h + 'px'; st.marginLeft = -w / 2 + 'px'; st.marginTop = -h / 2 + 'px';
    }
    function drive(c, p, d, mpp) {
        const a0 = carPointAt(p, d), b0 = carPointAt(p, d + 14 * mpp);
        if (c.t3) {
            c.base = L.latLng(a0); place3(c, a0); const A = w3(a0), B = w3(b0), dx = B.x - A.x, dz = B.z - A.z;
            if (Math.hypot(dx, dz) > 1e-9) { const diff = ((Math.atan2(dz, dx) * 180 / Math.PI - c.ang + 540) % 360) - 180; c.ang += c.first ? diff : diff * 0.3; c.first = false; }
            c.mesh.rotation.y = -rad(c.ang); c.mat.color.setScalar(1); return;
        }
        c.base = L.latLng(a0); c.m.setLatLng(a0);
        const a = map.latLngToContainerPoint(a0), b = map.latLngToContainerPoint(b0);
        if (Math.hypot(b.x - a.x, b.y - a.y) > 1) {
            const diff = ((Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI - c.ang + 540) % 360) - 180;
            c.ang += c.first ? diff : diff * 0.3; c.first = false;
        }
        c.img.style.transform = `rotate(${c.ang}deg)`;
        c.img.style.filter = 'drop-shadow(1px 2px 2px rgba(0,0,0,.55))';
    }
    function wreck(c, o, e, spin, ppm) {
        if (c.t3) { place3(c, c.base, (Math.cos(rad(c.ang)) * 4 * ppm + Math.cos(rad(o.ang)) * 1.8 * ppm) * e, (Math.sin(rad(c.ang)) * 4 * ppm + Math.sin(rad(o.ang)) * 1.8 * ppm) * e); c.mesh.rotation.y = -rad(c.ang + spin * e); c.mat.color.setScalar(.62); return; }
        const p = map.latLngToContainerPoint(c.base);
        c.m.setLatLng(map.containerPointToLatLng([
            p.x + (Math.cos(rad(c.ang)) * 4 * ppm + Math.cos(rad(o.ang)) * 1.8 * ppm) * e,
            p.y + (Math.sin(rad(c.ang)) * 4 * ppm + Math.sin(rad(o.ang)) * 1.8 * ppm) * e]));
        c.img.style.transform = `rotate(${c.ang + spin * e}deg)`;
        c.img.style.filter = 'brightness(.62) saturate(.7) drop-shadow(1px 2px 2px rgba(0,0,0,.55))';
    }
    function boom(at) {
        if (g3) return boom3(at);
        let h = '<div class="ce-fxs"><div class="ce-flash"></div>';
        for (let i = 0; i < 10; i++) { const a = Math.random() * 6.283, r = 24 + Math.random() * 28; h += `<i class="ce-spark" style="--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px"></i>`; }
        for (let i = 0; i < 6; i++) h += `<b class="ce-puff" style="--dx:${(Math.random() - .5) * 30}px;animation-delay:${.5 + i * .45}s"></b>`;
        return L.marker(at, { icon: L.divIcon({ className: 'ce-fx', iconSize: [0, 0], html: h + '</div>' }), interactive: false, zIndexOffset: 2000 }).addTo(layer);
    }
    function stopScene() {
        token++; if (frameId) cancelAnimationFrame(frameId); frameId = 0; scene = null;
        if (layer) { try { layer.remove(); } catch (e) {} layer = null; }
        if (g3) { try { const E = window.Earth3D; if (E && E.overlay) E.overlay.remove(g3); g3.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } catch (e) { console.debug(e); } g3 = null; }
        status();
    }
    // a road across the main route, found by asking the app for a road between two points either side of it (one request per try, never saved)
    async function findCross(s, tk) {
        const h = s.hero; let best = null;
        for (const t of CRASH_MAX_TRIES) {
            if (tk !== token) return;
            const d0 = Math.min(h.total * t, 40000 * t), off = carClamp(d0, 300, 40000);    // long routes: the crash happens within the first ~40 km, so the crossing car's road can be as long as the ute's run             // the crossing road starts about as far from the crossing as the ute's run to it, so the two drives are about equally long
            const Pt = carPointAt(h, d0), A = carPointAt(h, d0 - 20), B = carPointAt(h, d0 + 20), k = Math.cos(Pt[0] * Math.PI / 180);
            let dx = (B[1] - A[1]) * k, dy = B[0] - A[0]; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
            const p1 = carOffsetLL(Pt, -dy * off, dx * off), p2 = carOffsetLL(Pt, dy * off, -dx * off);
            let geo = null;
            try { geo = await AEH.lookupRoad(p1, p2); } catch (e) { geo = null; }
            if (tk !== token) return;
            if (!geo || geo.length < 2) { if (geo === null && !navigator.onLine) break; continue; }
            const cp = carPath(geo);
            if (cp.total > off * 6) continue;                                    // ignore long detours
            const hit = carCrossPoint(h, cp, Pt);
            if (!hit || hit.dCross < cp.total * 0.15 || hit.dCross > cp.total * 0.85) continue;
            const ch = carCrossChoice(hit, cp), sc = Math.abs(Math.log(ch.ratio));
            if (!best || sc < best.sc) best = { sc, ch, hit };
            if (ch.ratio >= CAR_RATIO_MIN && ch.ratio <= CAR_RATIO_MAX) break;   // about the same distance: good enough, stop looking
        }
        if (!best || tk !== token) return;                                       // none found: the ute drives alone
        const { ch, hit } = best;
        s.cross = ch.cross; s.dMain = hit.dMain; s.dCross = ch.dCross; s.xc = mkCar(racer(), ch.cross.path[0]);
    }
    async function play(info) {
        stopScene();
        const tk = token, e3 = E3();
        if (e3) { g3 = { group: new THREE.Group(), update() {} }; e3.overlay.add(g3); } else layer = L.layerGroup().addTo(map);
        const mpp = mppNow(), hero = carPath(info.path);
        if (!(hero.total > 30)) { stopScene(); return false; }
        const s = scene = { id: info.id, hero, dur: carSceneSeconds(hero.total, mpp), off: carClamp(70 * mpp, 300, 20000), t0: null, cross: null, hit: false, fx: null, go: false, hc: mkCar(CAR_SPEC.work, hero.path[0]), xc: null, t3: !!e3 };
        status();
        await findCross(s, tk);
        if (tk !== token) return true;
        s.go = true; frameId = requestAnimationFrame(tick); status();
        return true;
    }
    function tick(now) {
        const s = scene; if (!s) return;
        if (s.t3 !== !!E3()) { stopScene(); return; }                       // the view changed between flat and 3D: this drawing no longer fits
        const mpp = mppNow(), ppm = P.size / CAR_REF_LEN, dt3 = Math.min(.1, Math.max(0, (now - (s.last || now)) / 1000)); s.last = now;        // ppm: screen px per metre of the reference car: the same at every zoom
        sizeCar(s.hc); if (s.xc) sizeCar(s.xc);
        if (s.t0 === null) { s.t0 = now; setOp(s.hc, 1); if (s.xc) setOp(s.xc, 1); }
        if (s.kill) {                                                       // stop-all while driving: both cars crash where they are now, hold briefly, fade, go
            if (s.kill.t0 === null) { s.kill.t0 = now; s.hit = true; s.fx = boom(s.hc.base); s.fx2 = s.xc ? boom(s.xc.base) : null; }
            const e = 1 - Math.pow(1 - Math.min(1, (now - s.kill.t0) / 800), 3), o = s.xc || s.hc;
            wreck(s.hc, o, e, 70, ppm); if (s.xc) wreck(s.xc, s.hc, e, -95, ppm);
            [s.fx, s.fx2].forEach(f => { if (f && f.t3) { f.update(now); return; } const el = f && f.getElement(); if (el && el.firstChild) el.firstChild.style.transform = `scale(${P.size / 50})`; });
            const ov = (now - s.kill.t0) / 1000 - 0.8;
            if (ov > KILL_HOLD_S) { setOp(s.hc, 0); if (s.xc) setOp(s.xc, 0); [s.fx, s.fx2].forEach(fxHide); }
            if (ov > KILL_HOLD_S + FADE_S) { stopScene(); return; }
            if (s.t3) { fade3(s.hc, dt3); if (s.xc) fade3(s.xc, dt3); E3().overlay.invalidate(); }
            frameId = requestAnimationFrame(tick); return;
        }
        const x = s.cross, tc = x ? s.dMain / (s.hero.total / s.dur) : 0, T = x ? tc + 0.8 : s.dur, t = Math.min(T, (now - s.t0) / 1000);
        if (!x || t < tc) {
            drive(s.hc, s.hero, Math.min(s.hero.total, t * s.hero.total / s.dur), mpp);
            if (x) drive(s.xc, x, Math.min(x.total, t * s.dCross / tc), mpp);
        } else {
            if (!s.hit) { s.hit = true; s.hc.base = L.latLng(carPointAt(s.hero, s.dMain)); s.xc.base = L.latLng(carPointAt(x, s.dCross)); s.fx = boom(s.hc.base); }
            const e = 1 - Math.pow(1 - Math.min(1, (t - tc) / 0.8), 3);
            wreck(s.hc, s.xc, e, 70, ppm); wreck(s.xc, s.hc, e, -95, ppm);
            if (s.fx.t3) s.fx.update(now); else { const fx = s.fx.getElement(); if (fx && fx.firstChild) fx.firstChild.style.transform = `scale(${P.size / 50})`; }
        }
        const over = (now - s.t0) / 1000 - T, hold = s.hurry ? Math.min(s.hurry, x ? HOLD_CRASH_S : HOLD_CLEAR_S) : (x ? HOLD_CRASH_S : HOLD_CLEAR_S);          // plays once, holds a moment, fades, goes
        if (over > hold) { setOp(s.hc, 0); if (s.xc) setOp(s.xc, 0); fxHide(s.fx); }
        if (over > hold + FADE_S) { stopScene(); return; }
        if (s.t3) { fade3(s.hc, dt3); if (s.xc) fade3(s.xc, dt3); E3().overlay.invalidate(); }
        frameId = requestAnimationFrame(tick);
    }

    /* ---------- when to play ---------- */
    const eggKilled = () => { try { return !!(window.EggSession && window.EggSession.isKilled('car')); } catch (e) { return false; } };   // killed with the stop hotkey: off until the window is closed
    const busyElsewhere = () => { try { return !!((window.SkyDogfight && window.SkyDogfight.isRunning && window.SkyDogfight.isRunning()) || (window.TrackDayEgg && window.TrackDayEgg.isRunning && window.TrackDayEgg.isRunning()) || (window.TasRaidEgg && window.TasRaidEgg.isRunning && window.TasRaidEgg.isRunning())); } catch (e) { return false; } };
    function clearTimer(id) { const t = timers.get(id); if (t) { clearTimeout(t.h); timers.delete(id); } }
    function arm(id, ms, tries) {
        clearTimer(id);
        timers.set(id, { h: setTimeout(() => attempt(id, tries || 0), ms), due: Date.now() + ms });
        status();
    }
    function attempt(id, tries) {
        timers.delete(id); status();
        if (eggKilled()) return;
        const info = AEH.getRoute(id);
        if (!P.on || !info || info.source !== 'osrm' || !info.visible || !info.path || info.path.length < 2) return;   // gone, hidden, or not a road route any more
        if (document.hidden || busyElsewhere() || scene) { if (tries < 40) arm(id, 10000, tries + 1); return; }         // wait for a quiet moment
        let inView = true; try { inView = map.getBounds().intersects(L.latLngBounds(info.path)); } catch (e) {}
        if (!inView) return;                                                                                            // nobody can see it: do not waste the one play
        play(info);
    }
    AEH.onRouteChange((info) => {
        if (!info || info.id == null) return;
        clearTimer(info.id); if (scene && scene.id === info.id) stopScene();      // a change cancels the pending or running drive for that route
        if (info.source !== 'osrm' || !info.path || info.path.length < 2) { status(); return; }
        lastId = info.id;      // 1.26.0: a new or changed route no longer starts a drive by itself: pick it in the panel
        if (isOpen()) renderRoutes();
    });

    /* ---------- panel (Alt+Shift+C) ---------- */
    const panel = document.createElement('div'); panel.className = 'editor-panel egg-slot car-panel'; panel.id = 'car-panel';
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Car easter egg');
    panel.innerHTML = '<div class="editor-panel-header"><div class="editor-panel-title">Cars<small>Easter egg \u00b7 Alt+Shift+C to close</small></div><button type="button" class="editor-panel-close ce-x" aria-label="Close (Esc)" title="Close (Esc)"><i class="fas fa-times"></i></button></div><div class="editor-panel-body">'
        + '<div class="ce-h">Pick a route to drive</div>'
        + '<div class="ce-routes" id="ce-routes"></div>'
        + '<p class="ce-note">The map goes to the route, shows it in your Places list and zooms to its extent, then a ute drives it. Routes with road data get a crossing car and a crash.</p>'
        + '<div class="ce-field"><label for="ce-size">Car size on screen</label><div class="ce-val"><input type="range" id="ce-size" min="' + CAR_PX_MIN + '" max="' + CAR_PX_MAX + '" step="2"><span id="ce-size-val"></span></div></div>'
        + '<p class="ce-note">The size stays the same at every zoom level.</p>'
        + '<div class="ce-status" id="ce-status" role="status"></div></div>';
    (document.querySelector('.map-area') || document.body).appendChild(panel);   // the properties slot, like the Dino and Dogfight panels
    const $ = (id) => panel.querySelector('#' + id), sizeEl = $('ce-size'), valEl = $('ce-size-val'), statEl = $('ce-status'), routesEl = $('ce-routes');
    let opener = null, ticker = 0, note = '';
    const isOpen = () => panel.classList.contains('open');
    function status() {
        if (!isOpen()) return;
        let txt = note;
        if (!txt) {
            if (scene && !scene.go) txt = 'Finding a crossing road\u2026';
            else if (scene) txt = 'Driving\u2026';
            else if (timers.size) { const due = Math.min(...Array.from(timers.values()).map(t => t.due)); txt = 'Next drive in ' + Math.max(0, Math.ceil((due - Date.now()) / 1000)) + ' s'; }
            else txt = eggKilled() ? 'Off until you close this window.' : (routesEl.querySelector('.ce-route:not(:disabled)') ? 'Pick a route above.' : 'No routes yet: create one with Measure > Route.');
        }
        statEl.textContent = txt;
    }
    function syncUI() { sizeEl.value = P.size; valEl.textContent = P.size + ' px'; renderRoutes(); }
    // the routes on the map (Places list): click one to go to it and watch the drive
    let routeSig = '';
    function renderRoutes(force) {
        let list = []; try { list = AEH.listRoutes ? AEH.listRoutes() : []; } catch (e) { list = []; }
        const sig = list.map((r) => [r.id, r.name, r.source, r.visible ? 1 : 0, scene && scene.id === r.id ? 1 : 0].join('|')).join(';');
        if (!force && sig === routeSig) return; routeSig = sig; routesEl.textContent = '';
        if (!list.length) { const n = document.createElement('div'); n.className = 'ce-note'; n.textContent = 'No routes on the map yet. Create one with Measure > Route.'; routesEl.appendChild(n); return; }
        list.forEach((r) => {
            const b = document.createElement('button'); b.type = 'button'; b.className = 'ce-route' + (scene && scene.id === r.id ? ' on' : ''); b.dataset.id = r.id;
            const road = r.source === 'osrm'; b.disabled = !road || !r.visible;
            b.title = !road ? 'Only a road route can be driven (this one is a straight-line estimate)' : !r.visible ? 'Show this route on the map first' : 'Go to this route and drive it';
            b.innerHTML = '<i class="fas fa-car"></i><span class="nm"></span><small></small>'; b.querySelector('.nm').textContent = r.name;
            b.querySelector('small').textContent = !road ? 'estimate' : !r.visible ? 'hidden' : (r.km != null ? (Math.round(r.km * 10) / 10) + ' km' : '');
            b.addEventListener('click', () => pickRoute(r.id)); routesEl.appendChild(b);
        });
    }
    // click -> the Places list scrolls to the route, the map zooms to its extent, and when it has arrived the ute drives it
    let picking = 0;
    // 1.27.0: wait until the map has really stopped moving (zoom to extent can start late and run for a couple of seconds) so the ute starts on a settled view
    function settle() {
        return new Promise((res) => {
            let moving = false, last = Date.now(); const ms = () => { moving = true; }, me = () => { moving = false; last = Date.now(); };
            map.on('movestart', ms); map.on('moveend', me);
            const iv = setInterval(() => { if (!moving && Date.now() - last > 450) done(); }, 100), to = setTimeout(done, 7000);
            function done() { clearInterval(iv); clearTimeout(to); map.off('movestart', ms); map.off('moveend', me); res(); }
        });
    }
    async function pickRoute(id) {
        if (eggKilled()) { note = 'Off until you close this window.'; status(); return false; }
        const my = ++picking; stopAll(); note = 'Going to the route\u2026'; status();
        try { if (AEH.showRoute) await AEH.showRoute(id); } catch (e) { console.debug(e); }
        if (my !== picking) return false;
        await settle(); if (my !== picking) return false;
        lastId = id;
        const info = AEH.getRoute(id);
        if (!info || info.source !== 'osrm' || !info.path || info.path.length < 2 || !info.visible) { note = 'That route cannot be driven (is it hidden or deleted?).'; status(); return false; }
        note = ''; status(); const ok = await play(info); renderRoutes(true); return ok;
    }
    function open() {
        if (isOpen()) return; opener = document.activeElement; syncUI(); note = ''; if (AEH.closeEditorPanel) { try { AEH.closeEditorPanel(); } catch (e) {} } panel.classList.add('open'); if (AEH.syncDock) AEH.syncDock(); status();
        clearInterval(ticker); ticker = setInterval(() => { renderRoutes(); status(); }, 1000); try { sizeEl.focus({ preventScroll: true }); } catch (e) {}
    }
    function close() {
        if (!isOpen()) return; panel.classList.remove('open'); if (AEH.syncDock) AEH.syncDock(); clearInterval(ticker);
        if (opener && opener.focus && document.contains(opener)) { try { opener.focus(); } catch (e) {} } opener = null;
    }
    const toggle = () => (isOpen() ? close() : open());
    panel.querySelector('.ce-x').addEventListener('click', close);
    sizeEl.addEventListener('input', () => { P.size = carClampPx(sizeEl.value); store.set('size', P.size); valEl.textContent = P.size + ' px'; });   // live: a running scene resizes at once
    window.addEventListener('keydown', (e) => {
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC') { e.preventDefault(); e.stopPropagation(); toggle(); return; }
        if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopPropagation(); close(); }          // Esc closes only this panel
    }, true);

    // Stops a drive in progress and cancels every pending 30 s timer (the next route change arms it again). True if anything was stopped.
    function stopAll() { const had = !!scene || timers.size > 0; timers.forEach((t, id) => clearTimer(id)); if (scene) stopScene(); status(); return had; }
    // Stop-all WITH the death animation: pending timers are cancelled; a drive with a crossing car crashes at once (or, if it already crashed, the wrecks go after a short hold);
    // anything with no crash to play (still looking for a road, or the ute alone) just disappears. True if anything was stopped.
    function dieAll() {
        const had = !!scene || timers.size > 0; timers.forEach((t, id) => clearTimer(id));
        const s = scene;
        if (s) {
            if (s.go && s.xc && !s.hit && !s.kill) s.kill = { t0: null };
            else if (s.hit && !s.kill) s.hurry = KILL_HOLD_S;
            else if (!s.kill) stopScene();
        }
        status(); return had;
    }
    window.CarEgg = {
        version: 1, toggle, open, close, isOpen, launch: async () => {            // 1.27.0: go to a route and drive it: the last one picked, else the nearest drivable one
            open(); renderRoutes(true); status();
            let list = []; try { list = AEH.listRoutes ? AEH.listRoutes() : []; } catch (e) { list = []; }
            const ok = list.filter((r) => r.source === 'osrm' && r.visible); const c = map.getCenter();
            const dist = (r) => { try { return c.distanceTo(L.latLng(r.path[0])); } catch (e) { return 1e12; } };
            const pick = ok.find((r) => r.id === lastId) || ok.slice().sort((a, b) => dist(a) - dist(b))[0];
            if (!pick) { note = list.length ? 'None of your routes can be driven (a road route that is shown on the map is needed).' : 'No routes on the map yet. Create one with Measure > Route.'; status(); return false; }
            return pickRoute(pick.id);
        }, pick: pickRoute, stop: stopAll, die: dieAll, isDying: () => !!(scene && (scene.kill || scene.hurry)), isRunning: () => !!scene, isKilled: eggKilled,
        focusObjects: () => { if (!scene) return []; const out = []; for (const [c, nm] of [[scene.hc, 'Ute'], [scene.xc, 'Other car']]) { if (!c || !c.m || !c.img || !map.hasLayer(c.m) || +c.img.style.opacity === 0) continue; const p = map.latLngToContainerPoint(c.m.getLatLng()), w = parseFloat(c.img.style.width) || 20; out.push({ ref: c, label: (c.spec && c.spec.name) || nm, sub: '', sx: p.x, sy: p.y, r: Math.max(w * .6, 12), vis: true, hdg: c.ang + 90 }); } return out; },
        debug: { prefs: P, zoom: () => map.getZoom(), setZoom: (z) => map.setZoom(z, { animate: false }), scene: () => scene, setDelay(ms) { DELAY_MS = +ms; }, delay: () => DELAY_MS, pending: () => timers.size, play: (id) => { const i = AEH.getRoute(id); return i ? play(i) : false; } }
    };
})();

