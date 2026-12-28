// Scrive i veicoli del mod: scooter (vehicles/scooter_napoli) e autobus (dentro vehicles/simple_traffic).   node src/veicoli/fai_veicoli.mjs
// Le auto in sosta leggere le scrive fai_sosta.mjs; le texture disegni.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { png } from '../lib.mjs';
import { leggi } from '../espace/immagini.mjs';
import { cerchio, chiudi, corpo, gomma, tabella } from './bus_forma.mjs';
import { configurazione, parti, scriviParti } from './bus.mjs';
import { LINEE } from './linee.mjs';
import { parteMoto } from './motorino.mjs';
import { guidatore, mesh, ruotaMarca, scooterMarca, MODELLI } from './scooter_marche.mjs';
import { daeVeicolo, materiale, scriviJbeam } from './telaio.mjs';
import { IN_MARCIA, IN_SOSTA, materiali } from './varianti.mjs';

const V = 'data/veicoli/vehicles', TEX = 'data/veicoli/tex', js = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 1)); }, tri = m => [...m.g.values()].reduce((s, g) => s + g.i.length / 3, 0), usati = L => new Set(L.flatMap(m => [...m.g.keys()].map(k => k.split('|')[0])));
const rinomina = (m, f) => { const g = new Map(); for (const [k, v] of m.g) g.set(k.split('|').map((x, i) => i ? x : f(x)).join('|'), v); m.g = g; return m; };
export function textureScooter(dir, nome = n => n) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(TEX + '/vs_targhe.png', path.join(dir, nome('vs_targhe_b.color.png'))); const q = leggi(TEX + '/vs_scritte.png'), o = new Uint8Array(q.w * q.h); for (let i = 0; i < o.length; i++) o[i] = q.d[i * 3]; fs.writeFileSync(path.join(dir, nome('vs_scritte_o.data.png')), png(q.w, q.h, 1, o)); }

