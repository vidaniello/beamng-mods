// Tavole di rilievo: facciate raddrizzate con griglia in metri.  node src/survey.mjs config/portici.json cartella_uscita [px_per_metro] [chiave ...]
// Quote (asse verticale) in metri sopra z0 del muro, x in metri dall'inizio del muro (da sinistra, guardando la facciata). Linea rossa = suolo.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { png } from './lib.mjs';
import { loadBuildings, terrain } from './facades.mjs';

const F = { 0: 'fbbbf', 1: '26227', 2: 'f1f8f', 3: 'f1f1f', 4: '99f11', 5: 'f8f1f', 6: 'f8f9f', 7: 'f1244', 8: 'f9f9f', 9: 'f9f1f', _: '0000f', '-': '00f00', ' ': '00000', m: '09f99' };
export function readPng(f) {
  const b = fs.readFileSync(f), w = b.readUInt32BE(16), h = b.readUInt32BE(20), z = []; let p = 8; while (p < b.length) { const l = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') z.push(b.subarray(p + 8, p + 8 + l)); p += 12 + l; }
  const r = zlib.inflateSync(Buffer.concat(z)), d = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) d.set(r.subarray(y * (w * 3 + 1) + 1, (y + 1) * (w * 3 + 1)), y * w * 3); return { w, h, d };
}
export function text(im, W, H, s, x, y, k, c) { for (const ch of String(s)) { const g = F[ch] ?? F['-']; for (let r = 0; r < 5; r++) for (let q = 0; q < 4; q++) if (parseInt(g[r], 16) >> (3 - q) & 1) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const X = x + q * k + i, Y = y + r * k + j; if (X >= 0 && Y >= 0 && X < W && Y < H) im.set(c, (Y * W + X) * 3); } x += 5 * k; } }

if (process.argv[1]?.endsWith('survey.mjs')) {
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = process.argv[3], S = +(process.argv[4] ?? 24), only = process.argv.slice(5), dir = path.join('data', cfg.level), { B } = loadBuildings(cfg, dir), ground = terrain(cfg.level), J = JSON.parse(fs.readFileSync(path.join(dir, 'facades/facades.json'), 'utf8')), sheets = {}, W = 2400, HM = 2000;
  fs.mkdirSync(out, { recursive: true }); const items = [];
  for (const [key, w] of Object.entries(J.walls)) {
    if (only.length && !only.includes(key)) continue; const [bi, ri, i] = key.split('_').map(Number), r = B[bi].rings[ri], p = r[i], q = r[(i + 1) % r.length]; if (!only.length && w.len < 3) continue;
    items.push({ key, w, p, q, order: [Math.round((p[0] + q[0]) / 2), Math.round((p[1] + q[1]) / 2)] });
  }
  items.sort((a, b) => a.order[0] - b.order[0]); // da ovest a est, come il corso
  let im = null, y0 = 0, x0 = 0, rowH = 0, n = 0; const index = [], flush = () => { if (im) fs.writeFileSync(path.join(out, `tavola_${n++}.png`), png(W, Math.max(200, y0 + rowH), 3, im.subarray(0, W * Math.max(200, y0 + rowH) * 3))); im = null; };
  for (const t of items) {
    const { w, p, q } = t, atlas = sheets[w.mat] ??= readPng(path.join(dir, 'facades', w.mat + '.png')), [u0, v0, u1, v1] = w.uv, H = w.z1 - w.z0, parts = Math.ceil(w.len * S / (W - 60));
    for (let k = 0; k < parts; k++) {
      const a = k * (W - 60) / S, b = Math.min(w.len, a + (W - 60) / S), pw = Math.ceil((b - a) * S) + 56, ph = Math.ceil(H * S) + 40;
      if (!im || x0 + pw > W) { if (im) { y0 += rowH; x0 = 0; rowH = 0; } if (!im || y0 + 27.5 * S + 46 > HM) { flush(); im = new Uint8Array(W * HM * 3).fill(255); y0 = x0 = rowH = 0; } }
      const X0 = x0 + 34, Y0 = y0 + 18, hh = Math.ceil(H * S), pw2 = Math.ceil((b - a) * S);
      for (let y = 0; y < hh; y++) for (let x = 0; x < pw2; x++) { const u = u0 + (u1 - u0) * (a + (x + .5) / S) / w.len, v = v1 - (v1 - v0) * (y + .5) / hh, o = (Math.min(atlas.h - 1, Math.floor((1 - v) * atlas.h)) * atlas.w + Math.min(atlas.w - 1, Math.floor(u * atlas.w))) * 3, m = a + x / S, z = H - y / S, g = Math.abs(m - Math.round(m)) < .5 / S && Math.round(m) % 5 === 0 ? 1 : 0, e = Math.abs(z - Math.round(z)) < .5 / S && Math.round(z) % 5 === 0 ? 1 : 0, c = [atlas.d[o], atlas.d[o + 1], atlas.d[o + 2]]; im.set(g || e ? [0, 160, 255] : c, ((Y0 + y) * W + X0 + x) * 3); }
      for (let x = 0; x < pw2; x++) { const f = (a + x / S) / w.len, z = ground(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) - w.z0, y = Math.round(Y0 + (H - z) * S); if (y >= Y0 && y < Y0 + hh) im.set([255, 0, 0], (y * W + X0 + x) * 3); }
      for (let m = Math.ceil(a); m <= b; m++) { const X = X0 + Math.round((m - a) * S); for (let y = 0; y < (m % 5 ? 3 : 6); y++) if (X < W) im.set([0, 0, 0], ((Y0 + hh + y) * W + X) * 3); if (m % 5 === 0) text(im, W, HM, m, X - 6, Y0 + hh + 8, 2, [0, 0, 0]); }
      for (let m = 0; m <= H; m++) { const Y = Y0 + hh - Math.round(m * S); for (let x = 0; x < (m % 5 ? 3 : 6); x++) if (Y < HM) im.set([0, 0, 0], (Y * W + X0 - 2 - x) * 3); if (m % 5 === 0) text(im, W, HM, m, X0 - 30, Y - 5, 2, [0, 0, 0]); }
      text(im, W, HM, t.key, X0, y0 + 2, 3, [200, 0, 160]); index.push(`${t.key} tavola ${n} lunghezza ${w.len} altezza ${H.toFixed(1)} copertura ${w.cover} centro ${t.order} edificio ${B[bi_(t.key)].tags.name ?? ''}`); x0 += pw + 14; rowH = Math.max(rowH, ph + 6);
    }
  }
  flush(); fs.writeFileSync(path.join(out, 'indice.txt'), index.join('\n')); console.log(index.join('\n')); console.log('tavole', n);
  function bi_(k) { return +k.split('_')[0]; }
}
