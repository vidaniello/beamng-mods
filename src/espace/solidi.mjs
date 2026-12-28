// Solidi e superfici per interni e meccanica: si orientano da soli, cosi' nessuna faccia resta girata.
import { add, cerchio, condotto, croce, dot, griglia, norm, Pezzi, scatola } from './costruttore.mjs';

export const mix = (a, b, t) => a + (b - a) * t, lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), fra = (x, a, b) => Math.max(a, Math.min(b, x)), dolce = (x, a, b) => { const t = fra((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const serie = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

// percorso curvo che passa per i punti dati
export function filo(P, passo = .02) {
  const o = [], n = P.length; for (let i = 0; i + 1 < n; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n - 1, i + 2)], m = Math.max(1, Math.round(Math.hypot(...add(c, b, -1)) / passo)); for (let k = 0; k < m; k++) { const t = k / m, t2 = t * t, t3 = t2 * t; o.push(b.map((_, e) => .5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t2 + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t3))); } } o.push(P.at(-1)); return o;
}
// terna locale: z esce dalla superficie, y va verso l'alto, x di conseguenza
export function terna(o, z, su = [0, 0, 1]) { z = norm(z); let x = croce(su, z); if (Math.hypot(...x) < 1e-3) x = [1, 0, 0]; x = norm(x); return { o, x, y: croce(z, x), z }; }
export function posa(Z, P, F, rinomina) { // porta nella terna un pezzo costruito nell'origine
  const v = (p, o) => [0, 1, 2].map(i => o[i] + F.x[i] * p[0] + F.y[i] * p[1] + F.z[i] * p[2]), gira = dot(croce(F.x, F.y), F.z) < 0; Z.aggiungi(P.copia(rinomina).trasforma(p => v(p, F.o), p => v(p, [0, 0, 0]), gira)); return Z;
}
const centro = P => P.reduce((s, p) => add(s, p, 1 / P.length), [0, 0, 0]);
// superficie aperta, visibile dal punto "da" (oppure dalla direzione "verso")
export function foglio(Z, nome, mat, G, { da = null, verso = null, uv = null, doppio = false } = {}) {
  let s = 0; for (let j = 0; j + 1 < G.length; j++) for (let i = 0; i + 1 < G[0].length; i++) { const a = G[j][i], b = G[j][i + 1], c = G[j + 1][i], d = G[j + 1][i + 1], n = croce(add(d, a, -1), add(c, b, -1)), m = centro([a, b, c, d]); s += dot(n, verso ?? add(da, m, -1)); } griglia(Z, nome, mat, G, { gira: s < 0, uv, doppio });
}
// solido da sezioni chiuse (stesso numero di punti), con i tappi
export function solido(Z, nome, mat, S, { tappi = true, uv = null } = {}) {
  const V = S.flat(), c = centro(V), G = S.map(r => [...r, r[0]]); let vol = 0; const tr = (a, b, d) => { vol += dot(add(a, c, -1), croce(add(b, c, -1), add(d, c, -1))); }, tetr = (a, b, d) => dot(add(a, c, -1), croce(add(b, c, -1), add(d, c, -1)));
  for (let j = 0; j + 1 < G.length; j++) for (let i = 0; i + 1 < G[0].length; i++) { const a = G[j][i], b = G[j][i + 1], d = G[j + 1][i], e = G[j + 1][i + 1]; tr(a, b, d); tr(b, e, d); } griglia(Z, nome, mat, G, { gira: vol < 0, uv });
  if (tappi) for (const R of [S[0], S.at(-1)]) { const o = centro(R), n = R.length; let w = 0; for (let i = 0; i < n; i++) w += tetr(o, R[i], R[(i + 1) % n]); const m = norm(R.reduce((q, p, i) => add(q, croce(add(p, o, -1), add(R[(i + 1) % n], o, -1))), [0, 0, 0])).map(x => w < 0 ? -x : x); Z.metti(nome, mat, [o, ...R], Array(n + 1).fill(m), null, R.map((_, i) => w < 0 ? [0, 1 + (i + 1) % n, 1 + i] : [0, 1 + i, 1 + (i + 1) % n])); }
}
// rettangolo con angoli tondi, nel piano locale
export function tondo(l, h, r, n = 4) { const o = [], a = l / 2 - r, b = h / 2 - r; for (const [x, y, w] of [[a, b, 0], [-a, b, 1], [-a, -b, 2], [a, -b, 3]]) for (let i = 0; i <= n; i++) { const t = (w + i / n) * Math.PI / 2; o.push([x + r * Math.cos(t), y + r * Math.sin(t)]); } return o; }
export const ellisse = (a, b, n = 28) => cerchio(a, n, b);
// lastra sagomata: contorno 2D, da z0 a z1 con lo spigolo smussato
export function lastra(Z, nome, mat, C, z0, z1, sm = .002) { const g = C.reduce((s, p) => [s[0] + p[0] / C.length, s[1] + p[1] / C.length], [0, 0]), k = d => C.map(p => { const l = Math.hypot(p[0] - g[0], p[1] - g[1]) || 1, q = Math.max(0, (l - d) / l); return [g[0] + (p[0] - g[0]) * q, g[1] + (p[1] - g[1]) * q]; }), S = [[k(0), z0], [k(0), z1 - sm], [k(0), z1 - sm], [k(sm), z1]]; solido(Z, nome, mat, S.map(([P, z]) => P.map(p => [...p, z]))); }
// cavita': bordo 2D, scavata fino a -h; si vede da fuori (z positiva)
export function cavita(Z, nome, mat, C, h, matFondo = mat, k = .92) { const A = C.map(p => [...p, 0]), B = C.map(p => [p[0] * k, p[1] * k, -h]), chiudi = R => [...R, R[0]]; foglio(Z, nome, mat, [chiudi(A), chiudi(B)], { da: [0, 0, .02] }); foglio(Z, nome, matFondo, [chiudi(B), chiudi(B.map(p => [0, 0, -h]))], { verso: [0, 0, 1] }); }
// maniglia o vaschetta incassata: la cornice sporge di h e lascia vedere il fondo, senza dover forare la superficie sotto
export function vaschetta(Z, nome, mat, C, h, matFondo = mat, bordo = .009) { const R = (d, z) => C.map(([x, y]) => { const l = Math.hypot(x, y) || 1; return [x * (l + d) / l, y * (l + d) / l, z]; }), G = [R(bordo * 1.5, -.003), R(bordo, h * .7), R(bordo * .55, h), R(.001, h), R(0, h * .8), R(-.004, .0012)].map(r => [...r, r[0]]); foglio(Z, nome, mat, G, { verso: [0, 0, 1] }); const f = R(-.004, .0012); foglio(Z, nome, matFondo, [[...f, f[0]], [...f, f[0]].map(() => [0, 0, .001])], { verso: [0, 0, 1] }); }
export function cil(Z, nome, mat, a, b, r, k = 16, sm = .0015, r2 = r) { // cilindro (o cono) con lo spigolo smussato
  const d = add(b, a, -1), l = Math.hypot(...d) || 1, u = norm(d), s = Math.min(sm, l / 3), su = Math.abs(u[2]) > .9 ? [0, 1, 0] : [0, 0, 1], R = [r - sm, r, r2, r2 - sm]; condotto(Z, nome, mat, [a, add(a, u, s), add(b, u, -s), b], cerchio(1, k), { su, scala: t => Math.max(1e-4, R[Math.round(t * 3)]) });
}
export function bullone(Z, nome, p, d, r = .007, mat = 'metallo') { // rondella e testa esagonale: solo le facce che si vedono
  const F = terna(p, d), giro = (n, q, h) => Array.from({ length: n + 1 }, (_, i) => { const w = i / n * 2 * Math.PI; return add(add(add(p, F.x, q * Math.cos(w)), F.y, q * Math.sin(w)), F.z, h); }); for (const [n, q, h] of [[10, r * 1.6, .002], [6, r, r * 1.1]]) { const A = giro(n, q, -.003), B = giro(n, q, h); for (let i = 0; i < n; i++) { const m = norm(add(add(add(A[i], A[i + 1]), p, -2), F.z, -dot(add(add(A[i], A[i + 1]), p, -2), F.z))); Z.metti(nome, mat, [A[i], A[i + 1], B[i], B[i + 1]], Array(4).fill(m), null, [[0, 1, 3], [0, 3, 2]]); } const c = add(p, F.z, h); Z.metti(nome, mat, [c, ...B.slice(0, n)], Array(n + 1).fill(F.z), null, B.slice(0, n).map((_, i) => [0, 1 + i, 1 + (i + 1) % n])); }
}
// tubo di gomma: liscio o corrugato, con le fascette alle estremita'
export function manicotto(Z, nome, mat, P, r, { k = 12, corr = 0, fasc = true, passo = .02, r2 = r } = {}) {
  const Q = filo(P, corr ? .0045 : passo), n = Q.length - 1; let v = Q[1].map((x, i) => Math.abs(x - Q[0][i])); const su = v[2] > Math.max(v[0], v[1]) ? [0, 1, 0] : [0, 0, 1];
  // terna trasportata lungo il percorso: il tubo non si attorciglia
  const T = Q.map((_, i) => norm(add(Q[Math.min(n, i + 1)], Q[Math.max(0, i - 1)], -1))); let L = norm(croce(su, T[0])); const G = Q.map((p, i) => { L = norm(add(L, T[i], -dot(L, T[i]))); const U = croce(T[i], L), q = mix(r, r2, i / n) * (corr ? 1 + corr * Math.cos(i * Math.PI) : 1); return Array.from({ length: k + 1 }, (_, j) => { const w = j / k * 2 * Math.PI; return add(add(p, L, q * Math.cos(w)), U, q * Math.sin(w)); }); });
  griglia(Z, nome, mat, G, { gira: false, uv: (p, u, t) => [u * r * 6, t * n * passo] }); for (const [i, s] of [[0, -1], [n, 1]]) { const R = G[i].slice(0, k); Z.metti(nome, mat, [Q[i], ...R], Array(k + 1).fill(T[i].map(x => x * s)), null, R.map((_, j) => s > 0 ? [0, 1 + j, 1 + (j + 1) % k] : [0, 1 + (j + 1) % k, 1 + j])); }
  if (fasc) for (const [i, s, q] of [[0, 1, r], [n, -1, r2]]) { const a = add(Q[i], T[i], s * .008), b = add(Q[i], T[i], s * .017); cil(Z, nome, 'metallo', a, b, q * (1 + Math.abs(corr)) + .0016, k, .0005); }
}
export const cavo = (Z, nome, mat, P, r = .0035, k = 6) => manicotto(Z, nome, mat, P, r, { k, fasc: false, passo: .03 });
export const cassa = (Z, nome, mat, c, d, r = .01, stringi = 0, ruota = null) => scatola(Z, nome, mat, c, d, r, p => { const k = 1 - stringi * (p[2] / d[2] + .5), q = [p[0] * k, p[1] * k, p[2]]; return ruota ? ruota(q) : q; }); // scatola con le pareti inclinate
export const gX = a => p => [p[0], p[1] * Math.cos(a) - p[2] * Math.sin(a), p[1] * Math.sin(a) + p[2] * Math.cos(a)], gY = a => p => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)], gZ = a => p => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];
export { Pezzi };
