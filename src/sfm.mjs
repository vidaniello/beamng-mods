// Ricostruzioni 3D di Mapillary (formato OpenSfM): carica pose e punti e li aggancia ai muri OSM.
import fs from 'node:fs';
import path from 'node:path';

export const rodrigues = r => { // asse-angolo -> matrice 3x3 (mondo -> camera), per righe
  const a = Math.hypot(...r); if (a < 1e-9) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const [x, y, z] = r.map(v => v / a), c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
};

// -> [{id, shots:[{t, img, R, c:[x,y,z], cam}], pts:Float64Array(x,y,z...)}] in coordinate locali della mappa (z relativa)
export function loadClusters(dir, images, forward, sub = 'sfm', files = null) {
  const byTime = new Map(images.map(i => [Math.round(i.captured_at) + '_' + (i.sfm_cluster?.id ?? ''), i])), out = [];
  for (const f of files ?? fs.readdirSync(path.join(dir, sub))) for (const r of [JSON.parse(fs.readFileSync(path.join(dir, sub, f), 'utf8'))].flat()) {
    const o = forward(r.reference_lla.latitude, r.reference_lla.longitude), id = f.replace('.json', ''), shots = [];
    for (const [k, s] of Object.entries(r.shots)) {
      const R = rodrigues(s.rotation), t = s.translation, c = [0, 1, 2].map(j => -(R[j] * t[0] + R[3 + j] * t[1] + R[6 + j] * t[2])), img = byTime.get(Math.round(s.capture_time * 1000) + '_' + id);
      shots.push({ k, t: s.capture_time, img, R, c: [c[0] + o[0], c[1] + o[1], c[2]], cam: r.cameras[s.camera] });
    }
    const P = Object.values(r.points ?? {}), pts = new Float64Array(P.length * 3); P.forEach((p, i) => { pts[i * 3] = p.coordinates[0] + o[0]; pts[i * 3 + 1] = p.coordinates[1] + o[1]; pts[i * 3 + 2] = p.coordinates[2]; });
    out.push({ id, shots: shots.sort((a, b) => a.t - b.t), pts });
  }
  return out;
}

// Punto locale -> coordinate normalizzate dell'immagine (0..1, y in basso); null se dietro
export function project(sh, x, y, z) {
  const R = sh.R, X = x - sh.c[0], Y = y - sh.c[1], Z = z - sh.c[2], w = R[6] * X + R[7] * Y + R[8] * Z; if (w < 0.3) return null;
  const u = (R[0] * X + R[1] * Y + R[2] * Z) / w, v = (R[3] * X + R[4] * Y + R[5] * Z) / w, r2 = u * u + v * v; if (r2 > 1.2) return null;
  const { focal, k1, k2, width, height } = sh.cam, m = Math.max(width, height), d = focal * (1 + r2 * (k1 + k2 * r2));
  return [(u * d * m + width / 2) / width, (v * d * m + height / 2) / height, w];
}

// Campo di distanza dai muri su griglia fine
export function wallField(list, x0, y0, x1, y1, res = 0.25) {
  const w = Math.ceil((x1 - x0) / res), h = Math.ceil((y1 - y0) / res), d = new Float32Array(w * h).fill(1e6);
  for (const b of list) for (const r of b.rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / res * 2) || 1; for (let k = 0; k <= n; k++) { const X = Math.floor((p[0] + (q[0] - p[0]) * k / n - x0) / res), Y = Math.floor((p[1] + (q[1] - p[1]) * k / n - y0) / res); if (X >= 0 && Y >= 0 && X < w && Y < h) d[Y * w + X] = 0; } }
  const s = Math.SQRT2; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; let v = d[k]; if (x) v = Math.min(v, d[k - 1] + 1); if (y) { v = Math.min(v, d[k - w] + 1); if (x) v = Math.min(v, d[k - w - 1] + s); if (x < w - 1) v = Math.min(v, d[k - w + 1] + s); } d[k] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const k = y * w + x; let v = d[k]; if (x < w - 1) v = Math.min(v, d[k + 1] + 1); if (y < h - 1) { v = Math.min(v, d[k + w] + 1); if (x) v = Math.min(v, d[k + w - 1] + s); if (x < w - 1) v = Math.min(v, d[k + w + 1] + s); } d[k] = v; }
  return (x, y) => { const X = Math.floor((x - x0) / res), Y = Math.floor((y - y0) / res); return X < 0 || Y < 0 || X >= w || Y >= h ? 1e3 : d[Y * w + X] * res; };
}

