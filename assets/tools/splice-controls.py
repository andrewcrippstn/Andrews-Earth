#!/usr/bin/env python3
"""Replaces the 1.14.0 controls cluster of earth3d/earth3d.js with the controls of the 2D_and_3D_leaflet_controls skill.
   The skill's own code (cube, compass skins, sticks, zoom column, vtog) is extracted from the skill file and pasted unchanged
   except for the few listed substitutions (camera maths of the adapter). Run once on the 1.14.0 earth3d.js."""
import re, sys
skill = open(sys.argv[1], encoding='utf-8').read(); src = open(sys.argv[2], encoding='utf-8').read(); out = sys.argv[3]
def block(n):
    m = re.search(r'## S%d\..*?\n````\w*\n(.*?)\n````' % n, skill, re.S); assert m, n; return m.group(1)
def sub(t, old, new, label):
    assert t.count(old) == 1, (label, t.count(old)); return t.replace(old, new)
# ---- CSS: the skill's control rules, scoped to #e3d-cluster ----
css = block(1); rules = re.findall(r'([^{}]+)\{([^{}]*)\}', css)
DROP = ('button', ':focus', '.leaflet', '#map2d', '#c2d', '.ov', '.dial', '#main', '.bar button')
def mapsel(s):
    s = s.strip()
    if s.startswith(DROP) or s == '.zread' and False: return None
    if s == '#tr': return '#e3d-cluster'
    s = re.sub(r'#(vtog|pad|cmp)\b', r'#e3d-\1', s); s = s.replace('.e3d-btn', '#e3d-cmp')
    return '#e3d-cluster ' + s
keep = []
for sel, body in rules:
    ss = [mapsel(x) for x in sel.split(',')]; ss = [x for x in ss if x]
    if ss: keep.append(','.join(ss) + '{' + body + '}')
