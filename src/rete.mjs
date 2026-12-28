// Fase 1: terreno dal LiDAR, strade, marciapiedi, piazze, muri, arredo, alberi, materiali del suolo.
//   node src/rete.mjs config/portici_napoli.json   -> data/<livello>/parti/{H.f32, suolo.u8, rete.json, edifici.json, alberi.json, voci_rete.json, ...}
import fs from 'node:fs';
import path from 'node:path';
import { area, clamp, fillPoly, inside, Grid, hash, lerp, Mesh, png, readTiff, segDist, smooth, write } from './lib.mjs';
import { utm32 } from './geo.mjs';
import { download } from './download.mjs';
import { lidar, VUOTO } from './lidar.mjs';
import { buildRoads, conform, deckMeshes, decalRoads, pave, sospesi } from './roads.mjs';
import { mosaic } from './mosaic.mjs';
import { register } from './heights.mjs';
import { greenMask, groundImage, photoMap } from './photo.mjs';
import { buildWalls } from './walls.mjs';
import { furniture, roadIndex, sidewalks, square } from './street.mjs';
import { arredoOsm, barche, filovia } from './arredo.mjs';
import { Blocchi, campiona, carica, edifici, json, limiteSolido, log, osm, ringsOf, salva, salvaRete } from './comune.mjs';

const C = carica(process.argv[2]), { cfg, dir, parti, size, half, forward, inverse } = C, n2 = size * size;
await download(cfg, dir); const { els, inferred } = osm(C); log(`OSM: ${els.length} elementi; fondo dedotto dalla stessa via: ${inferred} tratti`);
const B = edifici(C, els); log(`edifici: ${B.length}`);

// ---- terreno: DTM LiDAR, TINITALY dove manca ----
const H = new Float32Array(n2); {
  const D = await lidar(cfg, 'dtm'), dem = readTiff(path.join(dir, 'dem.tif')), S = 32, gn = size / S + 1, G = new Float64Array(gn * gn * 2); let vuoti = 0;
  const demAt = (e, n) => { const x = clamp((e - dem.ox) / dem.sx - 0.5, 0, dem.w - 1.001), y = clamp((dem.oy - n) / dem.sy - 0.5, 0, dem.h - 1.001), i = x | 0, j = y | 0, g = (a, b) => { const v = dem.data[b * dem.w + a]; return v === dem.nodata || !(v > -100 && v < 5000) ? 0 : v; }; return lerp(lerp(g(i, j), g(i + 1, j), x - i), lerp(g(i, j + 1), g(i + 1, j + 1), x - i), y - j); };
  for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) { const u = utm32(...inverse(i * S - half, j * S - half)); G[(j * gn + i) * 2] = u[0]; G[(j * gn + i) * 2 + 1] = u[1]; }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x; if (D[k] !== VUOTO) { H[k] = D[k] / 100; continue; } vuoti++;
    const i = x / S | 0, j = y / S | 0, u = x / S - i, v = y / S - j, a = (j * gn + i) * 2, b = a + 2, c = a + gn * 2, d = c + 2; H[k] = demAt(lerp(lerp(G[a], G[b], u), lerp(G[c], G[d], u), v), lerp(lerp(G[a + 1], G[b + 1], u), lerp(G[c + 1], G[d + 1], u), v));
  }
  log(`terreno LiDAR, senza dato ${(100 * vuoti / n2).toFixed(1)}%`);
}
const ground = campiona(H, size);

