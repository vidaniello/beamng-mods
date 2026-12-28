// Anteprima 3D software dei file generati (non e' il motore di BeamNG: serve a controllare geometria e texture).
// node src/render.mjs portici out.png  ex ey ez  tx ty tz [raggio] [fov];  ez/tz con prefisso "+" = sopra il suolo
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { clamp, png } from './lib.mjs';

const [L, out, ...a] = process.argv.slice(2), W = 1280, HH = 720, root = path.join('dist', L), radius = +(a[a[0].startsWith("@") ? 3 : 6] ?? 700), fov = +(a[a[0].startsWith("@") ? 4 : 7] ?? 65);
const ter = fs.readFileSync(path.join(root, 'levels', L, 'theTerrain.ter')), n = ter.readUInt32LE(1);
const lines = g => fs.readFileSync(path.join(root, 'levels', L, `main/MissionGroup/${g}/items.level.json`), 'utf8').trim().split('\n').map(s => JSON.parse(s));
const T = lines('Terrain')[0], hs = T.maxHeight / 65536, [tx0, ty0, tz0] = T.position;
const hAt = (i, j) => ter.readUInt16LE(5 + (clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)) * 2) * hs + tz0;
const ground = (x, y) => { const i = Math.floor(x - tx0), j = Math.floor(y - ty0), u = x - tx0 - i, v = y - ty0 - j; return (hAt(i, j) * (1 - u) + hAt(i + 1, j) * u) * (1 - v) + (hAt(i, j + 1) * (1 - u) + hAt(i + 1, j + 1) * u) * v; };
const zOf = (s, x, y) => String(s).startsWith('+') ? ground(x, y) + +s : +s;
// "@chiave" al posto di ex: vista da guidatore alla partenza; ey = 1 o -1 per il verso, ez = altezza
if (a[0].startsWith("@")) {
  const p = lines("Spawns").find(q => q.name === "spawn_" + a[0].slice(1)).position; let b = null;
  for (const r of lines("Roads")) if (r.drivability > 0) for (let i = 1; i < r.nodes.length; i++) { const u = r.nodes[i - 1], v = r.nodes[i], l = Math.hypot(v[0] - u[0], v[1] - u[1]), t = clamp(((p[0] - u[0]) * (v[0] - u[0]) + (p[1] - u[1]) * (v[1] - u[1])) / l / l, 0, 1), d = Math.hypot(u[0] + (v[0] - u[0]) * t - p[0], u[1] + (v[1] - u[1]) * t - p[1]); if (!b || d < b[0]) b = [d, (v[0] - u[0]) / l, (v[1] - u[1]) / l]; }
  const k = +(a[1] ?? 1), h = +(a[2] ?? 1.6); a.splice(0, 6, p[0], p[1], "+" + h, p[0] + b[1] * 40 * k, p[1] + b[2] * 40 * k, "+" + (h + 0.5));
}
const E = [+a[0], +a[1], zOf(a[2], +a[0], +a[1])], Q = [+a[3], +a[4], zOf(a[5], +a[3], +a[4])];

