// Pavimentazioni reali ricavate dal suolo inquadrato nelle foto Mapillary (CC BY-SA 4.0).
// node src/ground.mjs config/portici.json  -> data/<livello>/suolo_tex/*.png  (serve config/<livello>_suolo.json e il token Mapillary)
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { clamp, hash, png, smooth } from './lib.mjs';
import { originals } from './mapillary.mjs';
import { project, rodrigues } from './sfm.mjs';

const R = 200; // pixel per metro
const RNG = seed => { let k = seed; return () => hash(++k * 7919); };

// Suolo raddrizzato: rettangolo w x h metri, ruotato di ang gradi, a partire dal primo tratto visibile
function rectify(im, meta, { w = 3.4, h = 2.8, ang = 0, da = 0, x = 0 }) {
  const [f, k1, k2] = meta.camera_parameters, s = { c: [0, 0, 1.6], R: rodrigues(meta.computed_rotation), cam: { focal: f, k1, k2, width: meta.width, height: meta.height } }, l = Math.hypot(s.R[6], s.R[7]), fw = [s.R[6] / l, s.R[7] / l], rt = [fw[1], -fw[0]], P = (a, b) => project(s, fw[0] * a + rt[0] * b, fw[1] * a + rt[1] * b, 0);
  let n = 2; for (; n < 12; n += .1) if ([-1, 0, 1].every(b => { const p = P(n, x + b * w / 2); return p && p[0] > .003 && p[0] < .997 && p[1] < .99; })) break; const cx = x, cy = n + da + h / 2, W = Math.round(w * R), H = Math.round(h * R), d = new Float32Array(W * H * 3), ok = new Uint8Array(W * H), c = Math.cos(ang * Math.PI / 180), q = Math.sin(ang * Math.PI / 180);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const u = (i + .5) / R - w / 2, v = h / 2 - (j + .5) / R, p = P(cy + v * c + u * q, cx + u * c - v * q); if (!p || p[0] < .002 || p[1] < .002 || p[0] > .998 || p[1] > .998) continue; const X = Math.min(im.width - 1.001, p[0] * im.width), Y = Math.min(im.height - 1.001, p[1] * im.height), a = X | 0, b = Y | 0, fx = X - a, fy = Y - b, o = (b * im.width + a) * 3, r = im.width * 3, D = im.data, k = (j * W + i) * 3; ok[j * W + i] = 1; for (let e = 0; e < 3; e++) d[k + e] = (D[o + e] * (1 - fx) + D[o + 3 + e] * fx) * (1 - fy) + (D[o + r + e] * (1 - fx) + D[o + r + 3 + e] * fx) * fy; }
  return { w: W, h: H, d, ok };
}
function blur(a, w, h, r, wrap = false) { // tre passate di media mobile = quasi gaussiana
  let s = a; for (let p = 0; p < 3; p++) for (const V of [0, 1]) { const o = new Float32Array(a.length), n = V ? h : w, m = V ? w : h, st = V ? w : 1, sm = V ? 1 : w; for (let j = 0; j < m; j++) { let t = 0; const at = i => s[j * sm + (wrap ? ((i % n) + n) % n : clamp(i, 0, n - 1)) * st]; for (let i = -r; i <= r; i++) t += at(i); for (let i = 0; i < n; i++) { o[j * sm + i * st] = t / (2 * r + 1); t += at(i + r + 1) - at(i - r); } } s = o; } return s;
}
const chan = (im, e) => { const o = new Float32Array(im.w * im.h); for (let k = 0; k < o.length; k++) o[k] = im.d[k * 3 + e]; return o; };
const lumOf = im => { const o = new Float32Array(im.w * im.h); for (let k = 0; k < o.length; k++) o[k] = .3 * im.d[k * 3] + .59 * im.d[k * 3 + 1] + .11 * im.d[k * 3 + 2]; return o; };

