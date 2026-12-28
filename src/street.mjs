// Arredo stradale: marciapiedi con cordolo, oggetti riconosciuti nelle foto (Mapillary), alberi visti nell'ortofoto.
import { area, clamp, Grid, hash, segDist, segHit } from './lib.mjs';

const ang = (w, i) => { const a = w.pts[Math.max(0, i - 1)], b = w.pts[Math.min(w.pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [(b.x - a.x) / l, (b.y - a.y) / l]; };

export function roadIndex(ways) { const g = new Grid(20); for (const w of ways) if (!w.rail) for (let i = 1; i < w.pts.length; i++) { const p = w.pts[i - 1], q = w.pts[i]; g.add([p.x, p.y], [q.x, q.y], { a: [p.x, p.y], b: [q.x, q.y], za: p.z, zb: q.z, hw: Math.max(w.w[i], w.w[i - 1]) / 2, w, deck: w.deck[i] || w.deck[i - 1] }); } return g; }
const nearest = (g, x, y, R, not = null) => { let b = null; for (const s of g.near([x - R, y - R], [x + R, y + R], 12)) { if (s.w === not) continue; const [d, t] = segDist(x, y, s.a, s.b); if (d - s.hw < R && (!b || d - s.hw < b.e)) b = { e: d - s.hw, d, t, s }; } return b; };

// striscia di marciapiede con cordolo: i = bordo strada, k = fine cordolo, o = lato interno; s = 1 se il marciapiede e' a sinistra
const lay = (mesh, S, s) => {
  for (let i = 1; i < S.length; i++) { const [a, b] = s > 0 ? [S[i], S[i - 1]] : [S[i - 1], S[i]], q = (m, l, uv) => mesh.quad(m, l, uv); // l'ordine tiene le facce verso l'alto e verso la strada
    q('pt_curb', [[...a.i, a.b], [...b.i, b.b], [...b.i, b.z], [...a.i, a.z]].reverse(), [[a.v, 0], [b.v, 0], [b.v, 0.4], [a.v, 0.4]].reverse());
    q('pt_curb', [[...a.i, a.z], [...b.i, b.z], [...b.k, b.z], [...a.k, a.z]].reverse(), [[a.v, 0.4], [b.v, 0.4], [b.v, 0.6], [a.v, 0.6]].reverse());
    q('pt_sidewalk', [[...a.k, a.z], [...b.k, b.z], [...b.o, b.zo], [...a.o, a.zo]].reverse(), [[a.v / 4, 0], [b.v / 4, 0], [b.v / 4, b.w / 4], [a.v / 4, a.w / 4]].reverse());
    if (!a.m || !b.m) q('pt_curb', [[...b.o, b.b], [...a.o, a.b], [...a.o, a.zo], [...b.o, b.zo]].reverse(), [[b.v, 0], [a.v, 0], [a.v, 0.4], [b.v, 0.4]].reverse()); }
};

// toglie le sezioni intermedie che stanno gia' sulla retta tra le vicine (3 cm)
function sfoltisci(S) {
  const out = [S[0]]; let a = 0; const ok = (a, b) => { const A = S[a], B = S[b], l = B.v - A.v; if (l > 26 || A.m !== B.m) return false; for (let k = a + 1; k < b; k++) { const M = S[k], t = (M.v - A.v) / (l || 1), f = (p, q, m) => Math.hypot(p[0] + (q[0] - p[0]) * t - m[0], p[1] + (q[1] - p[1]) * t - m[1]) > .04, g = (p, q, m) => Math.abs(p + (q - p) * t - m) > .025; if (M.m !== A.m || f(A.i, B.i, M.i) || f(A.o, B.o, M.o) || g(A.z, B.z, M.z) || g(A.zo, B.zo, M.zo)) return false; } return true; };
  for (let b = 1; b < S.length; b++) if (b === S.length - 1 || !ok(a, b + 1)) { out.push(S[b]); a = b; } return out;
}
export function sidewalks(ways, buildings, meshAt, ground, rg, skip = () => false) {
  const bg = new Grid(20), st = { tratti: 0, metri: 0 }, H = 0.14; for (const b of buildings) for (const r of b.rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; bg.add(p, q, [p, q]); });
  for (const w of ways) {
    if (w.rail || w.tunnel || !/^(primary|secondary|tertiary|residential|unclassified|living_street)$/.test(w.kind) || w.surface === 'dirt') continue; const main = /primary|secondary|tertiary/.test(w.kind);
    const P = []; for (let i = 0; i < w.pts.length; i++) { const p = w.pts[i]; if (i) { const q = w.pts[i - 1], d = Math.hypot(p.x - q.x, p.y - q.y), n = Math.ceil(d / 3); for (let k = 1; k < n; k++) { const t = k / n; P.push({ x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t, z: q.z + (p.z - q.z) * t, w: w.w[i - 1] + (w.w[i] - w.w[i - 1]) * t, u: [(p.x - q.x) / d, (p.y - q.y) / d], deck: w.deck[i] || w.deck[i - 1] }); } } P.push({ x: p.x, y: p.y, z: p.z, w: w.w[i], u: ang(w, i), deck: w.deck[i] }); }
    for (const s of [1, -1]) {
      let run = []; const flush = () => {
        run = run.slice(1, -1); // stacca dagli incroci
        if (run.length > 2) {
          const W = run.map((_, i) => { const a = run.slice(Math.max(0, i - 1), i + 2).map(r => r.sw); return Math.min(...a); }), { mesh, ox, oy } = meshAt(run[run.length >> 1].x, run[run.length >> 1].y); let v = 0; st.tratti++;
          const S = run.map((p, i) => { const nx = -p.u[1] * s, ny = p.u[0] * s, e = p.w / 2 - 0.12, h = i === 0 || i === run.length - 1 ? 0.01 : H, f = o => [p.x + nx * o - ox, p.y + ny * o - oy]; if (i) v += Math.hypot(p.x - run[i - 1].x, p.y - run[i - 1].y); const o = f(e + W[i]); return { i: f(e), k: f(e + 0.16), o, z: p.z + h, zo: Math.max(p.z + h, ground(o[0] + ox, o[1] + oy) + 0.03), b: p.z - 0.25, v, w: W[i], m: p.m }; }); st.metri += v;
          lay(mesh, sfoltisci(S), s);
        } run = [];
      };
      for (const p of P) {
        const nx = -p.u[1] * s, ny = p.u[0] * s, a = [p.x, p.y], far = [p.x + nx * 14, p.y + ny * 14]; let g = 14; for (const [c, d] of bg.near(a, far)) { const h = segHit(a, far, c, d); if (h) g = Math.min(g, h.t * 14); }
        const free = g - p.w / 2 - 0.05; let sw = g < 14 ? Math.min(free, main ? 2.6 : 1.8) : main ? 1.6 : 0; if (free < 0.65 || p.deck || skip(p.x + nx * (p.w / 2 + 0.3), p.y + ny * (p.w / 2 + 0.3))) sw = 0; // in piazza il cordolo sta sul contorno
        if (sw && [0.1, sw * 0.5, sw + 0.1].some(o => { const n = nearest(rg, p.x + nx * (p.w / 2 + o), p.y + ny * (p.w / 2 + o), 1, w); return n && n.e < 0.35; })) sw = 0; // incroci e passi
        if (sw < 0.65) flush(); else run.push({ ...p, sw, m: g < 14 && free <= sw + 0.01 });
      } flush();
    }
  }
  st.metri = Math.round(st.metri); return st;
}

// contorno antiorario di un'isola della piazza (cerchio o poligono convesso), rientrato di d metri
export function islandRing(s, d = 0) {
  if (s.r) return Array.from({ length: 36 }, (_, i) => [s.x + (s.r - d) * Math.cos(i / 18 * Math.PI), s.y + (s.r - d) * Math.sin(i / 18 * Math.PI)]);
  const p = area(s.poly) < 0 ? [...s.poly].reverse() : s.poly, n = p.length, L = p.map((a, i) => { const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a: [a[0] - u[1] * d, a[1] + u[0] * d], u }; });
  return p.map((_, i) => { const A = L[(i + n - 1) % n], B = L[i], c = A.u[0] * B.u[1] - A.u[1] * B.u[0]; if (Math.abs(c) < 1e-3) return B.a; const t = ((B.a[0] - A.a[0]) * B.u[1] - (B.a[1] - A.a[1]) * B.u[0]) / c; return [A.a[0] + A.u[0] * t, A.a[1] + A.u[1] * t]; });
}

