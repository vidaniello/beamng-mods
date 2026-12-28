// Ostacoli in carreggiata, letti dai file finali: campiona i triangoli delle mesh solide tra 0,25 e 3 m dal suolo.
// node src/check_obstacles.mjs portici   (elenca cio' che entra di oltre 1 m in una strada percorribile)
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Grid, segDist } from './lib.mjs';

const N = 4, L = workerData?.L ?? process.argv[2] ?? 'portici', root = path.join('dist', L), lines = g => fs.readFileSync(path.join(root, 'levels', L, `main/MissionGroup/${g}/items.level.json`), 'utf8').trim().split('\n').map(s => JSON.parse(s));
const g = new Grid(10); for (const r of lines('Roads')) if (r.drivability > 0) for (let i = 1; i < r.nodes.length; i++) { const a = r.nodes[i - 1], b = r.nodes[i]; g.add(a, b, { a, b, n: r.name }, 5); }
const ter = workerData ? Buffer.from(workerData.buf) : fs.readFileSync(path.join(root, 'levels', L, 'theTerrain.ter')), tn = ter.readUInt32LE(1), T = lines('Terrain')[0], ground = (x, y) => ter.readUInt16LE(5 + (Math.min(tn - 1, Math.max(0, Math.round(y - T.position[1]))) * tn + Math.min(tn - 1, Math.max(0, Math.round(x - T.position[0])))) * 2) * T.maxHeight / 65536 + T.position[2];
let n = 0, tris = 0; const bad = new Map(), nums = s => { const r = s.trim().split(' '), o = new Float64Array(r.length); for (let i = 0; i < r.length; i++) o[i] = +r[i]; return o; };
if (isMainThread) { // quattro lavoratori, terreno in memoria condivisa
  const buf = new SharedArrayBuffer(ter.length); Buffer.from(buf).set(ter);
  await Promise.all(Array.from({ length: N }, (_, k) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { L, k, buf } }); w.on('message', r => { n += r.n; tris += r.tris; for (const [q, v] of r.bad) if (!bad.has(q) || bad.get(q)[0] < v[0]) bad.set(q, v); }); w.on('error', no); w.on('exit', c => c ? no(new Error('worker ' + c)) : ok()); })));
} else for (const [si, s] of lines('Buildings').entries()) {
  if (si % N !== workerData.k) continue;
  if (!/^(city|fac|citta|strada|tronchi)_/.test(s.name)) continue; const [ox, oy] = s.position, t = fs.readFileSync(path.join(root, s.shapeName), 'utf8');
  for (const geo of t.split('<geometry ').slice(1)) {
    const m = /-p-a" count="\d+">([^<]*)</.exec(geo), k0 = /<triangles material="([^"]+)"/.exec(geo)?.[1], ip = /<p>([^<]*)</.exec(geo); if (!m || !ip || /sidewalk|curb|roof|leaf|manhole/.test(k0)) continue; const v = nums(m[1]), ix = nums(ip[1]);
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, z0 = Math.min(v[a + 2], v[b + 2], v[c + 2]), z1 = Math.max(v[a + 2], v[b + 2], v[c + 2]), gr = ground((v[a] + v[b] + v[c]) / 3 + ox, (v[a + 1] + v[b + 1] + v[c + 1]) / 3 + oy); if (z1 < gr - 3 || z0 > gr + 6) continue; tris++;
      const e = Math.max(Math.hypot(v[a] - v[b], v[a + 1] - v[b + 1], v[a + 2] - v[b + 2]), Math.hypot(v[c] - v[b], v[c + 1] - v[b + 1], v[c + 2] - v[b + 2]), Math.hypot(v[a] - v[c], v[a + 1] - v[c + 1], v[a + 2] - v[c + 2])), k = Math.min(60, Math.max(1, Math.ceil(e / 0.8)));
      for (let p = 0; p <= k; p++) for (let q = 0; q <= k - p; q++) {
        const w0 = p / k, w1 = q / k, w2 = 1 - w0 - w1, x = v[a] * w0 + v[b] * w1 + v[c] * w2 + ox, y = v[a + 1] * w0 + v[b + 1] * w1 + v[c + 1] * w2 + oy, z = v[a + 2] * w0 + v[b + 2] * w1 + v[c + 2] * w2, h = z - ground(x, y); if (h < 0.25 || h > 3) continue; n++;
        for (const r of g.near([x, y])) { const [d, f] = segDist(x, y, r.a, r.b), hw = (r.a[3] + (r.b[3] - r.a[3]) * f) / 2, zr = r.a[2] + (r.b[2] - r.a[2]) * f; if (d < hw - 0.2 && z > zr + 0.2 && z < zr + 3) { const key = r.n; if (!bad.has(key) || bad.get(key)[0] < hw - d) bad.set(key, [+(hw - d).toFixed(2), +hw.toFixed(1), Math.round(x), Math.round(y), +(z - zr).toFixed(1), k0, s.name]); } }
      }
    }
  }
}
if (!isMainThread) { parentPort.postMessage({ n, tris, bad: [...bad] }); setTimeout(() => process.exit(0), 50); await new Promise(() => {}); }
const big = [...bad].filter(e => e[1][0] > 1).sort((a, b) => b[1][0] - a[1][0]), axis = big.filter(e => e[1][0] > e[1][1] - 0.6); console.log(`triangoli vicini al suolo ${tris}, punti ${n}; strade con ingombri ${bad.size}, oltre 1 m ${big.length}, fino all'asse (strada chiusa) ${axis.length}`);
for (const [k, v] of big.slice(0, +(process.argv[3] ?? 15))) console.log(' ', k, `entra di ${v[0]} m su ${v[1]}`, 'in', v.slice(2, 4).join(','), 'a', v[4], 'm,', v[5], v[6]); if (!n) { console.log('ERRORE: nessun muro trovato'); process.exitCode = 1; }
