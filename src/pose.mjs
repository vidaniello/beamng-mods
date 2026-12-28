// Pose corrette delle foto stradali: scarica le ricostruzioni 3D di Mapillary e le aggancia ai muri OSM.
//   node src/pose.mjs config/portici_napoli.json   -> data/<livello>/{sfm_all/*.json, pose.json, objects.json}
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { alignedShots } from './facades.mjs';
import { loadClusters } from './sfm.mjs';
import { carica, edifici, json, log, osm, salva } from './comune.mjs';

const MIN = 5; // foto minime di una ricostruzione
if (isMainThread) {
  const C = carica(process.argv[2]), { dir } = C, d = path.join(dir, 'sfm_all'); fs.mkdirSync(d, { recursive: true });
  const imgs = json(path.join(dir, 'mapillary.json')), n = {}, u = {}; for (const i of imgs) { const c = i.sfm_cluster; if (c?.id && c.url) { n[c.id] = (n[c.id] ?? 0) + 1; u[c.id] = c.url; } }
  const ids = Object.keys(n).filter(id => n[id] >= MIN).sort((a, b) => n[b] - n[a]), q = ids.filter(id => !fs.existsSync(path.join(d, id + '.json'))); log(`ricostruzioni ${ids.length}, da scaricare ${q.length}`); let bad = 0, mb = 0, attesa = 0;
  await Promise.all(Array.from({ length: 3 }, async () => { while (q.length) { const id = q.shift(); for (let t = 0; t < 4; t++) try { // con garbo: tre alla volta, e se il server chiede di rallentare si aspetta
    if (attesa > Date.now()) await new Promise(k => setTimeout(k, attesa - Date.now())); const r = await fetch(u[id], { signal: AbortSignal.timeout(90000) }); if (r.status === 429 || r.status >= 500) { attesa = Date.now() + 30000 * (t + 1); throw new Error('attendere'); } if (!r.ok) { bad++; break; }
    const b = Buffer.from(await r.arrayBuffer()); let s; try { s = zlib.inflateSync(b); } catch { s = b; } JSON.parse(s.toString()); fs.writeFileSync(path.join(d, id + '.json'), s); mb += s.length / 1e6; break;
  } catch { if (t === 3) bad++; } } })); log(`scaricati ${mb | 0} MB, falliti ${bad}`);
  // aggancio in parallelo: ogni lavoratore riceve solo gli edifici, non l'intero OSM
  const { els } = osm(C), B = edifici(C, els).map(b => ({ rings: b.rings })), byC = {}; for (const i of imgs) if (i.sfm_cluster) (byC[i.sfm_cluster.id] ??= []).push({ id: i.id, captured_at: i.captured_at, sfm_cluster: { id: i.sfm_cluster.id } });
  const files = ids.filter(id => fs.existsSync(path.join(d, id + '.json'))), N = 4, pose = {}, rep = []; let live = N, fatti = 0;
  await new Promise((ok, no) => { for (let i = 0; i < N; i++) { const k = new Worker(fileURLToPath(import.meta.url), { workerData: { B, dir, center: C.cfg.center } }), next = () => { const id = files.shift(); k.postMessage(id ? { id, imgs: byC[id] } : null); }; k.on('message', m => { Object.assign(pose, m.pose); rep.push(...m.rep); if (++fatti % 100 === 0) log(`agganciate ${fatti}`); next(); }); k.on('error', no); k.on('exit', c => { if (c) no(new Error('worker ' + c)); else if (!--live) ok(); }); next(); } });
  salva(path.join(dir, 'pose.json'), pose); const tot = rep.reduce((a, r) => a + r[1], 0); log(`ricostruzioni agganciate ${rep.filter(r => r[2]).length}/${rep.length}; foto con posa corretta ${Object.keys(pose).length} su ${tot}`);
  // oggetti riconosciuti da Mapillary, riportati nella posizione corretta
  const out = [], mv = []; let ok = 0; for (const f of json(path.join(dir, 'features.json'))) {
    const P = f.imgs.map(i => pose[i]).filter(Boolean); let xy = f.xy, dirn = f.dir;
    if (P.length) { let x = 0, y = 0, t = 0; for (const p of P) { const c = Math.cos(p.th), s = Math.sin(p.th), X = f.xy[0] - p.raw[0], Y = f.xy[1] - p.raw[1]; x += p.c[0] + c * X - s * Y; y += p.c[1] + s * X + c * Y; t += p.th; } xy = [x / P.length, y / P.length]; dirn = f.dir - t / P.length * 57.2958; ok++; mv.push(Math.hypot(xy[0] - f.xy[0], xy[1] - f.xy[1])); }
    out.push({ v: f.v, x: +xy[0].toFixed(2), y: +xy[1].toFixed(2), dir: +dirn.toFixed(1), ok: P.length > 0 });
  }
  mv.sort((a, b) => a - b); salva(path.join(dir, 'objects.json'), out); log(`oggetti ${out.length}, riposizionati ${ok} (spostamento mediano ${mv[mv.length >> 1]?.toFixed(1)} m)`);
} else if (workerData?.B) {
  const { localProjection } = await import('./geo.mjs'), { forward } = localProjection(workerData.center), r4 = v => +(v ?? 0).toFixed(5);
  parentPort.on('message', m => { if (!m) process.exit(0); let r = { shots: [], rep: [[m.id, m.imgs.length, 0]] }; try { r = alignedShots(loadClusters(workerData.dir, m.imgs, forward, 'sfm_all', [m.id + '.json']), workerData.B, () => 0); } catch { /* ricostruzione illeggibile */ }
    parentPort.postMessage({ rep: r.rep, pose: Object.fromEntries(r.shots.map(s => [s.id, { c: s.c.map(r4), R: s.R.map(r4), cam: { focal: r4(s.cam.focal ?? s.cam.focal_x), k1: r4(s.cam.k1 ?? 0), k2: r4(s.cam.k2 ?? 0), width: s.cam.width, height: s.cam.height, tipo: s.cam.projection_type }, raw: s.raw.map(r4), th: r4(s.th), cl: m.id }])) }); });
}