// ---- mare ---- (in OSM la terra sta a sinistra della linea di costa)
const sea = new Uint8Array(n2), rock = new Uint8Array(n2);
const coast = els.filter(e => e.type === 'way' && e.tags?.natural === 'coastline').map(e => ({ xy: [...e.xy], a: e.nodes[0], b: e.nodes.at(-1) }));
for (let k = 0; k < coast.length;) { const o = coast.findIndex((c, i) => i !== k && c.a === coast[k].b); if (o < 0) { k++; continue; } coast[k].xy.push(...coast[o].xy.slice(1)); coast[k].b = coast[o].b; coast.splice(o, 1); k = 0; }
for (const c of coast) if (c.a !== c.b) { // chiude l'anello a destra della linea girando lontano dalla mappa
  const far = 40000, s = c.xy[0], e = c.xy.at(-1), a0 = Math.atan2(e[1], e[0]); let a1 = Math.atan2(s[1], s[0]); while (a1 > a0) a1 -= 2 * Math.PI;
  const arc = []; for (let q = 0; q <= 24; q++) { const a = lerp(a0, a1, q / 24); arc.push([far * Math.cos(a), far * Math.sin(a)]); } fillPoly([[...c.xy, ...arc]], size, half, k => { sea[k] = 1; });
}
for (const c of coast) if (c.a === c.b) fillPoly([c.xy], size, half, k => { sea[k] = area(c.xy) > 0 ? 0 : 1; });
for (const e of els) if (e.type === 'way' && /breakwater|pier|groyne/.test(e.tags?.man_made ?? '')) {
  const put = k => { if (sea[k] || rock[k]) { rock[k] = 1; sea[k] = 0; } };
  if (e.nodes[0] === e.nodes.at(-1)) fillPoly([e.xy], size, half, put);
  else for (let i = 1; i < e.xy.length; i++) { const a = e.xy[i - 1], b = e.xy[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * 4, ny = dx / l * 4; fillPoly([[[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]], size, half, put); }
}
// distanza (quarti di metro, al massimo 16 km) dalle celle con src != 0
const dist = src => {
  const d = new Uint16Array(n2); for (let k = 0; k < n2; k++) d[k] = src[k] ? 0 : 60000;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const k = y * size + x; let v = d[k]; if (x) v = Math.min(v, d[k - 1] + 4); if (y) { v = Math.min(v, d[k - size] + 4); if (x) v = Math.min(v, d[k - size - 1] + 6); if (x < size - 1) v = Math.min(v, d[k - size + 1] + 6); } d[k] = v; }
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) { const k = y * size + x; let v = d[k]; if (x < size - 1) v = Math.min(v, d[k + 1] + 4); if (y < size - 1) { v = Math.min(v, d[k + size] + 4); if (x) v = Math.min(v, d[k + size - 1] + 6); if (x < size - 1) v = Math.min(v, d[k + size + 1] + 6); } d[k] = v; }
  return d;
};
let dSea = dist(sea); {
  const land = sea.map(v => 1 - v), dLand = dist(land); let c = 0;
  for (let k = 0; k < n2; k++) if (sea[k]) { c++; H[k] = Math.max(cfg.seaFloor, -0.7 - dLand[k] / 4 * 0.06); } else H[k] = rock[k] ? 1.8 + hash(k) * 0.5 : Math.max(H[k], 0.5 + Math.min(1.2, dSea[k] / 4 * 0.12));
  log(`mare ${(100 * c / n2).toFixed(1)}%`);
}

// ---- strade ---- (sui ponti la quota vera viene dal DSM)
const net = await (async () => {
  let D = await lidar(cfg, 'dsm'); const ponte = (x, y) => { const v = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = Math.round(x + half) + i, Y = Math.round(y + half) + j; if (X >= 0 && Y >= 0 && X < size && Y < size) { const q = D[Y * size + X]; if (q !== VUOTO) v.push(q / 100); } } v.sort((a, b) => a - b); return v.length > 8 ? v[Math.floor(v.length * .3)] : null; };
  return buildRoads(els.filter(e => !(cfg.vieEscluse ?? []).includes(e.id)), half, ground, B, ponte, cfg.sezioni ? { ...json(path.join(dir, 'sezioni.json')), _ferme: (cfg.piazze ?? []).map(z => [0, 1].map(e => z.poly.reduce((a, p) => a + p[e], 0) / z.poly.length)) } : null);
})(); log('vicoli:', buildRoads.info); log(`strade: ${net.ways.length} tratti, ${net.cross.length} incroci sfalsati, ponti con quota LiDAR ${buildRoads.ponti}, rilevati ${buildRoads.rilevati}, corsie saldate ${buildRoads.salda}, conche tolte ${buildRoads.conche}, rampe affiancate ${buildRoads.affianca}`);
{ // adattamento del terreno a finestre: su tutta la mappa insieme servirebbero 2 GB
  const W = 2048, M = 64, S = W + 2 * M, h = S / 2, H0 = H.slice(), rifare = new Set(['*']); for (let giro = 0; giro < 4 && rifare.size; giro++) { for (let wy = 0; wy < size; wy += W) for (let wx = 0; wx < size; wx += W) {
    const cx = wx + W / 2 - half, cy = wy + W / 2 - half, A = new Float32Array(S * S), id = new Map(), mv = p => { let q = id.get(p); if (!q) id.set(p, q = { x: p.x - cx, y: p.y - cy, z: p.z }); return q; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) A[y * S + x] = H0[clamp(wy + y - M, 0, size - 1) * size + clamp(wx + x - M, 0, size - 1)];
    const w = net.ways.filter(w => w.pts.some(p => Math.abs(p.x - cx) < h + 20 && Math.abs(p.y - cy) < h + 20)).map(w => ({ ...w, pts: w.pts.map(mv) })); if (!w.length) continue;
    pave(w, A, conform(w, A, S, h), S, h); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) H[(wy + y) * size + wx + x] = A[(y + M) * S + x + M];
  } const n = sospesi(net.ways, ground); log(`giro ${giro + 1}: tratti rimasti per aria, ora su impalcato: ${n}`); if (!n) rifare.clear(); }
}
for (const z of cfg.piazze ?? []) { // piazze: piano unico, senza gradini tra corsie a quote diverse
  const S = new Set(); fillPoly([z.poly], size, half, k => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) S.add(k + j * size + i); }); const K = [...S], T = new Float64Array(K.length);
  for (let r = 0; r < 120; r++) { K.forEach((k, i) => { T[i] = (H[k - 1] + H[k + 1] + H[k - size] + H[k + size]) / 4; }); K.forEach((k, i) => { H[k] = T[i]; }); }
  let mv = 0; const seen = new Set(); for (const w of net.ways) w.pts.forEach((p, i) => { if (w.deck[i] || seen.has(p) || !S.has(Math.round(p.y + half) * size + Math.round(p.x + half))) return; seen.add(p); const g = ground(p.x, p.y); mv = Math.max(mv, Math.abs(g - p.z)); p.z = g; });
  log(`piazza ${z.name}: ${K.length} m2 spianati, corsie ritoccate al massimo di ${mv.toFixed(2)} m`);
}
const scavi = []; for (const z of cfg.scavi ?? []) { const e = els.find(q => q.id === z.id && q.xy); if (!e) { log('scavo non trovato', z.id); continue; } const P = area(e.xy) < 0 ? [...e.xy].reverse() : e.xy; const dentro = net.ways.filter(w => !w.tunnel && w.pts.some((p, i) => !w.deck[i] && inside(P, p.x, p.y))); if (dentro.length) { log(`scavo ${z.nome}: ci passano ${dentro.length} strade (${dentro.slice(0, 5).map(w => w.id + ' ' + w.kind).join(', ')}), non si scava`); continue; } const orlo = P.map(p => ground(...p)); const K = []; fillPoly([P], size, half, k => { K.push(k); }); const fondo = Math.min(...orlo) - z.profondita; for (const k of K) H[k] = fondo; { const S = z.scala; if (S) { let b = 0, d = 1e9; P.forEach((a, i) => { const e = P[(i + 1) % P.length], m = Math.hypot((a[0] + e[0]) / 2 - S[0], (a[1] + e[1]) / 2 - S[1]); if (m < d) { d = m; b = i; } }); z.lato = b; } } scavi.push({ P, orlo, fondo, z }); log(`scavo ${z.nome}: ${K.length} m2 a quota ${fondo.toFixed(1)}`); }
log('terreno adattato alle strade');
const bl = new Blocchi(parti, 'rete', cfg.chunk); bl.limite = limiteSolido(net, ground); const decks = deckMeshes(net.ways, bl.at('deck'), ground); log(`impalcati: ${decks}`);

