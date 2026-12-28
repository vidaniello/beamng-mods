// Genera il livello BeamNG:  node src/build.mjs config/portici.json
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { area, clamp, fillPoly, hash, inside, lerp, Mesh, png, readTiff, segDist, smooth, write, zipDir } from './lib.mjs';
import { localProjection, utm32 } from './geo.mjs';
import { download } from './download.mjs';
import { buildRoads, conform, deckMeshes, decalRoads, pave } from './roads.mjs';
import { buildBuildings, buildTrees, parseBuildings, stitch } from './buildings.mjs';
import { PAL, writeTextures } from './textures.mjs';
import { buildWalls } from './walls.mjs';
import { furniture, photoTrees, roadIndex, sidewalks, square } from './street.mjs';
import { makeKit, splitBuildings } from './facades3d.mjs';
import { kitMaterials } from './kit_textures.mjs';
import { used as kitUsed } from './kit.mjs';
import { mosaic } from './mosaic.mjs';
import { analyse, greenMask, groundImage, photoMap, roofs } from './photo.mjs';

const cfg = JSON.parse(fs.readFileSync(process.argv[2] ?? 'config/portici.json', 'utf8'));
const L = cfg.level, size = cfg.size, half = size / 2, t0 = Date.now();
if (cfg.squareSize !== 1) throw new Error('Per ora e\' supportato solo squareSize 1');
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);
const { osmFile, demFile } = await download(cfg, path.join('data', L));

// ---- dati ----
const { forward, inverse } = localProjection(cfg.center);
const els = JSON.parse(fs.readFileSync(osmFile, 'utf8')).elements;
for (const e of els) {
  if (e.type === 'node') e.p = forward(e.lat, e.lon);
  if (e.geometry) e.xy = e.geometry.map(g => forward(g.lat, g.lon));
  for (const m of e.members ?? []) if (m.geometry) m.xy = m.geometry.filter(Boolean).map(g => forward(g.lat, g.lon));
}
// fondo stradale mancante: vale quello degli altri tratti della stessa via, se prevale nettamente
const byName = new Map(); let inferred = 0;
for (const e of els) if (e.type === 'way' && e.tags?.highway && e.tags.name && e.tags.surface) { const m = byName.get(e.tags.name) ?? {}; m[e.tags.surface] = (m[e.tags.surface] ?? 0) + e.xy.length; byName.set(e.tags.name, m); }
for (const e of els) if (e.type === 'way' && e.tags?.highway && e.tags.name && !e.tags.surface && byName.has(e.tags.name)) { const m = Object.entries(byName.get(e.tags.name)).sort((a, b) => b[1] - a[1]); if (m.length === 1 || m[0][1] > 2 * m[1][1]) { e.tags.surface = m[0][0]; inferred++; } }
// correzioni a mano: "vie" (id OSM) impone fondo e larghezza anche dove OSM dice altro; x,y,r riempie solo i fondi mancanti
const byId = new Map(els.filter(e => e.type === 'way').map(e => [e.id, e]));
for (const z of cfg.fondo ?? []) for (const id of z.vie ?? []) { const t = byId.get(id)?.tags; if (!t) { log(`ATTENZIONE: via ${id} di "fondo" non trovata`); continue; } if (z.surface) t.surface = z.surface; if (z.larghezza) t.width = String(z.larghezza); }
for (const z of cfg.fondo ?? []) if (z.r) for (const e of els) if (e.type === 'way' && e.tags?.highway && !e.tags.surface && !/foot|path|steps|cycle/.test(e.tags.highway)) { const p = e.xy[e.xy.length >> 1]; if (Math.hypot(p[0] - z.x, p[1] - z.y) < z.r) { e.tags.surface = z.surface; inferred++; } } // zone viste nelle foto
log(`fondo dedotto dalla stessa via: ${inferred} tratti`);
const ringsOf = e => e.type === 'way' ? [e.xy] : stitch(e.members.filter(m => m.xy && m.type === 'way').map(m => m.xy));
const dem = readTiff(demFile);
const demAt = (e, n) => {
  const x = clamp((e - dem.ox) / dem.sx - 0.5, 0, dem.w - 1.001), y = clamp((dem.oy - n) / dem.sy - 0.5, 0, dem.h - 1.001), i = x | 0, j = y | 0;
  const g = (a, b) => { const v = dem.data[b * dem.w + a]; return v === dem.nodata || !(v > -100 && v < 5000) ? 0 : v; };
  return lerp(lerp(g(i, j), g(i + 1, j), x - i), lerp(g(i, j + 1), g(i + 1, j + 1), x - i), y - j);
};

