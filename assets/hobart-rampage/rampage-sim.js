/* =====================================================================================================
   hobart-rampage/rampage-sim.js  -  the Hobart Rampage simulation, running inside Andrew's Earth
   Zog the dragon, the witch, the Gruffalo and the stickman, ported from the old standalone engine (rampage-engine.html).
   They walk on the app's own terrain and flatten the buildings that are already loaded (Earth3D.buildings: damage 1 then 2).
   3D view: the characters are three.js skinned meshes in a group added through Earth3D.overlay. 2D view: a canvas over the Leaflet map.
   Local frame (metres): x east, z south, y up, origin = the launch point; the group is moved and scaled onto the globe every frame.
   Needs three.js r128 + GLTFLoader (loaded on first launch by hobart-rampage.js). Nothing here runs until RampageSim.start().
   ===================================================================================================== */
window.RampageSimInit = function () {
'use strict';
if (window.RampageSim) return window.RampageSim;
const T3 = window.THREE;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const wrapA = a => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a };
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) };
const hash1 = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n) };
const rnd = Math.random, rr = (a, b) => a + (b - a) * Math.random();
const store = { get: (k, d) => d, set() { } };
const H = { say() { }, hud() { }, over() { } };                 // callbacks set by RampageSim.start()
const $ = () => ({ textContent: '', classList: { add() { }, remove() { } } });
let slowT = 0, started = false, E3 = null, HOST = null, ORG = null, LI = .0025;
const world = { lab: false }, studio = { on: false, move: '' };
const camera = { position: new T3.Vector3() }, tv = new T3.Vector3();
const lastMon = new T3.Vector3();
function toast() { }
const cineEvent = () => { }, updateHUD = () => H.hud(), loadPaint = () => { }, mouthSplit = () => { }, studioAfterRebuild = () => { };
const camDir = { x: 0, z: -1 }, _cd = new T3.Vector3();   // listener heading for stereo panning
/* ============================================================ SOUND: fully procedural WebAudio (off by default; Settings > Sound) */
const sfx = (() => {
  let ac = null, master = null, nb = null, on = false, cont = null, scrT = 0, _f = new T3.Vector3();
  const api = {};
  const noiseBuf = () => { if (nb) return nb; const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = (l + .02 * w) / 1.02; d[i] = w * .6 + l * 2 } return nb = b };
  const noise = (loop) => { const s = ac.createBufferSource(); s.buffer = noiseBuf(); s.loop = !!loop; return s };
  const spatial = (x, z) => { if (x === undefined) return { g: 1, p: 0 }; _f.set(camDir.x, 0, camDir.z); const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz, camera.position.y * .3), rx = -_f.z, rz = _f.x; return { g: 1 / (1 + d / (mon.H * 3.5)), p: clamp((dx * rx + dz * rz) / (d + 1), -1, 1) } };
  const out = (x, z, gain) => { const sp = spatial(x, z), g = ac.createGain(); g.gain.value = gain * sp.g; const p = ac.createStereoPanner ? ac.createStereoPanner() : null; if (p) { p.pan.value = sp.p; g.connect(p); p.connect(master) } else g.connect(master); return g };
  const env = (g, t0, a, peak, d) => { g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(.0001, t0 + a + d) };
  const nz = (x, z, dur, type, f0, f1, peak, atk = .01, q = 1) => { if (!on) return; const t = ac.currentTime, s = noise(), f = ac.createBiquadFilter(), o = out(x, z, 1); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); s.connect(f); f.connect(o); env(o, t, atk, peak, dur); s.start(t); s.stop(t + dur + .1) };
  const tone = (x, z, type, f0, f1, dur, peak, atk = .01) => { if (!on) return; const t = ac.currentTime, osc = ac.createOscillator(), o = out(x, z, 1); osc.type = type; osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t + dur); osc.connect(o); env(o, t, atk, peak, dur); osc.start(t); osc.stop(t + dur + .1) };
  api.enable = v => {
    on = !!v; if (on) { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch (e) { on = false; return } master = ac.createGain(); master.gain.value = S.volume; const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination); cont = {};
        const mk = (type, f, q) => { const s = noise(true), fl = ac.createBiquadFilter(), g = ac.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(); return { g, fl } };
        cont.wind = mk('lowpass', 380); cont.fire = mk('lowpass', 1400); cont.fireHi = mk('highpass', 4000) }
      ac.resume && ac.resume(); master.gain.value = S.volume } else if (ac) { master.gain.value = 0 }
  };
  api.vol = () => { if (master && on) master.gain.value = S.volume };
  api.step = (x, z) => { if (!on) return; tone(x, z, 'sine', 62, 28, .5, .9, .004); nz(x, z, .35, 'lowpass', 320, 70, .8, .004) };
  api.stomp = (x, z) => { if (!on) return; tone(x, z, 'sine', 70, 24, 1.1, 1, .004); nz(x, z, .9, 'lowpass', 500, 60, 1, .004); nz(x, z, .5, 'highpass', 3000, 1500, .2, .002) };
  api.whoosh = (x, z, dur = .7) => nz(x, z, dur, 'bandpass', 300, 1800, .5, dur * .4, 1.2);
  api.roar = (x, z) => { if (!on) return; const t = ac.currentTime, o = out(x, z, 1), o1 = ac.createOscillator(), o2 = ac.createOscillator(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), lfo = ac.createOscillator(), lg = ac.createGain(), s = noise(), nf = ac.createBiquadFilter(), ng = ac.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; for (const [o, k] of [[o1, 1], [o2, .5]]) { o.frequency.setValueAtTime(70 * k, t); o.frequency.linearRampToValueAtTime(150 * k, t + .5); o.frequency.linearRampToValueAtTime(95 * k, t + 1.6); o.frequency.linearRampToValueAtTime(50 * k, t + 2.6) }
    f1.type = 'bandpass'; f1.frequency.value = 650; f1.Q.value = 2.5; f2.type = 'bandpass'; f2.frequency.value = 1300; f2.Q.value = 3; lfo.frequency.value = 22; lg.gain.value = 22; lfo.connect(lg); lg.connect(o1.frequency); o1.connect(f1); o2.connect(f2); f1.connect(o); f2.connect(o); nf.type = 'bandpass'; nf.frequency.value = 1000; ng.gain.value = .35; s.connect(nf); nf.connect(ng); ng.connect(o);
    o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(1.4, t + .25); o.gain.setValueAtTime(1.4, t + 1.5); o.gain.exponentialRampToValueAtTime(.0001, t + 2.8); for (const n of [o1, o2, lfo, s]) { n.start(t); n.stop(t + 3) } };
  api.collapse = (x, z, h) => { if (!on) return; const k = clamp(h / 60, .3, 1.6); nz(x, z, 2.8 * k + .8, 'lowpass', 1100, 90, 1.1 * k, .08); tone(x, z, 'sine', 48, 20, 2.2, .9 * k, .05); nz(x, z, 1.2, 'highpass', 2500, 800, .35 * k, .02); setTimeout(() => on && nz(x, z, 1.8, 'lowpass', 500, 80, .6 * k, .3), 700) };
  api.cast = (x, z) => { if (!on) return; tone(x, z, 'triangle', 380, 1500, .55, .22, .08); nz(x, z, .7, 'bandpass', 900, 3500, .3, .25, 2) };
  api.zap = (x, z) => { nz(x, z, .5, 'bandpass', 2500, 500, .4, .01, 1.5); tone(x, z, 'sawtooth', 900, 200, .4, .15, .005) };
  api.growl = (x, z) => { if (!on) return; const t = ac.currentTime, o = out(x, z, 1), o1 = ac.createOscillator(), f1 = ac.createBiquadFilter(), lfo = ac.createOscillator(), lg = ac.createGain(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(55, t); o1.frequency.linearRampToValueAtTime(82, t + .5); o1.frequency.linearRampToValueAtTime(48, t + 1.5); f1.type = 'lowpass'; f1.frequency.value = 420; f1.Q.value = 3; lfo.frequency.value = 17; lg.gain.value = 12; lfo.connect(lg); lg.connect(o1.frequency); o1.connect(f1); f1.connect(o);
    o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(1, t + .2); o.gain.setValueAtTime(1, t + .9); o.gain.exponentialRampToValueAtTime(.0001, t + 1.7); for (const n of [o1, lfo]) { n.start(t); n.stop(t + 1.8) } nz(x, z, 1.2, 'bandpass', 300, 200, .25, .2) };
  api.quill = (x, z) => { nz(x, z, .7, 'bandpass', 900, 3200, .5, .05, 1.5); tone(x, z, 'triangle', 220, 90, .5, .25, .01) };
  api.thunk = (x, z) => { tone(x, z, 'sine', 140, 50, .25, .45, .002); nz(x, z, .25, 'lowpass', 1800, 300, .4, .002) };
  api.laser = (x, z) => { if (!on) return; const t = ac.currentTime, o = out(x, z, 1), o1 = ac.createOscillator(), o2 = ac.createOscillator(), f1 = ac.createBiquadFilter(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(220, t); o1.frequency.exponentialRampToValueAtTime(1500, t + .6); o1.frequency.setValueAtTime(900, t + .65); o1.frequency.linearRampToValueAtTime(760, t + 2.5); o2.type = 'square'; o2.frequency.setValueAtTime(60, t); o2.frequency.setValueAtTime(95, t + .65);
    f1.type = 'bandpass'; f1.frequency.value = 1400; f1.Q.value = 2; o1.connect(f1); o2.connect(f1); f1.connect(o); o.gain.setValueAtTime(.0001, t); o.gain.linearRampToValueAtTime(.35, t + .6); o.gain.linearRampToValueAtTime(.6, t + .75); o.gain.setValueAtTime(.6, t + 2.3); o.gain.exponentialRampToValueAtTime(.0001, t + 2.9); for (const n of [o1, o2]) { n.start(t); n.stop(t + 3) } nz(x, z, 2.2, 'bandpass', 2600, 2000, .3, .65) };
  api.crack = (x, z) => nz(x, z, .35, 'bandpass', 1800, 500, .45, .002, 2);
  api.crunch = (x, z) => { nz(x, z, .35, 'bandpass', 2200, 400, .6, .002, 3); tone(x, z, 'square', 160, 40, .25, .2, .002) };
  api.boom = (x, z, k = 1) => { nz(x, z, 1.4, 'lowpass', 1500, 100, 1.2 * k, .005); tone(x, z, 'sine', 90, 25, 1, 1 * k, .003) };
  api.scream = (x, z) => { if (!on) return; const f = rr(700, 1300); tone(x, z, 'sawtooth', f, f * rr(.7, 1.4), rr(.35, .8), .12, .05) };
  api.missile = (x, z) => nz(x, z, 1.6, 'bandpass', 600, 2500, .6, .3, .8);
  api.jet = (x, z) => { nz(x, z, 5, 'bandpass', 400, 1600, .8, 1.5, .5); nz(x, z, 5, 'lowpass', 300, 120, .8, 1.2) };
  api.update = dt => {
    if (!on || !ac) return; const t = ac.currentTime; const set = (n, v, tc = .3) => { n.g.gain.setTargetAtTime(v, t, tc) };
    set(cont.wind, .09); set(cont.fire, FLAME && FLAME.on ? .5 : 0, .08); set(cont.fireHi, FLAME && FLAME.on ? .12 : 0, .08);
  };
  return api;
})();

const agentsEvent = () => { }, agentsBlast = () => { }, agentsStomp = () => { };
const saveS = () => { };
const DEF = {
  tod: 'sunset', sunElev: 7, sunAz: 262, basemap: 'satellite', shadows: '2048', bloom: true, bloomStr: 0.6, exposure: 1.0, fogD: 1, pr: '1.5', skyClouds: 0.7,
  detail: 'medium', chunkScale: 1, dust: 1, fireAmt: 1, collapseT: 1, glass: true, chain: true, slowmo: true, impulse: 1,
  mH: 40, mSpeed: 16, streets: true, streetLights: true, traffic: false, people: false, emergency: false, trees: true, water: true, seaLvl: -.05, boats: true, landmarks: true, sound: false, volume: .7, autoPerf: true, trafficAmt: 1, peopleAmt: 1, agentReact: true, monReact: true, strategy: 'nearest', auto: true, aStomp: true, aTail: true, aSwipe: true, aFire: true, trample: true, atkRate: 1.6,
  cam: 'free', zog: true, chaseD: 2.3, chaseH: 0.5, fov: 50, shake: 1, orbitSpd: 0.12, shotLen: 8, followFree: true,
  simSpeed: 1, autoRestart: true,
  witch: true, wH: 24, wSpeed: 9, wRange: 5, wRate: 1, wBlast: 1, wBall: true, wRain: true, wTrample: true, focus: 'dragon',
  gruff: true, gH: 30, gSpeed: 10, gRange: 6, gRate: 1, gBlast: 1, gPrickle: true, gSlam: true, gCharge: true, gTrample: true,
  stick: true, kH: 28, kSpeed: 12, kRange: 5, kRate: 1, kBeam: 1, kLaser: true, kTrample: true
};
const S = Object.assign({}, DEF);
const DETAIL = { low: { chunk: .35, max: 9000, part: .45, glass: 1500 }, medium: { chunk: 1, max: 20000, part: 1, glass: 5000 }, high: { chunk: 2.2, max: 34000, part: 1.8, glass: 9000 } };
const det = () => DETAIL[S.detail] || DETAIL.medium;

/* ---------- the group that lives in the app's three.js scene ---------- */
const scene = new T3.Group(); scene.name = 'rampage';
const flashLights = []; for (let i = 0; i < 6; i++) { const l = new T3.PointLight(0xff8a30, 0, 320, 1.6); l.userData = { t: 0, dur: 1, i0: 0, y: 0 }; scene.add(l); flashLights.push(l) }

/* ---------- ground height: the app's terrain, cached on a 8 m grid, relative to the origin ---------- */
const GC = new Map(), GS = 8;
function elev(lat, lng) { try { const v = HOST.getElevation(lat, lng); return v == null || !(v === v) ? 0 : v } catch (e) { return 0 } }
function groundRaw(ix, iz) {
  const k = ix * 40009 + iz; let v = GC.get(k);
  if (v === undefined) { v = elev(ORG.lat - iz * GS / ORG.KY, ORG.lng + ix * GS / ORG.KX) - ORG.g0; GC.set(k, v); if (GC.size > 90000) GC.clear() }
  return v;
}
function EL(x, z) {
  if (!ORG) return 0; const fx = x / GS, fz = z / GS, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, w = fz - iz;
  return lerp(lerp(groundRaw(ix, iz), groundRaw(ix + 1, iz), u), lerp(groundRaw(ix, iz + 1), groundRaw(ix + 1, iz + 1), u), w);
}

/* ---------- buildings: the ones the app already has, as the engine's building objects ---------- */
const city = { B: [], grid: new Map(), CELL: 48, destroyed: 0, total: 0, dirty: false };
const WALLC = ['#cbb9a0', '#bfae96', '#d8cfc2', '#b4a48e', '#a8998c', '#c7a98a', '#9d9a94', '#d9d2c3', '#b9b0a6', '#c8bba8', '#a5a29b', '#e0d9cd', '#b28b6b', '#8f8a84'].map(h => new T3.Color(h).convertSRGBToLinear()), ROOFC = ['#6e3a2c', '#4b4e54', '#7b7f85', '#8f3524', '#3e5a4a', '#5d5750', '#a0502f', '#2f3236'].map(h => new T3.Color(h).convertSRGBToLinear());   // same palette and hashes as the map's Detailed buildings (Earth3D), so the debris matches the walls
function loadBuildings(radiusM, maxN) {
  city.B = []; city.grid = new Map(); city.destroyed = 0; const list = E3.buildings.near(ORG.lat, ORG.lng, radiusM) || [], out = [];
  for (const q of list) {
    const n = q.pts.length / 2; if (n < 3) continue; const p = []; for (let k = 0; k < n; k++) p.push([(q.pts[k * 2 + 1] - ORG.lng) * ORG.KX, -(q.pts[k * 2] - ORG.lat) * ORG.KY]);
    if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop(); if (p.length < 3) continue;
    let a2 = 0, cx = 0, cz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; a2 += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]) }
    const area = Math.abs(a2) / 2; if (area < 9) continue; cx /= p.length; cz /= p.length; const r = hash1(q.i * .37 + 1.3), h = clamp(q.h || 6, 2.4, 260);
    const wc = WALLC[Math.floor(r * 997) % WALLC.length].clone().multiplyScalar(.9 + .2 * hash1(q.i)), rc = ROOFC[Math.floor(hash1(q.i * 1.9) * 997) % ROOFC.length].clone();
    out.push({ pts: p, area, cx, cz, h, wc, rc, name: q.name || '', type: 'yes', dist: Math.hypot(cx, cz), rad: Math.max(x1 - x0, z1 - z0) / 2 + 1, flat: false, id: q.i, ai: q.i, dm0: q.dmg | 0 });
  }
  out.sort((a, b) => a.dist - b.dist); if (out.length > maxN) out.length = maxN;
  for (const b of out) { let mg = 1e9; for (const q of b.pts) mg = Math.min(mg, EL(q[0], q[1])); b.base = mg - .3; b.cy = EL(b.cx, b.cz) }
  city.B = out; resetBuildingState(); return out.length;
}
function resetBuildingState() {
  city.grid = new Map(); city.destroyed = 0;
  city.B.forEach((b, i) => {
    b.i = i; b.st = b.dm0 === 2 ? 3 : 0; b.p = b.st === 3 ? 1 : 0; b.burn = 0; b.t = 0; b.delay = 0; b.dur = 3; b.lean = 0; b.leanA = 0; b.emitted = 0; b.fx = null; b.ruinT = 0; b.imp = null; b.fireT = 0; b.dm = b.dm0 | 0; b.th = b.h; b.started = false; b.inBurn = false; b.gpz = 0; b.pois = 0;
    if (b.st === 3) city.destroyed++;
    const C = city.CELL, g0 = Math.floor((b.cx - b.rad) / C), g1 = Math.floor((b.cx + b.rad) / C), h0 = Math.floor((b.cz - b.rad) / C), h1 = Math.floor((b.cz + b.rad) / C);
    for (let gx = g0; gx <= g1; gx++) for (let gz = h0; gz <= h1; gz++) { const k = gx + ',' + gz; let a = city.grid.get(k); if (!a) { a = []; city.grid.set(k, a) } a.push(i) }
  });
  city.total = city.B.length; pend.clear();
}
function queryB(x, z, r, cb) {
  const C = city.CELL, seen = new Set();
  for (let gx = Math.floor((x - r) / C); gx <= Math.floor((x + r) / C); gx++)for (let gz = Math.floor((z - r) / C); gz <= Math.floor((z + r) / C); gz++) {
    const a = city.grid.get(gx + ',' + gz); if (!a) continue;
    for (const i of a) { if (seen.has(i)) continue; seen.add(i); const b = city.B[i]; const d = Math.hypot(b.cx - x, b.cz - z); if (d < r + b.rad) cb(b, d) }
  }
}
/* the app draws damage level 1 (damaged) when a building starts to fall or burns hard, 2 (ruin) when it is down; batched so the map re-meshes a few times a second, not per building */
const pend = new Set();
/* the engine's collapse / burn animation runs in the map's own building shader: every frame a building is changing its state goes to Earth3D.buildings.state (nothing is re-meshed) */
function pushState(b) { try { E3.buildings.state(b.ai, b.p, b.burn, b.lean, b.leanA) } catch (e) { /* the map may have no buildings yet */ } }
function flushDamage() { }

/* ======================= ported engine code (rampage-engine.html), patched ======================= */
let _glowTx = null; function glowTex() { if (_glowTx) return _glowTx; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(.25, 'rgba(255,200,120,.6)'); r.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); _glowTx = new T3.CanvasTexture(c); return _glowTx }
const treesBlast = () => { };
/* ============================================================ rig definition */
const RIGD = {
  k: 3, rs: 1, yaw: 0,
  j: { // joint positions in "monster heights" (H). x>0 for paired joints (mirrored for the right side). Model faces +z, tail is -z.
    pelvis: [0, .25, -.01], spine: [0, .40, 0], chest: [0, .55, .02], neck: [0, .66, .05], head: [0, .74, .08], headTop: [0, .97, .08],
    shoulder: [.15, .57, 0], elbow: [.215, .43, .02], hand: [.255, .31, .045], handEnd: [.27, .24, .06],
    hip: [.085, .235, 0], knee: [.095, .125, .01], ankle: [.10, .045, 0], toe: [.10, .02, .08],
    tail0: [0, .22, -.10], tail1: [0, .19, -.27], tail2: [0, .145, -.46], tail3: [0, .10, -.64], tail4: [0, .065, -.80], jawP: [0, .72, .06], jawE: [0, .70, .22]
  },
  r: { pelvis: .12, spine: .12, chest: .14, neck: .07, head: .14, shoulder: .06, elbow: .05, hand: .05, hip: .065, knee: .06, ankle: .05, tail0: .07, tail1: .06, tail2: .05, tail3: .045, jaw: .05 },
  a: { stride: .55, swing: .34, lift: 1.0, arm: .45, tail: .45, sway: .07, bob: .008, head: .6, stomp: 1.15, swipe: 1.9, mouthY: .04, mouthZ: .17, flameLen: 1.0, armFix: 1, armX: .2, armSl: .3, armBl: .03, jawOn: 0, jawY: .725, jawTilt: .12, jawCurve: -.08, jawZ0: .2, jawBack: .04, jawLow: .1, jawX: .16, jawBl: .008, jawCut: 1, jawMax: .55, jawOpen: 0, jawPv: 0, jawFade: .03, flameY: -.04, flameZ: .2 }
};
const RIG = JSON.parse(JSON.stringify(RIGD));
const BONES = [
  { n: 'pelvis', p: null, a: 'pelvis', b: 'spine', r: 'pelvis' }, { n: 'spine', p: 'pelvis', a: 'spine', b: 'chest', r: 'spine' }, { n: 'chest', p: 'spine', a: 'chest', b: 'neck', r: 'chest' },
  { n: 'neck', p: 'chest', a: 'neck', b: 'head', r: 'neck' }, { n: 'head', p: 'neck', a: 'head', b: 'headTop', r: 'head' },
  { n: 'shL', p: 'chest', a: 'shoulder', b: 'elbow', r: 'shoulder', s: 1 }, { n: 'elL', p: 'shL', a: 'elbow', b: 'hand', r: 'elbow', s: 1 }, { n: 'haL', p: 'elL', a: 'hand', b: 'handEnd', r: 'hand', s: 1 },
  { n: 'shR', p: 'chest', a: 'shoulder', b: 'elbow', r: 'shoulder', s: -1 }, { n: 'elR', p: 'shR', a: 'elbow', b: 'hand', r: 'elbow', s: -1 }, { n: 'haR', p: 'elR', a: 'hand', b: 'handEnd', r: 'hand', s: -1 },
  { n: 'hipL', p: 'pelvis', a: 'hip', b: 'knee', r: 'hip', s: 1 }, { n: 'knL', p: 'hipL', a: 'knee', b: 'ankle', r: 'knee', s: 1 }, { n: 'anL', p: 'knL', a: 'ankle', b: 'toe', r: 'ankle', s: 1 },
  { n: 'hipR', p: 'pelvis', a: 'hip', b: 'knee', r: 'hip', s: -1 }, { n: 'knR', p: 'hipR', a: 'knee', b: 'ankle', r: 'knee', s: -1 }, { n: 'anR', p: 'knR', a: 'ankle', b: 'toe', r: 'ankle', s: -1 },
  { n: 'jaw', p: 'head', a: 'jawP', b: 'jawE', r: 'jaw', noAuto: 1 },
  { n: 't0', p: 'pelvis', a: 'tail0', b: 'tail1', r: 'tail0' }, { n: 't1', p: 't0', a: 'tail1', b: 'tail2', r: 'tail1' }, { n: 't2', p: 't1', a: 'tail2', b: 'tail3', r: 'tail2' }, { n: 't3', p: 't2', a: 'tail3', b: 'tail4', r: 'tail3' }
];
const bIdx = {}; BONES.forEach((b, i) => { bIdx[b.n] = i; if (/^(sh|el|ha)[LR]$/.test(b.n)) b.arm = 1 });
const bMirror = i => { const n = BONES[i].n, m = /L$/.test(n) && BONES[i].s ? n.slice(0, -1) + 'R' : /R$/.test(n) && BONES[i].s ? n.slice(0, -1) + 'L' : n; return bIdx[m] };
const jp = (name, s = 1) => { const j = RIG.j[name]; return [j[0] * s, j[1], j[2]] };

