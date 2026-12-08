#!/usr/bin/env python3
"""1.19.0: first-load 'Get started' rail icon (top of the rail) listing the data to load: KML, HGT, .osm.pbf.
History script: run only on a clean 1.18.0 copy. Every anchor must match exactly once."""
import sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def edit(path, pairs):
    p = os.path.join(ROOT, path); s = open(p, encoding='utf-8').read()
    for label, old, new in pairs:
        n = s.count(old)
        if n != 1: sys.exit('ANCHOR FAIL %s / %s: found %d' % (path, label, n))
        s = s.replace(old, new)
    open(p, 'w', encoding='utf-8').write(s); print('patched', path)

edit('earth3d/earth3d.js', [
 ('event after load/restore', "rebuildBuildingsSoon(); renderPanelSoon();\n}\nasync function loadOsmFiles(files) {",
  "rebuildBuildingsSoon(); renderPanelSoon();\n    setTimeout(() => { try { window.dispatchEvent(new Event('ae:osm')); } catch (e) {} }, 0);      // the host's Get started list refreshes\n}\nasync function loadOsmFiles(files) {"),
 ('event after clear', "async function clearOsm() { osm.buildings = [];", "async function clearOsm() { setTimeout(() => { try { window.dispatchEvent(new Event('ae:osm')); } catch (e) {} }, 0); osm.buildings = [];"),
 ('api', "    renderPanel, loadOsmFiles, flyTo,", "    renderPanel, loadOsmFiles, osmInfo: () => ({ count: osm.count, name: osm.name }), flyTo,"),
])

