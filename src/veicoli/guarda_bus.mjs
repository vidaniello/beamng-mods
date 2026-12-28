// Anteprima dell'autobus:  node src/veicoli/guarda_bus.mjs out.png [linea 0-9]
import { cerchio, chiudi, corpo, gomma, tabella as tab, B } from './bus_forma.mjs';
import { affianca, campione, impila, pezzi, resa, scrivi, tabella } from './guarda.mjs';

const D = 'data/veicoli/tex/', R = tabella({ ab_bianco: ['e9e9e6', .6], ab_rosso: ['b3161c', .6], ab_nero: ['131314', .15], ab_vetro: ['1a2024', .95], ab_grigio: ['5d6165', .3], ab_giallo: ['e0b21c', .4], ab_freccia: ['d98a2b', .6], ab_faro: ['dfe6ea', .9], ab_stop: ['8a1010', .7], ab_retro: ['d8d8d8', .6], ab_specchio: ['8fa0ac', 1], ab_gomma: ['161617', .05], ab_cerchio: ['b9bcbe', .4] }), T = { ab_loghi: campione(D + 'ab_loghi.png'), ab_tabella: campione(D + 'ab_tabella.png') };
const posa = (Z, x, y, g) => Z.map(t => g > 0 ? { ...t, p: t.p.map(p => [x + p[0], y + p[1], p[2] + B.R]) } : { ...t, p: t.p.map(p => [x - p[0], y + p[1], p[2] + B.R]).reverse(), uv: [...t.uv].reverse() });
const Z = [...corpo(), ...tab(+(process.argv[3] ?? 0))]; for (const g of [1, -1]) for (const [y, d] of [[B.assi[0], false], [B.assi[1], true]]) Z.push(...posa(gomma(), g * 1.02, y, g), ...posa(cerchio(.27, d), g * 1.02, y, g));
const m = chiudi(Z), cam = (E, Q, f = 1.6) => ({ E, T: Q, f, lato: [760, 430] }), v = c => resa(pezzi(m, T), c, { resa: R, ss: 2 });
console.log('triangoli', [...m.g.values()].reduce((s, g) => s + g.i.length / 3, 0)); scrivi(process.argv[2], impila([affianca([v(cam([-6.5, -11, 2.6], [0, -.2, 1.35])), v(cam([7, -10, 3.4], [0, 0, 1.3]))]), affianca([v(cam([-13, .7, 1.6], [0, .7, 1.45], 1.5)), v(cam([6, 13, 3], [0, .5, 1.35]))])]));