// ---- terreno di base (coordinate UTM interpolate su maglia da 32 m) ----
const H = new Float32Array(size * size), S = 32, gn = size / S + 1, G = [];
for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) G.push(utm32(...inverse(i * S - half, j * S - half)));
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const i = x / S | 0, j = y / S | 0, u = x / S - i, v = y / S - j, a = G[j * gn + i], b = G[j * gn + i + 1], c = G[(j + 1) * gn + i], d = G[(j + 1) * gn + i + 1];
  H[y * size + x] = demAt(lerp(lerp(a[0], b[0], u), lerp(c[0], d[0], u), v), lerp(lerp(a[1], b[1], u), lerp(c[1], d[1], u), v));
}
const at = (A, x, y) => { x = clamp(x + half, 0, size - 1.001); y = clamp(y + half, 0, size - 1.001); const i = x | 0, j = y | 0, k = j * size + i; return lerp(lerp(A[k], A[k + 1], x - i), lerp(A[k + size], A[k + size + 1], x - i), y - j); };
const ground = (x, y) => at(H, x, y);

// ---- mare ---- (in OSM la terra sta a sinistra della linea di costa)
const sea = new Uint8Array(size * size), rock = new Uint8Array(size * size);
const coast = els.filter(e => e.tags?.natural === 'coastline' && e.type === 'way').map(e => ({ a: e.nodes[0], b: e.nodes.at(-1), xy: [...e.xy] }));
for (let k = 0; k < coast.length;) {
  const o = coast.findIndex((c, i) => i !== k && c.a === coast[k].b);
  if (o < 0) { k++; continue; }
  coast[k].xy.push(...coast[o].xy.slice(1)); coast[k].b = coast[o].b; coast.splice(o, 1); k = 0;
}
for (const c of coast) if (c.a !== c.b) {
  // chiude l'anello a destra della linea girando lontano dalla mappa
  const far = 30000, s = c.xy[0], e = c.xy.at(-1), a0 = Math.atan2(e[1], e[0]); let a1 = Math.atan2(s[1], s[0]);
  while (a1 > a0) a1 -= 2 * Math.PI;
  const arc = []; for (let q = 0; q <= 16; q++) { const a = lerp(a0, a1, q / 16); arc.push([far * Math.cos(a), far * Math.sin(a)]); }
  fillPoly([[...c.xy, ...arc]], size, half, k => { sea[k] = 1; });
}
for (const c of coast) if (c.a === c.b) fillPoly([c.xy], size, half, k => { sea[k] = area(c.xy) > 0 ? 0 : 1; });
for (const e of els) if (e.type === 'way' && /breakwater|pier|groyne/.test(e.tags?.man_made ?? '')) {
  const put = k => { if (sea[k] || rock[k]) { rock[k] = 1; sea[k] = 0; } };
  if (e.nodes[0] === e.nodes.at(-1)) fillPoly([e.xy], size, half, put);
  else for (let i = 1; i < e.xy.length; i++) { const a = e.xy[i - 1], b = e.xy[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * 4, ny = dx / l * 4; fillPoly([[[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]], size, half, put); }
}
const chamfer = src => { // distanza approssimata dalle celle con src != 0
  const d = new Float32Array(size * size); for (let k = 0; k < d.length; k++) d[k] = src[k] ? 0 : 1e6;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const k = y * size + x; if (x) d[k] = Math.min(d[k], d[k - 1] + 1); if (y) { d[k] = Math.min(d[k], d[k - size] + 1); if (x) d[k] = Math.min(d[k], d[k - size - 1] + 1.414); if (x < size - 1) d[k] = Math.min(d[k], d[k - size + 1] + 1.414); } }
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) { const k = y * size + x; if (x < size - 1) d[k] = Math.min(d[k], d[k + 1] + 1); if (y < size - 1) { d[k] = Math.min(d[k], d[k + size] + 1); if (x) d[k] = Math.min(d[k], d[k + size - 1] + 1.414); if (x < size - 1) d[k] = Math.min(d[k], d[k + size + 1] + 1.414); } }
  return d;
};
const dSea = chamfer(sea), landMask = sea.map(v => 1 - v), dLand = chamfer(landMask); let seaCells = 0;
for (let k = 0; k < H.length; k++) {
  if (sea[k]) { seaCells++; H[k] = Math.max(cfg.seaFloor, -0.7 - dLand[k] * 0.06); }
  else H[k] = rock[k] ? 1.8 + hash(k) * 0.5 : Math.max(H[k], 0.5 + Math.min(1.2, dSea[k] * 0.12));
}
log(`terreno di base, mare ${(100 * seaCells / H.length).toFixed(1)}%`);

