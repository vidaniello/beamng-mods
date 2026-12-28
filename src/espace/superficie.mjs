// Superficie liscia della carrozzeria: pezzi regolari (fianco, padiglione, tetto, parabrezza, cofano, muso, coda) raccordati fra loro.
// f(p) < 0 dentro l'auto, > 0 fuori. node src/espace/superficie.mjs adatta i pezzi alle curve misurate -> data/espace/superficie.json
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { write } from '../lib.mjs';
import { proietta, raggio, risolvi } from './camere.mjs';

// spline cubica su griglia regolare; pari = simmetrica rispetto a u = 0
export class Spl {
  constructor(u0, u1, nu, v0, v1, nv, pari = false, c = null) { Object.assign(this, { u0, u1, nu, v0, v1, nv, pari }); this.du = (u1 - u0) / (nu - 1); this.dv = (v1 - v0) / (nv - 1); this.W = nu + (pari ? 1 : 2); this.c = c ?? new Float64Array(this.W * (nv + 2)); this.o = [0, 0, 0]; }
  idx(i, j) { return this.pari ? (i < 0 ? -i : i) + j * this.W + this.W : i + 1 + (j + 1) * this.W; }
  // valore e derivate in this.o
  val(u, v) {
    if (this.pari) u = Math.abs(u); let a = (u - this.u0) / this.du, b = (v - this.v0) / this.dv, eu = 0, ev = 0;
    if (a < 0) { eu = a; a = 0; } if (a > this.nu - 1) { eu = a - this.nu + 1; a = this.nu - 1; } if (b < 0) { ev = b; b = 0; } if (b > this.nv - 1) { ev = b - this.nv + 1; b = this.nv - 1; }
    const i = Math.min(this.nu - 2, a | 0), j = Math.min(this.nv - 2, b | 0), s = a - i, t = b - j, S = [(1 - s) ** 3 / 6, (3 * s ** 3 - 6 * s * s + 4) / 6, (-3 * s ** 3 + 3 * s * s + 3 * s + 1) / 6, s ** 3 / 6], T = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    const DS = [-((1 - s) ** 2) / 2, (3 * s * s - 4 * s) / 2, (-3 * s * s + 2 * s + 1) / 2, s * s / 2], DT = [-((1 - t) ** 2) / 2, (3 * t * t - 4 * t) / 2, (-3 * t * t + 2 * t + 1) / 2, t * t / 2];
    let f = 0, fu = 0, fv = 0; for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const k = this.c[this.idx(i + p - 1, j + q - 1)]; f += k * S[p] * T[q]; fu += k * DS[p] * T[q]; fv += k * S[p] * DT[q]; }
    const o = this.o; o[0] = f + eu * fu + ev * fv; o[1] = fu / this.du; o[2] = fv / this.dv; return o; // fuori griglia prosegue dritta
  }
  tocca(u, v) { if (this.pari) u = Math.abs(u); const t = (x, a, d, n) => Math.min(n - 2, Math.max(0, Math.min(n - 1, (x - a) / d)) | 0), i = t(u, this.u0, this.du, this.nu), j = t(v, this.v0, this.dv, this.nv), o = new Set(); for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) o.add(this.idx(i + p - 1, j + q - 1)); return o; } // nodi da cui dipende il valore
  json() { const { u0, u1, nu, v0, v1, nv, pari } = this; return { u0, u1, nu, v0, v1, nv, pari, c: Array.from(this.c, x => +x.toFixed(5)) }; }
  static da(j) { return new Spl(j.u0, j.u1, j.nu, j.v0, j.v1, j.nv, j.pari, Float64Array.from(j.c)); }
}
const smax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * h * k / 6; };
const smin = (a, b, k) => -smax(-a, -b, k);

