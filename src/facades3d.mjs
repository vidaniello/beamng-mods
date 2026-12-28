// Collega le schede di rilievo (config/<livello>_facciate.mjs) agli edifici: decide per ogni muro che facciata costruire.
import { Grid, hash, segDist } from './lib.mjs';
import { Facade, autoSpec, buildFacade, used } from './kit.mjs';
import { sanCiro, santaMaria, terrazza } from './landmarks.mjs';

// Divide un edificio in parti con altezza propria; gli indici originali dei lati restano in ids
export function splitBuildings(list, cfg, walls) {
  list.forEach((b, i) => { b.key ??= i; b.ids = b.rings.map(r => r.map((_, k) => k)); });
  for (const [bi, a, e, ref, h, kind] of cfg.splits) {
    const at = list.findIndex(q => q.key === bi); if (at < 0) continue; const b = list[at], O = b.outer, I = b.ids[0], pa = I.indexOf(a), pe = I.indexOf(e), n = O.length, take = (s, t) => { const p = [], d = []; for (let k = s; ; k = (k + 1) % n) { p.push(O[k]); d.push(I[k]); if (k === t) break; } return [p, d]; };
    const [p1, d1] = take(pa, pe), [p2, d2] = take(pe, pa); d1[d1.length - 1] = 'c'; d2[d2.length - 1] = 'c'; // il lato di taglio
    const mk = (outer, ids, holes, hid, o) => { let s = 0, x = 0, y = 0; outer.forEach((p, i) => { const q = outer[(i + 1) % outer.length]; s += p[0] * q[1] - q[0] * p[1]; x += p[0]; y += p[1]; }); return { ...b, outer, holes, rings: [outer, ...holes], ids: [ids, ...hid], c: [x / outer.length, y / outer.length], a: Math.abs(s / 2), ...o }; };
    list.push(mk(p1, d1, [], [], { id: b.id * 10 + list.length % 10, kind, top0: walls[ref].z0 + h })); list[at] = mk(p2, d2, b.holes, b.ids.slice(1), { key: bi });
  }
  for (const [bi, [k, h]] of Object.entries(cfg.tops)) { const b = list.find(q => q.key === +bi); if (walls[k] && b) b.top0 = walls[k].z0 + h; }
}

export function makeKit({ cfg, walls, facAt, detAt, ground, buildings, ways, pal, inB, lontano }) { // lontano = [x, y, raggio]: oltre, le facciate senza scheda non si costruiscono qui
  const zone = new Grid(40), rg = new Grid(20), st = { rilevate: 0, reggia: 0, stimate: 0, speciali: 0 }, R0 = walls[cfg.reggiaKey]?.z0, hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  for (const b of buildings) b.rings.forEach((r, ri) => r.forEach((p, i) => { const id = b.ids[ri][i]; if (!cfg.specs[`${b.key}_${ri}_${id}`]) return; const q = r[(i + 1) % r.length]; zone.add(p, q, [p, q]); }));
  for (const w of ways) if (!w.rail) for (let i = 1; i < w.pts.length; i++) { const a = [w.pts[i - 1].x, w.pts[i - 1].y], b = [w.pts[i].x, w.pts[i].y]; rg.add(a, b, [a, b, Math.max(w.w[i], w.w[i - 1]) / 2]); }
  // riquadro della zona rilevata: fuori non serve cercare
  const zp = [...zone.m.values()].flat().flat(), zc = [0, 1].map(e => (zp.reduce((a, v) => Math.min(a, v[e]), Infinity) + zp.reduce((a, v) => Math.max(a, v[e]), -Infinity)) / 2), zr = Math.max(...[0, 1].map(e => zp.reduce((a, v) => Math.max(a, Math.abs(v[e] - zc[e])), 0))) + 90;
  const spazio = (x, y, n) => { for (let d = 0; d < 2; d += .2) for (const [a, b, hw] of rg.near([x - 8, y - 8], [x + 8, y + 8])) if (segDist(x + n[0] * d, y + n[1] * d, a, b)[0] < hw) return d; return 2; };
  const near = (g, x, y, r) => { for (const [a, b] of g.near([x - r, y - r], [x + r, y + r])) if (segDist(x, y, a, b)[0] < r) return true; return false; };
  used.add('kit_tegole');
  const wall = ({ b, ri, i, p, q, L, lo, top, zg, s, modern, col, cuts }) => { if (Math.min(...[p, q].map(v => Math.max(Math.abs(v[0] - zc[0]), Math.abs(v[1] - zc[1])))) > zr) return false;
    const id = b.ids?.[ri]?.[i] ?? i, key = `${b.key}_${ri}_${id}`, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; if (b.kind && id === 'c') return true;
    let spec = cfg.specs[key]; const special = key === '398_0_3' || key === '78_0_6' || b.kind === 'terrazza', inZone = spec || special || near(zone, ...m, 60); if (!inZone) return false;
    const F = new Facade(facAt(...m), detAt(...m), p, q, ground); F.two = b.open; F.spazio = spazio; F.sel = x => { const X = p[0] + u[0] * x, Y = p[1] + u[1] * x; return [facAt(X, Y), detAt(X, Y)]; };
    let z0 = walls[key]?.z0; if (z0 === undefined) { z0 = Infinity; for (let t = 0; t <= 1; t += .125) z0 = Math.min(z0, F.g(t * L)); z0 -= .15; } const passages = []; for (const c of [...cuts].sort((a, b) => a[0] - b[0])) { const e = { x0: c[0] * L, x1: c[1] * L, z: c[2] }, l = passages.at(-1); if (l && e.x0 < l.x1 + 1.2) { l.x1 = Math.max(l.x1, e.x1); l.z = Math.max(l.z, e.z); } else passages.push(e); } const ctx = { z0, top, lo: lo - 1, seed: (b.id + i * 131) % 1e6, passages };
    if (key === '398_0_3') { sanCiro(F, z0, lo - 1, { tile: 'kit_tegole' }); st.speciali++; return true; } if (key === '78_0_6') { santaMaria(F, z0, lo - 1, top); st.speciali++; return true; }
    if (b.kind === 'terrazza') { terrazza(F, z0, top, lo - 1, i); st.speciali++; return true; }
    if (spec) st.rilevate++; else if (b.key === 79) { spec = cfg.reggia(L, R0 - z0, i, passages); st.reggia++; } else if (b.key === 398) spec = [{ x: [0], c: '#e6b795', tc: '#ebe2ca', f: L > 12 ? [{ z: 13.5, h: 2.6, w: 1.6, x: [L * .25, L * .5, L * .75], arco: .5, t: 'semplice' }] : [], fasce: [12.4], corn: ['top', 'liscio'] }];
    else { if (lontano && Math.hypot(m[0] - lontano[0], m[1] - lontano[1]) > lontano[2] && !b.kind) return false; const n = [u[1], -u[0]]; if (inB(m[0] + n[0] * 2.2, m[1] + n[1] * 2.2) || !near(rg, m[0], m[1], 30)) return false; spec = autoSpec({ L, zg, gh: s.blank ?? (s.n > 1 ? 3.8 : 3.4), n: s.n, f: s.f, blank: s.blank, modern, color: hex(pal[col]), seed: b.id % 1e6 + Math.floor(hash(b.id) * 1000), z0, top }); st.stimate++; }
    buildFacade(F, spec, ctx); return true;
  };
  return { wall, st };
}