/* ============================================================ model loading + auto rig */
/* three r128 (the 3D view's build) only deforms a skinned mesh when its material has skinning = true; r129+ does it automatically, which is what the original engine ran on */
const skinMat = m => { if (m && m.skinning !== true) { m.skinning = true; m.needsUpdate = true } return m };
const mon = {
  g: new T3.Group(), mesh: null, bones: [], rest: [], H: S.mH, x: 0, z: 0, y: 0, hdg: 0, v: 0, phase: 0, walkAmt: 0, atk: null, target: null, cd: { stomp: 2, swipe: 3, tail: 8, fire: 5 }, side: 1, mode: 'walk', idleT: 0, dbg: null, joints: null, helper: null,
  wv: 'off', wsel: 'head', model: null, ready: false, lastStep: [0, 0], trauma: 0, dyBob: 0
};
scene.add(mon.g);
const wit = { g: new T3.Group(), mesh: null, bones: [], rest: [], H: S.wH, x: 0, y: 0, z: 0, hdg: 0, v: 0, phase: 0, walkAmt: 0, atk: null, target: null, cd: { ball: 2, rain: 9 }, mode: 'walk', ready: false, lastStep: [0, 0], headYaw: 0, glow: 0, flashK: 0, think: 0, vt: 0, tip: new T3.Vector3(), tipL: new T3.Vector3(), spr: null, povF: .2, povUp: .08 };
wit.g.visible = false; scene.add(wit.g); wit.headB = () => wit.bones[2]; mon.headB = () => mon.bones[bIdx.head];
const gr = { g: new T3.Group(), mesh: null, bones: [], rest: [], loc: [], H: S.gH, x: 0, y: 0, z: 0, hdg: 0, v: 0, phase: 0, walkAmt: 0, atk: null, target: null, cd: { prickle: 3, slam: 3, charge: 9 }, mode: 'walk', ready: false, lastStep: [0, 0], headYaw: 0, think: 0, vt: 0, povF: .27, povUp: .17 };
gr.g.visible = false; scene.add(gr.g); gr.headB = () => gr.bones[2];
const sk = { g: new T3.Group(), mesh: null, bones: [], rest: [], eye: [], spr: [], H: S.kH, x: 0, y: 0, z: 0, hdg: 0, v: 0, phase: 0, walkAmt: 0, atk: null, aim: null, target: null, cd: { laser: 3 }, mode: 'walk', ready: false, lastStep: [0, 0], headYaw: 0, think: 0, vt: 0, glow: 0, povF: .1, povUp: .1 };
sk.g.visible = false; scene.add(sk.g); sk.headB = () => sk.bones[2];
const FOC = () => { if (world && world.lab) return mon; if (S.focus === 'witch' && S.witch && wit.ready) return wit; if (S.focus === 'gruffalo' && S.gruff && gr.ready) return gr; if (S.focus === 'stickman' && S.stick && sk.ready) return sk; return (S.zog || !(wit.g.visible || gr.g.visible || sk.g.visible)) ? mon : (wit.g.visible ? wit : gr.g.visible ? gr : sk) };
let MD = null;
function loadModel(ab) {
  return new Promise((res, rej) => {
    new T3.GLTFLoader().parse(ab, '', g => {
      let mesh = null; g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o }); if (!mesh) return rej(new Error('No mesh found in the GLB'));
      mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld, ge = mesh.geometry, pa = ge.attributes.position, na = ge.attributes.normal, ua = ge.attributes.uv, n = pa.count;
      // r128 getX() returns the raw integer for quantised (KHR_mesh_quantization) attributes, so scale them back to 0..1 ourselves
      const uvK = ua && ua.normalized ? 1 / ({ Uint8Array: 255, Uint16Array: 65535, Int8Array: 127, Int16Array: 32767 }[ua.array.constructor.name] || 1) : 1;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2), v = new T3.Vector3(), nm = new T3.Matrix3().getNormalMatrix(M);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
        if (na) { v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z }
        if (ua) { UV[i * 2] = ua.getX(i) * uvK; UV[i * 2 + 1] = ua.getY(i) * uvK }
      }
      const F = ge.index ? Uint32Array.from(ge.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      // normalise: facing +z, feet at y=0, body centred, height 1
      const bb = () => { let a = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const x = P[i * 3 + k]; if (x < a[k]) a[k] = x; if (x > a[k + 3]) a[k + 3] = x } return a };
      let b = bb(), cz = 0; for (let i = 0; i < n; i++) cz += P[i * 3 + 2]; cz /= n;
      const front = cz - (b[2] + b[5]) / 2 >= 0 ? 1 : -1;
      if (front < 0) for (let i = 0; i < n; i++) { P[i * 3] = -P[i * 3]; P[i * 3 + 2] = -P[i * 3 + 2]; N[i * 3] = -N[i * 3]; N[i * 3 + 2] = -N[i * 3 + 2] }
      b = bb(); cz = 0; for (let i = 0; i < n; i++) cz += P[i * 3 + 2]; cz /= n; const H0 = b[4] - b[1], cx = (b[0] + b[3]) / 2, sc = 1 / H0;
      for (let i = 0; i < n; i++) { P[i * 3] = (P[i * 3] - cx) * sc; P[i * 3 + 1] = (P[i * 3 + 1] - b[1]) * sc; P[i * 3 + 2] = (P[i * 3 + 2] - cz) * sc }
      b = bb(); MD = { n, P, N, UV, F, n0: n, P0: P, N0: N, UV0: UV, F0: F, jawV: null, src: null, jb: null, mat, info: `verts ${n}, flipped ${front < 0}, size x ${(b[3] - b[0]).toFixed(2)} y ${(b[4] - b[1]).toFixed(2)} z ${(b[5] - b[2]).toFixed(2)} (in heights)` };
      mat.side = T3.DoubleSide; mat.envMapIntensity = .8; mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n if(!gl_FrontFacing) diffuseColor.rgb = vec3(.34,.05,.06);') }; mat.needsUpdate = true; res(MD);
    }, rej);
  });
}
function computeWeights() {
  if (MD.wCache) { const c = MD.wCache; MD.wCache = null; MD.wHit = true; return c }
  const n = MD.n, P = MD.P, nb = BONES.length, k = RIG.k, rs = RIG.rs, AA = RIG.a, JI = bIdx.jaw, NS = 6;
  const A = new Float32Array(nb * 3), D = new Float32Array(nb * 3), IL = new Float32Array(nb), IR = new Float32Array(nb);
  BONES.forEach((b, i) => { const a = jp(b.a, b.s || 1), c = jp(b.b, b.s || 1); A.set(a, i * 3); const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; D.set(d, i * 3); IL[i] = 1 / Math.max(1e-6, d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); IR[i] = 1 / Math.max(.005, RIG.r[b.r] * rs) });
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), ki = Math.round(k) === k;
  const wi = new Array(NS).fill(0), wv = new Array(NS).fill(0), jw = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2]; wv.fill(0); wi.fill(0);
    for (let i = 0; i < nb; i++) {
      if (BONES[i].noAuto) continue;
      const i3 = i * 3, ax = A[i3], ay = A[i3 + 1], az = A[i3 + 2], dx = D[i3], dy = D[i3 + 1], dz = D[i3 + 2];
      let t = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) * IL[i]; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - ax - dx * t, ey = py - ay - dy * t, ez = pz - az - dz * t, d = Math.sqrt(ex * ex + ey * ey + ez * ez) * IR[i];
      const w = 1 / (1e-5 + (ki ? (k === 2 ? d * d : k === 3 ? d * d * d : k === 4 ? d * d * d * d : Math.pow(d, k)) : Math.pow(d, k)));
      if (w > wv[NS - 1]) { let j = NS - 1; while (j > 0 && w > wv[j - 1]) { wv[j] = wv[j - 1]; wi[j] = wi[j - 1]; j-- } wv[j] = w; wi[j] = i }
    }
    let tot = 0; for (let j = 0; j < NS; j++) tot += wv[j]; for (let j = 0; j < NS; j++) wv[j] /= tot;
    // arm / torso separation: arm bones only count outside a vertical "armpit" plane
    if (AA.armFix > 0) { let lost = 0, torso = -1; for (let j = 0; j < NS; j++) { const bn = BONES[wi[j]]; if (wv[j] > 0 && bn.arm) { const xc = AA.armX + AA.armSl * Math.max(0, .57 - py), g = sstep(xc - AA.armBl, xc + AA.armBl, px * bn.s), nw = wv[j] * ((1 - AA.armFix) + AA.armFix * g); lost += wv[j] - nw; wv[j] = nw } else if (wv[j] > 0 && torso < 0 && /^(chest|spine|pelvis)$/.test(bn.n)) torso = j }
      if (lost > 0) { if (torso >= 0) wv[torso] += lost; else { let q = 0; for (let j = 0; j < NS; j++) if (wv[j] > wv[q]) q = j; if (wv[q] < .02) { wi[NS - 1] = bIdx.chest; wv[NS - 1] = lost } else wv[q] += lost } } }
    // jaw: weight from an adjustable curved cut surface
    let wj = 0;
    if (MD.jawV) wj = MD.jawV[v] ? sstep(MD.jb.yb, MD.jb.yb + AA.jawFade, py) * sstep(MD.jb.zb, MD.jb.zb + AA.jawFade, pz) : 0;
    else if (AA.jawOn) { const yl = AA.jawY + AA.jawTilt * (pz - AA.jawZ0) * -1 - AA.jawCurve * px * px * 10, bl = AA.jawBl, ins = yl - py;
      wj = sstep(-bl, bl, ins) * sstep(AA.jawBack - bl, AA.jawBack + bl, pz) * sstep(-AA.jawLow - .02, -AA.jawLow, -ins) * (1 - sstep(AA.jawX - .02, AA.jawX, Math.abs(px))) * 1;
      wj = sstep(0, 1, wj) }
    jw[v] = wj;
    // merge jaw + pick best 4
    const ent = []; for (let j = 0; j < NS; j++) if (wv[j] > 0) ent.push([wi[j], wv[j] * (1 - wj)]); if (wj > 0) ent.push([JI, wj]);
    ent.sort((a, b) => b[1] - a[1]); let sum = 0; const m = Math.min(4, ent.length); for (let j = 0; j < m; j++) sum += ent[j][1];
    for (let j = 0; j < 4; j++) { si[v * 4 + j] = j < m ? ent[j][0] : 0; sw[v * 4 + j] = j < m ? ent[j][1] / sum : 0 }
  }
  if (MD.paint) for (const [v, e] of MD.paint) { for (let j = 0; j < 4; j++) { si[v * 4 + j] = e[j]; sw[v * 4 + j] = e[4 + j] } }
  return { si, sw };
}
function weightColors(si, sw) {
  const n = MD.n, col = new Float32Array(n * 3), c = new T3.Color(), sel = bIdx[mon.wsel] ?? 0;
  for (let v = 0; v < n; v++) {
    if (mon.wv === 'bone') { let w = 0; for (let j = 0; j < 4; j++) if (si[v * 4 + j] === sel) w = sw[v * 4 + j]; c.setHSL((1 - w) * .66, 1, .18 + .4 * w); }
    else { c.setHSL((si[v * 4] * 0.618) % 1, .85, .35 + .3 * sw[v * 4]); }
    col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
  }
  return col;
}
function buildRig() {
  if (!MD) return; const t0 = performance.now(); 
  if (mon.mesh) { mon.g.remove(mon.mesh); mon.mesh.geometry.dispose(); mon.mesh = null }
  if (mon.helper) { scene.remove(mon.helper); mon.helper.geometry.dispose(); mon.helper = null }
  const n = MD.n, P = new Float32Array(MD.P), N = new Float32Array(MD.N), ya = RIG.yaw * Math.PI / 180;
  if (ya) { const c = Math.cos(ya), s = Math.sin(ya); for (let i = 0; i < n; i++) { for (const A of [P, N]) { const x = A[i * 3], z = A[i * 3 + 2]; A[i * 3] = x * c + z * s; A[i * 3 + 2] = -x * s + z * c } } }
  
  const tw = performance.now(); const { si, sw } = computeWeights(); try { console.debug('[rampage] dragon skin weights ' + Math.round(performance.now() - tw) + ' ms' + (MD.wCache ? ' (cached)' : '')) } catch (e) { }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(P, 3)); g.setAttribute('normal', new T3.BufferAttribute(N, 3)); g.setAttribute('uv', new T3.BufferAttribute(MD.UV, 2));
  g.setIndex(new T3.BufferAttribute(MD.F, 1)); g.setAttribute('skinIndex', new T3.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T3.BufferAttribute(sw, 4)); g.setAttribute('color', new T3.BufferAttribute(weightColors(si, sw), 3));
  mon.si = si; mon.sw = sw;
  // mouth seam: drop triangles that straddle the jaw cut so the mouth can open
  let F = MD.F; mon.cutTris = 0;
  if (RIG.a.jawOn && RIG.a.jawCut && !MD.jawV) { const JI = bIdx.jaw, jv = new Uint8Array(n); for (let v = 0; v < n; v++) { let w = 0; for (let j = 0; j < 4; j++) if (si[v * 4 + j] === JI) w += sw[v * 4 + j]; jv[v] = w > .5 ? 1 : 0 }
    const keep = new Uint32Array(MD.F.length); let c = 0; for (let t = 0; t < MD.F.length; t += 3) { const a = MD.F[t], b = MD.F[t + 1], d = MD.F[t + 2]; if (jv[a] === jv[b] && jv[b] === jv[d]) { keep[c++] = a; keep[c++] = b; keep[c++] = d } else mon.cutTris++ } F = keep.subarray(0, c) }
  const gs = new T3.BufferGeometry(); for (const k in g.attributes) gs.setAttribute(k, g.attributes[k]); gs.setIndex(new T3.BufferAttribute(F, 1));
  const bones = BONES.map(b => { const o = new T3.Bone(); o.name = b.n; return o }); mon.rest = [];
  BONES.forEach((def, i) => { const q = jp(def.a, def.s || 1); mon.rest[i] = q; if (def.p) { const pp = mon.rest[bIdx[def.p]]; bones[i].position.set(q[0] - pp[0], q[1] - pp[1], q[2] - pp[2]); bones[bIdx[def.p]].add(bones[i]) } else bones[i].position.set(q[0], q[1], q[2]) });
  const skel = new T3.Skeleton(bones), mesh = new T3.SkinnedMesh(gs, skinMat(MD.mat)); mesh.add(bones[0]); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mon.g.add(mesh); mon.g.updateMatrixWorld(true); mesh.bind(skel);
  if (mon.ghost) { mon.g.remove(mon.ghost); mon.pick && mon.g.remove(mon.pick) }
  mon.ghost = new T3.Mesh(g, mon.ghostMat = mon.ghostMat || new T3.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: .22, depthWrite: false, side: T3.DoubleSide })); mon.ghost.visible = !!mon.showGhost; mon.ghost.renderOrder = 5; mon.g.add(mon.ghost);
  mon.pick = new T3.Mesh(g, new T3.MeshBasicMaterial({ side: T3.DoubleSide })); mon.pick.visible = false; mon.g.add(mon.pick);
  const tg = new T3.Mesh(new T3.SphereGeometry(1, 16, 12), mon.tongueMat = mon.tongueMat || new T3.MeshStandardMaterial({ color: 0xd9506a, roughness: .55 })); tg.scale.set(.034, .011, .075); tg.position.set(0, -.008, .09); tg.visible = !!RIG.a.jawOn; bones[bIdx.jaw].add(tg);
  mon.mesh = mesh; mon.bones = bones; mon.skel = skel; mon.baseMat = MD.mat;
  mon.dbg = mon.dbg || new T3.MeshBasicMaterial({ vertexColors: true });
  mon.helper = new T3.SkeletonHelper(mon.g); mon.helper.material.depthTest = false; mon.helper.material.transparent = true; mon.helper.renderOrder = 999; mon.helper.material.color.set(0x00ffcc); mon.helper.visible = !!mon.showJ; scene.add(mon.helper);
  if (mon.jmarks) mon.jmarks.forEach(m => m.parent && m.parent.remove(m)); mon.jmarks = bones.map((b, i) => { const m = new T3.Mesh(new T3.SphereGeometry(.009, 8, 6), new T3.MeshBasicMaterial({ color: i === bIdx[mon.wsel] ? 0xffff00 : 0xff3366, depthTest: false })); m.renderOrder = 1000; m.visible = !!mon.showJ; b.add(m); return m });
  setWeightView(mon.wv, mon.wsel); mon.ready = true;  mon.rigMs = Math.round(performance.now() - t0);
}
function setWeightView(mode, sel) {
  mon.wv = mode; if (sel) mon.wsel = sel; if (!mon.mesh) return;
  if (mode !== 'off') { const col = weightColors(mon.si, mon.sw); mon.mesh.geometry.attributes.color.array.set(col); mon.mesh.geometry.attributes.color.needsUpdate = true; mon.mesh.material = mon.dbg } else mon.mesh.material = mon.baseMat;
  if (mon.jmarks) mon.jmarks.forEach((m, i) => m.material.color.set(i === bIdx[mon.wsel] ? 0xffff00 : 0xff3366));
}
function showJoints(on) { mon.showJ = on; if (mon.helper) mon.helper.visible = on; if (mon.jmarks) mon.jmarks.forEach(m => m.visible = on) }
function setMonH(h) { mon.H = h; mon.g.scale.setScalar(h) }

/* ============================================================ animation (procedural) */
const poseA = new Float32Array(BONES.length * 3), eul = new T3.Euler(0, 0, 0, 'YZX');
const PS = (name, rx, ry, rz) => { const i = bIdx[name] * 3; poseA[i] += rx; poseA[i + 1] += ry; poseA[i + 2] += rz };
const rigTest = { mode: 'auto', u: 0, freeze: false, bone: 'head', rx: 0, ry: 0, rz: 0 };
const ATK = {
  stomp: { dur: 1.3, walk: .3, cd: 1.6 }, swipe: { dur: 1.3, walk: .4, cd: 2.2 }, tail: { dur: 2.1, walk: 0, cd: 5.5 }, fire: { dur: 3.6, walk: .15, cd: 7 }, roar: { dur: 3.6, walk: 0, cd: 0 }
};
function startAttack(type, extra) {
  const d = ATK[type]; mon.atk = Object.assign({ type, u: 0, dur: d.dur, hit: false, h0: mon.hdg, side: mon.side, env: 0, aimYaw: 0, aimPitch: 0, prev: null }, extra || {}); mon.side *= -1; mon.cd[type] = d.cd / (S.atkRate || 1) * rr(.85, 1.3);
  if (type === 'roar') sfx.roar(mon.x, mon.z); else if (type === 'swipe') setTimeout(() => sfx.whoosh(mon.x, mon.z, .6), 350); else if (type === 'tail') setTimeout(() => sfx.whoosh(mon.x, mon.z, 1.4), 300);
}
function attackPose(a, dt, live) {
  const A = RIG.a, u = a.u, H = mon.H; let env = 0;
  if (a.type === 'stomp') {
    const e1 = sstep(0, .45, u), s = sstep(.45, .56, u), r = sstep(.62, 1, u), lift = e1 * (1 - s), crunch = s * (1 - r), sf = a.side > 0 ? 'L' : 'R'; env = e1 * (1 - r);
    PS('hip' + sf, -A.stomp * lift, 0, a.side * .1 * lift); PS('kn' + sf, 1.3 * A.stomp * lift, 0, 0); PS('an' + sf, .5 * lift, 0, 0);
    PS('pelvis', -.12 * lift + .1 * crunch, 0, -a.side * .12 * lift); PS('chest', -.06 * lift + .14 * crunch, 0, 0); PS('neck', .1 * crunch - .05 * lift, 0, 0);
    PS('shL', 0, 0, .6 * (lift + crunch)); PS('shR', 0, 0, -.6 * (lift + crunch)); mon.dyBob -= .05 * crunch;
    if (live && !a.hit && u >= .56) { a.hit = true; evStomp(a) }
  } else if (a.type === 'swipe') {
    const e1 = sstep(0, .32, u), sw = sstep(.32, .55, u), r = sstep(.65, 1, u), raise = e1 * (1 - r), s = a.side, sf = s > 0 ? 'L' : 'R';
    const yaw = (-.9 * e1 * (1 - sw) + A.swipe * sw) * (1 - r); env = raise;
    PS('sh' + sf, 0, -s * yaw, s * 1.45 * raise); PS('el' + sf, -.2 * raise, 0, 0); PS('chest', 0, s * .35 * (yaw / A.swipe), 0); PS('pelvis', 0, s * .12 * (yaw / A.swipe), 0); PS('neck', 0, s * .1 * yaw, 0);
    a.bearing = s * (Math.PI / 2 - yaw);
    if (live) evSwipe(a, dt);
  } else if (a.type === 'tail') {
    const f = sstep(.1, .8, u), vel = Math.sin(Math.PI * clamp((u - .1) / .7, 0, 1)); env = sstep(0, .15, u) * (1 - sstep(.85, 1, u));
    for (let i = 0; i < 4; i++) PS('t' + i, -.22 * env, -.55 * vel * (i + 1) / 4 * Math.sign(1), 0);
    PS('pelvis', 0, 0, .16 * env); PS('shL', 0, 0, 1.0 * env); PS('shR', 0, 0, -1.0 * env); PS('chest', -.1 * env, 0, 0); PS('neck', -.12 * env, 0, 0);
    if (live) evTail(a, f, dt);
  } else if (a.type === 'fire') {
    const wind = sstep(0, .16, u), rec = sstep(.86, 1, u), blast = sstep(.16, .28, u) * (1 - rec); env = wind * (1 - rec);
    const sweep = .3 * Math.sin(clamp((u - .16) / .68, 0, 1) * TAU) * (u > .16 && u < .84 ? 1 : 0);
    const pitch = lerp(-.5, a.aimPitch, blast), yaw = clamp(a.aimYaw + sweep, -.9, .9) * wind;
    PS('chest', -.14 * env, 0, 0); PS('spine', -.06 * env, 0, 0); PS('pelvis', -.04 * env, 0, 0);
    PS('jaw', A.jawMax * (.25 * env + .75 * blast), 0, 0); PS('neck', pitch * .55 * env, yaw * .5, 0); PS('head', pitch * .45 * env, yaw * .5, 0);
    PS('shL', 0, 0, .4 * env); PS('shR', 0, 0, -.4 * env); for (let i = 0; i < 4; i++) PS('t' + i, -.1 * env, 0, 0);
    a.blast = blast; a.yawTot = yaw; if (live) evFire(a, dt);
  } else if (a.type === 'roar') {
    env = sstep(0, .2, u) * (1 - sstep(.85, 1, u)); const shake = Math.sin(u * 60) * .02 * env;
    PS('jaw', A.jawMax * env, 0, 0); PS('head', -.75 * env, shake, 0); PS('neck', -.3 * env, 0, 0); PS('chest', -.22 * env, 0, 0); PS('shL', 0, 0, 2.5 * env); PS('shR', 0, 0, -2.5 * env); PS('elL', -.4 * env, 0, 0); PS('elR', -.4 * env, 0, 0);
    for (let i = 0; i < 4; i++) PS('t' + i, -.2 * env, 0, 0); mon.dyBob += .01 * shake * 10;
    if (live && Math.sin(u * 40) > .98) addTrauma(.05);
  }
  a.env = env; return env;
}
function walkPose(ph, wamt, t) {
  const A = RIG.a; if (wamt < .001) return; const sL = Math.sin(ph);
  for (const s of [1, -1]) {
    const psi = ph + (s > 0 ? 0 : Math.PI), sn = Math.sin(psi), cs = Math.cos(psi), f = s > 0 ? 'L' : 'R', lift = Math.max(0, cs);
    const hip = -A.swing * sn * wamt - .22 * lift * A.lift * wamt, knee = (A.lift * .95 * lift + .05) * wamt;
    PS('hip' + f, hip, 0, s * .03 * wamt); PS('kn' + f, knee, 0, 0); PS('an' + f, -(hip + knee) * .85, 0, 0);
    PS('sh' + f, A.arm * sn * wamt, 0, s * .1 * wamt); PS('el' + f, -(.12 + .3 * Math.max(0, -sn)) * wamt, 0, 0);
  }
  const roll = A.sway * sL * wamt, yaw = .12 * Math.cos(ph) * wamt;
  PS('pelvis', .05 * wamt, yaw, roll); PS('chest', 0, -yaw * 1.7, -roll * .7); PS('neck', .04 * Math.cos(2 * ph) * wamt, yaw * .6 * A.head, 0); PS('head', 0, yaw * .5 * A.head, roll * .3);
  mon.dyBob += A.bob * Math.cos(2 * ph) * wamt;
  for (let i = 0; i < 4; i++) PS('t' + i, .05 * Math.sin(2 * ph - i) * wamt, A.tail * .5 * Math.sin(ph - .7 * i) * wamt * (.5 + .25 * i), 0);
}
function computePose(dt, live) {
  poseA.fill(0); mon.dyBob = 0; const t = simT;
  let wamt = mon.walkAmt, atk = mon.atk;
  if (!live && rigTest.mode !== 'auto') { // rig lab tests
    atk = null; const m = rigTest.mode;
    if (m === 'walk') { walkPose(rigTest.u * TAU, 1, t); }
    else if (m !== 'rest') { const tmp = { type: m, u: rigTest.u, dur: ATK[m].dur, hit: true, side: mon.side, aimYaw: 0, aimPitch: 0 }; attackPose(tmp, 0, false); }
  } else {
    PS('chest', .012 * Math.sin(t * 1.8), 0, 0); PS('head', .02 * Math.sin(t * 1.8 + 1), 0, 0);
    for (let i = 0; i < 4; i++) PS('t' + i, 0, .12 * Math.sin(t * .9 - i * .55) * (1 - wamt), 0);
    if (atk) { const env = attackPose(atk, dt, live); wamt *= 1 - env * (1 - ATK[atk.type].walk); }
    walkPose(mon.phase, wamt, t);
  }
  if (RIG.a.jawPv) PS('jaw', RIG.a.jawPv * RIG.a.jawMax, 0, 0);
  if (rigTest.bone && (rigTest.rx || rigTest.ry || rigTest.rz)) PS(rigTest.bone, rigTest.rx * Math.PI / 180, rigTest.ry * Math.PI / 180, rigTest.rz * Math.PI / 180);
  if (!mon.bones.length) return;
  for (let i = 0; i < BONES.length; i++) { eul.set(poseA[i * 3], poseA[i * 3 + 1], poseA[i * 3 + 2], 'YZX'); mon.bones[i].quaternion.setFromEuler(eul) }
  if (mon.lookP || mon.flinch) { const lp = mon.lookP || 0, fl = mon.flinch || 0; eul.set(-lp * .5 - fl * .25, 0, 0, 'YZX'); mon.bones[bIdx.neck].quaternion.multiply(Q1.setFromEuler(eul)); eul.set(-lp * .6 - fl * .3, 0, 0, 'YZX'); mon.bones[bIdx.head].quaternion.multiply(Q1.setFromEuler(eul)); eul.set(fl * -.18, 0, 0, 'YZX'); mon.bones[bIdx.chest].quaternion.multiply(Q1.setFromEuler(eul)) }
  if (mon.look) { const l = mon.look; eul.set(0, l * .4, 0, 'YZX'); const q = Q1.setFromEuler(eul); mon.bones[bIdx.neck].quaternion.multiply(q); eul.set(0, l * .5, 0, 'YZX'); mon.bones[bIdx.head].quaternion.multiply(Q1.setFromEuler(eul)) }
  mon.bones[0].position.y = mon.rest[0][1] + mon.dyBob;
}

