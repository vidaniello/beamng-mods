// Lavoro pesante di facades.mjs su un gruppo di muri: altezza dal cielo, rilievo per confronto tra viste, texture raddrizzata.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import jpeg from 'jpeg-js';
import { clamp } from './lib.mjs';
import { project } from './sfm.mjs';

const { dir, out, MAXH, HIGH } = workerData, LOW = 8, full = new Map(), small = new Map();
const lru = (m, k, max, make) => { let v = m.get(k); if (v) { m.delete(k); m.set(k, v); return v; } v = make(); m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); return v; };
const load = id => lru(full, id, 22, () => { const d = jpeg.decode(fs.readFileSync(path.join(dir, 'mapillary', id + '.jpg')), { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 1024 }); return { w: d.width, h: d.height, d: d.data }; });
const quarter = id => lru(small, id, 400, () => { const m = load(id), w = m.w >> 2, h = m.h >> 2, d = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += m.d[((y * 4 + j) * m.w + x * 4 + i) * 3 + c]; d[(y * w + x) * 3 + c] = s >> 4; } return { w, h, d }; });
const isSky = (r, g, b) => b > 95 && b > r + 22 && b > g + 6;
const inF = p => p && p[0] > 0.004 && p[0] < 0.996 && p[1] > 0.004 && p[1] < 0.996;
const samp = (m, p, o) => { const u = Math.min(m.w - 1.001, p[0] * m.w), v = Math.min(m.h - 1.001, p[1] * m.h), i = u | 0, j = v | 0, fx = u - i, fy = v - j, a = (j * m.w + i) * 3, r = m.w * 3, d = m.d; for (let k = 0; k < 3; k++) o[k] = (d[a + k] * (1 - fx) + d[a + 3 + k] * fx) * (1 - fy) + (d[a + r + k] * (1 - fx) + d[a + r + 3 + k] * fx) * fy; return o; };
const lum = o => 0.3 * o[0] + 0.59 * o[1] + 0.11 * o[2];
const visAt = (w, e, x) => { const n = e.vis.length, v = x / w.len * n - 0.5, i = clamp(Math.floor(v), 0, n - 1), j = Math.min(n - 1, i + 1), f = clamp(v - i, 0, 1); return e.vis[i] * (1 - f) + e.vis[j] * f; };
const pt = (w, x, d) => [w.p[0] + w.u[0] * x + w.n[0] * d, w.p[1] + w.u[1] * x + w.n[1] * d];

