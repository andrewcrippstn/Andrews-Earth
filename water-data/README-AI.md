# Water data plug-in (optional) - READ BEFORE EDITING

One file: `water-data.js`. Not an easter egg, but the same kind of optional plug-in: the app runs normally without it (the loader `loadWater` in `index.html`
logs one info line, `AE_EGG_HOST.isWater` returns null, the two Settings rows are not shown, the dinosaurs just have no water test). `?egg=0` disables it.
The single-file build embeds it (`tools/build-single.py`, step 2d).

## What it does
- **Request** (constant `WATER_REQUEST`, copied from the owner's `water-request-ofm.txt`): OpenFreeMap vector tiles, zoom 8, view W 143.64075 S -43.63608 E 149.73816 N -40.62646 = **20 tiles** (x 230..234, y 159..162).
  Step 1 `GET https://tiles.openfreemap.org/planet` (TileJSON; its `tiles[0]` template holds the current version folder, e.g. `20261122_124456_pt`), step 2 the 20 `.pbf` tiles, 4 at a time.
- **Once, in the background** shortly after the page loads (idle callback, 2.5 to 6 s). Raw tiles are kept in IndexedDB database `ae-water`, store `kv`: keys `tile:8/x/y` (ArrayBuffer) and `meta` `{ template, version, fetchedAt, zoom, bbox, tiles }`.
  Next page loads read IndexedDB and fetch NOTHING. Only missing tiles are fetched; a 404 on a stored template re-reads the index once. Offline: waits for the next load. Settings > Map display > "Fetch water data again" clears and refetches.
- **Decodes** the `water` layer with its own protobuf / MVT reader (no libraries; checked against `@mapbox/vector-tile` in `tests/test-water-pure.js`). `groupPolygons`: the first ring decides which winding is outer.
  (Pitfall found while writing it: `st.p += pbfVarint(st)` reads `st.p` BEFORE the call advances it. Always `const l = pbfVarint(st); st.p += l`.)
- **`AEWater.isWater(lat, lng)`** -> `true` water | `false` land | `null` no tile stored for that place (outside the 20 tiles, or not loaded yet). Tile lookup + bbox + point-in-polygon (holes respected), cached by position.
  Zoom 8 water is generalised (kilometres): good for sea and big lakes, not for rivers or small ponds. To get finer water later, add a second, finer request (a tile list per zoom) and look up the finest tile available; keep the same `isWater` contract.
- **`AEWater.show(on)`** draws the stored water over the map for verification: blue fill, outline, each tile clipped to itself (no doubled seams), dashed tile border and its `z/x/y` label (red dashed + "(missing)" if a tile is not stored). Own pane `aeWater` (z 350, no pointer events). The setting is `FLAGS.showWater`; `applyWaterFlag()` applies it once the script has loaded.

## Host side (index.html)
`loadWater` (loader hook), `AE_EGG_HOST.isWater(lat,lng)`, `FLAGS.showWater`, Settings rows "Show water data on the map" + "Fetch water data again" (only when `window.AEWater` exists; found by the Settings search automatically; synonyms in `SS_KEYWORDS`).
Users so far: `dino-egg/dino-ae-ui.js` `eggWalkable` (water = not walkable, then the HGT elevation test). Any new egg should ask `AE_EGG_HOST.isWater` and treat `null` as "unknown, allow".

## Tests (tests zip)
`test-water-pure.js` (decoder vs the official reader on tiles encoded by vt-pbf, URL list equals the request file, lookups vs the source polygons), `test-water-real.py` (real app, faked OpenFreeMap: one fetch of 1 index + 20 tiles, IndexedDB contents, no refetch after reload, Settings toggle draws blue and leaves land clear, dinosaur walkability, app fine without the plug-in).
