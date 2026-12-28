// Edifici estrusi dagli ingombri OSM e vegetazione semplice.
import { area, clamp, Grid, hash, inside, segHit, triangulate } from './lib.mjs';

export const COLORS = 11, MODERN = 6; // 0..5 intonaco tradizionale, 6..10 condomini del dopoguerra
const clean = r => {
  const o = []; for (const p of r) if (!o.length || Math.hypot(p[0] - o.at(-1)[0], p[1] - o.at(-1)[1]) > 0.05) o.push(p);
  if (o.length > 1 && Math.hypot(o[0][0] - o.at(-1)[0], o[0][1] - o.at(-1)[1]) < 0.05) o.pop();
  return o;
};

export function stitch(lines) { // unisce i tratti di una relazione in anelli chiusi
  const rings = [], rest = lines.map(l => [...l]), eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
  while (rest.length) {
    const r = rest.pop();
    while (!eq(r[0], r.at(-1))) {
      const k = rest.findIndex(l => eq(l[0], r.at(-1)) || eq(l.at(-1), r.at(-1))); if (k < 0) break;
      const l = rest.splice(k, 1)[0]; r.push(...(eq(l[0], r.at(-1)) ? l : l.reverse()).slice(1));
    }
    if (r.length > 3) rings.push(r);
  }
  return rings;
}

export function parseBuildings(els, half) {
  const out = [], members = new Set();
  const add = (e, outer, holes) => {
    outer = clean(outer); if (outer.length < 3) return;
    if (area(outer) < 0) outer.reverse();
    holes = holes.map(clean).filter(h => h.length > 2).map(h => area(h) > 0 ? h.reverse() : h);
    const c = outer.reduce((s, p) => [s[0] + p[0] / outer.length, s[1] + p[1] / outer.length], [0, 0]), a = area(outer);
    if (a < 6 || outer.some(p => Math.abs(p[0]) > half - 4 || Math.abs(p[1]) > half - 4)) return;
    out.push({ id: e.id, tags: e.tags, outer, holes, rings: [outer, ...holes], c, a });
  };
  for (const e of els) if (e.type === 'relation' && e.tags?.building) {
    const get = role => stitch(e.members.filter(m => m.type === 'way' && m.xy && (m.role || 'outer') === role).map(m => m.xy));
    const outers = get('outer'), inners = get('inner'); if (!outers.length) continue;
    e.members.forEach(m => m.role !== 'inner' && members.add(m.ref));
    for (const o of outers) add(e, o, inners.filter(h => inside(o, h[0][0], h[0][1])));
  }
  for (const e of els) if (e.type === 'way' && e.tags?.building && e.tags.building !== 'no' && !members.has(e.id)) add(e, e.xy, []);
  return out;
}

// Varchi dove una strada attraversa le pareti: [inizio, fine, quota] in frazioni di ogni lato.
// Se la strada passa vicino a uno spigolo il varco prosegue sulla parete accanto, purche' quasi allineata.
export function varchi(b, rg) {
  const cuts = []; let ceil = -Infinity; b.rings.forEach((r, ri) => {
    const n = r.length, len = i => { const p = r[i], q = r[(i + 1) % n]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }, dir = i => { const p = r[i], q = r[(i + 1) % n], l = len(i) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }, metti = (i, a, e, z) => (cuts[ri * 10000 + i] ??= []).push([clamp(a, 0, 1), clamp(e, 0, 1), z]);
    r.forEach((p, i) => { const q = r[(i + 1) % n], L = len(i); if (L < .02) return; for (const w of rg.near(p, q)) {
      const h = segHit(p, q, w.a, w.b); if (!h) continue; const e = w.hw / Math.max(.3, h.sin) / L, z = w.za + (w.zb - w.za) * h.u + 4.6; metti(i, h.t - e, h.t + e, z); ceil = Math.max(ceil, z);
      for (const s of [1, -1]) { let resto = (s > 0 ? h.t + e - 1 : e - h.t) * L, k = i, u = dir(i); for (let c = 0; c < 4 && resto > .05; c++) { k = (k + s + n) % n; const l = len(k), v = dir(k); if (l < .02) continue; if (u[0] * v[0] + u[1] * v[1] < .6) break; s > 0 ? metti(k, 0, resto / l, z) : metti(k, 1 - resto / l, 1, z); resto -= l; } }
    } });
  }); return { cuts, ceil };
}