function skyline(w) {
  const W = Math.max(4, Math.round(w.len * 4)), hs = [], o = [0, 0, 0];
  for (let x = 0; x < W; x++) {
    const X = (x + 0.5) / 4, act = w.shots.map(e => [visAt(w, e, X), e]).filter(e => e[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 6); if (!act.length) continue; const [px, py] = pt(w, X, 0), est = [];
    for (const [, e] of act) { const m = quarter(e.s.id); let run = 0, seen = 0; for (let y = 0; y < MAXH * 6; y++) { const p = project(e.s, px, py, w.base + y / 6); if (!inF(p)) { if (seen) break; continue; } seen++; samp(m, p, o); if (isSky(...o)) { if (++run >= 8) { const h = (y - run + 1) / 6; if (h > 2.5 && seen > run + 4) est.push(h); break; } } else run = 0; } }
    if (est.length) { est.sort((a, b) => a - b); hs.push(est[est.length >> 1]); }
  }
  hs.sort((a, b) => a - b); return hs.length > W * 0.3 ? { bi: w.bi, key: w.key, top: w.base + hs[hs.length >> 1], cols: hs.length } : { bi: w.bi, key: w.key };
}

// Compensa l'esposizione: guadagno per vista rispetto alla mediana delle viste sovrapposte
function gains(w, H) {
  const I = w.shots, acc = I.map(() => 0), o = [0, 0, 0], rows = []; const nx = Math.min(160, Math.ceil(w.len * 1.5)), ny = Math.ceil(H * 1.2);
  for (let x = 0; x < nx; x++) { const X = (x + 0.5) / nx * w.len, [px, py] = pt(w, X, 0), act = I.map((e, i) => [visAt(w, e, X), i]).filter(e => e[0] > 0); for (let y = 1; y < ny; y++) { const r = []; for (const [, i] of act) { const p = project(I[i].s, px, py, w.base + y / 1.2); if (!inF(p)) continue; samp(quarter(I[i].s.id), p, o); if (!isSky(...o)) r.push([i, Math.log(lum(o) + 6)]); } if (r.length > 1) rows.push(r); } }
  for (let it = 0; it < 12; it++) { const d = I.map(() => []); for (const r of rows) { const v = r.map(([i, l]) => l + acc[i]).sort((a, b) => a - b), m = (v[v.length >> 1] + v[(v.length - 1) >> 1]) / 2; for (const [i, l] of r) d[i].push(m - l - acc[i]); } d.forEach((l, i) => { if (l.length > 12) { l.sort((a, b) => a - b); acc[i] = clamp(acc[i] + 0.8 * l[l.length >> 1], -0.9, 0.9); } }); }
  return acc.map(Math.exp);
}

// Piani paralleli al muro: per ogni cella di 25 cm la sporgenza in cui le viste si somigliano di piu'
const DEP = [0, 0.3, 0.6, 0.9, 1.2, 1.5];
function relief(w, H) {
  const cw = Math.max(2, Math.floor(w.len * 4)), ch = Math.floor(H * 4), nd = DEP.length, cost = new Float32Array(cw * ch * nd).fill(0.5), SEG = 16, o = [0, 0, 0]; let info = 0;
  for (let s = 0; s < cw; s += SEG) {
    const xm = (Math.min(cw, s + SEG) + s) / 8, V = w.shots.map(e => [Math.min(visAt(w, e, Math.max(0, xm - 1.5)), visAt(w, e, Math.min(w.len - 0.01, xm + 1.5))), e]).filter(e => e[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 6); if (V.length < 2) continue;
    const c0 = s * 2 - 3, cols = SEG * 2 + 6, rows = ch * 2, im = V.map(([, e]) => quarter(e.s.id)), A = new Float32Array(cols * rows * V.length);
    for (let d = 0; d < nd; d++) {
      for (let x = 0; x < cols; x++) { const [px, py] = pt(w, (c0 + x + 0.5) / LOW, DEP[d]); for (let y = 0; y < rows; y++) for (let v = 0; v < V.length; v++) { const p = project(V[v][1].s, px, py, w.base + (y + 0.5) / LOW); A[(v * rows + y) * cols + x] = inF(p) ? lum(samp(im[v], p, o)) : -1; } }
      for (let c = 0; c < SEG && s + c < cw; c++) for (let r = 1; r < ch - 1; r++) {
        const X = c * 2 + 3, Y = r * 2, st = []; for (let v = 0; v < V.length; v++) { let m = 0, q = 0, bad = false; for (let j = -2; j <= 3 && !bad; j++) for (let i = -2; i <= 3; i++) { const a = A[(v * rows + clamp(Y + j, 0, rows - 1)) * cols + X + i]; if (a < 0) { bad = true; break; } m += a; q += a * a; } if (bad) { st.push(null); continue; } m /= 36; st.push([m, Math.sqrt(Math.max(0, q / 36 - m * m))]); }
        const f = st.findIndex(Boolean); if (f < 0 || st[f][1] < 4) continue; const n = [];
        for (let v = f + 1; v < V.length; v++) if (st[v] && st[v][1] > 2) { let q = 0; for (let j = -2; j <= 3; j++) for (let i = -2; i <= 3; i++) { const k = clamp(Y + j, 0, rows - 1) * cols + X + i; q += A[f * rows * cols + k] * A[v * rows * cols + k]; } n.push((q / 36 - st[f][0] * st[v][0]) / (st[f][1] * st[v][1])); }
        if (!n.length) continue; n.sort((a, b) => b - a); cost[(r * cw + s + c) * nd + d] = 1 - (n[0] + (n[1] ?? n[0]) + (n[2] ?? n[1] ?? n[0])) / 3 - (d ? 0 : 0.05); info++;
      }
    }
  }
  const gz = c => w.gz[Math.min(w.gz.length - 1, Math.round((c + 0.5) / 4))] - w.base, clean = new Float32Array(cw); // colonne in cui la base del muro si vede davvero (niente auto davanti)
  for (let x = 0; x < cw; x++) { let n = 0, g = 0; for (let y = Math.max(1, Math.ceil((gz(x) + 0.35) * 4)); y < Math.min(ch - 1, (gz(x) + 1.6) * 4); y++) { n++; if (cost[(y * cw + x) * nd] < 0.42) g++; } if (n && g / n > 0.6) continue; let h = 1.75; for (let y = Math.ceil((gz(x) + 1.5) * 4); y < Math.min(ch - 2, (gz(x) + 3.1) * 4); y++) { h = y / 4 - gz(x) + 0.15; if (cost[(y * cw + x) * nd] < 0.42 && cost[((y + 1) * cw + x) * nd] < 0.42) break; } clean[x] = Math.max(1.6, h); }
  { const c = Float32Array.from(clean); for (let x = 0; x < cw; x++) if (c[x]) { const v = []; for (let k = -3; k <= 3; k++) if (c[x + k]) v.push(c[x + k]); clean[x] = v.sort((a, b) => a - b)[Math.floor(v.length * 0.6)]; } }
  if (!info) return { R: [], clean };
  // regolarizzazione in quattro direzioni
  const S = new Float32Array(cost.length), P1 = 0.12, P2 = 0.32;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const Lr = new Float32Array(cost.length); for (let b = 0; b < ch; b++) for (let a = 0; a < cw; a++) { const y = dy < 0 ? ch - 1 - b : b, x = dx < 0 ? cw - 1 - a : a, k = (y * cw + x) * nd, X = x - dx, Y = y - dy; if (X < 0 || Y < 0 || X >= cw || Y >= ch) { for (let d = 0; d < nd; d++) S[k + d] += Lr[k + d] = cost[k + d]; continue; } const q = (Y * cw + X) * nd; let mn = Infinity; for (let d = 0; d < nd; d++) mn = Math.min(mn, Lr[q + d]); for (let d = 0; d < nd; d++) { let m = Math.min(Lr[q + d], mn + P2); if (d) m = Math.min(m, Lr[q + d - 1] + P1); if (d < nd - 1) m = Math.min(m, Lr[q + d + 1] + P1); S[k + d] += Lr[k + d] = cost[k + d] + m - mn; } } }
  const D = new Uint8Array(cw * ch); for (let k = 0; k < D.length; k++) { let b = 0; for (let d = 1; d < nd; d++) if (S[k * nd + d] < S[k * nd + b] - 0.12) b = d; D[k] = k / cw < (gz(k % cw) + 2.7) * 4 ? 0 : b; } // sotto 2,3 m ci sono auto e passanti
  const seen = new Uint8Array(D.length), R = [];
  for (let k = 0; k < D.length; k++) if (D[k] > 1 && !seen[k]) {
    const q = [k], ds = []; let good = 0, flat = 0; seen[k] = 1; const xs = [], ys = []; while (q.length) { const c = q.pop(), x = c % cw, y = (c - x) / cw; ds.push(DEP[D[c]]); good += cost[c * nd + D[c]]; flat += cost[c * nd]; xs.push(x); ys.push(y); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, n = Y * cw + X; if (X >= 0 && Y >= 0 && X < cw && Y < ch && D[n] > 1 && !seen[n]) { seen[n] = 1; q.push(n); } } }
    const p = (a, f) => { a.sort((u, v) => u - v); return a[Math.min(a.length - 1, Math.floor(a.length * f))]; }, n = ds.length, x0 = p(xs, 0.04) / 4, x1 = (p(xs, 0.96) + 1) / 4, y0 = p(ys, 0.05) / 4, y1 = (p(ys, 0.95) + 1) / 4, a = (x1 - x0) * (y1 - y0) * 16;
    if (n < 12 || n / a < 0.55 || good / n > 0.42 || (flat - good) / n < 0.16 || x1 - x0 < 0.9 || x1 - x0 > 16 || y1 - y0 < 0.4 || y1 - y0 > 3.2 || (y1 - y0) > 2 * (x1 - x0)) continue;
    R.push({ x0, x1, z0: w.base + y0, z1: Math.min(w.base + y1, w.base + H - 0.3), d: p(ds, 0.5) });
  }
  return { R, clean };
}

