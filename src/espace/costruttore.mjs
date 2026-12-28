// Costruzione dei pezzi: pannelli appoggiati alla carrozzeria e solidi semplici (tubi, scatole, tornitura, estrusioni).
import { caricaCorpo } from './superficie.mjs';
import { ASSE_C, ASSE_M } from './linee.mjs';
import { antiorario, area, dalBordo, dentro, riempi, ritira } from './piano.mjs';

export const B = caricaCorpo(), S = 1.15; // S: i domini cilindrici si misurano in metri (angolo x raggio medio)
const vec = { add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, x: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] };
export const { add, norm, dot } = vec, croce = vec.x;
export const DOM = {
  lato: { a: p => [p[1], p[2]], da: (u, v) => B.entra([1.02, u, v], [-1, 0, 0], .6), verso: 1 },
  alto: { a: p => [p[0], p[1]], da: (u, v) => B.entra([u, v, 1.78], [0, 0, -1], 1.4), verso: 1 },
  muso: { a: p => [Math.atan2(p[0], ASSE_M - p[1]) * S, p[2]], da: (u, v) => { const a = u / S, s = Math.sin(a), c = Math.cos(a); return B.entra([s * 1.42, ASSE_M - c * 1.42, v], [-s, c, 0], 1.3); }, verso: 1 },
  coda: { a: p => [Math.atan2(p[0], p[1] - ASSE_C) * S, p[2]], da: (u, v) => { const a = u / S, s = Math.sin(a), c = Math.cos(a); return B.entra([s * 1.56, ASSE_C + c * 1.56, v], [-s, -c, 0], 1.4); }, verso: -1 },
}; // verso: +1 se un contorno antiorario nel dominio e' antiorario visto da fuori
const memo = new Map();
export function punto(dom, u, v) { const k = `${dom}${Math.round(u * 1e5)},${Math.round(v * 1e5)}`; let r = memo.get(k); if (r === undefined) { const p = DOM[dom].da(u, v); r = p ? { p, n: B.normale(p) } : null; memo.set(k, r); } return r; }
export const normaleB = p => B.normale(p);

const portaOmbra = (h, g, gia) => { if (!g.ao && !h.ao) return; h.ao = Array.from(h.ao ?? Array(gia).fill(1)); for (let i = 0; i < g.v.length / 3; i++) h.ao.push(g.ao ? g.ao[i] : 1); }; // ombra per vertice, se gia' calcolata
export class Pezzi { // raccolta di maglie: nome del pezzo -> materiale -> vertici
  constructor() { this.m = new Map(); }
  maglia(nome, mat) { const k = nome + '|' + mat; let g = this.m.get(k); if (!g) this.m.set(k, g = { nome, m: mat, v: [], n: [], uv: [], i: [] }); return g; }
  metti(nome, mat, V, N, UV, T) { const g = this.maglia(nome, mat), o = g.v.length / 3; V.forEach((p, i) => { g.v.push(p[0], p[1], p[2]); g.n.push(...N[i]); g.uv.push(...(UV?.[i] ?? [p[1], p[2]])); }); for (const t of T) g.i.push(o + t[0], o + t[1], o + t[2]); }
  aggiungi(P) { for (const g of P.m.values()) { const h = this.maglia(g.nome, g.m), o = h.v.length / 3; portaOmbra(h, g, o); for (const k of ['v', 'n', 'uv']) for (const x of g[k]) h[k].push(x); for (const i of g.i) h.i.push(o + i); } return this; }
  trasforma(f, fn = f, gira = false) { for (const g of this.m.values()) { for (let i = 0; i < g.v.length; i += 3) { const p = f([g.v[i], g.v[i + 1], g.v[i + 2]]), n = norm(fn([g.n[i], g.n[i + 1], g.n[i + 2]])); for (let k = 0; k < 3; k++) { g.v[i + k] = p[k]; g.n[i + k] = n[k]; } } if (gira) for (let i = 0; i < g.i.length; i += 3) [g.i[i + 1], g.i[i + 2]] = [g.i[i + 2], g.i[i + 1]]; } return this; }
  copia(rinomina = n => n, rimat = m => m) { const o = new Pezzi(); for (const g of this.m.values()) { const h = o.maglia(rinomina(g.nome), rimat(g.m)), b = h.v.length / 3; portaOmbra(h, g, b); for (const k of ['v', 'n', 'uv']) for (const x of g[k]) h[k].push(x); for (const i of g.i) h.i.push(b + i); } return o; }
  specchia(rinomina, rimat) { return this.copia(rinomina, rimat).trasforma(p => [-p[0], p[1], p[2]], p => [-p[0], p[1], p[2]], true); }
  elenco() { return [...this.m.values()].filter(g => g.i.length); }
  triangoli() { let s = 0; for (const g of this.m.values()) s += g.i.length / 3; return s; }
}

