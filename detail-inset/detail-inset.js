/* ============================================================================
   detail-inset.js : OPTIONAL plug-in for Andrew's Earth. See README-AI.md. Follows the "map-detail-inset" skill.
   A "detail" is a selection rectangle on the main map plus a floating, enlarged second map of that area, joined by connector lines.
   It is stored as an ordinary POLYGON item in the Places list (meta.detail holds its settings), so visibility, rename, delete, saving and KML export
   work as for any polygon. The host's own polygon layer is hidden (class .ae-detail-shape); this file draws the real rectangle, handles, box and lines.
   Needs AE_EGG_HOST: map, mapAreaEl, showToast, getDetails(), createDetail(), persist(), getBaseTiles().
   ============================================================================ */
(function () {
'use strict';
const AEH = window.AE_EGG_HOST;
if (!AEH || typeof AEH.getDetails !== 'function' || !window.L || /[?&]detail=0\b/.test(location.search)) return;
const { map, mapAreaEl, showToast } = AEH, D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BOX_MIN_W = 190, BOX_MIN_H = 150, MIN_SEL = 1e-4;      // px at the 2D zoom: only keeps the rectangle from collapsing to zero (1.25.7: no practical size limit)
const DEF = { show: true, showHdr: true, hdrSize: 17, showRectHdr: false, rectHdrSize: 13, fillOpacity: 13, conn: 'center', cone: false, coneOpacity: 12, arrows: false, effect: 'grow', joinLine: true };
const bearing = () => (window.Earth3D && Earth3D.bearing ? Earth3D.bearing() : 0);
const e3dMode = () => (window.Earth3D && Earth3D.mode ? Earth3D.mode() : 'off');

/* ---------- styles (the Look section of the skill) ---------- */
const css = document.createElement('style');
css.textContent = `
.ae-detail-shape{display:none!important}
.map-tool i.dt-ic{display:inline-block;width:1em;height:1em;flex:none;background:currentColor;-webkit-mask:var(--dt-ic) center/contain no-repeat;mask:var(--dt-ic) center/contain no-repeat;--dt-ic:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cmask id='m'%3E%3Crect width='24' height='24' fill='%23fff'/%3E%3Ccircle cx='16' cy='16' r='6.8' fill='%23000'/%3E%3C/mask%3E%3Crect x='2.5' y='2.5' width='16' height='16' rx='1.5' mask='url(%23m)'/%3E%3Ccircle cx='15.5' cy='15.5' r='4.6'/%3E%3Cpath d='M19 19l3 3'/%3E%3C/svg%3E")}
.dt-box{position:absolute;z-index:480;background:#fff;box-sizing:border-box;border-style:solid;box-shadow:0 4px 18px rgba(0,0,0,.27);cursor:grab;touch-action:none;display:flex;flex-direction:column;border-radius:0}
.dt-box.dragging{cursor:grabbing}
.dt-hdr{font-family:system-ui,Arial,sans-serif;font-weight:700;text-align:center;padding:9px;color:#fff;overflow-wrap:anywhere;flex:0 0 auto;user-select:none}
.dt-map{flex:1 1 auto;min-height:0;position:relative;background:#e9e9e9;overflow:hidden}
.dt-bh,.dt-h{position:absolute;width:13px;height:13px;box-sizing:border-box;background:#fff;border-style:solid;border-width:2px;border-radius:0;box-shadow:0 1px 4px rgba(0,0,0,.3);touch-action:none;z-index:5}
.dt-bh{display:none}
.dt-box:hover .dt-bh,.dt-box.dragging .dt-bh{display:block}
.dt-bh::after,.dt-h::after{content:"";position:absolute;inset:-7px}
.dt-hicon{opacity:0;transition:opacity .08s}.dt-hicon.show{opacity:1}
.dt-label-icon{rotate:none!important}
.dt-rl{font-family:system-ui,Arial,sans-serif;font-weight:700;padding:5px 9px;color:#fff;box-sizing:border-box;box-shadow:0 1px 4px rgba(0,0,0,.2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;border-style:solid}
.dt-svg{position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none;overflow:visible}
.map-area.dt-drawing #map,.map-area.dt-drawing #map *{cursor:crosshair!important}
.dt-h3{position:absolute;width:13px;height:13px;margin:-6.5px 0 0 -6.5px;box-sizing:border-box;background:#fff;border:2px solid #c92525;box-shadow:0 1px 4px rgba(0,0,0,.3);pointer-events:auto;touch-action:none;z-index:481;display:none;cursor:crosshair}
.dt-h3::after{content:"";position:absolute;inset:-7px}
.map-area.e3d-free .dt-h3.on{display:block}
.dt-ov3{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:479;display:none;overflow:visible}
.map-area.e3d-free .dt-ov3{display:block}
#dt-panel{position:absolute;top:0;bottom:0;right:0;width:var(--inspector-w,320px);max-width:92vw;box-sizing:border-box;z-index:530;background:var(--surface,#fff);color:var(--text-1,#222);border-left:1px solid var(--border,#ddd);padding:0 12px 16px;overflow:auto;box-shadow:-2px 0 10px rgba(0,0,0,.12);display:none;font:.8rem system-ui,Arial,sans-serif}
.map-area.inspector-open #dt-panel{right:var(--inspector-w)}
.map-area.dt-panel-open #dt-panel{display:block}
.map-area.dt-panel-open #e3d-cluster{right:calc(var(--inspector-w,320px) + 4px + var(--ovh,0px))}
.map-area.dt-panel-open.inspector-open #e3d-cluster{right:calc(var(--inspector-w) * 2 + 4px + var(--ovh,0px))}
.dt-ph{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:8px;padding:12px 0 8px;background:var(--surface,#fff)}
.dt-ph .dt-pt{flex:1;min-width:0}.dt-ph b{display:block;font-size:.95rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dt-ph small{color:var(--text-2,#666)}
#dt-panel .dt-x{width:30px;height:30px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--text-2,#666);cursor:pointer;font-size:1rem}
#dt-panel .dt-x:hover{background:var(--surface-2,#eee);color:var(--text-1,#222)}
#dt-panel .static-heading{margin:14px 0 4px}
#dt-panel label{display:flex;align-items:center;gap:10px;padding:6px 4px}
#dt-panel label>span{flex:0 0 112px;color:var(--text-2,#555)}
#dt-panel input[type=text],#dt-panel select{flex:1;min-width:0;padding:5px 6px;border:1px solid var(--border,#ccc);border-radius:7px;background:var(--surface,#fff);color:var(--text,#222)}
#dt-panel input[type=range]{flex:1;min-width:0}
#dt-panel output{flex:0 0 44px;text-align:right;color:var(--text-2,#666);font-variant-numeric:tabular-nums}
#dt-panel .dt-help{font-size:.72rem;color:var(--text-2,#666);line-height:1.45;padding:10px 4px 4px}
#dt-panel .dt-reset{margin-top:8px;padding:8px 12px;border:1px solid var(--border,#ccc);background:var(--surface,#fff);color:var(--text,#222);border-radius:9px;cursor:pointer}
#dt-panel .dt-reset:hover{background:var(--surface-2,#f1f1f1)}
#dt-panel .dt-btns{display:flex;gap:8px;flex-wrap:wrap}
#dt-panel .dt-del{color:#c92525;border-color:#c92525}
#dt-panel .dt-del:hover{background:#c92525;color:#fff}
`;
document.head.appendChild(css);
const connPane = map.createPane('dtConn'); connPane.style.zIndex = 350; connPane.style.pointerEvents = 'none';
const rectPane = map.createPane('dtRect'); rectPane.style.zIndex = 402;
const handPane = map.createPane('dtHand'); handPane.style.zIndex = 612;

/* ---------- screen <-> map geometry (works when the 2D map is rotated) ---------- */
function cpToScreen(cp) {
    const el = map.getContainer(), r = el.getBoundingClientRect(), a = bearing() * D2R, dx = cp.x - el.offsetWidth / 2, dy = cp.y - el.offsetHeight / 2;
    return { x: r.left + r.width / 2 + dx * Math.cos(a) - dy * Math.sin(a), y: r.top + r.height / 2 + dx * Math.sin(a) + dy * Math.cos(a) };
}
const screenToLayer = p => map.containerPointToLayerPoint(map.mouseEventToContainerPoint({ clientX: p.x, clientY: p.y }));
const evPoint = e => map.mouseEventToContainerPoint(e);
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
function hullOf(pts) {
    pts = pts.slice().sort((u, v) => u.x - v.x || u.y - v.y);
    const half = list => { const o = []; for (const p of list) { while (o.length >= 2 && cross(o[o.length - 2], o[o.length - 1], p) < 0) o.pop(); o.push(p); } return o; };
    const lo = half(pts), up = half(pts.slice().reverse()); return lo.slice(0, -1).concat(up.slice(0, -1));
}
function polysOverlap(P, Q) {          // separating-axis test for two convex polygons (the rectangle can be tilted when the map is rotated)
    for (const poly of [P, Q]) for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], nx = b.y - a.y, ny = a.x - b.x;
        let p0 = 1e18, p1 = -1e18, q0 = 1e18, q1 = -1e18;
        P.forEach(p => { const d = p.x * nx + p.y * ny; p0 = Math.min(p0, d); p1 = Math.max(p1, d); }); Q.forEach(p => { const d = p.x * nx + p.y * ny; q0 = Math.min(q0, d); q1 = Math.max(q1, d); });
        if (p1 < q0 || q1 < p0) return false;
    } return true;
}
const polyPath = P => 'M' + P.map(q => q.x + ',' + q.y).join('L') + 'Z';