// Toglie l'illuminazione e porta colore e contrasto a quelli voluti
function flatten(im, { col, con, sat = .5, flat = .45, sharp = 0 }) {
  for (let e = 0; e < 3; e++) { const c = chan(im, e); let m = 0, n = 0; for (let k = 0; k < c.length; k++) if (im.ok[k]) { m += c[k]; n++; } m /= n; for (let k = 0; k < c.length; k++) if (!im.ok[k]) c[k] = m; const b = blur(c, im.w, im.h, Math.round(flat * R / 2)); for (let k = 0; k < c.length; k++) im.d[k * 3 + e] = c[k] / Math.max(6, b[k]); }
  const L = lumOf(im); if (sharp) { const b = blur(L, im.w, im.h, 2); for (let k = 0; k < L.length; k++) { const g = 1 + sharp * (L[k] - b[k]); for (let e = 0; e < 3; e++) im.d[k * 3 + e] *= clamp(g, .5, 1.6); } }
  let v = 0, m = 0; const L2 = lumOf(im); for (const x of L2) m += x; m /= L2.length; for (const x of L2) v += (x - m) ** 2; v = Math.sqrt(v / L2.length); const g = con / v; for (let k = 0; k < L2.length; k++) { const l = L2[k], t = clamp(1 + (l - m) * g, .25, 1.55); for (let e = 0; e < 3; e++) im.d[k * 3 + e] = clamp(col[e] * (t + (im.d[k * 3 + e] - l) * sat * g * .6), 4, 250); } return im;
}

// Image quilting (Efros-Freeman) su tela che si richiude nei due versi
function quilt(ex, W, H, B, O, seed) {
  const rnd = RNG(seed), usati = [], out = new Float32Array(W * H * 3), fil = new Uint8Array(W * H), nx = Math.round(W / B), ny = Math.round(H / B), S = B + O;
  for (let by = 0; by < ny; by++) for (let bx = 0; bx < nx; bx++) {
    const X = Math.round(bx * W / nx), Y = Math.round(by * H / ny), sw = Math.round((bx + 1) * W / nx) - X + O, sh = Math.round((by + 1) * H / ny) - Y + O, pts = []; for (let y = 0; y < sh; y += 5) for (let x = 0; x < sw; x += 5) { const k = ((Y + y) % H) * W + (X + x) % W; if (fil[k]) pts.push([x, y, k * 3]); }
    const step = Math.max(1, Math.floor(pts.length / 1500)); let best = [1e18]; const N = pts.length ? 1400 : 1; for (let c = 0; c < N; c++) { const e = ex[Math.floor(rnd() * ex.length)], x = Math.floor(rnd() * (e.w - sw)), y = Math.floor(rnd() * (e.h - sh)); if (e.w < sw || e.h < sh) continue; if (![[0, 0], [sw - 1, 0], [0, sh - 1], [sw - 1, sh - 1]].every(([a, b]) => e.ok[(y + b) * e.w + x + a])) { c -= .7; continue; } let s = 0, pen = 1; for (const u of usati) if (u[0] === e && Math.abs(u[1] - x) < B * .6 && Math.abs(u[2] - y) < B * .6) pen += .7; for (let i = 0; i < pts.length && s * pen < best[0]; i += step) { const p = pts[i], o = ((y + p[1]) * e.w + x + p[0]) * 3; for (let q = 0; q < 3; q++) { const z = e.d[o + q] - out[p[2] + q]; s += z * z; } } s *= pen; if (s < best[0]) best = [s, e, x, y]; }
    usati.push(best.slice(1));
    const [, e, ex0, ey0] = best, err = (x, y) => { const k = ((Y + y) % H) * W + (X + x) % W; if (!fil[k]) return 0; const o = ((ey0 + y) * e.w + ex0 + x) * 3; let s = 0; for (let q = 0; q < 3; q++) s += (e.d[o + q] - out[k * 3 + q]) ** 2; return s; }, M = new Float32Array(sw * sh).fill(1);
    const cut = (len, wid, at, kill) => { // percorso di errore minimo lungo la sovrapposizione
      const E = new Float32Array(len * wid), P = new Int8Array(len * wid); for (let i = 0; i < len; i++) for (let j = 0; j < wid; j++) { const [x, y] = at(i, j); let m = 0, b = 0; if (i) { m = Infinity; for (let d = -1; d <= 1; d++) if (j + d >= 0 && j + d < wid && E[(i - 1) * wid + j + d] < m) { m = E[(i - 1) * wid + j + d]; b = d; } } E[i * wid + j] = err(x, y) + m; P[i * wid + j] = b; }
      let j = 0; for (let k = 1; k < wid; k++) if (E[(len - 1) * wid + k] < E[(len - 1) * wid + j]) j = k; for (let i = len - 1; i >= 0; i--) { for (let k = 0; k < wid; k++) { const [x, y] = at(i, k); const t = kill(k, j); if (t < 1) M[y * sw + x] = Math.min(M[y * sw + x], t); } j += P[i * wid + j]; } };
    const F = 3, lo = (k, j) => smooth((k - j + F) / (2 * F)), hi = (k, j) => smooth((j - k + F) / (2 * F)); if (bx) cut(sh, O, (i, j) => [j, i], lo); if (by) cut(sw, O, (i, j) => [i, j], lo); if (bx === nx - 1) cut(sh, O, (i, j) => [sw - O + j, i], hi); if (by === ny - 1) cut(sw, O, (i, j) => [i, sh - O + j], hi);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const k = ((Y + y) % H) * W + (X + x) % W, o = ((ey0 + y) * e.w + ex0 + x) * 3, m = fil[k] ? M[y * sw + x] : 1; for (let q = 0; q < 3; q++) out[k * 3 + q] = out[k * 3 + q] * (1 - m) + e.d[o + q] * m; } for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) fil[((Y + y) % H) * W + (X + x) % W] = 1;
  }
  return { w: W, h: H, d: out };
}

