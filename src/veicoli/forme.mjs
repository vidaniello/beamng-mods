// Forme per modellare veicoli: pelli fra sezioni, tubi, ruote, scritte. Tutto finisce in un elenco di triangoli { m, p, uv, n }.
import { Mesh } from '../lib.mjs';
import { normali, riduci, salda } from '../semplifica.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cro = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nor = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
export const tri = (Z, m, a, b, c, uv = [[0, 0], [1, 0], [1, 1]]) => { const n = cro(sub(b, a), sub(c, a)); if (Math.hypot(...n) < 1e-10) return; const u = nor(n); Z.push({ m, p: [a, b, c], uv, n: [u, u, u] }); };
export const quad = (Z, m, a, b, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => { tri(Z, m, a, b, c, [uv[0], uv[1], uv[2]]); tri(Z, m, a, c, d, [uv[0], uv[2], uv[3]]); };
const curva = (t, e) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** e, Math.sign(s) * Math.abs(s) ** e]; }; // e = 1 ellisse, verso 0 squadrato
export const giro = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 2 * Math.PI));
// anello verticale a quota y: mezza larghezza w, da z0 a z1; e: quanto e' squadrato
export const inY = (y, w, z0, z1, { e = .55, n = 14, x = 0, su = 0 } = {}) => giro(n, t => { const [c, s] = curva(t, e), z = (z0 + z1) / 2 + s * (z1 - z0) / 2; return [x + c * w * (1 - su * Math.max(0, s)), y, z]; });
// anello orizzontale a quota z, da yf (davanti) a yb
export const inZ = (z, yf, yb, w, { e = .6, n = 14, x = 0, punta = 0 } = {}) => giro(n, t => { const [c, s] = curva(t, e); return [x + c * w * (1 - punta * Math.max(0, -s)), (yf + yb) / 2 + s * (yb - yf) / 2, z]; });
// anello largo w e spesso h attorno a un punto, con direzione di marcia d (nel piano y-z)
export const lungo = (c, d, w, h, { e = .6, n = 10 } = {}) => { const u = nor([0, -d[2], d[1]]); return giro(n, t => { const [a, b] = curva(t, e); return [c[0] + a * w, c[1] + u[1] * b * h, c[2] + u[2] * b * h]; }); };
export function pelle(Z, m, R, { tappi = [1, 1], mat = null } = {}) { // mat(k, i): materiale diverso per alcune facce
  const T = [], n = R[0].length; for (let k = 1; k < R.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = mat?.(k - 1, i) ?? m; if (q) quad(T, q, R[k - 1][i], R[k - 1][j], R[k][j], R[k][i], [[i / n, k - 1], [(i + 1) / n, k - 1], [(i + 1) / n, k], [i / n, k]]); }
  for (const [r, s, on] of [[R[0], -1, tappi[0]], [R.at(-1), 1, tappi[1]]]) { if (!on) continue; const c = [0, 1, 2].map(e => r.reduce((a, p) => a + p[e], 0) / n), q = typeof on === 'string' ? on : m; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s > 0 ? tri(T, q, c, r[i], r[j]) : tri(T, q, c, r[j], r[i]); } }
  let v = 0; for (const t of T) { const [a, b, c] = t.p, x = cro(b, c); v += a[0] * x[0] + a[1] * x[1] + a[2] * x[2]; } if (!tappi[0] || !tappi[1]) { const g = [0, 1, 2].map(e => T.reduce((s, t) => s + t.p[0][e], 0) / T.length); v = 0; for (const t of T) { const d = sub(t.p[0], g); v += d[0] * t.n[0][0] + d[1] * t.n[0][1] + d[2] * t.n[0][2]; } }
  for (const t of T) { if (v < 0) { t.p.reverse(); t.uv.reverse(); t.n = t.n.map(q => q.map(x => -x)); } Z.push(t); }
}
export function tubo(Z, m, P, r, n = 6, tappi = 1) { const R = P.map((p, i) => { const d = nor(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])), t = Math.abs(d[2]) < .9 ? [0, 0, 1] : [1, 0, 0], X = nor(cro(d, t)), Y = cro(d, X), q = Array.isArray(r) ? r[i] : r; return giro(n, a => [0, 1, 2].map(e => p[e] + q * (Math.cos(a) * X[e] + Math.sin(a) * Y[e]))); }); pelle(Z, m, R, { tappi: [tappi, tappi] }); }
export function cassa(Z, m, x0, x1, y0, y1, z0, z1, s = 0) { pelle(Z, m, [[y0, s], [y1, s]].map(([y, q]) => [[x0 + q, y, z0], [x1 - q, y, z0], [x1, y, z1], [x0, y, z1]])); }
export function disco(Z, m, c, r, asse, n = 14, d = 1, uv = null) { const A = asse === 'x' ? [[0, d, 0], [0, 0, 1]] : [[d, 0, 0], [0, 0, 1]], P = giro(n, a => [0, 1, 2].map(e => c[e] + r * (Math.cos(a) * A[0][e] + Math.sin(a) * A[1][e]))), U = giro(n, a => uv ? [uv[0] + (uv[2] - uv[0]) * (.5 + .5 * Math.cos(a)), uv[1] + (uv[3] - uv[1]) * (.5 + .5 * Math.sin(a))] : [.5, .5]), C = uv ? [(uv[0] + uv[2]) / 2, (uv[1] + uv[3]) / 2] : [.5, .5]; for (let i = 0; i < n; i++) tri(Z, m, c, P[i], P[(i + 1) % n], [C, U[i], U[(i + 1) % n]]); }
// ruota di moto: gomma tonda, cerchio a razze, mozzo, disco del freno
export function ruota(Z, c, R, L, { n = 18, razze = 5, gomma = 'vv_gomma', cerchio = 'vv_cerchio', freno = 0 } = {}) {
  const prof = [[-.42, .74], [-.5, .84], [-.38, .955], [0, 1], [.38, .955], [.5, .84], [.42, .74]], P = (a, x, r) => [c[0] + x, c[1] + r * Math.cos(a), c[2] + r * Math.sin(a)];
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; for (let k = 1; k < prof.length; k++) { const [x0, r0] = prof[k - 1], [x1, r1] = prof[k]; quad(Z, gomma, P(a, x0 * L, r0 * R), P(b, x0 * L, r0 * R), P(b, x1 * L, r1 * R), P(a, x1 * L, r1 * R)); } for (const [r0, r1, x] of [[.74, .66, .36]]) for (const g of [1, -1]) { const q = [P(a, g * .42 * L, r0 * R), P(b, g * .42 * L, r0 * R), P(b, g * x * L, r1 * R), P(a, g * x * L, r1 * R)]; g > 0 ? quad(Z, cerchio, ...q.reverse()) : quad(Z, cerchio, ...q); } quad(Z, cerchio, P(a, .36 * L, .66 * R), P(b, .36 * L, .66 * R), P(b, -.36 * L, .66 * R), P(a, -.36 * L, .66 * R)); }
  for (let i = 0; i < razze; i++) { const a = i / razze * 2 * Math.PI + .3, w = razze > 6 ? .1 : .16; pelle(Z, cerchio, [[.12, .03, w * 1.3], [.4, .022, w * .7], [.68, .024, w]].map(([r, sx, da]) => { const q = d => a + d * da / Math.max(.35, r) * .5; return [P(q(-1), -sx, r * R), P(q(1), -sx, r * R), P(q(1), sx, r * R), P(q(-1), sx, r * R)]; }), { tappi: [0, 0] }); }
  tubo(Z, 'vv_metallo', [[c[0] - L * .42, c[1], c[2]], [c[0] + L * .42, c[1], c[2]]], R * .17, 8); if (freno) for (const g of [1, -1]) disco(Z, 'vv_disco', [c[0] + freno * (L * .5 + .004 * g), c[1], c[2]], R * .4, 'x', 16, -g * Math.sign(1));
}
export const sposta = (Z, f) => Z.map(t => ({ ...t, p: t.p.map(f), uv: t.uv, n: t.n }));
// chiude l'elenco in un modello liscio (spigoli vivi oltre l'angolo dato), anche ridotto a circa "meta" triangoli
export function finisci(Z, { angolo = 38, meta = 0, peso = {} } = {}) { let M = salda(Z, 1e-4); if (meta && M.T.length > meta) M = riduci(M, meta, { peso, cuciture: false }); return normali(M, angolo); }
export function inMesh(M, dove = new Mesh()) { const by = new Map(); for (const t of M.T) { if (!by.has(t.m)) by.set(t.m, []); by.get(t.m).push(t); } for (const [k, L] of by) { const v = [], n = [], uv = [], i = [], id = new Map(); for (const t of L) t.v.forEach((p, e) => { const h = [p, ...t.uv[e].map(x => x.toFixed(4)), ...t.n[e].map(x => x.toFixed(2))].join(); let j = id.get(h); if (j === undefined) { id.set(h, j = v.length / 3); v.push(...M.P[p]); uv.push(...t.uv[e]); n.push(...t.n[e]); } i.push(j); }); dove.raw(k, v, n, uv, i); } return dove; }
// scritta piatta (riquadro dell'atlante) su un punto: u, v = assi larghezza e altezza in metri; doppia = leggibile da un lato solo
export const scritta = (Z, m, c, u, v, [u0, v0, u1, v1]) => { const P = (a, b) => [0, 1, 2].map(e => c[e] + u[e] * a + v[e] * b); quad(Z, m, P(-.5, -.5), P(.5, -.5), P(.5, .5), P(-.5, .5), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); };
