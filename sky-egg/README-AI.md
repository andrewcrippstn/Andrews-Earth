# sky-egg/ — Dogfight (second optional easter egg for Andrew's Earth)

**For an AI assistant working on `index.html`:** this folder is an *optional plug-in*, like `dino-egg/`. You may be given `index.html`
without it. That is fine, the app runs without it. **But keep the plug-in working when the folder is put back.**

## How it plugs in
It uses the SAME three `EGG-HOOK` sections as the Dino Tracker (search `index.html` for `EGG-HOOK`):

| Hook | What it does for the Dogfight |
|---|---|
| `EGG-HOOK:BEGIN/END loader` | `loadDogfight()` (second IIFE, after `loadDinoTracker()`) loads `sky-egg/sky-egg.js`; `?egg=0` disables it; a missing file only logs to the console (and Alt+Shift+P shows a toast) |
| `EGG-HOOK dock` | `syncInspectorClass()` also looks at `#sky-panel` so the map shrinks like it does for the properties panel |
| `EGG-HOOK palette` | adds the "Dogfight (easter egg, Alt+Shift+P)" command when `window.SkyDogfight` exists |

It reads `window.AE_EGG_HOST` (apiVersion 1, the object the dinosaurs use): `map`, `mapAreaEl`, `editorPanel`, `closeEditorPanel()`, `showToast()`, `syncDock()`, `overlayPanelIds`.
It also needs the `#map` element (the Leaflet container) and the Andrew's Earth CSS classes listed in the header of `sky-egg.js`.
If you add a new panel that overlays the map, add its id to `overlayPanelIds` (planes then stay inside the visible part).

## Behaviour to preserve
- **Trigger (1.8.0):** map zoom between the floor and the ceiling AND the app idle (no pointer/key/wheel/map movement) for 30 s (setting 5 to 120 s).
  Ceiling = min(own "Highest zoom" setting, dinosaurs' trigger from `localStorage ae.dino.zoom` - 0.5), so planes always need a LOWER zoom than the dinosaurs (they fly when the map is zoomed OUT). Floor = own "Lowest zoom" (default 5, minimum 3, never above the ceiling): below it no scene starts. Keys `ae.sky.zoomHi`, `ae.sky.zoomLo`. Pure: `skyEffectiveZoom`, `skyZoomFloor`, `skyBlockReason` (reasons `zoom` = too close, `far` = too far out).
  Never starts while a dinosaur scene runs (`DinoEgg.state().sceneRunning`); while planes fly it switches the dinosaurs' auto trigger off and restores it after (`ae.dino.auto`).
- **Scene:** advanced dogfight (5 Spitfires vs 5 Bf 109s, 3D flight model, tactics). The two flights START OUTSIDE the visible map on two different edges
  and fly inward (announced by a toast and an edge flash). There is NO time limit and zooming does not end a scene: it runs until one side has no planes left (failsafe 30 min, "Both sides disengage"). Then survivors fly off an edge (failsafe 120 s) and a line at the bottom of the page names the winner (appears 1.6 s after the deciding moment, stays 10 s after the scene ends, dismissible; `showResult`, `skyResultText`). `D.urg` (lull pressure, see AGENTS.md) keeps fights decisive; the scene ends when the sky is clear.
  The arena is exactly the visible rectangle (`skyScale`), so the scene fits any window; planes are anchored to the ground (pan/zoom moves them).
- **Quiet by default:** NO altitude numbers, callsigns, hover names or scoreboard unless "overlays" are on. **Alt+Shift+P** opens the panel AND switches overlays on; again closes the panel and switches them off.
  The overlays switch is never saved. Sub-switches (altitude, callsigns, scoreboard) are saved.
- **Silent until hover:** every sound belongs to a plane and plays only if that plane was *noticed* (hovered, or clicked in the panel list): engine, its guns, hits on it, its fall, its crash.
  Hovering also plays a short engine rev. Browsers need one click or key press before any audio is allowed (`sndUnlock`).
- Settings are saved as `localStorage ae.sky.*`.

## Files / sections of `sky-egg.js`
`SKY-SIM:START/END` pure simulation (`createSkySim`, no DOM, tested in Node) · `SKY-PURE:START/END` (`skyScale`, `skyPickSides`, `skyEffectiveZoom`, `skyZoomFloor`, `skyBlockReason`) ·
audio · renderer (canvas `#skyegg-canvas`, z-index 452) · panel (`#sky-panel`, `.sky-panel`) · trigger (`tick()` every 500 ms).
`window.SkyDogfight` = `{toggle, open, close, isOpen, start, stop, isRunning, overlays, debug}`; `window.SkyEggPure` exposes the pure parts for tests.
Tests: `test-sky.py` (real file in Chromium with a stand-in map and a recording AudioContext) and the SKY tests in `test-pure.js`.

## Plane art and the Underside panel (1.8.0)
See AGENTS.md (`buildModel`, `renderPlane`, `attitudeOf`, `basisOf`, `#skyegg-belly`). The models, renderer, gun muzzles and roll easing come from the standalone dogfight page; to take further art changes from it copy `V`, `basisOf`, `squareUp`, `buildModel`, `renderPlane`, `shadowPlane`, `attitudeOf` (rename `MUZZLES` to `SK_MUZZLES`, `p.vis` to `p.att`). Its Aerobatics viewer is not ported.