// Piazza: marciapiede lungo il contorno (interrotto dove entrano le strade) e aiuole rialzate con eventuale muretto
export function square(z, meshAt, flatAt, ground, rg, inB) {
  const st = { cordolo: 0, aiuole: 0 }, H = 0.14, ring = area(z.poly) < 0 ? [...z.poly].reverse() : z.poly, n = ring.length, P = [];
  const { mesh, ox, oy } = meshAt(ring.reduce((a, p) => a + p[0], 0) / n, ring.reduce((a, p) => a + p[1], 0) / n);
  const row = (i, k, o, v, w, h) => { const zi = ground(...i), l = p => [p[0] - ox, p[1] - oy]; return { i: l(i), k: l(k), o: l(o), z: zi + h, zo: Math.max(zi + h, ground(...o) + 0.03), b: Math.min(zi, ground(...o)) - 0.25, v, w }; };
  // direzione esterna media ai vertici: niente fessure negli angoli
  const out = ring.map((p, i) => { const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], f = (q, r) => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]); return [(r[1] - q[1]) / l, -(r[0] - q[0]) / l]; }, u = f(a, p), v = f(p, b), m = [u[0] + v[0], u[1] + v[1]], l = Math.hypot(...m), c = Math.max(0.6, (u[0] * m[0] + u[1] * m[1]) / l); return [m[0] / l / c, m[1] / l / c]; });
  ring.forEach((p, i) => { const q = ring[(i + 1) % n], a = out[i], b = out[(i + 1) % n], N = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.5)); for (let k = 0; k < N; k++) { const t = k / N; P.push({ p: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], u: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }); } });
  for (const e of P) { const at = d => [e.p[0] + e.u[0] * d, e.p[1] + e.u[1] * d]; let w = 0; while (w < z.marciapiede && !inB(...at(w + 0.4))) w += 0.2; e.w = Math.min(w, z.marciapiede); e.ok = e.w > 0.6 && ![0.2, 1.2, 2.2].some(d => { const m = nearest(rg, ...at(d), 1); return m && m.e < 0.3; }); e.at = at; }
  const start = P.findIndex(e => !e.ok), order = start < 0 ? [...P, P[0]] : [...P.slice(start), ...P.slice(0, start)]; let run = [], v = 0;
  const flush = () => { if (run.length > 2) { const S = run.map((e, i) => { if (i) v += Math.hypot(e.p[0] - run[i - 1].p[0], e.p[1] - run[i - 1].p[1]); const w = Math.min(...run.slice(Math.max(0, i - 1), i + 2).map(r => r.w)); return row(e.p, e.at(0.16), e.at(w), v, w, start >= 0 && (i === 0 || i === run.length - 1) ? 0.01 : H); }); st.cordolo += S.at(-1).v - S[0].v; lay(mesh, S, -1); } run = []; };
  for (const e of order) e.ok ? run.push(e) : flush(); flush();
  for (const s of z.isole ?? []) {
    const w = s.marciapiede ?? 0.5, A = islandRing(s), K = islandRing(s, 0.16), O = islandRing(s, w), S = []; let d = 0;
    for (let i = 0; i <= A.length; i++) { const j = i % A.length; if (i) d += Math.hypot(A[j][0] - A[i - 1][0], A[j][1] - A[i - 1][1]); S.push(row(A[j], K[j], O[j], d, w, H)); }
    lay(mesh, S, 1); st.aiuole++;
    { // prato: da dentro il cordolo alla vasca, o fino al centro
      const g = p => [p[0] - ox, p[1] - oy, ground(...p) + 0.06], uv = p => [p[0] / 2, p[1] / 2], n = O.length, m = [O.reduce((a, p) => a + p[0], 0) / n, O.reduce((a, p) => a + p[1], 0) / n], I = s.fontana ? O.map(p => { const l = Math.hypot(p[0] - s.x, p[1] - s.y), r = s.fontana.r - 0.12; return [s.x + (p[0] - s.x) / l * r, s.y + (p[1] - s.y) / l * r]; }) : null;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (I) mesh.quad('pt_prato', [g(O[i]), g(O[j]), g(I[j]), g(I[i])], [O[i], O[j], I[j], I[i]].map(uv)); else mesh.tris('pt_prato', [g(O[i]), g(O[j]), g(m)], [[0, 1, 2]], [0, 0, 1], p => [p[0] / 2, p[1] / 2]); }
    }
    if (s.fontana) { fountain(s.fontana, s.x, s.y, meshAt(s.x, s.y), flatAt(s.x, s.y), ground); st.fontane = (st.fontane ?? 0) + 1; }
    if (s.muretto) { const I = islandRing(s, w + 0.3); let q = 0; for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length, l = p => [p[0] - ox, p[1] - oy], a = l(O[i]), b = l(O[j]), c = l(I[i]), e = l(I[j]), t0 = S[i].zo + s.muretto, t1 = S[j].zo + s.muretto, r = q + Math.hypot(b[0] - a[0], b[1] - a[1]), m = 'pt_curb';
      mesh.quad(m, [[...a, S[i].zo - 0.1], [...b, S[j].zo - 0.1], [...b, t1], [...a, t0]], [[q, 0], [r, 0], [r, 0.6], [q, 0.6]]); mesh.quad(m, [[...a, t0], [...b, t1], [...e, t1], [...c, t0]], [[q, 0.6], [r, 0.6], [r, 0.9], [q, 0.9]]); mesh.quad(m, [[...e, S[j].b], [...c, S[i].b], [...c, t0], [...e, t1]], [[r, 0], [q, 0], [q, 0.8], [r, 0.8]]); q = r; } }
  }
  st.cordolo = Math.round(st.cordolo); return st;
}