export const Z_CODA = .6765; // bordo alto della fascia nera posteriore: sopra il portellone, sotto il paraurti
export class Corpo {
  constructor(j) { this.s = j ? Object.fromEntries(Object.entries(j).map(([k, v]) => [k, Spl.da(v)])) : {
    fianco: new Spl(-2.3, 2.5, 15, .1, 1.18, 8), vetri: new Spl(-1.5, 2.1, 5, 1, 1.7, 3), tetto: new Spl(0, .75, 4, -.9, 2.2, 7, true), parabrezza: new Spl(0, .75, 4, -1.8, -.7, 4, true), cofano: new Spl(0, .85, 5, -2.3, -1.4, 5, true), muso: new Spl(0, .9, 8, .1, 1, 7, true), coda: new Spl(0, .9, 8, .6, 1.75, 7, true), codab: new Spl(0, .9, 8, .2, .7, 4, true) }; }
  parti(x, y, z) { // distanze (circa) dai singoli pezzi. Il paraurti posteriore sporge dal portellone: sotto Z_CODA la coda ha una forma sua
    const S = this.s, ax = Math.abs(x), q = (d, o) => d / Math.sqrt(1 + o[1] * o[1] + o[2] * o[2]); let o;
    o = S.fianco.val(y, z); const a = q(ax - o[0], o); o = S.vetri.val(y, z); const b = q(ax - o[0], o); o = S.tetto.val(x, y); const c = q(z - o[0], o); o = S.parabrezza.val(x, y); const d = q(z - o[0], o); o = S.cofano.val(x, y); const e = q(z - o[0], o); o = S.muso.val(x, z); const f = q(o[0] - y, o); o = (z < Z_CODA ? S.codab : S.coda).val(x, z); const g = q(y - o[0], o); return [a, b, c, d, e, f, g];
  }
  f(x, y, z) {
    const [a, b, c, d, e, m, r] = this.parti(x, y, z), lato = z < .8 ? a : smin(a, b, .02), alto = smax(smax(c, d, .16), e, .03); let f = smax(alto, lato, .09); if (y < -1) f = smax(f, m, .07); if (y > 1) f = smax(f, r, .1); return f;
  }
  normale(p) { const h = 1e-4, g = [0, 1, 2].map(k => { const a = [...p], b = [...p]; a[k] += h; b[k] -= h; return this.f(...a) - this.f(...b); }), l = Math.hypot(...g) || 1; return g.map(v => v / l); }
  // da un punto interno verso l'esterno: primo passaggio per la superficie
  esci(o, d, max = 3) { let a = 0, fa = this.f(...o); for (let t = .02; t <= max; t += .02) { const f = this.f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (fa <= 0 && f > 0) { let l = a, h = t; for (let k = 0; k < 24; k++) { const m = (l + h) / 2; this.f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) > 0 ? h = m : l = m; } return o.map((v, i) => v + d[i] * l); } a = t; fa = f; } return null; }
  // dall'esterno verso l'interno: il punto visibile da fuori
  entra(o, d, max = 3) { let a = 0, fa = this.f(...o); for (let t = .02; t <= max; t += .02) { const f = this.f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (fa > 0 && f <= 0) { let l = a, h = t; for (let k = 0; k < 24; k++) { const m = (l + h) / 2; this.f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) > 0 ? l = m : h = m; } return o.map((v, i) => v + d[i] * l); } a = t; fa = f; } return null; }
  json() { return Object.fromEntries(Object.entries(this.s).map(([k, v]) => [k, v.json()])); }
}
export const caricaCorpo = () => new Corpo(JSON.parse(fs.readFileSync('data/espace/superficie.json', 'utf8')));