// ---- foto aerea: scarto dei tetti, verde ----
const photo = await mosaic(cfg, dir); log('ortofoto');
const shift = register(B, photo); B.forEach((b, i) => { b.shift = shift[i]; }); log('tetti allineati');
const MATS = ['pt_paving', 'pt_grass', 'pt_dirt', 'pt_asphalt', 'pt_sand', 'pt_rock', 'pt_sett'], M = Object.fromEntries(MATS.map((m, i) => [m.slice(3), i]));
const layer = new Uint8Array(n2).fill(255), built = new Uint8Array(n2), roadMask = new Uint8Array(n2); for (const b of B) fillPoly(b.rings, size, half, k => { built[k] = 1; });
const strip = (a, b, r, fn) => { for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1]) - r + half)); y <= Math.min(size - 1, Math.max(a[1], b[1]) + r + half); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0]) - r + half)); x <= Math.min(size - 1, Math.max(a[0], b[0]) + r + half); x++) if (segDist(x - half, y - half, a, b)[0] <= r) fn(y * size + x); };
const USE = [[/farmland|orchard|vineyard|greenhouse|allotments/, 'dirt'], [/grass|meadow|forest|wood|scrub|heath|park|garden|cemetery|flowerbed|recreation|nature|golf|shrub/, 'grass'], [/commercial|industrial|retail|military|railway|parking|fuel/, 'asphalt'], [/residential|education|school/, 'paving'], [/construction|quarry|brownfield/, 'dirt'], [/pitch|track|stadium/, 'grass'], [/beach|sand/, 'sand'], [/shingle|rock|cliff/, 'rock']], polys = [];
for (const e of els) {
  const t = e.tags; if (!t || e.type === 'node' || t.building || t.highway || t.railway) continue; const v = t.landuse ?? t.leisure ?? t.natural ?? t.amenity, u = USE.find(q => q[0].test(v ?? '')); if (!u || (e.type === 'way' && e.nodes[0] !== e.nodes.at(-1))) continue;
  const rings = ringsOf(e); if (rings.length) polys.push({ m: u[1], v, rings, a: Math.abs(area(rings[0])), id: e.id });
}
for (const e of els) { const t = e.tags; if (!t || e.type === 'node' || t.building || t.tunnel) continue; if (!(t.highway && t.area === 'yes' && !/construction|corridor/.test(t.highway) || t.place === 'square' || t.railway === 'platform' || t['area:highway'])) continue; if (e.type === 'way' && e.nodes[0] !== e.nodes.at(-1)) continue; const rings = ringsOf(e); if (!rings.length) continue; const q = t.surface ?? '', a = Math.abs(area(rings[0])); if (a > 40000 && t.place === 'square' && !q && e.id !== 880405399) continue; polys.push({ m: /sett|cobble/.test(q) ? 'sett' : /asphalt|concrete$/.test(q) || t.highway === 'service' && !q ? 'asphalt' : /grass/.test(q) ? 'grass' : /ground|dirt|gravel|earth/.test(q) ? 'dirt' : 'paving', v: 'pedonale', rings, a: t.place === 'square' ? a + 1e4 : a, id: e.id, pedo: 1 }); }
const pedo = new Uint8Array(n2); polys.sort((a, b) => b.a - a.a); for (const p of polys) fillPoly(p.rings, size, half, k => { layer[k] = M[p.m]; pedo[k] = p.pedo ? 1 : 0; });
const dBuilt = dist(built), green = greenMask(photo, size); log('verde e uso del suolo');
for (const p of net.paths) for (let i = 1; i < p.pts.length; i++) strip(p.pts[i - 1], p.pts[i], 1.2, k => { layer[k] = M[p.surface === 'dirt' ? 'dirt' : 'paving']; });
for (const w of net.ways) for (let i = 1; i < w.pts.length; i++) if (!w.deck[i] || !w.deck[i - 1]) strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], Math.max(w.w[i], w.w[i - 1]) / 2 + (/primary|secondary|tertiary|residential|unclassified/.test(w.kind) ? 2 : 0.8), k => { if (!roadMask[k]) { roadMask[k] = 1; layer[k] = w.rail ? M.dirt : /motorway|trunk/.test(w.kind) ? M.asphalt : M.paving; } });
for (const w of net.ways) if (!w.rail) for (let i = 1; i < w.pts.length; i++) if (!w.deck[i] || !w.deck[i - 1]) strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], (w.w[i] + w.w[i - 1]) / 4 - 0.8, k => { roadMask[k] = 2; layer[k] = M[w.surface]; });
const piazza = new Uint8Array(n2), centri = (cfg.piazze ?? []).map(z => [0, 1].map(e => z.poly.reduce((a, p) => a + p[e], 0) / z.poly.length)), cuore = (x, y) => centri.some(c => Math.abs(c[0] - x) < 160 && Math.abs(c[1] - y) < 160);
for (const z of cfg.piazze ?? []) { const put = k => { if (!built[k]) { roadMask[k] = 2; layer[k] = M[z.surface]; } }; fillPoly([z.poly], size, half, k => { piazza[k] = 1; put(k); }); z.poly.forEach((p, i) => strip(p, z.poly[(i + 1) % z.poly.length], 1.2, put)); }
for (const w of net.ways) if (!w.rail && w.surface === 'asphalt') for (let i = 1; i < w.pts.length; i++) strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], (w.w[i] + w.w[i - 1]) / 4 - 0.8, k => { if (piazza[k]) layer[k] = M.asphalt; }); // l'asfalto che entra in piazza resta asfalto
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const k = y * size + x, pend = x && y && x < size - 1 && y < size - 1 ? Math.hypot(H[k + 1] - H[k - 1], H[k + size] - H[k - size]) / 2 : 0; if (layer[k] === 255) layer[k] = dSea[k] < 36 && dBuilt[k] > 12 ? M.rock : green[k] ? M.grass : dBuilt[k] < 100 ? M.paving : M.dirt; else if (!roadMask[k] && green[k] && !pedo[k] && layer[k] === M.paving) layer[k] = M.grass;
  if (sea[k]) layer[k] = M.sand; else if (rock[k]) layer[k] = M.rock; else if (!roadMask[k] && !built[k] && dBuilt[k] > 6 && x && y && x < size - 1 && y < size - 1 && pend > 1.3) layer[k] = M.rock;
  // lastricato solo sotto i palazzi e nel cuore della zona rilevata: piazzali e cortili sono asfaltati, le scarpate no
  if (!roadMask[k] && !built[k] && !pedo[k] && layer[k] === M.paving) { if (pend > .38 && dBuilt[k] > 8) layer[k] = M.dirt; else if (dBuilt[k] > 14 && !cuore(x - half, y - half)) layer[k] = M.asphalt; }
} dSea = null; log('materiali del suolo');

