// Carrozzeria della Espace: costruisce la meta' sinistra (x > 0) e la specchia. I nomi dei pezzi finiscono nel jbeam.
import fs from 'node:fs';
import { aperture } from './aperture.mjs';
import { appoggia } from './linee.mjs';
import { add, B, bombato, cerchio, condotto, croce, DOM, dot, FILO, griglia, LAMIERA, nastro, norm, pannello, Pezzi, punto, S, scatola, tubo } from './costruttore.mjs';
import { dettagli } from './dettagli.mjs';
import { allunga, antiorario, area, dentro, facce, faccia, liscia, ricampiona, ritira } from './piano.mjs';

const L = JSON.parse(fs.readFileSync('data/espace/linee.json', 'utf8')), M = JSON.parse(fs.readFileSync('data/espace/misure.json', 'utf8'));
export const D = (nome, dom, giri = 3) => liscia(ricampiona(L[nome].filter(p => p[0] > -.004).map(DOM[dom].a), .018), giri); // linea misurata, nel dominio
const da = (dom, P) => P.map(([u, v]) => punto(dom, u, v)?.p).filter(Boolean), in_ = (dom, P) => P.map(p => DOM[dom].a(p)); // dominio -> 3D -> altro dominio
const tra = (d1, d2, P) => in_(d2, da(d1, P)), an = P => P.map(([a, z]) => [a * S, z]); // angolo, z -> dominio cilindrico
export const vista = (v, x0, y0, k, P) => P.map(p => appoggia(B, M.camere[v], x0 + p[0] / k, y0 + p[1] / k, M.lati[v])).filter(Boolean).map(p => [Math.abs(p[0]), p[1], p[2]]);
const chiudi = P => [...P, P[0]], curva = (P, passo = .02) => { const o = []; for (let i = 0; i + 1 < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / passo)); for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push([0, 1].map(e => .5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t2 + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t3))); } } o.push(P.at(-1)); return o; };

