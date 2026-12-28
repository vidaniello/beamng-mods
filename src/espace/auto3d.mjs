// Auto completa: mette insieme le parti e specchia la meta' sinistra.
import { costruisci, vista } from './carrozzeria.mjs';
import { abitacoloF1, fondoF1, gabbia, kitF1, retrotreno, ruoteF1, sedileF1, SEDILI_F1, v10 } from './corsa.mjs';
import { accorcia, DEFORMATE, PASSO_C, SPOSTATE } from './corta.mjs';
import { Pezzi } from './costruttore.mjs';
import { unici } from './dettagli.mjs';
import { abitacolo, FRENO, leve, LEVA, PEDALI, plancia, rivestimentoPortellone, sedile, SEDILI, VOLANTE, volante, Z_PAV } from './interni.mjs';
import { motore, sospensioni, sotto, vano } from './meccanica.mjs';
import { cerchioLamiera, copriruota, disco, gomma, lega, pinza, tamburo } from './ruote.mjs';

export const PASSO = 2.872, CAR = .775, R_MOZZO = .3175; // passo, mezza carreggiata (centro gomma), altezza del mozzo
const CENTRO = new Set(['cofano', 'corpo', 'paraurti_A', 'paraurti_P', 'portellone', 'parabrezza', 'lunotto']);
export const altroLato = n => CENTRO.has(n) ? n : n.replace(/S$/, 'D').replace(/S_/, 'D_'); // porta_AS -> porta_AD
export function auto() { const Z = costruisci(); Z.aggiungi(Z.specchia(altroLato, altroLato)); unici(Z, { vista }); const R = rivestimentoPortellone(); return Z.aggiungi(R).aggiungi(R.specchia()); }
// i sedili sono tre maglie nell'origine: guidatore, passeggero (specchiato) e quello delle file dietro, ripetuto
export const sediliBase = () => { const A = sedile('sedile_AS', { lato: -1 }), P = sedile('sedile_P', { largo: .93 }); return new Pezzi().aggiungi(A).aggiungi(A.specchia(() => 'sedile_AD')).aggiungi(P); };
export const sposta = (P, [x, y, z = 0], rin) => P.copia(rin).trasforma(p => [p[0] + x, p[1] + y, p[2] + z], p => p);
export const magliaSedile = k => k[0] === 'A' ? 'sedile_' + k : 'sedile_P';
const solo = (Z, n) => { const o = new Pezzi(); for (const [k, g] of Z.m) if (g.nome === n) o.m.set(k, g); return o; };
export function sediliMontati(base = sediliBase(), pos = SEDILI) { const Z = new Pezzi(); for (const [k, [x, y]] of Object.entries(pos)) Z.aggiungi(sposta(solo(base, magliaSedile(k)), [x, y, Z_PAV], () => 'sedile_' + k)); return Z; }
export function inCorta(Z) { // la stessa auto con la coda della versione corta (sottoscocca e scarico hanno gia' la loro)
  const o = new Pezzi(); for (const [k, g] of Z.m) { const P = new Pezzi(); P.m.set(k, g); o.aggiungi(/^(sottoscocca|scarico)$/.test(g.nome) ? P : DEFORMATE.has(g.nome) ? accorcia(P) : SPOSTATE[g.nome] ? sposta(P, [0, SPOSTATE[g.nome]]) : P); } return o;
}
// pezzi propri della versione da corsa, gia' nella posizione della corta
export function pezziF1() { const { base, plancia: pl, cartelle } = abitacoloF1(); return { interni: accorcia(base).aggiungi(pl).aggiungi(cartelle).aggiungi(gabbia()).aggiungi(sedileF1('sedile_F1')), meccanica: v10().aggiungi(retrotreno()).aggiungi(fondoF1()), corpo: kitF1(), ruote: Object.values(ruoteF1()).reduce((a, b) => a.aggiungi(b), new Pezzi()) }; }
export function montaF1(corpo, F = pezziF1()) { // per le anteprime
  const Z = inCorta(corpo).aggiungi(solo(plancia(), 'schermo')); for (const [k, g] of [...Z.m]) if (/^(sosp_P|interni|plancia|vano|radiatore|sottoscocca|scarico)$/.test(g.nome)) Z.m.delete(k); for (const g of [...F.interni.m.values()]) if (g.nome === 'sedile_F1') { for (const [k, [x, y]] of Object.entries(SEDILI_F1)) { const T = new Pezzi(); T.m.set(g.m, g); Z.aggiungi(sposta(T, [x, y, Z_PAV], () => 'sedile_' + k)); } } else { const T = new Pezzi(); T.m.set(g.m, g); Z.aggiungi(T); }
  const R = Object.fromEntries(['gomma_F1', 'lega_F1', 'disco_F1', 'pinza_F1'].map(k => [k, solo(F.ruote, k)])); return Z.aggiungi(F.meccanica).aggiungi(F.corpo).aggiungi(sospensioniDavanti()).aggiungi(montate(R, Object.keys(R), PASSO_C));
}
const sospensioniDavanti = () => solo(sospensioni(), 'sosp_A');
export const interni = () => abitacolo().aggiungi(plancia());
export const meccanica = (tipo, acc) => vano().aggiungi(sotto(acc)).aggiungi(sospensioni()).aggiungi(motore(tipo));
export const mobili = () => ({ volante: volante(), leve: leve() });
export function mobiliMontati({ volante: v, leve: l } = mobili()) { // per le anteprime
  const Z = new Pezzi(), { c, a } = VOLANTE, s = Math.sin(a), q = Math.cos(a), R = p => [p[0], p[1] * q - p[2] * s, p[1] * s + p[2] * q]; Z.aggiungi(v.copia().trasforma(p => R(p).map((x, i) => x + c[i]), R));
  const pos = { leva_cambio: LEVA, leva_freno: FRENO, pedale_gas: PEDALI.gas, pedale_freno: PEDALI.freno, pedale_friz: PEDALI.friz }; for (const g of l.elenco()) { const T = new Pezzi(); T.m.set(g.nome + g.m, g); Z.aggiungi(sposta(T, pos[g.nome])); } return Z;
}
export const ruote = () => ({ gomma: gomma('gomma'), cerchio: cerchioLamiera('cerchio'), copriruota: copriruota('copriruota'), lega: lega('lega'), disco: disco('disco'), tamburo: tamburo('tamburo'), pinza: pinza('pinza') });
export function montate(R = ruote(), pezzi = ['gomma', 'cerchio', 'copriruota', 'disco'], passo = PASSO) { // solo per le anteprime
  const Z = new Pezzi(); for (const [y, f] of [[-PASSO / 2, 1], [passo - PASSO / 2, 0]]) for (const s of [1, -1]) for (const k of pezzi) Z.aggiungi(R[k].copia(n => n + '_' + s + f).trasforma(p => s > 0 ? [p[0] + CAR, p[1] + y, p[2] + R_MOZZO] : [-p[0] - CAR, -p[1] + y, p[2] + R_MOZZO], p => s > 0 ? p : [-p[0], -p[1], p[2]])); return Z;
}