// ---- alberi: OSM, poi le chiome vere viste dal LiDAR (posizione, altezza, ampiezza) ----
const sotto = new Uint8Array(n2); for (const w of net.ways) for (let i = 1; i < w.pts.length; i++) if (w.deck[i] && w.deck[i - 1]) strip([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], w.width / 2 + 3, k => { sotto[k] = 1; }); // niente alberi sotto i viadotti: il LiDAR li scambierebbe per chiome
const trees = [], tg = new Grid(10), free = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); if (i < 3 || j < 3 || i > size - 4 || j > size - 4) return false; const k = j * size + i; return !roadMask[k] && !sotto[k] && !sea[k] && dBuilt[k] > 6; };
const species = t => /palm|phoenix|washingtonia/i.test(JSON.stringify(t)) ? 'palma' : /pin(e|us)|needle/i.test(JSON.stringify(t)) ? 'pino' : null, D1 = await lidar(cfg, 'dtm'), D2 = await lidar(cfg, 'dsm');
const chm = k => D1[k] === VUOTO || D2[k] === VUOTO ? 0 : (D2[k] - D1[k]) / 100, alto = (x, y, r = 2) => { let m = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(x + half) + i, Y = Math.round(y + half) + j; if (X > 0 && Y > 0 && X < size && Y < size && !built[Y * size + X]) m = Math.max(m, chm(Y * size + X)); } return m; };
const plant = (x, y, kind, s, h, r) => { if (!free(x, y)) return; const t = [+x.toFixed(2), +y.toFixed(2), kind, Math.abs(s | 0), +h.toFixed(1), +r.toFixed(1)]; trees.push(t); tg.add([x, y], [x, y], t); };
for (const e of els) {
  if (e.type === 'node' && e.tags?.natural === 'tree') { const h = alto(...e.p); plant(...e.p, species(e.tags) ?? (hash(e.id) < 0.25 ? 'pino' : 'latifoglia'), e.id % 1e9, h > 2.5 && h < 28 ? h : 5 + 4 * hash(e.id), h > 2.5 ? clamp(h * .32, 1.4, 4.5) : 2); }
  if (e.type === 'way' && e.tags?.natural === 'tree_row') for (let i = 1; i < e.xy.length; i++) { const a = e.xy[i - 1], b = e.xy[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7)); for (let q = 0; q < n; q++) { const x = lerp(a[0], b[0], q / n), y = lerp(a[1], b[1], q / n), h = alto(x, y); plant(x, y, species(e.tags) ?? 'latifoglia', (e.id + i * 31 + q) % 1e9, h > 2.5 && h < 28 ? h : 6, 2.4); } }
}
const daOsm = trees.length; {
  const c = [], o = [0, 0, 0], verde = (x, y) => { let r = 0, g = 0, b = 0; for (const [i, j] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) { photo.rgb(x + i, y + j, o); r += o[0]; g += o[1]; b += o[2]; } return g > r * 1.03 && g > b * 1.05; };
  for (let y = 4; y < size - 4; y += 1) for (let x = 4; x < size - 4; x += 1) { const k = y * size + x; if (built[k] || sea[k]) continue; const v = chm(k); if (v < 3 || v > 30) continue; let top = true; for (let j = -2; j <= 2 && top; j++) for (let i = -2; i <= 2; i++) if ((i || j) && chm(k + j * size + i) > v) { top = false; break; } if (top && dBuilt[k] > 6) c.push([v, k]); }
  c.sort((a, b) => b[0] - a[0]); for (const [v, k] of c) {
    const x = k % size - half, y = Math.floor(k / size) - half; let ar = 0, tot = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { if (i * i + j * j > 17) continue; tot++; if (!built[k + j * size + i] && chm(k + j * size + i) > v * .45) ar++; } const r = clamp(Math.sqrt(ar / Math.PI) * 1.05, 1.2, 4.6); if (ar < 5 || !verde(x, y)) continue; // pali e veicoli: troppo piccoli o non verdi
    let ok = true; for (const t of tg.near([x - 5, y - 5], [x + 5, y + 5])) if (Math.hypot(t[0] - x, t[1] - y) < Math.max(2.6, (t[5] + r) * .62)) { ok = false; break; } if (!ok) continue;
    let X = x, Y = y; if (!free(X, Y)) { ok = false; for (let d = 1; d <= 3 && !ok; d++) for (let a = 0; a < 8; a++) { X = x + d * Math.cos(a * .785); Y = y + d * Math.sin(a * .785); if (free(X, Y)) { ok = true; break; } } if (!ok) continue; } // chioma sopra la strada: il tronco va sul bordo
    plant(X, Y, v > 11 && hash(k) < .5 || v > 16 ? 'pino' : 'latifoglia', k, v, r);
  }
}
for (const z of cfg.piazze ?? []) for (const s of z.isole ?? []) (s.pini ?? []).forEach((p, i) => trees.push([...p, 'pino', 7 + i * 31, 14, 4.6])); // alberi delle aiuole, visti nelle foto
log(`alberi: ${trees.length}, di cui ${trees.length - daOsm} riconosciuti dal LiDAR`);