// ---- modelli ----
export const cyl = (m, mat, x, y, z0, z1, r0, r1 = r0, n = 6) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, c = [Math.cos(a), Math.sin(a)], d = [Math.cos(b), Math.sin(b)]; m.quad(mat, [[x + c[0] * r0, y + c[1] * r0, z0], [x + d[0] * r0, y + d[1] * r0, z0], [x + d[0] * r1, y + d[1] * r1, z1], [x + c[0] * r1, y + c[1] * r1, z1]], [[i / n, 0], [(i + 1) / n, 0], [(i + 1) / n, 1], [i / n, 1]]); } };
export const box = (m, mat, x, y, u, hx, hy, z0, z1, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => { const f = (a, b) => [x + u[0] * a - u[1] * b, y + u[1] * a + u[0] * b], c = [f(-hx, -hy), f(hx, -hy), f(hx, hy), f(-hx, hy)]; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; m.quad(mat, [[...p, z0], [...q, z0], [...q, z1], [...p, z1]], uv); } m.quad(mat, c.map(p => [...p, z1]), uv); m.quad(mat, [...c].reverse().map(p => [...p, z0]), uv); };
export const tube = (m, mat, P, r) => { for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], d = b.map((v, k) => v - a[k]), l = Math.hypot(...d) || 1, h = Math.hypot(d[0], d[1]), s = h > 0.01 ? [-d[1] / h, d[0] / h, 0] : [1, 0, 0], t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]].map(v => v / l), c = k => [Math.cos(k * 2.0944), Math.sin(k * 2.0944)], o = (p, k) => p.map((v, e) => v + r * (s[e] * c(k)[0] + t[e] * c(k)[1])); for (let k = 0; k < 3; k++) m.quad(mat, [o(a, k), o(a, k + 1), o(b, k + 1), o(b, k)], [[0, 0], [1, 0], [1, 1], [0, 1]]); } };
// Fontana rotonda. Vasca (r, muro, alto) misurata sulla foto aerea; stelo, coppa e zampillo sono di forma ipotetica.
// La pietra e' solida; acqua e zampillo stanno nella mesh senza collisioni.
function fountain(f, x, y, m, w, ground) {
  const N = 36, r = f.r, q = r - f.muro, b = Math.min(...Array.from({ length: 12 }, (_, i) => ground(x + r * Math.cos(i * 0.5236), y + r * Math.sin(i * 0.5236)))), z = ground(x, y), top = z + f.alto, X = x - m.ox, Y = y - m.oy, U = x - w.ox, V = y - w.oy, st = 'pt_concrete';
  const ring = (M, mat, cx, cy, r0, r1, h, n) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, c = (i + 1) / n * 2 * Math.PI, p = (R, t) => [cx + R * Math.cos(t), cy + R * Math.sin(t), h]; M.quad(mat, [p(r1, a), p(r1, c), p(r0, c), p(r0, a)], [[i, 0], [i + 1, 0], [i + 1, 0.4], [i, 0.4]]); } };
  const disk = (M, mat, cx, cy, R, h, n) => { const P = Array.from({ length: n }, (_, i) => [cx + R * Math.cos(i / n * 2 * Math.PI), cy + R * Math.sin(i / n * 2 * Math.PI), h]); M.tris(mat, P, P.slice(1, -1).map((_, i) => [0, i + 1, i + 2]), [0, 0, 1], p => [(p[0] - cx) / 3, (p[1] - cy) / 3]); };
  const inner = (M, mat, cx, cy, z0, z1, R, n) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, c = (i + 1) / n * 2 * Math.PI, p = (t, h) => [cx + R * Math.cos(t), cy + R * Math.sin(t), h]; M.quad(mat, [p(c, z0), p(a, z0), p(a, z1), p(c, z1)], [[0, 0], [1, 0], [1, 1], [0, 1]]); } };
  const c = m.mesh, a = w.mesh;
  cyl(c, st, X, Y, b - 0.3, top - 0.12, r - 0.08, r - 0.08, N); cyl(c, st, X, Y, top - 0.12, top, r, r, N); ring(c, st, X, Y, q, r, top, N); inner(c, st, X, Y, b - 0.3, top, q, N);
  disk(c, 'pt_curb', X, Y, q + 0.05, z + 0.06, N); disk(a, 'pt_fontana', U, V, q + 0.02, top - 0.17, N); // fondo e specchio d'acqua
  cyl(c, st, X, Y, z, top + 0.02, 0.62, 0.5, 16); ring(c, st, X, Y, 0, 0.5, top + 0.02, 16); cyl(c, st, X, Y, top, top + 0.75, 0.3, 0.2, 16);
  cyl(c, st, X, Y, top + 0.7, top + 1, 0.2, 0.86, 20); cyl(c, st, X, Y, top + 1, top + 1.1, 0.9, 0.9, 20); ring(c, st, X, Y, 0.78, 0.9, top + 1.1, 20); inner(c, st, X, Y, top + 0.98, top + 1.1, 0.78, 20);
  disk(c, st, X, Y, 0.86, top + 1, 20); disk(a, 'pt_fontana', U, V, 0.79, top + 1.05, 20); cyl(c, st, X, Y, top + 1, top + 1.3, 0.1, 0.05, 8);
  cyl(a, 'pt_zampillo', U, V, top + 1.28, top + 2.3, 0.03, 0.06, 8); for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4, P = []; for (let k = 0; k <= 5; k++) { const e = k / 5; P.push([U + Math.cos(t) * 0.6 * e, V + Math.sin(t) * 0.6 * e, top + 2.28 + 0.25 * e - 1.45 * e * e]); } tube(a, 'pt_zampillo', P, 0.018); }
}
export const SIGNS = ['no-parking', 'no-stopping', 'pedestrians-crossing', 'parking', 'no-entry', 'stop', 'yield', 'speed', 'one-way', 'direction', 'warning', 'prohibit', 'mandatory', 'back'];
const signOf = v => /no-parking/.test(v) ? 0 : /no-stopping/.test(v) ? 1 : /pedestrians-crossing/.test(v) && /information/.test(v) ? 2 : /information--(parking|disabled)/.test(v) ? 3 : /no-entry/.test(v) ? 4 : /regulatory--stop/.test(v) ? 5 : /yield/.test(v) ? 6 : /speed-limit-(20|30|40)/.test(v) ? 7 : /one-way/.test(v) ? 8 : /general-directions|highway-interchange/.test(v) ? 9 : /^warning/.test(v) ? 10 : /keep-|go-straight|turn-|roundabout/.test(v) && !/no-/.test(v) ? 12 : /^regulatory/.test(v) ? 11 : -1;

