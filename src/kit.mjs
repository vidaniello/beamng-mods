// Kit architettonico: facciate in geometria vera a partire da una descrizione (vedi config/<livello>_facciate.mjs).
// Sistema della facciata: x lungo il muro (da sinistra guardandola), d verso la strada, z quota assoluta.
import { clamp, hash } from './lib.mjs';

export const used = new Set(); // materiali kit usati, da generare (vedi kit_textures.mjs)
const use = m => { if (/^k/.test(m)) used.add(m); return m; };
export const plaster = c => use('kp_' + c.slice(1)), ashlar = c => use('kb_' + c.slice(1)), solid = c => use('kc_' + c.slice(1)), louver = c => use('ks_' + c.slice(1)), awning = c => use('kt_' + c.slice(1));
const SCALE = { kp: 5, kb: 2, kc: 2, ks: 0.8, kt: 1, kit_piperno: 2, kit_serranda: 1, kit_tegole: 2 };
const scale = m => SCALE[m] ?? SCALE[m.slice(0, 2)] ?? 3;
export const TRIM = '#d8d2c2', PIP = 'kit_piperno', IRON = 'pt_iron';

export class Facade {
  // W = mesh con collisioni (muri), D = mesh dei dettagli minuti (sparisce da lontano)
  constructor(W, D, p, q, ground) {
    this.W = W; this.D = D; this.p = p; this.L = Math.hypot(q[0] - p[0], q[1] - p[1]); this.u = [(q[0] - p[0]) / this.L, (q[1] - p[1]) / this.L]; this.n = [this.u[1], -this.u[0]];
    this.g = x => { x = clamp(x, 0, this.L); return ground(p[0] + this.u[0] * x + this.n[0] * 0.6, p[1] + this.u[1] * x + this.n[1] * 0.6); };
  }
  free(x) { return this.spazio ? this.spazio(this.p[0] + this.u[0] * x, this.p[1] + this.u[1] * x, this.n) : 9; } // metri liberi prima della carreggiata
  at(M, x, d, z) { return [this.p[0] + this.u[0] * x + this.n[0] * d - M.ox, this.p[1] + this.u[1] * x + this.n[1] * d - M.oy, z]; }
  quad(M, mat, P, uv, two = false) { M.mesh.quad(use(mat), P.map(([x, d, z]) => this.at(M, x, d, z)), uv, two); }
  front(M, mat, x0, x1, z0, z1, d, uv = null) { if (x1 - x0 < 0.004 || z1 - z0 < 0.004) return; const s = scale(mat), [a, b, c, e] = uv ?? [x0 / s, z0 / s, x1 / s, z1 / s]; this.quad(M, mat, [[x0, d, z0], [x1, d, z0], [x1, d, z1], [x0, d, z1]], [[a, b], [c, b], [c, e], [a, e]], this.two && d === 0); }
  box(M, mat, x0, x1, z0, z1, d0, d1, o = {}) { // o: facce da saltare (l r t b f) e uv della fronte
    const s = scale(mat), q = (P, uv) => this.quad(M, mat, P, uv), D = (d1 - d0) / s, X = (x1 - x0) / s, Z = (z1 - z0) / s;
    if (!o.f) this.front(M, mat, x0, x1, z0, z1, d1, o.uv);
    if (!o.l) q([[x0, d0, z0], [x0, d1, z0], [x0, d1, z1], [x0, d0, z1]], [[0, 0], [D, 0], [D, Z], [0, Z]]);
    if (!o.r) q([[x1, d1, z0], [x1, d0, z0], [x1, d0, z1], [x1, d1, z1]], [[0, 0], [D, 0], [D, Z], [0, Z]]);
    if (!o.t) q([[x0, d1, z1], [x1, d1, z1], [x1, d0, z1], [x0, d0, z1]], [[0, 0], [X, 0], [X, D], [0, D]]);
    if (!o.b) q([[x0, d0, z0], [x1, d0, z0], [x1, d1, z0], [x0, d1, z0]], [[0, 0], [X, 0], [X, D], [0, D]]);
  }
  // poligono convesso (x,z) antiorario visto da fuori, estruso da d0 a d1
  prism(M, mat, P, d0, d1, skip = () => false) {
    const s = scale(mat); for (let i = 1; i + 1 < P.length; i++) { const [a, b, c] = [P[0], P[i], P[i + 1]]; M.mesh.tris(use(mat), [a, b, c].map(([x, z]) => this.at(M, x, d1, z)), [[0, 1, 2]], [...this.n, 0], (() => { let k = 0; const T = [a, b, c]; return () => { const [x, z] = T[k++]; return [x / s, z / s]; }; })()); }
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; if (skip(i)) return; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) / s, D = (d1 - d0) / s; this.quad(M, mat, [[a[0], d0, a[1]], [b[0], d0, b[1]], [b[0], d1, b[1]], [a[0], d1, a[1]]], [[0, 0], [l, 0], [l, D], [0, D]]); });
  }
  // anello d'arco: angoli in gradi, 0 = destra, 180 = sinistra; ry permette ellissi
  ring(M, mat, cx, cz, r0, r1, a0, a1, d0, d1, n = 10, ry = 1, inner = true) {
    const s = scale(mat), P = (r, a) => [cx + Math.cos(a) * r, cz + Math.sin(a) * r * ry]; for (let i = 0; i < n; i++) {
      const a = (a1 + (a0 - a1) * i / n) * Math.PI / 180, b = (a1 + (a0 - a1) * (i + 1) / n) * Math.PI / 180, [A, B, C, E] = [P(r0, a), P(r0, b), P(r1, b), P(r1, a)], l = Math.abs(b - a) * r1 / s, w = (r1 - r0) / s; // da sinistra a destra
      this.quad(M, mat, [[A[0], d1, A[1]], [B[0], d1, B[1]], [C[0], d1, C[1]], [E[0], d1, E[1]]], [[l * i, 0], [l * (i + 1), 0], [l * (i + 1), w], [l * i, w]]);
      this.quad(M, mat, [[E[0], d1, E[1]], [C[0], d1, C[1]], [C[0], d0, C[1]], [E[0], d0, E[1]]], [[l * i, 0], [l * (i + 1), 0], [l * (i + 1), .1], [l * i, .1]]);
      if (inner) this.quad(M, mat, [[A[0], d0, A[1]], [B[0], d0, B[1]], [B[0], d1, B[1]], [A[0], d1, A[1]]], [[l * i, 0], [l * (i + 1), 0], [l * (i + 1), .1], [l * i, .1]]);
    }
  }
  disc(M, mat, cx, cz, r, d, n = 14, ry = 1, uv = false) { const P = Array.from({ length: n }, (_, i) => { const a = (i + .5) / n * 2 * Math.PI; return [Math.cos(a), Math.sin(a)]; }), s = scale(mat); let k = 0; M.mesh.tris(use(mat), P.map(([a, b]) => this.at(M, cx + a * r, d, cz + b * r * ry)), P.slice(1, -1).map((_, i) => [0, i + 1, i + 2]), [...this.n, 0], () => { const [a, b] = P[k++]; return uv ? [.5 + a / 2, .5 + b / 2] : [(cx + a * r) / s, (cz + b * r * ry) / s]; }); }
  bar(M, mat, x, d, z0, z1, r) { const P = [[x, d + r], [x - r * .87, d - r * .5], [x + r * .87, d - r * .5]]; for (let i = 0; i < 3; i++) { const a = P[i], b = P[(i + 1) % 3]; this.quad(M, mat, [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]].reverse(), [[0, 1], [.1, 1], [.1, 0], [0, 0]], false); } }

  // Parete con fori: O = [{x0,x1,z0,z1,arch(altezza dell'arco)}]; mat(z) da' il materiale, tagli = quote dove cambia
  wall(M, mat, x0, x1, zb, zt, O, cuts = []) {
    const Z = [...new Set([zb, zt, ...cuts, ...O.flatMap(o => [o.z0, o.z1])].filter(z => z >= zb && z <= zt).map(z => +z.toFixed(3)))].sort((a, b) => a - b);
    for (let i = 1; i < Z.length; i++) { const a = Z[i - 1], b = Z[i]; if (b - a < .005) continue; const m = (a + b) / 2, H = O.filter(o => o.z0 < m && o.z1 > m).sort((p, q) => p.x0 - q.x0); let x = x0; for (const o of H) { this.front(M, mat(m), x, o.x0, a, b, 0); x = o.x1; } this.front(M, mat(m), x, x1, a, b, 0); }
    for (const o of O) if (o.arch) this.spandrel(M, mat(o.z1 - .01), o);
  }
  arcPts(o, n = 10) { if (o.half) { const w = o.x1 - o.x0, zs = o.z1 - o.arch; return Array.from({ length: n + 1 }, (_, i) => { const t = i / n * Math.PI / 2; return o.half === 'r' ? [o.x0 + w * (1 - Math.cos(t)), zs + o.arch * Math.sin(t)] : [o.x0 + w * Math.sin(t), zs + o.arch * Math.cos(t)]; }); } const cx = (o.x0 + o.x1) / 2, r = (o.x1 - o.x0) / 2, zs = o.z1 - o.arch; return Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [cx + Math.cos(a) * r, zs + Math.sin(a) * o.arch]; }); }
  spandrel(M, mat, o) { const P = this.arcPts(o), s = scale(mat); for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; this.quad(M, mat, [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 0, o.z1], [a[0], 0, o.z1]], [a, b, [b[0], o.z1], [a[0], o.z1]].map(([x, z]) => [x / s, z / s])); } }
  reveal(M, mat, o, dep, sill = true) {
    const zs = o.z1 - (o.arch ?? 0), s = scale(mat), D = dep / s, q = P => this.quad(M, mat, P, [[0, 0], [D, 0], [D, 1], [0, 1]]);
    q([[o.x0, 0, o.z0], [o.x0, -dep, o.z0], [o.x0, -dep, zs], [o.x0, 0, zs]]); q([[o.x1, -dep, o.z0], [o.x1, 0, o.z0], [o.x1, 0, zs], [o.x1, -dep, zs]]);
    if (sill) this.quad(M, mat, [[o.x0, 0, o.z0], [o.x1, 0, o.z0], [o.x1, -dep, o.z0], [o.x0, -dep, o.z0]], [[0, 0], [1, 0], [1, D], [0, D]]);
    if (o.arch) { const P = this.arcPts(o); for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; this.quad(M, mat, [[a[0], -dep, a[1]], [b[0], -dep, b[1]], [b[0], 0, b[1]], [a[0], 0, a[1]]], [[0, 0], [.1, 0], [.1, D], [0, D]]); } }
    else this.quad(M, mat, [[o.x0, -dep, o.z1], [o.x1, -dep, o.z1], [o.x1, 0, o.z1], [o.x0, 0, o.z1]], [[0, 0], [1, 0], [1, D], [0, D]]);
  }

  // ---- pezzi ----
  infisso(o, dep, seed, c = '#e8e4da') { // telaio e vetro
    const { W, D } = this, w = o.x1 - o.x0, h = o.z1 - o.z0, f = solid(c), d = -dep + .05, v = Math.floor(hash(seed) * 4) / 4; this.front(W, 'kit_vetro', o.x0, o.x1, o.z0, o.z1, -dep, [v, 0, v + .25, 1]);
    const B = (a, b, e, g) => this.box(D, f, a, b, e, g, -dep, d, { b: 1 }); B(o.x0, o.x0 + .08, o.z0, o.z1); B(o.x1 - .08, o.x1, o.z0, o.z1); B(o.x0 + .08, o.x1 - .08, o.z1 - .09, o.z1); B(o.x0 + .08, o.x1 - .08, o.z0, o.z0 + (h > 2.3 ? .45 : .1)); if (w > .8) B(o.x0 + w / 2 - .045, o.x0 + w / 2 + .045, o.z0 + .1, o.z1 - .09); if (h > 1.7) B(o.x0 + .08, o.x1 - .08, o.z0 + h * .7 - .03, o.z0 + h * .7 + .03); if (w > 1.9) for (const k of [.25, .75]) B(o.x0 + w * k - .03, o.x0 + w * k + .03, o.z0 + .1, o.z1 - .09);
  }
  oscuri(o, c, seed, off, st = null) { // persiane: aperte sul muro, socchiuse o chiuse
    const { W } = this, m = louver(c), w = (o.x1 - o.x0) / 2, z0 = o.z0 + .03, z1 = o.z1 - .03, r = st ?? hash(seed * 13 + 1), uv = [0, 0, w / .8, (z1 - z0) / .8];
    if (r < .27) for (const a of [o.x0, o.x0 + w]) this.box(W, m, a + .015, a + w - .015, z0, z1, -.12, -.07, { l: 1, r: 1, b: 1, t: 1, uv });
    else if (r < .4) for (const [a, k] of [[o.x0, 1], [o.x1, -1]]) { const P = [[a, .02, z0], [a - k * w * .35, w * .93, z0], [a - k * w * .35, w * .93, z1], [a, .02, z1]]; this.quad(W, m, k > 0 ? P : P.reverse(), k > 0 ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : [[uv[0], uv[3]], [uv[2], uv[3]], [uv[2], uv[1]], [uv[0], uv[1]]], true); }
    else for (const [a, b] of [[o.x0 - w - .02, o.x0 - .02], [o.x1 + .02, o.x1 + w + .02]]) this.box(W, m, a, b, z0, z1, off, off + .05, { uv });
  }
  cornice(o, kind, c, seed) { // mostra della finestra: fascia, architrave, timpano
    const { W, D } = this, m = solid(c), w = kind === 'larga' ? .32 : .17, a = o.x0 - w, b = o.x1 + w, cx = (o.x0 + o.x1) / 2, zt = o.z1; if (o.arch) { const r = (o.x1 - o.x0) / 2; this.ring(W, m, cx, o.z1 - o.arch, r, r + w, 0, 180, 0, .08, 10, o.arch / r); this.box(W, m, a, o.x0, o.z0, zt - o.arch, 0, .08, { b: 1, t: 1 }); this.box(W, m, o.x1, b, o.z0, zt - o.arch, 0, .08, { b: 1, t: 1 }); return .09; }
    this.box(W, m, a, o.x0, o.z0, zt, 0, .07, { b: 1, t: 1 }); this.box(W, m, o.x1, b, o.z0, zt, 0, .07, { b: 1, t: 1 }); this.box(W, m, a, b, zt, zt + w, 0, .07, {}); if (kind === 'larga') this.box(W, m, a, b, o.z0 - w, o.z0, 0, .07, {});
    if (kind === 'semplice' || kind === 'larga') return .08;
    const z = zt + w + .14, e = .3; this.box(W, m, a - .1, b + .1, z, z + .16, 0, .26); this.box(D, m, a, b, zt + w, z, 0, .11, { b: 1, t: 1 }); if (kind === 'cornice') return .08;
    if (kind === 'timpano') { const h = (b - a + .2) * .26; this.prism(W, m, [[a - .02, z + .16], [b + .02, z + .16], [cx, z + .1 + h]], 0, .1, i => i === 0); for (const k of [-1, 1]) { const x = cx + k * ((b - a) / 2 + .16), P = [[x, z + .16], [cx, z + .16 + h], [cx, z + .32 + h], [x, z + .3]]; this.prism(W, m, k < 0 ? P : P.reverse(), 0, e); } }
    if (kind === 'arco') { const r = (b - a + .3) / 2; this.ring(W, m, cx, z + .16, r - .16, r, 0, 180, 0, e, 10, .42); this.disc(W, m, cx, z + .16, r - .16, .08, 18, .42); }
    return .08;
  }
  ringhiera(x0, x1, z, dep, kind, c = null) {
    const { W, D } = this, h = 1.02; if (kind === 'pieno') { const m = c ? plaster(c) : solid('#dcd8cc'); this.box(W, m, x0, x1, z, z + h, dep - .1, dep); this.box(W, m, x0, x0 + .1, z, z + h, 0, dep - .1); this.box(W, m, x1 - .1, x1, z, z + h, 0, dep - .1); return; }
    if (kind === 'pietra') return this.balaustra(x0, x1, z, dep - .22, true);
    const blu = kind === 'pannelli', m = blu ? solid('#2f4f86') : kind === 'bianca' ? solid('#d6d6d0') : IRON, t = .022, R = (a, b, q, e, g) => this.box(D, m, a, b, q, q + .045, e, g);
    for (const q of [z + .09, z + h]) { R(x0, x1, q, dep - .045, dep); R(x0, x0 + .045, q, 0, dep); R(x1 - .045, x1, q, 0, dep); }
    if (blu) { const p = solid('#dfe3e4'), n = Math.max(1, Math.round((x1 - x0) / 1.6)); for (let i = 0; i < n; i++) this.box(W, p, x0 + (x1 - x0) * i / n + .1, x0 + (x1 - x0) * (i + 1) / n - .1, z + .16, z + h - .06, dep - .05, dep - .03); for (let i = 0; i <= n; i++) this.bar(D, m, x0 + .02 + (x1 - x0 - .04) * i / n, dep - .02, z, z + h, .035); return; }
    const n = Math.max(2, Math.round((x1 - x0) / .145)); for (let i = 0; i <= n; i++) this.bar(D, m, x0 + .02 + (x1 - x0 - .04) * i / n, dep - .022, z, z + h, i % 12 ? t * .62 : t); const k = Math.max(2, Math.round(dep / .16)); for (let i = 1; i < k; i++) for (const x of [x0 + .022, x1 - .022]) this.bar(D, m, x, dep * i / k, z, z + h, t * .62);
    if (kind === 'ornata') for (let i = 0; i < n; i += 3) this.ring(D, m, x0 + (x1 - x0) * (i + 1.5) / n, z + .55, .13, .155, 0, 360, dep - .03, dep - .01, 8, 1, false);
  }
  balcone(x0, x1, z, o = {}) { // z = piano di calpestio
    const { W, D } = this, dep = o.dep ?? .95, m = o.c ? solid(o.c) : solid('#b9b3a6'); this.box(W, m, x0, x1, z - .15, z, 0, dep); this.box(D, m, x0 + .07, x1 - .07, z - .25, z - .15, 0, dep - .09, { t: 1 });
    const n = Math.max(2, Math.round((x1 - x0) / 1.5) + 1); if (o.mens !== false) for (let i = 0; i < n; i++) { const x = x0 + .22 + (x1 - x0 - .44) * i / (n - 1); this.box(D, m, x - .08, x + .08, z - .42, z - .25, 0, dep * .72, { t: 1 }); this.box(D, m, x - .08, x + .08, z - .6, z - .42, 0, dep * .38, { t: 1 }); }
    this.ringhiera(x0, x1, z, dep, o.r ?? 'ferro', o.rc); if (o.panni) this.panni(x0 + .2, x1 - .2, z + .95, dep + .03, o.panni);
  }
  panni(x0, x1, z, d, seed) { let x = x0, i = 0; while (x < x1 - .3) { const w = .3 + .45 * hash(seed * 7 + i), h = .5 + .55 * hash(seed * 11 + i), c = ['#d8d8d8', '#3b4a78', '#a8323a', '#e9e2d0', '#5a7fa8', '#2f3034'][Math.floor(hash(seed * 5 + i) * 6)]; if (x + w > x1) break; this.quad(this.D, solid(c), [[x, d + .05, z - h], [x + w, d + .02, z - h], [x + w, d, z], [x, d, z]], [[0, 0], [1, 0], [1, 1], [0, 1]], true); x += w + .06; i++; } }
  balaustra(x0, x1, z, d, sides = false, M = this.W) { // pietra: zoccolo, balaustrini, cimasa, pilastrini
    const m = solid('#d9cfb6'), T = .24, run = (a, b) => { this.box(M, m, a, b, z, z + .16, d, d + T, { b: 1 }); this.box(M, m, a - .03, b + .03, z + .88, z + 1.04, d - .04, d + T + .04); const np = Math.max(1, Math.round((b - a) / 2.8)); for (let i = 0; i <= np; i++) { const x = a + (b - a) * i / np; this.box(M, m, Math.max(a, x - .2), Math.min(b, x + .2), z + .16, z + .88, d, d + T, { t: 1, b: 1 }); if (i === np) break; const l = (b - a) / np - .4, n = Math.max(1, Math.round(l / .27)); for (let k = 0; k < n; k++) this.balaustrino(x + .2 + l * (k + .5) / n, d + T / 2, z + .16, .72, m); } };
    run(x0, x1); if (sides) for (const x of [x0, x1 - .2]) { this.box(M, m, x, x + .2, z + .88, z + 1.04, 0, d); this.box(M, m, x, x + .2, z, z + .16, 0, d); }
  }
  balaustrino(x, d, z, h, m) { const P = [[0, .055], [.12, .05], [.32, .1], [.6, .05], [.85, .045], [1, .07]], C = [[0, 1], [-1, 0], [0, -1], [1, 0]]; for (let i = 1; i < P.length; i++) for (let k = 0; k < 4; k++) { const a = C[k], b = C[(k + 1) % 4], [t0, r0] = P[i - 1], [t1, r1] = P[i], v = (c, r, t) => [x + c[0] * r, d + c[1] * r, z + h * t]; this.quad(this.D, m, [v(b, r0, t0), v(a, r0, t0), v(a, r1, t1), v(b, r1, t1)], [[0, 0], [.1, 0], [.1, .1], [0, .1]]); } }
  cornicione(x0, x1, z, c, kind, seed = 0) { // z = filo superiore
    const { W, D } = this, m = solid(c); if (kind === 'gronda') { this.box(W, m, x0, x1, z - .22, z, 0, .55); return; }
    this.box(W, m, x0, x1, z - .2, z, 0, .72); this.box(W, m, x0, x1, z - .38, z - .2, 0, .5, { t: 1 }); this.box(W, m, x0, x1, z - 1.05, z - .85, 0, .14); if (kind === 'mensole') { const n = Math.round((x1 - x0) / .62); for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * (i + .5) / n; this.box(D, m, x - .09, x + .09, z - .72, z - .38, 0, .42, { t: 1 }); } } else this.box(W, m, x0, x1, z - .52, z - .38, 0, .24, { t: 1 });
  }
  fascia(x0, x1, z, c, d = .13, h = .22) { this.box(this.W, solid(c), x0, x1, z, z + h, 0, d); }
  cantonale(x0, x1, z0, z1, c, side) { const m = solid(c); let i = 0; for (let z = z0; z < z1 - .3; z += .46, i++) { const w = i % 2 ? .42 : .7; this.box(this.W, m, side === 'l' ? x0 : x1 - w, side === 'l' ? x0 + w : x1, z + .02, Math.min(z1, z + .44), 0, .06, { t: 1, b: 1 }); } }
  lesena(xc, w, z0, z1, c, d = .16, cap = true) { const { W, D } = this, m = solid(c); this.box(W, m, xc - w / 2, xc + w / 2, z0, z1, 0, d, { b: 1, t: 1 }); this.box(W, m, xc - w / 2 - .09, xc + w / 2 + .09, z0, z0 + .45, 0, d + .08, { b: 1 }); if (cap) { this.box(W, m, xc - w / 2 - .07, xc + w / 2 + .07, z1 - .75, z1 - .66, 0, d + .06); this.box(D, m, xc - w / 2 - .04, xc + w / 2 + .04, z1 - .66, z1 - .16, 0, d + .1, { t: 1 }); for (const k of [-1, 1]) this.ring(D, m, xc + k * w * .42, z1 - .32, .05, .17, 0, 360, d + .02, d + .17, 8); this.box(W, m, xc - w / 2 - .14, xc + w / 2 + .14, z1 - .16, z1, 0, d + .16); } }
  pluviale(x, z1, c) { const z = this.g(x); this.bar(this.D, solid(c), x, .1, z + .05, z1, .075); for (let q = z + 1; q < z1; q += 2.6) this.box(this.D, IRON, x - .1, x + .1, q, q + .05, 0, .2); }
  condizionatore(x, z) { this.box(this.D, 'kit_clima', x - .42, x + .42, z, z + .58, .12, .42, { uv: [0, 0, 1, 1] }); this.box(this.D, IRON, x - .36, x + .36, z - .05, z, 0, .4); }
  tenda(x0, x1, z, c, dep = 1.25) { dep = Math.min(dep, this.free((x0 + x1) / 2) - .35); if (dep < .55 || z - .8 < this.g((x0 + x1) / 2) + 2) return; const { W } = this, m = awning(c), w = x1 - x0, zf = z - .55; this.quad(W, m, [[x0, dep, zf], [x1, dep, zf], [x1, .05, z], [x0, .05, z]], [[0, 0], [w, 0], [w, 1.2], [0, 1.2]], true); this.quad(W, m, [[x0, dep, zf - .25], [x1, dep, zf - .25], [x1, dep, zf], [x0, dep, zf]], [[0, 0], [w, 0], [w, .25], [0, .25]], true); for (const x of [x0, x1]) this.quad(W, m, [[x, dep, zf - .02], [x, .05, zf - .02], [x, .05, z], [x, dep, zf]], [[0, 0], [1, 0], [1, .5], [0, 0]], true); }
  grata(o, d = .05) { const n = Math.max(3, Math.round((o.x1 - o.x0) / .15)); for (let i = 0; i <= n; i++) this.bar(this.D, IRON, o.x0 + (o.x1 - o.x0) * i / n, d, o.z0, o.z1, .014); for (const k of [.05, .35, .65, .95]) this.box(this.D, IRON, o.x0, o.x1, o.z0 + (o.z1 - o.z0) * k, o.z0 + (o.z1 - o.z0) * k + .03, d - .015, d + .015); }
  inferriataPanciuta(o) { const n = 9, z = k => o.z0 + (o.z1 - o.z0) * k, P = [[0, .45], [.12, .6], [.3, .5], [.45, .16], [1, .08]]; for (let i = 0; i <= n; i++) { const x = o.x0 - .08 + (o.x1 - o.x0 + .16) * i / n; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k]; this.quad(this.D, IRON, [[x - .013, a[1], z(a[0])], [x + .013, a[1], z(a[0])], [x + .013, b[1], z(b[0])], [x - .013, b[1], z(b[0])]], [[0, 0], [.1, 0], [.1, 1], [0, 1]], true); } } for (const [k, d] of [[0, .45], [.12, .6], [.45, .16], [.97, .08]]) { this.box(this.D, IRON, o.x0 - .1, o.x1 + .1, z(k), z(k) + .03, d - .02, d + .01); for (const x of [o.x0 - .1, o.x1 + .07]) this.box(this.D, IRON, x, x + .03, z(k), z(k) + .03, 0, d); } }

  portone(o, x) { // o = foro; x = opzioni
    const { W, D } = this, dep = .5, cx = (o.x0 + o.x1) / 2, r = (o.x1 - o.x0) / 2, zs = o.z1 - (o.arch ?? 0), m = x.p ? solid(x.p) : PIP, t = x.t ?? .38; this.reveal(W, m, o, dep, false);
    const c = x.legno ?? 'kit_portone'; for (const k of [0, 1]) this.box(W, c, k ? cx + .01 : o.x0, k ? o.x1 : cx - .01, o.z0, zs, -dep - .02, -dep + .06, { l: k ? 0 : 1, r: k ? 1 : 0, uv: [0, 0, 1, 1] });
    if (o.arch) { this.front(W, 'kit_buio', o.x0, o.x1, zs, o.z1, -dep); this.box(D, IRON, o.x0, o.x1, zs - .04, zs + .06, -dep, -dep + .12); for (let i = 1; i < 8; i++) { const a = i / 8 * Math.PI, e = [cx + Math.cos(a) * r, zs + Math.sin(a) * o.arch], q = [-Math.sin(a) * .018, Math.cos(a) * .018]; this.quad(D, IRON, [[cx + q[0], -dep + .06, zs + q[1]], [cx - q[0], -dep + .06, zs - q[1]], [e[0] - q[0], -dep + .06, e[1] - q[1]], [e[0] + q[0], -dep + .06, e[1] + q[1]]], [[0, 0], [.1, 0], [.1, 1], [0, 1]], true); } this.ring(W, m, cx, zs, r, r + t, 0, 180, 0, .14, 12, o.arch / r, false); this.box(W, m, cx - .2, cx + .2, o.z1 - .04, o.z1 + t + .12, 0, .24); }
    else { this.box(W, m, o.x0 - t, o.x1 + t, o.z1, o.z1 + t, 0, .14); this.box(W, m, o.x0 - t - .1, o.x1 + t + .1, o.z1 + t, o.z1 + t + .16, 0, .3); }
    for (const [a, b] of [[o.x0 - t, o.x0], [o.x1, o.x1 + t]]) { this.box(W, m, a, b, o.z0 - .3, zs, 0, .14, { b: 1, t: o.arch ? 0 : 1 }); this.box(W, m, a - .05, b + .05, o.z0 - .3, o.z0 + .55, 0, .2, { b: 1 }); if (o.arch) this.box(W, m, a - .05, b + .05, zs - .16, zs + .02, 0, .2); }
    if (x.col && this.free(cx) > 1.1) { const k = solid(x.col === true ? '#b99a6a' : x.col), e = [o.x0 - t - .45, o.x1 + t + .45]; for (const a of e) { this.cilindro(W, k, a, .32, o.z0 + .5, o.z1 + t - .1, .25, .21); this.box(W, k, a - .34, a + .34, o.z0 - .3, o.z0 + .5, 0, .66, { b: 1 }); this.box(W, k, a - .32, a + .32, o.z1 + t - .12, o.z1 + t + .08, 0, .64); } this.box(W, k, e[0] - .4, e[1] + .4, o.z1 + t + .08, o.z1 + t + .42, 0, .72); }
  }
  cilindro(M, mat, x, d, z0, z1, r0, r1 = r0, n = 10) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)]; this.quad(M, mat, [[x + B[0] * r0, d + B[1] * r0, z0], [x + A[0] * r0, d + A[1] * r0, z0], [x + A[0] * r1, d + A[1] * r1, z1], [x + B[0] * r1, d + B[1] * r1, z1]], [[0, 0], [.15, 0], [.15, 1], [0, 1]]); } }
  negozio(o, x, seed) {
    const { W, D } = this, dep = .28, w = o.x1 - o.x0, f = solid(x.f ?? ['#33363a', '#d9d9d6', '#6b4a32', '#8f9396'][Math.floor(hash(seed) * 4)]); this.reveal(W, solid('#8a857c'), o, dep, false);
    if (x.k === 'serranda') this.front(W, 'kit_serranda', o.x0, o.x1, o.z0, o.z1, -.14); else { const v = Math.floor(hash(seed + 3) * 4) / 4; this.front(W, 'kit_vetrina', o.x0, o.x1, o.z0, o.z1, -dep, [v, 0, v + .25, 1]); const n = Math.max(1, Math.round(w / 1.3)); for (let i = 0; i <= n; i++) { const a = o.x0 + (w - .07) * i / n; this.box(D, f, a, a + .07, o.z0, o.z1, -dep, -dep + .07, { b: 1, t: 1 }); } this.box(D, f, o.x0, o.x1, o.z0, o.z0 + .28, -dep, -dep + .06, { b: 1 }); this.box(D, f, o.x0, o.x1, o.z1 - .45, o.z1 - .37, -dep, -dep + .07); this.box(W, 'kit_serranda', o.x0, o.x1, o.z1 - .2, o.z1, -dep, -.02, { t: 1, l: 1, r: 1 }); }
    if (x.i) { this.box(W, solid(x.i), o.x0 - .15, o.x1 + .15, o.z1 + .04, o.z1 + .62, 0, .16); this.box(D, solid('#d8d4c8'), o.x0 + w * .2, o.x1 - w * .2, o.z1 + .24, o.z1 + .42, .16, .175, { b: 1, t: 1, l: 1, r: 1 }); } if (x.tenda) this.tenda(o.x0 - .25, o.x1 + .25, o.z1 + (x.i ? .02 : .3), x.tenda);
  }
}

