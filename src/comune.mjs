// Parti condivise dalle fasi del generatore per mappe grandi: configurazione, dati OSM, blocchi di geometria, file intermedi.
import fs from 'node:fs';
import path from 'node:path';
import { fillPoly, Grid, inside, lerp, clamp, Mesh, segDist, write } from './lib.mjs';
import { localProjection } from './geo.mjs';
import { parseBuildings, stitch } from './buildings.mjs';

export const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);

// Configurazione con quella ereditata: contorni e correzioni scritti per la mappa di partenza vengono spostati
export function carica(file) {
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8')), L = cfg.level, dir = path.join('data', cfg.dati ?? L), parti = path.join('data', L, 'parti'), base = cfg.eredita ? JSON.parse(fs.readFileSync(cfg.eredita, 'utf8')) : null, [sx, sy] = cfg.center.shift ?? [0, 0];
  if (base) {
    const mv = p => [p[0] + sx, p[1] + sy];
    cfg.fondo = [...(base.fondo ?? []).map(z => z.r ? { ...z, x: z.x + sx, y: z.y + sy } : z), ...(cfg.fondo ?? [])];
    cfg.piazze = [...(base.piazze ?? []).map(z => ({ ...z, poly: z.poly.map(mv), isole: (z.isole ?? []).map(i => i.poly ? { ...i, poly: i.poly.map(mv), pini: (i.pini ?? []).map(mv) } : { ...i, x: i.x + sx, y: i.y + sy }) })), ...(cfg.piazze ?? [])];
    cfg.spawns = [...(base.spawns ?? []), ...(cfg.spawns ?? [])]; cfg.sun ??= base.sun; cfg.base = base; cfg.dirBase = path.join('data', base.level);
  }
  if (cfg.leggera) Object.assign(SPARISCE, { ins: 450, orn: 600 }); // insegne e ornamenti spariscono prima
  return { cfg, L, dir, parti, size: cfg.size, half: cfg.size / 2, ...localProjection(cfg.center) };
}

export const ringsOf = e => e.type === 'way' ? [e.xy] : stitch(e.members.filter(m => m.xy && m.type === 'way').map(m => m.xy));

export function osm(C) {
  const { cfg, dir, forward } = C, els = JSON.parse(fs.readFileSync(path.join(dir, 'osm.json'), 'utf8')).elements;
  for (const e of els) {
    if (e.type === 'node') e.p = forward(e.lat, e.lon);
    if (e.geometry) { e.xy = e.geometry.map(g => forward(g.lat, g.lon)); e.geometry = null; }
    for (const m of e.members ?? []) if (m.geometry) { m.xy = m.geometry.filter(Boolean).map(g => forward(g.lat, g.lon)); m.geometry = null; }
  }
  // fondo stradale mancante: vale quello degli altri tratti della stessa via, se prevale nettamente
  const byName = new Map(); let inferred = 0; const strada = e => e.type === 'way' && e.tags?.highway;
  for (const e of els) if (strada(e) && e.tags.name && e.tags.surface) { const m = byName.get(e.tags.name) ?? {}; m[e.tags.surface] = (m[e.tags.surface] ?? 0) + e.xy.length; byName.set(e.tags.name, m); }
  for (const e of els) if (strada(e) && e.tags.name && !e.tags.surface && byName.has(e.tags.name)) { const m = Object.entries(byName.get(e.tags.name)).sort((a, b) => b[1] - a[1]); if (m.length === 1 || m[0][1] > 2 * m[1][1]) { e.tags.surface = m[0][0]; inferred++; } }
  const byId = new Map(els.filter(e => e.type === 'way').map(e => [e.id, e]));
  for (const z of cfg.fondo ?? []) for (const id of z.vie ?? []) { const t = byId.get(id)?.tags; if (!t) { log(`ATTENZIONE: via ${id} di "fondo" non trovata`); continue; } if (z.surface) t.surface = z.surface; if (z.larghezza) t.width = String(z.larghezza); }
  for (const z of cfg.fondo ?? []) if (z.r) for (const e of els) if (strada(e) && !e.tags.surface && !/foot|path|steps|cycle/.test(e.tags.highway)) { const p = e.xy[e.xy.length >> 1]; if (Math.hypot(p[0] - z.x, p[1] - z.y) < z.r) { e.tags.surface = z.surface; inferred++; } }
  return { els, inferred };
}