// Texture di un rettangolo del muro alla sporgenza dep; boxes = volumi che coprono la vista
function paint(w, G, x0, x1, z0, z1, dep, boxes) {
  const W = Math.max(4, Math.round((x1 - x0) * HIGH)), h = Math.max(4, Math.round((z1 - z0) * HIGH)), rgb = new Uint8Array(W * h * 3), a = new Uint8Array(W * h), o = [0, 0, 0];
  const best8 = w.shots.map((e, i) => [visAt(w, e, clamp((x0 + x1) / 2, 0, w.len)) + 0.7 * visAt(w, e, clamp(x0, 0, w.len)) + 0.7 * visAt(w, e, clamp(x1, 0, w.len)), e, i]).filter(q => q[0] > 0).sort((p, q) => q[0] - p[0]).slice(0, 8);
  const C = best8.map(([, e, i]) => ({ e, g: G[i], im: load(e.s.id), cx: (e.s.c[0] - w.p[0]) * w.u[0] + (e.s.c[1] - w.p[1]) * w.u[1], ch: (e.s.c[0] - w.p[0]) * w.n[0] + (e.s.c[1] - w.p[1]) * w.n[1], cz: e.s.c[2] })), cand = [];
  for (let x = 0; x < W; x++) {
    const X = x0 + (x + 0.5) / HIGH, [px, py] = pt(w, X, dep), act = []; for (const c of C) { const v = visAt(w, c.e, X); if (v > 0) act.push([v, c]); } if (!act.length) continue;
    for (let y = 0; y < h; y++) {
      const Z = z0 + (y + 0.5) / HIGH; cand.length = 0; let best = 0;
      for (const [v, c] of act) {
        const p = project(c.e.s, px, py, Z); if (!inF(p)) continue; let s = v * Math.min(1, 9 * Math.min(p[0], 1 - p[0], p[1], 1 - p[1]));
        for (const b of boxes) if (b.d > dep + 0.05) for (const f of [1, 0.5]) { const t = (b.d * f - dep) / (c.ch - dep); if (t <= 0 || t >= 1) continue; const X2 = X + (c.cx - X) * t, Z2 = Z + (c.cz - Z) * t; if (X2 > b.x0 - 0.1 && X2 < b.x1 + 0.1 && Z2 > b.z0 - 0.15 && Z2 < b.z1 + 0.1) { s *= 0.02; break; } }
        if (s > best) best = s; cand.push([s, p, c, 0, 0, 0, 0]);
      }
      if (!cand.length || best <= 0) continue; const c = cand.filter(q => q[0] > best * 0.4).sort((p, q) => q[0] - p[0]).slice(0, 5);
      for (const q of c) { samp(q[2].im, q[1], o); q[3] = o[0] * q[2].g; q[4] = o[1] * q[2].g; q[5] = o[2] * q[2].g; q[6] = 0.3 * q[3] + 0.59 * q[4] + 0.11 * q[5]; }
      let md = c[0]; if (c.length > 2) { const s = [...c].sort((p, q) => p[6] - q[6]), tot = s.reduce((n, q) => n + q[0], 0); let ac = 0; for (const q of s) { ac += q[0]; if (ac >= tot / 2) { md = q; break; } } }
      let n = 0, R = 0, g = 0, B = 0; for (const q of c) if (Math.abs(q[6] - md[6]) < 16) { const e = q[0] ** 3; n += e; R += q[3] * e; g += q[4] * e; B += q[5] * e; } R /= n; g /= n; B /= n;
      const k = (h - 1 - y) * W + x; if (isSky(R, g, B) && y > h * 0.5) continue; rgb[k * 3] = Math.min(255, R); rgb[k * 3 + 1] = Math.min(255, g); rgb[k * 3 + 2] = Math.min(255, B); a[k] = 1;
    }
  }
  return { W, h, rgb, a };
}

