// node cmp_tracks.js <file.osm.pbf> : tracks from the building reader (new) against the race egg's own reader (old, taken from the 1.20.0 egg file). Compares analyse() results.
const fs = require('fs'); const file0 = process.argv[2];
const egg = fs.readFileSync(process.env.OLD_EGG || '/tmp/trackday-1.20.0.js', 'utf8').split('\n');
const code = egg.slice(24, 171).join('\n');             // lines 25..171: the pbf reader, analyse() and its helpers
const old = new Function('const D2R=Math.PI/180;const td=new TextDecoder();' + code + '\nreturn {processPBF, analyse};')();
const src = fs.readFileSync('/home/claude/proj/earth3d/earth3d.js', 'utf8'), a = src.indexOf('function osmParserFactory() {'), b = src.indexOf('\nfunction osmWorkerSource');
const factory = new Function(src.slice(a, b) + '\nreturn osmParserFactory;')();
const rnd = (x) => JSON.parse(JSON.stringify(x, (k, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v));
(async () => {
  const file = await fs.openAsBlob(file0);
  let t = performance.now(); const oldT = await old.processPBF(file, () => {}); const tOld = performance.now() - t;
  t = performance.now(); const r = await factory()(file, () => {}, { tracks: true }); const tNew = performance.now() - t;
  const newT = r.ways.length ? old.analyse(r.ways) : [];
  oldT.forEach(x => delete x.raw); newT.forEach(x => delete x.raw);
  const A = JSON.stringify(rnd(oldT)), B = JSON.stringify(rnd(newT));
  console.log('old reader', Math.round(tOld), 'ms,', oldT.length, 'tracks | building reader incl. tracks', Math.round(tNew), 'ms,', newT.length, 'tracks,', r.ways.length, 'ways');
  console.log(A === B ? 'SAME TRACKS' : 'DIFFERENT TRACKS'); if (A !== B) { console.log(A.slice(0, 400)); console.log(B.slice(0, 400)); }
})();