// Per finestre di scatti consecutivi trova traslazione e rotazione che portano i punti alti (facciate) sui muri.
export function alignCluster(cl, dist, win = 14, step = 5) {
  const S = cl.shots, res = []; if (S.length < 4 || cl.pts.length < 900) return null; let prev = [0, 0, 0];
  for (let a = 0; a === 0 || a + win - step < S.length; a += step) {
    const g = S.slice(a, a + win), cx = g.reduce((s, q) => s + q.c[0], 0) / g.length, cy = g.reduce((s, q) => s + q.c[1], 0) / g.length, cz = g.reduce((s, q) => s + q.c[2], 0) / g.length, P = [];
    for (let i = 0; i < cl.pts.length; i += 3) { const x = cl.pts[i], y = cl.pts[i + 1], z = cl.pts[i + 2] - cz; if (z < 1.5 || z > 14) continue; if (g.some((q, j) => j % 3 === 0 && Math.hypot(x - q.c[0], y - q.c[1]) < 22)) P.push(x - cx, y - cy); }
    if (P.length < 240) { res.push({ m: a + g.length / 2, n: P.length / 2, bad: true }); continue; }
    const k = Math.max(1, Math.floor(P.length / 2 / 900)), Q = []; for (let i = 0; i < P.length / 2; i += k) Q.push([P[i * 2], P[i * 2 + 1]]);
    const score = (dx, dy, th, s2) => { const c = Math.cos(th), s = Math.sin(th); let v = 0; for (const [x, y] of Q) { const d = dist(cx + dx + c * x - s * y, cy + dy + s * x + c * y); v += Math.exp(-d * d / s2); } return v / Q.length - 0.0025 * Math.hypot(dx - prev[0], dy - prev[1]) - 0.4 * Math.abs(th); };
    let b = [-1, 0, 0, 0]; const giro = [], tr = (x, y, t, s2) => { const v = score(x, y, t, s2); if (s2 > 1) giro.push([v, x, y]); if (v > b[0]) b = [v, x, y, t]; };
    for (let x = -9; x <= 9; x++) for (let y = -9; y <= 9; y++) for (let t = -4; t <= 4; t += 2) tr(prev[0] + x, prev[1] + y, t * Math.PI / 180, 1.4);
    const netto = b[0] / Math.max(.02, giro.reduce((m, g) => Math.hypot(g[1] - b[1], g[2] - b[2]) > 3.2 ? Math.max(m, g[0]) : m, 0)); // quanto il posto migliore stacca gli altri
    for (const [st, ts, s2] of [[0.5, 1, 0.8], [0.25, 0.5, 0.45], [0.12, 0.25, 0.3]]) { const o = b; b = [-1, ...o.slice(1)]; for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) for (let t = -2; t <= 2; t++) tr(o[1] + x * st, o[2] + y * st, o[3] + t * ts * Math.PI / 180, s2); }
    const on = Q.filter(([x, y]) => { const c = Math.cos(b[3]), s = Math.sin(b[3]); return dist(cx + b[1] + c * x - s * y, cy + b[2] + s * x + c * y) < 0.6; }).length / Q.length, on0 = Q.filter(([x, y]) => dist(cx + x, cy + y) < 0.6).length / Q.length;
    res.push({ m: a + (g.length - 1) / 2, n: Q.length, cx, cy, dx: b[1], dy: b[2], th: b[3], on, on0, netto }); if (on > 0.45) prev = [b[1], b[2], b[3]];
  }
  return res;
}
