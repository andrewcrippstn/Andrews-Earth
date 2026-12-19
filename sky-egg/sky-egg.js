/* =====================================================================================================
   sky-egg/sky-egg.js   —   Andrew's Earth "Dogfight" easter egg  (OPTIONAL plug-in, one file)
   Loaded by the second EGG-HOOK loader in index.html. If this file is missing the app runs normally.

   WHAT IT DOES
     When the map is zoomed OUT below the dinosaurs' trigger zoom (and above a floor) and the app has been idle for 30 s, two flights of fighters
     (RAF Spitfires and Luftwaffe Bf 109s) fly in from the EDGES of the visible map and fight an "advanced dogfight":
     every pilot runs a 3D flight model (altitude, pitch, roll, energy) and picks its own tactic (boom & zoom, yo-yos,
     Immelmann, Split-S, break turns). Survivors fly off an edge and the scene ends. Planes are drawn on a canvas that
     sits over the map and stays anchored to the ground when you pan or zoom.
     Ported from the standalone "Channel Skies" dogfight demo (advanced mode only).
   QUIET BY DEFAULT
     - No altitude numbers, callsigns, scoreboard or other overlays are shown. Alt+Shift+P opens the Dogfight panel AND
       switches the overlays on; pressing it again closes the panel and switches them off.
     - No sound at all until the pointer HOVERS over a plane (like the dinosaurs). Then that plane's engine, guns, hits
       and crash can be heard. Browsers also need one click or key press before any sound is allowed.
   WHAT IT NEEDS FROM index.html (window.AE_EGG_HOST, apiVersion 1; same object the Dino Tracker uses)
     map (Leaflet), mapAreaEl, editorPanel, closeEditorPanel(), showToast(msg, icon), syncDock(), overlayPanelIds[]
     plus Andrew's Earth CSS classes/variables (.editor-panel, .editor-tabs, .editor-tab, .toggle-row, .toggle-switch,
     .editor-field, .editor-value-row, .btn*, --accent ...). The element #map must be the Leaflet container.
   OPTIONAL COUPLING WITH THE DINO TRACKER (nothing breaks if it is absent)
     - reads its trigger zoom from localStorage "ae.dino.zoom" (default 17): planes need a LOWER zoom than that
     - does not start while a dinosaur scene is running, and switches the dinosaurs' auto trigger off while planes fly
   SECTIONS:  1 pure simulation (SKY-SIM)  2 pure helpers (SKY-PURE)  3 audio  4 renderer  5 panel + hotkey  6 trigger
   Settings are saved in localStorage under "ae.sky.*".   ?egg=0 in the URL disables this egg and the dinosaurs.
   ===================================================================================================== */
