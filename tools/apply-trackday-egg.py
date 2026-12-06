#!/usr/bin/env python3
"""Adds the Track Day race egg (trackday-egg/trackday-egg.js) to Andrew's Earth 1.16.x.
   python3 apply-trackday-egg.py --root PROJECT --egg trackday-egg.js --readme README-AI.md --patches DIR_WITH_diffs [--version 1.17.0]
   Hooks in earth3d.js and car-egg.js come from the skill's diffs (patch); index.html hooks are done here (the skill's diffs were made against 1.15.0 and
   the Easter eggs list since 1.16.0 needs the egg in EGG_REG with a panel in the properties slot). Every anchor must match exactly once or nothing is written."""
import argparse, os, re, shutil, subprocess, sys
ap = argparse.ArgumentParser(); ap.add_argument('--root', required=True); ap.add_argument('--egg', required=True); ap.add_argument('--readme'); ap.add_argument('--patches', required=True); ap.add_argument('--version', default='1.17.0')
a = ap.parse_args(); R = a.root
def rd(p): return open(os.path.join(R, p), encoding='utf-8').read()
def wr(p, s): open(os.path.join(R, p), 'w', encoding='utf-8').write(s)
def sub(s, old, new, label):
    n = s.count(old)
    if n != 1: sys.exit('ANCHOR FAILED (%d matches): %s' % (n, label))
    return s.replace(old, new)
# 1. dry-run the two clean diffs first
for diff, tgt in (('earth3d_earth3d.js.diff', 'earth3d/earth3d.js'), ('car-egg_car-egg.js.diff', 'car-egg/car-egg.js')):
    r = subprocess.run(['patch', '-p1', '--dry-run', '-d', R, tgt], stdin=open(os.path.join(a.patches, diff)), capture_output=True, text=True)
    if r.returncode: sys.exit('PATCH DRY-RUN FAILED for ' + tgt + '\n' + r.stdout + r.stderr)
# 2. the egg file: panel moved from a floating box into the properties slot (like the Cars egg)
egg = open(a.egg, encoding='utf-8').read()
egg = sub(egg, ".td-panel { position: fixed; right: 16px; bottom: 56px; z-index: 5003; width: 320px; max-width: calc(100vw - 32px); padding: 10px 12px 12px; border-radius: 12px; background: var(--surface); color: var(--text); border: 1px solid var(--border-hi); box-shadow: 0 12px 32px rgba(0,0,0,.3); font: 0.8rem system-ui, sans-serif; }\n.td-panel[hidden] { display: none; }\n.td-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }\n.td-head b { font-size: .85rem; }\n.td-x { padding: 0 8px; border: 0; background: transparent; font-size: 18px; line-height: 22px; color: var(--text-3); cursor: pointer; border-radius: 6px; }\n.td-x:hover { background: var(--surface-2); color: var(--text); }\n",
    ".editor-panel.race-panel { z-index: 1601; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s linear 0.3s; visibility: hidden; }\n.editor-panel.race-panel.open { visibility: visible; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s; }\n", 'egg css')
egg = sub(egg, "\n@media (max-width: 700px) { .td-panel { right: 8px; bottom: 90px; } }`;", "`;", 'egg css media')
egg = sub(egg, ".td-panel :focus-visible", ".race-panel :focus-visible", 'egg focus css')
egg = sub(egg, "panel.className = 'td-panel'; panel.id = 'race-panel'; panel.hidden = true;", "panel.className = 'editor-panel egg-slot race-panel'; panel.id = 'race-panel';", 'egg panel class')
egg = sub(egg, "panel.innerHTML = '<div class=\"td-head\"><b>Track Day race</b><button type=\"button\" class=\"td-x\" aria-label=\"Close (Esc)\" title=\"Close (Esc)\">\\u00d7</button></div>'",
    "panel.innerHTML = '<div class=\"editor-panel-header\"><div class=\"editor-panel-title\">Track Day race<small>Easter egg \\u00b7 Alt+Shift+R to close</small></div><button type=\"button\" class=\"editor-panel-close td-x\" aria-label=\"Close (Esc)\" title=\"Close (Esc)\"><i class=\"fas fa-times\"></i></button></div><div class=\"editor-panel-body\">'", 'egg panel head')