// ---- strade ed edifici ----
const chunks = new Map();
const chunkAt = kind => (x, y) => {
  const c = kind === 'fac' || kind === 'det' ? cfg.chunk / 4 : cfg.chunk, i = Math.floor(x / c), j = Math.floor(y / c), key = `${kind}_${i + 50}_${j + 50}`; let m = chunks.get(key);
  if (!m) chunks.set(key, m = { mesh: new Mesh(), kind, ox: (i + 0.5) * c, oy: (j + 0.5) * c });
  return m;
};
const buildings = parseBuildings(els, half);
// schede di rilievo 3D delle facciate
const facFile = path.join('data', L, 'facades/facades.json'), rilievo = cfg.facciate === '3d' && fs.existsSync(facFile) ? await import(new URL(`../config/${L}_facciate.mjs`, import.meta.url)) : null, rilWalls = rilievo ? JSON.parse(fs.readFileSync(facFile, 'utf8')).walls : {};
if (rilievo) splitBuildings(buildings, rilievo, rilWalls);
const net = buildRoads(els, half, ground, buildings);
pave(net.ways, H, conform(net.ways, H, size, half), size, half);
// piazze: il suolo e' un piano unico, senza i gradini che nascono tra corsie vicine a quote diverse
for (const z of cfg.piazze ?? []) {
  const S = new Set(); fillPoly([z.poly], size, half, k => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) S.add(k + j * size + i); });
  const K = [...S], T = new Float64Array(K.length);
  for (let r = 0; r < 120; r++) { K.forEach((k, i) => { T[i] = (H[k - 1] + H[k + 1] + H[k - size] + H[k + size]) / 4; }); K.forEach((k, i) => { H[k] = T[i]; }); }
  let mv = 0; const seen = new Set(); for (const w of net.ways) w.pts.forEach((p, i) => { if (w.deck[i] || seen.has(p) || !S.has(Math.round(p.y + half) * size + Math.round(p.x + half))) return; seen.add(p); const g = ground(p.x, p.y); mv = Math.max(mv, Math.abs(g - p.z)); p.z = g; });
  log(`piazza ${z.name}: ${K.length} m2 spianati, corsie ritoccate al massimo di ${mv.toFixed(2)} m`);
}
const decks = deckMeshes(net.ways, chunkAt('deck'), ground);
log('vicoli:', buildRoads.info); log(`strade: ${net.ways.length} tratti, ${net.cross.length} incroci sfalsati, ${decks} impalcati`);
const dist = path.join('dist', L), root = path.join(dist, 'levels', L), url = p => `/levels/${L}/${p}`;
fs.rmSync(root, { recursive: true, force: true });
const photo = await mosaic(cfg, path.join('data', L)); log('ortofoto');
log('altezze', JSON.stringify(analyse(buildings, photo, size, { lat: cfg.center.lat, ...cfg.sun })));
const roofMats = roofs(buildings, photo, cfg.chunk, root, url); log(`tetti: ${Object.keys(roofMats).length} immagini`);
// facciate vere, se src/facades.mjs le ha preparate
const fdir = path.join('data', L, 'facades'); let facades = null; const facMats = {};
if (fs.existsSync(path.join(fdir, 'facades.json'))) {
  facades = JSON.parse(fs.readFileSync(path.join(fdir, 'facades.json'), 'utf8')); facades.cols = {};
  if (rilievo) facades.walls3d = facades.walls;
  else for (const n of facades.atlas) { const f = `art/shapes/facades/${n}_b.color.png`; fs.mkdirSync(path.join(root, 'art/shapes/facades'), { recursive: true }); fs.copyFileSync(path.join(fdir, n + '.png'), path.join(root, f)); facMats[n] = { name: n, mapTo: n, class: 'Material', version: 1.5, Stages: [{ baseColorMap: url(f), metallicFactor: 0, roughnessFactor: 0.9 }, {}, {}, {}], activeLayers: 1, annotation: 'BUILDINGS' }; }
  const sum = {}; for (const [k, w] of Object.entries(facades.walls)) { const s = sum[k.split('_')[0]] ??= [0, 0, 0, 0]; w.col.forEach((v, e) => { s[e] += v * w.len; }); s[3] += w.len; }
  for (const [k, s] of Object.entries(sum)) { const c = s.slice(0, 3).map(v => v / s[3]); facades.cols[k] = PAL.map((p, i) => [Math.hypot(...p.map((v, e) => v - c[e] * 1.25)), i]).sort((a, b) => a[0] - b[0])[0][1]; }
}
if (rilievo) facades.walls = {};
let kit = null; if (rilievo) { const m = new Uint8Array(size * size); for (const b of buildings) fillPoly(b.rings, size, half, k => { m[k] = 1; }); kit = makeKit({ cfg: rilievo, walls: rilWalls, facAt: chunkAt('fac'), detAt: chunkAt('det'), ground, buildings, ways: net.ways, pal: PAL, inB: (x, y) => m[Math.round(y + half) * size + Math.round(x + half)] === 1 }); }
const bstats = buildBuildings(buildings, net.ways, chunkAt('city'), ground, facades, kit); if (kit) log('facciate 3D', JSON.stringify(kit.st));
fs.writeFileSync(path.join('data', L, 'tops.json'), JSON.stringify(buildings.map(b => +b.top.toFixed(2))));
log(`edifici: ${buildings.length}`, JSON.stringify(bstats));