function sign(m, k, x, y, z, n) { // pannello poligonale; texture: cella k di 14 in riga
  const s = [-n[1], n[0]], big = k === 9, R = big ? 0.65 : 0.32, N = k === 6 || k === 10 ? 3 : k === 5 ? 8 : [2, 3, 8, 9].includes(k) ? 4 : 14, a0 = N === 3 ? (k === 6 ? -Math.PI / 2 : Math.PI / 2) : N === 4 ? Math.PI / 4 : N === 8 ? Math.PI / 8 : 0, q = N === 4 ? Math.SQRT2 : 1, P = Array.from({ length: N }, (_, i) => { const a = a0 + i / N * 2 * Math.PI; return [Math.cos(a) * q, Math.sin(a) * q]; });
  const T = P.slice(1, -1).map((_, i) => [0, i + 1, i + 2]), f = o => ([a, b]) => [x + s[0] * a * R + n[0] * o, y + s[1] * a * R + n[1] * o, z + b * R], uvs = c => P.map(([a, b]) => [(c + 0.5 + a * 0.48) / SIGNS.length, 0.5 + b * 0.48]);
  let i = 0; const A = uvs(k); m.tris('pt_signs', P.map(f(0.06)), T, [n[0], n[1], 0], () => A[i++]); i = 0; const Bk = uvs(13); m.tris('pt_signs', P.map(f(0.05)), T.map(t => [t[0], t[2], t[1]]), [-n[0], -n[1], 0], () => Bk[i++]);
}

