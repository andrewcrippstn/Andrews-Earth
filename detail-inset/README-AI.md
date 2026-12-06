# detail-inset/ (optional plug-in, v1.14.0)

One file, `detail-inset.js`, built from the **map-detail-inset** skill (second version, with the zoom-animation fallback). The app must run without it (`?detail=0` disables it).
Needs `window.AE_EGG_HOST` members: `map`, `mapAreaEl`, `showToast`, `getDetails()`, `createDetail(latlngs, name)`, `persist()`, `getBaseTiles()` (incl. `attribution`). Public: `window.DetailInset.debug`.

## Data model (important)
A detail is an ordinary **polygon item** in the Places list: `node.type === 'polygon'`, `meta.points` = the 4 corners [NW, NE, SE, SW], `meta.color`, `meta.lineThickness`, and **`meta.detail`** = `{letter, show, hdrText?, showHdr, hdrSize, showRectHdr, rectHdrText?, rectHdrSize, fillOpacity, conn, cone, coneOpacity, arrows, effect, joinLine, box:{x,y,w,h}}`. So visibility, folders, rename, delete, saving, KML export and the 3D view's polygon outlines all work with no new host code. The host's own polygon layer is made invisible and non-interactive (`opacity 0`, `interactive false`; the app draws polygons on a canvas, so CSS cannot hide it); this file draws the real rectangle (pane `dtRect`), 8 handles (`dtHand`), the connector SVG (`dtConn`, below the overlays), and the enlarged box. `syncInstances()` (every 350 ms) fills defaults IN PLACE (other code holds a reference to `meta.detail`; replacing the object lost panel edits once), creates/destroys instances, and creates the box and inset map only while the node is visible, `meta.detail.show` is on, its rectangle intersects the map view and the view is not free 3D.

## Skill rules implemented
One source of truth = the rectangle's lat/lng bounds; sizes are compared in projected pixels (`px()`); resizing the rectangle resizes the box with the same shape and the box's top-left stays; resizing the box (any of 8 handles) keeps the rectangle's centre and shape (`mag` captured per gesture); box and rectangle aspect stay equal when the header is hidden or the outline changes (`matchAspect`, `captureMag`). Connectors = outer tangents of the convex hull of rectangle + box (box corners inset by half the outline); hidden when the shapes overlap (separating-axis test); styles none / two lines / closest corners / closest side centres; optional cone (even-odd path) and arrowheads. The inset map is a second Leaflet map (`zoomSnap 0`, no animations, no interaction) using the same tile source as the main map (`getBaseTiles()`, so it follows the base-map choice; WMS/Esri base maps fall back to the satellite source) and `fitBounds` of the rectangle.
Panel (1.14.1): `#dt-panel` is styled with the host's CSS variables and `static-heading`, same width and place as the inspector (`--inspector-w`), header = detail name + x close button, "Reset" button. It is still this plug-in's own panel: the host's real inspector was not in the project zip, so it is NOT yet routed through it. The skill's "Map properties" table, shown for the selected detail (click its rectangle or box), minus Basemap (the host owns it), plus the Return effect and temporary-line settings; Colour and Outline thickness are stored in the item's `meta.color` / `meta.lineThickness`.

## Zoom animation
The main map keeps its zoom animation. On `zoomstart` all connectors are hidden; on `zoomend` `reveal()` plays the return effect (default grow out + fade, 450 ms ease-out cubic; alternatives grow in, fade only, none) with a temporary joining line between the growing tips (setting, default on); cone and arrowheads appear only when the effect ends; any gesture cancels it. With animation off (the 3D plug-in's flat mode) no `zoomstart` fires and the code is harmless.

## Rotated 2D map (earth3d.js rotates #map)
All geometry is done in **screen space** (`cpToScreen`: container point -> screen through the rotation; `screenToLayer`: back through `map.mouseEventToContainerPoint`, which earth3d overrides). The small rectangle turns with the map (it is attached to the ground), the enlarged box is a page element and stays north-up and upright, the inset always shows the same area. Pointer moves are converted with the same function, so dragging and resizing the rectangle work at any angle. earth3d does not start map panning on `.dt-rect`, and the Detail tool button has `data-no-north` so it does not turn the map to north.

## Tool
`#tool-detail` is inserted after `#tool-polygon`. Drag a rectangle (Esc or another tool cancels). New details are named Detail A, B, C ... with app name labels off (`labelVisible:false`). The box starts at (80,60)+offset, below the app's tools (z-index 480 < 500).

## Known limits
The enlarged map shows only the base map (not your placemarks/paths). Hidden in free 3D. Each visible detail is a full Leaflet map: no hard cap, but many at once costs CPU (3 insets: about 36 ms per panned frame in a software-rendered test browser; unmeasured on real hardware). Selecting a detail from the Places list does not open the panel (click its rectangle or box). Boxes are not clamped when the window shrinks except for a minimum visible corner.


## 1.14.1 changes
- Tool icon: inline SVG, a square with a magnifying glass over its bottom-right corner (`.dt-toolicon`).
- The enlarged map has no attribution control (the main map's one stays). Tiles are created with `attribution:''`.
- The enlarged map shows the same places as the main map: `syncObjects()` (350 ms loop) copies the host layers (`getPlaces()` entries now carry `layer`; polylines, polygons, circles, markers with their icons and tooltips) into `inst.og`, rebuilt when a signature changes. Without a `layer` it draws from the data. Detail rectangles themselves are left out.