egg = sub(egg, "    + '<div class=\"td-status\" id=\"td-status\" role=\"status\"></div>';\ndocument.body.appendChild(panel);", "    + '<div class=\"td-status\" id=\"td-status\" role=\"status\"></div></div>';\n(document.querySelector('.map-area') || document.body).appendChild(panel);   // the properties slot, like the Cars, Dino and Dogfight panels", 'egg panel append')
egg = sub(egg, "const isOpen = () => !panel.hidden;", "const isOpen = () => panel.classList.contains('open');", 'egg isOpen')
egg = sub(egg, "opener = document.activeElement; syncUI(); panel.hidden = false; status(); clearInterval(ticker); ticker = setInterval(() => { status(); zoomNote(); }, 1000); $('td-on').focus(); }",
    "opener = document.activeElement; syncUI(); if (AEH.closeEditorPanel) { try { AEH.closeEditorPanel(); } catch (e) {} } panel.classList.add('open'); if (AEH.syncDock) AEH.syncDock(); status(); clearInterval(ticker); ticker = setInterval(() => { status(); zoomNote(); }, 1000); try { $('td-on').focus({ preventScroll: true }); } catch (e) {} }", 'egg open')
egg = sub(egg, "function close() { if (!isOpen()) return; panel.hidden = true; clearInterval(ticker);", "function close() { if (!isOpen()) return; panel.classList.remove('open'); if (AEH.syncDock) AEH.syncDock(); clearInterval(ticker);", 'egg close')
# 3. index.html
s = rd('index.html')
s = sub(s, "  WATER DATA (not an egg, same kind of plug-in) lives in ./water-data/\n",
    "  TRACK DAY RACE (easter egg, the only one that also runs in 3D) lives in ./trackday-egg/trackday-egg.js (one file, generated from Track Day 3D by the trackday-egg-integration skill;\n  NOT embedded in the single-file build). Loader: loadTrackDay. Hooks: EGG-HOOK loader, EGG_REG row, eggStopAll, eggsInstalled, palette, and in earth3d.js the overlay hook\n  (Earth3D.overlay) plus the .osm.pbf hand-over in loadOsmFiles. Its panel is #race-panel. Without the file the app runs normally. tools/apply-trackday-egg.py applied these hooks.\n  WATER DATA (not an egg, same kind of plug-in) lives in ./water-data/\n", 'header note')
s = sub(s, "            // Water data (./water-data/): not an egg but the same kind of optional plug-in.",
"""            // Track Day race egg (./trackday-egg/trackday-egg.js, ONE file, never embedded in the single-file build). Races cars on race tracks read from the .osm.pbf, in 2D and 3D.
            // EGG-HOOK:BEGIN loader (loadTrackDay). The file next to index.html is loaded if it exists; silently skipped if it is missing.
            (function loadTrackDay() {
                if (/[?&](egg|race)=0\\b/.test(location.search)) return;
                let missing = false;
                const s = document.createElement('script'); s.src = 'trackday-egg/trackday-egg.js'; s.onerror = () => { missing = true; };
                document.head.appendChild(s);
                document.addEventListener('keydown', (e) => {
                    if (missing && !window.TrackDayEgg && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyR') { e.preventDefault(); showToast('Track Day race file not found (trackday-egg/trackday-egg.js)', 'fa-flag-checkered'); }
                });
            })();
            // EGG-HOOK:END loader (loadTrackDay)
            // Water data (./water-data/): not an egg but the same kind of optional plug-in.""", 'loader')