/* ============================================================ monster brain */
const V3a = new T3.Vector3(), V3b = new T3.Vector3(), Q1 = new T3.Quaternion();
let simT = 0;
const fwd = () => [Math.sin(mon.hdg), Math.cos(mon.hdg)];
function aliveCount() { return city.total - city.destroyed }
function pickTarget() {
  const B = city.B; let best = null, bs = 1e18; const [fx, fz] = fwd();
  if (S.strategy === 'random') { for (let k = 0; k < 40; k++) { const b = B[Math.floor(Math.random() * B.length)]; if (b && b.st === 0 && !claimed(b, mon)) { best = b; break } } }
  if (!best) for (const b of B) {
    if (b.st !== 0 || claimed(b, mon)) continue; const dx = b.cx - mon.x, dz = b.cz - mon.z, d = Math.hypot(dx, dz); let s;
    if (S.strategy === 'towers') s = d - b.h * 9; else { const ang = Math.abs(wrapA(Math.atan2(dx, dz) - mon.hdg)); s = d * (1 + .5 * ang / Math.PI) }
    if (s < bs) { bs = s; best = b }
  }
  mon.target = best; return best;
}
function chooseAttack() {
  const H = mon.H, [fx, fz] = fwd(), opts = []; let st = 0, sw = 0, ta = 0, fi = 0, tall = 0, fax = 0, faz = 0, fay = 0;
  queryB(mon.x, mon.z, H * 1.2, (b, d) => {
    if (b.st !== 0) return; const w = 1 + b.h / 30, dx = b.cx - mon.x, dz = b.cz - mon.z, bear = Math.abs(wrapA(Math.atan2(dx, dz) - mon.hdg));
    const px = mon.x + fx * .14 * H, pz = mon.z + fz * .14 * H; if (Math.hypot(b.cx - px, b.cz - pz) < .43 * H + b.rad * .5) st += w;
    if (d > .1 * H && d < .8 * H && bear < .95) sw += w; if (d > .1 * H && d < 1.0 * H) ta += w;
    const al = dx * fx + dz * fz, perp = Math.abs(dx * fz - dz * fx); if (al > .25 * H && al < 1.05 * H && perp < .1 * H + al * .08) { fi += w; fax += w * b.cx; faz += w * b.cz; fay += w * (b.base + b.h * .6); if (b.h > .25 * H) tall += w }
  });
  const R = () => rr(.85, 1.25);
  if (S.aStomp && mon.cd.stomp <= 0 && st >= 1.3) opts.push(['stomp', st * 1.0 * R()]);
  if (S.aSwipe && mon.cd.swipe <= 0 && sw >= 1.6) opts.push(['swipe', sw * 1.15 * R()]);
  if (S.aTail && mon.cd.tail <= 0 && ta >= 5) opts.push(['tail', ta * .6 * R()]);
  if (S.aFire && mon.cd.fire <= 0 && fi >= 1.8) opts.push(['fire', (fi + tall * 2) * .85 * R(), [fax / fi, faz / fi, fay / fi]]);
  if (!opts.length) return null; opts.sort((a, b) => b[1] - a[1]); chooseAttack.aim = opts[0][2]; return opts[0][0];
}
let thinkT = 0;
const keys = {};
function monUpdate(dt) {
  const H = mon.H; if (!mon.ready) return;
  for (const k in mon.cd) mon.cd[k] -= dt;
  const atk = mon.atk; const manual = !S.auto;
  if (mon.mode === 'lab') { mon.walkAmt = 0; computePose(dt, false); placeMon(); return }
  if (mon.mode === 'victory') {
    mon.v *= Math.pow(.02, dt); mon.walkAmt = clamp(mon.v / 8, 0, 1);
    if (!mon.atk) startAttack('roar'); else { mon.atk.u += dt / mon.atk.dur; if (mon.atk.u >= 1) mon.atk = null }
    computePose(dt, true); placeMon(); return;
  }
  // ---- steering
  let tv = 0, turn = 0, aimT = null;
  if (manual) {
    tv = (keys.w ? 1 : keys.s ? -.4 : 0) * S.mSpeed; turn = (keys.a ? 1 : 0) - (keys.d ? 1 : 0);
  } else {
    if (!mon.target || mon.target.st !== 0) { if (!pickTarget()) { mon.mode = 'victory'; return } }
    const t = mon.target, dx = t.cx - mon.x, dz = t.cz - mon.z, dist = Math.hypot(dx, dz), da = wrapA(Math.atan2(dx, dz) - mon.hdg);
    turn = clamp(da * 2.2, -1, 1); tv = S.mSpeed * (1 - Math.min(Math.abs(da) / 1.3, .85)) * (dist < t.rad + .2 * H ? .5 : 1) * (1 + clamp((dist - 1.2 * H) / (3 * H), 0, .9)); aimT = t;
  }
  if (atk && atk.type !== 'roar') tv *= ATK[atk.type].walk + .0;
  mon.v = lerp(mon.v, tv, 1 - Math.exp(-dt * 2.2));
  if (!(atk && atk.type === 'tail')) mon.hdg += turn * dt * (atk ? .35 : .95) * (50 / Math.max(30, H) + .5);
  const [fx, fz] = fwd(); mon.x += fx * mon.v * dt; mon.z += fz * mon.v * dt;
  mon.phase += mon.v * dt / (RIG.a.stride * H) * TAU; mon.walkAmt = clamp(mon.v / (S.mSpeed * .5), 0, 1);
  // ---- attack state machine
  if (atk) {
    atk.u += dt / atk.dur;
    if (atk.type === 'tail') { const f = sstep(.1, .8, atk.u); const old = mon.hdg; mon.hdg = atk.h0 + TAU * f; atk.dh = mon.hdg - old }
    if (atk.type === 'fire' && (atk.aim || aimT)) {
      const ax = atk.aim ? atk.aim[0] : aimT.cx, az = atk.aim ? atk.aim[1] : aimT.cz, ay = atk.aim ? atk.aim[2] : aimT.base + aimT.h * .7, tx = ax - mon.x, tz = az - mon.z, d = Math.hypot(tx, tz);
      atk.aimYaw = clamp(wrapA(Math.atan2(tx, tz) - mon.hdg), -.8, .8); atk.aimPitch = clamp(-Math.atan2(ay - (mon.y + H * .8), Math.max(d, H * .5)), -.7, .7);
    }
    if (atk.u >= 1) { mon.atk = null; thinkT = .25 }
  } else {
    thinkT -= dt;
    if (!manual && thinkT <= 0) { thinkT = .35; const a = chooseAttack(); if (a) startAttack(a, a === 'fire' ? { aim: chooseAttack.aim } : null); }
    if (manual) { if (keys.z && mon.cd.stomp <= 0) startAttack('stomp'); if (keys.x && mon.cd.tail <= 0) startAttack('tail'); if (keys.c && mon.cd.swipe <= 0) startAttack('swipe'); if (keys.v && mon.cd.fire <= 0) startAttack('fire', { dur: 2.6 }) }
  }
  // ---- trampling
  if (S.trample && mon.v > 1) trample(dt);
  // ---- foot steps
  const ps = [Math.sin(mon.phase), Math.sin(mon.phase + Math.PI)], pr = mon.lastStep;
  if (mon.v > 3) for (let s = 0; s < 2; s++) { const cs = Math.cos(s ? mon.phase + Math.PI : mon.phase); if (pr[s] > 0 && cs <= 0) footstep(s ? -1 : 1); pr[s] = cs }
  computePose(dt, true); placeMon();
}
function placeMon() {
  mon.y = lerp(mon.y, EL(mon.x, mon.z), .35); mon.g.position.set(mon.x, mon.y, mon.z); mon.g.rotation.y = mon.hdg; mon.g.scale.setScalar(mon.H);
}
function footstep(side) {
  const H = mon.H, [fx, fz] = fwd(), lx = fz, lz = -fx; // left vector
  const x = mon.x + fx * .1 * H + lx * side * .09 * H, z = mon.z + fz * .1 * H + lz * side * .09 * H;
  addTrauma(.1 * Math.min(1, H / 80)); puffDust(x, EL(x, z), z, 5, H * .12, 1); agentsBlast(x, z, .1 * H, 0, 'crush'); agentsEvent(x, z, .1 * H); sfx.step(x, z);
  if (S.trample) queryB(x, z, .13 * H, (b, d) => { if (b.st === 0) hitB(b, x, z, 1.0, d / (.2 * H)) });
}
function trample(dt) {
  const H = mon.H, [fx, fz] = fwd(), cx = mon.x + fx * .02 * H, cz = mon.z + fz * .02 * H, R = .24 * H;
  queryB(cx, cz, R, (b, d) => { if (b.st === 0 && (b.h < 1.1 * H || d < R * .6)) hitB(b, cx, cz, .8, d / R) });
}
function hitB(b, sx, sz, power, delayK, opts) {
  const dx = b.cx - sx, dz = b.cz - sz, l = Math.hypot(dx, dz) || 1;
  collapseB(b, Object.assign({ dx: dx / l, dz: dz / l, power, delay: (delayK || 0) * .6 + rr(0, .25) }, opts || {}));
}
/* attack events */
function evStomp(a) {
  const H = mon.H, [fx, fz] = fwd(), lx = fz, lz = -fx, x = mon.x + fx * .14 * H + lx * a.side * .08 * H, z = mon.z + fz * .14 * H + lz * a.side * .08 * H, R = .45 * H;
  addTrauma(.75); shockwave(x, EL(x, z) + .5, z, R * 1.3, 1.1, [1, .75, .45]); flash(x, EL(x, z) + 6, z, 0xffaa55, 420, .45); puffDust(x, EL(x, z), z, 26, H * .35, 3);
  queryB(x, z, R, (b, d) => { if (b.st === 0) hitB(b, x, z, 1.6, d / R * 1.3) }); a.pt = [x, z]; agentsStomp(x, z, H);
}
function evSwipe(a, dt) {
  const H = mon.H, ang = mon.hdg + a.bearing, prev = a.prev; a.prev = ang; if (prev === null || a.u < .3 || a.u > .62) return;
  const sweepD = wrapA(ang - prev), lo = Math.min(0, sweepD) - .03, hi = Math.max(0, sweepD) + .03;
  const ox = mon.x, oz = mon.z; let hit = 0;
  queryB(ox, oz, .8 * H, (b, d) => {
    if (b.st !== 0 || d < .1 * H) return; const bear = Math.atan2(b.cx - ox, b.cz - oz), rel = wrapA(bear - prev);
    if (rel >= lo && rel <= hi + .04) { const tx = Math.cos(ang) * -Math.sign(sweepD || 1), tz = -Math.sin(ang) * -Math.sign(sweepD || 1); collapseB(b, { dx: Math.sin(ang) * .6 + tx * .4, dz: Math.cos(ang) * .6 + tz * .4, power: 1.8, delay: rr(0, .12) }); hit++ }
  });
  if (hit) { addTrauma(.3 + hit * .04); }
}
function evTail(a, f, dt) {
  const H = mon.H, rear = mon.hdg + Math.PI, prev = a.prevRear === undefined ? rear : a.prevRear; a.prevRear = rear; if (a.u < .1 || a.u > .82) return;
  const sd = wrapA(rear - prev), lo = Math.min(0, sd) - .05, hi = Math.max(0, sd) + .05; let hit = 0;
  queryB(mon.x, mon.z, 1.0 * H, (b, d) => {
    if (b.st !== 0 || d < .09 * H) return; const bear = Math.atan2(b.cx - mon.x, b.cz - mon.z), rel = wrapA(bear - prev);
    if (rel >= lo && rel <= hi) { const sgn = Math.sign(sd || 1), tx = Math.cos(bear) * sgn, tz = -Math.sin(bear) * sgn; collapseB(b, { dx: Math.sin(bear) * .35 + tx * .65, dz: Math.cos(bear) * .35 + tz * .65, power: 2.1, delay: rr(0, .1) }); hit++ }
  });
  if (hit) addTrauma(.18 + hit * .02);
}
const FLAME = { on: false, pos: new T3.Vector3(), dir: new T3.Vector3(0, 0, 1), k: 0 };
const _fl1 = new T3.Vector3(), _fl2 = new T3.Vector3(), _fq = new T3.Quaternion();
// flame starts in the gap between the upper lip and the lower jaw, and points along the middle of the open mouth
function flameAim() {
  const A = RIG.a, hb = mon.bones[bIdx.head], jb = mon.bones[bIdx.jaw]; mon.g.updateMatrixWorld(true);
  FLAME.pos.set(0, A.flameY, A.flameZ); hb.localToWorld(FLAME.pos).applyMatrix4(_sInv);
  hb.getWorldQuaternion(_fq); FLAME.dir.set(0, -.03, 1).applyQuaternion(_fq);
  if (jb && A.jawOn) {
    const J = RIG.j; _fl1.set(0, A.flameY + J.head[1] - J.jawP[1], A.flameZ + J.head[2] - J.jawP[2]); jb.localToWorld(_fl1).applyMatrix4(_sInv); FLAME.pos.add(_fl1).multiplyScalar(.5);
    jb.getWorldQuaternion(_fq); _fl2.set(0, 0, 1).applyQuaternion(_fq); FLAME.dir.add(_fl2);
  }
  FLAME.dir.normalize();
}
function evFire(a, dt) {
  FLAME.on = a.blast > .05 && a.u < .88; if (!FLAME.on) return; const H = mon.H; mon.g.updateMatrixWorld(true);
  flameAim(); FLAME.k = a.blast;
  const L = RIG.a.flameLen * H, px = FLAME.pos.x, pz = FLAME.pos.z, dx = FLAME.dir.x, dz = FLAME.dir.z, hl = Math.hypot(dx, dz) || 1, ux = dx / hl, uz = dz / hl;
  // ground impact point of the flame (for ground fire / light)
  let tg = FLAME.pos.y / Math.max(.05, -FLAME.dir.y); if (FLAME.dir.y >= -.02) tg = L; tg = Math.min(tg, L); FLAME.hit = [px + dx * tg, FLAME.pos.y + FLAME.dir.y * tg, pz + dz * tg];
  queryB(px + ux * L * .5, pz + uz * L * .5, L * .55 + 20, (b, d) => {
    const rx = b.cx - px, rz = b.cz - pz, al = rx * ux + rz * uz, perp = Math.abs(rx * uz - rz * ux); if (al < 0 || al > L + b.rad) return; if (perp > 8 + al * .09 + b.rad * .6) return;
    const dy = FLAME.pos.y + FLAME.dir.y * al; if (dy > b.base + b.h * 1.6 + 30 && b.h < H * .3) return;
    if (b.st === 0 || b.st === 1) { b.burn = Math.min(1, b.burn + dt * (.9 + 1.2 * S.fireAmt) / (1 + b.h / 40)); igniteB(b); pushState(b); if (b.burn >= 1) hitB(b, px, pz, 1.2, 0, { burn: true, delay: rr(.1, .5), slow: 1.5 }); }
  });
}

/* ============================================================ debris pools */
function writeM(a, o, px, py, pz, x, y, z, w, sx, sy, sz) {
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  a[o] = (1 - (yy + zz)) * sx; a[o + 1] = (xy + wz) * sx; a[o + 2] = (xz - wy) * sx; a[o + 3] = 0; a[o + 4] = (xy - wz) * sy; a[o + 5] = (1 - (xx + zz)) * sy; a[o + 6] = (yz + wx) * sy; a[o + 7] = 0;
  a[o + 8] = (xz + wy) * sz; a[o + 9] = (yz - wx) * sz; a[o + 10] = (1 - (xx + yy)) * sz; a[o + 11] = 0; a[o + 12] = px; a[o + 13] = py; a[o + 14] = pz; a[o + 15] = 1;
}
class Pool {
  constructor(mesh, max, fade) {
    this.m = mesh; this.max = max; this.n = 0; this.next = 0; this.cap = max; this.fade = fade || 0; const F = () => new Float32Array(max);
    this.px = F(); this.py = F(); this.pz = F(); this.vx = F(); this.vy = F(); this.vz = F(); this.qx = F(); this.qy = F(); this.qz = F(); this.qw = F(); this.wx = F(); this.wy = F(); this.wz = F(); this.sx = F(); this.sy = F(); this.sz = F(); this.age = F();
    this.st = new Uint8Array(max); mesh.setColorAt(0, new T3.Color()); mesh.instanceColor.setUsage(T3.DynamicDrawUsage); /* r128 sizes the colour buffer from mesh.count, so it must be made before count is zeroed */ mesh.count = 0; mesh.instanceMatrix.setUsage(T3.DynamicDrawUsage); mesh.frustumCulled = false;
  }
  reset() { this.n = 0; this.next = 0; this.st.fill(0); this.m.count = 0 }
  spawn(x, y, z, vx, vy, vz, sx, sy, sz, col, spin) {
    if (this.next >= Math.min(this.cap, this.max)) this.next = 0; const i = this.next++; if (i >= this.n) this.n = i + 1;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.sx[i] = sx; this.sy[i] = sy; this.sz[i] = sz;
    let a = rnd() * 2 - 1, b = rnd() * 2 - 1, c = rnd() * 2 - 1, d = rnd() * 2 - 1, l = Math.hypot(a, b, c, d) || 1; this.qx[i] = a / l; this.qy[i] = b / l; this.qz[i] = c / l; this.qw[i] = d / l;
    this.wx[i] = rr(-1, 1) * spin; this.wy[i] = rr(-1, 1) * spin; this.wz[i] = rr(-1, 1) * spin; this.st[i] = 1; this.age[i] = 0;
    this.m.setColorAt(i, col); this.m.instanceColor.needsUpdate = true; this.m.count = this.n; writeM(this.m.instanceMatrix.array, i * 16, x, y, z, this.qx[i], this.qy[i], this.qz[i], this.qw[i], sx, sy, sz); this.dirty = true;
  }
  update(dt) {
    const arr = this.m.instanceMatrix.array, g = -22; let any = this.dirty; this.dirty = false;
    for (let i = 0; i < this.n; i++) {
      const s = this.st[i]; if (s === 0) continue;
      if (s === 2) { if (this.fade) { this.age[i] += dt; if (this.age[i] > this.fade) { const k = 1 - (this.age[i] - this.fade) / 3; if (k <= 0) { this.st[i] = 0; writeM(arr, i * 16, 0, -9999, 0, 0, 0, 0, 1, 0, 0, 0); any = true; continue } writeM(arr, i * 16, this.px[i], this.py[i], this.pz[i], this.qx[i], this.qy[i], this.qz[i], this.qw[i], this.sx[i] * k, this.sy[i] * k, this.sz[i] * k); any = true } } continue }
      let vy = this.vy[i] + g * dt; const vx = this.vx[i], vz = this.vz[i];
      this.px[i] += vx * dt; this.py[i] += vy * dt; this.pz[i] += vz * dt;
      const wx = this.wx[i], wy = this.wy[i], wz = this.wz[i]; let qx = this.qx[i], qy = this.qy[i], qz = this.qz[i], qw = this.qw[i];
      const h = .5 * dt, nx = qx + h * (wx * qw + wy * qz - wz * qy), ny = qy + h * (wy * qw + wz * qx - wx * qz), nz = qz + h * (wz * qw + wx * qy - wy * qx), nw = qw + h * (-wx * qx - wy * qy - wz * qz), nl = 1 / Math.hypot(nx, ny, nz, nw);
      this.qx[i] = nx * nl; this.qy[i] = ny * nl; this.qz[i] = nz * nl; this.qw[i] = nw * nl;
      const gy = EL(this.px[i], this.pz[i]) + Math.min(this.sx[i], this.sy[i], this.sz[i]) * .4;
      if (this.py[i] < gy) {
        this.py[i] = gy; if (vy < 0) vy = -vy * .28; this.vx[i] *= .72; this.vz[i] *= .72; this.wx[i] *= .6; this.wy[i] *= .6; this.wz[i] *= .6;
        if (Math.abs(vy) < 1.4 && vx * vx + vz * vz < 1.2) { this.st[i] = 2; this.age[i] = 0; vy = 0; this.vx[i] = this.vz[i] = 0 }
      }
      this.vy[i] = vy; writeM(arr, i * 16, this.px[i], this.py[i], this.pz[i], this.qx[i], this.qy[i], this.qz[i], this.qw[i], this.sx[i], this.sy[i], this.sz[i]); any = true;
    }
    if (any) this.m.instanceMatrix.needsUpdate = true;
  }
}
const rubbleGeo = (() => { const g = new T3.BoxGeometry(1, 1, 1, 1, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = (a, b) => hash1(Math.sign(x) * a + Math.sign(y) * b + Math.sign(z) * 7.3 + a); p.setXYZ(i, x * (1 + .18 * h(1.1, 2.3)), y * (1 + .18 * h(3.1, 1.7)), z * (1 + .18 * h(2.9, 5.3))) } const n = g.toNonIndexed(); n.computeVertexNormals(); return n })();
const chunkMesh = new T3.InstancedMesh(rubbleGeo, new T3.MeshStandardMaterial({ roughness: .95, metalness: 0, envMapIntensity: .5 }), 34000); chunkMesh.castShadow = true; chunkMesh.receiveShadow = true; scene.add(chunkMesh);
const glassMesh = new T3.InstancedMesh(new T3.PlaneGeometry(1, 1), new T3.MeshStandardMaterial({ color: 0xb7d6ee, metalness: .9, roughness: .08, side: T3.DoubleSide, transparent: true, opacity: .8, envMapIntensity: 1.8, emissive: 0x1a2a3c }), 9000); glassMesh.castShadow = false; scene.add(glassMesh);
const chunks = new Pool(chunkMesh, 34000, 0), shards = new Pool(glassMesh, 9000, 14);

