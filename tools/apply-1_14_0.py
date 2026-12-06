#!/usr/bin/env python3
"""Applies the v1.12.0 + v1.13.0 + v1.14.0 (3D view) host edits to Andrew's Earth.
   python3 tools/apply-1_14_0.py SRC.html OUT.html [--embed earth3d/earth3d.js --stamp "YYYY-MM-DD HH:MM:SS"]
   Works on index.html and on a built single file. --embed adds the plug-in as an embedded script (single-file build only).
   Every anchor must match exactly once, otherwise nothing is written."""
import sys, re, argparse
ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--embed', action='append', default=[]); ap.add_argument('--stamp', required=True)
a = ap.parse_args(); s = open(a.src, encoding='utf-8').read()
def once(old, new, label):
    global s
    n = s.count(old)
    if n != 1: sys.exit(f'ANCHOR PROBLEM ({label}): found {n} times'); 
    s = s.replace(old, new)
date = a.stamp[:10]
# 1 sections + rail button
once("terrain: { title: 'Terrain (HGT)' }, layers:", "terrain: { title: 'Terrain (HGT)' }, '3d': { title: '3D view' }, layers:", 'SECTIONS')
m = re.search(r'( *)<button class="rail-btn" data-subrail="terrain"[^\n]*\n', s); assert m, 'rail button'
s = s[:m.end()] + m.group(1) + '<button class="rail-btn" data-subrail="3d" aria-label="3D view" data-tooltip="3D view"><i class="fas fa-cube"></i></button>\n' + s[m.end():]
# 2 side panel
once("                } else if (section === 'terrain') {\n                    subrailBody.innerHTML = '';",
"""                } else if (section === '3d') {   // 3D view plug-in (earth3d/earth3d.js)
                    subrailBody.innerHTML = '';
                    if (window.Earth3D) window.Earth3D.renderPanel(subrailBody);
                    else subrailBody.innerHTML = '<div class="static-heading">3D view</div><div class="static-item-desc" style="padding:4px 8px">The 3D view files were not found (earth3d/earth3d.js).</div>';
                } else if (section === 'terrain') {
                    subrailBody.innerHTML = '';""", 'panel')
# 3 host members
once("                isWater: (lat, lng) => { try { return window.AEWater",
"""                // optional members for the 3D view (earth3d/): the loaded HGT tiles, the active base map's tile template, a way to open a side tab
                getTerrainStore: () => terrainStore,
                getBaseTiles: () => { let k = currentProviderKey, p = PROVIDERS[k]; if (!p || !p.url || p.wms || p.esri) { k = 'satellite'; p = PROVIDERS[k]; } return p ? { key: k, name: p.name, url: p.url, subdomains: p.subdomains || null, maxNativeZoom: p.maxNativeZoom || p.maxZoom || 19, headers: p.headers || null, attribution: p.attribution || '' } : null; },
                // the visible places, for the 3D view: placemarks / sites as points, paths and polygons as point lists (hidden items and hidden folders left out)
                getPlaces: () => {
                    const out = [];
                    (function walk(list) {
                        for (const n of (list || [])) {
                            if (!n || n.visible === false) continue;
                            if (isFolderNode(n)) { walk(n.children); continue; }
                            const m = n.meta || {}, lbl = n.labelVisible !== false;
                            if ((n.type === 'placemark' || n.type === 'los') && m.lat != null) out.push({ id: n.id, type: n.type, name: n.name || '', color: m.color || (n.type === 'los' ? '#ea580c' : '#4d7c0f'), icon: m.icon || '', lbl, lat: m.lat, lng: m.lng, layer: n.layer || null });
                            else if ((n.type === 'path' || n.type === 'measure' || n.type === 'polygon' || n.type === 'measure-area') && m.points && m.points.length > 1) out.push({ id: n.id, type: n.type, name: n.name || '', color: m.color || '#4d7c0f', lbl, pts: m.points, w: m.lineThickness || (n.type === 'polygon' || n.type === 'measure-area' ? 2 : 3), closed: n.type === 'polygon' || n.type === 'measure-area', layer: n.layer || null });
                        }
                    })(treeNodes);
                    return out;
                },
                // detail inset plug-in (detail-inset/): details are polygon items flagged meta.detail
                getDetails: () => { const out = []; (function walk(list) { for (const n of (list || [])) { if (!n || n.visible === false) continue; if (isFolderNode(n)) { walk(n.children); continue; } if (n.type === 'polygon' && n.meta && n.meta.detail && n.meta.points) out.push(n); } })(treeNodes); return out; },
                createDetail: (latlngs, name) => {
                    const color = '#c92525', poly = L.polygon(latlngs, { color, weight: 3, opacity: 0, fillOpacity: 0, interactive: false }); drawnItems.addLayer(poly);
                    const n = createNode({ type: 'polygon', name, layer: poly, labelVisible: false, meta: { points: latlngs.map(p => [p.lat, p.lng]), color, desc: '', lineThickness: 3, detail: {} } });
                    bindLayerFocus(n, poly); attachLayerDrag(n, poly); addCreatedNode(n); persistTree(); return n;
                },
                persist: () => persistTree(),
                openSection: (key) => { const b = document.querySelector('.rail-btn[data-subrail="' + key + '"]'); if (b) b.click(); },
                isWater: (lat, lng) => { try { return window.AEWater""", 'host')