// Cubetti di pietra lavica posati ad archi, come in Piazza San Ciro: disegno pietra per pietra, grana e toni dalle foto.
// w x h metri a P pixel/m, cam = luce dell'arco (m), periodico nei due versi. Restituisce colore, altezza e giunti
function archi(w, h, P, cam, passo, grana, col, giunto) {
  const W = Math.round(w * P), H = Math.round(h * P), d = new Float32Array(W * H * 3), z = new Float32Array(W * H), g = new Float32Array(W * H), nr = Math.round(h / passo), sp = h / nr, nc = Math.round(w / cam), r = cam * .62, base = Math.sqrt(r * r - cam * cam / 4), N = 64, G = Array.from({ length: N * N * 2 }, (_, i) => hash(i * 131 + 7) - .5), wn = (u, v, k) => { u *= N; v *= N; const i = Math.floor(u), j = Math.floor(v), a = smooth(u - i), b = smooth(v - j), q = (x, y) => G[(((y % N) + N) % N * N + ((x % N) + N) % N) * 2 + k]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let X = (x + .5) / P, Y = (y + .5) / P; const f = [X / w, Y / h]; X += .05 * wn(f[0] * .5, f[1] * .5, 0) + .018 * wn(f[0] * 1.5 + .3, f[1] * 2, 1); Y += .06 * wn(f[0] * .5 + .5, f[1] * .5 + .2, 1) + .018 * wn(f[0] * 2, f[1] * 1.5 + .7, 0); const fine = .011 * wn(f[0] * 7, f[1] * 9, 0), fine2 = .011 * wn(f[0] * 7 + .4, f[1] * 9 + .1, 1);
    const c = Math.floor(X / cam), xl = X - (c + .5) * cam, q = clamp(xl, -r * .98, r * .98), yo = Math.sqrt(r * r - q * q) - base, ry = (Y - yo) / sp + fine / sp + (((c % nc) + nc) % nc) * .37, j = Math.floor(ry), jm = ((j % nr) + nr) % nr, cm = ((c % nc) + nc) % nc, k0 = cm * 5003 + jm * 97, cosv = Math.sqrt(1 - (q / r) ** 2), n = Math.max(8, Math.round(2 * Math.asin(cam / 2 / r) * r / (passo * 1.04))) + (hash(k0) < .3 ? 1 : 0), t = (Math.asin(q / r) / Math.asin(cam / 2 / r) * .5 + .5) * n + fine2 / passo * .8, off = n > 2 ? 0 : 0;
    let i = clamp(Math.floor(t + off), 0, n - 1); const je = e => e <= 0 ? 0 : e >= n ? n : e + (hash(k0 * 3 + e * 17) - .5) * .42; if (t < je(i)) i = Math.max(0, i - 1); else if (t > je(i + 1)) i = Math.min(n - 1, i + 1); const a = je(i), b = je(i + 1), len = cam / Math.max(.6, cosv) / n, id = k0 + i * 7 + 11, tilt = [hash(id * 3) - .5, hash(id * 5) - .5], jr = (hash(id * 13) - .5) * .12, u0 = (t - a) * len, u1 = (b - t) * len, v0 = (ry - j + jr * .5) * sp * cosv, v1 = (j + 1 - ry + jr * .5) * sp * cosv, R0 = .016 + .01 * hash(id * 19), dx = Math.min(u0, u1), dy = Math.min(v0, v1);
    let e = dx < R0 && dy < R0 ? R0 - Math.hypot(R0 - dx, R0 - dy) : Math.min(dx, dy); e -= .0045 + .003 * hash(id * 23) + .004 * Math.abs(wn(f[0] * 11, f[1] * 13, 1)); // distanza dal giunto (m)
    const J = 1 - smooth((e + .001) / .006), dome = smooth(e / .022), k = y * W + x, gr = grana(x / P, y / P), lum = .9 + .22 * hash(id * 29) + (hash(id * 41) < .07 ? .12 : 0) - (hash(id * 43) < .08 ? .16 : 0), big = 1 + .22 * wn(f[0] * .22, f[1] * .28, 0) + .16 * wn(f[0] * .7, f[1] * .8 + .4, 1), warm = (hash(id * 37) - .42) * .035;
    z[k] = J > .98 ? -.55 : (dome * (.8 + .25 * hash(id * 31)) + (tilt[0] * (u0 - u1) + tilt[1] * (v0 - v1)) * 3.2) * (1 - J) - .55 * J + .05 * (gr - 1); g[k] = J; const ao = 1 - .3 * (1 - smooth(e / .012)) * (1 - J), s = lum * big * ao * (1 + (gr - 1) * .5);
    for (let m = 0; m < 3; m++) { const st = col[m] * s * (1 + warm * (1 - m)), jt = giunto[m] * (.82 + .3 * (gr - 1) + .55 * (wn(f[0] * 5, f[1] * 5, 0) + .5) * .6); d[k * 3 + m] = st * (1 - J) + jt * J; }
  }
  return { w: W, h: H, d, z, g };
}