s = sub(s, "function eggsInstalled() { return !!(window.DinoTracker || window.SkyDogfight || window.CarEgg); }", "function eggsInstalled() { return !!(window.DinoTracker || window.SkyDogfight || window.CarEgg || window.TrackDayEgg); }", 'eggsInstalled')
q = "{ t: \"Stopped the dogfight, did you? Europe's fate is on your conscience.\", e: 'dogfight' }, { t: 'The Luftwaffe thanks you for your cooperation.', e: 'dogfight' }\n"
s = sub(s, q, q.rstrip('\n') + ",\n                { t: 'The chequered flag drops on your fun.', e: 'race' }, { t: 'The cars were only just getting warmed up.', e: 'race' }\n", 'quips')
c = "                    else { const f = window.CarEgg.die || window.CarEgg.stop; if (f && f()) stopped.push('cars'); } } } catch (e) {}\n"
s = sub(s, c, c + "                try { if (window.TrackDayEgg && window.TrackDayEgg.isRunning()) { if (window.TrackDayEgg.stop()) stopped.push('race'); } } catch (e) {}\n", 'eggStopAll')
pal = "                    ...(window.CarEgg ? [{ title: 'Cars (easter egg, Alt+Shift+C)', icon: 'fa-car', run: () => window.CarEgg.toggle() }] : []),\n"
s = sub(s, pal, pal + "                    ...(window.TrackDayEgg ? [{ title: 'Track Day race (easter egg, Alt+Shift+R)', icon: 'fa-flag-checkered', run: () => window.TrackDayEgg.toggle() }] : []),\n", 'palette')
s = sub(s, "'AS:KeyC': 'is the Cars hotkey',", "'AS:KeyC': 'is the Cars hotkey', 'AS:KeyR': 'is the Track Day race hotkey',", 'reserved key')
s = sub(s, "'car-panel', 'sc-panel', 'eggs-panel'],", "'car-panel', 'race-panel', 'sc-panel', 'eggs-panel'],", 'overlayPanelIds')
s = sub(s, "                { key: 'sc', name: 'Mythical Sea Creatures Map',", "                { key: 'race', name: 'Track Day race', icon: 'fa-flag-checkered', hot: 'Alt+Shift+R', blurb: 'Cars race on race tracks from your .osm.pbf when you zoom in (2D and 3D)', panel: 'race-panel', api: () => window.TrackDayEgg },\n                { key: 'sc', name: 'Mythical Sea Creatures Map',", 'EGG_REG')
s = sub(s, "(Dino #egg-panel, Dogfight #sky-panel, Cars #car-panel, Mythical", "(Dino #egg-panel, Dogfight #sky-panel, Cars #car-panel, Track Day race #race-panel, Mythical", 'hub comment')
s = sub(s, "every egg panel (#egg-panel, #sky-panel, #car-panel, #sc-panel)", "every egg panel (#egg-panel, #sky-panel, #car-panel, #race-panel, #sc-panel)", 'header hub comment')
m = re.search(r'const APP_VERSION = "([\d.]+)";', s); assert m
s = sub(s, m.group(0), 'const APP_VERSION = "%s";' % a.version, 'version')
s = sub(s, "            const CHANGELOG = [\n", """            const CHANGELOG = [
                { v: "%s", date: "2026-12-06", changes: [
                    { t: "added", text: "Easter egg: cars race on race tracks from your .osm.pbf when you zoom in", why: "Works in 2D and 3D, one race at a time; settings in the Easter eggs list or Alt+Shift+R" },
                    { t: "added", text: "Race egg settings: laps, crashes, asphalt, walls and start zoom" },
                    { t: "changed", text: "Loading an .osm.pbf also finds its race tracks for the race egg" }
                ]},
""" % a.version, 'changelog')
# 4. write everything (all anchors matched)
for diff, tgt in (('earth3d_earth3d.js.diff', 'earth3d/earth3d.js'), ('car-egg_car-egg.js.diff', 'car-egg/car-egg.js')):
    r = subprocess.run(['patch', '-p1', '-d', R, tgt], stdin=open(os.path.join(a.patches, diff)), capture_output=True, text=True)
    if r.returncode: sys.exit('PATCH FAILED ' + tgt + r.stdout)
wr('index.html', s)
os.makedirs(os.path.join(R, 'trackday-egg'), exist_ok=True); wr('trackday-egg/trackday-egg.js', egg)
if a.readme: shutil.copy(a.readme, os.path.join(R, 'trackday-egg', 'README-AI.md'))
print('ok')