// ---- marciapiedi, piazze, arredo, muri ----
const fuori = { mesh: new Mesh(), ox: 0, oy: 0 }; // quel che cade in Piazza San Ciro si scarta: la piazza e' gia' approvata
const rg = roadIndex(net.ways), inB = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i < 2 || j < 2 || i > size - 3 || j > size - 3 || built[j * size + i] === 1; }, inPiazza = (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i >= 0 && j >= 0 && i < size && j < size && piazza[j * size + i] === 1; };
log('marciapiedi', JSON.stringify(sidewalks(net.ways, B, bl.at('strada'), ground, rg, inPiazza))); for (const z of cfg.piazze ?? []) log(`piazza ${z.name}`, JSON.stringify(square(z, bl.at('strada'), bl.at('veg'), ground, rg, inB)));
{ const st = { aiuole: 0, metri: 0 }, San = centri[0]; for (const p of polys) { if (p.pedo || !/grass|garden|flowerbed|village_green|shrub/.test(p.v) || p.a < 6 || p.a > 3500) continue; for (const r of p.rings) { const P = area(r) < 0 ? [...r].reverse() : r, c = P[0]; if (Math.abs(c[0]) > half - 30 || Math.abs(c[1]) > half - 30 || San && Math.hypot(c[0] - San[0], c[1] - San[1]) < 80) continue; let vicina = false; for (const q of rg.near([c[0] - 22, c[1] - 22], [c[0] + 22, c[1] + 22])) { void q; vicina = true; break; } if (!vicina && !pedo[Math.round(c[1] + half) * size + Math.round(c[0] + half)]) continue; st.aiuole++;
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .3 || l > 300) return; const N = Math.max(1, Math.ceil(l / 2.5)), n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; for (let k = 0; k < N; k++) { const p0 = [0, 1].map(e => a[e] + (b[e] - a[e]) * k / N), p1 = [0, 1].map(e => a[e] + (b[e] - a[e]) * (k + 1) / N), m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]; let no = inB(...m); for (const q of [p0, m, p1]) for (const g of rg.near(q, q, 1)) if (segDist(...q, g.a, g.b)[0] < g.hw + .1) { no = true; break; } if (no) continue; const { mesh, ox, oy } = bl.at('strada')(...m), z0 = ground(...p0), z1 = ground(...p1), f = (q, d, z) => [q[0] + n[0] * d - ox, q[1] + n[1] * d - oy, z], h = .14, uv = [[k, 0], [k + 1, 0], [k + 1, .4], [k, .4]]; mesh.quad('pt_curb', [f(p0, .08, z0 - .2), f(p1, .08, z1 - .2), f(p1, .08, z1 + h), f(p0, .08, z0 + h)], uv); mesh.quad('pt_curb', [f(p0, .08, z0 + h), f(p1, .08, z1 + h), f(p1, -.08, z1 + h), f(p0, -.08, z0 + h)], uv); mesh.quad('pt_curb', [f(p1, -.08, z1 - .1), f(p0, -.08, z0 - .1), f(p0, -.08, z0 + h), f(p1, -.08, z1 + h)], uv); st.metri += l / N; } }); } } st.metri |= 0; log('cordoli delle aiuole', JSON.stringify(st));
  for (const { P, orlo, fondo, z: Z } of scavi) P.forEach((a, i) => { const j = (i + 1) % P.length, b = P[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .1) return; if (i === Z.lato) { const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]], zt = Math.max(orlo[i], orlo[j]) + .02, N = Math.ceil((zt - fondo) / .22), { mesh, ox, oy } = bl.at('strada')(a[0], a[1]), g = (s, t, zz) => [a[0] + u[0] * s + v[0] * t - ox, a[1] + u[1] * s + v[1] * t - oy, zz]; for (let k = 0; k < N; k++) { const z1 = zt - k * (zt - fondo) / N, z0 = z1 - (zt - fondo) / N, t0 = k * .48, t1 = t0 + .48; mesh.quad('pt_curb', [g(0, t0, z1), g(l, t0, z1), g(l, t1, z1), g(0, t1, z1)], [[0, 0], [l, 0], [l, .4], [0, .4]]); mesh.quad('pt_curb', [g(l, t1, z0), g(0, t1, z0), g(0, t1, z1), g(l, t1, z1)], [[0, 0], [l, 0], [l, .3], [0, .3]]); } return; } const { mesh, ox, oy } = bl.at('strada')((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), n = [(b[1] - a[1]) / l * 1.1, -(b[0] - a[0]) / l * 1.1], A = [a[0] - ox, a[1] - oy], B1 = [b[0] - ox, b[1] - oy], A2 = [A[0] + n[0], A[1] + n[1]], B2 = [B1[0] + n[0], B1[1] + n[1]], za = orlo[i] + .12, zb = orlo[j] + .12; mesh.quad('pt_galleria', [[...B1, fondo - .1], [...A, fondo - .1], [...A, za], [...B1, zb]], [[0, 0], [l / 16, 0], [l / 16, 1], [0, 1]]); mesh.quad('pt_concrete', [[...A, za], [...B1, zb], [...B2, zb], [...A2, za]].reverse(), [[0, 0], [l / 4, 0], [l / 4, .3], [0, .3]]); mesh.quad('pt_vetro_p', [[...A, za], [...B1, zb], [...B1, zb + 1.05], [...A, za + 1.05]], [[0, 0], [l, 0], [l, 1], [0, 1]], true); mesh.quad('pt_steel', [[...A, za + 1.05], [...B1, zb + 1.05], [...B1, zb + 1.12], [...A, za + 1.12]], [[0, 0], [l, 0], [l, .1], [0, .1]], true); }); }