export function shape(b) { // piani e altezza: dato OSM se c'e', altrimenti stima dall'ingombro
  const t = b.tags, k = t.building, r = hash(b.id), a = b.a;
  const block = hash(Math.floor(b.c[0] / 90) * 7919 + Math.floor(b.c[1] / 90)); // isolati omogenei
  if (parseFloat(t.height) > 2) return { n: Math.max(1, Math.round(parseFloat(t.height) / 3.2)), f: 3.2 };
  if (+t['building:levels'] > 0) return { n: +t['building:levels'], f: 3.2 };
  const church = /church|cathedral|chapel|basilica/.test(k) || t.amenity === 'place_of_worship', reggia = /reggia|palazzo reale/i.test(t.name ?? '');
  const floors = h => ({ n: clamp(Math.round((h - 4.7) / 3.2) + 1, 1, a < 70 ? 4 : a < 160 ? 6 : 11), f: 3.2 });
  if (b.hm && !reggia) return church ? { n: 1, blank: clamp(b.hm, 6, 24) } : /industrial|warehouse|hangar|train/.test(k) ? { n: 1, blank: clamp(b.hm, 4, 14) } : floors(b.hm); // misurata dall'ombra
  if (/church|cathedral|chapel|basilica/.test(k) || t.amenity === 'place_of_worship') return { n: 1, blank: clamp(6 + Math.sqrt(a) / 3, 7, 18) };
  if (/reggia|palazzo reale/i.test(t.name ?? '')) return { n: 4, f: 4.6 };
  if (/garage|shed|hut|roof|kiosk|greenhouse|carport|service/.test(k)) return { n: 1, blank: 3 };
  if (/industrial|warehouse|hangar|train/.test(k)) return { n: 1, blank: 8 };
  if (/school|hospital|university|public/.test(k) || /school|hospital|university/.test(t.amenity ?? '')) return { n: 3, f: 3.8 };
  if (a < 28) return { n: 1, blank: 3 };
  if (b.he && a >= 70) return floors(b.he); // dai palazzi vicini misurati
  if (a < 70) return { n: r < 0.6 ? 1 : 2, f: 3.2 };
  if (a < 160) return { n: 2 + Math.floor(r * 1.4 + block * 1.6), f: 3.2 };
  if (a < 1400) return { n: 3 + Math.floor(r * 1.5 + block * 3.4), f: 3.2 };
  if (a < 3500) return { n: 3 + Math.floor(r * 2.5), f: 3.4 };
  return { n: 2, f: 4 };
}

// Muro con foto: parete, piu' balconi e cornici come volumi (rilievo ricavato dalle foto)
function photoRelief(mesh, f, p, q, ox, oy, dark) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, nx = uy, ny = -ux, at = (x, d, z) => [p[0] + ux * x + nx * d - ox, p[1] + uy * x + ny * d - oy, z];
  for (const r of f.relief) {
    const { x0, x1, z0, z1, d } = r, [u0, v0, u1, v1] = r.uv, m = r.mat, e = (u1 - u0) * Math.min(0.12, 0.1 / (x1 - x0)), rail = d >= 0.5 && z1 - z0 < 2.1; // balcone: aperto sopra
    mesh.quad(m, [at(x0, d, z0), at(x1, d, z0), at(x1, d, z1), at(x0, d, z1)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], rail);
    mesh.quad(m, [at(x0, 0, z0), at(x0, d, z0), at(x0, d, z1), at(x0, 0, z1)], [[u0 + e, v0], [u0, v0], [u0, v1], [u0 + e, v1]], rail);
    mesh.quad(m, [at(x1, d, z0), at(x1, 0, z0), at(x1, 0, z1), at(x1, d, z1)], [[u1, v0], [u1 - e, v0], [u1 - e, v1], [u1, v1]], rail);
    mesh.quad(dark, [at(x0, 0, z0), at(x1, 0, z0), at(x1, d, z0), at(x0, d, z0)], [[0, 0], [1, 0], [1, 0.3], [0, 0.3]]);
    const t = rail ? z0 + 0.14 : z1; mesh.quad(dark, [at(x0, d, t), at(x1, d, t), at(x1, 0, t), at(x0, 0, t)], [[0, 0], [1, 0], [1, 0.3], [0, 0.3]]);
  }
}