/* ============================================================ billboard particles */
const puffTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 46; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, s = 16 + rnd() * 24, gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128) }
  const fin = g.createRadialGradient(64, 64, 18, 64, 64, 64); fin.addColorStop(0, 'rgba(0,0,0,0)'); fin.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = fin; g.fillRect(0, 0, 128, 128);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.NoColorSpace; return t;
})();
const PU = { uTex: { value: puffTex }, uLight: { value: new T3.Color(.5, .5, .5) }, uFog: { value: .00035 }, uFogC: { value: new T3.Color() } };
class Parts {
  constructor(max, add) {
    this.max = max; this.n = 0; this.add = add; const F = () => new Float32Array(max);
    this.px = F(); this.py = F(); this.pz = F(); this.vx = F(); this.vy = F(); this.vz = F(); this.life = F(); this.age = F(); this.s0 = F(); this.s1 = F(); this.rot = F(); this.rv = F(); this.drag = F(); this.grav = F(); this.a = F(); this.seed = F();
    this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3);
    const g = new T3.InstancedBufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iP = new T3.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(T3.DynamicDrawUsage); this.iD = new T3.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T3.DynamicDrawUsage); this.iC = new T3.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T3.DynamicDrawUsage);
    g.setAttribute('iP', this.iP); g.setAttribute('iD', this.iD); g.setAttribute('iC', this.iC); g.instanceCount = 0; this.g = g;
    const mat = new T3.ShaderMaterial({
      uniforms: Object.assign({ uAdd: { value: add ? 1 : 0 } }, PU), transparent: true, depthWrite: false, blending: add ? T3.AdditiveBlending : T3.NormalBlending,
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 iP;attribute vec4 iD,iC;varying vec4 vC;varying vec2 vUv;varying float vS,vF;uniform float uFog;
void main(){vec4 mv=viewMatrix*modelMatrix*vec4(iP,1.);float c=cos(iD.y),s=sin(iD.y);vec2 q=position.xy;mv.xy+=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*iD.x;gl_Position=projectionMatrix*mv;
#include <logdepthbuf_vertex>
vUv=position.xy+.5;vC=iC;vS=iD.z;vF=1.-exp(-uFog*uFog*dot(mv.xyz,mv.xyz));}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D uTex;uniform vec3 uLight,uFogC;uniform float uAdd;varying vec4 vC;varying vec2 vUv;varying float vS,vF;
void main(){
#include <logdepthbuf_fragment>
float a=texture2D(uTex,vUv).a;a*=.55+.9*texture2D(uTex,vUv*1.6+vec2(fract(vS*7.13),fract(vS*3.71))).a;a=clamp(a*vC.a,0.,1.);vec3 c=vC.rgb;
if(uAdd<.5){c*=uLight;c=mix(c,uFogC*.8,vF*.7);}gl_FragColor=vec4(c,a);}`
    });
    this.mesh = new T3.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 11 : 10; scene.add(this.mesh);
  }
  reset() { this.n = 0; this.g.instanceCount = 0 }
  e(x, y, z, vx, vy, vz, life, s0, s1, drag, grav, c0, c1, a, rv) {
    if (this.n >= this.max) return; const i = this.n++; this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.life[i] = life; this.age[i] = 0; this.s0[i] = s0; this.s1[i] = s1; this.rot[i] = rnd() * TAU; this.rv[i] = rv === undefined ? rr(-.6, .6) : rv;
    this.drag[i] = drag; this.grav[i] = grav; this.a[i] = a; this.seed[i] = rnd(); this.c0[i * 3] = c0[0]; this.c0[i * 3 + 1] = c0[1]; this.c0[i * 3 + 2] = c0[2]; this.c1[i * 3] = c1[0]; this.c1[i * 3 + 1] = c1[1]; this.c1[i * 3 + 2] = c1[2];
  }
  update(dt) {
    const P = this.iP.array, D = this.iD.array, C = this.iC.array; let n = this.n;
    for (let i = 0; i < n;) {
      this.age[i] += dt; const k = this.age[i] / this.life[i];
      if (k >= 1) { const l = --n; if (i !== l) { for (const key of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'life', 'age', 's0', 's1', 'rot', 'rv', 'drag', 'grav', 'a', 'seed']) this[key][i] = this[key][l]; for (let j = 0; j < 3; j++) { this.c0[i * 3 + j] = this.c0[l * 3 + j]; this.c1[i * 3 + j] = this.c1[l * 3 + j] } } continue }
      const dg = Math.exp(-this.drag[i] * dt); this.vx[i] *= dg; this.vz[i] *= dg; this.vy[i] = this.vy[i] * dg + this.grav[i] * dt;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt; this.rot[i] += this.rv[i] * dt;
      const e = 1 - (1 - k) * (1 - k), s = lerp(this.s0[i], this.s1[i], e), al = this.a[i] * sstep(0, .07, k) * Math.pow(1 - k, this.add ? 1.2 : 1.6);
      P[i * 3] = this.px[i]; P[i * 3 + 1] = this.py[i]; P[i * 3 + 2] = this.pz[i]; D[i * 4] = s; D[i * 4 + 1] = this.rot[i]; D[i * 4 + 2] = this.seed[i];
      const kk = this.add ? Math.min(1, k * 1.4) : k; C[i * 4] = lerp(this.c0[i * 3], this.c1[i * 3], kk); C[i * 4 + 1] = lerp(this.c0[i * 3 + 1], this.c1[i * 3 + 1], kk); C[i * 4 + 2] = lerp(this.c0[i * 3 + 2], this.c1[i * 3 + 2], kk); C[i * 4 + 3] = al;
      i++;
    }
    this.n = n; this.g.instanceCount = n; this.iP.needsUpdate = this.iD.needsUpdate = this.iC.needsUpdate = true;
  }
}
const smokeP = new Parts(16000, false), fireP = new Parts(10000, true);

/* ============================================================ helper effects */
let trauma = 0;
function addTrauma(a, x, y, z) {
  let f = 1; if (x !== undefined) { const d = Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z); f = Math.pow(clamp(1 - d / (mon.H * 7), 0, 1), 1.5) } trauma = Math.min(1, trauma + a * f * S.shake);
}
function flash(x, y, z, col, I, dur) {
  let best = flashLights[0], bt = 1e9; for (const l of flashLights) { const rem = l.userData.t < l.userData.dur ? l.userData.dur - l.userData.t : 0; if (rem < bt) { bt = rem; best = l } }
  best.position.set(x, y, z); best.color.set(col); best.userData = { t: 0, dur, I: I * LI }; best.intensity = I * LI;
}
function updateFlashes(dt) { for (const l of flashLights) { const u = l.userData; if (u.t >= u.dur) { l.intensity = 0; continue } u.t += dt; const k = 1 - u.t / u.dur; l.intensity = u.I * k * k } }
const flameLight = new T3.PointLight(0xff7a22, 0, 400, 1.5); scene.add(flameLight);
const rings = []; for (let i = 0; i < 8; i++) {
  const m = new T3.Mesh(new T3.RingGeometry(.88, 1, 72), new T3.ShaderMaterial({ transparent: true, depthWrite: false, blending: T3.AdditiveBlending, side: T3.DoubleSide, uniforms: { uA: { value: 0 }, uC: { value: new T3.Color(1, .7, .4) } }, vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}', fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uA;uniform vec3 uC;varying vec2 vP;void main(){\n#include <logdepthbuf_fragment>\nfloat r=length(vP);float a=smoothstep(.88,.97,r)*(1.-smoothstep(.97,1.,r))*2.;gl_FragColor=vec4(uC*a,a*uA);}' }));
  m.rotation.x = -Math.PI / 2; m.visible = false; m.userData = { t: 0, dur: 1, R: 1 }; m.frustumCulled = false; m.renderOrder = 12; scene.add(m); rings.push(m)
}
function shockwave(x, y, z, R, dur, col) { const m = rings.find(r => !r.visible) || rings[0]; m.position.set(x, y, z); m.userData = { t: 0, dur, R }; m.visible = true; m.material.uniforms.uC.value.setRGB(col[0], col[1], col[2]); m.scale.setScalar(1) }
function updateRings(dt) { for (const m of rings) { if (!m.visible) continue; const u = m.userData; u.t += dt; const k = u.t / u.dur; if (k >= 1) { m.visible = false; continue } m.scale.setScalar(Math.max(1, u.R * (1 - Math.pow(1 - k, 3)))); m.material.uniforms.uA.value = (1 - k) * (1 - k) } }
const DUSTC0 = [.6, .55, .48], DUSTC1 = [.38, .36, .34];
function puffDust(x, y, z, n, spread, power, col) {
  n = Math.round(n * 1.6 * det().part * S.dust); const c0 = col ? [lerp(col.r, .55, .5), lerp(col.g, .5, .5), lerp(col.b, .45, .5)] : DUSTC0;
  for (let i = 0; i < n; i++) { const a = rnd() * TAU, sp = rr(.3, 1) * spread * power * .45, r = rnd() * spread * .35; smokeP.e(x + Math.cos(a) * r, y + rr(.5, 3), z + Math.sin(a) * r, Math.cos(a) * sp, rr(1, 7) * power, Math.sin(a) * sp, rr(4, 9), rr(.2, .34) * spread, rr(.8, 1.5) * spread, 1.0, .7, c0, DUSTC1, rr(.5, .85)) }
}
function smokeColumn(x, y, z, n, size) { n = Math.round(n * det().part); for (let i = 0; i < n; i++) smokeP.e(x + rr(-1, 1) * size * .3, y + rr(0, 2), z + rr(-1, 1) * size * .3, rr(-2, 2), rr(5, 11), rr(-2, 2), rr(6, 11), size * rr(.25, .4), size * rr(1, 1.8), .25, .9, [.09, .085, .08], [.2, .2, .21], rr(.5, .85)) }
function fireBurst(x, y, z, n, size, spd) { n = Math.round(n * det().part * S.fireAmt); for (let i = 0; i < n; i++) fireP.e(x + rr(-1, 1) * size * .5, y + rr(0, 1) * size * .3, z + rr(-1, 1) * size * .5, rr(-1, 1) * spd, rr(.4, 1) * spd * 1.3, rr(-1, 1) * spd, rr(.5, 1.2), size * rr(.4, .8), size * rr(1.4, 2.4), 1, 3, [1, .85, .4], [.85, .12, .02], .95) }
function sparks(x, y, z, n, spd) { n = Math.round(n * det().part); for (let i = 0; i < n; i++) { const a = rnd() * TAU, e = rr(.2, 1.2), s = spd * rr(.3, 1); fireP.e(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s * 1.1, Math.sin(a) * Math.cos(e) * s, rr(.8, 2.4), rr(.5, .9), .15, .3, -14, [1, .9, .5], [1, .3, .05], 1, 0) } }

/* ============================================================ fire sites + burning buildings */
const sites = [], burning = [], active = [];
function addSite(b) { if (sites.length > (S.detail === 'high' ? 70 : S.detail === 'low' ? 14 : 36)) { const o = sites.shift(); if (o.b) o.b.burn = 0, pushState(o.b) } sites.push({ b, x: b.cx, z: b.cz, y: b.base, r: Math.min(b.rad, 40), t: 0, life: rr(25, 70), acc: 0, acc2: 0 }) }
function updateSites(dt) {
  for (let k = sites.length - 1; k >= 0; k--) {
    const s = sites[k]; s.t += dt; const f = 1 - s.t / s.life; if (f <= 0) { if (s.b) { s.b.burn = 0; pushState(s.b) } sites.splice(k, 1); continue }
    if (s.b) { s.b.burn = Math.max(.12, f) * (S.fireAmt > 0 ? 1 : 0); pushState(s.b) }
    const rate = (6 + s.r * .6) * f * det().part * S.fireAmt; s.acc += rate * dt; while (s.acc > 1) { s.acc--; const a = rnd() * TAU, r = Math.sqrt(rnd()) * s.r * .7; fireP.e(s.x + Math.cos(a) * r, s.y + 1.5, s.z + Math.sin(a) * r, rr(-1, 1), rr(4, 10), rr(-1, 1), rr(.6, 1.2), rr(2, 4) * (.5 + f), rr(5, 9) * (.5 + f), 1.2, 4, [1, .8, .35], [.8, .1, .02], .8) }
    s.acc2 += rate * .5 * dt; while (s.acc2 > 1) { s.acc2--; const a = rnd() * TAU, r = Math.sqrt(rnd()) * s.r * .6; smokeP.e(s.x + Math.cos(a) * r, s.y + 3, s.z + Math.sin(a) * r, rr(-1, 1) + 3, rr(5, 11), rr(-1, 1), rr(7, 12), rr(4, 8), rr(18, 34), .22, .8, [.07, .065, .06], [.22, .22, .24], .6) }
    if (rnd() < dt * 1.5 * S.fireAmt) { const a = rnd() * TAU, r = rnd() * s.r; fireP.e(s.x + Math.cos(a) * r, s.y + 4, s.z + Math.sin(a) * r, rr(-1, 1) * 3 + 2, rr(6, 14), rr(-1, 1) * 3, rr(3, 7), .5, .2, .2, 2, [1, .7, .3], [1, .25, .05], 1, 0) }
  }
  for (let k = burning.length - 1; k >= 0; k--) {
    const b = burning[k]; if (b.st >= 2) { burning.splice(k, 1); continue }
    b.burn = Math.min(1, b.burn + dt * .035); pushState(b); const top = b.base + b.h, rate = (4 + b.rad * .8) * b.burn * det().part * S.fireAmt;
    b.fa = (b.fa || 0) + rate * dt; while (b.fa > 1) { b.fa--; const q = b.pts[Math.floor(rnd() * b.pts.length)], x = lerp(q[0], b.cx, rnd() * .6), z = lerp(q[1], b.cz, rnd() * .6); fireP.e(x, top + rr(-.5, 1.5), z, rr(-1, 1), rr(4, 9), rr(-1, 1), rr(.6, 1.2), rr(1.5, 3), rr(4, 7), 1.2, 4, [1, .8, .35], [.8, .1, .02], .85); if (rnd() < .5) smokeP.e(x, top + 2, z, 2 + rr(-1, 1), rr(5, 10), rr(-1, 1), rr(6, 10), rr(3, 6), rr(14, 26), .22, .8, [.07, .065, .06], [.22, .22, .24], .55) }
    if (b.burn >= 1 && b.st === 1) collapseB(b, { dx: rr(-1, 1), dz: rr(-1, 1), power: .8, burn: true, slow: 1.6 });
  }
}
function igniteB(b) { b.st = 1; if (!b.inBurn) { b.inBurn = true; burning.push(b) } }

/* ============================================================ building collapse */
function insidePoly(pts, x, z) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c } return c }
function randIn(b) { for (let k = 0; k < 8; k++) { const x = b.cx + rr(-1, 1) * b.rad, z = b.cz + rr(-1, 1) * b.rad; if (insidePoly(b.pts, x, z)) return [x, z] } const p = b.pts[Math.floor(rnd() * b.pts.length)]; return [lerp(p[0], b.cx, rnd() * .8), lerp(p[1], b.cz, rnd() * .8)] }
function collapseB(b, o) {
  if (b.st >= 2) return; o = o || {}; if (b.st === 1 && !o.burn && b.burn > .98) { }
  b.st = 2; b.delay = o.delay || 0; b.t = 0; b.started = false; b.power = o.power || 1; b.burnC = !!o.burn || b.burn > .35; b.dx = o.dx === undefined ? rr(-1, 1) : o.dx; b.dz = o.dz === undefined ? rr(-1, 1) : o.dz;
  const l = Math.hypot(b.dx, b.dz) || 1; b.dx /= l; b.dz /= l; b.lean = Math.atan2(b.dz, b.dx); b.leanA = rr(.12, .3) * clamp(b.power / 1.5, .5, 1.6) * (b.h > 25 ? 1 : .6);
  b.dur = clamp((1.5 + b.h * .045) * S.collapseT * (o.slow || 1), 1.2, 7); b.emitAcc = 0; b.dustAcc = 0; b.chained = false; b.th = b.th || b.h; active.push(b);
}
/* ============================================================ streets (only while the Rampage runs; the data comes from the loaded .osm.pbf via Earth3D.buildings.roads) */
const ROADW = { motorway: 14, trunk: 13, primary: 11, secondary: 9.5, tertiary: 8.5, unclassified: 7, residential: 7, living_street: 6, service: 4.5, motorway_link: 7, trunk_link: 7, primary_link: 7, secondary_link: 6, tertiary_link: 6 };
const roadsG = new T3.Group(); scene.add(roadsG); let lightPts = null;
function roadTex(lines) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#4a4c50'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 2600; i++) { const v = 60 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},.35)`; g.fillRect(Math.random() * 128, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2) }
  g.fillStyle = 'rgba(30,30,32,.35)'; g.fillRect(40, 0, 14, 256); g.fillRect(74, 0, 14, 256);
  g.fillStyle = 'rgba(70,72,76,.9)'; g.fillRect(0, 0, 5, 256); g.fillRect(123, 0, 5, 256);
  if (lines) { g.fillStyle = 'rgba(225,220,200,.9)'; g.fillRect(63, 12, 3, 100); g.fillStyle = 'rgba(215,215,210,.5)'; g.fillRect(9, 0, 2, 256); g.fillRect(117, 0, 2, 256) }
  const t = new T3.CanvasTexture(c); t.wrapS = t.wrapT = T3.RepeatWrapping; t.encoding = T3.sRGBEncoding; t.anisotropy = 8; return t;
}
function clearRoads() {
  while (roadsG.children.length) { const m = roadsG.children.pop(); m.geometry.dispose(); m.material.map && m.material.map.dispose(); m.material.dispose() }
  if (lightPts) { scene.remove(lightPts); lightPts.geometry.dispose(); lightPts.material.dispose(); lightPts = null }
}
function buildRoads() {
  clearRoads(); if (S.streets === false || !E3 || !E3.buildings || !E3.buildings.roads) return 0;
  const raw = E3.buildings.roads(ORG.lat, ORG.lng, 2400) || []; if (!raw.length) return 0;
  const roads = raw.map(r => ({ cls: r.cls, pts: r.pts.map(q => [(q[1] - ORG.lng) * ORG.KX, -(q[0] - ORG.lat) * ORG.KY]) }));
  const sets = [{ lines: true, P: [], U: [], I: [] }, { lines: false, P: [], U: [], I: [] }], lp = [];
  for (const rd of roads) {
    const w = ROADW[rd.cls] || 6, set = sets[(w >= 6.5) ? 0 : 1], step = 14, pts = [];
    for (let i = 0; i < rd.pts.length - 1; i++) { const a = rd.pts[i], b = rd.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)); for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) }
    pts.push(rd.pts[rd.pts.length - 1]); if (pts.length < 2) continue;
    const base = set.P.length / 3; let dist = 0, nextL = 20 + (rd.pts[0][0] * 7 % 20 + 20) % 20;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      let miter = 1; if (i > 0 && i < pts.length - 1) { const t1x = p[0] - a[0], t1z = p[1] - a[1], t2x = b[0] - p[0], t2z = b[1] - p[1], l1 = Math.hypot(t1x, t1z) || 1, l2 = Math.hypot(t2x, t2z) || 1; miter = Math.min(1.8, 1 / Math.max(.55, (t1x * t2x + t1z * t2z) / (l1 * l2) * .5 + .5)) }
      const nx = -tz * w / 2 * miter, nz = tx * w / 2 * miter; if (i) dist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const yL = EL(p[0] + nx, p[1] + nz) + .45, yR = EL(p[0] - nx, p[1] - nz) + .45;
      set.P.push(p[0] + nx, yL, p[1] + nz, p[0] - nx, yR, p[1] - nz); set.U.push(0, dist / 14, 1, dist / 14);
      if (i) { const q = base + (i - 1) * 2; set.I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3) }
      if (S.streetLights !== false && w >= 6 && w < 13 && dist >= nextL) { nextL += w >= 9 ? 38 : 48; const side = (lp.length / 3 | 0) % 2 ? 1 : -1, off = w / 2 + 1.2; lp.push(p[0] + (-tz) * off * side, EL(p[0], p[1]) + 7.5, p[1] + tx * off * side) }
    }
  }
  for (const st of sets) {
    if (!st.P.length) continue; const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(st.P, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(st.U, 2)); g.setIndex(st.I); g.computeVertexNormals();
    const m = new T3.Mesh(g, new T3.MeshStandardMaterial({ map: roadTex(st.lines), roughness: .88, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, envMapIntensity: .7 })); m.receiveShadow = true; m.frustumCulled = false; roadsG.add(m);
  }
  if (lp.length) { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(lp, 3)); lightPts = new T3.Points(g, new T3.PointsMaterial({ map: glowTex(), size: 16, sizeAttenuation: true, transparent: true, depthWrite: false, blending: T3.AdditiveBlending, opacity: 0, color: 0xffcf90, fog: false })); lightPts.frustumCulled = false; scene.add(lightPts) }
  roadsLook(); return roads.length;
}
function roadsLook() { const n = ({ night: .9, dusk: .65, sunset: .25 })[S.tod] || 0; if (lightPts) lightPts.material.opacity = n; roadsG.visible = S.streets !== false }

/* ---- on-map HUD (the original's DESTROYED n / total and the Destroying: / Burning: line) ---- */
let hudEl = null, hudT = 0;
function hudMake() {
  if (hudEl || !HOST || !HOST.mapAreaEl) return; const st = document.createElement('style'); st.id = 'hr-hud-css';
  st.textContent = '#hr-hud{position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:2500;pointer-events:none;text-align:center;color:#fff;font:700 26px/1.1 system-ui,sans-serif;letter-spacing:.04em;text-shadow:0 2px 8px rgba(0,0,0,.65)}#hr-hud b{color:#ffb45a}#hr-hud .bar{height:3px;border-radius:2px;background:rgba(255,255,255,.25);margin:5px auto 0;width:220px;overflow:hidden}#hr-hud .bar i{display:block;height:100%;width:0;background:#ffb45a}#hr-hud .msg{font:600 15px/1.3 system-ui,sans-serif;letter-spacing:.02em;margin-top:6px;min-height:20px;transition:opacity .4s}';
  document.head.appendChild(st); hudEl = document.createElement('div'); hudEl.id = 'hr-hud'; hudEl.innerHTML = 'DESTROYED <b class="n">0</b><div class="bar"><i></i></div><div class="msg"></div>'; HOST.mapAreaEl.appendChild(hudEl);
}
function hudMsg(t) { if (!hudEl) return; const m = hudEl.querySelector('.msg'); m.textContent = t; m.style.opacity = 1; clearTimeout(hudT); hudT = setTimeout(() => { m.style.opacity = 0 }, 3500) }
function hudCentre() {   // centre on the part of the map that is actually visible: the egg side panel covers the right edge when it is open
  try {
    const ar = HOST.mapAreaEl.getBoundingClientRect(), mr = HOST.map.getContainer().getBoundingClientRect(); let l = Math.max(mr.left, ar.left), r = Math.min(mr.right, ar.right);
    for (const p of HOST.mapAreaEl.querySelectorAll('.editor-panel.open, .editor-panel.egg-slot.open, #egg-panel.open, #sky-panel.open')) { const pr = p.getBoundingClientRect(); if (pr.width > 40 && pr.height > 40 && pr.left > l + 40 && pr.left < r) r = pr.left }
    hudEl.style.left = ((l + r) / 2 - ar.left) + 'px';
  } catch (e) { /* keep the last position */ }
}
function hudUpdate() { if (!hudEl) return; hudCentre(); const n = city.destroyed | 0, t = city.B.length; hudEl.querySelector('.n').textContent = n; hudEl.querySelector('.bar i').style.width = (t ? Math.min(100, n / t * 100) : 0) + '%' }
function hudOff() { clearTimeout(hudT); if (hudEl) { hudEl.remove(); hudEl = null } const st = document.getElementById('hr-hud-css'); if (st) st.remove() }
const gray = new T3.Color(.42, .41, .4), tmpC = new T3.Color();
function onStart(b) {
  const top = b.base + b.h; flash(b.cx, b.base + b.h * .55, b.cz, b.burnC ? 0xff6a22 : 0xffb070, (650 + b.h * 11) * (b.burnC ? 1.2 : 1), .55 + b.h * .004);
  addTrauma(clamp(b.h / 70, .06, .6) * Math.min(1.4, b.power), b.cx, top, b.cz);
  puffDust(b.cx, b.base, b.cz, clamp(b.area / 40 + b.h / 4, 8, 50), b.rad * 1.6, 1.2, b.wc);
  if (S.glass && b.h > 8) { const n = Math.round(clamp(b.area * b.h / 260, 6, 90) * det().glass / 5000 * 1.5); const per = b.pts.length; for (let i = 0; i < n; i++) { const p = b.pts[Math.floor(rnd() * per)], q = b.pts[(Math.floor(rnd() * per) + 1) % per], t = rnd(), x = lerp(p[0], q[0], t), z = lerp(p[1], q[1], t), y = b.base + rr(1.5, b.h - .5), ox = x - b.cx, oz = z - b.cz, ol = Math.hypot(ox, oz) || 1, sp = rr(3, 11) * b.power; const s = rr(.5, 1.6); shards.spawn(x, y, z, ox / ol * sp + b.dx * 4, rr(-1, 5), oz / ol * sp + b.dz * 4, s, s * rr(.6, 1.4), 1, tmpC.setRGB(.7, .85, 1), 9) } }
  if (b.h > 10) hudMsg((b.burnC ? 'Burning: ' : 'Destroying: ') + (b.name || (b.h > 60 ? 'tower, ' : b.h > 25 ? 'office block, ' : 'building, ') + Math.round(b.h) + ' m'))
  if (S.slowmo && b.h >= 40) slowT = Math.max(slowT, 1.8);
  if (b.h >= 45) cineEvent('big', b);
  if (b.h > 30) shockwave(b.cx, EL(b.cx, b.cz) + .6, b.cz, b.rad * 3.2 + b.h * .7, 1.1, [1, .8, .55]);
  sfx.collapse(b.cx, b.cz, b.h); agentsEvent(b.cx, b.cz, b.rad + b.h * .4); if (b.h > 6) agentsBlast(b.cx, b.cz, b.rad * 1.2 + 4, 10 + b.h * .15, 'fling');
  if (b.burnC) fireBurst(b.cx, top - 2, b.cz, 24, b.rad * .4, 6);
  sparks(b.cx, top, b.cz, 10 + b.h * .3, 22);
}
function emitDebris(b, p0, p1) {
  const frac = p1 - p0, tot = clamp(Math.sqrt(b.area) * b.h / 6, 18, 560) * det().chunk; b.emitAcc += tot * frac; const n = Math.floor(b.emitAcc); b.emitAcc -= n;
  const sag = 1 - .5 * sstep(0, 1, (p0 + p1) / 2), cutY = b.base + b.th * Math.max(0, 1 - 1.12 * (p0 + p1) / 2) * sag, cs = S.chunkScale * (b.h > 35 ? 1.25 : 1), imp = S.impulse * Math.max(0, b.power - .6);
  for (let i = 0; i < n; i++) {
    const [x, z] = randIn(b), ox = x - b.cx, oz = z - b.cz, ol = Math.hypot(ox, oz) || 1, sp = rr(1.5, 7) * (.6 + b.power * .45); let s = (.9 + Math.pow(rnd(), 2.2) * 3.4) * cs, sx, sy, sz;
    if (rnd() < .12) { sx = s * rr(2, 3.4); sz = s * rr(2, 3.4); sy = s * .22 } else { sx = s * rr(.7, 1.5); sy = s * rr(.4, 1); sz = s * rr(.7, 1.5) }
    const k = rr(.8, 1.2) * imp, vx = ox / ol * sp + b.dx * (rr(1, 4) + b.leanA * 12) + b.dx * k * rr(6, 20), vz = oz / ol * sp + b.dz * (rr(1, 4) + b.leanA * 12) + b.dz * k * rr(6, 20), vy = rr(-1, 5) + k * rr(3, 14);
    const top = rnd() < .2 && p0 < .25; tmpC.copy(top ? b.rc : b.wc).lerp(gray, .35).multiplyScalar(rr(.55, 1.05) * (1 - b.burn * .55));
    chunks.spawn(x, Math.max(b.base + .5, cutY + rr(-1, 2)), z, vx, vy, vz, sx, sy, sz, tmpC, rr(2, 9));
  }
  b.dustAcc += clamp(b.area * b.h / 700, 5, 90) * det().part * S.dust * frac; const dn = Math.floor(b.dustAcc); b.dustAcc -= dn;
  for (let i = 0; i < dn; i++) { const [x, z] = randIn(b), a = rnd() * TAU, sp = rr(1, 6); smokeP.e(x, Math.max(b.base + 1, cutY + rr(-2, 3)), z, Math.cos(a) * sp, rr(-1, 4), Math.sin(a) * sp, rr(3.5, 7), rr(4, 8), rr(14, 30), 1, .5, [lerp(b.wc.r, .55, .5), lerp(b.wc.g, .5, .5), lerp(b.wc.b, .45, .5)], DUSTC1, rr(.35, .65)) }
  if (b.burnC) { const fn = Math.floor(rnd() * 4 * frac * 30 * S.fireAmt * det().part); for (let i = 0; i < fn; i++) { const [x, z] = randIn(b); fireP.e(x, cutY + rr(0, 2), z, rr(-1, 1) * 2, rr(2, 8), rr(-1, 1) * 2, rr(.6, 1.3), rr(2, 4), rr(5, 8), 1, 3, [1, .8, .35], [.8, .1, .02], .85) } }
}
function updateCollapse(dt) {
  for (let k = active.length - 1; k >= 0; k--) {
    const b = active[k];
    if (b.delay > 0) { b.delay -= dt; if (b.delay <= 0 && b.t === 0) { /* start */ } else continue }
    if (!b.started) { b.started = true; onStart(b) }
    const p0 = b.p; b.t += dt / b.dur; const tt = Math.min(1, b.t); b.p = Math.pow(tt, 1.35);
    emitDebris(b, p0, b.p); if (b.burnC) b.burn = Math.min(1, b.burn + dt * .8);
    if (S.chain && b.h >= 22 && !b.chained && b.p > .3) {
      b.chained = true; queryB(b.cx, b.cz, b.h * .95, (n, d) => { if (n.st !== 0 || n === b || d < 1) return; const ux = (n.cx - b.cx) / d, uz = (n.cz - b.cz) / d; if (ux * b.dx + uz * b.dz > .35 && n.h < b.h * 1.3 && rnd() < .8) collapseB(n, { dx: ux, dz: uz, power: .75, delay: .25 + d * .05 + rr(0, .3) }) });
    }
    pushState(b);
    if (tt >= 1) { b.p = 1; b.st = 3; city.destroyed++; pushState(b); active.splice(k, 1); onFinish(b) }
  }
}
function onFinish(b) {
  puffDust(b.cx, b.base, b.cz, clamp(b.h * .9, 12, 70), b.rad * 2.2 + b.h * .25, 1.5 + Math.min(1.5, b.h / 40), b.wc);
  addTrauma(clamp(b.h / 90, .05, .45), b.cx, b.base, b.cz); flash(b.cx, b.base + 3, b.cz, 0xffa050, 380 + b.h * 6, .4);
  if (b.burnC || rnd() < .22 * S.fireAmt * (b.h > 12 ? 1.6 : .8)) { b.burn = 1; addSite(b); smokeColumn(b.cx, b.base + 3, b.cz, 18, b.rad * .6) } else b.burn = 0;
  pushState(b); updateHUD();
}

/* ============================================================ WITCH: second actor with a wand and fire spells */
const WIT_S = 1.9028, WIT_Y0 = .9519; // model height, and how far the feet are below the origin (model units)
const wn = a => [a[0] / WIT_S, (a[1] + WIT_Y0) / WIT_S, a[2] / WIT_S];
const mxj = a => [-a[0], a[1], a[2]];
// joints in model units (right side has negative x because she faces +z)
const WJ = { hips: [0, -.13, 0], chest: [0, -.02, 0], head: [0, .36, 0], shR: [-.115, .29, -.005], elR: [-.235, .105, .02], wrR: [-.355, -.075, .045], tpR: [-.395, -.2, .075], hpR: [-.06, -.14, 0], grip: [-.385, -.15, .07] };
const WBN = [['hips', -1, WJ.hips], ['chest', 0, WJ.chest], ['head', 1, WJ.head], ['armR', 1, WJ.shR], ['foreR', 3, WJ.elR], ['armL', 1, mxj(WJ.shR)], ['foreL', 5, mxj(WJ.elR)], ['legR', 0, WJ.hpR], ['legL', 0, mxj(WJ.hpR)]];
const wdir = (a, b) => new T3.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
const WREST = { upR: wdir(WJ.shR, WJ.elR), foR: wdir(WJ.elR, WJ.tpR), upL: wdir(mxj(WJ.shR), mxj(WJ.elR)), foL: wdir(mxj(WJ.elR), mxj(WJ.tpR)) };

function witchWeights(A, n) {
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), W = new Float32Array(9), ord = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const arm = sg => { const P = [WJ.shR, WJ.elR, WJ.wrR, WJ.tpR].map(j => [j[0] * sg, j[1], j[2]]), L = [], C = [0]; for (let i = 0; i < 3; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1], P[i + 1][2] - P[i][2]); L.push(l); C.push(C[i] + l) } return { P, L, C } };
  const AR = arm(1), AL = arm(-1);
  const armW = (a, x, y, z, sg) => {
    let bd = 1e9, ba = 0;
    for (let i = 0; i < 3; i++) {
      const p = a.P[i], q = a.P[i + 1], vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2], wx = x - p[0], wy = y - p[1], wz = z - p[2];
      let t = (wx * vx + wy * vy + wz * vz) / (a.L[i] * a.L[i]); t = clamp(t, i === 0 ? -1 : 0, 1);
      const d = Math.hypot(wx - vx * t, wy - vy * t, wz - vz * t); if (d < bd) { bd = d; ba = a.C[i] + t * a.L[i] }
    }
    return [(1 - sstep(.055, .1, bd)) * sstep(-.01, .085, ba) * sstep(.05, .1, -x * sg), sstep(a.C[1] - .05, a.C[1] + .05, ba)];
  };
  for (let v = 0; v < n; v++) {
    const x = A[v * 3], y = A[v * 3 + 1], z = A[v * 3 + 2]; W.fill(0);
    const [aR, fR] = armW(AR, x, y, z, 1), [aL, fL] = armW(AL, x, y, z, -1);
    W[3] = aR * (1 - fR); W[4] = aR * fR; W[5] = aL * (1 - fL); W[6] = aL * fL;
    const r = Math.max(0, 1 - aR - aL), hW = sstep(.34, .40, y); W[2] = r * hW;
    const r2 = r * (1 - hW), Lg = .6 * (1 - sstep(-.6, -.12, y)) + .4 * (1 - sstep(-.82, -.7, y)), wl = r2 * Math.min(1, Lg), sL = sstep(-.035, .035, x);
    W[8] = wl * sL; W[7] = wl * (1 - sL); const r3 = r2 - wl, cW = sstep(-.1, .12, y); W[1] = r3 * cW; W[0] = r3 * (1 - cW);
    ord.sort((a, b) => W[b] - W[a]); let s = 0; for (let k = 0; k < 4; k++) s += W[ord[k]]; s = s || 1;
    for (let k = 0; k < 4; k++) { si[v * 4 + k] = ord[k]; sw[v * 4 + k] = W[ord[k]] / s }
  }
  return { si, sw };
}
function loadWitch(ab) {
  return new Promise((res, rej) => {
    new T3.GLTFLoader().parse(ab, '', g => {
      let mesh = null; g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o }); if (!mesh) return rej(new Error('No mesh found in the witch GLB'));
      mesh.updateWorldMatrix(true, false); const ge = mesh.geometry.clone(); ge.applyMatrix4(mesh.matrixWorld);
      const pa = ge.attributes.position, n = pa.count, PA = new Float32Array(n * 3); for (let i = 0; i < n; i++) { PA[i * 3] = pa.getX(i); PA[i * 3 + 1] = pa.getY(i); PA[i * 3 + 2] = pa.getZ(i) } const { si, sw } = witchWeights(PA, n);
      for (let i = 0; i < n; i++) pa.setXYZ(i, pa.getX(i) / WIT_S, (pa.getY(i) + WIT_Y0) / WIT_S, pa.getZ(i) / WIT_S);
      ge.setAttribute('skinIndex', new T3.BufferAttribute(si, 4)); ge.setAttribute('skinWeight', new T3.BufferAttribute(sw, 4)); ge.computeBoundingSphere();
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; mat.side = T3.DoubleSide; mat.envMapIntensity = .9; mat.metalness = 0; mat.roughness = .8; mat.needsUpdate = true;
      const abs = WBN.map(b => wn(b[2])), bones = WBN.map(b => { const o = new T3.Bone(); o.name = b[0]; return o }); wit.rest = [];
      WBN.forEach((b, i) => { const q = abs[i], pp = b[1] >= 0 ? abs[b[1]] : [0, 0, 0]; wit.rest[i] = new T3.Vector3(q[0] - pp[0], q[1] - pp[1], q[2] - pp[2]); bones[i].position.copy(wit.rest[i]); if (b[1] >= 0) bones[b[1]].add(bones[i]) });
      const sm = new T3.SkinnedMesh(ge, skinMat(mat)); sm.add(bones[0]); sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false; wit.g.add(sm); wit.g.updateMatrixWorld(true); sm.bind(new T3.Skeleton(bones));
      // the wand: a slim wooden stick held in the right hand, pointing along the forearm, with a glowing tip
      const el = abs[4], gp = wn(WJ.grip), dF = WREST.foR, len = .2, back = .03, base = new T3.Vector3(gp[0] - dF.x * back, gp[1] - dF.y * back, gp[2] - dF.z * back), tip = base.clone().addScaledVector(dF, len);
      const wand = new T3.Mesh(new T3.CylinderGeometry(.0026, .0046, len, 8), new T3.MeshStandardMaterial({ color: 0x3b2514, roughness: .6, metalness: 0 }));
      wand.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), dF); wand.position.copy(base).addScaledVector(dF, len / 2).sub(new T3.Vector3(el[0], el[1], el[2])); wand.castShadow = true; bones[4].add(wand);
      const knob = new T3.Mesh(new T3.SphereGeometry(.0075, 8, 6), new T3.MeshStandardMaterial({ color: 0x2a1a0e, roughness: .6 })); knob.position.copy(base).sub(new T3.Vector3(el[0], el[1], el[2])); bones[4].add(knob);
      wit.tipL.copy(tip).sub(new T3.Vector3(el[0], el[1], el[2]));
      const core = new T3.Mesh(new T3.SphereGeometry(.0042, 8, 6), new T3.MeshBasicMaterial({ color: 0xffe2a0 })); core.position.copy(wit.tipL); bones[4].add(core);
      const spr = new T3.Sprite(new T3.SpriteMaterial({ map: glowTex(), color: 0xffa040, blending: T3.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); spr.position.copy(wit.tipL); spr.scale.set(.03, .03, 1); spr.renderOrder = 13; bones[4].add(spr); wit.spr = spr;
      wit.mesh = sm; wit.bones = bones; wit.ready = true; wit.g.visible = !!S.witch; res(n);
    }, rej);
  });
}
function setWitH(h) { wit.H = h; wit.g.scale.setScalar(h) }
function monApply() { mon.g.visible = !!(S.zog && mon.ready && !(world && world.lab)); if (!S.zog) { FLAME.on = false; if (S.focus === 'dragon') focusChanged() } }
function witchApply() { wit.g.visible = !!(S.witch && wit.ready && !(world && world.lab)); if (!S.witch && S.focus === 'witch') { S.focus = 'dragon'; focusChanged() } }
function placeWit() { wit.y = lerp(wit.y, EL(wit.x, wit.z), .35); wit.g.position.set(wit.x, wit.y, wit.z); wit.g.rotation.y = wit.hdg; wit.g.scale.setScalar(wit.H) }
function placeWitchStart() {
  wit.target = null; wit.atk = null; wit.mode = 'walk'; wit.v = 0; wit.phase = 0; wit.cd = { ball: 2.5, rain: 9 }; wit.lastStep = [0, 0]; wit.vt = 0; wit.headYaw = 0; wit.flashK = 0; SP.length = 0;
  let wx = mon.x + 130, wz = mon.z + 60;
  if (!world.lab && city.B.length) {
    const a0 = rnd() * TAU, cx = mon.x + Math.cos(a0) * 140, cz = mon.z + Math.sin(a0) * 140; let found = false;
    for (let d = 0; d < 500 && !found; d += 10) for (let k = 0, n = d ? Math.ceil(d / 5) : 1; k < n && !found; k++) { const an = k / n * TAU, x = cx + Math.cos(an) * d, z = cz + Math.sin(an) * d; let hit = false; queryB(x, z, 12, () => { hit = true }); if (!hit) { wx = x; wz = z; found = true } }
  }
  wit.x = wx; wit.z = wz; wit.hdg = Math.atan2(mon.x - wx, mon.z - wz) + rr(-1.2, 1.2); wit.y = EL(wx, wz); setWitH(S.wH); placeWit(); wit.g.visible = !!(S.witch && wit.ready && !world.lab);
}
function pickWTarget() {
  const B = city.B, avoid = mon.target, H = wit.H; let best = null, bs = 1e18;
  for (const b of B) {
    if (b.st !== 0 || claimed(b, wit)) continue; const dx = b.cx - wit.x, dz = b.cz - wit.z, d = Math.hypot(dx, dz), ang = Math.abs(wrapA(Math.atan2(dx, dz) - wit.hdg));
    let s = d * (1 + .6 * ang / Math.PI); if (d < H * 1.2) s += H * 4; if (s < bs) { bs = s; best = b }
  }
  wit.target = best; return best;
}

