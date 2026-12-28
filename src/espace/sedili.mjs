// Sedili singoli della Espace III: seduta e schienale con fianchetti, cuciture, guscio in plastica, poggiatesta su due aste, bracciolo, guide e leve rosse.
import { add, cerchio, condotto, Pezzi, scatola } from './costruttore.mjs';
import { cil, dolce, foglio, gX, lastra, manicotto, mix, posa, serie, solido, terna, tondo } from './solidi.mjs';

const pieno = (x, e) => Math.max(0, 1 - Math.abs(x) ** e) ** (1 / 2.6); // bordo tondo: 1 al centro, 0 sul contorno
const spalla = (t, a) => t <= a ? 1 : .55 + .45 * Math.sqrt(Math.max(0, 1 - ((t - a) / (1 - a)) ** 2.2)); // angoli tondi in cima
// imbottitura: u in [-1, 1] di traverso, t in [0, 1] per il lungo; h(u, t) = spessore davanti, d = spessore dietro. F porta (x, lungo, spessore) nel modello
export function imbottitura(Z, nome, { L, H, h, d = .02, F, bordo = .58, mat = ['tessuto', 'tessuto_lato'], cuci = [], nt = 26, eu = 7, et = 12, uv = 4 }) {
  const T = serie(0, 1, nt).map(t => .5 - .5 * Math.cos(Math.PI * t)).map((t, i) => mix(t, i / nt, .45)), U = [-1, -.985, -.95, -.9, -.82, -.72, -.64, -bordo - .012, -bordo], C = serie(-bordo, bordo, 10), solco = (x, c, w) => Math.max(0, 1 - Math.abs(x - c) / w);
  const P = (u, t) => { const g = Math.max(0, ...cuci.map(c => solco(t, c, .018))) * (Math.abs(u) < bordo ? 1 : 0) + solco(Math.abs(u), bordo, .03); return F([L(t) * u, H * t, h(u, t) * pieno(u, eu) * pieno(2 * t - 1, et) - .0055 * g]); }, da = F([0, H / 2, 2]);
  const G = X => T.map(t => X.map(u => P(u, t))), mq = l => (p, a, b) => [a * l * uv, b * H * uv], m = mq(L(.4) * 2); foglio(Z, nome, mat[0], G(C), { da, uv: mq(L(.4) * bordo * 2) }); foglio(Z, nome, mat[1], G(U), { da, uv: mq(.2) }); foglio(Z, nome, mat[1], G(U.map(u => -u).reverse()), { da, uv: mq(.2) });
  const D = (u, t) => F([L(t) * u, H * t, -d * pieno(u, eu) * pieno(2 * t - 1, et)]); foglio(Z, nome, mat[1], serie(0, 1, 12).map(t => [-1, -.97, -.88, -.6, 0, .6, .88, .97, 1].map(u => D(u, t))), { da: F([0, H / 2, -2]), uv: m });
}
// nome della maglia; origine sul pavimento sotto il centro della seduta, davanti = y negativa
export function sedile(nome, { lato = 0, largo = 1 } = {}) { // lato: da che parte sta il bracciolo (+1 sinistra, -1 destra, 0 nessuno)
  const Z = new Pezzi(), a = .24, sa = Math.sin(a), ca = Math.cos(a), w = largo, zs = .275;
  // seduta: leggermente inclinata all'indietro
  const inc = -.07, FS = p => add([0, -.285, zs], gX(inc)([p[0], p[1], p[2]])); imbottitura(Z, nome, { L: t => (.252 - .012 * dolce(t, .75, 1)) * w, H: .53, F: FS, d: .045, cuci: [.42], h: (u, t) => .105 + .04 * dolce(Math.abs(u), .5, .85) * dolce(t, 0, .25) + .022 * dolce(t, .3, 0) - .012 * Math.exp(-(((t - .62) / .25) ** 2)) });
  // schienale
  const B = p => [p[0], .19 + p[1] * sa - p[2] * ca, zs + .06 + p[1] * ca + p[2] * sa], LB = t => (.235 + .018 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - .035 * dolce(t, .72, 1.02)) * w * spalla(t, .84); imbottitura(Z, nome, { L: LB, H: .66, F: B, d: .05, cuci: [.7], h: (u, t) => .06 + .052 * dolce(Math.abs(u), .5, .88) * (1 - .55 * dolce(t, .65, .95)) + .022 * Math.exp(-(((t - .28) / .2) ** 2)) });
  // guscio posteriore: piastra liscia con cornice incavata
  { const Q = (k, h) => tondo(.36 * w * k, .47 * k, .05 * k, 5).map(([x, y]) => B([x, .31 + y, -.05 - h])); solido(Z, nome, 'plastica_int', [Q(1.04, -.01), Q(1.04, .004), Q(1, .012), Q(.93, .013), Q(.915, .0085), Q(.2, .0085)]); }
  // poggiatesta
  for (const s of [-1, 1]) cil(Z, nome, 'cromo', B([s * .062, .62, .012]), B([s * .062, .73, .012]), .0058, 10); imbottitura(Z, nome, { L: t => (.142 - .014 * dolce(t, .5, 1)) * Math.min(1, w + .04) * spalla(t, .6) * spalla(1 - t, .75), H: .165, F: p => B([p[0], .705 + p[1], p[2] + .008]), d: .042, eu: 5, et: 5, nt: 14, bordo: .7, h: (u, t) => .058 + .012 * Math.sin(Math.PI * t) }); for (const s of [-1, 1]) cil(Z, nome, 'plastica_scura', B([s * .062, .645, .012]), B([s * .062, .668, .012]), .012, 12);
  // carenatura sotto la seduta, guide, zampe con le leve rosse
  { const C = (l, y0, y1, z) => tondo(l, y1 - y0, .04, 4).map(([x, y]) => [x, y + (y0 + y1) / 2, z]); solido(Z, nome, 'plastica_scura', [C(.4 * w, -.2, .19, .13), C(.46 * w, -.25, .225, .2), C(.475 * w, -.27, .23, .245), C(.47 * w, -.265, .225, .262)]); }
  for (const s of [-1, 1]) { const x = s * .175 * w; scatola(Z, nome, 'metallo', [x, -.01, .032], [.034, .47, .03], .004); for (const y of [-.2, .18]) { solido(Z, nome, 'alluminio', [[.05, .028], [.042, .07], [.034, .135]].map(([l, z]) => tondo(l, l * 1.25, .008, 2).map(([p, q]) => [x + p, y + q, z]))); scatola(Z, nome, 'metallo', [x, y, .012], [.045, .075, .02], .004); } manicotto(Z, nome, 'rosso_plastica', [[x - .016, .215, .1], [x - .012, .238, .068], [x + .012, .238, .068], [x + .016, .215, .1]], .0055, { k: 6, fasc: false }); }
  cil(Z, nome, 'rosso_plastica', [-.06, -.262, .21], [.06, -.262, .21], .009, 10); // maniglia per lo scorrimento
  // pomello dell'inclinazione, attacco e fibbia della cintura
  if (lato) { const s = -lato; condotto(Z, nome, 'plastica_int', [[s * .232, .17, .3], [s * .262, .17, .3]], cerchio(.036, 20)); for (let i = 0; i < 10; i++) { const q = i / 10 * 6.283; scatola(Z, nome, 'plastica_int', [s * .25, .17 + .036 * Math.cos(q), .3 + .036 * Math.sin(q)], [.02, .007, .007], .002); } }
  { const s = lato || 1; manicotto(Z, nome, 'plastica_scura', [[s * .235, .13, .24], [s * .252, .1, .31], [s * .256, .085, .37]], .009, { k: 6, fasc: false }); scatola(Z, nome, 'plastica_scura', [s * .257, .078, .405], [.022, .036, .062], .005, gX(.2)); scatola(Z, nome, 'rosso_plastica', [s * .257, .072, .437], [.013, .024, .006], .002, gX(.2)); }
  if (lato) { // bracciolo: perno sullo schienale, cuscino allungato in avanti
    const x = lato * .297, G = serie(0, 1, 12).map(t => { const y = mix(.13, -.215, t), k = Math.sqrt(Math.max(.02, 1 - Math.abs(2 * t - 1) ** 6)), z = .575 - .03 * t + .012 * Math.sin(Math.PI * t); return tondo(.062 * k, .056 * k, .024 * k, 4).map(([p, q]) => [x + p, y, z + q]); }); solido(Z, nome, 'tessuto_lato', G, { uv: p => [p[1] * 4, (p[0] + p[2]) * 4] }); cil(Z, nome, 'plastica_scura', [lato * .23, .125, .567], [lato * .33, .125, .567], .026, 18, .004);
  }
  return Z;
}
// cintura di sicurezza sul montante: arrotolatore in basso, passante in alto, nastro teso
export function cintura(Z, nome, punti, s = 1) { // punti dall'alto in basso, sul lato sinistro
  const G = [-1, 1].map(k => punti.map(p => [p[0], p[1] + k * .023, p[2]])); foglio(Z, nome, 'cintura', G, { verso: [-1, 0, 0], doppio: true, uv: (p, u, v) => [v, p[2] * 8] }); const t = punti[0], P = new Pezzi(); lastra(P, nome, 'plastica_scura', tondo(.055, .09, .02), 0, .014, .004); lastra(P, nome, 'metallo', tondo(.05, .007, .003), .012, .017, .001); posa(Z, P, terna([t[0] + .016, t[1], t[2] + .004], [-1, 0, 0]));
}