export function scooter() {
  const D = V + '/scooter_napoli', f = n => n.replace(/^v[vs]_/, 'mn_'); fs.rmSync(D, { recursive: true, force: true }); const P = {}, L = {}; let n = 0;
  for (const [gr, elenco, guida] of [['g', IN_MARCIA, true], ['s', IN_SOSTA, false]]) elenco.forEach((v, i) => { const nome = `mn_${gr}${i}`; P[`scooter_${gr}${i}`] = parteMoto(v.k, nome, { guida }); L[nome] = mesh(scooterMarca(v.k, { ...v, guida: null, ruote: false })); if (guida) L[nome + '_guidatore'] = mesh(guidatore(v.k, v.guida)); for (const a of ['A', 'P']) L[`${nome}_ruota${a}`] = mesh(ruotaMarca(v.k, a)); js(`${D}/${gr}${i}.pc`, { format: 2, model: 'scooter_napoli', mainPartName: `scooter_${gr}${i}`, parts: {} }); js(`${D}/info_${gr}${i}.json`, { Configuration: `${MODELLI[v.k].marca} ${MODELLI[v.k].sigla} ${guida ? 'con guidatore' : 'in sosta'}`, Type: 'PropTraffic', isAuxiliary: true, Population: 0 }); n++; });
  for (const m of Object.values(L)) rinomina(m, f); scriviJbeam(D + '/scooter_napoli.jbeam', P); fs.writeFileSync(D + '/scooter_napoli.dae', daeVeicolo(L)); const M = materiali(t => `/vehicles/scooter_napoli/${f(t)}`, f), U = usati(Object.values(L)); for (const u of U) if (!M[u]) throw new Error('materiale assente ' + u); js(D + '/scooter_napoli.materials.json', Object.fromEntries([...U].map(u => [u, M[u]]))); textureScooter(D, f);
  js(D + '/info.json', { Name: 'Scooter di Portici', Author: 'beamng-maps', Type: 'Prop', isAuxiliary: true, default_pc: 'g0' }); console.log(`scooter: ${n} configurazioni, ${Object.keys(L).length} maglie, ${Object.values(L).reduce((s, m) => s + tri(m), 0)} triangoli, dae ${(fs.statSync(D + '/scooter_napoli.dae').size / 1e6).toFixed(1)} MB`);
}
export function autobus() {
  const D = V + '/simple_traffic'; fs.rmSync(D, { recursive: true, force: true }); scriviParti(D + '/anm_bus/anm_bus.jbeam', parti()); const L = { anm_bus_corpo: chiudi(corpo()), anm_bus_gomma: chiudi(gomma()), anm_bus_cerchio_A: chiudi(cerchio(.27, false)), anm_bus_cerchio_P: chiudi(cerchio(.27, true)) }; LINEE.forEach((l, i) => { L['anm_bus_tab_' + l.k] = chiudi(tabella(i)); }); fs.writeFileSync(D + '/anm_bus.dae', daeVeicolo(L));
  const lin = h => [0, 2, 4].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return +(v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).toFixed(5); }), M = {}, met = (n, s, x) => { M[n] = materiale(n, s, x); }, std = (h, r, m = 0, x = {}) => ({ baseColorFactor: [...lin(h), 1], metallicFactor: m, roughnessFactor: r, ...x }), url = t => `/vehicles/simple_traffic/anm_bus/${t}`;
  for (const [n, h, r, m, x] of [['bianco', 'e6e6e3', .32, 0, { clearCoatFactor: .7, clearCoatRoughnessFactor: .1 }], ['rosso', 'b3161c', .32, 0, { clearCoatFactor: .7, clearCoatRoughnessFactor: .1 }], ['nero', '141415', .6], ['vetro', '14191c', .03, .15], ['grigio', '5d6165', .55, .2], ['giallo', 'e0b21c', .5], ['freccia', 'd98a2b', .25], ['faro', 'dfe6ea', .06, .2], ['stop', '7d0f0f', .2], ['retro', 'd0d0d0', .2], ['specchio', '9fb0bb', .03, .95], ['gomma', '1b1b1c', .9], ['cerchio', 'b9bcbe', .4, .6]]) met('ab_' + n, std(h, r, m, x));
  met('ab_faro_on', std('ffffff', .06, .2, { emissiveFactor: [1, .97, .9], emissiveIntensityNits: 9000 })); met('ab_stop_on', std('7d0f0f', .2, 0, { emissiveFactor: [1, .02, .01], emissiveIntensityNits: 3500 })); met('ab_loghi', { baseColorMap: url('ab_loghi_b.color.png'), metallicFactor: 0, roughnessFactor: .35 }); met('ab_tabella', { baseColorMap: url('ab_tabella_b.color.png'), emissiveMap: url('ab_tabella_b.color.png'), emissiveFactor: [1, 1, 1], emissiveIntensityNits: 700, metallicFactor: 0, roughnessFactor: .3 }); met('pb_targa', { baseColorMap: url('pb_targa_b.color.png'), metallicFactor: 0, roughnessFactor: .5 });
  for (const u of usati(Object.values(L))) if (!M[u]) throw new Error('materiale assente ' + u); js(D + '/anm_bus.materials.json', M); for (const t of ['ab_loghi', 'ab_tabella', 'pb_targa']) fs.copyFileSync(`${TEX}/${t}.png`, `${D}/anm_bus/${t}_b.color.png`);
  for (const l of LINEE) { js(`${D}/anm_bus_${l.k}.pc`, configurazione(l)); js(`${D}/info_anm_bus_${l.k}.json`, { Configuration: `Autobus ANM ${l.ref} ${l.a}`, Type: 'PropTraffic', isAuxiliary: true, Population: 0, Region: ['europe'] }); } console.log(`autobus: ${LINEE.length} linee, ${Object.values(L).reduce((s, m) => s + tri(m), 0)} triangoli, dae ${(fs.statSync(D + '/anm_bus.dae').size / 1e6).toFixed(1)} MB`);
}
if (process.argv[1]?.endsWith('fai_veicoli.mjs')) { scooter(); autobus(); }
