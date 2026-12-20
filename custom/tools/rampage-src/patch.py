import base64, re, sys
src = open('/home/claude/work/src.html', encoding='utf-8').read()
block = open('/home/claude/work/gruff_block.js', encoding='utf-8').read() + open('/home/claude/work/stick_block.js', encoding='utf-8').read() + open('/home/claude/work/common_block.js', encoding='utf-8').read()
glb = base64.b64encode(open('/home/claude/test/gruff_small.glb','rb').read()).decode()
glb2 = base64.b64encode(open('/home/claude/test/stick_small.glb','rb').read()).decode()

def rep(old, new, count=1):
    global src
    n = src.count(old)
    assert n == count, f'expected {count} match(es), found {n} for: {old[:90]!r}'
    src = src.replace(old, new)

# 1. embedded model data, right after the witch data
m = re.search(r'(<script type="text/plain" id="witchData">[^<]*</script>\n)', src)
assert m
src = src.replace(m.group(1), m.group(1) + '<script type="text/plain" id="gruffData">' + glb + '</script>\n', 1)

# 2. defaults
rep("wTrample: true, focus: 'dragon'\n};", "wTrample: true, focus: 'dragon',\n  gruff: true, gH: 30, gSpeed: 10, gRange: 6, gRate: 1, gBlast: 1, gPrickle: true, gSlam: true, gCharge: true, gTrample: true\n};")

# 3. actor object + focus
rep("wit.g.visible = false; scene.add(wit.g); wit.headB = () => wit.bones[2]; mon.headB = () => mon.bones[bIdx.head];",
    "wit.g.visible = false; scene.add(wit.g); wit.headB = () => wit.bones[2]; mon.headB = () => mon.bones[bIdx.head];\n"
    "const gr = { g: new T3.Group(), mesh: null, bones: [], rest: [], loc: [], H: S.gH, x: 0, y: 0, z: 0, hdg: 0, v: 0, phase: 0, walkAmt: 0, atk: null, target: null, cd: { prickle: 3, slam: 3, charge: 9 }, mode: 'walk', ready: false, lastStep: [0, 0], headYaw: 0, think: 0, vt: 0, povF: .27, povUp: .17 };\n"
    "gr.g.visible = false; scene.add(gr.g); gr.headB = () => gr.bones[2];")
rep("const FOC = () => (S.focus === 'witch' && S.witch && wit.ready && !(world && world.lab)) ? wit : mon;",
    "const FOC = () => { if (world && world.lab) return mon; if (S.focus === 'witch' && S.witch && wit.ready) return wit; if (S.focus === 'gruffalo' && S.gruff && gr.ready) return gr; return mon };")

# 4. witch avoids the Gruffalo's target too
rep("if (b.st !== 0 || b === avoid) continue; const dx = b.cx - wit.x", "if (b.st !== 0 || b === avoid || b === gr.target || b.gpz) continue; const dx = b.cx - wit.x")

# 5. remove the old focus helpers (replaced in the Gruffalo block)
rep("function updateFocusBtn() { if (focusBtn) focusBtn.innerHTML = 'Follow: ' + (S.focus === 'witch' ? 'Witch' : 'Dragon') + '<small>T</small>' }\n", "")
old_tf = re.search(r"function toggleFocus\(\) \{ if \(!S\.witch \|\| !wit\.ready\).*\n", src)
assert old_tf
src = src.replace(old_tf.group(0), "", 1)

# 6. the Gruffalo block goes in front of the flame emission section
rep("/* ============================================================ flame emission */", block + "/* ============================================================ flame emission */")

