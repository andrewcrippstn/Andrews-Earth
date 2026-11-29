# Car easter egg (third optional egg) - READ BEFORE EDITING

Files: `car-sprites.js` (7 car PNGs as data URIs, `window.CAR_SPRITES`; heavy, do not paste into chats) and `car-egg.js`.
The app runs normally without either file: the loader in `index.html` (`loadCars`, inside `EGG-HOOK:BEGIN/END loader`) logs one info line and skips it;
Alt+Shift+C then shows a "Car files not found" toast. `?egg=0` disables all eggs. Single-file build: `tools/build-single.py` embeds both files.

## Behaviour (owner's spec)
- **30 s after a route (Measure > Route) is created or modified**, one workman's ute drives that route once while a second car drives a crossing road; they crash at the crossing, the wrecks and smoke hold ~6 s, then everything fades and is removed. **Once per change.**
- A new change to the same route restarts the 30 s and cancels a drive in progress. A route that is deleted, hidden, no longer a road route (estimate), off screen, or when the egg is switched off: nothing plays. If the tab is hidden, the Dogfight is running or another car scene is playing, it retries every 10 s (up to 40 times).
- **Cars are the same size on screen at every zoom.** `carWidthPx(spec, carPx)` takes no zoom: width = setting x (car length / 5.3 m ute). The setting is in the panel (**Alt+Shift+C**, also the Ctrl+K palette "Cars"): 16 to 240 px, default 64, saved in `localStorage ae.car.size`; `ae.car.on` switches the egg off. The size slider acts live on a running scene.
- If there is no crossing road (offline, "Look up road routes online" off, none found in 5 tries) the ute simply drives the route alone.
- Speed: the scene lasts 7 to 22 s, about 140 screen px per second (`carSceneSeconds`).

## Host contract (optional members of `window.AE_EGG_HOST`, apiVersion 1; other eggs ignore them)
- `onRouteChange(cb)`: `cb({ id, name, source: 'osrm'|'estimate', status, path:[[lat,lng]] })` on EVERY route create/change (`routeApplyResult` calls `eggRouteNotify`; `EGG-HOOK route` in index.html). A pending or estimate result also fires, so the egg can cancel.
- `getRoute(id)`: `{ id, name, source, path, visible }` or null if the item is gone.
- `lookupRoad([lat,lng], [lat,lng])`: Promise of the road `[[lat,lng]]` or null. Never saved, never touches the saved-route cache or the failure breaker; honours "Look up road routes online", offline and the paused breaker; spaced by the app's own request gap.
The egg also needs Leaflet (`L`) and the app's CSS variables (`--surface`, `--text`, `--border-hi`, `--accent` ...) for its panel. If any of these is missing it returns quietly.

## Code map
`CAR-PURE` slice (testable with node): `carClampPx`, `carWidthPx`, `carSceneSeconds`, `carDist`, `carPath`, `carPointAt`, `carCrossPoint`, `carOffsetLL`.
Below it: styles (`.ce-*`), `mkCar` / `sizeCar` / `drive` / `wreck` / `boom`, `findCross`, `play`, `tick`, timers (`arm`, `attempt`, `onRouteChange` handler), the panel, `window.CarEgg` (`toggle/open/close/isOpen`, `debug` for tests: `setDelay(ms)`, `scene()`, `pending()`, `zoom()`, `setZoom(z)`, `prefs`).
Origin: adapted from the standalone "cars crash" page the owner supplied (sprites, crash and explosion unchanged); the sizing, 30 s trigger, host hooks and panel are new.

## Tests (tests zip)
`test-cars-pure.js`, `test-cars-host.py` (timing rules on a fake host), `test-cars-real.py` (the real app: route made in the UI, fake OSRM, drive, crash, clear, constant size across zoom, slider, Esc), `test-eggs-optional.py` (app boots and works with every egg folder missing).
