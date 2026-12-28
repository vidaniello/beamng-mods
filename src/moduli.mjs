// Pezzi di facciata ripetuti: finestre, balconi, botteghe, portoni... Ogni modello esiste una volta sola e il gioco lo ripete (sistema "forest").
// Coordinate del pezzo: x lungo il muro, -y verso la strada, z in alto; origine sul muro, a quota pavimento (piani) o suolo (piano terra).
// Due livelli di dettaglio: geometria vera da vicino, da lontano due lastre con l'immagine del pezzo stesso (atlante `pt_moduli`).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { clamp, hash, Mesh, png, write } from './lib.mjs';
import { awning, Facade, IRON, louver, PIP, plaster, solid } from './kit.mjs';

export const VICINO = 45, LONTANO = 6; // soglie in pixel (raggio a schermo): circa 45 m e 330 m
const A = 10, A0 = A, PXM = 40; // origine della x del kit; pixel per metro dell'atlante
const PERS = ['#2f5a3f', '#5a3d28', '#6e746f', '#4c6a58', '#8a8f8a'], TAPP = ['#a89f8e', '#7a6a55', '#c9c6bc', '#8d9399'], PIETRA = ['#d8d2c2', '#c9c2b2', '#a9a59b', '#e6e0d2', '#b9b3a6'];

// ---- pezzi elementari a filo muro ----
function mostra(F, o, kind, c) { // riquadro in rilievo: la finestra resta incassata di una decina di centimetri
  const m = solid(c), w = .15, d = .13; for (const [a, b] of [[o.x0 - w, o.x0], [o.x1, o.x1 + w]]) F.box(F.W, m, a, b, o.z0 - (kind === 'finestra' ? .1 : 0), o.z1 + w, 0, d, { b: 1 }); F.box(F.W, m, o.x0, o.x1, o.z1, o.z1 + w, 0, d, { l: 1, r: 1 });
  if (kind === 'cornice' || kind === 'timpano') { const e = kind === 'timpano' ? 'timpano' : 'cornice'; F.cornice(o, e, c, 1); }
}
const davanzale = (F, o, c) => F.box(F.W, solid(c), o.x0 - .24, o.x1 + .24, o.z0 - .16, o.z0 - .04, 0, .26);
function persiane(F, o, c, st) { // aperte sul muro, chiuse, socchiuse
  const m = louver(c), w = (o.x1 - o.x0) / 2, z0 = o.z0 + .02, z1 = o.z1 - .02, uv = [0, 0, w / .8, (z1 - z0) / .8];
  if (st === 'chiusa') for (const a of [o.x0, o.x0 + w]) F.box(F.W, m, a + .01, a + w - .01, z0, z1, .06, .1, { b: 1, t: 1, uv }); else F.oscuri(o, c, 1, .14, st === 'aperta' ? .9 : .33);
}
function tapparella(F, o, c, k) { const w = o.x1 - o.x0, m = solid('#c4c0b6'); F.infisso(o, -.02, 5 + k * 10); if (k > 0) F.front(F.W, louver(c), o.x0, o.x1, o.z1 - (o.z1 - o.z0) * k, o.z1, .085, [0, 0, w / .8, (o.z1 - o.z0) * k / .8]); for (const [a, b] of [[o.x0 - .07, o.x0], [o.x1, o.x1 + .07]]) F.box(F.W, m, a, b, o.z0, o.z1 + .07, 0, .11, { b: 1 }); F.box(F.W, m, o.x0, o.x1, o.z1, o.z1 + .07, 0, .11, { l: 1, r: 1 }); }
const arco = (F, m, x, z, r, d) => F.ring(F.W, m, x, z, 0, r, 0, 180, 0, d, 10, 1, false);

