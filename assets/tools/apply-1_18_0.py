#!/usr/bin/env python3
"""1.18.0: Alt+Shift+A kills the easter egg on screen and keeps that kind away for the rest of the browser session.
History script: run only on a clean 1.17.1 copy. Every anchor must match exactly once."""
import sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def edit(path, pairs):
    p = os.path.join(ROOT, path); s = open(p, encoding='utf-8').read()
    for label, old, new in pairs:
        n = s.count(old)
        if n != 1: sys.exit('ANCHOR FAIL %s / %s: found %d' % (path, label, n))
        s = s.replace(old, new)
    open(p, 'w', encoding='utf-8').write(s); print('patched', path)

# ---------------- index.html ----------------
edit('index.html', [
 ('quips: drop race lines', """,
                { t: 'The chequered flag drops on your fun.', e: 'race' }, { t: 'The cars were only just getting warmed up.', e: 'race' }
            ];""", """
            ];"""),
 ('quip: race', "            const EGG_QUIP_TWICE =", "            const EGG_QUIP_RACE = 'The Track Day cars cannot be killed. They have a race to finish.';\n            const EGG_QUIP_TWICE ="),
 ('EggSession + eggStopAll', """            const _eggQuipState = { seen: [], last: '' };
            function eggStopAll() {
                const stopped = [], dying = [];       // stopped now / already in their death animation
                try { if (window.DinoEgg && typeof DinoEgg.scenes === 'function' && DinoEgg.scenes().length) {
                    if (typeof DinoEgg.isDying === 'function' && DinoEgg.isDying()) dying.push('dino');
                    else { if (!(typeof DinoEgg.dieAll === 'function' && DinoEgg.dieAll())) DinoEgg.clear(); stopped.push('dino'); } } } catch (e) {}
                try { if (window.SkyDogfight && window.SkyDogfight.isRunning()) {
                    if (typeof window.SkyDogfight.isDying === 'function' && window.SkyDogfight.isDying()) dying.push('dogfight');
                    else { if (typeof window.SkyDogfight.die === 'function') window.SkyDogfight.die(); else window.SkyDogfight.stop(); stopped.push('dogfight'); } } } catch (e) {}
                try { if (window.CarEgg) {
                    if (typeof window.CarEgg.isDying === 'function' && window.CarEgg.isDying()) dying.push('cars');
                    else { const f = window.CarEgg.die || window.CarEgg.stop; if (f && f()) stopped.push('cars'); } } } catch (e) {}
                try { if (window.TrackDayEgg && window.TrackDayEgg.isRunning()) { if (window.TrackDayEgg.stop()) stopped.push('race'); } } catch (e) {}
                if (stopped.length) showToast(eggQuipPick(stopped, _eggQuipState), 'fa-hand', { duration: EGG_TOAST_MS });
                else if (dying.length) showToast(EGG_QUIP_TWICE, 'fa-skull', { duration: EGG_TOAST_MS });     // pressed again while they are dying: no second kill
                else showToast(EGG_QUIP_NONE, 'fa-hand', { duration: EGG_TOAST_MS });
            }""", """            const _eggQuipState = { seen: [], last: '' };
            // Eggs killed with the stop hotkey stay away for the rest of this browser session (sessionStorage: it survives a reload, and is gone when the tab or window is closed;
            // a new window starts with every egg back). Only a kind that was ON SCREEN when the key was pressed is added; the others keep showing. Keys match EGG_REG: dino, sky (Dogfight), car (Cars).
            // The plug-ins ask window.EggSession.isKilled(key) before they start anything. The Track Day race is not in this list: it cannot be killed.
            const EggSession = (function () {
                const SK = 'ae.eggKilled', KINDS = ['dino', 'sky', 'car']; let mem = [];
                const read = () => { try { const v = JSON.parse(sessionStorage.getItem(SK) || '[]'); return Array.isArray(v) ? v.filter((k) => KINDS.indexOf(k) >= 0) : []; } catch (e) { return mem.slice(); } };
                return {
                    kinds: KINDS.slice(),
                    isKilled: (k) => read().indexOf(k) >= 0 || mem.indexOf(k) >= 0,
                    kill: (k) => { if (KINDS.indexOf(k) < 0) return; const a = read(); if (a.indexOf(k) < 0) a.push(k); mem = a.slice(); try { sessionStorage.setItem(SK, JSON.stringify(a)); } catch (e) {} },
                    list: () => read().concat(mem).filter((k, i, a) => a.indexOf(k) === i)
                };
            })();
            window.EggSession = EggSession;
            function eggStopAll() {
                const stopped = [], dying = [];       // stopped now / already in their death animation (a kind in either list is also kept away for the session)
                try { if (window.DinoEgg && typeof DinoEgg.scenes === 'function' && DinoEgg.scenes().length) {
                    EggSession.kill('dino');
                    if (typeof DinoEgg.isDying === 'function' && DinoEgg.isDying()) dying.push('dino');
                    else { if (!(typeof DinoEgg.dieAll === 'function' && DinoEgg.dieAll())) DinoEgg.clear(); stopped.push('dino'); } } } catch (e) {}
                try { if (window.SkyDogfight && window.SkyDogfight.isRunning()) {
                    EggSession.kill('sky');
                    if (typeof window.SkyDogfight.isDying === 'function' && window.SkyDogfight.isDying()) dying.push('dogfight');
                    else { if (typeof window.SkyDogfight.die === 'function') window.SkyDogfight.die(); else window.SkyDogfight.stop(); stopped.push('dogfight'); } } } catch (e) {}
                try { if (window.CarEgg && typeof window.CarEgg.isRunning === 'function' && window.CarEgg.isRunning()) {       // a car drive on screen (a timer still waiting is not on screen: left alone)
                    EggSession.kill('car');
                    if (typeof window.CarEgg.isDying === 'function' && window.CarEgg.isDying()) dying.push('cars');
                    else { const f = window.CarEgg.die || window.CarEgg.stop; if (f) f(); stopped.push('cars'); } } } catch (e) {}
                // The Track Day cars are never stopped or blocked by this key.
                if (stopped.length) showToast(eggQuipPick(stopped, _eggQuipState), 'fa-hand', { duration: EGG_TOAST_MS });
                else if (dying.length) showToast(EGG_QUIP_TWICE, 'fa-skull', { duration: EGG_TOAST_MS });     // pressed again while they are dying: no second kill
                else if (window.TrackDayEgg && window.TrackDayEgg.isRunning && window.TrackDayEgg.isRunning()) showToast(EGG_QUIP_RACE, 'fa-flag-checkered', { duration: EGG_TOAST_MS });
                else showToast(EGG_QUIP_NONE, 'fa-hand', { duration: EGG_TOAST_MS });
                try { if (window.EggHub && EggHub.panel.classList.contains('open')) EggHub.show(); } catch (e) {}     // the list is open: refresh its rows
            }"""),
 ('hub row note', "'</b><small>' + e.blurb + '</small></span>'", "'</b><small>' + (EggSession.isKilled(e.key) ? 'Off until you close this window' : e.blurb) + '</small></span>'"),
 ('settings: stop row desc', "Stops every running easter egg now, the same as the hotkey. Each one plays its death animation if it has one (carcasses, planes going down, a crash), then disappears.",
  "Kills the easter eggs on screen now, the same as the hotkey. Each one plays its death animation if it has one (carcasses, planes going down, a crash), then disappears, and that kind of egg stays away until you close this window (a new window brings them back). Eggs that are not on screen are not affected. The Track Day cars cannot be killed."),
 ('settings: hotkey desc', "Click the box, then press the keys you want. It needs Alt, Ctrl or Cmd plus another key. Esc cancels.",
  "Kills the easter egg on screen and keeps that kind away until you close this window; the others keep showing, and the Track Day cars cannot be killed. Click the box, then press the keys you want. It needs Alt, Ctrl or Cmd plus another key. Esc cancels."),
 ('palette title', "title: 'Stop all easter eggs (' + eggKeyLabel(eggStopKey()) + ')'", "title: 'Kill the easter egg on screen (' + eggKeyLabel(eggStopKey()) + ')'"),
 ('hub stop button', '<i class="fas fa-hand"></i> Stop running eggs</button>', '<i class="fas fa-hand"></i> Kill eggs on screen</button>'),
 ('version', 'const APP_VERSION = "1.17.1";', 'const APP_VERSION = "1.18.0";'),
 ('changelog', "            const CHANGELOG = [\n", """            const CHANGELOG = [
                { v: "1.18.0", date: "2026-12-07", changes: [
                    { t: "changed", text: "The Stop Easter eggs hotkey (Alt+Shift+A by default) now kills only the easter egg that is on screen, and that kind of egg (Dino Tracker, Dogfight or Cars) stays away until you close the window; a new window brings every egg back", why: "Eggs you did not kill keep showing. A reload of the same tab keeps the kill" },
                    { t: "changed", text: "The Track Day cars cannot be killed with the hotkey, and the hotkey no longer stops a race", why: "A race is stopped from its own panel" },
                    { t: "changed", text: "In the Easter eggs list, a killed egg says it is off until you close the window" }
                ]},
"""),
])