// ---- materiali del terreno ----
const MATS = ['pt_paving', 'pt_grass', 'pt_dirt', 'pt_asphalt', 'pt_sand', 'pt_rock', 'pt_sett'], M = Object.fromEntries(MATS.map((m, i) => [m.slice(3), i]));
const layer = new Uint8Array(size * size).fill(255), built = new Uint8Array(size * size), roadMask = new Uint8Array(size * size);
for (const b of buildings) fillPoly(b.rings, size, half, k => { built[k] = 1; });
const strip = (a, b, r, fn) => { for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1]) - r + half)); y <= Math.min(size - 1, Math.max(a[1], b[1]) + r + half); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0]) - r + half)); x <= Math.min(size - 1, Math.max(a[0], b[0]) + r + half); x++) if (segDist(x - half, y - half, a, b)[0] <= r) fn(y * size + x); };
const USE = [[/farmland|orchard|vineyard|greenhouse|allotments/, 'dirt'], [/grass|meadow|forest|wood|scrub|heath|park|garden|cemetery|flowerbed|recreation|nature|golf|shrub/, 'grass'], [/residential|commercial|industrial|retail|education|military|school|railway|parking/, 'paving'], [/construction|quarry|brownfield/, 'dirt'], [/pitch|track|stadium/, 'grass'], [/beach|sand/, 'sand'], [/shingle|rock|cliff/, 'rock']];
const polys = [];
for (const e of els) {
  const t = e.tags; if (!t || e.type === 'node' || t.building || t.highway || t.railway) continue;
  const v = t.landuse ?? t.leisure ?? t.natural ?? t.amenity, u = USE.find(q => q[0].test(v ?? '')); if (!u || (e.type === 'way' && e.nodes[0] !== e.nodes.at(-1))) continue;
  const rings = ringsOf(e); if (rings.length) polys.push({ m: u[1], v, rings, a: Math.abs(area(rings[0])), id: e.id });
}
polys.sort((a, b) => b.a - a.a);
for (const p of polys) fillPoly(p.rings, size, half, k => { layer[k] = M[p.m]; });
const dBuilt = chamfer(built), green = greenMask(photo, size);
for (const p of net.paths) for (let i = 1; i < p.pts.length; i++) strip(p.pts[i - 1], p.pts[i], 1.2, k => { layer[k] = M[p.surface === 'dirt' ? 'dirt' : 'paving']; });
for (const w of net.ways) for (let i = 1; i < w.pts.length; i++) if (!w.deck[i] || !w.deck[i - 1]) {
  const a = [w.pts[i - 1].x, w.pts[i - 1].y], b = [w.pts[i].x, w.pts[i].y], hw = Math.max(w.w[i], w.w[i - 1]) / 2;
  strip(a, b, hw + (/primary|secondary|tertiary|residential|unclassified/.test(w.kind) ? 2 : 0.8), k => { if (!roadMask[k]) { roadMask[k] = 1; layer[k] = w.rail ? M.dirt : M.paving; } });
}
for (const w of net.ways) if (!w.rail) for (let i = 1; i < w.pts.length; i++) if (!w.deck[i] || !w.deck[i - 1])
  strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], (w.w[i] + w.w[i - 1]) / 4 - 0.8, k => { roadMask[k] = 2; layer[k] = M[w.surface]; });
// piazze: un solo fondo da cordolo a cordolo, corsie comprese; il metro in piu' finisce sotto il marciapiede
const piazza = new Uint8Array(size * size);
for (const z of cfg.piazze ?? []) {
  const put = k => { if (!built[k]) { roadMask[k] = 2; layer[k] = M[z.surface]; } };
  fillPoly([z.poly], size, half, k => { piazza[k] = 1; put(k); });
  z.poly.forEach((p, i) => strip(p, z.poly[(i + 1) % z.poly.length], 1.2, put));
}
// i tratti asfaltati che entrano nella piazza restano asfalto (es. l'imbocco di Via della Liberta')
for (const w of net.ways) if (!w.rail && w.surface === 'asphalt') for (let i = 1; i < w.pts.length; i++) strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], (w.w[i] + w.w[i - 1]) / 4 - 0.8, k => { if (piazza[k]) layer[k] = M.asphalt; });
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const k = y * size + x;
  if (layer[k] === 255) layer[k] = dSea[k] < 9 && dBuilt[k] > 3 ? M.rock : green[k] ? M.grass : dBuilt[k] < 25 ? M.paving : M.dirt;
  else if (!roadMask[k] && green[k] && layer[k] === M.paving) layer[k] = M.grass;
  if (sea[k]) layer[k] = M.sand; else if (rock[k]) layer[k] = M.rock;
  else if (!roadMask[k] && x && y && x < size - 1 && y < size - 1 && Math.hypot(H[k + 1] - H[k - 1], H[k + size] - H[k - size]) / 2 > 1.1) layer[k] = M.rock;
}

