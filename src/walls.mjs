// Muretti (IGM DBSN "mu_sos" + OSM), siepi e cancelli. Posizioni reali, altezze stimate: le fonti non le danno.
import fs from 'node:fs';
import path from 'node:path';
import { Grid, hash, segDist } from './lib.mjs';
import { tm } from './geo.mjs';
import { readTable, tables } from './gdb.mjs';

// Linee IGM in coordinate locali (cache in walls.json). Richiede data/<livello>/dbsn/*.gdb, vedi README.
function igm(dir, half, inverse, src = dir) {
  const cache = path.join(dir, 'walls.json'); if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  const base = path.join(src, 'dbsn'), g = fs.existsSync(base) && fs.readdirSync(base).find(f => f.endsWith('.gdb'));
  if (!g) { console.log('ATTENZIONE: database IGM assente, muretti solo da OSM'); return []; }
  const f = (x, y) => { const [X, Y] = tm(...inverse(x, y), 12, 0.9985); return [X + 7000000, Y]; }, o = f(0, 0), p = path.join(base, g), out = [];
  const back = ([X, Y]) => { let x = X - o[0], y = Y - o[1]; for (let i = 0; i < 8; i++) { const q = f(x, y); x += X - q[0]; y += Y - q[1]; } return [x, y]; };
  for (const r of readTable(p, tables(p).get('mu_sos')).rows) for (const l of r.rings ?? []) if (l.some(q => Math.abs(q[0] - o[0]) < half + 100 && Math.abs(q[1] - o[1]) < half + 100)) out.push(l.map(back).map(q => q.map(v => +v.toFixed(2))));
  fs.writeFileSync(cache, JSON.stringify(out)); return out;
}