function vetrina(F, w, h, c, insegna, tenda, seme) { // bottega: cornice sporgente, vetro, montanti, insegna
  const o = { x0: A - w / 2, x1: A + w / 2, z0: .02, z1: h }, f = solid(c), v = Math.floor(hash(seme) * 4) / 4; F.front(F.W, 'kit_vetrina', o.x0, o.x1, o.z0, o.z1, .03, [v, 0, v + .25, 1]);
  const n = Math.max(1, Math.round(w / 1.2)); for (let i = 0; i <= n; i++) { const a = o.x0 + (w - .06) * i / n; F.box(F.W, f, a, a + .06, o.z0, o.z1, .03, .09, { b: 1, t: 1 }); } F.box(F.W, f, o.x0, o.x1, 0, .3, .03, .1, { b: 1 }); F.box(F.W, f, o.x0, o.x1, h - .5, h - .43, .03, .09); F.box(F.W, 'kit_serranda', o.x0, o.x1, h - .22, h, .03, .2, { t: 1 });
  bordo(F, o, '#8a857c', .2); if (insegna) { F.box(F.W, solid(insegna), o.x0 - .2, o.x1 + .2, h + .14, h + .74, 0, .24); F.box(F.W, solid('#e4e0d4'), o.x0 + w * .18, o.x1 - w * .18, h + .34, h + .54, .24, .255, { b: 1, t: 1, l: 1, r: 1 }); }
  if (tenda) F.tenda(o.x0 - .2, o.x1 + .2, h + (insegna ? .1 : .35), tenda, 1.15);
}
function ballatoio(F, r, larg = 2, c = 0) { const a = A + c - larg / 2, b = A + c + larg / 2, m = solid('#c4bfb2'), d = 1; F.box(F.W, m, a, b, -.15, 0, 0, d, { l: 1, r: 1 }); if (r === 'pieno') { F.box(F.W, solid('#d8d2c4'), a, b, 0, 1.02, d - .1, d, { l: 1, r: 1 }); return; } if (r === 'vetro') { F.box(F.W, 'pt_steel', a, b, 1, 1.05, d - .05, d, { l: 1, r: 1 }); F.box(F.W, solid('#9fb0b3'), a + .03, b - .03, .08, .96, d - .035, d - .02, {}); return; } for (const z of [.09, 1.02]) F.box(F.W, IRON, a, b, z, z + .045, d - .045, d, { l: 1, r: 1 }); const nb = Math.round(6 * larg); for (let i = 0; i < nb; i++) F.bar(F.W, IRON, a + (i + .5) * larg / nb, d - .022, 0, 1.02, .013); }
function fianco(F, r, c = 0) { const d = 1, A = A0 + c; if (r === 'pieno') { F.box(F.W, solid('#d8d2c4'), A - .05, A + .05, -.15, 1.02, 0, d); return; } F.box(F.W, solid('#c4bfb2'), A - .02, A + .02, -.15, 0, 0, d); for (const z of [.09, 1.02]) F.box(F.W, IRON, A - .022, A + .022, z, z + .045, 0, d); for (let i = 1; i < 7; i++) F.bar(F.W, IRON, A, i / 7, 0, 1.02, .013); }
const bordo = (F, o, c, d, giu = -.3) => { const m = solid(c); for (const [a, b] of [[o.x0 - .13, o.x0], [o.x1, o.x1 + .13]]) F.box(F.W, m, a, b, giu, o.z1 + .13, 0, d, { b: 1 }); F.box(F.W, m, o.x0, o.x1, o.z1, o.z1 + .13, 0, d, { l: 1, r: 1 }); };
function serranda(F, w, h, insegna) { const o = { x0: A - w / 2, x1: A + w / 2, z0: .02, z1: h }; F.front(F.W, 'kit_serranda', o.x0, o.x1, 0, h, .05); F.box(F.W, 'pt_steel', o.x0, o.x1, 0, .09, .05, .1, { b: 1 }); bordo(F, o, '#8a857c', .18); if (insegna) { F.box(F.W, solid(insegna), o.x0 - .2, o.x1 + .2, h + .14, h + .72, 0, .22); F.box(F.W, solid('#e4e0d4'), o.x0 + w * .22, o.x1 - w * .22, h + .33, h + .52, .22, .235, { b: 1, t: 1, l: 1, r: 1 }); } }
function portone(F, w, h, c, tondo) { // portone in legno con mostra in piperno o pietra
  const x0 = A - w / 2, x1 = A + w / 2, r = w / 2, zs = tondo ? h - r : h, m = c === 'piperno' ? PIP : solid(c), t = .36; for (const k of [0, 1]) F.box(F.W, 'kit_portone', k ? A + .012 : x0, k ? x1 : A - .012, 0, zs, .02, .07, { b: 1, uv: [0, 0, 1, 1] });
  if (tondo) { arco(F, 'kit_buio', A, zs, r, .03); F.box(F.W, IRON, x0, x1, zs - .05, zs + .05, .03, .1); for (let i = 1; i < 8; i++) { const a = i / 8 * Math.PI, e = [A + Math.cos(a) * r, zs + Math.sin(a) * r], q = [-Math.sin(a) * .018, Math.cos(a) * .018]; F.quad(F.W, IRON, [[A + q[0], .06, zs + q[1]], [A - q[0], .06, zs - q[1]], [e[0] - q[0], .06, e[1] - q[1]], [e[0] + q[0], .06, e[1] + q[1]]], [[0, 0], [.1, 0], [.1, 1], [0, 1]], true); } F.ring(F.W, m, A, zs, r, r + t, 0, 180, 0, .2, 14, 1, true); F.box(F.W, m, A - .2, A + .2, h - .03, h + t + .12, 0, .3); }
  else { F.box(F.W, m, x0 - t, x1 + t, h, h + t, 0, .2); F.box(F.W, m, x0 - t - .1, x1 + t + .1, h + t, h + t + .16, 0, .34); }
  for (const [a, b] of [[x0 - t, x0], [x1, x1 + t]]) { F.box(F.W, m, a, b, -.4, zs, 0, .2, { b: 1, t: tondo ? 0 : 1 }); F.box(F.W, m, a - .05, b + .05, -.4, .55, 0, .26, { b: 1 }); if (tondo) F.box(F.W, m, a - .05, b + .05, zs - .16, zs + .02, 0, .26); }
}
const alto = (z, h, w = 1.2) => ({ x0: A - w / 2, x1: A + w / 2, z0: z, z1: z + h });

