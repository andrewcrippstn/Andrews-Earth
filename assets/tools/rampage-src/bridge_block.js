
/* ============================================================ AE EGG BRIDGE (only active inside an iframe opened with ?embed=1) */
(function aeBridge() {
  if (window.parent === window || !/[?&]embed=1/.test(location.search)) return;
  document.body.classList.add('embed');
  const post = m => { try { parent.postMessage(Object.assign({ hr: 1 }, m), '*') } catch (e) { } };
  const pub = f => ({ k: f.k, t: f.t, l: f.l, min: f.min, max: f.max, step: f.step, o: f.o });
  const clone = o => JSON.parse(JSON.stringify(o));
  const schema = () => ({ type: 'schema', groups: SCHEMA.map(([n, defs]) => [n, defs.map(pub)]), values: clone(S), defaults: clone(DEF), presets: PRESETS, quality: Object.keys(QPRESETS), cams: CAMS.map(c => [c[0], c[1]]) });
  const num = id => +($(id).textContent.replace(/[^\d]/g, '')) || 0;
  let sentStarted = false;
  const setIn = (id, v) => { const e = $(id); if (e && v !== undefined && v !== null) e.value = v };
  addEventListener('message', ev => {
    if (ev.source !== parent) return; const m = ev.data; if (!m || !m.hr) return;
    try {
      switch (m.cmd) {
        case 'hello': post(schema()); break;
        case 'set': if (m.k in DEF) { started ? applySetting(m.k, m.v) : (S[m.k] = m.v, saveS()) } break;
        case 'bulk': for (const k in m.values) if (k in DEF) { started ? applySetting(k, m.values[k]) : (S[k] = m.values[k]) } saveS(); break;
        case 'start': {
          setIn('#lPre', m.preset || 'custom'); setIn('#lLat', m.lat); setIn('#lLon', m.lon); setIn('#lRad', m.rad); setIn('#lMax', m.max);
          if (m.hgt && m.hgt.length) { const dt = new DataTransfer(); m.hgt.forEach(f => dt.items.add(f)); $('#fHgt').files = dt.files }
          if (m.source === 'pbf' && m.pbf) { pbfFile = m.pbf; $('#bGo').disabled = false; $('#bGo').click() } else $('#bDemo').click();
          break;
        }
        case 'reset': resetCity(); break;
        case 'retarget': mon.target = null; wit.target = null; gr.target = null; sk.target = null; break;
        case 'pause': paused = !!m.v; break;
        case 'cam': setCam(m.v); S.cam = m.v; saveS(); break;
        case 'preset': applyPreset(m.name); post(schema()); break;
        case 'ui': $('#hud').style.display = m.hud === false ? 'none' : ''; $('#fps').style.display = m.fps ? 'block' : 'none'; break;
      }
    } catch (e) { post({ type: 'error', msg: String(e && e.message || e) }) }
  });
  const pm = $('#pmsg'), pi = $('#prog i'), sendProg = () => post({ type: 'progress', msg: pm.textContent, p: parseFloat(pi.style.width) || 0 });
  new MutationObserver(sendProg).observe(pm, { childList: true, characterData: true, subtree: true }); new MutationObserver(sendProg).observe(pi, { attributes: true, attributeFilter: ['style'] });
  setInterval(() => {
    if (started && !sentStarted) { sentStarted = true; post({ type: 'started' }) }
    post({ type: 'stats', started, destroyed: num('#hD'), total: num('#hT'), fps: Math.round(fpsE), cam: camMode, paused, focus: S.focus, over: $('#over').classList.contains('on') });
  }, 250);
  addEventListener('keydown', e => { if ((e.altKey && e.shiftKey) || e.key === 'Escape') post({ type: 'key', code: e.code, key: e.key, alt: e.altKey, shift: e.shiftKey, ctrl: e.ctrlKey }) }, true);
  addEventListener('error', e => post({ type: 'error', msg: String(e.message) }));
  addEventListener('unhandledrejection', e => post({ type: 'error', msg: String(e.reason && e.reason.message || e.reason) }));
  post(schema());
})();
