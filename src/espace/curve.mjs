// Curve 3D della carrozzeria: parte dalla traccia in una vista, la appoggia su una superficie approssimata, poi la aggancia ai bordi visibili nelle altre viste.
// node src/espace/curve.mjs [cartella per i controlli]  ->  data/espace/curve.json
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { write } from '../lib.mjs';
import { leggi, linea, nomeImg, salva } from './immagini.mjs';
import { proietta, raggio, risolvi } from './camere.mjs';
import { TRACCE, punti2D } from './tracciati.mjs';

export const M = JSON.parse(fs.readFileSync('data/espace/misure.json', 'utf8'));
const FERMI = new Set(['hubF', 'hubR']);
// superficie passante per punti sparsi: base radiale r^3 + piano, con un po' di lisciatura
export function radiale(P, liscio = 1e-4) { // P: [[u, v, valore]]
  const n = P.length, N = n + 3, A = Array.from({ length: N }, () => new Float64Array(N + 1)), phi = r => r * r * r;
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] = phi(Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1])); A[i][i] += liscio * (P[i][3] ?? 1); [1, P[i][0], P[i][1]].forEach((v, k) => { A[i][n + k] = A[n + k][i] = v; }); A[i][N] = P[i][2]; }
  for (let c = 0; c < N; c++) { let p = c; for (let i = c + 1; i < N; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c] || 1e-12; for (let i = c + 1; i < N; i++) { const k = A[i][c] / d; if (k) for (let j = c; j <= N; j++) A[i][j] -= k * A[c][j]; } }
  const w = new Float64Array(N); for (let i = N - 1; i >= 0; i--) { let s = A[i][N]; for (let j = i + 1; j < N; j++) s -= A[i][j] * w[j]; w[i] = s / (A[i][i] || 1e-12); }
  return (u, v) => { let s = w[n] + w[n + 1] * u + w[n + 2] * v; for (let i = 0; i < n; i++) s += w[i] * phi(Math.hypot(P[i][0] - u, P[i][1] - v)); return s; };
}
const G = {}; // immagine lisciata, in luminanza
export function grigio(v) { if (G[v]) return G[v]; const im = leggi(nomeImg(+v)), g = new Float32Array(im.w * im.h), o = new Float32Array(im.w * im.h); for (let i = 0; i < g.length; i++) g[i] = im.d[i * 3] * .3 + im.d[i * 3 + 1] * .59 + im.d[i * 3 + 2] * .11; for (let y = 1; y < im.h - 1; y++) for (let x = 1; x < im.w - 1; x++) { const i = y * im.w + x; o[i] = (g[i] * 4 + (g[i - 1] + g[i + 1] + g[i - im.w] + g[i + im.w]) * 2 + g[i - im.w - 1] + g[i - im.w + 1] + g[i + im.w - 1] + g[i + im.w + 1]) / 16; } return G[v] = { w: im.w, h: im.h, g: o, im }; }
export function leggiPx(I, x, y) { x = Math.max(0, Math.min(I.w - 1.001, x - .5)); y = Math.max(0, Math.min(I.h - 1.001, y - .5)); const i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * I.w + i; return (I.g[k] * (1 - a) + I.g[k + 1] * a) * (1 - b) + (I.g[k + I.w] * (1 - a) + I.g[k + I.w + 1] * a) * b; }
// spostamento lungo la normale verso il bordo piu' netto entro +-R pixel (penalizza la distanza)
export function aggancia(I, x, y, nx, ny, R) { let best = 0, bs = 6; for (let s = -R; s <= R; s += .25) { const g = Math.abs(leggiPx(I, x + nx * (s + .7), y + ny * (s + .7)) - leggiPx(I, x + nx * (s - .7), y + ny * (s - .7))) * (1 - .6 * Math.abs(s) / R); if (g > bs) { bs = g; best = s; } } return bs > 6 ? [best, Math.min(1, bs / 25)] : null; }
export const specchio = (p, s) => [p[0] * s, p[1], p[2]];
export function infittisci(P, passo) { const o = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], l = Math.hypot(...a.map((v, k) => v - b[k])), n = Math.max(1, Math.round(l / passo)); for (let k = 1; k <= n; k++) o.push(a.map((v, j) => v + (b[j] - v) * k / n)); } return o; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const Q = M.punti, pt = (...n) => n.map(k => Q[k]);
  const fianco = radiale([...pt('FQt', 'FQbr', 'FDtf', 'FDtr', 'FDbr', 'FDbf', 'RDtf', 'RDtr', 'RDbr', 'RDbf', 'RQtf', 'RQtr', 'RQbf', 'HF', 'HR', 'MFt', 'MRt', 'SFe', 'SRe', 'TLto', 'HLt', 'LRe'), [.84, 0, .25], [.84, -.9, .25], [.84, 1, .25]].map(p => [p[1], p[2], p[0]]), 3e-3);
  const specchiati = L => L.flatMap(p => p[0] > .01 ? [p, [-p[0], p[1], p[2]]] : [p]);
  const muso = radiale(specchiati([...pt('HLt', 'HLst', 'HLsb', 'HLib', 'HLit', 'badge', 'PFt', 'PFb', 'FGo', 'FGit', 'FGib', 'SFe', 'WB', 'WT', 'ant'), [0, -2.3, .28], [.7, -2.1, .2]]).map(p => [p[0], p[2], p[1]]), 3e-3);
  const coda = radiale(specchiati([...pt('TLto', 'TLbi', 'LRe', 'SRe', 'PD', 'stop3', 'ugello', 'PRt', 'PRb'), [0, 2.36, .45], [0, 2.25, .25], [.7, 2.1, .25]]).map(p => [p[0], p[2], p[1]]), 3e-3);
  const appoggia = (C, u, v, lato, segno, faccia) => { // primo incontro del raggio con la superficie approssimata, sul lato giusto
    const [o, d] = raggio(C, u, v, lato), q = t => o.map((x, i) => x + d[i] * t), F = t => { const p = q(t); return faccia === 'fianco' ? p[0] * segno - fianco(p[1], p[2]) : faccia === 'muso' ? muso(p[0], p[2]) - p[1] : p[1] - coda(p[0], p[2]); };
    let a = null, best = null; for (let t = 2; t < 20; t += .02) { const p = q(t); if (Math.abs(p[1]) > 2.7 || Math.abs(p[0]) > 1.1 || p[2] < 0 || p[2] > 1.9) { a = null; continue; } const f = F(t); if (a !== null && a > 0 && f <= 0) { let l = t - .02, h = t; for (let k = 0; k < 30; k++) { const m = (l + h) / 2; F(m) > 0 ? l = m : h = m; } best = q(l); break; } a = f; } return best;
  };
  const out = {};
  for (const [nome, faccia, vista, segno, altre, tratti] of TRACCE) {
    let P = infittisci(punti2D(tratti), 6).map(p => appoggia(M.camere[vista], p[0], p[1], M.lati[vista], segno, faccia)).filter(Boolean).map(p => specchio(p, segno));
    if (P.length < 2) { console.log(nome, 'fuori superficie'); continue; }
    const viste = [`${vista}${segno < 0 ? '-' : '+'}`, ...altre.split(' ')].filter((v, i, a) => a.indexOf(v) === i).map(s => ({ v: s.slice(0, -1), s: s.endsWith('-') ? -1 : 1 })); let scarti = [];
    for (let giro = 0; giro < 14; giro++) {
      const R = giro < 4 ? 9 : giro < 8 ? 5 : 3, N = []; scarti = [];
      for (let i = 0; i < P.length; i++) {
        const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], t = b.map((x, k) => x - a[k]), tl = Math.hypot(...t) || 1, H = new Float64Array(9), B = new Float64Array(3), oss = [];
        for (const { v, s } of viste) {
          const C = M.camere[v], L = M.lati[v], q = proietta(C, specchio(p, s), L), qa = proietta(C, specchio(a, s), L), qb = proietta(C, specchio(b, s), L); let nx = -(qb[1] - qa[1]), ny = qb[0] - qa[0]; const l = Math.hypot(nx, ny); if (l < .8 || q[0] < 3 || q[1] < 3 || q[0] > L[0] - 3 || q[1] > L[1] - 3) continue; nx /= l; ny /= l;
          const g = aggancia(grigio(v), q[0], q[1], nx, ny, R); if (!g) continue; const J = [0, 1, 2].map(k => { const h = [...p]; h[k] += 1e-4; const r = proietta(C, specchio(h, s), L); return ((r[0] - q[0]) * nx + (r[1] - q[1]) * ny) / 1e-4; }); oss.push([J, g[0], g[1] * (+v === vista ? 1.5 : 1)]);
        }
        const med = oss.map(o => Math.abs(o[1])).sort((x, y) => x - y)[oss.length >> 1] ?? 0; for (const [J, r, w0] of oss) { const w = w0 / (1 + (r / Math.max(1.2, med)) ** 2); for (let k = 0; k < 3; k++) { B[k] += w * J[k] * r; for (let m = 0; m < 3; m++) H[k * 3 + m] += w * J[k] * J[m]; } scarti.push(Math.min(9, Math.abs(r))); }
        const forza = giro < 4 ? 3e3 : 6e2; for (let k = 0; k < 3; k++) { H[k * 4] += forza; for (let m = 0; m < 3; m++) H[k * 3 + m] += 4e5 * t[k] * t[m] / tl / tl; } // fermo lungo la curva, poco vincolato di traverso
        const x = risolvi(H, B, 3) ?? [0, 0, 0], len = Math.hypot(...x), m = Math.min(1, .03 / (len || 1)); N.push(p.map((c, k) => c + x[k] * m));
      }
      P = N.map((p, i) => i && i < N.length - 1 ? p.map((c, k) => c * .5 + (N[i - 1][k] + N[i + 1][k]) * .25) : p); // liscia: elimina gli agganci sbagliati isolati
      // angoli veri: la lisciatura li arrotonda di pochi mm, accettabile
    }
    out[nome] = P.map(p => p.map(c => +c.toFixed(4))); scarti.sort((a, b) => a - b); console.log(nome.padEnd(16), String(P.length).padStart(3), 'punti, scarto mediano', scarti[scarti.length >> 1]?.toFixed(2), ' 80%', scarti[scarti.length * .8 | 0]?.toFixed(2), 'px   x', Math.min(...P.map(p => p[0])).toFixed(3), Math.max(...P.map(p => p[0])).toFixed(3), ' y', Math.min(...P.map(p => p[1])).toFixed(3), Math.max(...P.map(p => p[1])).toFixed(3), ' z', Math.min(...P.map(p => p[2])).toFixed(3), Math.max(...P.map(p => p[2])).toFixed(3));
  }
  write('data/espace/curve.json', JSON.stringify(out));
  const dir = process.argv[2]; if (dir) for (const v of Object.keys(M.camere)) { const im = leggi(nomeImg(+v)); for (const [n, P] of Object.entries(out)) for (const s of [-1, 1]) for (let i = 1; i < P.length; i++) { const a = proietta(M.camere[v], specchio(P[i - 1], s), M.lati[v]), b = proietta(M.camere[v], specchio(P[i], s), M.lati[v]); linea(im, a[0], a[1], b[0], b[1], s < 0 ? [255, 40, 0] : [0, 160, 0]); } salva(im, `${dir}/curve_${v}.png`); }
}