// ---- elenco dei modelli ---- nome -> funzione che lo costruisce
export const MODULI = {};
PERS.forEach((c, i) => { // palazzi tradizionali: 5 colori di persiana, pietra abbinata
  const p = PIETRA[i], porta = (st, k, r = 'ferro', panni = 0) => F => { const o = alto(0, 2.35); F.infisso(o, -.02, i * 7 + 1); mostra(F, o, k, p); persiane(F, o, c, st); F.balcone(A - 1.35, A + 1.35, 0, { r, dep: .95, c: p, panni }); }, fin = (st, k) => F => { const o = alto(.85, 1.5); F.infisso(o, -.02, i * 5 + 2); mostra(F, o, k, p); davanzale(F, o, p); persiane(F, o, c, st); };
  MODULI[`t${i}_bs`] = porta('aperta', 'semplice'); MODULI[`t${i}_bc`] = porta('aperta', 'cornice'); MODULI[`t${i}_bcc`] = porta('chiusa', 'cornice'); MODULI[`t${i}_bt`] = porta('aperta', 'timpano'); MODULI[`t${i}_bsm`] = porta('mezza', 'semplice', 'ferro', 3 + i);
  MODULI[`t${i}_fs`] = fin('aperta', 'finestra'); MODULI[`t${i}_fc`] = fin('chiusa', 'finestra'); MODULI[`t${i}_fk`] = fin('aperta', 'cornice');
});
TAPP.forEach((c, i) => { // condomini del dopoguerra
  const rc = ['#d8d2c4', '#c7b79c', '#e2ded4', '#b9bcbd'][i], b = (k, r, panni = 0) => F => { tapparella(F, alto(0, 2.3, 1.45), c, k); F.balcone(A - 1.55, A + 1.55, 0, { r, dep: 1.15, rc, mens: false, c: '#c4c0b6', panni }); };
  MODULI[`m${i}_bf`] = b(.35, 'ferro'); MODULI[`m${i}_bfc`] = b(1, 'ferro'); MODULI[`m${i}_bfp`] = b(.3, 'ferro', 9 + i); MODULI[`m${i}_bp`] = b(.25, 'pieno'); MODULI[`m${i}_bpc`] = b(.8, 'pieno');
  MODULI[`m${i}_f`] = F => { const o = alto(.9, 1.35, 1.4); tapparella(F, o, c, .3); davanzale(F, o, '#c4c0b6'); }; MODULI[`m${i}_fc`] = F => { const o = alto(.9, 1.35, 1.4); tapparella(F, o, c, .9); davanzale(F, o, '#c4c0b6'); };
});
[['#33363a', '#7a2a28'], ['#d9d9d6', '#2c4a72'], ['#6b4a32', '#d8d4c8'], ['#8f9396', '#3b3b3d'], ['#33363a', '#2f6a4a'], ['#d9d9d6', '#c08a2c']].forEach(([f, s], i) => { MODULI[`g_v${i}`] = F => vetrina(F, 2.3, 2.6, f, s, null, i); });
MODULI.g_vt0 = F => vetrina(F, 2.3, 2.6, '#33363a', null, '#a8483c', 7); MODULI.g_vt1 = F => vetrina(F, 2.3, 2.6, '#d9d9d6', null, '#3f6350', 8); MODULI.g_vl = F => vetrina(F, 3.2, 2.6, '#33363a', '#d8d4c8', null, 9);
MODULI.g_s0 = F => serranda(F, 2.3, 2.6, null); MODULI.g_s1 = F => serranda(F, 2.3, 2.6, '#7b7466'); MODULI.g_s2 = F => serranda(F, 2.3, 2.6, '#3b4a63'); MODULI.g_box = F => serranda(F, 2.6, 2.4, null);
MODULI.g_p0 = F => portone(F, 2.3, 3.15, 'piperno', true); MODULI.g_p1 = F => portone(F, 2.1, 3, '#b8ad98', true); MODULI.g_p2 = F => portone(F, 1.9, 2.75, 'piperno', false); MODULI.g_p3 = F => portone(F, 1.6, 2.5, '#c9c2b2', false);
MODULI.g_porta = F => { const o = { x0: A - .5, x1: A + .5, z0: 0, z1: 2.25 }; F.box(F.W, 'kit_portone', o.x0, o.x1, 0, 2.25, .02, .06, { b: 1, uv: [0, 0, .5, 1] }); bordo(F, o, '#a9a59b', .14); };
MODULI.g_basso = F => { const o = { x0: A - .6, x1: A + .6, z0: 0, z1: 2.4 }; F.infisso(o, -.02, 4, '#6b4a32'); bordo(F, o, '#8a857c', .16); persiane(F, { ...o, z0: .05, z1: 2.3 }, '#5a3d28', 'aperta'); };
MODULI.g_fin = F => { const o = alto(1.25, 1.2, 1); F.infisso(o, -.02, 3); mostra(F, o, 'finestra', '#a9a59b'); F.grata(o, .15); };
// ---- pezzi per le facciate lette dalle foto ----
PERS.forEach((c, i) => { // portafinestra senza balcone proprio (sta su un balcone lungo), finestrella
  const p = PIETRA[i]; MODULI[`t${i}_p`] = F => { const o = alto(0, 2.35); F.infisso(o, -.02, i * 7 + 3); mostra(F, o, 'semplice', p); persiane(F, o, c, i % 2 ? 'mezza' : 'aperta'); };
  MODULI[`t${i}_q`] = F => { const o = alto(1.1, .85, .7); F.infisso(o, -.02, i * 3); mostra(F, o, 'finestra', p); };
  MODULI[`t${i}_n`] = F => { const o = alto(.85, 1.5); F.infisso(o, -.02, i * 5 + 4); mostra(F, o, 'finestra', p); davanzale(F, o, p); }; // senza persiane
  MODULI[`t${i}_bn`] = F => { const o = alto(0, 2.35); F.infisso(o, -.02, i * 7 + 5); mostra(F, o, 'cornice', p); F.balcone(A - 1.35, A + 1.35, 0, { r: 'ferro', dep: .95, c: p }); };
});
TAPP.forEach((c, i) => {
  MODULI[`m${i}_p`] = F => tapparella(F, alto(0, 2.3, 1.45), c, [.35, .7, .2, 1][i]); MODULI[`m${i}_q`] = F => { const o = alto(1.1, .85, .75); F.infisso(o, -.02, i); bordo(F, { ...o, z0: 1.1 }, '#c4c0b6', .08, 1.0); };
  MODULI[`m${i}_w`] = F => { const o = alto(.9, 1.35, 2.3); tapparella(F, o, c, .35); F.box(F.W, solid('#c4c0b6'), A - .03, A + .03, o.z0, o.z1, .02, .1); davanzale(F, o, '#c4c0b6'); };
});
// balcone lungo: tratti da 2 m affiancati, piu' i due fianchi
MODULI.bl_f = F => ballatoio(F, 'ferro'); MODULI.bl_p = F => ballatoio(F, 'pieno'); MODULI.bl_v = F => ballatoio(F, 'vetro'); MODULI.bl_f4 = F => ballatoio(F, 'ferro', 4); MODULI.bl_p4 = F => ballatoio(F, 'pieno', 4); MODULI.bl_v4 = F => ballatoio(F, 'vetro', 4);
MODULI.bl_l = F => fianco(F, 'ferro'); MODULI.bl_lp = F => fianco(F, 'pieno');
// porta e tratto di balcone in un pezzo solo: i = inizio (fianco a sinistra), c = mezzo, f = fine, u = unico
for (const [pre, n, ringhiere] of [['m', TAPP.length, { f: 'ferro', p: 'pieno', v: 'vetro' }], ['t', PERS.length, { f: 'ferro' }]]) for (let i = 0; i < n; i++) for (const [k, r] of Object.entries(ringhiere)) for (const [q, a, b] of [['i', -1.5, 2.01], ['c', -2.01, 2.01], ['f', -2.01, 1.5], ['u', -1.5, 1.5]]) MODULI[`${pre}${i}_l${k}${q}`] = F => { MODULI[`${pre}${i}_p`](F); ballatoio(F, r, b - a, (a + b) / 2); if (/[iu]/.test(q)) fianco(F, r, a); if (/[fu]/.test(q)) fianco(F, r, b); };
MODULI.corn_m4 = F => { const m = solid('#cfc8b8'); for (let i = 0; i < 16; i++) { const x = A - 4.5 + i * .6; F.box(F.W, m, x - .09, x + .09, .02, .42, 0, .5, { t: 1 }); F.box(F.W, m, x - .09, x + .09, -.12, .02, 0, .26, { t: 1 }); } F.box(F.W, m, A - 4.81, A + 4.81, .3, .42, 0, .2, { t: 1, l: 1, r: 1 }); };
MODULI.corn_m2 = F => { const m = solid('#cfc8b8'); for (let i = 0; i < 8; i++) { const x = A - 2.1 + i * .6; F.box(F.W, m, x - .09, x + .09, .02, .42, 0, .5, { t: 1 }); F.box(F.W, m, x - .09, x + .09, -.12, .02, 0, .26, { t: 1 }); } F.box(F.W, m, A - 2.41, A + 2.41, .3, .42, 0, .2, { t: 1, l: 1, r: 1 }); };
MODULI.corn_m = F => { const m = solid('#cfc8b8'); for (let i = 0; i < 4; i++) { const x = A - .9 + i * .6; F.box(F.W, m, x - .09, x + .09, .02, .42, 0, .5, { t: 1 }); F.box(F.W, m, x - .09, x + .09, -.12, .02, 0, .26, { t: 1 }); } F.box(F.W, m, A - 1.21, A + 1.21, .3, .42, 0, .2, { t: 1, l: 1, r: 1 }); };
const pluviale = (F, h) => { F.bar(F.W, solid('#8d8478'), A, .1, 0, h, .055); for (let z = .5; z < h - .3; z += 1.7) F.box(F.W, IRON, A - .08, A + .08, z, z + .04, 0, .17, { b: 1 }); };
MODULI.pluv = F => pluviale(F, 3.05); MODULI.pluv6 = F => pluviale(F, 6.1); MODULI.pluv12 = F => pluviale(F, 12.2); MODULI.pluv24 = F => pluviale(F, 24.4);
MODULI.contatori = F => { F.box(F.W, solid('#b9b7ae'), A - .4, A + .4, .7, 1.35, 0, .09); F.box(F.W, solid('#8f8d86'), A - .02, A + .02, .74, 1.31, .09, .1, { l: 1, r: 1, t: 1, b: 1 }); };
MODULI.g_arco = F => { F.front(F.W, 'kit_vetro', A - 1.5, A + 1.5, .5, 2.3, .02, [0, 0, 2, 1]); F.box(F.W, solid('#5a4634'), A - 1.5, A + 1.5, 0, .5, 0, .05, { t: 1 }); for (const x of [A - 1.46, A - .5, A + .5, A + 1.46]) F.box(F.W, solid('#4a3a2c'), x - .05, x + .05, 0, 2.3, 0, .08); F.box(F.W, solid('#4a3a2c'), A - 1.5, A + 1.5, 2.24, 2.36, 0, .1, { t: 1, b: 1 }); arco(F, 'kit_buio', A, 2.3, 1.5, .02); F.ring(F.W, PIP, A, 2.3, 1.5, 1.85, 0, 180, 0, .2, 14, 1, true); for (const [a, b] of [[A - 1.85, A - 1.5], [A + 1.5, A + 1.85]]) F.box(F.W, PIP, a, b, -.4, 2.3, 0, .2, { b: 1 }); };
MODULI.clima = F => F.condizionatore(A, 0); MODULI.parabola = F => { F.ring(F.D, solid('#c9ccd0'), A, .3, 0, .38, 0, 360, .35, .4, 12, 1, false); F.bar(F.D, IRON, A, .2, -.1, .3, .03); };
// tetti (z = 0 sul solaio, visibili da ogni lato)
const giro = (F, m, r, z0, z1, r1 = r, n = 12) => F.cilindro(F.W, m, A, 0, z0, z1, r, r1, n), tappo = (F, m, r, z) => F.W.mesh.tris(m, Array.from({ length: 12 }, (_, i) => F.at(F.W, A + Math.cos(i / 6 * Math.PI) * r, Math.sin(-i / 6 * Math.PI) * r, z)), Array.from({ length: 10 }, (_, i) => [0, i + 1, i + 2]), [0, 0, 1], p => [p[0], p[1]]);
MODULI.t_cisterna = F => { giro(F, solid('#8f9294'), .55, .25, 1.55); tappo(F, solid('#8f9294'), .55, 1.55); for (const x of [-.4, .4]) F.box(F.W, IRON, A + x - .04, A + x + .04, 0, .25, -.4, .4); };
MODULI.t_cisternab = F => { giro(F, solid('#3f5f8c'), .5, .1, 1.2, .5); giro(F, solid('#3f5f8c'), .5, 1.2, 1.38, .22); tappo(F, solid('#33507a'), .22, 1.38); };
MODULI.t_antenna = F => { F.bar(F.W, 'pt_steel', A, 0, 0, 3.4, .028); for (const [z, w] of [[3.3, .5], [3.05, .7], [2.7, .9]]) F.box(F.W, 'pt_steel', A - w, A + w, z, z + .02, -.01, .01); for (let i = 0; i < 6; i++) F.box(F.W, 'pt_steel', A - .8 + i * .32, A - .785 + i * .32, 2.7, 2.72, -.35, .35); };
MODULI.t_clima = F => { F.box(F.W, 'kit_clima', A - .55, A + .55, .15, 1.05, -.25, .25, { uv: [0, 0, 1, 1] }); F.box(F.W, IRON, A - .5, A + .5, 0, .15, -.2, .2); };
MODULI.t_camino = F => { F.box(F.W, solid('#b08a72'), A - .35, A + .35, 0, 1.5, -.3, .3); F.box(F.W, solid('#8a857c'), A - .45, A + .45, 1.5, 1.62, -.4, .4); };
export const TETTO = ['t_cisterna', 't_cisternab', 't_antenna', 't_antenna', 't_clima', 't_camino'];

