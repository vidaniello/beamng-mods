// Uso dell'ortofoto: altezze dalle ombre, tetti, immagine del terreno, minimappa.
import path from 'node:path';
import { clamp, fillPoly, hash, lerp, png, smooth, write } from './lib.mjs';
import { measure, register, sunElevation } from './heights.mjs';

// La foto e' scura e con ombre profonde: le ombre si schiariscono, perche' in gioco le proietta gia' il motore.
export function tone(c) {
  const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], g = lerp(1.9, 1.12, smooth((l - 18) / 62)), s = lerp(0.65, 1.0, smooth((l - 25) / 45));
  const w = 1 - smooth((l - 25) / 55); c[2] *= 1 - 0.2 * w; c[0] *= 1 + 0.1 * w; // le ombre virano al blu del cielo
  for (let k = 0; k < 3; k++) c[k] = clamp((l + (c[k] - l) * s) * g, 0, 255);
  { const m = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], q = Math.max(0.8, Math.min(1, w * 1.6)); c[0] += (Math.max(c[0], m * 0.97) - c[0]) * q; c[2] += (Math.min(c[2], m * 0.9) - c[2]) * q; } // niente turchese dove la foto e' in ombra
  return c;
}

// b.shift = scarto del tetto nella foto; b.hm = altezza misurata; b.he = altezza stimata dai vicini misurati
export function analyse(list, M, size, sun) {
  const half = size / 2, m = new Uint8Array(size * size); for (const b of list) fillPoly(b.rings, size, half, k => { m[k] = 1; });
  const blocked = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i < 0 || j < 0 || i >= size || j >= size || m[j * size + i] === 1; };
  const H = measure(list, M, blocked, sun.azimuth, sunElevation(sun.lat, sun.declination, sun.azimuth)), R = register(list, M), known = list.filter(b => H.has(b.id)); let est = 0;
  list.forEach((b, i) => { b.shift = R[i]; b.hm = H.get(b.id)?.h; });
  for (const b of list) if (!b.hm) {
    const n = known.filter(q => Math.abs(q.c[0] - b.c[0]) < 150 && Math.abs(q.c[1] - b.c[1]) < 150 && q.a < b.a * 3 && q.a > b.a / 3).map(q => q.hm).sort((x, y) => x - y);
    if (n.length > 2) { b.he = n[Math.floor(n.length * (0.25 + 0.5 * hash(b.id * 11)))]; est++; } // tra il primo e il terzo quartile, per non avere isolati tutti uguali
  }
  return { misurati: H.size, daiVicini: est };
}

// Un'immagine di tetti per blocco: pixel solo dentro gli ingombri, il resto a tinta unita (cosi' si comprime)
export function roofs(list, M, chunk, dir, url, N = 1024) {
  const by = new Map(), mats = {}, o = [0, 0, 0];
  for (const b of list) { const k = `${Math.floor(b.c[0] / chunk) + 50}_${Math.floor(b.c[1] / chunk) + 50}`; if (!by.has(k)) by.set(k, []); by.get(k).push(b); }
  for (const [k, l] of by) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const b of l) for (const p of b.outer) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    x0 -= 2; y0 -= 2; const s = Math.max(x1 - x0, y1 - y0) + 2, q = N / s, d = new Uint8Array(N * N * 3), on = new Uint8Array(N * N), sum = [0, 0, 0]; let n = 0;
    for (const b of l) fillPoly(b.rings.map(r => r.map(p => [(p[0] - x0) * q - N / 2, (p[1] - y0) * q - N / 2])), N, N / 2, c => {
      const i = c % N, j = (c - i) / N; tone(M.rgb(x0 + (i + 0.5) / q + b.shift[0], y0 + (j + 0.5) / q + b.shift[1], o)); // j verso nord
      const t = (N - 1 - j) * N + i; on[t] = 1; for (let e = 0; e < 3; e++) { d[t * 3 + e] = o[e]; sum[e] += o[e]; } n++;
    });
    let front = []; for (let t = 0; t < on.length; t++) if (on[t]) front.push(t); // allarga i bordi di 5 pixel
    for (let r = 0; r < 5; r++) { const nx = []; for (const t of front) for (const w of [t - 1, t + 1, t - N, t + N]) if (w >= 0 && w < on.length && !on[w]) { on[w] = 1; d.copyWithin(w * 3, t * 3, t * 3 + 3); nx.push(w); } front = nx; }
    const av = sum.map(v => v / Math.max(1, n)); for (let t = 0; t < on.length; t++) if (!on[t]) for (let e = 0; e < 3; e++) d[t * 3 + e] = av[e];
    const name = `pt_roof_${k}`, f = `art/shapes/roofs/${name}_b.color.png`; write(path.join(dir, f), png(N, N, 3, d));
    mats[name] = { name, mapTo: name, class: 'Material', version: 1.5, Stages: [{ baseColorMap: url(f), metallicFactor: 0, roughnessFactor: 0.92 }, {}, {}, {}], activeLayers: 1, annotation: 'BUILDINGS' };
    for (const b of l) b.roof = { mat: name, uv: (x, y) => [(x - x0) / s, (y - y0) / s] };
  }
  return mats;
}