// bordi: elenco di coppie [rientro, quota, angolo] (angolo 0 = come la superficie, 90 = verso fuori dal pannello)
export const LAMIERA = [[[0, -.013, 90], [0, -.0022, 88]], [[0, -.0022, 62], [.0022, 0, 6]]]; // risvolto e spigolo smussato
export const FILO = [[[0, -.004, 90], [0, -.0005, 90]]];
export const bombato = (h, r = .012) => [[[0, -.002, 90], [0, h * .35, 84]], [[0, h * .35, 84], [r * .3, h * .78, 52]], [[r * .3, h * .78, 52], [r, h, 8]]];
// pannello da un contorno nel dominio; i vertici con u = 0 stanno sulla mezzeria: li' niente fessura ne' risvolto
export function pannello(Z, nome, mat, dom, poly, { buchi = [], passo = .04, gioco = .0018, bordi = LAMIERA, bordiBuchi = bordi, quota = 0, rilievo = null, uv = null, extra = [], matBordo = null, saldi = null, rovescia = false } = {}) {
  const D = DOM[dom], mezz = dom === 'lato' ? () => false : p => Math.abs(p[0]) < 2e-4, rit = (P, d) => { const Q = ritira(P, d); return Q.map((q, i) => saldi?.(P[i]) ? P[i] : mezz(P[i]) ? [0, q[1] + (Math.abs(q[1] - P[i][1]) > Math.abs(d) * 3 ? P[i][1] - q[1] : 0)] : q); };
  const fitto = P => P.flatMap((p, i) => { const q = P[(i + 1) % P.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / passo / 1.25); return Array.from({ length: Math.max(1, n) }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n].map((v, e) => n ? v : p[e])); }); // nelle punte strette il ritiro (e con lui il rilievo) si riduce: K = frazione ammessa per ogni vertice
  const strette = (P, dm) => { if (dm < .004) return null; const A = area(P) > 0; return P.map((_, i) => i).map(i => { let k = 1; for (; k > .05; k *= .7) { const q = rit(P, dm * k)[i]; if (mezz(P[i]) || dentro(P, q[0], q[1]) === A && dalBordo(P, q[0], q[1]) > dm * k * .8) break; } return k; }); }, addolcisci = K => { if (!K) return null; for (let g = 0; g < 4; g++) K = K.map((k, i) => Math.min(k, (K[(i + 1) % K.length] + K[(i + K.length - 1) % K.length]) / 2 + .12)); return K; };
  const base = [antiorario(poly), ...buchi.map(b => antiorario(b).reverse())].map(fitto).map(P => gioco ? rit(P, gioco) : P);
  const hF = (bordi.at(-1)?.[1][1] ?? 0); const KK = base.map((P, a) => addolcisci(strette(P, Math.max(0, ...(a ? bordiBuchi : bordi).flat().map(b => b[0]))))), ritK = (P, a, d) => { const K = KK[a], Q = rit(P, d); return !K || !d ? Q : P.map((p, i) => [p[0] + (Q[i][0] - p[0]) * K[i], p[1] + (Q[i][1] - p[1]) * K[i]]); };
  const su = (q, h) => { const r = punto(dom, q[0], q[1]); if (!r) return null; const k = quota + h + (rilievo ? rilievo(q[0], q[1]) : 0); return { p: add(r.p, r.n, k), n: r.n }; };
  const finale = base.map((P, a) => ritK(P, a, (a ? bordiBuchi : bordi).at(-1)?.[1][0] ?? 0)), F = riempi(finale[0], finale.slice(1), passo, extra);
  const punte = KK[0] && hF > 0 ? finale[0].map((q, i) => [q[0], q[1], Math.sqrt(KK[0][i])]).filter(q => q[2] < .98) : [], qk = q => { let k = 1; for (const a of punte) k = Math.min(k, a[2] + Math.hypot(a[0] - q[0], a[1] - q[1]) * 12); return k; };
  const V = [], N = [], UV = [], ok = []; for (const q of F.P) { const s = su(q, hF * qk(q)); ok.push(!!s); V.push(s?.p ?? [0, 0, 0]); N.push(s?.n ?? [0, 0, 1]); UV.push(uv ? uv(q, s?.p) : q); }
  if (rilievo) F.P.forEach((q, i) => { if (!ok[i]) return; const e = 2e-3, a = su([q[0] + e, q[1]], 0), b = su([q[0] - e, q[1]], 0), c = su([q[0], q[1] + e], 0), d = su([q[0], q[1] - e], 0); if (a && b && c && d) { let n = norm(croce(add(a.p, b.p, -1), add(c.p, d.p, -1))); if (dot(n, N[i]) < 0) n = n.map(x => -x); N[i] = n; } });
  const gira = D.verso < 0 !== rovescia; if (rovescia) for (let i = 0; i < N.length; i++) N[i] = N[i].map(x => -x); const T = F.tri.filter(t => t.every(i => ok[i])).map(t => gira ? [t[0], t[2], t[1]] : t); Z.metti(nome, mat, V, N, UV, T);
  base.forEach((P, a) => { for (const [A, C] of a ? bordiBuchi : bordi) {
    const RA = ritK(P, a, A[0]), RC = ritK(P, a, C[0]), n = P.length, v = [], nn = [], u = [], t = [];
    const fuori = P.map((p, i) => { const q = P[(i + n - 1) % n], r = P[(i + 1) % n], s = punto(dom, p[0], p[1]), s1 = punto(dom, q[0], q[1]), s2 = punto(dom, r[0], r[1]); if (!s || !s1 || !s2) return null; let tg = norm(add(s2.p, s1.p, -1)); if (mezz(p)) tg = norm(mezz(r) ? add(s.p, s1.p, -1) : add(s2.p, s.p, -1)); const o = croce(tg, s.n); return D.verso < 0 ? o.map(x => -x) : o; });
    for (const [R, [, h, ang]] of [[RA, A], [RC, C]]) R.forEach((q, i) => { const s = su(q, h > 0 && KK[a] ? h * Math.sqrt(KK[a][i]) : h), c = Math.cos(ang * Math.PI / 180), e = Math.sin(ang * Math.PI / 180); v.push(s?.p ?? [0, 0, 0]); nn.push(s && fuori[i] ? norm(add(s.n.map(x => x * c * (rovescia ? -1 : 1)), fuori[i], e)) : [0, 0, 1]); u.push(uv ? uv(q, s?.p) : q); });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (mezz(P[i]) && mezz(P[j]) || saldi?.(P[i]) && saldi?.(P[j]) || [i, j].some(k => !fuori[k])) continue; const q = [[i, j, n + j], [i, n + j, n + i]]; for (const w of q) t.push(gira ? [w[0], w[2], w[1]] : w); } Z.metti(nome, matBordo ?? mat, v, nn, u, t);
  } });
}
// nastro lungo una linea del dominio, largo l, a una certa quota (sfondo scuro delle fessure, guarnizioni)
export function nastro(Z, nome, mat, dom, linea, l, h, bomb = 0) {
  const n = linea.length, v = [], N = [], uv = [], t = [], K = bomb ? [-1, -.6, 0, .6, 1] : [-1, 1]; let s = 0;
  linea.forEach((p, i) => { const a = linea[Math.max(0, i - 1)], b = linea[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; if (i) s += Math.hypot(p[0] - linea[i - 1][0], p[1] - linea[i - 1][1]); const c = punto(dom, p[0], p[1]); for (const k of K) { const q = punto(dom, p[0] + m[0] * l / 2 * k, p[1] + m[1] * l / 2 * k) ?? c, lat = c && q ? norm(add(q.p, c.p, -1)) : [0, 0, 0]; v.push(q ? add(q.p, q.n, h + bomb * (1 - k * k)) : [0, 0, 0]); N.push(q ? norm(bomb && k ? add(q.n, lat, Math.abs(k) * 1.1) : q.n) : [0, 0, 1]); uv.push([s, k]); } });
  const m = K.length, g = DOM[dom].verso < 0; for (let i = 0; i + 1 < n; i++) for (let k = 0; k + 1 < m; k++) { const a = i * m + k, b = a + 1, c = a + m, d = c + 1; for (const w of [[a, c, b], [c, d, b]]) t.push(g ? [w[0], w[2], w[1]] : w); } Z.metti(nome, mat, v, N, uv, t);
}

// ---- solidi ----
export function scatola(Z, nome, mat, c, d, r = 0, ruota = null) { // centro, dimensioni, smusso
  const v = [], n = [], uv = [], t = [], h = d.map(x => x / 2), R = Math.min(r, ...h.map(x => x * .98));
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, e = (a + 2) % 3, o = v.length, U = R ? [-h[b], -h[b] + R, h[b] - R, h[b]] : [-h[b], h[b]], W = R ? [-h[e], -h[e] + R, h[e] - R, h[e]] : [-h[e], h[e]], nu = U.length; for (const w of W) for (const u of U) { const p = [0, 0, 0]; p[a] = s * h[a]; p[b] = u; p[e] = w; let m = [0, 0, 0]; m[a] = s; if (R) { const k = p.map((x, i) => Math.max(-h[i] + R, Math.min(h[i] - R, x))), q = add(p, k, -1); m = norm(q); for (let i = 0; i < 3; i++) p[i] = k[i] + m[i] * R; } v.push(p); n.push(m); uv.push([u, w]); }
    for (let j = 0; j + 1 < W.length; j++) for (let i = 0; i + 1 < nu; i++) { const q = o + j * nu + i, L = [[q, q + 1, q + nu + 1], [q, q + nu + 1, q + nu]]; for (const w of L) t.push(s > 0 ? w : [w[0], w[2], w[1]]); } }
  Z.metti(nome, mat, v.map(p => add(c, ruota ? ruota(p) : p)), n.map(p => ruota ? ruota(p) : p), uv, t);
}
// tubo a sezione qualunque lungo un percorso: sezione [[a, b]...] antioraria, asse iniziale "su"
export function condotto(Z, nome, mat, P, sez, { su = [0, 0, 1], tappi = true, scala = null, liscia = true, chiuso = false } = {}) {
  const n = P.length, m = sez.length, v = [], N = [], uv = [], t = []; let s = 0; const F = P.map((p, i) => { const a = P[chiuso ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[chiuso ? (i + 1) % n : Math.min(n - 1, i + 1)], T = norm(add(b, a, -1)); let L = croce(su, T); if (Math.hypot(...L) < 1e-3) L = croce([0, 1, 0], T); L = norm(L); return { T, L, U: croce(T, L) }; });
  const ns = sez.map((q, i) => { const a = sez[(i + m - 1) % m], b = sez[(i + 1) % m], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d]; });
  P.forEach((p, i) => { if (i) s += Math.hypot(...add(p, P[i - 1], -1)); const { L, U } = F[i], k = scala ? scala(i / (n - 1)) : 1, [ka, kb] = Array.isArray(k) ? k : [k, k]; sez.forEach((q, j) => { v.push(add(add(p, L, q[0] * ka), U, q[1] * kb)); N.push(norm(add(L.map(x => x * ns[j][0] / (ka || 1)), U, ns[j][1] / (kb || 1)))); uv.push([s, j / m]); }); });
  const giri = chiuso ? n : n - 1; for (let i = 0; i < giri; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) % n * m + j, d = (i + 1) % n * m + (j + 1) % m; t.push([a, b, d], [a, d, c]); }
  Z.metti(nome, mat, v, N, uv, t);
  if (tappi && !chiuso) for (const [i, g] of [[0, -1], [n - 1, 1]]) { const c = v.slice(i * m, (i + 1) * m), o = c.reduce((a, b) => add(a, b, 1 / m), [0, 0, 0]), d = F[i].T.map(x => x * g); Z.metti(nome, mat, [o, ...c], Array(m + 1).fill(d), null, c.map((_, j) => g > 0 ? [0, 1 + j, 1 + (j + 1) % m] : [0, 1 + (j + 1) % m, 1 + j])); }
}
export const cerchio = (r, n = 12, rb = r) => Array.from({ length: n }, (_, i) => [r * Math.cos(i / n * 2 * Math.PI), rb * Math.sin(i / n * 2 * Math.PI)]);
export const tubo = (Z, nome, mat, P, r, n = 10, o = {}) => condotto(Z, nome, mat, P, cerchio(r, n), o);
// tornitura intorno all'asse x: profilo [[raggio, x, (spigolo)]...]; le normali seguono il profilo, "vivo" spezza lo spigolo
export function tornio(Z, nome, mat, prof, n = 48, c = [0, 0, 0], arco = [0, 2 * Math.PI], raggioVar = null) {
  const v = [], N = [], uv = [], t = []; for (let k = 0; k + 1 < prof.length; k++) { if (prof[k][2] === 'salta') continue; const A = prof[k], C = prof[k + 1], nn = (a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1; return [-d[1] / l, d[0] / l]; }, m = nn(A, C), m0 = k && !A[2] ? norm2(m, nn(prof[k - 1], A)) : m, m1 = k + 2 < prof.length && !C[2] ? norm2(m, nn(C, prof[k + 2])) : m, o = v.length;
    for (let i = 0; i <= n; i++) { const a = arco[0] + (arco[1] - arco[0]) * i / n, s = Math.sin(a), q = Math.cos(a); for (const [P, w] of [[A, m0], [C, m1]]) { const r = raggioVar ? raggioVar(P[0], a, P[1]) : [P[0], P[1]]; v.push([c[0] + r[1], c[1] + s * r[0], c[2] + q * r[0]]); N.push([-w[1], -s * w[0], -q * w[0]]); uv.push([.5 + s * P[0], .5 + q * P[0]]); } }
    for (let i = 0; i < n; i++) { const a = o + i * 2, b = a + 1, d = a + 2, e = a + 3; t.push([a, d, b], [d, e, b]); } }
  // normali e verso coerenti: si orientano secondo il triangolo
  for (const q of t) { const p = q.map(i => v[i]), g = croce(add(p[1], p[0], -1), add(p[2], p[0], -1)); if (dot(g, N[q[0]]) + dot(g, N[q[1]]) + dot(g, N[q[2]]) < 0) [q[1], q[2]] = [q[2], q[1]]; } Z.metti(nome, mat, v, N, uv, t);
}
const norm2 = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
// materiali visibili da tutte e due le parti: non vanno raddoppiati, o le due facce sovrapposte sfarfallano
export const BIFACCIALI = new Set(['buio', 'sottoscocca', 'lamiera_int', 'plastica_int', 'plastica_scura', 'tessuto', 'tessuto_lato', 'tessuto_pl', 'cintura', 'moquette', 'cielo', 'plancia_su', 'plancia_giu', 'plastica_chiara', 'antirombo', 'feltro', 'etichetta', 'lamiera_scudo', 'carbonio', 'plastica_nera', 'fodera_gialla', 'alcantara', 'cintura_rossa']);
// superficie da una griglia di punti (righe x colonne) con normali mediate
export function griglia(Z, nome, mat, G, { gira = false, uv = null, doppio = false } = {}) {
  const r = G.length, c = G[0].length, v = G.flat(), N = v.map(() => [0, 0, 0]), t = []; for (let j = 0; j + 1 < r; j++) for (let i = 0; i + 1 < c; i++) { const a = j * c + i, b = a + 1, d = a + c, e = d + 1; t.push(...(gira ? [[a, d, b], [b, d, e]] : [[a, b, d], [b, e, d]])); }
  for (const q of t) { const g = croce(add(v[q[1]], v[q[0]], -1), add(v[q[2]], v[q[0]], -1)); for (const i of q) N[i] = add(N[i], g); } const chiave = p => p.map(x => Math.round(x * 2e4)).join(), som = new Map(); v.forEach((p, i) => { const k = chiave(p); som.set(k, add(som.get(k) ?? [0, 0, 0], N[i])); }); // punti coincidenti: stessa normale
  Z.metti(nome, mat, v, v.map(p => norm(som.get(chiave(p)))), uv ? v.map((p, i) => uv(p, i % c / (c - 1), (i / c | 0) / (r - 1))) : v.map((p, i) => [i % c / (c - 1), (i / c | 0) / (r - 1)]), t); if (doppio && !BIFACCIALI.has(mat)) griglia(Z, nome, mat, G, { gira: !gira, uv });
}
