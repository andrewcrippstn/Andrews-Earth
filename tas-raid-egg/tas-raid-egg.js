/* ============================================================================================
   TASMANIA WHAT-IF RAIDS (easter egg, 1.23.0)
   Zoom into a major Tasmanian city (Hobart, Launceston, Devonport, Burnie) while a .osm.pbf with buildings is loaded and, after the idle
   time, a bombing raid is picked at random for that city: bombers fly in from the sea, escorts and defenders fight, anti-aircraft guns fire,
   and the bombs destroy the REAL buildings from the file (scorched, then rubble; in 2D drawn by this egg, in 3D by Earth3D).
   Tasmania was never bombed in WWII. The four raids reuse the aircraft mix of real Japanese raids on Australia and are labelled what-if.
   Needs: window.AE_EGG_HOST, window.SkyModels (sky-egg/sky-models.js: aircraft and their 3D models), window.Earth3D.buildings (earth3d.js).
   Sections: 1 PURE (raid simulation; Node-testable as window.RaidPure)  2 DRAWING 2D  3 DRAWING 3D  4 TRIGGER  5 PANEL / API.
   Egg camera: focusObjects() feeds the aircraft to EggFocus (select, ring, Follow / Chase / Cinematic ...).
   ============================================================================================ */
(function () {
    'use strict';
    const SM = window.SkyModels;
    const G = 9.81, D2R = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

    /* ============================ 1. PURE: cities, raid patterns, the simulation ============================ */
    const CITIES = [
        { key: 'hobart', name: 'Hobart', lat: -42.8826, lng: 147.3257 },
        { key: 'launceston', name: 'Launceston', lat: -41.4332, lng: 147.1441 },
        { key: 'devonport', name: 'Devonport', lat: -41.1795, lng: 146.3470 },
        { key: 'burnie', name: 'Burnie', lat: -41.0525, lng: 145.9060 }
    ];
    const ISL = [-42.0, 146.6];                          // the raiders come in from the sea, so they fly towards the middle of the island
    const cityHdg = c => Math.atan2(ISL[0] - c.lat, (ISL[1] - c.lng) * Math.cos(c.lat * D2R));   // math heading: 0 = east, counter-clockwise
    // each raid is the aircraft mix of a real Japanese raid on Australia (as in Channel Skies)
    const PATS = [
        { id: 'carrier', label: 'carrier strike (Darwin pattern)', A: 6400, maxT: 300, ref: 'Darwin, 19 February 1942', heavy: 3, light: 2,
          desc: c => 'Aichi D3A "Val" dive bombers and Nakajima B5N "Kate" level bombers, escorted by A6M2 Zeros, meet a few Kittyhawks, as in the 19 February 1942 carrier strike on Darwin. ' + c.name + '\'s own buildings take the place of Darwin\'s.',
          bombers: [{ type: 'd3a', n: 9, group: 3, gGap: 600, gSide: 380, alt: 3800, dive: true }, { type: 'b5n', n: 9, group: 9, alt: 3200, delay: 14 }],
          escorts: [{ type: 'zero', n: 6, dz: 450 }], def: [{ type: 'kitty', n: 4, dist: -1900, alt: 3300 }] },
        { id: 'betty', label: 'Betty raid with Zero escort (Port Moresby / Darwin 1943)', A: 6600, maxT: 300, ref: 'Port Moresby 1942 and Darwin 1943', heavy: 4, light: 1,
          desc: c => 'Mitsubishi G4M "Betty" bombers escorted by Zeros are met by Kittyhawks and Spitfire Vs, as over Port Moresby in 1942 and Darwin in 1943. The bombers drop from about 5,000 m on ' + c.name + '.',
          bombers: [{ type: 'g4m', n: 9, group: 9, alt: 5000 }],
          escorts: [{ type: 'zero', n: 6, dz: 450 }], def: [{ type: 'kitty', n: 4, dist: -2200, alt: 5200 }, { type: 'spitv', n: 4, dist: -1600, alt: 5600 }] },
        { id: 'dive', label: 'dive-bombing the port (Darwin harbour pattern)', A: 5600, maxT: 260, ref: 'Darwin harbour, 19 February 1942', heavy: 2, light: 3,
          desc: c => 'Val dive bombers attack the harbour district as they did the port of Darwin, with Zero escorts and a few Kittyhawks defending. Each aircraft bombs in a steep dive, so the bombs fall in a tight pattern around ' + c.name + '\'s waterfront.',
          bombers: [{ type: 'd3a', n: 12, group: 3, gGap: 620, gSide: 420, alt: 3800, dive: true }],
          escorts: [{ type: 'zero', n: 4, dz: 500 }], def: [{ type: 'kitty', n: 4, dist: -1500, alt: 3200 }] },
        { id: 'night', label: 'night raid (Port Moresby / Townsville 1942)', A: 6000, maxT: 300, night: true, ref: 'Japanese night raids on Port Moresby and Townsville, 1942', heavy: 3, light: 1,
          desc: c => 'Following the Japanese night raids on Port Moresby and Townsville in 1942, six Bettys bomb ' + c.name + ' by night from about 4,500 m with no escort. Two Kittyhawks hunt them in the dark.',
          bombers: [{ type: 'g4m', n: 6, group: 3, gGap: 800, gSide: 380, alt: 4500 }], escorts: [], def: [{ type: 'kitty', n: 2, dist: -2000, alt: 4300 }] }
    ];
    const PAT_BY = {}; PATS.forEach(p => PAT_BY[p.id] = p);

    function createRaidSim(cfg) {
        const rand = cfg.rand || Math.random, rnd = (a, b) => a + rand() * (b - a), AC = SM.AC;
        const pat = cfg.pat, A = cfg.A || pat.A, hdg = cfg.hdg, dir = [Math.cos(hdg), Math.sin(hdg)], left = [-dir[1], dir[0]], wind = cfg.wind || [6, -3];
        const D = { t: 0, over: false, endT: 0, planes: [], bombs: [], parts: [], bullets: [], shells: [], fires: [], craters: [], flak: [], events: [], stats: { destroyed: 0, damaged: 0, bombsDropped: 0, bombersLost: 0, bombersTotal: 0, fightersLost: 0, fightersTotal: 0 }, hdg, dir, pat, A, name: cfg.name || pat.label, log: [] };
        let nextId = 1; const VS = cfg.vscale || 3.2, Lv = type => 14 * (SM.AC[type].sz || 1) * VS;   // Lv: how long an aircraft is DRAWN (the drawings are exaggerated, so formations are spaced by the drawn size)
        // ---- buildings: [{ i, x, y, r, dmg }] in metres from the aim point; a coarse hash for blast lookups ----
        const B = cfg.buildings || [], HC = 160, hash = new Map(), hk = (ix, iy) => ix * 4096 + iy;
        for (const b of B) { const k = hk(Math.floor(b.x / HC), Math.floor(b.y / HC)); let l = hash.get(k); if (!l) hash.set(k, l = []); l.push(b); }
        const part = (type, x, y, z, vx, vy, vz, max, r0, r1, extra) => { if (D.parts.length > 1500) return; D.parts.push(Object.assign({ type, x, y, z, vx, vy, vz, t: 0, max, r0, r1, a: 1 }, extra || {})); };
        const logIt = s => { D.log.push(s); if (D.log.length > 6) D.log.shift(); };

        // ---- aircraft ----
        function mkAC(type, role, team, x, y, z, h, spd, extra) {
            const a = AC[type];
            return Object.assign({ id: nextId++, type, mk: a.mk, short: a.short, role, team, x, y, z, h, gam: 0, roll: 0, spd, hp: 100, state: 'fly', sz: a.sz || 1, tough: a.tough || 1, dmgK: a.dmg || 1, turn: (a.battle && a.battle.turn) || .3, cool: 0, burst: 0, tgt: null, tgtT: 0, breakT: 0, smokeT: 0, guns: (a.guns || []).length, bombs: a.bomb ? a.bomb.n : 0, kg: a.bomb ? a.bomb.kg : 0 }, extra || {});
        }
        const world = (al, la) => [al * dir[0] + la * left[0], al * dir[1] + la * left[1]];
        function vicSlot(k, lon, lat) { if (!k) return [0, 0]; const r = Math.ceil(k / 2), s = k % 2 ? 1 : -1; return [-lon * r, s * lat * r]; }
        let letter = 'A';
        for (const spec of pat.bombers) {
            const a = AC[spec.type], G0 = Math.ceil(spec.n / spec.group), gap = spec.group > 3 ? 85 : 62, lv = Lv(spec.type), lon = Math.max(gap, 1.1 * lv), lat = Math.max(gap * .75, 1.8 * lv), nR = Math.ceil((spec.group - 1) / 2);
            const gSide = Math.max(spec.gSide || 300, 2 * lat * nR + 2.6 * lv), gGap = Math.max(spec.gGap || 480, lon * nR + 3.4 * lv);
            for (let i = 0; i < spec.n; i++) {
                const g = Math.floor(i / spec.group), k = i % spec.group, v = vicSlot(k, lon, lat);
                const al = -A - (spec.delay || 0) * (a.cruise || 90) - g * gGap + v[0], la = (g - (G0 - 1) / 2) * gSide + v[1], w = world(al, la);
                const tg = [rnd(-150, 150), rnd(-150, 150)];
                const p = mkAC(spec.type, 'bomber', 'lw', w[0], w[1], spec.alt + rnd(-40, 40), hdg, a.cruise || 90, { name: a.short + ' ' + letter + (i + 1), dive: !!spec.dive, tx: tg[0], ty: tg[1], armed: false, rel: 0, relT: 0, pT: 0, dstart: spec.alt * .42 + rnd(0, 260) });
                p.cruise = p.spd; D.planes.push(p); D.stats.bombersTotal++;
            }
            letter = String.fromCharCode(letter.charCodeAt(0) + 1);
        }
        const lead = () => D.planes.find(p => p.role === 'bomber' && p.state !== 'down' && p.state !== 'gone');
        const L0 = D.planes.find(p => p.role === 'bomber');
        for (const spec of pat.escorts) {
            const a = AC[spec.type];
            for (let i = 0; i < spec.n; i++) {
                const s = i % 2 ? 1 : -1, r = Math.floor(i / 2) + 1, w = world(-A + (L0 ? 0 : 0) - 90 * r + 40, s * (190 + r * 90));
                const p = mkAC(spec.type, 'escort', 'lw', w[0], w[1], spec.alt || (L0 ? L0.z : 3500) + spec.dz, hdg, (a.battle && a.battle.spd) || 110, { name: a.short + ' E' + (i + 1), slot: [-110 * r + 40, s * (210 + r * 95), spec.dz || 400] });
                D.planes.push(p); D.stats.fightersTotal++;
            }
        }
        for (const spec of pat.def) {
            const a = AC[spec.type], dist = clamp(spec.dist * A / pat.A, -A * .75, -700);
            for (let i = 0; i < spec.n; i++) {
                const w = world(dist - i * 130, (i - (spec.n - 1) / 2) * 260 + rnd(-60, 60));
                const p = mkAC(spec.type, 'defender', 'raf', w[0], w[1], spec.alt + rnd(-200, 200), hdg + Math.PI + rnd(-.06, .06), (a.battle && a.battle.spd) || 120, { name: a.short + ' D' + (i + 1) });
                D.planes.push(p); D.stats.fightersTotal++;
            }
        }
        // anti-aircraft guns on a ring round the aim point
        { const n = pat.heavy + pat.light; for (let i = 0; i < n; i++) { const a = hdg + i / n * 6.283 + .4, r = 420 + ((i * 173) % 320); D.flak.push({ kind: i < pat.heavy ? 'heavy' : 'light', x: Math.cos(a) * r, y: Math.sin(a) * r, cd: rnd(1, 4), burst: 0 }); } }

        // ---- helpers ----
        const alive = p => p.state !== 'down' && p.state !== 'gone';
        function addFire(b) { if (D.fires.length >= 120) D.fires.shift(); D.fires.push({ x: b.x, y: b.y, t: 0, life: rnd(26, 60), e: 0 }); }
        function setBld(b, lvl) {
            if (b.dmg >= lvl) return; if (b.dmg === 1) D.stats.damaged--; b.dmg = lvl; if (lvl === 1) D.stats.damaged++; else { D.stats.destroyed++; addFire(b); }
            D.events.push([b.i, lvl]);
        }
        function blast(x, y, kg, ground) {
            const R = 20 + kg * .22 + (ground ? 0 : 0);
            part('flash', x, y, 3, 0, 0, 0, .55, R * .5, R * 1.5); part('ring', x, y, 0, 0, 0, 0, .9, 4, R * 1.6);
            for (let i = 0; i < 9; i++) { const a = rnd(0, 6.283), s = rnd(10, 38); part('spark', x, y, 2, Math.cos(a) * s, Math.sin(a) * s, rnd(8, 30), rnd(.5, 1.1), 2, 2); }
            for (let i = 0; i < 7; i++) part('smoke', x + rnd(-R, R) * .4, y + rnd(-R, R) * .4, 4, rnd(-2, 2) + wind[0] * .3, rnd(-2, 2) + wind[1] * .3, rnd(6, 14), rnd(5, 11), R * .5, R * 1.5, { dark: true, a: .85 });
            D.craters.push({ x, y, r: R * .3 }); if (D.craters.length > 260) D.craters.shift();
            const cx = Math.floor(x / HC), cy = Math.floor(y / HC), reach = Math.ceil(R * 1.3 / HC);
            for (let ix = cx - reach; ix <= cx + reach; ix++) for (let iy = cy - reach; iy <= cy + reach; iy++) { const l = hash.get(hk(ix, iy)); if (!l) continue;
                for (const b of l) { const d = Math.hypot(b.x - x, b.y - y) - b.r * .5; if (d <= R * .5) setBld(b, 2); else if (d <= R && b.dmg === 0 && rand() < .7) setBld(b, 1); } }
        }
        function hurt(p, dmg, by) {
            if (!alive(p)) return; p.hp -= dmg; p.flash = .12;
            if (p.hp <= 0) {
                p.state = 'down'; p.sp = rnd(-1.3, 1.3); if (p.role === 'bomber') D.stats.bombersLost++; else D.stats.fightersLost++;
                logIt(p.name + ' shot down' + (by ? ' by ' + by : ''));
            }
        }
        function bullet(p, dx, dy, dz, spread, dmg, speed, life) {
            const l = Math.hypot(dx, dy, dz) || 1; dx = dx / l + rnd(-spread, spread); dy = dy / l + rnd(-spread, spread); dz = dz / l + rnd(-spread, spread);
            // shots start at a gun, not at the aircraft's centre: fighters at the two nose guns, bombers at the nose, the dorsal turret (target ahead / above) or the tail gun (target behind)
            const Lp = 14 * (p.sz || 1) * VS, cg = Math.cos(p.gam), sg = Math.sin(p.gam), ch = Math.cos(p.h), sh = Math.sin(p.h), fw = [ch * cg, sh * cg, sg], lf = [-sh, ch, 0], up = [-ch * sg, -sh * sg, cg];
            let mf, ml, mu; if (p.role === 'bomber') { const back = dx * fw[0] + dy * fw[1] + dz * fw[2] < 0; if (back) { mf = -.5; ml = 0; mu = .03; } else if (dz > Math.hypot(dx, dy) * .3) { mf = .05; ml = 0; mu = .09; } else { mf = .47; ml = 0; mu = .02; } }
            else { mf = .5; ml = (p.mz = -(p.mz || 1)) * .022; mu = .028; }
            const ox = (fw[0] * mf + lf[0] * ml + up[0] * mu) * Lp, oy = (fw[1] * mf + lf[1] * ml + up[1] * mu) * Lp, oz = (fw[2] * mf + lf[2] * ml + up[2] * mu) * Lp;
            D.bullets.push({ x: p.x + ox, y: p.y + oy, z: Math.max(1, p.z + oz), sx: p.x + ox, sy: p.y + oy, vx: dx * speed + Math.cos(p.h) * p.spd * Math.cos(p.gam), vy: dy * speed + Math.sin(p.h) * p.spd * Math.cos(p.gam), vz: dz * speed + p.spd * Math.sin(p.gam), team: p.team, dmg, life, by: p.short });
        }
        function steer(p, tx, ty, tz, dt, spdT) {
            const dx = tx - p.x, dy = ty - p.y, dh = angDiff(p.h, Math.atan2(dy, dx)), mx = p.turn * dt; p.h += clamp(dh, -mx, mx);
            const gt = clamp(Math.atan2(tz - p.z, Math.hypot(dx, dy)), -.7, .6); p.gam += clamp(gt - p.gam, -.45 * dt, .45 * dt);
            p.roll += (clamp(dh / Math.max(dt, 1e-3) * .9, -1.15, 1.15) - p.roll) * Math.min(1, dt * 3.5);
            if (spdT) p.spd += clamp(spdT - p.spd, -22 * dt, 22 * dt);
            return dh;
        }
        function advance(p, dt) { const c = Math.cos(p.gam); p.x += Math.cos(p.h) * p.spd * c * dt; p.y += Math.sin(p.h) * p.spd * c * dt; p.z += Math.sin(p.gam) * p.spd * dt; }
        function dropBomb(p, off) {
            const w = left[0] * off, v = left[1] * off;
            D.bombs.push({ z0: p.z - 4, x: p.x + w, y: p.y + v, z: p.z - 4, vx: Math.cos(p.h) * p.spd * Math.cos(p.gam), vy: Math.sin(p.h) * p.spd * Math.cos(p.gam), vz: Math.sin(p.gam) * p.spd, kg: p.kg, t: 0 }); D.stats.bombsDropped++;
        }
        const stepBomb = (b, dt) => { b.vx += (wind[0] - b.vx) * .045 * dt; b.vy += (wind[1] - b.vy) * .045 * dt; b.vz -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.t += dt; };
        function predictImpact(p) {                          // where would a bomb released now land (the bombsight)
            const b = { x: p.x, y: p.y, z: p.z, vx: Math.cos(p.h) * p.spd, vy: Math.sin(p.h) * p.spd, vz: 0 };
            for (let i = 0; i < 60 && b.z > 0; i++) stepBomb(b, .35); return b;
        }
        const enemiesOf = p => D.planes.filter(q => q.team !== p.team && alive(q));
        function nearest(p, list, maxD) { let b = null, bd = maxD || 1e9; for (const q of list) { const d = Math.hypot(q.x - p.x, q.y - p.y, (q.z - p.z) * .6); if (d < bd) { bd = d; b = q; } } return b; }

        function stepBomber(p, dt) {
            if (p.state === 'fly') {
                if (p.dive) {
                    p.h += clamp(angDiff(p.h, Math.atan2(p.ty - p.y, p.tx - p.x)), -.12 * dt, .12 * dt); advance(p, dt);
                    const along = (p.tx - p.x) * dir[0] + (p.ty - p.y) * dir[1];
                    if (p.bombs > 0 && along < p.dstart && along > -200) { p.state = 'dive'; p.sp = 0; }
                    else if (p.bombs > 0 && along <= -200) { p.bombs = 0; p.state = 'egress'; p.eg = rand() < .5 ? 1 : -1; p.egT = 0; }       // missed the dive: go home
                } else {
                    advance(p, dt);
                    if (p.bombs > 0) {
                        p.pT -= dt; if (p.pT <= 0) {
                            p.pT = .25; const im = predictImpact(p), ahead = (p.tx - im.x) * dir[0] + (p.ty - im.y) * dir[1];
                            if (ahead > 0) p.armed = true; else if (p.armed) { p.rel = p.bombs; p.relT = 0; p.bombs = 0; }
                        }
                    }
                    if (p.rel > 0) { p.relT -= dt; if (p.relT <= 0) { dropBomb(p, (p.rel % 2 ? 1 : -1) * 6 * Math.ceil(p.rel / 2)); p.rel--; p.relT = .14; } }
                    if (p.bombs === 0 && p.rel === 0 && (p.armed || p.bombs === 0)) { p.state = 'egress'; p.eg = rand() < .5 ? 1 : -1; p.egT = 0; }
                    if (p.bombs === 0 && !p.armed && p.rel === 0) { p.state = 'egress'; p.eg = 1; p.egT = 0; }
                }
            } else if (p.state === 'dive') {
                p.h += clamp(angDiff(p.h, Math.atan2(p.ty - p.y, p.tx - p.x)), -.5 * dt, .5 * dt);
                p.gam += clamp(-1.2 - p.gam, -1.7 * dt, 1.7 * dt); p.spd += clamp(135 - p.spd, -30 * dt, 30 * dt); p.roll += (0 - p.roll) * Math.min(1, dt * 3); advance(p, dt);
                if (p.z <= 500) { dropBomb(p, 0); p.bombs = 0; p.state = 'pull'; }
            } else if (p.state === 'pull') {
                p.gam += clamp(.18 - p.gam, -2.6 * dt, 2.6 * dt); p.spd += clamp(p.cruise - p.spd, -14 * dt, 14 * dt); advance(p, dt); if (p.z > 900) { p.state = 'egress'; p.eg = rand() < .5 ? 1 : -1; p.egT = 0; }
            } else if (p.state === 'egress') {
                p.egT += dt; p.h += p.eg * .14 * dt * (p.egT < 9 ? 1 : 0); p.gam += clamp(.03 - p.gam, -.2 * dt, .2 * dt); p.roll += (p.eg * (p.egT < 9 ? .3 : 0) - p.roll) * Math.min(1, dt * 2); advance(p, dt);
                if (Math.hypot(p.x, p.y) > A + 2500) p.state = 'gone';
            }
            // defensive guns: the gunners fire at any fighter that gets close
            if (p.guns && alive(p)) { p.cool -= dt; if (p.cool <= 0) { const t = nearest(p, enemiesOf(p), 650); if (t) { p.cool = .22; bullet(p, t.x - p.x, t.y - p.y, t.z - p.z, .05, .45, 520, 1.2); } else p.cool = .3; } }
        }
        function stepFighter(p, dt) {
            p.tgtT -= dt; p.cool -= dt; const foes = enemiesOf(p);
            if (p.breakT > 0) { p.breakT -= dt; p.h += p.brk * p.turn * .8 * dt; p.gam += clamp(.25 - p.gam, -.3 * dt, .3 * dt); p.roll += (p.brk * 1 - p.roll) * Math.min(1, dt * 3); advance(p, dt); return; }
            const ld = lead();
            if (p.role === 'escort') {
                const threat = nearest(p, foes.filter(q => q.role === 'defender'), 1700);
                if (threat) { p.tgt = threat; } else p.tgt = null;
                if (p.tgt && alive(p.tgt)) attack(p, p.tgt, dt);
                else if (ld) { const lx = ld.x + Math.cos(ld.h) * p.slot[0] - Math.sin(ld.h) * p.slot[1], ly = ld.y + Math.sin(ld.h) * p.slot[0] + Math.cos(ld.h) * p.slot[1]; steer(p, lx + Math.cos(ld.h) * 120, ly + Math.sin(ld.h) * 120, ld.z + p.slot[2], dt, ld.spd + clamp(Math.hypot(lx - p.x, ly - p.y) * .08, -6, 28)); advance(p, dt); }
                else { p.h += .1 * dt; advance(p, dt); }
            } else {                                        // defenders go for the bombers (and now and then an escort)
                if (!p.tgt || !alive(p.tgt) || p.tgtT <= 0) { const bs = foes.filter(q => q.role === 'bomber'), es = foes.filter(q => q.role === 'escort'); p.tgt = (bs.length && (rand() < .72 || !es.length)) ? nearest(p, bs) : nearest(p, es); p.tgtT = rnd(5, 9); }
                if (p.tgt) attack(p, p.tgt, dt);
                else { p.h += .1 * dt; advance(p, dt); if (Math.hypot(p.x, p.y) > A + 2500) p.state = 'gone'; }
            }
            if (p.z < 260) { p.z = 260; if (p.gam < 0) p.gam = 0; }
        }
        function attack(p, t, dt) {
            const dist = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z), tl = clamp(dist / 520, 0, 1.4);
            const lx = t.x + Math.cos(t.h) * t.spd * Math.cos(t.gam) * tl, ly = t.y + Math.sin(t.h) * t.spd * Math.cos(t.gam) * tl, lz = t.z + Math.sin(t.gam) * t.spd * tl;
            const dh = steer(p, lx, ly, lz, dt, (p.role === 'defender' ? 150 : 140)); advance(p, dt);
            const err = Math.abs(angDiff(p.h, Math.atan2(ly - p.y, lx - p.x)));
            if (dist < 620 && err < .13 && p.cool <= 0 && p.burst < 14) { p.cool = .075; p.burst++; bullet(p, lx - p.x, ly - p.y, lz - p.z, .014, 1, 480, 1.3); bullet(p, lx - p.x, ly - p.y, lz - p.z, .014, 1, 480, 1.3); if (p.burst >= 14) p.cool = rnd(1.6, 2.6); }
            else if (p.burst >= 14 && p.cool <= 0) p.burst = 0;
            if (dist < 140 && rand() < dt * 4) { p.breakT = rnd(2.2, 3.6); p.brk = rand() < .5 ? 1 : -1; p.tgtT = 0; }
        }
        function stepDown(p, dt) {                           // a death spiral into the ground
            p.sp = p.sp || 1; p.h += p.sp * dt; p.roll += p.sp * 2.4 * dt; p.gam += clamp(-.85 - p.gam, -.7 * dt, .7 * dt); p.spd += clamp(p.role === 'bomber' ? 105 : 130 - p.spd, -10 * dt, 12 * dt); advance(p, dt);
            p.smokeT -= dt; if (p.smokeT <= 0) { p.smokeT = .07; part('smoke', p.x, p.y, p.z, rnd(-2, 2), rnd(-2, 2), 1, rnd(2.5, 4.5), 9, 26, { dark: true, a: .9 }); if (rand() < .5) part('fire', p.x, p.y, p.z, rnd(-3, 3), rnd(-3, 3), 1, rnd(.4, .8), 14, 4); }
            if (p.z <= 0) { p.z = 0; p.state = 'gone'; p.crashed = true; blast(p.x, p.y, p.role === 'bomber' ? 260 : 110, true); }
        }

        function stepFlak(f, dt) {
            f.cd -= dt; if (f.cd > 0) return;
            const foes = D.planes.filter(q => q.team === 'lw' && alive(q) && q.z > 150), heavy = f.kind === 'heavy';
            const t = nearest({ x: f.x, y: f.y, z: 0 }, foes.filter(q => heavy ? q.z < 6500 : q.z < 2800), heavy ? 5600 : 2300); if (!t) { f.cd = .6; return; }
            const tf = heavy ? 2.4 : .7, px = t.x + Math.cos(t.h) * t.spd * tf, py = t.y + Math.sin(t.h) * t.spd * tf, pz = t.z + Math.sin(t.gam) * t.spd * tf, err = heavy ? 150 : 60;
            part('flash', f.x, f.y, 2, 0, 0, 0, .18, 6, 12);
            D.shells.push({ x: px + rnd(-err, err), y: py + rnd(-err, err), z: pz + rnd(-err, err) * .7, t: tf, heavy });
            f.cd = heavy ? rnd(2.3, 3.5) : rnd(.22, .4);
        }
        function stepShells(dt) {
            for (const s of D.shells) {
                s.t -= dt; if (s.t > 0) continue; s.dead = true;
                part('puff', s.x, s.y, s.z, 0, 0, 0, s.heavy ? 5 : 2.5, s.heavy ? 9 : 5, s.heavy ? 34 : 14, { a: .9 });
                const rad = s.heavy ? 60 : 26; for (const q of D.planes) if (q.team === 'lw' && alive(q) && Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z) < rad) hurt(q, (s.heavy ? rnd(3, 8) : rnd(1, 3)) / q.tough, 'anti-aircraft fire');
            }
            D.shells = D.shells.filter(s => !s.dead);
        }
        function stepBullets(dt) {
            for (const b of D.bullets) {
                b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt;
                for (const q of D.planes) {
                    if (q.team === b.team || !alive(q)) continue; const r = 15 * q.sz + (q.role === 'bomber' ? 8 : 0);
                    if (Math.abs(q.x - b.x) < r && Math.abs(q.y - b.y) < r && Math.abs(q.z - b.z) < r) { hurt(q, 4.2 * b.dmg / q.tough * (q.role === 'bomber' ? .42 : 1.35), b.by); b.life = 0; part('spark', b.x, b.y, b.z, 0, 0, 0, .3, 2, 2); break; }
                }
            }
            D.bullets = D.bullets.filter(b => b.life > 0 && b.z > 0);
        }

        function separate(dt) {                              // aircraft that get closer than their drawn size are eased apart (formations, dives, the pursuit all used to clip through each other)
            const pl = D.planes;
            for (let i = 0; i < pl.length; i++) { const a = pl[i]; if (a.state === 'gone') continue;
                for (let j = i + 1; j < pl.length; j++) { const b = pl[j]; if (b.state === 'gone') continue;
                    const dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > 400 || Math.abs(dy) > 400) continue; const dz = (b.z - a.z) * 1.4, d = Math.hypot(dx, dy, dz), m = .5 * (Lv(a.type) + Lv(b.type)) * 1.25;
                    if (d >= m) continue; const k = (m - d) / m * 140 * dt, nx = d > 1e-3 ? dx / d : 1, ny = d > 1e-3 ? dy / d : 0, nz = d > 1e-3 ? dz / d / 1.4 : 0;
                    a.x -= nx * k; a.y -= ny * k; a.z -= nz * k * .5; b.x += nx * k; b.y += ny * k; b.z += nz * k * .5; } }
        }
        function step(dt) {
            D.t += dt;                                       // (after the raid is over the fires and smoke keep burning down)
            for (const p of D.planes) {
                if (p.flash > 0) p.flash -= dt;
                if (p.state === 'gone') continue;
                if (p.state === 'down') { stepDown(p, dt); continue; }
                if (p.role === 'bomber') stepBomber(p, dt); else stepFighter(p, dt);
                if (alive(p) && p.hp < 45) { p.smokeT -= dt; if (p.smokeT <= 0) { p.smokeT = p.hp < 20 ? .08 : .2; part('smoke', p.x, p.y, p.z, rnd(-1, 1), rnd(-1, 1), 0, 3, 5, 15, { dark: true, a: .7 }); if (p.hp < 20) part('fire', p.x, p.y, p.z, 0, 0, 0, .5, 8, 3); } }
            }
            separate(dt);
            for (const f of D.flak) stepFlak(f, dt);
            stepShells(dt); stepBullets(dt);
            for (const b of D.bombs) { stepBomb(b, dt); if (b.z <= 0) { b.dead = true; blast(b.x, b.y, b.kg, true); } }
            D.bombs = D.bombs.filter(b => !b.dead);
            for (const f of D.fires) { f.t += dt; f.e -= dt; if (f.e <= 0) { f.e = rnd(.18, .4); part('smoke', f.x + rnd(-4, 4), f.y + rnd(-4, 4), 4, wind[0] * .5 + rnd(-.6, .6), wind[1] * .5 + rnd(-.6, .6), rnd(7, 13), rnd(7, 13), 6, rnd(16, 30), { dark: true, a: .6 }); if (rand() < .5) part('fire', f.x + rnd(-5, 5), f.y + rnd(-5, 5), 2, 0, 0, rnd(2, 6), rnd(.5, 1), 5, 2); } }
            D.fires = D.fires.filter(f => f.t < f.life);
            for (const q of D.parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.type === 'smoke') { q.vx *= 1 - .3 * dt; q.vy *= 1 - .3 * dt; q.vz *= 1 - .35 * dt; } }
            D.parts = D.parts.filter(q => q.t < q.max);
            // the raid is over when the bombers are done (dropped and away, or shot down), their bombs have landed, and the fighters have had a few more seconds
            const active = D.planes.some(p => p.role === 'bomber' && (p.state === 'fly' || p.state === 'dive' || p.state === 'pull' || p.state === 'down')) || D.bombs.length;
            if (!active) { D.endT += dt; if (D.endT > 9) { D.over = true; for (const p of D.planes) if (alive(p)) p.leave = true; } } else D.endT = 0;
            if (D.t > pat.maxT) D.over = true;
            if (D.over) { for (const p of D.planes) if (alive(p) && p.state !== 'down') p.state = 'gone'; }
        }
        return { D, step, blast };
    }
    window.RaidPure = { createRaidSim, PATS, CITIES, cityHdg, ISL };

    /* ============================ 2-5: the page part (needs the host) ============================ */
    const AEH = window.AE_EGG_HOST;
    if (!AEH || AEH.apiVersion !== 1) return;
    if (!SM) { console.warn('tas-raid-egg: sky-egg/sky-models.js is missing; the raids are off'); return; }
    const { map, mapAreaEl, editorPanel, closeEditorPanel, showToast } = AEH;
    const { AC, renderPlane, shadowPlane, basisOf, squareUp, V } = SM;
    const store = { get(k, d) { try { const v = localStorage.getItem('ae.raid.' + k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ae.raid.' + k, v); } catch (e) {} } };
    const P = { city: store.get('city', ''), auto: false /* 1.26.0: raids never start on their own: Launch or Start raid here */, zoom: clamp(+store.get('zoom', 13.5) || 13.5, 11, 18), idle: clamp(+store.get('idle', 25) || 25, 5, 180), speed: clamp(+store.get('speed2', .6) || .6, .25, 3), size: clamp(+store.get('size', 1) || 1, .6, 3), pat: store.get('pat', 'random'), target: store.get('target', '1') === '1' };
    const TGT_R = 350;                                   // the marked target: the aim point of the raid (city centre) and a ring round it, in metres
    const E3 = () => { const E = window.Earth3D; return E && E.overlay && E.overlay.ready && E.overlay.ready() && E.mode && E.mode() !== 'off' && window.THREE ? E : null; };
    const bld = () => { const E = window.Earth3D; return E && E.buildings && E.buildings.count() > 0 ? E.buildings : null; };
    const S = { running: false, sim: null, city: null, ll: null, mlat: 111320, mlng: 111320, raf: 0, last: 0, over: false, hudT: 0, B: [], bDirty: true, bSig: '', pending: [], dirtyB: [], hit: new Set(), byI: new Map(), lastEnd: 0, patKey: null, paused: false };
    let lastActivity = performance.now();
    const touch = () => { lastActivity = performance.now(); };
    ['pointermove', 'pointerdown', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach(ev => window.addEventListener(ev, touch, { capture: true, passive: true }));
    const toXY = (lat, lng) => [(lng - S.ll.lng) * S.mlng, (lat - S.ll.lat) * S.mlat];
    const toLL = (x, y) => [S.ll.lat + y / S.mlat, S.ll.lng + x / S.mlng];

    /* ============================ 2. DRAWING (2D map) ============================ */
    const cv = document.createElement('canvas'); cv.id = 'raidegg-canvas'; const ctx = cv.getContext('2d');
    const bcv = document.createElement('canvas'); bcv.id = 'raidegg-bld'; const bctx = bcv.getContext('2d');          // the buildings, redrawn only when the map or a building changes
    const css = document.createElement('style'); css.id = 'raid-egg-css';
    css.textContent = `#raidegg-bld{position:absolute;left:0;top:0;z-index:450;pointer-events:none;will-change:transform}#raidegg-canvas{position:absolute;left:0;top:0;z-index:451;pointer-events:none}
    #raid-panel .rp-cities{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px}#raid-panel .rp-city{font-size:.74rem;padding:5px 10px}#raid-panel .rp-city.sel{background:var(--accent);border-color:var(--accent);color:#fff}
    #raid-badge{position:absolute;left:12px;top:12px;z-index:1180;width:30px;height:30px;border-radius:50%;display:none;align-items:center;justify-content:center;cursor:pointer;background:rgba(18,20,26,.82);color:#ffb347;border:1px solid rgba(255,255,255,.22);font-size:13px;box-shadow:0 1px 6px rgba(0,0,0,.35)}
    #raid-badge.on{display:flex;animation:raidpulse 1.6s ease-in-out infinite}@keyframes raidpulse{50%{box-shadow:0 0 0 5px rgba(255,179,71,.25)}}
    .raid-panel .rp-status{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}.raid-panel .rp-bar{height:4px;border-radius:2px;background:var(--surface-3);overflow:hidden}.raid-panel .rp-bar i{display:block;height:100%;width:0;background:var(--accent-fill);transition:width .2s linear}
    .raid-panel .rp-status.fire{border-color:var(--accent-border);background:var(--accent-soft);color:var(--accent)}
    .raid-panel .rp-live{font-size:.74rem;line-height:1.45;color:var(--text-2);margin-bottom:12px}.raid-panel .rp-live b{display:block;color:var(--text-1);font-size:.8rem}.raid-panel .rp-live ul{margin:4px 0 0;padding-left:16px}
    .editor-panel.raid-panel{z-index:1601;transition:transform .3s cubic-bezier(.4,0,.2,1),visibility 0s linear .3s;visibility:hidden}.editor-panel.raid-panel.open{visibility:visible;transition:transform .3s cubic-bezier(.4,0,.2,1),visibility 0s}
    .raid-panel .toggle-row{padding:10px 12px;margin-bottom:8px;font-size:.8rem}.raid-panel .toggle-row .tr-grow{flex:1;min-width:0}.raid-panel .toggle-row small{display:block;color:var(--text-3);font-size:.64rem;margin-top:1px}.raid-panel .rp-note{font-size:.7rem;color:var(--text-3);line-height:1.4;margin:6px 0 10px}.raid-panel .rp-info{font-size:.74rem;color:var(--text-2);line-height:1.45}.raid-panel .rp-info li{margin-bottom:3px}`;
    document.head.appendChild(css);
    const MG = .18, BDPR = 1;                 // (the building layer is drawn at 1 pixel per CSS pixel whatever the screen: at 2x it was a 6000 x 3400 canvas, which the browser had to composite every frame)
    function sizeCanvas() {
        const s = map.getSize(), dpr = window.devicePixelRatio || 1;
        for (const [c, g, m, d] of [[cv, ctx, 1, Math.min(dpr, 1.5)], [bcv, bctx, 1 + 2 * MG, BDPR]]) { c.width = Math.round(s.x * m * d); c.height = Math.round(s.y * m * d); g.setTransform(d, 0, 0, d, 0, 0); }
        cv.style.width = s.x + 'px'; cv.style.height = s.y + 'px'; S.bDirty = true;
    }
    sizeCanvas(); map.on('resize', sizeCanvas); map.on('movestart zoomstart', () => { if (!S.running) lastActivity = performance.now(); }); window.addEventListener('resize', sizeCanvas); 
    // metres -> map pixels (a flat approximation: the raid area is a few km across)
    function xform() {
        const z = map.getZoom(), p0 = map.latLngToContainerPoint([S.ll.lat, S.ll.lng]), mpp = 40075016.686 * Math.cos(S.ll.lat * D2R) / (256 * Math.pow(2, z)); return { x0: p0.x, y0: p0.y, k: 1 / mpp };
    }
    /* The undamaged buildings are painted into a spare canvas a little at a time (a few ms per frame) and swapped in when done. Painting all of a city in one go (tens of thousands of polygons, stroked)
       blocked the page for hundreds of ms every time the map was panned far enough to need a repaint: the map froze while panning. While a repaint runs the old layer keeps sliding / scaling with the map. */
    const back = document.createElement('canvas'), backCtx = back.getContext('2d'); let job = null;
    function startPaint(T0, w0, h0) {
        const w = Math.round(w0 * (1 + 2 * MG)), h = Math.round(h0 * (1 + 2 * MG)); if (back.width !== w || back.height !== h) { back.width = w; back.height = h; } backCtx.setTransform(1, 0, 0, 1, 0, 0); backCtx.clearRect(0, 0, w, h);
        job = { T0, w0, h0, w, h, T: { x0: T0.x0 + w0 * MG, y0: T0.y0 + h0 * MG, k: T0.k }, i: 0, B: S.B };
    }
    function stepPaint(ms) {
        if (!job) return; const t0 = performance.now(), { T, B, w, h } = job, g = backCtx, line = T.k > .35;
        g.fillStyle = 'rgba(165,160,152,.62)'; if (line) { g.strokeStyle = 'rgba(70,64,58,.55)'; g.lineWidth = .7; }
        while (job.i < B.length) {
            const end = Math.min(B.length, job.i + 500); g.beginPath(); let any = false;
            for (; job.i < end; job.i++) {
                const b = B[job.i]; if (b.dmg) continue; const sx = T.x0 + b.x * T.k, sy = T.y0 - b.y * T.k, rr = b.r * T.k + 2; if (sx < -rr || sy < -rr || sx > w + rr || sy > h + rr) continue;
                const q = b.poly; any = true; g.moveTo(T.x0 + q[0] * T.k, T.y0 - q[1] * T.k); for (let i = 2; i < q.length; i += 2) g.lineTo(T.x0 + q[i] * T.k, T.y0 - q[i + 1] * T.k); g.closePath();
            }
            if (any) { g.fill(); if (line) g.stroke(); }
            if (performance.now() - t0 > ms) break;
        }
        if (job.i >= B.length) {                                                       // done: swap it in, then lay the damaged buildings (few) on top
            bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, bcv.width, bcv.height); bctx.drawImage(back, 0, 0);
            S.cT = job.T0; S.cW = job.w0; S.cH = job.h0; const j = job; job = null; for (const b of S.hit) paintOne(b, j.T0, j.w0, j.h0); S.dirtyB.length = 0;
        }
    }
    const fspr = document.createElement('canvas'); fspr.width = fspr.height = 64; { const g = fspr.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,170,60,.75)'); r.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
    function paintOne(b, T0, w0, h0) {
        const w = w0 * (1 + 2 * MG), h = h0 * (1 + 2 * MG), T = { x0: T0.x0 + w0 * MG, y0: T0.y0 + h0 * MG, k: T0.k };                      // one building changed: redo only its own footprint in the cached layer
        const sx = T.x0 + b.x * T.k, sy = T.y0 - b.y * T.k, rr = b.r * T.k + 2; if (sx < -rr || sy < -rr || sx > w + rr || sy > h + rr) return; const q = b.poly;
        const path = () => { bctx.beginPath(); bctx.moveTo(T.x0 + q[0] * T.k, T.y0 - q[1] * T.k); for (let i = 2; i < q.length; i += 2) bctx.lineTo(T.x0 + q[i] * T.k, T.y0 - q[i + 1] * T.k); bctx.closePath(); };
        bctx.globalCompositeOperation = 'destination-out'; path(); bctx.fillStyle = '#000'; bctx.fill(); bctx.lineWidth = 1.6; bctx.strokeStyle = '#000'; bctx.stroke(); bctx.globalCompositeOperation = 'source-over';
        path(); bctx.fillStyle = b.dmg === 2 ? 'rgba(26,22,20,.92)' : 'rgba(126,74,46,.85)'; bctx.fill();
    }
    const planeBasis = (p, vis) => { const D = S.sim.D, ka = vis ? 'att3' : 'att', kt = vis ? 'avt3' : 'avt', dt = p[kt] === undefined ? -1 : D.t - p[kt]; p[kt] = D.t; const t = basisOf(p.h, vis ? SM.visGam(p.gam, p.z) : p.gam, p.roll); if (!p[ka] || dt < 0 || dt > .5) p[ka] = t; else if (dt > 0) p[ka] = squareUp(t.f, V.mix(p[ka].u, t.u, 1 - Math.exp(-dt / .13))); return p[ka]; };
    // Aircraft are drawn as polygons (hundreds of path operations each, twice with the shadow): 28 of them were what made the raid slow. Each look (model, size, dive angle, bank) is drawn once into a small
    // canvas facing east and the sprite is then rotated by the heading: one drawImage per aircraft.
    const sprites = new Map();
    function spriteFor(p, size, shadow) {
        const psb = Math.max(9, Math.round(size / 3) * 3), gq = Math.round(p.gam * 7), rq = Math.round(p.roll * 9), kind = shadow ? 's' : p.state === 'down' ? 'd' : p.flash > 0 ? 'f' : 'n', key = p.mk + kind + '|' + psb + '|' + gq + '|' + rq;
        let sp = sprites.get(key); if (sp) return sp; if (sprites.size > 600) sprites.clear();
        const half = Math.ceil(psb * .75) + 4, d = Math.min(window.devicePixelRatio || 1, 1.5), c = document.createElement('canvas'); c.width = c.height = Math.round(half * 2 * d); const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
        const B = basisOf(0, gq / 7, rq / 9);
        if (shadow) { g.fillStyle = '#000'; shadowPlane(g, p.mk, B, psb, o => [half + o[0], half - o[1]], 1); } else renderPlane(g, p.mk, B, psb, o => [half + o[0], half - o[1], o[2]], () => [0, 0, 1], { px: psb, dead: p.state === 'down', flash: p.flash > 0, prop: 0 });
        sp = { c, half, psb }; sprites.set(key, sp); return sp;
    }
    function drawSprite(sp, x, y, h, size) { const sc = size / sp.psb; ctx.save(); ctx.translate(x, y); ctx.rotate(-h); ctx.scale(sc, sc); ctx.drawImage(sp.c, -sp.half, -sp.half, sp.half * 2, sp.half * 2); ctx.restore(); }
    function draw2D() {
        const s = map.getSize(), w = s.x, h = s.y, D = S.sim.D, T = xform(), k = T.k, X = x => T.x0 + x * k, Y = y => T.y0 - y * k;
        ctx.clearRect(0, 0, w, h);
        {   const cT = S.cT, r = cT ? k / cT.k : 1;
            const need = S.bDirty || !cT || S.cW !== w || S.cH !== h || Math.abs(r - 1) > .03 || Math.abs(T.x0 - cT.x0) > w * MG * .45 || Math.abs(T.y0 - cT.y0) > h * MG * .45;
            if (need && !job) { startPaint(T, w, h); S.bDirty = false; }
            if (job) stepPaint(cT ? 8 : 16); else if (S.dirtyB.length && cT) { for (const b of S.dirtyB) paintOne(b, cT, w, h); S.dirtyB.length = 0; }
            if (job && cT) S.dirtyB.length = 0;
            if (S.cT) { const c2 = S.cT, rr = k / c2.k; bcv.style.display = ''; bcv.style.width = (w * (1 + 2 * MG)) + 'px'; bcv.style.height = (h * (1 + 2 * MG)) + 'px'; bcv.style.transformOrigin = '0 0';
                bcv.style.transform = 'translate(' + (T.x0 - (w * MG + c2.x0) * rr) + 'px,' + (T.y0 - (h * MG + c2.y0) * rr) + 'px) scale(' + rr + ')'; } else bcv.style.display = 'none'; }
        if (S.night) { ctx.fillStyle = 'rgba(6,10,30,.38)'; ctx.fillRect(0, 0, w, h); }
        ctx.fillStyle = 'rgba(20,16,14,.55)'; ctx.beginPath(); for (const c of D.craters) { const r = Math.max(1.5, c.r * k), x = X(c.x), y = Y(c.y); if (x < -r || y < -r || x > w + r || y > h + r) continue; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.283); } ctx.fill();
        // fire glow on burning buildings
        ctx.globalCompositeOperation = 'lighter';
        for (const f of D.fires) { const r = Math.max(5, 16 * k * (1 - f.t / f.life * .5)), x = X(f.x), y = Y(f.y); if (x < -r || y < -r || x > w + r || y > h + r) continue; ctx.drawImage(fspr, x - r, y - r, r * 2, r * 2); }
        ctx.globalCompositeOperation = 'source-over';
        // smoke and flak puffs
        const grp = {};
        for (const q of D.parts) { if (q.type !== 'smoke' && q.type !== 'puff') continue; const u = q.t / q.max, lv = Math.min(4, Math.floor(q.a * (1 - u) * 5)), key = (q.type === 'puff' ? 'p' : q.dark ? 'd' : 'l') + lv; (grp[key] || (grp[key] = [])).push(q); }
        for (const key in grp) {
            const al = (+key[1] + .5) / 5; ctx.fillStyle = key[0] === 'p' ? `rgba(40,40,44,${al})` : key[0] === 'd' ? `rgba(28,26,26,${al * .9})` : `rgba(210,210,210,${al})`; ctx.beginPath();
            for (const q of grp[key]) { const u = q.t / q.max, r = Math.max(2, (q.r0 + (q.r1 - q.r0) * u) * k * .9 + 1.5), x = X(q.x) + q.z * .02 * k * 6, y = Y(q.y) - q.z * .05 * k * 6; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.283); }
            ctx.fill();
        }
        if (P.target) {   // the target of the raid, on the ground
            const x = X(0), y = Y(0), r = Math.max(10, TGT_R * k), pu = 1 + .04 * Math.sin(performance.now() * .004); ctx.save(); ctx.strokeStyle = 'rgba(255,59,48,.95)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(x, y, r * pu, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
            ctx.beginPath(); ctx.moveTo(x - r * .55, y); ctx.lineTo(x + r * .55, y); ctx.moveTo(x, y - r * .55); ctx.lineTo(x, y + r * .55); ctx.stroke(); ctx.fillStyle = 'rgba(255,59,48,.12)'; ctx.beginPath(); ctx.arc(x, y, r * pu, 0, 6.283); ctx.fill(); ctx.restore();
        }
        // bombs falling (with their shadow on the ground)
        for (const b of D.bombs) { const x = X(b.x), y = Y(b.y), sc = Math.max(2.2, 4 * Math.min(2, k * 8)); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(x, y, sc * .8, 0, 6.283); ctx.fill(); const up = Math.min(40, b.z * .03 * k * 6); ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.ellipse(x + up * .3, y - up, sc * .55, sc, 0, 0, 6.283); ctx.fill(); }
        // aircraft, lowest first
        const order = D.planes.filter(p => p.state !== 'gone').sort((a, b) => a.z - b.z); const base = Math.max(1, P.size);
        for (const p of order) {
            const real = 14 * (p.sz || 1), px = Math.max(5, real * k * 3.2 * P.size), ps = px * (1 + p.z / 12000 * .3);   // the drawn length follows the map scale exactly (as the sim spaces the formations by it); no pixel minimum that made the planes stay big when zoomed out
            p.sx = X(p.x); p.sy = Y(p.y); p.sR = Math.max(ps * .55, 12); p.vis = p.sx >= 0 && p.sx <= w && p.sy >= 0 && p.sy <= h;
            if (!p.vis && (p.sx < -200 || p.sx > w + 200 || p.sy < -200 || p.sy > h + 200)) continue;
            const sh = Math.min(p.z * .03 * k * 6, px * 1.4);
            ctx.globalAlpha = .28; drawSprite(spriteFor(p, px, true), p.sx + px * .18 + sh, p.sy + px * .26 + sh * .8, p.h, px); ctx.globalAlpha = 1;
            drawSprite(spriteFor(p, ps, false), p.sx, p.sy, p.h, ps);
        }
        // tracers, bursts
        ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        for (const b of D.bullets) { const sx = X(b.x), sy = Y(b.y), sp = Math.hypot(b.vx, b.vy) || 1, len = Math.min(Math.max(5, .05 * sp * k * 1.6), Math.hypot(b.x - b.sx, b.y - b.sy) * k); ctx.strokeStyle = b.team === 'raf' ? 'rgba(255,214,110,.95)' : 'rgba(255,110,90,.95)'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - b.vx / sp * len, sy + b.vy / sp * len); ctx.stroke(); }
        ctx.globalCompositeOperation = 'lighter';
        for (const q of D.parts) {
            if (q.type === 'smoke' || q.type === 'puff') continue; const u = q.t / q.max, x = X(q.x), y = Y(q.y);
            if (q.type === 'fire') { const r = Math.max(3, q.r0 * k * (1 - u * .6) + 2); ctx.fillStyle = `rgba(255,${Math.round(150 - 110 * u)},30,${.85 * (1 - u)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }
            else if (q.type === 'spark') { ctx.fillStyle = `rgba(255,230,150,${1 - u})`; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 6.283); ctx.fill(); }
            else if (q.type === 'flash') { const r = Math.max(8, (q.r0 + (q.r1 - q.r0) * u) * k); ctx.fillStyle = `rgba(255,235,180,${.85 * (1 - u)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }
            else if (q.type === 'ring') { const r = Math.max(6, (q.r0 + (q.r1 - q.r0) * u) * k); ctx.strokeStyle = `rgba(255,235,200,${.7 * (1 - u)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke(); }
        }
        ctx.globalCompositeOperation = 'source-over';
    }

    /* ============================ 3. DRAWING (Earth3D free / flat camera) ============================ */
        const G3 = { group: null, ov: null, planes: new Map(), attached: false, tmp: null, gc: new Map(), gt: 0 };
    const cv3 = a => [a.x, a.z, -a.y];
    function init3() {
        if (G3.group) return; const T = window.THREE; G3.group = new T.Group(); G3.tmp = { now: 0, m: new T.Matrix4(), v: new T.Vector3(), s: new T.Vector3(), a: new T.Vector3(), b: new T.Vector3(), c: new T.Vector3() };
        const mk = (n, mat, Cls, col) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); if (col) g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setDrawRange(0, 0); const o = new Cls(g, mat); o.frustumCulled = false; G3.group.add(o); return o; };
        G3.bm = []; { const g = new T.CylinderGeometry(.16, .16, 1, 8); g.rotateZ(-Math.PI / 2); const mt = new T.MeshBasicMaterial({ color: 0x2b2d22 });
            for (let i = 0; i < 160; i++) { const m = new T.Mesh(g, mt); m.visible = false; G3.group.add(m); G3.bm.push(m); } }
        G3.bul = mk(1000, new T.LineBasicMaterial({ color: 0xffd070, transparent: true, opacity: .95 }), T.LineSegments);
        G3.tg = mk(260, new T.LineBasicMaterial({ color: 0xff3b30, transparent: true, opacity: .95, depthTest: false }), T.LineSegments); G3.tg.renderOrder = 5;
        G3.sm = SM.softLayer(T, T.NormalBlending, 1600); G3.gl = SM.softLayer(T, T.AdditiveBlending, 1600); G3.fb = SM.softLayer(T, T.NormalBlending, 2400); G3.group.add(G3.sm.o); G3.group.add(G3.fb.o); G3.group.add(G3.gl.o);   // fb: flames and fireballs in NORMAL blending (additive light vanished against bright ground)   // smoke, flak puffs (normal) and fire, sparks, flashes (additive): round soft sprites
        G3.ov = { group: G3.group, update: update3 };
    }
    function attach3(E) { init3(); if (!G3.attached) { E.overlay.add(G3.ov); G3.attached = true; } }
    function detach3() { if (!G3.attached) return; try { window.Earth3D.overlay.remove(G3.ov); } catch (e) {} for (const [, m] of G3.planes) G3.group.remove(m); G3.planes.clear(); G3.attached = false; }
    function update3() {
        const E = E3(); if (!E || !S.running || !S.sim) return; const o = E.overlay, T = window.THREE, t = G3.tmp, D = S.sim.D, v = o.view(), cam = v.camera; t.now = performance.now(); cam.updateMatrixWorld(); const th = Math.tan(v.FOV * Math.PI / 360);
        const b0 = o.llToWorld(S.ll.lat, S.ll.lng), b1 = o.llToWorld(S.ll.lat + .01, S.ll.lng + .01), kx = (b1.x - b0.x) / .01, kz = (b1.z - b0.z) / .01, sc0 = o.scaleAt(S.ll.lat);
        if (G3.gc.size > 4000 || t.now - G3.gt > 4000) { G3.gc.clear(); G3.gt = t.now; }
        const pos = (x, y, z, lift, coarse) => {
            const a = toLL(x, y); let wx, wy, wz, sc;
            if (coarse) { const key = Math.round(a[0] * 2000) * 100003 + Math.round(a[1] * 2000); let g = G3.gc.get(key); if (g === undefined) { g = o.llToWorld(a[0], a[1]).y; G3.gc.set(key, g); } wx = b0.x + (a[1] - S.ll.lng) * kx; wz = b0.z + (a[0] - S.ll.lat) * kz; wy = g; sc = sc0; }
            else { const w = o.llToWorld(a[0], a[1]); wx = w.x; wy = w.y; wz = w.z; sc = o.scaleAt(a[0]); }
            return { x: wx, y: wy + SM.altV(z) * sc + (lift || 0) * sc, z: wz, sc, lat: a[0], lng: a[1] };
        };
        const live = new Set(), burning = [];
        for (const p of D.planes) {
            if (p.state === 'gone') continue; live.add(p.id); let m = G3.planes.get(p.id);
            if (!m) { m = SM.toThree(T, p.mk); m.matrixAutoUpdate = false; G3.group.add(m); G3.planes.set(p.id, m); }
            const B = planeBasis(p, true), q = pos(p.x, p.y, p.z, 3), L = 14 * (p.sz || 1) * 3.2 * P.size * q.sc, f = cv3({ x: B.f[0], y: B.f[1], z: B.f[2] }), l = cv3({ x: B.l[0], y: B.l[1], z: B.l[2] }), u = cv3({ x: B.u[0], y: B.u[1], z: B.u[2] });
            t.m.makeBasis(t.a.set(f[0], f[1], f[2]), t.b.set(l[0], l[1], l[2]), t.c.set(u[0], u[1], u[2])); t.m.scale(t.s.set(L, L, L)); t.m.setPosition(q.x, q.y, q.z); m.matrix.copy(t.m); m.matrixWorldNeedsUpdate = true;
            for (const b of m.userData.props) b.rotation.x = D.t * 37 + p.id;
            if (m.userData.setDead) m.userData.setDead(p.state === 'down'); if (p.state === 'down') burning.push([q, L, f]);
            t.v.set(q.x, q.y, q.z).applyMatrix4(cam.matrixWorldInverse);
            if (t.v.z < -1) { const d = -t.v.z, nx = t.v.x / d / (th * cam.aspect), ny = t.v.y / d / th; p.sx = (nx + 1) / 2 * v.viewW; p.sy = (1 - ny) / 2 * v.viewH; p.sR = Math.max(12, L / d / (2 * th) * v.viewH * .6); p.vis = Math.abs(nx) <= 1 && Math.abs(ny) <= 1; } else { p.sx = p.sy = -9999; p.vis = false; }
            p.ll3 = [q.lat, q.lng];
        }
        for (const [id, m] of G3.planes) if (!live.has(id)) { G3.group.remove(m); G3.planes.delete(id); }
        {   // the target: a ring on the ground, a cross and a tall beam so it can be found from far away
            const g = G3.tg.geometry, A = g.attributes.position.array; let m = 0; const seg = (a, b) => { A[m++] = a.x; A[m++] = a.y; A[m++] = a.z; A[m++] = b.x; A[m++] = b.y; A[m++] = b.z; };
            if (P.target) {
                const N = 48, R = TGT_R * (1 + .04 * Math.sin(t.now * .004)); let prev = pos(R, 0, 0, 4, true);
                for (let i = 1; i <= N; i++) { const a = i / N * 6.2832, c = pos(Math.cos(a) * R, Math.sin(a) * R, 0, 4, true); seg(prev, c); prev = c; }
                const r2 = R * .55; seg(pos(-r2, 0, 0, 4, true), pos(r2, 0, 0, 4, true)); seg(pos(0, -r2, 0, 4, true), pos(0, r2, 0, 4, true)); seg(pos(0, 0, 0, 4, true), pos(0, 0, 900, 0, true));
            }
            g.setDrawRange(0, m / 3); g.attributes.position.needsUpdate = true;
        }
        let n = 0; const ba = G3.bul.geometry.attributes.position.array;
        for (const b of D.bullets) { if (n >= 499) break; const sp = Math.hypot(b.vx, b.vy, b.vz) || 1, e = pos(b.x, b.y, b.z, 3, true), s0 = pos(b.x - b.vx / sp * 40, b.y - b.vy / sp * 40, b.z - b.vz / sp * 40, 3, true); ba.set([s0.x, s0.y, s0.z, e.x, e.y, e.z], n * 6); n++; }
        G3.bul.geometry.setDrawRange(0, n * 2); G3.bul.geometry.attributes.position.needsUpdate = true;
        const uK = v.viewH * (window.devicePixelRatio || 1) / (2 * th), sm = G3.sm, gl = G3.gl; sm.begin(uK); gl.begin(uK); G3.fb.begin(uK); const fb = G3.fb;
        { let k = 0; for (const b of D.bombs) {                // each bomb: a dark finned body pointing along its path, with a small bright halo so it can be seen from far away
            const bz = z => (b.z0 > 0 ? SM.altV(b.z0) * Math.max(0, z) / b.z0 : SM.altV(z)) - SM.altV(0), bp = (x, y, z) => pos(x, y, 0, 3 + bz(z), true);   // 1.25.4: the drawn height squeezes altitude (altV flattens above ~2 km), so a bomb dropped from 5 km seemed to hover for 20 s; it now falls from the bomber to the ground in step with its real fall
            const w = bp(b.x, b.y, b.z); gl.add(w, 1, .95, .7, .55, 14 * sc0); if (k >= G3.bm.length) continue; const m = G3.bm[k++], len = 12 * sc0;
            const vx = b.vx, vy = b.vy, vz = b.vz, w2 = bp(b.x + vx * .05, b.y + vy * .05, b.z + vz * .05); m.visible = true; m.position.set(w.x, w.y, w.z); m.scale.set(len, len, len);
            const dd = new T.Vector3(w2.x - w.x, w2.y - w.y, w2.z - w.z); if (dd.lengthSq() < 1e-12) dd.set(0, -1, 0); m.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), dd.normalize()); }
          for (; k < G3.bm.length; k++) G3.bm[k].visible = false; }
        // flame colour ramp: white-yellow core -> orange -> dull red, as the fire ages (u 0..1)
        const ramp = u => u < .25 ? [1, .96 - u * .8, .62 - u * 1.6] : u < .6 ? [1, .76 - (u - .25) * 1.2, .22 - (u - .25) * .4] : [.9 - (u - .6) * 1.2, .34 - (u - .6) * .5, .08];
        const flame = (w, size, u, al) => { const c = ramp(Math.min(1, Math.max(0, u))); fb.add(w, c[0], c[1], c[2], al, size); };
        const hsh = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };
        for (const q of D.parts) {
            const u = q.t / q.max, w = pos(q.x, q.y, q.z, 3, true), rad = q.r0 + (q.r1 - q.r0) * u;
            if (q.type === 'ring') {                              // the shock ring: a ring of dust on the ground, spreading
                const n = 26, R = rad, al = .5 * (1 - u); for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = pos(q.x + Math.cos(a) * R, q.y + Math.sin(a) * R, 0, 3, true); fb.add(c, .86, .8, .7, al, Math.max(5, R * .28) * sc0); } continue;
            }
            if (q.type === 'smoke') {
                const d = q.dark ? .1 : .78; sm.add(w, d, d, d, (1 - u) * q.a * .6, rad * 2.6 * sc0);
                if (q.dark && q.t < 1.4 && q.r1 > 20) flame(w, rad * 2.2 * sc0, .35 + q.t * .45, .8 * (1 - q.t / 1.4));          // young smoke from a blast glows from inside
            }
            else if (q.type === 'puff') sm.add(w, .17, .17, .18, (1 - u) * q.a * .55, rad * 2.4 * sc0);
            else if (q.type === 'fire') {
                let fw = w; if (q.t < .6 && cam.position) { const dx = cam.position.x - w.x, dy = cam.position.y - w.y, dz = cam.position.z - w.z, dl = Math.hypot(dx, dy, dz) || 1, sh = Math.min(dl * .4, 14 * 3.2 * P.size * sc0 * .45 * (1 - q.t / .6)); fw = { x: w.x + dx / dl * sh, y: w.y + dy / dl * sh, z: w.z + dz / dl * sh }; }
                flame(fw, Math.max(6, rad * 3.4) * sc0, u * .9, .95 * (1 - u * .8));
            }
            else if (q.type === 'flash') {                        // the fireball of a bomb: a white-hot core and several orange lobes that billow up and out
                gl.add(w, 1, .88, .6, (1 - u) * .85, rad * 2.4 * sc0);
                if (u < .5) flame(w, rad * 2.3 * sc0, u * .5, .98 * (1 - u * 1.2));
                for (let i = 0; i < 7; i++) { const a = hsh(q.x + i, q.y) * 6.2832, d = rad * (.25 + .55 * hsh(i, q.x)) * (.35 + u * 1.1), up = rad * (.15 + .9 * hsh(q.y, i)) * (.2 + u * 1.3);
                    const c = pos(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, q.z + up * .8, 3, true); flame(c, rad * (1.1 + .8 * hsh(i, i + q.y)) * sc0, u * .9 + i * .02, .95 * (1 - u * u)); }
            }
            else { gl.add(w, 1, .9, .55, 1 - u, 2.2 * sc0); fb.add(w, 1, .75, .25, (1 - u) * .9, 4.5 * sc0); }
        }
        for (const f of D.fires) {                                // a burning building: flickering flames with a glow
            const w = pos(f.x, f.y, 6, 3, true), k = 1 - f.t / f.life * .5, fl = .75 + .25 * Math.sin(t.now * .02 + f.x * .7 + f.y);
            fb.add(w, 1, .42, .08, .55 * k, 34 * sc0 * k); for (let i = 0; i < 3; i++) { const c = pos(f.x + (hsh(f.x, i) - .5) * 10, f.y + (hsh(i, f.y) - .5) * 10, 5 + i * 5 + fl * 3, 3, true); flame(c, (13 - i * 3) * sc0 * k * (.8 + fl * .4), i * .3 + (1 - fl) * .2, .95); }
        }
        for (const [q, L, fdir] of burning) {                     // a shot-down aircraft is black and trails flames, as in 2D: a long flame trail, bright and opaque so it shows over any ground
            const fl = .75 + .25 * Math.sin(t.now * .03 + q.x);
            const cp = cam.position || { x: q.x, y: q.y + 1, z: q.z }, dx = cp.x - q.x, dy = cp.y - q.y, dz = cp.z - q.z, dl = Math.hypot(dx, dy, dz) || 1, o = Math.min(L * .55, dl * .5), fx = q.x + dx / dl * o, fy = q.y + dy / dl * o, fz = q.z + dz / dl * o;
            for (let i = 0; i < 8; i++) { const bk = i * L * .42, c = { x: fx - fdir[0] * bk, y: fy - fdir[1] * bk + i * L * .05, z: fz - fdir[2] * bk }; flame(c, L * (1.0 - i * .09) * (.85 + fl * .3), i / 8, .98 - i * .08); }
            gl.add({ x: fx, y: fy, z: fz }, 1, .6, .2, .5 * fl, L * 1.6);
            sm.add({ x: fx - fdir[0] * L * 3.2, y: fy - fdir[1] * L * 3.2 + L * .3, z: fz - fdir[2] * L * 3.2 }, .06, .06, .06, .6, L * 1.4);
        }
        sm.end(); gl.end(); fb.end();
    }

    /* ============================ 4. RUNNING A RAID, AND THE TRIGGER ============================ */
    const otherBusy = () => {
        try { if (window.DinoEgg && DinoEgg.scenes && DinoEgg.scenes().length) return true; } catch (e) {}
        try { if (window.CarEgg && CarEgg.debug && CarEgg.debug.scene && CarEgg.debug.scene()) return true; } catch (e) {} try { if (window.TrackDayEgg && TrackDayEgg.isRunning && TrackDayEgg.isRunning()) return true; } catch (e) {}
        return false;
    };
    const eggKilled = () => { try { return !!(window.EggSession && window.EggSession.isKilled('raid')); } catch (e) { return false; } };
    function viewCentre() {                               // { lat, lng, radiusM } of what is on screen (2D map or the 3D camera's target)
        const E = E3();
        if (E) { const c = window.Earth3D.cam.get(); return { lat: c.lat, lng: c.lng, radiusM: clamp(c.range * .9, 500, 20000), range: c.range }; }
        const c = map.getCenter(), s = map.getSize(), mpp = 40075016.686 * Math.cos(c.lat * D2R) / (256 * Math.pow(2, map.getZoom())); return { lat: c.lat, lng: c.lng, radiusM: Math.max(s.x, s.y) / 2 * mpp, zoom: map.getZoom() };
    }
    const distM = (la1, lo1, la2, lo2) => Math.hypot((la2 - la1) * 111320, (lo2 - lo1) * 111320 * Math.cos(la1 * D2R));
    function nearestCity(lat, lng, maxM) { let b = null, bd = maxM; for (const c of CITIES) { const d = distM(lat, lng, c.lat, c.lng); if (d < bd) { bd = d; b = c; } } return b; }
    function claims() {                                   // true while the view is over a city the raids want: a dogfight must not start (or keep going) there
        if (!P.auto || eggKilled() || !bld()) return false; const v = viewCentre();
        if (v.zoom != null && (v.zoom < P.zoom || v.zoom > 18.5)) return false; if (v.range != null && v.range > 12000) return false; return !!nearestCity(v.lat, v.lng, 6000);
    }
    function status() {                                  // { why (null = a raid can start now), txt, bar 0..1 } for the panel's status line and bar
        const v = viewCentre(), z = v.zoom, idleMs = performance.now() - lastActivity, need = P.idle * 1000, left = Math.max(0, Math.ceil((need - idleMs) / 1000));
        if (!P.auto) return { why: 'off', txt: S.running ? 'A raid is on: ' + (S.sim ? S.sim.D.name : '') : 'Ready: pick a city and press Launch', bar: S.running ? 1 : 0 };
        if (S.running) return { why: 'running', txt: 'A raid is on: ' + (S.sim ? S.sim.D.name : ''), bar: 1 };
        if (document.hidden) return { why: 'hidden', txt: 'This tab is in the background', bar: 0 };
        if (eggKilled()) return { why: 'killed', txt: 'Stopped with the stop hotkey until you close this window', bar: 0 };
        if (!bld()) return { why: 'no buildings', txt: 'No buildings loaded: import a Tasmania .osm.pbf (Settings > Imported data)', bar: 0 };
        if (z != null && z < P.zoom) return { why: 'zoomed out', txt: 'Zoom ' + z.toFixed(1) + ' · zoom in to ' + P.zoom.toFixed(1) + ' or higher over a city', bar: clamp(1 - (P.zoom - z) / 4, 0, 1) * .5 };
        if (z != null && z > 18.5) return { why: 'zoomed in', txt: 'Zoomed in too far · zoom out a little', bar: .4 };
        if (v.range != null && v.range > 12000) return { why: 'too high', txt: 'Camera too high · come lower over a city', bar: .3 };
        if (!nearestCity(v.lat, v.lng, 6000)) return { why: 'not at a city', txt: 'Move over Hobart, Launceston, Devonport or Burnie', bar: .45 };
        if (otherBusy()) return { why: 'other egg', txt: 'Another egg is running · the raid waits its turn', bar: .5 };
        if (idleMs < need) return { why: 'busy', txt: (z != null ? 'Zoom ' + z.toFixed(1) + ' ✓ · ' : '') + 'leave the app idle ' + left + ' s more…', bar: .5 + clamp(idleMs / need, 0, 1) * .5 };
        if (performance.now() - S.lastEnd < 60000) return { why: 'cooling down', txt: 'The last raid just ended · next one in a moment', bar: .5 };
        return { why: null, txt: 'Incoming…', bar: 1 };
    }
    const skyReason = () => status().why;
    function pickPat() { if (P.pat !== 'random' && PAT_BY[P.pat]) return PAT_BY[P.pat]; let p; do { p = PATS[(Math.random() * PATS.length) | 0]; } while (p.id === S.patKey && PATS.length > 1); return p; }
    function loadBuildings(lat, lng, radius) {
        const q = bld().near(lat, lng, radius); S.mlng = 111320 * Math.cos(lat * D2R); const out = [];
        for (const b of q) {
            const n = b.pts.length / 2, poly = new Float32Array(n * 2); let cx = 0, cy = 0;
            for (let i = 0; i < n; i++) { poly[i * 2] = (b.pts[i * 2 + 1] - S.ll.lng) * S.mlng; poly[i * 2 + 1] = (b.pts[i * 2] - S.ll.lat) * S.mlat; }
            cx = (b.lng - S.ll.lng) * S.mlng; cy = (b.lat - S.ll.lat) * S.mlat; let r = 3; for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(poly[i * 2] - cx, poly[i * 2 + 1] - cy));
            out.push({ i: b.i, x: cx, y: cy, r, dmg: b.dmg | 0, poly });
        }
        return out;
    }
    function denseAim(aim) {      // the target is always ON buildings: move the aim point to the middle of the densest group of buildings near the chosen spot
        const q = bld().near(aim.lat, aim.lng, 1600) || [];
        if (q.length) {
            const mlg = 111320 * Math.cos(aim.lat * D2R), pts = []; const step = Math.max(1, Math.floor(q.length / 700));
            for (let i = 0; i < q.length; i += step) pts.push([(q[i].lng - aim.lng) * mlg, (q[i].lat - aim.lat) * 111320, q[i]]);
            let best = null, bs = -1; for (const a of pts) { let c = 0; for (const b of pts) { const dx = a[0] - b[0], dy = a[1] - b[1]; if (dx * dx + dy * dy < 62500) c++; } const sc = c - Math.hypot(a[0], a[1]) * .004; if (sc > bs) { bs = sc; best = a; } }
            if (best) aim = { lat: best[2].lat, lng: best[2].lng };
        }
        return aim;
    }
    function startRaid(manual, patId, opt) {      // opt (1.28.0, from Launch): { city, aim, A } = the view is already framed on this aim with this approach radius
        if (S.running) return false; if (!bld()) { if (manual) showToast('Load a Tasmania .osm.pbf first (Settings > Imported data): the raids bomb its buildings', 'fa-city'); return false; }
        const v = viewCentre(), city = opt ? opt.city : nearestCity(v.lat, v.lng, manual ? 400000 : 6000); if (!city) { if (manual) showToast('Move the map to Hobart, Launceston, Devonport or Burnie: the raids are for those', 'fa-city'); return false; }
        const pat = patId ? PAT_BY[patId] : pickPat(), cd = distM(v.lat, v.lng, city.lat, city.lng);
        // the raid is over the part of the city you are looking at (or the city centre when you are on the edge of it or have panned elsewhere)
        let aim = opt ? opt.aim : cd < 3200 ? { lat: v.lat, lng: v.lng } : { lat: city.lat, lng: city.lng };
        if (!opt) aim = denseAim(aim);
        S.city = city; S.ll = aim; S.mlat = 111320; S.mlng = 111320 * Math.cos(aim.lat * D2R); S.patKey = pat.id; S.night = !!pat.night;
        S.B = loadBuildings(aim.lat, aim.lng, 2800); S.bVer = 0; S.bDirty = true; S.dirtyB.length = 0; S.hit = new Set(); S.cT = null; job = null; S.byI = new Map(S.B.map(b => [b.i, b]));
        if (S.B.length < 120) { if (manual) showToast('There are hardly any buildings in your file around here: pick the middle of the city', 'fa-city'); S.B = []; return false; }
        const E = E3(), A = opt ? opt.A : clamp((E ? v.radiusM * 1.1 : v.radiusM * 1.25), 1800, pat.A);
        const sim = createRaidSim({ pat, A, hdg: cityHdg(city), wind: [6, -3], vscale: 3.2 * P.size, buildings: S.B, name: city.name + ': ' + pat.label + ' (what-if)' });
        S.sim = sim; S.running = true; S.over = false; S.paused = false; S.pending = []; S.last = performance.now(); S.hudT = 0;
        if (!E) { if (!mapAreaEl.contains(bcv)) mapAreaEl.appendChild(bcv); if (!mapAreaEl.contains(cv)) mapAreaEl.appendChild(cv); cv.style.display = ''; bcv.style.display = ''; S.bDirty = true; sizeCanvas(); if (!opt && v.zoom < 13.4) map.setView([aim.lat, aim.lng], 13.6, { animate: true }); }
        showBadge(true); updateHud(true); touch(); S.raf = requestAnimationFrame(frame); try { window.dispatchEvent(new Event('ae:raid')); } catch (e) {}
        showToast('💣 What-if raid on ' + city.name + ': ' + pat.label + '. Tasmania was never bombed; this is modelled on ' + pat.ref + '.', 'fa-bomb');
        syncPanel(); return true;
    }
    // damage is told to Earth3D (it re-meshes the 3D buildings) only while the 3D view is up, and once at the end: in 2D it would be wasted work
    S.pend = { 1: [], 2: [] };
    function applyDamage(force) {
        if (!force && !E3()) return; const E = window.Earth3D; try { if (S.pend[1].length) E.buildings.damage(S.pend[1], 1); if (S.pend[2].length) E.buildings.damage(S.pend[2], 2); } catch (e) {} S.pend = { 1: [], 2: [] };
    }
    function flushDamage() {
        const D = S.sim.D, ev = D.events; if (!ev.length) { applyDamage(false); return; } D.events = [];
        for (const [i, l] of ev) { S.pend[l].push(i); const b = S.byI.get(i); if (b) { b.dmg = l; S.dirtyB.push(b); S.hit.add(b); } }
        applyDamage(false);
    }
    function endRaid(msg) {
        if (!S.running) return; S.running = false; cancelAnimationFrame(S.raf); const D = S.sim ? S.sim.D : null; S.lastEnd = performance.now(); applyDamage(true); detach3(); ctx.clearRect(0, 0, cv.width, cv.height); cv.style.display = 'none'; bcv.style.display = 'none';
        showBadge(false);
        if (D && msg !== 'quiet') { const st = D.stats; showToast((msg || 'The raid is over') + ': ' + st.destroyed + ' buildings destroyed, ' + st.damaged + ' damaged. ' + st.bombersLost + ' of ' + st.bombersTotal + ' bombers shot down.' + ' The damage stays until you press Rebuild in the raid settings.', 'fa-bomb', { duration: 9000 }); }
        S.sim = null; syncPanel(); try { window.dispatchEvent(new Event('ae:raid')); } catch (e) {}
    }
    function frame(now) {
        if (!S.running) return; S.raf = requestAnimationFrame(frame);
        const dt = Math.min(.1, (now - S.last) / 1000) * (S.paused ? 0 : P.speed); S.last = now;
        if (dt > 0) { let left = dt; while (left > 1e-6) { const d = Math.min(left, 1 / 30); S.sim.step(d); left -= d; } flushDamage(); }
        const e3 = E3();
        if (e3) { attach3(e3); cv.style.display = 'none'; bcv.style.display = 'none'; e3.overlay.invalidate(); } else { if (G3.attached) detach3(); cv.style.display = ''; bcv.style.display = ''; draw2D(); }
        updateHud(false);
        if (S.sim.D.over && S.sim.D.fires.length === 0) endRaid('The raid is over');
        else if (S.sim.D.over && S.sim.D.t > S.sim.D.pat.maxT + 20) endRaid('The raid is over');
    }
    // no on-map info box: a small icon in the corner says a raid is on (click = the raid panel), and the details live in the panel
    function showBadge() {}                              // the corner icons for every running egg are made by the egg list in index.html (#egg-badges)
    function updateHud(force) {
        const now = performance.now(); if (!force && now - S.hudT < 250) return; S.hudT = now; const el = document.getElementById('raid-live'); if (!el || !S.sim) return; if (!panelOpen()) return; const D = S.sim.D, st = D.stats;
        const b = D.planes.filter(p => p.role === 'bomber' && p.state !== 'gone' && p.state !== 'down').length;
        el.textContent = ''; const t = document.createElement('b'); t.textContent = D.name; const l1 = document.createElement('div'); l1.textContent = Math.floor(D.t) + ' s · Tasmania was never bombed: this is a what-if';
        const l2 = document.createElement('div'); l2.textContent = 'Bombers: ' + b + ' of ' + st.bombersTotal + ' still over the target (' + st.bombersLost + ' shot down) · Buildings destroyed: ' + st.destroyed + ', damaged: ' + st.damaged + ' · Bombs: ' + st.bombsDropped; el.append(t, l1, l2);
        if (D.log.length) { const ul = document.createElement('ul'); D.log.slice(-4).forEach(x => { const li = document.createElement('li'); li.textContent = x; ul.appendChild(li); }); el.appendChild(ul); }
    }
    function tick() {
        try { if (window.SkyDogfight && SkyDogfight.isRunning() && !S.running && claims() && performance.now() - lastActivity >= P.idle * 1000) SkyDogfight.stop(); } catch (e) {}   // raids over cities come first: a waiting or running dogfight steps aside
        const why = skyReason(); if (why === null) startRaid(false); syncPanel(); }
    setInterval(tick, 700);
    function rebuild() { try { const n = window.Earth3D.buildings.reset(); S.B.forEach(b => { b.dmg = 0; }); S.bVer = (S.bVer || 0) + 1; S.bDirty = true; S.hit.clear(); showToast('The damaged buildings are rebuilt', 'fa-hammer'); return n; } catch (e) { return 0; } }

    /* ============================ 5. PANEL, HOTKEY, API ============================ */
    const tpl = document.createElement('template');
    tpl.innerHTML = `<div class="editor-panel raid-panel" id="raid-panel" role="dialog" aria-label="Raids">
        <div class="editor-panel-header"><div class="editor-panel-title">Raids<small>Easter egg · Alt+Shift+T to close</small></div><button class="editor-panel-close" id="raid-close" title="Close (Alt+Shift+T)" aria-label="Close"><i class="fas fa-times"></i></button></div>
        <div class="editor-panel-body">
            <div class="editor-hint rp-status" id="raid-status"><span id="raid-status-txt"></span><div class="rp-bar"><i id="raid-status-fill"></i></div></div>
            <div class="rp-live" id="raid-live"></div>
            <div class="rp-note">Tasmania was never bombed in WWII. Load a .osm.pbf of buildings, pick Hobart, Launceston, Devonport or Burnie below and press Launch: the map goes to that city and a what-if raid is flown over it. The raids reuse the aircraft of real Japanese raids on Australia.</div>
            <div class="editor-section-label">Raid</div>
            <div class="editor-field"><label for="raid-pat">Which raid</label><select id="raid-pat" class="editor-input"></select></div>
            <div class="rp-info" id="raid-info"></div>
            <div class="toggle-row" id="raid-tgt" role="switch" tabindex="0"><div class="tr-grow">Show the target<small>A red ring on the ground at the raid's aim point (2D and 3D)</small></div><div class="toggle-switch"></div></div>
            <div class="editor-section-label" style="margin-top:14px">City for the raid</div>
            <div class="rp-cities" id="raid-cities"></div>
            <div hidden><div class="editor-section-label" style="margin-top:14px">Trigger</div>
            <div class="toggle-row" id="raid-auto" role="switch" tabindex="0"><div class="tr-grow">Start raids automatically<small>When you zoom in on a city and leave the map alone</small></div><div class="toggle-switch"></div></div>
            <div class="editor-field"><label for="raid-zoom">Zoomed in at least</label><div class="editor-value-row"><input type="range" id="raid-zoom" min="11" max="18" step="0.5"><span class="val" id="raid-zoom-val"></span></div></div>
            <div class="editor-field"><label for="raid-idle">Idle time before the raid</label><div class="editor-value-row"><input type="range" id="raid-idle" min="5" max="180" step="5"><span class="val" id="raid-idle-val"></span></div></div></div>
            <div class="editor-section-label" style="margin-top:14px">Look &amp; speed</div>
            <div class="editor-field"><label for="raid-size">Aircraft size</label><div class="editor-value-row"><input type="range" id="raid-size" min="0.6" max="3" step="0.1"><span class="val" id="raid-size-val"></span></div></div>
            <div class="editor-field"><label for="raid-speed">Time scale</label><div class="editor-value-row"><input type="range" id="raid-speed" min="0.25" max="3" step="0.05"><span class="val" id="raid-speed-val"></span></div></div>
        </div>
        <div class="editor-panel-footer"><button class="btn btn-primary" id="raid-start"><i class="fas fa-bomb"></i> Start raid here</button><button class="btn btn-secondary" id="raid-rebuild"><i class="fas fa-hammer"></i> Rebuild buildings</button></div></div>`;
    mapAreaEl.appendChild(tpl.content);
    const panel = document.getElementById('raid-panel'), $ = id => document.getElementById(id);
    new MutationObserver(() => AEH.syncDock()).observe(panel, { attributes: true, attributeFilter: ['class'] });
    const panelOpen = () => panel.classList.contains('open');
    function openPanel() { if (editorPanel.classList.contains('open')) closeEditorPanel(); try { if (window.DinoTracker && window.DinoTracker.isOpen()) window.DinoTracker.close(); } catch (e) {} panel.classList.add('open'); syncPanel(); }
    function closePanel() { panel.classList.remove('open'); }
    const selPat = $('raid-pat'); { const o = document.createElement('option'); o.value = 'random'; o.textContent = 'Random raid'; selPat.appendChild(o); PATS.forEach(p => { const q = document.createElement('option'); q.value = p.id; q.textContent = p.label; selPat.appendChild(q); }); if (!PAT_BY[P.pat] && P.pat !== 'random') P.pat = 'random'; selPat.value = P.pat; }
    function fillInfo() {
        const b = $('raid-info'); b.textContent = ''; const p = PAT_BY[P.pat]; if (!p) { b.textContent = 'A different raid each time. Aircraft: D3A Val, B5N Kate, G4M Betty, A6M Zero, Kittyhawk, Spitfire V.'; return; }
        const c = S.city || CITIES[0]; const d = document.createElement('p'); d.textContent = p.desc(c); b.appendChild(d); const ul = document.createElement('ul');
        const nm = l => l.map(s => s.n + ' × ' + AC[s.type].name).join(', ');
        [['Bombers', nm(p.bombers)], ['Escort', p.escorts.length ? nm(p.escorts) : 'none'], ['Defenders', nm(p.def)], ['Modelled on', p.ref]].forEach(([h, t]) => { const li = document.createElement('li'), s = document.createElement('strong'); s.textContent = h + ': '; li.append(s, t); ul.appendChild(li); }); b.appendChild(ul);
    }
    selPat.addEventListener('change', () => { P.pat = selPat.value; store.set('pat', P.pat); fillInfo(); });
    const zEl = $('raid-zoom'), iEl = $('raid-idle'), szEl = $('raid-size'), spEl = $('raid-speed'); zEl.value = P.zoom; iEl.value = P.idle; szEl.value = P.size; spEl.value = P.speed;
    function sliders() { $('raid-zoom-val').textContent = P.zoom.toFixed(1); $('raid-idle-val').textContent = P.idle + ' s'; $('raid-size-val').textContent = P.size.toFixed(1) + '×'; $('raid-speed-val').textContent = P.speed + '×'; }
    zEl.addEventListener('input', () => { P.zoom = +zEl.value; store.set('zoom', P.zoom); sliders(); }); iEl.addEventListener('input', () => { P.idle = +iEl.value; store.set('idle', P.idle); sliders(); });
    szEl.addEventListener('input', () => { P.size = +szEl.value; store.set('size', P.size); sliders(); }); spEl.addEventListener('input', () => { P.speed = +spEl.value; store.set('speed2', P.speed); sliders(); });
    const autoRow = $('raid-auto'); const setAuto = v => { P.auto = !!v; store.set('auto', v ? '1' : '0'); syncPanel(); }; autoRow.addEventListener('click', () => setAuto(!P.auto)); autoRow.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setAuto(!P.auto); } });
    $('raid-close').addEventListener('click', closePanel); $('raid-rebuild').addEventListener('click', rebuild);
    $('raid-start').addEventListener('click', () => { if (S.running) endRaid('Raid stopped'); else startRaid(true, PAT_BY[P.pat] ? P.pat : null); });
    function syncPanel() {
        tgtRow.classList.toggle('active', P.target); tgtRow.setAttribute('aria-checked', P.target ? 'true' : 'false'); autoRow.classList.toggle('active', P.auto); autoRow.setAttribute('aria-checked', P.auto ? 'true' : 'false'); sliders();
        $('raid-start').innerHTML = S.running ? '<i class="fas fa-stop"></i> Stop raid' : '<i class="fas fa-bomb"></i> Start raid here';
        const st = status(), el = $('raid-status'), tx = $('raid-status-txt'); if (tx.textContent !== st.txt) tx.textContent = st.txt; $('raid-status-fill').style.width = (st.bar * 100).toFixed(1) + '%'; el.classList.toggle('fire', S.running);
        $('raid-live').style.display = S.running ? '' : 'none'; if (S.running) updateHud(true);
    }
    const tgtRow = $('raid-tgt'); const setTgt = v => { P.target = !!v; store.set('target', v ? '1' : '0'); syncPanel(); }; tgtRow.addEventListener('click', () => setTgt(!P.target)); tgtRow.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setTgt(!P.target); } });
    // 1.27.0: the city buttons SELECT the city the raid is flown over (and pan there); Launch pans to the selected city first, then starts the raid
    function goCity(c) {
        return new Promise(res => {
            try {
                if (E3() && Earth3D.cam && Earth3D.cam.goto({ lat: c.lat, lng: c.lng, range: 6000, pitch: 55 })) { setTimeout(res, 2200); return; }          // flown there in 3D
                const v = viewCentre(), z = Math.max(map.getZoom(), 14);
                if (distM(v.lat, v.lng, c.lat, c.lng) < 150 && map.getZoom() >= 14) return res();
                let done = false; const fin = () => { if (done) return; done = true; map.off('moveend', fin); setTimeout(res, 150); };
                map.on('moveend', fin); map.flyTo([c.lat, c.lng], z, { duration: 1.6 }); setTimeout(fin, 4500);
            } catch (e) { res(); }
        });
    }
    const cityByKey = k => CITIES.find(c => c.key === k) || null;
    function chosenCity() {                                                          // the selected city, else the nearest one that has buildings in the loaded file, else the nearest
        const sel = cityByKey(P.city); if (sel) return sel;
        const v = viewCentre(), byD = (a, b) => distM(v.lat, v.lng, a.lat, a.lng) - distM(v.lat, v.lng, b.lat, b.lng);
        try { if (bld()) { const ok = CITIES.filter(c => (bld().near(c.lat, c.lng, 2800) || []).length >= 120).sort(byD)[0]; if (ok) return ok; } } catch (e) {}
        return CITIES.slice().sort(byD)[0];
    }
    function syncCities() { const sel = chosenCity(), pick = !!cityByKey(P.city); $('raid-cities').querySelectorAll('.rp-city').forEach(b => { const on = pick && b.dataset.key === sel.key; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
    { const box = $('raid-cities'); for (const c of CITIES) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-secondary rp-city'; b.dataset.key = c.key; b.innerHTML = '<i class="fas fa-location-crosshairs"></i> '; b.append(c.name); b.title = 'Select ' + c.name + ' for the raid and go there';
        b.addEventListener('click', () => { P.city = c.key; store.set('city', c.key); syncCities(); goCity(c); }); box.appendChild(b); } syncCities(); }
    setInterval(() => { if (panelOpen()) syncPanel(); }, 400); fillInfo(); sliders();
    document.addEventListener('keydown', e => {
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyT') { e.preventDefault(); panelOpen() ? closePanel() : openPanel(); return; }
        if (e.key === 'Escape' && panelOpen() && !(e.target && e.target.closest && e.target.closest('input, textarea, select'))) closePanel();
    });
    window.TasRaidEgg = {
        version: 1, toggle: () => (panelOpen() ? closePanel() : openPanel()), open: openPanel,
        launch: async () => {
            openPanel(); if (S.running) return true;
            if (!bld()) return startRaid(true, null);                                // says why (needs the .osm.pbf)
            const city = chosenCity(); if (!city) return startRaid(true, null);
            // 1.28.0: go to the city and frame it so the aircraft's approach AND the target are both on screen, then start
            const pat = pickPat(), aim = denseAim({ lat: city.lat, lng: city.lng }), A = clamp(3000, 1800, pat.A), R = A * 1.15, dLa = R / 111320, dLo = R / (111320 * Math.cos(aim.lat * D2R));
            syncCities();
            if (AEH && AEH.frame) await AEH.frame([[aim.lat - dLa, aim.lng - dLo], [aim.lat + dLa, aim.lng + dLo]], { pitch: 55, margin: 1.0, maxZoom: 15.5 });
            else await goCity(city);
            return startRaid(true, pat.id, { city, aim, A });
        },      // 1.26.0: the Easter eggs list: open the panel and start the raid straight away
 close: closePanel, isOpen: panelOpen,
        start: (patId) => startRaid(true, patId), stop: () => endRaid('Raid stopped'), die: () => endRaid('quiet'), isDying: () => false, isRunning: () => S.running, claims, rebuild,
        // objects the egg camera (egg-focus/egg-focus.js) can select and track
        focusObjects: () => !S.running || !S.sim ? [] : S.sim.D.planes.filter(p => p.state !== 'gone' && p.sx != null).map(p => ({ ref: p, label: p.name, sub: (p.role === 'bomber' ? 'bomber' : p.role === 'escort' ? 'escort' : 'defender') + ' · ' + Math.round(p.z) + ' m', sx: p.sx, sy: p.sy, r: p.sR || 14, vis: !!p.vis, alt: SM.altV(p.z) + 3, len3: 14 * (p.sz || 1) * 3.2 * P.size, hdg: 90 - p.h * 180 / Math.PI, lat: p.ll3 ? p.ll3[0] : toLL(p.x, p.y)[0], lng: p.ll3 ? p.ll3[1] : toLL(p.x, p.y)[1], zlim: [0, 99] })),
        debug: { S, P, state: () => S.sim && S.sim.D, startRaid, skyReason, CITIES, PATS }
    };
})();