# 4 loader
once("            // Stop every running easter egg (dinosaurs, dogfight, cars).",
"""            // 3D view (./earth3d/earth3d.js): optional plug-in. Same host object; silently skipped if the file is missing.
            (function loadEarth3D() {
                if (/[?&]e3d=0\\b/.test(location.search)) return;
                const src = document.querySelector('script[data-embedded="earth3d.js"]');
                const s = document.createElement('script');
                if (src) s.textContent = src.textContent; else s.src = 'earth3d/earth3d.js';   // single-file build: the embedded copy; otherwise the file next to index.html
                document.head.appendChild(s);
            })();
            // Detail inset (./detail-inset/detail-inset.js): optional plug-in, same pattern.
            (function loadDetailInset() {
                if (/[?&]detail=0\\b/.test(location.search)) return;
                const src = document.querySelector('script[data-embedded="detail-inset.js"]');
                const s = document.createElement('script');
                if (src) s.textContent = src.textContent; else s.src = 'detail-inset/detail-inset.js';
                document.head.appendChild(s);
            })();
            // Stop every running easter egg (dinosaurs, dogfight, cars).""", 'loader')
# 5 drop
once("                const hgt = [], bad = [];\n                let imported = 0;", "                const hgt = [], bad = [], osmFiles = [];\n                let imported = 0;", 'drop1')
once("                        if (ext === 'hgt') hgt.push(f);", "                        if (ext === 'hgt') hgt.push(f);\n                        else if (ext === 'pbf' && window.Earth3D) osmFiles.push(f);       // OpenStreetMap extract: 3D buildings", 'drop2')
once("                if (hgt.length) await loadHgtFiles(hgt);\n                if (imported)", "                if (hgt.length) await loadHgtFiles(hgt);\n                if (osmFiles.length) await window.Earth3D.loadOsmFiles(osmFiles);\n                if (imported)", 'drop3')
once("KML, GeoJSON or HGT terrain files", "KML, GeoJSON, HGT terrain or .osm.pbf building files", 'dropcard')
# 6 palette
m = re.search(r"( *)\.\.\.\(window\.DinoTracker \? \[", s); assert m and len(re.findall(r"\.\.\.\(window\.DinoTracker \? \[", s)) == 1, 'palette'
ins = m.group(1) + "...(window.Earth3D ? [{ title: '3D view: switch 3D / 2D', icon: 'fa-cube', run: () => window.Earth3D.toggle() }, { title: '3D view: options and buildings', icon: 'fa-city', run: () => AE_EGG_HOST.openSection('3d') }] : []),\n"
s = s[:m.start()] + ins + s[m.start():]
# 7 embed
if a.embed:
    i = s.index('data-embedded="sky-egg.js"'); j = s.index('</script>', i) + len('</script>'); block = ''
    for path in a.embed:
        code = open(path, encoding='utf-8').read(); assert '</script' not in code.lower()
        block += '\n<script type="text/plain" data-embedded="%s">\n%s\n</script>' % (path.split('/')[-1], code)
    s = s[:j] + block + s[j:]
