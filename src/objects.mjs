// Oggetti riconosciuti da Mapillary, riportati nella posizione corretta:  node src/objects.mjs config/portici.json -> data/<livello>/objects.json
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { alignedShots, loadBuildings } from './facades.mjs';
import { loadClusters } from './sfm.mjs';

if (isMainThread && process.argv[1]?.endsWith('objects.mjs')) {
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), dir = path.join('data', cfg.level), files = ['sfm', 'sfm_all'].flatMap(d => fs.existsSync(path.join(dir, d)) ? fs.readdirSync(path.join(dir, d)).map(f => [d, f, fs.statSync(path.join(dir, d, f)).size]) : []).sort((a, b) => b[2] - a[2]);
  const N = Math.min(4, os.cpus().length - 2), pose = {}, rep = []; let live = N; const q = [...files];
  await new Promise((ok, no) => { for (let i = 0; i < N; i++) { const k = new Worker(fileURLToPath(import.meta.url), { workerData: { cfg, dir } }), next = () => k.postMessage(q.shift() ?? null); k.on('message', m => { Object.assign(pose, m.pose); rep.push(...m.rep); next(); }); k.on('error', no); k.on('exit', c => { if (c) no(new Error('worker ' + c)); else if (!--live) ok(); }); next(); } });
  const F = JSON.parse(fs.readFileSync(path.join(dir, 'features.json'), 'utf8')), out = []; let fixed = 0; const mv = [];
  for (const f of F) {
    const P = f.imgs.map(i => pose[i]).filter(Boolean); let xy = f.xy, dirn = f.dir;
    if (P.length) { let x = 0, y = 0, t = 0; for (const [rx, ry, cx, cy, th] of P) { const c = Math.cos(th), s = Math.sin(th), X = f.xy[0] - rx, Y = f.xy[1] - ry; x += cx + c * X - s * Y; y += cy + s * X + c * Y; t += th; } xy = [x / P.length, y / P.length]; dirn = f.dir - t / P.length * 57.2958; fixed++; mv.push(Math.hypot(xy[0] - f.xy[0], xy[1] - f.xy[1])); }
    out.push({ v: f.v, x: +xy[0].toFixed(2), y: +xy[1].toFixed(2), dir: +dirn.toFixed(1), ok: P.length > 0 });
  }
  mv.sort((a, b) => a - b); fs.writeFileSync(path.join(dir, 'objects.json'), JSON.stringify(out));
  console.log(`ricostruzioni agganciate ${rep.filter(r => r[2]).length}/${rep.length}; foto con posa corretta ${Object.keys(pose).length}; oggetti ${out.length}, di cui riposizionati ${fixed} (spostamento mediano ${mv[mv.length >> 1]?.toFixed(1)} m)`);
}

if (!isMainThread && workerData?.cfg) {
  const { cfg, dir } = workerData, { B, forward } = loadBuildings(cfg, dir), imgs = JSON.parse(fs.readFileSync(path.join(dir, 'mapillary.json'), 'utf8'));
  parentPort.on('message', m => { if (!m) process.exit(0); const { shots, rep } = alignedShots(loadClusters(dir, imgs, forward, m[0], [m[1]]), B, () => 0); parentPort.postMessage({ rep, pose: Object.fromEntries(shots.map(s => [s.id, [...s.raw, s.c[0], s.c[1], s.th]])) }); });
}
