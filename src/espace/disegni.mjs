// Disegni a colori delle superfici: stoffe, moquette, griglie, etichette. Servono sia per le texture del mod sia per le anteprime.
import { hash } from '../lib.mjs';

const mod = (a, n) => ((a % n) + n) % n;
export const rumore = (x, y, n, s) => { const f = (i, j) => hash(mod(i, n) * 7919 + mod(j, n) * 104729 + s * 131), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (f(i, j) * (1 - a) + f(i + 1, j) * a) * (1 - b) + (f(i, j + 1) * (1 - a) + f(i + 1, j + 1) * a) * b; };
// tratti sottili e ondulati, come il filo chiaro delle stoffe Renault di quegli anni; si ripetono senza giunte
function tratti(N, quanti, lungo, dir, apertura, seme, spess = .55) {
  const o = new Float32Array(N * N); let s = seme * 1000; const r = () => hash(s++); for (let k = 0; k < quanti; k++) { let x = r() * N, y = r() * N, a = dir + (r() - .5) * apertura, w = (r() - .5) * .03; const m = lungo * (.4 + r()), f = .35 + .65 * r(); for (let i = 0; i < m; i += .5) { a += w * .5; if (r() < .02) w = (r() - .5) * .05; x += Math.cos(a) * .5; y += Math.sin(a) * .5; const q = f * Math.min(1, i / 8, (m - i) / 8); for (const [dx, dy, p] of [[0, 0, 1], [1, 0, spess * .5], [0, 1, spess * .5]]) { const c = mod(Math.round(y) + dy, N) * N + mod(Math.round(x) + dx, N); o[c] = Math.max(o[c], q * p); } } } return o;
}
const memo = {}, una = (k, f) => memo[k] ??= f(), ovatta = (x, y, N, a, s) => a * (rumore(x / 2, y / 2, N / 2, s) - .5) + a * .7 * (rumore(x / 9, y / 9, Math.round(N / 9), s + 1) - .5);
const stoffa = (N, chiave, base, filo, q, lungo, dir, ap, seme, gr) => (x, y) => { const t = una(chiave, () => tratti(N, q, lungo, dir, ap, seme))[y * N + x], g = ovatta(x, y, N, gr, seme); return base.map((b, i) => b + g + (filo[i] - b) * t); };
export const DISEGNI = { // nome: [lato in pixel, colore(x, y) in 0..255]
  tessuto: [512, stoffa(512, 't', [62, 65, 77], [100, 103, 118], 620, 46, .9, .9, 1, 18)],
  tessuto_lato: [256, (x, y) => { const g = ovatta(x, y, 256, 18, 5); return [48 + g, 51 + g, 63 + g]; }],
  tessuto_pl: [512, stoffa(512, 'p', [56, 60, 73], [96, 101, 117], 300, 60, .25, 1.0, 2, 14)],
  moquette: [256, (x, y) => { const g = ovatta(x, y, 256, 26, 8); return [27 + g, 30 + g, 41 + g]; }],
  griglia_alt: [128, (x, y) => { const a = mod(x, 16) - 7.5, b = mod(y + (((x / 16) | 0) & 1) * 8, 16) - 7.5; return Math.hypot(a, b) < 4.6 ? [10, 10, 12] : [66, 67, 73]; }],
  tappeto: [128, (x, y) => { const a = Math.abs(mod(x + y, 32) - 16) / 16, b = Math.abs(mod(x - y, 32) - 16) / 16, k = Math.min(a, b) < .16 ? 12 : 0, g = ovatta(x, y, 128, 6, 4); return [20 + k + g, 20 + k + g, 21 + k + g]; }],
  cintura: [64, (x, y) => { const k = (mod(x + Math.abs(mod(y, 16) - 8), 8) < 4 ? 7 : 0) + (x < 4 || x > 59 ? -8 : 0); return [32 + k, 32 + k, 35 + k]; }],
  etichetta: [256, (x, y) => { // foglio di avvertenze: quadri bianchi con figure e righe di testo finte
    const c = (x / 64) | 0, r = (y / 64) | 0, u = x % 64, v = y % 64; if (u < 4 || u > 60 || v < 5 || v > 59) return [52, 52, 55]; const q = hash(c * 7 + r * 31 + 5); if (v > 44) { if (u < 9 || u > 55) return [225, 226, 224]; const alto = v < 49 && v > 45; return alto ? (hash(((u / 4) | 0) + c * 17 + r * 5) > .25 ? [215, 120, 20] : [225, 226, 224]) : (v - 45) % 4 < 2 && hash((u / 3 | 0) + v * 13 + c) > .3 ? [60, 60, 62] : [225, 226, 224]; } const a = u - 32, b = v - 25, d = Math.hypot(a, b); if (q < .35) return d < 15 && d > 11 || Math.abs(a) < 2 && Math.abs(b) < 8 ? [30, 30, 32] : [225, 226, 224]; if (q < .7) return Math.abs(a) < 15 && Math.abs(b) < 10 && (Math.abs(a) > 11 || Math.abs(b) > 7 || Math.abs(a) < 2) ? [30, 30, 32] : [225, 226, 224]; return b > -13 && b < 12 && Math.abs(a) < (b + 13) * .6 && !(Math.abs(a) < (b + 5) * .5 && b < 8) ? [205, 150, 20] : [225, 226, 224]; }],
  feltro: [256, (x, y) => { const p = Math.hypot(mod(x, 64) - 32, mod(y, 64) - 32), g = ovatta(x, y, 256, 16, 11) - (p < 5 ? 12 : 0); return [38 + g, 38 + g, 40 + g]; }],
  lamine: [128, (x, y) => { const k = mod(y, 8) < 2 ? -52 : mod(x, 32) < 3 ? 26 : 0, g = ovatta(x, y, 128, 10, 6); return [108 + k + g, 110 + k + g, 114 + k + g]; }],
  carbonio: [64, (x, y) => { const a = ((x >> 3) + (y >> 3)) & 1, t = a ? mod(x, 8) : mod(y, 8), k = 16 + 20 * Math.sin((t + .5) / 8 * Math.PI) + (a ? 8 : 0); return [k, k, k * 1.05]; }],
  lamiera_scudo: [128, (x, y) => { const g = 40 * (rumore(x / 8, y / 8, 16, 15) - .5) + 24 * (rumore(x / 3, y / 3, 43, 16) - .5); return [150 + g, 150 + g, 152 + g]; }],
  ruggine: [256, (x, y) => { const a = rumore(x / 14, y / 14, 18, 31), b = rumore(x / 4, y / 4, 64, 32), k = a * .7 + b * .3; return [68 + 58 * k, 54 + 30 * k, 45 + 18 * k]; }],
};
const lin = v => (v / 255) ** 2.2;
export function campione(nome, scala = 1) { // colore lineare alle coordinate u, v: per il visualizzatore
  const D = DISEGNI[nome]; if (!D) return null; const [N, f] = D, T = una('T' + nome, () => { const t = new Float32Array(N * N * 3); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = f(x, y); for (let e = 0; e < 3; e++) t[(y * N + x) * 3 + e] = lin(Math.max(0, Math.min(255, c[e]))); } return t; }); return (u, v) => { const x = mod(Math.floor(u * scala * N), N), y = mod(Math.floor(-v * scala * N), N), o = (y * N + x) * 3; return [T[o], T[o + 1], T[o + 2]]; };
}
