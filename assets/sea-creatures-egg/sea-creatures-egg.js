/* =====================================================================================================
   MYTHICAL SEA CREATURES MAP (optional plug-in, always-on "easter egg"). Lives OUTSIDE index.html, in ./sea-creatures-egg/. The app runs normally without it.
   What it does: draws the mythical sea creatures old-map look over the live map: a ruled border round the Tasmania region (Leaflet moves and zooms it with the map),
   a sheet of paper with a torn / burnt / frayed / deckled edge lying on a leather (or wood, slate...) surface, corner cherubs, and sea monsters / ships in the
   ocean around Tasmania. It is ported from the standalone old-map page (tasmania-map.html + its assets file, now sea-creatures-assets.js).
   Rules (from the owner):
   - It is on when the app loads and while the map is zoomed out. When zoomed in past "Hide when zoomed in beyond" (default 10), or when the view is wholly
     inside the paper (nothing of the frame can be seen), or in free 3D, it draws nothing and removes its layers.
   - The images (sea monsters, ships, cherubs) are NOT interactive: no pointer events, no dragging, no selection.
   - Border style is random on every load but never None and never "Engraved (pick parts)". Paper edge is random but only ever one of the photographic
     edges (torn, frayed, deckled, burnt) - never None, Straight cut or any "(drawn)" edge. The four corner cherubs are random (a cherub drawn for each corner).
     Each of the three can be set by hand in the panel (the panel's lists have every option); "Random" is the default for the first two.
   - Background fill (Fade strength, Outlier removal) fades the basemap's edge colours outwards over the paper area beyond the imagery and measures the ocean
     colour; the images' default colour is "Fit to ocean colour (auto)", matched to it.
   - Settings live in the Properties slot (#sc-panel). Open them from the Easter eggs list (one hotkey, Alt+Shift+E by default) or window.SeaCreaturesMap.open().
   Needs from the page: Leaflet (global L), window.AE_EGG_HOST (map, showToast, closeEditorPanel, syncDock). Optional: sea-creatures-assets.js (10 MB: sprites,
   border art, paper textures) next to the page; without it only the drawn borders are available and there are no images, cherubs or paper.
   Public API: window.SeaCreaturesMap = { version, toggle, open, close, isOpen, reroll, refill, debug }.
   ===================================================================================================== */