export function buildBuildings(list, ways, meshAt, ground, photo = null, kit = null) {
  const rg = new Grid(20), stats = { opened: 0, floors: {}, tagged: 0 };
  for (const w of ways) for (let i = 1; i < w.pts.length; i++) if (!w.deck[i] || !w.deck[i - 1]) {
    const a = [w.pts[i - 1].x, w.pts[i - 1].y], b = [w.pts[i].x, w.pts[i].y];
    rg.add(a, b, { a, b, za: w.pts[i - 1].z, zb: w.pts[i].z, hw: w.width / 2 + 0.5 });
  }
  for (const [bi, b] of list.entries()) {
    const { mesh, ox, oy } = meshAt(b.c[0], b.c[1]), s = shape(b), real = b.top0 ?? photo?.tops[b.key ?? bi], modern = !s.blank && hash(b.id * 7 + 2) < (s.n >= 6 ? 0.95 : s.n === 5 ? 0.75 : s.n === 4 && b.a > 200 ? 0.45 : 0.06), rc = hash(b.id * 3 + 1), col = modern ? MODERN + Math.floor(rc * (COLORS - MODERN)) : Math.floor(rc * MODERN), pc = photo?.cols[b.key ?? bi] ?? col;
    let lo = Infinity, hi = -Infinity;
    for (const r of b.rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; for (const t of [0, 0.5]) { const g = ground(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t); lo = Math.min(lo, g); hi = Math.max(hi, g); } });
    const zg = lo + Math.min((hi - lo) * 0.6, 4); if (real) { const h = real - 0.9 - zg; if (!s.blank) { s.n = Math.max(1, Math.round((h - 3.8) / 3.3) + 1); if (s.n > 1) s.f = Math.max(2.4, (h - 3.8) / (s.n - 1)); } else s.blank = Math.max(3, real - 0.25 - zg); }
    const gh = s.blank ?? (s.n > 1 ? 3.8 : 3.4), eave = zg + gh + (s.blank ? 0 : (s.n - 1) * s.f), par = b.kind === 'terrazza' ? 0.02 : s.blank ? 0.25 : 0.9, top = real ? Math.max(real, hi + 2) : Math.max(eave, hi + 2.4) + par, roofCol = photo?.cols[b.key ?? bi];
    stats.floors[s.n] = (stats.floors[s.n] ?? 0) + 1; if (b.tags.height || b.tags['building:levels']) stats.tagged++;
    // varchi dove una strada attraversa l'edificio
    const cuts = []; let ceil = -Infinity;
    b.rings.forEach((r, ri) => r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (const w of rg.near(p, q)) {
        const h = segHit(p, q, w.a, w.b); if (!h) continue;
        const e = w.hw / Math.max(0.3, h.sin) / L, z = w.za + (w.zb - w.za) * h.u + 4.6;
        (cuts[ri * 10000 + i] ??= []).push([clamp(h.t - e, 0, 1), clamp(h.t + e, 0, 1), z]); ceil = Math.max(ceil, z + (b.key === 79 && kit ? 1.25 : 0));
      }
    }));
    const open = ceil > -Infinity; if (open) stats.opened++;
    b.open = open;
    const M = { p: `pt_plain_${pc}` };
    b.rings.forEach((r, ri) => r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.05) return;
      if (kit?.wall({ b, ri, i, p, q, L, lo, top, zg, s, modern, col: pc, cuts: cuts[ri * 10000 + i] ?? [] })) return;
      const bays = Math.max(1, Math.round(L / 3)), plain = L < 2, off = Math.floor(hash(b.id + i) * 4) / 4;
      const c = (cuts[ri * 10000 + i] ?? []).sort((x, y) => x[0] - y[0]), units = !modern && !s.blank && L > 36 ? Math.round(L / 16) : 1, at = [0, 1, ...c.flatMap(x => [x[0], x[1]]), ...Array.from({ length: units - 1 }, (_, k) => Math.round((k + 1) / units * bays) / bays)].sort((x, y) => x - y);
      for (let k = 1; k < at.length; k++) {
        const t0 = at[k - 1], t1 = at[k]; if (t1 - t0 < 1e-4) continue;
        const m = (t0 + t1) / 2, un = Math.floor(m * units), cu = roofCol !== undefined ? pc : un ? Math.floor(hash(b.id * 3 + i * 131 + un * 17) * MODERN) : col, M = { f: `pt_facade_${cu}`, g: `pt_ground_${cu}`, p: `pt_plain_${cu}` }, cut = c.filter(x => m > x[0] && m < x[1]).reduce((z, x) => Math.max(z, x[2]), -Infinity);
        const A = [p[0] + (q[0] - p[0]) * t0 - ox, p[1] + (q[1] - p[1]) * t0 - oy], B = [p[0] + (q[0] - p[0]) * t1 - ox, p[1] + (q[1] - p[1]) * t1 - oy];
        const band = (mat, z0, z1, v0, v1, two = false) => {
          if (z1 <= cut) return;
          if (z0 < cut) { v0 += (v1 - v0) * (cut - z0) / (z1 - z0); z0 = cut; }
          if (z1 - z0 < 0.01) return;
          const pl = mat === M.p, u0 = pl ? t0 * L / 4 : off + t0 * bays / 4, u1 = pl ? t1 * L / 4 : off + t1 * bays / 4;
          mesh.quad(mat, [[...A, z0], [...B, z0], [...B, z1], [...A, z1]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], two || open);
        };
        const ph = photo?.walls[`${bi}_${ri}_${i}`];
        if (ph) { // foto fin dove arriva, intonaco sopra e sotto
          const [pu0, pv0, pu1, pv1] = ph.uv, zt = Math.min(top, ph.z1); band(M.p, lo - 1, ph.z0, 0, 1);
          const z0 = Math.max(ph.z0, cut); if (zt > z0) { const v = z => pv0 + (pv1 - pv0) * (z - ph.z0) / (ph.z1 - ph.z0), a = pu0 + (pu1 - pu0) * t0, e = pu0 + (pu1 - pu0) * t1; mesh.quad(ph.mat, [[...A, z0], [...B, z0], [...B, zt], [...A, zt]], [[a, v(z0)], [e, v(z0)], [e, v(zt)], [a, v(zt)]], open); }
          if (top > zt) band(M.p, zt, top, 0, (top - zt) / 4, true); if (k === 1) photoRelief(mesh, ph, p, q, ox, oy, 'pt_concrete'); stats.photo = (stats.photo ?? 0) + 1; continue;
        }
        band(M.p, lo - 1, zg, 0, (zg - lo + 1) / 4);
        if (s.blank) band(M.p, zg, top - par, 0, (top - par - zg) / 4);
        else {
          band(plain ? M.p : M.g, zg, zg + gh, 0, 1);
          if (s.n > 1) band(plain ? M.p : M.f, zg + gh, eave, 0, (s.n - 1) / 3);
          if (top - par > eave) band(M.p, eave, top - par, 0, (top - par - eave) / 4);
        }
        band(M.p, top - par, top, 0, par / 4, true);
      }
    }));
    const { pts, tris } = triangulate(b.outer, b.holes), z = top - par;
    mesh.tris(b.roof.mat, pts.map(p => [p[0] - ox, p[1] - oy, z]), tris, [0, 0, 1], p => b.roof.uv(p[0] + ox, p[1] + oy));
    if (open && ceil < z) mesh.tris(M.p, pts.map(p => [p[0] - ox, p[1] - oy, ceil]), tris.map(t => [t[0], t[2], t[1]]), [0, 0, -1], p => [p[0] / 4, p[1] / 4]);
    b.top = top; b.tri = tris.length;
  }
  return stats;
}