// ---- interprete della descrizione ----
export function buildFacade(F, spec, ctx) { // ctx: {z0, top, lo, seed, passages:[{x0,x1,z}]}
  const { L } = F, z0 = ctx.z0, top = ctx.top; let s = 0;
  for (const sec of spec) {
    s++; const [a, b] = [Math.max(0, sec.x[0]), Math.min(L, sec.x[1] ?? L)]; if (b - a < .05) continue; if (F.sel) [F.W, F.D] = F.sel((a + b) / 2); const { W, D } = F, seed = ctx.seed * 31 + s * 977, O = [], acts = [], tc = sec.tc ?? TRIM, base = sec.base ? { z: sec.base[0] + z0, m: (sec.base[2] ?? 'b') === 'b' ? ashlar(sec.base[1]) : plaster(sec.base[1]) } : null, pm = sec.bande ? ashlar(sec.bande) : plaster(sec.c), mat = z => base && z < base.z ? base.m : pm;
    const add = (o, fn) => { if (!o.pass && (o.x0 < a + .05 || o.x1 > b - .05 || o.z1 > top - .25 || o.z1 - o.z0 < .3)) return false; for (const p of O) if (o.x0 < p.x1 + .06 && o.x1 > p.x0 - .06 && o.z0 < p.z1 + .06 && o.z1 > p.z0 - .06) return false; O.push(o); acts.push(() => fn(o)); return true; };
    for (const p of ctx.passages ?? []) { const e0 = p.x0 < a + .5 ? a : p.x0, e1 = p.x1 > b - .5 ? b : p.x1, full = e0 > a && e1 < b; if (e1 - e0 > .1 && !(full && e1 - e0 < 1)) add({ x0: e0, x1: e1, z0: ctx.lo, z1: Math.min(p.z + (full ? .8 : 1.2), top - .5), arch: full ? Math.min((e1 - e0) / 2, 1.6) : e0 > a || e1 < b ? 2.2 : 0, half: full ? null : e0 > a ? 'r' : 'l', pass: 1 }, o => { if (o.half && o.arch) { const P = F.arcPts(o, 12), m = sec.tc ? solid(tc) : PIP; for (let i = 1; i < P.length; i++) { const [p, q] = [P[i - 1], P[i]], c = o.half === 'r' ? o.x1 : o.x0, k = v => { const dx = v[0] - c, dz = v[1] - (o.z1 - o.arch), l = Math.hypot(dx, dz) || 1; return [v[0] + dx / l * .45, v[1] + dz / l * .45]; }; F.prism(W, m, [p, q, k(q), k(p)], 0, .14); } const x = o.half === 'r' ? [o.x0 - .45, o.x0] : [o.x1, o.x1 + .45]; F.box(W, m, x[0], x[1], F.g(x[0]) - .4, o.z1 - o.arch, 0, .14, { b: 1 }); } else if (o.arch) F.ring(W, sec.tc ? solid(tc) : PIP, (o.x0 + o.x1) / 2, o.z1 - o.arch, (o.x1 - o.x0) / 2, (o.x1 - o.x0) / 2 + .35, 0, 180, 0, .1, 10, o.arch / ((o.x1 - o.x0) / 2), false); }); }
    let n = 0; const bal = []; for (const [i, f] of (sec.f ?? []).entries()) for (const e of f.x) { // piani
      const [cx, ov] = Array.isArray(e) ? e : [e, {}], q = { ...f, ...ov }, sd = seed + 100 * i + ++n * 7, w = q.w ?? 1.25, z = z0 + q.z, t = q.t === 'alt' ? (n % 2 ? 'timpano' : 'arco') : q.t; let r = q.b ? q.b / 2 : 0; if (cx < a || cx > b) continue;
      const ok = add({ x0: cx - w / 2, x1: cx + w / 2, z0: z, z1: z + q.h, arch: q.arco ? Math.min(w / 2, q.arco === true ? w / 2 : q.arco) : 0 }, o => {
        const dep = q.dep ?? .22; F.reveal(W, t ? solid(tc) : mat(z + .1), o, dep, true); F.infisso(o, dep, sd, q.fc); const off = t ? F.cornice(o, t, q.tc ?? tc, sd) : .03;
        if (q.s === 'tapp') { const k = hash(sd * 3) < .3 ? 1 : .15 + .6 * hash(sd * 5); F.front(W, louver(q.sc ?? '#a89f8e'), o.x0, o.x1, o.z1 - (o.z1 - o.z0) * k, o.z1, -dep + .09, [0, 0, w / .8, (o.z1 - o.z0) * k / .8]); } else if (q.s) F.oscuri(o, q.s, sd, off, q.st);
        if (q.gr === 'pancia') F.inferriataPanciuta(o); else if (q.gr) F.grata(o); if (!r && !q.lungo) F.box(W, solid(tc), o.x0 - .18, o.x1 + .18, o.z0 - .1, o.z0, 0, .2);
      }); if (ok && r) bal.push([Math.max(a + .05, cx - r + (q.bo ?? 0)), Math.min(b - .05, cx + r + (q.bo ?? 0)), z, { r: q.r, dep: q.dp, c: q.bc, rc: q.rc, mens: q.mens, panni: q.p ? sd : 0 }]);
    }
    for (const [x0, x1, z, r, dep, o] of sec.bl ?? []) bal.push([Math.max(a, x0), Math.min(b, x1), z0 + z, { r, dep, ...o }]);
    for (const e of sec.g ?? []) { // piano terra: quota dal suolo locale
      const [k, cx, w, h, x = {}] = e, gz = Math.min(F.g(cx - w / 2), F.g(cx), F.g(cx + w / 2)); let zt = gz + h; const sd = seed + Math.round(cx * 13); for (const p of O) if (cx - w / 2 < p.x1 && cx + w / 2 > p.x0) zt = Math.min(zt, p.z0 - .3); for (const l of bal) if (cx - w / 2 < l[1] && cx + w / 2 > l[0]) zt = Math.min(zt, l[2] - (x.i ? .95 : .35)); if (zt - gz < 1.7) continue;
      const arch = x.a === false ? 0 : /portone|arco/.test(k) ? Math.min(w / 2, zt - gz - 1.4) : x.a ? Math.min(w / 2, .55) : 0;
      if (k === 'fin') { add({ x0: cx - w / 2, x1: cx + w / 2, z0: gz + (x.z ?? 1.2), z1: gz + (x.z ?? 1.2) + h, arch }, o => { F.reveal(W, solid(tc), o, .2, true); F.infisso(o, .2, sd); if (x.gr !== false) F.grata(o); }); continue; }
      const o = { x0: cx - w / 2, x1: cx + w / 2, z0: gz + .02, z1: zt, arch }; if (k === 'portone') add(o, o => F.portone(o, x)); else if (k === 'arco') add(o, o => { F.reveal(W, x.p ? solid(x.p) : PIP, o, .6, false); F.front(W, 'kit_buio', o.x0, o.x1, o.z0, o.z1, -.6); F.ring(W, x.p ? solid(x.p) : PIP, cx, o.z1 - arch, w / 2, w / 2 + .3, 0, 180, 0, .1, 12, arch / (w / 2), false); });
      else if (k === 'porta') add(o, o => { F.reveal(W, solid(tc), o, .2, false); F.front(W, 'kit_portone', o.x0, o.x1, o.z0, o.z1 - arch * 0, -.2, [0, 0, 1, 1]); }); else add(o, o => { F.negozio(o, { ...x, k }, sd); });
    }
    const zb = ctx.lo; F.wall(W, mat, a, b, zb, top, O, base ? [base.z] : []); acts.forEach(f => f()); if (!(ctx.passages ?? []).length) F.front(W, pm, a, b, zb, top - .3, -.64); // fondo: niente fessure di cielo tra i pezzi
    for (const l of bal) { const m = (l[0] + l[1]) / 2, h = l[2] - Math.max(F.g(l[0]), F.g(m), F.g(l[1])), d = l[3]?.dep ?? .95; if (h > 3.3 || (h > 1 && F.free(m) > d + .3)) F.balcone(...l); }
    if (base) F.fascia(a, b, base.z - .1, sec.bf ?? tc, .16, .24); for (const f of sec.fasce ?? []) F.fascia(a, b, z0 + f, tc); if (sec.corn) F.cornicione(a, b, sec.corn[0] === 'top' ? top : z0 + sec.corn[0], sec.cc ?? tc, sec.corn[1]);
    for (const k of sec.canto ?? '') F.cantonale(a, b, base ? base.z + .2 : Math.max(F.g(a), F.g(b)) + .3, sec.corn && sec.corn[0] !== 'top' ? z0 + sec.corn[0] - 1 : top - 1, tc, k); for (const l of sec.lesene ?? []) if (!O.some(o => o.pass && l[0] > o.x0 - .6 && l[0] < o.x1 + .6)) F.lesena(l[0], l[1], z0 + l[2], z0 + l[3], l[4] ?? tc, .12, l[5] ?? false);
    for (const x of sec.pluv ?? []) if (x > a && x < b) F.pluviale(x, top - .4, sec.pc ?? '#8a5a44'); for (const [x, z] of sec.ac ?? []) if (x > a + .5 && x < b - .5) F.condizionatore(x, z0 + z);
    for (const [x, z] of sec.oculi ?? []) if (x > a + .8 && x < b - .8 && !O.some(o => Math.abs((o.x0 + o.x1) / 2 - x) < 1.2 && o.z0 < z0 + z + .6 && o.z1 > z0 + z - .6)) { F.ring(W, solid(tc), x, z0 + z, .42, .64, 0, 360, 0, .12, 16); F.disc(W, 'kit_buio', x, z0 + z, .42, .02, 14); }
    for (const [x, z, r] of sec.archi ?? []) F.ring(W, plaster(sec.c), x, z0 + z + 2.25, r - .28, r + .25, 0, 180, 0, .14, 16, 1.05);
    // zoccolo che segue la pendenza
    if (sec.z !== 0) for (let x = a; x < b - .01;) { let e = Math.min(b, x + 3); const hit = O.filter(o => o.z0 < F.g(o.x0) + .5).sort((p, q) => p.x0 - q.x0).find(o => o.x1 > x && o.x0 < e); if (hit) { if (hit.x0 <= x + .01) { x = hit.x1; continue; } e = hit.x0; } const g = F.g((x + e) / 2); F.box(W, solid(sec.zc ?? '#77716a'), x, e, Math.min(g, F.g(x), F.g(e)) - .4, g + .5, 0, .05, { b: 1, l: x > a ? 1 : 0, r: e < b ? 1 : 0 }); x = e; }
  }
}