// ---- alberi ----
const trees = [], free = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); if (i < 3 || j < 3 || i > size - 4 || j > size - 4) return false; const k = j * size + i; return !roadMask[k] && !sea[k] && dBuilt[k] > 2.5; };
const plant = (x, y, kind, s) => { if (free(x, y)) trees.push([x, y, kind, s | 0]); };
const species = t => /palm|phoenix|washingtonia/i.test(JSON.stringify(t)) ? 'palm' : /pin(e|us)|needle/i.test(JSON.stringify(t)) ? 'pine' : null;
for (const e of els) {
  if (e.type === 'node' && e.tags?.natural === 'tree') plant(...e.p, species(e.tags) ?? (hash(e.id) < 0.3 ? 'pine' : 'broad'), e.id % 1e9);
  if (e.type === 'way' && e.tags?.natural === 'tree_row') for (let i = 1; i < e.xy.length; i++) { const a = e.xy[i - 1], b = e.xy[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7)); for (let q = 0; q < n; q++) plant(lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n), species(e.tags) ?? 'broad', (e.id + i * 31 + q) % 1e9); }
}
const DENS = [[/forest|wood/, 90], [/park|garden|nature/, 260], [/orchard|scrub/, 160], [/cemetery|farmland/, 900]];
for (const p of polys) {
  const d = DENS.find(q => q[0].test(p.v)); if (!d) continue;
  const xs = p.rings[0].map(q => q[0]), ys = p.rings[0].map(q => q[1]), x0 = Math.max(-half, Math.min(...xs)), y0 = Math.max(-half, Math.min(...ys)), x1 = Math.min(half, Math.max(...xs)), y1 = Math.min(half, Math.max(...ys)), st = Math.sqrt(d[1]);
  let q = 0; for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { const s = (p.id % 1e6) * 97 + q++, X = x + hash(s) * st, Y = y + hash(s + 5e6) * st; if (inside(p.rings[0], X, Y)) plant(X, Y, /orchard|farm|scrub/.test(p.v) ? 'broad' : hash(s + 9) < 0.45 ? 'pine' : 'broad', s); }
}
const extra = photoTrees(green, size, trees, free); trees.push(...extra); log(`alberi visti nella foto aerea: ${extra.length}`);
for (const z of cfg.piazze ?? []) for (const s of z.isole ?? []) (s.pini ?? []).forEach((p, i) => trees.push([...p, 'pine', 7 + i * 31])); // alberi delle aiuole, visti nelle foto
buildTrees(trees, chunkAt('city'), chunkAt('veg'), ground);
log(`alberi: ${trees.length}`);

const rg = roadIndex(net.ways), objFile = path.join('data', L, 'objects.json'), inB = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i < 2 || j < 2 || i > size - 3 || j > size - 3 || built[j * size + i] === 1; }; let zebra = [];
const inPiazza = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i >= 0 && j >= 0 && i < size && j < size && piazza[j * size + i] === 1; };
log('marciapiedi', JSON.stringify(sidewalks(net.ways, buildings, chunkAt('city'), ground, rg, inPiazza)));
for (const z of cfg.piazze ?? []) log(`piazza ${z.name}`, JSON.stringify(square(z, chunkAt('city'), chunkAt('veg'), ground, rg, inB)));
if (fs.existsSync(objFile)) { const f = furniture(JSON.parse(fs.readFileSync(objFile, 'utf8')), chunkAt('city'), chunkAt('veg'), ground, rg, inB); zebra = f.decals; log('arredo', JSON.stringify(f.st)); }
log('muretti', JSON.stringify(buildWalls({ dir: path.join('data', L), barriers: JSON.parse(fs.readFileSync(path.join('data', L, 'barriers.json'), 'utf8')).elements, half, forward, inverse, ways: net.ways, paths: net.paths, built, size, meshAt: chunkAt('city'), ground })));

// ---- scrittura ----
// le texture dipendono solo da textures.mjs e dalle pavimentazioni fotografate: si rigenerano quando cambiano
const suoloDir = path.join('data', L, 'suolo_tex'), suoloInfo = path.join(suoloDir, 'info.json'), suoloTex = fs.existsSync(suoloInfo);
const cache = path.join('data', L, 'art'), key = createHash('sha1').update(fs.readFileSync(new URL('./textures.mjs', import.meta.url))).update(L).update(suoloTex ? fs.readFileSync(suoloInfo) : '').digest('hex'), stamp = path.join(cache, 'cache.json');
if (!fs.existsSync(stamp) || JSON.parse(fs.readFileSync(stamp, 'utf8')).key !== key) { fs.rmSync(cache, { recursive: true, force: true }); const water = writeTextures(path.join('data', L), L, suoloTex ? suoloDir : null); write(stamp, JSON.stringify({ key, water })); }
fs.cpSync(cache, path.join(root, 'art'), { recursive: true, filter: f => !f.endsWith('cache.json') });
const shapeMats = path.join(root, 'art/shapes/main.materials.json'); write(shapeMats, JSON.stringify({ ...JSON.parse(fs.readFileSync(shapeMats, 'utf8')), ...roofMats, ...facMats, ...(rilievo ? kitMaterials([...kitUsed].sort(), root, url) : {}) }, null, 1));
// foto a terra: asfalto e bordi restano a tinta unita (via le auto parcheggiate), cosi' come dove la foto mostra un tetto
const leaning = new Uint8Array(size * size); for (const b of buildings) fillPoly(b.rings.map(r => r.map(p => [p[0] + b.shift[0], p[1] + b.shift[1]])), size, half, k => { leaning[k] = 1; });
const TINT = { asphalt: [88, 87, 86], sett: [106, 104, 99], paving: [104, 100, 95], // = media delle corsie fotografate, cosi' non si vede lo stacco
 dirt: [122, 100, 76], sand: [128, 116, 98], rock: [96, 92, 88], grass: [96, 106, 66] };