export function furniture(list, meshAt, flatAt, ground, rg, inB, lim = 2030) {
  const st = {}, put = new Grid(10), add = k => { st[k] = (st[k] ?? 0) + 1; }, close = (x, y, cls, r) => { for (const p of put.near([x - r, y - r], [x + r, y + r])) if (p.c === cls && Math.hypot(p.x - x, p.y - y) < r) return true; return false; }, keep = (x, y, c) => put.add([x, y], [x, y], { x, y, c }), decals = [];
  const RANK = v => /street-light/.test(v) ? 0 : /traffic-light/.test(v) ? 1 : signOf(v) >= 0 ? 2 : /utility-pole/.test(v) ? 3 : /support--pole/.test(v) ? 5 : 4;
  for (const o of [...list].sort((a, b) => RANK(a.v) - RANK(b.v) || b.ok - a.ok)) {
    const v = o.v; let { x, y } = o; if (Math.abs(x) > lim || Math.abs(y) > lim) continue; const k = signOf(v), n = nearest(rg, x, y, 16);
    if (/crosswalk-zebra/.test(v)) { if (n && !n.s.deck && n.e < 1 && !close(x, y, 'z', 9)) { keep(x, y, 'z'); decals.push({ s: n.s, t: n.t }); add('strisce'); } continue; }
    if (/manhole|catch-basin/.test(v)) { if (inB(x, y) || close(x, y, 'm', 1.5) || (n && n.s.deck)) continue; keep(x, y, 'm'); const { mesh, ox, oy } = flatAt(x, y), z = ground(x, y) + 0.025, u = n ? [(n.s.b[0] - n.s.a[0]), (n.s.b[1] - n.s.a[1])].map(e => e / Math.hypot(n.s.b[0] - n.s.a[0], n.s.b[1] - n.s.a[1])) : [1, 0], g = /catch/.test(v), f = (a, b) => [x - ox + u[0] * a - u[1] * b, y - oy + u[1] * a + u[0] * b, z], N = g ? 4 : 12, R = g ? 0.42 : 0.36, P = Array.from({ length: N }, (_, i) => { const a = (i + 0.5) / N * 2 * Math.PI; return f(Math.cos(a) * R, Math.sin(a) * R); }); let i = 0; mesh.tris('pt_manhole', P, P.slice(1, -1).map((_, j) => [0, j + 1, j + 2]), [0, 0, 1], () => { const a = (i++ + 0.5) / N * 2 * Math.PI; return [0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2]; }); add('tombini'); continue; }
    const cls = /street-light/.test(v) ? 'l' : /traffic-light/.test(v) ? 't' : k >= 0 ? 's' : /utility-pole/.test(v) ? 'u' : /support--pole/.test(v) ? 'p' : /trash-can/.test(v) ? 'c' : /bench/.test(v) ? 'b' : /junction-box/.test(v) ? 'j' : null; if (!cls || (n && n.s.deck) || (!n && !o.ok)) continue;
    // fuori dalla carreggiata: se cade in strada si sposta sul bordo dalla sua parte
    if (n && n.e < 0.45) { const { a, b, hw } = n.s, cx = a[0] + (b[0] - a[0]) * n.t, cy = a[1] + (b[1] - a[1]) * n.t, d = n.d || 1, L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = n.d < 0.3 ? [-(b[1] - a[1]) / L, (b[0] - a[0]) / L] : [(x - cx) / d, (y - cy) / d]; x = cx + e[0] * (hw + 0.45); y = cy + e[1] * (hw + 0.45); const m = nearest(rg, x, y, 2); if (m && m.e < 0.3) { add('scartati'); continue; } }
    if (inB(x, y)) { let ok = false; for (const r of [0.7, 1.4, 2.1, 2.8]) { for (let a = 0; a < 8 && !ok; a++) { const X = x + r * Math.cos(a * 0.785), Y = y + r * Math.sin(a * 0.785), m = nearest(rg, X, Y, 2); if (!inB(X, Y) && !(m && m.e < 0.3)) { x = X; y = Y; ok = true; } } if (ok) break; } if (!ok) { add('scartati'); continue; } }
    if (close(x, y, cls, { l: 6, t: 4, s: 0.9, u: 5, p: 2, c: 0.7, b: 2, j: 2 }[cls]) || (cls === 'p' && (close(x, y, 'l', 3.5) || close(x, y, 's', 2.5) || close(x, y, 'u', 3) || close(x, y, 't', 3))) || (cls === 'u' && close(x, y, 'l', 3))) continue;
    keep(x, y, cls); const { mesh: m, ox, oy } = meshAt(x, y), X = x - ox, Y = y - oy, z = ground(x, y), q = nearest(rg, x, y, 16), L = q ? Math.hypot(q.s.b[0] - q.s.a[0], q.s.b[1] - q.s.a[1]) : 1, along = q ? [(q.s.b[0] - q.s.a[0]) / L, (q.s.b[1] - q.s.a[1]) / L] : [1, 0], to = q && q.d > 0.2 ? [(q.s.a[0] + (q.s.b[0] - q.s.a[0]) * q.t - x) / q.d, (q.s.a[1] + (q.s.b[1] - q.s.a[1]) * q.t - y) / q.d] : [0, 1], old = q && (q.s.w.surface === 'sett' || /garibaldi|universit|resina|ercolano|san ciro/i.test(q.s.w.name ?? ''));
    const at = (a, h) => [X + to[0] * a, Y + to[1] * a, z + h];
    if (cls === 'l') { add('lampioni');
      if (old) { cyl(m, 'pt_iron', X, Y, z - 0.3, z + 0.9, 0.13, 0.09, 8); cyl(m, 'pt_iron', X, Y, z + 0.9, z + 5.6, 0.07, 0.045); const c = []; for (let i = 0; i <= 9; i++) { const a = Math.PI - i / 9 * Math.PI * 1.15; c.push(at(0.7 + 0.7 * Math.cos(a), 5.6 + 0.7 * Math.sin(a))); } tube(m, 'pt_iron', c, 0.028); const e = c.at(-1); cyl(m, 'pt_iron', e[0], e[1], e[2] - 0.12, e[2] + 0.04, 0.2, 0.05, 8); cyl(m, 'pt_lamp', e[0], e[1], e[2] - 0.42, e[2] - 0.12, 0.09, 0.18, 8); }
      else { cyl(m, 'pt_steel', X, Y, z - 0.3, z + 7.6, 0.09, 0.05); tube(m, 'pt_steel', [at(0, 7.5), at(0.5, 7.95), at(1.5, 8.1)], 0.035); const e = at(1.75, 8.02); box(m, 'pt_steel', e[0], e[1], to, 0.36, 0.13, e[2], e[2] + 0.1); box(m, 'pt_lamp', e[0], e[1], to, 0.3, 0.1, e[2] - 0.03, e[2]); }
    } else if (cls === 's') { const a = o.dir * Math.PI / 180; let f = [Math.sin(a), Math.cos(a)]; if (!Number.isFinite(a)) f = along; let h = 2.35; for (const p of put.near([x - 1, y - 1], [x + 1, y + 1])) if (p.c === 'sp') h = Math.max(h, p.h + 0.7); const post = h < 2.5; if (post) cyl(m, 'pt_steel', X, Y, z - 0.2, z + 2.9, 0.032, 0.032, 5); else cyl(m, 'pt_steel', X, Y, z + h - 0.4, z + h + 0.35, 0.03, 0.03, 5); sign(m, k, X, Y, z + h, f); put.add([x, y], [x, y], { x, y, c: 'sp', h }); add('cartelli');
    } else if (cls === 't') { cyl(m, 'pt_iron', X, Y, z - 0.2, z + 3.4, 0.06); const f = [-along[0], -along[1]]; for (const s of [1, -1]) box(m, 'pt_semaforo', X + along[0] * 0.16 * s, Y + along[1] * 0.16 * s, [-f[1] * s, f[0] * s], 0.15, 0.1, z + 2.4, z + 3.3); add('semafori');
    } else if (cls === 'u') { cyl(m, 'pt_concrete', X, Y, z - 0.3, z + 8.5, 0.15, 0.09, 8); add('pali'); }
    else if (cls === 'p') { cyl(m, 'pt_iron', X, Y, z - 0.2, z + 3.2, 0.045, 0.04, 6); add('paletti'); }
    else if (cls === 'c') { box(m, 'pt_bin', X, Y, along, 0.29, 0.27, z - 0.05, z + 0.95); box(m, 'pt_iron', X, Y, along, 0.31, 0.3, z + 0.95, z + 1.03); add('cestini'); }
    else if (cls === 'b') { for (const e of [-0.65, 0.65]) box(m, 'pt_iron', X + along[0] * e, Y + along[1] * e, along, 0.04, 0.22, z - 0.05, z + 0.43); box(m, 'pt_bark', X, Y, along, 0.85, 0.24, z + 0.43, z + 0.48); box(m, 'pt_bark', X - to[0] * 0.24, Y - to[1] * 0.24, along, 0.85, 0.025, z + 0.55, z + 0.88); add('panchine'); }
    else { box(m, 'pt_steel', X, Y, along, 0.4, 0.18, z - 0.05, z + 1.25); add('armadietti'); }
  }
  return { st, decals, lampioni: [...put.m.values()].flat().filter(p => p.c === 'l').map(p => [p.x, p.y]) };
}