// ---- linee ----
const cint = D('cintura', 'lato', 6), pl = D('parabrezza_lato', 'lato', 6);
export const LATO = {
  cint: [...curva([[-1.53, 1.175], [-1.505, 1.152], [-1.43, 1.085], [-1.34, 1.044]]), ...cint.filter(p => p[0] > -1.32 || p[1] > 1.2), [1.578, 1.642]],
  gocc: curva([[-.86, 1.585], [-.78, 1.6015], [-.672, 1.611], [-.4, 1.6165], [0, 1.624], [.5, 1.631], [1, 1.634], [1.3, 1.632], [1.62, 1.6265], [1.78, 1.624], [1.9, 1.619], [1.99, 1.612], [2.05, 1.603]], .04), pl: allunga(pl, .03, .03),
  portaA: curva([[-.62, 1.66], [-.638, 1.62], [-.66, 1.572], [-.735, 1.43], [-.8, 1.31], [-.86, 1.2], [-.915, 1.09], [-.943, 1.03], [-.963, .95], [-.971, .86], [-.97, .76], [-.963, .67], [-.952, .61], [-.937, .55], [-.918, .494], [-.896, .44], [-.868, .394], [-.83, .364], [-.78, .352], [-.72, .35], [-.5, .3505], [-.2, .352], [.09, .353]]),
  monB: curva([[.178, 1.66], [.17, 1.6], [.135, 1.4], [.1, 1.22], [.066, 1.08], [.052, 1.02], [.048, .93], [.047, .8], [.042, .65], [.036, .5], [.036, .42], [.043, .33]]),
  portaP: curva([[.94, 1.66], [.952, 1.6], [.99, 1.43], [1.018, 1.25], [1.033, 1.14], [1.053, 1.063], [1.0635, 1.01], [1.0635, .95], [1.058, .9], [1.049, .857], [1.034, .803], [1.014, .749], [.99, .695], [.957, .64], [.915, .575], [.872, .516], [.82, .466], [.766, .426], [.7, .39], [.637, .367], [.57, .356], [.45, .352], [.2, .352], [-.03, .3525]]),
  fascia: chiudi([...D('fascia_su', 'lato', 4), ...D('fascia_giu', 'lato', 1).reverse().filter(p => p[1] < .6)].sort((a, b) => 0)),
  arcoA: allunga(D('arco_ant', 'lato', 6), .04, .06), arcoP: allunga(D('arco_post', 'lato', 6), .05, .04), sotto: allunga(curva([[-1.02, .256], [-.9, .26], [-.78, .275], [-.62, .3], [-.45, .312], [-.2, .32], [.1, .322], [.35, .32], [.55, .314], [.7, .302], [.8, .278], [.9, .266], [1.02, .262]]), .06),
  giuntoA: [[-.93, .619], [-1.075, .616], [-1.22, .6185]], giuntoP: [[.94, .6465], [1.11, .647], [1.3, .6465]],
};
const su = D('v_ant_su', 'lato');
export const VETRI = { // luci dei vetri laterali
  AS: ricampiona([[-.813, 1.072], ...D('v_ant_giu', 'lato').reverse().filter(p => p[0] > -.78 && p[0] < -.03).sort((a, b) => a[0] - b[0]), [-.006, 1.098], ...D('v_ant_p', 'lato').reverse().filter(p => p[1] > 1.12 && p[1] < 1.58), [.09, 1.597], [-.25, 1.586], [-.604, 1.5745], ...D('v_ant_a', 'lato').filter(p => p[1] < 1.56 && p[1] > 1.09)], .03, true),
  PS: ricampiona([[.182, 1.104], [.45, 1.114], [.7, 1.126], [.907, 1.139], ...D('v_post', 'lato').reverse().filter(p => p[1] > 1.16 && p[1] < 1.59), [.905, 1.6105], [.6, 1.603], [.261, 1.5955], ...D('v_post_a', 'lato').filter(p => p[1] < 1.58 && p[1] > 1.12)], .03, true),
  TS: ricampiona([[-1.375, 1.082], [-1.33, 1.064], [-1.1, 1.058], [-.956, 1.0605], ...D('v_tri', 'lato').reverse().filter(p => p[1] > 1.08 && p[1] < 1.56), [-.686, 1.571], [-.745, 1.567], ...pl.filter(p => p[1] < 1.555 && p[1] > 1.16).reverse().map(p => [p[0] + .05, p[1]])], .03, true),
};
const faro = curva([[.8, .7155], [.775, .738], [.735, .757], [.69, .77], [.637, .7785], [.56, .7785], [.48, .7765], [.405, .7725], [.372, .758], [.343, .733], [.318, .703], [.311, .687], [.3155, .676], [.335, .6715], [.4, .6705], [.5, .671], [.6, .673], [.68, .68], [.74, .69], [.78, .702], [.8, .7155]].map(([a, z]) => [a * S, z]), .012).slice(0, -1), nebbia = D('nebbia', 'muso', 0).slice(0, -1);
const cal = D('calandra', 'muso', 0).filter(p => p[0] >= 0), strA = [[0, .628], [.4, .628], [.8, .628], [.93, .628]], presaSu = in_('muso', vista(9, 0, 320, 2.2, [[983, 447], [675, 445], [600, 440], [350, 437], [240, 447], [210, 462], [195, 487]])), presaGiu = in_('muso', vista(9, 0, 320, 2.2, [[197, 505], [212, 527], [250, 548], [330, 560], [500, 562], [700, 563], [983, 564]]));
export const MUSO = {
  mezz: [[0, .1], [0, 1.3]], ws: allunga([[0, 1.139], ...D('parabrezza_giu', 'muso', 6).reverse().sort((a, b) => a[0] - b[0]).slice(1)], .0, .04), cof: allunga(D('cofano', 'muso', 8), .05, .02), faro: chiudi(faro), cal: [[-.02, cal[0][1]], ...cal, [-.02, cal.at(-1)[1]]], ponte: [[.33, .7655], [.36, .7692], [.41, .7715], [.47, .7725], [.5, .765]],
  cint: tra('lato', 'muso', LATO.cint.filter(p => p[0] < -.85)), portaA: tra('lato', 'muso', LATO.portaA.filter(p => p[1] < 1.12 && p[1] > .45 && p[0] < -.6)), giuntoA: tra('lato', 'muso', curva(LATO.giuntoA)), arco: tra('lato', 'muso', LATO.arcoA.filter(p => p[1] > .2)),
  strSu: [...strA, ...tra('lato', 'muso', [[-1.8, .627], [-1.74, .622], [-1.68, .614], [-1.6, .606]])], sotto: [[0, .2855], [.5, .2855], [.8, .284], [1.08, .287]], strGiu: curva([[0, .501], [.35, .5012], [.6, .502], [.76, .504], [.85, .51], [.905, .528], [.94, .565], [.95, .6], [.935, .64]]),
  presa: [[-.02, presaSu[0][1]], ...curva([...presaSu, ...presaGiu], .02), [-.02, presaGiu.at(-1)[1]]],
};
const fan = D('fanale', 'coda', 0).slice(0, -1), lun = [[0, 1.631], ...D('lunotto', 'coda', 3).filter(p => p[0] > .015), [0, 1.082]], nic = [[0, .998], ...D('targa_nicchia', 'coda', 4).filter(p => p[0] > .015), [0, .735]];
export const Z_SALDA = 1.645;
export const CODA = {
  mezz: [[0, .15], [0, 1.72]], salda: [[-.02, Z_SALDA], [.8, Z_SALDA]], lato: [...an([[.552, 1.67], [.5535, 1.64]]), ...D('portellone', 'coda', 5), ...an([[.606, 1.03]])], fan: chiudi(fan), giu: curva(an([[.52, .75], [.4925, .724], [.485, .7], [.478, .66], [.471, .6], [.467, .56], [.459, .525], [.444, .502], [.42, .4905], [.38, .4895], [.2, .4895], [-.02, .4895]])),
  strSu: [[-.02, .679], [.3, .679], [.6, .679], ...an([[.6, .679], [.7, .677], [.8, .674], [.83, .6725]]), ...tra('lato', 'coda', [[1.78, .6715], [1.7, .669], [1.6, .6665], [1.52, .665]])], arco: tra('lato', 'coda', LATO.arcoP.filter(p => p[1] > .2)), sotto: an([[-.02, .305], [.3, .304], [.45, .2985], [.55, .29], [.65, .281], [.75, .279], [.86, .282]]),
  strGiu: curva(an([[-.02, .5805], [.3, .5805], [.6, .5815], [.7, .584], [.77, .595], [.806, .62], [.822, .65], [.822, .69]])), cint: tra('lato', 'coda', LATO.cint.filter(p => p[0] > .9 && p[1] < 1.645)), portaP: tra('lato', 'coda', LATO.portaP.filter(p => p[1] > .55 && p[1] < 1.64 && p[0] > .85)), gocc: tra('lato', 'coda', LATO.gocc.filter(p => p[0] > .85)), giuntoP: tra('lato', 'coda', LATO.giuntoP),
};
const canale = curva([[.592, -.86], [.585, -.72], [.577, -.55], [.574, -.2], [.568, .2], [.56, .63], [.549, 1.1], [.542, 1.5], [.528, 1.93]], .04);
export const ALTO = {
  mezz: [[0, -1.9], [0, 2.3]], ws: allunga([[0, L.parabrezza_giu.at(-1)[1]], ...D('parabrezza_giu', 'alto', 6).sort((a, b) => a[0] - b[0]).slice(1)], 0, .03), pl: tra('lato', 'alto', LATO.pl), su: [[-.01, L.parabrezza_su.at(-1)[1]], ...D('parabrezza_su', 'alto', 8).sort((a, b) => a[0] - b[0]).slice(1), [.63, -.74]], vlato: allunga(D('vetro_lato', 'alto', 8), .03, .06), vsu: [[-.01, L.vetro_su.at(-1)[1]], ...D('vetro_su', 'alto', 8).sort((a, b) => a[0] - b[0]).slice(1), [.6, -.83]],
  gocc: tra('lato', 'alto', LATO.gocc), canale, taglio: curva([[-.01, 1.915], [.2, 1.914], [.4, 1.909], [.5, 1.912], [.555, 1.935], [.6, 1.975], [.632, 2.02], [.65, 2.05]]), salda: tra('coda', 'alto', [[0, Z_SALDA], [.1, Z_SALDA], [.2, Z_SALDA], [.3, Z_SALDA], [.4, Z_SALDA], [.5, Z_SALDA], [.58, Z_SALDA], [.66, Z_SALDA]]),
};

