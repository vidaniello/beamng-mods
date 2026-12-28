// Facciate reali: proietta le foto Mapillary (CC BY-SA 4.0) sui muri OSM.  node src/facades.mjs config/portici.json
// Uscita in data/<livello>/facades: atlanti PNG + facades.json. Va lanciato dopo un build (usa terreno e altezze), poi si rifa' il build.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { clamp, Grid, png, segHit } from './lib.mjs';
import { localProjection } from './geo.mjs';
import { parseBuildings } from './buildings.mjs';
import { alignCluster, loadClusters, project, wallField } from './sfm.mjs';

const EYE = 1.6, MAXH = 27, HIGH = 44, ATLAS = 4096; // altezza camera, altezza massima cercata (m), pixel/m

export function terrain(L) {
  const t = fs.readFileSync(path.join('dist', L, 'levels', L, 'theTerrain.ter')), n = t.readUInt32LE(1), T = JSON.parse(fs.readFileSync(path.join('dist', L, 'levels', L, 'main/MissionGroup/Terrain/items.level.json'), 'utf8').trim()), s = T.maxHeight / 65536, [x0, y0, z0] = T.position;
  const h = (i, j) => t.readUInt16LE(5 + (clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)) * 2) * s + z0;
  return (x, y) => { const i = Math.floor(x - x0), j = Math.floor(y - y0), u = x - x0 - i, v = y - y0 - j; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
}

// Scatti con la posa corretta, interpolata tra le finestre di aggancio riuscite
export function alignedShots(clusters, B, ground, field = null) {
  const out = [], rep = [];
  for (const c of clusters) {
    const X = c.shots.map(s => s.c[0]), Y = c.shots.map(s => s.c[1]), pad = 60, dist = wallField(B, Math.min(...X) - pad, Math.min(...Y) - pad, Math.max(...X) + pad, Math.max(...Y) + pad), W = (alignCluster(c, dist) ?? []).filter(w => !w.bad && (w.on > 0.5 || w.on > 0.33 && w.netto > 1.18)); rep.push([c.id, c.shots.length, W.length]); if (!W.length) continue;
    c.shots.forEach((s, k) => {
      if (!s.img) return; let b = W.findIndex(w => w.m >= k); const w1 = W[b < 0 ? W.length - 1 : b], w0 = W[Math.max(0, (b < 0 ? W.length : b) - 1)]; if (Math.min(Math.abs(w0.m - k), Math.abs(w1.m - k)) > 9) return;
      const t = w1 === w0 || w1.m === w0.m ? 0 : clamp((k - w0.m) / (w1.m - w0.m), 0, 1), f = w => { const co = Math.cos(w.th), si = Math.sin(w.th), X = s.c[0] - w.cx, Y = s.c[1] - w.cy; return [w.cx + w.dx + co * X - si * Y, w.cy + w.dy + si * X + co * Y]; }, a = f(w0), e = f(w1);
      if (Math.hypot(a[0] - e[0], a[1] - e[1]) > 2.5) return; // finestre in disaccordo: posa inaffidabile
      const th = w0.th + (w1.th - w0.th) * t, co = Math.cos(th), si = Math.sin(th), R = s.R, x = a[0] + (e[0] - a[0]) * t, y = a[1] + (e[1] - a[1]) * t;
      out.push({ id: s.img.id, cam: s.cam, raw: [s.c[0], s.c[1]], th, c: [x, y, ground(x, y) + EYE], R: [R[0] * co - R[1] * si, R[0] * si + R[1] * co, R[2], R[3] * co - R[4] * si, R[3] * si + R[4] * co, R[5], R[6] * co - R[7] * si, R[6] * si + R[7] * co, R[8]] });
    });
  }
  return { shots: out, rep };
}

export function loadBuildings(cfg, dir) {
  const { forward } = localProjection(cfg.center), els = JSON.parse(fs.readFileSync(path.join(dir, 'osm.json'), 'utf8')).elements;
  for (const e of els) { if (e.geometry) e.xy = e.geometry.map(g => forward(g.lat, g.lon)); for (const m of e.members ?? []) if (m.geometry) m.xy = m.geometry.filter(Boolean).map(g => forward(g.lat, g.lon)); }
  return { B: parseBuildings(els, cfg.size / 2), forward };
}