(function () {
    'use strict';
    const AEH = window.AE_EGG_HOST;
    if (!AEH || !window.L || !AEH.map) return;
    if (/[?&](sc|egg)=0\b/.test(location.search)) return;
    const map = AEH.map, mapEl = map.getContainer(), showToast = AEH.showToast || function () {};
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const SM = L.Projection.SphericalMercator, R = 6378137;
    const REG = { lat0: -45.4, lat1: -38.6, lon0: 141.2, lon1: 152 };                    // the Mythical sea creatures map region
    const rsw = SM.project(L.latLng(REG.lat0, REG.lon0)), rne = SM.project(L.latLng(REG.lat1, REG.lon1));
    const WW = rne.x - rsw.x, HN = (rne.y - rsw.y) / WW, DEG = 111319.49 / WW;
    const toUV = (lat, lng) => { const p = SM.project(L.latLng(lat, lng)); return [(p.x - rsw.x) / WW, (rne.y - p.y) / WW]; };
    const fromUV = (u, v) => SM.unproject(L.point(rsw.x + u * WW, rne.y - v * WW));
    const ISL = toUV(-41.65, 146.5), IRX = .2, IRY = .285;                                  // only used if the vector tiles cannot be loaded
    const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

    /* ------------------------------------------------------------------ settings ------------------------------------------------------------------ */
    const SKEY = 'ae.scegg.v1';
    const DEF = { on: true, maxZ: 10, brd: 'random', eg: ['acanthus', 'acanthus', 'fleur'], pe: 'random', ps: ['same', 'same', 'same', 'same'], sf: 'leather', wf: 'cascade', col: '#1b140d', rough: 1,
        sh: true, cr: true, stn: true, cu: false, z0: 0, z1: 7, za: true, chr: true, chs: 'rand', mon: true, pal: 'fit', bg: true, str: 1, out: 0, nimg: 7, isz: .4, gap: 10, epull: .2 };
    const S = JSON.parse(JSON.stringify(DEF));
    try { const q = JSON.parse(lsGet(SKEY) || '{}'); for (const k in DEF) if (q[k] !== undefined && typeof q[k] === typeof DEF[k] && (!Array.isArray(DEF[k]) || (Array.isArray(q[k]) && q[k].length === DEF[k].length))) S[k] = q[k]; } catch (e) {}
    const saveS = () => lsSet(SKEY, JSON.stringify(S));
    // the random pools: border styles never include none or the engraved one; paper edges are only the photographic ones
    const BRD_POOL = ['double', 'chequer', 'graduated', 'rope', 'ornate'];
    const PE_POOL = ['tornA', 'tornB', 'frayedP', 'deckledP', 'burn1', 'burn2', 'burn3'];
    const BRD_NAMES = { none: 'None', double: 'Double neatline', chequer: 'Chequered scale', graduated: 'Graduated (degrees)', rope: 'Twisted rope', ornate: 'Ornate strapwork', eng: 'Engraved (pick parts)' };
    const PE_NAMES = { none: 'None (flat)', straight: 'Straight cut', deckled: 'Deckled (drawn)', frayed: 'Frayed (drawn)', ripped: 'Ripped (drawn)', burnt: 'Burnt (drawn)', tornA: 'Torn - gentle', tornB: 'Torn - rough', frayedP: 'Frayed (photo)', deckledP: 'Deckled (photo)', burn1: 'Burnt - light', burn2: 'Burnt - heavy', burn3: 'Burnt - scorched' };
    const SIDE_NAMES = { same: 'same', straight: 'straight', tornA: 'Torn - gentle', tornB: 'Torn - rough', frayedP: 'Frayed', deckledP: 'Deckled', burn1: 'Burnt - light', burn2: 'Burnt - heavy', burn3: 'Burnt - scorched' };
    const RES = { brd: 'double', pe: 'none' };                                              // what "Random" resolved to for this page load
    const pick = a => a[Math.floor(Math.random() * a.length)];

    /* ------------------------------------------------------------------ assets ------------------------------------------------------------------ */
    let A = {}, SP = {}, META = {}, CSETS = {}, BDA = { strips: {}, corners: {}, centres: {}, paper: {} }, PXA = { edges: {}, creases: {}, stains: {}, leather: {}, baize: {}, slate: {}, cherry: {}, parquet: {}, darkwood: {}, linen: {}, burlap: {}, curl: {} };
    let ASSETS_OK = false;
    function loadAssets() {
        return new Promise(res => {
            if (window.TM_ASSETS) return res(true);
            const single = !!document.querySelector('script[data-embedded]');                    // single-file build: the assets file sits next to the page
            const tries = single ? ['sea-creatures-assets.js'] : ['sea-creatures-egg/sea-creatures-assets.js'];   // the one optional assets file
            (function next(i) {
                if (i >= tries.length) return res(false);
                const s = document.createElement('script'); s.src = tries[i];
                s.onload = () => res(!!window.TM_ASSETS); s.onerror = () => { s.remove(); next(i + 1); };
                document.head.appendChild(s);
            })(0);
        });
    }
    const d2b = u => { const [hd, dt] = u.split(','), m = /data:([^;]+)/.exec(hd)[1], bin = atob(dt), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([a], { type: m })); };
    function prepAssets() {
        A = window.TM_ASSETS || {}; ASSETS_OK = !!window.TM_ASSETS;
        SP = A.SP || {}; META = A.META || {}; CSETS = A.CSETS || {};
        BDA = A.BDA || BDA; PXA = A.PXA || PXA;
        for (const g of ['strips', 'corners', 'centres']) for (const k in BDA[g]) BDA[g][k].b = d2b(BDA[g][k].url);
        if (BDA.paper && BDA.paper.url) BDA.paper.b = d2b(BDA.paper.url);
        for (const k in PXA.edges) PXA.edges[k].b = d2b(PXA.edges[k].url);
        for (const k of ['creases', 'stains', 'leather', 'baize', 'slate', 'cherry', 'parquet', 'darkwood', 'linen', 'burlap']) if (PXA[k] && PXA[k].url) PXA[k].b = d2b(PXA[k].url);
        if (PXA.curl && PXA.curl.url) { PXA.curl.b = d2b(PXA.curl.url); PXA.curl.m = d2b(PXA.curl.mask); PXA.curl.mi = d2b(PXA.curl.maski); }
    }
    function roll(what) {                                                                    // what: 'brd' | 'pe' | undefined (both)
        if (!what || what === 'brd') RES.brd = pick(BRD_POOL);
        if (!what || what === 'pe') { const ok = PE_POOL.filter(k => PXA.edges[k]); RES.pe = ok.length ? pick(ok) : pick(['deckled', 'frayed', 'burnt']); }   // no assets file: the drawn edges (the surface is the plain colour) so there is still a sheet on a surface
    }

    /* ------------------------------------------------------------------ the frame (border + paper), ported from tasmania-map.html ------------------------------------------------------------------ */
    const css = document.createElement('style'); css.id = 'sc-egg-css';
    css.textContent = '#sc-fall{position:absolute;inset:0;z-index:900;pointer-events:none}#sc-frame{position:absolute;inset:0;z-index:901;pointer-events:none}#sc-frame svg{display:block;position:absolute;inset:0}'
        + '.leaflet-pane.scegg-pane{pointer-events:none}.scegg-monster{pointer-events:none!important;filter:drop-shadow(0 0 6px var(--sc-glow,rgba(60,40,20,.3)));opacity:.97}'
        + '.editor-panel.sc-panel{z-index:1601;transition:transform .3s cubic-bezier(.4,0,.2,1),visibility 0s linear .3s;visibility:hidden}.editor-panel.sc-panel.open{visibility:visible;transition:transform .3s cubic-bezier(.4,0,.2,1),visibility 0s}'
        + '.sc-panel .sc-f{display:flex;flex-direction:column;gap:4px;margin-bottom:10px}.sc-panel .sc-f>span{font-size:.72rem;color:var(--text-2)}.sc-panel .sc-f select,.sc-panel .sc-f input[type=number],.sc-panel .sc-f input[type=color]{width:100%;box-sizing:border-box}'
        + '.sc-panel .sc-row{display:flex;gap:8px}.sc-panel .sc-row>.sc-f,.sc-panel .sc-row>div{flex:1;min-width:0}.sc-panel .sc-chk{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:.78rem;color:var(--text);cursor:pointer}'
        + '.sc-panel .sc-hint{font-size:.66rem;color:var(--text-3);margin:-4px 0 10px}.sc-panel details{margin-bottom:10px}.sc-panel summary{cursor:pointer;font-size:.72rem;color:var(--text-2);margin-bottom:6px}'
        + '.sc-panel .editor-panel-footer .btn{padding:8px 10px;font-size:.78rem}'
        + '.leaflet-container.sc-hold .leaflet-tile-pane{opacity:0}.leaflet-container.sc-hold-t .leaflet-tile-pane{transition:opacity .6s ease}';
    document.head.appendChild(css);
    const fall = document.createElement('canvas'); fall.id = 'sc-fall'; mapEl.appendChild(fall);
    const fr = document.createElement('div'); fr.id = 'sc-frame'; mapEl.appendChild(fr);
    const INK = '#3b2a1a', PAPER = '#e6d5a8', BW = { none: 0, double: 20, chequer: 26, graduated: 38, rope: 24, ornate: 34, eng: 40 };
    const blocked = () => { try { return !!(window.Earth3D && window.Earth3D.mode && window.Earth3D.mode() === 'free'); } catch (e) { return false; } };   // free 3D: Leaflet is hidden
    const wantOn = () => S.on && !blocked() && map.getZoom() <= S.maxZ;
    /* The map tiles stay invisible (they still load, the ocean colour is measured from them) until the old-map look is complete: the fill to the ocean colour, the border and the cherubs and
       sea monsters. Only at start-up, and only if the egg is going to draw at the start zoom. Safety: revealed after 12 s whatever happens (slow or blocked tile server, missing assets). */
    let holdOn = false, holdTimer = 0, ocDone = false, chDone = false, fadePend = 0;
    function holdStart() { if (!wantOn()) { try { window.__bootFrameDone && window.__bootFrameDone(); } catch (e) {} return; } holdOn = true; mapEl.classList.add('sc-hold', 'sc-hold-t'); holdTimer = setTimeout(holdRelease, 12000); }
    function holdRelease() { try { window.__bootFrameDone && window.__bootFrameDone(); } catch (e) {} if (!holdOn) return; holdOn = false; clearTimeout(holdTimer); mapEl.classList.remove('sc-hold'); setTimeout(() => mapEl.classList.remove('sc-hold-t'), 800); }
    function holdCheck() {
        if (!holdOn || !READY) return;
        if (!ASSETS_OK || !wantOn()) return holdRelease();                                       // nothing will be drawn: show the map now
        if (ocDone && chDone && fadePend === 0) holdRelease();
    }
    let READY = false;                                                                        // set once the assets are in and the random choices are made, so nothing flashes first
    function cfg() {                                                                          // the settings as drawFrame() reads them (Random already resolved)
        if (!READY || !wantOn()) return null;
        return { brd: S.brd === 'random' ? RES.brd : S.brd, pe: S.pe === 'random' ? RES.pe : S.pe, ps: S.ps, eg: S.eg, rough: +S.rough || 1, sh: S.sh, cr: S.cr, stn: S.stn, cu: S.cu, z0: +S.z0 || 0, z1: S.z1 === '' ? 99 : (+S.z1 || 0), sf: S.sf, wf: S.wf, col: S.col };
    }
    /* One scale for the whole frame (border, paper margin, edge strips, shadows, curl, stroke widths; the cherubs and images are placed in map units so they follow the map). u = paper width in
       px / UREF, so every part keeps the same size RELATIVE to the map at any zoom. UREF 700 keeps the look at the start zoom (6) as it was; UMIN only stops the scale reaching zero; HAIR keeps hairlines visible. */
    const UREF = 700, UMIN = .08, HAIR = .35;
    /* ------------------------------------------------------------------ the edge of the world ------------------------------------------------------------------
       Surface "Edge of the world": instead of a table the sheet floats in an abyss, and the sea pours off the sheet's outline in a waterfall (ported from edge-of-the-world-tasmania.html: its 2D canvas
       waterfall, with every colour derived from the ocean colour of the map). The outline is the paper's own (torn, burnt, frayed...), so the water follows it. A canvas under the frame, animated while shown. */
    const FALL = { pts: null, nr: null, wf: 'cascade', u: 1 }, fg = fall.getContext('2d');
    const WFS = { cascade: { n: 'Ocean cascade', lip: .35, deep: .7, streak: .55, wide: .1, sw: 1, mist: .14, foam: .7, speed: 1, sheet: .8 }, roar: { n: 'Roaring falls', lip: .6, deep: .55, streak: 1, wide: .32, sw: 1.4, mist: .3, foam: 1, speed: 1.15, sheet: .88 },
        glass: { n: 'Glass curtain', lip: .2, deep: .75, streak: .2, wide: .02, sw: .7, mist: .05, foam: .3, speed: .65, sheet: .92 }, veil: { n: 'Bridal veil', lip: .45, deep: .9, streak: .5, wide: 0, sw: .6, mist: .42, foam: .5, speed: .85, sheet: .4 },
        abyss: { n: 'Dark abyss', lip: .15, deep: .97, streak: .38, wide: .08, sw: 1, mist: .1, foam: .55, speed: 1.3, sheet: .9 } };
    const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), rgba = (c, a) => 'rgba(' + c.map(Math.round) + ',' + (+a).toFixed(3) + ')', fr1 = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
    const STARS = Array.from({ length: 260 }, (_, i) => ({ x: fr1(i, 1), y: fr1(i, 2), r: .4 + fr1(i, 3) * 1.2, p: fr1(i, 4) * 6.28, s: .5 + fr1(i, 5) * 2 }));
    let fallRaf = 0, fallDpr = 1, fallW = 0, fallH = 0; const REDUCE = matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function fallSize() { const el = map.getContainer(); fallDpr = Math.min(window.devicePixelRatio || 1, 1.5); fallW = el.clientWidth; fallH = el.clientHeight; const w = Math.round(fallW * fallDpr), h = Math.round(fallH * fallDpr); if (fall.width !== w || fall.height !== h) { fall.width = w; fall.height = h; } }
    function fallSync() {
        if (FALL.pts && FALL.pts.length > 3) { if (!fallRaf) fallRaf = requestAnimationFrame(fallLoop); fallDraw(performance.now() / 1000); }
        else { if (fallRaf) { cancelAnimationFrame(fallRaf); fallRaf = 0; } fg.setTransform(1, 0, 0, 1, 0, 0); fg.clearRect(0, 0, fall.width, fall.height); }
    }
    function fallLoop(ms) { fallRaf = 0; if (!FALL.pts) return; if (!document.hidden) fallDraw(REDUCE ? 0 : ms / 1000); fallRaf = requestAnimationFrame(fallLoop); }
    function fallDraw(T) {
        const pts = FALL.pts, nr = FALL.nr, n = pts.length, ST = WFS[FALL.wf] || WFS.cascade, OC = oceanRGB(), W3 = [255, 255, 255]; fallSize(); const g = fg, FW = fallW, FH = fallH;
        const WP = { lip: mixC(OC, W3, .3 + .5 * ST.lip), mid: mixC(OC, [0, 0, 0], .1), deep: mixC(OC, [4, 8, 20], ST.deep), sa: mixC(OC, W3, .9), sb: mixC(OC, W3, .45), mist: mixC(OC, W3, .72), glow: mixC(OC, W3, .6), foam: mixC(OC, W3, .93) };
        const fw = Math.max(80, Math.min(230, Math.min(FW, FH) * .24)), lerp = (a, b, u) => a + (b - a) * u;
        g.setTransform(fallDpr, 0, 0, fallDpr, 0, 0); g.clearRect(0, 0, FW, FH); g.save();
        g.beginPath(); g.rect(-5, -5, FW + 10, FH + 10); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.clip('evenodd');   // everything outside the sheet
        const vg = g.createLinearGradient(0, 0, 0, FH); vg.addColorStop(0, '#03050b'); vg.addColorStop(1, '#0b1226'); g.fillStyle = vg; g.fillRect(0, 0, FW, FH);
        for (const s of STARS) { g.globalAlpha = .25 + .75 * (.5 + .5 * Math.sin(T * s.s + s.p)); g.fillStyle = '#dfe9ff'; g.beginPath(); g.arc(s.x * FW, s.y * FH, s.r, 0, 6.2832); g.fill(); } g.globalAlpha = 1;
        // the falling sheet of water: bright at the lip, dark in the drop (stroked bands of the outline, widest and faintest first)
        const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }; g.lineJoin = 'round';
        const sh = ST.sheet;
        for (let i = 0; i < 18; i++) { const q = i / 17, k = Math.pow(1 - q, 1.7) * .98 + .06, c = q < .55 ? mixC(WP.deep, WP.mid, q / .55) : mixC(WP.mid, WP.lip, Math.pow((q - .55) / .45, 1.5)); path(); g.strokeStyle = rgba(c, (.1 + .5 * q * q + .15 * q) * sh); g.lineWidth = 2 * fw * k; g.stroke(); }   // many thin bands = a smooth gradient
        g.lineCap = 'round'; const st = Math.max(1, Math.ceil(n / 380));
        for (let j = 0; j < n; j += st) {                                           // streaks pouring over the edge, speeding up as they fall
            const ph = fr1(j, 30), sp = (.2 + fr1(j, 50) * .24) * ST.speed, tt = (T * sp + ph) % 1, s0 = Math.pow(tt, 1.6), s1 = Math.min(1, s0 + (.06 + fr1(j, 60) * .22) * (.3 + tt));
            const Lx = pts[j][0], Ly = pts[j][1], mx = nr[j][0] * fw, my = nr[j][1] * fw, fade = (1 - s0) * (s0 < .04 ? s0 / .04 : 1), wide = fr1(j, 80) < ST.wide;
            g.strokeStyle = rgba(mixC(WP.sa, WP.sb, s0), fade * ST.streak * (wide ? .18 : .2 + .5 * fr1(j, 70))); g.lineWidth = (wide ? 5 + fr1(j, 75) * 7 : .7 + fr1(j, 75) * 1.7) * ST.sw;
            g.beginPath(); g.moveTo(Lx + mx * s0, Ly + my * s0); g.lineTo(Lx + mx * s1, Ly + my * s1); g.stroke(); }
        const sm = Math.max(1, Math.ceil(n / 60));                                   // mist rising from the foot of the fall
        for (let k = 0; k < n; k += sm) { const j = Math.min(n - 1, k + Math.floor(fr1(k, 90) * sm)), s = .82 + .3 * fr1(k, 92) + .04 * Math.sin(T * .6 + k), rad = fw * (.22 + .3 * fr1(k, 93)), al = ST.mist * (.6 + .4 * Math.sin(T * .8 + k));
            const px = pts[j][0] + nr[j][0] * fw * s, py = pts[j][1] + nr[j][1] * fw * s, rg = g.createRadialGradient(px, py, 0, px, py, rad); rg.addColorStop(0, rgba(WP.mist, al)); rg.addColorStop(1, rgba(WP.mist, 0)); g.fillStyle = rg; g.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
        // the lip: a glowing line of foam along the paper's edge
        g.shadowColor = rgba(WP.glow, .95); g.shadowBlur = 12; g.strokeStyle = rgba(WP.foam, .9 * ST.foam); g.lineWidth = 2.4 * (.5 + .5 * ST.foam); path(); g.stroke(); g.shadowBlur = 0;
        for (let j = 0; j < n; j += Math.max(1, Math.ceil(n / 260))) { const fl = .5 + .5 * Math.sin(T * 3 + fr1(j, 41) * 6.28), off = fr1(j, 42) * 9; g.fillStyle = rgba(WP.foam, (.25 + .5 * fl) * ST.foam); g.beginPath(); g.arc(pts[j][0] + nr[j][0] * off, pts[j][1] + nr[j][1] * off, .8 + fr1(j, 43) * 1.9, 0, 6.2832); g.fill(); }
        g.restore();
    }
    let frT = 0; const qFrame = () => { if (!frT) frT = requestAnimationFrame(() => { frT = 0; drawFrame(); }); };