/* ---------- basemap for the insets: same source as the main map ---------- */
let baseSig = '', baseInfo = null;
function readBase() { const b = AEH.getBaseTiles ? AEH.getBaseTiles() : null; const sig = b ? b.key + '|' + b.url : ''; const changed = sig !== baseSig; baseSig = sig; baseInfo = b; return changed; }
function makeTileLayer() {
    if (!baseInfo) return null;
    const subs = baseInfo.subdomains ? (Array.isArray(baseInfo.subdomains) ? baseInfo.subdomains : String(baseInfo.subdomains).split('')) : 'abc';
    return L.tileLayer(baseInfo.url, { subdomains: subs, maxNativeZoom: baseInfo.maxNativeZoom || 19, maxZoom: 24, attribution: '' });
}

/* ---------- one detail ---------- */
const insts = new Map(); let selected = null, zooming = false;
class Inst {
    constructor(node) {
        this.node = node; this.id = node.id; this.mag = 1; this.syncing = false; this.raf = 0; this.fx = 0; this.revealing = false; this.hover = false; this.box = null; this.dm = null;
        const pts = node.meta.points; this.bounds = L.latLngBounds(pts.map(p => L.latLng(p[0], p[1])));
        this.rect = L.rectangle(this.bounds, { pane: 'dtRect', interactive: true, bubblingMouseEvents: false, className: 'dt-rect' }).addTo(map);
        this.rect.on('mouseover', () => { this.hover = true; this.showHandles(); }); this.rect.on('mouseout', () => { this.hover = false; this.showHandles(); });
        this.rect.getElement().style.cursor = 'move'; this.rect.getElement().addEventListener('pointerdown', e => this.rectDown(e));
        this.hmarks = {}; ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(n => {
            const m = L.marker(this.bounds.getCenter(), { pane: 'dtHand', icon: L.divIcon({ className: 'dt-hicon', html: '<div class="dt-h"></div>', iconSize: [13, 13], iconAnchor: [6.5, 6.5] }), interactive: true, bubblingMouseEvents: false, keyboard: false }).addTo(map);
            const el = m.getElement(); el.style.cursor = n + '-resize'; el.addEventListener('pointerdown', e => this.handleDown(e, n)); el.addEventListener('mouseenter', () => { this.hover = true; this.showHandles(); }); el.addEventListener('mouseleave', () => { this.hover = false; this.showHandles(); });
            this.hmarks[n] = m;
        });
        this.label = L.marker(this.bounds.getNorthWest(), { pane: 'dtHand', interactive: false, icon: L.divIcon({ className: 'dt-label-icon', html: '<div class="dt-rl"></div>', iconSize: null, iconAnchor: [0, 0] }) }).addTo(map);
        this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('class', 'dt-svg'); this.svg.innerHTML = `<defs><marker id="dta-${this.id}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="4" markerHeight="4" markerUnits="strokeWidth" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="dt-arrow"/></marker></defs><g class="dt-g"><path class="dt-cone" fill-rule="evenodd" stroke="none"/><line class="dt-l1"/><line class="dt-l2"/><line class="dt-l3"/></g>`;
        connPane.appendChild(this.svg); this.g = this.svg.querySelector('.dt-g'); this.cone = this.svg.querySelector('.dt-cone'); this.l = [this.svg.querySelector('.dt-l1'), this.svg.querySelector('.dt-l2'), this.svg.querySelector('.dt-l3')]; this.arrow = this.svg.querySelector('.dt-arrow');
        this.restyle(); this.schedule();
    }
    get d() { return this.node.meta.detail; }
    get colour() { return this.node.meta.color || '#c92525'; }
    get thick() { return this.node.meta.lineThickness || 3; }
    get letter() { return this.d.letter || 'A'; }
    save() { this.node.meta.points = [[this.bounds.getNorth(), this.bounds.getWest()], [this.bounds.getNorth(), this.bounds.getEast()], [this.bounds.getSouth(), this.bounds.getEast()], [this.bounds.getSouth(), this.bounds.getWest()]]; if (this.node.layer && this.node.layer.setLatLngs) { try { this.node.layer.setLatLngs(this.node.meta.points.map(p => L.latLng(p[0], p[1]))); } catch (e) { console.debug(e); } } if (this.box) this.d.box = { x: this.box.offsetLeft, y: this.box.offsetTop, w: this.box.offsetWidth, h: this.box.offsetHeight }; AEH.persist(); }
    liveMeta() { this.node.meta.points = [[this.bounds.getNorth(), this.bounds.getWest()], [this.bounds.getNorth(), this.bounds.getEast()], [this.bounds.getSouth(), this.bounds.getEast()], [this.bounds.getSouth(), this.bounds.getWest()]]; if (this.node.layer && this.node.layer.setLatLngs) { try { this.node.layer.setLatLngs(this.node.meta.points.map(p => L.latLng(p[0], p[1]))); } catch (e) { console.debug(e); } } if (window.Earth3D && Earth3D.refreshPlaces && !this.rp) { this.rp = requestAnimationFrame(() => { this.rp = 0; Earth3D.refreshPlaces(this.node.id); }); } }      // the 3D view draws the rectangle from this, so keep it current while dragging (save() also persists)
    handle3(e, name) {          // 1.25.6: resize the small rectangle in 3D: the dragged side follows the terrain under the pointer
        if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); this.begin('handle'); const z = map.getZoom(), E = window.Earth3D;
        this.track(e, ev => {
            const q = E && E.pick && E.pick(ev.clientX, ev.clientY); if (!q) return; const p = map.project(L.latLng(q.lat, q.lng), z); let [nw, se] = this.px(); let l = nw.x, t = nw.y, r = se.x, b = se.y; const min = MIN_SEL;
            if (name.includes('w')) l = Math.min(p.x, r - min); if (name.includes('e')) r = Math.max(p.x, l + min); if (name.includes('n')) t = Math.min(p.y, b - min); if (name.includes('s')) b = Math.max(p.y, t + min);
            this.setFromPx(l, t, r, b); this.applyBox(); this.liveMeta(); this.schedule();
        }, () => this.end());
    }
    showHandles() { Object.values(this.hmarks).forEach(m => { const e = m.getElement(); if (e) e.classList.toggle('show', this.hover || !!this.gesture); }); }
    restyle() {
        const c = this.colour, t = this.thick, d = this.d;
        this.rect.setStyle({ color: c, weight: t, fillColor: c, fillOpacity: d.fillOpacity / 100 });
        Object.values(this.hmarks).forEach(m => { const h = m.getElement().firstChild; h.style.borderColor = c; });
        const rl = this.label.getElement().firstChild; rl.style.background = c; rl.style.borderColor = c; rl.style.borderWidth = t + 'px'; rl.style.fontSize = d.rectHdrSize + 'px'; rl.textContent = d.rectHdrText != null ? d.rectHdrText : 'DETAIL ' + this.letter; rl.style.display = d.showRectHdr ? '' : 'none';
        this.l.forEach(l => { l.setAttribute('stroke', c); l.setAttribute('stroke-width', t); l.setAttribute('stroke-linecap', 'butt'); }); this.arrow.setAttribute('fill', c);
        if (this.box) { this.box.style.borderWidth = t + 'px'; this.box.style.borderColor = c; this.hdr.style.background = c; this.hdr.style.fontSize = d.hdrSize + 'px'; this.hdr.style.display = d.showHdr ? '' : 'none'; this.hdr.textContent = d.hdrText != null ? d.hdrText : 'DETAIL ' + this.letter + ' — ENLARGED VIEW'; this.box.querySelectorAll('.dt-bh').forEach(h => h.style.borderColor = c); }
    }
    /* --- the enlarged box and its inset map exist only while the rectangle is on screen --- */
    ensureBox() {
        if (this.box) return; const d = this.d;
        const b = this.box = document.createElement('div'); b.className = 'dt-box';
        b.innerHTML = '<div class="dt-hdr"></div><div class="dt-map"></div>' + ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(n => `<div class="dt-bh" data-n="${n}"></div>`).join('');
        this.hdr = b.firstChild; this.mapDiv = b.children[1];
        const bx = d.box || { x: 80, y: 60, w: 440, h: 310 }; b.style.left = bx.x + 'px'; b.style.top = bx.y + 'px'; b.style.width = bx.w + 'px'; b.style.height = bx.h + 'px';
        const pos = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
        b.querySelectorAll('.dt-bh').forEach(h => { const [px, py] = pos[h.dataset.n]; h.style.left = `calc(${px}% - 6.5px - ${px === 0 ? 0 : px === 100 ? 0 : 0}px)`; h.style.top = `calc(${py}% - 6.5px)`; h.style.cursor = h.dataset.n + '-resize'; h.addEventListener('pointerdown', e => this.boxHandleDown(e, h.dataset.n)); });
        b.addEventListener('pointerdown', e => { if (!e.target.classList.contains('dt-bh')) this.boxDown(e); });
        mapAreaEl.appendChild(b); this.restyle();
        this.dm = L.map(this.mapDiv, { zoomSnap: 0, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, keyboard: false, boxZoom: false, zoomControl: false, attributionControl: false });
        this.og = L.layerGroup().addTo(this.dm); this.objSig = ''; this.setTiles();
        this.ro = new ResizeObserver(() => { if (!this.gesture) { this.dm.invalidateSize({ pan: false }); this.matchAspect(); this.sync(); this.draw(); } }); this.ro.observe(b); this.ro.observe(this.mapDiv);
        requestAnimationFrame(() => { if (!this.box) return; this.dm.invalidateSize({ pan: false }); if (!d.box) { const [nw, se] = this.px(); this.mag = this.mapDiv.clientWidth / Math.max(1, se.x - nw.x); this.applyBox(); d.box = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }; } else { this.mag = this.mapDiv.clientWidth / Math.max(1, this.px()[1].x - this.px()[0].x); this.matchAspect(); } this.sync(); this.draw(); AEH.persist(); });
    }
    setTiles() { if (!this.dm) return; if (this.tl) this.dm.removeLayer(this.tl); this.tl = makeTileLayer(); if (this.tl) this.tl.addTo(this.dm); }
    handles3(A) {
        if (!A) { if (this.h3) Object.values(this.h3).forEach(h => h.classList.remove('on')); return; }
        if (!this.h3) { this.h3 = {}; ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(n => { const h = document.createElement('div'); h.className = 'dt-h3'; h.style.borderColor = this.colour; h.addEventListener('pointerdown', ev => this.handle3(ev, n)); mapAreaEl.appendChild(h); this.h3[n] = h; }); }
        const o = FR.map || mapAreaEl.getBoundingClientRect(), md = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), P = { nw: A[0], ne: A[1], se: A[2], sw: A[3], n: md(A[0], A[1]), e: md(A[1], A[2]), s: md(A[2], A[3]), w: md(A[3], A[0]) };
        for (const n in P) { const h = this.h3[n]; h.classList.add('on'); h.style.left = (P[n].x - o.left) + 'px'; h.style.top = (P[n].y - o.top) + 'px'; h.style.borderColor = this.colour; }
    }
    hide3() { if (this.g3) this.g3.style.display = 'none'; if (this.h3) Object.values(this.h3).forEach(h => h.classList.remove('on')); }
    drop3() { if (this.g3) { this.g3.remove(); this.g3 = null; } if (this.h3) { Object.values(this.h3).forEach(h => h.remove()); this.h3 = null; } }
    dropBox() { this.drop3(); if (!this.box) return; this.og = null; try { this.ro.disconnect(); this.dm.remove(); } catch (e) { console.debug(e); } this.box.remove(); this.box = this.dm = null; }
    destroy() { this.drop3(); this.dropBox(); cancelAnimationFrame(this.raf); cancelAnimationFrame(this.fx); map.removeLayer(this.rect); Object.values(this.hmarks).forEach(m => map.removeLayer(m)); map.removeLayer(this.label); this.svg.remove(); }
    /* --- sizes in projected pixels at the current zoom (aspect ratios only mean something in pixels) --- */
    px() { const z = map.getZoom(); return [map.project(this.bounds.getNorthWest(), z), map.project(this.bounds.getSouthEast(), z)]; }
    setFromPx(l, t, r, b) { const z = map.getZoom(); this.bounds = L.latLngBounds(map.unproject(L.point(l, t), z), map.unproject(L.point(r, b), z)); this.rect.setBounds(this.bounds); }
    extra() { return [this.box.offsetWidth - this.mapDiv.clientWidth, this.box.offsetHeight - this.mapDiv.clientHeight]; }
    applyBox() { if (!this.box) return; const [nw, se] = this.px(), [ew, eh] = this.extra(); this.box.style.width = Math.round((se.x - nw.x) * this.mag + ew) + 'px'; this.box.style.height = Math.round((se.y - nw.y) * this.mag + eh) + 'px'; }
    matchAspect() {       // changes we did not cause (window resize, header toggled): keep width and centre, recompute the height
        if (!this.box) return; const dw = this.mapDiv.clientWidth, dh = this.mapDiv.clientHeight; if (dw < 20 || dh < 20) return;
        const [nw, se] = this.px(), w = se.x - nw.x, h = se.y - nw.y, nh = w * dh / dw; if (Math.abs(nh - h) < 1) return;
        const cx = (nw.x + se.x) / 2, cy = (nw.y + se.y) / 2; this.setFromPx(cx - w / 2, cy - nh / 2, cx + w / 2, cy + nh / 2); this.schedule();
    }
    sync() { if (!this.dm || this.syncing) return; this.syncing = true; try { this.dm.invalidateSize({ pan: false }); this.dm.fitBounds(this.bounds, { padding: [0, 0], animate: false }); } finally { this.syncing = false; } }
    schedule() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.refresh(); }); }
    refresh() {
        const [nw, se] = this.px(), w = se.x - nw.x, c = { nw: this.bounds.getNorthWest(), n: L.latLng(this.bounds.getNorth(), this.bounds.getCenter().lng), ne: this.bounds.getNorthEast(), e: L.latLng(this.bounds.getCenter().lat, this.bounds.getEast()), se: this.bounds.getSouthEast(), s: L.latLng(this.bounds.getSouth(), this.bounds.getCenter().lng), sw: this.bounds.getSouthWest(), w: L.latLng(this.bounds.getCenter().lat, this.bounds.getWest()) };
        Object.keys(c).forEach(k => this.hmarks[k].setLatLng(c[k])); this.label.setLatLng(this.bounds.getNorthWest()); const rl = this.label.getElement().firstChild; rl.style.width = Math.max(8, w) + 'px';
        this.sync(); this.draw();
    }
    /* --- 3D: the rectangle's corners are projected through the 3D camera; the line to the box is drawn in an overlay (the box itself is flat to the screen) --- */
    draw3() {
        const E = window.Earth3D; if (!E || !E.project) return this.hide3();
        const A = ['getNorthWest', 'getNorthEast', 'getSouthEast', 'getSouthWest'].map(k => { const q = this.bounds[k](); return E.project(q.lat, q.lng); });
        const ok = !A.some(p => !p); this.handles3(ok && selected === this && this.d.show ? A : null);
        if (!ok || !this.box || this.d.conn === 'none' || this.box.style.display === 'none') return this.hide3();
        const r = this.box.getBoundingClientRect(), bw = this.thick / 2, B = [{ x: r.left + bw, y: r.top + bw }, { x: r.right - bw, y: r.top + bw }, { x: r.right - bw, y: r.bottom - bw }, { x: r.left + bw, y: r.bottom - bw }];
        if (polysOverlap(A, B)) return this.hide3();
        const o = FR.ov || ov3El().getBoundingClientRect(), sh = p => ({ x: p.x - o.left, y: p.y - o.top }), As = A.map(sh), Bs = B.map(sh);
        if (!this.g3) { this.g3 = document.createElementNS(NS, 'g'); this.g3.innerHTML = '<path fill-rule="evenodd" style="display:none"/><line stroke-linecap="butt"/>'; ov3El().appendChild(this.g3); }
        const [a, b] = this.centrePair(As, Bs), ln = this.g3.lastChild, cn = this.g3.firstChild, c = this.colour;
        this.g3.style.display = ''; ln.setAttribute('x1', a.x); ln.setAttribute('y1', a.y); ln.setAttribute('x2', b.x); ln.setAttribute('y2', b.y); ln.setAttribute('stroke', c); ln.setAttribute('stroke-width', this.thick);
        if (this.d.cone) { const hull = hullOf(As.map(p => ({ x: p.x, y: p.y, s: 0 })).concat(Bs.map(p => ({ x: p.x, y: p.y, s: 1 })))); cn.setAttribute('d', polyPath(hull) + polyPath(As) + polyPath(Bs)); cn.setAttribute('fill', c); cn.setAttribute('fill-opacity', this.d.coneOpacity / 100); cn.style.display = ''; } else cn.style.display = 'none';
    }
    /* --- connectors: outer tangents of the hull of the two shapes --- */
    shapes() {
        const A = ['getNorthWest', 'getNorthEast', 'getSouthEast', 'getSouthWest'].map(k => cpToScreen(map.latLngToContainerPoint(this.bounds[k]())));
        const r = this.box.getBoundingClientRect(), bw = this.thick / 2, B = [{ x: r.left + bw, y: r.top + bw }, { x: r.right - bw, y: r.top + bw }, { x: r.right - bw, y: r.bottom - bw }, { x: r.left + bw, y: r.bottom - bw }];
        return [A, B];
    }
    bridges() {
        if (!this.box || !this.dm) return null; const [A, B] = this.shapes(); if (polysOverlap(A, B)) return null;
        const pts = A.map(p => ({ x: p.x, y: p.y, s: 0 })).concat(B.map(p => ({ x: p.x, y: p.y, s: 1 }))), hull = hullOf(pts), br = [];
        for (let i = 0; i < hull.length; i++) { const p = hull[i], q = hull[(i + 1) % hull.length]; if (p.s !== q.s) br.push(p.s === 0 ? [p, q] : [q, p]); }
        return { A, B, hull, br };
    }
    centrePair(A, B) { const mids = P => P.map((p, i) => { const q = P[(i + 1) % 4]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }); let best = null; mids(A).forEach(a => mids(B).forEach(b => { const dd = Math.hypot(a.x - b.x, a.y - b.y); if (!best || dd < best[2]) best = [a, b, dd]; })); return [best[0], best[1]]; }
    setLine(el, p, q) { const a = screenToLayer(p), b = screenToLayer(q); el.setAttribute('x1', a.x); el.setAttribute('y1', a.y); el.setAttribute('x2', b.x); el.setAttribute('y2', b.y); el.style.display = ''; }
    draw() {
        if (zooming || this.revealing) { this.hideLines(true); return; }
        this.drawLines(1);
    }
    hideLines(keepGroup) { this.l.forEach(l => { l.style.display = 'none'; l.removeAttribute('marker-end'); }); this.cone.setAttribute('d', ''); if (!keepGroup) this.g.style.opacity = 1; }
    drawLines(grow) {
        const info = this.bridges(), d = this.d;
        this.l.forEach(l => { l.style.display = 'none'; l.removeAttribute('marker-end'); }); this.cone.setAttribute('d', '');
        if (!info || d.conn === 'none' || !this.box || this.box.style.display === 'none') return false;
        const { A, B, hull } = info; const pairs = [this.centrePair(A, B)];      // every style is the one line between the closest side centres
        pairs.filter(Boolean).forEach(([a, b], i) => { const tip = grow >= 1 ? b : { x: a.x + (b.x - a.x) * grow, y: a.y + (b.y - a.y) * grow }; this.setLine(this.l[i], a, tip); if (d.arrows && grow >= 1) this.l[i].setAttribute('marker-end', 'url(#dta-' + this.id + ')'); });
        if (d.cone && grow >= 1) { const lp = P => P.map(p => screenToLayer(p)); this.cone.setAttribute('d', polyPath(lp(hull)) + polyPath(lp(A)) + polyPath(lp(B))); this.cone.setAttribute('fill', this.colour); this.cone.setAttribute('fill-opacity', d.coneOpacity / 100); }
        this.cache = { pairs: pairs.filter(Boolean) }; return true;
    }
    /* --- return effect after a zoom (zoom animation stays on) --- */
    reveal() {
        cancelAnimationFrame(this.fx); const d = this.d, dur = 450, t0 = performance.now(), ease = t => 1 - Math.pow(1 - t, 3), eff = d.effect;
        if (eff === 'none' || !this.box) { this.revealing = false; this.g.style.opacity = 1; this.draw(); return; }
        this.revealing = true;
        const step = now => {
            const t = Math.min(1, (now - t0) / dur), e = ease(t), info = this.bridges();
            if (!info || d.conn === 'none') { this.revealing = false; this.g.style.opacity = 1; this.drawLines(1); return; }
            this.l.forEach(l => { l.style.display = 'none'; l.removeAttribute('marker-end'); }); this.cone.setAttribute('d', '');
            const pairs = [this.centrePair(info.A, info.B)], tips = [];
            pairs.forEach(([a, b], i) => {
                let p = a, q = b, tip;
                if (eff === 'growin') { p = b; q = a; }
                tip = { x: p.x + (q.x - p.x) * (eff === 'fade' ? 1 : e), y: p.y + (q.y - p.y) * (eff === 'fade' ? 1 : e) };
                this.setLine(this.l[i], eff === 'growin' ? tip : a, eff === 'growin' ? b : (eff === 'fade' ? b : tip)); tips.push(tip);
            });
            this.g.style.opacity = e;
            if (d.joinLine && eff !== 'fade' && tips.length === 2 && t < 1) this.setLine(this.l[2], tips[0], tips[1]); else this.l[2].style.display = 'none';
            if (t < 1) this.fx = requestAnimationFrame(step); else { this.revealing = false; this.g.style.opacity = 1; this.l[2].style.display = 'none'; this.drawLines(1); }
        };
        step(t0); this.fx = requestAnimationFrame(step);
    }
    cancelFx() { cancelAnimationFrame(this.fx); if (this.revealing) { this.revealing = false; this.g.style.opacity = 1; this.l[2].style.display = 'none'; } }
    /* --- gestures --- */
    begin(kind) { this.cancelFx(); this.gesture = kind; this.dragWas = map.dragging.enabled(); map.dragging.disable(); const [nw, se] = this.px(); this.mag = this.mapDiv ? this.mapDiv.clientWidth / Math.max(1, se.x - nw.x) : 1; this.showHandles(); select(this); }
    end() { this.gesture = null; if (this.dragWas && bearing() === 0) map.dragging.enable(); this.showHandles(); if (this.box) this.box.classList.remove('dragging'); this.save(); this.schedule(); }
    track(e, move, up) {
        const mv = ev => { ev.preventDefault(); move(ev); }, fin = ev => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', fin); window.removeEventListener('pointercancel', fin); up(ev); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', fin); window.addEventListener('pointercancel', fin);
    }
    rectDown(e) {
        if (e.button !== 0 || toolOn) return; e.preventDefault(); e.stopPropagation(); this.begin('rect');
        const p0 = evPoint(e), nw0 = map.latLngToContainerPoint(this.bounds.getNorthWest()), se0 = map.latLngToContainerPoint(this.bounds.getSouthEast());
        this.track(e, ev => { const p = evPoint(ev), dx = p.x - p0.x, dy = p.y - p0.y; this.bounds = L.latLngBounds(map.containerPointToLatLng(L.point(nw0.x + dx, nw0.y + dy)), map.containerPointToLatLng(L.point(se0.x + dx, se0.y + dy))); this.rect.setBounds(this.bounds); this.schedule(); }, () => this.end());
    }
    handleDown(e, name) {
        if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); this.begin('handle');
        const z = map.getZoom(); this.track(e, ev => {
            const p = map.project(map.containerPointToLatLng(evPoint(ev)), z); let [nw, se] = this.px(); let l = nw.x, t = nw.y, r = se.x, b = se.y; const min = MIN_SEL;
            if (name.includes('w')) l = Math.min(p.x, r - min); if (name.includes('e')) r = Math.max(p.x, l + min); if (name.includes('n')) t = Math.min(p.y, b - min); if (name.includes('s')) b = Math.max(p.y, t + min);
            this.setFromPx(l, t, r, b); this.applyBox(); this.schedule();
        }, () => this.end());
    }
    boxDown(e) {
        if (e.button !== 0) return; e.preventDefault(); this.begin('box'); this.box.classList.add('dragging');
        const x0 = e.clientX, y0 = e.clientY, l0 = this.box.offsetLeft, t0 = this.box.offsetTop;
        this.track(e, ev => { this.box.style.transform = `translate(${ev.clientX - x0}px,${ev.clientY - y0}px)`; this.draw(); }, ev => { this.box.style.left = l0 + ev.clientX - x0 + 'px'; this.box.style.top = t0 + ev.clientY - y0 + 'px'; this.box.style.transform = ''; this.end(); });
    }
    boxHandleDown(e, name) {
        if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); this.begin('boxresize'); this.box.classList.add('dragging');
        const x0 = e.clientX, y0 = e.clientY, L0 = this.box.offsetLeft, T0 = this.box.offsetTop, W0 = this.box.offsetWidth, H0 = this.box.offsetHeight, [nw, se] = this.px(), cx = (nw.x + se.x) / 2, cy = (nw.y + se.y) / 2;
        this.track(e, ev => {
            const dx = ev.clientX - x0, dy = ev.clientY - y0; let l = L0, t = T0, w = W0, h = H0;
            if (name.includes('e')) w = Math.max(BOX_MIN_W, W0 + dx); if (name.includes('s')) h = Math.max(BOX_MIN_H, H0 + dy);
            if (name.includes('w')) { w = Math.max(BOX_MIN_W, W0 - dx); l = L0 + W0 - w; } if (name.includes('n')) { h = Math.max(BOX_MIN_H, H0 - dy); t = T0 + H0 - h; }
            Object.assign(this.box.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
            const mw = this.mapDiv.clientWidth, mh = this.mapDiv.clientHeight; this.setFromPx(cx - mw / this.mag / 2, cy - mh / this.mag / 2, cx + mw / this.mag / 2, cy + mh / this.mag / 2); this.liveMeta();
            this.dm.invalidateSize({ pan: false }); this.refresh();
        }, () => this.end());
    }
}