/* ---- pose: walk cycle + wand arm + casting */
const _wq = new T3.Quaternion(), _wa = new T3.Vector3(), _wb = new T3.Vector3(), _wc = new T3.Vector3(), _wd = new T3.Vector3(), _we = new T3.Vector3();
const WDIR = {
  carryUp: new T3.Vector3(-.30, -.85, .38).normalize(), carryFo: new T3.Vector3(-.12, .55, .83).normalize(),
  windUp: new T3.Vector3(-.40, .72, -.20).normalize(), windFo: new T3.Vector3(-.15, .97, -.10).normalize(),
  vicUp: new T3.Vector3(-.25, .9, .15).normalize(), vicFo: new T3.Vector3(-.1, 1, .1).normalize()
};
function setArm(a, f, restUp, restFo, up, fo) {
  a.quaternion.setFromUnitVectors(restUp, up); _wq.copy(a.quaternion).invert(); _wc.copy(fo).applyQuaternion(_wq); f.quaternion.setFromUnitVectors(restFo, _wc);
}
function witchPose(dt) {
  const B = wit.bones, A = wit.atk, wa = wit.walkAmt, ph = wit.phase, s = Math.sin(ph), c = Math.cos(ph), vic = wit.mode === 'victory';
  for (let i = 0; i < B.length; i++) { B[i].quaternion.identity(); B[i].position.copy(wit.rest[i]) }
  let w = 0, t = 0, rc = 0, castK = 0;
  if (A) { const u = A.u; w = sstep(0, .34, u); t = sstep(.34, .44, u); rc = sstep(.8, 1, u); castK = sstep(0, .2, u) * (1 - sstep(.85, 1, u)) }
  const lean = .07 * wa + (A ? (-.2 * w * (1 - t) + .18 * t) * (1 - rc) : 0), twist = -s * .13 * wa + (A ? A.yaw * .55 * w * (1 - rc) : 0);
  B[0].position.y += .011 * Math.cos(ph * 2) * wa; B[0].rotation.y = s * .11 * wa; B[0].rotation.z = s * .03 * wa;
  B[1].rotation.set(lean + (vic ? -.08 : 0), twist, 0);
  B[7].rotation.x = -s * .36 * wa; B[8].rotation.x = s * .36 * wa; B[7].position.y += Math.max(0, c) * .02 * wa; B[8].position.y += Math.max(0, -c) * .02 * wa;
  const hy = A ? clamp(A.yaw, -.5, .5) * .6 : wit.headYaw; B[2].rotation.set(.05 * castK, hy, 0);
  wit.g.updateMatrixWorld(true);
  // right arm (wand) — directions are in the chest's local frame
  const up = _wa, fo = _wb;
  if (vic) { up.copy(WDIR.vicUp); fo.copy(WDIR.vicFo); up.x += Math.sin(simT * 3) * .08 }
  else {
    up.copy(WDIR.carryUp); fo.copy(WDIR.carryFo); up.y += s * .05 * wa; fo.y += c * .05 * wa;
    if (A) {
      wpos(B[3], _wd); _we.set(A.px - _wd.x, A.py - _wd.y, A.pz - _wd.z); if (A.type === 'rain') { _we.x *= .3; _we.z *= .3; _we.y = Math.max(_we.y, 1) + Math.hypot(_we.x, _we.z) * 1.5 }
      _we.normalize(); B[1].getWorldQuaternion(_wq); _we.applyQuaternion(_wq.invert());
      if (t > 0 && t < 1) _we.x += Math.sin(simT * 40) * .02;
      const aUp = _wd.set(_we.x, _we.y - .22, _we.z).normalize();
      up.copy(WDIR.carryUp).lerp(WDIR.windUp, w).lerp(aUp, t).lerp(WDIR.carryUp, rc).normalize();
      fo.copy(WDIR.carryFo).lerp(WDIR.windFo, w).lerp(_we, t).lerp(WDIR.carryFo, rc).normalize();
    }
  }
  setArm(B[3], B[4], WREST.upR, WREST.foR, up, fo);
  // left arm swings with the stride, flung out for balance while casting
  const lu = _wa.set(.28, -.9, s * .5 * wa - .02).normalize();
  if (vic) lu.set(.25, .9, .15).normalize(); else if (castK) lu.lerp(_wd.set(.85, .15, -.35), castK * .7).normalize();
  const lf = _wb.copy(lu).add(_wd.set(0, .25, .55)).normalize();
  setArm(B[5], B[6], WREST.upL, WREST.foL, lu, lf);
  // glow on the wand tip
  const glow = vic ? .7 : A ? clamp(.12 + .88 * w * (1 - rc), 0, 1) : .1, gs = .016 + .075 * glow + .12 * wit.flashK;
  wit.spr.scale.set(gs, gs, 1); wit.spr.material.opacity = Math.min(1, .3 + .7 * glow + wit.flashK); wit.glow = glow;
  wit.g.updateMatrixWorld(true); wit.tip.copy(wit.tipL); B[4].localToWorld(wit.tip).applyMatrix4(_sInv);
}

/* ---- behaviour */
function wFoot(side) {
  const H = wit.H, fx = Math.sin(wit.hdg), fz = Math.cos(wit.hdg), lx = fz, lz = -fx, x = wit.x + fx * .07 * H + lx * side * .06 * H, z = wit.z + fz * .07 * H + lz * side * .06 * H;
  addTrauma(.05 * Math.min(1, H / 60), x, EL(x, z), z); puffDust(x, EL(x, z), z, 3, H * .1, .9); agentsBlast(x, z, .08 * H, 0, 'crush'); agentsEvent(x, z, .1 * H); sfx.step(x, z);
  if (S.wTrample) queryB(x, z, .1 * H, (b, d) => { if (b.st === 0) hitB(b, x, z, .9, d / (.2 * H)) });
}
function witchUpdate(dt) {
  const on = !!(S.witch && wit.ready && !world.lab); wit.g.visible = on; if (!on) return;
  const H = wit.H; for (const k in wit.cd) wit.cd[k] -= dt; wit.flashK = Math.max(0, wit.flashK - dt * 3);
  let tvel = 0, turn = 0, dist = 0, da = 0, dx = 0, dz = 0; const atk = wit.atk;
  if (wit.mode === 'victory') { wit.vt -= dt; if (wit.vt <= 0) { wit.vt = 1; if (pickWTarget()) wit.mode = 'walk' } }
  else if (!wit.target || wit.target.st !== 0) { if (!atk && !pickWTarget()) { wit.mode = 'victory'; wit.vt = 1; wit.atk = null } }
  const tgt = wit.mode === 'walk' ? wit.target : null;
  if (tgt) { dx = tgt.cx - wit.x; dz = tgt.cz - wit.z; dist = Math.hypot(dx, dz); da = wrapA(Math.atan2(dx, dz) - wit.hdg); turn = clamp(da * 2.5, -1, 1); tvel = dist > H * S.wRange * .72 ? S.wSpeed * (1 - Math.min(Math.abs(da) / 1.3, .85)) : 0 }
  if (atk) tvel *= .3; if (wit.mode === 'victory') tvel = 0;
  wit.v = lerp(wit.v, tvel, 1 - Math.exp(-dt * 2.5)); wit.hdg += turn * dt * (atk ? .5 : 1.3);
  const fx = Math.sin(wit.hdg), fz = Math.cos(wit.hdg); wit.x += fx * wit.v * dt; wit.z += fz * wit.v * dt;
  wit.phase += wit.v * dt / (H * .85) * TAU; wit.walkAmt = clamp(wit.v / (S.wSpeed * .5), 0, 1);
  wit.headYaw = lerp(wit.headYaw, tgt ? clamp(da, -.5, .5) * .6 : 0, 1 - Math.exp(-dt * 4));
  if (S.wTrample && wit.v > .5) { const R = .14 * H, cx = wit.x + fx * .02 * H, cz = wit.z + fz * .02 * H; queryB(cx, cz, R, (b, d) => { if (b.st === 0 && (b.h < 1.1 * H || d < R * .6)) hitB(b, cx, cz, .7, d / R) }) }
  const pr = wit.lastStep; if (wit.v > 1.2) for (let s = 0; s < 2; s++) { const cs = Math.cos(s ? wit.phase + Math.PI : wit.phase); if (pr[s] > 0 && cs <= 0) wFoot(s ? -1 : 1); pr[s] = cs }
  // casting
  if (atk) {
    atk.u += dt / atk.dur; const b = atk.b; atk.px = b.cx; atk.py = b.base + b.h * .55; atk.pz = b.cz; atk.yaw = clamp(wrapA(Math.atan2(b.cx - wit.x, b.cz - wit.z) - wit.hdg), -.9, .9);
  } else if (tgt) {
    wit.think -= dt;
    if (wit.think <= 0) {
      wit.think = .3;
      if (dist < H * S.wRange * 1.05 && Math.abs(da) < .5) {
        let near = 0; queryB(tgt.cx, tgt.cz, H * 2, (b) => { if (b.st === 0) near++ });
        const canB = S.wBall && wit.cd.ball <= 0, canR = S.wRain && wit.cd.rain <= 0 && near >= 3;
        const type = canR && (!canB || Math.random() < .35) ? 'rain' : canB ? 'ball' : null;
        if (type) { wit.atk = { type, u: 0, dur: type === 'rain' ? 2.3 : 1.5, fired: false, b: tgt, yaw: 0, px: tgt.cx, py: tgt.base + tgt.h * .55, pz: tgt.cz }; wit.cd.ball = Math.max(1.4, 2.6 / S.wRate * rr(.8, 1.3)); if (type === 'rain') wit.cd.rain = 9 / S.wRate * rr(.8, 1.3); sfx.cast(wit.x, wit.z) }
      }
    }
  }
  placeWit(); witchPose(dt);
  const A = wit.atk;
  if (A) {
    if (A.u < .42 && Math.random() < dt * 70 * det().part) fireP.e(wit.tip.x + rr(-1, 1) * H * .02, wit.tip.y + rr(-1, 1) * H * .02, wit.tip.z + rr(-1, 1) * H * .02, rr(-1, 1) * H * .25, rr(-.2, 1) * H * .25, rr(-1, 1) * H * .25, rr(.4, .8), H * .02, H * .006, .4, -6, [1, .9, .5], [1, .35, .05], 1, 0);
    if (!A.fired && A.u >= .42) { A.fired = true; castFire(A) }
    if (A.u >= 1) wit.atk = null;
  } else if (wit.mode === 'victory' && Math.random() < dt * 8) sparks(wit.tip.x, wit.tip.y, wit.tip.z, 3, H * .8);
}

/* ---- spells */
const SP = [], spLight = new T3.PointLight(0xff8a30, 0, 360, 1.5); scene.add(spLight);
function spawnSpell(o) {
  if (SP.length > 40) return; const dx = o.ex - o.sx, dy = o.ey - o.sy, dz = o.ez - o.sz; o.len = Math.hypot(dx, dy, dz) || 1; o.t = -(o.delay || 0); o.acc = 0; o.ph = rnd() * TAU;
  const dir = new T3.Vector3(dx, dy, dz).normalize(), uu = new T3.Vector3().crossVectors(dir, new T3.Vector3(0, 1, 0)); if (uu.lengthSq() < 1e-4) uu.set(1, 0, 0); uu.normalize(); o.uu = uu; o.ww = new T3.Vector3().crossVectors(dir, uu);
  o.x = o.sx; o.y = o.sy; o.z = o.sz; SP.push(o);
}
function castFire(A) {
  const H = wit.H, b = A.b, tp = wit.tip; sfx.zap(tp.x, tp.z); wit.flashK = 1; flash(tp.x, tp.y, tp.z, 0xffaa55, 500 * H / 40, .35); sparks(tp.x, tp.y, tp.z, 16, H * .9);
  if (A.type === 'ball') {
    const ex = b.cx, ey = b.base + Math.min(b.h * .55, 60), ez = b.cz, d = Math.hypot(ex - tp.x, ey - tp.y, ez - tp.z);
    spawnSpell({ kind: 'ball', b, sx: tp.x, sy: tp.y, sz: tp.z, ex, ey, ez, T: clamp(d / (11 * H), .4, 1.1), R: Math.max(b.rad * 1.3, .2 * H) * S.wBlast });
  } else {
    const list = []; queryB(b.cx, b.cz, H * 2, n => { if (n.st === 0 && n !== b) list.push(n) }); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]] } list.unshift(b);
    const nx = (b.cx - wit.x), nz = (b.cz - wit.z), nl = Math.hypot(nx, nz) || 1;
    for (let i = 0; i < Math.min(8, list.length); i++) {
      const n = list[i], ex = n.cx, ey = n.base + Math.min(n.h * .5, 40), ez = n.cz;
      spawnSpell({ kind: 'meteor', b: n, delay: i * .15 + rr(0, .08), sx: ex - nx / nl * H * 2.2 + rr(-1, 1) * H * .3, sy: ey + H * 7 + rr(0, H * 2), sz: ez - nz / nl * H * 2.2 + rr(-1, 1) * H * .3, ex, ey, ez, T: rr(.85, 1.1), R: Math.max(n.rad * 1.2, .14 * H) * S.wBlast });
    }
    fireBurst(tp.x, tp.y, tp.z, 18, H * .05, H * .6);
  }
}
function updateSpells(dt) {
  const H = wit.H, sc = H / 40; let lp = null;
  for (let k = SP.length - 1; k >= 0; k--) {
    const s = SP[k]; s.t += dt; if (s.t < 0) continue;
    const u = Math.min(1, s.t / s.T), e = s.kind === 'meteor' ? .35 * u + .65 * u * u : u, ball = s.kind === 'ball', arc = ball ? s.len * .3 * u * (1 - u) : 0, sw = ball ? H * .04 * Math.sqrt(1 - u) : H * .015 * (1 - u), a = s.ph + u * 26, ca = Math.cos(a) * sw, sa = Math.sin(a) * sw;
    s.x = lerp(s.sx, s.ex, e) + s.uu.x * ca + s.ww.x * sa; s.y = lerp(s.sy, s.ey, e) + arc + s.uu.y * ca + s.ww.y * sa; s.z = lerp(s.sz, s.ez, e) + s.uu.z * ca + s.ww.z * sa;
    s.acc += (ball ? 300 : 170) * det().part * S.fireAmt * dt;
    while (s.acc > 1) { s.acc--; fireP.e(s.x + rr(-1, 1) * H * .02, s.y + rr(-1, 1) * H * .02, s.z + rr(-1, 1) * H * .02, rr(-1, 1) * H * .1, rr(-.2, 1) * H * .12, rr(-1, 1) * H * .1, rr(.45, .9), H * .045 * rr(.7, 1.3), H * .12 * rr(.7, 1.3), 1.5, 2, [1, .85, .4], [.9, .15, .02], .85) }
    if (rnd() < dt * 40 * det().part) fireP.e(s.x, s.y, s.z, rr(-1, 1) * H * .4, rr(-.2, 1) * H * .4, rr(-1, 1) * H * .4, rr(.6, 1.4), H * .02, H * .006, .3, -14, [1, .9, .5], [1, .3, .05], 1, 0);
    if (rnd() < dt * 14) smokeP.e(s.x, s.y, s.z, rr(-1, 1) * 2, rr(0, 2), rr(-1, 1) * 2, rr(1.5, 3), H * .08, H * .3, .6, .8, [.1, .09, .08], [.2, .2, .2], .35);
    fireP.e(s.x, s.y, s.z, 0, 0, 0, .1, H * .16, H * .12, 0, 0, [1, .95, .75], [1, .7, .3], 1, 0);
    lp = s;
    if (u >= 1) { SP.splice(k, 1); spellBlast(s) }
  }
  if (lp) { spLight.position.set(lp.x, lp.y, lp.z); spLight.intensity = 900 * LI * sc } else spLight.intensity *= Math.exp(-dt * 10);
}
function spellBlast(s) {
  const H = wit.H, sc = H / 40, R = s.R, x = s.ex, y = s.ey, z = s.ez, gy = EL(x, z), big = s.kind === 'ball';
  flash(x, y, z, 0xff7a22, (big ? 1300 : 800) * sc + 300, .6); shockwave(x, gy + .5, z, R * 1.5, .9, [1, .6, .25]);
  fireBurst(x, y, z, big ? 70 : 40, R * .4, R * .45); if (big) fireBurst(x, y, z, 30, R * .7, R * .8); sparks(x, y, z, big ? 40 : 22, R * 1.8);
  puffDust(x, gy, z, 12, R * .8, 1.2); smokeColumn(x, y, z, 10, R * .6); addTrauma((big ? .35 : .18) * Math.min(1.3, R / 20 + .4), x, y, z); sfx.boom(x, z, clamp(R / 20, .5, 1.4));
  queryB(x, z, R * 1.15, (b, d) => {
    if (b.st > 1) return; const k = 1 - clamp(d / (R + b.rad * .5), 0, 1);
    if (b === s.b || k > .45) { hitB(b, x, z, 1.5, d / R * .8, { burn: true, delay: rr(.1, .45), slow: 1.3 }); return }
    b.burn = Math.min(1, b.burn + .35 + k * .9); igniteB(b); pushState(b); if (b.burn >= 1) hitB(b, x, z, 1.1, d / R, { burn: true, delay: rr(.2, .7), slow: 1.5 });
  });
  agentsBlast(x, z, R, 14, 'fling'); agentsEvent(x, z, R * 1.4); treesBlast(x, z, R * 1.2, 'burn');
}
let focusBtn = null;
function focusChanged() { const F = FOC(); lastMon.set(F.x, F.y, F.z) }

/* ============================================================ GRUFFALO: third actor. Poison prickle volley, claw slam, tusk charge */
const GR_S = .46893, GR_Y0 = .2230; // model height, and how far the feet are below the origin (model units)
const gn = a => [a[0] / GR_S, (a[1] + GR_Y0) / GR_S, a[2] / GR_S];
// joints in model units (he faces +z, so his right side has negative x)
const GJ = { hips: [0, -.09, -.03], chest: [0, .02, -.04], head: [0, .075, -.03], shR: [-.095, .05, -.045], elR: [-.125, -.045, -.055], wrR: [-.125, -.115, -.045], tpR: [-.127, -.14, -.04], hpR: [-.055, -.115, -.03], t1: [0, -.115, -.125], t2: [-.07, -.18, -.163] };
const GTAIL = [[0, -.115, -.125], [-.01, -.165, -.145], [-.07, -.18, -.163], [-.115, -.155, -.193], [-.167, -.14, -.214]];
const GBN = [['hips', -1, GJ.hips], ['chest', 0, GJ.chest], ['head', 1, GJ.head], ['armR', 1, GJ.shR], ['foreR', 3, GJ.elR], ['armL', 1, mxj(GJ.shR)], ['foreL', 5, mxj(GJ.elR)], ['legR', 0, GJ.hpR], ['legL', 0, mxj(GJ.hpR)], ['tail1', 0, GJ.t1], ['tail2', 9, GJ.t2]];
// where the purple prickles grow on his back (y, z) in model units, two columns each side of the spine
const GBACK = [[.16, -.105], [.12, -.13], [.08, -.15], [.04, -.165], [0, -.172], [-.04, -.17], [-.08, -.16]];

function polyDist(P, x, y, z, t0) { // closest point on a polyline: [distance, arc length to that point]
  let bd = 1e9, ba = 0, acc = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const p = P[i], q = P[i + 1], vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2], L = Math.hypot(vx, vy, vz), wx = x - p[0], wy = y - p[1], wz = z - p[2];
    const t = clamp((wx * vx + wy * vy + wz * vz) / (L * L), i === 0 ? t0 : 0, 1), d = Math.hypot(wx - vx * t, wy - vy * t, wz - vz * t);
    if (d < bd) { bd = d; ba = acc + t * L } acc += L;
  }
  return [bd, ba];
}
function gruffWeights(A, n) {
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), W = new Float32Array(11), ord = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const armP = sg => [GJ.shR, GJ.elR, GJ.wrR, GJ.tpR].map(j => [j[0] * sg, j[1], j[2]]), AR = armP(1), AL = armP(-1), E = Math.hypot(GJ.elR[0] - GJ.shR[0], GJ.elR[1] - GJ.shR[1], GJ.elR[2] - GJ.shR[2]);
  const armW = (P, x, y, z, sg) => { const [d, a] = polyDist(P, x, y, z, -.6); return [(1 - sstep(.034, .056, d)) * sstep(-.035, .06, a) * sstep(.09, .115, -x * sg), sstep(E - .03, E + .03, a)] };
  for (let v = 0; v < n; v++) {
    const x = A[v * 3], y = A[v * 3 + 1], z = A[v * 3 + 2]; W.fill(0);
    const [aR, fR] = armW(AR, x, y, z, 1), [aL, fL] = armW(AL, x, y, z, -1);
    W[3] = aR * (1 - fR); W[4] = aR * fR; W[5] = aL * (1 - fL); W[6] = aL * fL;
    let r = Math.max(0, 1 - aR - aL);
    const [td, ta] = polyDist(GTAIL, x, y, z, 0), tw = r * (1 - sstep(.026, .05, td)) * sstep(.012, .05, ta) * sstep(-.105, -.125, z), t2 = tw * sstep(.08, .15, ta);
    W[10] = t2; W[9] = tw - t2; r -= tw;
    const ax = Math.abs(x), lat = 1 - (1 - sstep(.10, .145, y)) * sstep(.05, .075, ax), zf = 1 - (1 - sstep(.12, .15, y)) * (1 - sstep(-.115, -.075, z)), hW = sstep(.035, .08, y) * lat * zf;
    W[2] = r * hW; const r2 = r * (1 - hW);
    const wl = r2 * (1 - sstep(-.2, -.125, y)), sL = sstep(-.03, .03, x); W[8] = wl * sL; W[7] = wl * (1 - sL);
    const r3 = r2 - wl, cW = sstep(-.06, .04, y); W[1] = r3 * cW; W[0] = r3 * (1 - cW);
    ord.sort((a, b) => W[b] - W[a]); let s = 0; for (let k = 0; k < 4; k++) s += W[ord[k]]; s = s || 1;
    for (let k = 0; k < 4; k++) { si[v * 4 + k] = ord[k]; sw[v * 4 + k] = W[ord[k]] / s }
  }
  return { si, sw };
}
function loadGruff(ab) {
  return new Promise((res, rej) => {
    new T3.GLTFLoader().parse(ab, '', g => {
      let mesh = null; g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o }); if (!mesh) return rej(new Error('No mesh found in the Gruffalo GLB'));
      mesh.updateWorldMatrix(true, false); const ge = mesh.geometry.clone(); ge.applyMatrix4(mesh.matrixWorld);
      const pa = ge.attributes.position, n = pa.count, PA = new Float32Array(n * 3); for (let i = 0; i < n; i++) { PA[i * 3] = pa.getX(i); PA[i * 3 + 1] = pa.getY(i); PA[i * 3 + 2] = pa.getZ(i) } const { si, sw } = gruffWeights(PA, n);
      for (let i = 0; i < n; i++) pa.setXYZ(i, pa.getX(i) / GR_S, (pa.getY(i) + GR_Y0) / GR_S, pa.getZ(i) / GR_S);
      ge.setAttribute('skinIndex', new T3.BufferAttribute(si, 4)); ge.setAttribute('skinWeight', new T3.BufferAttribute(sw, 4)); ge.computeBoundingSphere();
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; mat.side = T3.DoubleSide; mat.envMapIntensity = .8; mat.metalness = 0; mat.roughness = .92; if (mat.map) { mat.emissive = new T3.Color(1, 1, 1); mat.emissiveMap = mat.map; mat.emissiveIntensity = .14 } mat.needsUpdate = true;
      const abs = GBN.map(b => gn(b[2])), bones = GBN.map(b => { const o = new T3.Bone(); o.name = b[0]; return o }); gr.rest = [];
      GBN.forEach((b, i) => { const q = abs[i], pp = b[1] >= 0 ? abs[b[1]] : [0, 0, 0]; gr.rest[i] = new T3.Vector3(q[0] - pp[0], q[1] - pp[1], q[2] - pp[2]); bones[i].position.copy(gr.rest[i]); if (b[1] >= 0) bones[b[1]].add(bones[i]) });
      const sm = new T3.SkinnedMesh(ge, skinMat(mat)); sm.add(bones[0]); sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false; gr.g.add(sm); gr.g.updateMatrixWorld(true); sm.bind(new T3.Skeleton(bones));
      // launch points for the prickle volley, riding on the chest bone
      gr.loc = []; for (const [y, z] of GBACK) for (const x of [-.04, .04]) { const p = gn([x, y, z]), c = abs[1], o = new T3.Object3D(); o.position.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]); bones[1].add(o); gr.loc.push(o) }
      gr.mesh = sm; gr.bones = bones; gr.ready = true; gr.g.visible = !!S.gruff; res(n);
    }, rej);
  });
}
function setGrH(h) { gr.H = h; gr.g.scale.setScalar(h) }
function gruffApply() { gr.g.visible = !!(S.gruff && gr.ready && !(world && world.lab)); if (!S.gruff && S.focus === 'gruffalo') { S.focus = 'dragon'; focusChanged() } }
function placeGr() { gr.y = lerp(gr.y, EL(gr.x, gr.z), .35); gr.g.position.set(gr.x, gr.y, gr.z); gr.g.rotation.y = gr.hdg; gr.g.scale.setScalar(gr.H) }
function placeGruffStart() {
  gr.target = null; gr.atk = null; gr.mode = 'walk'; gr.v = 0; gr.phase = 0; gr.cd = { prickle: 3.5, slam: 3, charge: 9 }; gr.lastStep = [0, 0]; gr.vt = 0; gr.headYaw = 0; gr.think = 0; resetQuills(); POI.length = 0;
  let gx = mon.x - 120, gz = mon.z - 90;
  if (!world.lab && city.B.length) {
    const a0 = rnd() * TAU, cx = mon.x + Math.cos(a0) * 170, cz = mon.z + Math.sin(a0) * 170; let found = false;
    for (let d = 0; d < 500 && !found; d += 10) for (let k = 0, n = d ? Math.ceil(d / 5) : 1; k < n && !found; k++) { const an = k / n * TAU, x = cx + Math.cos(an) * d, z = cz + Math.sin(an) * d; let hit = false; queryB(x, z, 14, () => { hit = true }); if (!hit && Math.hypot(x - wit.x, z - wit.z) > 60) { gx = x; gz = z; found = true } }
  }
  gr.x = gx; gr.z = gz; gr.hdg = Math.atan2(mon.x - gx, mon.z - gz) + rr(-1.2, 1.2); gr.y = EL(gx, gz); setGrH(S.gH); placeGr(); gr.g.visible = !!(S.gruff && gr.ready && !world.lab);
}
function pickGTarget() {
  const B = city.B, H = gr.H; let best = null, bs = 1e18;
  for (const b of B) {
    if (b.st !== 0 || claimed(b, gr)) continue; const dx = b.cx - gr.x, dz = b.cz - gr.z, d = Math.hypot(dx, dz), ang = Math.abs(wrapA(Math.atan2(dx, dz) - gr.hdg));
    let s = d * (1 + .6 * ang / Math.PI); if (d < H) s += H * 3; if (s < bs) { bs = s; best = b }
  }
  gr.target = best; return best;
}