// Edifici, con la chiave usata dalle schede della mappa di partenza (indice nell'elenco di allora) ritrovata per id e posizione
export function edifici(C, els) {
  const { cfg, half } = C, B = parseBuildings(els, half);
  if (cfg.base) {
    const f = path.join(cfg.dirBase, 'chiavi.json'), [sx, sy] = cfg.center.shift ?? [0, 0];
    if (!fs.existsSync(f)) {
      const { forward } = localProjection(cfg.base.center), old = JSON.parse(fs.readFileSync(path.join(cfg.dirBase, 'osm.json'), 'utf8')).elements;
      for (const e of old) { if (e.geometry) e.xy = e.geometry.map(g => forward(g.lat, g.lon)); for (const m of e.members ?? []) if (m.geometry) m.xy = m.geometry.filter(Boolean).map(g => forward(g.lat, g.lon)); }
      write(f, JSON.stringify(parseBuildings(old, cfg.base.size / 2).map(b => [b.id, +b.c[0].toFixed(2), +b.c[1].toFixed(2)])));
    }
    const m = new Map(); JSON.parse(fs.readFileSync(f, 'utf8')).forEach(([id, x, y], i) => { if (!m.has(id)) m.set(id, []); m.get(id).push([i, x + sx, y + sy]); });
    for (const b of B) { const k = m.get(b.id)?.find(q => Math.hypot(q[1] - b.c[0], q[2] - b.c[1]) < 1); b.vecchio = k ? k[0] : -1; }
  }
  return B;
}

export const campiona = (A, size) => { const half = size / 2; return (x, y) => { x = clamp(x + half, 0, size - 1.001); y = clamp(y + half, 0, size - 1.001); const i = x | 0, j = y | 0, k = j * size + i; return lerp(lerp(A[k], A[k + 1], x - i), lerp(A[k + size], A[k + size + 1], x - i), y - j); }; };