# 7. settings
rep("{ k: 'focus', t: 'sel', l: 'Camera follows', o: ['dragon', 'witch'], on: focusChanged }]],",
    "{ k: 'focus', t: 'sel', l: 'Camera follows', o: ['dragon', 'witch', 'gruffalo'], on: focusChanged }]],\n"
    "  ['Gruffalo', [\n"
    "    { k: 'gruff', t: 'chk', l: 'Gruffalo in the scene', on: gruffApply },\n"
    "    { k: 'gH', t: 'rng', l: 'Height (m)', min: 8, max: 140, step: 1, on: () => setGrH(S.gH) }, { k: 'gSpeed', t: 'rng', l: 'Walk speed m/s', min: 2, max: 40, step: 1 },\n"
    "    { k: 'gRange', t: 'rng', l: 'Prickle range (x his height)', min: 2, max: 10, step: .5 }, { k: 'gRate', t: 'rng', l: 'Attack rate', min: .3, max: 3, step: .1 }, { k: 'gBlast', t: 'rng', l: 'Slam / ram size', min: .4, max: 2.5, step: .05 },\n"
    "    { k: 'gPrickle', t: 'chk', l: 'Poison prickle volley' }, { k: 'gSlam', t: 'chk', l: 'Claw slam' }, { k: 'gCharge', t: 'chk', l: 'Tusk charge' }, { k: 'gTrample', t: 'chk', l: 'Tramples as he walks' }]],")
rep("d.open = name === 'Destruction' || name === 'Monster' || name === 'Witch';", "d.open = name === 'Destruction' || name === 'Monster' || name === 'Witch' || name === 'Gruffalo';")

# 8. cinematic shot mapping (two places)
rep("ball: 'head', rain: 'crane' }", "ball: 'head', rain: 'crane', prickle: 'crane', slam: 'low', charge: 'side' }", 2)

# 9. keys, start, reset, sim step
rep("else if (k === 'n') { mon.target = null; wit.target = null }", "else if (k === 'n') { mon.target = null; wit.target = null; gr.target = null }")
rep("mon.lastStep = [0, 0]; placeWitchStart();", "mon.lastStep = [0, 0]; placeWitchStart(); placeGruffStart();")
rep("SP.length = 0; spLight.intensity = 0;", "SP.length = 0; spLight.intensity = 0; resetQuills(); POI.length = 0;")
rep("monUpdate(dt); witchUpdate(dt); updateSpells(dt);", "monUpdate(dt); witchUpdate(dt); updateSpells(dt); gruffUpdate(dt); updateQuills(dt); updatePoison(dt);")

# 10. sounds
rep("  api.crack = (x, z) =>", 
"""  api.growl = (x, z) => { if (!on) return; const t = ac.currentTime, o = out(x, z, 1), o1 = ac.createOscillator(), f1 = ac.createBiquadFilter(), lfo = ac.createOscillator(), lg = ac.createGain(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(55, t); o1.frequency.linearRampToValueAtTime(82, t + .5); o1.frequency.linearRampToValueAtTime(48, t + 1.5); f1.type = 'lowpass'; f1.frequency.value = 420; f1.Q.value = 3; lfo.frequency.value = 17; lg.gain.value = 12; lfo.connect(lg); lg.connect(o1.frequency); o1.connect(f1); f1.connect(o);
    o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(1, t + .2); o.gain.setValueAtTime(1, t + .9); o.gain.exponentialRampToValueAtTime(.0001, t + 1.7); for (const n of [o1, lfo]) { n.start(t); n.stop(t + 1.8) } nz(x, z, 1.2, 'bandpass', 300, 200, .25, .2) };
  api.quill = (x, z) => { nz(x, z, .7, 'bandpass', 900, 3200, .5, .05, 1.5); tone(x, z, 'triangle', 220, 90, .5, .25, .01) };
  api.thunk = (x, z) => { tone(x, z, 'sine', 140, 50, .25, .45, .002); nz(x, z, .25, 'lowpass', 1800, 300, .4, .002) };
  api.crack = (x, z) =>""")