/* ---- prickles: purple quills lobbed from his back. They stick in the building, and the poison eats it until it collapses */
const QN = 140, QL = [], QFREE = [], POI = [];
const quillMesh = new T3.InstancedMesh(new T3.ConeGeometry(.5, 1, 6, 1), new T3.MeshStandardMaterial({ color: 0x7a35a8, emissive: 0x4a1280, emissiveIntensity: .9, roughness: .45 }), QN);
quillMesh.frustumCulled = false; quillMesh.instanceMatrix.setUsage(T3.DynamicDrawUsage); scene.add(quillMesh);
const _qm = new T3.Matrix4(), _qq = new T3.Quaternion(), _qp = new T3.Vector3(), _qs = new T3.Vector3(), _qd = new T3.Vector3(), _qy = new T3.Vector3(0, 1, 0);
function setQ(i, x, y, z, dir, len, rad) { _qq.setFromUnitVectors(_qy, dir); _qm.compose(_qp.set(x, y, z), _qq, _qs.set(Math.max(rad, 1e-4), Math.max(len, 1e-4), Math.max(rad, 1e-4))); quillMesh.setMatrixAt(i, _qm) }
function zeroQ(i) { _qm.compose(_qp.set(0, -9999, 0), _qq.identity(), _qs.set(1e-4, 1e-4, 1e-4)); quillMesh.setMatrixAt(i, _qm) }
function resetQuills() { QL.length = 0; QFREE.length = 0; for (let i = QN - 1; i >= 0; i--) { QFREE.push(i); zeroQ(i) } quillMesh.instanceMatrix.needsUpdate = true }
resetQuills();
function spawnQuill(o) {
  if (!QFREE.length) return; o.i = QFREE.pop(); o.st = 0; o.t = -(o.delay || 0); o.dir = new T3.Vector3(0, 1, 0); QL.push(o);
}
let lastThunk = 0;
function poisonHit(q) {
  const H = gr.H, x = q.ex, y = q.ey, z = q.ez, b = q.b;
  for (let i = 0; i < 3; i++) smokeP.e(x + rr(-1, 1), y + rr(-1, 1), z + rr(-1, 1), rr(-2, 2), rr(1, 4), rr(-2, 2), rr(1.6, 3), H * .05, H * .22, .8, .3, [.45, .9, .25], [.1, .28, .1], .8);
  for (let i = 0; i < 4; i++) fireP.e(x, y, z, rr(-1, 1) * H * .3, rr(0, 1) * H * .35, rr(-1, 1) * H * .3, rr(.4, .9), H * .035, H * .006, 1.2, -8, [.9, .6, 1], [.4, .1, .7], 1, 0);
  const now = performance.now(); if (now - lastThunk > 70) { lastThunk = now; sfx.thunk(x, z) }
  if (b && b.st === 0) { if (!b.gpz) { b.gpz = 1; b.gpt = 0; b.gpT = rr(1.3, 2.2); b.gpa = 0; POI.push(b); flash(b.cx, b.base + Math.min(b.h * .5, 40), b.cz, 0x88ff55, 380 * H / 40 + 120, .5) } else { b.gpz++; b.gpT = Math.max(b.gpT, b.gpt + rr(.9, 1.6)) } }
}
function updateQuills(dt) {
  if (!QL.length) return; const H = gr.H; let dirty = false;
  for (let k = QL.length - 1; k >= 0; k--) {
    const q = QL[k]; q.t += dt;
    if (q.st === 0) {
      if (q.t < 0) continue;
      const u = Math.min(1, q.t / q.T), px = lerp(q.sx, q.ex, u), pz = lerp(q.sz, q.ez, u), py = lerp(q.sy, q.ey, u) + q.arc * 4 * u * (1 - u);
      _qd.set(q.ex - q.sx, q.ey - q.sy + q.arc * 4 * (1 - 2 * u), q.ez - q.sz).normalize(); q.dir.copy(_qd); setQ(q.i, px, py, pz, _qd, q.len, q.rad); dirty = true;
      if (rnd() < dt * 60 * det().part) fireP.e(px, py, pz, rr(-1, 1) * H * .05, rr(-1, 1) * H * .05, rr(-1, 1) * H * .05, rr(.3, .5), H * .04, H * .005, 1.2, 0, [.85, .55, 1], [.3, .08, .6], .8, 0);
      if (rnd() < dt * 14) smokeP.e(px, py, pz, 0, 0, 0, rr(.8, 1.4), H * .03, H * .09, .5, .2, [.5, .95, .3], [.1, .3, .1], .3);
      if (u >= 1) { q.st = 1; q.life = rr(5, 8); q.cx = q.ex - q.dir.x * q.len * .35; q.cy = q.ey - q.dir.y * q.len * .35; q.cz = q.ez - q.dir.z * q.len * .35; q.vy = 0; setQ(q.i, q.cx, q.cy, q.cz, q.dir, q.len, q.rad); poisonHit(q) }
    } else {
      q.life -= dt; let upd = q.life < 1;
      if (q.b && q.b.st >= 2) { if (q.fd === undefined) q.fd = q.b.st === 3 ? 0 : rr(.1, 1.3); q.fd -= dt; if (q.fd <= 0) { q.vy -= 45 * dt; q.cy += q.vy * dt; const g = EL(q.cx, q.cz) + q.len * .25; if (q.cy < g) { q.cy = g; q.vy = 0 } upd = true } }
      if (upd) { const f = Math.max(0, Math.min(1, q.life)); setQ(q.i, q.cx, q.cy, q.cz, q.dir, q.len * f, q.rad * f); dirty = true }
      if (q.life <= 0) { zeroQ(q.i); QFREE.push(q.i); QL.splice(k, 1); dirty = true }
    }
  }
  if (dirty) quillMesh.instanceMatrix.needsUpdate = true;
}
function updatePoison(dt) {
  const H = gr.H;
  for (let k = POI.length - 1; k >= 0; k--) {
    const b = POI[k]; if (b.st === 3) { POI.splice(k, 1); continue } b.gpt += dt;
    if (b.st === 2 && b.gpt > 7) { POI.splice(k, 1); continue }
    b.gpa += dt * (b.st === 0 ? 10 + b.gpz * 6 : 14) * det().part;
    while (b.gpa > 1) { b.gpa--; const p = b.pts[Math.floor(rnd() * b.pts.length)], x = lerp(p[0], b.cx, rnd() * .5), z = lerp(p[1], b.cz, rnd() * .5), y = b.base + rr(.15, 1) * Math.min(b.h, 60); if (rnd() < .6) fireP.e(x, y, z, rr(-1, 1), rr(2, 5), rr(-1, 1), rr(.8, 1.5), 2.5, 7, .8, 1, [.45, 1, .3], [.1, .5, .15], .5); smokeP.e(x, y, z, rr(-1, 1), rr(1, 4), rr(-1, 1), rr(1.5, 3), 2, 9, .6, .4, [.5, .95, .3], [.12, .3, .12], .6) }
    if (b.st === 0 && b.gpt >= b.gpT) { hitB(b, gr.x, gr.z, 1.2, 0, { slow: 2 }); b.gpt = 0 }
  }
}
function castPrickle(A) {
  const H = gr.H, b = A.b; gr.g.updateMatrixWorld(true); sfx.quill(gr.x, gr.z); addTrauma(.25, gr.x, gr.y + H * .5, gr.z);
  const list = []; queryB(b.cx, b.cz, H * 2.2, n => { if (n.st === 0 && n !== b && !n.gpz) list.push(n) });
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]] } list.unshift(b);
  let qi = 0; const nl = Math.min(10, list.length);
  for (let i = 0; i < nl; i++) {
    const n = list[i], cnt = i === 0 ? 6 : 2;
    for (let j = 0; j < cnt; j++) {
      const loc = gr.loc[(qi * 5 + j * 3) % gr.loc.length]; wpos(loc, _qp);
      const dx = n.cx - _qp.x, dz = n.cz - _qp.z, l = Math.hypot(dx, dz) || 1, ex = n.cx - dx / l * n.rad * rr(.5, .9) + rr(-1, 1) * n.rad * .3, ez = n.cz - dz / l * n.rad * rr(.5, .9) + rr(-1, 1) * n.rad * .3, ey = n.base + rr(.2, .85) * Math.min(n.h, 45), len = Math.hypot(ex - _qp.x, ey - _qp.y, ez - _qp.z);
      spawnQuill({ b: n, sx: _qp.x, sy: _qp.y, sz: _qp.z, ex, ey, ez, T: clamp(len / (10 * H), .75, 1.5) * rr(.9, 1.1), delay: qi * .03 + rr(0, .05), arc: Math.max(.2 * len, H * 1.1), len: H * .25 * rr(.8, 1.2), rad: H * .042 });
      if (qi % 2 === 0) { flash(_qp.x, _qp.y, _qp.z, 0xb060ff, 260 * H / 40, .35); for (let m = 0; m < 3; m++) fireP.e(_qp.x, _qp.y, _qp.z, rr(-1, 1) * H * .35, rr(.2, 1) * H * .5, rr(-1, 1) * H * .35, rr(.4, .8), H * .05, H * .01, 1, -3, [.9, .6, 1], [.3, .1, .6], 1, 0) }
      qi++;
    }
  }
}

/* ---- pose: waddle, tail wag, prickle wind-up, claw slam, charge */
function gFoot(side) {
  const H = gr.H, fx = Math.sin(gr.hdg), fz = Math.cos(gr.hdg), lx = fz, lz = -fx, x = gr.x + fx * .05 * H + lx * side * .09 * H, z = gr.z + fz * .05 * H + lz * side * .09 * H, ch = gr.atk && gr.atk.type === 'charge' && gr.atk.ph === 1;
  addTrauma((ch ? .09 : .06) * Math.min(1, H / 60), x, EL(x, z), z); puffDust(x, EL(x, z), z, ch ? 5 : 3, H * .1, .9); agentsBlast(x, z, .09 * H, 0, 'crush'); agentsEvent(x, z, .12 * H); sfx.step(x, z);
  if (S.gTrample) queryB(x, z, .11 * H, (b, d) => { if (b.st === 0) hitB(b, x, z, .9, d / (.2 * H)) });
}
function gruffPose(dt) {
  const B = gr.bones, A = gr.atk, wa = gr.walkAmt, ph = gr.phase, s = Math.sin(ph), c = Math.cos(ph), vic = gr.mode === 'victory', T = simT;
  for (let i = 0; i < B.length; i++) { B[i].quaternion.identity(); B[i].position.copy(gr.rest[i]) }
  let lean = .05 * wa, hp = -.03 * wa, hy = gr.headYaw, tw = -s * .12 * wa, aRx = s * .38 * wa, aLx = -s * .38 * wa, aRz = -.07, aLz = .07, fRx = -.1, fLx = -.1, legA = .42 * wa, drop = 0, sway = s * .05 * wa, shiver = 0;
  fRx -= .12 * Math.max(0, -s) * wa; fLx -= .12 * Math.max(0, s) * wa;
  if (A && A.type === 'prickle') {
    const u = A.u, w = sstep(0, .32, u), t = sstep(.32, .44, u), k = 1 - sstep(.78, 1, u), wt = w * (1 - t);
    lean = (-.32 * wt + .5 * t) * k; hp = (-.55 * wt + .3 * t) * k; aRx = aLx = (-.7 * wt + .25 * t) * k; aRz = -(.1 + (1.2 * wt + .4 * t) * k); aLz = -aRz; fRx = fLx = -(.2 + .8 * wt * k); drop = .02 * t * k; legA = 0; tw = 0; sway = 0; shiver = wt * k;
  } else if (A && A.type === 'slam') {
    const u = A.u, w = sstep(0, .45, u), t = sstep(.45, .56, u), k = 1 - sstep(.74, 1, u), wt = w * (1 - t);
    lean = (-.38 * wt + .58 * t) * k; hp = (-.45 * wt + .35 * t) * k; aRx = aLx = (-2.75 * wt - .75 * t) * k; aRz = -(.12 + (.3 * wt + .1 * t) * k); aLz = -aRz; fRx = fLx = -(.15 + .35 * wt * k); drop = (.045 * t - .01 * wt) * k; legA = 0; tw = 0; sway = 0;
  } else if (A && A.type === 'charge') {
    if (A.ph === 0) { const q = sstep(0, .4, A.t); lean = .4 * q; hp = .55 * q; aRx = aLx = .7 * q; aRz = -.1 - .35 * q; aLz = -aRz; fRx = fLx = -.5 * q; drop = .03 * q; legA = .1; tw = 0; sway = 0 }
    else if (A.ph === 1) { lean = .42; hp = .5; aRx = s * .9 + .4; aLx = -s * .9 + .4; aRz = -.2; aLz = .2; fRx = fLx = -.9; legA = .75 * wa; tw = -s * .2 * wa; sway = s * .08 * wa }
    else { const q = 1 - sstep(0, .8, A.t); lean = .5 * q; hp = .4 * q; aRx = aLx = -.8 * q; aRz = -.2; aLz = .2; fRx = fLx = -.4 * q; legA = 0; tw = 0; sway = 0 }
  } else if (vic) {
    lean = -.15; hp = -.45; aRx = aLx = -2.7 + Math.sin(T * 7) * .15; aRz = -(.3 + Math.sin(T * 3.5) * .1); aLz = -aRz; fRx = fLx = -.3; legA = 0; tw = Math.sin(T * 3.5) * .08; sway = 0;
  }
  const br = Math.sin(T * 1.7) * .012;
  B[0].position.y += .013 * Math.cos(ph * 2) * wa - drop + (vic ? Math.abs(Math.sin(T * 3.5)) * .015 : 0); B[0].rotation.set(0, s * .1 * wa, sway);
  B[1].rotation.set(lean + br, tw + Math.sin(T * 55) * .03 * shiver, -sway * .6 + Math.sin(T * 47) * .025 * shiver);
  B[2].rotation.set(hp - br, hy, 0);
  B[7].rotation.x = -s * legA; B[8].rotation.x = s * legA; B[7].position.y += Math.max(0, c) * .02 * wa; B[8].position.y += Math.max(0, -c) * .02 * wa;
  B[3].rotation.set(aRx, 0, aRz); B[4].rotation.set(fRx, 0, 0); B[5].rotation.set(aLx, 0, aLz); B[6].rotation.set(fLx, 0, 0);
  const wag = .5 + .5 * wa; B[9].rotation.set(-.1 * wa * Math.abs(c), Math.sin(T * 2.1) * .22 * wag + s * .25 * wa, 0); B[10].rotation.set(0, Math.sin(T * 2.1 - .9) * .35 * wag + s * .2 * wa, 0);
  gr.g.updateMatrixWorld(true);
  if (shiver > .05 && Math.random() < dt * 90 * shiver * det().part) { const l = gr.loc[Math.floor(rnd() * gr.loc.length)]; wpos(l, _qp); fireP.e(_qp.x, _qp.y, _qp.z, rr(-1, 1) * gr.H * .2, rr(.2, 1) * gr.H * .3, rr(-1, 1) * gr.H * .2, rr(.4, .8), gr.H * .04, gr.H * .008, 1, -3, [.9, .6, 1], [.35, .1, .65], 1, 0) }
}

/* ---- behaviour */
function gruffUpdate(dt) {
  const on = !!(S.gruff && gr.ready && !world.lab); gr.g.visible = on; if (!on) return;
  const H = gr.H; for (const k in gr.cd) gr.cd[k] -= dt;
  let tvel = 0, turn = 0, dist = 0, da = 0, dx = 0, dz = 0, tr = 0, turnRate = 1.2; const atk = gr.atk;
  if (gr.mode === 'victory') { gr.vt -= dt; if (gr.vt <= 0) { gr.vt = 1; if (pickGTarget()) gr.mode = 'walk' } }
  else if (!gr.target || gr.target.st !== 0) { if (!atk && !pickGTarget()) { gr.mode = 'victory'; gr.vt = 1; gr.atk = null } }
  const tgt = gr.mode === 'walk' ? gr.target : null;
  if (tgt) {
    dx = tgt.cx - gr.x; dz = tgt.cz - gr.z; dist = Math.hypot(dx, dz); da = wrapA(Math.atan2(dx, dz) - gr.hdg); tr = tgt.rad || 0; turn = clamp(da * 2.5, -1, 1);
    const d0 = dist - tr * .5, anyAtk = S.gPrickle || S.gSlam || S.gCharge, far = S.gPrickle && gr.cd.prickle <= 0 && d0 > H * 1.5;
    const want = !anyAtk ? H * .1 : far ? H * S.gRange * .72 + tr * .5 : H * .7 + tr * .4;
    tvel = dist > want ? S.gSpeed * (1 - Math.min(Math.abs(da) / 1.3, .85)) : 0;
  }
  if (gr.mode === 'victory') tvel = 0;
  if (atk) {
    if (atk.type === 'charge') {
      atk.t += dt; const b = atk.b, ddx = b.cx - gr.x, ddz = b.cz - gr.z, dd = Math.hypot(ddx, ddz), dda = wrapA(Math.atan2(ddx, ddz) - gr.hdg); turn = clamp(dda * 3, -1, 1);
      if (atk.ph === 0) { tvel = 0; turnRate = 1.8; if (atk.t > .55) { atk.ph = 1; atk.t = 0; atk.maxT = dd / (S.gSpeed * 2.5) * 1.4 + 1; sfx.growl(gr.x, gr.z) } }
      else if (atk.ph === 1) { tvel = S.gSpeed * 2.5; turnRate = 1.6; if (dd - b.rad * .6 < H * .5 || atk.t > atk.maxT) { if (dd - b.rad * .6 < H * .9) gruffRam(b); atk.ph = 2; atk.t = 0 } }
      else { tvel = 0; if (atk.t > .9) { gr.atk = null; gr.cd.charge = rr(10, 16) / S.gRate } }
    } else { tvel = 0; turnRate = .6; atk.u += dt / atk.dur; if (atk.b) { turn = clamp(wrapA(Math.atan2(atk.b.cx - gr.x, atk.b.cz - gr.z) - gr.hdg) * 2.5, -1, 1) } }
  }
  const chg = atk && atk.type === 'charge' && atk.ph === 1;
  gr.v = lerp(gr.v, tvel, 1 - Math.exp(-dt * (chg ? 4 : 2.5))); gr.hdg += turn * dt * turnRate;
  const fx = Math.sin(gr.hdg), fz = Math.cos(gr.hdg); gr.x += fx * gr.v * dt; gr.z += fz * gr.v * dt;
  gr.phase += gr.v * dt / (H * .7) * TAU; gr.walkAmt = clamp(gr.v / (S.gSpeed * .5), 0, 1.25);
  gr.headYaw = lerp(gr.headYaw, tgt ? clamp(da, -.5, .5) * .6 : 0, 1 - Math.exp(-dt * 4));
  if (S.gTrample && gr.v > .5) { const R = (chg ? .3 : .17) * H, cx = gr.x + fx * .08 * H, cz = gr.z + fz * .08 * H; queryB(cx, cz, R, (b, d) => { if (b.st === 0 && (b.h < 1.1 * H || d < R * .6)) hitB(b, cx, cz, chg ? 1.4 : .8, d / R) }) }
  const pr = gr.lastStep; if (gr.v > 1.2) for (let s = 0; s < 2; s++) { const cs = Math.cos(s ? gr.phase + Math.PI : gr.phase); if (pr[s] > 0 && cs <= 0) gFoot(s ? -1 : 1); pr[s] = cs }
  if (!atk && tgt) {
    gr.think -= dt;
    if (gr.think <= 0) {
      gr.think = .3; const d = dist - tr * .5;
      if (S.gCharge && gr.cd.charge <= 0 && d > H * 3 && d < H * 9 && Math.abs(da) < .5) { gr.atk = { type: 'charge', ph: 0, t: 0, u: 0, b: tgt }; sfx.growl(gr.x, gr.z) }
      else if (S.gPrickle && gr.cd.prickle <= 0 && d < H * S.gRange * 1.05 && d > H * 1.4 && Math.abs(da) < .45) { gr.atk = { type: 'prickle', u: 0, dur: 2.3, fired: false, b: tgt }; gr.cd.prickle = Math.max(3, 6.5 / S.gRate * rr(.8, 1.3)); sfx.growl(gr.x, gr.z) }
      else if (S.gSlam && gr.cd.slam <= 0 && d < H * 1.2 && Math.abs(da) < .7) { gr.atk = { type: 'slam', u: 0, dur: 1.7, fired: false, b: tgt }; gr.cd.slam = Math.max(2.5, 5 / S.gRate * rr(.8, 1.3)) }
    }
  }
  placeGr(); gruffPose(dt);
  const A = gr.atk;
  if (A && A.type === 'prickle') { if (!A.fired && A.u >= .4) { A.fired = true; castPrickle(A) } if (A.u >= 1) gr.atk = null }
  else if (A && A.type === 'slam') { if (!A.fired && A.u >= .55) { A.fired = true; gruffSlam(A) } if (A.u >= 1) gr.atk = null }
  else if (gr.mode === 'victory' && Math.random() < dt * 8) { const l = gr.loc[Math.floor(rnd() * gr.loc.length)]; wpos(l, _qp); sparks(_qp.x, _qp.y, _qp.z, 3, H * .8) }
}
function gruffSlam(A) {
  const H = gr.H, fx = Math.sin(gr.hdg), fz = Math.cos(gr.hdg), x = gr.x + fx * .72 * H, z = gr.z + fz * .72 * H, gy = EL(x, z), R = .8 * H * S.gBlast;
  addTrauma(.8, x, gy, z); shockwave(x, gy + .5, z, R * 1.5, 1.1, [.85, .95, .6]); flash(x, gy + 6, z, 0xffcc88, 420, .45); puffDust(x, gy, z, 30, H * .4, 3); sparks(x, gy + 2, z, 14, H * .7);
  queryB(x, z, R, (b, d) => { if (b.st < 2) hitB(b, x, z, 1.9, d / R * 1.2) }); if (A.b && A.b.st < 2) hitB(A.b, x, z, 2.1, .3);
  agentsStomp(x, z, H); agentsBlast(x, z, R, 16, 'fling'); agentsEvent(x, z, R * 1.3); treesBlast(x, z, R, 'crush', fx, fz);
}
function gruffRam(b) {
  const H = gr.H, fx = Math.sin(gr.hdg), fz = Math.cos(gr.hdg), x = gr.x + fx * .55 * H, z = gr.z + fz * .55 * H, gy = EL(x, z), R = .62 * H * S.gBlast;
  addTrauma(.9, x, gy, z); shockwave(x, gy + .5, z, R * 1.8, 1, [.9, .8, .55]); flash(x, gy + H * .3, z, 0xffbb77, 500, .5); puffDust(x, gy, z, 34, H * .45, 3.4); sparks(x, gy + H * .3, z, 18, H * .8); sfx.stomp(x, z); sfx.boom(x, z, 1);
  queryB(x, z, R, (n, d) => { if (n.st < 2) hitB(n, x, z, 2.4, d / R) }); if (b.st < 2) hitB(b, x, z, 3, 0);
  agentsBlast(x, z, R * 1.2, 18, 'fling'); agentsEvent(x, z, R * 1.5); treesBlast(x, z, R * 1.2, 'crush', fx, fz);
}
const ACTOR_NAMES = { dragon: 'Dragon', witch: 'Witch', gruffalo: 'Gruffalo', stickman: 'Stickman' };
function updateFocusBtn() { if (focusBtn) focusBtn.innerHTML = 'Follow: ' + (ACTOR_NAMES[S.focus] || 'Dragon') + '<small>T</small>' }
function toggleFocus() {
  const a = ['dragon']; if (S.witch && wit.ready) a.push('witch'); if (S.gruff && gr.ready) a.push('gruffalo'); if (S.stick && sk.ready) a.push('stickman');
  if (a.length < 2) { toast('Only the dragon is in the scene', 1400); return }
  S.focus = a[(a.indexOf(S.focus) + 1) % a.length] || 'dragon'; saveS(); focusChanged(); toast('Camera follows the ' + ACTOR_NAMES[S.focus].toLowerCase(), 1200);
}

