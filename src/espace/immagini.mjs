// Lettura dei render di riferimento e ritagli ingranditi con la griglia dei pixel, per prendere le misure.
// node src/espace/immagini.mjs N x0 y0 x1 y1 scala out.png
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { png } from '../lib.mjs';

export const CARTELLA = 'gioco/veicoli/Espace/Images';
export const nomeImg = n => path.join(CARTELLA, n ? `image (${n}).png` : 'image.png');

export function leggi(file) { // PNG 8 bit, qualunque filtro -> { w, h, d: rgb }
  const b = fs.readFileSync(file), w = b.readUInt32BE(16), h = b.readUInt32BE(20), tipo = b[25];
  if (b[24] !== 8 || b[28]) throw new Error(`${file}: PNG non previsto`);
  const c = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[tipo]; let p = 8, pal = null; const z = [];
  while (p < b.length) {
    const l = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8);
    if (t === 'IDAT') z.push(b.subarray(p + 8, p + 8 + l)); if (t === 'PLTE') pal = b.subarray(p + 8, p + 8 + l); p += 12 + l;
  }
  const r = zlib.inflateSync(Buffer.concat(z)), s = w * c, o = new Uint8Array(s * h);
  for (let y = 0; y < h; y++) {
    const f = r[y * (s + 1)], q = y * (s + 1) + 1, k = y * s;
    for (let x = 0; x < s; x++) {
      const A = x >= c ? o[k + x - c] : 0, B = y ? o[k + x - s] : 0, C = x >= c && y ? o[k + x - s - c] : 0; let v = r[q + x];
      if (f === 1) v += A; else if (f === 2) v += B; else if (f === 3) v += (A + B) >> 1;
      else if (f === 4) { const e = A + B - C, pa = Math.abs(e - A), pb = Math.abs(e - B), pc = Math.abs(e - C); v += pa <= pb && pa <= pc ? A : pb <= pc ? B : C; }
      o[k + x] = v;
    }
  }
  const d = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let e = 0; e < 3; e++) d[i * 3 + e] = tipo === 3 ? pal[o[i] * 3 + e] : o[i * c + (c > 2 ? e : 0)];
  return { w, h, d };
}

const CIFRE = ['757', '262', '717', '717', '571', '747', '747', '711', '777', '777'], F3 = { // 3x5
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
  a: [2, 5, 7, 5, 5], b: [6, 5, 6, 5, 6], c: [7, 4, 4, 4, 7], d: [6, 5, 5, 5, 6], e: [7, 4, 6, 4, 7], f: [7, 4, 6, 4, 4], g: [7, 4, 5, 5, 7], h: [5, 5, 7, 5, 5], i: [7, 2, 2, 2, 7], j: [1, 1, 1, 5, 7], k: [5, 6, 4, 6, 5], l: [4, 4, 4, 4, 7], m: [5, 7, 7, 5, 5], n: [6, 5, 5, 5, 5], o: [7, 5, 5, 5, 7], p: [7, 5, 7, 4, 4], q: [7, 5, 5, 7, 1], r: [7, 5, 6, 5, 5], s: [7, 4, 7, 1, 7], t: [7, 2, 2, 2, 2], u: [5, 5, 5, 5, 7], v: [5, 5, 5, 5, 2], w: [5, 5, 7, 7, 5], x: [5, 5, 2, 5, 5], y: [5, 5, 2, 2, 2], z: [7, 1, 2, 4, 7], '-': [0, 0, 7, 0, 0], '.': [0, 0, 0, 0, 2], ' ': [0, 0, 0, 0, 0], '+': [0, 2, 7, 2, 0],
};
export function scrivi(im, x, y, testo, col = [255, 0, 0], k = 2) {
  for (const ch of String(testo).toLowerCase()) {
    const g = F3[ch] ?? F3['-'];
    for (let j = 0; j < 5 * k; j++) for (let i = 0; i < 3 * k; i++) if (g[j / k | 0] >> (2 - (i / k | 0)) & 1) punto(im, x + i, y + j, col);
    x += 4 * k;
  }
}
export function punto(im, x, y, col, a = 1) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= im.w || y >= im.h) return; const o = (y * im.w + x) * 3; for (let e = 0; e < 3; e++) im.d[o + e] = im.d[o + e] * (1 - a) + col[e] * a; }
export function linea(im, x0, y0, x1, y1, col, a = 1) { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; if (n > 20000) return; for (let i = 0; i <= n; i++) punto(im, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, col, a); }

// ritaglio ingrandito (bilineare) con griglia ogni 10/50 pixel e coordinate dell'immagine originale
export function ritaglio(im, x0, y0, x1, y1, k, griglia = true) {
  const W = Math.round((x1 - x0) * k), H = Math.round((y1 - y0) * k), o = { w: W, h: H, d: new Uint8Array(W * H * 3) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.min(im.w - 1.001, Math.max(0, x0 + (x + .5) / k - .5)), v = Math.min(im.h - 1.001, Math.max(0, y0 + (y + .5) / k - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j;
    for (let e = 0; e < 3; e++) { const g = (q, r) => im.d[(r * im.w + q) * 3 + e]; o.d[(y * W + x) * 3 + e] = (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; }
  }
  if (griglia) {
    const passo = k >= 6 ? 10 : k >= 2.5 ? 20 : 50;
    for (let x = Math.ceil(x0 / passo) * passo; x < x1; x += passo) { const X = (x - x0) * k; linea(o, X, 0, X, H, [0, 90, 255], .35); scrivi(o, X + 2, 2, x, [255, 0, 0], 2); }
    for (let y = Math.ceil(y0 / passo) * passo; y < y1; y += passo) { const Y = (y - y0) * k; linea(o, 0, Y, W, Y, [0, 90, 255], .35); scrivi(o, 2, Y + 2, y, [255, 0, 0], 2); }
  }
  return o;
}
export const salva = (im, f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png(im.w, im.h, 3, im.d)); };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [n, x0, y0, x1, y1, k, out] = process.argv.slice(2), im = leggi(nomeImg(+n));
  salva(ritaglio(im, +x0, +y0, +x1, +y1, +k), out); console.log(im.w, im.h);
}