export function buildWalls({ dir, dbsn, barriers, half, forward, inverse, ways, paths, built, size, meshAt, ground }) {
  const st = { muriIGM: 0, muriOSM: 0, siepi: 0, cancelli: 0, metri: 0 }, rg = new Grid(20);
  for (const w of ways) for (let i = 1; i < w.pts.length; i++) { const a = [w.pts[i - 1].x, w.pts[i - 1].y], b = [w.pts[i].x, w.pts[i].y]; rg.add(a, b, { a, b, hw: Math.max(w.w[i], w.w[i - 1]) / 2, way: !w.rail }); }
  for (const p of paths) for (let i = 1; i < p.pts.length; i++) rg.add(p.pts[i - 1], p.pts[i], { a: p.pts[i - 1], b: p.pts[i], hw: 1, way: true });
  const near = (x, y, r) => { let best = null; for (const s of rg.near([x - 12, y - 12], [x + 12, y + 12])) { const d = segDist(x, y, s.a, s.b)[0]; if (d < r + s.hw && (!best || d - s.hw < best.d)) best = { d: d - s.hw, s }; } return best; };
  const inB = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i < 2 || j < 2 || i > size - 3 || j > size - 3 || built[j * size + i] === 1; };

  const line = (l, h, t, mat, top) => { // spezzata -> tratti liberi da strade ed edifici, con punti ogni metro
    const P = []; for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d)); for (let k = i === 1 ? 0 : 1; k <= n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, k === n || k === 0]); }
    let run = [], len = 0; const flush = () => {
      if (run.length > 2) {
        const V0 = run.filter((p, i) => i === 0 || i === run.length - 1 || p[2] || i % 4 === 0), Z0 = V0.map(p => ground(p[0], p[1]) + h), V = [V0[0]], Z = [Z0[0]];
        // un tratto dritto e in piano (3 cm in pianta, 8 in altezza) resta un pezzo solo
        for (let a = 0, b = 1; b < V0.length; b++) { let ok = b < V0.length - 1; if (ok) { const A = V0[a], B = V0[b + 1], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy || 1; ok = l2 < 1600; for (let k = a + 1; ok && k <= b; k++) { const t = ((V0[k][0] - A[0]) * dx + (V0[k][1] - A[1]) * dy) / l2; ok = t > 0 && t < 1 && Math.hypot(A[0] + dx * t - V0[k][0], A[1] + dy * t - V0[k][1]) < .03 && Math.abs(Z0[a] + (Z0[b + 1] - Z0[a]) * t - Z0[k]) < .08; } } if (!ok) { V.push(V0[b]); Z.push(Z0[b]); a = b; } }
        const { mesh, ox, oy } = meshAt(V[0][0], V[0][1]), S = V.map((p, i) => { const q0 = V[Math.max(0, i - 1)], q1 = V[Math.min(V.length - 1, i + 1)], d = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1, nx = -(q1[1] - q0[1]) / d * t / 2, ny = (q1[0] - q0[0]) / d * t / 2; return { l: [p[0] + nx - ox, p[1] + ny - oy], r: [p[0] - nx - ox, p[1] - ny - oy], b: Z[i] - h - 0.7, z: Z[i] }; });
        let u = 0; for (let i = 1; i < S.length; i++) {
          const a = S[i - 1], b = S[i], d = Math.hypot(V[i][0] - V[i - 1][0], V[i][1] - V[i - 1][1]), u1 = u + d / 3, q = (h + 0.7) / 3; len += d;
          mesh.quad(mat, [[...a.r, a.b], [...b.r, b.b], [...b.r, b.z], [...a.r, a.z]], [[u, 0], [u1, 0], [u1, q], [u, q]]);
          mesh.quad(mat, [[...b.l, b.b], [...a.l, a.b], [...a.l, a.z], [...b.l, b.z]], [[u1, 0], [u, 0], [u, q], [u1, q]]);
          mesh.quad(top, [[...a.r, a.z], [...b.r, b.z], [...b.l, b.z], [...a.l, a.z]], [[u, 0], [u1, 0], [u1, t / 3], [u, t / 3]]); u = u1;
        }
        const a = S[0], b = S.at(-1); mesh.quad(mat, [[...a.l, a.b], [...a.r, a.b], [...a.r, a.z], [...a.l, a.z]], [[0, 0], [0.1, 0], [0.1, 1], [0, 1]]); mesh.quad(mat, [[...b.r, b.b], [...b.l, b.b], [...b.l, b.z], [...b.r, b.z]], [[0, 0], [0.1, 0], [0.1, 1], [0, 1]]);
      } run = [];
    };
    for (const p of P) { const r = near(p[0], p[1], 0.6); if (inB(p[0], p[1]) || (r && r.d < 0.35 + t / 2)) flush(); else run.push(p); } flush(); st.metri += len; return len > 0;
  };

  const osm = barriers.filter(e => e.geometry && e.type === 'way').map(e => ({ k: e.tags.barrier, h: parseFloat(e.tags.height), xy: e.geometry.map(g => forward(g.lat, g.lon)) })), og = new Grid(20);
  for (const o of osm) {
    if (o.k === 'hedge') st.siepi += +line(o.xy, o.h || 1.3, 0.7, 'pt_leaf', 'pt_leaf');
    else if (/wall/.test(o.k)) { st.muriOSM += +line(o.xy, o.h || 2, 0.4, 'pt_wall', 'pt_concrete'); for (let i = 1; i < o.xy.length; i++) og.add(o.xy[i - 1], o.xy[i], [o.xy[i - 1], o.xy[i]]); }
  }
  igm(dir, half, inverse, dbsn).forEach((l, i) => { // salta quelli gia' presenti in OSM
    const m = l[l.length >> 1]; for (const s of og.near([m[0] - 3, m[1] - 3], [m[0] + 3, m[1] + 3])) if (segDist(m[0], m[1], s[0], s[1])[0] < 3) return;
    st.muriIGM += +line(l, 1.1 + 0.9 * hash(i * 13 + 5), 0.4, hash(i) < 0.45 ? 'pt_wall_lava' : 'pt_wall', 'pt_concrete');
  });

  for (const e of barriers) if (e.type === 'node' && e.tags.barrier === 'gate') { // pilastri e ante aperte: non chiudono il passaggio
    const [x, y] = forward(e.lat, e.lon), r = near(x, y, 1.5); if (!r || !r.s.way || inB(x, y)) continue;
    const { a, b, hw } = r.s, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, W = Math.max(1.2, hw) + 0.35, { mesh, ox, oy } = meshAt(x, y), at = (s, f) => [x + ux * f - uy * s - ox, y + uy * f + ux * s - oy];
    // niente cancello se pilastri o ante finirebbero su un'altra strada
    if ([-1, 1].some(s => [[0.3, -0.25], [0.3, 0.25], [0, 1.3], [0, 2.7]].some(([p, f]) => { const [X, Y] = at((W + p * 0) * s - 0.22 * s * +(p > 0), f), q = near(X + ox, Y + oy, 0.6); return q && q.d < 0.05; }))) continue;
    st.cancelli++;
    for (const s of [-1, 1]) {
      const g = ground(x - uy * W * s, y + ux * W * s), z0 = g - 0.5, z1 = g + 2.4, c = [[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]].map(([p, f]) => at(W * s + p, f)).reverse();
      for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; mesh.quad('pt_wall', [[...p, z0], [...q, z0], [...q, z1], [...p, z1]], [[0, 0], [0.15, 0], [0.15, 1], [0, 1]]); } mesh.quad('pt_concrete', c.map(p => [...p, z1]), [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]]);
      const L = Math.min(2.4, W), bar = (f0, f1, h0, h1) => mesh.quad('pt_iron', [[...at(W * s, f0), g + h0], [...at(W * s, f1), g + h0], [...at(W * s, f1), g + h1], [...at(W * s, f0), g + h1]], [[0, 0], [1, 0], [1, 1], [0, 1]], true);
      for (let f = 0.25; f < 0.25 + L; f += 0.16) bar(f, f + 0.035, 0.1, 2); for (const h of [0.15, 1.1, 1.9]) bar(0.22, 0.25 + L, h, h + 0.06);
    }
  }
  st.metri = Math.round(st.metri); return st;
}
