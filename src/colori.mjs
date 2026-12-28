// Fase 2: colore dell'intonaco letto dalle foto Mapillary (CC BY-SA 4.0), palazzo per palazzo.
//   node src/colori.mjs config/portici_napoli.json [foto al massimo]   -> data/<livello>/colori.json {tavolozza, edifici, autori}
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { fillPoly, Grid, hash, write } from './lib.mjs';
import { project, rodrigues } from './sfm.mjs';
import { downloadImages } from './mapillary.mjs';
import { campiona, carica, edifici, json, leggi, log, osm } from './comune.mjs';

const med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
if (isMainThread) {
  const C = carica(process.argv[2]), MAX = +(process.argv[3] ?? 3200), { dir, parti, size, half } = C, { els } = osm(C), B = edifici(C, els), H = leggi(path.join(parti, 'H.f32'), Float32Array), ground = campiona(H, size);
  const m = new Uint8Array(size * size); for (const b of B) fillPoly(b.rings, size, half, k => { m[k] = 1; }); const inB = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i < 0 || j < 0 || i >= size || j >= size || m[j * size + i] === 1; };
  const imgs = json(path.join(dir, 'mapillary.json')).filter(i => i.computed_rotation && i.camera_type === 'perspective' && i.camera_parameters?.length >= 3 && Math.abs(i.xy[0]) < half && Math.abs(i.xy[1]) < half), g = new Grid(20);
  for (const i of imgs) { i.sh = { cam: { focal: i.camera_parameters[0], k1: i.camera_parameters[1], k2: i.camera_parameters[2], width: i.width, height: i.height }, R: rodrigues(i.computed_rotation), c: [i.xy[0], i.xy[1], ground(...i.xy) + 1.6] }; g.add(i.xy, i.xy, i); } log(`foto utilizzabili: ${imgs.length}`);
  // per ogni muro sulla strada, le foto che lo inquadrano bene
  const cand = new Map(); let muri = 0; B.forEach((b, bi) => b.rings[0].forEach((p, i) => {
    const q = b.rings[0][(i + 1) % b.rings[0].length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 4) return; const u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [u[1], -u[0]], c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], e = [c[0] + n[0] * 1.5, c[1] + n[1] * 1.5]; if (inB(...e)) return; const l = [];
    for (const s of g.near([c[0] - 38, c[1] - 38], [c[0] + 38, c[1] + 38])) {
      const dx = s.xy[0] - c[0], dy = s.xy[1] - c[1], d = Math.hypot(dx, dy), cs = (dx * n[0] + dy * n[1]) / d; if (d > 38 || d < 4 || cs < .16) continue; const P = [.5, .22, .78].map(t => project(s.sh, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, ground(...e) + 5.2)).find(P => P && P[0] > .05 && P[0] < .95 && P[1] > .04 && P[1] < .92); if (!P) continue;
      let ok = true; for (let t = 1; t < d; t++) if (inB(e[0] + (s.xy[0] - e[0]) * t / d, e[1] + (s.xy[1] - e[1]) * t / d)) { ok = false; break; } if (ok) l.push([cs / (d + 6), s.id]);
    } if (!l.length) return; muri++; l.sort((a, b) => b[0] - a[0]); for (const [w, id] of l.slice(0, 3)) { if (!cand.has(id)) cand.set(id, []); cand.get(id).push({ bi, p, u, n, L, w }); }
  }));
  // copertura: prima le foto che servono a piu' palazzi ancora scoperti
  const have = new Uint8Array(B.length), pick = []; let list = [...cand.entries()]; while (pick.length < MAX && list.length) { const sc = list.map(([id, w]) => [new Set(w.filter(x => have[x.bi] < 2).map(x => x.bi)).size, id, w]).sort((a, b) => b[0] - a[0]); if (!sc[0][0]) break; const n = Math.max(20, Math.floor(sc.length / 12)), top = sc.slice(0, Math.min(n, MAX - pick.length)).filter(s => s[0]); for (const [, id, w] of top) { const nw = new Set(w.filter(x => have[x.bi] < 2).map(x => x.bi)); if (!nw.size) continue; for (const k of nw) have[k]++; pick.push(id); } const done = new Set(top.map(t => t[1])); list = list.filter(([id]) => !done.has(id)); }
  log(`muri inquadrati ${muri}, palazzi coperti ${have.reduce((a, v) => a + (v > 0), 0)}, foto scelte ${pick.length}`);
  const byId = new Map(imgs.map(i => [i.id, i])), sel = pick.map(i => byId.get(i)), d1 = path.join(dir, 'foto1024'); log('scaricamento', JSON.stringify(await downloadImages(sel, d1, 1024)));
  const W = 4, camp = new Map(), jobs = sel.map(i => ({ f: path.join(d1, 'mapillary', i.id + '.jpg'), sh: i.sh, w: cand.get(i.id).map(x => ({ ...x, g: ground(x.p[0] + x.u[0] * x.L / 2 + x.n[0], x.p[1] + x.u[1] * x.L / 2 + x.n[1]) })) })).filter(j => fs.existsSync(j.f));
  await Promise.all(Array.from({ length: W }, (_, k) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: jobs.filter((_, i) => i % W === k) } }); w.on('message', r => { for (const [bi, c, q] of r) { if (!camp.has(bi)) camp.set(bi, []); camp.get(bi).push([c, q]); } }); w.on('error', no); w.on('exit', c => c ? no(new Error('worker ' + c)) : ok()); })));
  const col = new Map(); for (const [bi, l] of camp) { l.sort((a, b) => b[1] - a[1]); const t = l.slice(0, 5); col.set(bi, [0, 1, 2].map(e => med(t.map(x => x[0][e])))); } log(`palazzi con colore: ${col.size}`);
  // luminosita' riportata a quella di un intonaco al sole, senza perdere le differenze tra palazzi
  const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2]; for (const [k, c] of col) if (c[2] > c[0] * .97) { const l = lum(c); col.set(k, [l * 1.03, l, l * .94]); } // in ombra il cielo tinge d'azzurro: si torna a un grigio caldo
  const ml = med([...col.values()].map(lum)), V = [...col].map(([k, c]) => { const l = lum(c), t = Math.min(226, Math.max(140, 190 * (l / ml) ** .5)), s = 1.22; return [k, c.map(v => Math.min(240, Math.max(40, t + (v / l * t - t) * s)))]; });
  const K = 20; let cen = Array.from({ length: K }, (_, i) => V[Math.floor(hash(i * 77 + 5) * V.length)][1]), of = []; const D = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2; for (let it = 0; it < 40; it++) { of = V.map(([, c]) => { let b = 0; for (let i = 1; i < K; i++) if (D(c, cen[i]) < D(c, cen[b])) b = i; return b; }); cen = cen.map((c, i) => { const l = V.filter((_, j) => of[j] === i).map(v => v[1]); return l.length ? [0, 1, 2].map(e => l.reduce((s, v) => s + v[e], 0) / l.length) : V[Math.floor(hash(it * 31 + i) * V.length)][1]; }); }
  const pal = cen.map(c => c.map(Math.round)), n = pal.map((_, i) => of.filter(o => o === i).length); pal.forEach((c, i) => console.log('  tinta', i, '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''), n[i]));
  write(path.join(dir, 'colori.json'), JSON.stringify({ tavolozza: pal, edifici: Object.fromEntries(V.map(([k], j) => [k, of[j]])), autori: [...new Set(sel.map(i => i.creator?.username).filter(Boolean))].sort() })); log('fatto');
} else {
  const { default: jpeg } = await import('jpeg-js'), out = []; for (const j of workerData.jobs) {
    let im; try { im = jpeg.decode(fs.readFileSync(j.f), { useTArray: true, formatAsRGBA: false }); } catch { continue; }
    for (const w of j.w) {
      const px = []; for (let z = 3.9; z < 8.4; z += .35) for (let t = .1; t < .92; t += Math.max(.02, .45 / w.L)) { const P = project(j.sh, w.p[0] + w.u[0] * w.L * t, w.p[1] + w.u[1] * w.L * t, w.g + z); if (!P || P[0] < .01 || P[0] > .99 || P[1] < .01 || P[1] > .99) continue; const o = (Math.floor(P[1] * im.height) * im.width + Math.floor(P[0] * im.width)) * 3; px.push([im.data[o], im.data[o + 1], im.data[o + 2]]); }
      if (px.length < 40) continue; const L = c => .3 * c[0] + .59 * c[1] + .11 * c[2]; px.sort((a, b) => L(a) - L(b)); const s = px.slice(Math.floor(px.length * .42), Math.floor(px.length * .82)), c = [0, 1, 2].map(e => med(s.map(v => v[e]))), cielo = c[2] > c[0] * 1.12, verde = c[1] > c[0] * 1.04 && c[1] > c[2] * 1.1; if (cielo || verde || L(c) < 32) continue; // cielo, alberi, buio
      out.push([w.bi, c, w.w * w.L]);
    }
  } parentPort.postMessage(out);
}
