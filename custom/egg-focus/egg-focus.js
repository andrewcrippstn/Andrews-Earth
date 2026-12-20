/* ============================================================================================
   EGG FOCUS (1.21.0): select an Easter egg object, ring it, and track it with a camera.
   Needs window.AE_EGG_HOST (map). Works with any egg that has a  focusObjects()  function on its API:
     returns [{ ref, label, sub, sx, sy, r, vis, hdg?, lat?, lng?, zlim? }]
       ref   the egg's own object (identity: selection follows this object)
       sx sy centre in map-container pixels as drawn in the last frame;  r  ring radius in px;  vis  on screen
       hdg   compass degrees it is heading (optional: worked out from its movement when missing)
       lat lng  position (optional: worked out from sx, sy when missing)
       zlim  [min, max] map zoom the egg tolerates (optional; the cameras never zoom outside it)
   Sources: Dogfight (SkyDogfight), Dino Tracker (DinoEgg), Cars (CarEgg), Track Day race (TrackDayEgg), Hobart Rampage (HobartRampageEgg).
   OWN HOTKEY (1.22.0; not the Easter eggs menu): EggFocus.toggle() switches the egg camera on and off (index.html: Alt+Shift+V, settable in Settings > Map display > Easter eggs).
   While it is off nothing can be selected and nothing is drawn; switching it off lets go of the selected object.
   2D cameras move the Leaflet map (pan; zoom only in whole steps at a cut). 3D cameras (Track Day in free 3D) use Earth3D.cam.
   Cameras: follow, chase (look ahead / true chase in 3D), cine (automatic shots), top (3D), over (frame the whole egg), free.
   Keys while the menu is open: ] next object, [ previous, C next camera.
   ============================================================================================ */