// ---- alberi ---- chioma di ciuffi con foglie ritagliate; origine alla base, altezza 1 (si scala)
export const ALBERI = { latifoglia: 4, pino: 3, palma: 2 };
function chioma(kind, v) { // -> mesh vicina e lontana
  const N = new Mesh(), R = s => hash(v * 7919 + s * 31 + kind.length * 1013), tronco = (r0, r1, h, n) => { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; N.quad('pt_bark', [[r0 * Math.cos(a), r0 * Math.sin(a), -.05], [r0 * Math.cos(b), r0 * Math.sin(b), -.05], [r1 * Math.cos(b), r1 * Math.sin(b), h], [r1 * Math.cos(a), r1 * Math.sin(a), h]], [[i / n, 0], [(i + 1) / n, 0], [(i + 1) / n, 4], [i / n, 4]]); } };
  const ciuffo = (M, x, y, z, s, k, c, up = 0) => { const a = R(k) * 6.283, t = (R(k + 1) - .5) * 1.5, u = [Math.cos(a), Math.sin(a), 0], w = [-Math.sin(a) * Math.sin(t), Math.cos(a) * Math.sin(t), Math.cos(t)], n0 = [x - c[0], y - c[1], z - c[2] + up], l = Math.hypot(...n0) || 1, n = n0.map(q => q / l), q = Math.floor(R(k + 2) * 4), m = M.part(kind === 'pino' ? 'pt_fronda_pino' : 'pt_fronda'), b = m.v.length / 3, U = (q % 2) / 2, V = (q >> 1) / 2; // normali a raggiera: la chioma si illumina come un volume
    for (const [p, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m.v.push(x + (u[0] * p + w[0] * r) * s, y + (u[1] * p + w[1] * r) * s, z + (u[2] * p + w[2] * r) * s); m.n.push(...n); m.t.push(U + (p + 1) / 4, V + (r + 1) / 4); } m.i.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); };
  const F = new Mesh(); if (kind === 'latifoglia') { tronco(.028, .018, .45, 6); const c = [0, 0, .66]; for (let i = 0; i < 46; i++) { const a = R(i * 5) * 6.283, p = Math.acos(1 - 2 * R(i * 5 + 1)), r = .2 + .1 * R(i * 5 + 2), x = r * 1.12 * Math.sin(p) * Math.cos(a), y = r * 1.12 * Math.sin(p) * Math.sin(a), z = c[2] + r * 1.05 * Math.cos(p); ciuffo(N, x, y, z, .125 + .05 * R(i * 5 + 3), i * 9, c, .12); if (i < 9) ciuffo(F, x * .7, y * .7, c[2] + (z - c[2]) * .7, .25, i * 9, c, .12); } }
  else if (kind === 'pino') { tronco(.022, .014, .8, 6); const c = [0, 0, .72]; for (let i = 0; i < 40; i++) { const a = R(i * 5) * 6.283, r = Math.sqrt(R(i * 5 + 1)) * .33, z = .86 + .1 * (1 - (r / .33) ** 2) - .05 * R(i * 5 + 2); ciuffo(N, r * Math.cos(a), r * Math.sin(a), z, .1 + .04 * R(i * 5 + 3), i * 9, c, .3); if (i < 9) ciuffo(F, r * .8 * Math.cos(a), r * .8 * Math.sin(a), z, .2, i * 9, c, .3); } for (let i = 0; i < 4; i++) { const a = i * 1.571 + R(i + 300); N.quad('pt_bark', [[0, 0, .6], [.012, 0, .6], [.2 * Math.cos(a), .2 * Math.sin(a), .84], [.2 * Math.cos(a) - .01, .2 * Math.sin(a), .84]], [[0, 0], [.1, 0], [.1, 1], [0, 1]], true); } }
  else { tronco(.03, .022, .84, 7); for (let i = 0; i < 13; i++) { const a = i / 13 * 6.283 + R(i) * .3, c = Math.cos(a), s = Math.sin(a), up = .5 * R(i + 40), P = [[.01, .85], [.15, .93 + up * .1], [.29, .87 + up * .12], [.38, .72 + up * .16]]; for (let k = 1; k < P.length; k++) { const w0 = [.01, .05, .055, .012][k - 1], w1 = [.01, .05, .055, .012][k], [r0, z0] = P[k - 1], [r1, z1] = P[k]; for (const M of i % 2 ? [N] : [N, F]) M.quad('pt_leaf', [[c * r0 - s * w0, s * r0 + c * w0, z0], [c * r0 + s * w0, s * r0 - c * w0, z0], [c * r1 + s * w1, s * r1 - c * w1, z1], [c * r1 - s * w1, s * r1 + c * w1, z1]], [[0, k], [.3, k], [.3, k + 1], [0, k + 1]], true); } } }
  if (kind !== 'palma') { for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283, b = (i + 1) / 4 * 6.283, r = .022, h = kind === 'pino' ? .8 : .45; F.quad('pt_bark', [[r * Math.cos(a), r * Math.sin(a), -.05], [r * Math.cos(b), r * Math.sin(b), -.05], [r * Math.cos(b), r * Math.sin(b), h], [r * Math.cos(a), r * Math.sin(a), h]], [[0, 0], [1, 0], [1, 4], [0, 4]]); } }
  return { N, F };
}