// Parti mai viste: si copiano campate intere viste bene (stesso piano, o il piano sotto)
function complete(t) {
  const { W, h, rgb, a } = t, FL = Math.round(3.4 * HIGH), BW = Math.min(W, Math.round(3.2 * HIGH)), nx = Math.max(1, Math.round(W / BW)), bw = Math.floor(W / nx), ny = Math.ceil(h / FL), cov = (i, j) => { let n = 0, m = 0; for (let y = j * FL; y < Math.min(h, (j + 1) * FL); y += 6) for (let x = i * bw; x < (i + 1) * bw; x += 6) { m++; n += a[(h - 1 - y) * W + x] ? 1 : 0; } return m ? n / m : 0; }, K = []; let bad = 0;
  for (let j = 0; j < ny; j++) { K.push([]); for (let i = 0; i < nx; i++) K[j].push(cov(i, j)); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (K[j][i] > 0.995) continue; let s = null; for (let e = 0; e <= j && !s; e++) for (let r = 0; r < nx && !s; r++) for (const q of [i - r, i + r]) if (q >= 0 && q < nx && (r || e) && K[j - e][q] > 0.93 && (j - e > 0 || j === 0)) { s = [q, j - e]; break; } if (!s) { bad++; continue; }
    const all = K[j][i] < 0.45; for (let y = 0; y < FL && j * FL + y < h; y++) for (let x = 0; x < bw; x++) { const k = (h - 1 - j * FL - y) * W + i * bw + x, c = (h - 1 - s[1] * FL - y) * W + s[0] * bw + x; if ((all || !a[k]) && c >= 0 && a[c]) { rgb.copyWithin(k * 3, c * 3, c * 3 + 3); a[k] = 2; } } K[j][i] = 0.94;
  }
  return bad;
}