write(path.join(root, 'art/terrains/t_ortho_b.png'), png(size, size, 3, groundImage(photo, size, k => sea[k] ? TINT.sand : rock[k] ? null : roadMask[k] === 2 ? TINT[MATS[layer[k]].slice(3)] : roadMask[k] && layer[k] === M.paving || built[k] || leaning[k] ? TINT.paving : null, k => layer[k] === M.paving, TINT.paving))); log('foto del terreno');
const { water } = JSON.parse(fs.readFileSync(stamp, 'utf8')); log('texture');
const z0 = -20, hs = 65536 / cfg.maxHeight, hm = new Uint16Array(size * size);
for (let k = 0; k < hm.length; k++) hm[k] = clamp(Math.round((H[k] - z0) * hs), 0, 65535);
const head = Buffer.alloc(5); head[0] = 9; head.writeUInt32LE(size, 1);
const cnt = Buffer.alloc(4); cnt.writeUInt32LE(MATS.length);
write(path.join(root, 'theTerrain.ter'), Buffer.concat([head, Buffer.from(hm.buffer), Buffer.from(layer.buffer), cnt, ...MATS.map(m => Buffer.concat([Buffer.from([m.length]), Buffer.from(m, 'latin1')]))]));
write(path.join(root, 'theTerrain.terrain.json'), JSON.stringify({ version: 9, datafile: url('theTerrain.ter'), size, heightMapSize: size * size, heightMapItemSize: 2, layerMapSize: size * size, layerMapItemSize: 1, materials: MATS }, null, 1));

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], items = { Environment: [], Terrain: [], Buildings: [], Roads: [], Spawns: [] };
const now = { year: 2026, month: 6, day: 20 };
items.Environment.push(
  { class: 'LevelInfo', name: 'theLevelInfo', nearClip: 0.1, visibleDistance: 6000, decalBias: 0.0005, fogDensity: 0.0001, fogAtmosphereHeight: 800, gravity: -9.81, globalEnviromentMap: 'DefaultSkyCubemap', soundAmbience: 'AudioAmbienceDefault', temperatureCurveC: [0, 28, 0.25, 26, 0.5, 20, 0.75, 21, 1, 28] },
  { class: 'TimeOfDay', name: 'tod', axisTilt: 23.44, dayLength: 1800, startTime: 0.12, time: 0.12, play: false, latitude: cfg.center.lat, longitude: cfg.center.lon, ...now, utcOffset: '2', celestialProfile: 'earth', position: [0, 0, 0] },
  { class: 'ScatterSky', name: 'sunsky' },
  { class: 'CloudLayer', name: 'clouds', coverage: 0.2, windSpeed: 0.03, windDirection: [1, 0], altitudeKm: 4 },
  { class: 'WaterPlane', name: 'Ocean', position: [0, 0, 0], gridSize: 101, gridElementSize: 1, baseColor: [18, 58, 82, 255], cubemap: 'DefaultSkyCubemap', rippleTex: water.ripple, foamTex: water.foam, depthGradientTex: water.depth, depthGradientMax: 12, fullReflect: false, overallRippleMagnitude: 0.4, overallWaveMagnitude: 0.4, overallFoamOpacity: 0.3, clarity: 0.4, waterFogDensity: 0.1 });
