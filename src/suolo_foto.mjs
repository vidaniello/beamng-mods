// Carreggiata, marciapiedi e auto in sosta misurati dalle foto stradali Mapillary.
//   node src/suolo_foto.mjs config/portici_napoli.json x0,y0,x1,y1 scegli|scarica|segmenta
// scegli: foto rivolte lungo una strada, distanziate; scarica: quelle mancanti (1024 px); segmenta: classi del suolo in data/<livello>/suolo_foto/<id>.bin
// Modello: nvidia/segformer-b0-finetuned-cityscapes-1024-1024 (licenza NVIDIA, uso non commerciale), data/modello/strada/model.safetensors
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import jpeg from 'jpeg-js';
import { carica as modello, segmenta } from './segmenta.mjs';
import { rodrigues } from './sfm.mjs';

export const LARG = 768; // larghezza a cui si riduce la foto
if (!isMainThread) {
  const W = modello('data/modello/strada/model.safetensors'); parentPort.postMessage(null); parentPort.on('message', ({ id, file, riga }) => {
    try {
      const m = jpeg.decode(fs.readFileSync(file), { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 700 }), k = m.width / LARG, HT = Math.round(m.height / k), y0 = Math.max(0, Math.min(HT - 160, Math.floor(riga * HT))), H = Math.ceil((HT - y0) / 32) * 32, a = new Uint8Array(LARG * H * 3);
      for (let y = 0; y < H; y++) { const Y = Math.min(HT - 1, y + y0); for (let x = 0; x < LARG; x++) { const u0 = Math.floor(x * k), u1 = Math.max(u0 + 1, Math.floor((x + 1) * k)), v0 = Math.floor(Y * k), v1 = Math.min(m.height, Math.max(v0 + 1, Math.floor((Y + 1) * k))); let r = 0, g = 0, b = 0, n = 0; for (let v = v0; v < v1; v++) for (let u = u0; u < u1 && u < m.width; u++) { const o = (v * m.width + u) * 3; r += m.data[o]; g += m.data[o + 1]; b += m.data[o + 2]; n++; } const o = (y * LARG + x) * 3; a[o] = r / n; a[o + 1] = g / n; a[o + 2] = b / n; } }
      const S = segmenta(W, a, LARG, H), nc = S.p.length / S.w / S.h, C = new Uint8Array(S.w * S.h); for (let i = 0; i < C.length; i++) { let c = 0; for (let e = 1; e < nc; e++) if (S.p[i * nc + e] > S.p[i * nc + c]) c = e; C[i] = c; }
      const h = Buffer.alloc(8); h.writeUInt16LE(S.w, 0); h.writeUInt16LE(S.h, 2); h.writeUInt16LE(y0, 4); h.writeUInt16LE(HT, 6); fs.writeFileSync(path.join(workerData.out, id + '.bin'), Buffer.concat([h, zlib.deflateSync(C)])); parentPort.postMessage({ id });
    } catch (e) { parentPort.postMessage({ id, err: String(e.message) }); }
  });
}
// {w, h, y0, HT, c}: classi a un quarto di LARG; la riga j corrisponde al pixel y0 + 4j della foto alta HT
export const leggiClassi = f => { const b = fs.readFileSync(f), w = b.readUInt16LE(0), h = b.readUInt16LE(2); return { w, h, y0: b.readUInt16LE(4), HT: b.readUInt16LE(6), c: zlib.inflateSync(b.subarray(8)) }; };

// Scatto pronto per project(): posizione dalla ricostruzione propria se c'e', altrimenti da Mapillary
export const scatto = (i, pose) => { const p = pose[i.id]; return p ? { R: p.R, cam: p.cam, c: [p.c[0], p.c[1], 1.6], mia: true } : { R: rodrigues(i.computed_rotation), cam: { focal: i.camera_parameters[0], k1: i.camera_parameters[1] ?? 0, k2: i.camera_parameters[2] ?? 0, width: i.width, height: i.height }, c: [i.xy[0], i.xy[1], 1.6] }; };