const texs = new Map();
const tinta = c => { const k = 'tinta ' + c.join(); if (!texs.has(k)) { const d = Uint8Array.from(c, v => Math.max(0, Math.min(255, 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)))); texs.set(k, { c: 3, mip: [{ w: 1, h: 1, d }] }); } return texs.get(k); };
function tex(u, st) {
  if (!u && st?.baseColorFactor) return tinta(st.baseColorFactor.slice(0, 3)); if (/^\/?vehicles\//.test(u ?? '')) return tinta(/wheel/.test(u) ? [.02, .02, .02] : /main/.test(u) ? [.045, .045, .047] : [.35, .33, .3]);
  if (!u) return null; let t = texs.get(u); if (t) return t;
  const b = fs.readFileSync(path.join(root, u)), w = b.readUInt32BE(16), h = b.readUInt32BE(20), c = { 0: 1, 2: 3 }[b[25]]; let p = 8; const z = [];
  while (p < b.length) { const l = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') z.push(b.subarray(p + 8, p + 8 + l)); p += 12 + l; }
  let d = zlib.inflateSync(Buffer.concat(z)); const o = new Uint8Array(w * h * c); for (let y = 0; y < h; y++) o.set(d.subarray(y * (w * c + 1) + 1, (y + 1) * (w * c + 1)), y * w * c);
  const mip = [{ w, h, d: o }]; // riduzioni a meta' per evitare sfarfallio
  while (mip.at(-1).w > 4 && mip.at(-1).h > 4) { const m = mip.at(-1), q = { w: m.w >> 1, h: m.h >> 1 }; q.d = new Uint8Array(q.w * q.h * c); for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) for (let k = 0; k < c; k++) q.d[(y * q.w + x) * c + k] = (m.d[(2 * y * m.w + 2 * x) * c + k] + m.d[(2 * y * m.w + 2 * x + 1) * c + k] + m.d[((2 * y + 1) * m.w + 2 * x) * c + k] + m.d[((2 * y + 1) * m.w + 2 * x + 1) * c + k]) / 4; mip.push(q); }
  texs.set(u, t = { c, mip }); return t;
}
const J = p => JSON.parse(fs.readFileSync(path.join(root, 'levels', L, p), 'utf8'));
const mats = { ...J('art/shapes/main.materials.json'), ...J('art/roads/main.materials.json') }, tm = J('art/terrains/main.materials.json');

const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], norm = p => { const l = Math.hypot(...p); return p.map(v => v / l); };
const F = norm(sub(Q, E)), Rr = norm(cross(F, [0, 0, 1])), U = cross(Rr, F), foc = HH / 2 / Math.tan(fov * Math.PI / 360), sun = norm([-0.45, -0.65, 0.75]);
const zb = new Float32Array(W * HH), img = new Uint8Array(W * HH * 3);
for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const v = clamp((F[2] * foc + U[2] * (HH / 2 - y)) / foc, 0, 1); img.set([190 - 90 * v, 212 - 62 * v, 232 - 22 * v], (y * W + x) * 3); }
const cam = (x, y, z, u, v) => { const p = [x - E[0], y - E[1], z - E[2]]; return [dot(p, Rr), dot(p, U), dot(p, F), u, v]; };
const fog = [196, 212, 226];
function tri(A, B, C, shade, t, op, tint, bias = 0, cull = true) { // vertici in spazio camera [x,y,z,u,v]
  let poly = [A, B, C]; const near = 0.15;
  if (A[2] < near || B[2] < near || C[2] < near) { const o = []; for (let i = 0; i < 3; i++) { const p = poly[i], q = poly[(i + 1) % 3]; if (p[2] >= near) o.push(p); if ((p[2] >= near) !== (q[2] >= near)) { const k = (near - p[2]) / (q[2] - p[2]); o.push(p.map((v, j) => v + (q[j] - v) * k)); } } poly = o; }
  if (poly.length < 3) return;
  const S = poly.map(p => [W / 2 + p[0] / p[2] * foc, HH / 2 - p[1] / p[2] * foc, 1 / p[2], p[3] / p[2], p[4] / p[2]]);
  for (let k = 1; k + 1 < S.length; k++) {
    const a = S[0], b = S[k], c = S[k + 1], ar = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (cull ? ar >= 0 : ar === 0) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(HH - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    if (x0 > x1 || y0 > y1) continue;
    const duv = t ? Math.sqrt(Math.abs(((poly[k][3] - poly[0][3]) * (poly[k + 1][4] - poly[0][4]) - (poly[k][4] - poly[0][4]) * (poly[k + 1][3] - poly[0][3])) / ar)) : 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, w1 = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / ar, w2 = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / ar, w0 = 1 - w1 - w2;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const iz = w0 * a[2] + w1 * b[2] + w2 * c[2], i = y * W + x; if (iz * (1 + bias) <= zb[i]) continue;
      const u = (w0 * a[3] + w1 * b[3] + w2 * c[3]) / iz, v = (w0 * a[4] + w1 * b[4] + w2 * c[4]) / iz;
      const get = T => { const m = T.mip[clamp(Math.floor(Math.log2(duv * T.mip[0].w + 1e-9) + 0.3), 0, T.mip.length - 1)], X = Math.floor((u - Math.floor(u)) * m.w) % m.w, Y = Math.floor((1 - (v - Math.floor(v))) * m.h) % m.h; return [m.d, (Y * m.w + X) * T.c]; };
      let al = 1; if (typeof op === 'number') al = op; else if (op?.test) { const [d, o] = get(op.test); if (d[o] < 100) continue; zb[i] = iz; } else if (op) { const [d, o] = get(op); al = d[o] / 255; if (al < 0.03) continue; } else zb[i] = iz;
      let r = tint[0], g = tint[1], bb = tint[2]; if (t) { const [d, o] = get(t); r *= d[o] / 255; g *= d[o + 1] / 255; bb *= d[o + 2] / 255; }
      const f = 1 - Math.exp(-1 / iz / 6000), j = i * 3;
      img[j] = img[j] * (1 - al) + al * clamp((r * shade) * (1 - f) + fog[0] * f, 0, 255); img[j + 1] = img[j + 1] * (1 - al) + al * clamp((g * shade) * (1 - f) + fog[1] * f, 0, 255); img[j + 2] = img[j + 2] * (1 - al) + al * clamp((bb * shade) * (1 - f) + fog[2] * f, 0, 255);
    }
  }
}
const light = N => 0.55 + 0.62 * Math.max(0, dot(N, sun)), white = [255, 255, 255];
// terreno a passi crescenti
const names = []; { let o = 5 + n * n * 3 + 4; for (let i = 0; i < ter.readUInt32LE(5 + n * n * 3); i++) { names.push(ter.toString('latin1', o + 1, o + 1 + ter[o])); o += 1 + ter[o]; } }
const base = names.map(m => tex(tm[m].baseColorBaseTex)), dtl = names.map(m => tex(tm[m].baseColorDetailTex));
const ei = Math.round(E[0] - tx0), ej = Math.round(E[1] - ty0), far = Math.max(radius * 2, 1500);
for (const [s, r0, r1] of [[1, 0, 160], [4, 160, 700], [12, 696, far]]) for (let j = Math.ceil((ej - r1) / s) * s; j < ej + r1; j += s) for (let i = Math.ceil((ei - r1) / s) * s; i < ei + r1; i += s) {
  const d = Math.max(Math.abs(i + s / 2 - ei), Math.abs(j + s / 2 - ej)); if (d < r0 - s / 2 || i < 0 || j < 0 || i + s >= n || j + s >= n) continue;
  const c = [[i, j], [i + s, j], [i + s, j + s], [i, j + s]].map(([x, y]) => [x + tx0, y + ty0, hAt(x, y)]), l = ter[5 + n * n * 2 + j * n + i], N = norm(cross(sub(c[1], c[0]), sub(c[3], c[0]))), k = light(N);
  if (dot(sub(c[0], E), F) < -s * 2) continue;
  const bt = base[l].mip[Math.min(Math.round(Math.log2(s)), 3)], bo = (Math.floor((1 - (j + s / 2) / n) * bt.h) * bt.w + Math.floor((i + s / 2) / n * bt.w)) * 3, b = [bt.d[bo], bt.d[bo + 1], bt.d[bo + 2]], tint = [b[0] * 2, b[1] * 2, b[2] * 2], sz = tm[names[l]].baseColorDetailTexSize, V = c.map(p => cam(...p, p[0] / sz, p[1] / sz));
  tri(V[0], V[1], V[2], k, dtl[l], null, tint, 0, false); tri(V[0], V[2], V[3], k, dtl[l], null, tint, 0, false);
}
// mesh
for (const s of [...lines('Buildings'), ...(fs.existsSync(path.join(root, 'levels', L, 'main/MissionGroup/Semafori')) ? lines('Semafori').filter(s => !s.hidden || /_l0$/.test(s.name)) : [])]) {
  const [ox, oy] = s.position; if (Math.hypot(ox - E[0], oy - E[1]) > (/^(sfondo|terra)_/.test(s.name) ? 2e4 : radius + 362) || (ox - E[0]) * F[0] + (oy - E[1]) * F[1] < -400) continue;
  const t = fs.readFileSync(path.join(root, s.shapeName), 'utf8'), nums = x => { const r = x.split(' '), o = new Float64Array(r.length); for (let i = 0; i < r.length; i++) o[i] = +r[i]; return o; };
  for (const g of t.matchAll(/-p-a" count="\d+">([^<]*)<[\s\S]*?-n-a" count="\d+">([^<]*)<[\s\S]*?-t-a" count="\d+">([^<]*)<[\s\S]*?<triangles material="([^"]+)"[\s\S]*?<p>([^<]*)</g)) {
    const v = nums(g[1]), nn = nums(g[2]), uv = nums(g[3]), ix = nums(g[5]), T = tex(mats[g[4]].Stages[0].baseColorMap, mats[g[4]].Stages[0]), R = s.rotationMatrix, oz = s.position[2], giro = R[0] !== 1, C = i => giro ? cam(v[i * 3] * R[0] + v[i * 3 + 1] * R[3] + ox, v[i * 3] * R[1] + v[i * 3 + 1] * R[4] + oy, v[i * 3 + 2] + oz, uv[i * 2], uv[i * 2 + 1]) : cam(v[i * 3] + ox, v[i * 3 + 1] + oy, v[i * 3 + 2] + oz, uv[i * 2], uv[i * 2 + 1]);
    for (let i = 0; i < ix.length; i += 3) tri(C(ix[i]), C(ix[i + 1]), C(ix[i + 2]), light([nn[ix[i] * 3], nn[ix[i] * 3 + 1], nn[ix[i] * 3 + 2]]), T, mats[g[4]].Stages[0].opacityFactor ?? null, white);
  }
}
// pezzi ripetuti (forest): stesso criterio del gioco, il livello di dettaglio dipende dai pixel occupati
{
  const fd = path.join(root, 'levels', L, 'forest'), fm = path.join(root, 'levels', L, 'art/forest/managedItemData.json'); if (fs.existsSync(fm)) {
    const data = JSON.parse(fs.readFileSync(fm, 'utf8')), nums = x => Float64Array.from(x.split(' '), Number); let n0 = 0, n1 = 0;
    for (const f of fs.readdirSync(fd)) {
      const t = f.replace('.forest4.json', ''); let S = null; const righe = fs.readFileSync(path.join(fd, f), 'utf8').split('\n'); for (const r of righe) {
        const m = /"pos":\[([-\d.e]+),([-\d.e]+),([-\d.e]+)\],"rotationMatrix":\[([-\d.e]+),([-\d.e]+)/.exec(r); if (!m) continue; const X = +m[1], Y = +m[2], Z = +m[3], dx = X - E[0], dy = Y - E[1], D = Math.hypot(dx, dy, Z - E[2]); if (D > Math.min(radius * 2.2, 900) || dx * F[0] + dy * F[1] + (Z - E[2]) * F[2] < -6) continue;
        if (!S) { const d = fs.readFileSync(path.join(root, data[t].shapeFile), 'utf8'), geo = new Map(); for (const g of d.matchAll(/<geometry id="([^"]+)"[\s\S]*?-p-a" count="\d+">([^<]*)<[\s\S]*?-n-a" count="\d+">([^<]*)<[\s\S]*?-t-a" count="\d+">([^<]*)<[\s\S]*?<triangles material="([^"]+)"[\s\S]*?<p>([^<]*)</g)) geo.set(g[1], { v: nums(g[2]), n: nums(g[3]), t: nums(g[4]), mat: g[5], i: nums(g[6]) }); const lv = new Map(); for (const g of d.matchAll(/name="[^"]*_a(\d+)" type="NODE"><instance_geometry url="#([^"]+)"/g)) { if (!lv.has(+g[1])) lv.set(+g[1], []); lv.get(+g[1]).push(geo.get(g[2])); } let R = 0; const b = [9, 9, 9, -9, -9, -9]; for (const g of geo.values()) for (let i = 0; i < g.v.length; i++) { b[i % 3] = Math.min(b[i % 3], g.v[i]); b[i % 3 + 3] = Math.max(b[i % 3 + 3], g.v[i]); } R = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2; S = { lv: [...lv].sort((p, q) => q[0] - p[0]), R }; }
        const s = +/"scale":([\d.]+)/.exec(r)[1], px = S.R * s * foc * 1.5 / D, l = S.lv.find(q => px >= q[0]); if (!l) continue; l === S.lv[0] ? n0++ : n1++; const u = [+m[4], +m[5]];
        for (const g of l[1]) { const M = mats[g.mat], st = M.Stages[0], T = tex(st.baseColorMap, st), op = M.alphaTest ? { test: tex(st.opacityMap) } : st.opacityFactor ?? null, P = i => { const x = g.v[i * 3] * s, y = g.v[i * 3 + 1] * s; return cam(X + x * u[0] - y * u[1], Y + x * u[1] + y * u[0], Z + g.v[i * 3 + 2] * s, g.t[i * 2], g.t[i * 2 + 1]); }; for (let i = 0; i < g.i.length; i += 3) { const a = g.i[i], nx = g.n[a * 3], ny = g.n[a * 3 + 1]; tri(P(a), P(g.i[i + 1]), P(g.i[i + 2]), light([nx * u[0] - ny * u[1], nx * u[1] + ny * u[0], g.n[a * 3 + 2]]), T, op, white); } }
      }
    } console.log(`pezzi disegnati: ${n0} vicini, ${n1} lontani`);
  }
}
// decal, in ordine di priorita' decrescente
for (const r of lines('Roads').filter(r => mats[r.material]).sort((p, q) => q.renderPriority - p.renderPriority)) {
  const N = r.nodes; if (!N.some(p => Math.hypot(p[0] - E[0], p[1] - E[1]) < radius)) continue;
  const M = mats[r.material].Stages[0], T = tex(M.baseColorMap), O = tex(M.opacityMap); let s = 0, prev = null; const pts = [];
  N.forEach((p, i) => { if (i) { const q = N[i - 1], d = Math.hypot(p[0] - q[0], p[1] - q[1]), k = Math.ceil(d / 3); for (let j = 1; j <= k; j++) pts.push(q.map((v, m) => v + (p[m] - v) * j / k)); } else pts.push(p); });
  pts.forEach((p, i) => {
    const q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1, nx = -(q1[1] - q0[1]) / l, ny = (q1[0] - q0[0]) / l; if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const row = []; for (let k = 0; k <= 4; k++) { const o = (0.5 - k / 4) * p[3], x = p[0] + nx * o, y = p[1] + ny * o; row.push(cam(x, y, (r.overObjects ? Math.max(p[2], ground(x, y)) : ground(x, y)) + 0.03, k / 4, s / r.textureLength)); }
    if (prev) for (let k = 0; k < 4; k++) { tri(prev[k], prev[k + 1], row[k + 1], light([0, 0, 1]), T, O, white, 0.004, false); tri(prev[k], row[k + 1], row[k], light([0, 0, 1]), T, O, white, 0.004, false); } prev = row;
  });
}
// mare
for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const d = [0, 1, 2].map(k => F[k] * foc + Rr[k] * (x + 0.5 - W / 2) + U[k] * (HH / 2 - y - 0.5)); if (d[2] >= -1e-6 || E[2] < 0) continue; const t = -E[2] / d[2], z = t * foc, i = y * W + x; if (1 / z <= zb[i]) continue; const f = 1 - Math.exp(-z / 7000); img.set([40, 88, 116].map((c, k) => c * (1 - f) + fog[k] * f), i * 3); }
fs.writeFileSync(out, png(W, HH, 3, img)); console.log(out);