// ---- immagine dei pezzi ----
export function leggiPng(f) { const b = fs.readFileSync(f), w = b.readUInt32BE(16), h = b.readUInt32BE(20), c = { 0: 1, 2: 3 }[b[25]]; let p = 8; const z = []; while (p < b.length) { const l = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') z.push(b.subarray(p + 8, p + 8 + l)); p += 12 + l; } const d = zlib.inflateSync(Buffer.concat(z)), o = new Uint8Array(w * h * c); for (let y = 0; y < h; y++) o.set(d.subarray(y * (w * c + 1) + 1, (y + 1) * (w * c + 1)), y * w * c); return { w, h, c, d: o }; }

function ritratto(mesh, tex) { // vista frontale ortografica: due strati (a filo muro, sporgente)
  const S = 3, q = PXM * S; let x0 = 9, x1 = -9, z0 = 99, z1 = -99, dm = 0; for (const g of mesh.g.values()) for (let i = 0; i < g.v.length; i += 3) { x0 = Math.min(x0, g.v[i]); x1 = Math.max(x1, g.v[i]); z0 = Math.min(z0, g.v[i + 2]); z1 = Math.max(z1, g.v[i + 2]); dm = Math.max(dm, -g.v[i + 1]); }
  z0 = Math.max(z0, -.65); x0 -= .02; x1 += .02; z1 += .02; const w = Math.ceil((x1 - x0) * PXM), h = Math.ceil((z1 - z0) * PXM), W = w * S, HH = h * S, L = [0, 1].map(() => ({ c: new Float32Array(W * HH * 3), d: new Float32Array(W * HH).fill(-9) }));
  for (const [key, g] of mesh.g) { const T = tex(key.split('|')[0]); for (let i = 0; i < g.i.length; i += 3) {
    const V = [0, 1, 2].map(e => g.i[i + e]), P = V.map(v => [(g.v[v * 3] - x0) * q, (g.v[v * 3 + 2] - z0) * q, -g.v[v * 3 + 1], g.t[v * 2], g.t[v * 2 + 1]]), ny = -g.n[V[0] * 3 + 1], nz = g.n[V[0] * 3 + 2], ar = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]); if (Math.abs(ar) < 1e-6 || ar < 0) continue; const k = clamp((.7 + .3 * (ny * .6 + nz * .8)) / .88, .5, 1.12);
    for (let y = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))); y <= Math.min(HH - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))); x <= Math.min(W - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0]))); x++) {
      const px = x + .5, py = y + .5, b = ((px - P[0][0]) * (P[2][1] - P[0][1]) - (py - P[0][1]) * (P[2][0] - P[0][0])) / ar, c = ((P[1][0] - P[0][0]) * (py - P[0][1]) - (P[1][1] - P[0][1]) * (px - P[0][0])) / ar, a = 1 - b - c; if (a < 0 || b < 0 || c < 0) continue;
      const d = a * P[0][2] + b * P[1][2] + c * P[2][2], l = L[d < .36 ? 0 : 1], o = y * W + x; if (d <= l.d[o]) continue; l.d[o] = d; let R = [128, 128, 128]; if (T) { const u = a * P[0][3] + b * P[1][3] + c * P[2][3], v = a * P[0][4] + b * P[1][4] + c * P[2][4], X = Math.floor((u - Math.floor(u)) * T.w) % T.w, Y = Math.floor((1 - (v - Math.floor(v))) * T.h) % T.h, t = (Y * T.w + X) * T.c; R = [T.d[t], T.d[t + (T.c > 1 ? 1 : 0)], T.d[t + (T.c > 1 ? 2 : 0)]]; } for (let e = 0; e < 3; e++) l.c[o * 3 + e] = R[e] * k;
    } } }
  const out = L.map(l => { const c = new Uint8Array(w * h * 3), al = new Uint8Array(w * h); let any = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 0, 0]; let n = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = ((h - 1 - y) * S + j) * W + x * S + i; if (l.d[o] > -9) { n++; for (let e = 0; e < 3; e++) s[e] += l.c[o * 3 + e]; } } const o = y * w + x; al[o] = 255 * n / S / S; if (n) { any++; for (let e = 0; e < 3; e++) c[o * 3 + e] = s[e] / n; } } return any > 6 ? { c, al } : null; });
  return { x0, x1, z0, z1, w, h, dm, strati: out };
}