export function costruisci() {
  const Z = new Pezzi(), Fm = facce([MUSO.mezz, MUSO.ws, MUSO.cof, MUSO.faro, MUSO.cal, MUSO.ponte, MUSO.cint, MUSO.portaA, MUSO.giuntoA, MUSO.arco, MUSO.strSu, MUSO.sotto]), Fl = facce([LATO.cint, LATO.gocc, LATO.pl, LATO.portaA, LATO.monB, LATO.portaP]), Fs = facce([LATO.portaA, LATO.monB, LATO.portaP, LATO.arcoA, LATO.arcoP, LATO.sotto, LATO.giuntoA, LATO.giuntoP]);
  const Fc = facce([CODA.mezz, CODA.salda, CODA.lato, CODA.fan, CODA.giu, CODA.strSu, CODA.arco, CODA.sotto, CODA.cint, CODA.portaP, CODA.gocc, CODA.giuntoP]), Fa = facce([ALTO.mezz, ALTO.ws, ALTO.pl, ALTO.su, ALTO.gocc, ALTO.canale, ALTO.taglio, ALTO.salda]), Fv = facce([ALTO.mezz, ALTO.ws, ALTO.pl, ALTO.su, ALTO.vlato, ALTO.vsu]);
  const V = 'vernice', N = 'nero', P = 'plastica';
  // --- davanti ---
  const cofano = faccia(Fm, .3, .95, 'cofano'); pannello(Z, 'cofano', V, 'muso', cofano, { passo: .03 });
  const parafango = faccia(Fm, 1.3, .8, 'parafango'); pannello(Z, 'corpo', V, 'muso', parafango, { passo: .03 });
  const paraurtiA = faccia(Fm, .75, .45, 'paraurti anteriore'), presa = faccia(facce([MUSO.mezz, MUSO.presa]), .2, .37, 'presa'); pannello(Z, 'paraurti_A', V, 'muso', togli(paraurtiA, presa), { passo: .03 });
  Z.info = { cofano, parafango, paraurtiA, presa };
  // --- fianco ---
  const pAsu = faccia(Fl, -.3, 1.6, 'telaio porta ant'), pPsu = faccia(Fl, .5, 1.62, 'telaio porta post'), tri = faccia(Fl, -1, 1.2, 'triangolo'), qv = faccia(Fl, 1.3, 1.4, 'vetro posteriore');
  const O = { gioco: .0018, passo: .05 }; pannello(Z, 'porta_AS', N, 'lato', pAsu, { ...O, buchi: [VETRI.AS] }); pannello(Z, 'porta_PS', N, 'lato', pPsu, { ...O, buchi: [VETRI.PS] }); pannello(Z, 'corpo', N, 'lato', tri, { ...O, buchi: [VETRI.TS] });
  const qi = ritira(ricampiona(qv, .03, true), .02); pannello(Z, 'corpo', N, 'lato', qv, { ...O, bordi: FILO, bordiBuchi: [], buchi: [qi], quota: -.002 }); pannello(Z, 'vetro_QS', 'vetro', 'lato', qi, { gioco: 0, bordi: [], passo: .06, quota: -.002 });
  for (const [n, k] of [['vetro_AS', 'AS'], ['vetro_PS', 'PS'], ['vetro_TS', 'TS']]) pannello(Z, n, 'vetro', 'lato', ritira(antiorario(VETRI[k]), -.006), { gioco: 0, bordi: [], passo: .07, quota: -.0045 });
  const Fp = facce([LATO.cint, LATO.portaA, LATO.monB, LATO.portaP]), pA = faccia(Fp, -.4, .8, 'porta ant'), pP = faccia(Fp, .5, .8, 'porta post'); Z.info.porte = { AS: pA, PS: pP, ASsu: pAsu, PSsu: pPsu };
  const man = (y, z) => Array.from({ length: 26 }, (_, i) => { const a = i / 26 * 2 * Math.PI; return [y + .092 * Math.cos(a), z + .046 * Math.sin(a) - .009 * Math.cos(a)]; });
  for (const [n, F, y, z] of [['porta_AS', pA, -.079, .907], ['porta_PS', pP, .903, .945]]) maniglia(Z, n, F, man(y, z), y, z);
  pannello(Z, 'corpo', V, 'lato', faccia(Fs, 0, .336, 'longherone'), { passo: .045 });
  const Ff = facce([LATO.fascia, LATO.portaA, LATO.monB, LATO.portaP]), fo = { passo: .05, bordi: bombato(.011, .014) }; pannello(Z, 'porta_AS', P, 'lato', faccia(Ff, -.4, .56, 'fascia ant'), fo); pannello(Z, 'porta_PS', P, 'lato', faccia(Ff, .5, .56, 'fascia post'), fo); pannello(Z, 'corpo', P, 'lato', faccia(Ff, -.99, .6, 'fascia punta'), fo); pannello(Z, 'corpo', P, 'lato', faccia(Ff, 1.02, .61, 'fascia coda'), fo);
  // --- dietro ---
  const salC = p => Math.abs(p[1] - Z_SALDA) < 2e-4, inG = p => { const q = DOM.lato.a(punto('coda', p[0], p[1])?.p ?? [0, 0, 0]); return q[0] > 1.59 && q[1] > 1.6; };
  pannello(Z, 'corpo', V, 'coda', faccia(Fc, .72 * S, 1.3, 'fiancata'), { passo: .035, saldi: inG });
  pannello(Z, 'portellone', V, 'coda', togli(togli(faccia(Fc, .2, 1.03, 'portellone'), lun), nic), { passo: .035, saldi: salC });
  Z.info.coda = { Fc, lun, nic }; pannello(Z, 'portellone', V, 'coda', faccia(Fc, .2, .62, 'portellone basso'), { passo: .035 }); pannello(Z, 'paraurti_P', V, 'coda', faccia(Fc, .2, .37, 'paraurti post'), { passo: .035 });
  const Fr = facce([CODA.mezz, CODA.strSu, CODA.strGiu, CODA.giu]), so = { passo: .05, bordi: bombato(.016, .016) }; pannello(Z, 'portellone', P, 'coda', faccia(Fr, .2, .63, 'striscia post'), so); pannello(Z, 'paraurti_P', P, 'coda', faccia(Fr, .65 * S, .63, 'striscia post lato'), so);
  pannello(Z, 'paraurti_P', P, 'coda', curva(an([[0, .4895], [.3, .4895], [.5, .4895], [.56, .4875], [.588, .474], [.594, .457], [.588, .44], [.56, .427], [.5, .4245], [.3, .4245], [0, .4245]]), .03), { passo: .05, bordi: bombato(.022, .02) });
  // --- tetto e parabrezza ---
  pannello(Z, 'corpo', V, 'alto', faccia(Fa, .3, .5, 'tetto'), { passo: .06 }); pannello(Z, 'corpo', V, 'alto', faccia(Fa, .59, .5, 'bordo tetto'), { passo: .05, gioco: 0, bordi: [] });
  pannello(Z, 'portellone', V, 'alto', faccia(Fa, .2, 1.99, 'labbro portellone'), { passo: .035, saldi: p => { const q = punto('alto', p[0], p[1])?.p; return q && Math.abs(q[2] - Z_SALDA) < 1.2e-3; } });
  const vf = faccia(Fv, .2, -1.3, 'parabrezza'), vb = faccia(Fv, .2, -.9, 'fascia parabrezza'); pannello(Z, 'parabrezza', 'vetro', 'alto', vf, { gioco: .0005, bordi: FILO, passo: .06, quota: -.002 }); pannello(Z, 'corpo', N, 'alto', vb, { gioco: .001, bordi: FILO, passo: .05, quota: -.0015 });
  Object.assign(Z.info, { paraurti: [paraurtiA, faccia(Fc, .2, .37)], fiancata: faccia(Fc, .72 * S, 1.3), tetto: faccia(Fa, .3, .5), bordoTetto: faccia(Fa, .59, .5), longherone: faccia(Fs, 0, .336), portellone: [togli(togli(faccia(Fc, .2, 1.03), lun), nic), faccia(Fc, .2, .62)] });
  dettagli(Z, { D, vista, togli, LATO, MUSO, CODA, ALTO, Fv, faro, nebbia, fan, lun, nic, an, curva }); aperture(Z);
  // fondo scuro dietro le fessure
  const buio = (n, dom, P, l = .036, h = -.0145) => nastro(Z, n, 'buio', dom, ricampiona(P, .04), l, h);
  buio('corpo', 'lato', LATO.portaA.filter(p => p[1] < 1.625)); buio('corpo', 'lato', LATO.monB.filter(p => p[1] < 1.625 && p[1] > .35)); buio('corpo', 'lato', LATO.portaP.filter(p => p[1] < 1.625)); buio('corpo', 'lato', LATO.gocc.filter(p => p[0] > -.78 && p[0] < 1.56), .03); for (const [n, a, b] of [['corpo', -1.45, -.95], ['porta_AS', -.925, .035], ['porta_PS', .075, 1.04]]) buio(n, 'lato', LATO.cint.filter(p => p[0] > a && p[0] < b), .03); // la striscia della cintura segue la porta quando si apre
  buio('corpo', 'lato', LATO.pl, .05, -.012); buio('corpo', 'alto', ALTO.su.filter(p => p[0] >= 0 && p[0] < .6), .05, -.012); buio('corpo', 'muso', chiudi(faro), .02, -.016); buio('corpo', 'coda', chiudi(fan), .02, -.0135); buio('portellone', 'coda', lun, .024, -.008);
  buio('corpo', 'muso', MUSO.cof.filter(p => p[1] > .79 && p[1] < 1.15)); buio('corpo', 'muso', MUSO.ws.filter(p => p[0] < 1.24)); buio('corpo', 'muso', MUSO.ponte.filter(p => p[0] > .35 && p[0] < .46)); buio('corpo', 'muso', MUSO.strSu.filter(p => p[0] < 1.06)); buio('corpo', 'coda', CODA.lato.filter(p => p[1] < 1.64)); buio('corpo', 'coda', CODA.giu.filter(p => p[0] >= 0 && p[1] < .73)); buio('corpo', 'coda', CODA.strSu.filter(p => p[0] >= 0 && p[0] < 1.0)); buio('corpo', 'alto', ALTO.canale.filter(p => p[1] > -.8 && p[1] < 1.92), .03, -.012); buio('corpo', 'alto', ALTO.taglio.filter(p => p[0] >= 0), .036, -.0145);
  return Z;
}
// contorno con una rientranza che tocca la mezzeria: toglie da P la parte dentro Q
function togli(P, Q) { const c = (P, y0, y1) => { let i = 0, m = -1; for (let k = 0; k < P.length; k++) if (Math.abs(P[k][0]) < 2e-4 && Math.abs(P[(k + 1) % P.length][0]) < 2e-4) { const a = P[k][1], b = P[(k + 1) % P.length][1]; if ((a - y0) * (b - y0) <= 0 && (a - y1) * (b - y1) <= 0) { i = k; m = k; } } return m; }; const zq = Q.filter(p => Math.abs(p[0]) < 2e-4).map(p => p[1]), lo = Math.min(...zq), hi = Math.max(...zq), i = c(P, lo, hi); if (i < 0) return P; const R = [...P.slice(i + 1), ...P.slice(0, i + 1)], giu = R.at(-1)[1] < R[0][1]; // R parte subito dopo il lato di mezzeria
  let q = Q.map(p => Math.abs(p[0]) < 2e-4 ? [0, p[1]] : p); const k = q.findIndex((p, j) => p[0] === 0 && q[(j + 1) % q.length][0] === 0); q = [...q.slice(k + 1), ...q.slice(0, k + 1)]; if ((q[0][1] < q.at(-1)[1]) !== giu) q.reverse(); return [...R, ...q]; }

function maniglia(Z, n, F, E, y, z) { // porta verniciata con la vaschetta della maniglia, e palpebra nera nella meta' alta
  pannello(Z, n, 'vernice', 'lato', F, { passo: .04, buchi: [E], bordiBuchi: [[[0, -.0015, 60], [.002, 0, 5]]] });
  const r = (u, v) => { const a = (u - y) / .092, b = (v - z + .009 * a) / .046, d = Math.min(1, Math.hypot(a, b)); return -.03 * (1 - d ** 4); }; pannello(Z, n, 'vernice', 'lato', E, { gioco: 0, bordi: [], passo: .012, rilievo: r });
  const me = E.filter(p => (p[1] - z + .009 * (p[0] - y) / .092) > .002), a = [y + .091, z - .009], b = [y - .091, z + .009]; pannello(Z, n, 'plastica', 'lato', ricampiona([...me.sort((p, q) => q[0] - p[0]), b, a], .014, true), { gioco: .001, passo: .015, bordi: [[[0, -.012, 80], [0, -.002, 80]], [[0, -.002, 60], [.004, .0025, 8]]] });
}