# 11. boot loader + debug handle
rep("catch (e) { console.error(e); toast('Witch failed to load: ' + e.message, 6000) }\n",
    "catch (e) { console.error(e); toast('Witch failed to load: ' + e.message, 6000) }\n"
    "  try {\n"
    "    const e3 = document.getElementById('gruffData'); if (e3 && e3.textContent.length > 100) { const bn = atob(e3.textContent.trim()), g8 = new Uint8Array(bn.length); for (let i = 0; i < bn.length; i++) g8[i] = bn.charCodeAt(i); await loadGruff(g8.buffer); e3.textContent = ''; setGrH(S.gH); placeGruffStart() }\n"
    "  } catch (e) { console.error(e); toast('Gruffalo failed to load: ' + e.message, 6000) }\n")
rep("window.__app = { wit, SP,", "window.__app = { gr, QL, POI, castPrickle, gruffPose, gruffSlam, gruffRam, placeGruffStart, wit, SP,")


# ---------------- stickman ----------------
src = src.replace('<script type="text/plain" id="gruffData">' + glb + '</script>\n', '<script type="text/plain" id="gruffData">' + glb + '</script>\n<script type="text/plain" id="stickData">' + glb2 + '</script>\n', 1)
assert 'id="stickData"' in src
rep("jawOn: 1", "jawOn: 0")
rep("gCharge: true, gTrample: true\n};", "gCharge: true, gTrample: true,\n  stick: true, kH: 28, kSpeed: 12, kRange: 5, kRate: 1, kBeam: 1, kLaser: true, kTrample: true\n};")
rep("gr.g.visible = false; scene.add(gr.g); gr.headB = () => gr.bones[2];",
    "gr.g.visible = false; scene.add(gr.g); gr.headB = () => gr.bones[2];\n"
    "const sk = { g: new T3.Group(), mesh: null, bones: [], rest: [], eye: [], spr: [], H: S.kH, x: 0, y: 0, z: 0, hdg: 0, v: 0, phase: 0, walkAmt: 0, atk: null, aim: null, target: null, cd: { laser: 3 }, mode: 'walk', ready: false, lastStep: [0, 0], headYaw: 0, think: 0, vt: 0, glow: 0, povF: .1, povUp: .1 };\n"
    "sk.g.visible = false; scene.add(sk.g); sk.headB = () => sk.bones[2];")
rep("if (S.focus === 'gruffalo' && S.gruff && gr.ready) return gr; return mon };", "if (S.focus === 'gruffalo' && S.gruff && gr.ready) return gr; if (S.focus === 'stickman' && S.stick && sk.ready) return sk; return mon };")
rep("b === avoid || b === gr.target || b.gpz) continue;", "b === avoid || b === gr.target || b === sk.target || b.gpz) continue;")
rep("o: ['dragon', 'witch', 'gruffalo'], on: focusChanged }", "o: ['dragon', 'witch', 'gruffalo', 'stickman'], on: focusChanged }")
rep("{ k: 'gTrample', t: 'chk', l: 'Tramples as he walks' }]],",
    "{ k: 'gTrample', t: 'chk', l: 'Tramples as he walks' }]],\n"
    "  ['Stickman', [\n"
    "    { k: 'stick', t: 'chk', l: 'Stickman in the scene', on: stickApply },\n"
    "    { k: 'kH', t: 'rng', l: 'Height (m)', min: 8, max: 140, step: 1, on: () => setSkH(S.kH) }, { k: 'kSpeed', t: 'rng', l: 'Walk speed m/s', min: 2, max: 40, step: 1 },\n"
    "    { k: 'kRange', t: 'rng', l: 'Laser range (x his height)', min: 2, max: 10, step: .5 }, { k: 'kRate', t: 'rng', l: 'Laser rate', min: .3, max: 3, step: .1 }, { k: 'kBeam', t: 'rng', l: 'Beam width', min: .3, max: 3, step: .1 },\n"
    "    { k: 'kLaser', t: 'chk', l: 'Eye lasers' }, { k: 'kTrample', t: 'chk', l: 'Tramples as he walks' }]],")
