/* =====================================================================================================
   hobart-rampage/hobart-rampage.js  -  Andrew's Earth easter egg: HOBART RAMPAGE
   Zog the dragon, a witch, the Gruffalo and a stickman flatten the buildings that are ALREADY loaded in the app.
   They walk on the app's terrain and damage the buildings through Earth3D.buildings (damage level 1 then 2), in the 3D view
   (three.js group added with Earth3D.overlay) and in the 2D Leaflet view (a canvas over the map). Nothing here asks for data:
   it uses the .osm.pbf buildings and .hgt terrain you have loaded under Settings > Imported data.
   The simulation is hobart-rampage/rampage-sim.js (loaded with this file, but only started by Launch). The four character
   models are hobart-rampage/models/*.glb (about 19 MB, fetched at Launch only, not embedded in the single-file page).
   Settings: localStorage "ae.rampage.*". Needs window.AE_EGG_HOST.
   ===================================================================================================== */
(function () {
    'use strict';
    const AEH = window.AE_EGG_HOST;
    if (!AEH) return;
    const mapArea = AEH.mapAreaEl;
    const KEY = 'ae.rampage.';
    const get = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    const put = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* storage blocked: keep going */ } };
    const BASE = window.AE_RAMPAGE_BASE || 'hobart-rampage/';                      // folder that holds models/ (and rampage-sim.js when not embedded)
    const GLTF_URLS = [window.AE_GLTF_URL, 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/examples/js/loaders/GLTFLoader.js', 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js', 'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js'].filter(Boolean);

    /* ---------- the settings the panel offers (the same keys the simulation uses) ---------- */
    const SC = {"groups":[["Destruction",[{"k":"detail","t":"sel","l":"Detail","min":null,"max":null,"step":null,"o":["low","medium","high"]},{"k":"chunkScale","t":"rng","l":"Debris size","min":0.4,"max":2.5,"step":0.05,"o":null},{"k":"impulse","t":"rng","l":"Debris throw","min":0,"max":2.5,"step":0.05,"o":null},{"k":"dust","t":"rng","l":"Dust amount","min":0,"max":2.5,"step":0.05,"o":null},{"k":"fireAmt","t":"rng","l":"Fire amount","min":0,"max":2.5,"step":0.05,"o":null},{"k":"collapseT","t":"rng","l":"Collapse time","min":0.4,"max":2.5,"step":0.05,"o":null},{"k":"glass","t":"chk","l":"Glass shards","min":null,"max":null,"step":null,"o":null},{"k":"chain","t":"chk","l":"Domino collapses","min":null,"max":null,"step":null,"o":null}]],["Monster",[{"k":"mH","t":"rng","l":"Height (m)","min":20,"max":220,"step":1,"o":null},{"k":"mSpeed","t":"rng","l":"Walk speed m/s","min":4,"max":60,"step":1,"o":null},{"k":"strategy","t":"sel","l":"Target","min":null,"max":null,"step":null,"o":["nearest","towers","random"]},{"k":"trample","t":"chk","l":"Trample as it walks","min":null,"max":null,"step":null,"o":null},{"k":"aStomp","t":"chk","l":"Stomp","min":null,"max":null,"step":null,"o":null},{"k":"aSwipe","t":"chk","l":"Arm swipe","min":null,"max":null,"step":null,"o":null},{"k":"aTail","t":"chk","l":"Tail spin","min":null,"max":null,"step":null,"o":null},{"k":"aFire","t":"chk","l":"Fire breath","min":null,"max":null,"step":null,"o":null},{"k":"atkRate","t":"rng","l":"Attack rate","min":0.3,"max":3,"step":0.1,"o":null},{"k":"autoRestart","t":"chk","l":"Auto-restart city","min":null,"max":null,"step":null,"o":null}]],["Witch",[{"k":"witch","t":"chk","l":"Witch in the scene","min":null,"max":null,"step":null,"o":null},{"k":"wH","t":"rng","l":"Height (m)","min":8,"max":120,"step":1,"o":null},{"k":"wSpeed","t":"rng","l":"Walk speed m/s","min":2,"max":40,"step":1,"o":null},{"k":"wRange","t":"rng","l":"Spell range (x her height)","min":2,"max":10,"step":0.5,"o":null},{"k":"wRate","t":"rng","l":"Spell rate","min":0.3,"max":3,"step":0.1,"o":null},{"k":"wBlast","t":"rng","l":"Blast size","min":0.4,"max":2.5,"step":0.05,"o":null},{"k":"wBall","t":"chk","l":"Fireball spell","min":null,"max":null,"step":null,"o":null},{"k":"wRain","t":"chk","l":"Fire rain spell","min":null,"max":null,"step":null,"o":null},{"k":"wTrample","t":"chk","l":"Tramples as she walks","min":null,"max":null,"step":null,"o":null}]],["Gruffalo",[{"k":"gruff","t":"chk","l":"Gruffalo in the scene","min":null,"max":null,"step":null,"o":null},{"k":"gH","t":"rng","l":"Height (m)","min":8,"max":140,"step":1,"o":null},{"k":"gSpeed","t":"rng","l":"Walk speed m/s","min":2,"max":40,"step":1,"o":null},{"k":"gRange","t":"rng","l":"Prickle range (x his height)","min":2,"max":10,"step":0.5,"o":null},{"k":"gRate","t":"rng","l":"Attack rate","min":0.3,"max":3,"step":0.1,"o":null},{"k":"gBlast","t":"rng","l":"Slam / ram size","min":0.4,"max":2.5,"step":0.05,"o":null},{"k":"gPrickle","t":"chk","l":"Poison prickle volley","min":null,"max":null,"step":null,"o":null},{"k":"gSlam","t":"chk","l":"Claw slam","min":null,"max":null,"step":null,"o":null},{"k":"gCharge","t":"chk","l":"Tusk charge","min":null,"max":null,"step":null,"o":null},{"k":"gTrample","t":"chk","l":"Tramples as he walks","min":null,"max":null,"step":null,"o":null}]],["Stickman",[{"k":"stick","t":"chk","l":"Stickman in the scene","min":null,"max":null,"step":null,"o":null},{"k":"kH","t":"rng","l":"Height (m)","min":8,"max":140,"step":1,"o":null},{"k":"kSpeed","t":"rng","l":"Walk speed m/s","min":2,"max":40,"step":1,"o":null},{"k":"kRange","t":"rng","l":"Laser range (x his height)","min":2,"max":10,"step":0.5,"o":null},{"k":"kRate","t":"rng","l":"Laser rate","min":0.3,"max":3,"step":0.1,"o":null},{"k":"kBeam","t":"rng","l":"Beam width","min":0.3,"max":3,"step":0.1,"o":null},{"k":"kLaser","t":"chk","l":"Eye lasers","min":null,"max":null,"step":null,"o":null},{"k":"kTrample","t":"chk","l":"Tramples as he walks","min":null,"max":null,"step":null,"o":null}]],["Speed",[{"k":"simSpeed","t":"rng","l":"Sim speed","min":0.1,"max":2,"step":0.05,"o":null}]],["Look",[{"k":"tod","t":"sel","l":"Time of day","min":null,"max":null,"step":null,"o":["off","dawn","day","sunset","dusk","night"]},{"k":"bloom","t":"chk","l":"Glow (bloom)","min":null,"max":null,"step":null,"o":null},{"k":"bloomStr","t":"rng","l":"Glow strength","min":0,"max":2,"step":0.05,"o":null},{"k":"fogD","t":"rng","l":"Haze","min":0,"max":3,"step":0.1,"o":null},{"k":"streets","t":"chk","l":"Streets","min":null,"max":null,"step":null,"o":null},{"k":"streetLights","t":"chk","l":"Street lights","min":null,"max":null,"step":null,"o":null}]],["Sound",[{"k":"sound","t":"chk","l":"Sound effects","min":null,"max":null,"step":null,"o":null},{"k":"volume","t":"rng","l":"Volume","min":0,"max":1,"step":0.05,"o":null}]]],"defaults":{"zog":true,"tod":"sunset","sunElev":7,"sunAz":262,"basemap":"satellite","shadows":"2048","bloom":true,"bloomStr":0.6,"exposure":1,"fogD":1,"pr":"1.5","skyClouds":0.7,"detail":"medium","chunkScale":1,"dust":1,"fireAmt":1,"collapseT":1,"glass":true,"chain":true,"slowmo":true,"impulse":1,"mH":40,"mSpeed":16,"streets":true,"streetLights":true,"traffic":false,"people":false,"emergency":false,"trees":true,"water":true,"seaLvl":-0.05,"boats":true,"landmarks":true,"sound":false,"volume":0.7,"autoPerf":true,"trafficAmt":1,"peopleAmt":1,"agentReact":true,"monReact":true,"strategy":"nearest","auto":true,"aStomp":true,"aTail":true,"aSwipe":true,"aFire":true,"trample":true,"atkRate":1.6,"cam":"free","chaseD":2.3,"chaseH":0.5,"fov":50,"shake":1,"orbitSpd":0.12,"shotLen":8,"followFree":true,"simSpeed":1,"autoRestart":true,"witch":true,"wH":24,"wSpeed":9,"wRange":5,"wRate":1,"wBlast":1,"wBall":true,"wRain":true,"wTrample":true,"focus":"dragon","gruff":true,"gH":30,"gSpeed":10,"gRange":6,"gRate":1,"gBlast":1,"gPrickle":true,"gSlam":true,"gCharge":true,"gTrample":true,"stick":true,"kH":28,"kSpeed":12,"kRange":5,"kRate":1,"kBeam":1,"kLaser":true,"kTrample":true}};
    const fieldsOf = (...names) => { const out = []; for (const [n, defs] of SC.groups) if (names.includes(n)) out.push(...defs); return out; };
    const find = (k) => { for (const [, defs] of SC.groups) for (const f of defs) if (f.k === k) return f; return null; };

    /* ---------- state kept by the egg (only what the person changed is stored) ---------- */
    const vals = get('vals', {});
    const cur = (k) => (k in vals ? vals[k] : SC.defaults[k]);
    const ui = Object.assign({ mayhem: 1, restore: true }, get('ui', {}));
    let SIM = null;                                    // window.RampageSim once loaded

    const css = document.createElement('style');
    css.textContent = `
.editor-panel.hr-panel{z-index:1601;transition:transform .3s cubic-bezier(.4,0,.2,1),visibility 0s linear .3s;visibility:hidden}
.editor-panel.hr-panel.open{visibility:visible;transition:transform .3s cubic-bezier(.4,0,.2,1),visibility 0s}
.hr-panel .editor-panel-body{padding-bottom:84px}
.hr-panel input[type=range]{accent-color:var(--accent)}
.hr-sw{cursor:pointer}.hr-sw.on{background:var(--accent-fill);border-color:var(--accent)}.hr-sw.on::after{left:16px}
.hr-sw:focus-visible,.hr-panel :focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.hr-page[hidden]{display:none}
.hr-crumb{display:flex;align-items:center;gap:8px;margin:0 0 10px;min-height:40px}
.hr-back{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;border-radius:8px;cursor:pointer;color:var(--text-2);border:1px solid var(--border)}
.hr-back:hover,.hr-back:focus-visible{border-color:var(--border-hi);color:var(--text);outline:none}
.hr-crumb h3{margin:0;font-size:14px;font-weight:700;color:var(--text);letter-spacing:.01em}
.hr-crumb small{display:block;color:var(--text-3);font-weight:500;font-size:11px}
.hr-score{border:1px solid var(--border);background:var(--surface-2);border-radius:10px;padding:10px 12px;margin:0 0 12px}
.hr-score b{font-size:20px;color:var(--text);font-variant-numeric:tabular-nums}
.hr-score span{color:var(--text-3);font-size:12px}
.hr-bar{height:5px;border-radius:3px;background:var(--border);margin-top:8px;overflow:hidden}
.hr-bar i{display:block;height:100%;width:0;background:var(--accent);transition:width .25s}
.hr-sec{margin:16px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text-3)}
.hr-list{border:1px solid var(--border);border-radius:10px;overflow:hidden;background:var(--surface)}
.hr-row{display:flex;align-items:center;gap:10px;min-height:48px;padding:6px 12px;cursor:pointer;border-top:1px solid var(--border);color:var(--text)}
.hr-row:first-child{border-top:0}
.hr-row:hover,.hr-row:focus-visible{background:var(--surface-2);outline:none}
.hr-row>i:first-child{width:22px;text-align:center;color:var(--accent)}
.hr-row .hr-t{flex:1;min-width:0;display:flex;flex-direction:column}
.hr-row .hr-t b{font-size:13px;font-weight:600}
.hr-row .hr-t small{font-size:11px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hr-row .hr-go{color:var(--text-3);font-size:11px}
.hr-cast{display:flex;align-items:center;border-top:1px solid var(--border)}
.hr-cast:first-child{border-top:0}
.hr-cast .hr-row{flex:1;border-top:0}
.hr-cast .toggle-switch{margin:0 12px 0 0}
.hr-note{color:var(--text-3);font-size:12px;margin:8px 0}
.hr-link{display:inline-block;margin-top:14px;color:var(--text-2);font-size:12px;text-decoration:underline;cursor:pointer;min-height:40px;line-height:40px}
.hr-link:hover,.hr-link:focus-visible{color:var(--text);outline:none}
.hr-panel .editor-field input[type=number],.hr-panel .editor-field select{width:100%}
@media (max-width:640px){.hr-row{min-height:52px}}
`;
    document.head.appendChild(css);
    /* ---------- tiny DOM helpers ---------- */
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const decimals = (step) => { const s = String(step || 1); return s.indexOf('.') < 0 ? 0 : s.length - s.indexOf('.') - 1; };
    const fmt = (v, step) => (+v).toFixed(decimals(step));
    let uid = 0;
    const ctrls = {};                                  // key -> { sync() }
    function change(k, v) { vals[k] = v; put('vals', vals); if (SIM && SIM.isStarted()) SIM.set(k, v); refreshSummaries(); }
    function control(f) {
        const id = 'hr-c' + (++uid), wrap = document.createElement('div');
        if (f.t === 'rng') {
            wrap.className = 'editor-field';
            wrap.innerHTML = '<label for="' + id + '">' + esc(f.l) + '</label><div class="editor-value-row"><input type="range" id="' + id + '" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '"><span class="val"></span></div>';
            const inp = wrap.querySelector('input'), val = wrap.querySelector('.val');
            const sync = () => { inp.value = cur(f.k); val.textContent = fmt(inp.value, f.step); };
            inp.addEventListener('input', () => { val.textContent = fmt(inp.value, f.step); change(f.k, +inp.value); });
            ctrls[f.k] = { sync }; sync();
        } else if (f.t === 'sel') {
            wrap.className = 'editor-field';
            wrap.innerHTML = '<label for="' + id + '">' + esc(f.l) + '</label><select id="' + id + '">' + f.o.map((o) => { const a = Array.isArray(o) ? o : [o, o]; return '<option value="' + esc(a[0]) + '">' + esc(a[1]) + '</option>'; }).join('') + '</select>';
            const sel = wrap.querySelector('select');
            const sync = () => { sel.value = String(cur(f.k)); };
            sel.addEventListener('change', () => change(f.k, sel.value));
            ctrls[f.k] = { sync }; sync();
        } else {
            wrap.className = 'toggle-row';
            wrap.innerHTML = '<span>' + esc(f.l) + '</span><span class="toggle-switch hr-sw" role="switch" tabindex="0" aria-label="' + esc(f.l) + '"></span>';
            const sw = wrap.querySelector('.hr-sw');
            const sync = () => { const on = !!cur(f.k); sw.classList.toggle('on', on); wrap.classList.toggle('active', on); sw.setAttribute('aria-checked', on); };
            const flip = () => { change(f.k, !cur(f.k)); sync(); };
            wrap.addEventListener('click', flip); sw.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } });
            ctrls[f.k] = { sync }; sync();
        }
        return wrap;
    }

    /* ---------- panel: a home page plus nested pages, all inside one .editor-panel-body ---------- */
    const panel = document.createElement('div');
    panel.className = 'editor-panel egg-slot hr-panel'; panel.id = 'rampage-panel';
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Hobart Rampage');
    panel.innerHTML = '<div class="editor-panel-header"><div class="editor-panel-title">Hobart Rampage<small>Easter egg · Alt+Shift+H to close</small></div>'
        + '<button type="button" class="editor-panel-close" aria-label="Close (Esc)" title="Close (Esc)"><i class="fas fa-xmark"></i></button></div>'
        + '<div class="editor-panel-body"><div class="hr-pages"></div><div class="editor-hint" id="hr-status" role="status"></div></div>';
    mapArea.appendChild(panel);
    const pagesEl = panel.querySelector('.hr-pages'), statEl = panel.querySelector('#hr-status');
    const status = (s) => { statEl.textContent = s; };
    panel.querySelector('.editor-panel-close').addEventListener('click', () => close());

    const pages = {};                                   // id -> element
    const summaries = [];                               // [{el, fn}] small grey lines under menu rows
    function refreshSummaries() { for (const s of summaries) { try { s.el.textContent = s.fn(); } catch (e) { /* ignore */ } } }
    let current = 'home';
    function show(id) {
        current = id;
        for (const k in pages) pages[k].hidden = k !== id;
        const h = pages[id].querySelector('.hr-h'); if (h) h.focus({ preventScroll: true });
        panel.querySelector('.editor-panel-body').scrollTop = 0;
    }
    const activate = (el, fn) => { el.addEventListener('click', fn); el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }); };
    function navRow(icon, title, to, sum) {
        const r = document.createElement('div'); r.className = 'hr-row'; r.setAttribute('role', 'menuitem'); r.tabIndex = 0;
        r.innerHTML = '<i class="fas ' + icon + '"></i><span class="hr-t"><b>' + esc(title) + '</b><small></small></span><i class="fas fa-chevron-right hr-go"></i>';
        if (sum) summaries.push({ el: r.querySelector('small'), fn: sum });
        activate(r, () => show(to)); return r;
    }
    function newPage(id, title, sub, back) {
        const p = document.createElement('section'); p.className = 'hr-page'; p.hidden = true; p.dataset.page = id;
        const crumb = document.createElement('div'); crumb.className = 'hr-crumb';
        if (back) {
            const b = document.createElement('div'); b.className = 'hr-back'; b.setAttribute('role', 'button'); b.tabIndex = 0; b.setAttribute('aria-label', 'Back'); b.innerHTML = '<i class="fas fa-chevron-left"></i>';
            activate(b, () => show(back)); crumb.appendChild(b);
        }
        const h = document.createElement('h3'); h.className = 'hr-h'; h.tabIndex = -1; h.innerHTML = esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '');
        crumb.appendChild(h); p.appendChild(crumb); pagesEl.appendChild(p); pages[id] = p; return p;
    }
    const section = (p, t) => { const s = document.createElement('div'); s.className = 'hr-sec'; s.textContent = t; p.appendChild(s); };
    function resetLink(p, keys) {
        const a = document.createElement('div'); a.className = 'hr-link'; a.setAttribute('role', 'button'); a.tabIndex = 0; a.textContent = 'Reset this page to defaults';
        activate(a, () => { for (const k of keys) { delete vals[k]; if (ctrls[k]) ctrls[k].sync(); if (SIM && SIM.isStarted()) SIM.set(k, SC.defaults[k]); } put('vals', vals); refreshSummaries(); });
        p.appendChild(a);
    }
    function fieldPage(id, title, sub, groupNames) {
        const p = newPage(id, title, sub, 'home'), fs = fieldsOf(...groupNames);
        for (const f of fs) p.appendChild(control(f));
        resetLink(p, fs.map((f) => f.k)); return p;
    }

    /* ----- HOME ----- */
    const home = newPage('home', 'Rampage', 'Press Launch to start', null);
    home.innerHTML += '<p class="editor-hint">Zog the dragon, a witch, the Gruffalo and a stickman flatten the buildings you already have loaded, in the 2D or the 3D view. Pick who joins in and how wild it gets, then press Launch. Everything below can be changed while it runs.</p>'
        + '<div class="hr-score" aria-live="off"><b id="hr-d">0</b> <span>of <span id="hr-t">0</span> destroyed</span><span id="hr-f" style="float:right"></span><div class="hr-bar"><i id="hr-b"></i></div></div>';
    const hd = home.querySelector('#hr-d'), ht = home.querySelector('#hr-t'), hf = home.querySelector('#hr-f'), hb = home.querySelector('#hr-b');

    /* ---------- where to start: major centres that have buildings loaded ---------- */
    const CENTRES = [['Hobart CBD', -42.8821, 147.3272], ['Glenorchy', -42.8316, 147.2740], ['Bellerive', -42.8774, 147.3706], ['Kingston', -42.9766, 147.3087], ['Sorell', -42.7830, 147.5622], ['New Norfolk', -42.7800, 147.0600],
        ['Launceston', -41.4332, 147.1441], ['Devonport', -41.1801, 146.3466], ['Burnie', -41.0545, 145.9036], ['Ulverstone', -41.1590, 146.1730],
        ['Melbourne CBD', -37.8136, 144.9631], ['Sydney CBD', -33.8688, 151.2093], ['Brisbane CBD', -27.4698, 153.0251], ['Adelaide CBD', -34.9285, 138.6007], ['Perth CBD', -31.9523, 115.8613], ['Canberra', -35.2809, 149.1300]];
    let centres = [], centresKey = '';
    function scanCentres() {
        const E3 = window.Earth3D; if (!E3 || !E3.buildings || !E3.buildings.count) return [];
        const n = E3.buildings.count(); if (!n) { centresKey = ''; return (centres = []); }
        if (centresKey === String(n)) return centres; centresKey = String(n); const out = [];
        for (const [name, la, lo] of CENTRES) { let k = 0; try { k = E3.buildings.near(la, lo, 800).length; } catch (e) { /* ignore */ } if (k >= 8) out.push({ name, ll: [la, lo], n: k }); }
        let bb = null; try { bb = E3.osmInfo && E3.osmInfo().bbox; } catch (e) { /* ignore */ }      // the busiest part of what is loaded
        if (bb) { let best = null; const N = 9; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const la = bb.la0 + (bb.la1 - bb.la0) * (i + .5) / N, lo = bb.lo0 + (bb.lo1 - bb.lo0) * (j + .5) / N; let k = 0; try { k = E3.buildings.near(la, lo, 500).length; } catch (e) { /* ignore */ } if (k >= 5 && (!best || k > best.n)) best = { ll: [la, lo], n: k }; }
            if (best && !out.some(c => Math.hypot((c.ll[0] - best.ll[0]) * 111, (c.ll[1] - best.ll[1]) * 82) < 2)) out.push({ name: 'Busiest area loaded', ll: best.ll, n: best.n, dense: true }); }
        return (centres = out);
    }
    const centreBox = document.createElement('div'); centreBox.className = 'hr-list'; centreBox.setAttribute('role', 'menu'); centreBox.setAttribute('aria-label', 'Start in');
    function renderCentres() {
        scanCentres(); centreBox.textContent = '';
        if (!centres.length) { const r = document.createElement('div'); r.className = 'hr-note'; r.style.padding = '8px 12px'; r.textContent = 'No buildings loaded yet: import an .osm.pbf file (Settings > Imported data).'; centreBox.appendChild(r); return; }
        for (const c of centres) {
            const r = document.createElement('div'); r.className = 'hr-row'; r.setAttribute('role', 'menuitem'); r.tabIndex = 0;
            r.innerHTML = '<i class="fas ' + (c.dense ? 'fa-fire' : 'fa-city') + '"></i><span class="hr-t"><b>' + esc(c.name) + '</b><small>' + c.n.toLocaleString() + ' buildings within reach</small></span><i class="fas fa-play hr-go"></i>';
            activate(r, () => launchAt(c)); centreBox.appendChild(r);
        }
    }
    section(home, 'Start in');
    home.appendChild(centreBox);
    const cHint = document.createElement('p'); cHint.className = 'hr-note'; cHint.textContent = 'Tap a place to fly there and start. Launch with no choice starts in the biggest centre that has buildings loaded.'; home.appendChild(cHint);
    section(home, 'The cast');
    const castList = document.createElement('div'); castList.className = 'hr-list'; castList.setAttribute('role', 'menu'); castList.setAttribute('aria-label', 'The cast');
    const CAST = [
        ['fa-dragon', 'Zog the dragon', 'zog', 'zog', () => 'Fire breath, stomps, tail · ' + cur('mH') + ' m'],
        ['fa-hat-wizard', 'The witch', 'witch', 'witch', () => 'Fireballs and fire rain · ' + cur('wH') + ' m'],
        ['fa-paw', 'The Gruffalo', 'gruff', 'gruff', () => 'Poison prickles, slam, charge · ' + cur('gH') + ' m'],
        ['fa-user', 'The stickman', 'stick', 'stick', () => 'Eye lasers · ' + cur('kH') + ' m']
    ];
    for (const [icon, name, to, key, sum] of CAST) {
        const row = document.createElement('div'); row.className = 'hr-cast';
        const nav = navRow(icon, name, to, sum); row.appendChild(nav);
        if (key) {
            const t = document.createElement('span'); t.className = 'toggle-switch hr-sw'; t.title = name + ' in the scene'; t.setAttribute('role', 'switch'); t.tabIndex = 0; t.setAttribute('aria-label', name + ' in the scene');
            ctrls[key] = { sync: () => { const on = !!cur(key); t.classList.toggle('on', on); t.setAttribute('aria-checked', on); } }; ctrls[key].sync();
            const flip = () => { change(key, !cur(key)); ctrls[key].sync(); };
            t.addEventListener('click', (e) => { e.stopPropagation(); flip(); }); t.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } }); row.appendChild(t);
        }
        castList.appendChild(row);
    }
    home.appendChild(castList);
    const castHint = document.createElement('p'); castHint.className = 'hr-note'; castHint.textContent = 'Switches put each one in or out of the scene. Tap a name for its powers.'; home.appendChild(castHint);

    section(home, 'How wild');
    const mayhem = document.createElement('div'); mayhem.className = 'editor-field';
    mayhem.innerHTML = '<label for="hr-may">Mayhem</label><div class="editor-value-row"><input type="range" id="hr-may" min="0.25" max="3" step="0.05"><span class="val"></span></div><div class="editor-hint">Scales how often everyone attacks. Fine-tune each one on their page.</div>';
    const mayIn = mayhem.querySelector('input'), mayVal = mayhem.querySelector('.val');
    mayIn.value = ui.mayhem; mayVal.textContent = '×' + (+ui.mayhem).toFixed(2);
    const RATE_KEYS = ['atkRate', 'wRate', 'gRate', 'kRate'];
    function applyMayhem(m) {
        for (const k of RATE_KEYS) { const f = find(k); if (!f) continue; const v = Math.min(f.max, Math.max(f.min, Math.round((SC.defaults[k] * m) / f.step) * f.step)); vals[k] = +v.toFixed(3); if (ctrls[k]) ctrls[k].sync(); if (SIM && SIM.isStarted()) SIM.set(k, vals[k]); }
        put('vals', vals);
    }
    mayIn.addEventListener('input', () => { ui.mayhem = +mayIn.value; mayVal.textContent = '×' + ui.mayhem.toFixed(2); put('ui', ui); applyMayhem(ui.mayhem); });
    home.appendChild(mayhem);

    const camHint = document.createElement('p'); camHint.className = 'hr-note'; camHint.textContent = 'Camera: press Alt+Shift+V to follow Zog, the witch, the Gruffalo or the stickman, in 2D or 3D.'; home.appendChild(camHint);
    const rest = document.createElement('div'); rest.className = 'toggle-row';
    rest.innerHTML = '<span>Rebuild the buildings when stopped</span><span class="toggle-switch hr-sw" role="switch" tabindex="0" aria-label="Rebuild the buildings when stopped"></span>';
    const restSw = rest.querySelector('.hr-sw');
    const restSync = () => { restSw.classList.toggle('on', !!ui.restore); rest.classList.toggle('active', !!ui.restore); restSw.setAttribute('aria-checked', !!ui.restore); }; restSync();
    const restFlip = () => { ui.restore = !ui.restore; put('ui', ui); if (SIM) SIM.setRestore(ui.restore); restSync(); };
    rest.addEventListener('click', restFlip); restSw.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); restFlip(); } });
    home.appendChild(rest);

    const act = document.createElement('div'); act.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 0';
    for (const [lbl, fn] of [['Reset city', () => SIM && SIM.isStarted() && SIM.reset()], ['New targets', () => SIM && SIM.isStarted() && SIM.retarget()], ['Pause', null]]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-secondary'; b.textContent = lbl;
        if (fn) b.addEventListener('click', fn); else { b.id = 'hr-pause'; b.addEventListener('click', () => { if (!SIM || !SIM.isStarted()) return; paused = SIM.pause(); b.textContent = paused ? 'Resume' : 'Pause'; }); }
        act.appendChild(b);
    }
    home.appendChild(act);

    section(home, 'More controls');
    const menu = document.createElement('div'); menu.className = 'hr-list'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'More controls');
    menu.appendChild(navRow('fa-bomb', 'Destruction and physics', 'destroy', () => 'Detail ' + cur('detail') + ' · fire ×' + cur('fireAmt') + ' · ' + (cur('chain') ? 'dominoes on' : 'dominoes off')));
    menu.appendChild(navRow('fa-sun', 'Look', 'look', () => (cur('tod') === 'off' ? 'App default' : cur('tod')) + (cur('tod') !== 'off' && cur('bloom') ? ' · glow' : '')));
    menu.appendChild(navRow('fa-volume-high', 'Sound', 'sound', () => (cur('sound') ? 'On · ' + Math.round((cur('volume') || 0) * 100) + '%' : 'Off')));
    menu.appendChild(navRow('fa-gauge-high', 'Speed', 'camera', () => 'Time ×' + cur('simSpeed')));
    menu.appendChild(navRow('fa-circle-info', 'How it works', 'about', () => 'Uses the buildings and terrain you loaded'));
    home.appendChild(menu);

    fieldPage('zog', 'Zog the dragon', 'Height, speed and fire', ['Monster']);
    fieldPage('witch', 'The witch', 'Fireball and fire rain', ['Witch']);
    fieldPage('gruff', 'The Gruffalo', 'Prickles, claws and tusks', ['Gruffalo']);
    fieldPage('stick', 'The stickman', 'Laser eyes', ['Stickman']);
    fieldPage('destroy', 'Destruction and physics', 'Debris, fire and collapse', ['Destruction']);
    fieldPage('look', 'Look', 'Time of day, glow and haze', ['Look']);
    fieldPage('sound', 'Sound', 'Procedural sound effects: stomps, roars, spells, collapses', ['Sound']);
    fieldPage('camera', 'Speed', 'How fast time runs', ['Speed']);
    const ab = newPage('about', 'How it works', 'Nothing to load', 'home');
    ab.innerHTML += '<div class="hr-note"><b>Buildings and ground</b>: the buildings from the .osm.pbf you imported and the terrain from your .hgt tiles. Launch flies to the biggest centre that has buildings loaded (or the one you tap in Start in).<br><b>Damage</b>: a building that starts to fall is drawn as damaged, then as a ruin, in the 3D view (Settings &gt; 3D). Dust, fire and debris are drawn on top. <b>Rebuild the buildings when stopped</b> puts them back.<br><b>2D</b>: the cast show as coloured discs (Z, W, G, S) and building footprints turn red, then dark, as they fall. Switch to 3D at any time: the same run carries on.<br><b>Camera</b>: the egg camera (Alt+Shift+V) can also follow any of the four.</div>';
    show('home'); refreshSummaries();

    /* ---------- panel open / close ---------- */
    let opener = null, paused = false;
    const isOpen = () => panel.classList.contains('open');
    function open() {
        if (isOpen()) return;
        opener = document.activeElement;
        try { AEH.closeEditorPanel && AEH.closeEditorPanel(); } catch (e) { /* ignore */ }
        panel.classList.add('open'); AEH.syncDock && AEH.syncDock();
        renderCentres(); status(running ? 'Running' : 'Ready: pick a place or press Launch');
    }
    function close() {
        if (!isOpen()) return;
        panel.classList.remove('open'); AEH.syncDock && AEH.syncDock();
        try { opener && opener.focus && opener.focus(); } catch (e) { /* ignore */ }
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });

    /* ---------- launch / stop ---------- */
    let running = false, token = 0, timer = 0;
    const loadScript = (url) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('could not load ' + url)); }; document.head.appendChild(s); });
    async function ensureLibs() {
        const E3 = window.Earth3D;
        if (!E3 || !E3.buildings) throw new Error('The 3D module is not available');
        if (!window.THREE) { const was3 = E3.isOn && E3.isOn(); await E3.enter(); if (!was3) { try { await E3.leave(); } catch (e) { /* ignore */ } } }      // opening 3D once loads three.js
        if (!window.THREE) throw new Error('three.js did not load (needs internet the first time)');
        if (!window.THREE.GLTFLoader) { let err = null; for (const u of GLTF_URLS) { try { await loadScript(u); if (window.THREE.GLTFLoader) break; } catch (e) { err = e; } } if (!window.THREE.GLTFLoader) throw err || new Error('GLTFLoader did not load'); }
        if (!window.RampageSimInit) await loadScript(BASE + 'rampage-sim.js');
        SIM = window.RampageSimInit();
    }
    function showStats(m) {
        hd.textContent = (m.destroyed || 0).toLocaleString(); ht.textContent = (m.total || 0).toLocaleString();
        hf.textContent = m.fps ? m.fps + ' fps' : ''; hb.style.width = (m.total ? Math.min(100, m.destroyed / m.total * 100) : 0) + '%';
        if (running && m.started) status(m.over ? 'All flattened. Press Reset city to go again' : (m.paused ? 'Paused' : 'Running · ' + (m.destroyed || 0).toLocaleString() + ' of ' + (m.total || 0).toLocaleString() + ' destroyed'));
    }
    const fail = (msg) => { stop(); status(msg); try { AEH.showToast(msg, 'fa-triangle-exclamation'); } catch (e) { /* ignore */ } };
    const launchAt = (c) => { if (running) stop(); return launch(c); };
    // goTo can return while the flight is still going: wait (up to 12 s) until the view is over the target
    async function arrived(ll, my) {
        const m2 = (la, lo) => Math.hypot((la - ll[0]) * 111000, (lo - ll[1]) * 82000);
        for (let i = 0; i < 120 && my === token; i++) {
            const E3 = window.Earth3D; let ok;
            if (E3 && E3.mode && E3.mode() === 'free' && E3.cam) { const g = E3.cam.get(); ok = m2(g.lat, g.lng) < 500 && g.range < 3000; }
            else { const c = AEH.map.getCenter(); ok = m2(c.lat, c.lng) < 300 && AEH.map.getZoom() >= 15; }
            if (ok) return; await new Promise(r => setTimeout(r, 100));
        }
    }
    async function launch(tgt) {
        if (running) return;
        running = true; paused = false; const my = ++token; open(); status('Starting…');
        const pb = panel.querySelector('#hr-pause'); if (pb) pb.textContent = 'Pause';
        try { AEH.loading.begin('Hobart Rampage', 'Finding your buildings…'); } catch (e) { /* ignore */ }
        try {
            const E3 = window.Earth3D;
            if (!E3 || !E3.buildings || !E3.buildings.count || !E3.buildings.count()) { running = false; try { AEH.loading.end(); } catch (e) { /* ignore */ } status('Load some buildings first: Settings > Imported data > Import an .osm.pbf file'); try { AEH.showToast('Rampage needs buildings: import an .osm.pbf file first', 'fa-circle-info'); } catch (e) { /* ignore */ } return; }
            scanCentres(); let ll;
            if (tgt && tgt.ll) ll = tgt.ll; else if (centres.length) ll = centres[0].ll;
            else { const c = AEH.map.getCenter(); ll = [c.lat, c.lng]; if (E3.buildings.near(ll[0], ll[1], 1500).length < 5) { const bb = E3.osmInfo && E3.osmInfo().bbox; if (bb) ll = [(bb.la0 + bb.la1) / 2, (bb.lo0 + bb.lo1) / 2]; } }
            try { AEH.loading.step('Flying there…', .05); } catch (e) { /* ignore */ }
            await AEH.goTo(ll, { zoom: 16, range: 700, pitch: 58, jump: true }); if (my !== token) return;
            await arrived(ll, my); if (my !== token) return;
            try { AEH.loading.step('Loading the cast…', .1); } catch (e) { /* ignore */ }
            await ensureLibs(); if (my !== token) return;
            await SIM.loadAll(BASE + 'models/', (m, p) => { try { AEH.loading.step(m, .1 + .75 * p); } catch (e) { /* ignore */ } }); if (my !== token) return;
            try { AEH.loading.step('Placing the cast…', .9); } catch (e) { /* ignore */ }
            const settings = Object.assign({}, SC.defaults, vals);
            const n = await SIM.start({ host: AEH, lat: ll[0], lng: ll[1], radius: 2200, maxN: 14000, settings, restoreOnStop: ui.restore, say: (s) => { if (running) status(s); }, over: () => { } });
            if (my !== token) { SIM.stop(); return; }
            try { AEH.loading.end(); } catch (e) { /* ignore */ }
            status('Running · ' + n.toLocaleString() + ' buildings in play');
            clearInterval(timer); timer = setInterval(() => { if (SIM && SIM.isStarted()) showStats(SIM.stats()); }, 500);
        } catch (err) {
            if (my !== token) return;
            const m = (err && err.message) || String(err);
            fail(m === 'NO_BUILDINGS' ? 'Load some buildings first (Settings > Imported data)' : m === 'NO_BUILDINGS_HERE' ? 'No buildings near the map centre: move the map to your buildings and launch again' : 'Could not start: ' + m);
            console.error('[rampage]', err);
        }
    }
    function stop() {
        token++; clearInterval(timer); timer = 0;
        try { AEH.loading.end(); } catch (e) { /* ignore */ }
        if (SIM && SIM.isStarted()) { try { SIM.stop(); } catch (e) { console.error(e); } }
        const was = running; running = false; hf.textContent = '';
        if (was) status('Stopped. Press Launch to run again');
    }

    window.HobartRampageEgg = {
        version: 3, open, close, isOpen, launch, stop, die: stop,
        isRunning: () => running,
        focusObjects: () => (SIM && SIM.isStarted() ? SIM.focusObjects() : []),
        debug: { page: () => current, sim: () => SIM, vals: () => Object.assign({}, vals) }
    };
})();