/* ============================================================ STICKMAN: fourth actor. Laser beams from his eyes */
const SK_S = 1.9022, SK_Y0 = .9514; // model height; how far the feet are below the origin (model units)
const kn = a => [a[0] / SK_S, (a[1] + SK_Y0) / SK_S, a[2] / SK_S];
// joints in model units (he faces +z, his right side has negative x)
const KJ = { hips: [0, -.2, -.1], chest: [0, .1, -.11], head: [0, .4, -.09], shR: [-.15, .28, -.11], mdR: [-.30, .07, -.17], elR: [-.46, -.12, -.06], wrR: [-.54, -.30, .05], tpR: [-.60, -.45, .10], hpR: [-.055, -.22, -.1], knR: [-.16, -.53, -.04], anR: [-.17, -.83, -.1] };
const KEYE = [-.057, .594, .055]; // right eye (model units), left is mirrored
const KBN = [['hips', -1, KJ.hips], ['chest', 0, KJ.chest], ['head', 1, KJ.head], ['armR', 1, KJ.shR], ['foreR', 3, KJ.elR], ['armL', 1, mxj(KJ.shR)], ['foreL', 5, mxj(KJ.elR)], ['thighR', 0, KJ.hpR], ['shinR', 7, KJ.knR], ['thighL', 0, mxj(KJ.hpR)], ['shinL', 9, mxj(KJ.knR)]];
function stickWeights(A, n) {
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), W = new Float32Array(11), ord = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const armP = sg => [KJ.shR, KJ.mdR, KJ.elR, KJ.wrR, KJ.tpR].map(j => [j[0] * sg, j[1], j[2]]), AR = armP(1), AL = armP(-1), dj = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), E = dj(KJ.shR, KJ.mdR) + dj(KJ.mdR, KJ.elR);
  const armW = (P, x, y, z, sg) => { const [d, a] = polyDist(P, x, y, z, -.3); return [Math.max((1 - sstep(.055, .09, d)) * sstep(-.05, .12, a) * sstep(.115, .16, -x * sg), sstep(.22, .3, -x * sg) * sstep(-.6, -.52, y) * (1 - sstep(.34, .42, y))), sstep(E - .04, E + .04, a)] };
  for (let v = 0; v < n; v++) {
    const x = A[v * 3], y = A[v * 3 + 1], z = A[v * 3 + 2]; W.fill(0);
    const [aR, fR] = armW(AR, x, y, z, 1), [aL, fL] = armW(AL, x, y, z, -1);
    W[3] = aR * (1 - fR); W[4] = aR * fR; W[5] = aL * (1 - fL); W[6] = aL * fL;
    const r = Math.max(0, 1 - aR - aL), hW = sstep(.34, .46, y); W[2] = r * hW; const r2 = r * (1 - hW);
    const wl = r2 * (1 - sstep(-.34, -.22, y)) * (1 - sstep(.2, .3, Math.abs(x)) * sstep(-.6, -.5, y)), sL = sstep(-.02, .02, x), shin = sstep(-.48, -.58, y); // sstep falls when a > b
    W[8] = wl * (1 - sL) * shin; W[7] = wl * (1 - sL) * (1 - shin); W[10] = wl * sL * shin; W[9] = wl * sL * (1 - shin);
    const r3 = r2 - wl, cW = sstep(-.12, .12, y); W[1] = r3 * cW; W[0] = r3 * (1 - cW);
    ord.sort((a, b) => W[b] - W[a]); let s = 0; for (let k = 0; k < 4; k++) s += W[ord[k]]; s = s || 1;
    for (let k = 0; k < 4; k++) { si[v * 4 + k] = ord[k]; sw[v * 4 + k] = W[ord[k]] / s }
  }
  return { si, sw };
}
function loadStick(ab) {
  return new Promise((res, rej) => {
    new T3.GLTFLoader().parse(ab, '', g => {
      let mesh = null; g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o }); if (!mesh) return rej(new Error('No mesh found in the Stickman GLB'));
      mesh.updateWorldMatrix(true, false); const src = mesh.geometry, pa0 = src.attributes.position, na0 = src.attributes.normal, ua0 = src.attributes.uv, n = pa0.count, PA = new Float32Array(n * 3), v3 = new T3.Vector3();
      const ge = new T3.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), nm = new T3.Matrix3().getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < n; i++) {
        v3.set(pa0.getX(i), pa0.getY(i), pa0.getZ(i)).applyMatrix4(mesh.matrixWorld); PA[i * 3] = v3.x; PA[i * 3 + 1] = v3.y; PA[i * 3 + 2] = v3.z;
        P[i * 3] = v3.x / SK_S; P[i * 3 + 1] = (v3.y + SK_Y0) / SK_S; P[i * 3 + 2] = v3.z / SK_S;
        v3.set(na0.getX(i), na0.getY(i), na0.getZ(i)).applyMatrix3(nm).normalize(); N[i * 3] = v3.x; N[i * 3 + 1] = v3.y; N[i * 3 + 2] = v3.z; U[i * 2] = ua0.getX(i); U[i * 2 + 1] = ua0.getY(i);
      }
      const { si, sw } = stickWeights(PA, n);
      ge.setAttribute('position', new T3.BufferAttribute(P, 3)); ge.setAttribute('normal', new T3.BufferAttribute(N, 3)); ge.setAttribute('uv', new T3.BufferAttribute(U, 2)); ge.setIndex(src.index.clone());
      ge.setAttribute('skinIndex', new T3.BufferAttribute(si, 4)); ge.setAttribute('skinWeight', new T3.BufferAttribute(sw, 4)); ge.computeBoundingSphere();
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; mat.side = T3.FrontSide; mat.envMapIntensity = .8; mat.metalness = 0; mat.roughness = .85; if (mat.map) { mat.emissive = new T3.Color(1, 1, 1); mat.emissiveMap = mat.map; mat.emissiveIntensity = .12 } mat.needsUpdate = true;
      const abs = KBN.map(b => kn(b[2])), bones = KBN.map(b => { const o = new T3.Bone(); o.name = b[0]; return o }); sk.rest = [];
      KBN.forEach((b, i) => { const q = abs[i], pp = b[1] >= 0 ? abs[b[1]] : [0, 0, 0]; sk.rest[i] = new T3.Vector3(q[0] - pp[0], q[1] - pp[1], q[2] - pp[2]); bones[i].position.copy(sk.rest[i]); if (b[1] >= 0) bones[b[1]].add(bones[i]) });
      const sm = new T3.SkinnedMesh(ge, skinMat(mat)); sm.add(bones[0]); sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false; sk.g.add(sm); sk.g.updateMatrixWorld(true); sm.bind(new T3.Skeleton(bones));
      // eyes: locators on the head bone, each with a glow sprite that charges before a laser
      sk.eye = []; sk.spr = [];
      for (const sg of [1, -1]) {
        const p = kn([KEYE[0] * sg, KEYE[1], KEYE[2]]), c = abs[2], o = new T3.Object3D(); o.position.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]); bones[2].add(o); sk.eye.push(o);
        const spr = new T3.Sprite(new T3.SpriteMaterial({ map: glowTex(), color: 0xff3010, blending: T3.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); spr.scale.set(.001, .001, 1); spr.renderOrder = 13; o.add(spr); sk.spr.push(spr);
      }
      sk.mesh = sm; sk.bones = bones; sk.ready = true; sk.g.visible = !!S.stick; res(n);
    }, rej);
  });
}
function setSkH(h) { sk.H = h; sk.g.scale.setScalar(h) }
function stickApply() { sk.g.visible = !!(S.stick && sk.ready && !(world && world.lab)); if (!S.stick) { hideLaser(); if (S.focus === 'stickman') { S.focus = 'dragon'; focusChanged() } } }
function placeSk() { sk.y = lerp(sk.y, EL(sk.x, sk.z), .35); sk.g.position.set(sk.x, sk.y, sk.z); sk.g.rotation.y = sk.hdg; sk.g.scale.setScalar(sk.H) }
function placeStickStart() {
  sk.target = null; sk.atk = null; sk.mode = 'walk'; sk.v = 0; sk.phase = 0; sk.cd = { laser: 4 }; sk.lastStep = [0, 0]; sk.vt = 0; sk.think = 0; sk.glow = 0; hideLaser();
  let gx = mon.x + 110, gz = mon.z + 100;
  if (!world.lab && city.B.length) {
    const a0 = rnd() * TAU, cx = mon.x + Math.cos(a0) * 190, cz = mon.z + Math.sin(a0) * 190; let found = false;
    for (let d = 0; d < 500 && !found; d += 10) for (let k = 0, n = d ? Math.ceil(d / 5) : 1; k < n && !found; k++) { const an = k / n * TAU, x = cx + Math.cos(an) * d, z = cz + Math.sin(an) * d; let hit = false; queryB(x, z, 14, () => { hit = true }); if (!hit && Math.hypot(x - wit.x, z - wit.z) > 60 && Math.hypot(x - gr.x, z - gr.z) > 60) { gx = x; gz = z; found = true } }
  }
  sk.x = gx; sk.z = gz; sk.hdg = Math.atan2(mon.x - gx, mon.z - gz) + rr(-1.2, 1.2); sk.y = EL(gx, gz); setSkH(S.kH); placeSk(); sk.g.visible = !!(S.stick && sk.ready && !world.lab);
}
function pickKTarget() {
  const B = city.B, H = sk.H; let best = null, bs = 1e18;
  for (const b of B) {
    if (b.st !== 0 || claimed(b, sk)) continue; const dx = b.cx - sk.x, dz = b.cz - sk.z, d = Math.hypot(dx, dz), ang = Math.abs(wrapA(Math.atan2(dx, dz) - sk.hdg));
    let s = d * (1 + .6 * ang / Math.PI); if (d < H) s += H * 3; if (s < bs) { bs = s; best = b }
  }
  sk.target = best; return best;
}

/* ---- laser beams: two additive cylinders per eye (glow + hot core), a glow at the impact point */
const LZ = { on: false, aim: new T3.Vector3(), end: new T3.Vector3(), out: [], core: [], hit: null, light: 0 };
{
  const cyl = new T3.CylinderGeometry(1, 1, 1, 10, 1, true), mo = new T3.MeshBasicMaterial({ color: 0xff1e1e, transparent: true, opacity: .55, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: T3.DoubleSide }), mc = new T3.MeshBasicMaterial({ color: 0xffe6e0, transparent: true, opacity: 1, blending: T3.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: T3.DoubleSide });
  for (let i = 0; i < 2; i++) for (const [arr, m, ro] of [[LZ.out, mo, 12], [LZ.core, mc, 13]]) { const o = new T3.Mesh(cyl, m); o.frustumCulled = false; o.visible = false; o.renderOrder = ro; scene.add(o); arr.push(o) }
  LZ.hit = new T3.Sprite(new T3.SpriteMaterial({ map: glowTex(), color: 0xff4020, blending: T3.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); LZ.hit.renderOrder = 14; LZ.hit.visible = false; scene.add(LZ.hit);
}
const _lv = new T3.Vector3(), _ld = new T3.Vector3(), _lm = new T3.Vector3();
function setBeam(o, a, b, rad) { _ld.subVectors(b, a); const len = _ld.length() || 1; o.position.copy(_lm.addVectors(a, b).multiplyScalar(.5)); o.quaternion.setFromUnitVectors(_qy, _ld.multiplyScalar(1 / len)); o.scale.set(rad, len, rad); o.visible = true }
function hideLaser() { LZ.on = false; for (const o of LZ.out) o.visible = false; for (const o of LZ.core) o.visible = false; LZ.hit.visible = false }
function laserAimAt(A, s) { // position along the sweep path
  const e = s * s * (3 - 2 * s); LZ.aim.set(lerp(A.p0[0], A.p1[0], e), lerp(A.p0[1], A.p1[1], e), lerp(A.p0[2], A.p1[2], e)); return LZ.aim;
}
const _lh = { x: 0, y: 0, z: 0 };
function laserTrace(a, b) { // march from the eye toward the aim point and stop at the first standing building or the ground
  const H = sk.H, n = clamp(Math.ceil(a.distanceTo(b) / (H * .1)), 8, 90);
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t); let hit = false;
    queryB(x, z, 0, bb => { if (!hit && bb.st < 2 && y < bb.base + bb.h && y > bb.base - 2 && insidePoly(bb.pts, x, z)) hit = true });
    if (hit || y < EL(x, z) + .3) { _lh.x = x; _lh.y = y; _lh.z = z; return _lh }
  }
  _lh.x = b.x; _lh.y = b.y; _lh.z = b.z; return _lh;
}
function startLaser(tgt) {
  const H = sk.H, dx = tgt.cx - sk.x, dz = tgt.cz - sk.z, l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l, sg = rnd() < .5 ? 1 : -1, mode = rnd() < .6 ? 'sweep' : 'chop', hy = tgt.base + clamp(tgt.h * .35, 3, 45);
  const A = { type: 'laser', u: 0, dur: 3.2, b: tgt, mode, p0: null, p1: null, hitT: 0, fx: 0 };
  if (mode === 'sweep') { A.p0 = [tgt.cx - px * 1.6 * H * sg, hy, tgt.cz - pz * 1.6 * H * sg]; A.p1 = [tgt.cx + px * 1.6 * H * sg, hy, tgt.cz + pz * 1.6 * H * sg] }
  else { A.p0 = [tgt.cx, tgt.base + Math.min(tgt.h, 60) + 6, tgt.cz]; A.p1 = [tgt.cx + px * .3 * H * sg, tgt.base + 1, tgt.cz + pz * .3 * H * sg] }
  sk.atk = A; sk.cd.laser = Math.max(3.5, 6 / S.kRate * rr(.8, 1.3)); sfx.laser(sk.x, sk.z);
}
function updateLaser(dt) {
  const A = sk.atk, H = sk.H; let on = false;
  if (A && A.type === 'laser') {
    const u = A.u, charge = sstep(0, .2, u), k = 1 - sstep(.86, 1, u); sk.glow = charge * k;
    on = u >= .2 && u < .88;
    if (on) {
      const path = laserAimAt(A, clamp((u - .2) / .66, 0, 1)); sk.aim = [path.x, path.y, path.z]; wpos(sk.eye[0], _lv); const th = laserTrace(_lv, path), aim = LZ.end.set(th.x, th.y, th.z); const w = (.02 + .004 * Math.sin(simT * 90)) * H * S.kBeam, wc = w * .38, fl = 1 + .12 * Math.sin(simT * 130);
      for (let i = 0; i < 2; i++) { wpos(sk.eye[i], _lv); setBeam(LZ.out[i], _lv, aim, w * fl); setBeam(LZ.core[i], _lv, aim, wc * fl) }
      LZ.hit.visible = true; LZ.hit.position.copy(aim); LZ.hit.scale.setScalar(H * (.32 + .08 * Math.sin(simT * 70)) * S.kBeam); LZ.on = true;
      const gy = EL(aim.x, aim.z), R = H * .1 * S.kBeam;
      // damage: a building burns while the beam is inside its height; after a moment it collapses
      queryB(aim.x, aim.z, R, (b, d) => {
        if (b.st > 1 || aim.y > b.base + b.h + 3 || aim.y < b.base - 3) return;
        b.burn = Math.min(1, b.burn + dt * 2.2); igniteB(b); pushState(b); b.lz = (b.lz || 0) + dt;
        if (b.burn >= 1 || b.lz > .5) hitB(b, aim.x, aim.z, 1.4, d / R, { burn: true, delay: rr(.05, .3), slow: 1.2 });
      });
      A.hitT -= dt; if (A.hitT <= 0) { A.hitT = .12; flash(aim.x, aim.y, aim.z, 0xff4020, 380 * H / 40 + 120, .22); agentsEvent(aim.x, aim.z, H * .4) }
      const pn = Math.max(1, Math.round(3 * det().part));
      for (let i = 0; i < pn; i++) { fireP.e(aim.x, aim.y, aim.z, rr(-1, 1) * H * .4, rr(.1, 1) * H * .5, rr(-1, 1) * H * .4, rr(.4, 1), H * .06, H * .01, 1, -6, [1, .75, .4], [.8, .15, .05], 1, 0) }
      if (rnd() < dt * 20) smokeP.e(aim.x, aim.y, aim.z, rr(-1, 1) * 2, rr(2, 6), rr(-1, 1) * 2, rr(1.5, 3), H * .05, H * .25, .6, .3, [.25, .22, .2], [.08, .07, .07], .5);
      if (aim.y - gy < H * .08 && rnd() < dt * 25) puffDust(aim.x, gy, aim.z, 2, H * .15, .8);
      addTrauma(.06 * Math.min(1.2, H / 40 + .3), aim.x, aim.y, aim.z);
    }
  } else sk.glow = lerp(sk.glow || 0, 0, 1 - Math.exp(-dt * 6));
  if (!on && LZ.on) hideLaser();
  const gs = (sk.glow || 0) * (.1 + .02 * Math.sin(simT * 60)); for (const s of sk.spr) { s.scale.set(gs, gs, 1); s.material.opacity = Math.min(1, sk.glow * 1.4) }
}
function resetLaser() { hideLaser() }

/* ---- pose: stiff long-legged walk, arms swing, eyes aim */
function kFoot(side) {
  const H = sk.H, fx = Math.sin(sk.hdg), fz = Math.cos(sk.hdg), lx = fz, lz = -fx, x = sk.x + fx * .06 * H + lx * side * .09 * H, z = sk.z + fz * .06 * H + lz * side * .09 * H;
  addTrauma(.045 * Math.min(1, H / 60), x, EL(x, z), z); puffDust(x, EL(x, z), z, 2, H * .08, .8); agentsBlast(x, z, .07 * H, 0, 'crush'); agentsEvent(x, z, .1 * H); sfx.step(x, z);
  if (S.kTrample) queryB(x, z, .09 * H, (b, d) => { if (b.st === 0) hitB(b, x, z, .8, d / (.2 * H)) });
}
function stickPose(dt) {
  const B = sk.bones, A = sk.atk, wa = sk.walkAmt, ph = sk.phase, s = Math.sin(ph), c = Math.cos(ph), vic = sk.mode === 'victory', T = simT;
  for (let i = 0; i < B.length; i++) { B[i].quaternion.identity(); B[i].position.copy(sk.rest[i]) }
  let lean = .06 * wa, hp = 0, hy = sk.headYaw, tw = -s * .16 * wa, aRx = s * .55 * wa, aLx = -s * .55 * wa, aRz = .5, aLz = -.5, fRx = -.18, fLx = -.18, legA = .5 * wa, drop = 0, sway = s * .04 * wa, shake = 0;
  if (A && A.type === 'laser') {
    const u = A.u, w = sstep(0, .2, u), k = 1 - sstep(.86, 1, u), wk = w * k;
    lean = .16 * wk; aRz = .5 - .72 * wk; aLz = -aRz; aRx = aLx = .1 * wk; fRx = fLx = -.18 - .5 * wk; legA = 0; tw = 0; sway = 0; drop = .02 * wk; shake = (u >= .2 && u < .88) ? 1 : 0;
    if (sk.aim) { // head looks along the beam
      const hx = sk.aim[0] - sk.x, hz = sk.aim[2] - sk.z, ay = Math.atan2(hx, hz), dyaw = wrapA(ay - sk.hdg), dd = Math.hypot(hx, hz) || 1, eyeY = sk.y + sk.H * .81, pit = Math.atan2(eyeY - sk.aim[1], dd);
      hy = clamp(dyaw, -1, 1) * wk; hp = clamp(pit, -.3, .9) * wk;
    }
  } else if (vic) { lean = -.08; hp = -.3; aRz = -2.4 + Math.sin(T * 7) * .12; aLz = -aRz; aRx = aLx = 0; fRx = fLx = -.1; legA = 0; tw = Math.sin(T * 3.5) * .12; sway = 0 }
  const br = Math.sin(T * 1.7) * .01;
  B[0].position.y += .012 * Math.cos(ph * 2) * wa - drop + (vic ? Math.abs(Math.sin(T * 3.5)) * .02 : 0); B[0].rotation.set(0, s * .12 * wa, sway);
  B[1].rotation.set(lean + br, tw + Math.sin(T * 61) * .012 * shake, -sway * .6 + Math.sin(T * 53) * .012 * shake);
  B[2].rotation.set(hp - br, hy, 0);
  B[7].rotation.x = -s * legA; B[9].rotation.x = s * legA; B[8].rotation.x = .08 + .9 * Math.max(0, c) * wa; B[10].rotation.x = .08 + .9 * Math.max(0, -c) * wa;
  B[3].rotation.set(aRx, 0, aRz); B[4].rotation.set(fRx, 0, 0); B[5].rotation.set(aLx, 0, aLz); B[6].rotation.set(fLx, 0, 0);
  sk.g.updateMatrixWorld(true);
}

/* ---- behaviour */
function stickUpdate(dt) {
  const on = !!(S.stick && sk.ready && !world.lab); sk.g.visible = on; if (!on) { if (LZ.on) hideLaser(); return }
  const H = sk.H; sk.cd.laser -= dt;
  let tvel = 0, turn = 0, dist = 0, da = 0, dx = 0, dz = 0, tr = 0, turnRate = 1.3; const atk = sk.atk;
  if (sk.mode === 'victory') { sk.vt -= dt; if (sk.vt <= 0) { sk.vt = 1; if (pickKTarget()) sk.mode = 'walk' } }
  else if (!sk.target || sk.target.st !== 0) { if (!atk && !pickKTarget()) { sk.mode = 'victory'; sk.vt = 1; sk.atk = null } }
  const tgt = sk.mode === 'walk' ? sk.target : null; let d0 = 0, ready = false;
  if (tgt) {
    dx = tgt.cx - sk.x; dz = tgt.cz - sk.z; dist = Math.hypot(dx, dz); da = wrapA(Math.atan2(dx, dz) - sk.hdg); tr = tgt.rad || 0; turn = clamp(da * 2.5, -1, 1);
    d0 = dist - tr * .5; ready = !!S.kLaser && sk.cd.laser <= 0;
    const want = !S.kLaser ? H * .1 : ready ? H * S.kRange * .7 + tr * .5 : H * .8 + tr * .4;
    tvel = dist > want ? S.kSpeed * (1 - Math.min(Math.abs(da) / 1.3, .85)) : 0;
  }
  if (sk.mode === 'victory') tvel = 0;
  if (atk) { tvel = 0; turnRate = .45; atk.u += dt / atk.dur; if (sk.aim && atk.u > .2) turn = clamp(wrapA(Math.atan2(sk.aim[0] - sk.x, sk.aim[2] - sk.z) - sk.hdg) * 1.2, -1, 1); else if (atk.b) turn = clamp(wrapA(Math.atan2(atk.b.cx - sk.x, atk.b.cz - sk.z) - sk.hdg) * 2.5, -1, 1) }
  sk.v = lerp(sk.v, tvel, 1 - Math.exp(-dt * 2.5)); sk.hdg += turn * dt * turnRate;
  const fx = Math.sin(sk.hdg), fz = Math.cos(sk.hdg); sk.x += fx * sk.v * dt; sk.z += fz * sk.v * dt;
  sk.phase += sk.v * dt / (H * .95) * TAU; sk.walkAmt = clamp(sk.v / (S.kSpeed * .5), 0, 1.25);
  sk.headYaw = lerp(sk.headYaw, tgt && !atk ? clamp(da, -.5, .5) * .6 : 0, 1 - Math.exp(-dt * 4));
  if (S.kTrample && sk.v > .5) { const R = .12 * H, cx = sk.x + fx * .08 * H, cz = sk.z + fz * .08 * H; queryB(cx, cz, R, (b, d) => { if (b.st === 0 && (b.h < .9 * H || d < R * .6)) hitB(b, cx, cz, .7, d / R) }) }
  const pr = sk.lastStep; if (sk.v > 1.2) for (let s = 0; s < 2; s++) { const cs = Math.cos(s ? sk.phase + Math.PI : sk.phase); if (pr[s] > 0 && cs <= 0) kFoot(s ? -1 : 1); pr[s] = cs }
  if (!atk && tgt && ready) { sk.think -= dt; if (sk.think <= 0) { sk.think = .3; if (d0 < H * S.kRange * 1.1 && Math.abs(da) < .5) { sk.aim = null; startLaser(tgt) } } }
  placeSk(); stickPose(dt); updateLaser(dt);
  if (sk.atk && sk.atk.u >= 1) { sk.atk = null; sk.aim = null }
  if (sk.mode === 'victory' && Math.random() < dt * 6) { wpos(sk.eye[0], _lv); sparks(_lv.x, _lv.y, _lv.z, 3, H * .8) }
}

/* ============================================================ shared actor helpers (registry, target claims, separation, shadow window) */
const ACTORS = [mon, wit, gr, sk];
const claimed = (b, self) => !!b.gpz || ACTORS.some(a => a !== self && a.target === b); // another actor is already on this building (or it is poisoned and about to fall)
function separate(a) { // keep the actors from standing inside each other
  if (!a.g.visible) return;
  for (const o of ACTORS) { if (o === a || !o.g.visible) continue; const dx = a.x - o.x, dz = a.z - o.z, d = Math.hypot(dx, dz) || .01, m = (a.H + o.H) * .2; if (d < m) { const k = (m - d) / d * .5; a.x += dx * k; a.z += dz * k } }
}
function shadowCenter(F) { // centre the shadow window on the followed actor, pulled toward the others, and only let actors inside it cast shadows
  let sx = F.x, sz = F.z, n = 1;
  for (const a of ACTORS) if (a !== F && a.g.visible && Math.hypot(a.x - F.x, a.z - F.z) < 600) { sx += a.x; sz += a.z; n++ }
  let cx = sx / n, cz = sz / n; const dx = cx - F.x, dz = cz - F.z, d = Math.hypot(dx, dz), m = 220; if (d > m) { cx = F.x + dx / d * m; cz = F.z + dz / d * m }
  for (const a of ACTORS) if (a.mesh) a.mesh.castShadow = Math.hypot(a.x - cx, a.z - cz) < 400;
  return tv.set(cx, F.y, cz);
}

/* ============================================================ flame emission */
let flameAcc = 0;
function updateFlame(dt) {
  const pv = false;
  if (pv) { const u = rigTest.u, bl = sstep(.16, .28, u) * (1 - sstep(.86, 1, u)); FLAME.on = bl > .05; FLAME.k = bl; FLAME.hit = null; if (FLAME.on) flameAim() }
  const on = FLAME.on && (pv || (mon.atk && mon.atk.type === 'fire'));
  if (!on) { FLAME.on = false; flameLight.intensity *= Math.exp(-dt * 10); return }
  const H = mon.H, sc = H / 80, L = RIG.a.flameLen * H, d = FLAME.dir, P = FLAME.pos; flameAcc += 420 * det().part * S.fireAmt * FLAME.k * dt;
  while (flameAcc > 1) {
    flameAcc--; const life = rr(.7, 1.1), spd = L / life * rr(.8, 1.05), sp = .1;
    tv.set(d.x + rr(-sp, sp), d.y + rr(-sp, sp) * .8, d.z + rr(-sp, sp)).normalize();
    fireP.e(P.x, P.y, P.z, tv.x * spd, tv.y * spd, tv.z * spd, life, 1.3 * sc * rr(.8, 1.3), rr(9, 15) * sc, .35, 3, [1, .72, .28], [.9, .12, .01], .5);
    if (rnd() < .12) { const q = rr(.45, 1); smokeP.e(P.x + d.x * L * q, P.y + d.y * L * q, P.z + d.z * L * q, d.x * 8, 5, d.z * 8, rr(2, 4), 4 * sc, 14 * sc, .5, 1.5, [.1, .09, .08], [.2, .2, .2], .5) }
    if (rnd() < .1) fireP.e(P.x, P.y, P.z, tv.x * spd * 1.2 + rr(-8, 8), tv.y * spd * 1.2 + rr(0, 10), tv.z * spd * 1.2 + rr(-8, 8), rr(.8, 1.8), .7, .2, .2, -12, [1, .9, .5], [1, .3, .05], 1, 0)
  }
  if (FLAME.hit && FLAME.hit[1] < EL(FLAME.hit[0], FLAME.hit[2]) + H * .5) { const g = FLAME.hit, n = Math.floor(70 * dt * det().part * S.fireAmt * FLAME.k + rnd()); for (let i = 0; i < n; i++) fireP.e(g[0] + rr(-8, 8), EL(g[0], g[2]) + 1, g[2] + rr(-8, 8), rr(-2, 2), rr(5, 12), rr(-2, 2), rr(.6, 1.2), rr(3, 5), rr(7, 11), 1, 4, [1, .8, .35], [.8, .1, .02], .85) }
  flameLight.position.set(P.x + d.x * L * .4, P.y + d.y * L * .4 + 3, P.z + d.z * L * .4); flameLight.intensity = 1800 * LI * FLAME.k * sc;
}

