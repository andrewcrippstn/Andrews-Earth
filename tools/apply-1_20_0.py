#!/usr/bin/env python3
"""1.20.0 (history script, run only on a clean 1.19.0 copy; every anchor must match exactly once):
 tiles held back until the old-map look is ready; Settings > Imported data; 3D view page tidy-up; first-load map prompt (replaces the Get started panel);
 eight-section cube ring; Easter eggs info view."""
import sys, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def rd(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()
def wr(p, s): open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(s); print('patched', p)
def rep(s, label, old, new):
    n = s.count(old)
    if n != 1: sys.exit('ANCHOR FAIL %s: found %d' % (label, n))
    return s.replace(old, new)
def rng(s, label, a, b, new):          # replace from the start of anchor a through the end of anchor b
    i = s.find(a)
    if i < 0 or s.count(a) != 1: sys.exit('RANGE START FAIL %s' % label)
    j = s.find(b, i)
    if j < 0: sys.exit('RANGE END FAIL %s' % label)
    return s[:i] + new + s[j + len(b):]
def rx(s, label, pat, new):
    s2, n = re.subn(pat, new, s, count=1, flags=re.S)
    if n != 1: sys.exit('REGEX FAIL %s' % label)
    return s2

# =====================================================================  sea-creatures-egg.js : hold the tiles back
def part_sea_car():
    p = 'sea-creatures-egg/sea-creatures-egg.js'; s = rd(p)
    if 'holdStart' in s: print('skip', p); return
    s = rep(s, 'sc css', "        + '.sc-panel .editor-panel-footer .btn{padding:8px 10px;font-size:.78rem}';",
            "        + '.sc-panel .editor-panel-footer .btn{padding:8px 10px;font-size:.78rem}'\n        + '.leaflet-container.sc-hold .leaflet-tile-pane{opacity:0}.leaflet-container.sc-hold-t .leaflet-tile-pane{transition:opacity .6s ease}';")
    s = rep(s, 'sc hold code', "    let READY = false; ", r"""    /* The map tiles stay invisible (they still load, the ocean colour is measured from them) until the old-map look is complete: the fill to the ocean colour, the border and the cherubs and
           sea monsters. Only at start-up, and only if the egg is going to draw at the start zoom. Safety: revealed after 12 s whatever happens (slow or blocked tile server, missing assets). */
        let holdOn = false, holdTimer = 0, ocDone = false, chDone = false, fadePend = 0;
        function holdStart() { if (!wantOn()) return; holdOn = true; mapEl.classList.add('sc-hold', 'sc-hold-t'); holdTimer = setTimeout(holdRelease, 12000); }
        function holdRelease() { if (!holdOn) return; holdOn = false; clearTimeout(holdTimer); mapEl.classList.remove('sc-hold'); setTimeout(() => mapEl.classList.remove('sc-hold-t'), 800); }
        function holdCheck() {
            if (!holdOn || !READY) return;
            if (!ASSETS_OK || !wantOn()) return holdRelease();                                       // nothing will be drawn: show the map now
            if (ocDone && chDone && fadePend === 0) holdRelease();
        }
        let READY = false; """)
    s = rep(s, 'sc buildFade', "    async function buildFade() {\n        const my = ++fadeTok;",
            "    async function buildFade() { fadePend++; try { await buildFade0(); } finally { fadePend--; holdCheck(); } }\n    async function buildFade0() {\n        const my = ++fadeTok;")
    s = rep(s, 'sc startOcean', "    async function startOcean() {\n        if (ocStarted || !ASSETS_OK) return; ocStarted = true;",
            "    async function startOcean() { if (ocStarted || !ASSETS_OK) return; try { await startOcean0(); } finally { ocDone = true; holdCheck(); } }\n    async function startOcean0() {\n        if (ocStarted || !ASSETS_OK) return; ocStarted = true;")
    s = rep(s, 'sc sync', "wasOn = on; syncLayers(); updZA(); drawFrame();\n    }", "wasOn = on; syncLayers(); updZA(); drawFrame(); holdCheck();\n    }")
    s = rep(s, 'sc start', "    loadAssets().then(async () => {", "    holdStart();\n    loadAssets().then(async () => {")
    s = rep(s, 'sc start2', "        setPal(); syncUI(); sync(); await placeCherubs(); sync();\n    });", "        setPal(); syncUI(); sync(); await placeCherubs(); chDone = true; sync(); holdCheck();\n    });")
    wr(p, s)

    # =====================================================================  car-egg.js : expose the delay (info view)
    p = 'car-egg/car-egg.js'; s = rd(p)
    if 'delay: () => DELAY_MS' in s: print('skip', p); return
    s = rep(s, 'car delay', "setDelay(ms) { DELAY_MS = +ms; },", "setDelay(ms) { DELAY_MS = +ms; }, delay: () => DELAY_MS,")
    wr(p, s)


part_sea_car()

# =====================================================================  earth3d.js
p = 'earth3d/earth3d.js'; s = rd(p)
# ---- cube ring: eight sections
s = rep(s, 'ring css1', ".oc-ring b:hover{color:#8ab8f2}\n.oc-ring b:nth-child(1){left:50%;top:-8px}.oc-ring b:nth-child(2){left:calc(100% + 8px);top:50%}\n.oc-ring b:nth-child(3){left:50%;top:calc(100% + 8px)}.oc-ring b:nth-child(4){left:-8px;top:50%}`;",
        ".oc-ring b:hover{color:#8ab8f2}\n.oc-ring b:nth-of-type(1){left:50%;top:-8px}.oc-ring b:nth-of-type(2){left:calc(100% + 8px);top:50%}\n.oc-ring b:nth-of-type(3){left:50%;top:calc(100% + 8px)}.oc-ring b:nth-of-type(4){left:-8px;top:50%}\n.oc-ring i.oc-sec{position:absolute;inset:-15px;background:rgba(255,255,255,.1);cursor:pointer}\n.oc-ring i.oc-sec:hover{background:rgba(138,184,242,.62)}`;")
s = rep(s, 'ring js', "  [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, b]) => { const l = document.createElement('b'); l.textContent = t; l.dataset.b = b; ring.appendChild(l); });",
        r"""  /* eight 45-degree sections on the ring (N, NE, E ...): a click on one eases the bearing to its centre. Each section is clipped to the band (clip-path), so only the band is clickable; the
     thin gaps between sections are the dividers. Skipped where clip-path: path() is not supported (the four letters still work). */
  if (window.CSS && CSS.supports && CSS.supports('clip-path', 'path("M0 0L1 1Z")')) {
    const R1 = 65, R0 = 50, CC = 65, pt = (r, a) => (CC + r * Math.sin(a * Math.PI / 180)).toFixed(1) + ' ' + (CC - r * Math.cos(a * Math.PI / 180)).toFixed(1);
    ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'].forEach((nm, k) => {
      const a0 = k * 45 - 22.5 + .9, a1 = k * 45 + 22.5 - .9, sec = document.createElement('i'); sec.className = 'oc-sec'; sec.dataset.b = k * 45; sec.title = nm;
      sec.style.clipPath = 'path("M' + pt(R1, a0) + 'A' + R1 + ' ' + R1 + ' 0 0 1 ' + pt(R1, a1) + 'L' + pt(R0, a1) + 'A' + R0 + ' ' + R0 + ' 0 0 0 ' + pt(R0, a0) + 'Z")'; ring.appendChild(sec);
    });
  }
  [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, b]) => { const l = document.createElement('b'); l.textContent = t; l.dataset.b = b; ring.appendChild(l); });""")
# ---- 3D settings page
s = rep(s, 'panelSoon', "panelHost.firstElementChild.id === 'e3d-p-toggle'", "panelHost.firstElementChild.id === 'e3d-p-load'")
s = rep(s, 'openImportPage', "function renderPanel(host) {",
        "/* \"Load .osm.pbf file\" on the 3D page opens Settings > Imported data (the host answers the event and sets detail.handled); without a host the file chooser opens as before. */\nfunction openImportPage() { const d = { group: 'imported', focus: 'osm', handled: false }; try { window.dispatchEvent(new CustomEvent('ae:open-settings', { detail: d })); } catch (e) {} if (!d.handled) osmInput.click(); }\nfunction renderPanel(host) {")
s = rep(s, 'rp head', "    const on = mode !== 'off', el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };\n    host.appendChild(el(`<button type=\"button\" class=\"e3d-big\" id=\"e3d-p-toggle\"><i class=\"fas fa-cube\"></i> ${on ? 'Back to 2D map' : 'Enter 3D view'}</button>`));\n",
        "    const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };\n    const load = el(`<button type=\"button\" class=\"e3d-sec\" id=\"e3d-p-load\"><i class=\"fas fa-file-import\"></i> Load .osm.pbf file…</button>`); load.addEventListener('click', openImportPage); host.appendChild(load);\n")
if s.count("Load HGT files in the Terrain tab.") != 2: sys.exit('ANCHOR FAIL hgt notes')
s = s.replace("Load HGT files in the Terrain tab.", "Import HGT files in Settings > Imported data.")
s = rng(s, 'rp haze', "    const haze = el(`<div class=\"toggle-row", "host.appendChild(haze);",
        "    toggle('Distance haze', 'Fade the far terrain into the sky', () => P.haze, v => { P.haze = v; savePrefs(); dirty = true; });")
s = rep(s, 'rp slider->toggle helper', "    slider('Exaggeration', 1, 5, 0.1,",
        "    const toggle = (label, sub, get, set) => {     // the app's own toggle row: switch, label, sub label\n        const r = el(`<div class=\"toggle-row${get() ? ' active' : ''}\" role=\"switch\" aria-checked=\"${!!get()}\" tabindex=\"0\"><div class=\"toggle-switch\"></div><div class=\"toggle-label\"><div class=\"toggle-label-main\">${label}</div><div class=\"toggle-label-sub\">${sub}</div></div></div>`);\n        const flip = () => { set(!get()); r.classList.toggle('active', !!get()); r.setAttribute('aria-checked', String(!!get())); };\n        r.addEventListener('click', flip); r.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } }); host.appendChild(r);\n    };\n    slider('Exaggeration', 1, 5, 0.1,")
s = rep(s, 'rp bnote', "'Load an OpenStreetMap extract (.osm.pbf, for example from Geofabrik or BBBike) to show 3D buildings. You can also drop the file on the map.'", "'Import an OpenStreetMap extract (.osm.pbf, for example from Geofabrik or BBBike) to show 3D buildings. You can also drop the file on the map.'")
s = rep(s, 'rp bnote2', "'</b> buildings from ' + (osm.name || 'a stored file') + '.'", "'</b> buildings from ' + (osm.name || 'a stored file') + '. Go to or remove them in Settings > Imported data.'")
s = rng(s, 'rp bt', "    const bt = el(`<div class=\"toggle-row", "host.appendChild(bt);",
        "    toggle('Show buildings', 'Extruded from the footprints and heights in the file', () => P.buildings, v => { P.buildings = v; savePrefs(); dirty = true; });")
s = rng(s, 'rp old load', "    const load = el(`<button type=\"button\" class=\"e3d-sec\"><i class=\"fas fa-file-import\"></i> Load .osm.pbf file…</button>`);", "    }\n    host.appendChild(el('<div class=\"static-heading\">Your places</div>'));",
        "    host.appendChild(el('<div class=\"static-heading\">Your places</div>'));")
s = rng(s, 'rp pl', "    const pl = el(`<div class=\"toggle-row", "host.appendChild(pl);",
        "    toggle('Show my places in 3D', 'Placemarks as pins, paths and polygon outlines draped on the ground (what is visible in the Places list)', () => P.places, v => { P.places = v; savePrefs(); if (placeGroup) placeGroup.visible = mode === 'free' && P.places; dirty = true; });")
s = rep(s, 'rp tail', "    host.querySelector('#e3d-p-toggle').addEventListener('click', () => { if (mode === 'off') enter(); else leave(); });\n}", "}")
s = rep(s, 'api', "renderPanel, loadOsmFiles, osmInfo: () => ({ count: osm.count, name: osm.name }), flyTo,",
        "renderPanel, loadOsmFiles, osmInfo: () => ({ count: osm.count, name: osm.name, bbox: osm.bbox ? Object.assign({}, osm.bbox) : null }), pickOsm: () => osmInput.click(),\n    flyToBuildings: async () => { if (!osm.bbox) return false; if (mode === 'off') await enter(); flyTo((osm.bbox.la0 + osm.bbox.la1) / 2, (osm.bbox.lo0 + osm.bbox.lo1) / 2, 2500); return true; }, removeOsm: () => clearOsm(), flyTo,")
wr(p, s)
