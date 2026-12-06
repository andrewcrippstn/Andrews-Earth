# Andrew's Earth: handover (built state v1.17.0)
Build stamp: see the single file footer.
Replaces the 1.15.0 handover. Delete older ones.

## What 1.17.0 is
- 1.16.0 (Mythical Sea Creatures Map egg, Easter eggs list Alt+Shift+E, Cars panel in the Properties slot, start zoom 6) merged with the 1.15.0 controls.
- Restored from 1.15.0: `earth3d/earth3d.js` and `detail-inset/detail-inset.js` (centred, padding-free controls, `--ovh` step-in for Orbit/Fly, `data-m` on `#e3d-cluster`, user-select none) and tests `t5.py`, `t6.py`. Both files are byte-identical to the 1.15.0 ones.
- Everything else (index.html, car-egg, sea-creatures-egg, tools/build-single.py) is 1.16.0 plus the 1.16.2 changelog entry and APP_VERSION.
- Build: `python3 tools/build-single.py --out andrews-earth-single.html --stamp "YYYY-MM-DD HH:MM:SS"`. The sea creatures assets file (`sea-creatures-assets.js`) is NOT embedded: put it in `sea-creatures-egg/` or next to the single file.

## Tested (1.16.2 built single)
t3 (Detail icon, Settings 3D group), t4 (3D hover, control extents), t5 (centring), t6 (no text selection) pass. Real app with eggs on: no page errors, Alt+Shift+E lists Dino Tracker, Dogfight, Cars, Mythical Sea Creatures Map; Cars panel is docked (`editor-panel egg-slot car-panel`).
## NOT tested
The sea creatures drawing itself (no assets file here, skill smoke-test not run), zoom-out frame alignment, ocean fill with real tiles, touch, a real GPU. Items under "NOT tested" in the 1.15.0 handover still apply (Detail panel not routed through the real inspector, etc.).

## 1.16.2
- Fixed: the "Fill the paper beyond the imagery" solid sheet (`buildFade()` in `sea-creatures-egg.js`) covered the whole paper area including the imagery extent, hiding the basemap. It now has a transparent hole over the imagery extent (the opaque ring above covers the margin). Checked on the built single: frame interior was 1 flat colour before, tiles visible after.
- The assets loader tries `sea-creatures-assets.js` first, then `sea-creatures-map-assets.js` (avoids a console "file not found" when only the first exists).

## 1.17.0 (Track Day race egg)
- Added from the trackday-egg-integration skill: `trackday-egg/trackday-egg.js` (+ README-AI.md), hooks in `earth3d/earth3d.js` (Earth3D.overlay, .osm.pbf hand-over), `car-egg/car-egg.js` (busyElsewhere) and `index.html` (loader `loadTrackDay`, `eggsInstalled`, `eggStopAll`, palette, quips).
- NOT embedded in the single file: keep the `trackday-egg/` folder next to the single html (like the sea creatures assets file). Without it the app runs as before; Alt+Shift+R shows a "file not found" toast.
- Changed from the skill's version so it fits 1.16.x: the egg's panel is now `#race-panel`, an `editor-panel egg-slot race-panel` in the Properties slot (was a floating box); it is a row in `EGG_REG`, in `overlayPanelIds`, and `AS:KeyR` is a reserved key. The edit to the built egg file is in `tools/apply-trackday-egg.py` (re-run it on a clean 1.16.2 copy). If the egg is rebuilt from a newer Track Day html, re-apply those panel edits.
- Tested (built single, synthetic .osm.pbf, fake tiles): skill tests t_race, t_fin, t_race3d, t_rot, t_misc (now in `tests-1.14.0/trackday/`; they expect the project at /home/claude/proj); hub test: list shows 5 eggs, row opens the race panel in the slot, back button, Alt+Shift+R and Alt+Shift+C swap panels; t5, t6 controls.
- NOT tested: a real Tasmanian .osm.pbf, real imagery, touch, a real GPU.

## 1.17.1
- The sea creatures assets file is now `sea-creatures-assets.js` (the only name looked for). It is NOT in any zip or single built here: the 10 MB file must come from the owner's tasmania-map-assets.js (rename it). Put it in `sea-creatures-egg/` or next to the single file.
- `sea-creatures-egg/sea-creatures-assets.js` (the owner's tasmania-map-assets.js, renamed, unchanged) is now in the project zip. Checked in headless Chromium: assets load, paper edge, border, cherubs and leather surface draw. NOT checked: the sea monsters/ships (they need the OpenFreeMap ocean tiles, blocked in the test, so 0 images were placed).