if (isMainThread && process.argv[1]?.endsWith('suolo_foto.mjs')) {
  const { carica, log } = await import('./comune.mjs'), { Grid, segDist } = await import('./lib.mjs');
  const C = carica(process.argv[2]), { dir, parti } = C, [x0, y0, x1, y1] = process.argv[3].split(',').map(Number), fase = process.argv[4], out = path.join(dir, 'suolo_foto'), lista = path.join(out, 'scelte.json'), dove = id => [path.join(dir, 'foto2048', id + '.jpg'), path.join(out, 'foto', id + '.jpg')].find(f => fs.existsSync(f)); fs.mkdirSync(path.join(out, 'foto'), { recursive: true });
  if (fase === 'scegli') {
    const pose = JSON.parse(fs.readFileSync(path.join(dir, 'pose.json'))), all = JSON.parse(fs.readFileSync(path.join(dir, 'mapillary.json'))), { P, ways } = JSON.parse(fs.readFileSync(path.join(parti, 'rete.json'))), g = new Grid(20); let tot = 0;
    ways.forEach((w, k) => { if (w.rail || w.tunnel || /motorway|track|construction/.test(w.kind)) return; let s = 0; for (let i = 1; i < w.pts.length; i++) { const a = P[w.pts[i - 1]], b = P[w.pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (a[0] > x0 && a[0] < x1 && a[1] > y0 && a[1] < y1) tot += l; g.add([a[0], a[1]], [b[0], b[1]], { k, a, b, s, l }, 8); s += l; } });
    const celle = new Map(), scarti = {}, no = m => { scarti[m] = (scarti[m] ?? 0) + 1; };
    for (const i of all) { if (!(i.xy[0] > x0 && i.xy[0] < x1 && i.xy[1] > y0 && i.xy[1] < y1)) continue; if (/fisheye|equirect|spherical/.test(i.camera_type ?? '') || !i.computed_rotation || !(i.camera_parameters?.length)) { no('tipo'); continue; }
      const S = scatto(i, pose), l = Math.hypot(S.R[6], S.R[7]); if (l < .8) { no('inclinata'); continue; } const f = [S.R[6] / l, S.R[7] / l]; let b = null; for (const q of g.near([S.c[0], S.c[1]], [S.c[0], S.c[1]], 9)) { const [d, t] = segDist(S.c[0], S.c[1], q.a, q.b), u = [(q.b[0] - q.a[0]) / (q.l || 1), (q.b[1] - q.a[1]) / (q.l || 1)], c = f[0] * u[0] + f[1] * u[1]; if (d > 9 || Math.abs(c) < .87) continue; if (!b || d < b.d) b = { d, k: q.k, s: q.s + t * q.l, v: c > 0 ? 1 : 0 }; } if (!b) { no('non lungo strada'); continue; }
      const voto = (S.mia ? 2 : 0) + (dove(i.id) ? 1.5 : 0) + Math.min(2, i.width / 2000) + (new Date(i.captured_at).getFullYear() - 2016) * .15, key = `${b.k}_${b.v}_${Math.floor(b.s / 9)}`; const L = celle.get(key) ?? []; L.push({ id: i.id, voto, k: b.k, s: b.s, v: b.v }); celle.set(key, L); }
    const sel = [...celle.values()].map(L => L.sort((a, b) => b.voto - a.voto)[0]); fs.writeFileSync(lista, JSON.stringify(sel)); const vie = new Set(sel.map(s => s.k)), m = new Set(sel.map(s => `${s.k}_${Math.floor(s.s / 9)}`)).size * 9; log(`scelte ${sel.length} foto (gia' qui ${sel.filter(s => dove(s.id)).length}), ${vie.size} tratti, circa ${m} m coperti su ${Math.round(tot)}; scartate`, scarti);
  }
  if (fase === 'scarica') { const { downloadImages } = await import('./mapillary.mjs'), L = JSON.parse(fs.readFileSync(lista)).filter(s => !dove(s.id)); const r = await downloadImages(L, out, 1024); const t = path.join(out, 'mapillary'); if (fs.existsSync(t)) for (const f of fs.readdirSync(t)) fs.renameSync(path.join(t, f), path.join(out, 'foto', f)); log('foto', r); }
  if (fase === 'segmenta') {
    const { project } = await import('./sfm.mjs'), pose = JSON.parse(fs.readFileSync(path.join(dir, 'pose.json'))), all = new Map(JSON.parse(fs.readFileSync(path.join(dir, 'mapillary.json'))).map(i => [i.id, i])), q = []; let err = 0, fatte = 0;
    for (const s of JSON.parse(fs.readFileSync(lista)).sort((a, b) => b.voto - a.voto)) { if (fs.existsSync(path.join(out, s.id + '.bin'))) continue; const f = dove(s.id); if (!f) continue; const S = scatto(all.get(s.id), pose), l = Math.hypot(S.R[6], S.R[7]), p = project(S, S.c[0] + S.R[6] / l * 60, S.c[1] + S.R[7] / l * 60, 1.6); q.push({ id: s.id, file: f, riga: Math.max(.2, Math.min(.65, (p?.[1] ?? .5) - .07)) }); }
    const N = +(process.argv[5] ?? 4), tot = q.length; log(`da segmentare ${tot}, ${N} processi`);
    await Promise.all(Array.from({ length: Math.min(N, tot) }, () => new Promise(ok => { const w = new Worker(new URL(import.meta.url), { workerData: { out }, resourceLimits: { maxOldGenerationSizeMb: 700 } }); w.on('message', m => { if (m) { if (m.err) err++; if (++fatte % 100 === 0) log(`${fatte}/${tot}, errori ${err}`); } const j = q.shift(); if (j) w.postMessage(j); else { w.terminate(); ok(); } }); w.on('error', e => { log('processo fermo', String(e)); ok(); }); }))); log(`fatte ${fatte}, errori ${err}`);
  }
}
