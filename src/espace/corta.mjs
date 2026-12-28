// Versione corta della Espace III: 4,517 m invece di 4,787, passo 2,702 invece di 2,874. Dal disegno quotato d'epoca: muso, porte e vetri fino al montante
// sono gli stessi; mancano 172 mm fra la porta posteriore e la ruota e 98 mm nello sbalzo. Qui lo spostamento all'indietro di ogni punto (y, z):
// zero fino al bordo della porta, -172 mm rigidi nell'arco ruota, -270 mm rigidi in coda; in mezzo la lamiera si accorcia con dolcezza.
import { LATO } from './carrozzeria.mjs';
import { CORTA } from './fondo.mjs';

export const PASSO_C = 2.7, DA = CORTA.asse, DC = CORTA.coda;
const mix = (a, b, t) => a + (b - a) * t, tab = (T, z) => { if (z <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (z <= T[i][0]) return mix(T[i - 1][1], T[i][1], (z - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T.at(-1)[1]; };
const cresci = P => P.filter((p, i) => !i || p[0] > P[i - 1][0] + 1e-6), arco = LATO.arcoP.filter(p => p[1] > .24), cima = arco.reduce((a, b) => b[1] > a[1] ? b : a);
const porta = cresci(LATO.portaP.filter(p => p[1] > .375).map(p => [p[1], p[0]]).sort((a, b) => a[0] - b[0])), davanti = cresci(arco.filter(p => p[0] < cima[0]).map(p => [p[1], p[0]]).sort((a, b) => a[0] - b[0])), dietro = cresci(arco.filter(p => p[0] > cima[0]).map(p => [p[1], p[0]]).sort((a, b) => a[0] - b[0]));
const A1 = z => z < .36 ? .56 : tab(porta, z) + .008, B1 = z => z < cima[1] ? tab(davanti, z) - .01 : tab([[cima[1], cima[0] - .02], [.85, 1.5], [1.08, 1.7], [1.7, 1.74]], z), A2 = z => z < cima[1] ? tab(dietro, z) + .01 : tab([[cima[1], cima[0] + .03], [.85, 1.42], [1.08, 1.34], [1.7, 1.34]], z), B2 = z => tab([[.3, 2.0], [.75, 1.99], [1.1, 1.95], [1.7, 1.885]], z);
const rampa = t => t <= 0 ? 0 : t >= 1 ? 1 : mix(t, t * t * (3 - 2 * t), .3);
export const scarto = (y, z) => y < .5 ? 0 : DA * rampa((y - A1(z)) / (B1(z) - A1(z))) + (DC - DA) * rampa((y - A2(z)) / (B2(z) - A2(z)));
export function accorcia(P, rin = n => n) { // deforma le maglie e corregge le normali
  const Z = P.copia(rin), e = 5e-4; for (const g of Z.m.values()) for (let i = 0; i < g.v.length; i += 3) { const y = g.v[i + 1], z = g.v[i + 2]; if (y < .5) continue; const s = scarto(y, z), sy = (scarto(y + e, z) - scarto(y - e, z)) / 2 / e, sz = (scarto(y, z + e) - scarto(y, z - e)) / 2 / e, q = Math.max(.05, 1 + sy), ny = g.n[i + 1] / q, nz = g.n[i + 2] - sz * ny, l = Math.hypot(g.n[i], ny, nz) || 1; g.v[i + 1] = y + s; g.n[i] /= l; g.n[i + 1] = ny / l; g.n[i + 2] = nz / l; } return Z;
}
// quali maglie si deformano (nuove, con suffisso _C), quali si spostano intere e di quanto; le altre restano quelle della lunga
export const DEFORMATE = new Set(['corpo', 'interni', 'paraurti_P', 'vetro_QS', 'vetro_QD', 'sottoscocca', 'scarico']);
export const SPOSTATE = { portellone: DC, lunotto: DC, tergi_P: DC, fanale_S: DC, fanale_D: DC, sosp_P: DA };
export const SEDILI_C = { AS: [.37, -.27], AD: [-.37, -.27], CS: [.5, .52], CC: [0, .52], CD: [-.5, .52], PS: [.32, 1.2], PD: [-.32, 1.2] };