// Rilievo: i giunti (piu' chiari o piu' scuri della pietra) stanno in basso
function relief(im, joint, grain) { const L = lumOf(im), a = blur(L, im.w, im.h, 1, true), b = blur(L, im.w, im.h, Math.round(R * .06), true), h = new Float32Array(L.length); let s = 0; for (let k = 0; k < h.length; k++) s += Math.abs(a[k] - b[k]); s /= h.length; for (let k = 0; k < h.length; k++) { const d = (a[k] - b[k]) / (s * 4 + 1e-6); h[k] = -joint * smooth((Math.abs(d) - .25) * 1.4) + grain * (L[k] - a[k]) / (s * 4 + 1e-6); } return blur(h, im.w, im.h, 1, true); }

// Crepe vere copiate come solo scurimento lungo le linee, e rappezzi d'asfalto con il bordo sigillato
function incidi(t, F, posti, rap) {
  const cr = F.map(im => { const L = lumOf(im), b = blur(L, im.w, im.h, 16), a = blur(L, im.w, im.h, 2), m = new Float32Array(L.length), W = im.w; for (let k = 0; k < m.length; k++) m[k] = im.ok[k] ? smooth((.93 - a[k] / Math.max(4, b[k])) * 5) : 0;
    const see = new Uint8Array(m.length); for (let k = 0; k < m.length; k++) if (m[k] > .25 && !see[k]) { const q = [k], c = []; see[k] = 1; while (q.length) { const p = q.pop(); c.push(p); for (const n of [p - 1, p + 1, p - W, p + W, p - W - 1, p - W + 1, p + W - 1, p + W + 1]) if (n >= 0 && n < m.length && !see[n] && m[n] > .25) { see[n] = 1; q.push(n); } } if (c.length < 420) for (const p of c) m[p] = 0; } // via i puntini: restano solo le crepe lunghe
    return { ...im, m: blur(m, im.w, im.h, 1) }; });
  for (const [x0, y0, w, h, k] of rap) for (let y = -8; y < h * R + 8; y++) for (let x = -8; x < w * R + 8; x++) { const X = ((Math.round(x0 * R) + x) % t.w + t.w) % t.w, Y = ((Math.round(y0 * R) + y) % t.h + t.h) % t.h, n = .8 * Math.sin(x * .031 + y * .011) + .8 * Math.sin(y * .027), e = Math.min(x + n, w * R - x + n, y + n, h * R - y + n), i = (Y * t.w + X) * 3, q = e < 0 ? 1 : e < 3 ? .8 : 1 + (k - 1) * smooth(e / 12); for (let c = 0; c < 3; c++) t.d[i + c] *= q; }
  for (const [f, x0, y0, sc, fl] of posti) { const e = cr[f], W = e.w * sc, H = e.h * sc; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / W, v = y / H, X = ((Math.round(x0 * R + x)) % t.w + t.w) % t.w, Y = ((Math.round(y0 * R + y)) % t.h + t.h) % t.h, ex = Math.floor((fl & 1 ? 1 - u : u) * (e.w - 1)), ey = Math.floor((fl & 2 ? 1 - v : v) * (e.h - 1)), fe = smooth(Math.min(u, 1 - u, v, 1 - v) * 6), m = e.m[ey * e.w + ex] * fe, i = (Y * t.w + X) * 3; for (let c = 0; c < 3; c++) t.d[i + c] *= 1 - .55 * m; } }
}