let zebra = []; { // oggetti: posizioni gia' corrette nella mappa di partenza, quelle di Mapillary altrove
  const [sx, sy] = cfg.center.shift ?? [0, 0], fo = cfg.base && path.join(cfg.dirBase, 'objects.json'), hb = cfg.base ? cfg.base.size / 2 : 0, old = fo && fs.existsSync(fo) ? json(fo).map(o => ({ ...o, x: o.x + sx, y: o.y + sy })) : [], ff = path.join(dir, 'features.json'), fc = path.join(dir, 'objects.json');
  const nuovi = (fs.existsSync(fc) ? json(fc) : fs.existsSync(ff) ? json(ff).map(f => ({ v: f.v, x: f.xy[0], y: f.xy[1], dir: f.dir, ok: false })) : []).filter(f => !old.length || Math.abs(f.x - sx) > hb || Math.abs(f.y - sy) > hb);
  const f = furniture([...old, ...nuovi].filter(o => !cfg.sezioni || !/traffic-light/.test(o.v)), bl.at('strada'), bl.at('veg'), ground, rg, inB, half - 18); zebra = f.decals.map(d => ({ a: d.s.a, b: d.s.b, za: d.s.za, zb: d.s.zb, hw: d.s.hw, t: d.t })); log('arredo', JSON.stringify(f.st));
  // cio' che OpenStreetMap sa: lampioni, fermate, distributori, tralicci, gru, fontane, statue, filovia
  const fa = path.join(dir, 'attivita.json'), San = centri[0], lontano = (x, y) => !San || Math.hypot(x - San[0], y - San[1]) > 78; if (fs.existsSync(fa)) {
    const att = json(fa).filter(a => lontano(a.x, a.y)), DS = await lidar(cfg, 'dsm'), dsm = (x, y, r = 3) => { let m = null; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(x + half) + i, Y = Math.round(y + half) + j; if (X >= 0 && Y >= 0 && X < size && Y < size) { const q = DS[Y * size + X]; if (q !== VUOTO && (m === null || q / 100 > m)) m = q / 100; } } return m; }, fl = path.join(dir, 'linee.json'), linee = fs.existsSync(fl) ? json(fl) : [];
    log('arredo OSM', JSON.stringify(arredoOsm({ att, linee, net, B, meshAt: bl.at('strada'), flatAt: bl.at('veg'), ground, dsm, rg, inB: (x, y) => inB(x, y) || !lontano(x, y), half, gia: f.lampioni })));
    log('barche', barche({ zone: (cfg.porti ?? []).map(z => ({ ...z })), mare: (x, y) => { const i = Math.round(x + half), j = Math.round(y + half); return i > 2 && j > 2 && i < size - 2 && j < size - 2 && sea[j * size + i] === 1; }, meshAt: bl.at('veg') }));
    const filo = new Set(els.filter(e => e.type === 'way' && e.tags?.trolley_wire && e.tags.trolley_wire !== 'no').map(e => e.id)); log('filovia', JSON.stringify(filovia({ net, filo, meshAt: (x, y) => lontano(x, y) ? bl.at('strada')(x, y) : fuori, flatAt: (x, y) => lontano(x, y) ? bl.at('veg')(x, y) : fuori, ground, rg, inB, half })));
  }
}
log('muretti', JSON.stringify(buildWalls({ dir, dbsn: cfg.dirBase, barriers: json(path.join(dir, 'barriers.json')).elements, half, forward, inverse, ways: net.ways, paths: net.paths, built, size, meshAt: bl.at('strada'), ground })));
bl.scrivi(); log(`blocchi ${bl.voci.length}, triangoli ${bl.tri}`);