function placeMonStart() {
  // start downtown: the open spot nearest the centre of the map (the centre of the city)
  let sx = 0, sz = 0; if (!world.lab && city.B.length) { let found = false; for (let d = 0; d < 600 && !found; d += 12) for (let k = 0, n = d ? Math.ceil(d / 6) : 1; k < n && !found; k++) { const an = k / n * TAU, x = Math.cos(an) * d, z = Math.sin(an) * d; let hit = false; queryB(x, z, 16, () => { hit = true }); if (!hit) { sx = x; sz = z; found = true } } }
  mon.x = sx; mon.z = sz; mon.hdg = Math.random() * TAU; mon.y = EL(mon.x, mon.z); mon.v = 0; mon.phase = 0; mon.atk = null; mon.target = null; mon.mode = 'walk'; mon.cd = { stomp: 2, swipe: 4, tail: 9, fire: 3 };
  if (world.lab) { mon.x = 0; mon.z = 0; mon.hdg = 0; mon.mode = 'lab' }
  setMonH(S.mH); placeMon(); lastMon.set(mon.x, mon.y, mon.z); mon.lastStep = [0, 0]; placeWitchStart(); placeGruffStart(); placeStickStart();
}
function resetFx() { chunks.reset(); shards.reset(); smokeP.reset(); fireP.reset(); sites.length = 0; burning.length = 0; active.length = 0; trauma = 0; slowT = 0; flameLight.intensity = 0; FLAME.on = false; SP.length = 0; spLight.intensity = 0; resetQuills(); POI.length = 0; resetLaser(); for (const l of flashLights) { l.intensity = 0; l.userData.t = l.userData.dur } }


/* ======================= glue: models, run loop, 2D drawing, API ======================= */
const GLB_NAMES = ['dragon', 'witch', 'gruffalo', 'stickman'];
let loadedModels = false;
const SPR = {};
async function loadSprites(base) {      // realistic 2D sprites rendered from the 3D models; optional (the 2D view falls back to coloured discs without them)
  try {
    if (!window.AE_RAMPAGE_SPRITES) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = base + 'sprites.js'; sc.onload = res; sc.onerror = () => rej(new Error('no sprites')); document.head.appendChild(sc); });
    const D = window.AE_RAMPAGE_SPRITES || {};
    for (const n in D) { const im = new Image(); im.src = D[n].src; SPR[n] = Object.assign({ img: im }, D[n]); }
  } catch (e) { console.warn('[rampage] 2D sprites not loaded: ' + e.message); }
}
/* the dragon's skin weights take seconds to work out, so they are kept in IndexedDB (keyed on the model and rig) and later launches, even after a page reload, skip that step */
const IDB = {
  db: null,
  open() { return this.db || (this.db = new Promise((res, rej) => { try { const r = indexedDB.open('ae-rampage', 1); r.onupgradeneeded = () => r.result.createObjectStore('c'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) } catch (e) { rej(e) } })) },
  async get(k) { try { const d = await this.open(); return await new Promise(res => { const q = d.transaction('c').objectStore('c').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null) }) } catch (e) { return null } },
  async put(k, v) { try { const d = await this.open(); await new Promise(res => { const t = d.transaction('c', 'readwrite'); t.objectStore('c').put(v, k); t.oncomplete = t.onerror = t.onabort = () => res() }) } catch (e) { /* storage unavailable: just recompute next time */ } }
};
function rigKey() { const t = 'v1|' + MD.n + '|' + JSON.stringify(RIG) + JSON.stringify(BONES.map(b => [b.n, b.a, b.b, b.s, b.p, b.arm, b.noAuto])); let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return 'dragon-' + MD.n + '-' + h.toString(36) }
async function loadAll(base, progress) {
  if (loadedModels) return;
  if (!T3.GLTFLoader) throw new Error('GLTFLoader is not available');
  const get = async (n, i) => {
    progress && progress('Loading ' + n + '…', i / 4);
    /* models ship as <name>.glb.js (base64 in a script tag) so the app also works opened straight from disk (file://), where fetch() is blocked */
    const G = window.AE_RAMPAGE_GLB = window.AE_RAMPAGE_GLB || {};
    if (!G[n]) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = base + n + '.glb.js'; sc.onload = res; sc.onerror = () => rej(new Error(n + '.glb.js not found. The hobart-rampage folder (with models/dragon.glb.js, witch.glb.js, gruffalo.glb.js, stickman.glb.js, sprites.js) must sit in the same folder as this page. Tried: ' + sc.src)); document.head.appendChild(sc); });
    if (!G[n]) throw new Error(n + ' model did not load');
    const bin = atob(G[n]); delete G[n]; const u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return u.buffer;
  };
  await loadModel(await get('dragon', 0)); setMonH(S.mH);
  let rk = null; try { rk = rigKey(); const c = await IDB.get(rk); if (c && c.si && c.sw && c.si.length === MD.n * 4) MD.wCache = { si: c.si, sw: c.sw } } catch (e) { rk = null }
  buildRig(); if (rk && !MD.wHit) IDB.put(rk, { si: mon.si, sw: mon.sw });
  await loadWitch(await get('witch', 1)); setWitH(S.wH);
  await loadGruff(await get('gruffalo', 2)); setGrH(S.gH);
  await loadStick(await get('stickman', 3)); setSkH(S.kH);
  await loadSprites(base);
  loadedModels = true;
}
let runT = 0, victoryT = 0, paused = false, raf = 0, last = 0, fpsE = 60, over = false, ovObj = null, ovOn = false, cv = null, cx2 = null, camHdg = null, camT = 0, restoreOnStop = true;
function simStep(dt) {
  simT += dt; runT += dt;
  if (S.zog) monUpdate(dt); else { FLAME.on = false; const act = [wit, gr, sk].filter(a => a.g.visible); mon.mode = act.length && act.every(a => a.mode === 'victory') ? 'victory' : 'walk' } witchUpdate(dt); updateSpells(dt); gruffUpdate(dt); updateQuills(dt); updatePoison(dt); stickUpdate(dt); separate(wit); separate(gr); separate(sk);
  updateCollapse(dt); updateSites(dt); updateFlame(dt); chunks.update(dt); shards.update(dt); smokeP.update(dt); fireP.update(dt); updateFlashes(dt); updateRings(dt);
  if (mon.mode === 'victory') { victoryT += dt; if (!over && victoryT > 1) { over = true; H.over(true) } if (victoryT > 14 && S.autoRestart) resetCity() }
}
function resetCity() {
  city.B.forEach(b => { b.dm0 = 0 }); resetBuildingState(); try { E3.buildings.reset(); E3.buildings.stateReset() } catch (e) { }
  resetFx(); placeMonStart(); runT = 0; victoryT = 0; if (over) { over = false; H.over(false) }
}
const mode3 = () => !!(E3 && E3.mode && E3.mode() === 'free' && E3.overlay && E3.overlay.ready && E3.overlay.ready());
const toLL = (x, z) => [ORG.lat - z / ORG.KY, ORG.lng + x / ORG.KX];
const _sInv = new T3.Matrix4(), wpos = (o, out) => o.getWorldPosition(out).applyMatrix4(_sInv);   // effects live in the scene's own frame (metres from the launch point), so world positions are converted back
function syncTransform() {
  if (mode3()) {
    if (!ovOn) { E3.overlay.add(ovObj); ovOn = true } const w = E3.overlay.llToWorld(ORG.lat, ORG.lng), v = E3.overlay.view(), s = E3.overlay.scaleAt(ORG.lat);
    scene.position.set(w.x, w.y, w.z); scene.scale.set(s, v.ex, s); scene.updateMatrixWorld(true);
    camera.position.copy(scene.worldToLocal(v.camera.position.clone())); v.camera.getWorldDirection(_cd); camDir.x = _cd.x; camDir.z = _cd.z; if (cv) cv.style.display = 'none'; E3.overlay.invalidate();
  } else { camDir.x = 0; camDir.z = -1; camera.position.set(mon.x, 120, mon.z); if (ovOn) { E3.overlay.remove(ovObj); ovOn = false } scene.position.set(0, 0, 0); scene.scale.set(1, 1, 1); scene.updateMatrixWorld(true); if (cv) cv.style.display = '' }
  _sInv.copy(scene.matrixWorld).invert();
}
function camUpdate(rdt) {
  if (S.cam === 'free' || (window.EggFocus && EggFocus.isOpen && EggFocus.isOpen())) return; const F = FOC(); if (!F || !F.ready) return; const ll = toLL(F.x, F.z), hd = (180 - F.hdg * 180 / Math.PI + 720) % 360;
  if (mode3()) {
    if (camHdg === null) camHdg = E3.cam.get().heading; let d = ((hd - camHdg + 540) % 360) - 180; camHdg = (camHdg + d * Math.min(1, rdt * 1.6) + 360) % 360;
    const o = { lat: ll[0], lng: ll[1], alt: F.H * .3, range: Math.max(60, F.H * (S.chaseD || 2.3) * 2.2), pitch: S.cam === 'top' ? 85 : 55 }; if (S.cam === 'chase') o.heading = camHdg; E3.cam.goto(o);
  } else { const m = HOST.map; if (!m) return; camT -= rdt; if (camT <= 0) { camT = .06; const c = m.getCenter(), nx = c.lat + (ll[0] - c.lat) * .18, ny = c.lng + (ll[1] - c.lng) * .18; m.setView([nx, ny], m.getZoom(), { animate: false }) } }
}
/* ---------- 2D: canvas over the Leaflet map ---------- */
function ensureCanvas() {
  if (cv) return; cv = document.createElement('canvas'); cv.className = 'hr-2d'; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:440;pointer-events:none'; HOST.mapAreaEl.appendChild(cv); cx2 = cv.getContext('2d');
}
const ACOL = { dragon: ['#ff8a3d', 'Z'], witch: ['#9a5be0', 'W'], gruffalo: ['#8a5a32', 'G'], stickman: ['#222', 'S'] };
/* ---- 2D view: the characters are the live, posed 3D models drawn from a fixed oblique angle into the map canvas (second small WebGL context),
   so every walk-cycle frame, attack pose and heading in the 2D view is exactly what the 3D view shows. The pre-rendered sprites remain as the fallback. */
const L2 = { r: null, c: null, scene: null, cam: null, pivot: null, fail: false, SZ: 640, sk: new Map() };
const L2SPAN = { dragon: 2.7, witch: 2.3, gruffalo: 2.3, stickman: 2.3 }, L2E = 55 * Math.PI / 180, L2YT = .45;
function l2Init() {
  if (L2.r || L2.fail) return !!L2.r;
  try {
    const c = document.createElement('canvas'); c.width = c.height = L2.SZ;
    const r = new T3.WebGLRenderer({ canvas: c, alpha: true, antialias: true, premultipliedAlpha: true });
    r.setPixelRatio(1); r.setSize(L2.SZ, L2.SZ, false); r.outputEncoding = T3.sRGBEncoding; r.toneMapping = T3.ACESFilmicToneMapping; r.toneMappingExposure = .95; r.setClearColor(0x000000, 0); r.setScissorTest(true);
    const sc = new T3.Scene(), hemi = new T3.HemisphereLight(0xdfe9ff, 0x6b5b4a, .55), sun = new T3.DirectionalLight(0xfff0dc, 1.7); sun.position.set(-1.3, 2.4, 1.5); sc.add(hemi, sun);
    L2.pivot = new T3.Group(); sc.add(L2.pivot); L2.cam = new T3.OrthographicCamera(-1, 1, 1, -1, .1, 100); L2.scene = sc; L2.r = r; L2.c = c;
    c.addEventListener('webglcontextlost', e => { e.preventDefault(); L2.r = null; L2.fail = true }); return true;
  } catch (e) { console.warn('[rampage] live 2D models unavailable, using the pre-rendered sprites', e); L2.fail = true; return false }
}
function l2Skins(a) { let l = L2.sk.get(a); if (!l) { l = []; a.g.traverse(o => { o.frustumCulled = false; if (o.isSkinnedMesh) l.push(o.skeleton) }); L2.sk.set(a, l) } return l }
function l2Draw(g, n, a, p, ppm, theta) {
  if (!l2Init()) return false;
  const H = a.H, span = H * (L2SPAN[n] || 2.4), sz = span * ppm; if (sz < 5) return true;
  const px = Math.max(32, Math.min(L2.SZ, Math.ceil(sz))), r = L2.r, cam = L2.cam, h = span / 2, yt = L2YT * H, d = H * 6;
  cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h; cam.near = H * .2; cam.far = H * 14; cam.updateProjectionMatrix();
  cam.position.set(0, yt + d * Math.sin(L2E), d * Math.cos(L2E)); cam.lookAt(0, yt, 0);
  const pr = a.g.parent, ox = a.g.position.x, oy = a.g.position.y, oz = a.g.position.z;
  L2.pivot.rotation.y = -theta; L2.pivot.add(a.g); a.g.position.set(0, 0, 0); L2.pivot.updateMatrixWorld(true);
  for (const k of l2Skins(a)) k.frame = -1;
  try { r.setViewport(0, 0, px, px); r.setScissor(0, 0, px, px); r.clear(); r.render(L2.scene, cam) } finally { a.g.position.set(ox, oy, oz); if (pr) pr.add(a.g); else L2.pivot.remove(a.g) }
  g.drawImage(L2.c, 0, L2.SZ - px, px, px, p[0] - sz / 2, p[1] - (sz / 2 + L2YT * H * Math.cos(L2E) * ppm), sz, sz); return true;
}
function draw2D() {
  if (!cv || mode3() || !HOST.map) return; const m = HOST.map, box = cv.parentElement.getBoundingClientRect(), W = Math.round(box.width), Ht = Math.round(box.height);
  if (cv.width !== W || cv.height !== Ht) { cv.width = W; cv.height = Ht } const g = cx2; g.clearRect(0, 0, W, Ht);
  const P = (x, z) => { const q = toLL(x, z), p = m.latLngToContainerPoint(q); return [p.x, p.y] };
  const o = P(0, 0), ex = P(100, 0), ez = P(0, 100), ax = (ex[0] - o[0]) / 100, ay = (ex[1] - o[1]) / 100, bx = (ez[0] - o[0]) / 100, by = (ez[1] - o[1]) / 100, ppm = Math.hypot(ax, ay) || 1e-3;
  const T = (x, z) => [o[0] + x * ax + z * bx, o[1] + x * ay + z * by];
  // visible window in local metres (inverse of the basis)
  const det_ = ax * by - ay * bx || 1e-9, inv = (px, py) => { const dx = px - o[0], dy = py - o[1]; return [(dx * by - dy * bx) / det_, (-dx * ay + dy * ax) / det_] };
  const cs = [inv(0, 0), inv(W, 0), inv(0, Ht), inv(W, Ht)], X0 = Math.min(...cs.map(c => c[0])) - 20, X1 = Math.max(...cs.map(c => c[0])) + 20, Z0 = Math.min(...cs.map(c => c[1])) - 20, Z1 = Math.max(...cs.map(c => c[1])) + 20;
  let drawn = 0;
  for (const b of city.B) {
    if (b.cx < X0 || b.cx > X1 || b.cz < Z0 || b.cz > Z1 || drawn > 6000) continue; drawn++;
    g.beginPath(); b.pts.forEach((q, i) => { const p = T(q[0], q[1]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]) }); g.closePath();
    if (b.st === 3) { g.fillStyle = 'rgba(70,55,45,.78)'; g.strokeStyle = 'rgba(30,20,15,.7)' }
    else if (b.st === 2) { g.fillStyle = 'rgba(150,60,30,' + (.85 - .3 * b.p) + ')'; g.strokeStyle = 'rgba(255,200,120,.9)' }
    else if (b.burn > .15) { g.fillStyle = 'rgba(' + (200 + 55 * b.burn | 0) + ',' + (110 - 50 * b.burn | 0) + ',30,.75)'; g.strokeStyle = 'rgba(255,170,60,.9)' }
    else { g.fillStyle = 'rgba(214,206,194,.55)'; g.strokeStyle = 'rgba(70,64,56,.65)' }
    g.lineWidth = 1; g.fill(); g.stroke();
  }
  for (const P_ of [smokeP, fireP]) {                                                      // dust, smoke and fire as soft discs
    const add = P_.add; g.globalCompositeOperation = add ? 'lighter' : 'source-over';
    for (let i = 0; i < P_.n; i++) { const k = P_.age[i] / P_.life[i], p = T(P_.px[i], P_.pz[i]), s = lerp(P_.s0[i], P_.s1[i], k) * ppm * .6, al = P_.a[i] * (1 - k) * .55; if (s < .6 || p[0] < -50 || p[0] > W + 50 || p[1] < -50 || p[1] > Ht + 50) continue; const c = add ? [255, 150 - 120 * k | 0, 40] : [lerp(P_.c0[i * 3], P_.c1[i * 3], k) * 255 | 0, lerp(P_.c0[i * 3 + 1], P_.c1[i * 3 + 1], k) * 255 | 0, lerp(P_.c0[i * 3 + 2], P_.c1[i * 3 + 2], k) * 255 | 0]; g.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + al + ')'; g.beginPath(); g.arc(p[0], p[1], s, 0, TAU); g.fill() }
  }
  g.globalCompositeOperation = 'source-over';
  if (FLAME.on) { const L = RIG.a.flameLen * mon.H, p0 = T(FLAME.pos.x, FLAME.pos.z), hl = Math.hypot(FLAME.dir.x, FLAME.dir.z) || 1, p1 = T(FLAME.pos.x + FLAME.dir.x / hl * L, FLAME.pos.z + FLAME.dir.z / hl * L); const gr_ = g.createLinearGradient(p0[0], p0[1], p1[0], p1[1]); gr_.addColorStop(0, 'rgba(255,230,120,.9)'); gr_.addColorStop(1, 'rgba(255,80,10,0)'); g.strokeStyle = gr_; g.lineWidth = Math.max(4, mon.H * .25 * ppm); g.lineCap = 'round'; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke() }
  const A = [['dragon', mon], ['witch', wit], ['gruffalo', gr], ['stickman', sk]];
  for (const [n, a] of A) {
    if (!a.g.visible || !a.ready) continue; const p = T(a.x, a.z), hx = Math.sin(a.hdg), hz = Math.cos(a.hdg), sp = SPR[n];
    if (S.live2d !== false && (L2.r || !L2.fail)) { const foot = Math.max(8, a.H * .26 * ppm); g.save(); g.translate(p[0], p[1]); g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(0, foot * .08, foot * .9, foot * .5, 0, 0, TAU); g.fill(); g.restore(); if (l2Draw(g, n, a, p, ppm, Math.atan2(ay, ax))) continue }
    if (sp && sp.img.complete && sp.img.naturalWidth) {
      const fx = hx * ax + hz * bx, fy = hx * ay + hz * by, ang = (Math.atan2(fx, -fy) + TAU) % TAU, k = Math.round(ang / (TAU / sp.N)) % sp.N;
      let sc = (a.H / sp.hUnits * ppm) / sp.ppu;                                         // true scale: the sprite is exactly as tall as the character is in metres at this zoom
      const wp = a.walkAmt || 0, ph = a.phase || 0, bob = Math.abs(Math.sin(ph)) * sp.S * sc * .012 * wp, sway = Math.sin(ph) * .035 * wp;
      const foot = Math.max(8, a.H * .26 * ppm);
      g.save(); g.translate(p[0], p[1]); g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(0, foot * .08, foot * .9, foot * .5, 0, 0, TAU); g.fill();   // ground shadow
      g.translate(0, -bob); g.rotate(sway); const ix = (k % sp.cols) * sp.S, iy = Math.floor(k / sp.cols) * sp.S;
      g.drawImage(sp.img, ix, iy, sp.S, sp.S, -sp.ax * sc, -sp.ay * sc, sp.S * sc, sp.S * sc); g.restore(); continue;
    }
    const r = Math.max(7, a.H * .22 * ppm), c = ACOL[n], q = T(a.x + hx * a.H * .4, a.z + hz * a.H * .4);
    g.fillStyle = c[0]; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill(); g.stroke();
    g.strokeStyle = c[0]; g.lineWidth = Math.max(3, r * .4); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold ' + Math.round(r * 1.1) + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c[1], p[0], p[1] + 1);
  }
}
function frame(now) {
  raf = requestAnimationFrame(frame); const rdt = Math.min(.05, (now - last) / 1000); last = now; fpsE = lerp(fpsE, 1 / Math.max(rdt, .001), .05);
  if (!started) return; const dt = paused ? 0 : rdt * S.simSpeed;
  try { syncTransform(); hudUpdate(); sfx.update(rdt); if (dt > 0) simStep(dt); flushDamage(dt); camUpdate(rdt); if (!mode3()) draw2D() } catch (e) { console.error('[rampage]', e); }
}
function stats() { return { started, over, paused, destroyed: city.destroyed, total: city.total, fps: Math.round(fpsE), t: runT, chunks: chunks.n, particles: smokeP.n + fireP.n } }
/* the 3D view's time of day, glow and haze (Earth3D.look); off puts the normal map look back */
function applyLook() { try { if (!E3 || !E3.look) return; if (!S.tod || S.tod === 'off') E3.look.off(); else E3.look.set({ tod: S.tod, bloom: S.bloom !== false, bloomStr: S.bloomStr, haze: S.fogD }) } catch (e) { console.warn('[rampage] look', e) } }
function applySetting(k, v) {
  S[k] = v;
  if (k === 'sound') { sfx.enable(!!v); return } if (k === 'volume') { sfx.vol(); return }
  if (k === 'streets' || k === 'streetLights') { try { buildRoads() } catch (e) { console.warn(e) } return }
  if (k === 'tod' || k === 'bloom' || k === 'bloomStr' || k === 'fogD') { applyLook(); roadsLook(); return }
  if (k === 'zog') monApply(); else if (k === 'witch') witchApply(); else if (k === 'gruff') gruffApply(); else if (k === 'stick') stickApply();
  else if (k === 'mH') { setMonH(v) } else if (k === 'wH') setWitH(v); else if (k === 'gH') setGrH(v); else if (k === 'kH') setSkH(v);
  else if (k === 'focus') focusChanged(); else if (k === 'detail') chunks.cap = det().max;
}
const ACTOR_LABEL = [['dragon', 'Zog', mon], ['witch', 'Witch', wit], ['gruffalo', 'Gruffalo', gr], ['stickman', 'Stickman', sk]];
function focusObjects() {
  if (!started) return []; const out = [], rc = HOST.mapAreaEl.getBoundingClientRect(), is3 = mode3();
  for (const [id, label, a] of ACTOR_LABEL) {
    if (!a.g.visible || !a.ready) continue; const ll = toLL(a.x, a.z); let sx, sy, vis = true;
    if (is3) { const p = E3.project(ll[0], ll[1]); if (!p) { vis = false; sx = sy = 0 } else { sx = p.x - rc.left; sy = p.y - rc.top } } else { const p = HOST.map.latLngToContainerPoint(ll); sx = p.x; sy = p.y }
    out.push({ ref: a, label, sub: a === mon ? 'Dragon' : id, sx, sy, r: Math.max(18, a.H * 1.2), vis, hdg: (180 - a.hdg * 180 / Math.PI + 720) % 360, lat: ll[0], lng: ll[1], alt: a.H * .6, len3: a.H });
  }
  return out;
}
/* frame the whole cast (every visible actor plus a margin) so the run opens zoomed in on the action, in 2D and 3D */
function fitView(jump) {
  const pts = []; for (const [, , a] of ACTOR_LABEL) if (a.g.visible && a.ready) pts.push([a.x, a.z, a.H]); if (!pts.length) return
  let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1] } cx /= pts.length; cz /= pts.length;
  let r = 0, hm = 0; for (const p of pts) { r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cz)); hm = Math.max(hm, p[2]) } r += hm * 1.2 + 40;
  const ll = toLL(cx, cz);
  if (E3 && E3.mode && E3.mode() === 'free' && E3.cam) { const g = E3.cam.get(); E3.cam.goto({ lat: ll[0], lng: ll[1], alt: hm * .3, range: Math.max(160, r * 1.7), pitch: 55, heading: g.heading, jump: !!jump }) }
  else if (HOST && HOST.map) { const dLa = r / ORG.KY, dLo = r / ORG.KX; HOST.map.fitBounds([[ll[0] - dLa, ll[1] - dLo], [ll[0] + dLa, ll[1] + dLo]], { animate: false, maxZoom: 19, padding: [30, 30] }) }
}
window.RampageSim = {
  S, DEF, stats, fitView, focusObjects, isStarted: () => started, loadAll,
  async start(o) {
    HOST = o.host; E3 = window.Earth3D; H.say = o.say || H.say; H.hud = o.hud || H.hud; H.over = o.over || H.over; restoreOnStop = o.restoreOnStop !== false;
    if (!E3 || !E3.buildings || !E3.buildings.count || !E3.buildings.count()) throw new Error('NO_BUILDINGS');
    ORG = { lat: o.lat, lng: o.lng, KY: 110574, KX: 111320 * Math.cos(o.lat * Math.PI / 180), ex: 1, g0: 0 }; ORG.g0 = elev(ORG.lat, ORG.lng); GC.clear();
    const n = loadBuildings(o.radius || 2200, o.maxN || 14000); if (n < 3) throw new Error('NO_BUILDINGS_HERE');
    try { E3.buildings.animate(true); E3.buildings.stateReset() } catch (e) { /* older map build */ }
    try { buildRoads() } catch (e) { console.warn('[rampage] streets', e) }
    PU.uLight.value.setRGB(.8, .78, .74); PU.uFog.value = 0; chunks.cap = det().max; Object.assign(S, o.settings || {}, { slowmo: false });
    setMonH(S.mH); setWitH(S.wH); setGrH(S.gH); setSkH(S.kH); resetFx(); placeMonStart(); monApply(); witchApply(); gruffApply(); stickApply();
    ovObj = { group: scene, update() { } }; ensureCanvas(); runT = 0; victoryT = 0; over = false; paused = false; camHdg = null; started = true; hudMake(); if (S.sound) sfx.enable(true); last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    applyLook();
    const fit = () => { try { if (started && !(window.EggFocus && EggFocus.isOpen && EggFocus.isOpen() && EggFocus.selected && EggFocus.selected())) fitView(true) } catch (e) { console.warn('[rampage] fitView', e) } }; fit(); setTimeout(fit, 700);
    return n;
  },
  stop() {
    started = false; cancelAnimationFrame(raf); raf = 0;
    try {
      if (restoreOnStop) { E3.buildings.reset(); E3.buildings.stateReset() }
      else { const l1 = [], l2 = []; for (const b of city.B) { if (b.st === 3) l2.push(b.ai); else if (b.burn > .3 || b.p > .04) l1.push(b.ai) } E3.buildings.stateReset(); if (l1.length) E3.buildings.damage(l1, 1); if (l2.length) E3.buildings.damage(l2, 2) }   // keep what was destroyed as the map's own ruins
      E3.buildings.animate(false);
    } catch (e) { /* ignore */ }
    if (ovOn && E3) { try { E3.overlay.remove(ovObj) } catch (e) { } ovOn = false }
    if (cv) { cv.remove(); cv = null; cx2 = null }
    try { sfx.enable(false) } catch (e) { /* ignore */ }
    hudOff(); try { clearRoads() } catch (e) { /* ignore */ }
    try { if (E3 && E3.look) E3.look.off() } catch (e) { /* ignore */ }
    if (L2.r) { try { L2.r.dispose(); L2.r.forceContextLoss() } catch (e) { /* ignore */ } } L2.r = null; L2.fail = false; L2.sk.clear();
    try { resetFx() } catch (e) { } city.B = []; city.grid = new Map(); GC.clear(); pend.clear();
  },
  setRestore(v) { restoreOnStop = !!v }, set: applySetting, reset: resetCity, retarget() { for (const a of ACTORS) a.target = null }, pause(v) { paused = v === undefined ? !paused : !!v; return paused },
  debug: { mon, wit, gr, sk, city, S, ORG: () => ORG, scene, smokeP, fireP, chunks, startAttack: (...a) => startAttack(...a), collapseB: (...a) => collapseB(...a), igniteB: (...a) => igniteB(...a), SP, castFire: A => castFire(A), FLAME }
};
return window.RampageSim;
};