/* ---------- keeping instances in step with the Places list ---------- */
function letterFor(i) { return String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : ''); }

/* ---------- the same places on the enlarged map (copies of the main map's own layers; fall back to the data) ---------- */
function placesSig(list) { return list.map(p => [p.id, p.type, p.color, p.w, p.lat, p.lng, p.pts ? p.pts.length + ':' + p.pts[0] + ':' + p.pts[p.pts.length - 1] : '', p.lbl, p.name, p.layer && p.layer.options ? (p.layer.options.color || '') + (p.layer.options.fillOpacity || '') + (p.layer.options.weight || '') : ''].join('|')).join(';'); }
function cloneInto(src, grp, name, lbl) {
    if (!src) return false; let ok = false;
    if (src.eachLayer && !src.getLatLngs && !src.getLatLng) { src.eachLayer(l => { if (cloneInto(l, grp, name, lbl)) ok = true; }); return ok; }
    const o = Object.assign({}, src.options || {}); delete o.renderer; delete o.pane; delete o.attribution; o.interactive = false; o.bubblingMouseEvents = false; o.keyboard = false;
    let c = null;
    try {
        if (L.Circle && src instanceof L.Circle) c = L.circle(src.getLatLng(), Object.assign(o, { radius: src.getRadius() }));
        else if (L.CircleMarker && src instanceof L.CircleMarker) c = L.circleMarker(src.getLatLng(), o);
        else if (L.Polygon && src instanceof L.Polygon) c = L.polygon(src.getLatLngs(), o);
        else if (L.Polyline && src instanceof L.Polyline) c = L.polyline(src.getLatLngs(), o);
        else if (L.Marker && src instanceof L.Marker) { c = L.marker(src.getLatLng(), { icon: src.options.icon, opacity: src.options.opacity, zIndexOffset: src.options.zIndexOffset, interactive: false, keyboard: false }); }
    } catch (e) { c = null; }
    if (!c) return false;
    const tt = src.getTooltip && src.getTooltip(); if (tt && lbl !== false) { try { c.bindTooltip(tt.getContent(), Object.assign({}, tt.options, { interactive: false })); } catch (e) { console.debug(e); } }
    c.addTo(grp); return true;
}
function drawObjects(inst, list) {
    inst.og.clearLayers();
    if (AEH.getLabels) AEH.getLabels().forEach(l => { try { L.marker([l.lat, l.lng], { icon: l.icon, interactive: false, keyboard: false, zIndexOffset: 500 }).addTo(inst.og); } catch (e) { console.debug(e); } });      // the labels that are on the main map are on the enlarged map too
    list.forEach(p => {
        if (cloneInto(p.layer, inst.og, p.name, p.lbl)) return;
        if (p.pts) { const ll = p.pts.map(q => Array.isArray(q) ? q : [q.lat, q.lng]); (p.closed ? L.polygon(ll, { color: p.color, weight: p.w, fillOpacity: .15, interactive: false }) : L.polyline(ll, { color: p.color, weight: p.w, interactive: false })).addTo(inst.og); }
        else if (p.lat != null) { const m = L.marker([p.lat, p.lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: `<div style="width:18px;height:18px;border-radius:50%;background:${escapeAttr(p.color || '#4d7c0f')};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)"></div>` }) }).addTo(inst.og); if (p.lbl && p.name) m.bindTooltip(escapeHtml(p.name), { permanent: true, direction: 'right', offset: [10, 0] }); }
    });
}
function syncObjects() {
    if (!AEH.getPlaces) return; let list = null, sig = '';
    insts.forEach(i => {
        if (!i.box || !i.og) return;
        if (list === null) { const det = new Set(AEH.getDetails().map(n => n.id)); list = AEH.getPlaces().filter(p => !det.has(p.id)); sig = placesSig(list) + '|' + (AEH.getLabels ? AEH.getLabels().map(l => l.id + ':' + l.lat + ':' + l.lng).join(',') : ''); }
        if (i.objSig !== sig) { i.objSig = sig; drawObjects(i, list); }
    });
}
function syncInstances() {
    const nodes = AEH.getDetails(), ids = new Set(), free = e3dMode() === 'free', view = map.getBounds();
    nodes.forEach(n => {
        if (!n.meta.detail || !n.meta.points || n.meta.points.length < 4) return; ids.add(n.id);
        Object.keys(DEF).forEach(k => { if (n.meta.detail[k] === undefined) n.meta.detail[k] = DEF[k]; });   // fill defaults IN PLACE (other code holds a reference to this object)
        const ly = n.layer; if (ly && ly.options) { ly.options.interactive = false; if (ly.options.opacity !== 0 || ly.options.fillOpacity !== 0) ly.setStyle({ opacity: 0, fillOpacity: 0 }); }   // the app draws polygons on a canvas: hide its copy, this file draws the real rectangle
        let inst = insts.get(n.id); if (!inst) { inst = new Inst(n); insts.set(n.id, inst); }
        { const sg = inst.colour + '|' + inst.thick; if (inst.styleSig !== sg) { inst.styleSig = sg; inst.restyle(); inst.schedule(); } }      // the Style tab of the app's Properties panel changes these
        const on = (free || inst.bounds.intersects(view)) && inst.d.show;      // 1.25.5: the enlarged box also shows in 3D (flat to the screen)
        if (on && !inst.box) { inst.ensureBox(); } else if (!on && inst.box && !inst.gesture) inst.dropBox();
        inst.rect.getElement().style.display = free ? 'none' : ''; inst.svg.style.display = free ? 'none' : '';
        Object.values(inst.hmarks).forEach(m => { const el = m.getElement(); if (el) el.style.display = free ? 'none' : ''; });
        if (inst.box) { inst.box.style.display = ''; }
    });
    if (free && !ov3raf) ov3raf = requestAnimationFrame(tick3);
    insts.forEach((inst, id) => { if (!ids.has(id)) { if (selected === inst) select(null); inst.destroy(); insts.delete(id); } });
    if (readBase()) insts.forEach(i => i.setTiles());
    syncObjects();
}
setInterval(() => { try { syncInstances(); } catch (e) { console.warn('detail-inset', e); } }, 350);
map.on('zoomstart', () => { zooming = true; insts.forEach(i => { i.cancelFx(); i.draw(); }); });
map.on('zoomend', () => { zooming = false; insts.forEach(i => { i.dropBox && i.reveal(); }); });                // registered before the normal redraw handler
map.on('viewreset move moveend resize', () => insts.forEach(i => { if (!zooming) i.schedule(); }));
window.addEventListener('resize', () => insts.forEach(i => { if (i.box) { i.box.style.left = clamp(i.box.offsetLeft, 0, Math.max(0, mapAreaEl.clientWidth - 60)) + 'px'; i.box.style.top = clamp(i.box.offsetTop, 0, Math.max(0, mapAreaEl.clientHeight - 40)) + 'px'; i.matchAspect(); i.schedule(); } }));