// Alberi dove l'ortofoto mostra chiome fuori da boschi e parchi gia' popolati
export function photoTrees(green, size, trees, free, max = 6000) {
  const half = size / 2, d = new Float32Array(size * size); for (let k = 0; k < d.length; k++) d[k] = green[k] ? 1e3 : 0; const s = 1.414;
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) { const k = y * size + x; if (d[k]) d[k] = Math.min(d[k], d[k - 1] + 1, d[k - size] + 1, d[k - size - 1] + s, d[k - size + 1] + s); }
  for (let y = size - 2; y > 0; y--) for (let x = size - 2; x > 0; x--) { const k = y * size + x; if (d[k]) d[k] = Math.min(d[k], d[k + 1] + 1, d[k + size] + 1, d[k + size + 1] + s, d[k + size - 1] + s); }
  const g = new Grid(10), c = [], out = []; for (const t of trees) g.add(t, t, t); for (let y = 3; y < size - 3; y++) for (let x = 3; x < size - 3; x++) { const k = y * size + x, v = d[k]; if (v >= 2 && v <= 7 && v >= d[k - 1] && v >= d[k + 1] && v >= d[k - size] && v >= d[k + size]) c.push([v, x - half, y - half]); }
  c.sort((a, b) => b[0] - a[0] || hash(a[1] * 7 + a[2]) - hash(b[1] * 7 + b[2])); for (const [v, x, y] of c) { if (out.length >= max) break; const r = clamp(v * 1.5, 3.5, 7); let ok = free(x, y); if (ok) for (const t of g.near([x - r, y - r], [x + r, y + r])) if (Math.hypot(t[0] - x, t[1] - y) < r) { ok = false; break; } if (!ok) continue; const t = [x, y, 'broad', Math.abs((x * 73856093) ^ (y * 19349663)) % 1e9]; out.push(t); g.add(t, t, t); }
  return out;
}
