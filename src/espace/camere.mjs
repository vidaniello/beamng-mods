// Dai punti segnati ricava insieme le camere dei render e le coordinate 3D dell'auto (minimi quadrati robusti, simmetria destra/sinistra imposta).
// node src/espace/camere.mjs  ->  data/espace/misure.json
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { write } from '../lib.mjs';
import { CENTRO, LATI, PASSO, STIMA, VISTE } from './punti.mjs';
import './punti2.mjs';

// camera: [rx, ry, rz (vettore di rotazione), tx, ty, tz, log f]; p_cam = R p + t, z in avanti, y dell'immagine verso il basso
export function ruota(w, p) {
  const a = Math.hypot(w[0], w[1], w[2]); if (a < 1e-12) return [...p];
  const k = [w[0] / a, w[1] / a, w[2] / a], c = Math.cos(a), s = Math.sin(a), d = (k[0] * p[0] + k[1] * p[1] + k[2] * p[2]) * (1 - c);
  return [p[0] * c + (k[1] * p[2] - k[2] * p[1]) * s + k[0] * d, p[1] * c + (k[2] * p[0] - k[0] * p[2]) * s + k[1] * d, p[2] * c + (k[0] * p[1] - k[1] * p[0]) * s + k[2] * d];
}
export function proietta(C, p, lato) { const q = ruota(C, p), z = q[2] + C[5], f = Math.exp(C[6]) * lato[0]; return [lato[0] / 2 + (C[7] ?? 0) + f * (q[0] + C[3]) / z, lato[1] / 2 + (C[8] ?? 0) + f * (q[1] + C[4]) / z, z]; }
export function raggio(C, u, v, lato) { // origine e direzione, nel sistema dell'auto
  const f = Math.exp(C[6]) * lato[0], w = [-C[0], -C[1], -C[2]], o = ruota(w, [-C[3], -C[4], -C[5]]), d = ruota(w, [(u - lato[0] / 2 - (C[7] ?? 0)) / f, (v - lato[1] / 2 - (C[8] ?? 0)) / f, 1]), l = Math.hypot(...d);
  return [o, d.map(x => x / l)];
}
// camera che guarda T da E: vettore di rotazione dalla matrice
export function guarda(E, T, f = .9) {
  const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, x3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const F = n(T.map((v, i) => v - E[i])), R = n(x3(F, [0, 0, 1])), D = x3(F, R), M = [R, D, F], tr = M[0][0] + M[1][1] + M[2][2], a = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  let w; if (Math.PI - a < 1e-4) { const q = [0, 1, 2].map(i => Math.sqrt(Math.max(0, (M[i][i] + 1) / 2))); if (M[0][1] < 0) q[1] *= -1; if (M[0][2] < 0) q[2] *= -1; w = q.map(v => v * a); } else { const s = a / (2 * Math.sin(a)); w = [(M[2][1] - M[1][2]) * s, (M[0][2] - M[2][0]) * s, (M[1][0] - M[0][1]) * s]; }
  return [...w, ...M.map(r => -(r[0] * E[0] + r[1] * E[1] + r[2] * E[2])), Math.log(f)];
}

export function risolvi(A, b, n) { // Cholesky, A simmetrica n x n
  for (let j = 0; j < n; j++) { let s = A[j * n + j]; for (let k = 0; k < j; k++) s -= A[j * n + k] ** 2; if (s <= 0) return null; const d = A[j * n + j] = Math.sqrt(s); for (let i = j + 1; i < n; i++) { let t = A[i * n + j]; for (let k = 0; k < j; k++) t -= A[i * n + k] * A[j * n + k]; A[i * n + j] = t / d; } }
  const x = Float64Array.from(b); for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= A[i * n + k] * x[k]; x[i] /= A[i * n + i]; } for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= A[k * n + i] * x[k]; x[i] /= A[i * n + i]; } return x;
}
// Levenberg-Marquardt con derivate numeriche; res(x) -> elenco di scarti, dip(i) -> indici dei residui toccati (qui: tutti)
export function minimi(res, x, { giri = 60, passo = 1e-6, robusto = 0, mostra = false } = {}) {
  const n = x.length; let lam = 1e-3, r = res(x); const w = v => robusto ? 1 / Math.sqrt(1 + (v / robusto) ** 2) : 1, costo = r => { let s = 0; for (const v of r) s += robusto ? 2 * robusto ** 2 * (Math.sqrt(1 + (v / robusto) ** 2) - 1) : v * v; return s; };
  let c = costo(r);
  for (let g = 0; g < giri; g++) {
    const m = r.length, cols = []; for (let j = 0; j < n; j++) { const h = passo * Math.max(1, Math.abs(x[j])), t = x[j]; x[j] = t + h; const q = res(x); x[j] = t; const idx = [], val = []; for (let i = 0; i < m; i++) { const d = (q[i] - r[i]) / h; if (d) { idx.push(i); val.push(d); } } cols.push([idx, val]); }
    const W = r.map(w), righe = Array.from({ length: m }, () => []); cols.forEach(([idx, val], j) => idx.forEach((i, k) => righe[i].push(j, val[k])));
    const H = new Float64Array(n * n), B = new Float64Array(n); righe.forEach((q, i) => { for (let a = 0; a < q.length; a += 2) { B[q[a]] -= W[i] * q[a + 1] * r[i]; for (let b = 0; b < q.length; b += 2) H[q[a] * n + q[b]] += W[i] * q[a + 1] * q[b + 1]; } });
    let ok = false; for (let t = 0; t < 12; t++) { const A = Float64Array.from(H); for (let j = 0; j < n; j++) A[j * n + j] += lam * (H[j * n + j] + 1e-9); const d = risolvi(A, B, n); if (d) { const y = x.map((v, j) => v + d[j]), q = res(y), k = costo(q); if (k < c) { const calo = (c - k) / c; x = y; r = q; c = k; lam = Math.max(1e-9, lam / 5); ok = calo > 1e-9; break; } } lam *= 4; }
    if (mostra && g % 5 === 0) console.log('  giro', g, 'costo', c.toFixed(2)); if (!ok) break;
  }
  return { x, r, c };
}

