// Tavola di anteprima dei modelli costruiti qui (visualizzatore software dell'Espace).
//   node src/veicoli/guarda.mjs scooter out.png [modello...]   |   bus out.png
import fs from 'node:fs';
import { affianca, impila, resa } from '../espace/vista.mjs';
import { png } from '../lib.mjs';
import { leggi } from '../espace/immagini.mjs';

const lin = h => [0, 2, 4].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
export const COL = { vv_gomma: ['161617', .05], vv_cerchio: ['a9acae', .5], vv_cerchio_scuro: ['26272a', .3], vv_metallo: ['a3a6a8', .8], vv_disco: ['8d9092', .6], vv_plastica: ['232426', .12], vv_sella: ['1d1b1b', .12], vv_faro: ['dfe6ea', .9], vv_stop: ['8a1010', .7], vv_freccia: ['d98a2b', .6], vv_visiera: ['0c0f12', .95], vv_specchio: ['8fa0ac', 1], vv_vetro: ['c8d4da', .9, .2], vv_vetro_fume: ['2a2e33', .9, .5], vv_carter: ['54575a', .35], vv_molla: ['1b1b1d', .1], vv_buio: ['050505', 0], vv_guanti: ['151516', .1], vv_scarpe: ['1a1918', .1], vv_jeans: ['2b3a55', .05], vv_giacca1: ['20242c', .1], vv_giacca2: ['5b2320', .1], vv_giacca3: ['3a4a35', .1], vv_giacca4: ['8a8d90', .1], vv_casco1: ['17181a', .7], vv_casco2: ['dedede', .7], vv_casco3: ['9c1d1d', .7] };
export function tabella(extra = {}) { const R = {}; for (const [k, [h, l, a]] of Object.entries({ ...COL, ...extra })) R[k] = { c: lin(h), lucido: l, ...(a ? { a } : {}) }; return R; }
const tex = new Map(); export const immagine = f => { if (!tex.has(f)) { tex.set(f, leggi(f)); } return tex.get(f); }; export const campione = (f, alfa) => { const q = immagine(f), A = alfa && immagine(alfa); return (u, v) => { const x = Math.min(q.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * q.w))), y = Math.min(q.h - 1, Math.max(0, Math.floor((1 - (v - Math.floor(v))) * q.h))), o = (y * q.w + x) * 3; if (A && A.d[o] < 110) return null; return [0, 1, 2].map(e => { const c = q.d[o + e] / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); }; };
export function pezzi(mesh, texture = {}) { return [...mesh.g].map(([k, g]) => { const m = k.split('|')[0]; return { m, v: g.v, n: g.n, uv: g.t, i: g.i, tex: texture[m] }; }); }
export const scrivi = (f, im) => fs.writeFileSync(f, png(im.w, im.h, 3, im.d));
export { affianca, impila, resa };

if (process.argv[2] === 'scooter') {
  const { mesh, MODELLI, scooterMarca, scooterRidotto, TINTE } = await import('./scooter_marche.mjs'), R = tabella(Object.fromEntries(Object.entries(TINTE).map(([k, h]) => ['vs_' + k, [h, .75]]))), D = 'data/veicoli/tex/', ok = fs.existsSync(D + 'vs_scritte.png'), T = ok ? { vs_scritte_scure: campione(D + 'vs_scritte.png'), vs_scritte_chiare: campione(D + 'vs_scritte.png'), vs_targhe: campione(D + 'vs_targhe.png') } : {}, quali = process.argv.slice(4), righe = [];
  let i = 0; for (const k of quali.length ? quali : Object.keys(MODELLI)) { const M = MODELLI[k], tinta = M.tinte[0], o = { tinta, vetro: M.vetro > .5, bauletto: M.bauletto > .45 }, t = Date.now(), A = mesh(scooterMarca(k, o)), B = mesh(scooterMarca(k, { ...o, tinta: M.tinte[1], guida: { giacca: 'vv_giacca' + (i % 4 + 1), casco: 'vv_casco' + (i % 3 + 1) } })), C = mesh(scooterRidotto(k, { ...o, guida: { giacca: 'vv_giacca1', casco: 'vv_casco2' } })), E = mesh(scooterRidotto(k, { ...o, guida: { giacca: 'vv_giacca1', casco: 'vv_casco2' } }, true)), n = m => [...m.g.values()].reduce((s, g) => s + g.i.length / 3, 0); console.log(k, 'triangoli', n(A), n(B), n(C), n(E), Date.now() - t, 'ms'); i++; const cam = (E, T, f = 1.5) => ({ E, T, f, lato: [420, 330] }), v = (m, c) => resa(pezzi(m, T), c, { resa: R, ss: 2 }); righe.push(affianca([v(A, cam([3.2, -.05, .75], [0, .05, .58])), v(A, cam([-1.7, -2.6, 1.35], [0, 0, .55])), v(B, cam([2.1, 2.2, 1.5], [0, 0, .75], 1.45)), v(quali.length ? E : C, cam([2.6, -1.7, 1.1], [0, 0, .8], 1.35))])); }
  scrivi(process.argv[3], impila(righe));
}