// ---- Alberi: chioma a ellissoide basso-poligonale, tronco con collisione ----
function blob(mesh, mat, x, y, z, rx, rz, seed) {
  const v = [], n = [], t = [], ix = [], S = 8, R = 5;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) {
    const a = i / S * 2 * Math.PI, p = (j / R - 0.5) * Math.PI, k = j === 0 || j === R ? 1 : 0.86 + 0.28 * hash(seed + (i % S) * 31 + j * 977), c = Math.cos(p);
    v.push(x + rx * k * c * Math.cos(a), y + rx * k * c * Math.sin(a), z + rz * k * Math.sin(p)); n.push(c * Math.cos(a), c * Math.sin(a), Math.sin(p)); t.push(i / S * 3, j / R * 1.5);
    if (j < R && i < S) { const q = j * (S + 1) + i; if (j) ix.push(q, q + 1, q + S + 2); if (j < R - 1) ix.push(q, q + S + 2, q + S + 1); else if (!j) ix.push(q, q + S + 2, q + S + 1); }
  }
  mesh.raw(mat, v, n, t, ix);
}
export function buildTrees(trees, solidAt, leafAt, ground) {
  for (const [x, y, kind, seed] of trees) {
    const S = solidAt(x, y), Lf = leafAt(x, y), g = ground(x, y), r = hash(seed), X = x - S.ox, Y = y - S.oy;
    const h = kind === 'pine' ? 9 + r * 6 : kind === 'palm' ? 6 + r * 5 : 4 + r * 4, tr = kind === 'pine' ? 0.3 : 0.2;
    for (let a = 0; a < 5; a++) {
      const p = a * 1.2566, q = p + 1.2566;
      S.mesh.quad('pt_bark', [[X + tr * Math.cos(p), Y + tr * Math.sin(p), g - 0.4], [X + tr * Math.cos(q), Y + tr * Math.sin(q), g - 0.4], [X + tr * 0.7 * Math.cos(q), Y + tr * 0.7 * Math.sin(q), g + h], [X + tr * 0.7 * Math.cos(p), Y + tr * 0.7 * Math.sin(p), g + h]], [[a / 5, 0], [(a + 1) / 5, 0], [(a + 1) / 5, h / 2], [a / 5, h / 2]]);
    }
    if (kind === 'palm') for (let a = 0; a < 9; a++) {
      const p = a * 0.698 + r * 6, c = Math.cos(p), s = Math.sin(p), w = 0.45, l = 2.6;
      const P = [[0, 0.1], [l * 0.55, 0.65], [l, -0.5]];
      for (let k = 0; k < 2; k++) {
        const [d0, z0] = P[k], [d1, z1] = P[k + 1], w0 = k ? w : 0.1, w1 = k ? 0.08 : w;
        Lf.mesh.quad('pt_leaf', [[X + c * d0 - s * w0, Y + s * d0 + c * w0, g + h + z0], [X + c * d0 + s * w0, Y + s * d0 - c * w0, g + h + z0], [X + c * d1 + s * w1, Y + s * d1 - c * w1, g + h + z1], [X + c * d1 - s * w1, Y + s * d1 + c * w1, g + h + z1]], [[0, 0], [0.3, 0], [0.3, 1], [0, 1]], true);
      }
    } else if (kind === 'pine') blob(Lf.mesh, 'pt_leaf_pine', X, Y, g + h, 3.6 + r * 2, 1.5, seed);
    else blob(Lf.mesh, 'pt_leaf', X, Y, g + h, 2 + r * 1.4, 1.9 + r, seed);
  }
}