parentPort.on('message', msg => {
  if (!msg) process.exit(0); const res = [];
  for (const w of msg.list) {
    if (msg.mode === 'sky') { res.push(skyline(w)); continue; }
    const H = clamp(w.top - w.base, 2.5, MAXH), G = gains(w, H), { R: box, clean } = relief(w, H), PX = Math.round(w.len * HIGH), hh = Math.max(4, Math.round(H * HIGH)), t = { W: PX, h: hh, rgb: new Uint8Array(PX * hh * 3), a: new Uint8Array(PX * hh) }, bt = [], jobs = box.map((b, i) => ({ x: b.x0, i }));
    // strisce di 6 m e volumi in ordine lungo il muro: le foto si decodificano una volta sola
    for (let x = 0; x < PX; x += 6 * HIGH) jobs.push({ x: x / HIGH, px: x, n: Math.min(6 * HIGH, PX - x) }); jobs.sort((p, q) => p.x - q.x);
    for (const j of jobs) { if (j.n === undefined) { const b = box[j.i]; bt[j.i] = paint(w, G, b.x0, b.x1, b.z0, b.z1, b.d, []); continue; } const q = paint(w, G, j.px / HIGH, (j.px + j.n) / HIGH, w.base, w.base + H, 0, box); for (let y = 0; y < Math.min(hh, q.h); y++) for (let x = 0; x < Math.min(j.n, q.W); x++) { const c = y * q.W + x, k = y * PX + j.px + x; if (q.a[c]) { t.a[k] = 1; t.rgb[k * 3] = q.rgb[c * 3]; t.rgb[k * 3 + 1] = q.rgb[c * 3 + 1]; t.rgb[k * 3 + 2] = q.rgb[c * 3 + 2]; } } }
    let n = 0; const av = [0, 0, 0]; for (let k = 0; k < t.a.length; k++) if (t.a[k]) { n++; for (let e = 0; e < 3; e++) av[e] += t.rgb[k * 3 + e]; }
    const cover = n / t.a.length; if (cover < 0.35) { res.push({ key: w.key, cover }); continue; } for (let e = 0; e < 3; e++) av[e] /= n; const g = clamp(132 / lum(av), 0.85, 1.8); // base del muro coperta da auto: si prolunga verso il basso cio' che c'e' a 1,7 m (saracinesche, portoni, zoccoli continuano)
    if (clean) for (let x = 0; x < t.W; x++) {
      const c = Math.min(clean.length - 1, Math.floor(x / HIGH * 4)); if (!clean[c]) continue; const g0 = Math.max(0, w.gz[Math.min(w.gz.length - 1, Math.round(x / HIGH))] - w.base), y1 = Math.min(t.h - 1, Math.round((g0 + clean[c]) * HIGH)), m = [0, 0, 0]; let n = 0;
      for (let y = y1; y < Math.min(t.h, y1 + 0.35 * HIGH); y++) for (let d = -3; d <= 3; d++) { const X = clamp(x + d, 0, t.W - 1), k = (t.h - 1 - y) * t.W + X; if (t.a[k]) { n++; for (let e = 0; e < 3; e++) m[e] += t.rgb[k * 3 + e]; } } if (!n) continue; for (let e = 0; e < 3; e++) m[e] /= n;
      const L = lum(m), pl = clamp(L * 0.62, 30, 95), zp = (g0 + 0.85) * HIGH; for (let y = 0; y < y1; y++) { const k = (t.h - 1 - y) * t.W + x, b = y < zp ? 1 : 0, g = 0.94 + 0.12 * (((x * 7919) ^ (y * 104729)) >>> 3 & 15) / 15; for (let e = 0; e < 3; e++) t.rgb[k * 3 + e] = (b ? pl * [1.02, 1, 0.96][e] * (y > zp - 3 ? 1.25 : 1) : m[e] * (0.88 + 0.12 * y / y1)) * g; t.a[k] = 1; }
    }
    complete(t);
    const fin = q => { for (let k = 0; k < q.a.length; k++) for (let e = 0; e < 3; e++) { const v = (q.a[k] ? q.rgb[k * 3 + e] : av[e]) * g; q.rgb[k * 3 + e] = Math.min(250, v > 190 ? 190 + (v - 190) * 0.3 : v); } return q; }; // ammorbidisce le parti bruciate
    fin(t); for (let i = bt.length - 1; i >= 0; i--) { let m = 0; for (const v of bt[i].a) if (v) m++; if (m / bt[i].a.length < 0.8) { bt.splice(i, 1); box.splice(i, 1); } } const parts = [t, ...bt.map(fin)]; const file = path.join(out, w.key + '.rgb'), fd = fs.openSync(file, 'w'); for (const p of parts) fs.writeSync(fd, p.rgb); fs.closeSync(fd);
    res.push({ key: w.key, file, len: w.len, z0: +w.base.toFixed(3), z1: +(w.base + H).toFixed(3), cover: +cover.toFixed(2), col: av.map(v => Math.round(Math.min(240, v * g))), dims: parts.map(p => [p.W, p.h]), relief: box.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, +v.toFixed(3)]))) });
  }
  parentPort.postMessage(res);
});
