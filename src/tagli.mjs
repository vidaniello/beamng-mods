// Isolati disegnati in OSM come un blocco unico: si dividono nelle case vere, dove il LiDAR mostra un salto di altezza.
import { area, fillPoly } from './lib.mjs';

// Taglia un anello semplice con la retta n·p = d. Vertici: {p, id, off} = lato che parte dal vertice (id del lato originale, distanza dal suo inizio)
export function taglia(ring, n, d) {
  const S = ring.map(v => v.p[0] * n[0] + v.p[1] * n[1] - d); if (S.some(s => Math.abs(s) < .06)) return null; const t = [-n[1], n[0]], V = [], X = [];
  ring.forEach((v, i) => { V.push({ ...v, s: S[i] > 0 }); const j = (i + 1) % ring.length; if (S[i] > 0 === S[j] > 0) return; const k = S[i] / (S[i] - S[j]), q = ring[j].p, p = [v.p[0] + (q[0] - v.p[0]) * k, v.p[1] + (q[1] - v.p[1]) * k], x = { p, id: v.id, off: v.off + Math.hypot(p[0] - v.p[0], p[1] - v.p[1]), x: p[0] * t[0] + p[1] * t[1], entra: S[j] > 0 }; V.push(x); X.push(x); });
  if (X.length < 2 || X.length % 2) return null; X.sort((a, b) => a.x - b.x); for (let i = 0; i < X.length; i += 2) { X[i].g = X[i + 1]; X[i + 1].g = X[i]; } V.forEach((v, i) => { v.i = i; });
  const out = []; for (const lato of [true, false]) { const visto = new Set(); for (const v0 of V) { if (v0.g || v0.s !== lato || visto.has(v0)) continue; const P = []; let v = v0, c = 0; do { if (c++ > 4 * V.length) return null; if (!v.g) { visto.add(v); P.push({ p: v.p, id: v.id, off: v.off }); v = V[(v.i + 1) % V.length]; } else { P.push({ p: v.p, id: 'c', off: 0 }); const w = v.g; P.push({ p: w.p, id: w.id, off: w.off }); v = V[(w.i + 1) % V.length]; } } while (v !== v0); out.push({ r: P, sopra: lato }); } }
  return out;
}

const med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
// Tratti a quota costante lungo una direzione: fusione dei tratti piu' simili finche' tutti i salti superano `salto`
function gradini(M, lung, salto) { // M = mediane per metro (NaN dove manca)
  let T = []; M.forEach((v, i) => { if (Number.isNaN(v)) { if (T.length) T.at(-1).b = i + 1; return; } T.push({ a: T.length ? T.at(-1).b : 0, b: i + 1, v: [v], m: v }); }); if (T.length < 2) return [];
  while (T.length > 1) { let k = -1, best = Infinity; for (let i = 1; i < T.length; i++) { const p = T[i - 1], q = T[i], corto = Math.min(p.b - p.a, q.b - q.a) < lung, c = Math.abs(p.m - q.m) - (corto ? 100 : 0) + Math.min(p.b - p.a, q.b - q.a) * .001; if ((corto || Math.abs(p.m - q.m) < salto) && c < best) { best = c; k = i; } } if (k < 0) break; const p = T[k - 1], q = T[k], v = [...p.v, ...q.v]; T.splice(k - 1, 2, { a: p.a, b: q.b, v, m: med([...v]) }); }
  return T;
}

export function dividi(B, D, size, VUOTO, salta) {
  const half = size / 2, st = { divisi: 0, parti: 0 }, nuovi = [];
  const taglio = (ring, liv) => { // -> elenco di anelli
    const P = ring.map(v => v.p), A = Math.abs(area(P)); if (A < 130 || liv > 2) return [ring]; let l0 = 0, u = [1, 0]; ring.forEach((v, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - v.p[0], q[1] - v.p[1]); if (l > l0) { l0 = l; u = [(q[0] - v.p[0]) / l, (q[1] - v.p[1]) / l]; } });
    const cel = []; fillPoly([P], size, half, (k, ix, iy) => { const z = D[iy * size + ix]; if (z !== VUOTO) cel.push([ix - half, iy - half, z / 100]); }); if (cel.length < 60) return [ring]; let best = null;
    for (const d of [u, [-u[1], u[0]]]) { let s0 = Infinity, s1 = -Infinity; for (const p of P) { const s = p[0] * d[0] + p[1] * d[1]; s0 = Math.min(s0, s); s1 = Math.max(s1, s); } if (s1 - s0 < 13) continue; const n = Math.ceil(s1 - s0), G = Array.from({ length: n }, () => []); for (const c of cel) G[Math.min(n - 1, Math.max(0, Math.floor(c[0] * d[0] + c[1] * d[1] - s0)))].push(c[2]); const M = G.map(g => g.length > 2 ? med(g) : NaN), T = gradini(M, 6.5, 2.3); if (T.length < 2) continue;
      let e = 0, e0 = 0; const m = med(cel.map(c => c[2])); for (const c of cel) { const s = Math.floor(c[0] * d[0] + c[1] * d[1] - s0), t = T.find(t => s < t.b) ?? T.at(-1); e += Math.min(6, Math.abs(c[2] - t.m)); e0 += Math.min(6, Math.abs(c[2] - m)); } const g = 1 - e / Math.max(1, e0); if (g > .22 && (!best || g > best.g)) best = { g, d, q: T.slice(0, -1).map(t => s0 + t.b) }; }
    if (!best) return [ring]; let pz = [ring]; for (const q of best.q) pz = pz.flatMap(r => { for (const e of [.13, -.17, .31, -.37]) { const c = taglia(r, best.d, q + e); if (c) return c.some(x => Math.abs(area(x.r.map(v => v.p))) < 28) ? [r] : c.map(x => x.r); } return [r]; }); if (pz.length < 2) return [ring]; return pz.flatMap(r => taglio(r, liv + 1));
  };
  for (const b of B) {
    if (b.holes.length || b.a < 200 || salta(b)) { nuovi.push(b); continue; } const parti = taglio(b.outer.map((p, i) => ({ p, id: b.ids[0][i], off: 0 })), 0); if (parti.length < 2) { nuovi.push(b); continue; }
    st.divisi++; st.parti += parti.length; parti.sort((a, c) => Math.abs(area(c.map(v => v.p))) - Math.abs(area(a.map(v => v.p)))).forEach((r, k) => { const outer = r.map(v => v.p); nuovi.push({ ...b, outer, rings: [outer], holes: [], ids: [r.map(v => v.id)], off: [r.map(v => v.off)], a: Math.abs(area(outer)), c: outer.reduce((s, p) => [s[0] + p[0] / outer.length, s[1] + p[1] / outer.length], [0, 0]), id: b.id + (k ? k * 7.31 : 0), parte: k, key: k ? `${b.key}p${k}` : b.key }); });
  }
  return { B: nuovi, st };
}
