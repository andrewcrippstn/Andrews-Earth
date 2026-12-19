# Hobart Rampage (v1.29.1) - notes for AI

Files
- `hobart-rampage.js`: the egg (panel, launch, score). Registered via AE_EGGS as `rampage`.
- `rampage-sim.js`: GENERATED sim ported from the old standalone engine (rig, attacks, particles, damage). Wrapped in `window.RampageSimInit()`; needs `THREE` r128 + `THREE.GLTFLoader`. Do not hand-edit casually; it was assembled from engine line ranges.
- `models/*.glb`: dragon, witch, gruffalo, stickman. Loaded with fetch (needs http, not file://).

Design
- Uses loaded data only: `Earth3D.buildings.near(lat,lng,r)` for targets, `Earth3D.buildings.damage(idx, 1|2)` for burning/collapsed (batched ~0.35 s), `AEH.getElevation` for ground (8 m grid cache).
- 3D: scene Group added with `Earth3D.overlay.add`, positioned each frame with `llToWorld`/`scaleAt`, y scaled by `ex`.
- 2D: canvas over the map (footprints, particles, actor discs Z/W/G/S).
- Stop restores damage (setting "Rebuild when stopped").
- Not ported: sound, per-building collapse animation.

- models/sprites.js: base64 WebP sheets (4x4 = 16 headings) per character for the 2D view; regenerate with tools/rampage-sprites.py (needs the models and three r128 in /home/claude/w).
- Start list: named centres in hobart-rampage.js CENTRES, shown when >= 8 buildings are within 800 m, plus 'Busiest area loaded'.


## 1.29.4
- Building layer lives in `earth3d/earth3d.js` (`bldMaterial`, `ensureState`, `buildChunk` kinds 0 wall/1 flat roof/2 slope/3 gable/4 ruin). State texture RGBA32F 512 wide, WebGL2 `texelFetch`; plain fallback otherwise.
- The sim pushes state every frame (`pushState`); `flushDamage` is a no-op. `stop()` restores or bakes damage, then `animate(false)`.
- All `getWorldPosition`/`localToWorld` results go through `wpos`/`_sInv` (scene-local metres). Laser origins depend on this.
- Panel: Camera/Follows removed; 'Speed' page only. Footer 'Camera' button is the shared EggFocus opener.
- Not ported: sound, landmark names. Sprites are static rest-pose renders.