items.Terrain.push({ class: 'TerrainBlock', name: 'theTerrain', position: [-half, -half, z0], terrainFile: url('theTerrain.ter'), materialTextureSet: `${L}TerrainMaterialTextureSet`, minimapImage: url('minimap.png'), squareSize: 1, maxHeight: cfg.maxHeight, baseTexSize: 1024, castShadows: true });
let tri = 0;
for (const [key, c] of chunks) {
  if (c.mesh.empty) continue;
  for (const g of c.mesh.g.values()) tri += g.i.length / 3;
  write(path.join(root, `art/shapes/${key}.dae`), c.mesh.dae(c.kind === 'det' ? 90 : 2));
  const solid = c.kind === 'veg' || c.kind === 'det' ? 'None' : 'Visible Mesh Final';
  items.Buildings.push({ class: 'TSStatic', name: key, shapeName: url(`art/shapes/${key}.dae`), position: [c.ox, c.oy, 0], rotationMatrix: I, scale: [1, 1, 1], collisionType: solid, decalType: c.kind === 'deck' ? solid : 'None' });
}
items.Roads.push(...decalRoads(net.ways, els, suoloTex));
{ // strisce viste nelle foto e assenti in OSM
  const has = items.Roads.filter(r => r.material === 'pt_zebra').map(r => r.nodes[0]), r3 = v => +v.toFixed(3); let k = 0;
  for (const { s, t } of zebra) { const x = lerp(s.a[0], s.b[0], t), y = lerp(s.a[1], s.b[1], t), z = lerp(s.za, s.zb, t), l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), dx = (s.b[0] - s.a[0]) / l * 1.5, dy = (s.b[1] - s.a[1]) / l * 1.5, w = Math.max(2.5, Math.round((s.hw * 2 - 0.4) * 2) / 2); if (has.some(n => Math.hypot(n[0] - x, n[1] - y) < 12)) continue; items.Roads.push({ class: 'DecalRoad', name: 'zebra_foto_' + k++, position: [r3(x - dx), r3(y - dy), r3(z)], improvedSpline: true, smoothness: 0.3, detail: 0.34, nodes: [[r3(x - dx), r3(y - dy), r3(z), w], [r3(x + dx), r3(y + dy), r3(z), w]], textureLength: 3, renderPriority: 4, drivability: -1, decalBias: 0.003, distanceFade: [300, 60], material: 'pt_zebra' }); }
  log(`strisce aggiunte dalle foto: ${k}`);
}
log(`mesh: ${chunks.size} blocchi, ${tri} triangoli; decal: ${items.Roads.length}`);

// Partenze: tratti quasi allineati agli assi, cosi' l'auto resta parallela alla strada con qualunque convenzione di rotazione.
const spawns = [];
for (const s of cfg.spawns ?? []) {
  const [cx, cy] = s.lat ? forward(s.lat, s.lon) : [0, 0]; let best = null;
  for (const w of net.ways) if (!w.rail && !w.tunnel && new RegExp(s.street, 'i').test(w.name)) for (let i = 2; i < w.pts.length - 1; i++) {
    if (w.deck[i] || w.w[i] < 3.4) continue;
    const a = w.pts[i - 1], b = w.pts[i + 1], ang = Math.atan2(b.y - a.y, b.x - a.x), skew = Math.abs(Math.sin(2 * ang)) / 2, p = w.pts[i], c = Math.hypot(p.x - cx, p.y - cy) + skew * 4000;
    if (!best || c < best.c) best = { c, p, ang, skew };
  }
  if (!best) { log('PARTENZA NON TROVATA', s.name); continue; }
  const q = Math.round(best.ang / (Math.PI / 2)) & 3, name = 'spawn_' + s.key;
  spawns.push({ ...s, objectname: name, x: best.p.x, y: best.p.y, skew: best.skew });
  items.Spawns.push({ class: 'SpawnSphere', name, position: [+best.p.x.toFixed(2), +best.p.y.toFixed(2), +(ground(best.p.x, best.p.y) + 0.6).toFixed(2)], rotationMatrix: [[0, -1, 0, 1, 0, 0, 0, 0, 1], I, [0, 1, 0, -1, 0, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, 1]][q], scale: [1, 1, 1], dataBlock: 'SpawnSphereMarker' });
  log(`partenza ${s.name}: ${best.p.x | 0}, ${best.p.y | 0} (scarto ${(Math.asin(2 * best.skew) / 2 * 57.3).toFixed(0)} gradi)`);
}
const lines = a => a.map(o => JSON.stringify(o)).join('\n') + '\n';
write(path.join(root, 'main/items.level.json'), lines([{ class: 'SimGroup', name: 'MissionGroup' }]));
write(path.join(root, 'main/MissionGroup/items.level.json'), lines(Object.keys(items).map(name => ({ class: 'SimGroup', name, __parent: 'MissionGroup' }))));
for (const [g, a] of Object.entries(items)) write(path.join(root, `main/MissionGroup/${g}/items.level.json`), lines(a.map(o => ({ ...o, __parent: g }))));