rep("name === 'Witch' || name === 'Gruffalo';", "name === 'Witch' || name === 'Gruffalo' || name === 'Stickman';")
rep("prickle: 'crane', slam: 'low', charge: 'side' }", "prickle: 'crane', slam: 'low', charge: 'side', laser: 'head' }", 2)
rep("wit.target = null; gr.target = null }", "wit.target = null; gr.target = null; sk.target = null }")
rep("placeWitchStart(); placeGruffStart();", "placeWitchStart(); placeGruffStart(); placeStickStart();")
rep("resetQuills(); POI.length = 0;\n", "resetQuills(); POI.length = 0; resetLaser();\n") if False else None
rep("SP.length = 0; spLight.intensity = 0; resetQuills(); POI.length = 0;", "SP.length = 0; spLight.intensity = 0; resetQuills(); POI.length = 0; resetLaser();")
rep("gruffUpdate(dt); updateQuills(dt); updatePoison(dt);", "gruffUpdate(dt); updateQuills(dt); updatePoison(dt); stickUpdate(dt);")
rep("  api.crack = (x, z) =>",
"""  api.laser = (x, z) => { if (!on) return; const t = ac.currentTime, o = out(x, z, 1), o1 = ac.createOscillator(), o2 = ac.createOscillator(), f1 = ac.createBiquadFilter(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(220, t); o1.frequency.exponentialRampToValueAtTime(1500, t + .6); o1.frequency.setValueAtTime(900, t + .65); o1.frequency.linearRampToValueAtTime(760, t + 2.5); o2.type = 'square'; o2.frequency.setValueAtTime(60, t); o2.frequency.setValueAtTime(95, t + .65);
    f1.type = 'bandpass'; f1.frequency.value = 1400; f1.Q.value = 2; o1.connect(f1); o2.connect(f1); f1.connect(o); o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(.35, t + .6); o.gain.linearRampToValueAtTime(.6, t + .75); o.gain.setValueAtTime(.6, t + 2.3); o.gain.exponentialRampToValueAtTime(.0001, t + 2.9); for (const n of [o1, o2]) { n.start(t); n.stop(t + 3) } nz(x, z, 2.2, 'bandpass', 2600, 2000, .3, .65) };
  api.crack = (x, z) =>""")
rep("  } catch (e) { console.error(e); toast('Gruffalo failed to load: ' + e.message, 6000) }\n",
    "  } catch (e) { console.error(e); toast('Gruffalo failed to load: ' + e.message, 6000) }\n"
    "  try {\n"
    "    const e4 = document.getElementById('stickData'); if (e4 && e4.textContent.length > 100) { const bn = atob(e4.textContent.trim()), g8 = new Uint8Array(bn.length); for (let i = 0; i < bn.length; i++) g8[i] = bn.charCodeAt(i); await loadStick(g8.buffer); e4.textContent = ''; setSkH(S.kH); placeStickStart() }\n"
    "  } catch (e) { console.error(e); toast('Stickman failed to load: ' + e.message, 6000) }\n")
rep("window.__app = { gr, QL,", "window.__app = { sk, LZ, startLaser, stickPose, placeStickStart, gr, QL,")

