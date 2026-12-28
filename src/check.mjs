// Controlla il livello generato rileggendo i file finali:  node src/check.mjs portici
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const L = process.argv[2] ?? 'portici', root = path.join('dist', L, 'levels', L), errs = [], warn = [], ok = (c, m) => { if (!c) errs.push(m); };
const file = u => path.join('dist', L, u.replace(/^\//, ''));
const refs = new Set();

// .ter
const ter = fs.readFileSync(path.join(root, 'theTerrain.ter')), n = ter.readUInt32LE(1);
ok(ter[0] === 9, 'ter: versione'); let o = 5 + n * n * 3; const cnt = ter.readUInt32LE(o), names = []; o += 4;
for (let i = 0; i < cnt; i++) { const l = ter[o]; names.push(ter.toString('latin1', o + 1, o + 1 + l)); o += 1 + l; }
ok(o === ter.length, `ter: lunghezza ${o} != ${ter.length}`);
const use = new Array(256).fill(0); for (let k = 5 + n * n * 2; k < 5 + n * n * 3; k++) use[ter[k]]++;
ok(use.slice(cnt).every(v => !v), 'ter: indici di materiale fuori elenco');

// materiali
const mats = new Map(), tmats = new Map();
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const all = walk(root);
for (const f of all.filter(f => f.endsWith('materials.json'))) for (const [k, m] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) {
  ok(!mats.has(k) && !tmats.has(k), 'materiale doppio ' + k); (m.class === 'Material' ? mats : tmats).set(k, m);
  JSON.stringify(m, (_, v) => { if (typeof v === 'string' && v.startsWith('/levels/')) refs.add(v); return v; });
}
for (const m of names) ok(tmats.has(m), 'materiale terreno mancante ' + m);
const set = tmats.get(`${L}TerrainMaterialTextureSet`);
const dim = f => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
for (const [k, m] of tmats) if (m.class === 'TerrainMaterial') for (const g of ['baseColor', 'normal', 'roughness', 'ao', 'height']) for (const s of ['Base', 'Macro', 'Detail']) {
  const u = m[g + s + 'Tex']; ok(u, `${k}: manca ${g}${s}Tex`); if (u) ok(String(dim(file(u))) === String(set[s.toLowerCase() + 'TexSize']), `${k}: dimensione ${g}${s}Tex`);
}

// scena
const objs = [], load = d => { for (const line of fs.readFileSync(path.join(d, 'items.level.json'), 'utf8').trim().split('\n')) { const x = JSON.parse(line); objs.push(x); if (x.class === 'SimGroup') { ok(fs.existsSync(path.join(d, x.name)), 'gruppo senza cartella ' + x.name); load(path.join(d, x.name)); } } };
load(path.join(root, 'main'));
const seen = new Set(); for (const x of objs) { ok(!seen.has(x.name), 'nome doppio ' + x.name); seen.add(x.name); JSON.stringify(x, (_, v) => { ok(typeof v !== 'number' || Number.isFinite(v), 'numero non valido in ' + x.name); if (typeof v === 'string' && v.startsWith('/levels/')) refs.add(v); return v; }); }
const T = objs.find(x => x.class === 'TerrainBlock'), hs = T.maxHeight / 65536, sulTerreno = (x, y) => x >= T.position[0] && y >= T.position[1] && x <= T.position[0] + n && y <= T.position[1] + n;
const ground = (x, y) => { const i = Math.min(n - 1, Math.max(0, Math.round(x - T.position[0]))), j = Math.min(n - 1, Math.max(0, Math.round(y - T.position[1]))); return ter.readUInt16LE(5 + (j * n + i) * 2) * hs + T.position[2]; };
const roads = objs.filter(x => x.class === 'DecalRoad'); let off = [], tot = 0, steep = [];
for (const r of roads) {
  ok(mats.has(r.material) || r.material === 'road_invisible', 'materiale strada ' + r.material); ok(r.nodes.length > 1 && r.nodes.every(q => q.length === 4 && !q.includes(null)), 'nodi ' + r.name);
  if (r.drivability <= 0) continue;
  r.nodes.forEach((q, i) => {
    if (i) { const p = r.nodes[i - 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]), s = Math.abs(q[2] - p[2]) / d; if (d > 4 && s > 0.22) steep.push([r.name, (s * 100 | 0) + '%', p[0] | 0, p[1] | 0]);
      // terreno contro asse stradale ogni mezzo metro, estremi compresi (i tratti con ponti hanno overObjects)
      if (!r.overObjects) for (let k = 0; k <= d; k += 0.5) { tot++; const t = k / d, e = Math.abs(ground(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) - p[2] - (q[2] - p[2]) * t); if (e > 0.5) off.push([r.name, p[0] | 0, p[1] | 0, +e.toFixed(2)]); } }
  });
}
if (off.length) warn.push(`${off.length}/${tot} punti dell'asse a piu' di 0,5 m dal terreno: ` + JSON.stringify(off.slice(0, 8)));
if (steep.length) warn.push(`${steep.length} tratti oltre il 22%: ` + JSON.stringify(steep.slice(0, 12)));

// limiti: la versione provata e funzionante aveva 4,7 milioni di triangoli solidi, 858.000 pezzi ripetuti, 2.396 blocchi; con 9,8 milioni, 1,19 milioni e 8.451 il gioco si e' chiuso
const LIM = { solidi: 4.7e6, pezzi: 8.6e5, blocchi: 3000, triangoli: 1e7 }; let solidi = 0; for (const f of all.filter(f => f.endsWith('.png') && !/preview/.test(f))) { const [w, h] = dim(f); ok(w % 4 === 0 && h % 4 === 0, `texture ${path.basename(f)} ${w}x${h}: misure non multiple di 4`); }
// mesh
let tris = 0, big = 0, bad = 0;
for (const s of objs.filter(x => x.class === 'TSStatic')) {
  const t = fs.readFileSync(file(s.shapeName), 'utf8'), sol = s.collisionType !== 'None'; ok(!/NaN|Infinity/.test(t), 'NaN in ' + s.name); ok(!sol || sulTerreno(s.position[0], s.position[1]), 'solido fuori dal terreno: ' + s.name);
  for (const g of t.matchAll(/<float_array id="m\d+-p-a" count="(\d+)">[\s\S]*?<triangles material="([^"]+)" count="(\d+)">[\s\S]*?<p>([^<]*)<\/p>/g)) {
    ok(mats.has(g[2]) && mats.get(g[2]).mapTo === g[2], 'materiale mesh ' + g[2]); tris += +g[3]; if (sol) solidi += +g[3]; if (+g[1] / 3 > 65535) big++;
    const ix = g[4].split(' '); let mx = 0; for (const q of ix) if (+q > mx) mx = +q; if (mx >= +g[1] / 3 || ix.length !== g[3] * 3) bad++;
  }
}
ok(!big, `${big} mesh oltre 65535 vertici`); ok(!bad, `${bad} mesh con indici errati`);
// pezzi ripetuti: ogni riga deve avere un tipo definito, numeri validi, rotazione vera e quota sensata; ogni modello almeno due livelli
let pezzi = 0, lontani = 0; const fm = path.join(root, 'art/forest/managedItemData.json'); if (fs.existsSync(fm)) {
  const D = JSON.parse(fs.readFileSync(fm, 'utf8')), half = n / 2; ok(objs.some(x => x.class === 'Forest'), 'manca l\'oggetto Forest');
  for (const [k, d] of Object.entries(D)) { ok(d.internalName === k, 'forest: nome ' + k); refs.add(d.shapeFile); const t = fs.readFileSync(file(d.shapeFile), 'utf8'); ok(!/NaN|Infinity/.test(t), 'NaN in ' + k); ok(new Set([...t.matchAll(/name="parte\d+x\d+_a(\d+)"/g)].map(m => m[1])).size === (/^p[as]_/.test(k) ? 3 : 2) && /name="nulldetail\d+"/.test(t), 'livelli di dettaglio di ' + k); for (const g of t.matchAll(/<float_array id="m\d+_\d+-p-a" count="(\d+)">[\s\S]*?<triangles material="([^"]+)" count="(\d+)">[\s\S]*?<p>([^<]*)<\/p>/g)) { ok(mats.has(g[2]), `materiale ${g[2]} in ${k}`); if (g[4].split(' ').some(q => +q >= +g[1] / 3)) bad++; } }
  for (const f of fs.readdirSync(path.join(root, 'forest'))) { const t = f.replace('.forest4.json', ''); ok(D[t], 'forest: tipo senza modello ' + t); for (const r of fs.readFileSync(path.join(root, 'forest', f), 'utf8').trim().split('\n')) { const q = JSON.parse(r), [x, y, z] = q.pos, m = q.rotationMatrix; pezzi++; if (q.type !== t || !sulTerreno(x, y) || !(q.scale > .3 && q.scale < 40) || Math.abs(m[0] * m[4] - m[1] * m[3] - m[8]) > 1e-3) { errs.push(`forest: riga non valida in ${f}`); break; } const e = z - ground(x, y); if (e < (t.startsWith('pluv') ? -13 : -6) || e > 160) lontani++; /* i pluviali proseguono sotto terra */ } } ok(!bad, 'modelli ripetuti con indici errati'); ok(lontani < pezzi * .001, `${lontani} pezzi a quota assurda`);
}
{ const b = objs.filter(x => x.class === 'TSStatic').length; ok(solidi <= LIM.solidi, `troppi triangoli solidi: ${solidi}`); ok(pezzi <= LIM.pezzi, `troppi pezzi ripetuti: ${pezzi}`); ok(b <= LIM.blocchi, `troppi blocchi: ${b}`); ok(tris <= LIM.triangoli, `troppi triangoli: ${tris}`); console.log(`peso: blocchi ${b}, triangoli solidi ${solidi}, pezzi ripetuti ${pezzi}`); }
const info = JSON.parse(fs.readFileSync(path.join(root, 'info.json'), 'utf8'));
for (const s of info.spawnPoints) { const q = objs.find(x => x.name === s.objectname); ok(q?.class === 'SpawnSphere', 'partenza ' + s.objectname); if (q) { const d = q.position[2] - ground(q.position[0], q.position[1]); ok(d > 0.2 && d < 1.2, `partenza ${s.name}: ${d.toFixed(2)} m dal suolo`); } }
ok(info.spawnPoints.some(s => s.objectname === info.defaultSpawnPointName), 'partenza predefinita');
for (const r of refs) ok(fs.existsSync(file(r)), 'file mancante ' + r);

// zip: firma, percorsi, CRC
const z = fs.readFileSync(path.join('dist', L + '.zip')); let c = z.readUInt32LE(z.length - 6), k = z.readUInt16LE(z.length - 12); const altri = ["lua", "scripts", "vehicles"].flatMap(d => fs.existsSync(path.join("dist", L, d)) ? walk(path.join("dist", L, d)) : []); ok(k === all.length + altri.length, `zip: ${k} file invece di ${all.length + altri.length}`);
for (; k--;) {
  ok(z.readUInt32LE(c) === 0x02014b50, 'zip: indice'); const nl = z.readUInt16LE(c + 28), name = z.toString('utf8', c + 46, c + 46 + nl), lo = z.readUInt32LE(c + 42), cs = z.readUInt32LE(c + 20), st = lo + 30 + z.readUInt16LE(lo + 26);
  ok(name.startsWith(`levels/${L}/`) || name === "lua/ge/extensions/cittaViva.lua" || name === "lua/vehicle/controller/scooterVivo.lua" || /^vehicles\/(auto_sosta|scooter_napoli)\//.test(name) || /^vehicles\/simple_traffic\/(info_)?anm_bus/.test(name) || name === `scripts/${L}/modScript.lua`, 'zip: percorso ' + name); ok(zlib.crc32(zlib.inflateRawSync(z.subarray(st, st + cs))) === z.readUInt32LE(c + 16), 'zip: CRC ' + name); c += 46 + nl;
}
console.log(`oggetti ${objs.length}, strade percorribili ${roads.filter(r => r.drivability > 0).length}, triangoli ${tris}, pezzi ripetuti ${pezzi}, riferimenti ${refs.size}`);
console.log('superfici', names.map((m, i) => `${m} ${(100 * use[i] / n / n).toFixed(1)}%`).join(', '));
for (const w of warn) console.log('ATTENZIONE', w);
console.log(errs.length ? `ERRORI ${errs.length}\n` + [...new Set(errs)].slice(0, 30).join('\n') : 'nessun errore'); process.exitCode = errs.length ? 1 : 0;