(function () {
    'use strict';
    const SRC = [['SkyDogfight', 'Dogfight'], ['DinoEgg', 'Dino Tracker'], ['CarEgg', 'Cars'], ['TrackDayEgg', 'Track Day'], ['TasRaidEgg', 'Tasmania raid'], ['HobartRampageEgg', 'Hobart Rampage']];
    const CAMS = [['follow', 'Follow', 'Keep it centred'], ['chase', 'Chase', 'Sit behind it and look ahead'], ['cine', 'Cinematic', 'Automatic shots and cuts'], ['top', 'Top-down', 'Straight down, north up (3D)'], ['over', 'Overview', 'Frame everything in this egg'], ['free', 'Free', 'You steer']];
    const D2R = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const host = () => window.AE_EGG_HOST;
    const mapOf = () => { const h = host(); return h && h.map; };
    let st = { pan: { x: 0, y: 0 }, rS: null, rRef: null, open: false, stale: { x: null, y: null, px: 0, py: 0 }, sel: null, selObj: null, objs: [], cam: 'follow', lost: 0, raf: 0, last: 0, barT: 0, cine: null, camEntry: null, userT: 0 };
    try { const c = localStorage.getItem('ae.eggcam'); if (c && CAMS.some(x => x[0] === c)) st.cam = c; } catch (e) {}
    const hist = new WeakMap();            // ref -> { lat, lng, hx, hy }  (smoothed heading when the egg gives none)

    /* ---------------- DOM ---------------- */
    let areaEl = null, ringEl = null, tagEl = null, barEl = null, dots = [];
    const css = document.createElement('style');
    css.textContent = `.ef-ring{position:absolute;left:0;top:0;pointer-events:none;z-index:1190;border-radius:50%;border:2.5px dashed rgba(255,255,255,.95);box-shadow:0 0 0 1.5px rgba(0,0,0,.55),0 0 14px rgba(255,255,255,.35);animation:efspin 6s linear infinite;display:none}
.ef-tag{position:absolute;left:0;top:0;pointer-events:none;z-index:1191;display:none;background:rgba(15,18,24,.88);color:#fff;font:600 11px/1.25 system-ui,sans-serif;padding:3px 8px;border-radius:6px;white-space:nowrap;border:1px solid rgba(255,255,255,.3)}
.ef-tag small{font-weight:400;opacity:.8;margin-left:6px}
.ef-dot{position:absolute;left:0;top:0;pointer-events:none;z-index:1188;border-radius:50%;border:1.5px dotted rgba(255,255,255,.7);box-shadow:0 0 0 1px rgba(0,0,0,.35);display:none}
@keyframes efspin{to{rotate:360deg}}
#ef-bar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:1195;display:none;max-width:calc(100% - 24px);background:var(--surface,#fff);color:var(--text,#222);border:1px solid var(--border,#ccc);border-radius:12px;box-shadow:0 6px 22px rgba(0,0,0,.28);padding:7px 9px;font:12px/1.3 system-ui,sans-serif;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center}
#ef-bar.on{display:flex}
#ef-bar .ef-name{font-weight:600;min-width:110px;text-align:center}#ef-bar .ef-name small{display:block;font-weight:400;opacity:.7}
#ef-bar button{font:inherit;border:1px solid var(--border,#ccc);background:var(--surface-2,#f2f2f2);color:inherit;border-radius:7px;padding:4px 8px;cursor:pointer}
#ef-bar button:hover{background:var(--surface-soft,#e8e8e8)}#ef-bar button.sel{background:var(--accent,#2563eb);border-color:var(--accent,#2563eb);color:#fff}
#ef-bar .ef-hint{opacity:.8;padding:2px 4px}#ef-bar .ef-sep{width:1px;align-self:stretch;background:var(--border,#ccc);margin:0 2px}`;
    document.head.appendChild(css);
    function ensureDom() {
        if (barEl && barEl.isConnected) return;
        areaEl = document.querySelector('.map-area') || (mapOf() && mapOf().getContainer().parentElement) || document.body;
        ringEl = document.createElement('div'); ringEl.className = 'ef-ring';
        tagEl = document.createElement('div'); tagEl.className = 'ef-tag';
        barEl = document.createElement('div'); barEl.id = 'ef-bar'; barEl.setAttribute('role', 'toolbar'); barEl.setAttribute('aria-label', 'Egg camera');
        areaEl.appendChild(ringEl); areaEl.appendChild(tagEl); areaEl.appendChild(barEl);
        barEl.addEventListener('click', onBar); barEl.addEventListener('pointerdown', e => e.stopPropagation());
    }

    /* ---------------- helpers ---------------- */
    const e3 = () => { const E = window.Earth3D; return (E && E.cam && E.mode && E.mode() === 'free') ? E : null; };   // true 3D camera available
    const mapRect = () => { const m = mapOf(); return m ? m.getContainer().getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 }; };
    // the part of the map not under a panel: where "the middle" is
    function visRect() {
        const m = mapOf(), r = m.getContainer().getBoundingClientRect(); let x0 = 0, x1 = r.width;
        for (const id of ((host() && host().overlayPanelIds) || [])) {
            const p = document.getElementById(id); if (!p || !p.classList.contains('open')) continue;
            const b = p.getBoundingClientRect(); if (b.width < 20 || b.right <= r.left || b.left >= r.right) continue;
            if (b.left + b.width / 2 < r.left + r.width / 2) x0 = Math.max(x0, b.right - r.left); else x1 = Math.min(x1, b.left - r.left);
        }
        if (x1 - x0 < 160) { x0 = 0; x1 = r.width; }
        return { x0, x1, y0: 0, y1: r.height, cx: (x0 + x1) / 2, cy: r.height / 2, w: x1 - x0, h: r.height };
    }
    function llOf(o) { if (o.lat != null && o.lng != null) return { lat: o.lat, lng: o.lng }; const m = mapOf(), p = m.containerPointToLatLng([o.sx, o.sy]); return { lat: p.lat, lng: p.lng }; }
    // heading as a unit vector on a north-up screen: e = east, n = north, deg = compass degrees (smoothed)
    function headingOf(o) {
        let h = hist.get(o.ref); const ll = llOf(o);
        if (!h) { h = { lat: ll.lat, lng: ll.lng, hx: 0, hy: 1, set: false }; hist.set(o.ref, h); }
        if (o.hdg != null && isFinite(o.hdg)) { const e = Math.sin(o.hdg * D2R), n = Math.cos(o.hdg * D2R); h.hx += (e - h.hx) * .25; h.hy += (n - h.hy) * .25; }
        else {
            const dn = ll.lat - h.lat, de = (ll.lng - h.lng) * Math.cos(ll.lat * D2R), m = Math.hypot(dn, de);
            if (m > 2e-7) { h.hx += (de / m - h.hx) * .12; h.hy += (dn / m - h.hy) * .12; }
        }
        h.lat = ll.lat; h.lng = ll.lng;
        const l = Math.hypot(h.hx, h.hy) || 1; return { e: h.hx / l, n: h.hy / l, deg: ((Math.atan2(h.hx, h.hy) / D2R) % 360 + 360) % 360 };
    }
    const zlimOf = o => { const m = mapOf(), z = (o && o.zlim) || [0, 99]; return [Math.max(m.getMinZoom(), z[0]), Math.min(m.getMaxZoom(), z[1])]; };

    /* ---------------- collect, pick, select ---------------- */
    function collect() {
        const out = [];
        for (const [g, name] of SRC) {
            const api = window[g]; if (!api || !api.focusObjects) continue;
            try { for (const o of api.focusObjects()) { o.egg = g; o.eggName = name; out.push(o); } } catch (e) {}
        }
        st.objs = out;
    }
    function pick(x, y) {
        let best = null, bd = 1e9;
        for (const o of st.objs) {
            if (!o.vis) continue; const d = Math.hypot(x - o.sx, y - o.sy), rr = Math.max(o.r || 12, 12) + 10;
            if (d <= rr && d / rr < bd) { bd = d / rr; best = o; }
        }
        return best;
    }
    function select(o) {
        if (!o) { st.sel = null; st.selObj = null; st.cine = null; st.camEntry = null; render(); return; }
        const first = st.sel !== o.ref;
        st.sel = o.ref; st.selObj = o; st.lost = 0; st.sm3 = null; if (first) { st.cine = null; st.camEntry = null; st.base = mapOf().getZoom(); }
        render();
    }
    function step(dir) {
        const list = st.objs.filter(o => o.vis || true); if (!list.length) return;
        const i = list.findIndex(o => o.ref === st.sel); select(list[(i + dir + list.length * 2) % list.length]);
    }
    function setCam(c) { st.cam = c; st.cine = null; st.camEntry = null; try { localStorage.setItem('ae.eggcam', c); } catch (e) {} render(); }

    /* ---------------- pointer: a click (not a drag) on an egg object selects it ---------------- */
    let pd = null, swallow = false, hv = null;       // hv: where the pointer is over the map (the dotted ring shows only on the object it is over)
    const okTarget = t => t && t.closest && !t.closest('button, a, input, select, textarea, .leaflet-control, #ef-bar, .editor-panel, .eggs-panel, [role="dialog"], .modal, .context-menu');
    document.addEventListener('pointerdown', e => { if (!st.open || e.button !== 0 || !okTarget(e.target)) { pd = null; return; } pd = { x: e.clientX, y: e.clientY, moved: false }; }, true);
    document.addEventListener('pointermove', e => { if (st.open) { const r = mapRect(); hv = { x: e.clientX - r.left, y: e.clientY - r.top, in: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && okTarget(e.target) }; } }, true);
    document.addEventListener('pointermove', e => {
        if (!pd || pd.moved || !(e.buttons & 1)) return;
        if (Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 6) { pd.moved = true; if (st.sel && st.cam !== 'free') { st.userT = performance.now(); if (!e3() ) { setCam('free'); toast('Free camera: drag to look around, pick a camera to track again'); } } }
    }, true);
    document.addEventListener('pointerup', e => {
        const d = pd; pd = null; if (!d || d.moved || !st.open) return;
        const r = mapRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        if (x < 0 || y < 0 || x > r.width || y > r.height) return;
        collect(); const hit = pick(x, y);
        if (hit) { select(hit); swallow = true; setTimeout(() => { swallow = false; }, 60); }
    }, true);
    document.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener('keydown', e => {
        if (!st.open || e.ctrlKey || e.metaKey || e.altKey || (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))) return;
        if (e.key === ']') { step(1); e.preventDefault(); } else if (e.key === '[') { step(-1); e.preventDefault(); }
        else if (e.key === 'c' || e.key === 'C') { const ids = camList().map(c => c[0]), i = ids.indexOf(st.cam); setCam(ids[(i + 1) % ids.length]); e.preventDefault(); }
    });
    function toast(t) { try { host().showToast(t, 'fa-video'); } catch (e) {} }
    const camList = () => CAMS.filter(c => c[0] !== 'top' || e3());

    /* ---------------- cameras ---------------- */
    function cineNext(o, dt, three) {
        let c = st.cine; if (!c) c = st.cine = { t: 0, dur: 0, type: 'track', hd: 0, az: 0 };
        c.t += dt;
        if (c.t >= c.dur) {
            c.t = 0; c.dur = 7 + Math.random() * 5;
            const types = three ? ['orbit', 'low', 'high', 'fly'] : ['track', 'lead', 'pair', 'wide'];
            let t; do { t = types[(Math.random() * types.length) | 0]; } while (t === c.type && types.length > 1); c.type = t; c.cut = true;
            if (three) { const h = headingOf(o); c.hd = h.deg + (Math.random() < .5 ? 90 : -90); }
        }
        return c;
    }
    function nearestOther(o) { let b = null, bd = 1e9; for (const q of st.objs) { if (q.ref === o.ref || q.egg !== o.egg || !q.vis) continue; const d = Math.hypot(q.sx - o.sx, q.sy - o.sy); if (d < bd) { bd = d; b = q; } } return b ? { o: b, d: bd } : null; }
    function zoomTo(z, o) { const m = mapOf(), [a, b] = zlimOf(o); z = clamp(Math.round(z), a, b); if (z !== m.getZoom()) { try { m.setZoom(z, { animate: true }); } catch (e) {} } }
    // Leaflet's panBy rounds to whole pixels, which showed as a shudder in Follow / Chase; the same move through its raw pan keeps the fraction (falls back to panBy)
    function subPan(m, px, py) {
        try { if (m._rawPanBy && window.L && L.point) { m._rawPanBy(L.point(px, py)); m.fire('move'); return; } } catch (e) {}
        m.panBy([Math.round(px), Math.round(py)], { animate: false });
    }
    function cam2D(o, dt) {
        const m = mapOf(), v = visRect(), h = headingOf(o), short = Math.min(v.w, v.h);
        let tx = o.sx, ty = o.sy, ox = 0, oy = 0, k = 1 - Math.exp(-dt / .22);   // (tx,ty) = the point to bring to the middle
        const lead = f => { ox = h.e * short * f; oy = -h.n * short * f; };       // put the object BEHIND the middle: the middle moves ahead of it
        if (st.cam === 'chase') { lead(.2); k = 1 - Math.exp(-dt / .35); }
        else if (st.cam === 'over') {
            const same = st.objs.filter(q => q.egg === o.egg); if (same.length) { tx = same.reduce((s, q) => s + q.sx, 0) / same.length; ty = same.reduce((s, q) => s + q.sy, 0) / same.length; }
            const sp = Math.max(...same.map(q => Math.hypot(q.sx - tx, q.sy - ty)), 0);
            if (!st.camEntry) { st.camEntry = 1; st.ovT = 0; }
            st.ovT = (st.ovT || 0) + dt; if (st.ovT > 1.5) { st.ovT = 0; if (sp * 2 > short * .8) zoomTo(m.getZoom() - 1, o); else if (sp * 2 < short * .2 && m.getZoom() < (st.base || 99)) zoomTo(m.getZoom() + 1, o); }
            k = 1 - Math.exp(-dt / .6);
        } else if (st.cam === 'cine') {
            const c = cineNext(o, dt, false);
            if (c.cut) {
                c.cut = false; const z = m.getZoom(), base = st.base == null ? z : st.base;
                if (c.type === 'track') zoomTo((o.r < 20 ? base + 1 : base), o); else if (c.type === 'wide') zoomTo(base - 1, o); else zoomTo(base, o);
            }
            if (c.type === 'lead') { lead(.22); k = 1 - Math.exp(-dt / .4); }
            else if (c.type === 'pair') { const n = nearestOther(o); if (n && n.d < short * .8) { tx = (o.sx + n.o.sx) / 2; ty = (o.sy + n.o.sy) / 2; } k = 1 - Math.exp(-dt / .5); }
            else if (c.type === 'wide') { const same = st.objs.filter(q => q.egg === o.egg); if (same.length > 1) { tx = same.reduce((s, q) => s + q.sx, 0) / same.length; ty = same.reduce((s, q) => s + q.sy, 0) / same.length; } k = 1 - Math.exp(-dt / .7); }
        }
        const dx = tx - (v.cx + ox), dy = ty - (v.cy + oy);
        if (Math.hypot(dx, dy) > .6) {
            const cap = short * .35, f = Math.min(1, cap / Math.max(1, Math.hypot(dx * k, dy * k))), px = dx * k * f, py = dy * k * f;
            if (px || py) { subPan(m, px, py); st.stale.px += px; st.stale.py += py; st.pan.x += px; st.pan.y += py; }
        }
    }
    function cam3D(o, dt) {
        const E = e3(); if (!E) return false;
        const ll = llOf(o), h = headingOf(o), g = E.cam.get();
        // low-pass the target and the heading: the egg's position is sampled on its own frame and its heading comes from tiny steps, so feeding them raw made the chase camera shake
        let sm = st.sm3; if (!sm || sm.ref !== o.ref) sm = st.sm3 = { ref: o.ref, lat: ll.lat, lng: ll.lng, hd: h.deg, alt: o.alt || 0 };
        const kp = 1 - Math.exp(-dt / .09), kh = 1 - Math.exp(-dt / .55), dh = ((h.deg - sm.hd + 540) % 360) - 180;
        sm.lat += (ll.lat - sm.lat) * kp; sm.lng += (ll.lng - sm.lng) * kp; sm.alt += ((o.alt || 0) - sm.alt) * kp; sm.hd = (sm.hd + dh * kh + 360) % 360;
        const hs = { e: Math.sin(sm.hd * D2R), n: Math.cos(sm.hd * D2R), deg: sm.hd };
        let goal = { lat: sm.lat, lng: sm.lng, alt: sm.alt }, c = st.cam, kind = c;
        if (c === 'cine') { const q = cineNext(o, dt, true); kind = 'c-' + q.type; if (q.type === 'orbit') q.az = (q.az + 7 * dt) % 360; }
        const entry = st.camEntry !== kind; if (entry) st.camEntry = kind;
        const q = st.cine || {}, Lr = o.len3 || 0, R = (f, old) => Lr ? Lr * f : old;   // camera distances are multiples of the object's drawn length when it says (aircraft are drawn 45 to 400 m long); fixed metres for the cars
        if (c === 'follow') { if (entry) { const want = R(4.5, 140); if (Lr ? (g.range > want * 2.5 || g.range < want * .6) : g.range > 600) goal.range = want; } }
        else if (c === 'chase') { goal.heading = hs.deg; if (entry) { goal.pitch = 76; goal.range = R(2.6, 38); } }
        else if (c === 'top') { goal.heading = 0; if (entry) { goal.pitch = 4; goal.range = R(7, 220); } }
        else if (c === 'over') {
            const same = st.objs.filter(x => x.egg === o.egg).map(llOf);
            if (same.length) { goal.lat = same.reduce((s, x) => s + x.lat, 0) / same.length; goal.lng = same.reduce((s, x) => s + x.lng, 0) / same.length; goal.alt = 0; }
            let sp = 0; for (const x of same) sp = Math.max(sp, Math.hypot((x.lat - goal.lat) * 110574, (x.lng - goal.lng) * 111320 * Math.cos(goal.lat * D2R)));
            goal.range = Math.max(R(5, 160), sp * 2.6); if (entry) { goal.pitch = 55; goal.heading = 0; }
        } else if (c === 'cine') {
            if (kind === 'c-orbit') { goal.heading = (q.az0 == null ? (q.az0 = g.heading) : q.az0) + q.az; if (entry) { goal.pitch = 62; goal.range = R(3.2, 70); q.az0 = g.heading; q.az = 0; } }
            else if (kind === 'c-low') { goal.heading = hs.deg; if (entry) { goal.pitch = 82; goal.range = R(1.8, 26); } }
            else if (kind === 'c-high') { goal.heading = hs.deg; if (entry) { goal.pitch = 10; goal.range = R(8, 230); } }
            else if (kind === 'c-fly') { goal.heading = q.hd; if (entry) { goal.pitch = 78; goal.range = R(3, 55); } }
        }
        E.cam.goto(goal); return true;
    }
    // The egg redraws on its own frame, so its sx, sy can still be the position from BEFORE the pan we applied. A fresh sample always differs from the last one after a pan; an identical one means stale:
    // subtract the pans made since (otherwise the map pans again by the same amount every frame and the ring runs off).
    function fixStale(o) {
        const s = st.stale;
        if (s.x != null && o.sx === s.x && o.sy === s.y && (s.px || s.py)) { o.sx -= s.px; o.sy -= s.py; return true; }
        s.px = 0; s.py = 0; s.x = o.sx; s.y = o.sy; return false;
    }
    function updateCamera(o, dt) {
        if (st.cam === 'free') return;
        if (performance.now() - st.userT < 1200) return;
        if (e3()) cam3D(o, dt); else cam2D(o, dt);
    }

    /* ---------------- 3D ground ring (1.29.4): in the 3D view the selection ring lies on the ground under the object's feet and follows the slope ---------------- */
    const g3 = { obj: null, mesh: null, group: null, tex: null, on: false }, g3h = { mesh: null, group: null, on: false, hov: true };   // g3: the selected object, g3h: the one the pointer is over (same ring, fainter)
    function g3Make(g) {
        g = g || g3; const T = window.THREE; if (!T || g.group) return !!g.group;
        if (!g3.tex) {
            const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.lineWidth = 18; x.lineCap = 'round';
            for (let i = 0; i < 24; i++) { const a0 = i / 24 * Math.PI * 2, a1 = a0 + Math.PI * 2 / 24 * .6; x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 30; x.beginPath(); x.arc(256, 256, 226, a0, a1); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 18; x.beginPath(); x.arc(256, 256, 226, a0, a1); x.stroke(); }
            g3.tex = new T.CanvasTexture(c); g3.tex.encoding = T.sRGBEncoding;
        }
        const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: g3.tex, transparent: true, opacity: g.hov ? .6 : 1, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: T.DoubleSide, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 999; m.frustumCulled = false;
        const grp = new T.Group(); grp.add(m); g.mesh = m; g.group = grp; g.entry = { group: grp, update() { } }; return true;
    }
    function g3Update(g, o) {
        g = g || g3; o = o || st.selObj; const E = e3(), ov = E && E.overlay; if (!ov || !ov.add || !o || o.lat == null || !g3Make(g)) return false;
        const T = window.THREE, sc = ov.scaleAt(o.lat), p = ov.llToWorld(o.lat, o.lng), d = 4 * sc, la = o.lat, lo = o.lng, dLa = 4 / 111320, dLo = 4 / (111320 * Math.cos(la * D2R));
        const hE = ov.groundAt(la, lo + dLo), hW = ov.groundAt(la, lo - dLo), hN = ov.groundAt(la + dLa, lo), hS = ov.groundAt(la - dLa, lo);
        const n = new T.Vector3(-(hE - hW) / (2 * d), 1, (hN - hS) / (2 * d)).normalize();   // z is south in the world, so a rising north slope tilts the normal towards +z
        g.group.position.set(p.x, p.y + .3 * sc, p.z); g.group.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), n);
        const R = Math.max(5, (o.len3 || 20) * .85) * sc; g.group.scale.set(R, R, R); g.mesh.rotation.z = (performance.now() / 6000) * Math.PI * 2;   // spins slowly
        g.group.visible = true; if (!g.on) { ov.add(g.entry); g.on = true; g.ov = ov; } ov.invalidate && ov.invalidate(); return true;
    }
    function g3Off(g) { if (!g) { g3Off(g3); g3Off(g3h); return; } if (g.on && g.ov) { try { g.ov.remove(g.entry); } catch (e) { } g.on = false; } if (g.group) g.group.visible = false; }
    /* ---------------- ring, tag, bar ---------------- */
    function place(el, x, y, w, h) { el.style.translate = `${x}px ${y}px`;   // NOT transform: the ring spins with the CSS rotate property, which is applied OUTSIDE transform, so a translate there made it orbit the map corner ("the ring flies off")
        if (w != null) { el.style.width = w + 'px'; el.style.height = h + 'px'; } }
    function drawRing() {
        const r = mapRect(), ar = areaEl.getBoundingClientRect(), ox = r.left - ar.left, oy = r.top - ar.top;
        // faint dotted rings on everything that can be selected
        let n = 0;
        let hov3 = null;
        for (const o of st.objs) {
            if (!o.vis || o.ref === st.sel || n >= 40 || !hv || !hv.in || Math.hypot(hv.x - o.sx, hv.y - o.sy) > Math.max(o.r || 12, 12) + 10) continue;
            if (e3() && o.lat != null) { const dd = Math.hypot(hv.x - o.sx, hv.y - o.sy); if (!hov3 || dd < hov3.d) hov3 = { o, d: dd }; continue; }   // 3D: the same ground ring as a click, a little fainter
            let d = dots[n]; if (!d) { d = dots[n] = document.createElement('div'); d.className = 'ef-dot'; areaEl.appendChild(d); }
            const R = Math.max(o.r || 12, 12) + 3; d.style.display = 'block'; place(d, ox + o.sx - R, oy + o.sy - R, R * 2, R * 2); n++;
        }
        for (let i = n; i < dots.length; i++) dots[i].style.display = 'none';
        if (hov3 && g3Update(g3h, hov3.o)) { /* drawn */ } else g3Off(g3h);
        const o = st.selObj;
        if (!o || !o.vis) { ringEl.style.display = 'none'; tagEl.style.display = 'none'; g3Off(g3); return; }
        let R = Math.max(o.r || 12, 12) + 6; if (st.rRef !== o.ref || st.rS == null) { st.rRef = o.ref; st.rS = R; } else st.rS += (R - st.rS) * .15; R = st.rS;   // (the size is eased: it wobbled with the distance)
        let rx = o.sx, ry = o.sy;
        if (e3()) {                                       // 3D: the camera is eased by the engine on its own frame, so the sampled screen position jitters by a few px; a very short low-pass takes that out (and snaps on a jump)
            const sm = st.rp; if (!sm || sm.ref !== o.ref || Math.hypot(sm.x - rx, sm.y - ry) > 90) st.rp = { ref: o.ref, x: rx, y: ry }; else { const k = 1 - Math.exp(-(st.dtL || .016) / .06); sm.x += (rx - sm.x) * k; sm.y += (ry - sm.y) * k; rx = sm.x; ry = sm.y; }
        } else st.rp = null;
        if (e3() && g3Update()) ringEl.style.display = 'none'; else { g3Off(g3); ringEl.style.display = 'block'; place(ringEl, ox + rx - R, oy + ry - R, R * 2, R * 2); }
        tagEl.style.display = 'block'; tagEl.innerHTML = `${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}`;
        place(tagEl, ox + rx + R + 4, oy + ry - R - 2);
    }
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function render() {
        if (!barEl) return;
        const any = st.objs.length > 0, o = st.selObj;
        barEl.classList.toggle('on', st.open);
        if (!st.open) return;
        if (!o) { barEl.innerHTML = '<span class="ef-hint"><b>Click</b> an aircraft, dinosaur or car to select and track it' + (any ? '' : ' (no egg is running right now)') + '</span>'; return; }
        barEl.innerHTML = `<button data-a="prev" title="Previous object ([)" aria-label="Previous object">&#9664;</button><div class="ef-name" id="ef-name">${esc(o.label)}<small>${esc(o.eggName)}${o.sub ? ' · ' + esc(o.sub) : ''}</small></div><button data-a="next" title="Next object (])" aria-label="Next object">&#9654;</button><span class="ef-sep"></span>`
            + camList().map(c => `<button data-cam="${c[0]}" class="${st.cam === c[0] ? 'sel' : ''}" title="${c[2]}">${c[1]}</button>`).join('')
            + '<span class="ef-sep"></span><button data-a="off" title="Turn the egg camera off" aria-label="Turn the egg camera off">&#10005;</button>';
    }
    function onBar(e) {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.cam) setCam(b.dataset.cam); else if (b.dataset.a === 'next') step(1); else if (b.dataset.a === 'prev') step(-1); else if (b.dataset.a === 'off') { setOpen(false); toast('Egg camera off'); }
    }

    /* ---------------- loop: runs only while the Easter eggs menu is open ---------------- */
    function frame(now) {
        if (!st.open) return;
        st.raf = requestAnimationFrame(frame);
        const dt = Math.min(.1, (now - st.last) / 1000 || .016); st.last = now; st.dtL = dt;
        collect();
        if (st.sel) {
            const o = st.objs.find(q => q.ref === st.sel);
            if (o) {
                st.selObj = o; st.lost = 0; st.pan.x = st.pan.y = 0; const was = fixStale(o); updateCamera(o, dt);
                // a freshly sampled position (the Track Day cars) was read BEFORE this frame's pan moved the map: draw the ring where the car is now, or it lags by the pan and shakes
                if (!was && !e3() && (st.pan.x || st.pan.y)) st.selObj = Object.assign({}, o, { sx: o.sx - st.pan.x, sy: o.sy - st.pan.y });
            }
            else {
                st.lost += dt;
                if (st.lost > 1.6) { const prev = st.selObj; const near = st.objs.filter(q => prev && q.egg === prev.egg && q.vis)[0]; if (near && st.cam === 'cine') select(near); else { select(null); toast('Lost track: the object is gone'); } }
            }
        }
        if (areaEl) drawRing();
        if (now - st.barT > 400) { st.barT = now; const nm = document.getElementById('ef-name'); if (nm && st.selObj) nm.innerHTML = `${esc(st.selObj.label)}<small>${esc(st.selObj.eggName)}${st.selObj.sub ? ' · ' + esc(st.selObj.sub) : ''}</small>`; if (!st.sel) render(); }
    }
    function setOpen(on) {
        if (on === st.open) return; st.open = on;
        if (on) { ensureDom(); st.last = performance.now(); render(); st.raf = requestAnimationFrame(frame); }
        else { cancelAnimationFrame(st.raf); st.sel = null; st.selObj = null; st.cine = null; st.camEntry = null; if (barEl) { barEl.classList.remove('on'); } if (ringEl) ringEl.style.display = 'none'; g3Off(); if (tagEl) tagEl.style.display = 'none'; dots.forEach(d => { d.style.display = 'none'; }); }
    }
    const toggle = () => { if (!mapOf()) return false; setOpen(!st.open); if (st.open) { const k = host().eggCamKeyLabel ? host().eggCamKeyLabel() : ''; toast('Egg camera on: click an aircraft, dinosaur or car' + (k ? ' (' + k + ' turns it off)' : '')); } else toast('Egg camera off'); return st.open; };

    window.EggFocus = {
        version: 2, objects: () => st.objs.map(o => ({ label: o.label, x: o.sx, y: o.sy, vis: o.vis })), toggle, on: () => setOpen(!!mapOf()), off: () => setOpen(false), isOpen: () => st.open, selected: () => st.selObj && { label: st.selObj.label, egg: st.selObj.egg }, camera: () => st.cam, holds: g => !!(st.open && st.selObj && st.selObj.egg === g), setCamera: setCam, next: () => step(1), prev: () => step(-1), deselect: () => select(null),
        debug: { state: () => st, collect, pick, selectFirst: () => { collect(); if (st.objs[0]) select(st.objs[0]); return !!st.objs[0]; }, tick: t => frame(t) }
    };
})();