function resize(a, w, h, c, x0, sw, W, H) { // ritaglio [x0, x0+sw] e media d'area
  const o = new Float32Array(W * H * c), kx = sw / W, ky = h / H; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const xa = x0 + x * kx, xb = xa + kx, ya = y * ky, yb = ya + ky; let n = 0; const t = [0, 0, 0]; for (let j = Math.floor(ya); j < Math.max(Math.floor(ya) + 1, yb - .001); j++) for (let i = Math.floor(xa); i < Math.max(Math.floor(xa) + 1, xb - .001); i++) { const k = (Math.min(h - 1, j) * w + ((i % w) + w) % w) * c; for (let q = 0; q < c; q++) t[q] += a[k + q]; n++; } for (let q = 0; q < c; q++) o[(y * W + x) * c + q] = t[q] / n; } return o;
}
const save = (f, W, H, c, a) => { const d = new Uint8Array(a.length); for (let k = 0; k < d.length; k++) d[k] = clamp(a[k], 0, 255); fs.writeFileSync(f, png(W, H, c, d)); };
function normals(h, w, H, k) { const o = new Float32Array(w * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { const dx = (h[y * w + (x + 1) % w] - h[y * w + (x + w - 1) % w]) * k, dy = (h[((y + H - 1) % H) * w + x] - h[((y + 1) % H) * w + x]) * k, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 3; o[i] = 127.5 - dx / l * 127; o[i + 1] = 127.5 - dy / l * 127; o[i + 2] = 127.5 + 127 / l; } return o; }

if (isMainThread && process.argv[1]?.endsWith('ground.mjs')) {
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), dir = path.join('data', cfg.level), spec = JSON.parse(fs.readFileSync(`config/${cfg.level}_suolo.json`, 'utf8')), all = new Map(JSON.parse(fs.readFileSync(path.join(dir, 'mapillary.json'), 'utf8')).map(i => [i.id, i])), raw = path.join(dir, 'suolo'), out = path.join(dir, 'suolo_tex'), t0 = Date.now(); fs.mkdirSync(raw, { recursive: true }); fs.mkdirSync(out, { recursive: true });
  const ids = [...new Set(Object.values(spec).flatMap(s => [...s.foto, ...(s.crepe ?? [])].map(f => f.id)))]; console.log(await originals(ids, raw)); const jobs = Object.entries(spec); let k = 0;
  await Promise.all(Array.from({ length: 3 }, async () => { while (k < jobs.length) { const [name, s] = jobs[k++]; await new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { ground: true, name, s, raw, out, meta: Object.fromEntries([...s.foto, ...(s.crepe ?? [])].map(f => [f.id, all.get(f.id)])) } }); w.on('message', m => console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', m)); w.on('error', no); w.on('exit', c => c ? no(new Error(name)) : ok()); }); } }));
  fs.writeFileSync(path.join(out, 'info.json'), JSON.stringify({ autori: [...new Set(ids.map(i => all.get(i).creator?.username))], versione: Date.now() }));
}

if (!isMainThread && workerData?.ground) {
  const { default: jpeg } = await import('jpeg-js'), { name, s, raw, out, meta } = workerData, dec = new Map(), P = f => path.join(out, `${name}_${f}.png`);
  const ex = s.foto.map(f => { if (!dec.has(f.id)) dec.set(f.id, jpeg.decode(fs.readFileSync(path.join(raw, f.id + '.jpg')), { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 2048, maxResolutionInMP: 60 })); return flatten(rectify(dec.get(f.id), meta[f.id], f), s); }); dec.clear();
  if (s.prova) ex.forEach((e, i) => save(P('campione_' + i), e.w, e.h, 3, e.d));
  const W = 1600, H = 2048; let t, h, arcQ = null;
  if (s.archi) { // grana della pietra dalle foto, su un quadrato continuo di 2 m
    const gq = quilt(ex, 400, 400, 200, 60, 3), L = lumOf(gq), b = blur(L, 400, 400, 9, true), gr = new Float32Array(L.length); for (let k = 0; k < gr.length; k++) gr[k] = clamp(L[k] / b[k], .72, 1.28); const grana = (x, y) => { const u = ((x * 1.25) % 2) * 200, v = ((y * 1.25) % 2) * 200, i = u | 0, j = v | 0, a = u - i, c = v - j, G = (p, q) => gr[(q % 400) * 400 + p % 400]; return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - c) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * c; };
    t = archi(8, 10.24, R, 1.6, .1, grana, s.col, s.fuga); h = t.z; arcQ = archi(4, 4, 256, 4 / 3, .1, grana, s.col, s.fuga);
  } else { t = quilt(ex, W, H, s.blocco, s.bordo, s.seme ?? 5); if (s.unisci) { const L = lumOf(t), b = blur(L, W, H, Math.round(s.unisci * R), true); let m = 0; for (const v of b) m += v; m /= b.length; for (let k = 0; k < b.length; k++) for (let c = 0; c < 3; c++) t.d[k * 3 + c] *= m / b[k]; } if (s.crepe) incidi(t, s.crepe.map(f => rectify(jpeg.decode(fs.readFileSync(path.join(raw, f.id + '.jpg')), { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 2048, maxResolutionInMP: 60 }), meta[f.id], f)), s.posti, s.rappezzi ?? []); h = relief(t, s.giunto, s.grana); }
  const rn = RNG(99), vn = (() => { const g = Array.from({ length: 33 * 33 }, () => rn()); return (u, v) => { u = ((u % 1) + 1) % 1 * 32; v = ((v % 1) + 1) % 1 * 32; const i = u | 0, j = v | 0, a = smooth(u - i), b = smooth(v - j), G = (x, y) => g[(y % 32) * 33 + x % 32]; return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b; }; })();
  parentPort.postMessage(`${name}: superficie continua da ${ex.length} campioni`);
  const rough = new Float32Array(W * H); let mn = 0; for (const x of h) mn = Math.min(mn, x); for (let k = 0; k < rough.length; k++) rough[k] = t.g ? s.rug[0] + (s.rug[1] - s.rug[0]) * t.g[k] : s.rug[0] + (s.rug[1] - s.rug[0]) * clamp(h[k] / (mn || -1) * 1.6, 0, 1);
  // tre larghezze di strada (4, 6 e 8 m di larghezza vera): usura di ruote e bordi solo sulla strada
  for (const [cls, m, w] of [['n', 4, 1024], ['m', 6, 1024], ['l', 8, 2048]]) {
    const c = resize(t.d, W, H, 3, (W - m * R) / 2, m * R, w, 2048), r = resize(rough, W, H, 1, (W - m * R) / 2, m * R, w, 2048);
    for (let y = 0; y < 2048; y++) for (let x = 0; x < w; x++) { const u = (x + .5) / w, v = (y + .5) / 2048, g = c0 => Math.exp(-(((u - c0) * m / .38) ** 2)), L = m > 5 ? [.16, .37, .63, .84] : [.25, .75], tr = L.reduce((q, p) => q + g(p + .012 * (vn(v * .25, .3) - .5)), 0), e = 1 - smooth(Math.min(u, 1 - u) * m / .55), st = .9 + .2 * vn(u * m / 10, v) * .6 + .2 * vn(u * m / 3, v * 3) * .4, k = st * (1 + s.ruote * tr) * (1 - .13 * e * (.5 + vn(u * 2, v * 4))), i = y * w + x; for (let q = 0; q < 3; q++) c[i * 3 + q] *= k * (1 + e * .025 * (1 - q)); r[i] = clamp(r[i] - .1 * tr + .1 * e, .2, 1); }
    save(P('road_' + cls + '_b'), w, 2048, 3, c); const hw = w / 2, hh = resize(h, W, H, 1, (W - m * R) / 2, m * R, hw, 1024); save(P('road_' + cls + '_n'), hw, 1024, 3, normals(hh, hw, 1024, s.normale * (hw / (m * R)))); save(P('road_' + cls + '_r'), hw, 1024, 1, resize(r, w, 2048, 1, 0, w, hw, 1024).map(v => v * 255));
  }
  // quadrato 4 x 4 m per marciapiedi e terreno: colore, dettaglio grigio, rilievo
  if (arcQ) { const L = lumOf(arcQ); let ml = 0; for (const x of L) ml += x; ml /= L.length; save(P('q_b'), 1024, 1024, 3, arcQ.d); save(P('q_n'), 1024, 1024, 3, normals(arcQ.z, 1024, 1024, s.normale)); save(P('q_d'), 1024, 1024, 1, L.map(v => 128 * v / ml)); save(P('q_h'), 1024, 1024, 1, arcQ.z.map(v => (v + .8) / 2.2 * 255)); parentPort.postMessage(`${name}: fatto`); process.exit(0); }
  const Q = quilt(ex, 800, 800, Math.round(800 / Math.max(2, Math.round(800 / s.blocco))), s.bordo, (s.seme ?? 5) + 50), hq = relief(Q, s.giunto, s.grana), lq = lumOf(Q); let ml = 0; for (const x of lq) ml += x; ml /= lq.length; const up = (a, c) => { const o = new Float32Array(1024 * 1024 * c); for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) { const X = x * 800 / 1024, Y = y * 800 / 1024, i = X | 0, j = Y | 0, fx = X - i, fy = Y - j; for (let q = 0; q < c; q++) { const G = (p, z) => a[((z % 800) * 800 + p % 800) * c + q]; o[(y * 1024 + x) * c + q] = (G(i, j) * (1 - fx) + G(i + 1, j) * fx) * (1 - fy) + (G(i, j + 1) * (1 - fx) + G(i + 1, j + 1) * fx) * fy; } } return o; };
  save(P('q_b'), 1024, 1024, 3, up(Q.d, 3)); const H2 = up(hq, 1); save(P('q_n'), 1024, 1024, 3, normals(H2, 1024, 1024, s.normale)); save(P('q_d'), 1024, 1024, 1, up(lq, 1).map(v => 128 * v / ml)); let a = 1e9, b = -1e9; for (const x of H2) { a = Math.min(a, x); b = Math.max(b, x); } save(P('q_h'), 1024, 1024, 1, H2.map(v => (v - a) / (b - a) * 255)); parentPort.postMessage(`${name}: fatto`);
}