// sagome (bordo dell'auto contro lo sfondo), lette sui ritagli: [vista, x0, y0, scala, punti]
const SAGOME = [
  [12, 400, 170, 3, [[240, 120], [300, 130], [360, 140], [440, 153], [500, 166], [540, 181]]], [12, 100, 150, 3, [[262, 80], [230, 100], [200, 128], [175, 160], [150, 205], [133, 250], [120, 295], [113, 325]]],
  [9, 0, 0, 2.2, [[600, 55], [700, 45], [800, 38], [900, 34], [990, 33]]], [9, 0, 0, 2.2, [[185, 620], [172, 660], [158, 710]]],
  [14, 140, 90, 2.5, [[215, 80], [190, 110], [150, 180], [115, 250], [90, 310], [70, 370], [55, 440], [45, 500], [38, 570]]], [14, 140, 90, 2.5, [[391, 58], [500, 56], [600, 55], [700, 57]]],
  [1, 300, 150, 2.4, [[905, 145], [940, 200], [965, 260], [985, 320], [1000, 400], [1008, 480]]], [18, 470, 150, 2.6, [[60, 38], [130, 33], [200, 31]]], [18, 470, 150, 2.6, [[780, 80], [820, 130], [860, 195], [890, 270], [905, 340], [910, 420]]],
  [18, 140, 120, 2.5, [[235, 390], [190, 435], [150, 480], [100, 540]]], [0, 400, 170, 2.7, [[850, 440], [880, 490], [930, 560], [965, 630]]], [0, 180, 60, 3, [[180, 105], [130, 165], [90, 230], [60, 310], [40, 390]]], [10, 160, 0, 1.6, [[80, 640], [60, 690], [30, 760]]],
];
const PESI = { fascia_su: 1, fascia_giu: 1, nebbia: .03, vetro_su: 0, labbro: 0, fanale_rosso: 0, targa_nicchia: .1, lunotto: .15, striscia_su: .4, striscia2_su: .2, striscia2_giu: .3, striscia_giu: .3, paraurti_post: .5, portellone_b: .05, montante: .1, montante_b: .2, porta_post: .15, porta_ant: .3, v_quarto: .5, v_post: .5, v_post_su: .5, v_post_a: .5, v_post_giu: .5, v_ant_p: .5, v_ant_su: .5, v_ant_a: .5, v_ant_giu: .5, v_tri: .5, sotto: .7, porta_ant_b: .05 };
const S0 = { fianco: .87, vetri: .7, tetto: 1.68, parabrezza: 1.4, cofano: 1, muso: -2.2, coda: 2.3, codab: 2.35 }; // partenza

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const M = JSON.parse(fs.readFileSync('data/espace/misure.json', 'utf8')), K = JSON.parse(fs.readFileSync('data/espace/curve.json', 'utf8')), B = new Corpo(), nomi = Object.keys(B.s);
  const dati = []; for (const [n, P] of Object.entries(K)) { const w = PESI[n] ?? 1; if (w) for (const p of P) dati.push([Math.abs(p[0]), p[1], p[2], w, n]); }
  for (const k of ['HF', 'HR']) for (const [a, b] of [[-.07, 0], [.07, 0], [0, .05], [0, -.05]]) { const p = M.punti[k]; dati.push([p[0] + .012, p[1] + a, p[2] + b, 1, k]); } // intorno alle maniglie, incassate di un centimetro
  for (const p of dati) if (p[4] === 'striscia_su') p[2] = Math.min(p[2], Z_CODA - .002); else if (p[4] === 'fanale' || p[4] === 'targa_nicchia') p[2] = Math.max(p[2], Z_CODA + .002);
  for (const [k, w] of [['ant', .2], ['badge', 2], ['ugello', .4], ['PD', .3]]) dati.push([...M.punti[k], w, k]);
  for (const [x, y, z] of [[0, -.5, 1.676], [0, -.2, 1.692], [0, .2, 1.703], [0, .7, 1.712], [0, 1.2, 1.714], [0, 1.6, 1.71], [.35, .2, 1.694], [.35, .7, 1.702], [.35, 1.2, 1.704]]) dati.push([x, y, z, .6, 'colmo']); // sul tetto bianco i render non hanno linee: bombatura di circa 3 cm
  const PZ = { fianco: 0, vetri: 1, tetto: 2, parabrezza: 3, cofano: 4, muso: 5, coda: 6, codab: 6 }, chi = { cintura: 'fianco', gocciolatoio: 'vetri', fascia_su: 'fianco', fascia_giu: 'fianco', arco_ant: 'fianco', arco_post: 'fianco', porta_ant: 'fianco', porta_ant_b: 'fianco', montante: 'fianco', montante_b: 'fianco', porta_post: 'fianco', porta_post_b: 'fianco', sotto: 'fianco', fanale: 'fianco', portellone: 'coda', lunotto: 'coda', striscia_su: 'codab', striscia_giu: 'codab', striscia2_su: 'codab', striscia2_giu: 'codab', paraurti_post: 'codab', targa_nicchia: 'coda', faro: 'muso', faro_sep: 'muso', calandra: 'cofano', striscia_a_su: 'muso', striscia_a_giu: 'muso', nebbia: 'muso', bocca_giu: 'muso', cofano: 'cofano', parabrezza_giu: 'cofano', parabrezza_lato: 'parabrezza', parabrezza_su: 'parabrezza', vetro_lato: 'parabrezza', vetro_su: 'parabrezza', ant: 'tetto', badge: 'cofano', HF: 'fianco', HR: 'fianco', ugello: 'coda', PD: 'coda' };
  // pezzo per pezzo ai minimi quadrati (i valori ai nodi entrano in modo lineare): buona partenza
  const lisci = (s, w) => { const R = []; const I = (i, j) => s.idx(i, j), i0 = s.pari ? 0 : -1; for (let j = -1; j <= s.nv; j++) for (let i = i0; i <= s.nu; i++) { if (i + 1 <= s.nu && (s.pari || i - 1 >= -1)) R.push([[I(i - 1, j), w], [I(i, j), -2 * w], [I(i + 1, j), w]]); if (j - 1 >= -1 && j + 1 <= s.nv) R.push([[I(i, j - 1), w], [I(i, j), -2 * w], [I(i, j + 1), w]]); } return R; };
  const lisci3 = (s, w) => { const R = [], i0 = s.pari ? 0 : -1, t = [-w, 3 * w, -3 * w, w]; for (let j = -1; j <= s.nv; j++) for (let i = i0; i <= s.nu; i++) { if (i + 2 <= s.nu && (s.pari || i - 1 >= -1)) R.push(t.map((a, k) => [s.idx(i - 1 + k, j), a])); if (j - 1 >= -1 && j + 2 <= s.nv) R.push(t.map((a, k) => [s.idx(i, j - 1 + k), a])); } return R; }; // variazione di curvatura: gli angoli restano tondi, le superfici tese
  for (const n of nomi) {
    const s = B.s[n], N = s.c.length, H = new Float64Array(N * N), b = new Float64Array(N); s.c.fill(0); const agg = (R, y, w) => { for (const [i, a] of R) { b[i] += w * a * y; for (const [j, c] of R) H[i * N + j] += w * a * c; } };
    for (const [x, y, z, w, c] of dati) { let k = chi[c] ?? (c.startsWith('v_') ? 'vetri' : ''); if (n === 'muso' && c === 'calandra' || n === 'coda' && c === 'fanale') k = n; if (k !== n) continue; const [u, v, t] = n === 'fianco' || n === 'vetri' ? [y, z, x] : n === 'muso' || n.startsWith('coda') ? [x, z, y] : [x, y, z]; const R = []; for (let i = 0; i < N; i++) { s.c[i] = 1; const q = s.val(u, v)[0]; s.c[i] = 0; if (Math.abs(q) > 1e-9) R.push([i, q]); } agg(R, t, w); }
    if (n === 'tetto') for (const [x, y, z] of [[.62, -.66, 1.62], [.62, 0, 1.64], [.62, .8, 1.665], [.62, 1.57, 1.69], [0, 0, 1.69], [0, .8, 1.72], [0, 1.6, 1.72], [0, 2.05, 1.70], [.6, 2.05, 1.67]]) { const R = []; for (let i = 0; i < N; i++) { s.c[i] = 1; const q = s.val(x, y)[0]; s.c[i] = 0; if (Math.abs(q) > 1e-9) R.push([i, q]); } agg(R, z, .3); }
    for (const R of lisci(s, .15)) agg(R, 0, 1); for (let i = 0; i < N; i++) { H[i * N + i] += 1e-5; b[i] += 1e-5 * S0[n]; } s.c.set(risolvi(H, b, N));
  }
  const raggi = SAGOME.flatMap(([v, x0, y0, k, P]) => P.map(p => [raggio(M.camere[v], x0 + p[0] / k, y0 + p[1] / k, M.lati[v]), v]));
  const minRaggio = ([o, d]) => { let best = 9, bt = 0; const F = t => { const y = o[1] + d[1] * t, x = o[0] + d[0] * t, z = o[2] + d[2] * t; return Math.abs(y) > 2.8 || Math.abs(x) > 1.2 || z < .1 || z > 2 ? 9 : B.f(x, y, z); }; for (let t = 1; t < 22; t += .06) { const f = F(t); if (f < best) { best = f; bt = t; } } for (let h = .03; h > .002; h /= 2) for (const s of [-h, h]) { const f = F(bt + s); if (f < best) { best = f; bt += s; } } return bt; };
  const N = nomi.map(n => B.s[n].c.length), tot = N.reduce((a, b) => a + b, 0), chiave = []; nomi.forEach(n => { for (let i = 0; i < B.s[n].c.length; i++) chiave.push([B.s[n], i]); });
  const REG = nomi.flatMap((n, k) => { const o = N.slice(0, k).reduce((a, b) => a + b, 0); return [...lisci(B.s[n], .012), ...lisci3(B.s[n], { fianco: .15, vetri: .3, tetto: .3, parabrezza: .3, cofano: .1, muso: .12, coda: .2, codab: .2 }[n])].map(R => R.map(([i, a]) => [i + o, a])); });
  const rapporto = t => { const e = {}; for (const [x, y, z, , c] of dati) (e[c] ??= []).push(Math.abs(B.f(x, y, z)) * 1e3); console.log(t, Object.entries(e).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b) / v.length).toFixed(1)}`).join(', ')); };
  rapporto('partenza (mm):'); let lam = 1e-3;
  for (let giro = 0; giro < 16; giro++) {
    const tr = raggi.map(([r]) => minRaggio(r)), P = [...dati.map(([x, y, z, w]) => [x, y, z, w]), ...raggi.map(([[o, d]], i) => [o[0] + d[0] * tr[i], o[1] + d[1] * tr[i], o[2] + d[2] * tr[i], 3])];
    const res = () => P.map(p => B.f(p[0], p[1], p[2])), r = res(), sig = Math.max(.008, .05 * .7 ** giro), H = new Float64Array(tot * tot), b = new Float64Array(tot), W = P.map((p, i) => p[3] / (1 + (r[i] / sig) ** 2)); // robusto: gli agganci sbagliati contano poco
    const usa = chiave.map(() => []); { let o = 0; for (const n of nomi) { const s = B.s[n]; P.forEach(([x, y, z], m) => { if (n === 'muso' && y >= -1 || n.startsWith('coda') && (y <= 1 || (n === 'codab') !== (z < Z_CODA))) return; for (const i of s.tocca(...(n === 'fianco' || n === 'vetri' ? [y, z] : n === 'muso' || n.startsWith('coda') ? [x, z] : [x, y]))) usa[o + i].push(m); }); o += s.c.length; } }
    const J = Array.from({ length: P.length }, () => []); chiave.forEach(([s, i], k) => { const v = s.c[i]; s.c[i] = v + 1e-5; for (const m of usa[k]) { const d = (B.f(P[m][0], P[m][1], P[m][2]) - r[m]) / 1e-5; if (Math.abs(d) > 1e-9) J[m].push([k, d]); } s.c[i] = v; });
    J.forEach((R, m) => { for (const [i, a] of R) { b[i] -= W[m] * a * r[m]; for (const [j, c] of R) H[i * tot + j] += W[m] * a * c; } }); const c0 = chiave.map(([s, i]) => s.c[i]);
    for (const R of REG) { const y = R.reduce((s, [i, a]) => s + a * c0[i], 0); for (const [i, a] of R) { b[i] -= a * y; for (const [j, c] of R) H[i * tot + j] += a * c; } }
    const costo = () => { let s = 0; res().forEach((v, m) => { s += P[m][3] * sig * sig * Math.log(1 + (v / sig) ** 2); }); for (const R of REG) { const y = R.reduce((q, [i, a]) => q + a * chiave[i][0].c[chiave[i][1]], 0); s += y * y; } return s; }, k0 = costo(); let ok = 0;
    for (let t = 0; t < 8 && !ok; t++) { const A = Float64Array.from(H); for (let i = 0; i < tot; i++) A[i * tot + i] += lam * H[i * tot + i] + 1e-6; const x = risolvi(A, b, tot); if (x) { chiave.forEach(([s, i], k) => { s.c[i] = c0[k] + x[k]; }); if (costo() < k0) { ok = 1; lam /= 4; break; } } lam *= 6; chiave.forEach(([s, i], k) => { s.c[i] = c0[k]; }); }
    const sr = raggi.map(([[o, d]], i) => Math.abs(B.f(o[0] + d[0] * tr[i], o[1] + d[1] * tr[i], o[2] + d[2] * tr[i]))); console.log('giro', giro, 'costo', k0.toExponential(3), 'punti', (P.slice(0, dati.length).reduce((s, p) => s + Math.abs(B.f(p[0], p[1], p[2])), 0) / dati.length * 1e3).toFixed(2), 'mm, sagome', (sr.reduce((a, c) => a + c, 0) / sr.length * 1e3).toFixed(1), 'mm'); if (!ok) break;
  }
  { const tr = raggi.map(([r]) => minRaggio(r)); let i = 0; console.log('sagome (mm):', SAGOME.map(([v, , , , P]) => { let s = 0; for (const _ of P) { const [[o, d]] = raggi[i]; s += Math.abs(B.f(o[0] + d[0] * tr[i], o[1] + d[1] * tr[i], o[2] + d[2] * tr[i])); i++; } return v + ': ' + (s / P.length * 1e3).toFixed(0); }).join(', ')); }
  rapporto('fine (mm):'); write('data/espace/superficie.json', JSON.stringify(B.json()));
  // quote principali
  const q = (o, d) => B.entra(o, d)?.map(v => v.toFixed(3)).join(' '); for (const z of [.3, .55, .7, .9, 1.1, 1.3, 1.5]) console.log('z', z, 'muso', q([0, -3, z], [0, 1, 0]), '| coda', q([0, 3, z], [0, -1, 0]), '| fianco y=0', q([1.4, 0, z], [-1, 0, 0])); for (const y of [-2.1, -1.8, -1.5, -1, -.8, -.5, 0, .7, 1.4, 1.9, 2.1]) console.log('y', y, 'alto', q([0, y, 2.4], [0, 0, -1]), '| x=.5', q([.5, y, 2.4], [0, 0, -1]));
}
