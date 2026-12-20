/* =====================================================================================================
   hobart-rampage/hobart-rampage.js  -  Andrew's Earth easter egg: HOBART RAMPAGE
   Zog the dragon, the witch, the Gruffalo and the stickman rampage through a 3D city.
   Loaded only when launched. Needs window.AE_EGG_HOST. Settings: localStorage "ae.rampage.*".
   The 3D engine is a separate file (rampage-engine.html) shown in an iframe stage over the map and
   driven by postMessage, so Stop removes everything (canvas, audio, timers, listeners) in one step.
   Nothing is fetched or run until launch().
   ===================================================================================================== */
(function () {
    'use strict';
    const AEH = window.AE_EGG_HOST;
    if (!AEH) return;
    const mapArea = AEH.mapAreaEl;
    const KEY = 'ae.rampage.';
    const get = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    const put = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* storage blocked: keep going */ } };
    const HOBART = { lat: -42.8826, lng: 147.3297 };
    const ENGINE_URL = () => (window.AE_RAMPAGE_URL || 'hobart-rampage/rampage-engine.html') + '?embed=1';

    /* ---------- static copy of the engine's settings (so the panel works before the engine is loaded) ---------- */
    let SC = /*SCHEMA_JSON*/ null;
    const fieldsOf = (...names) => { const out = []; for (const [n, defs] of SC.groups) if (names.includes(n)) out.push(...defs); return out; };
    const find = (k) => { for (const [, defs] of SC.groups) for (const f of defs) if (f.k === k) return f; return null; };

    /* ---------- state kept by the egg (only what the person changed is stored) ---------- */
    const vals = get('vals', {});                      // overrides of engine settings
    const cur = (k) => (k in vals ? vals[k] : (SC.values && k in SC.values ? SC.values[k] : SC.defaults[k]));
    const city = Object.assign({ source: 'demo', preset: 'Hobart CBD', lat: -42.8826, lon: 147.3297, rad: 2000, max: 12000 }, get('city', {}));
    const ui = Object.assign({ mayhem: 1, hud: true, fps: false }, get('ui', {}));
    const files = { pbf: null, hgt: [] };

    /* ---------- CSS (prefix hr-) ---------- */
    const css = document.createElement('style');
    css.textContent = `
.hr-panel .editor-body{padding-bottom:84px}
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
.hr-stage{position:absolute;inset:0;z-index:450;background:#0b1220}
.hr-stage iframe{width:100%;height:100%;border:0;display:block;background:#0b1220}
@media (max-width:640px){.hr-row{min-height:52px}}
`;
    document.head.appendChild(css);

    /* ---------- tiny DOM helpers ---------- */
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const decimals = (step) => { const s = String(step || 1); return s.indexOf('.') < 0 ? 0 : s.length - s.indexOf('.') - 1; };
    const fmt = (v, step) => (+v).toFixed(decimals(step));
    let uid = 0;

    /* ---------- generic control factory: one function renders any engine setting ---------- */
    const ctrls = {};                                  // key -> { sync() }
    function send(msg) { if (frame && frame.contentWindow) { try { frame.contentWindow.postMessage(Object.assign({ hr: 1 }, msg), '*'); } catch (e) { /* ignore */ } } }
    function change(k, v) { vals[k] = v; put('vals', vals); send({ cmd: 'set', k, v }); refreshSummaries(); }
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
            wrap.innerHTML = '<span>' + esc(f.l) + '</span><label class="toggle-switch"><input type="checkbox" aria-label="' + esc(f.l) + '"><span></span></label>';
            const inp = wrap.querySelector('input');
            const sync = () => { inp.checked = !!cur(f.k); };
            inp.addEventListener('change', () => change(f.k, inp.checked));
            ctrls[f.k] = { sync }; sync();
        }
        return wrap;
    }

    /* ---------- panel: a home page plus nested pages, all inside one .editor-body ---------- */
    const panel = document.createElement('div');
    panel.className = 'editor-panel egg-slot hr-panel'; panel.id = 'rampage-panel';
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Hobart Rampage');
    panel.innerHTML = '<div class="editor-panel-header"><div class="editor-panel-title">Hobart Rampage<small>Easter egg · Alt+Shift+H to close</small></div>'
        + '<button type="button" class="editor-panel-close" aria-label="Close (Esc)" title="Close (Esc)"><i class="fas fa-xmark"></i></button></div>'
        + '<div class="editor-body"><div class="hr-pages"></div><div class="editor-hint" id="hr-status" role="status"></div></div>';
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
        panel.querySelector('.editor-body').scrollTop = 0;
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
        activate(a, () => { for (const k of keys) { delete vals[k]; if (ctrls[k]) ctrls[k].sync(); send({ cmd: 'set', k, v: SC.defaults[k] }); } put('vals', vals); refreshSummaries(); });
        p.appendChild(a);
    }
    function fieldPage(id, title, sub, groupNames) {
        const p = newPage(id, title, sub, 'home'), fs = fieldsOf(...groupNames);
        for (const f of fs) p.appendChild(control(f));
        resetLink(p, fs.map((f) => f.k)); return p;
    }

    /* ----- HOME ----- */
    const home = newPage('home', 'Rampage', 'Press Launch to start', null);
    home.innerHTML += '<p class="editor-hint">Zog the dragon, a witch, the Gruffalo and a stickman wreck the city on autopilot. Pick who joins in, how wild it gets, then press Launch. Everything below can be changed while it runs.</p>'
        + '<div class="hr-score" aria-live="off"><b id="hr-d">0</b> <span>of <span id="hr-t">0</span> destroyed</span><span id="hr-f" style="float:right"></span><div class="hr-bar"><i id="hr-b"></i></div></div>';
    const hd = home.querySelector('#hr-d'), ht = home.querySelector('#hr-t'), hf = home.querySelector('#hr-f'), hb = home.querySelector('#hr-b');

    section(home, 'The cast');
    const castList = document.createElement('div'); castList.className = 'hr-list'; castList.setAttribute('role', 'menu'); castList.setAttribute('aria-label', 'The cast');
    const CAST = [
        ['fa-dragon', 'Zog the dragon', 'zog', 'auto', () => 'Fire breath · ' + cur('mH') + ' m · ' + (cur('auto') ? 'autopilot' : 'manual'), 'Autopilot'],
        ['fa-hat-wizard', 'The witch', 'witch', 'witch', () => 'Fireballs and fire rain · ' + cur('wH') + ' m', null],
        ['fa-paw', 'The Gruffalo', 'gruff', 'gruff', () => 'Poison prickles, slam, charge · ' + cur('gH') + ' m', null],
        ['fa-user', 'The stickman', 'stick', 'stick', () => 'Eye lasers · ' + cur('kH') + ' m', null]
    ];
    for (const [icon, name, to, key, sum, label] of CAST) {
        const row = document.createElement('div'); row.className = 'hr-cast';
        const nav = navRow(icon, name, to, sum); row.appendChild(nav);
        const t = document.createElement('label'); t.className = 'toggle-switch'; t.title = label || (name + ' in the scene');
        t.innerHTML = '<input type="checkbox" aria-label="' + esc(label || (name + ' in the scene')) + '"><span></span>';
        const inp = t.querySelector('input'); ctrls[key] = { sync: () => { inp.checked = !!cur(key); } }; ctrls[key].sync();
        inp.addEventListener('change', () => change(key, inp.checked));
        t.addEventListener('click', (e) => e.stopPropagation()); row.appendChild(t); castList.appendChild(row);
    }
    home.appendChild(castList);
    const castHint = document.createElement('p'); castHint.className = 'hr-note'; castHint.textContent = 'Switches turn each one on or off (Zog’s switch is his autopilot). Tap a name for its powers.'; home.appendChild(castHint);

    section(home, 'How wild');
    const mayhem = document.createElement('div'); mayhem.className = 'editor-field';
    mayhem.innerHTML = '<label for="hr-may">Mayhem</label><div class="editor-value-row"><input type="range" id="hr-may" min="0.25" max="3" step="0.05"><span class="val"></span></div><div class="editor-hint">Scales how often everyone attacks. Fine-tune each one on their page.</div>';
    const mayIn = mayhem.querySelector('input'), mayVal = mayhem.querySelector('.val');
    mayIn.value = ui.mayhem; mayVal.textContent = '×' + (+ui.mayhem).toFixed(2);
    const RATE_KEYS = ['atkRate', 'wRate', 'gRate', 'kRate'];
    function applyMayhem(m) {
        for (const k of RATE_KEYS) { const f = find(k); if (!f) continue; const v = Math.min(f.max, Math.max(f.min, Math.round((SC.defaults[k] * m) / f.step) * f.step)); vals[k] = +v.toFixed(3); if (ctrls[k]) ctrls[k].sync(); send({ cmd: 'set', k, v: vals[k] }); }
        put('vals', vals);
    }
    mayIn.addEventListener('input', () => { ui.mayhem = +mayIn.value; mayVal.textContent = '×' + ui.mayhem.toFixed(2); put('ui', ui); applyMayhem(ui.mayhem); });
    home.appendChild(mayhem);

    section(home, 'Scene and camera');
    for (const k of ['tod', 'cam', 'focus']) { const f = find(k); if (f) { const c = control(f); home.appendChild(c); } }
    const sndF = find('sound'); if (sndF) home.appendChild(control(sndF));
    const hudRow = document.createElement('div'); hudRow.className = 'toggle-row';
    hudRow.innerHTML = '<span>Scoreboard on screen</span><label class="toggle-switch"><input type="checkbox" aria-label="Scoreboard on screen"><span></span></label>';
    const hudIn = hudRow.querySelector('input'); hudIn.checked = !!ui.hud;
    hudIn.addEventListener('change', () => { ui.hud = hudIn.checked; put('ui', ui); send({ cmd: 'ui', hud: ui.hud, fps: ui.fps }); });
    home.appendChild(hudRow);

    const act = document.createElement('div'); act.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 0';
    for (const [lbl, fn] of [['Reset city', () => send({ cmd: 'reset' })], ['New targets', () => send({ cmd: 'retarget' })], ['Pause', null]]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-secondary'; b.textContent = lbl;
        if (fn) b.addEventListener('click', fn); else { b.id = 'hr-pause'; b.addEventListener('click', () => { paused = !paused; send({ cmd: 'pause', v: paused }); b.textContent = paused ? 'Resume' : 'Pause'; }); }
        act.appendChild(b);
    }
    home.appendChild(act);

    section(home, 'More controls');
    const menu = document.createElement('div'); menu.className = 'hr-list'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'More controls');
    menu.appendChild(navRow('fa-map', 'City and data', 'city', () => (city.source === 'pbf' ? 'Your .osm.pbf' : 'Demo city') + ' · ' + city.preset + ' · ' + city.rad + ' m'));
    menu.appendChild(navRow('fa-bomb', 'Destruction and physics', 'destroy', () => 'Detail ' + cur('detail') + ' · fire ×' + cur('fireAmt') + ' · ' + (cur('chain') ? 'dominoes on' : 'dominoes off')));
    menu.appendChild(navRow('fa-globe', 'World and city life', 'world', () => [cur('traffic') && 'traffic', cur('people') && 'people', cur('water') && 'water', cur('trees') && 'trees'].filter(Boolean).join(', ') || 'all off'));
    menu.appendChild(navRow('fa-video', 'Camera and view', 'camera', () => 'Mode ' + cur('cam') + ' · follows ' + cur('focus')));
    menu.appendChild(navRow('fa-sliders', 'Look and quality', 'look', () => 'Shadows ' + cur('shadows') + ' · bloom ' + (cur('bloom') ? 'on' : 'off') + ' · ' + cur('tod')));
    menu.appendChild(navRow('fa-circle-info', 'Keys and about', 'about', () => 'Shortcuts when the scene has focus'));
    home.appendChild(menu);

    /* ----- ACTOR PAGES (generated from the engine's own groups) ----- */
    fieldPage('zog', 'Zog the dragon', 'Height, speed and fire', ['Monster']);
    fieldPage('witch', 'The witch', 'Fireball and fire rain', ['Witch']);
    fieldPage('gruff', 'The Gruffalo', 'Prickles, claws and tusks', ['Gruffalo']);
    fieldPage('stick', 'The stickman', 'Laser eyes', ['Stickman']);
    fieldPage('destroy', 'Destruction and physics', 'Debris, fire and collapse', ['Destruction']);
    fieldPage('world', 'World and city life', 'Traffic, people, water, sound', ['City life & world']);
    fieldPage('camera', 'Camera and view', 'Mode, distance and shake', ['Camera', 'Actors']);

    /* ----- LOOK AND QUALITY (presets first, then groups) ----- */
    const look = newPage('look', 'Look and quality', 'Lighting, shadows, performance', 'home');
    const pf = document.createElement('div'); pf.className = 'editor-field';
    pf.innerHTML = '<label for="hr-preset">Quality preset</label><select id="hr-preset"><option value="">Choose…</option>' + (SC.quality || []).map((n) => '<option>' + esc(n) + '</option>').join('') + '</select><div class="editor-hint">Presets change many settings at once.</div>';
    pf.querySelector('select').addEventListener('change', (e) => { if (e.target.value) { send({ cmd: 'preset', name: e.target.value }); status('Preset applied: ' + e.target.value); e.target.value = ''; } });
    look.appendChild(pf);
    const lookFields = fieldsOf('Scene', 'Performance').filter((f) => !['tod'].includes(f.k));
    for (const f of lookFields) look.appendChild(control(f));
    resetLink(look, lookFields.map((f) => f.k));

    /* ----- CITY AND DATA ----- */
    const cp = newPage('city', 'City and data', 'Where the buildings come from', 'home');
    cp.innerHTML += '<div class="editor-field"><label for="hr-src">City source</label><select id="hr-src"><option value="demo">Demo city (no file needed)</option><option value="pbf">Real buildings from a .osm.pbf file</option></select></div>'
        + '<div class="editor-field" id="hr-pbfrow"><label for="hr-pbf">OpenStreetMap extract (.osm.pbf)</label><input type="file" id="hr-pbf" accept=".pbf"><div class="editor-hint" id="hr-pbfn">A Tasmania extract is fine; only buildings near the centre are kept. Choose the file again each session.</div></div>'
        + '<div class="editor-field"><label for="hr-area">Area</label><select id="hr-area"></select></div>'
        + '<div class="editor-field"><label for="hr-lat">Centre latitude</label><input type="number" id="hr-lat" step="0.0001"></div>'
        + '<div class="editor-field"><label for="hr-lon">Centre longitude</label><input type="number" id="hr-lon" step="0.0001"></div>'
        + '<div class="editor-field"><label for="hr-rad">Radius (m)</label><input type="number" id="hr-rad" min="300" max="8000" step="100"></div>'
        + '<div class="editor-field"><label for="hr-max">Max buildings</label><input type="number" id="hr-max" min="500" max="30000" step="500"></div>'
        + '<div class="editor-field"><label for="hr-hgt">Elevation (.hgt, optional)</label><input type="file" id="hr-hgt" accept=".hgt" multiple><div class="editor-hint">Hobart is S43E147. Without it the city is flat.</div></div>'
        + '<p class="hr-note">City choices take effect on the next Launch. While running, use “Apply and relaunch”.</p>'
        + '<button type="button" class="btn btn-secondary" id="hr-relaunch">Apply and relaunch</button>';
    const $c = (id) => cp.querySelector('#' + id);
    const areaSel = $c('hr-area');
    for (const n of Object.keys(SC.presets)) areaSel.appendChild(new Option(n, n)); areaSel.appendChild(new Option('Custom', 'custom'));
    const syncCity = () => { $c('hr-src').value = city.source; areaSel.value = city.preset; $c('hr-lat').value = city.lat; $c('hr-lon').value = city.lon; $c('hr-rad').value = city.rad; $c('hr-max').value = city.max; $c('hr-pbfrow').style.display = city.source === 'pbf' ? '' : 'none'; };
    const saveCity = () => { put('city', city); refreshSummaries(); };
    $c('hr-src').addEventListener('change', (e) => { city.source = e.target.value; syncCity(); saveCity(); });
    areaSel.addEventListener('change', () => { city.preset = areaSel.value; const p = SC.presets[city.preset]; if (p) { city.lat = p[0]; city.lon = p[1]; city.rad = p[2]; } syncCity(); saveCity(); });
    for (const [id, k] of [['hr-lat', 'lat'], ['hr-lon', 'lon'], ['hr-rad', 'rad'], ['hr-max', 'max']]) $c(id).addEventListener('change', () => { city[k] = +$c(id).value; if (k === 'lat' || k === 'lon') { city.preset = 'custom'; } syncCity(); saveCity(); });
    $c('hr-pbf').addEventListener('change', (e) => { files.pbf = e.target.files[0] || null; $c('hr-pbfn').textContent = files.pbf ? files.pbf.name + ' (' + (files.pbf.size / 1048576).toFixed(1) + ' MB), ready' : 'No file chosen'; });
    $c('hr-hgt').addEventListener('change', (e) => { files.hgt = [...e.target.files]; });
    $c('hr-relaunch').addEventListener('click', () => { stop(); setTimeout(() => launch(), 60); });
    syncCity();

    /* ----- ABOUT ----- */
    const ab = newPage('about', 'Keys and about', 'With the scene focused', 'home');
    ab.innerHTML += '<div class="hr-note"><b>Cameras</b>: 1 Free · 2 Chase · 3 Cinematic · 4 Drone · 5 Top · 6 Monster POV · 7 Street.<br><b>Scene</b>: Space pause · R reset city · N new targets · T cycle who the camera follows · F full screen.<br><b>Manual drive</b> (turn Zog’s autopilot off): W/S speed, A/D turn, Z stomp, X tail whip, C swipe, hold V fire.<br><br>Buildings come from your .osm.pbf, imagery from public map tiles, elevation from an optional SRTM .hgt tile. Click the scene once so the keys reach it. Alt+Shift hotkeys still work from inside the scene.</div>';

    show('home'); refreshSummaries();

    /* ---------- panel open / close ---------- */
    let opener = null, paused = false;
    const isOpen = () => panel.classList.contains('open');
    function open() {
        if (isOpen()) return;
        opener = document.activeElement;
        try { AEH.closeEditorPanel && AEH.closeEditorPanel(); } catch (e) { /* ignore */ }
        panel.classList.add('open'); AEH.syncDock && AEH.syncDock();
        status(running ? 'Running' : 'Ready: choose who joins in, then press Launch');
    }
    function close() {
        if (!isOpen()) return;
        panel.classList.remove('open'); AEH.syncDock && AEH.syncDock();
        try { opener && opener.focus && opener.focus(); } catch (e) { /* ignore */ }
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });

    /* ---------- running scene (iframe stage) ---------- */
    let running = false, token = 0, stage = null, frame = null, waiters = [], lastStats = null;

    function wait(type, ms) {                           // resolve on the next message of this type
        return new Promise((res, rej) => {
            const w = { type, res, rej, t: setTimeout(() => { drop(w); rej(new Error('Timed out waiting for the engine (' + type + ')')); }, ms) };
            waiters.push(w);
        });
    }
    const drop = (w) => { clearTimeout(w.t); waiters = waiters.filter((x) => x !== w); };
    const abortWaits = (why) => { for (const w of waiters.slice()) { drop(w); w.rej(new Error(why)); } };

    function onMsg(ev) {
        if (!frame || ev.source !== frame.contentWindow) return;
        const m = ev.data; if (!m || !m.hr) return;
        if (m.type === 'schema') { SC = Object.assign(SC, m); for (const k in ctrls) ctrls[k].sync(); }
        else if (m.type === 'progress') { try { AEH.loading.step(m.msg || 'Building the city…', Math.min(1, (m.p || 0) / 100)); } catch (e) { /* ignore */ } }
        else if (m.type === 'stats') { lastStats = m; showStats(m); }
        else if (m.type === 'key') { document.dispatchEvent(new KeyboardEvent('keydown', { code: m.code, key: m.key, altKey: !!m.alt, shiftKey: !!m.shift, ctrlKey: !!m.ctrl, bubbles: true })); }
        else if (m.type === 'error') { console.error('[rampage]', m.msg); }
        for (const w of waiters.slice()) if (w.type === m.type) { drop(w); w.res(m); }
    }
    function showStats(m) {
        hd.textContent = (m.destroyed || 0).toLocaleString(); ht.textContent = (m.total || 0).toLocaleString();
        hf.textContent = m.fps ? m.fps + ' fps' : ''; hb.style.width = (m.total ? Math.min(100, m.destroyed / m.total * 100) : 0) + '%';
        if (running && m.started) status(m.over ? 'City destroyed. Press R in the scene to rebuild it' : (m.paused ? 'Paused' : 'Running · ' + (m.destroyed || 0).toLocaleString() + ' of ' + (m.total || 0).toLocaleString() + ' destroyed'));
    }
    function mountStage() {
        stage = document.createElement('div'); stage.className = 'hr-stage';
        frame = document.createElement('iframe'); frame.title = 'Hobart Rampage'; frame.setAttribute('allow', 'autoplay; fullscreen');
        window.addEventListener('message', onMsg);
        frame.src = ENGINE_URL(); stage.appendChild(frame); mapArea.appendChild(stage);
        frame.addEventListener('load', () => { setTimeout(() => { if (frame && !lastReady) abortWaits('The engine file loaded but did not start. Check that rampage-engine.html is beside the app.'); }, 4000); });
    }
    let lastReady = false;

    async function launch() {
        if (running) return;
        running = true; lastReady = false; paused = false; lastStats = null; const my = ++token;
        open(); status('Loading…');
        const pb = panel.querySelector('#hr-pause'); if (pb) pb.textContent = 'Pause';
        try { AEH.loading.begin('Hobart Rampage', 'Loading the city engine…'); } catch (e) { /* ignore */ }
        try {
            await AEH.goTo([HOBART.lat, HOBART.lng], { zoom: 15, range: 2500, pitch: 55 });
            if (my !== token) return;
            const ready = wait('schema', 30000);
            mountStage();
            await ready; lastReady = true; if (my !== token) return;
            send({ cmd: 'bulk', values: vals }); send({ cmd: 'ui', hud: ui.hud, fps: ui.fps });
            try { AEH.loading.step('Building the city…', .1); } catch (e) { /* ignore */ }
            const started = wait('started', 180000);
            const useFile = city.source === 'pbf' && files.pbf;
            if (city.source === 'pbf' && !files.pbf) { try { AEH.showToast('No .osm.pbf chosen: using the demo city', 'fa-circle-info'); } catch (e) { /* ignore */ } }
            send({ cmd: 'start', source: useFile ? 'pbf' : 'demo', pbf: useFile ? files.pbf : null, hgt: files.hgt, preset: city.preset, lat: city.lat, lon: city.lon, rad: city.rad, max: city.max });
            await started; if (my !== token) return;
            try { AEH.loading.end(); } catch (e) { /* ignore */ }
            status('Running');
        } catch (err) {
            if (my !== token) return;                   // stopped on purpose
            const msg = (err && err.message) || String(err);
            stop(); status('Could not start: ' + msg);
            try { AEH.showToast('Hobart Rampage could not start', 'fa-triangle-exclamation'); } catch (e) { /* ignore */ }
        }
    }
    function stop() {
        token++; abortWaits('stopped');
        try { AEH.loading.end(); } catch (e) { /* ignore */ }
        window.removeEventListener('message', onMsg);
        if (stage) { try { frame && (frame.src = 'about:blank'); stage.remove(); } catch (e) { /* ignore */ } }
        stage = null; frame = null; lastStats = null; lastReady = false;
        const was = running; running = false;
        hf.textContent = ''; if (was || true) status('Stopped. Press Launch to run again');
    }

    window.HobartRampageEgg = {
        version: 1, open, close, isOpen, launch, stop, die: stop,
        isRunning: () => running,
        focusObjects: () => [],
        debug: { page: () => current, stats: () => lastStats, vals: () => Object.assign({}, vals), city: () => Object.assign({}, city), stage: () => stage }
    };
})();
