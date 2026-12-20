// Times the real parser: node bench_osm.js <file.osm.pbf> [path to earth3d.js]. Extracts osmParserFactory from the plug-in source and runs it on a file-backed Blob.
const fs = require('fs');
const src = fs.readFileSync(process.argv[3] || '/home/claude/proj/earth3d/earth3d.js', 'utf8');
const a = src.indexOf('function osmParserFactory() {'), b = src.indexOf('\nfunction osmWorkerSource');
const factory = new Function(src.slice(a, b) + '\nreturn osmParserFactory;')();
if (process.env.PAR) {      // PAR=1: give the parser a global Worker made of worker_threads, so the parallel path runs here too
  const { Worker: NW } = require('worker_threads'); const blobs = new Map();
  URL.createObjectURL = (b) => { const u = 'blob:shim/' + blobs.size; blobs.set(u, b); return u; }; URL.revokeObjectURL = () => {};
  globalThis.Worker = class { constructor(u) { this.q = []; (async () => { const txt = await blobs.get(u).text();
      const pre = "const {parentPort}=require('worker_threads');globalThis.self={postMessage:(m,t)=>parentPort.postMessage(m,t)};parentPort.on('message',async d=>{if(d.file&&d.file.__path)d.file=await require('fs').openAsBlob(d.file.__path);self.onmessage({data:d})});";
      this.w = new NW(pre + txt, { eval: true }); this.w.on('message', d => this.onmessage && this.onmessage({ data: d })); this.w.on('error', e => this.onerror && this.onerror({ message: e.message })); this.q.forEach(m => this.w.postMessage(m)); })(); }
    postMessage(m) { if (m && m.file) m = Object.assign({}, m, { file: { __path: process.argv[2] } }); if (this.w) this.w.postMessage(m); else this.q.push(m); } terminate() { if (this.w) this.w.terminate(); } };
  Object.defineProperty(globalThis, 'navigator', { value: { hardwareConcurrency: +process.env.PAR_CORES || require('os').cpus().length }, configurable: true });
}
(async () => {
  const file = await fs.openAsBlob(process.argv[2]);
  const parse = factory(); const t0 = performance.now();
  const r = await parse(file, () => {});
  const t = r.timing, n = r.id.length;
  console.log(JSON.stringify({ buildings: n, rings: r.owner.length, coords: r.coords.length, total_ms: Math.round(performance.now() - t0), p1: Math.round(t.p1), p2: Math.round(t.p2), p3: Math.round(t.p3), build: Math.round(t.build), workers: t.workers || 0, skipped: t.skipped, blocks: t.blocks }));
  // a checksum of the result so two versions can be compared exactly
  let h = 0; const mix = (x) => { h = (Math.imul(h ^ (x | 0), 16777619) + 0x9e3779b9) | 0; };
  for (let i = 0; i < n; i++) { mix(r.id[i]); mix(r.h[i] * 100); mix(r.col[i]); } for (let i = 0; i < r.coords.length; i += 7) mix(Math.round(r.coords[i] * 1e7));
  for (let i = 0; i < r.ringStart.length; i++) mix(r.ringStart[i]);
  console.log('checksum', h >>> 0);
})();