// Facciata plausibile per i muri senza foto, con piani e colori gia' stimati dall'edificio
export function autoSpec({ L, zg, gh, n, f, blank, modern, color, seed, z0, top }) {
  if (blank) return [{ x: [0, L], c: color, corn: ['top', 'gronda'], f: L > 6 ? [{ z: zg - z0 + Math.min(3, blank * .45), h: Math.min(1.6, blank * .3), w: 1.1, x: Array.from({ length: Math.floor(L / 6) }, (_, i) => (i + .5) * L / Math.floor(L / 6)), gr: true }] : [], z: 0 }];
  const R = k => hash(seed * 17 + k), sp = modern ? 3.4 + R(1) * .8 : 3.5 + R(1) * 1.3, nb = Math.max(1, Math.round((L - .8) / sp)), xs = Array.from({ length: nb }, (_, i) => (i + .5) * L / nb), S = ['#2f5a3f', '#5a3d28', '#6e746f', '#3f6350', '#8a8f8a'][Math.floor(R(2) * 5)], tr = ['#d8d2c2', '#c9c2b2', '#e6e0d2', '#a9a59b'][Math.floor(R(3) * 4)], T = [null, 'semplice', 'cornice', 'cornice', 'timpano'][Math.floor(R(4) * 5)], F = [], bl = [], zf = i => zg - z0 + gh + (i - 1) * f;
  for (let i = 1; i < n; i++) { const z = zf(i) + .12; if (modern) { const lng = L > 9 && R(6) < .7; F.push({ z, h: Math.min(2.35, f - .65), w: 1.35, x: xs.filter((_, k) => k % 3 !== 2), s: 'tapp', sc: ['#a89f8e', '#7a6a55', '#c9c6bc'][Math.floor(R(7) * 3)], lungo: lng, b: lng ? 0 : 2.6, r: R(8) < .4 ? 'pieno' : 'ferro', rc: color, mens: false, dp: 1.1 }, { z: z + .95, h: 1.4, w: 1.3, x: xs.filter((_, k) => k % 3 === 2), s: 'tapp' }); if (lng) for (let k = 0; k < nb; k += 3) { const e = Math.min(nb, k + 2); bl.push([k * L / nb + .25, e * L / nb - .25, z, R(8) < .4 ? 'pieno' : 'ferro', 1.15, { rc: color, mens: false }]); } } else F.push({ z, h: Math.min(2.6, f - .6), w: 1.2, x: xs, t: i === 1 ? T : T && T !== 'semplice' ? 'cornice' : T, s: S, b: L > 4 ? 2.3 + R(9) * .6 : 0, p: false }); }
  const g = xs.map((x, i) => { const r = R(20 + i), w = Math.min(2.5, L / nb - .8), k = Math.floor(nb / 2); if (i === k && L > 9) return ['portone', x, modern ? 1.8 : 2.4, modern ? 2.7 : 3.4, modern ? { a: false } : {}]; return r < .5 ? ['negozio', x, w, 2.7, { i: r < .3 ? ['#7a2a28', '#2c4a72', '#d8d4c8', '#3b3b3d'][Math.floor(R(40 + i) * 4)] : null, tenda: r < .1 ? '#a8483c' : null }] : r < .78 ? ['serranda', x, w, 2.6] : ['fin', x, 1, 1.3, {}]; });
  return [{ x: [0, L], c: color, tc: tr, f: F, bl, g, base: modern ? null : R(5) < .5 ? [zf(1) - .45, ['#a39c90', '#8c867c', color][Math.floor(R(10) * 3)], R(11) < .6 ? 'b' : 'p'] : null, corn: ['top', modern ? 'gronda' : R(12) < .4 ? 'mensole' : 'liscio'], fasce: !modern && R(13) < .5 ? Array.from({ length: Math.max(0, n - 2) }, (_, i) => zf(i + 2) - .3) : [], canto: !modern && L > 9 && R(14) < .3 ? 'lr' : '', pluv: L > 7 ? [L / nb] : [], ac: xs.filter((_, i) => R(60 + i) < .16).map(x => [x + 1.35, zf(1) + 1.6 + (n > 2 && R(15) < .5 ? f : 0)]) }];
}