# ---------------- review fixes ----------------
rep("T camera follows dragon/witch", "T cycles the camera between actors")
rep("const avoid = mon.target, H = wit.H;", "const avoid = mon.target, H = wit.H;") if False else None
rep("b === avoid || b === gr.target || b === sk.target || b.gpz) continue; const dx = b.cx - wit.x", "claimed(b, wit)) continue; const dx = b.cx - wit.x")
rep("b === mon.target || b === wit.target || b === sk.target || b.gpz) continue; const dx = b.cx - gr.x", "claimed(b, gr)) continue; const dx = b.cx - gr.x")
rep("b === mon.target || b === wit.target || b === gr.target || b.gpz) continue; const dx = b.cx - sk.x", "claimed(b, sk)) continue; const dx = b.cx - sk.x")
rep("if (b && b.st === 0) { best = b; break } } }\n  if (!best) for (const b of B) {\n    if (b.st !== 0) continue;", "if (b && b.st === 0 && !claimed(b, mon)) { best = b; break } } }\n  if (!best) for (const b of B) {\n    if (b.st !== 0 || claimed(b, mon)) continue;")
rep("updateSunFollow(tv.set(_F.x, _F.y, _F.z))", "updateSunFollow(shadowCenter(_F))")
rep("const lastAtk = mon.atk;", "const lastAtk = mon.atk, lastAs = ACTORS.map(a => a.atk);")
rep("stickUpdate(dt); if (mon.atk && mon.atk !== lastAtk) cineEvent('attack', mon.atk.type);", "stickUpdate(dt); separate(wit); separate(gr); separate(sk); for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.atk && a.atk !== lastAs[i] && (a === mon || a === FOC())) cineEvent('attack', a.atk.type) }")
rep("function glowTex() { const c = document.createElement('canvas');", "let _glowTx = null; function glowTex() { if (_glowTx) return _glowTx; const c = document.createElement('canvas');")
rep("g.fillRect(0, 0, 64, 64); return new T3.CanvasTexture(c) }", "g.fillRect(0, 0, 64, 64); _glowTx = new T3.CanvasTexture(c); return _glowTx }")
rep("\n    { k: 'focus', t: 'sel', l: 'Camera follows', o: ['dragon', 'witch', 'gruffalo', 'stickman'], on: focusChanged }]],", "]],")
# sea level fix: ground y=0 is the city-centre elevation, so sea is at -EL0, not 0; user-adjustable offset
rep("const EL = (x, z) => {", "const seaY = () => HGT.length ? -EL0 * ELX : 0, seaOff = () => (typeof S !== 'undefined' && typeof S.seaLvl === 'number') ? S.seaLvl : -.05;\nconst EL = (x, z) => {")
rep("W = 420, WL = .3;", "W = 420, WL = seaY();")
rep("m.renderOrder = 2; m.frustumCulled = false; scene.add(m); NA.water = m;", "m.renderOrder = 2; m.frustumCulled = false; m.position.y = seaOff(); scene.add(m); NA.water = m;")
rep("D.position.set(x, .25 + Math.sin(NA.t * 1.3 + b.ph) * .12, z);", "D.position.set(x, seaY() + seaOff() + .05 + Math.sin(NA.t * 1.3 + b.ph) * .12, z);")
rep("water: true, boats: true,", "water: true, seaLvl: -.05, boats: true,")
rep("{ k: 'water', t: 'chk', l: 'Water (coast, rivers)', on: natureInit }", "{ k: 'water', t: 'chk', l: 'Water (coast, rivers)', on: natureInit }, { k: 'seaLvl', t: 'rng', l: 'Sea level (m, lower = less flooding)', min: -4, max: 3, step: .05, on: () => { if (NA.water) NA.water.position.y = seaOff() } }")
rep("  ['Witch', [\n", "  ['Actors', [\n    { k: 'focus', t: 'sel', l: 'Camera follows', o: ['dragon', 'witch', 'gruffalo', 'stickman'], on: focusChanged }]],\n  ['Witch', [\n")
rep("name === 'Gruffalo' || name === 'Stickman';", "name === 'Gruffalo' || name === 'Stickman' || name === 'Actors';")

# ---- Andrew's Earth egg: embed mode (hidden own UI) + message bridge
rep("</style>", "body.embed #panel,body.embed #hint,body.embed #camBar,body.embed #load{display:none!important}\n</style>")
_k = src.rindex('</script>')
src = src[:_k] + open('/home/claude/work/bridge_block.js', encoding='utf-8').read() + src[_k:]

open('/home/claude/work/Hobart_Rampage_gruff.html', 'w', encoding='utf-8').write(src)
print('ok', len(src))