// Blocchi di geometria: si scrivono su disco appena finiti, per non tenere tutto in memoria.
// Le collisioni costano memoria e tempo di caricamento: con 9,8 milioni di triangoli solidi il gioco si e' fermato (con 4,7 partiva).
// Per questo i tipi elencati in DIVISI vengono separati: solido solo cio' che un'auto puo' toccare, il resto va in un blocco "alto" soltanto visibile.
const PX = { det: 90, sfondo: 1, terra: 1 }, LATO = { fac: .25, det: .25, tronchi: 2, alto: 2, orn: 2, altos: 2, veg: 2, ins: 2 }, SPARISCE = { ins: 500, orn: 1000 }, DIVISI = { citta: 'alto', strada: 'altos' };
const ORNATO = /^(pt_bug|pt_cavo|pt_insegne|kit_(?!piperno|tegole))/, SOTTILE = /^(kc_|pt_vetrata|kit_piperno)/;
// quota sotto la quale serve la collisione: 5,5 m dal suolo, oppure dal piano del viadotto piu' vicino
export function limiteSolido(net, ground, alto = 5.5) {
  const g = new Grid(40); for (const w of net.ways) if (!w.tunnel) for (let i = 1; i < w.pts.length; i++) if (w.deck[i] || w.deck[i - 1]) { const a = w.pts[i - 1], b = w.pts[i]; g.add([a.x, a.y], [b.x, b.y], { a: [a.x, a.y], b: [b.x, b.y], z: Math.max(a.z, b.z) }); }
  return (x, y) => { let z = ground(x, y); for (const s of g.near([x - 25, y - 25], [x + 25, y + 25])) if (s.z > z && segDist(x, y, s.a, s.b)[0] < 25) z = s.z; return z + alto; };
}
export class Blocchi {
  constructor(parti, fase, chunk) { this.dir = path.join(parti, fase); this.chunk = chunk; this.m = new Map(); this.voci = []; this.tri = 0; this.vert = 0; fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true }); }
  // soglia in pixel perche' il blocco sparisca a circa d metri (schermo da 1080 righe)
  lontano(mesh, d) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const g of mesh.g.values()) for (let i = 0; i < g.v.length; i++) { a[i % 3] = Math.min(a[i % 3], g.v[i]); b[i % 3] = Math.max(b[i % 3], g.v[i]); } return clamp(Math.floor(900 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 / d), 2, 400); }
  at(kind) { // fac e det: blocchi piccoli, per farli sparire presto da lontano
    const c = this.chunk * (LATO[kind] ?? 1); return (x, y) => { const i = Math.floor(x / c), j = Math.floor(y / c), key = `${kind}_${i + 100}_${j + 100}`; let m = this.m.get(key); if (!m) this.m.set(key, m = { key, mesh: new Mesh(), kind, ox: (i + 0.5) * c, oy: (j + 0.5) * c, y1: (j + 1) * c }); return m; };
  }
  // sposta nel blocco soltanto visibile i triangoli alti, gli ornamenti attaccati ai muri e le schegge
  dividi(c) {
    const V = this.at(DIVISI[c.kind])(c.ox, c.oy), O = c.kind === 'citta' ? this.at('orn')(c.ox, c.oy) : V, lim = new Map(), limite = (x, y) => { const k = Math.floor(x / 4) * 100003 + Math.floor(y / 4); let z = lim.get(k); if (z === undefined) lim.set(k, z = this.limite(x, y)); return z; };
    for (const [key, g] of [...c.mesh.g]) {
      const m = key.split('|')[0], orn = c.kind === 'citta' && ORNATO.test(m), sot = c.kind === 'citta' && SOTTILE.test(m), S = [], N = [], R = [];
      for (let i = 0; i < g.i.length; i += 3) {
        const T = [g.i[i], g.i[i + 1], g.i[i + 2]], p = T.map(k => [g.v[k * 3], g.v[k * 3 + 1], g.v[k * 3 + 2]]), z = Math.min(p[0][2], p[1][2], p[2][2]); let via = orn;
        if (!via) { const a = p[1].map((q, k) => q - p[0][k]), b = p[2].map((q, k) => q - p[0][k]), d = p[2].map((q, k) => q - p[1][k]), A = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2, l = Math.max(Math.hypot(...a), Math.hypot(...b), Math.hypot(...d)); via = c.kind === 'citta' && A < .03 || sot && (A < .4 || 2 * A / l < .3); }
        (via ? R : p.every(q => z > limite(q[0] + c.ox, q[1] + c.oy)) ? N : S).push(...T);
      }
      if (!N.length && !R.length) continue; const estrai = I => { const r = new Map(), o = { v: [], n: [], t: [], i: [] }; for (const k of I) { let j = r.get(k); if (j === undefined) { r.set(k, j = r.size); o.v.push(g.v[k * 3], g.v[k * 3 + 1], g.v[k * 3 + 2]); o.n.push(g.n[k * 3], g.n[k * 3 + 1], g.n[k * 3 + 2]); o.t.push(g.t[k * 2], g.t[k * 2 + 1]); } o.i.push(j); } return o; };
      for (const [I, D] of [[N, V], [R, O]]) if (I.length) { const n = estrai(I); for (let k = 0; k < n.v.length; k += 3) { n.v[k] += c.ox - D.ox; n.v[k + 1] += c.oy - D.oy; } D.mesh.raw(m, n.v, n.n, n.t, n.i); } if (S.length) c.mesh.g.set(key, estrai(S)); else c.mesh.g.delete(key);
    }
  }
  scrivi(fin = () => true) {
    if (this.limite) for (const c of [...this.m.values()]) if (DIVISI[c.kind] && fin(c)) this.dividi(c);
    for (const [key, c] of this.m) if (fin(c)) {
      this.m.delete(key); if (c.mesh.empty) continue; if (this.voci.some(v => v.name === key)) throw new Error(`blocco ${key} scritto due volte: il secondo cancellerebbe il primo`); let tri = 0; for (const g of c.mesh.g.values()) { tri += g.i.length / 3; this.vert += g.v.length / 3; } this.tri += tri;
      write(path.join(this.dir, key + '.dae'), c.mesh.dae(SPARISCE[c.kind] ? this.lontano(c.mesh, SPARISCE[c.kind]) : PX[c.kind] ?? 2)); this.voci.push({ name: key, kind: c.kind, ox: c.ox, oy: c.oy, tri });
    }
  }
}

export const salva = (f, a) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ArrayBuffer.isView(a) ? Buffer.from(a.buffer, a.byteOffset, a.byteLength) : typeof a === 'string' ? a : JSON.stringify(a)); };
export const leggi = (f, T) => { const b = fs.readFileSync(f); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
export const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
export { fillPoly, inside };

// Strade senza riferimenti circolari: i punti condivisi restano condivisi
export function salvaRete(f, net) {
  const id = new Map(), P = []; for (const w of net.ways) for (const p of w.pts) if (!id.has(p)) { id.set(p, P.length); P.push([+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), p.id]); }
  salva(f, { P, ways: net.ways.map(w => ({ ...w, pts: w.pts.map(p => id.get(p)), w: w.w.map(v => +v.toFixed(2)), deck: w.deck.map(Number) })), paths: net.paths });
}
export function leggiRete(f) { const j = json(f), P = j.P.map(([x, y, z, id]) => ({ x, y, z, id })); return { ways: j.ways.map(w => ({ ...w, pts: w.pts.map(i => P[i]), deck: w.deck.map(Boolean) })), paths: j.paths }; }