if (process.argv[1]?.endsWith('facades.mjs')) {
  const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), L = cfg.level, dir = path.join('data', L), out = path.join(dir, 'facades'), ground = terrain(L), { B, forward } = loadBuildings(cfg, dir), est = JSON.parse(fs.readFileSync(path.join(dir, 'tops.json'), 'utf8')), imgs = JSON.parse(fs.readFileSync(path.join(dir, 'mapillary.json'), 'utf8'));
  const { shots, rep } = alignedShots(loadClusters(dir, imgs, forward), B, ground), have = shots.filter(s => fs.existsSync(path.join(dir, 'mapillary', s.id + '.jpg'))); log(`scatti agganciati ${shots.length}, con foto ${have.length}; ricostruzioni riuscite ${rep.filter(r => r[2]).length}/${rep.length}`);
  const g = new Grid(20), walls = [], sg = new Map(); B.forEach((b, bi) => b.rings.forEach((r, ri) => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; g.add(p, q, { p, q, k: `${bi}_${ri}_${i}` }); })));
  for (const s of have) { const k = `${Math.floor(s.c[0] / 50)}_${Math.floor(s.c[1] / 50)}`; if (!sg.has(k)) sg.set(k, []); sg.get(k).push(s); }
  B.forEach((b, bi) => b.rings.forEach((r, ri) => r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 1.2) return; const nx = (q[1] - p[1]) / len, ny = -(q[0] - p[0]) / len, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, key = `${bi}_${ri}_${i}`, S = [], R = Math.ceil((len / 2 + 45) / 50), nc = Math.max(1, Math.ceil(len / 1.5));
    for (let u = -R; u <= R; u++) for (let v = -R; v <= R; v++) for (const s of sg.get(`${Math.floor(mx / 50) + u}_${Math.floor(my / 50) + v}`) ?? []) {
      const h = (s.c[0] - p[0]) * nx + (s.c[1] - p[1]) * ny; if (h < 1.2) continue; const vis = []; let tot = 0;
      for (let c = 0; c < nc; c++) {
        const t = (c + 0.5) / nc, x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, d = Math.hypot(s.c[0] - x, s.c[1] - y), cs = h / d; let w = 0;
        if (d < 45 && cs > 0.16) { const e = [x + nx * 0.4, y + ny * 0.4], pr = project(s, x, y, s.c[2]); if (pr && pr[0] > 0 && pr[0] < 1) { let hit = false; for (const o of g.near(s.c, e)) if (o.k !== key && segHit(s.c, e, o.p, o.q)) { hit = true; break; } if (!hit) w = cs / d; } }
        vis.push(w); tot += w;
      }
      if (tot > 0) S.push({ s, vis, tot });
    }
    if (!S.length) return; let base = Infinity; for (let t = 0; t <= 1; t += 0.125) base = Math.min(base, ground(p[0] + (q[0] - p[0]) * t + nx * 0.7, p[1] + (q[1] - p[1]) * t + ny * 0.7));
    const pick = new Set(); for (let c = 0; c < nc; c++) [...S].sort((a, e) => e.vis[c] - a.vis[c]).slice(0, 4).forEach(e => e.vis[c] > 0 && pick.add(e)); S.sort((a, e) => e.tot - a.tot).slice(0, 8).forEach(e => pick.add(e));
    walls.push({ key, bi, p, q, len, u: [(q[0] - p[0]) / len, (q[1] - p[1]) / len], n: [nx, ny], base: base - 0.15, gz: Array.from({ length: Math.ceil(len) + 1 }, (_, k) => { const t = Math.min(1, k / len); return ground(p[0] + (q[0] - p[0]) * t + nx * 0.7, p[1] + (q[1] - p[1]) * t + ny * 0.7); }), shots: [...pick].map(e => ({ s: { id: e.s.id, c: e.s.c, R: e.s.R, cam: e.s.cam }, vis: e.vis })) });
  })));
  log(`muri visibili ${walls.length}, ${(walls.reduce((s, w) => s + w.len, 0) / 1000).toFixed(1)} km`);
  const tmp = out + '_tmp'; fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const run = (list, mode) => new Promise((ok, no) => { // gruppi vicini allo stesso worker, cosi' le foto decodificate si riusano
    const n = Math.min(4, Math.max(1, os.cpus().length - 2)), gr = {}; for (const w of list) (gr[`${Math.floor((w.p[0] + w.q[0]) / 100)}_${Math.floor((w.p[1] + w.q[1]) / 100)}`] ??= []).push(w); const q = Object.values(gr).sort((a, b) => b.reduce((s, w) => s + w.len, 0) - a.reduce((s, w) => s + w.len, 0)), res = []; let live = n;
    for (let i = 0; i < n; i++) { const k = new Worker(new URL('./facade_worker.mjs', import.meta.url), { workerData: { dir, out: tmp, MAXH, HIGH } }), next = () => k.postMessage(q.length ? { mode, list: q.shift() } : null); k.on('message', r => { res.push(...r); if (mode === 'tex') log(`  muri ${res.length}/${list.length}`); next(); }); k.on('error', no); k.on('exit', c => { if (c) no(new Error('worker ' + c)); else if (!--live) ok(res); }); next(); }
  });
  const sky = await run(walls, 'sky'), tops = {}, by = {}; for (const r of sky) if (r.top) (by[r.bi] ??= []).push(r);
  for (const [bi, l] of Object.entries(by)) { l.sort((a, b) => a.top - b.top); const tot = l.reduce((s, r) => s + r.cols, 0); if (tot < 20) continue; let a = 0; for (const r of l) { a += r.cols; if (a >= tot / 2) { tops[bi] = +r.top.toFixed(2); break; } } }
  for (const w of walls) w.top = tops[w.bi] ?? est[w.bi]; log(`altezze dal bordo col cielo: ${Object.keys(tops).length} edifici`);
  const tex = (await run(walls, 'tex')).sort((a, b) => a.key < b.key ? -1 : 1), ok = tex.filter(t => t.file); log(`facciate con foto ${ok.length} su ${walls.length}, volumi in rilievo ${ok.reduce((s, t) => s + t.relief.length, 0)}`);
  // atlanti: ripiani di altezza decrescente, bordo di 2 pixel replicato
  const parts = ok.flatMap(t => { let off = 0; return t.dims.map(([w, h], i) => { const o = off; off += w * h * 3; return { t, i, w, h, off: o }; }); }).sort((a, b) => b.h - a.h || b.w - a.w), sheets = [], place = p => { const w = Math.min(p.w, ATLAS - 4) + 4, h = Math.min(p.h, ATLAS - 4) + 4; for (const s of sheets) for (const r of s.rows) if (h <= r.h && r.x + w <= ATLAS) { const q = [s, r.x, r.y]; r.x += w; return q; } for (const s of sheets) if (s.y + h <= ATLAS) { s.rows.push({ y: s.y, h, x: w }); s.y += h; return [s, 0, s.y - h]; } const s = { d: new Uint8Array(ATLAS * ATLAS * 3).fill(120), rows: [{ y: 0, h, x: w }], y: h, n: sheets.length }; sheets.push(s); return [s, 0, 0]; };
  // un volume deve stare nello stesso atlante del suo muro (stesso materiale): si piazzano insieme quando possibile
  const src = new Map(), get = f => { if (!src.has(f)) { if (src.size > 8) src.delete(src.keys().next().value); src.set(f, fs.readFileSync(f)); } return src.get(f); }, walls2 = {};
  for (const p of parts) { const [s, X, Y] = place(p), b = get(p.t.file), W = Math.min(p.w, ATLAS - 4), h = Math.min(p.h, ATLAS - 4); for (let y = -2; y < h + 2; y++) for (let x = -2; x < W + 2; x++) { const c = p.off + (clamp(Math.floor(clamp(y, 0, h - 1) * p.h / h), 0, p.h - 1) * p.w + Math.floor(clamp(x, 0, W - 1) * p.w / W)) * 3, o = ((Y + 2 + y) * ATLAS + X + 2 + x) * 3; s.d[o] = b[c]; s.d[o + 1] = b[c + 1]; s.d[o + 2] = b[c + 2]; } p.mat = `pt_foto_${s.n}`; p.uv = [(X + 2) / ATLAS, 1 - (Y + 2 + h) / ATLAS, (X + 2 + W) / ATLAS, 1 - (Y + 2) / ATLAS].map(v => +v.toFixed(6)); }
  for (const p of parts) { const w = walls2[p.t.key] ??= { z0: p.t.z0, z1: p.t.z1, len: +p.t.len.toFixed(2), col: p.t.col, cover: p.t.cover, relief: [] }; if (!p.i) { w.mat = p.mat; w.uv = p.uv; } else w.relief.push({ ...p.t.relief[p.i - 1], mat: p.mat, uv: p.uv }); }
  for (const s of sheets) fs.writeFileSync(path.join(tmp, `pt_foto_${s.n}.png`), png(ATLAS, ATLAS, 3, s.d)); for (const f of fs.readdirSync(tmp)) if (f.endsWith('.rgb')) fs.rmSync(path.join(tmp, f));
  const used = new Set(have.map(s => s.id)); fs.writeFileSync(path.join(tmp, 'facades.json'), JSON.stringify({ tops, walls: walls2, atlas: sheets.map(s => `pt_foto_${s.n}`), autori: [...new Set(imgs.filter(i => used.has(i.id)).map(i => i.creator?.username))] }));
  fs.rmSync(out, { recursive: true, force: true }); fs.renameSync(tmp, out);
  const hs = Object.entries(tops).map(([bi, t]) => t - ground(...B[bi].c)).sort((a, b) => a - b); log(`atlanti ${sheets.length}; altezze misurate, quartili`, [0.1, 0.25, 0.5, 0.75, 0.9].map(q => hs[Math.floor(hs.length * q)]?.toFixed(1)).join(' '), 'copertura media', (ok.reduce((s, t) => s + t.cover, 0) / ok.length).toFixed(2));
}
