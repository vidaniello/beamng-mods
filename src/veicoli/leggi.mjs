// Fa leggere un veicolo (configurazione .pc) al codice originale del gioco (gioco/lua/common/jbeam), con lo stesso caricatore usato per l'Espace.
//   node src/veicoli/leggi.mjs <cartella veicoli> <modello> <config> [--travi]   ->  conteggi, pesi, avvisi del gioco
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carica, jbeam } from './carica_gioco.mjs';

export function leggiVeicolo(dir, modello, config) { const pc = jbeam(fs.readFileSync(path.join(dir, config + '.pc'), 'utf8'), config); return carica(pc, { dir, modello }); }
export const elenco = (v, t) => { const x = v.g(t); return x ? x.chiavi().map(k => x.g(k)) : []; };
export function riassunto(v) { const N = elenco(v, 'nodes'); let peso = 0; const c = [0, 0, 0], b = [[9, -9], [9, -9], [9, -9]]; for (const q of N) { const w = q.g('nodeWeight'), p = q.g('pos'); peso += w; ['x', 'y', 'z'].forEach((e, j) => { const u = p.g(e); c[j] += w * u; b[j][0] = Math.min(b[j][0], u); b[j][1] = Math.max(b[j][1], u); }); } return { nodi: N.length, travi: elenco(v, 'beams').length, triangoli: elenco(v, 'triangles').length, maglie: elenco(v, 'flexbodies').length, props: elenco(v, 'props').length, ruote: elenco(v, 'wheels').length, peso: Math.round(peso), baricentro: c.map(x => +(x / peso).toFixed(2)), ingombro: b.map(p => p.map(x => +x.toFixed(2))) }; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, modello, ...conf] = process.argv.slice(2);
  for (const k of conf.filter(c => !c.startsWith('--'))) { const t = Date.now(), { vdata: v, avvisi } = leggiVeicolo(dir, modello, k), g = [...new Set(avvisi)]; if (!v) { console.log(k, 'NON CARICATO', g.slice(0, 20)); process.exitCode = 1; continue; } console.log(k, JSON.stringify(riassunto(v)), Date.now() - t, 'ms'); if (process.argv.includes('--maglie')) for (const f of elenco(v, 'flexbodies')) console.log('   ', f.g('mesh'), JSON.stringify(f.g('group')?.chiavi?.().map(i => f.g('group').g(i)) ?? f.g('group')), ['pos', 'rot', 'scale'].map(e => { const o = f.g(e); return o ? e + ' ' + ['x', 'y', 'z'].map(i => o.g(i)) : ''; }).join(' ')); g.slice(0, 25).forEach(a => console.log('   ', a.slice(0, 220))); }
}