// ---- decal delle strade ----
const suolo = cfg.base ? path.join(cfg.dirBase, 'suolo_tex') : path.join(dir, 'suolo_tex'), roads = decalRoads(net.ways, els, fs.existsSync(path.join(suolo, 'info.json')), !!cfg.sezioni); {
  const has = new Grid(20); for (const r of roads) if (r.material === 'pt_zebra') has.add(r.nodes[0], r.nodes[0], r.nodes[0]); const r3 = v => +v.toFixed(3); let k = 0;
  for (const s of zebra) { const { t } = s, x = lerp(s.a[0], s.b[0], t), y = lerp(s.a[1], s.b[1], t), z = lerp(s.za, s.zb, t), l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), dx = (s.b[0] - s.a[0]) / l * 1.5, dy = (s.b[1] - s.a[1]) / l * 1.5, w = Math.max(2.5, Math.round((s.hw * 2 - 0.4) * 2) / 2); if ([...has.near([x - 12, y - 12], [x + 12, y + 12])].some(n => Math.hypot(n[0] - x, n[1] - y) < 12)) continue; roads.push({ class: 'DecalRoad', name: 'zebra_foto_' + k++, position: [r3(x - dx), r3(y - dy), r3(z)], improvedSpline: true, smoothness: 0.3, detail: 0.34, nodes: [[r3(x - dx), r3(y - dy), r3(z), w], [r3(x + dx), r3(y + dy), r3(z), w]], textureLength: 3, renderPriority: 4, drivability: -1, decalBias: 0.003, distanceFade: [300, 60], material: 'pt_zebra' }); }
  { let nt = 0; for (const e of els) if (e.type === 'way' && e.tags?.railway === 'tram' && !e.tags.tunnel) { const P = []; e.xy.forEach((p, i) => { if (i) { const q = e.xy[i - 1], d = Math.hypot(p[0] - q[0], p[1] - q[1]), n = Math.ceil(d / 8); for (let k = 1; k < n; k++) P.push([q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n]); } P.push(p); }); const Q = P.filter(p => Math.abs(p[0]) < half - 6 && Math.abs(p[1]) < half - 6); if (Q.length < 2) continue; for (const s of [-.72, .72]) { const nodes = Q.map((p, i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = p[0] - (b[1] - a[1]) / l * s, y = p[1] + (b[0] - a[0]) / l * s; return [r3(x), r3(y), r3(ground(x, y)), .16]; }); roads.push({ class: 'DecalRoad', name: `rotaia_${e.id}_${s > 0 ? 'b' : 'a'}`, position: nodes[0].slice(0, 3), improvedSpline: true, smoothness: .3, detail: .34, nodes, textureLength: 2, renderPriority: 3, drivability: -1, decalBias: .003, distanceFade: [220, 60], material: 'pt_rotaia' }); nt++; } } log('rotaie del tram', nt); }
  log(`strade disegnate: ${roads.length}, strisce aggiunte dalle foto: ${k}`);
}