function drawFrame(){ FALL.pts = null; drawFrame0(); fallSync(); }
function drawFrame0(){
  const CF=cfg(); if(!CF){fr.innerHTML='';return}
  const st=CF.brd, pe=CF.pe, sheet=pe!=='none', el=map.getContainer(), W=el.clientWidth, H=el.clientHeight;
  if(!BW[st]&&!sheet){fr.innerHTML='';return}
  const a0=map.latLngToContainerPoint([REG.lat1,REG.lon0]), a1=map.latLngToContainerPoint([REG.lat0,REG.lon1]);
  const u=clamp((a1.x-a0.x)/UREF,UMIN,3), B=BW[st]*u, X0=a0.x-B, Y0=a0.y-B, w=a1.x-a0.x+2*B, h=a1.y-a0.y+2*B;
  const M=sheet?Math.max(22*u,B*.9):0;
  if(X0-M>W||Y0-M>H||X0+w+M<0||Y0+h+M<0||(a0.x<-30*u&&a0.y<-30*u&&a1.x>W+30*u&&a1.y>H+30*u)){fr.innerHTML='';return}   // off screen, or the whole view is inside the paper: nothing to draw
  const R=(x,y,ww,hh,a)=>`<rect x="${x}" y="${y}" width="${ww}" height="${hh}" ${a}/>`, sw=n=>(n*Math.max(HAIR,u)).toFixed(2), F=`fill="${INK}"`;
  const ln=(i,n)=>R(i,i,w-2*i,h-2*i,`fill="none" stroke="${INK}" stroke-width="${sw(n)}"`);
  const eng=st==='eng', pf=(eng&&BDA.paper.b)?'url(#pp)':PAPER; let ctrE=''; let defs=eng&&!sheet&&BDA.paper.b?`<pattern id="pp" patternUnits="userSpaceOnUse" width="${300*u}" height="${300*u}"><image href="${BDA.paper.b}" width="${300*u}" height="${300*u}"/></pattern>`:'';
  let s=B>0?((sheet?'':`<path fill="${pf}" fill-rule="evenodd" d="M0 0H${w}V${h}H0ZM${B} ${B}V${h-B}H${w-B}V${B}Z"/>`)+ln(B*.06,2)+ln(B,2)):'';
  const a=B*.18, b=B*.82, q=b-a;
  if(st==='double') s+=ln(B*.85,1);
  if(st==='chequer'||st==='rope'||st==='ornate') s+=ln(a,1)+ln(b,1);
  if(st==='chequer'){ for(let x=a,k=0;x<w-a;x+=q,k++) if(k%2==0){const ww=Math.min(q,w-a-x);s+=R(x,a,ww,q,F)+R(x,h-b,ww,q,F)}
    for(let y=a+q,k=1;y<h-a-q;y+=q,k++) if(k%2==0){const hh=Math.min(q,h-a-q-y);s+=R(a,y,q,hh,F)+R(w-b,y,q,hh,F)} }
  if(st==='rope'){ const p=Math.max(3,7*u); let d=''; for(let x=a;x<w-a;x+=p) d+=`M${x} ${b}L${x+p*.7} ${a}M${x} ${h-a}L${x+p*.7} ${h-b}`; for(let y=a;y<h-a;y+=p) d+=`M${a} ${y+p*.7}L${b} ${y}M${w-b} ${y+p*.7}L${w-a} ${y}`; s+=`<path d="${d}" stroke="${INK}" stroke-width="${sw(2.2)}" fill="none" opacity=".85"/>`; }
  if(st==='ornate'){ const m=B/2, p=Math.max(7,22*u), r=Math.min(5*u,p*.23); let d=''; const dm=(x,y)=>`M${x} ${y-r}L${x+r} ${y}L${x} ${y+r}L${x-r} ${y}Z`;
    for(let x=B+p/2;x<w-B;x+=p) d+=dm(x,m)+dm(x,h-m); for(let y=B+p/2;y<h-B;y+=p) d+=dm(m,y)+dm(w-m,y);
    s+=`<path d="${d}" ${F}/><path d="M${B} ${m}H${w-B}M${B} ${h-m}H${w-B}M${m} ${B}V${h-B}M${w-m} ${B}V${h-B}" stroke="${INK}" stroke-width=".8"/>`; }
  if(st==='graduated'){ const cLat=(REG.lat0+REG.lat1)/2, cLng=(REG.lon0+REG.lon1)/2, px=lon=>map.latLngToContainerPoint([cLat,lon]).x-X0, py=lat=>map.latLngToContainerPoint([lat,cLng]).y-Y0, t=.25, i0=B*.12, i1=B*.30, fs=Math.min(11*u,B*.3);
    const txt=(x,y,t2,rot)=>`<text x="${x}" y="${y}" font-size="${fs}" font-family="Georgia,serif" font-style="italic" ${F} text-anchor="middle"${rot?` transform="rotate(-90 ${x} ${y})"`:''}>${t2}</text>`;
    const pts=(lo,hi)=>{const o=[lo];for(let k=Math.ceil(lo/t+1e-9);k*t<hi-1e-9;k++)o.push(k*t);o.push(hi);return o};
    s+=ln(i0,1)+ln(i1,1); const lonP=pts(REG.lon0,REG.lon1), latP=pts(REG.lat0,REG.lat1), lab=(a1.x-a0.x)/(REG.lon1-REG.lon0)>26;
    for(let i=0;i<lonP.length-1;i++){ const x0=px(lonP[i]),x1=px(lonP[i+1]); if(i%2==0) s+=R(x0,i0,x1-x0,i1-i0,F)+R(x0,h-i1,x1-x0,i1-i0,F);
      const v=lonP[i]; if(i>0&&Number.isInteger(Math.round(v*4)/4)&&Math.abs(v-Math.round(v))<1e-9){ s+=`<path d="M${x0} ${i1}V${B*.45}M${x0} ${h-i1}V${h-B*.45}" stroke="${INK}"/>`; if(lab) s+=txt(x0,B*.78,Math.round(v)+'°E')+txt(x0,h-B*.5,Math.round(v)+'°E'); } }
    for(let i=0;i<latP.length-1;i++){ const y1=py(latP[i]),y0=py(latP[i+1]); if(i%2==0) s+=R(i0,y0,i1-i0,y1-y0,F)+R(w-i1,y0,i1-i0,y1-y0,F);
      const v=latP[i]; if(i>0&&Math.abs(v-Math.round(v))<1e-9){ s+=`<path d="M${i1} ${y1}H${B*.45}M${w-i1} ${y1}H${w-B*.45}" stroke="${INK}"/>`; if(lab) s+=txt(B*.78,y1,Math.abs(Math.round(v))+'°S',1)+txt(w-B*.5,y1,Math.abs(Math.round(v))+'°S',1); } } }
  if(eng){
    const E=BDA.strips[CF.eg[0]], C=BDA.corners[CF.eg[1]], M=BDA.centres[CF.eg[2]];
    const pat=(id,tf)=>{const tw=E.w*(B/E.h); defs+=`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${tw}" height="${B}" patternTransform="${tf}"><image href="${E.b}" width="${tw}" height="${B}" preserveAspectRatio="none"/></pattern>`};
    if(E){ pat('pT',`translate(${B} 0)`); pat('pB',`translate(${B} ${h}) scale(1 -1)`); pat('pL',`translate(0 ${h-B}) rotate(-90)`); pat('pR',`translate(${w} ${B}) rotate(90)`);
      s+=R(B,0,w-2*B,B,'fill="url(#pT)"')+R(B,h-B,w-2*B,B,'fill="url(#pB)"')+R(0,B,B,h-2*B,'fill="url(#pL)"')+R(w-B,B,B,h-2*B,'fill="url(#pR)"'); }
    if(C){ const cs=(x,y,sx,sy)=>`<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><rect width="${B}" height="${B}" fill="${pf}"/><image href="${C.b}" width="${B}" height="${B}" preserveAspectRatio="none"/></g>`;
      s+=cs(w-B,0,1,1)+cs(B,0,-1,1)+cs(w-B,h,1,-1)+cs(B,h,-1,-1); }
    if(M){ const oh=B*1.15, ow=M.w*(oh/M.h), cx=w/2, cy=h/2, k=B*.075, I=`<image href="${M.b}" width="${ow}" height="${oh}" preserveAspectRatio="none"/>`, bk=(x,y,ww,hh)=>R(x,y,ww,hh,`fill="${pf}"`);
      if(ow<w-2*B-20) ctrE+=bk(cx-ow/2,0,ow,B)+`<g transform="translate(${cx-ow/2} ${-k})">${I}</g>`+bk(cx-ow/2,h-B,ow,B)+`<g transform="translate(${cx-ow/2} ${h+k}) scale(1 -1)">${I}</g>`;
      if(ow<h-2*B-20) ctrE+=bk(0,cy-ow/2,B,ow)+`<g transform="translate(${-k} ${cy+ow/2}) rotate(-90)">${I}</g>`+bk(w-B,cy-ow/2,B,ow)+`<g transform="translate(${w+k} ${cy-ow/2}) rotate(90)">${I}</g>`; }
    s+=ln(B*.04,1.5)+ln(B*.98,1.5); }
  let pre='', body='', over='', curl='', masked=false;
  if(sheet){
    const SX0=X0-M, SY0=Y0-M, SX1=X0+w+M, SY1=Y0+h+M, rough=CF.rough, hv=n=>{const q=Math.sin(n*127.1+311.7)*43758.5453;return q-Math.floor(q)};
    const vn=x=>{const i=Math.floor(x),f=x-i,k=f*f*(3-2*f);return hv(i)*(1-k)+hv(i+1)*k}, fbm=(x,o)=>{let a=1,t=0,n=0,f=1;for(let i=0;i<o;i++){t+=a*(vn(x*f+i*17.3)-.5);n+=a;a*=.5;f*=2.1}return t/n*2};
    const zf=map.getZoom(), fxOn=zf>=CF.z0&&zf<=CF.z1;
    const PH=PXA.edges, sideSel=[0,1,2,3].map(i=>CF.ps[i]), ty=sideSel.map(v=>v==='same'?pe:v);
    const photo=!!PH[pe]||(pe==='straight'&&sideSel.some(v=>PH[v]));
    const P=({straight:[0,20,1],deckled:[.13,14,3],frayed:[.10,6,4],ripped:[.4,60,5],burnt:[.24,22,4]})[pe]||[0,20,1], amp=photo?0:P[0]*M*rough, lam=P[1]*u, oct=P[2], vis=(x,y)=>x>-150&&x<W+150&&y>-150&&y<H+150;
    const edge=(seed,aa,xo)=>{ const pts=[], nr=[]; [[SX0,SY0,SX1,SY0,0,-1],[SX1,SY0,SX1,SY1,1,0],[SX1,SY1,SX0,SY1,0,1],[SX0,SY1,SX0,SY0,-1,0]].forEach(([x0,y0,x1,y1,nx,ny],si)=>{
        const L=Math.hypot(x1-x0,y1-y0), ds=Math.max(2,lam/3), dx=(x1-x0)/L, dy=(y1-y0)/L;
        for(let q=0;q<L;q+=ds){ const bx=x0+dx*q, by=y0+dy*q; if(q>0&&!vis(bx,by)) continue; const d=aa*fbm(q/lam+seed*7.3+si*31.7,oct)+(xo||0); pts.push([bx+nx*d,by+ny*d]); nr.push([nx,ny]); } });
      return {pts,nr,d:'M'+pts.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L')+'Z'}; };
    const E=edge(1,amp,0), D=E.d, hole=`M${a0.x} ${a0.y}H${a1.x}V${a1.y}H${a0.x}Z`, fill=BDA.paper.b?'url(#ps)':PAPER;
    let Eo=0, Tio=1e9; const T=M*1.25*rough;
    const info=photo?ty.map(k=>{const a=PH[k]; if(!a) return null; const s=T/a.h; Eo=Math.max(Eo,a.r*s); Tio=Math.min(Tio,(a.h-a.r)*s); return {a,s,E:a.r*s,Ti:(a.h-a.r)*s}}):[null,null,null,null];
    if(Tio===1e9) Tio=0;
    const EF=photo?edge(1,0,Eo*.6):E, Ds=EF.d, abyss=CF.sf==='abyss'; if(abyss){ FALL.pts=EF.pts; FALL.nr=EF.nr; FALL.wf=CF.wf; FALL.u=u; }
    defs+=(BDA.paper.b?`<pattern id="ps" patternUnits="userSpaceOnUse" width="${300*u}" height="${300*u}" patternTransform="translate(${SX0} ${SY0})"><image href="${BDA.paper.b}" width="${300*u}" height="${300*u}"/></pattern>`:'')+`<clipPath id="cp"><path clip-rule="evenodd" d="${D}${hole}"/></clipPath><clipPath id="clo"><path d="${D}"/></clipPath><clipPath id="cw"><path d="${hole}"/></clipPath>`;
    const sfk=CF.sf, sfa=PXA[sfk]&&PXA[sfk].b, sz=({leather:600,slate:700,baize:500,cherry:700,parquet:800,darkwood:700,linen:320,burlap:320}[sfk]||500)*u;
    if(sfa){ const im=(t)=>`<image href="${sfa}" width="${sz}" height="${sz}"${t?` transform="${t}"`:''}/>`;   // mirrored 2x2 so the tile has no visible seam
      defs+=`<pattern id="pl" patternUnits="userSpaceOnUse" width="${2*sz}" height="${2*sz}" patternTransform="translate(${a0.x} ${a0.y})">${im('')}${im(`translate(${2*sz} 0) scale(-1 1)`)}${im(`translate(0 ${2*sz}) scale(1 -1)`)}${im(`translate(${2*sz} ${2*sz}) scale(-1 -1)`)}</pattern>`; }
    if(CF.sf!=='none'&&!abyss) pre+=`<path fill="${sfa?'url(#pl)':CF.col}" fill-rule="evenodd" d="M-5 -5H${W+5}V${H+5}H-5Z${D}"/>`;   // (the abyss is a canvas under the frame, see drawFall)
    if(fxOn&&CF.sh) pre+=`<g transform="translate(${4*u} ${6*u})" stroke-linejoin="round"><path d="${Ds}" fill="#000" fill-opacity=".12"/>`+[8,16,28,44].map(k=>`<path d="${Ds}" fill="none" stroke="#000" stroke-opacity=".045" stroke-width="${k*u}"/>`).join('')+`</g>`;
    let smk='', RD=''; if(pe==='ripped') RD=edge(9,amp*1.05,2.8*u).d;
    if(pe==='ripped') pre+=`<path d="${RD}" fill="#f6eed8" stroke="rgba(90,60,25,.3)" stroke-width=".8"/>`;
    if(pe==='frayed'){ let d=''; E.pts.forEach((p,i)=>{ const n=E.nr[i], a=(hv(i*1.7)-.5)*1.1, c=Math.cos(a), sn=Math.sin(a), l=(1.5+4*hv(i*3.3))*u*rough, ex=n[0]*c-n[1]*sn, ey=n[0]*sn+n[1]*c; d+=`M${(p[0]-n[0]*u).toFixed(1)} ${(p[1]-n[1]*u).toFixed(1)}L${(p[0]+ex*l).toFixed(1)} ${(p[1]+ey*l).toFixed(1)}`; });
      pre+=`<path d="${d}" stroke="#d8c79d" stroke-width="${.8*Math.max(HAIR,u)}" stroke-opacity=".9" fill="none"/>`; }
    body+=`<path fill="${fill}" fill-rule="evenodd" d="${D}${hole}"/>`;
    if(photo){   // photographic edge strips, mirrored end to end, mitred at the corners
      const q=(x,y)=>x+' '+y, po=[`${q(SX0-Eo,SY0-Eo)}L${q(SX1+Eo,SY0-Eo)}L${q(SX1-Tio,SY0+Tio)}L${q(SX0+Tio,SY0+Tio)}`,`${q(SX1+Eo,SY0-Eo)}L${q(SX1+Eo,SY1+Eo)}L${q(SX1-Tio,SY1-Tio)}L${q(SX1-Tio,SY0+Tio)}`,`${q(SX1+Eo,SY1+Eo)}L${q(SX0-Eo,SY1+Eo)}L${q(SX0+Tio,SY1-Tio)}L${q(SX1-Tio,SY1-Tio)}`,`${q(SX0-Eo,SY1+Eo)}L${q(SX0-Eo,SY0-Eo)}L${q(SX0+Tio,SY0+Tio)}L${q(SX0+Tio,SY1-Tio)}`];
      info.forEach((f,i)=>{ if(!f) return; const tw=f.a.w*f.s, hs=f.a.h*f.s, tf=[`translate(${SX0-Eo} ${SY0-f.E})`,`translate(${SX1+f.E} ${SY0-Eo}) rotate(90)`,`translate(${SX0-Eo} ${SY1+f.E}) scale(1 -1)`,`translate(${SX0-f.E} ${SY1+Eo}) rotate(-90)`][i];
        const rc=[[SX0-Eo,SY0-f.E,SX1-SX0+2*Eo,f.E+f.Ti],[SX1-f.Ti,SY0-Eo,f.E+f.Ti,SY1-SY0+2*Eo],[SX0-Eo,SY1-f.Ti,SX1-SX0+2*Eo,f.E+f.Ti],[SX0-f.E,SY0-Eo,f.E+f.Ti,SY1-SY0+2*Eo]][i];
        defs+=`<pattern id="pe${i}" patternUnits="userSpaceOnUse" width="${2*tw}" height="${hs}" patternTransform="${tf}"><image href="${f.a.b}" width="${tw}" height="${hs}" preserveAspectRatio="none"/><image href="${f.a.b}" width="${tw}" height="${hs}" preserveAspectRatio="none" transform="translate(${2*tw} 0) scale(-1 1)"/></pattern><clipPath id="pc${i}"><path d="M${po[i]}Z"/></clipPath>`;
        const el=`<rect x="${rc[0]}" y="${rc[1]}" width="${rc[2]}" height="${rc[3]}" fill="url(#pe${i})" clip-path="url(#pc${i})"/>`; body+=el; smk+=el; }); }
    // stains and creases belong to the whole sheet, torn / burnt / frayed edge included: they are laid over the sheet's own shape (its outline, the rip rim and the photographic edge strips), not just inside the plain outline
    const wantSt=fxOn&&CF.stn&&PXA.stains.b, wantCr=fxOn&&CF.cr&&PXA.creases.b, ex=(photo?Eo:amp*1.15+6*u)+2*u;
    if(wantSt||wantCr) defs+=`<mask id="sm" mask-type="alpha" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><path fill="#000" fill-rule="evenodd" d="${D}${hole}"/>${RD?`<path fill="#000" fill-rule="evenodd" d="${RD}${hole}"/>`:''}${smk}</mask>`;
    const sheetImg=(href,op)=>`<image href="${href}" x="${SX0-ex}" y="${SY0-ex}" width="${SX1-SX0+2*ex}" height="${SY1-SY0+2*ex}" preserveAspectRatio="none"${op?` opacity="${op}"`:''} mask="url(#sm)"/>`;
    if(wantSt) body+=sheetImg(PXA.stains.b,.75);
    body+=`<g clip-path="url(#cp)">`;
    if(pe==='burnt'){ [[26,'rgba(130,85,35,.16)'],[18,'rgba(95,58,22,.26)'],[12,'rgba(60,35,12,.42)'],[7,'rgba(30,15,6,.7)'],[5,'#ff8a24'],[2.6,'#0b0502']].forEach(([k,c])=>body+=`<path d="${D}" fill="none" stroke="${c}" stroke-width="${k*u}" stroke-linejoin="round"/>`); }
    if(!photo) body+=`<path d="${D}" fill="none" stroke="#fff6dc" stroke-opacity="${pe==='burnt'?0:.5}" stroke-width="${1.4*u}"/>`;
    body+=`</g><g clip-path="url(#cw)">`+[[3,.2],[7,.12],[12,.08],[18,.05]].map(([k,o])=>`<rect x="${a0.x+3*u}" y="${a0.y+4*u}" width="${a1.x-a0.x}" height="${a1.y-a0.y}" fill="none" stroke="#000" stroke-opacity="${o}" stroke-width="${k*u}"/>`).join('')+`</g>`;
    if(wantCr) over+=sheetImg(PXA.creases.b);
    if(CF.cu&&PXA.curl.b){ const c=PXA.curl, s=(120*u)/c.w, cx=SX1-c.xr*s, cy=SY1-c.yb*s; masked=true;
      defs+=`<mask id="cm" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><image href="${c.m}" x="${cx}" y="${cy}" width="${c.w*s}" height="${c.h*s}" preserveAspectRatio="none"/></mask>`;
 defs+=`<mask id="cm2" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><image href="${c.mi}" x="${cx}" y="${cy}" width="${c.w*s}" height="${c.h*s}" preserveAspectRatio="none"/></mask>`;
      pre+=`<rect x="${cx}" y="${cy}" width="${c.w*s}" height="${c.h*s}" fill="${abyss?'#060a16':sfa?'url(#pl)':CF.col}" mask="url(#cm2)"/>`;
      curl=`<image href="${c.b}" x="${cx}" y="${cy}" width="${c.w*s}" height="${c.h*s}" preserveAspectRatio="none"/>`; }
  }
  fr.innerHTML=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${pre}<g${masked?' mask="url(#cm)"':''}>${body}<g transform="translate(${X0} ${Y0})">${s}</g>${over}</g>${curl}<g transform="translate(${X0} ${Y0})">${ctrE}</g></svg>`; }
    let ZA_TAKEN = false, ZA_OPT = true, ZA_FLAG = true;
    function updZA() {                                                                        // zoom without animation while the frame shows (it redraws cleanly); the app's own setting is put back afterwards
        const z = map.getZoom(), C = cfg(), inr = !!C && C.pe !== 'none' && z >= C.z0 - 1e-9 && z <= C.z1 + 1e-9, off = S.za && inr;
        if (off && !ZA_TAKEN) { ZA_OPT = map.options.zoomAnimation; ZA_FLAG = map._zoomAnimated; ZA_TAKEN = true; }
        if (off) { map.options.zoomAnimation = false; map._zoomAnimated = false; }
        else if (ZA_TAKEN) { map.options.zoomAnimation = ZA_OPT; map._zoomAnimated = ZA_FLAG; ZA_TAKEN = false; }
    }

    /* ------------------------------------------------------------------ palettes and sprites ------------------------------------------------------------------ */
const SP8 = c => c.map((x,i)=>[i===0?0:i===c.length-1?1:i/(c.length-1),x]);
const PALS = {
  ink:   {name:'Old-map ink (engraving)',lc:'#4a3520',glow:'rgba(70,45,20,.28)',ls:'rgba(240,226,190,.9)',all:true,stops:SP8(['#1f130a','#3a2a18','#56402a','#7a6240','#9d855a','#bfa877','#dcc99a','#f0e2bc'])},
  orig:  {name:'Original (silver-blue + gold)',lc:'#d3cba8',glow:'rgba(235,220,170,.38)',all:false,stops:SP8(['#14262b','#2a4044','#455b5c','#6b7a74','#928d78','#b3a98a','#d3c49b','#e8dab0'])},
  sblue: {name:'Silver-blue',lc:'#c4d3d0',glow:'rgba(185,212,220,.38)',all:true,stops:SP8(['#182b2f','#2e4245','#44595b','#5a7070','#6f8483','#8aa09f','#a6bab8','#c8d6d3'])},
  gold:  {name:'Gold',lc:'#d9c99c',glow:'rgba(225,200,130,.38)',all:true,stops:SP8(['#352816','#4a3e2a','#62543e','#786b52','#8f8267','#a69a7d','#beb190','#ddcda6'])},
  bright:{name:'Bright gold',lc:'#e2c77f',glow:'rgba(240,205,110,.4)',all:true,stops:[[0,'#1c1608'],[.4,'#6b5527'],[.75,'#c9a95a'],[1,'#fbeab5']]},
  ember: {name:'Ember',lc:'#f0c890',glow:'rgba(240,170,100,.4)',all:true,stops:[[0,'#1b0e14'],[.4,'#6e2f2c'],[.72,'#d08a45'],[1,'#fbe4a8']]},
  verde: {name:'Verdigris',lc:'#cfe9dc',glow:'rgba(150,215,190,.4)',all:true,stops:[[0,'#06171d'],[.45,'#1f5a5a'],[.75,'#8cc3ae'],[1,'#ecf7e1']]}
};
    const IM = {}, VC = {};
    const loadSp = n => new Promise(res => { if (IM[n]) return res(); if (!SP[n]) return res(); const im = new Image(); im.onload = im.onerror = () => res(); im.src = 'data:' + (SP[n][4] || 'image/webp') + ';base64,' + SP[n][0]; IM[n] = im; });
const hex = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
function lutOf(stops){const t=new Uint8Array(768);for(let i=0;i<256;i++){const x=i/255;let k=0;while(k<stops.length-2&&x>stops[k+1][0])k++;
  const [x0,c0]=stops[k],[x1,c1]=stops[k+1],f=clamp((x-x0)/(x1-x0),0,1),a=hex(c0),b=hex(c1);for(let c=0;c<3;c++)t[i*3+c]=a[c]+(b[c]-a[c])*f}return t}
function variant(n,pal,flip){
  const k=pal+'|'+n+'|'+(flip?1:0); if(VC[k]) return VC[k];
  const im=IM[n], w=im.naturalWidth, h=im.naturalHeight, c=document.createElement('canvas'); c.width=w; c.height=h;
  const g=c.getContext('2d'); if(flip){g.translate(w,0);g.scale(-1,1)} g.drawImage(im,0,0);
  const P=PALS[pal];
  if ((P.all || /^[tc]_/.test(n)) && !/^u_/.test(n)) {
    const d=g.getImageData(0,0,w,h), a=d.data, lum=new Uint8Array(w*h), hist=new Uint32Array(256); let cnt=0;
    for (let i=0;i<w*h;i++){const l=(.3*a[i*4]+.59*a[i*4+1]+.11*a[i*4+2])|0; lum[i]=l; if(a[i*4+3]>128){hist[l]++;cnt++}}
    let lo=0,hi=255,s=0; while(lo<255&&s+hist[lo]<cnt*.02){s+=hist[lo];lo++} s=0; while(hi>0&&s+hist[hi]<cnt*.02){s+=hist[hi];hi--}
    const L3=lutOf(P.stops), sp=Math.max(1,hi-lo);
    for (let i=0;i<w*h;i++){const t=clamp(Math.round((lum[i]-lo)/sp*255),0,255);a[i*4]=L3[t*3];a[i*4+1]=L3[t*3+1];a[i*4+2]=L3[t*3+2]}
    g.putImageData(d,0,0);
  }
  return VC[k]={c,u:null};
}
    /* "Fit to ocean colour (auto)" palette (the default): the sprites take their colours from the ocean colour that the background fill measures from the basemap's edge */
    let OCEAN_RGB = null, FITKEY = '';
    const oceanRGB = () => OCEAN_RGB || [31, 95, 120];
    function setFit() {
        const c = oceanRGB(), mix = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t), hx = a => '#' + a.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
        const dark = (.3 * c[0] + .59 * c[1] + .11 * c[2]) < 120, lo = dark ? mix(c, [0, 0, 0], .55) : mix(c, [12, 9, 6], .8), hi = dark ? mix(c, [255, 247, 225], .82) : mix(c, [255, 250, 235], .45);
        const st = [0, 1, 2, 3, 4, 5, 6, 7].map(i => hx(mix(lo, hi, Math.pow(i / 7, dark ? 1.1 : .9))));
        PALS.fit = { name: 'Fit to ocean colour (auto)', lc: hx(hi), glow: 'rgba(' + lo.map(Math.round) + ',.45)', ls: 'rgba(' + (dark ? lo : hi).map(Math.round) + ',.9)', all: true, stops: SP8(st) };
        FITKEY = c.map(Math.round) + '';
    }
    function refreshFit() { if (!PALS.fit || FITKEY === oceanRGB().map(Math.round) + '') return; for (const k in VC) if (k.startsWith('fit|')) delete VC[k]; setFit(); if (READY && S.pal === 'fit') applyPal(); }
    function applyPal() { setPal(); restyleItems(); placeCherubs(); }
    setFit();
    const urlOf = v => v.u || (v.u = v.c.toDataURL());
    const baseW = n => SP[n][3] > 0 ? SP[n][3] * DEG : .115, arOf = n => SP[n][2] / SP[n][1];
    const bnds = it => { const cx = rsw.x + it.u * WW, cy = rne.y - it.v * WW, hw = it.w * WW / 2, hh = it.h * WW / 2; return L.latLngBounds(SM.unproject(L.point(cx - hw, cy - hh)), SM.unproject(L.point(cx + hw, cy + hh))); };
    const paneMon = map.createPane('sceggMon'); paneMon.style.zIndex = 270; paneMon.style.pointerEvents = 'none'; paneMon.classList.add('scegg-pane');
    const monsters = L.layerGroup(), cherubs = L.layerGroup();
    const setPal = () => { const P = PALS[S.pal] || PALS.orig; mapEl.style.setProperty('--sc-glow', P.glow); paneMon.style.mixBlendMode = S.pal === 'ink' ? 'multiply' : ''; };

    /* ------------------------------------------------------------------ corner cherubs: random, one drawn for each corner ------------------------------------------------------------------ */
    const CORN = [['tl', 0, 0], ['tr', 1, 0], ['bl', 0, 1], ['br', 1, 1]], CHW = .2, chName = (k, c) => 'c_set' + k + '_' + c;
    let CHM = null;
    const chValid = m => m && CORN.every(([c]) => m[c] && SP[m[c]] && m[c].endsWith('_' + c));
    function chShuffle() {
        const sets = Object.keys(CSETS).sort(() => Math.random() - .5), used = new Set(), m = {};
        for (const [c] of CORN) { const ok = sets.filter(s => SP[chName(s, c)]); if (!ok.length) return (CHM = null); const k = ok.find(s => !used.has(s)) || ok[Math.floor(Math.random() * ok.length)]; used.add(k); m[c] = chName(k, c); }
        return (CHM = m);
    }
    const chsPos = () => {
        if (!CORN.every(([c]) => Object.keys(CSETS).some(s => SP[chName(s, c)]))) return [];
        if (!chValid(CHM)) chShuffle(); if (!CHM) return [];
        const k = S.chs, out = [];
        for (const [c, fx, fy] of CORN) { const n = (k !== 'rand' && SP[chName(k, c)]) ? chName(k, c) : CHM[c], w = CHW, h = w * SP[n][2] / SP[n][1]; out.push({ n, u: fx ? 1 - w / 2 : w / 2, v: fy ? HN - h / 2 : h / 2, w, h, flip: false }); }
        return out;
    };
    const boxHit = (a, b, m) => (a.w + b.w) / 2 + m > Math.abs(a.u - b.u) && (a.h + b.h) / 2 + m > Math.abs(a.v - b.v);
    const chRects = () => S.chr ? chsPos().map(c => ({ u: c.u, v: c.v, w: c.w, h: c.h })) : [];
    const clashCh = it => { const h = it.w * arOf(it.n); return chRects().some(c => boxHit({ u: it.u, v: it.v, w: it.w, h }, c, .006)); };
    let chToken = 0;
    async function placeCherubs() {
        const tk = ++chToken; cherubs.clearLayers();
        if (!S.chr || !ASSETS_OK) { map.removeLayer(cherubs); return; }
        const cs = chsPos(); await Promise.all(cs.map(c => loadSp(c.n))); if (tk !== chToken) return;
        cs.forEach(c => cherubs.addLayer(L.imageOverlay(urlOf(variant(c.n, S.pal, c.flip)), bnds(c), { pane: 'sceggMon', interactive: false, className: 'scegg-monster' })));
        if (wantOn()) cherubs.addTo(map);
    }

    /* ------------------------------------------------------------------ the ocean (OpenFreeMap vector tiles, remembered after the first load) ------------------------------------------------------------------ */
    const MZ = 8, MW = 1500, MH = Math.round(MW * HN), OFM = 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf', OCKEY = 'ae.scegg.ocean.v1';
    let OC = null, ocStarted = false;
function decodeWater(buf){            // minimal Mapbox-vector-tile reader: returns polygon features of the "water" layer
  const b = new Uint8Array(buf); let p = 0; const out = [];
  const vi = () => {let r=0,s=0,c;do{c=b[p++];r+=(c&127)*2**s;s+=7}while(c&128);return r};
  const skip = t => {if(t===0)vi();else if(t===2){const l=vi();p+=l}else if(t===1)p+=8;else if(t===5)p+=4};
  const rings = g => {const R=[];let cur=null,x=0,y=0,i=0;
    while(i<g.length){const c=g[i++],cmd=c&7,n=c>>3;
      for(let k=0;k<n;k++){ if(cmd===7)continue; const dx=g[i++],dy=g[i++]; x+=(dx>>1)^-(dx&1); y+=(dy>>1)^-(dy&1);
        if(cmd===1){cur=[[x,y]];R.push(cur)}else cur.push([x,y]); } }
    return R};
  const layer = end => {let name='',ext=4096;const feats=[];
    while(p<end){const tag=vi(),f=tag>>3,t=tag&7;
      if(f===1&&t===2){const l=vi();name=new TextDecoder().decode(b.subarray(p,p+l));p+=l}
      else if(f===2&&t===2){const l=vi();feats.push([p,p+l]);p+=l}
      else if(f===5&&t===0)ext=vi(); else skip(t);}
    if(name!=='water')return;
    for(const [s,e] of feats){p=s;let type=0,g=null;
      while(p<e){const tag=vi(),f=tag>>3,t=tag&7;
        if(f===3&&t===0)type=vi();
        else if(f===4&&t===2){const l=vi(),ge=p+l,a=[];while(p<ge)a.push(vi());g=a}
        else skip(t);}
      if(type===3&&g)out.push({ext,rings:rings(g)});}};
  while(p<b.length){const tag=vi(),f=tag>>3,t=tag&7;
    if(f===3&&t===2){const l=vi(),end=p+l;layer(end);p=end}else skip(t);}
  return out;
}
    function rleEnc(a) { const o = []; let v = 0, n = 0; for (let i = 0; i < a.length; i++) { if (a[i] === v) n++; else { o.push(n); v = a[i]; n = 1; } } o.push(n); return o.join(','); }
    function rleDec(s, len) { const a = new Uint8Array(len), r = s.split(','); let p = 0, v = 0; for (const t of r) { const n = +t; if (v) a.fill(1, p, p + n); p += n; v ^= 1; } return a; }
    async function buildOcean() {
        let wat = null, ok = 0, bad = 0, fromCache = false;
        try { const q = JSON.parse(lsGet(OCKEY) || 'null'); if (q && q.mw === MW && q.mh === MH && q.runs) { wat = rleDec(q.runs, MW * MH); fromCache = true; } } catch (e) { wat = null; }
        if (!wat) {
            wat = new Uint8Array(MW * MH); let tpl = OFM;
            try {
                try { const j = await (await fetch('https://tiles.openfreemap.org/planet')).json(); if (j.tiles && j.tiles[0]) tpl = j.tiles[0]; } catch (e) {}
                const n = 2 ** MZ, fx = lon => (lon + 180) / 360 * n, fy = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n, TWO = 2 * Math.PI * R;
                const x0 = Math.floor(fx(REG.lon0)), x1 = Math.floor(fx(REG.lon1)), y0 = Math.floor(fy(REG.lat1)), y1 = Math.floor(fy(REG.lat0));
                const cv = document.createElement('canvas'); cv.width = MW; cv.height = MH; const g = cv.getContext('2d');
                g.fillStyle = '#000'; g.fillRect(0, 0, MW, MH); g.fillStyle = '#fff';
                const jobs = [];
                for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(fetch(tpl.replace('{z}', MZ).replace('{x}', x).replace('{y}', y))
                    .then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(buf => {
                        for (const f of decodeWater(buf)) { g.beginPath();
                            for (const ring of f.rings) { ring.forEach(([px, py], i) => {
                                const X = ((x + px / f.ext) / n - .5) * TWO, Y = (.5 - (y + py / f.ext) / n) * TWO, cx = (X - rsw.x) / WW * MW, cy = (rne.y - Y) / WW * MW;
                                i ? g.lineTo(cx, cy) : g.moveTo(cx, cy); }); g.closePath(); }
                            g.fill('evenodd'); }
                        ok++; }).catch(() => { bad++; }));
                await Promise.all(jobs);
                if (ok) { const d = g.getImageData(0, 0, MW, MH).data; for (let i = 0; i < wat.length; i++) wat[i] = d[i * 4] > 127 ? 1 : 0; }
            } catch (e) { ok = 0; }
            if (!ok) { for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) wat[y * MW + x] = (((x / MW - ISL[0]) / IRX) ** 2 + ((y / MW - ISL[1]) / IRY) ** 2) > 1 ? 1 : 0; }   // approximate island, not remembered
            else if (!bad) lsSet(OCKEY, JSON.stringify({ mw: MW, mh: MH, runs: rleEnc(wat) }));                                                                                        // only a complete set of tiles is remembered
        }
        const oc = new Uint8Array(MW * MH), st = [];                                          // keep only water connected to the edge of the region (lakes and rivers are ignored)
        const seed = i => { if (wat[i] && !oc[i]) { oc[i] = 1; st.push(i); } };
        for (let x = 0; x < MW; x++) { seed(x); seed((MH - 1) * MW + x); } for (let y = 0; y < MH; y++) { seed(y * MW); seed(y * MW + MW - 1); }
        while (st.length) { const i = st.pop(), x = i % MW; if (x > 0) seed(i - 1); if (x < MW - 1) seed(i + 1); if (i >= MW) seed(i - MW); if (i < MW * (MH - 1)) seed(i + MW); }
        const W1 = MW + 1, Sm = new Int32Array(W1 * (MH + 1));
        for (let y = 0; y < MH; y++) { let row = 0; for (let x = 0; x < MW; x++) { row += oc[y * MW + x] ? 0 : 1; Sm[(y + 1) * W1 + x + 1] = Sm[y * W1 + x + 1] + row; } }
        OC = { S: Sm, ocean: oc, tiles: ok, cached: fromCache, bad };
    }

    /* ------------------------------------------------------------------ background fill (fades the basemap's edge colours outwards; measures the ocean colour) ------------------------------------------------------------------ */
    // The real imagery inside EXT stays visible; the rest of the paper area (REG) is filled with an edge-colour fade that settles on the average ocean colour. Not interactive.
    const EXT_SW = SM.project(L.latLng(-44.2, 142.8)), EXT_NE = SM.project(L.latLng(-39.2, 149.6));
    const paneFade = map.createPane('sceggFade'); paneFade.style.zIndex = 250; paneFade.style.pointerEvents = 'none'; paneFade.classList.add('scegg-pane');
    const fadeLayers = L.layerGroup();
    let fadeTok = 0, fadeKey = '', FADE_INFO = '';
    const sstep = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
    const blur = (a, w) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(a.length - 1, i + w); j++) { s += a[j]; n++; } o[i] = s / n; } return o; };
    const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const baseKey = () => { try { const b = AEH.getBaseTiles && AEH.getBaseTiles(); return b ? b.key + '|' + b.url : 'none'; } catch (e) { return 'none'; } };
    async function sampleExtent(tp, Wi, Hi, s, sw, ne) {                                      // the current basemap's z7 tiles over EXT, painted into one canvas
        if (!tp || !tp.url || tp.headers) return null;                                         // tiles that need request headers can't be read as images
        const c = document.createElement('canvas'); c.width = Wi; c.height = Hi;
        const g = c.getContext('2d'), z = 7, ws = 2 * Math.PI * R / 2 ** z, o = Math.PI * R, jobs = [], sub = (tp.subdomains && tp.subdomains[0]) || 'a', n2 = 2 ** z;
        for (let ty = Math.floor((o - ne.y) / ws); ty <= Math.floor((o - sw.y) / ws); ty++)
            for (let tx = Math.floor((sw.x + o) / ws); tx <= Math.floor((ne.x + o) / ws); tx++)
                jobs.push(new Promise(res => {
                    const im = new Image(); im.crossOrigin = 'anonymous';
                    im.onload = () => { g.drawImage(im, (tx * ws - o - sw.x) * s, (ne.y - o + ty * ws) * s, ws * s + 1, ws * s + 1); res(1); };
                    im.onerror = () => res(0);
                    im.src = tp.url.replace('{s}', sub).replace('{z}', z).replace('{x}', tx).replace('{y}', ty).replace('{-y}', n2 - 1 - ty);
                }));
        const got = (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
        if (!got) return null;
        try { return g.getImageData(0, 0, Wi, Hi); } catch (e) { return null; }              // tainted canvas: the tiles don't allow reading
    }
    async function buildFade() { fadePend++; try { await buildFade0(); } finally { fadePend--; holdCheck(); } }
    async function buildFade0() {
        const my = ++fadeTok; fadeKey = baseKey();
        const sw = EXT_SW, ne = EXT_NE, Wi = 480, s = Wi / (ne.x - sw.x), Hi = Math.round((ne.y - sw.y) * s), strength = +S.str || 1;
        let tp = null; try { tp = AEH.getBaseTiles ? AEH.getBaseTiles() : null; } catch (e) {}
        const img = await sampleExtent(tp, Wi, Hi, s, sw, ne);
        if (my !== fadeTok) return;
        const sides = { top: Wi, bottom: Wi, left: Hi, right: Hi }, Sd = {};                  // edge colour strips; each sample = mean of an 8px-deep box
        const px = (x, y) => { const i = (clamp(y, 0, Hi - 1) * Wi + clamp(x, 0, Wi - 1)) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
        for (const [n, len] of Object.entries(sides)) {
            Sd[n] = { c: [] };
            for (let i = 0; i < len; i++) {
                let r = 0, gg = 0, b = 0, k = 0;
                for (let d = 0; d < 8; d += 2) for (let w = -3; w <= 3; w += 2) { const [x, y] = n === 'top' ? [i + w, d] : n === 'bottom' ? [i + w, Hi - 1 - d] : n === 'left' ? [d, i + w] : [Wi - 1 - d, i + w]; const q = img ? px(x, y) : [31, 95, 120]; r += q[0]; gg += q[1]; b += q[2]; k++; }
                Sd[n].c.push([r / k, gg / k, b / k]);
            }
        }
        let rm = 0; const os = +S.out || 0;                                                   // outlier removal: an island touching the edge must not tint the fill
        if (os > 0) {
            const ref = [], tag = [];
            for (const n of ['top', 'right', 'bottom', 'left']) Sd[n].c.forEach((q, i) => { ref.push(q); tag.push([n, i]); });
            const N2 = ref.length, med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], m = [0, 1, 2].map(c => med(ref.map(q => q[c])));
            const dd = ref.map(q => Math.hypot(q[0] - m[0], q[1] - m[1], q[2] - m[2])), md = med(dd), mad = med(dd.map(v => Math.abs(v - md))) * 1.4826 + 1e-6;
            const z = 4 - 3.2 * os, bad = dd.map(v => v > md + z * mad), bad2 = bad.map((_, i) => { for (let j = -3; j <= 3; j++) if (bad[(i + j + N2) % N2]) return true; return false; });
            for (let i = 0; i < N2; i++) if (bad2[i]) {
                let a = 1, b = 1; while (bad2[(i - a + N2) % N2] && a < N2) a++; while (bad2[(i + b) % N2] && b < N2) b++;
                if (a >= N2) break;
                const p = ref[(i - a + N2) % N2], q = ref[(i + b) % N2], t = a / (a + b);
                Sd[tag[i][0]].c[tag[i][1]] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; rm++;
            }
        }
        let Ac = [0, 0, 0], N = 0; for (const n in Sd) for (const q of Sd[n].c) { Ac[0] += q[0]; Ac[1] += q[1]; Ac[2] += q[2]; N++; }
        const avg = Ac.map(v => v / N);
        OCEAN_RGB = avg; refreshFit();                                                         // the ocean colour for the "Fit to ocean colour" palette
        const Lmin = 110, Lmax = 330 * strength, rep = [];                                      // fade length per sample: longer where the edge colour differs from the average or varies
        for (const n in Sd) {
            const c = Sd[n].c, lum = c.map(q => .3 * q[0] + .59 * q[1] + .11 * q[2]), sd = new Float32Array(c.length);
            for (let i = 0; i < c.length; i++) { let m = 0, v = 0, k = 0; for (let j = Math.max(0, i - 12); j <= Math.min(c.length - 1, i + 12); j++) { m += lum[j]; k++; } m /= k;
                for (let j = Math.max(0, i - 12); j <= Math.min(c.length - 1, i + 12); j++) v += (lum[j] - m) ** 2; sd[i] = Math.sqrt(v / k); }
            const Ln = new Float32Array(c.length);
            for (let i = 0; i < c.length; i++) { const dE = Math.hypot(c[i][0] - avg[0], c[i][1] - avg[1], c[i][2] - avg[2]); Ln[i] = Lmin + (Lmax - Lmin) * clamp(.6 * dE / 80 + .4 * sd[i] / 25, 0, 1); }
            Sd[n].L = blur(Ln, 20);
            rep.push(n + ' ' + Math.round(Sd[n].L.reduce((a, b) => a + b, 0) / Ln.length / s / 1000 * Math.cos(42 * Math.PI / 180)) + ' km');
        }
        FADE_INFO = 'Fade distance: ' + rep.join(' \u00b7 ') + (rm ? ' \u00b7 ' + rm + ' edge samples replaced' : '') + (img ? '' : ' (edge colours unreadable, using default blue)');
        const PER = [...Sd.top.c, ...Sd.right.c, ...Sd.bottom.c.slice().reverse(), ...Sd.left.c.slice().reverse()], PN = PER.length;   // perimeter loop of the border colours, blurred at growing radii
        const PB = [0, 10, 30, 70].map(r => !r ? PER : PER.map((_, i) => { let sm = [0, 0, 0]; for (let j = -r; j <= r; j++) { const q = PER[(i + j + PN) % PN]; sm[0] += q[0]; sm[1] += q[1]; sm[2] += q[2]; } const k = 2 * r + 1; return [sm[0] / k, sm[1] / k, sm[2] / k]; }));
        const pidx = (n, i) => n === 'top' ? i : n === 'right' ? Wi + i : n === 'bottom' ? Wi + Hi + (Wi - 1 - i) : 2 * Wi + Hi + (Hi - 1 - i);
        const G = Math.ceil(Lmax) + 2, W = Wi + 2 * G, H = Hi + 2 * G, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const cx = cv.getContext('2d'), out = cx.createImageData(W, H), d = out.data;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const dx = Math.max(G - x, 0, x - (G + Wi - 1)), dy = Math.max(G - y, 0, y - (G + Hi - 1));
            if (!dx && !dy) continue;
            const ix = clamp(x - G, 0, Wi - 1), iy = clamp(y - G, 0, Hi - 1); let n, i;
            if (dy >= dx) { n = y < G ? 'top' : 'bottom'; i = ix; } else { n = x < G ? 'left' : 'right'; i = iy; }
            const dist = Math.hypot(dx, dy), q = clamp(dist / Sd[n].L[i], 0, 1), t = sstep(q), o = (y * W + x) * 4, pi = pidx(n, i), f = q * 3, lv = Math.min(2, f | 0), e = mixc(PB[lv][pi], PB[lv + 1][pi], f - lv);
            d[o] = e[0] + (avg[0] - e[0]) * t; d[o + 1] = e[1] + (avg[1] - e[1]) * t; d[o + 2] = e[2] + (avg[2] - e[2]) * t; d[o + 3] = 255;
        }
        cx.putImageData(out, 0, 0);
        const rsw = SM.project(L.latLng(REG.lat0, REG.lon0)), rne = SM.project(L.latLng(REG.lat1, REG.lon1)), cs = 1024 / (rne.x - rsw.x);   // the solid sheet covers the whole paper area EXCEPT the imagery extent, which stays clear so the basemap shows
        const sc = document.createElement('canvas'); sc.width = 1024; sc.height = Math.max(2, Math.round((rne.y - rsw.y) * cs)); const sg = sc.getContext('2d'); sg.fillStyle = 'rgb(' + avg.map(Math.round) + ')'; sg.fillRect(0, 0, sc.width, sc.height);
        const hx0 = (sw.x - rsw.x) * cs - 6, hx1 = (ne.x - rsw.x) * cs + 6, hy0 = (rne.y - ne.y) * cs - 6, hy1 = (rne.y - sw.y) * cs + 6;   // a little larger than the imagery: the opaque ring above covers the margin
        sg.clearRect(hx0, hy0, hx1 - hx0, hy1 - hy0);
        fadeLayers.clearLayers();                                                               // a solid ocean-colour sheet over the paper area, with the edge-colour ring over it; the real imagery shows through the middle
        fadeLayers.addLayer(L.imageOverlay(sc.toDataURL(), L.latLngBounds([REG.lat0, REG.lon0], [REG.lat1, REG.lon1]), { pane: 'sceggFade', interactive: false, zIndex: 1, className: 'scegg-fade' }));
        // the edge-colour ring reaches far past the paper area: crop it to the paper area so the fill stops exactly at the frame, whether or not the paper and surface (assets file) are there to cover it
        const gx0 = sw.x - G / s, gx1 = ne.x + G / s, gy0 = sw.y - G / s, gy1 = ne.y + G / s;
        const ix0 = Math.max(0, Math.ceil((Math.max(gx0, rsw.x) - gx0) * s)), ix1 = Math.min(W, Math.floor((Math.min(gx1, rne.x) - gx0) * s));
        const iy0 = Math.max(0, Math.ceil((gy1 - Math.min(gy1, rne.y)) * s)), iy1 = Math.min(H, Math.floor((gy1 - Math.max(gy0, rsw.y)) * s));
        if (ix1 > ix0 && iy1 > iy0) {
            const rc = document.createElement('canvas'); rc.width = ix1 - ix0; rc.height = iy1 - iy0; rc.getContext('2d').drawImage(cv, ix0, iy0, rc.width, rc.height, 0, 0, rc.width, rc.height);
            fadeLayers.addLayer(L.imageOverlay(rc.toDataURL(), L.latLngBounds(SM.unproject(L.point(gx0 + ix0 / s, gy1 - iy1 / s)), SM.unproject(L.point(gx0 + ix1 / s, gy1 - iy0 / s))), { pane: 'sceggFade', interactive: false, zIndex: 2, className: 'scegg-fade' }));
        }
        syncLayers(); syncUI();
    }

    /* ------------------------------------------------------------------ images in the ocean (not interactive) ------------------------------------------------------------------ */
    let ITEMS = [], LAY = new Map(), nid = 1;
    const itemB = it => bnds({ u: it.u, v: it.v, w: it.w, h: it.w * arOf(it.n) }), sUrl = it => urlOf(variant(it.n, S.pal, it.flip));
    const mkItem = (n, u, v, w, flip, z) => ({ id: nid++, n, u, v, w, flip: !!flip, z: z == null ? 1 : z });
    function layerOf(it) { let l = LAY.get(it.id); if (!l) { l = L.imageOverlay(sUrl(it), itemB(it), { pane: 'sceggMon', interactive: false, className: 'scegg-monster', zIndex: it.z }); LAY.set(it.id, l); monsters.addLayer(l); } return l; }
    function setItems(a) { monsters.clearLayers(); LAY.clear(); ITEMS = a; a.forEach(it => { it.id = nid++; layerOf(it); }); }
    function restyleItems() { for (const it of ITEMS) layerOf(it).setUrl(sUrl(it)); }
    const CAT = n => META[n][1];
    const isCorner = n => /^c_set[A-G]_(tl|tr|bl|br)$/.test(n);
    const AUTO_DEF = n => CAT(n) === 'm' || CAT(n) === 's' || n === 't_king';
    const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const MK = {};
function spMask(n){ if(MK[n])return MK[n]; const K=24, kh=Math.max(1,Math.round(K*arOf(n))), c=document.createElement('canvas'); c.width=K; c.height=kh;
  const g=c.getContext('2d'); g.drawImage(IM[n],0,0,K,kh); const d=g.getImageData(0,0,K,kh).data, m=[];
  for(let y=0;y<kh;y++)for(let x=0;x<K;x++) if(d[(y*K+x)*4+3]>40) m.push([x,y]); return MK[n]={K,kh,m}; }
function onLand(n,u,v,w,flip){            // true if any visible part of the image (not just its box) touches non-ocean pixels
  const {K,kh,m}=spMask(n), h=w*arOf(n), S=OC.S, W1=MW+1, M=Math.max(0,(+S.gap)||0)+6;   // clear space = the 6px border band plus the gap
  for(const [cx,cy] of m){ const x=flip?K-1-cx:cx;
    const X0=clamp(Math.floor((u-w/2+x/K*w)*MW)-M,0,MW), X1=clamp(Math.ceil((u-w/2+(x+1)/K*w)*MW)+M,0,MW), Y0=clamp(Math.floor((v-h/2+cy/kh*h)*MW)-M,0,MH), Y1=clamp(Math.ceil((v-h/2+(cy+1)/kh*h)*MW)+M,0,MH);
    if(S[Y1*W1+X1]-S[Y0*W1+X1]-S[Y1*W1+X0]+S[Y0*W1+X0]>0) return true; }
  return false; }
    async function autofill() {
        if (!OC || !ASSETS_OK) return 0;
        const r = rng((Math.random() * 1e9) | 0), sh = a => a.map(x => [r(), x]).sort((p, q) => p[0] - q[0]).map(p => p[1]), ids = Object.keys(SP);
        const okA = n => !isCorner(n) && AUTO_DEF(n), mons = ids.filter(n => CAT(n) === 'm' && okA(n)), small = ids.filter(n => CAT(n) !== 'm' && !/^(wave|b_compass)/.test(n) && okA(n));
        const N = clamp(+S.nimg || 7, 1, 80), mult = +S.isz || 1, take = (a, k) => { let o = []; while (a.length && o.length < k) o = o.concat(sh(a)); return o.slice(0, k); };
        const nm = Math.max(1, Math.round(N * .65)), ns = Math.round(N * .25), nd = Math.max(0, N - nm - ns), decor = take(['b_compass', 'waveA', 'waveB', 'waveC'].filter(n => SP[n] && okA(n)), nd);
        const list = take(mons, nm).map(n => [n, (.8 + r() * .5) * mult]).concat(take(small, ns).map(n => [n, (.9 + r() * .3) * mult]), decor.map(n => [n, mult]));
        await Promise.all(list.map(([n]) => loadSp(n)));
        const items = chRects().map(o => ({ ...o })), out = [];
        for (const [n, s0] of list) { let s = s0, got = null;
            for (let t = 0; t < 6 && !got; t++, s *= .87) { const w = baseW(n) * s, h = w * arOf(n); let best = -9;
                for (let k = 0; k < 220; k++) { const u = r(), v = r() * HN, fl = !/^(wave|b_compass)/.test(n) && r() < .5;
                    if (u - w / 2 < 0 || u + w / 2 > 1 || v - h / 2 < 0 || v + h / 2 > HN || onLand(n, u, v, w, fl)) continue;
                    let md = 9, bad = false; for (const p of items) { if ((w + p.w) / 2 + .012 > Math.abs(u - p.u) && (h + p.h) / 2 + .012 > Math.abs(v - p.v)) { bad = true; break; } md = Math.min(md, Math.hypot(u - p.u, v - p.v)); }
                    if (bad) continue; const de = Math.min(u, 1 - u, v / HN, 1 - v / HN), sc = Math.min(md, .6) * .55 + (+S.epull || 0) * (.5 - de) * 1.4 + r() * .12; if (sc > best) { best = sc; got = { u, v, w, h, fl }; } } }
            if (got) { items.push(got); out.push(mkItem(n, got.u, got.v, got.w, got.fl, Math.round(got.v * 1000))); } }
        setItems(out); syncLayers(); return out.length;
    }
    function avoidCherubs() {                                                                 // after a cherub change: move any image that now overlaps a corner cherub to the nearest free spot
        const ch = chRects(); if (!ch.length || !ITEMS.length) return;
        const bad = ITEMS.filter(clashCh); if (!bad.length) return;
        const settled = ITEMS.filter(i => !bad.includes(i));
        const free = (it, u, v, w) => { const h = w * arOf(it.n); if (u - w / 2 < 0 || u + w / 2 > 1 || v - h / 2 < 0 || v + h / 2 > HN) return false;
            const b = { u, v, w, h }; if (ch.some(c => boxHit(b, c, .006))) return false;
            if (settled.some(o => boxHit(b, { u: o.u, v: o.v, w: o.w, h: o.w * arOf(o.n) }, .004))) return false;
            if (OC && onLand(it.n, u, v, w, it.flip)) return false; return true; };
        for (const it of bad) { let done = false, w = it.w;
            for (let t = 0; t < 4 && !done; t++, w *= .87) for (let rad = 0; rad <= 1.1 && !done; rad += .012) for (let k = 0; k < (rad ? 28 : 1) && !done; k++) {
                const a = k / 28 * 6.2832 + rad * 7, u = it.u + Math.cos(a) * rad, v = it.v + Math.sin(a) * rad * HN;
                if (free(it, u, v, w)) { it.u = u; it.v = v; it.w = w; done = true; } }
            if (done) { settled.push(it); layerOf(it).setBounds(itemB(it)); } else { monsters.removeLayer(layerOf(it)); LAY.delete(it.id); ITEMS = ITEMS.filter(i => i !== it); } }
    }

    /* ------------------------------------------------------------------ keeping it all in step with the map ------------------------------------------------------------------ */
    function syncLayers() {
        const on = wantOn();
        if (on && S.bg && fadeLayers.getLayers().length) fadeLayers.addTo(map); else map.removeLayer(fadeLayers);
        if (on && S.mon && ASSETS_OK) monsters.addTo(map); else map.removeLayer(monsters);
        if (on && S.chr && ASSETS_OK && cherubs.getLayers().length) cherubs.addTo(map); else map.removeLayer(cherubs);
    }
    let wasOn = null;
    function sync() {
        const on = wantOn();
        if (on && !ocStarted) startOcean();
        if (on && baseKey() !== fadeKey) buildFade();                                          // first time, or the basemap has changed
        if (on && wasOn === false) placeCherubs();                                            // coming back from "zoomed in"
        wasOn = on; syncLayers(); updZA(); drawFrame(); holdCheck();
    }
    async function startOcean() { if (ocStarted || !ASSETS_OK) return; try { await startOcean0(); } finally { ocDone = true; holdCheck(); } }
    async function startOcean0() {
        if (ocStarted || !ASSETS_OK) return; ocStarted = true;
        try { await buildOcean(); } catch (e) { ocStarted = false; return; }
        if (!OC.tiles && !OC.cached) showToast('Mythical sea creatures map: could not load the OpenFreeMap tiles, using an approximate ocean', 'fa-map');
        await autofill(); avoidCherubs();
    }
    map.on('move zoom moveend zoomend resize viewreset', qFrame);
    map.on('zoomend', sync);
    try { new ResizeObserver(qFrame).observe(mapEl); } catch (e) {}
    setInterval(() => { const on = wantOn(); if (on !== wasOn || (on && baseKey() !== fadeKey)) sync(); }, 700);   // catches 3D free mode switching on / off and a change of basemap

    /* ------------------------------------------------------------------ settings panel (Properties slot) ------------------------------------------------------------------ */
    const opt = (v, t) => '<option value="' + v + '">' + t + '</option>';
    const sel = (id, label, opts, extra) => '<label class="sc-f"' + (extra || '') + '><span>' + label + '</span><select id="sc-' + id + '">' + opts + '</select></label>';
    const chk = (id, label, title) => '<label class="sc-chk"' + (title ? ' title="' + title + '"' : '') + '><input type="checkbox" id="sc-' + id + '"> ' + label + '</label>';
    const num = (id, label, min, max, step, title) => '<label class="sc-f"' + (title ? ' title="' + title + '"' : '') + '><span>' + label + '</span><input id="sc-' + id + '" type="number" min="' + min + '" max="' + max + '" step="' + step + '"></label>';
    const brdOpts = opt('random', 'Random (default)') + ['double', 'chequer', 'graduated', 'rope', 'ornate', 'eng', 'none'].map(k => opt(k, BRD_NAMES[k])).join('');
    const peOpts = opt('random', 'Random (default)') + ['none', 'straight', 'deckled', 'frayed', 'ripped', 'burnt', 'tornA', 'tornB', 'frayedP', 'deckledP', 'burn1', 'burn2', 'burn3'].map(k => opt(k, PE_NAMES[k])).join('');
    const sideOpts = Object.keys(SIDE_NAMES).map(k => opt(k, SIDE_NAMES[k])).join('');
    const sfOpts = [['none', 'None (map shows through)'], ['colour', 'Colour'], ['leather', 'Leather'], ['baize', 'Green baize'], ['slate', 'Slate'], ['cherry', 'Cherry wood'], ['parquet', 'Parquet'], ['darkwood', 'Dark wood'], ['linen', 'Linen'], ['burlap', 'Burlap'], ['abyss', 'Edge of the world (waterfall)']].map(a => opt(a[0], a[1])).join('');
    const palOpts = Object.keys(PALS).map(k => opt(k, PALS[k].name)).join('');
    const tpl = document.createElement('template');
    tpl.innerHTML = '<div class="editor-panel egg-slot sc-panel" id="sc-panel" role="dialog" aria-label="Mythical Sea Creatures Map">'
        + '<div class="editor-panel-header"><div class="editor-panel-title">Mythical Sea Creatures Map<small id="sc-sub">Easter egg · always on</small></div><button class="editor-panel-close" id="sc-close" title="Close" aria-label="Close Mythical Sea Creatures Map"><i class="fas fa-times"></i></button></div>'
        + '<div class="editor-panel-body" id="sc-body">'
        + chk('on', 'Show the old-map frame, paper and images', 'On when the app loads and while the map is zoomed out')
        + num('maxz', 'Hide when zoomed in beyond zoom', 3, 19, 0.5, 'Past this zoom nothing is drawn (saves resources); the app starts at zoom 6')
        + '<div class="editor-section-label">Border</div>'
        + sel('brd', 'Style', brdOpts) + '<div class="sc-hint" id="sc-brd-now"></div>'
        + '<div class="sc-row" id="sc-engo" style="display:none">' + sel('eg_e', 'Edge', '') + sel('eg_c', 'Corner', '') + sel('eg_m', 'Centre', '') + '</div>'
        + chk('chr', 'Cherubs in corners') + sel('chs', 'Cherub set', opt('rand', 'Random mix (all sets)'))
        + '<button class="btn btn-secondary" id="sc-chsh" type="button" style="width:100%;margin-bottom:12px"><i class="fas fa-shuffle"></i> Shuffle cherubs</button>'
        + '<div class="editor-section-label">Paper</div>'
        + sel('pe', 'Edge', peOpts) + '<div class="sc-hint" id="sc-pe-now"></div>'
        + '<details><summary>Different edge on each side</summary><div class="sc-row">' + sel('pe_s0', 'Top', sideOpts) + sel('pe_s1', 'Right', sideOpts) + '</div><div class="sc-row">' + sel('pe_s2', 'Bottom', sideOpts) + sel('pe_s3', 'Left', sideOpts) + '</div></details>'
        + '<div class="sc-row">' + sel('pe_sf', 'Surface', sfOpts) + '<label class="sc-f"><span>Colour</span><input id="sc-pe_col" type="color"></label></div>'
        + '<div id="sc-wfrow" style="display:none">' + sel('pe_wf', 'Waterfall style', Object.entries(WFS).map(a => opt(a[0], a[1].n)).join('')) + '<div class="sc-hint">The sea pours off the edge of the paper into the abyss. The colours come from the ocean colour of the map.</div></div>'
        + '<label class="sc-f"><span>Roughness</span><input id="sc-pe_r" type="range" min=".3" max="2" step=".1"></label>'
        + '<div class="sc-row"><div>' + chk('pe_sh', 'Shadow') + chk('pe_cr', 'Creases') + '</div><div>' + chk('pe_st', 'Stains') + chk('pe_cu', 'Curl') + '</div></div>'
        + '<div class="sc-row">' + num('pe_z0', 'Effects from zoom', 0, 18, 0.5, 'Shadow, creases and stains are only drawn between these zoom levels') + num('pe_z1', 'to zoom', 0, 18, 0.5) + '</div>'
        + chk('pe_za', 'No zoom animation while the frame shows', 'While the zoom is between the two values above, zoom instantly instead of animating (the border redraws cleanly)')
        + '<button class="btn btn-secondary" id="sc-pre" type="button" style="width:100%;margin-bottom:12px" title="Torn right, burnt left, creases, stains and leather"><i class="fas fa-fire"></i> Weathered map</button>'
        + '<div class="editor-section-label">Background fill</div>'
        + chk('bg', 'Fill the paper beyond the imagery', 'Fades the basemap\'s edge colours outwards over the rest of the paper area, and measures the ocean colour used by Fit to ocean colour')
        + '<label class="sc-f" title="How far the edge colours fade out before settling on the average ocean colour"><span>Fade strength</span><input id="sc-str" type="range" min="0.3" max="1.8" step="0.1"></label>'
        + '<label class="sc-f" title="Ignores odd edge pixels (for example an island touching the edge) when picking the fill colour"><span>Outlier removal</span><input id="sc-out" type="range" min="0" max="1" step="0.05"></label>'
        + '<div class="sc-hint" id="sc-fadeinfo"></div>'
        + '<div class="editor-section-label">Images (not interactive)</div>'
        + chk('mon', 'Show sea monsters and ships') + sel('pal', 'Colour', palOpts)
        + '<div class="sc-row">' + num('nimg', 'Images', 1, 80, 1) + num('isz', 'Size ×', 0.1, 5, 0.05) + '</div>'
        + '<div class="sc-row">' + num('gap', 'Coast gap', 0, 120, 2, 'Clear space kept between an image and the coast, in map pixels') + num('epull', 'Edge pull', 0, 3, 0.1, '0 = anywhere in the ocean, higher = nearer the map edge') + '</div>'
        + '<div class="sc-hint" id="sc-assets"></div>'
        + '</div>'
        + '<div class="editor-panel-footer"><button class="btn btn-primary" id="sc-roll" type="button"><i class="fas fa-dice"></i> Re-roll look</button><button class="btn btn-secondary" id="sc-fill" type="button"><i class="fas fa-water"></i> Re-fill ocean</button></div></div>';
    const panel = tpl.content.firstElementChild, mapAreaEl = document.querySelector('.map-area') || document.body;
    mapAreaEl.appendChild(panel);
    const $p = id => panel.querySelector('#sc-' + id);
    const CTL = [['on', 'on'], ['maxz', 'maxZ'], ['brd', 'brd'], ['eg_e', 'eg', 0], ['eg_c', 'eg', 1], ['eg_m', 'eg', 2], ['chr', 'chr'], ['chs', 'chs'], ['pe', 'pe'], ['pe_s0', 'ps', 0], ['pe_s1', 'ps', 1], ['pe_s2', 'ps', 2], ['pe_s3', 'ps', 3],
        ['pe_sf', 'sf'], ['pe_wf', 'wf'], ['pe_col', 'col'], ['pe_r', 'rough'], ['pe_sh', 'sh'], ['pe_cr', 'cr'], ['pe_st', 'stn'], ['pe_cu', 'cu'], ['pe_z0', 'z0'], ['pe_z1', 'z1'], ['pe_za', 'za'], ['bg', 'bg'], ['str', 'str'], ['out', 'out'], ['mon', 'mon'], ['pal', 'pal'], ['nimg', 'nimg'], ['isz', 'isz'], ['gap', 'gap'], ['epull', 'epull']];
    const getV = (e, k) => e.type === 'checkbox' ? e.checked : (typeof DEF[k] === 'number' ? (e.value === '' ? DEF[k] : +e.value) : e.value);
    function syncUI() {
        for (const [id, k, i] of CTL) { const e = $p(id), v = i === undefined ? S[k] : S[k][i]; if (!e || document.activeElement === e) continue; if (e.type === 'checkbox') e.checked = !!v; else if (e.tagName === 'SELECT') { if ([...e.options].some(o => o.value === String(v))) e.value = v; } else e.value = v; }
        $p('engo').style.display = (S.brd === 'eng') ? '' : 'none'; $p('wfrow').style.display = (S.sf === 'abyss') ? '' : 'none';
        $p('brd-now').textContent = S.brd === 'random' ? 'This time: ' + (BRD_NAMES[RES.brd] || RES.brd) : '';
        $p('pe-now').textContent = S.pe === 'random' ? 'This time: ' + (PE_NAMES[RES.pe] || RES.pe) : '';
        $p('fadeinfo').textContent = FADE_INFO;
        $p('assets').textContent = ASSETS_OK ? '' : 'sea-creatures-assets.js was not found next to the page, so only the drawn borders are available (no images, cherubs or paper).';
        panel.querySelector('#sc-sub').textContent = S.on ? (wantOn() ? 'Easter egg · showing' : 'Easter egg · hidden at this zoom') : 'Easter egg · switched off';
    }
    const REACT = { brd: 'frame', eg: 'frame', pe: 'frame', ps: 'frame', sf: 'frame', wf: 'frame', col: 'frame', rough: 'frame', sh: 'frame', cr: 'frame', stn: 'frame', cu: 'frame', z0: 'frame', z1: 'frame', za: 'frame', on: 'sync', maxZ: 'sync', bg: 'sync', str: 'fade', out: 'fade', chr: 'cherubs', chs: 'cherubs', mon: 'sync', pal: 'pal' };
    function react(k) {
        const w = REACT[k];
        if (w === 'frame') { if (k === 'pe') S.ps = ['same', 'same', 'same', 'same']; saveS(); updZA(); drawFrame(); }
        else if (w === 'sync') sync();
        else if (w === 'fade') buildFade();
        else if (w === 'cherubs') { if (k === 'chs' && S.chs === 'rand') chShuffle(); placeCherubs().then(() => { avoidCherubs(); }); }
        else if (w === 'pal') applyPal();
        syncUI();
    }
    for (const [id, k, i] of CTL) {
        const e = $p(id); if (!e) continue;
        const h = () => { const v = getV(e, k); if (i === undefined) S[k] = v; else S[k][i] = v; saveS(); react(k); };
        e.addEventListener(e.type === 'checkbox' || e.tagName === 'SELECT' || id === 'str' || id === 'out' ? 'change' : 'input', h);   // the two fade sliders rebuild the fill, so only when released
    }
    function fillEngSelects() {
        for (const [id, g, none] of [['eg_e', 'strips', 0], ['eg_c', 'corners', 1], ['eg_m', 'centres', 1]]) { const sl = $p(id); sl.innerHTML = ''; if (none) sl.add(new Option('None', '')); for (const k in BDA[g]) sl.add(new Option(BDA[g][k].label, k)); }
        const sl = $p('chs'); sl.length = 1; for (const k in CSETS) sl.add(new Option('Set ' + k + ': ' + CSETS[k], k));
    }
    $p('chsh').onclick = () => { S.chs = 'rand'; saveS(); chShuffle(); placeCherubs().then(() => { avoidCherubs(); }); syncUI(); };
    $p('pre').onclick = () => { Object.assign(S, { pe: 'straight', col: '#1b140d', rough: 1, sh: true, cr: true, stn: true, cu: false, ps: ['tornA', 'tornB', 'deckledP', 'burn1'], sf: 'leather' }); if (S.brd === 'none') S.brd = 'eng'; saveS(); updZA(); drawFrame(); syncUI(); };
    function reroll() { roll(); if (S.chr) { chShuffle(); placeCherubs().then(() => { avoidCherubs(); }); } updZA(); drawFrame(); syncUI(); }
    $p('roll').onclick = () => { S.brd = 'random'; S.pe = 'random'; S.chs = 'rand'; saveS(); reroll(); if (OC) autofill().then(avoidCherubs); };
    $p('fill').onclick = async () => { if (!OC) { showToast(ocStarted ? 'The ocean area is still loading…' : 'Mythical sea creatures map: nothing to fill (assets missing or hidden at this zoom)', 'fa-map'); return; } const n = await autofill(); avoidCherubs(); showToast('Placed ' + n + ' images in the ocean', 'fa-water'); };
    const isOpen = () => panel.classList.contains('open');
    function open() { if (typeof AEH.closeEditorPanel === 'function') { try { AEH.closeEditorPanel(); } catch (e) {} } syncUI(); panel.classList.add('open'); mapAreaEl.scrollLeft = 0; if (AEH.syncDock) AEH.syncDock(); }
    function close() { panel.classList.remove('open'); if (AEH.syncDock) AEH.syncDock(); }
    $p('close').addEventListener('click', close);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen() && !(e.target.closest && e.target.closest('input,textarea,select'))) close(); });
    window.SeaCreaturesMap = { version: 1, toggle: () => (isOpen() ? close() : open()), open, close, isOpen, reroll, refill: async () => { const n = await autofill(); avoidCherubs(); return n; },
        debug: { S, RES, cfg, oceanRGB: () => OCEAN_RGB, fadeCount: () => fadeLayers.getLayers().length, fadeInfo: () => FADE_INFO, ocean: () => OC, items: () => ITEMS, cherubs: () => chsPos(), active: wantOn, assets: () => ASSETS_OK, draw: drawFrame, sync, frame: fr } };

    /* ------------------------------------------------------------------ start ------------------------------------------------------------------ */
    // 1.26.1: loaded at start-up behind the splash screen; the splash waits for holdRelease() (via __bootFrameDone), and the tiles stay hidden until the frame is complete, so the map opens already dressed
    holdStart();
    loadAssets().then(async () => {
        prepAssets(); fillEngSelects(); roll(); if (ASSETS_OK) chShuffle(); READY = true;
        if (S.brd === 'eng' && !BDA.strips[S.eg[0]]) S.eg = [Object.keys(BDA.strips)[0] || '', '', ''];
        if (!ASSETS_OK) showToast('Mythical sea creatures map: sea-creatures-assets.js was not found next to the page, so the paper edge, leather and cherubs are drawn plainly and there are no sea monsters', 'fa-map', { duration: 7000 });
        setPal(); syncUI(); sync(); await placeCherubs(); chDone = true; sync(); holdCheck();
    });
})();