(function () {
    'use strict';
    const SM = window.SkyModels;                                       // sky-egg/sky-models.js: roster, polygon models, historical engagements (must load first)
    if (!SM) { try { console.warn('Dogfight: sky-egg/sky-models.js is missing, so the Dogfight egg is off'); } catch (e) {} return; }

    /* ============================ 1. PURE SIMULATION (no DOM, no Leaflet; tested in Node) ============================
       Units: metres, seconds, radians around an origin. x = east, y = north, z = altitude. The scene is sized so that the
       arena (half extents ax, ay in sim metres) is exactly the visible part of the map, see skyScale(). */
    /* SKY-SIM:START */
    const SK_G = 9.81, SK_SPRITE_M = 160, SK_MUZZLE = 650, SK_BULLET_LIFE = 2.2, SK_FIRE_RANGE = 1400;
    const skClamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const skTol = d => skClamp(55 / d, .03, .1);                     // aim cone tightens with range
    function skAng(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
    const SK_TAC_LABEL = { ss1: 'Split-S', ss2: 'Split-S', ss3: 'Split-S', break: 'Break turn', imm1: 'Immelmann', imm2: 'Immelmann', boomA: 'Boom & zoom', boomZ: 'Zoom climb', hiyoyo: 'High yo-yo', loyoyo: 'Low yo-yo' };
    // ---- 3D attitude and gun geometry (shared by the flight model, the guns and the drawing) now come from sky-models.js. Body axes: x forward, y left, z up; aircraft length = 1.
    const { V, basisOf, squareUp } = SM;
    const SK_MUZZLES = [[.5, .022, .028], [.5, -.022, .028]];          // two nose guns in body axes
    const skPlaneScale = p => 1 + Math.max(0, p.z || 0) / 3000 * .7;  // higher aircraft are drawn bigger (closer to the camera), so their guns sit further out too
    const skLeadTime = (p, d) => skClamp((d - (SK_MUZZLES[0][0] * SK_SPRITE_M * skPlaneScale(p) - 6)) / SK_MUZZLE, 0, 2.2);   // seconds of target lead
    // the nose points exactly where the flight model says; the roll matches what is on screen (p.att is the drawing's eased attitude)
    function skGunAxes(p) { const t = basisOf(p.h, p.gam, p.roll); return p.att ? squareUp(t.f, p.att.u) : t; }
    const URG_AFTER = 8, URG_RAMP = 12;                               // seconds without a hit before pilots press harder, and how long the ramp takes
    const SK_COMMIT = ['ss1', 'ss2', 'ss3', 'imm1', 'imm2'];
    /* cfg: { ax, ay (arena half extents, sim m), sides:[sideRaf, sideLw] (0 north, 1 east, 2 south, 3 west), rng, maxT, hooks:{log,gun,hit,whine,boom} }
       The two flights START OUTSIDE the arena on their edges and fly inward. */
    function createSkySim(cfg) {
        const rng = cfg.rng || Math.random, hooks = cfg.hooks || {}, ax = cfg.ax, ay = cfg.ay, maxT = cfg.maxT || 1800;
        const rnd = (a, b) => a + rng() * (b - a);
        let uid = 0;
        const D = { t: 0, lastHitT: 0, urg: 0, over: false, overT: 0, finished: false, endMsg: '', planes: [], bullets: [], parts: [], score: { raf: 0, lw: 0 }, log: [], shots: 0, hits: 0, ax, ay, sides: cfg.sides.slice() };
        const addLog = (s) => { D.log.unshift(s); if (D.log.length > 5) D.log.pop(); if (hooks.log) hooks.log(s); };

        function basePlane(team, name, x, y, z, h, speed) {
            return { id: ++uid, team, name, x, y, z, h, gam: 0, roll: 0, rollCmd: 0, rollV: 0, speed, cruise: speed, vx: 0, vy: 0, vz: 0, n: 1, hp: 100, state: 'alive',
                burst: 0, cd: rnd(0, 1), shotT: 0, flash: 0, trail: [], trT: 0, dyT: 0, spin: 0, kills: 0, thrust: team === 'raf' ? 3.6 : 3.3,
                tac: null, tacT: 0, tacCool: 0, cool: rnd(0, 2), tgt: null, tgtT: 0, breakDir: 1, noticed: false };
        }
        // spawn point just OUTSIDE the arena on one edge, spread along that edge
        function spawnPoint(side, i, n) {
            const f = (i - (n - 1) / 2) / (((n - 1) / 2) || 1), spread = Math.min(ax, ay) * .45 * f, m = 260 + (i % 2) * 130;
            const j = rnd(-40, 40);
            switch (side) {
                case 0: return { x: spread + j, y: ay + m };
                case 1: return { x: ax + m, y: spread + j };
                case 2: return { x: spread + j, y: -ay - m };
                default: return { x: -ax - m, y: spread + j };
            }
        }
        // per-type figures from the roster (sky-models.js): G limit, roll rate, never-exceed speed, toughness, gun punch, gun positions, size
        function applySpec(p, id) {
            const a = SM.AC[id] || SM.AC[p.team === 'raf' ? 'spit' : 'bf109'];
            p.type = a.id; p.spec = a; p.mk = a.mk; p.sz = a.sz || 1; if (a.thrust !== undefined) p.thrust = a.thrust;
            p.nLim = a.nLim || 6; p.rollMax = a.rollMax || 2.6; p.rollAcc = a.rollAcc || 12; p.vne = a.vne || 260; p.tough = a.tough || 1; p.dmgMul = a.dmg || 1; p.muz = a.muz || null;
            return p;
        }
        // the two flights: from a roster { raf: [[type, n], ...], lw: [...], alt: { raf: [lo, hi], lw: [lo, hi] } } (an engagement from history), or the original 5 Spitfires against 5 Bf 109s
        const roster = cfg.roster || { raf: [['spit', 5]], lw: [['bf109', 5]] };
        D.scn = cfg.scn || null; D.fleet = cfg.fleet || { raf: { name: 'RAF', plural: 'Spitfires' }, lw: { name: 'Luftwaffe', plural: 'Bf 109s' } };
        const rz = [2600, 2000, 1700, 2300, 1450], lz = [1500, 2400, 1800, 2800, 2000];     // default mixed altitudes so both sides have energy to trade
        for (const team of ['raf', 'lw']) {
            const types = []; roster[team].forEach(([t, k]) => { for (let q = 0; q < k; q++) types.push(t); });
            const n = types.length, side = team === 'raf' ? D.sides[0] : D.sides[1], alt = roster.alt && roster.alt[team];
            types.forEach((t, i) => {
                const a = spawnPoint(side, i, n), z = alt ? alt[0] + (alt[1] - alt[0]) * (((i * 5) % n) / Math.max(1, n - 1)) + rnd(-90, 90) : (team === 'raf' ? rz : lz)[i % 5] + rnd(-100, 100);
                const ac = SM.AC[t] || SM.AC[team === 'raf' ? 'spit' : 'bf109'];
                const p = basePlane(team, ac.short + ' ' + (team === 'raf' ? 'R' : 'L') + (i + 1), a.x, a.y, z, Math.atan2(-a.y, -a.x) + rnd(-.05, .05), ac.advSpd || (team === 'raf' ? 150 : 148));
                applySpec(p, t); D.planes.push(p);
            });
        }
        addLog(D.scn ? D.scn.date + ': ' + D.scn.place : 'Fighters inbound from the edges of the map');

        function integrate(p, dt) {
            const vh = p.speed * Math.cos(p.gam);
            p.vx = Math.cos(p.h) * vh; p.vy = Math.sin(p.h) * vh; p.vz = p.speed * Math.sin(p.gam);
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            p.trT -= dt; if (p.trT <= 0) { p.trT = 0.05; p.trail.push({ x: p.x, y: p.y, z: p.z }); if (p.trail.length > 70) p.trail.shift(); }
        }
        /* 3D flight model. State: heading h, climb angle gam, roll angle roll, speed v. Controls: roll command and load factor n (G).
             d(gam)/dt = g/v . (n cos(roll) - cos(gam))   d(h)/dt = g/v . n sin(roll) / cos(gam)
             dv/dt = thrust - drag v^2 - g sin(gam) - induced drag in hard turns.  Past the vertical the nose flips over (loops work). */
        function flight(p, dt, cmd) {
            if (cmd.roll !== undefined) p.rollCmd = cmd.roll;
            const rm = p.rollMax || 2.6, ra = p.rollAcc || 12, wantR = skClamp(skAng(p.rollCmd - p.roll) * 4.5, -rm, rm);          // roll rate eases in and out (limits per aircraft type)
            p.rollV += skClamp(wantR - p.rollV, -ra * dt, ra * dt); p.roll = skAng(p.roll + p.rollV * dt);
            const n = skClamp(cmd.n, -1.5, p.nLim || 6), v = Math.max(p.speed, 40);
            p.n = n;
            p.gam += (SK_G / v) * (n * Math.cos(p.roll) - Math.cos(p.gam)) * dt;
            p.h += (SK_G / v) * n * Math.sin(p.roll) / Math.max(.15, Math.cos(p.gam)) * dt;
            if (p.gam > Math.PI / 2 || p.gam < -Math.PI / 2) {
                p.gam = (p.gam > 0 ? Math.PI : -Math.PI) - p.gam; p.h += Math.PI; p.roll = skAng(p.roll + Math.PI); p.rollCmd = skAng(p.rollCmd + Math.PI);
            }
            const k = 1.5e-4, ind = Math.abs(n) > 1 ? 0.15 * (Math.abs(n) - 1) ** 2 : 0;
            p.speed = skClamp(p.speed + (p.thrust - k * v * v - SK_G * Math.sin(p.gam) - ind) * dt, 52, p.vne || 260);
            integrate(p, dt);
        }
        function holdGam(p, gt, roll, nmax) {
            const v = Math.max(p.speed, 40);
            let cr = Math.cos(p.roll); if (Math.abs(cr) < .3) cr = cr < 0 ? -.3 : .3;
            if (p.z < 450 && gt < .1 && Math.cos(p.roll) > 0) gt = .1;                       // ground avoidance
            const n = (Math.cos(p.gam) + (v / SK_G) * 1.8 * (gt - p.gam)) / cr;
            const nmin = Math.abs(Math.sin(p.roll)) > .4 ? .5 : -1.5;                         // never unload negative while banked
            return { roll, n: skClamp(n, nmin, nmax || 5) };
        }
        function pursue(p, tg, o) {
            const dx = tg.x - p.x, dy = tg.y - p.y, dz = tg.z - p.z, dh = Math.hypot(dx, dy), d3 = Math.hypot(dh, dz);
            const lead = skLeadTime(p, d3);
            const psi = Math.atan2(tg.y + tg.vy * lead - p.y, tg.x + tg.vx * lead - p.x), err = skAng(psi - p.h);
            const mr = o.maxRoll * (1 + .5 * D.urg), roll = skClamp(err * 2.6, -mr, mr);      // in a lull pursuers turn harder: a tail chase at the same turn limit never closes
            const gt = skClamp(Math.atan2(tg.z + tg.vz * lead - p.z, Math.max(dh, 1)), o.gMin, o.gMax);
            const c = holdGam(p, gt, roll, (o.nMax || 5) * (1 + .6 * D.urg));
            c.err = err; c.vErr = gt - p.gam; c.d3 = d3; c.dh = dh; c.rel = dx * Math.cos(p.h) + dy * Math.sin(p.h);
            return c;
        }
        function emit(type, x, y, vx, vy, max, r0, r1, extra) {
            if (D.parts.length > 1600) return;
            D.parts.push(Object.assign({ type, x, y, z: 0, vx, vy, t: 0, max, r0, r1, a: 1 }, extra || {}));
        }
        function smokeAt(p, rate, dt, dark) {
            let n = rate * dt;
            while (n > 0) { if (rng() < Math.min(1, n)) emit('smoke', p.x + rnd(-3, 3), p.y + rnd(-3, 3), rnd(-4, 4), rnd(-4, 4), rnd(1.5, 3.5), 3, rnd(12, 22), { a: dark ? .55 : .35, dark, z: p.z }); n--; }
        }
        function shoot(p) {
            const B = skGunAxes(p), size = SK_SPRITE_M * skPlaneScale(p) * (p.sz || 1);
            for (const m of (p.muz || SK_MUZZLES)) {
                let a = p.h + (rng() - .5) * 0.03, g = p.gam + (rng() - .5) * 0.03;
                if (m.length > 3 && !(m[3] === 1 && !m[4] && !m[5])) {                           // angled guns (the night fighter's upward cannon) aim along their own axis
                    const d = [0, 1, 2].map(i => B.f[i] * m[3] + B.l[i] * m[4] + B.u[i] * m[5]), dl = Math.hypot(d[0], d[1], d[2]) || 1;
                    a = Math.atan2(d[1], d[0]) + (rng() - .5) * .03; g = Math.asin(skClamp(d[2] / dl, -1, 1)) + (rng() - .5) * .03;
                }
                const cg = Math.cos(g);
                const o = [0, 1, 2].map(i => (B.f[i] * m[0] + B.l[i] * m[1] + B.u[i] * m[2]) * size);
                const x = p.x + o[0], y = p.y + o[1], z = p.z + o[2];
                D.bullets.push({ x, y, z, sx: x, sy: y, from: [p.x, p.y, p.z], vx: Math.cos(a) * cg * SK_MUZZLE + p.vx, vy: Math.sin(a) * cg * SK_MUZZLE + p.vy, vz: Math.sin(g) * SK_MUZZLE + p.vz, life: SK_BULLET_LIFE, team: p.team, owner: p, dm: p.dmgMul || 1 });
            }
            p.flash = 0.06; D.shots++; if (hooks.gun) hooks.gun(p);
        }
        function segDist3(px, py, pz, ax_, ay_, az, bx, by, bz) {
            const dx = bx - ax_, dy = by - ay_, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz;
            let t = l2 ? ((px - ax_) * dx + (py - ay_) * dy + (pz - az) * dz) / l2 : 0; t = skClamp(t, 0, 1);
            return Math.hypot(px - (ax_ + t * dx), py - (ay_ + t * dy), pz - (az + t * dz));
        }
        function kill(e, killer) {
            e.state = 'dying'; e.dyT = 0; e.spin = (rng() < .5 ? -1 : 1) * rnd(.8, 1.6);
            killer.kills++; D.score[killer.team]++; if (hooks.whine) hooks.whine(e);
            addLog(killer.name + ' downed ' + e.name);
        }
        function crash(p) {
            p.state = 'dead'; const z = p.z || 0; if (hooks.boom) hooks.boom(p);
            for (let i = 0; i < 34; i++) { const a = rnd(0, 6.283), v = rnd(5, 45); emit('fire', p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, rnd(.5, 1.3), rnd(5, 10), 1, { z }); }
            for (let i = 0; i < 26; i++) { const a = rnd(0, 6.283), v = rnd(2, 20); emit('smoke', p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, rnd(4, 9), 8, rnd(25, 45), { a: .6, dark: true, z }); }
            for (let i = 0; i < 14; i++) { const a = rnd(0, 6.283), v = rnd(30, 90); emit('spark', p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, rnd(.3, .8), 1.5, .5, { z }); }
            emit('flash', p.x, p.y, 0, 0, .25, 10, 60, { z });
        }
        function fwd3(e) { const cg = Math.cos(e.gam); return [Math.cos(e.h) * cg, Math.sin(e.h) * cg, Math.sin(e.gam)]; }
        function tacStart(p, t, dur) { p.tac = t; p.tacT = dur; addLog(p.name + ': ' + SK_TAC_LABEL[t]); }
        function goTo(p, psi, gt, o) { return holdGam(p, gt, skClamp(skAng(psi - p.h) * 2.6, -o.maxRoll, o.maxRoll), o.nMax || 4); }
        function drift(p) { return holdGam(p, 0, 0.3 * Math.sin(D.t * .35 + p.id), 3); }
        function fireBurst(p) { if (p.burst <= 0 && p.cd <= 0) { p.burst = rnd(.5, .9); p.cd = 1.3; } }
        function gunnery(p, dt) {
            if (p.cd > 0) p.cd -= dt;
            if (p.burst > 0) { p.burst -= dt; p.shotT -= dt; while (p.shotT <= 0) { p.shotT += 0.055; shoot(p); } }
        }
        // D.urg (0 to 1) rises when nobody has been hit for a while: pilots open fire from farther and with a wider cone, so a fight never stalls
        function aimedFire(p, c, loose) { const tol = skTol(c.d3) * (loose ? 2.6 : 1.8) * (1 + 1.5 * D.urg); if (c.d3 < SK_FIRE_RANGE * (1 + .35 * D.urg) && Math.abs(c.err) < tol && Math.abs(c.vErr) < tol) fireBurst(p); }
        function threatOf(p, foes) {
            const f = fwd3(p);
            for (const e of foes) {
                const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z, d = Math.hypot(dx, dy, dz);
                if (d > 1000 || d < 1) continue;
                const fe = fwd3(e);
                if ((fe[0] * dx + fe[1] * dy + fe[2] * dz) / d > .96 && (f[0] * dx + f[1] * dy + f[2] * dz) / d > .2) return e;   // enemy nose on me and it is behind me
            }
            return null;
        }
        const arenaNorm = (p) => Math.hypot(p.x / ax, p.y / ay);                           // 1 = on the edge of the visible map
        function leaveCmd(p) {                                                              // after the fight: head for the nearest edge and fly off
            const psi = Math.abs(p.x) / ax > Math.abs(p.y) / ay ? (p.x > 0 ? 0 : Math.PI) : (p.y > 0 ? Math.PI / 2 : -Math.PI / 2);
            return goTo(p, psi, p.z > 3000 ? -.12 : p.z < 900 ? .15 : 0, { maxRoll: 1.1, nMax: 3.5 });
        }
        /* every pilot picks its own tactic. Offence: boom & zoom, high yo-yo, low yo-yo, Immelmann. Defence: Split-S or a hard break turn. */
        function advAI(p, dt) {
            const foes = D.planes.filter(e => e.team !== p.team && e.state === 'alive');
            p.tacT -= dt; p.tacCool -= dt; p.cool -= dt;
            if (!foes.length) return drift(p);
            const committed = SK_COMMIT.includes(p.tac);
            if (committed && p.tacT <= 0) { p.tac = null; p.cool = 2; p.tacCool = 2; }
            if (!committed) {
                if (p.z < 350 && p.gam < -.03 && Math.abs(p.roll) < 1.6) return holdGam(p, .3, 0, 5.5);       // pull out of a low dive
                if (p.speed < 92) return holdGam(p, -.12, 0, 2.2);                                              // trade height for speed
            }
            if (!p.tgt || p.tgt.state !== 'alive' || (p.tgtT -= dt) <= 0) {
                const f = fwd3(p); let best = null, bs = 1e12;
                for (const e of foes) {
                    const dx = e.x - p.x, dy = e.y - p.y, dz = e.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
                    const sc = d * (1.6 - .6 * (f[0] * dx + f[1] * dy + f[2] * dz) / d) + (e.z > p.z + 300 ? 250 : 0) - (100 - e.hp) * 3;
                    if (sc < bs) { bs = sc; best = e; }
                }
                p.tgt = best; p.tgtT = rnd(4, 8);
            }
            const tg = p.tgt;
            if (!committed && p.tac !== 'break' && p.cool <= 0 && threatOf(p, foes)) {
                if (p.z > 1900 && p.speed > 105) tacStart(p, 'ss1', 7);
                else { p.breakDir = rng() < .5 ? -1 : 1; tacStart(p, 'break', rnd(1.8, 2.8)); }
                p.cool = 6;
            }
            switch (p.tac) {
                case 'ss1': if (Math.abs(skAng(p.roll - Math.PI)) < .25) p.tac = 'ss2'; return { roll: Math.PI, n: .2 };
                case 'ss2': if (Math.abs(p.roll) < .7 && p.gam > -.5) p.tac = 'ss3'; return { n: p.z < 500 ? 6 : 5.2 };
                case 'ss3': if (Math.abs(p.gam) < .06) { p.tac = null; p.cool = 5; } return holdGam(p, -.02, 0, 4);
                case 'imm1': if (Math.abs(p.roll) > 2 && p.gam < .6) p.tac = 'imm2'; return { roll: 0, n: 5 };
                case 'imm2': if (Math.abs(p.roll) < .3 || Math.abs(p.roll) > 6) { p.tac = null; p.tacCool = 3; } return { roll: 0, n: .2 };
                case 'break': if (p.tacT <= 0) p.tac = null; else return holdGam(p, p.z > 700 ? -.25 : .05, p.breakDir * 1.25, 5); break;
            }
            for (const o of D.planes) {                                                     // keep clear of other aircraft, the arena edge and the ceiling
                if (o === p || o.state === 'dead') continue;
                const dx = o.x - p.x, dy = o.y - p.y, dz = o.z - p.z;
                if (dx * dx + dy * dy + dz * dz < 170 * 170) return holdGam(p, dz >= 0 ? -.3 : .3, skClamp(skAng(Math.atan2(-dy, -dx) - p.h) * 1.5, -1.1, 1.1), 4);
            }
            if (arenaNorm(p) > .85 && (p.x * p.vx / (ax * ax) + p.y * p.vy / (ay * ay)) > 0) return goTo(p, Math.atan2(-p.y, -p.x), p.z > 3200 ? -.15 : p.z < 900 ? .15 : 0, { maxRoll: 1.2, nMax: 4 });
            if (p.z > 3800) return holdGam(p, -.25, 0, 3);
            const c0 = pursue(p, tg, { maxRoll: 1.15, gMin: -.5, gMax: .5, nMax: 4.8 });
            switch (p.tac) {
                case 'boomA': { const c = pursue(p, tg, { maxRoll: 1.0, gMin: -.7, gMax: .1, nMax: 4.5 }); aimedFire(p, c);
                    if (c.rel < 0 || c.d3 < 90 || p.tacT <= 0) { p.tac = 'boomZ'; p.tacT = 6; } return c; }
                case 'boomZ': if (p.tacT <= 0 || p.z > 3000 || p.speed < 110) { p.tac = null; p.tacCool = 2; } return holdGam(p, .7, 0, 5.5);
                case 'hiyoyo': if (p.tacT > 2) return holdGam(p, .5, skClamp(c0.err * 2, -.5, .5), 4);
                    { const c = pursue(p, tg, { maxRoll: 1.2, gMin: -.6, gMax: .2, nMax: 4.5 }); aimedFire(p, c, true); if (p.tacT <= 0) { p.tac = null; p.tacCool = 2; } return c; }
                case 'loyoyo': if (p.tacT > 2) return holdGam(p, -.5, skClamp(c0.err * 2.5, -1, 1), 4.5);
                    { const c = pursue(p, tg, { maxRoll: 1.2, gMin: -.1, gMax: .5, nMax: 5 }); aimedFire(p, c, true); if (p.tacT <= 0) { p.tac = null; p.tacCool = 2; } return c; }
            }
            if (p.tacCool <= 0) {
                const a = fwd3(tg), b = fwd3(p), opp = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
                if (c0.rel < 0 && c0.d3 < 800 && opp < -.3 && p.speed > 135 && p.z < 3000 && rng() < dt * 2) tacStart(p, 'imm1', 7);
                else if (p.z - tg.z > 250 && c0.d3 > 450 && c0.d3 < 2200 && p.speed > 110 && c0.rel > 0) tacStart(p, 'boomA', 6);
                else if (Math.abs(tg.roll) > .3 && c0.rel > 0 && c0.d3 < 650 && p.speed > tg.speed + 25) tacStart(p, 'hiyoyo', 3.5);
                else if (Math.abs(tg.roll) > .3 && c0.rel > 0 && c0.d3 > 450 && c0.d3 < 1500 && p.speed < tg.speed + 8 && p.z > tg.z - 150) tacStart(p, 'loyoyo', 3.5);
            }
            aimedFire(p, c0);
            return c0;
        }
        function stepPlanes(dt) {
            for (const p of D.planes) {
                if (p.state === 'dead') continue;
                if (p.flash > 0) p.flash -= dt;
                if (p.state === 'dying') {
                    p.dyT += dt; p.roll = skAng(p.roll + p.spin * 2 * dt); p.gam = Math.max(-1.1, p.gam - 0.9 * dt); p.h += 0.4 * p.spin * dt; p.speed = Math.min(200, p.speed + 8 * dt);
                    integrate(p, dt); smokeAt(p, 45, dt, true);
                    if (rng() < dt * 22) emit('fire', p.x, p.y, rnd(-6, 6), rnd(-6, 6), .5, 5, 1, { z: p.z });
                    if (p.z <= 0 || p.dyT > (p.abort ? 6 : 25)) { p.z = Math.max(0, p.z); crash(p); }
                    continue;
                }
                if (p.hp < 35) smokeAt(p, p.hp < 15 ? 26 : 12, dt, p.hp < 15);
                if (p.hp < 15 && rng() < dt * 10) emit('fire', p.x, p.y, rnd(-4, 4), rnd(-4, 4), .4, 4, 1, { z: p.z });
                flight(p, dt, D.over ? leaveCmd(p) : advAI(p, dt));
                gunnery(p, dt);
                if (D.over && p.z < 30) { p.z = 30; p.gam = Math.max(0, p.gam); }          // survivors cannot crash after the result is announced
                if (p.z <= 0) { p.z = 0; crash(p); addLog(p.name + ' hit the ground'); }
                else if (D.over && arenaNorm(p) > 1.9) p.state = 'dead';                    // flew off the edge: gone, no crash
            }
        }
        function step(dt) {
            D.t += dt; D.urg = D.over ? 0 : skClamp((D.t - D.lastHitT - URG_AFTER) / URG_RAMP, 0, 1);
            stepPlanes(dt);
            for (const b of D.bullets) {
                const [px, py, pz] = b.from || [b.x, b.y, b.z]; b.from = null; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt;
                for (const e of D.planes) {
                    if (D.over || e.team === b.team || e.state !== 'alive') continue;          // after the result, shots in the air cannot change the count
                    if (segDist3(e.x, e.y, e.z, px, py, pz, b.x, b.y, b.z) < 45 * (1 + D.urg)) {                    // a lull also widens the hit zone a little
                        b.life = 0;
                        for (let i = 0; i < 4; i++) emit('spark', e.x, e.y, rnd(-40, 40) + e.vx, rnd(-40, 40) + e.vy, rnd(.15, .4), 1.2, .4, { z: e.z });
                        if (hooks.hit) hooks.hit(e, b.owner); D.hits++; D.lastHitT = D.t;
                        e.hp -= rnd(5, 10) * 2.6 * (b.dm || 1) / (e.tough || 1);
                        if (e.hp <= 0 && e.state === 'alive') kill(e, b.owner);
                        break;
                    }
                }
            }
            D.bullets = D.bullets.filter(b => b.life > 0 && b.z >= 0);
            for (const q of D.parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.type === 'smoke') { q.vx *= 1 - 0.4 * dt; q.vy *= 1 - 0.4 * dt; } }
            D.parts = D.parts.filter(q => q.t < q.max);
            D.planes = D.planes.filter(p => p.state !== 'dead');
            if (!D.over) {
                const a = D.planes.filter(p => p.team === 'raf' && p.state === 'alive').length, b = D.planes.filter(p => p.team === 'lw' && p.state === 'alive').length;
                let msg = null;
                if (a === 0 && b === 0) msg = 'Mutual destruction';
                else if (a === 0) msg = 'Luftwaffe victory';
                else if (b === 0) msg = 'RAF victory';
                else if (D.t > maxT) msg = 'Both sides disengage';       // failsafe only (maxT is 30 min unless a test sets it); a fight otherwise runs until one side has no planes left
                if (msg) { D.over = true; D.overT = 0; D.endMsg = msg; addLog(msg); }
            } else {
                D.overT += dt;
                if (D.overT > 120) { for (const p of D.planes) if (p.state === 'alive') p.state = 'dead'; D.planes = D.planes.filter(p => p.state !== 'dead'); }   // failsafe: survivors normally fly off the edge long before this
                if (!D.planes.length) D.finished = true;
            }
        }
        // Stop-all WITH the death animation: every plane still flying goes down (smoke, spin, crash) with no score change and no winner. Returns how many were put down.
        function killAll() {
            let n = 0;
            for (const p of D.planes) {
                if (p.state !== 'alive') continue;
                p.state = 'dying'; p.dyT = 0; p.abort = true; p.spin = (rng() < .5 ? -1 : 1) * rnd(.8, 1.6); n++;
                if (n <= 4 && hooks.whine) hooks.whine(p);
            }
            D.aborted = true; if (!D.over) { D.over = true; D.overT = 0; D.endMsg = 'Dogfight stopped'; }
            return n;
        }
        return { D, step, addLog, killAll };
    }
    /* SKY-SIM:END */

    /* ============================ 2. PURE HELPERS (tested in Node) ============================ */
    /* SKY-PURE:START */
    // The scene is laid out in the VISIBLE part of the map (W x H px). kpx = screen px per sim metre (a 160 m plane is ~kpx*160 px long);
    // the arena half extents in sim metres are exactly the visible rectangle, so planes enter from its edges.
    function skyScale(W, H) {
        const kpx = Math.max(.07, Math.min(.4, Math.min(H / 3000, W / 5200)));
        return { kpx, ax: W / (2 * kpx), ay: H / (2 * kpx) };
    }
    const SKY_SIDE_NAMES = ['north', 'east', 'south', 'west'];
    // which edge each flight comes in from: usually opposite edges, sometimes adjacent ones
    function skyPickSides(rng) {
        const a = Math.floor(rng() * 4), r = rng();
        const b = r < .55 ? (a + 2) % 4 : (a + (rng() < .5 ? 1 : 3)) % 4;
        return [a, b];
    }
    // planes fly when the map is ZOOMED OUT (1.8.0): between a floor and a ceiling. The ceiling is the owner's setting but always
    // BELOW the dinosaurs' trigger zoom (at least 0.5 lower), so the two scenes can never share a zoom level.
    function skyEffectiveZoom(setting, dinoZoom) { const s = +setting, d = +dinoZoom; return Math.min(isFinite(s) && s > 0 ? s : 16, (isFinite(d) && d > 0 ? d : 17) - .5); }
    // the lowest zoom a scene may start at (no ground scale below about 4); never above the ceiling
    function skyZoomFloor(floor, ceiling) { const f = +floor; return Math.min(Math.max(isFinite(f) && f > 0 ? f : 5, 3), ceiling); }
    // why a scene can not start right now (null = it can). c: { auto, running, hidden, anim, dinoRunning, zoom, trigZoom (ceiling), floorZoom, w, h, idleMs, idleNeedMs, sinceEndMs }
    function skyBlockReason(c) {
        if (!c.auto) return 'off';
        if (c.running) return 'running';
        if (c.hidden) return 'hidden';
        if (c.dinoRunning) return 'dinos';
        if (c.anim) return 'anim';
        if (c.zoom > c.trigZoom) return 'zoom';          // too close: that is dinosaur territory
        if (c.zoom < c.floorZoom) return 'far';          // too far out for a ground scale
        if (c.w < 260 || c.h < 200) return 'small';
        if (c.idleMs < c.idleNeedMs) return 'idle';
        if (c.sinceEndMs < c.idleNeedMs) return 'cooldown';
        return null;
    }
    // the line shown at the bottom of the page when one side has no planes left. rafAlive / lwAlive = survivors, score = kills per side
    function skyResultText(msg, rafAlive, lwAlive, score, fleet) {
        const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
        score = score || { raf: 0, lw: 0 };
        if (fleet && msg === 'RAF victory') return fleet.raf.name + ' victory \u2014 ' + pl(rafAlive, 'aircraft survives', 'aircraft survive') + ', ' + score.raf + ' enemy down';       // a historical engagement: its own side names
        if (fleet && msg === 'Luftwaffe victory') return fleet.lw.name + ' victory \u2014 ' + pl(lwAlive, 'aircraft survives', 'aircraft survive') + ', ' + score.lw + ' enemy down';
        if (msg === 'RAF victory') return 'RAF victory \u2014 ' + pl(rafAlive, 'Spitfire survives', 'Spitfires survive') + ', ' + pl(score.raf, 'Bf 109 shot down', 'Bf 109s shot down');
        if (msg === 'Luftwaffe victory') return 'Luftwaffe victory \u2014 ' + pl(lwAlive, 'Bf 109 survives', 'Bf 109s survive') + ', ' + pl(score.lw, 'Spitfire shot down', 'Spitfires shot down');
        if (msg === 'Mutual destruction') return 'Mutual destruction \u2014 no one survived';
        return msg || 'The fight is over';
    }
    /* SKY-PURE:END */
    window.SkyEggPure = { createSkySim, skyScale, skyPickSides, skyEffectiveZoom, skyZoomFloor, skyBlockReason, skyResultText, basisOf, squareUp, SKY_SIDE_NAMES, SK_SPRITE_M };   // tests

    /* ===== everything below needs the app (map, DOM). If the host is missing, stay silent. ===== */
    const AEH = window.AE_EGG_HOST;
    if (!AEH || AEH.apiVersion !== 1) return;
    if (/[?&]egg=0\b/.test(location.search)) return;
    const { map, mapAreaEl, editorPanel, closeEditorPanel, showToast } = AEH;
    const mapEl = document.getElementById('map');
    if (!mapEl) return;

    const clamp = skClamp, rnd = (a, b) => a + Math.random() * (b - a);
    const $ = (id) => document.getElementById(id);
    const store = {
        get(k, d) { try { const v = localStorage.getItem('ae.sky.' + k); return v === null ? d : v; } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem('ae.sky.' + k, v); } catch (e) {} }
    };
    // saved preferences. NOTE: the overlays switch is deliberately NOT saved: overlays are off every time the app loads.
    const P = {
        auto: store.get('auto', '1') === '1', sound: store.get('sound', '1') === '1',
        altitude: store.get('altitude', '1') === '1', names: store.get('names', '1') === '1', hud: store.get('hud', '1') === '1',
        zoom: clamp(+store.get('zoomHi', 16) || 16, 4, 20), zoomLo: clamp(+store.get('zoomLo', 5) || 5, 3, 19), idle: clamp(+store.get('idle', 30) || 30, 5, 120),
        speed: clamp(+store.get('speed', 1) || 1, .5, 3), size: clamp(+store.get('size', 1) || 1, .5, 2.5),
        engage: store.get('engage', 'random')                          // 'random' (a historical engagement each time), a HIST key, or 'classic' (5 Spitfires v 5 Bf 109s)
    };
    let overlaysOn = false;
    const dinoZoom = () => { try { const v = parseFloat(localStorage.getItem('ae.dino.zoom')); return isFinite(v) ? v : 17; } catch (e) { return 17; } };
    const trigZoom = () => skyEffectiveZoom(P.zoom, dinoZoom());          // ceiling: planes only at or below this zoom
    const floorZoom = () => skyZoomFloor(P.zoomLo, trigZoom());           // floor: nothing below this zoom
    const dinoRunning = () => { try { return !!((window.DinoEgg && window.DinoEgg.state && window.DinoEgg.state().sceneRunning) || (window.TasRaidEgg && window.TasRaidEgg.isRunning())); } catch (e) { return false; } };   // (a Tasmania raid also keeps the dogfight away)
    let dinoHeld = false;                                           // true while this egg has switched the dinosaurs' auto trigger off
    function dinoPause() { try { if (window.DinoEgg && window.DinoEgg.set) { window.DinoEgg.set({ autoTrigger: false }); dinoHeld = true; } } catch (e) {} }
    function dinoRestore() {
        if (!dinoHeld) return; dinoHeld = false;
        let on = true; try { on = localStorage.getItem('ae.dino.auto') !== '0'; } catch (e) {}
        try { window.DinoEgg.set({ autoTrigger: on }); } catch (e) {}
    }

    /* ============================ visible region + view (zoom animation aware) ============================ */
    let rectAt = 0, rectVal = null;
    function visibleRect() {                                         // the part of the map (px) not covered by panels
        const now = performance.now();
        if (rectVal && now - rectAt < 40) return rectVal;
        const mr = mapEl.getBoundingClientRect(), W = mr.width, H = mr.height;
        let x0 = 0, y0 = 0, x1 = W, y1 = H;
        for (const id of (AEH.overlayPanelIds || []).concat(['egg-panel', 'sky-panel'])) {
            const el = document.getElementById(id);
            if (!el || !(el.classList.contains('open') || el.classList.contains('expanded'))) continue;
            const r = el.getBoundingClientRect();
            const a = Math.max(0, r.left - mr.left), b = Math.min(W, r.right - mr.left), c = Math.max(0, r.top - mr.top), d = Math.min(H, r.bottom - mr.top);
            if (b - a < 4 || d - c < 4) continue;
            if (b - a >= 0.8 * W) { if (c <= 2) y0 = Math.max(y0, d); else if (d >= H - 2) y1 = Math.min(y1, c); }
            else { if (b >= W - 2) x1 = Math.min(x1, a); else if (a <= 2) x0 = Math.max(x0, b); }
        }
        rectAt = now; rectVal = { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
        return rectVal;
    }
    let zAnim = null;
    const bez = p => { let lo = 0, hi = 1, t = p; for (let i = 0; i < 20; i++) { t = (lo + hi) / 2; const x = 3 * (1 - t) * t * t * .25 + t * t * t; if (x < p) lo = t; else hi = t; } return 3 * (1 - t) * t * t + t * t * t; };
    map.on('zoomanim', e => { if (e.zoom === map.getZoom()) return; zAnim = { t0: performance.now(), z1: e.zoom, c1: e.center, s1: Math.pow(2, e.zoom - map.getZoom()) }; });
    map.on('zoomend', () => { zAnim = null; });
    const mppAt = (lat, z) => 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, z);
    function makeView(now) {
        const size = map.getSize(), z = map.getZoom(); let e = 0, s = 1;
        if (zAnim) { e = bez(clamp((now - zAnim.t0) / 250, 0, 1)); s = 1 + (zAnim.s1 - 1) * e; }
        const half = size.divideBy ? size.divideBy(2) : { x: size.x / 2, y: size.y / 2 };
        return {
            size: { x: size.x, y: size.y }, z, anim: !!zAnim, rect: visibleRect(),
            mppOf: lat => mppAt(lat, z) / s,
            proj: ll => {
                const p0 = map.latLngToContainerPoint(ll);
                if (!zAnim) return { x: p0.x, y: p0.y };
                const p1 = map.project(ll, zAnim.z1).subtract(map.project(zAnim.c1, zAnim.z1)).add(half);
                return { x: p0.x + (p1.x - p0.x) * e, y: p0.y + (p1.y - p0.y) * e };
            }
        };
    }

    /* ============================ 3. AUDIO (Web Audio, synthesised, no files) ============================
       SILENT UNTIL THE POINTER HOVERS OVER A PLANE. Every sound belongs to a plane and plays only if that plane has been
       "noticed" (hovered, or clicked in the panel list): its engine, its guns, hits on it, its fall and crash. */
    const Snd = { ctx: null, master: null, noise: null, eng: new Set(), voices: 0, lastHit: 0, t: 0 };
    function sndUnlock() {                                           // a browser allows audio only after a click or key press
        if (Snd.ctx) { if (Snd.ctx.state === 'suspended' && !(S.running && S.paused)) Snd.ctx.resume().catch(() => {}); return; }
        try {
            const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
            const c = Snd.ctx = new AC();
            Snd.master = c.createGain(); Snd.master.gain.value = P.sound ? .7 : 0;
            const comp = c.createDynamicsCompressor(); Snd.master.connect(comp); comp.connect(c.destination);
            const n = c.sampleRate * 2, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
            for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
            Snd.noise = buf;
        } catch (e) { Snd.ctx = null; }
    }
    ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'].forEach(ev => window.addEventListener(ev, sndUnlock, { passive: true }));
    const sndReady = () => !!Snd.ctx && Snd.ctx.state === 'running' && P.sound;
    function sndSetOn(on) { P.sound = !!on; store.set('sound', on ? '1' : '0'); if (Snd.ctx) Snd.master.gain.setTargetAtTime(on ? .7 : 0, Snd.ctx.currentTime, .03); }
    function spatial(p) {                                            // stereo position from where the plane is on screen; off-screen planes fade
        const sz = map.getSize(), dx = ((p.sx || sz.x / 2) - sz.x / 2) / (sz.x / 2), dy = ((p.sy || sz.y / 2) - sz.y / 2) / (sz.y / 2);
        const off = Math.hypot(Math.max(0, Math.abs(dx) - 1), Math.max(0, Math.abs(dy) - 1));
        return { pan: clamp(dx, -1, 1) * .85, gain: 1 / (1 + off * 1.6) };
    }
    function sndOut(sp, vol) {
        const c = Snd.ctx, g = c.createGain(); g.gain.value = vol * sp.gain;
        if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = sp.pan; g.connect(p); p.connect(Snd.master); } else g.connect(Snd.master);
        return g;
    }
    function sndNoise(out, t, dur, type, f0, f1, q, gain) {
        const c = Snd.ctx, s = c.createBufferSource(); s.buffer = Snd.noise;
        const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
        f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
        const e = c.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(gain, t + .004); e.gain.exponentialRampToValueAtTime(.0001, t + dur);
        s.connect(f); f.connect(e); e.connect(out);
        Snd.voices++; s.onended = () => { Snd.voices--; };
        s.start(t, Math.random() * 1.5, dur + .05); s.stop(t + dur + .05);
    }
    function sndTone(out, t, type, f0, f1, dur, gain, attack) {
        const c = Snd.ctx, o = c.createOscillator(); o.type = type;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
        const e = c.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(gain, t + (attack || .004)); e.gain.exponentialRampToValueAtTime(.0001, t + dur);
        o.connect(e); e.connect(out);
        Snd.voices++; o.onended = () => { Snd.voices--; };
        o.start(t); o.stop(t + dur + .05);
    }
    const heard = (p) => !!(p && p.noticed);
    function sndGun(p) {
        if (!sndReady() || Snd.voices > 30 || !(heard(p) || heard(p.tgt))) return;
        const c = Snd.ctx, t = c.currentTime, r = rnd(.9, 1.1), o = sndOut(spatial(p), .55);
        if (p.team === 'lw') { sndNoise(o, t, .1, 'bandpass', 1200 * r, 380, .8, .9); sndTone(o, t, 'sine', 160 * r, 52, .1, .9); }                   // 20 mm cannon: heavy thump
        else { sndNoise(o, t, .055, 'bandpass', 2800 * r, 1300, 1, .8); sndTone(o, t, 'sine', 230 * r, 110, .045, .45); }                              // .303 Brownings: sharp rattle
    }
    function sndHit(e, owner) {
        if (!sndReady() || Snd.voices > 34 || !(heard(e) || heard(owner))) return;
        const c = Snd.ctx, t = c.currentTime; if (t - Snd.lastHit < .035) return; Snd.lastHit = t;
        const o = sndOut(spatial(e), .35), r = rnd(.8, 1.3);
        sndTone(o, t, 'triangle', 2600 * r, 1100 * r, .07, .5, .002); sndNoise(o, t, .04, 'bandpass', 3800, 2200, 1.2, .45);
    }
    function sndWhine(e) {
        if (!sndReady() || !heard(e)) return;
        const c = Snd.ctx, t = c.currentTime, o = sndOut(spatial(e), .28);
        const os = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
        os.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 1600;
        os.frequency.setValueAtTime(1000, t); os.frequency.exponentialRampToValueAtTime(190, t + 2.6);
        g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.7, t + .25); g.gain.exponentialRampToValueAtTime(.0001, t + 2.6);
        os.connect(lp); lp.connect(g); g.connect(o);
        Snd.voices++; os.onended = () => { Snd.voices--; }; os.start(t); os.stop(t + 2.7);
    }
    function sndBoom(p) {
        if (!sndReady() || !heard(p)) return;
        const c = Snd.ctx, t = c.currentTime, o = sndOut(spatial(p), 1);
        sndNoise(o, t, 1.7, 'lowpass', 2400, 90, .7, 1.3); sndNoise(o, t + .05, .6, 'bandpass', 1600, 500, .9, .5); sndTone(o, t, 'sine', 120, 26, 1.3, 1.1, .01);
    }
    function sndHover(p) {                                           // the first thing you hear: a short engine rev from the plane you pointed at
        if (!sndReady() || !p) return;
        const now = performance.now(); if (now - (p.hoverSndT || -1e9) < 4000) return; p.hoverSndT = now;
        const c = Snd.ctx, t = c.currentTime, o = sndOut(spatial(p), .5), f = (p.team === 'lw' ? 64 : 54) + p.speed * .38;
        sndTone(o, t, 'sawtooth', f * 1.6, f * 3.2, .55, .35, .05); sndNoise(o, t, .5, 'bandpass', 500, 1600, .8, .18);
    }
    function sndEngineUpdate() {                                     // a live engine for every NOTICED plane; pitch follows speed and G
        const c = Snd.ctx; if (!c || c.state !== 'running' || !P.sound || !sim) return;
        const t = c.currentTime;
        for (const p of sim.D.planes) {
            if (p.state === 'dead' || p.snd || !p.noticed) continue;
            const g = c.createGain(); g.gain.value = 0;
            const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.value = 700;
            const o1 = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain();
            o1.type = 'sawtooth'; o2.type = 'square'; g2.gain.value = .5;
            o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
            let pan = null; if (c.createStereoPanner) { pan = c.createStereoPanner(); g.connect(pan); pan.connect(Snd.master); } else g.connect(Snd.master);
            o1.start(); o2.start();
            const e = { o1, o2, g, pan, lp, plane: p }; p.snd = e; Snd.eng.add(e);
        }
        for (const e of Snd.eng) {
            const p = e.plane;
            if (p.state === 'dead' || !sim.D.planes.includes(p)) { e.g.gain.setTargetAtTime(0, t, .08); try { e.o1.stop(t + .5); e.o2.stop(t + .5); } catch (_) {} Snd.eng.delete(e); continue; }
            const sp = spatial(p), dying = p.state === 'dying';
            const f = ((p.team === 'lw' ? 64 : 54) + p.speed * .38 + Math.max(0, (p.n || 1) - 1) * 3) * (dying ? 1 + Math.min(.8, p.dyT * .3) : 1);
            e.o1.frequency.setTargetAtTime(f, t, .1); e.o2.frequency.setTargetAtTime(f * 1.008, t, .1);
            e.lp.frequency.setTargetAtTime(520 + p.speed * 3.2 + (dying ? 500 : 0), t, .1);
            e.g.gain.setTargetAtTime(.05 * sp.gain, t, .08);
            if (e.pan) e.pan.pan.setTargetAtTime(sp.pan, t, .08);
        }
    }
    function sndStopAll() {
        if (!Snd.ctx) return;
        const t = Snd.ctx.currentTime;
        for (const e of Snd.eng) { e.g.gain.setTargetAtTime(0, t, .05); try { e.o1.stop(t + .4); e.o2.stop(t + .4); } catch (_) {} }
        Snd.eng.clear();
    }

    /* ============================ 4. RENDERER: one canvas over the map, anchored to the ground ============================ */
    const cv = document.createElement('canvas'); cv.id = 'skyegg-canvas';
    const ctx = cv.getContext('2d');
    const css = document.createElement('style'); css.id = 'sky-egg-css';
    css.textContent = `
    #skyegg-canvas { position: absolute; left: 0; top: 0; z-index: 452; pointer-events: none; }
    .skyegg-glow { position: absolute; z-index: 453; pointer-events: none; opacity: 0; box-shadow: inset 0 0 70px 14px rgba(90, 170, 255, 0.6); border-radius: 4px; }
    .skyegg-glow.on { animation: skyeggGlow 3.2s ease-out; }
    @keyframes skyeggGlow { 0% { opacity: 0; } 18% { opacity: 1; } 100% { opacity: 0; } }
    .skyegg-hud { position: absolute; z-index: 454; pointer-events: none; min-width: 190px; padding: 8px 10px; border-radius: 10px; background: rgba(16, 21, 28, 0.82); color: #e6edf3; border: 1px solid rgba(255,255,255,0.14); font: 12px/1.35 system-ui, sans-serif; display: none; }
    .skyegg-hud b { font-size: 13px; }
    .skyegg-hud .row { display: flex; justify-content: space-between; gap: 12px; }
    .skyegg-hud .raf { color: #9fd0ff; } .skyegg-hud .lw { color: #ffb0a8; }
    .skyegg-hud ul { list-style: none; margin: 6px 0 0; padding: 0; color: #8fa1b3; font-size: 11px; }
    .skyegg-result { position: fixed; left: 50%; bottom: 84px; z-index: 6500; transform: translateX(-50%) translateY(12px); max-width: 92vw; padding: 12px 14px 12px 24px; display: flex; align-items: center; gap: 12px; border-radius: 14px; background: rgba(16, 21, 28, 0.94); color: #e6edf3; font: 600 0.95rem system-ui, sans-serif; text-align: center; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35); border: 2px solid #8fa1b3; opacity: 0; pointer-events: none; transition: opacity .35s ease, transform .35s ease; }
    .skyegg-result.on { opacity: 1; transform: translateX(-50%) translateY(0); pointer-events: auto; }
    .skyegg-result .sr-x { flex: none; width: 26px; height: 26px; border: 0; border-radius: 50%; background: rgba(255, 255, 255, 0.12); color: inherit; font-size: 18px; line-height: 24px; cursor: pointer; }
    .skyegg-result .sr-x:hover { background: rgba(255, 255, 255, 0.25); }
    .skyegg-result.raf { border-color: #3b82c4; } .skyegg-result.lw { border-color: #e0584a; }
    @media (prefers-reduced-motion: reduce) { .skyegg-result { transition: none; } }
    .skyegg-belly { position: fixed; right: 16px; bottom: 56px; z-index: 5002; width: 360px; max-width: calc(100vw - 32px); padding: 8px; border-radius: 12px; background: var(--surface); color: var(--text); border: 1px solid var(--border-hi); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3); font: 0.8rem system-ui, sans-serif; }
    .skyegg-belly[hidden] { display: none; }
    .skyegg-belly .sb-head { display: flex; align-items: center; justify-content: space-between; padding: 0 2px 6px 4px; }
    .skyegg-belly .sb-close { padding: 0 8px; border: 0; background: transparent; font-size: 18px; line-height: 22px; color: var(--text-3); cursor: pointer; border-radius: 6px; }
    .skyegg-belly .sb-close:hover { background: var(--surface-2); color: var(--text); }
    .skyegg-belly canvas { display: block; width: 100%; height: auto; border-radius: 8px; }
    .skyegg-belly .sb-btns { display: flex; gap: 6px; margin-top: 6px; }
    .skyegg-belly .sb-btns button { flex: 1; padding: 5px 6px; font: inherit; font-size: 0.75rem; color: var(--text-2); background: var(--surface); border: 1px solid var(--border-hi); border-radius: 8px; cursor: pointer; }
    .skyegg-belly .sb-btns button:hover { background: var(--surface-soft); }
    .skyegg-belly .sb-btns button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
    .skyegg-belly button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    @media (max-width: 700px) { .skyegg-belly { right: 8px; bottom: 90px; } }
    .skyegg-tip { position: fixed; z-index: 3000; pointer-events: none; display: none; padding: 3px 8px; border-radius: 6px; background: rgba(16, 21, 28, 0.9); color: #e6edf3; font: 11px system-ui, sans-serif; }
    .editor-panel.sky-panel { z-index: 1601; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s linear 0.3s; visibility: hidden; }
    .editor-panel.sky-panel.open { visibility: visible; transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s; }
    .sky-panel .sky-pane { display: none; } .sky-panel .sky-pane.active { display: block; }
    .sky-status { margin-bottom: 12px; display: flex; flex-direction: column; gap: 6px; }
    .sky-status-bar { height: 4px; border-radius: 2px; background: var(--surface-3); overflow: hidden; }
    .sky-status-bar i { display: block; height: 100%; width: 0; background: var(--accent-fill); transition: width .2s linear; }
    .sky-status.fire { border-color: var(--accent-border); background: var(--accent-soft); color: var(--accent); }
    .sky-list { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; }
    .sky-empty { font-size: 0.72rem; color: var(--text-3); padding: 14px 12px; text-align: center; border: 1px dashed var(--border-hi); border-radius: 9px; }
    .sky-row { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 6px 10px; border-radius: 9px; background: var(--surface); border: 1px solid var(--border); cursor: pointer; font-family: inherit; color: var(--text); }
    .sky-row:hover { border-color: var(--border-hi); background: var(--surface-soft); }
    .sky-row.active { background: var(--accent-soft); border-color: var(--accent-border); }
    .sky-row .mini { width: 30px; height: 30px; flex: 0 0 30px; display: flex; align-items: center; justify-content: center; background: var(--surface-2); border-radius: 7px; font-size: 14px; }
    .sky-row .meta { flex: 1; min-width: 0; }
    .sky-row .meta b { display: block; font-size: 0.8rem; font-weight: 600; }
    .sky-row .meta small { display: block; font-size: 0.64rem; color: var(--text-3); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sky-row .role { font-size: 0.56rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 2px 6px; border-radius: 100px; border: 1px solid var(--border-hi); color: var(--text-2); background: var(--surface-2); }
    .sky-row .role.raf { color: #3b82c4; } .sky-row .role.lw { color: var(--danger); background: var(--danger-soft); border-color: var(--danger-border); }
    .sky-row .where { font-family: 'IBM Plex Mono', monospace; font-size: 0.56rem; color: var(--accent); white-space: nowrap; }
    .sky-row .where.off { color: var(--text-3); }
    .sky-panel .toggle-row { padding: 10px 12px; margin-bottom: 6px; font-size: 0.8rem; }
    .sky-panel .toggle-row .tr-grow { flex: 1; min-width: 0; }
    .sky-panel .toggle-row small { display: block; color: var(--text-3); font-size: 0.64rem; margin-top: 1px; }
    .sky-panel .editor-panel-footer .btn { padding: 8px 10px; font-size: 0.78rem; }
    `;
    css.textContent += '\n.sky-panel .toggle-row[data-pref="auto"] { display: none; }';     /* 1.26.0: no auto trigger */
    document.head.appendChild(css);
    mapEl.appendChild(cv);
    const glowEl = document.createElement('div'); glowEl.className = 'skyegg-glow'; mapEl.appendChild(glowEl);
    const hudEl = document.createElement('div'); hudEl.className = 'skyegg-hud'; hudEl.id = 'skyegg-hud'; mapEl.appendChild(hudEl);
    const tipEl = document.createElement('div'); tipEl.className = 'skyegg-tip'; document.body.appendChild(tipEl);
    // who won: a line at the bottom of the page, shown 1.6 s after one side has no planes left (so the last hit can be seen). It stays while the survivors fly off
    // and for 10 s after the scene ends, or until it is dismissed with the x.
    const resultEl = document.createElement('div'); resultEl.className = 'skyegg-result'; resultEl.id = 'skyegg-result'; resultEl.setAttribute('role', 'status'); document.body.appendChild(resultEl);
    resultEl.innerHTML = '<span class="sr-t"></span><button type="button" class="sr-x" aria-label="Dismiss" title="Dismiss">\u00d7</button>';
    let resultTimer = 0;
    function showResult(D) {
        const a = D.planes.filter(p => p.team === 'raf' && p.state === 'alive').length, b = D.planes.filter(p => p.team === 'lw' && p.state === 'alive').length;
        resultEl.querySelector('.sr-t').textContent = skyResultText(D.endMsg, a, b, D.score, D.scn ? D.fleet : null);
        resultEl.classList.toggle('raf', D.endMsg === 'RAF victory'); resultEl.classList.toggle('lw', D.endMsg === 'Luftwaffe victory');
        resultEl.classList.add('on'); clearTimeout(resultTimer);
    }
    function hideResult() { clearTimeout(resultTimer); resultEl.classList.remove('on'); }
    resultEl.querySelector('.sr-x').addEventListener('click', hideResult);
    const RESULT_DELAY = 1.6;
    function sizeCanvas() {
        const s = map.getSize(), dpr = window.devicePixelRatio || 1;
        cv.style.width = s.x + 'px'; cv.style.height = s.y + 'px';
        cv.width = Math.round(s.x * dpr); cv.height = Math.round(s.y * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    sizeCanvas();
    map.on('resize', sizeCanvas); window.addEventListener('resize', sizeCanvas);

    // the polygon models (parametric, one per aircraft type) and their drawing come from sky-models.js
    const { hex, shade, light, MODELS, renderPlane, shadowPlane } = SM;

    // The picture follows the flight model with a touch of easing so snap inputs look like a real aircraft moving. Only the roll is eased:
    // the nose always points exactly along the flight path (and the guns). The eased attitude is kept in p.att (p.vis already means "on screen").
    function attitudeOf(p, vis) {                      // vis: the 3D view, where heights are squeezed, so the nose pitch follows the squeezed path
        const D = sim.D, ka = vis ? 'att3' : 'att', kt = vis ? 'avt3' : 'avt', dt = p[kt] === undefined ? -1 : D.t - p[kt]; p[kt] = D.t;
        const tgt = basisOf(p.h, vis ? SM.visGam(p.gam, p.z * S.gs) : p.gam, p.roll);
        if (!p[ka] || dt < 0 || dt > .5) p[ka] = tgt;
        else if (dt > 0) { const k = 1 - Math.exp(-dt / .13); p[ka] = squareUp(tgt.f, V.mix(p[ka].u, tgt.u, k)); }
        return p[ka];
    }
    // seen from straight overhead, matching the map: body offset in world axes -> screen
    const overhead = (X, Y) => o => [X + o[0], Y - o[1], o[2]], fromAbove = () => [0, 0, 1];
    function drawPlane(p, X, Y, S, sx, sy, Sg) {
        const B = attitudeOf(p);
        shadowPlane(ctx, p.mk || p.team, B, Sg, o => [X + Sg * .18 + sx + o[0], Y + Sg * .26 + sy - o[1]], .28);
        renderPlane(ctx, p.mk || p.team, B, S, overhead(X, Y), fromAbove, { px: S, dead: p.state === 'dying', flash: p.flash > 0, prop: sim.D.t * 37 + p.id });
    }
    /* ---- Underside close-up (1.8.0): both aircraft, large, rolling over. Works with or without a dogfight running. ---- */
    const bellyEl = document.createElement('div'); bellyEl.className = 'skyegg-belly'; bellyEl.id = 'skyegg-belly'; bellyEl.hidden = true;
    bellyEl.setAttribute('role', 'dialog'); bellyEl.setAttribute('aria-label', 'Aircraft underside');
    bellyEl.innerHTML = '<div class="sb-head"><b id="skyegg-belly-state">Top side</b><button type="button" class="sb-close" aria-label="Close (Esc)" title="Close (Esc)">\u00d7</button></div>'
        + '<canvas id="skyegg-belly-cv" width="340" height="180"></canvas>'
        + '<div class="sb-btns"><button type="button" data-view="roll">Roll</button><button type="button" data-view="top">Top</button><button type="button" data-view="under">Underside</button></div>';
    document.body.appendChild(bellyEl);
    const bellyCv = bellyEl.querySelector('canvas'), bellyState = bellyEl.querySelector('#skyegg-belly-state'), BV = { view: 'roll', roll: 0, hold: 0, last: 0, raf: 0, t: 0, opener: null };
    const bellyOpen = () => !bellyEl.hidden;
    function bellyPaint() {
        const g = bellyCv.getContext('2d'), dpr = window.devicePixelRatio || 1, W = 340, H = 180, w = Math.round(W * dpr), h = Math.round(H * dpr);
        if (bellyCv.width !== w || bellyCv.height !== h) { bellyCv.width = w; bellyCv.height = h; }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#24415c'); sky.addColorStop(1, '#456a86'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
        const B = basisOf(Math.PI / 2, 0, BV.roll);
        [['raf', 'Spitfire', 88], ['lw', 'Bf 109', 252]].forEach(([team, name, x]) => {
            renderPlane(g, team, B, 142, o => [x + o[0], 81 - o[1], o[2]], () => [0, 0, 1], { px: 142, prop: BV.t * 31 });
            g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(name, x, 171);
        });
        const c = Math.cos(BV.roll);
        bellyState.textContent = Math.abs(c) < .4 ? 'Rolling\u2026' : c < 0 ? 'Underside' : 'Top side';
    }
    // Roll: pause on each side, then keep rolling the same way (eased out of one side and into the next). Top / Underside: turn to that side and stay.
    function bellyFrame(ts) {
        if (!bellyOpen()) return;
        const dt = Math.min(.05, (ts - BV.last) / 1000); BV.last = ts; BV.t += dt;
        if (BV.hold > 0) BV.hold -= dt;
        else if (BV.view === 'roll') {
            const k = Math.floor(BV.roll / Math.PI + 1e-6), u = BV.roll / Math.PI - k;
            let next = BV.roll + dt * (.35 + 2.3 * Math.sin(Math.PI * skClamp(u, 0, 1)));
            if (next >= (k + 1) * Math.PI - .01) { next = ((k + 1) % 2) * Math.PI; BV.hold = next ? 3 : 1.5; }
            BV.roll = next;
        } else {
            const d = skAng((BV.view === 'under' ? Math.PI : 0) - BV.roll);
            BV.roll = (BV.roll + skClamp(d * Math.min(1, dt * 4), -2.4 * dt, 2.4 * dt) + 2 * Math.PI) % (2 * Math.PI);
        }
        bellyPaint(); BV.raf = requestAnimationFrame(bellyFrame);
    }
    function bellyView(v) { BV.view = v; BV.hold = 0; bellyEl.querySelectorAll('.sb-btns button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v))); }
    function openBelly() {
        const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;      // reduced motion: start on the underside and stay
        BV.opener = document.activeElement; bellyEl.hidden = false;
        const ob = document.getElementById('sky-belly-btn'); if (ob) ob.setAttribute('aria-expanded', 'true');
        bellyView(still ? 'under' : 'roll'); BV.roll = still ? Math.PI : 0; BV.hold = still ? 0 : .7;
        cancelAnimationFrame(BV.raf); BV.last = performance.now(); bellyPaint(); BV.raf = requestAnimationFrame(bellyFrame);
        bellyEl.querySelector('.sb-close').focus();
    }
    function closeBelly() {
        bellyEl.hidden = true; cancelAnimationFrame(BV.raf);
        const ob = document.getElementById('sky-belly-btn'); if (ob) ob.setAttribute('aria-expanded', 'false');
        if (BV.opener && BV.opener.focus && document.contains(BV.opener)) BV.opener.focus(); BV.opener = null;
    }
    bellyEl.querySelector('.sb-close').addEventListener('click', closeBelly);
    bellyEl.querySelectorAll('.sb-btns button').forEach(b => b.addEventListener('click', () => bellyView(b.dataset.view)));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bellyOpen()) { e.preventDefault(); e.stopPropagation(); closeBelly(); } }, true);   // Esc closes only this, before anything else sees it
    const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
    function draw(view) {
        const W = view.size.x, H = view.size.y, D = sim.D;
        ctx.clearRect(0, 0, W, H);
        const c = view.proj(S.ll), k = S.gs / view.mppOf(S.ll.lat);       // px per sim metre right now (follows pan and zoom)
        const X = x => c.x + x * k, Y = y => c.y - y * k;
        const S0 = Math.max(6, SK_SPRITE_M * k * P.size), f = S0 / 40;
        const R = view.rect;
        ctx.lineCap = 'round';
        for (const p of D.planes) {                                      // contrails: 7 fading steps, one path each (a stroke per segment was ~1,400 strokes a frame in big fights)
            const tr = p.trail, n = tr.length; if (n < 2) continue; const STEPS = 7;
            for (let st = 0; st < STEPS; st++) {
                const i0 = Math.max(1, Math.floor(st * n / STEPS)), i1 = Math.min(n, Math.floor((st + 1) * n / STEPS) + 1); if (i1 <= i0) continue;
                const fr = (st + .5) / STEPS; ctx.strokeStyle = `rgba(255,255,255,${fr * .4})`; ctx.lineWidth = Math.max(1, S0 * .06 * fr);
                ctx.beginPath(); ctx.moveTo(X(tr[i0 - 1].x), Y(tr[i0 - 1].y)); for (let i = i0; i < i1; i++) ctx.lineTo(X(tr[i].x), Y(tr[i].y)); ctx.stroke();
            }
        }
        {                                                                 // smoke: grouped by dark / light and 5 fade levels, one fill per group
            const grp = {};
            for (const q of D.parts) {
                if (q.type !== 'smoke') continue;
                const u = q.t / q.max, lv = Math.min(4, Math.floor(q.a * (1 - u) * 5)), key = (q.dark ? 'd' : 'l') + lv; (grp[key] || (grp[key] = [])).push(q);
            }
            for (const key in grp) {
                const lv = +key[1], al = (lv + .5) / 5; ctx.fillStyle = key[0] === 'd' ? `rgba(25,25,25,${al})` : `rgba(210,210,210,${al})`; ctx.beginPath();
                for (const q of grp[key]) { const u = q.t / q.max, r = Math.max(2.5 * f, (q.r0 + (q.r1 - q.r0) * u) * .2 * f), x = X(q.x), y = Y(q.y); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.283); }
                ctx.fill();
            }
        }
        const order = D.planes.filter(p => p.state !== 'dead').sort((a, b) => (a.z || 0) - (b.z || 0));   // lowest first; the shadow slides away as a plane climbs
        for (const p of order) {
            const z = Math.max(0, p.z || 0), ps = S0 * (1 + z / 3000 * .7) * (p.sz || 1);
            p.sx = X(p.x); p.sy = Y(p.y); p.sR = Math.max(ps * .55, 10); p.vis = p.sx >= R.x0 && p.sx <= R.x1 && p.sy >= R.y0 && p.sy <= R.y1;
            drawPlane(p, p.sx, p.sy, ps, Math.min(z * .04 * k, S0 * .9), Math.min(z * .06 * k, S0 * 1.3), S0);
            if (hl === p) { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.sx, p.sy, p.sR + 4, 0, 6.283); ctx.stroke(); }
        }
        if (overlaysOn && (P.altitude || P.names)) {                     // OVERLAY: altitude numbers / callsigns (off by default)
            ctx.font = '11px system-ui,sans-serif'; ctx.textBaseline = 'middle';
            for (const p of order) {
                const parts = []; if (P.names) parts.push(p.name); if (P.altitude) parts.push(fmtInt(p.z) + ' m'); if (P.names) parts.push(fmtInt(p.speed * 3.6) + ' km/h');
                const t = parts.join(' · '), tx = p.sx + p.sR * 1.05, ty = p.sy - p.sR * .9;
                ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(t, tx, ty);
                ctx.fillStyle = p.team === 'raf' ? '#9fd0ff' : '#ffb0a8'; ctx.fillText(t, tx, ty);
            }
        }
        ctx.lineWidth = Math.max(1.2, S0 * .04);                         // tracers
        for (const b of D.bullets) {
            const sx = X(b.x), sy = Y(b.y), sp = Math.hypot(b.vx, b.vy) || 1, len = Math.min(Math.max(4, .05 * sp * k), Math.hypot(b.x - b.sx, b.y - b.sy) * k),   // grows out of the gun
                 dx = b.vx / sp * len, dy = -b.vy / sp * len;
            ctx.strokeStyle = b.team === 'raf' ? 'rgba(255,214,110,.95)' : 'rgba(255,110,90,.95)';
            ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - dx, sy - dy); ctx.stroke();
        }
        ctx.globalCompositeOperation = 'lighter';                        // fire, sparks, flashes
        for (const q of D.parts) {
            if (q.type === 'smoke') continue;
            const u = q.t / q.max, qx = X(q.x), qy = Y(q.y);
            if (q.type === 'fire') { const r = Math.max(3 * f, q.r0 * (1 - u * .7) * .3 * f) + 1; ctx.fillStyle = `rgba(255,${Math.round(150 - 110 * u)},30,${.85 * (1 - u)})`; ctx.beginPath(); ctx.arc(qx, qy, r, 0, 6.283); ctx.fill(); }
            else if (q.type === 'spark') { ctx.fillStyle = `rgba(255,230,150,${1 - u})`; ctx.beginPath(); ctx.arc(qx, qy, Math.max(1.4, 1.2 * f), 0, 6.283); ctx.fill(); }
            else if (q.type === 'flash') { const r = Math.max(10 * f, (q.r0 + (q.r1 - q.r0) * u) * .25 * f); ctx.fillStyle = `rgba(255,235,180,${.8 * (1 - u)})`; ctx.beginPath(); ctx.arc(qx, qy, r, 0, 6.283); ctx.fill(); }
        }
        ctx.globalCompositeOperation = 'source-over';
    }

    /* ---- hover: names stay hidden (unless the Names overlay is on); hovering wakes that plane's sounds ---- */
    let ptr = null, hoverP = null, hl = null;
    function hitTest(pt) {
        if (!pt || !sim) return null;
        let best = null, bd = 1e9;
        for (const p of sim.D.planes) {
            if (p.state === 'dead' || !p.vis || p.sR == null) continue;
            const d = Math.hypot(pt.x - p.sx, pt.y - p.sy);
            if (d <= p.sR && d < bd) { bd = d; best = p; }
        }
        return best;
    }
    function updateHover() {
        const h = S.running ? hitTest(ptr) : null;
        if (h !== hoverP) {
            hoverP = h; mapEl.style.cursor = h ? 'pointer' : '';
            if (h) { h.noticed = true; sndUnlock(); sndHover(h); }
        }
        if (h && overlaysOn && P.names && ptr) {
            tipEl.textContent = h.name + ' · ' + sideLabel(h) + ' · ' + (h.state === 'dying' ? 'going down' : h.tac ? SK_TAC_LABEL[h.tac] : 'engaging');
            tipEl.style.left = (ptr.cx + 14) + 'px'; tipEl.style.top = (ptr.cy + 14) + 'px'; tipEl.style.display = 'block';
        } else tipEl.style.display = 'none';
    }
    window.addEventListener('mousemove', (e) => {
        const r = mapEl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        const ok = x >= 0 && y >= 0 && x <= r.width && y <= r.height && mapEl.contains(e.target) && !(e.target.closest && e.target.closest('.leaflet-control, .leaflet-popup, button'));
        ptr = ok ? { x, y, cx: e.clientX, cy: e.clientY } : null;
        updateHover();
    }, { capture: true, passive: true });

    /* ============================ scene control ============================ */
    let sim = null; const S = { running: false, paused: false, manual: false, ll: null, gs: 1, last: 0, raf: 0, hudT: 0, listT: 0, engT: 0 };
    let lastEnd = -1e9, glowAt = 0;
    function flashEdges(R) {
        glowEl.style.left = R.x0 + 'px'; glowEl.style.top = R.y0 + 'px'; glowEl.style.width = (R.x1 - R.x0) + 'px'; glowEl.style.height = (R.y1 - R.y0) + 'px';
        glowEl.classList.remove('on'); void glowEl.offsetWidth; glowEl.classList.add('on');
    }
    const eggKilled = () => { try { return !!(window.EggSession && window.EggSession.isKilled('sky')); } catch (e) { return false; } };   // killed with the stop hotkey: off until the window is closed
    // which side a plane is on, in words: the historical engagement's own names (USAAF, IJN ...), else RAF / Luftwaffe
    const sideLabel = p => (sim && sim.D && sim.D.scn) ? sim.D.fleet[p.team].short : (p.team === 'raf' ? 'RAF' : 'Luftwaffe');
    const pickEngagement = () => { const H = SM.HIST; if (P.engage === 'classic') return null; if (P.engage !== 'random' && SM.HIST_BY[P.engage]) return SM.HIST_BY[P.engage]; return H[(Math.random() * H.length) | 0]; };
    function fleetOf(h) {
        const mk = t => ({ name: h[t].name, short: h[t].name.replace(/ (Fighter Command|Air Forces|Navy)$/, '').replace('Imperial Japanese', 'IJN').replace('US Army', 'USAAF'), label: h[t].label });
        return { raf: mk('raf'), lw: mk('lw') };
    }
    function startScene(manual) {
        if (S.running) return false;
        if (eggKilled()) { if (manual) showToast('Dogfights are off until you close this window', 'fa-plane'); return false; }
        const e3 = E3(), v = makeView(performance.now());
        let R = v.rect, sc, ll;
        if (e3) {                                                          // 3D: the arena is centred on what the camera looks at, sized from its range
            const c = window.Earth3D.cam.get(), ov = e3.overlay.view(), ay = 2000, G = clamp(c.range * .5, 500, 30000);
            R = { x0: 0, y0: 0, x1: ov.viewW, y1: ov.viewH }; sc = { ax: Math.min(4500, ay * ov.viewW / ov.viewH), ay, kpx: 1 }; ll = { lat: c.lat, lng: c.lng };
            S.ll = { lat: ll.lat, lng: ll.lng }; S.gs = G / ay;
        } else {
            const W = R.x1 - R.x0, H = R.y1 - R.y0;
            if (W < 260 || H < 200) { if (manual) showToast('The visible map is too small for a dogfight', 'fa-plane'); return false; }
            const cx = (R.x0 + R.x1) / 2, cy = (R.y0 + R.y1) / 2; ll = map.containerPointToLatLng([cx, cy]); sc = skyScale(W, H);
            S.ll = { lat: ll.lat, lng: ll.lng }; S.gs = sc.kpx * v.mppOf(ll.lat);
        }
        const sides = skyPickSides(Math.random);          // ground metres per sim metre: the arena is the visible rectangle
        const scn = pickEngagement(); sim = createSkySim({ ax: sc.ax, ay: sc.ay, sides, roster: scn ? { raf: scn.raf.list, lw: scn.lw.list, alt: { raf: scn.raf.alt, lw: scn.lw.alt } } : null, scn: scn ? { key: scn.key, name: scn.name, date: scn.date, place: scn.place, out: scn.out, note: scn.note, g: scn.g } : null, fleet: scn ? fleetOf(scn) : null, hooks: { log: () => { S.hudT = 0; }, gun: sndGun, hit: sndHit, whine: sndWhine, boom: sndBoom } });
        S.running = true; S.paused = false; S.manual = !!manual; S.resultShown = false; hideResult(); S.last = performance.now(); S.hudT = 0; S.listT = 0; S.engT = 0; hl = null;
        dinoPause(); sizeCanvas(); if (!e3) flashEdges(R);
        showToast(scn ? '\u2708\uFE0F ' + scn.name + ' (' + scn.date + ', ' + scn.place + '): ' + scn.raf.name + ' from the ' + SKY_SIDE_NAMES[sides[0]] + ', ' + scn.lw.name + ' from the ' + SKY_SIDE_NAMES[sides[1]] + '\u2026' : '\u2708\uFE0F Fighters scrambling: Spitfires from the ' + SKY_SIDE_NAMES[sides[0]] + ', Messerschmitts from the ' + SKY_SIDE_NAMES[sides[1]] + '\u2026', 'fa-plane');
        syncButtons(); S.raf = requestAnimationFrame(frame);
        return true;
    }
    function endScene(msg) {
        detach3();
        if (!S.running) return;
        if (!msg && sim && sim.D.over && !sim.D.aborted) {                                  // a fight that ends in one step (everyone down) still names its winner
            if (!S.resultShown) { S.resultShown = true; showResult(sim.D); }
            clearTimeout(resultTimer); resultTimer = setTimeout(hideResult, 10000);
        }
        S.running = false; cancelAnimationFrame(S.raf); sndStopAll();
        ctx.clearRect(0, 0, cv.width, cv.height); hudEl.style.display = 'none'; tipEl.style.display = 'none';
        if (msg) hideResult(); hoverP = null; hl = null; mapEl.style.cursor = ''; lastEnd = performance.now(); dinoRestore();
        sim = null; syncButtons(); updateList(true);
        if (msg) showToast(msg, 'fa-plane');
    }
    // Stop with the death animation: the planes still flying go down and crash, then the scene ends by itself (failsafe 15 s). False when no dogfight is running.
    function dieScene() {
        if (!S.running || !sim) return false;
        if (sim.D.aborted) return true;
        if (S.paused) togglePause();
        sim.killAll(); S.hudT = 0; hideResult();
        const sid = sim; setTimeout(() => { if (S.running && sim === sid) endScene(); }, 15000);
        return true;
    }
    function togglePause() {
        if (!S.running) return;
        S.paused = !S.paused; S.last = performance.now();
        if (Snd.ctx) (S.paused ? Snd.ctx.suspend() : Snd.ctx.resume()).catch(() => {});
        syncButtons();
    }

    /* ============================ 3D VIEW (1.22.0): the same fight inside Earth3D's free camera ============================
       The sim is unchanged (x east, y north, z up, in "sim metres"; S.gs ground metres per sim metre, S.ll the arena centre). Each plane is a
       three.js model (SkyModels.toThree) put into Earth3D's own scene through Earth3D.overlay, so terrain, buildings and the camera
       (drag, wheel, and the egg camera's Chase / Cinematic / Orbit) all work. Flat mode is slaved to Leaflet, so the 2D drawing above is used there. */
    const E3 = () => { const E = window.Earth3D; return E && E.overlay && E.overlay.ready && E.overlay.ready() && E.mode && E.mode() !== 'off' && window.THREE ? E : null; };   // free AND flat 3D
    const G3 = { group: null, ov: null, planes: new Map(), trails: new Map(), bul: null, prt: null, tmp: null, attached: false, gc: new Map(), gt: 0 };
    const cv3 = a => [a.x, a.z, -a.y];                                            // sim axes -> three.js world axes (a proper rotation)
    const llOfSim = (x, y) => { const lat = S.ll.lat + y * S.gs / 111320; return [lat, S.ll.lng + x * S.gs / (111320 * Math.cos(S.ll.lat * Math.PI / 180))]; };
    function init3() {
        if (G3.group) return; const T = window.THREE;
        G3.group = new T.Group(); G3.tmp = { now: 0, m: new T.Matrix4(), v: new T.Vector3(), s: new T.Vector3(), a: new T.Vector3(), b: new T.Vector3(), c: new T.Vector3() };
        const mk = (n, mat, Cls) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); const o = new Cls(g, mat); o.frustumCulled = false; g.setDrawRange(0, 0); G3.group.add(o); return o; };
        G3.bul = mk(1200, new T.LineBasicMaterial({ color: 0xffd070, transparent: true, opacity: .95 }), T.LineSegments);
        G3.sm = SM.softLayer(T, T.NormalBlending, 1000); G3.gl = SM.softLayer(T, T.AdditiveBlending, 1000); G3.group.add(G3.sm.o); G3.group.add(G3.gl.o);   // round soft sprites: smoke (normal) and fire, sparks (additive)
        G3.ov = { group: G3.group, update: update3 };
    }
    function attach3(E) { init3(); if (!G3.attached) { E.overlay.add(G3.ov); G3.attached = true; } }
    function clear3() {
        for (const [, m] of G3.planes) G3.group.remove(m); G3.planes.clear();
        for (const [, l] of G3.trails) { G3.group.remove(l); l.geometry.dispose(); } G3.trails.clear();
    }
    function detach3() { if (!G3.attached) return; try { const o = window.Earth3D && window.Earth3D.overlay; if (o && o.remove) o.remove(G3.ov); } catch (e) {} clear3(); G3.attached = false; }
    function update3() {
        const E = E3(); if (!E || !S.running || !sim) return; const o = E.overlay, T = window.THREE, t = G3.tmp, D = sim.D, v = o.view(), cam = v.camera; t.now = performance.now();
        cam.updateMatrixWorld(); const th = Math.tan(v.FOV * Math.PI / 360), live = new Set(), burning = [];
        // exact position for the planes; trails, tracers and smoke (about 1,500 points a frame) use a local linear lat/lng -> world map and ground heights cached per ~50 m cell (each llToWorld samples the terrain)
        const b0 = o.llToWorld(S.ll.lat, S.ll.lng), b1 = o.llToWorld(S.ll.lat + .01, S.ll.lng + .01), kx = (b1.x - b0.x) / .01, kz = (b1.z - b0.z) / .01, sc0 = o.scaleAt(S.ll.lat);
        if (G3.gc.size > 4000 || t.now - G3.gt > 4000) { G3.gc.clear(); G3.gt = t.now; }
        const pos = (x, y, z, lift, coarse) => {
            const a = llOfSim(x, y); let wx, wy, wz, sc;
            if (coarse) { const key = Math.round(a[0] * 2000) * 100003 + Math.round(a[1] * 2000); let g = G3.gc.get(key); if (g === undefined) { g = o.llToWorld(a[0], a[1]).y; G3.gc.set(key, g); } wx = b0.x + (a[1] - S.ll.lng) * kx; wz = b0.z + (a[0] - S.ll.lat) * kz; wy = g; sc = sc0; }
            else { const w = o.llToWorld(a[0], a[1]); wx = w.x; wy = w.y; wz = w.z; sc = o.scaleAt(a[0]); }
            return { x: wx, y: wy + SM.altV(Math.max(0, z) * S.gs) * sc + (lift || 0) * sc, z: wz, sc, lat: a[0], lng: a[1] };
        };
        for (const p of D.planes) {
            if (p.state === 'dead') continue; live.add(p.id);
            let m = G3.planes.get(p.id); if (!m) { m = SM.toThree(T, p.mk || p.team); m.matrixAutoUpdate = false; G3.group.add(m); G3.planes.set(p.id, m); }
            const B = attitudeOf(p, true), q = pos(p.x, p.y, p.z, 3), L = SK_SPRITE_M * S.gs * P.size * (p.sz || 1) * q.sc, f = cv3({ x: B.f[0], y: B.f[1], z: B.f[2] }), l = cv3({ x: B.l[0], y: B.l[1], z: B.l[2] }), u = cv3({ x: B.u[0], y: B.u[1], z: B.u[2] });
            t.m.makeBasis(t.a.set(f[0], f[1], f[2]), t.b.set(l[0], l[1], l[2]), t.c.set(u[0], u[1], u[2])); t.m.scale(t.s.set(L, L, L)); t.m.setPosition(q.x, q.y, q.z);
            m.matrix.copy(t.m); m.matrixWorldNeedsUpdate = true;
            for (const b of m.userData.props) b.rotation.x = D.t * 37 + p.id;
            if (m.userData.setDead) m.userData.setDead(p.state === 'dying'); if (p.state === 'dying') burning.push([q, L]);
            // screen position for hover, the egg camera and its selection ring
            t.v.set(q.x, q.y, q.z).applyMatrix4(cam.matrixWorldInverse);
            if (t.v.z < -1) { const d = -t.v.z, nx = t.v.x / d / (th * cam.aspect), ny = t.v.y / d / th; p.sx = (nx + 1) / 2 * v.viewW; p.sy = (1 - ny) / 2 * v.viewH; p.sR = Math.max(10, L / d / (2 * th) * v.viewH * .6); p.vis = Math.abs(nx) <= 1 && Math.abs(ny) <= 1; }
            else { p.sx = p.sy = -9999; p.sR = 10; p.vis = false; }
            p.ll3 = [q.lat, q.lng];
            let tl = G3.trails.get(p.id);                                         // contrail
            if (!tl) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(72 * 3), 3)); tl = new T.Line(g, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .35 })); tl.frustumCulled = false; G3.group.add(tl); G3.trails.set(p.id, tl); }
            const a = tl.geometry.attributes.position.array, n = Math.min(p.trail.length, 70);
            for (let i = 0; i < n; i++) { const r = p.trail[p.trail.length - n + i], w = pos(r.x, r.y, r.z, 3, true); a[i * 3] = w.x; a[i * 3 + 1] = w.y; a[i * 3 + 2] = w.z; }
            tl.geometry.setDrawRange(0, n); tl.geometry.attributes.position.needsUpdate = true;
        }
        for (const [id, m] of G3.planes) if (!live.has(id)) { G3.group.remove(m); G3.planes.delete(id); const tl = G3.trails.get(id); if (tl) { G3.group.remove(tl); tl.geometry.dispose(); G3.trails.delete(id); } }
        let n = 0; const ba = G3.bul.geometry.attributes.position.array;            // tracers
        for (const b of D.bullets) { if (n >= 599) break; const sp = Math.hypot(b.vx, b.vy, b.vz || 0) || 1, k = Math.min(60, .05 * sp) , e = pos(b.x, b.y, b.z || 0, 3, true), s0 = pos(b.x - b.vx / sp * k, b.y - b.vy / sp * k, (b.z || 0) - (b.vz || 0) / sp * k, 3, true); ba.set([s0.x, s0.y, s0.z, e.x, e.y, e.z], n * 6); n++; }
        G3.bul.geometry.setDrawRange(0, n * 2); G3.bul.geometry.attributes.position.needsUpdate = true;
        const uK = v.viewH * (window.devicePixelRatio || 1) / (2 * th), sm = G3.sm, gl = G3.gl; sm.begin(uK); gl.begin(uK);   // smoke, fire, sparks
        for (const q of D.parts) {
            const u = q.t / q.max, w = pos(q.x, q.y, q.z || 0, 3, true), rad = ((q.r0 != null ? q.r0 : 6) + ((q.r1 != null ? q.r1 : 14) - (q.r0 != null ? q.r0 : 6)) * u) * S.gs * sc0;
            if (q.type === 'smoke') { const d = q.dark ? .1 : .78; sm.add(w, d, d, d, (1 - u) * (q.a == null ? 1 : q.a) * .6, Math.max(rad, 8 * sc0 * S.gs) * 2.4); }
            else if (q.type === 'fire') gl.add(w, 1, .6 - .4 * u, .1, (1 - u) * .9, Math.max(rad, 6 * sc0 * S.gs) * 2.2);
            else gl.add(w, 1, .9, .55, 1 - u, 2.4 * sc0 * S.gs);
        }
        for (const [q, L] of burning) {                       // a shot-down aircraft is black and trails flames, as in 2D
            const fl = .75 + .25 * Math.sin(t.now * .03 + q.x);
            gl.add({ x: q.x, y: q.y, z: q.z }, 1, .55, .12, .9 * fl, L * .5); gl.add({ x: q.x, y: q.y, z: q.z }, 1, .85, .35, .7, L * .22);
            sm.add({ x: q.x, y: q.y + L * .1, z: q.z }, .06, .06, .06, .7, L * .8);
        }
        sm.end(); gl.end();
    }
    function frame(ts) {
        if (!S.running) return;
        const real = Math.min(.05, (ts - S.last) / 1000); S.last = ts;
        const D = sim.D;
        if (!S.paused) {
            const dt = real * P.speed, n = Math.max(1, Math.ceil(dt / .02));
            for (let i = 0; i < n; i++) sim.step(dt / n);
            S.engT -= real; if (S.engT <= 0) { S.engT = .08; sndEngineUpdate(); }
        }
        const e3 = E3();
        if (e3) { attach3(e3); cv.style.display = 'none'; e3.overlay.invalidate(); }
        else { if (G3.attached) detach3(); cv.style.display = ''; draw(makeView(ts)); }
        updateHover();
        S.hudT -= real; if (S.hudT <= 0) { S.hudT = .25; updateHud(); }
        S.listT -= real; if (S.listT <= 0) { S.listT = .25; updateList(false); }
        if (D.over && !D.aborted && !S.resultShown && D.overT >= RESULT_DELAY) { S.resultShown = true; showResult(D); }
        if (D.finished) { endScene(); return; }
        S.raf = requestAnimationFrame(frame);
    }
    // scoreboard overlay (off by default)
    function updateHud() {
        const show = !!(S.running && sim && overlaysOn && P.hud);
        if (!show) { hudEl.style.display = 'none'; return; }
        const D = sim.D, R = visibleRect(), a = D.planes.filter(p => p.team === 'raf' && p.state === 'alive').length, b = D.planes.filter(p => p.team === 'lw' && p.state === 'alive').length;
        hudEl.style.left = (R.x0 + 10) + 'px'; hudEl.style.top = (R.y0 + 10) + 'px'; hudEl.style.display = 'block';
        hudEl.textContent = '';
        const t = document.createElement('b'); t.textContent = (D.scn ? D.scn.name : 'Dogfight') + (D.over ? ' \u2014 ' + D.endMsg : ''); hudEl.appendChild(t);
        [['raf', D.scn ? D.fleet.raf.label : 'RAF Spitfires', a, D.score.raf], ['lw', D.scn ? D.fleet.lw.label : 'Luftwaffe Bf 109', b, D.score.lw]].forEach(([cls, nm, alive, kills]) => {
            const r = document.createElement('div'); r.className = 'row ' + cls; const l = document.createElement('span'); l.textContent = nm + ': ' + alive + ' flying'; const k = document.createElement('span'); k.textContent = kills + ' kills';
            r.appendChild(l); r.appendChild(k); hudEl.appendChild(r);
        });
        const ul = document.createElement('ul'); D.log.forEach(s => { const li = document.createElement('li'); li.textContent = s; ul.appendChild(li); }); hudEl.appendChild(ul);
    }

    /* ============================ 5. PANEL, HOTKEY, PALETTE ============================ */
    const tpl = document.createElement('template');
    tpl.innerHTML = `
    <div class="editor-panel sky-panel" id="sky-panel" role="dialog" aria-label="Dogfight">
        <div class="editor-panel-header">
            <div class="editor-panel-title">Dogfight<small>Easter egg \u00b7 Alt+Shift+P to close</small></div>
            <button class="editor-panel-close" id="sky-panel-close" title="Close (Alt+Shift+P)" aria-label="Close Dogfight"><i class="fas fa-times"></i></button>
        </div>
        <div class="editor-tabs" id="sky-tabs">
            <button class="editor-tab active" data-pane="planes">Aircraft</button>
            <button class="editor-tab" data-pane="settings">Settings</button>
        </div>
        <div class="editor-panel-body" id="sky-body">
            <div class="sky-pane active" data-pane="planes">
                <div class="editor-hint sky-status" id="sky-status"><span id="sky-status-txt"></span><div class="sky-status-bar"><i id="sky-status-fill"></i></div></div>
                <div class="toggle-row" data-sky="overlays" role="switch" tabindex="0"><div class="tr-grow">Text and data<small>Altitude numbers, callsigns, speed and the scoreboard on the map (off by default)</small></div><div class="toggle-switch"></div></div>
                <div class="editor-section-label">Aircraft here <span id="sky-count"></span></div>
                <div class="sky-list" id="sky-list"></div>
                <button class="btn btn-secondary" id="sky-belly-btn" type="button" aria-expanded="false" aria-haspopup="dialog" title="See the underside of both aircraft" style="width:100%;margin-bottom:12px"><i class="fas fa-plane"></i> Underside</button>
            </div>
            <div class="sky-pane" data-pane="settings">
                <div class="editor-section-label">Text and data (shown when Text and data is on)</div>
                <div class="toggle-row" data-pref="altitude" role="switch" tabindex="0"><div class="tr-grow">Altitude numbers</div><div class="toggle-switch"></div></div>
                <div class="toggle-row" data-pref="names" role="switch" tabindex="0"><div class="tr-grow">Callsigns, speed and hover names</div><div class="toggle-switch"></div></div>
                <div class="toggle-row" data-pref="hud" role="switch" tabindex="0"><div class="tr-grow">Scoreboard</div><div class="toggle-switch"></div></div>
                <div class="editor-section-label" style="margin-top:14px">Engagement</div>
                <div class="editor-field"><label for="sky-eng">Which fight</label><select id="sky-eng" class="editor-input"></select><small id="sky-eng-info" style="display:block;margin-top:6px;opacity:.8;line-height:1.35"></small></div>
                <div class="editor-section-label" style="margin-top:14px">Behaviour</div>
                <div class="toggle-row" data-pref="auto" role="switch" tabindex="0"><div class="tr-grow">Auto trigger<small>Zoom out below the dinosaurs\u2019 level and leave the app idle</small></div><div class="toggle-switch"></div></div>
                <div class="toggle-row" data-pref="sound" role="switch" tabindex="0"><div class="tr-grow">Sound<small>Silent until you hover over a plane</small></div><div class="toggle-switch"></div></div>
                <div class="editor-field"><label for="sky-zoom">Highest zoom (zoomed out at or below)</label><div class="editor-value-row"><input type="range" id="sky-zoom" min="4" max="20" step="0.5"><span class="val" id="sky-zoom-val"></span></div></div>
                <div class="editor-field"><label for="sky-zoomlo">Lowest zoom (not farther out than)</label><div class="editor-value-row"><input type="range" id="sky-zoomlo" min="3" max="19" step="0.5"><span class="val" id="sky-zoomlo-val"></span></div></div>
                <div class="editor-field"><label for="sky-idle">Idle time before they arrive</label><div class="editor-value-row"><input type="range" id="sky-idle" min="5" max="120" step="5"><span class="val" id="sky-idle-val"></span></div></div>
                <div class="editor-section-label" style="margin-top:14px">Look &amp; speed</div>
                <div class="editor-field"><label for="sky-size">Plane size</label><div class="editor-value-row"><input type="range" id="sky-size" min="0.5" max="2.5" step="0.1"><span class="val" id="sky-size-val"></span></div></div>
                <div class="editor-field"><label for="sky-speed">Time scale</label><div class="editor-value-row"><input type="range" id="sky-speed" min="0.5" max="3" step="0.25"><span class="val" id="sky-speed-val"></span></div></div>
            </div>
        </div>
        <div class="editor-panel-footer" id="sky-footer">
            <button class="btn btn-primary" id="sky-start"><i class="fas fa-play"></i> Start dogfight</button>
            <button class="btn btn-secondary" id="sky-pause"><i class="fas fa-pause"></i> Pause</button>
        </div>
    </div>`;
    mapAreaEl.appendChild(tpl.content);
    const panel = $('sky-panel');
    new MutationObserver(() => AEH.syncDock()).observe(panel, { attributes: true, attributeFilter: ['class'] });   // dock: the map shrinks like it does for the properties panel
    const panelOpen = () => panel.classList.contains('open');
    function otherPanelsClose() {
        if (editorPanel.classList.contains('open')) closeEditorPanel();
        try { if (window.DinoTracker && window.DinoTracker.isOpen()) window.DinoTracker.close(); } catch (e) {}
    }
    function openPanel() { otherPanelsClose(); panel.classList.add('open'); document.querySelector('.map-area').scrollLeft = 0; updateStatus(performance.now(), true); updateList(true); syncRows(); }
    function closePanel() { panel.classList.remove('open'); }
    function setOverlays(on) { overlaysOn = !!on; syncRows(); S.hudT = 0; if (!on) { tipEl.style.display = 'none'; hudEl.style.display = 'none'; } }
    // ONE hotkey for both: panel open + overlays on, or panel closed + overlays off
    function hotkeyToggle() {
        if (panelOpen()) closePanel(); else openPanel();                    // 1.27.0: the fight looks the same with or without the panel; text and data is its own switch
    }
    new MutationObserver(() => { if (editorPanel.classList.contains('open') && panelOpen()) closePanel(); }).observe(editorPanel, { attributes: true, attributeFilter: ['class'] });
    function watchDinoPanel() { const dp = $('egg-panel'); if (dp) new MutationObserver(() => { if (dp.classList.contains('open') && panelOpen()) closePanel(); }).observe(dp, { attributes: true, attributeFilter: ['class'] }); return !!dp; }
    if (!watchDinoPanel()) setTimeout(watchDinoPanel, 2500);
    window.SkyDogfight = {
        version: 1, toggle: hotkeyToggle, open: openPanel, close: closePanel, isOpen: panelOpen,
        launch: () => { openPanel(); return startScene(true); },      // 1.26.0: the Easter eggs list: open the panel and start the fight straight away
        start: () => startScene(true), stop: () => endScene('Dogfight stopped'), die: dieScene, isDying: () => !!(S.running && sim && sim.D && sim.D.aborted), isRunning: () => S.running, overlays: () => overlaysOn,
        // objects the egg camera (egg-focus/egg-focus.js) can select and track: screen px as drawn in the last frame; hdg = compass degrees (sim y is north)
        focusObjects: () => (S.running && sim && sim.D) ? sim.D.planes.filter(p => p.state === 'alive' && p.sx != null).map(p => ({ ref: p, alt: SM.altV(Math.max(0, p.z || 0) * S.gs) + 3, len3: SK_SPRITE_M * S.gs * P.size * (p.sz || 1), label: p.name || 'Aircraft', sub: sideLabel(p) + ' \u00b7 ' + Math.round(Math.max(0, p.z || 0)) + ' m', sx: p.sx, sy: p.sy, r: p.sR || 14, vis: !!p.vis, hdg: 90 - p.h * 180 / Math.PI, lat: p.ll3 ? p.ll3[0] : undefined, lng: p.ll3 ? p.ll3[1] : undefined, zlim: [0, trigZoom()] })) : [],
        debug: { sim: () => sim, state: () => S, prefs: P, rect: visibleRect, tick: () => tick(), setLastActivity: (t) => { lastActivity = t; }, setLastEnd: (t) => { lastEnd = t; } }
    };
    $('sky-panel-close').addEventListener('click', closePanel);
    $('sky-belly-btn').addEventListener('click', () => { if (bellyOpen()) closeBelly(); else openBelly(); });
    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyP') { e.preventDefault(); hotkeyToggle(); return; }
        const typing = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
        if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'Escape' && panelOpen()) closePanel();
    });
    $('sky-tabs').addEventListener('click', (e) => {
        const b = e.target.closest('.editor-tab'); if (!b) return;
        panel.querySelectorAll('#sky-tabs .editor-tab').forEach(t => t.classList.toggle('active', t === b));
        panel.querySelectorAll('#sky-body .sky-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === b.dataset.pane));
    });
    // toggle rows
    function syncRows() {
        panel.querySelectorAll('.toggle-row[data-pref]').forEach(r => { const on = !!P[r.dataset.pref]; r.classList.toggle('active', on); r.setAttribute('aria-checked', on ? 'true' : 'false'); });
        const o = panel.querySelector('.toggle-row[data-sky="overlays"]'); o.classList.toggle('active', overlaysOn); o.setAttribute('aria-checked', overlaysOn ? 'true' : 'false');
    }
    function setPref(k, v) {
        P[k] = !!v; store.set(k, v ? '1' : '0');
        if (k === 'sound') sndSetOn(!!v);
        syncRows(); S.hudT = 0;
    }
    panel.querySelectorAll('.toggle-row').forEach(row => {
        const f = () => { if (row.dataset.sky === 'overlays') setOverlays(!overlaysOn); else setPref(row.dataset.pref, !P[row.dataset.pref]); };
        row.addEventListener('click', f);
        row.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); f(); } });
    });
    { // engagement picker: random, one from history, or the classic Spitfires v Bf 109s
        const sel = $('sky-eng'), info = $('sky-eng-info');
        const opt = (v, t, g) => { const o = document.createElement('option'); o.value = v; o.textContent = t; (g || sel).appendChild(o); };
        opt('random', 'Random historical engagement'); opt('classic', 'Classic: 5 Spitfires v 5 Bf 109s');
        let grp = null, og = null; SM.HIST.forEach(h => { if (h.g !== grp) { grp = h.g; og = document.createElement('optgroup'); og.label = grp; sel.appendChild(og); } opt(h.key, h.name + ' (' + h.date + ')', og); });
        if (![...sel.options].some(o => o.value === P.engage)) P.engage = 'random';
        sel.value = P.engage;
        const fill = () => { const h = SM.HIST_BY[P.engage]; const full = l => l.map(([t, n]) => n + ' \u00d7 ' + SM.AC[t].name).join(', '); info.textContent = h ? h.desc + ' ' + h.raf.name + ': ' + full(h.raf.list) + '. ' + h.lw.name + ': ' + full(h.lw.list) + '. What happened: ' + h.out : P.engage === 'classic' ? 'The original fight: five Spitfires against five Bf 109s.' : 'A different real engagement each time (1940 to 1945, Europe and the Pacific), with the aircraft actually flown.'; };
        sel.addEventListener('change', () => { P.engage = sel.value; store.set('engage', P.engage); fill(); }); fill();
    }
    const zEl = $('sky-zoom'), zlEl = $('sky-zoomlo'), iEl = $('sky-idle'), szEl = $('sky-size'), spEl = $('sky-speed');
    function syncSliderText() {
        $('sky-zoom-val').textContent = trigZoom().toFixed(1) + (trigZoom() < P.zoom ? ' (below dinos)' : '');
        $('sky-zoomlo-val').textContent = floorZoom().toFixed(1);
        $('sky-idle-val').textContent = P.idle + ' s'; $('sky-size-val').textContent = P.size.toFixed(1) + '\u00d7'; $('sky-speed-val').textContent = P.speed + '\u00d7';
    }
    zEl.value = P.zoom; zlEl.value = P.zoomLo; iEl.value = P.idle; szEl.value = P.size; spEl.value = P.speed;
    zEl.addEventListener('input', () => { P.zoom = +zEl.value; store.set('zoomHi', P.zoom); syncSliderText(); });
    zlEl.addEventListener('input', () => { P.zoomLo = +zlEl.value; store.set('zoomLo', P.zoomLo); syncSliderText(); });
    iEl.addEventListener('input', () => { P.idle = +iEl.value; store.set('idle', P.idle); syncSliderText(); });
    szEl.addEventListener('input', () => { P.size = +szEl.value; store.set('size', P.size); syncSliderText(); });
    spEl.addEventListener('input', () => { P.speed = +spEl.value; store.set('speed', P.speed); syncSliderText(); });
    function syncButtons() {
        const st = $('sky-start'), pa = $('sky-pause');
        st.innerHTML = S.running ? '<i class="fas fa-stop"></i> Stop' : '<i class="fas fa-play"></i> Start dogfight';
        pa.innerHTML = S.paused ? '<i class="fas fa-play"></i> Resume' : '<i class="fas fa-pause"></i> Pause'; pa.disabled = !S.running;
    }
    $('sky-start').addEventListener('click', () => { if (S.running) endScene('Dogfight stopped'); else startScene(true); });
    $('sky-pause').addEventListener('click', togglePause);
    // status + aircraft list
    let blockCtx = () => ({});
    function updateStatus(now, force) {
        if (!panelOpen()) return;
        const c = blockCtx(), why = skyBlockReason(c), el = $('sky-status'); let txt, bar = 0;
        const dz = dinoZoom().toFixed(1), tz = c.trigZoom.toFixed(1), fz = c.floorZoom.toFixed(1), left = Math.max(0, Math.ceil((c.idleNeedMs - c.idleMs) / 1000));
        if (why === 'running') txt = S.paused ? 'Dogfight paused' : 'Dogfight in progress \u00b7 hover over a plane to hear it', bar = 1;
        else if (why === 'off') txt = 'Press Start dogfight to begin \u00b7 zoom ' + c.zoom.toFixed(1);
        else if (why === 'zoom') { txt = 'Zoom ' + c.zoom.toFixed(1) + ' \u00b7 zoom out to ' + tz + ' or lower (the dinosaurs start at ' + dz + ')'; bar = clamp(1 - (c.zoom - c.trigZoom) / 3, 0, 1) * .5; }
        else if (why === 'far') { txt = 'Zoom ' + c.zoom.toFixed(1) + ' \u00b7 too far out \u00b7 zoom in to ' + fz + ' or higher'; bar = clamp(1 - (c.floorZoom - c.zoom) / 3, 0, 1) * .5; }
        else if (why === 'idle') { txt = 'Zoom ' + c.zoom.toFixed(1) + ' \u2713 \u00b7 leave the app idle ' + left + ' s more\u2026'; bar = .5 + clamp(c.idleMs / c.idleNeedMs, 0, 1) * .5; }
        else if (why === 'cooldown') txt = 'Fighters just landed \u00b7 next patrol in a moment', bar = .5;
        else if (why === 'dinos') txt = 'Dinosaurs on the map \u00b7 the fighters wait their turn', bar = .5;
        else if (why === 'small') txt = 'The visible map is too small for a dogfight';
        else txt = 'Incoming\u2026', bar = 1;
        el.classList.toggle('fire', why === 'running');
        const t = $('sky-status-txt'); if (t.textContent !== txt) t.textContent = txt;
        $('sky-status-fill').style.width = (bar * 100).toFixed(1) + '%';
    }
    const rows = new Map();
    function updateList(force) {
        if (!panelOpen()) return;
        const list = $('sky-list'), ps = sim ? sim.D.planes.filter(p => p.state !== 'dead') : [];
        $('sky-count').textContent = ps.length ? '(' + ps.length + ')' : '';
        let empty = list.querySelector('.sky-empty');
        if (!ps.length) {
            for (const [id, r] of rows) { r.remove(); rows.delete(id); }
            if (!empty) { empty = document.createElement('div'); empty.className = 'sky-empty'; empty.textContent = 'None yet. Press Launch.'; list.appendChild(empty); }
            return;
        }
        if (empty) empty.remove();
        const live = new Set(ps.map(p => p.id));
        for (const [id, r] of rows) if (!live.has(id)) { r.remove(); rows.delete(id); }
        for (const p of ps) {
            let r = rows.get(p.id);
            if (!r) {
                r = document.createElement('button'); r.className = 'sky-row'; r.type = 'button';
                r.innerHTML = '<span class="mini"></span><span class="meta"><b></b><small></small></span><span class="role"></span><span class="where"></span>';
                r.querySelector('.mini').textContent = '\u2708'; r.querySelector('b').textContent = p.name;
                const ro = r.querySelector('.role'); ro.textContent = sideLabel(p); ro.className = 'role ' + p.team;
                r.addEventListener('click', () => { p.noticed = true; sndUnlock(); sndHover(p); r.blur(); });
                r.addEventListener('mouseenter', () => { hl = p; }); r.addEventListener('mouseleave', () => { if (hl === p) hl = null; });
                list.appendChild(r); rows.set(p.id, r);
            }
            const txt = (p.state === 'dying' ? 'going down' : p.tac ? SK_TAC_LABEL[p.tac] : 'engaging') + ' \u00b7 ' + fmtInt(p.z) + ' m \u00b7 ' + fmtInt(p.speed * 3.6) + ' km/h \u00b7 ' + p.kills + ' kill' + (p.kills === 1 ? '' : 's');
            const sm = r.querySelector('small'); if (sm.textContent !== txt) sm.textContent = txt;
            const w = r.querySelector('.where'), where = p.vis ? 'on screen' : 'off screen'; if (w.textContent !== where) { w.textContent = where; w.classList.toggle('off', !p.vis); }
            r.classList.toggle('active', hl === p);
        }
    }

    /* ============================ 6. TRIGGER: zoomed OUT below the dinosaurs (between floor and ceiling) + the app idle for 30 s ============================ */
    let lastActivity = performance.now();
    const touch = () => { lastActivity = performance.now(); };
    ['pointermove', 'pointerdown', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach(ev => window.addEventListener(ev, touch, { capture: true, passive: true }));
    map.on('movestart zoomstart', touch);
    blockCtx = () => {
        const now = performance.now(), e3 = E3(); let r = visibleRect(), zoom = map.getZoom(), anim = !!zAnim;
        if (e3) { const ov = e3.overlay.view(), rg = window.Earth3D.cam.get().range; r = { x0: 0, y0: 0, x1: ov.viewW, y1: ov.viewH }; anim = false; zoom = rg < 400 ? 99 : rg > 60000 ? 0 : (floorZoom() + trigZoom()) / 2; }   // 3D: any camera range from 400 m to 60 km
        return { auto: false /* 1.26.0: never starts on its own */, running: S.running, hidden: document.hidden, anim, dinoRunning: dinoRunning(), zoom, trigZoom: trigZoom(), floorZoom: floorZoom(),
            w: r.x1 - r.x0, h: r.y1 - r.y0, idleMs: now - lastActivity, idleNeedMs: P.idle * 1000, sinceEndMs: now - lastEnd };
    };
    function tick() {
        const why = skyBlockReason(blockCtx());
        if (why === null && !eggKilled() && !(window.TasRaidEgg && TasRaidEgg.claims && TasRaidEgg.claims())) startScene(false);   // over a city the raids go first
        updateStatus(performance.now(), false);
    }
    setInterval(tick, 500);
    syncRows(); syncButtons(); syncSliderText();
})();