// ---- immagini ----
const leaning = new Uint8Array(n2); for (const b of B) fillPoly(b.rings.map(r => r.map(p => [p[0] + b.shift[0], p[1] + b.shift[1]])), size, half, k => { leaning[k] = 1; });
const TINT = { asphalt: [88, 87, 86], sett: [106, 104, 99], paving: [104, 100, 95], dirt: [122, 100, 76], sand: [128, 116, 98], rock: [96, 92, 88], grass: [96, 106, 66] }; { // la foto del terreno al massimo e' 4096 x 4096
  const G = groundImage(photo, size, k => sea[k] ? TINT.sand : rock[k] ? null : roadMask[k] === 2 ? TINT[MATS[layer[k]].slice(3)] : roadMask[k] && layer[k] === M.paving || built[k] || leaning[k] ? TINT.paving : null, k => layer[k] === M.paving || layer[k] === M.asphalt, k => layer[k] === M.asphalt ? TINT.asphalt : TINT.paving), T = Math.min(4096, size), q = size / T; let d = G;
  if (q > 1) { d = new Uint8Array(T * T * 3); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) for (let e = 0; e < 3; e++) { let s = 0; for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) s += G[((y * q + j) * size + x * q + i) * 3 + e]; d[(y * T + x) * 3 + e] = s / q / q; } }
  salva(path.join(parti, 't_ortho_b.png'), png(T, T, 3, d)); salva(path.join(parti, 'minimap.png'), png(2048, 2048, 3, photoMap(photo, size, 2048)));
} log('immagini del terreno');

// ---- partenze ----
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], spawns = [], sp = []; for (const s of cfg.spawns ?? []) {
  const [cx, cy] = forward(s.lat, s.lon); let best = null; for (const w of net.ways) if (!w.rail && !w.tunnel && new RegExp(s.street, 'i').test(w.name)) for (let i = 2; i < w.pts.length - 1; i++) { if (w.deck[i] || w.w[i] < 3.4) continue; const a = w.pts[i - 1], b = w.pts[i + 1], ang = Math.atan2(b.y - a.y, b.x - a.x), skew = Math.abs(Math.sin(2 * ang)) / 2, p = w.pts[i], c = Math.hypot(p.x - cx, p.y - cy) + skew * 4000; if (!best || c < best.c) best = { c, p, ang, skew }; }
  if (!best) { log('PARTENZA NON TROVATA', s.name); continue; } const q = Math.round(best.ang / (Math.PI / 2)) & 3, name = 'spawn_' + s.key; spawns.push({ name: s.name, objectname: name });
  sp.push({ class: 'SpawnSphere', name, position: [+best.p.x.toFixed(2), +best.p.y.toFixed(2), +(ground(best.p.x, best.p.y) + 0.6).toFixed(2)], rotationMatrix: [[0, -1, 0, 1, 0, 0, 0, 0, 1], I, [0, 1, 0, -1, 0, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, 1]][q], scale: [1, 1, 1], dataBlock: 'SpawnSphereMarker' }); log(`partenza ${s.name}: ${best.p.x | 0}, ${best.p.y | 0} (scarto ${(Math.asin(2 * best.skew) / 2 * 57.3).toFixed(0)} gradi)`);
}

// ---- risultati per le fasi successive ----
salva(path.join(parti, 'H.f32'), H); salva(path.join(parti, 'suolo.u8'), layer); salva(path.join(parti, 'costruito.u8'), built); salvaRete(path.join(parti, 'rete.json'), net); salva(path.join(parti, 'edifici.json'), B.map(b => [b.id, +b.shift[0].toFixed(2), +b.shift[1].toFixed(2)]));
salva(path.join(parti, 'alberi.json'), trees); salva(path.join(parti, 'voci_rete.json'), { voci: bl.voci, roads, spawns, sp, tri: bl.tri, mats: MATS }); log('fase 1 finita; quote', H.reduce((a, b) => Math.min(a, b)).toFixed(1), H.reduce((a, b) => Math.max(a, b)).toFixed(1), `memoria ${(process.memoryUsage().rss / 1e6) | 0} MB`);
