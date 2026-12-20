#!/usr/bin/env python3
"""1.20.0 part 2 (index.html). History script: run only on a clean 1.19.0 copy; every anchor must match exactly once."""
import sys, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def rd(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()
def wr(p, s): open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(s); print('patched', p)
def rep(s, label, old, new):
    n = s.count(old)
    if n != 1: sys.exit('ANCHOR FAIL %s: found %d' % (label, n))
    return s.replace(old, new)
def rng(s, label, a, b, new):
    i = s.find(a)
    if i < 0 or s.count(a) != 1: sys.exit('RANGE START FAIL %s' % label)
    j = s.find(b, i)
    if j < 0: sys.exit('RANGE END FAIL %s' % label)
    return s[:i] + new + s[j + len(b):]
def rx(s, label, pat, new):
    s2, n = re.subn(pat, new, s, count=1, flags=re.S)
    if n != 1: sys.exit('REGEX FAIL %s' % label)
    return s2

s = rd('index.html')

# ---- Settings group list + builder branch
s = rep(s, 'groups', "            const SETTINGS_GROUPS = [\n", "            const SETTINGS_GROUPS = [\n                { key: 'imported',    label: 'Imported data', icon: 'fa-file-import',        sub: 'Bring in places, terrain and buildings, and see what is loaded.' },\n")
s = rep(s, 'branch', "                } else if (group === '3d') {                                    // 3D view plug-in",
        "                } else if (group === 'imported') {\n                    buildImportedGroup(box, settingsItem, settingsHeading);\n                } else if (group === '3d') {                                    // 3D view plug-in")

# ---- the old Get started guide goes; Imported data page, first-run prompt and the open-settings hand-over come in
NEWBLOCK = r'''// ==================== IMPORTED DATA (1.20.0) ====================
            // Settings > Imported data: three import buttons (KML, HGT, .osm.pbf) and what is loaded of each. It replaces the 1.19.0 Get started panel: on the very first load in a new browser a small
            // dismissible card on the map offers to open this page (localStorage 'ae.guideShown', the same key as 1.19.0, so a browser that already saw the old panel is not asked again; ?noguide skips it, for tests).
            // The 3D view page opens this page through the 'ae:open-settings' event (see earth3d.js openImportPage).
            const GUIDE_KEY = 'ae.guideShown';
            const impEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            function importedStats() {
                const st = { placemark: 0, path: 0, polygon: 0, los: 0, measure: 0, other: 0, folders: 0, files: [] };
                (function walk(list) {
                    list.forEach((n) => {
                        if (n.type === 'folder' && n.name === 'Terrain (HGT)') return;
                        if (n.type === 'folder' || n.type === 'kml') {
                            st.folders++; const d = n.meta && n.meta.desc;
                            if (typeof d === 'string' && d.indexOf('Imported from ') === 0) st.files.push({ name: d.slice(14), count: countLeaves(n.children || []) });
                        } else if (n.type === 'placemark') st.placemark++;
                        else if (n.type === 'path') st.path++;
                        else if (n.type === 'polygon') st.polygon++;
                        else if (n.type === 'los' || n.type === 'p2p') st.los++;
                        else if (n.type === 'measure' || n.type === 'measure-area') st.measure++;
                        else st.other++;
                        if (n.children) walk(n.children);
                    });
                })(treeNodes);
                return st;
            }
            function terrainStats() {
                let bytes = 0, w = 0; const keys = [];
                terrainStore.forEach((t, k) => { bytes += (t.data && t.data.byteLength) || 0; w = w || t.width || 0; keys.push(k); });
                keys.sort(); return { n: keys.length, bytes, w, keys };
            }
            function buildImportedGroup(box, settingsItem, settingsHeading) {
                if (!document.getElementById('imp-css')) {
                    const c = document.createElement('style'); c.id = 'imp-css';
                    c.textContent = '.imp-card{border:1px solid var(--border);background:var(--surface);border-radius:9px;padding:8px 12px;margin:2px 0 10px}'
                        + '.imp-row{display:flex;justify-content:space-between;gap:12px;font-size:.78rem;padding:3px 0;color:var(--text-2)}.imp-row b{color:var(--text);font-weight:600;text-align:right;word-break:break-all}'
                        + '.imp-note{font-size:.72rem;color:var(--text-3);line-height:1.45;padding-top:2px}.imp-tiles{font-family:"IBM Plex Mono",monospace;font-size:.68rem;color:var(--text-2);line-height:1.6;padding-top:6px;word-break:break-word}'
                        + '.imp-sub{font-size:.66rem;text-transform:uppercase;letter-spacing:.04em;color:var(--text-3);margin:6px 0 2px}';
                    document.head.appendChild(c);
                }
                const card = (rows, note, extraHtml) => {
                    const d = document.createElement('div'); d.className = 'imp-card';
                    d.innerHTML = rows.map((r) => '<div class="imp-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('') + (extraHtml || '') + (note ? '<div class="imp-note">' + note + '</div>' : '');
                    return d;
                };
                const E3 = window.Earth3D;
                box.appendChild(settingsItem({ icon: 'fa-file-import', label: 'Import KML files…', desc: 'Places and routes from KML, GeoJSON or GPX files. Pick as many as you like.', action: () => kmlInput.click() }));
                box.appendChild(settingsItem({ icon: 'fa-mountain', label: 'Import HGT files…', desc: 'Terrain tiles (.hgt) give elevations for profiles, line-of-sight and the 3D view. Pick every tile you need in one go.', action: () => fileInput.click() }));
                box.appendChild(settingsItem({ icon: 'fa-building', label: 'Import an .osm.pbf file…', desc: E3 ? 'An OpenStreetMap extract for 3D buildings (and race tracks for the Track Day egg). You can also drop the file on the map.' : 'The 3D view files were not found (earth3d/earth3d.js).', action: () => { if (E3) E3.pickOsm(); } }));

                box.appendChild(settingsHeading('Places (KML)'));
                const st = importedStats(), prow = [];
                [['Placemarks', st.placemark], ['Paths', st.path], ['Polygons', st.polygon], ['Links', st.los], ['Measurements', st.measure], ['Other items', st.other], ['Folders', st.folders]].forEach((r) => { if (r[1]) prow.push([r[0], r[1].toLocaleString()]); });
                if (!prow.length) box.appendChild(card([], 'Nothing imported yet. Places you draw yourself are counted here too.'));
                else {
                    box.appendChild(card(prow, 'Counts include places you drew yourself.'));
                    if (st.files.length) {
                        const sub = document.createElement('div'); sub.className = 'imp-sub'; sub.textContent = 'Imported files'; box.appendChild(sub);
                        box.appendChild(card(st.files.map((f) => [impEsc(f.name), f.count.toLocaleString() + ' item' + (f.count === 1 ? '' : 's')])));
                    }
                }

                box.appendChild(settingsHeading('Terrain (HGT)'));
                const ts = terrainStats();
                if (!ts.n) box.appendChild(card([], 'No terrain tiles imported yet. Without them elevations are blank and the 3D ground is flat.'));
                else {
                    const res = ts.w >= 3000 ? '1 arc-second (about 30 m)' : ts.w >= 1000 ? '3 arc-second (about 90 m)' : '';
                    const rows = [['Tiles', ts.n.toLocaleString()]]; if (res) rows.push(['Resolution', res]); rows.push(['Memory', stFmt(ts.bytes)]);
                    box.appendChild(card(rows, '', '<div class="imp-tiles">' + ts.keys.slice(0, 40).map(impEsc).join(', ') + (ts.keys.length > 40 ? ' and ' + (ts.keys.length - 40) + ' more' : '') + '</div>'));
                }

                box.appendChild(settingsHeading('Buildings (.osm.pbf)'));
                const oi = E3 && typeof E3.osmInfo === 'function' ? E3.osmInfo() : null;
                if (!oi || !oi.count) box.appendChild(card([], 'No buildings imported yet. Import an OpenStreetMap extract (for example from Geofabrik or BBBike) to show 3D buildings.'));
                else {
                    const rows = [['Buildings', oi.count.toLocaleString()], ['File', impEsc(oi.name || 'a stored file')]];
                    if (oi.bbox) {
                        const mid = (oi.bbox.la0 + oi.bbox.la1) / 2, wkm = (oi.bbox.lo1 - oi.bbox.lo0) * 111.32 * Math.cos(mid * Math.PI / 180), hkm = (oi.bbox.la1 - oi.bbox.la0) * 110.57;
                        rows.push(['Area', 'about ' + Math.round(wkm) + ' × ' + Math.round(hkm) + ' km']);
                        rows.push(['Extent', oi.bbox.la0.toFixed(2) + ' to ' + oi.bbox.la1.toFixed(2) + ' °N, ' + oi.bbox.lo0.toFixed(2) + ' to ' + oi.bbox.lo1.toFixed(2) + ' °E']);
                    }
                    box.appendChild(card(rows));
                    box.appendChild(settingsItem({ icon: 'fa-location-crosshairs', label: 'Go to the buildings', desc: 'Close Settings and fly the 3D view to the middle of the imported buildings.', action: () => { closeSettingsOverlay(); E3.flyToBuildings(); } }));
                    box.appendChild(settingsItem({ icon: 'fa-trash-can', label: 'Remove the buildings', desc: 'Remove the imported buildings, also from this browser.', action: () => { if (confirm('Remove the imported buildings (also from this browser)?')) E3.removeOsm(); } }));
                }
            }
            // the 3D page (and anything else) asks for this page with an event; detail.handled tells the sender that the app answered
            window.addEventListener('ae:open-settings', (ev) => {
                const d = ev.detail || {}; d.handled = true;
                openSettingsOverlay(d.group || 'imported');
                if (d.focus === 'osm') ssJump({ cat: 'imported', label: 'Import an .osm.pbf file…' });      // scroll to the .osm.pbf import row and flash it
            });
            window.addEventListener('ae:osm', () => { try { rerenderSettings(); } catch (e) {} });
            function showDataPrompt() {
                if (document.getElementById('data-prompt')) return;
                if (!document.getElementById('dp-css')) {
                    const c = document.createElement('style'); c.id = 'dp-css';
                    c.textContent = '.data-prompt{position:absolute;top:72px;left:50%;transform:translateX(-50%);z-index:1400;display:flex;gap:12px;align-items:flex-start;width:min(430px,calc(100% - 150px));box-sizing:border-box;padding:12px 14px;background:var(--surface-glass,var(--surface));-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);border:1px solid var(--border);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.14);font-size:.78rem;color:var(--text)}'
                        + '.data-prompt .dp-ico{width:34px;height:34px;flex:0 0 34px;display:flex;align-items:center;justify-content:center;border-radius:8px;background:var(--surface-2);color:var(--accent)}'
                        + '.data-prompt .dp-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.data-prompt .dp-body b{font-size:.84rem}.data-prompt .dp-body span{color:var(--text-2);line-height:1.4}'
                        + '.data-prompt .dp-btns{display:flex;gap:8px;align-items:center;margin-top:8px}.data-prompt .dp-btns .btn{padding:6px 12px;font-size:.75rem}'
                        + '.data-prompt .dp-later{background:none;border:none;color:var(--text-3);cursor:pointer;font:inherit;font-size:.75rem;padding:6px 4px}.data-prompt .dp-later:hover{color:var(--text)}'
                        + '.data-prompt .dp-x{background:none;border:none;color:var(--text-3);cursor:pointer;padding:2px 4px;font-size:.8rem}.data-prompt .dp-x:hover{color:var(--text)}'
                        + '.map-area:has(.draw-status.show) .data-prompt{display:none}';      // never on top of the drawing / link hints
                    document.head.appendChild(c);
                }
                const d = document.createElement('div'); d.id = 'data-prompt'; d.className = 'data-prompt'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Import your data');
                d.innerHTML = '<div class="dp-ico"><i class="fas fa-file-import"></i></div><div class="dp-body"><b>Add your data</b><span>Import KML places, HGT terrain tiles and an .osm.pbf file for 3D buildings.</span>'
                    + '<div class="dp-btns"><button type="button" class="btn btn-secondary dp-go">Import data</button><button type="button" class="dp-later">Not now</button></div></div>'
                    + '<button type="button" class="dp-x" aria-label="Dismiss" title="Dismiss"><i class="fas fa-times"></i></button>';
                mapAreaEl.appendChild(d);
                const close = () => d.remove();
                d.querySelector('.dp-go').addEventListener('click', () => { close(); openSettingsOverlay('imported'); });
                d.querySelector('.dp-later').addEventListener('click', close); d.querySelector('.dp-x').addEventListener('click', close);
            }
            function firstRunPrompt() {
                if (/[?&]noguide\b/.test(location.search)) return;
                let seen; try { seen = localStorage.getItem(GUIDE_KEY); } catch (e) { return; }
                if (seen !== null) return;
                try { localStorage.setItem(GUIDE_KEY, '1'); } catch (e) { return; }      // cannot remember it: never show it, rather than on every load
                if (_aeHadFlags || hasAnyPlaces() || terrainStore.size > 0) return;      // a browser that used the app before this prompt existed
                setTimeout(showDataPrompt, 1800);
            }'''
s = rng(s, 'guide block', "// ==================== GET STARTED GUIDE (1.19.0) ====================", "window.addEventListener('ae:osm', () => { if (activeSection === 'start') renderTree(); });", NEWBLOCK)
s = rep(s, 'guide call', "                firstRunGuide();", "                firstRunPrompt();")
s = rx(s, 'rail start', r'[ \t]*<button class="rail-btn" id="rail-start"[^\n]*\n', '')
s = rx(s, 'start count', r"\n                \} else if \(activeSection === 'start'\) \{\n[^\n]*guideItems\(\)[^\n]*\n", "\n")
s = rx(s, 'start section', r"\n                \} else if \(section === 'start'\) \{\n[^\n]*\n[^\n]*buildGuide\(\)[^\n]*\n", "\n")
s = rep(s, 'kml rerender', "                    await persistTreeNow();\n                });\n                kmlInput.value = '';", "                    await persistTreeNow();\n                });\n                try { rerenderSettings(); } catch (e) {}\n                kmlInput.value = '';")
s = rep(s, 'hgt rerender', "                fileInput.value = '';\n                progressDone();", "                fileInput.value = '';\n                try { rerenderSettings(); } catch (e) {}\n                progressDone();")

# ---- Easter eggs hub: info button and view
s = rep(s, 'hub css', "                document.head.appendChild(css);\n                const panel = document.createElement('div'); panel.className = 'editor-panel egg-slot eggs-panel';",
        r"""css.textContent += '.ei-rows{position:relative;margin:8px 0 2px;padding-top:14px}.ei-row{margin-bottom:9px}.ei-name{font-size:.74rem;font-weight:600;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}.ei-name small{font-weight:400;color:var(--text-3);font-size:.66rem}'
                    + '.ei-track{position:relative;height:10px;background:var(--surface-2);border-radius:5px;overflow:hidden;margin-top:3px}.ei-bar{position:absolute;top:0;bottom:0;border-radius:5px;opacity:.9}.ei-row.off .ei-bar{opacity:.22}'
                    + '.ei-bar.any{background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.4) 0 4px,transparent 4px 8px)}'
                    + '.ei-now{position:absolute;top:0;bottom:14px;width:2px;margin-left:-1px;background:var(--text);opacity:.85;border-radius:1px;pointer-events:none;z-index:2}'
                    + '.ei-now span{position:absolute;top:0;left:4px;font-size:.58rem;white-space:nowrap;background:var(--surface);padding:0 3px;border-radius:3px;font-family:"IBM Plex Mono",monospace}.ei-now.r span{left:auto;right:4px}'
                    + '.ei-axis{position:relative;height:12px;font-size:.58rem;color:var(--text-3);font-family:"IBM Plex Mono",monospace}.ei-axis span{position:absolute;transform:translateX(-50%)}'
                    + '.ei-h{font-size:.72rem;font-weight:600;margin:12px 0 4px}.ei-view ul{margin:0;padding-left:16px;font-size:.7rem;color:var(--text-2);line-height:1.45}.ei-view li{margin-bottom:4px}.ei-view li b{color:var(--text)}';
                document.head.appendChild(css);
                const panel = document.createElement('div'); panel.className = 'editor-panel egg-slot eggs-panel';""")
s = rep(s, 'hub sub', "<small>Pick one to see its settings</small>", '<small id="eggs-sub">Pick one to see its settings</small>')
s = rep(s, 'hub info btn', '<button class="editor-panel-close" id="eggs-close" type="button" title="Close"',
        '<button class="editor-panel-close" id="eggs-info" type="button" title="When each egg appears" aria-label="When each egg appears" aria-pressed="false"><i class="fas fa-circle-info"></i></button><button class="editor-panel-close" id="eggs-close" type="button" title="Close"')
s = rep(s, 'hub view', '<div id="eggs-list"></div></div>', '<div id="eggs-list"></div><div id="eggs-info-view" class="ei-view" hidden></div></div>')
s = rep(s, 'hub showList', "                function showList() { if (editorPanel.classList.contains('open')) closeEditorPanel(); closeEggs(null); render(); panel.classList.add('open'); mapAreaEl.scrollLeft = 0; syncInspectorClass(); }",
        r"""// ---- the info view (the (i) button): when each egg appears, from the live settings
                let infoOn = false;
                const fz = (v) => String(Math.round(v * 10) / 10), numOr = (v, d) => (v === undefined || v === null || isNaN(+v)) ? d : +v;
                function eggInfoHTML() {
                    let z = 6; try { z = map.getZoom(); } catch (_) {}
                    let dz = 17, dOn = true, dIdle = 3.5;
                    try { const st = window.DinoEgg && window.DinoEgg.state && window.DinoEgg.state(); if (st) { dz = numOr(st.zoomTrigger, 17); dOn = st.autoTrigger !== false; dIdle = numOr(st.idleNeedMs, 3500) / 1000; } } catch (_) {}
                    const rows = [], rules = [], LO = 3, HI = 19, pct = (v) => Math.max(0, Math.min(100, (v - LO) / (HI - LO) * 100));
                    const add = (r, rule) => { rows.push(r); rules.push('<li><b>' + r.name + (r.on ? '' : ' (off)') + ':</b> ' + rule + '</li>'); };
                    let ceil = 16;
                    try { if (window.SeaCreaturesMap) { const S = window.SeaCreaturesMap.debug.S, hi = numOr(S.maxZ, 10); add({ name: 'Sea creatures map', icon: 'fa-map', color: '#7c3aed', lo: LO, hi, on: S.on !== false, range: 'up to zoom ' + fz(hi) }, 'always on while you are zoomed out to zoom ' + fz(hi) + ' or less; it hides when you zoom in beyond that. It does not compete with the others.'); } } catch (_) {}
                    try { if (window.SkyDogfight) { const P = window.SkyDogfight.debug.prefs; ceil = Math.min(numOr(P.zoom, 16), dz - .5); const fl = Math.min(numOr(P.zoomLo, 5), ceil - .5), idle = numOr(P.idle, 30);
                        add({ name: 'Dogfight', icon: 'fa-plane', color: '#2563eb', lo: fl, hi: ceil, on: P.auto !== false, range: 'zoom ' + fz(fl) + ' to ' + fz(ceil) }, 'between zoom ' + fz(fl) + ' and ' + fz(ceil) + ', when the map has been still for ' + fz(idle) + ' s, no dinosaurs are out and no race is running. After a fight it waits ' + fz(idle) + ' s before the next.'); } } catch (_) {}
                    try { if (window.DinoEgg) add({ name: 'Dino Tracker', icon: 'fa-dragon', color: '#4d7c0f', lo: dz, hi: HI, on: dOn, range: 'zoom ' + fz(dz) + ' or closer' }, 'when you are zoomed in to ' + fz(dz) + ' or closer and hold still for ' + fz(dIdle) + ' s, with no dogfight or race running. A new scene waits 2.5 s after the last one.'); } catch (_) {}
                    try { if (window.TrackDayEgg) { const P = window.TrackDayEgg.debug.prefs, tz = numOr(P.zoom, 17);
                        add({ name: 'Track Day race', icon: 'fa-flag-checkered', color: '#dc2626', lo: tz, hi: HI, on: P.on !== false, range: 'zoom ' + fz(tz) + ' or closer, on a track' }, 'when a race track from your .osm.pbf is in view at zoom ' + fz(tz) + ' or closer. It stops if any other egg starts.'); } } catch (_) {}
                    try { if (window.CarEgg) { const P = window.CarEgg.debug.prefs, dl = numOr(window.CarEgg.debug.delay && window.CarEgg.debug.delay(), 30000) / 1000;
                        add({ name: 'Cars', icon: 'fa-car', color: '#b45309', lo: LO, hi: HI, on: P.on !== false, any: true, range: 'any zoom, ' + fz(dl) + ' s after a route' }, fz(dl) + ' s after you create or change a road route, at any zoom. If a dogfight or race is running it retries every 10 s for about 7 minutes, then gives up on that route. Dinosaurs do not hold it back.'); } } catch (_) {}
                    const nowPct = pct(z), ticks = []; for (let t = LO; t <= HI; t += 2) ticks.push('<span style="left:' + pct(t) + '%">' + t + '</span>');
                    const bars = rows.map((r) => '<div class="ei-row' + (r.on ? '' : ' off') + '"><div class="ei-name"><i class="fas ' + r.icon + '" style="color:' + r.color + '"></i> ' + r.name + ' <small>' + r.range + (r.on ? '' : ' · off') + '</small></div><div class="ei-track"><div class="ei-bar' + (r.any ? ' any' : '') + '" style="left:' + pct(r.lo) + '%;width:' + Math.max(1.5, pct(r.hi) - pct(r.lo)) + '%;background-color:' + r.color + '"></div></div></div>').join('');
                    const gap = (window.SkyDogfight && window.DinoEgg && ceil < dz) ? '<li>Between zoom ' + fz(ceil) + ' and ' + fz(dz) + ' neither the dogfight nor the dinosaurs start.</li>' : '';
                    return '<div class="editor-hint" style="margin-bottom:4px">The bars show the zoom levels where each egg can start. The line is the map zoom now (' + fz(z) + ').</div>'
                        + '<div class="ei-rows">' + bars + '<div class="ei-now' + (nowPct > 70 ? ' r' : '') + '" style="left:' + nowPct + '%"><span>zoom ' + fz(z) + '</span></div><div class="ei-axis">' + ticks.join('') + '</div></div>'
                        + '<div class="ei-h">What starts each one</div><ul>' + rules.join('') + '</ul>'
                        + '<div class="ei-h">Who yields to whom</div><ul>'
                        + '<li>The dogfight and the dinosaurs never run together: each waits for the other to finish.</li>'
                        + '<li>The Track Day race wins. While a race runs it keeps the dinosaurs and the dogfight from starting, and a race stops if another egg starts.</li>'
                        + '<li>Cars wait for a quiet moment if a dogfight or a race is running.</li>' + gap
                        + '<li>In free 3D the eggs are off, except the Track Day race.</li>'
                        + '<li>' + eggKeyLabel(eggStopKey()) + ' kills the egg on screen for the rest of this window (not the Track Day cars). A new window brings it back.</li></ul>';
                }
                function setInfoVis() {
                    $h('eggs-hint').style.display = infoOn ? 'none' : ''; $h('eggs-list').hidden = infoOn; $h('eggs-info-view').hidden = !infoOn;
                    $h('eggs-sub').textContent = infoOn ? 'When each egg appears' : 'Pick one to see its settings'; $h('eggs-info').setAttribute('aria-pressed', String(infoOn)); $h('eggs-info').classList.toggle('active', infoOn);
                    if (infoOn) $h('eggs-info-view').innerHTML = eggInfoHTML();
                }
                try { map.on('zoomend', () => { if (infoOn && listOpen()) setInfoVis(); }); } catch (_) {}
                function showList() { if (editorPanel.classList.contains('open')) closeEditorPanel(); closeEggs(null); infoOn = false; render(); setInfoVis(); panel.classList.add('open'); mapAreaEl.scrollLeft = 0; syncInspectorClass(); }""")
s = rep(s, 'hub info click', "                $h('eggs-close').addEventListener('click', closeAll);", "                $h('eggs-close').addEventListener('click', closeAll);\n                $h('eggs-info').addEventListener('click', () => { infoOn = !infoOn; setInfoVis(); });")

# ---- version
s = rep(s, 'version', 'const APP_VERSION = "1.19.0";', 'const APP_VERSION = "1.20.0";')
s = rep(s, 'changelog', "            const CHANGELOG = [\n", """            const CHANGELOG = [
                { v: "1.20.0", date: "2026-12-08", changes: [
                    { t: "new", text: "Settings > Imported data (first in the list): import KML, HGT and .osm.pbf files from the top, then see what is loaded of each (place counts and imported files, terrain tiles with size and resolution, buildings with file, area and a Go to / Remove button)" },
                    { t: "changed", text: "A new browser sees a small dismissible card on the map that opens Imported data (it sits below the drawing hints). It replaces the 1.19.0 Get started panel and rail icon", why: "One first-run prompt instead of two" },
                    { t: "changed", text: "Settings > 3D view: no Enter 3D view button (use the 2D / 3D button on the map); Load .osm.pbf file is at the top and opens Imported data; Fly to the buildings and Remove the buildings moved to Imported data; the three toggles use the app's usual switch rows" },
                    { t: "changed", text: "The Mythical Sea Creatures map tiles stay hidden at start-up until the ocean fill, border, cherubs and monsters are ready (they show anyway after 12 s)", why: "No flash of the plain map first" },
                    { t: "new", text: "The view cube ring is divided into eight 45° sections (N, NE, E, SE, S, SW, W, NW); click one to turn to that direction" },
                    { t: "new", text: "Easter eggs list: an info button shows when each egg appears, as a zoom ruler with the current zoom, and which egg yields to which" }
                ]},
""")
wr('index.html', s)