// Ciuffi di foglie e di aghi: 2 x 2 varianti, con ritaglio
function fronde(root, url, mats) {
  const N = 512, h = N / 2; for (const [nome, pino] of [['pt_fronda', 0], ['pt_fronda_pino', 1]]) {
    const c = new Uint8Array(N * N * 3), a = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) c.set(pino ? [58, 78, 44] : [74, 92, 46], i * 3);
    for (let q = 0; q < 4; q++) { const ox = (q % 2) * h, oy = (q >> 1) * h, R = k => hash(q * 104729 + k * 31 + pino * 7), n = pino ? 420 : 330; for (let i = 0; i < n; i++) {
      const t = R(i * 9) * 6.283, r = Math.sqrt(R(i * 9 + 1)) * h * .4, x = h / 2 + r * Math.cos(t), y = h / 2 + r * Math.sin(t), g = pino ? t + (R(i * 9 + 2) - .5) * 1.4 : R(i * 9 + 2) * 6.283, l = pino ? 20 + 12 * R(i * 9 + 3) : 8 + 7 * R(i * 9 + 3), w = pino ? 1.5 : l * .46, k = .62 + .62 * R(i * 9 + 4) * (.55 + .45 * i / n), col = (pino ? [62, 84, 46] : [84 + 26 * R(i * 9 + 5), 104, 48]).map(v => v * k), ca = Math.cos(g), sa = Math.sin(g), m = Math.ceil(l + 1);
      for (let j = -m; j <= m; j++) for (let e = -m; e <= m; e++) { const u = e * ca + j * sa, v = -e * sa + j * ca; if ((u / l) ** 2 + (v / w) ** 2 > 1) continue; const X = Math.round(x + e), Y = Math.round(y + j); if (X < 2 || Y < 2 || X > h - 3 || Y > h - 3) continue; const o = (oy + Y) * N + ox + X; a[o] = 255; const s = Math.abs(v) < w * .12 ? 1.16 : 1; c[o * 3] = clamp(col[0] * s, 0, 255); c[o * 3 + 1] = clamp(col[1] * s, 0, 255); c[o * 3 + 2] = clamp(col[2] * s, 0, 255); }
    } }
    const fc = `art/shapes/moduli/${nome}_b.color.png`, fo = `art/shapes/moduli/${nome}_o.data.png`; write(path.join(root, fc), png(N, N, 3, c)); write(path.join(root, fo), png(N, N, 1, a));
    mats[nome] = { name: nome, mapTo: nome, class: 'Material', version: 1.5, Stages: [{ baseColorMap: url(fc), opacityMap: url(fo), metallicFactor: 0, roughnessFactor: .95 }, {}, {}, {}], activeLayers: 1, alphaTest: true, alphaRef: 110, annotation: 'NATURE' };
  }
}