# 8 version, changelog, build stamp
once('const APP_VERSION = "1.11.0";', 'const APP_VERSION = "1.14.0";', 'ver')
entry114 = '''                { v: "1.14.0", date: "%s", changes: [
                    { t: "added", text: "Detail tool in the map tools: drag a rectangle on the map and get an enlarged, floating second map of that area joined to it by connector lines", why: "Each detail is a polygon item in the Places list, so visibility, rename, delete, saving and KML export work as usual" },
                    { t: "added", text: "Map properties panel for a detail: header texts and sizes, colour, outline, fill, connection style, zoom cone, arrowheads and the return effect after a zoom" },
                    { t: "added", text: "After a zoom the connector lines grow out from the small rectangle while fading in, instead of lagging behind the zoom animation" },
                    { t: "added", text: "Details work on a rotated 2D map: the small rectangle turns with the map and the enlarged box stays north up" }
                ]},
''' % date
entry = '''                { v: "1.13.0", date: "%s", changes: [
                    { t: "added", text: "Your places in 3D: placemarks as pins with labels, paths and polygon outlines draped over the terrain and hidden behind hills (switch in the 3D tab)" },
                    { t: "added", text: "The compass rotates the 2D map: drag the ring, click it for north; markers and labels stay upright and the drawing tools turn the map back to north first" },
                    { t: "changed", text: "Easter eggs are switched off in 3D and while the map is rotated, and any that are out are removed when 3D opens", why: "They are flat, north-up drawings; the 3D view no longer switches itself to top-down for them" },
                    { t: "changed", text: "Loading an .osm.pbf is much faster on pages with many places: the file is read in a background thread and the timings are logged to the console" },
                    { t: "fixed", text: "The compass needle no longer drifts off the centre of its circle when rotating in 3D" }
                ]},
''' % date
entry112 = '''                { v: "1.12.0", date: "%s", changes: [
                    { t: "added", text: "3D view: the map drawn on the heights from your HGT files, with the map or imagery draped over it", why: "Open it with the 3D button at the top right of the map, the 3D tab in the side rail, or Ctrl+K" },
                    { t: "added", text: "Google Earth style navigation in 3D: drag to grab the ground, right-drag or Ctrl-drag to turn and tilt, scroll to zoom to the pointer, arrow keys, touch pinch and twist" },
                    { t: "added", text: "A compass at the top right of the map, in 2D and 3D: drag the ring to rotate, click to point north" },
                    { t: "added", text: "3D buildings from an .osm.pbf file (load it in the 3D tab or drop it on the map); they are kept in the browser" },
                    { t: "added", text: "A 3D tab in the side rail with exaggeration, relief shading, detail, ground colour, haze and building settings" },
                    { t: "changed", text: "Easter eggs still run in 3D: the view turns straight down while one runs, then tilts back", why: "The eggs are flat 2D drawings tied to the 2D map" }
                ]},
''' % date
once('const CHANGELOG = [\n', 'const CHANGELOG = [\n' + entry114 + entry + entry112, 'changelog')
s = re.sub(r'BUILD: \d{4}-\d\d-\d\d \d\d:\d\d:\d\d \(local\)', 'BUILD: %s (local)' % a.stamp, s, count=1)
s, n = re.subn(r'(id="sb-build"[^>]*>Build )\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', r'\g<1>' + a.stamp, s, count=1); assert n == 1, 'footer'
open(a.out, 'w', encoding='utf-8').write(s); print('written', a.out, len(s))
