// Auto in sosta leggere: veicoli veri (nodi e travi, urtabili e spostabili) con la stessa maglia delle copie lontane e circa 50 nodi invece di 200.
//   node src/veicoli/fai_sosta.mjs config/portici_viva.json   -> data/veicoli/vehicles/auto_sosta/
import fs from 'node:fs';
import path from 'node:path';
import { Mesh } from '../lib.mjs';
import { json } from '../comune.mjs';
import { DIR as AUTO, TIPI } from '../auto.mjs';
import { Telaio } from './telaio.mjs';

export const FUORI = 'data/veicoli/vehicles/auto_sosta', PESO = { vivace: 1180, covet: 960, vivace_wide: 1260, sunburst2: 1390, etki: 1480, etk800: 1640, pessima: 1350, lansdale: 1520, van_vanster: 2050, van_delivery: 2150 };
const LEGA = 75000; // rigidezza verticale di ciascun appoggio a terra (gomma e sospensione insieme)

export function telaio(nome, precarico = 1.02) {
  const J = json(path.join(AUTO, nome + '.json')), [X, Y] = J.lim, y0 = (Y[0] + Y[1]) / 2, L = Y[1] - Y[0], P = J.livelli[0].P.map(p => [p[0], p[1] - y0, p[2]]), t = new Telaio(), xm = Math.max(-X[0], X[1]);
  // raggio che attraversa la carrozzeria: quota piu' alta sopra (x, y), o larghezza massima a (y, z)
  const V = J.livelli[0].T.filter(r => !/wheels/.test(r[0])).map(r => r[1].map(q => P[q])), raggio = (u, v, w, a, b) => { let m = -1; for (const [A, B, C] of V) { const D = (B[u] - A[u]) * (C[v] - A[v]) - (B[v] - A[v]) * (C[u] - A[u]); if (Math.abs(D) < 1e-9) continue; const p = ((a - A[u]) * (C[v] - A[v]) - (b - A[v]) * (C[u] - A[u])) / D, q = ((B[u] - A[u]) * (b - A[v]) - (B[v] - A[v]) * (a - A[u])) / D; if (p < 0 || q < 0 || p + q > 1) continue; m = Math.max(m, A[w] + (B[w] - A[w]) * p + (C[w] - A[w]) * q); } return m; };
  const largo = (y, z) => { const c = [-.12, 0, .12].flatMap(e => [-.06, .03].map(h => raggio(1, 2, 0, y + e, z + h))).filter(v => v > .3); return Math.min(c.length ? Math.max(...c) : xm * .8, xm * .95); }, alto = y => { const c = [.05, .25, .45].map(x => raggio(0, 1, 2, x, y)).filter(v => v > .3); return c.length ? Math.max(...c) : .8; };
  const S = [0, .17, .36, .61, .84, 1].map((f, k) => { const y = -L / 2 + L * f, zt = alto(k === 0 ? y + .14 : k === 5 ? y - .14 : y), cab = zt > 1.16; return { k, y, zt, cab, za: cab ? Math.min(.98, zt - .3) : Math.max(.62, zt - .02) }; });
  const m = PESO[nome], w = { b: .034 * m, m: .018 * m, a: .013 * m, t: .008 * m, c: .05 * m, r: .008 * m };
  for (const s of S) for (const [g, q] of [['l', 1], ['r', -1]]) { const testa = s.k === 0 || s.k === 5 ? .86 : 1; t.nodo(`s${s.k}b${g}`, [q * largo(s.y, .34) * .92 * testa, s.y, .27], w.b); t.nodo(`s${s.k}m${g}`, [q * largo(s.y, .6) * testa, s.y, .56], w.m); t.nodo(`s${s.k}a${g}`, [q * largo(s.y, s.za - .05) * .95 * testa, s.y, s.za], w.a); if (s.cab) t.nodo(`s${s.k}t${g}`, [q * Math.max(.5, largo(s.y, s.zt - .1) * .95), s.y, s.zt], w.t); }
  for (const k of [1, 2, 3, 4]) t.nodo(`c${k}`, [0, S[k].y, .27], w.c); t.nodo('c2a', [0, S[2].y, S[2].za], w.a);
  // appoggi: dove le gomme toccano terra
  const G = { f: [], r: [] }, sotto = q => Math.min(...J.livelli[0].T.filter(T => /wheels/.test(T[0])).flatMap(T => T[1].map(i => P[i])).filter(p => p[1] * q > 0).map(p => p[2])), zf = sotto(-1), zr = sotto(1); for (const T of J.livelli[0].T) if (/wheels|scuro/.test(T[0])) for (const i of T[1]) { const p = P[i]; if (p[2] < (p[1] < 0 ? zf : zr) + .05) G[p[1] < 0 ? 'f' : 'r'].push(p); } const med = a => a.reduce((s, v) => s + v, 0) / a.length; const ruote = {}; for (const a of ['f', 'r']) { if (!G[a].length) throw new Error(nome + ': ruote non trovate'); const y = med(G[a].map(p => p[1])), x = med(G[a].map(p => Math.abs(p[0]))); for (const [g, q] of [['l', 1], ['r', -1]]) { t.nodo(`g${a}${g}`, [q * x, y, 0], w.r); t.nodo(`h${a}${g}`, [q * x, y, .6], w.r); ruote[a + g] = [q * x, y]; } }
  const sez = k => [...t.N.keys()].filter(n => n.startsWith('s' + k) || n.startsWith('c' + k));
  for (let k = 0; k < 6; k++) { t.maglia(sez(k), sez(k), k === 0 || k === 5 ? 'muso' : 'scocca'); if (k) t.maglia(sez(k - 1), sez(k), k === 1 || k === 5 ? 'muso' : 'scocca'); }
  for (const a of ['f', 'r']) for (const g of ['l', 'r']) { const y = ruote[a + g][1], v = [...t.N.keys()].filter(n => /^[sc]\d/.test(n) && !/t[lr]$/.test(n)).sort((p, q) => Math.abs(t.N.get(p).p[1] - y) - Math.abs(t.N.get(q).p[1] - y)), k2 = [...new Set(v.map(n => n[1]))].slice(0, 2), vic = v.filter(n => k2.includes(n[1]) && (n[0] === 'c' || n.endsWith(g) || /b[lr]$/.test(n))); t.maglia([`h${a}${g}`], vic, 'scocca'); t.trave(`g${a}${g}`, `h${a}${g}`, 'gamba'); t.maglia([`g${a}${g}`], vic, 'fianco'); }
  // superfici che si urtano
  for (let k = 1; k < 6; k++) { const A = k - 1, B = k; for (const [g, s] of [['l', 1], ['r', -1]]) for (const [u, v] of [['b', 'm'], ['m', 'a'], ['a', 't']]) { const n = [`s${A}${u}${g}`, `s${B}${u}${g}`, `s${B}${v}${g}`, `s${A}${v}${g}`]; if (!n.every(q => t.N.has(q))) { if (u === 'a') { const c = n.filter(q => t.N.has(q)); if (c.length === 3) s > 0 ? t.tri(...c) : t.tri(c[0], c[2], c[1]); } continue; } s > 0 ? t.faccia(...n) : t.faccia(n[0], n[3], n[2], n[1]); }
    const cima = q => t.N.has(`s${q}tl`) ? 't' : 'a', a = cima(A), b = cima(B); t.faccia(`s${A}${a}l`, `s${B}${b}l`, `s${B}${b}r`, `s${A}${a}r`); if (a !== b) { const k2 = a === 'a' ? A : B; void k2; } t.faccia(`s${A}br`, `s${B}br`, `s${B}bl`, `s${A}bl`); }
  for (const [k, s] of [[0, 1], [5, -1]]) for (const [u, v] of [['b', 'm'], ['m', 'a'], ['a', 't']]) { const n = [`s${k}${u}r`, `s${k}${u}l`, `s${k}${v}l`, `s${k}${v}r`]; if (n.every(q => t.N.has(q))) s > 0 ? t.faccia(...n) : t.faccia(n[0], n[3], n[2], n[1]); }
  const kk = m / 1200, tipi = { scocca: { beamSpring: Math.round(520000 * kk), beamDamp: Math.round(130 * kk), beamDeform: Math.round(17000 * kk), beamStrength: 'FLT_MAX' }, muso: { beamSpring: Math.round(380000 * kk), beamDamp: Math.round(120 * kk), beamDeform: Math.round(9000 * kk), beamStrength: 'FLT_MAX' }, gamba: { beamSpring: Math.round(LEGA * kk), beamDamp: Math.round(1300 * kk), beamDeform: Math.round(40000 * kk), beamStrength: 'FLT_MAX', beamPrecompression: precarico }, fianco: { beamSpring: Math.round(26000 * kk), beamDamp: Math.round(240 * kk), beamDeform: Math.round(16000 * kk), beamStrength: 'FLT_MAX' } };
  const base = { frictionCoef: .6, nodeMaterial: '|NM_METAL', collision: true, selfCollision: false, group: ['sosta'] }, sz = t.sezioni(tipi, base); for (const r of sz.nodes) if (Array.isArray(r) && /^g[fr][lr]$/.test(r[0])) r.push({ frictionCoef: .85, nodeMaterial: '|NM_RUBBER' }); // gomme ferme: freno a mano tirato
  return { t, sz, J, y0, S };
}
export function parte(nome, prec) { const { sz, S } = telaio(nome, prec); void S; return { information: { authors: 'beamng-maps', name: `Auto in sosta ${nome}` }, slotType: 'main', refNodes: [['ref:', 'back:', 'left:', 'up:'], ['c2', 'c3', 's2bl', 'c2a']], cameraExternal: { distance: 6, distanceMin: 2, offset: { x: 0, y: 0, z: .5 }, fov: 65 }, flexbodies: [['mesh', '[group]:', 'nonFlexMaterials'], [`as_${nome}`, ['sosta']]], ...sz }; }

const vetro = k => k.replace(/^pa_/, 'as_');
export function maglia(nome) { const J = json(path.join(AUTO, nome + '.json')), y0 = (J.lim[1][0] + J.lim[1][1]) / 2, o = new Mesh(), by = new Map(), { P, T } = J.livelli[0]; for (const r of T) { const k = vetro(r[0]); if (!by.has(k)) by.set(k, []); by.get(k).push(r); } for (const [k, L] of by) { const v = [], n = [], uv = [], i = [], id = new Map(); for (const [, V, U, N] of L) V.forEach((p, e) => { const h = [p, ...U[e], ...N[e]].join(); let j = id.get(h); if (j === undefined) { id.set(h, j = v.length / 3); v.push(P[p][0], P[p][1] - y0, P[p][2]); uv.push(...U[e]); n.push(...N[e]); } i.push(j); }); o.raw(k, v, n, uv, i); } return o; }