# ---------------- dino-egg.js ----------------
edit('dino-egg/dino-egg.js', [
 ('gate spawn', "function spawnScene(type){\n  if(!spritesReady||!host)return false;", "/* Killed with the stop hotkey: the host (window.EggSession) keeps this egg away until the browser window is closed. */\nfunction eggKilled(){try{return !!(window.EggSession&&window.EggSession.isKilled('dino'));}catch(e){return false;}}\nfunction spawnScene(type){\n  if(!spritesReady||!host||eggKilled())return false;"),
 ('gate trigger', "if(autoOn&&!scenes.length&&spritesReady&&", "if(autoOn&&!scenes.length&&spritesReady&&!eggKilled()&&"),
 ('api', "isDying:()=>scenes.length>0&&scenes.every(sc=>sc.dying||sc.ended),clearRemains", "isDying:()=>scenes.length>0&&scenes.every(sc=>sc.dying||sc.ended),isKilled:eggKilled,clearRemains"),
])
edit('dino-egg/dino-ae-ui.js', [
 ('scene btn spawn', "if (eggStarted) { DinoEgg.set({ sceneType: m }); if (spawn) DinoEgg.spawn(m); }", "if (eggStarted) { DinoEgg.set({ sceneType: m }); if (spawn) eggSpawnNow(m); }"),
 ('trigger btn', "document.getElementById('egg-trigger').addEventListener('click', () => { if (eggStarted) DinoEgg.spawn(eggScene); });", "document.getElementById('egg-trigger').addEventListener('click', () => { if (eggStarted) eggSpawnNow(eggScene); });"),
 ('helper', "            function setEggScene(m, spawn) {", "            function eggSpawnNow(m) {   // a dinosaur killed with the stop hotkey stays away until the window is closed\n                if (DinoEgg.isKilled && DinoEgg.isKilled()) { showToast('The dinosaurs are off until you close this window', 'fa-dragon'); return; }\n                DinoEgg.spawn(m);\n            }\n            function setEggScene(m, spawn) {"),
])