NEWCSS = '''#e3d-cluster{--card:var(--surface,#fff);--ink:var(--text-1,#1d2127);--line:var(--border,#d5d9df);--acc:var(--accent,#d9232e);--onacc:#fff;position:absolute;z-index:520;right:12px;top:calc(10px + env(safe-area-inset-top,0px))}
#e3d-cluster button{font:inherit;color:var(--ink);cursor:pointer}
''' + '\n'.join(keep) + '''
@media (max-height:780px){#e3d-cluster{transform:scale(.86);transform-origin:top right}}
@media (max-height:640px){#e3d-cluster{transform:scale(.7);transform-origin:top right}}
#e3d-cluster .e3d-btn{width:76px;height:76px}
'''
assert '`' not in NEWCSS and '${' not in NEWCSS
# ---- JS: verbatim skill code with a few listed substitutions ----
s2 = block(2); s2 = s2[s2.index('function createOrientationCube'):]
s3 = block(3); s4 = block(4)
s4 = sub(s4, "let ctlMode='cube',padSync=[];try{ctlMode=localStorage.getItem('ctlm2')||'cube'}catch(e){}if(!MODES.includes(ctlMode))ctlMode='cube';", "let ctlMode=PF.ctl||'cube',padSync=[];if(!MODES.includes(ctlMode))ctlMode='cube';", 'ctlMode')
a = s4.index("function setDist"); b = s4.index("function stick"); s4 = s4[:a] + "function setDist(d){goal.range=clamp(d,MIN_RANGE,MAX_RANGE);vel.x=vel.y=0;dirty=true}\nfunction north(){camMap.easeTo({bearing:0,duration:400})}\n" + s4[b:]
a = s4.index("let zMode='classic'"); b = s4.index("function zoomCol"); s4 = s4[:a] + s4[b:]
s4 = sub(s4, "Math.log(ctl.minDistance||3),HI=Math.log(ctl.maxDistance||8000)", "Math.log(MIN_RANGE),HI=Math.log(MAX_RANGE)", 'LOHI')
assert s4.count("Math.log(cam.position.distanceTo(ctl.target))") == 2; s4 = s4.replace("Math.log(cam.position.distanceTo(ctl.target))", "Math.log(goal.range)")   # frac(); the same expression sits in zoomTo, which is dropped below
a = s4.index("function zoomTo"); b = s4.index("function barPad"); s4 = s4[:a] + s4[b:]
s4 = sub(s4, "'rotate('+Math.atan2(cam.position.x-ctl.target.x,cam.position.z-ctl.target.z)+'rad)'", "'rotate('+(-cam.heading)+'rad)'", 'nbadge')
a = s4.index("function applyIn"); s4 = s4[:a]                      # applyIn is written below for this camera
s3 = sub(s3, "b.title=mode2D?'Back to the 3D view':'Show the rotatable 2D map'", "b.title=mode2D?'Switch to the 3D view':'Back to the 2D map'", 'x') if "b.title=mode2D" in s3 else s3
s6 = block(6); IC = re.search(r"const IC3=.*?;\nconst IC2=.*?;|const IC3='.*?',IC2='.*?';", s6, re.S); assert IC
rt = s6[s6.index('function refreshTog'):]; rt = rt[:rt.index('\n')]
rt = sub(rt, "b.title=mode2D?'Back to the 3D view':'Show the rotatable 2D map'", "b.title=mode2D?'Switch to the 3D view':'Back to the 2D map'", 'togtitle')
JS = r'''/* ---------- view controls: the "2D_and_3D_leaflet_controls" skill (cube, Orbit, Fly, compass skins, zoom column, 2D/3D button) ----------
   The pasted code is the skill's own; only the camera maths (camMap, setDist, north, applyIn) is written for this engine's camera. */
function makeControls() {
const $ = s => cluster.querySelector(s.replace(/#(cmp|pad|vtog)\b/g, '#e3d-$1'));
let PF = {}; try { PF = JSON.parse(localStorage.getItem('ae.e3d.ctl') || '{}') || {}; } catch (e) {}
const savePF = () => { try { localStorage.setItem('ae.e3d.ctl', JSON.stringify(PF)); } catch (e) {} };
let mode2D = true, lm = null;
lm = {   // the 2D map as the skill's compass and zoom column see it: bearing = how far the map is turned clockwise
    getBearing: () => ((bearing % 360) + 360) % 360, setBearing: d => { if (mode !== 'off') return; cancelAnimationFrame(rotAnim); setBearing(d); },
    getMinZoom: () => { const v = map.getMinZoom(); return isFinite(v) ? v : 0; }, getMaxZoom: () => { const v = map.getMaxZoom(); return isFinite(v) ? v : 19; },
    getZoom: () => map.getZoom(), setZoom: (z, o) => map.setZoom(z, o)
};
let cubeObj = null, easeId = 0;
const camMap = (() => { const Ls = new Set(); let lb = -1, lp = -1, lastAnchor = 0;   // the 3D camera in the shape the cube expects (bearing = the way the camera looks)
    const anchor = () => { const t = performance.now(); if (t - lastAnchor > 400) reanchor(); lastAnchor = t; };
    const api = {
        getBearing: () => ((cam.heading / D2R) % 360 + 360) % 360, getPitch: () => cam.pitch / D2R, getMaxPitch: () => 1.5 / D2R,
        setBearing(b) { easeId++; anchor(); cam.heading = goal.heading = b * D2R; vel.x = vel.y = 0; dirty = true; },
        setPitch(p) { easeId++; anchor(); cam.pitch = goal.pitch = clamp(p * D2R, 0.0005, 1.5); dirty = true; },
        easeTo(o) { easeId++; reanchor(); lastAnchor = 0; if (o.bearing !== undefined) goal.heading = cam.heading + angDiff(cam.heading, o.bearing * D2R); if (o.pitch !== undefined) goal.pitch = clamp(o.pitch * D2R, 0.0005, 1.5); dirty = true; },
        on(t, f) { if (t === 'move') Ls.add(f); }, off(t, f) { Ls.delete(f); },
        tick() { if (!Ls.size) return; const b = api.getBearing(), p = api.getPitch(); if (Math.abs(b - lb) > .01 || Math.abs(p - lp) > .01) { lb = b; lp = p; Ls.forEach(f => f()); } }
    }; return api; })();
''' + s2 + '\n' + s3 + '\n' + s4 + r'''
let zAcc = null, lookOn = false;
function applyIn(dt) {
    if (mode2D) { if (IN.zoom && mode !== 'free') { if (zAcc == null) zAcc = map.getZoom(); zAcc = clamp(zAcc - IN.zoom * dt * 1.6, lm.getMinZoom(), lm.getMaxZoom()); map.setZoom(zAcc, { animate: false }); } else zAcc = null; return; }
    zAcc = null; if (mode !== 'free') return;
    const mv = IN.mx || IN.my, lk = IN.lx || IN.ly; if (!(mv || lk || IN.zoom)) { lookOn = false; return; }
    if (lk && !lookOn) reanchor(); lookOn = !!lk;                         // turn and tilt about the ground under the screen centre
    if (mv) { vel.x = vel.y = 0; const fe = Math.sin(goal.heading), fn = Math.cos(goal.heading), sp = Math.max(10, goal.range) * .9 * dt / W.k; goal.tx += (fe * IN.my + fn * IN.mx) * sp; goal.ty += (fn * IN.my - fe * IN.mx) * sp; goal.th = groundMerc(goal.tx, goal.ty); }
    if (lk) {
        if (ctlMode === 'drone') {                                            // Fly: the camera stays where it is, the view turns, the look-at point follows
            const h0 = goal.heading, p0 = goal.pitch, r = goal.range, px = wx(goal.tx) - Math.sin(h0) * r * Math.sin(p0), pz = wz(goal.ty) + Math.cos(h0) * r * Math.sin(p0), py = goal.th * W.ex + r * Math.cos(p0);
            const h = h0 + IN.lx * 1.4 * dt, p = clamp(p0 + IN.ly * .9 * dt, Math.PI - 3.05, Math.PI - 1.65);
            goal.heading = h; goal.pitch = p; goal.tx = m2wx(px + Math.sin(h) * r * Math.sin(p)); goal.ty = m2wz(pz - Math.cos(h) * r * Math.sin(p)); goal.th = (py - r * Math.cos(p)) / W.ex;
        } else { goal.heading += IN.lx * 1.6 * dt; goal.pitch = clamp(goal.pitch - IN.ly * dt, .08, 1.5); }   // Orbit
    }
    if (IN.zoom) goal.range = clamp(goal.range * Math.exp(IN.zoom * dt * 1.3), MIN_RANGE, MAX_RANGE);
    dirty = true;
}
''' + IC.group(0) + '\n' + rt + r'''
const setMode2D = m => { mode2D = m; refreshTog(); buildPad(); const c = $('#cmp'); if (c) c.hidden = mode !== 'off'; };
function setPref(k, v) { PF[k] = v; savePF(); if (k === 'ctl') { ctlMode = MODES.includes(v) ? v : 'cube'; buildPad(); } else if (k === 'tog') refreshTog(); else { mountCompass(); } }
return { PF, setMode2D, setPref, refreshTog, buildPad, mountCompass, cmpUpdate, applyIn, tick: () => { camMap.tick(); syncPad(); }, CSK, CMODES, MODES, NAMES };
}
var C = null;
C = makeControls();
{ const tg = cluster.querySelector('#e3d-vtog'); tg.addEventListener('click', () => { if (mode === 'off') enter(); else leave(); }); }
C.refreshTog(); C.mountCompass(); C.buildPad();
{ let last = performance.now(); (function ctlLoop(now) { requestAnimationFrame(ctlLoop); const dt = Math.min(.05, (now - last) / 1000); last = now; try { C.applyIn(dt); C.tick(); } catch (e) { console.warn('[earth3d] controls', e); } })(last); }
'''
# ---- splice into earth3d.js ----
t = src
a = t.index('#e3d-cluster{position:absolute;top:12px'); b = t.index('#e3d-hud{position')
keepInsp = '.map-area.inspector-open #e3d-cluster{right:calc(var(--inspector-w) + 12px)}\n'
t = t[:a] + NEWCSS + keepInsp + t[b:]
a = t.index("const COMPASS_SVG = `"); b = t.index("mapAreaEl.appendChild(cluster);")
t = t[:a] + 'cluster.innerHTML = `<button type="button" id="e3d-vtog" class="vt"></button><button type="button" id="e3d-cmp" class="e3d-btn" aria-label="Compass"></button><div id="e3d-pad"></div>`;\n' + t[b:]
t = sub(t, "const toggleBtn = cluster.querySelector('#e3d-toggle'), compassBtn = cluster.querySelector('#e3d-compass'), needleEl = compassBtn.querySelector('.needle');\nlet ptrHud", "let ptrHud", 'consts')
a = t.index("toggleBtn.addEventListener('click'"); e = "compassBtn.addEventListener('pointerup', compassUp); compassBtn.addEventListener('pointercancel', () => { cDrag = null; });"
b = t.index(e) + len(e); t = t[:a] + JS + t[b:]
a = t.index("    toggleBtn.textContent = mode === 'off'"); b = t.index("    if (placeGroup) placeGroup.visible = mode === 'free' && P.places;\n}")
t = t[:a] + "    if (C) C.setMode2D(mode !== 'free');\n" + t[b:]
a = t.index("let lastNeedle = 99;"); b = t.index("let hudLast")
t = t[:a] + "let lastNeedle = -999;\nfunction updateCompass() {\n    if (!C) return; const deg = mode === 'off' ? ((bearing % 360) + 360) % 360 : 0;\n    if (Math.abs(deg - lastNeedle) > 0.05) { C.cmpUpdate(deg); lastNeedle = deg; }\n}\n" + t[b:]
# ---- settings rows in the 3D tab ----
sett = r'''    host.appendChild(el('<div class="static-heading">Controls</div>'));
    const pick = (label, key, list, def) => { const r = el(`<div class="e3d-row"><label>${label}</label><select>${list.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>`), s = r.querySelector('select'); s.value = C.PF[key] || def; s.addEventListener('change', () => { C.setPref(key, s.value); lastNeedle = -999; updateCompass(); }); host.appendChild(r); };
    pick('3D controls', 'ctl', C.MODES.map(m => [m, C.NAMES[m]]), 'cube'); pick('Compass', 'compass', C.CSK, 'classic'); pick('Compass type', 'cmode', [['needle', 'Needle turns'], ['dial', 'Dial turns']], 'needle'); pick('2D / 3D button', 'tog', [['icon', 'Icon'], ['text', 'Text']], 'icon');
'''
t = sub(t, "    host.appendChild(el('<div class=\"static-heading\">Moving around</div>'));", sett + "    host.appendChild(el('<div class=\"static-heading\">Moving around</div>'));", 'settings')
t = sub(t, "<tr><td>Compass</td><td>Drag the ring to rotate (2D and 3D), click for north</td></tr>", "<tr><td>Compass (2D)</td><td>Drag the ring to rotate the map, click for north</td></tr><tr><td>View cube, Orbit, Fly</td><td>The 3D controls (choose them above)</td></tr>", 'help')
open(out, 'w', encoding='utf-8').write(t); print('written', out, len(t))