// Mappa dall'alto: minimappa e anteprima
const deckMask = new Uint8Array(size * size);
for (const w of net.ways) if (!w.rail) for (let i = 1; i < w.pts.length; i++) if (w.deck[i] && w.deck[i - 1]) strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], w.width / 2, k => { deckMask[k] = 1; });
const mm = 2048, img = new Uint8Array(mm * mm * 3), COL = [[150, 146, 138], [104, 122, 74], [138, 116, 88], [70, 70, 74], [186, 170, 136], [110, 106, 100], [92, 88, 90]];
for (let y = 0; y < mm; y++) for (let x = 0; x < mm; x++) {
  const X = Math.min(size - 2, x * size / mm | 0), Y = clamp(size - 1 - (y * size / mm | 0), 1, size - 2), k = Y * size + X;
  let c = deckMask[k] ? COL[M.asphalt] : sea[k] ? [36, 84, 112] : built[k] ? [206, 172, 138] : COL[layer[k]]; const sh = sea[k] ? 1 : clamp(1 + (H[k + 1] - H[k] - H[k + size] + H[k]) * 0.35, 0.6, 1.35);
  for (let q = 0; q < 3; q++) img[(y * mm + x) * 3 + q] = clamp(c[q] * sh, 0, 255);
}
write(path.join(root, 'minimap.png'), png(mm, mm, 3, photoMap(photo, size, mm)));
if (fs.existsSync(`config/${L}_preview.png`)) fs.copyFileSync(`config/${L}_preview.png`, path.join(root, 'preview.png')); else write(path.join(root, 'preview.png'), png(mm, mm, 3, img));
write(path.join(root, 'info.json'), JSON.stringify({
  title: cfg.title, description: cfg.description, authors: cfg.authors ?? 'beamng-maps', size: [size, size], country: 'Italia', region: 'europe', biome: 'Costa mediterranea', roads: 'Strade urbane, vicoli, autostrada', suitablefor: 'Freeroam', features: 'Citta\' reale in scala 1:1',
  previews: ['preview.png'], defaultSpawnPointName: spawns[0]?.objectname, defaultDate: now, spawnPoints: spawns.map(s => ({ translationId: s.name, description: s.name, objectname: s.objectname, preview: 'preview.png' })),
  roadRules: { rightHandDrive: false, turnOnRed: false }, supportsTraffic: true, supportsTimeOfDay: true, minimap: [{ file: 'minimap.png', size: [size, size], offset: [-half, half] }],
}, null, 1));
write(path.join(root, 'LICENZE.txt'), 'Strade, edifici, cancelli: (c) OpenStreetMap contributors, licenza ODbL - https://www.openstreetmap.org/copyright\n' + (suoloTex ? 'Pavimentazioni (texture suolo_*): ricavate da foto Mapillary di ' + JSON.parse(fs.readFileSync(suoloInfo, 'utf8')).autori.join(', ') + ', CC BY-SA 4.0 - https://creativecommons.org/licenses/by-sa/4.0/\n' : '') + 'Muretti: DBSN, Istituto Geografico Militare, licenza ODbL - https://www.igmi.org/it/dbsn-database-di-sintesi-nazionale\nAltimetria: TINITALY/1.1, Tarquini et al., INGV, CC BY 4.0 - https://doi.org/10.13127/tinitaly/1.1\nImmagini aeree (tetti, terreno, minimappa): ortofoto a colori anno 2012, Geoportale Nazionale, Ministero dell\'Ambiente e della Sicurezza Energetica - http://www.pcn.minambiente.it - elaborate\n' + (fs.existsSync(path.join('data', L, 'objects.json')) || facades ? (rilievo ? 'Facciate modellate in 3D sulla base delle foto Mapillary di ' + (facades?.autori ?? []).join(', ') + ': opera derivata, CC BY-SA 4.0 - https://creativecommons.org/licenses/by-sa/4.0/\nPosizione di lampioni, cartelli e arredo: Mapillary, CC BY-SA 4.0 - https://www.mapillary.com\n' : 'Facciate (texture pt_foto_*) e posizione di lampioni, cartelli e arredo: Mapillary, CC BY-SA 4.0 - https://www.mapillary.com - foto elaborate di ' + (facades?.autori ?? []).join(', ') + '. Le texture pt_foto_* restano sotto CC BY-SA 4.0 - https://creativecommons.org/licenses/by-sa/4.0/\n') : ''));
// nomi legati al contenuto: una versione nuova non puo' riusare modelli e texture convertiti per la vecchia
{
  const ren = new Map(), files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name));
  for (const f of files) if (/[\\/]art[\\/].*\.(png|dae)$/.test(f)) { const b = path.basename(f), i = b.indexOf('.'), g = path.join(path.dirname(f), `${b.slice(0, i)}_${createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 8)}${b.slice(i)}`), u = p => url(path.relative(root, p).split(path.sep).join('/')); fs.renameSync(f, g); ren.set(u(f), u(g)); }
  for (const f of files) if (f.endsWith('.json')) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/"(\/levels\/[^"]+)"/g, (m, p) => `"${ren.get(p) ?? p}"`));
}
const n = zipDir(dist, path.join('dist', `${L}.zip`));
log(`fatto: dist/${L}.zip, ${n} file, ${(fs.statSync(path.join('dist', `${L}.zip`)).size / 1e6).toFixed(0)} MB; quote ${H.reduce((a, b) => Math.min(a, b))}..${H.reduce((a, b) => Math.max(a, b))} m`);