// Costruisce tutti i modelli e l'atlante. materiali: nome -> voce del materiale con la texture in `root`
export function costruisciModuli({ root, url, materiali, usati, tipi }) {
  const forme = {}, M0 = {}; for (const [n, fn] of Object.entries(MODULI)) { if (tipi && !tipi.has(n)) continue; const m = { mesh: new Mesh(), ox: A, oy: 0 }, F = new Facade(m, m, [0, 0], [2 * A, 0], () => 0); fn(F); M0[n] = m.mesh; }
  const mats = materiali([...usati].sort()), cache = new Map(), tex = n => { if (!cache.has(n)) { const u = mats[n]?.Stages[0].baseColorMap; cache.set(n, u ? leggiPng(path.join(root, u.replace(/^\/levels\/[^/]+\//, ''))) : null); } return cache.get(n); };
  const foto = Object.entries(M0).map(([n, m]) => ({ n, ...ritratto(m, tex) })), W = 2048, celle = []; for (const f of foto) f.strati.forEach((s, i) => { if (s) celle.push({ f, i, s, w: f.w + 4, h: f.h + 4 }); }); celle.sort((a, b) => b.h - a.h); let x = 12, y = 0, hr = 12; for (const c of celle) { if (x + c.w > W) { x = 0; y += hr; hr = 0; } c.x = x; c.y = y; x += c.w; hr = Math.max(hr, c.h); } const Ht = 2 ** Math.ceil(Math.log2(y + hr)), rgb = new Uint8Array(W * Ht * 3), al = new Uint8Array(W * Ht);
  for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { const o = j * W + i; al[o] = 255; rgb.set([176, 170, 158], o * 3); } // angolo pieno color pietra: solette
  for (const c of celle) for (let j = 0; j < c.f.h; j++) for (let i = 0; i < c.f.w; i++) { const s = j * c.f.w + i, o = (c.y + 2 + j) * W + c.x + 2 + i; al[o] = c.s.al[s]; for (let e = 0; e < 3; e++) rgb[o * 3 + e] = c.s.c[s * 3 + e]; }
  { let f = []; const on = al.map(v => +(v > 0)); for (let o = 0; o < on.length; o++) if (on[o]) f.push(o); for (let r = 0; r < 6; r++) { const nx = []; for (const o of f) for (const w of [o - 1, o + 1, o - W, o + W]) if (w >= 0 && w < on.length && !on[w]) { on[w] = 1; rgb.copyWithin(w * 3, o * 3, o * 3 + 3); nx.push(w); } f = nx; } } // il colore prosegue sotto il trasparente: niente aloni scuri
  const dir = 'art/shapes/moduli/', fc = dir + 'moduli_b.color.png', fo = dir + 'moduli_o.data.png'; write(path.join(root, fc), png(W, Ht, 3, rgb)); write(path.join(root, fo), png(W, Ht, 1, al));
  mats.pt_moduli = { name: 'pt_moduli', mapTo: 'pt_moduli', class: 'Material', version: 1.5, Stages: [{ baseColorMap: url(fc), opacityMap: url(fo), metallicFactor: 0, roughnessFactor: .8 }, {}, {}, {}], activeLayers: 1, alphaTest: true, alphaRef: 96, castShadows: false, annotation: 'BUILDINGS' };
  for (const f of foto) { // lastre lontane
    const F = new Mesh(), uv = (c, a, b, z0, z1) => { const U = v => (c.x + 2 + (v - f.x0) * PXM) / W, V = v => 1 - (c.y + 2 + f.h - (v - f.z0) * PXM) / Ht; return [[U(a), V(z0)], [U(b), V(z0)], [U(b), V(z1)], [U(a), V(z1)]]; }, st = [[.001, 1 - 6 / Ht], [.004, 1 - 6 / Ht], [.004, 1 - 2 / Ht], [.001, 1 - 2 / Ht]], q = (P, t, two) => F.quad('pt_moduli', P.map(([x, d, z]) => [x, -d, z]), t, two), tetto = f.n.startsWith('t_');
    for (const c of celle) if (c.f === f) {
      const { x0, x1, z0, z1 } = f; if (c.i === 0) { q([[x0, .1, z0], [x1, .1, z0], [x1, .1, z1], [x0, .1, z1]], uv(c, x0, x1, z0, z1), tetto); if (tetto) q([[0, x0, z0], [0, x1, z0], [0, x1, z1], [0, x0, z1]], uv(c, x0, x1, z0, z1), true); continue; }
      const d = f.dm - .02, bal = /_b|^bl_|_l[fpv][icfu]$/.test(f.n), lo = bal ? -.3 : z0, hi = bal ? Math.min(1.1, z1) : z1; q([[x0, d, lo], [x1, d, lo], [x1, d, hi], [x0, d, hi]], uv(c, x0, x1, lo, hi)); if (!bal) continue; const w = Math.min(d, (x1 - x0) / 2);
      q([[x0 + .02, .1, lo], [x0 + .02, d, lo], [x0 + .02, d, hi], [x0 + .02, .1, hi]], uv(c, x0, x0 + w, lo, hi), true); q([[x1 - .02, d, lo], [x1 - .02, .1, lo], [x1 - .02, .1, hi], [x1 - .02, d, hi]], uv(c, x1 - w, x1, lo, hi), true); q([[x0, 0, -.01], [x1, 0, -.01], [x1, d, -.01], [x0, d, -.01]].reverse(), st); q([[x0, 0, -.15], [x1, 0, -.15], [x1, d, -.15], [x0, d, -.15]], st);
    }
    forme[f.n] = { vicino: M0[f.n], lontano: F };
  }
  fronde(root, url, mats); for (const [k, n] of Object.entries(ALBERI)) for (let v = 0; v < n; v++) { const { N, F } = chioma(k, v); forme[`a_${k}${v}`] = { vicino: N, lontano: F, albero: 1 }; }
  let t0 = 0, t1 = 0; const tri = m => [...m.g.values()].reduce((s, g) => s + g.i.length / 3, 0); for (const [n, f] of Object.entries(forme)) { f.tri = [tri(f.vicino), tri(f.lontano)]; t0 += f.tri[0]; t1 += f.tri[1]; const [a, b] = f.albero ? [60, 5] : /^pluv/.test(n) ? [110, 30] : [VICINO, LONTANO]; write(path.join(root, dir, n + '.dae'), Mesh.livelli([[f.vicino, a], [f.lontano, b]])); }
  const dati = {}; for (const n of Object.keys(forme)) dati[n] = { name: n, internalName: n, class: 'TSForestItemData', shapeFile: url(`${dir}${n}.dae`), collidable: false, radius: 1, windScale: 0, annotation: n.startsWith('a_') ? 'NATURE' : 'BUILDINGS' };
  return { forme, mats, dati, info: `${Object.keys(forme).length} modelli, in media ${(t0 / Object.keys(forme).length) | 0} triangoli da vicino e ${(t1 / Object.keys(forme).length) | 0} da lontano, atlante ${W}x${Ht}` };
}

// Riga del file forest4: u = direzione del muro (o angolo per gli alberi)
export const riga = (type, x, y, z, u, s = 1) => `{"type":"${type}","pos":[${+x.toFixed(3)},${+y.toFixed(3)},${+z.toFixed(3)}],"rotationMatrix":[${+u[0].toFixed(5)},${+u[1].toFixed(5)},0,${+(-u[1]).toFixed(5)},${+u[0].toFixed(5)},0,0,0,1],"scale":${+s.toFixed(3)}}`;
