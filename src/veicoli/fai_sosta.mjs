// Scrive le auto in sosta leggere.   node src/veicoli/fai_sosta.mjs config/portici_viva.json   -> data/veicoli/vehicles/auto_sosta/
import fs from 'node:fs';
import path from 'node:path';
import { json } from '../comune.mjs';
import { TIPI } from '../auto.mjs';
import { regola } from './prove_sosta.mjs';
import { FUORI, maglia, parte } from './sosta.mjs';
import { daeVeicolo, materiale, scriviJbeam } from './telaio.mjs';

const cfg = json(process.argv[2]), M = json(path.join('data', cfg.level, 'parti/voci_vita.json')).mats, mats = {}, usati = new Set(), modelli = Object.keys(TIPI); fs.rmSync(FUORI, { recursive: true, force: true }); fs.mkdirSync(FUORI, { recursive: true });
const parti = {}, maglie = {}; for (const n of modelli) { const p = regola(n); parti[`auto_sosta_${n}`] = parte(n, p); maglie[`as_${n}`] = maglia(n); for (const k of maglie[`as_${n}`].g.keys()) usati.add(k.split('|')[0]); fs.writeFileSync(path.join(FUORI, n + '.pc'), JSON.stringify({ format: 2, model: 'auto_sosta', mainPartName: `auto_sosta_${n}`, parts: {} }, null, 1)); fs.writeFileSync(path.join(FUORI, `info_${n}.json`), JSON.stringify({ Configuration: `Auto in sosta ${n}`, Type: 'PropParked', isAuxiliary: true, Population: 0 }, null, 1)); }
scriviJbeam(path.join(FUORI, 'auto_sosta.jbeam'), parti); fs.writeFileSync(path.join(FUORI, 'auto_sosta.dae'), daeVeicolo(maglie, 3));
for (const k of usati) { if (k === 'as_paint') { mats[k] = materiale(k, { ambientOcclusionMap: '/vehicles/simple_traffic/textures/traffic_paint_ao.data.png', clearCoatFactor: 1, clearCoatRoughnessFactor: .03, colorPaletteMap: '/vehicles/simple_traffic/textures/traffic_paint_p.color.png', instanceDiffuse: true, metallicFactor: 1 }); continue; } const s = M['pa_' + k.slice(3)]; if (!s) throw new Error('materiale assente ' + k); mats[k] = { ...structuredClone(s), name: k, mapTo: k }; for (const g of mats[k].Stages) for (const [q, u] of Object.entries(g)) if (/Map$/.test(q) && typeof u === 'string') { if (u.startsWith('/levels/')) { const n = 'as_' + path.basename(u).replace(/^pa_/, ''); fs.copyFileSync(path.join('data', cfg.level, 'parti/vita', u.replace(`/levels/${cfg.level}/`, '')), path.join(FUORI, n)); g[q] = '/vehicles/auto_sosta/' + n; } else if (!u.startsWith('/')) g[q] = '/' + u; } }
fs.writeFileSync(path.join(FUORI, 'auto_sosta.materials.json'), JSON.stringify(mats, null, 1)); fs.writeFileSync(path.join(FUORI, 'info.json'), JSON.stringify({ Name: 'Auto in sosta', Author: 'beamng-maps', Type: 'Prop', isAuxiliary: true, default_pc: modelli[0], defaultPaintName1: 'Bianco', paints: { Bianco: { baseColor: [.93, .93, .92, 1], metallic: 0, roughness: .3, clearcoat: 1, clearcoatRoughness: .03 } } }, null, 1));
console.log(`auto leggere: ${modelli.length} modelli, materiali ${[...usati].join(' ')}, dae ${(fs.statSync(path.join(FUORI, 'auto_sosta.dae')).size / 1e6).toFixed(1)} MB`);