/* ---------- 3D overlay for the connector lines ---------- */
const NS = 'http://www.w3.org/2000/svg'; let ov3 = null, ov3raf = 0;
function ov3El() { if (!ov3) { ov3 = document.createElementNS(NS, 'svg'); ov3.setAttribute('class', 'dt-ov3'); mapAreaEl.appendChild(ov3); } return ov3; }
const FR = { ov: null, map: null };       // 1.25.7: the two layout rectangles are read once per frame, not once per detail
function tick3() { ov3raf = 0; FR.ov = FR.map = null; if (insts.size && e3dMode() === 'free') { FR.ov = ov3El().getBoundingClientRect(); FR.map = mapAreaEl.getBoundingClientRect(); } if (e3dMode() !== 'free' || !insts.size) { insts.forEach(i => i.hide3()); return; } insts.forEach(i => { try { i.draw3(); } catch (e) { console.debug(e); } }); ov3raf = requestAnimationFrame(tick3); }

/* ---------- the Detail tool ---------- */
let toolOn = false, drawing = null;
const tools = document.getElementById('map-tools'), anchor = document.getElementById('tool-polygon');
const btn = document.createElement('button'); btn.className = 'map-tool'; btn.id = 'tool-detail'; btn.dataset.noNorth = '1';
btn.innerHTML = '<i class="dt-ic"></i><span class="nm">Detail</span>'; btn.setAttribute('aria-label', 'Detail'); btn.setAttribute('aria-pressed', 'false');
if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor.nextSibling); else if (tools) tools.appendChild(btn);
function toolStart() { toolOn = true; btn.classList.add('active'); btn.setAttribute('aria-pressed', 'true'); mapAreaEl.classList.add('dt-drawing'); showToast('Drag a rectangle on the map to magnify it (Esc cancels)', 'fa-magnifying-glass-plus'); }
function toolStop() { toolOn = false; btn.classList.remove('active'); btn.setAttribute('aria-pressed', 'false'); mapAreaEl.classList.remove('dt-drawing'); if (drawing) { map.removeLayer(drawing.prev); drawing = null; } }
btn.addEventListener('click', e => { e.stopPropagation(); if (toolOn) toolStop(); else { if (AEH.cancelTools) { try { AEH.cancelTools(); } catch (e) { console.debug(e); } } else document.querySelectorAll('.map-tool.active').forEach(b => { if (b !== btn) b.click(); }); document.querySelectorAll('.map-tool.active').forEach(b => { if (b !== btn) b.classList.remove('active'); }); toolStart(); } });
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('.map-tool'); if (toolOn && t && t !== btn) toolStop(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && toolOn) toolStop(); });
map.getContainer().addEventListener('pointerdown', e => {
    if (!toolOn || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const wasDrag = map.dragging.enabled(); map.dragging.disable();
    const ll0 = map.mouseEventToLatLng(e), prev = L.rectangle(L.latLngBounds(ll0, ll0), { color: '#c92525', weight: 2, fillOpacity: .1, interactive: false, dashArray: '5 4' }).addTo(map); drawing = { prev };
    const mv = ev => { prev.setBounds(L.latLngBounds(ll0, map.mouseEventToLatLng(ev))); };
    const up = ev => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (wasDrag && bearing() === 0) map.dragging.enable();
        const b = L.latLngBounds(ll0, map.mouseEventToLatLng(ev)), a = map.latLngToContainerPoint(b.getNorthWest()), c = map.latLngToContainerPoint(b.getSouthEast());
        toolStop(); if (Math.abs(c.x - a.x) < MIN_SEL || Math.abs(c.y - a.y) < MIN_SEL) return;      // 1.25.5: no size limit (only a plain click, no drag, makes nothing)
        createFrom(b);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}, true);
window.AEDetailTool = { on: () => toolOn, create: (sw, ne) => { toolStop(); createFrom(L.latLngBounds(sw, ne)); } };   // 1.25.4: the 3D view drags out the rectangle itself (the 2D map is under it)
function createFrom(b) {
    const idx = AEH.getDetails().length, letter = letterFor(idx);
    const corners = [b.getNorthWest(), b.getNorthEast(), b.getSouthEast(), b.getSouthWest()];
    const node = AEH.createDetail(corners, 'Detail ' + letter); node.meta.detail = Object.assign({}, DEF, { letter, box: null });
    const off = (idx % 6) * 30; node.meta.detail.boxPos = { x: 80 + off, y: 60 + off };
    syncInstances(); const inst = insts.get(node.id); if (inst) { inst.d.box = null; inst.ensureBox(); inst.box.style.left = 80 + off + 'px'; inst.box.style.top = 60 + off + 'px'; inst.box.style.width = '440px'; select(inst); }
    AEH.persist(); showToast('Detail ' + letter + ' created. Drag the rectangle or the box; edit it in the Map properties panel', 'fa-magnifying-glass-plus', { duration: 4500 });
}

/* ---------- Map properties panel (the skill's table, adapted to a per-item panel) ---------- */
const panel = document.createElement('div'); panel.id = 'dt-panel'; mapAreaEl.appendChild(panel);
function select(inst) {
    selected = inst;
    if (inst && AEH.openEditor) { mapAreaEl.classList.remove('dt-panel-open'); try { AEH.openEditor(inst.node); return; } catch (e) { console.warn('detail-inset: the Properties panel did not open', e); } }      // a detail is an ordinary Places item: its properties are in the app's Properties panel
    mapAreaEl.classList.toggle('dt-panel-open', !!inst); if (inst) renderPanel();
}
/* The detail's own properties, laid out like the other Places items (section labels, fields with the label above, value rows). The app's Properties panel puts this block under Display and protection. */
function buildProps(node) {
    const inst = insts.get(node.id); if (!inst) return null; const d = inst.d, n = node;
    const f = (label, ctl) => `<div class="editor-field"><label>${label}</label>${ctl}</div>`, chk = (k, v, txt) => `<label class="editor-icon-bulk-toggle"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}> ${txt}</label>`;
    const rng = (k, a, b, v, u, lab) => f(lab, `<div class="editor-value-row"><input type="range" min="${a}" max="${b}" step="1" data-k="${k}" value="${v}"><span class="val">${v}${u || ''}</span></div>`);
    const wrap = document.createElement('div'); wrap.className = 'dt-props';
    wrap.innerHTML = `<div class="editor-section-label" style="margin-top:14px">Detail view: enlarged map</div>
${chk('show', d.show, 'Show the enlarged map')}
${chk('showHdr', d.showHdr, 'Header')}
${f('Header text', `<input type="text" data-k="hdrText" value="${escapeAttr(d.hdrText != null ? d.hdrText : 'DETAIL ' + inst.letter + ' — ENLARGED VIEW')}">`)}
${rng('hdrSize', 10, 28, d.hdrSize, 'px', 'Header size')}
<div class="editor-section-label" style="margin-top:14px">Detail view: small rectangle</div>
${chk('showRectHdr', d.showRectHdr, 'Header')}
${f('Header text', `<input type="text" data-k="rectHdrText" value="${escapeAttr(d.rectHdrText != null ? d.rectHdrText : 'DETAIL ' + inst.letter)}">`)}
${rng('rectHdrSize', 8, 28, d.rectHdrSize, 'px', 'Header size')}
${rng('fillOpacity', 0, 50, d.fillOpacity, ' %', 'Fill')}
<div class="editor-section-label" style="margin-top:14px">Detail view: connecting line</div>
${f('Style', '<select data-k="conn"><option value="none">None</option><option value="center">One line, closest side centres</option></select>')}
${chk('cone', d.cone, 'Zoom cone')}
${rng('coneOpacity', 2, 40, d.coneOpacity, ' %', 'Cone opacity')}
${chk('arrows', d.arrows, 'Arrowhead')}
${f('After a zoom', '<select data-k="effect"><option value="grow">Grow out + fade</option><option value="growin">Grow in from the box</option><option value="fade">Fade only</option><option value="none">None</option></select>')}
<div class="editor-hint" style="margin-top:8px">Colour and outline are on the Style tab. Resize the rectangle from its 8 handles and the box from any edge or corner; the other follows.</div>
<button type="button" class="btn btn-secondary" data-act="reset" style="margin-top:8px"><i class="fas fa-rotate-left"></i> Reset the detail view</button>`;
    if (d.conn !== 'none') d.conn = 'center'; wrap.querySelector('[data-k=conn]').value = d.conn; wrap.querySelector('[data-k=effect]').value = d.effect;
    wrap.querySelector('[data-act=reset]').onclick = () => { const l = d.letter, bx = d.box; inst.captureMag(); Object.assign(d, DEF, { letter: l, box: bx }); delete d.hdrText; delete d.rectHdrText; inst.restyle(); inst.applyBox(); inst.schedule(); inst.save(); const nw = buildProps(node); if (nw) wrap.replaceWith(nw); };
    wrap.oninput = wrap.onchange = e => {
        const el = e.target, k = el.dataset && el.dataset.k; if (!k) return; const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value; inst.captureMag(); d[k] = v;
        const out = el.parentNode.querySelector('.val'); if (out) out.textContent = v + (k === 'fillOpacity' || k === 'coneOpacity' ? ' %' : 'px');
        inst.restyle(); if (k === 'show') syncInstances(); else { inst.applyBox(); inst.sync(); inst.schedule(); } inst.save();
    };
    return wrap;
}
function renderPanel() {
    const inst = selected; if (!inst) return; const d = inst.d, n = inst.node;
    const t = (k, v) => v;
    const row = (txt, ctl) => `<label><span>${txt}</span>${ctl}</label>`, chk = (k, v) => `<input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}>`, rng = (k, a, b, v, u) => `<input type="range" min="${a}" max="${b}" step="1" data-k="${k}" value="${v}"><output>${v}${u || ''}</output>`;
    panel.innerHTML = `<div class="dt-ph"><div class="dt-pt"><b>${escapeHtml(n.name)}</b><small>Detail map</small></div><button type="button" class="dt-x" id="dt-hide" title="Close" aria-label="Close"><i class="fas fa-xmark"></i></button></div>
<div class="static-heading">Enlarged map</div>
${row('Show', chk('show', d.show))}
${row('Header', chk('showHdr', d.showHdr))}
${row('Header text', `<input type="text" data-k="hdrText" value="${escapeAttr(d.hdrText != null ? d.hdrText : 'DETAIL ' + inst.letter + ' — ENLARGED VIEW')}">`)}
${row('Header size', rng('hdrSize', 10, 28, d.hdrSize))}
<div class="static-heading">Small rectangle</div>
${row('Header', chk('showRectHdr', d.showRectHdr))}
${row('Header text', `<input type="text" data-k="rectHdrText" value="${escapeAttr(d.rectHdrText != null ? d.rectHdrText : 'DETAIL ' + inst.letter)}">`)}
${row('Header size', rng('rectHdrSize', 8, 28, d.rectHdrSize))}
${row('Colour', `<input type="color" data-k="@color" value="${/^#[0-9a-f]{6}$/i.test(inst.colour) ? inst.colour : '#c92525'}">`)}
${row('Outline', rng('@thick', 1, 12, inst.thick, ' px'))}
${row('Fill', rng('fillOpacity', 0, 50, d.fillOpacity, ' %'))}
<div class="static-heading">Connecting lines</div>
${row('Style', '<select data-k="conn"><option value="none">None</option><option value="center">One line, closest side centres</option></select>')}
${row('Zoom cone', chk('cone', d.cone))}
${row('Cone opacity', rng('coneOpacity', 2, 40, d.coneOpacity, ' %'))}
${row('Arrowheads', chk('arrows', d.arrows))}
${row('After a zoom', '<select data-k="effect"><option value="grow">Grow out + fade</option><option value="growin">Grow in from the box</option><option value="fade">Fade only</option><option value="none">None</option></select>')}
<div class="dt-help">Resize the rectangle from its 8 handles and the box from any edge or corner; the other follows. The enlarged map shows the same base map and the same places as the main map.</div>
<div class="dt-btns"><button type="button" class="dt-reset" id="dt-reset">Reset</button>${AEH.deleteDetail ? '<button type="button" class="dt-reset dt-del" id="dt-del"><i class="fas fa-trash"></i> Delete detail</button>' : ''}</div>`;
    if (d.conn !== 'none') d.conn = 'center'; panel.querySelector('[data-k=conn]').value = d.conn; panel.querySelector('[data-k=effect]').value = d.effect;
    panel.querySelector('#dt-hide').onclick = () => { mapAreaEl.classList.remove('dt-panel-open'); setTimeout(() => insts.forEach(i => { if (i.box) { i.dm.invalidateSize({ pan: false }); i.schedule(); } }), 50); };
    const delB = panel.querySelector('#dt-del');
    if (delB) delB.onclick = async () => { const ok = await AEH.deleteDetail(n.id); if (ok) { syncInstances(); select(null); } };
    panel.querySelector('#dt-reset').onclick =() => { const l = d.letter, bx = d.box; inst.captureMag(); Object.assign(d, DEF, { letter: l, box: bx }); delete d.hdrText; delete d.rectHdrText; n.meta.color = '#c92525'; n.meta.lineThickness = 3; inst.restyle(); inst.applyBox(); inst.schedule(); inst.save(); renderPanel(); };
    panel.oninput = panel.onchange = e => {
        const el = e.target, k = el.dataset && el.dataset.k; if (!k) return; const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
        inst.captureMag();
        if (k === '@color') n.meta.color = v; else if (k === '@thick') n.meta.lineThickness = v; else d[k] = v;
        const out = el.parentNode.querySelector('output'); if (out) out.textContent = v + (k === 'fillOpacity' || k === 'coneOpacity' ? ' %' : k === '@thick' ? ' px' : '');
        if (n.layer && n.layer.setStyle && (k === '@color' || k === '@thick')) n.layer.setStyle({ color: n.meta.color, weight: n.meta.lineThickness });
        inst.restyle(); if (k === 'show') { syncInstances(); } else { inst.applyBox(); inst.sync(); inst.schedule(); } inst.save();
    };
}
Inst.prototype.captureMag = function () { if (!this.box) return; const [nw, se] = this.px(); this.mag = this.mapDiv.clientWidth / Math.max(1, se.x - nw.x); };
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escapeAttr = escapeHtml;
document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('.dt-box'); if (b) insts.forEach(i => { if (i.box === b) select(i); }); }, true);

window.DetailInset = { version: 1, buildProps, debug: { insts, select: i => select(i), state: () => ({ count: insts.size, toolOn, zooming }), createFrom, syncInstances } };
})();