// Verde nella foto, su celle di 1 m (indice come il terreno: riga 0 = sud)
export function greenMask(M, size) {
  const g = new Uint8Array(size * size), h = size / 2, D = M.d;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let r = 0, v = 0, b = 0; for (const [i, j] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) { const p = M.px(x - h + i, y - h + j); r += D[p]; v += D[p + 1]; b += D[p + 2]; } g[y * size + x] = +(v > r + 14 && v > b + 14); }
  // toglie le macchie isolate: serve verde in almeno 32 celle su 49 attorno
  const S = new Uint32Array((size + 1) * (size + 1)), W = size + 1, o = new Uint8Array(size * size); for (let y = 0; y < size; y++) { let s = 0; for (let x = 0; x < size; x++) { s += g[y * size + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + s; } }
  for (let y = 3; y < size - 4; y++) for (let x = 3; x < size - 4; x++) o[y * size + x] = +(S[(y + 4) * W + x + 4] - S[(y - 3) * W + x + 4] - S[(y + 4) * W + x - 3] + S[(y - 3) * W + x - 3] >= 32);
  return o;
}

// Immagine del terreno, 1 pixel per metro, riga 0 = nord. fill(k) -> colore al posto della foto, oppure null
// soft(k) = pavimentato: foto sfumata e smorzata, altrimenti auto e tende restano stampate a terra
export function groundImage(M, size, fill, soft, pave) {
  const tinta = typeof pave === 'function' ? pave : () => pave, d = new Uint8Array(size * size * 3), h = size / 2, a = [0, 0, 0], FINE = [0.25, 0.75], WIDE = [-2.5, 0.5, 3.5];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (size - 1 - y) * size + x, t = (y * size + x) * 3, f = fill(k);
    if (f) { const n = 0.93 + 0.14 * hash(k); for (let e = 0; e < 3; e++) d[t + e] = f[e] * n; continue; }
    a.fill(0); const S = soft(k), O = S ? WIDE : FINE;
    for (const i of O) for (const j of O) { const p = M.px(x - h + i, h - y - j); a[0] += M.d[p]; a[1] += M.d[p + 1]; a[2] += M.d[p + 2]; }
    for (let e = 0; e < 3; e++) a[e] /= O.length ** 2; tone(a);
    if (S) { const l = Math.min(1.12, Math.max(0.72, (0.3 * a[0] + 0.59 * a[1] + 0.11 * a[2]) / 135)); const p = tinta(k); for (let e = 0; e < 3; e++) a[e] = Math.min(a[e], 175) * 0.25 + p[e] * l * 0.75; } d[t] = a[0]; d[t + 1] = a[1]; d[t + 2] = a[2];
  }
  return d;
}

export function photoMap(M, size, n) {
  const d = new Uint8Array(n * n * 3), h = size / 2, st = size / n, o = [0, 0, 0], a = [0, 0, 0];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { a.fill(0); for (const i of [0.2, 0.5, 0.8]) for (const j of [0.2, 0.5, 0.8]) { M.rgb((x + i) * st - h, h - (y + j) * st, o); for (let e = 0; e < 3; e++) a[e] += o[e] / 9; } d.set(tone(a).map(Math.round), (y * n + x) * 3); }
  return d;
}