edit('index.html', [
 ('rail button', """        <div class="rail" id="rail">
""", """        <div class="rail" id="rail">
            <button class="rail-btn" id="rail-start" hidden data-subrail="start" aria-label="Get started" data-tooltip="Get started"><i class="fas fa-list-check"></i></button>
"""),
 ('SECTIONS', "links: { title: 'Links' }, photos: { title: 'Photos' }, terrain: { title: 'Terrain (HGT)' }, layers: { title: 'Layers' }, settings: { title: 'Settings' }",
  "start: { title: 'Get started' }, links: { title: 'Links' }, photos: { title: 'Photos' }, terrain: { title: 'Terrain (HGT)' }, layers: { title: 'Layers' }, settings: { title: 'Settings' }"),
 ('count chrome', "                } else if (activeSection === 'terrain') {\n                    subrailCount.textContent = terrainStore.size;",
  "                } else if (activeSection === 'start') {\n                    const gi = guideItems(); subrailCount.textContent = gi.filter(x => x.done).length + '/' + gi.length; subrailCount.title = 'Loaded'; subrailCount.style.display = '';\n                } else if (activeSection === 'terrain') {\n                    subrailCount.textContent = terrainStore.size;"),
 ('render section', "                } else if (section === 'terrain') {\n                    subrailBody.innerHTML = '';\n                    const toggle = document.createElement('div');",
  "                } else if (section === 'start') {\n                    subrailBody.innerHTML = '';\n                    subrailBody.appendChild(buildGuide());\n                } else if (section === 'terrain') {\n                    subrailBody.innerHTML = '';\n                    const toggle = document.createElement('div');"),
 ('had flags', "            try {\n                const saved = localStorage.getItem('telco-flags');",
  "            const _aeHadFlags = (() => { try { return localStorage.getItem('telco-flags') !== null; } catch (e) { return true; } })();     // read before this file saves any flags: tells a returning browser from a new one (Get started guide)\n            try {\n                const saved = localStorage.getItem('telco-flags');"),
 ('guide code', "            // ==================== ONBOARDING ====================\n", """            // ==================== GET STARTED GUIDE (1.19.0) ====================
            // A rail icon at the TOP of the rail opens a side panel that lists the data the app can use: places (KML), terrain (HGT) and buildings (.osm.pbf), with a tick when each is loaded and a button to load it.
            // It is only offered on the very first load in a new browser (localStorage 'ae.guideShown', set on that first load; ?noguide in the URL skips it, for tests). Returning browsers never see it.
            const GUIDE_KEY = 'ae.guideShown';
            function guideItems() {
                const places = hasAnyPlaces(), tiles = terrainStore.size;
                const oi = (window.Earth3D && typeof window.Earth3D.osmInfo === 'function') ? window.Earth3D.osmInfo() : null;
                const items = [
                    { title: 'Places (KML)', desc: 'Your sites and routes, from a KML, GeoJSON or GPX file.', done: places, detail: places ? 'Places are on the map.' : '', btn: places ? 'Load more…' : 'Load KML…', run: () => kmlInput.click() },
                    { title: 'Terrain (HGT)', desc: 'HGT tiles give elevations for profiles, line-of-sight and the 3D view. Pick every tile you need in one go.', done: tiles > 0, detail: tiles ? tiles + ' tile' + (tiles > 1 ? 's' : '') + ' loaded.' : '', btn: tiles ? 'Load more…' : 'Load HGT files…', run: () => fileInput.click() }
                ];
                if (oi) items.push({ title: 'Buildings (.osm.pbf)', desc: 'An OpenStreetMap extract for 3D buildings in the 3D view.', done: oi.count > 0, detail: oi.count ? oi.count.toLocaleString() + ' buildings from ' + (oi.name || 'a stored file') + '.' : '', btn: oi.count ? 'Load another…' : 'Load .osm.pbf…', run: guidePickOsm });
                return items;
            }
            let _guideOsmInput = null;
            function guidePickOsm() {
                if (!_guideOsmInput) {
                    _guideOsmInput = document.createElement('input'); _guideOsmInput.type = 'file'; _guideOsmInput.accept = '.pbf'; _guideOsmInput.style.display = 'none'; document.body.appendChild(_guideOsmInput);
                    _guideOsmInput.addEventListener('change', async () => { const f = _guideOsmInput.files; if (f && f.length && window.Earth3D) await window.Earth3D.loadOsmFiles(f); _guideOsmInput.value = ''; if (activeSection === 'start') renderTree(); });
                }
                _guideOsmInput.click();
            }
            function buildGuide() {
                const wrap = document.createElement('div'); wrap.className = 'onboard'; wrap.style.marginTop = '6px';
                guideItems().forEach((s, i) => {
                    const row = document.createElement('div'); row.className = 'ob-step' + (s.done ? ' done' : ''); row.dataset.guide = String(i);
                    const num = document.createElement('div'); num.className = 'ob-num'; num.innerHTML = s.done ? '<i class="fas fa-check"></i>' : String(i + 1);
                    const txt = document.createElement('div'); txt.className = 'ob-text';
                    const ti = document.createElement('div'); ti.className = 'ob-title'; ti.textContent = s.title;
                    const de = document.createElement('div'); de.className = 'ob-desc'; de.textContent = s.desc;
                    txt.appendChild(ti); txt.appendChild(de);
                    if (s.detail) { const dt = document.createElement('div'); dt.className = 'ob-desc'; dt.style.color = 'var(--accent)'; dt.textContent = s.detail; txt.appendChild(dt); }
                    row.appendChild(num); row.appendChild(txt);
                    const b = document.createElement('button'); b.className = 'btn btn-secondary'; b.type = 'button'; b.textContent = s.btn; b.addEventListener('click', s.run); row.appendChild(b);
                    wrap.appendChild(row);
                });
                const tip = document.createElement('div'); tip.className = 'ob-tip'; tip.textContent = 'You can also drop these files anywhere on the map. This list only shows on your first visit.'; wrap.appendChild(tip);
                return wrap;
            }
            function firstRunGuide() {
                if (/[?&]noguide\\b/.test(location.search)) return;
                let seen; try { seen = localStorage.getItem(GUIDE_KEY); } catch (e) { return; }
                if (seen !== null) return;
                try { localStorage.setItem(GUIDE_KEY, '1'); } catch (e) { return; }      // cannot remember it: never show it, rather than on every load
                if (_aeHadFlags || hasAnyPlaces() || terrainStore.size > 0) return;      // a browser that used the app before this list existed
                const b = document.getElementById('rail-start'); if (!b) return;
                b.hidden = false; b.click();                                                // the icon stays for this visit and the list opens
            }
            window.addEventListener('ae:osm', () => { if (activeSection === 'start') renderTree(); });
            // ==================== ONBOARDING ====================
"""),
 ('init hook', "                if (restored && hasAnyPlaces()) setTimeout(fitToPlacesExtent, 200);\n", "                if (restored && hasAnyPlaces()) setTimeout(fitToPlacesExtent, 200);\n                firstRunGuide();\n"),
 ('version', 'const APP_VERSION = "1.18.0";', 'const APP_VERSION = "1.19.0";'),
 ('changelog', "            const CHANGELOG = [\n", """            const CHANGELOG = [
                { v: "1.19.0", date: "2026-12-07", changes: [
                    { t: "added", text: "A Get started icon at the top of the side rail opens a list of the data the app can use: places (a KML, GeoJSON or GPX file), terrain (HGT tiles) and buildings (an .osm.pbf file). Each item shows a tick once it is loaded and has a button to load it", why: "Shown only on the very first load in a new browser, and opened for you then; browsers that used the app before, and every later load, do not see it" }
                ]},
"""),
])
