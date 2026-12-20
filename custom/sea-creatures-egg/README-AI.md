# sea-creatures-egg/ (AI notes)
Optional, always-on "easter egg": the Tasmania old-map look drawn over the live Leaflet map. Loaded by `loadSeaCreaturesMap` in index.html; embedded in the single file as `data-embedded="sea-creatures-egg.js"`.
- `sea-creatures-egg.js` - the plug-in. `sea-creatures-assets.js` (10 MB, optional, NOT embedded) sits in this folder, or next to the single file.
- Frame = `#sc-frame` (pointer-events none, z-index 901) holding one SVG, redrawn by `drawFrame()` (ported from tasmania-map.html; reads the config object from `cfg()`).
- Images (sea monsters, ships, cherubs) are `L.imageOverlay`s with `interactive:false` in pane `sceggMon`. Never make them interactive.
- Random rules live in `BRD_POOL` / `PE_POOL` (border: never none or engraved; paper edge: photo edges only) and `chShuffle()` (one random cherub per corner). A saved manual choice wins over "random".
- Off when: setting off, zoom > "Hide when zoomed in beyond" (default 10), the whole view is inside the paper, or free 3D. Layers are removed then.
- Ocean for image placement: OpenFreeMap vector tiles, remembered in localStorage (`ae.scegg.ocean.v1`) only when every tile loaded; otherwise an approximate island.
- Settings panel `#sc-panel` (class `egg-slot`) is opened from the Easter eggs list (see the EGG-HOOK hub in index.html) or `window.SeaCreaturesMap.open()`. Settings key `ae.scegg.v1`.
- Left out of the standalone map on purpose: the old-map ocean overlay, ocean labels, image dragging/editing, the Tasmania-only view lock.
