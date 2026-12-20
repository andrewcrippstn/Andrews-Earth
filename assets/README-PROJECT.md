# Andrew's Earth (project folders, v1.15.0)
Rebuilt from the built single file `andrews-earth-single-v1_14_1.html` (nothing taken from the 1.11.0 zip), then changed for 1.15.0.

- `index.html` is the app. It has a `BUILD-EMBED` comment right after `<body>` and a `<script src="assets/ae-images.js">` line in the head; open it from a web server and the plug-ins load from their folders, in order.
- `assets/ae-images.js` favicon and brand images (heavy, do not read). `dino-egg/`, `car-egg/`, `sky-egg/`, `water-data/`, `earth3d/`, `detail-inset/` are the optional plug-ins.
- Build the single file: `python3 tools/build-single.py --out andrews-earth-single.html --stamp "YYYY-MM-DD HH:MM:SS"`. Re-running it on the unchanged 1.14.1 sources gave a file byte-identical to the 1.14.1 single.
- Loaders in `index.html`: `loadWater`, `loadEarth3D`, `loadDetailInset`, `loadEdgeFall` run at start; the easter eggs are registered with `AE_EGGS.register` and only load when launched (see README-HANDOVER section 0a).
- Rules: after any code change update the BUILD header and BUILD-FOOTER (the `--stamp` option does both), add a changelog entry at the top of CHANGELOG and bump `APP_VERSION`. Never hand-edit the built file.
- Not reconstructed (they were only in the old zip): `AGENTS.md`, `skills/`, `tests-1.10.0/`, and the README-AI.md files of the eggs and water-data.
- Tests: `tests-1.14.0/` (Python Playwright; see the 1.14.0 handover for setup). `t3.py` (settings, Detail tool) and `t4.py` (3D hover, control margins) are new.