# ---------------- sky-egg.js ----------------
edit('sky-egg/sky-egg.js', [
 ('gate start', "    function startScene(manual) {\n        if (S.running) return false;", "    const eggKilled = () => { try { return !!(window.EggSession && window.EggSession.isKilled('sky')); } catch (e) { return false; } };   // killed with the stop hotkey: off until the window is closed\n    function startScene(manual) {\n        if (S.running) return false;\n        if (eggKilled()) { if (manual) showToast('Dogfights are off until you close this window', 'fa-plane'); return false; }"),
 ('gate tick', "        if (why === null) startScene(false);", "        if (why === null && !eggKilled()) startScene(false);"),
])

# ---------------- car-egg.js ----------------
edit('car-egg/car-egg.js', [
 ('helper', "    const busyElsewhere = () =>", "    const eggKilled = () => { try { return !!(window.EggSession && window.EggSession.isKilled('car')); } catch (e) { return false; } };   // killed with the stop hotkey: off until the window is closed\n    const busyElsewhere = () =>"),
 ('attempt', "        timers.delete(id); status();\n        const info = AEH.getRoute(id);", "        timers.delete(id); status();\n        if (eggKilled()) return;\n        const info = AEH.getRoute(id);"),
 ('arm on route change', "        if (P.on) arm(info.id, DELAY_MS, 0);\n    });", "        if (P.on && !eggKilled()) arm(info.id, DELAY_MS, 0);\n    });"),
 ('status text', "txt = P.on ? 'Waiting for a route to be created or changed.' : 'Switched off.';", "txt = eggKilled() ? 'Off until you close this window.' : P.on ? 'Waiting for a route to be created or changed.' : 'Switched off.';"),
 ('play button', "        note = ''; clearTimer(lastId); play(info);\n    });", "        if (eggKilled()) { note = 'Off until you close this window.'; status(); return; }\n        note = ''; clearTimer(lastId); play(info);\n    });"),
 ('api', "isDying: () => !!(scene && (scene.kill || scene.hurry)),", "isDying: () => !!(scene && (scene.kill || scene.hurry)), isRunning: () => !!scene, isKilled: eggKilled,"),
])