const punto3 = (P, k) => { const d = k[0] === '-', b = d ? k.slice(1) : k, p = P[b]; return d ? [-p[0], p[1], p[2]] : p; };
export function resezione(P, oss, lato, partenze) { // sola camera, punti fissi
  let best = null; const chiavi = Object.keys(oss).filter(k => P[k.replace('-', '')]);
  for (const E of partenze) { const s = minimi(C => chiavi.flatMap(k => { const q = proietta(C, punto3(P, k), lato); return q[2] < .2 ? [1e3, 1e3] : [q[0] - oss[k][0], q[1] - oss[k][1]]; }), guarda(E, [0, 0, .8]), { giri: 80, robusto: 8 }); if (!best || s.c < best.c) best = s; }
  return best;
}
export const PARTENZE = []; for (let a = 0; a < 360; a += 30) for (const [h, d] of [[1, 6], [4, 7]]) PARTENZE.push([Math.cos(a * Math.PI / 180) * d, Math.sin(a * Math.PI / 180) * d, h]);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const viste = Object.keys(VISTE), nomi = Object.keys(STIMA), cam = {};
  for (const v of viste) { const s = resezione(STIMA, VISTE[v], LATI[v], PARTENZE); cam[v] = s.x; console.log('vista', v, 'scarto iniziale', Math.sqrt(s.r.reduce((a, b) => a + b * b, 0) / s.r.length).toFixed(1), 'px'); }
  const x0 = [...viste.flatMap(v => [...cam[v], 0, 0]), ...nomi.flatMap(k => STIMA[k])], NC = viste.length * 9, leggiP = x => Object.fromEntries(nomi.map((k, i) => [k, [CENTRO.has(k) ? 0 : x[NC + i * 3], x[NC + i * 3 + 1], x[NC + i * 3 + 2]]]));
  const res = x => {
    const P = leggiP(x), o = [];
    viste.forEach((v, i) => { const C = x.slice(i * 9, i * 9 + 9); o.push(C[7] / 8, C[8] / 8); for (const [k, [a, b]] of Object.entries(VISTE[v])) { const q = proietta(C, punto3(P, k), LATI[v]); o.push(q[0] - a, q[1] - b); } });
    o.push((P.hubR[1] - P.hubF[1] - PASSO) * 3000, (P.hubR[1] + P.hubF[1]) * 3000, (P.hubF[2] - .316) * 3000, (P.hubR[2] - .316) * 3000); // scala e riferimento: mozzi a z = 0,31, assi simmetrici intorno a y = 0
    nomi.forEach((k, i) => { if (CENTRO.has(k)) o.push(x[NC + i * 3] * 100); for (let e = 0; e < 3; e++) o.push((x[NC + i * 3 + e] - STIMA[k][e]) * .5); }); return o;
  };
  const s = minimi(res, x0, { giri: 80, robusto: 2, mostra: true }), P = leggiP(s.x), C = Object.fromEntries(viste.map((v, i) => [v, s.x.slice(i * 9, i * 9 + 9)]));
  const male = []; let n = 0, q2 = 0; for (const v of viste) { let a = 0, m = 0; for (const [k, [u, w]] of Object.entries(VISTE[v])) { const q = proietta(C[v], punto3(P, k), LATI[v]), d = Math.hypot(q[0] - u, q[1] - w); a += d * d; m++; if (d > 2) male.push([d.toFixed(1), v, k, (q[0] - u).toFixed(1), (q[1] - w).toFixed(1)]); } n += m; q2 += a; console.log('vista', v, 'scarto medio', Math.sqrt(a / m).toFixed(2), 'px, focale', Math.exp(C[v][6]).toFixed(3), "centro", C[v][7].toFixed(1), C[v][8].toFixed(1)); }
  console.log('scarto complessivo', Math.sqrt(q2 / n).toFixed(2), 'px'); male.sort((a, b) => b[0] - a[0]).slice(0, 25).forEach(m => console.log('  ', m.join(' ')));
  for (const k of nomi) console.log(k.padEnd(7), P[k].map(v => v.toFixed(3)).join('  '));
  write('data/espace/misure.json', JSON.stringify({ camere: C, lati: LATI, punti: P }, null, 1));
}
