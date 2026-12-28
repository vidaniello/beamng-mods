// Prove d'urto con le maglie vere: deforma i modelli come fa il gioco (ogni vertice segue un nodo di riferimento e due o tre assi) e conta le punte.
// node src/espace/urti.mjs [allestimento] [urto,...|tutti] [out.png]     urti: fronte sbieco palo lato palolato dietro tetto fermo
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { carica } from './carica.mjs';
import { cfg, leggiDae } from './controlla.mjs';
import { DIR } from './configurazioni.mjs';
import { Mondo } from './fisica.mjs';
import { salva } from './immagini.mjs';
import { vesti } from './materiali.mjs';
import { P } from './struttura.mjs';
import { impila, resa } from './vista.mjs';

const DT = 1 / 2000, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(...a) || 1e-9;
// --- aggancio: nodo piu' vicino, poi i due piu' vicini che fanno un angolo largo, poi un quarto fuori dal loro piano se c'e'; altrimenti la normale.
// Il codice del gioco che sceglie gli assi non e' pubblico: 'stretto' e' la soglia sull'angolo, e la prova si puo' ripetere con soglie diverse.
export function aggancia(p0, gruppo, V, { stretto = .5, quarto = true } = {}) {
  const N = gruppo.map(i => [p0[i * 3], p0[i * 3 + 1], p0[i * 3 + 2]]), nv = V.length / 3, o = { n: new Int32Array(nv * 4).fill(-1), c: new Float64Array(nv * 3) }, memo = new Map();
  for (let i = 0; i < nv; i++) {
    const q = [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]], k0 = q.map(v => Math.round(v * 2e3)).join(); let s = memo.get(k0);
    if (!s) { const L = N.map((n, j) => [Math.hypot(n[0] - q[0], n[1] - q[1], n[2] - q[2]), j]).sort((a, b) => a[0] - b[0]), r = N[L[0][1]]; let a = -1, b = -1, c = -1, A, B;
      for (const [, j] of L.slice(1)) { const e = sub(N[j], r); if (len(e) > .02) { a = j; A = e; break; } }
      for (const lim of [stretto, .75, .94, .995]) { for (const [, j] of L.slice(1)) { if (j === a) continue; const e = sub(N[j], r); if (Math.abs(dot(e, A)) / len(e) / len(A) < lim) { b = j; B = e; break; } } if (b >= 0) break; }
      const n = x(A, B), nl = len(n); if (quarto) for (const [d, j] of L.slice(1)) { if (j === a || j === b) continue; const e = sub(N[j], r); if (Math.abs(dot(e, n)) / nl / len(e) > 1 - stretto * .5 && d < 1) { c = j; break; } }
      const C = c >= 0 ? sub(N[c], r) : n.map(v => v / nl), d = sub(q, r), D = dot(A, x(B, C)); s = [L[0][1], a, b, c, dot(d, x(B, C)) / D, dot(d, x(C, A)) / D, dot(d, x(A, B)) / D]; memo.set(k0, s); }
    for (let e = 0; e < 4; e++) o.n[i * 4 + e] = s[e] < 0 ? -1 : gruppo[s[e]]; for (let e = 0; e < 3; e++) o.c[i * 3 + e] = s[4 + e]; } return o;
}
export function deforma(A, p) { const nv = A.n.length / 4, o = new Float32Array(nv * 3), G = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; for (let i = 0; i < nv; i++) { const r = G(A.n[i * 4]), a = sub(G(A.n[i * 4 + 1]), r), b = sub(G(A.n[i * 4 + 2]), r), k = A.n[i * 4 + 3]; let c; if (k >= 0) c = sub(G(k), r); else { c = x(a, b); const l = len(c); c = c.map(v => v / l); } for (let e = 0; e < 3; e++) o[i * 3 + e] = r[e] + a[e] * A.c[i * 3] + b[e] * A.c[i * 3 + 1] + c[e] * A.c[i * 3 + 2]; } return o; }
// --- maglie montate sull'auto, ognuna con i nodi del suo gruppo
const G = Math.PI / 180;
export function maglie(v, V, D, opz) {
  const F = v.g('flexbodies'), p0 = new Float64Array((Math.max(...v.g('nodes').chiavi()) + 1) * 3), o = []; for (const i of v.g('nodes').chiavi()) { const q = v.g('nodes').g(i).g('pos');['x', 'y', 'z'].forEach((c, e) => { p0[i * 3 + e] = q.g(c); }); }
  for (const k of F.chiavi()) { const f = F.g(k), nome = f.g('mesh'), gr = f.g('_group_nodes')?.a?.filter(i => i !== undefined).map(i => typeof i === 'number' ? i : i.g('cid')); if (!D.has(nome) || !gr || gr.length < 3) continue; const t = V.inJs(f.g('pos')) ?? { x: 0, y: 0, z: 0 }, r = V.inJs(f.g('rot')) ?? { x: 0, y: 0, z: 0 }, s = Math.sin(r.z * G), q = Math.cos(r.z * G);
    if (/(gomma|cerchio|lega|copriruota|disco|tamburo|pinza)/.test(nome)) continue; const pz = D.get(nome), v0 = pz[0].v, w = new Float64Array(v0.length); for (let i = 0; i < w.length; i += 3) { w[i] = v0[i] * q - v0[i + 1] * s + t.x; w[i + 1] = v0[i] * s + v0[i + 1] * q + t.y; w[i + 2] = v0[i + 2] + t.z; }
    o.push({ nome: nome.replace(/^[^_]+_/, ''), pz, v: w, A: aggancia(p0, gr, w, opz), gr }); } return o;
}
// --- urti: ostacoli rigidi, i nodi non ci entrano e strisciano con attrito
const piano = (n, c, v = [0, 0, 0], dove = null) => Object.assign((q, t) => { const k = [c[0] + v[0] * t, c[1] + v[1] * t, c[2] + v[2] * t], d = sub(q, k), h = -dot(d, n); return h > 0 && h < .9 && (!dove || dove(d)) ? { h, n, v } : null; }, { v });
const palo = (cx, cy, r, v = [0, 0, 0]) => (q, t) => { const d = [q[0] - cx - v[0] * t, q[1] - cy - v[1] * t, 0], l = len(d); return l < r ? { h: r - l, n: d.map(e => e / l), v } : null; };
const KMH = 1 / 3.6;
export const URTI = {
  fermo: { t: .3 },
  fronte: { t: .22, v: [0, -64 * KMH, 0], o: ({ y0 }) => piano([0, 1, 0], [0, y0 - .02, 0]) },
  sbieco: { t: .24, v: [0, -64 * KMH, 0], o: ({ y0 }) => piano([0, 1, 0], [0, y0 - .02, 0], undefined, d => d[0] > .15) },
  palo: { t: .24, v: [0, -45 * KMH, 0], o: ({ y0 }) => palo(.12, y0 - .2, .17) },
  lato: { t: .18, m: 1500, o: ({ x1 }) => piano([-1, 0, 0], [x1 + .02, -.25, .55], [-50 * KMH, 0, 0], d => Math.abs(d[1]) < .85 && d[2] > -.3 && d[2] < .32) },
  palolato: { t: .14, o: ({ x1 }) => palo(x1 + .17, -.2, .16, [-36 * KMH, 0, 0]) },
  dietro: { t: .2, m: 1500, o: ({ y1 }) => piano([0, -1, 0], [-.1, y1 + .02, .6], [0, -60 * KMH, 0], d => d[0] > -.6 && d[2] < .5) },
  tetto: { t: .14, o: ({ x1, z1 }) => { const n = [-.5, 0, -.866]; return piano(n, [x1 * .8, 0, z1 - .02], [-2.6, 0, -4.4]); } },
};
export function urta(vdata, tipo, { lega = [], assesta = .25 } = {}) {
  const M = new Mondo(vdata); { const t = M.press[0]; if (t) { let s = 0; const w = M.wheels[0], c = [0, 1, 2].map(e => (M.p[w.n1 * 3 + e] + M.p[w.n2 * 3 + e]) / 2), Q = i => [M.p[i * 3], M.p[i * 3 + 1], M.p[i * 3 + 2]]; for (const [i, j, q] of M.press) { const a = Q(i), b = Q(j), d = Q(q), g = [0, 1, 2].map(e => (a[e] + b[e] + d[e]) / 3 - c[e]); if (len(g) < .5) s += dot(x(sub(b, a), sub(d, a)), g); } M.verso = s < 0 ? -1 : 1; } }
  for (const [a, b] of lega) if (M.nome.has(a) && M.nome.has(b)) M.lega(a, b); M.smorza = .0006; let e = M.gira(assesta); M.smorza = 0; M.plast = true; const U = URTI[tipo], L = { x1: -9, y0: 9, y1: -9, z1: -9 }; for (let i = 0; i < M.n; i++) if (M.col[i] && M.nomi[i]) { L.x1 = Math.max(L.x1, M.p[i * 3]); L.y0 = Math.min(L.y0, M.p[i * 3 + 1]); L.y1 = Math.max(L.y1, M.p[i * 3 + 1]); L.z1 = Math.max(L.z1, M.p[i * 3 + 2]); }
  if (U.v) for (let i = 0; i < M.n; i++) for (let k = 0; k < 3; k++) M.v[i * 3 + k] += U.v[k]; const O = U.o?.(L), t0 = M.tempo;
  let av = 0, perso = 0; const v0 = U.m ? len(O.v) : 0; // gli ostacoli mobili pesano quanto un'altra auto (U.m) e rallentano nell'urto
  if (O) M.est = w => { const { p, v, f, m, n, col } = w, q = v0 ? 1 - perso / U.m / v0 : 1, t = v0 ? av += q * DT : w.tempo - t0; for (let i = 0; i < n; i++) { if (!col[i]) continue; const I = i * 3, c0 = O([p[I], p[I + 1], p[I + 2]], t); if (!c0) continue; const c = v0 ? { ...c0, v: c0.v.map(e => e * q) } : c0; const vp = [0, 1, 2].map(k => v[I + k] + f[I + k] * DT / m[i] - c.v[k]), vn = dot(vp, c.n), su = Math.min(3, c.h * 60); if (vn >= su) continue; const J = su - vn, vt = [0, 1, 2].map(k => vp[k] - vn * c.n[k]), l = len(vt), fr = Math.min(l, .5 * J); if (v0) perso += J * m[i] * dot(c.n, O.v) / v0; for (let k = 0; k < 3; k++) f[I + k] += (J * c.n[k] - vt[k] / l * fr) * m[i] / DT; } };
  e ??= M.gira(U.t); return { M, e };
}
// --- quanto e' appuntita una maglia: vertici che scappano dai loro vicini di piu' di quanto fanno i vicini fra loro
export function punte(mg, p) {
  mg.saldi ??= (() => { const id = new Map(), w = new Int32Array(mg.v.length / 3), rap = []; for (let i = 0; i < w.length; i++) { const k = [0, 1, 2].map(e => Math.round(mg.v[i * 3 + e] * 2e3)).join(); let j = id.get(k); if (j === undefined) { id.set(k, j = rap.length); rap.push(i); } w[i] = j; } const S = new Set(); for (const g of mg.pz) for (let i = 0; i < g.i.length; i += 3) for (let k = 0; k < 3; k++) { const a = w[g.i[i + k]], b = w[g.i[i + (k + 1) % 3]]; if (a !== b) S.add(a < b ? a * 4194304 + b : b * 4194304 + a); } return { rap, lati: [...S].map(k => [Math.floor(k / 4194304), k % 4194304]) }; })();
  const { rap, lati } = mg.saldi, q = deforma(mg.A, p), n = rap.length, st = new Float32Array(n), D = (v, a, b) => Math.hypot(v[a * 3] - v[b * 3], v[a * 3 + 1] - v[b * 3 + 1], v[a * 3 + 2] - v[b * 3 + 2]); let forte = 0, tot = 0;
  for (const [a, b] of lati) { const l0 = D(mg.v, rap[a], rap[b]), l1 = D(q, rap[a], rap[b]), s = l1 - l0 * 1.15; tot++; if (s > .03) { forte++; st[a] = Math.max(st[a], s); st[b] = Math.max(st[b], s); } } let v3 = 0, v10 = 0, mx = 0, dove = -1; for (let i = 0; i < n; i++) { if (st[i] > .03) v3++; if (st[i] > .1) v10++; if (st[i] > mx) { mx = st[i]; dove = rap[i]; } }
  return { n, v3, v10, mx, dove, q, lati: tot, forte };
}
export const fuori = mg => { let c = 0, n = mg.v.length / 3; for (let i = 0; i < n; i++) { const [a, b, z] = mg.A.c.subarray(i * 3, i * 3 + 3); if (a < -.5 || a > 1.5 || b < -.5 || b > 1.5 || mg.A.n[i * 4 + 3] >= 0 && (z < -.5 || z > 1.5)) c++; } return c / n; }; // stesso criterio dello strumento del gioco
// nodi che nascono a meno di 3 cm da un pannello di cui non fanno parte: nel gioco darebbero urti continui fra i pezzi della stessa auto
export function vicini(vdata, lim = .03) {
  const N = vdata.g('nodes'), T = vdata.g('triangles'), Q = i => ['x', 'y', 'z'].map(c => N.g(i).g('pos').g(c)), nome = i => N.g(i).g('name'), nodi = N.chiavi().filter(i => nome(i) && N.g(i).g('collision') !== false && N.g(i).g('selfCollision') === true), o = [];
  for (const k of T.chiavi()) { const t = T.g(k), I = ['id1', 'id2', 'id3'].map(c => t.g(c)); if (t.g('pressureGroup') || I.some(i => !nome(i)) || t.g('triangleType') && !/NORMAL/.test(String(t.g('triangleType')))) continue; const [a, b, c] = I.map(Q), u = sub(b, a), w = sub(c, a), n = x(u, w), l = len(n); for (const i of nodi) { if (I.includes(i)) continue; const d = sub(Q(i), a), h = Math.abs(dot(d, n)) / l; if (h > lim) continue; const uu = dot(u, u), uw = dot(u, w), ww = dot(w, w), du = dot(d, u), dw = dot(d, w), D = uu * ww - uw * uw, s = (ww * du - uw * dw) / D, r = (uu * dw - uw * du) / D; if (s > -.02 && r > -.02 && s + r < 1.02) o.push(`${nome(i)} a ${(h * 1000).toFixed(0)} mm da ${I.map(nome).join(' ')}`); } } return o;
}
export const SERR = [['ql', 'dsl'], ['qr', 'dsr'], ['qpl', 'dpsl'], ['qpr', 'dpsr'], ['qc', 'hs'], ['qt', 'ts']];
const VISTA = { fermo: '4/-5/1.8', fronte: '3.4/-5.2/1.9', sbieco: '3.8/-5/1.9', palo: '2.6/-5.6/2.4', lato: '5.4/-2.6/1.9', palolato: '5.4/-2.6/1.9', dietro: '3.2/5.8/1.9', tetto: '4.6/-4.2/3' };
export function normali(q, pz) { const n = new Float32Array(q.length); for (const g of pz) for (let i = 0; i < g.i.length; i += 3) { const [a, b, c] = [g.i[i] * 3, g.i[i + 1] * 3, g.i[i + 2] * 3], N = x([q[b] - q[a], q[b + 1] - q[a + 1], q[b + 2] - q[a + 2]], [q[c] - q[a], q[c + 1] - q[a + 1], q[c + 2] - q[a + 2]]); for (const j of [a, b, c]) for (let e = 0; e < 3; e++) n[j + e] += N[e]; } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; for (let e = 0; e < 3; e++) n[i + e] /= l; } return n; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [k = 'rxt_22_dt', quali = 'tutti', out] = process.argv.slice(2), nomi = quali === 'tutti' ? Object.keys(URTI).filter(u => u !== 'fermo') : quali.split(','), D = leggiDae(), { vdata, V } = carica(cfg(k)), S = +(process.env.STRETTO ?? .5), mg = maglie(vdata, V, D, { stretto: S, quarto: process.env.QUARTO !== '0' }), ims = [];
  console.log(k, 'maglie', mg.length, '- vertici con coordinate fuori misura:', mg.map(m => [m.nome, fuori(m)]).filter(q => q[1] > .1).sort((a, b) => b[1] - a[1]).slice(0, 14).map(q => `${q[0]} ${(q[1] * 100).toFixed(0)}%`).join(', ')); { const L = vicini(vdata); console.log(L.length ? `   ! nodi troppo vicini a un pannello: ${L.slice(0, 8).join('; ')}` : 'nessun nodo a meno di 3 cm dai pannelli altrui'); }
  for (const u of nomi) { const { M, e } = urta(vdata, u, { lega: SERR }), R = mg.map(m => [m, punte(m, M.p)]), s = R.reduce((a, [, r]) => [a[0] + r.n, a[1] + r.v3, a[2] + r.v10, Math.max(a[3], r.mx)], [0, 0, 0, 0]);
    console.log(`${u.padEnd(9)} ${e ?? 'stabile'}; travi rotte ${M.rotte}; vertici tirati oltre 3 cm ${(s[1] / s[0] * 100).toFixed(1)}%, oltre 10 cm ${(s[2] / s[0] * 100).toFixed(2)}%, massimo ${(s[3] * 100).toFixed(0)} cm`); if (s[2] / s[0] > .003) console.log(`   ! ${u}: troppe punte`); for (const [m, r] of R.filter(q => q[1].v3 > 0).sort((a, b) => b[1].v10 - a[1].v10 || b[1].mx - a[1].mx).slice(0, +(process.env.RIGHE ?? 7))) { const A = [...m.A.n.subarray(r.dove * 4, r.dove * 4 + 4)].map(i => i < 0 ? '-' : M.nomi[i]); console.log(`    ${m.nome.padEnd(16)} 3cm ${(r.v3 / r.n * 100).toFixed(1).padStart(5)}%  10cm ${(r.v10 / r.n * 100).toFixed(1).padStart(5)}%  max ${(r.mx * 100).toFixed(0).padStart(3)} cm  a ${[0, 1, 2].map(j => m.v[r.dove * 3 + j].toFixed(2))} su ${A} (${[0, 1, 2].map(j => m.A.c[r.dove * 3 + j].toFixed(1))})`); }
    if (process.env.NODI) { const c = M.pos('b2'), c0 = [0, 1, 2].map(j => M.p0[M.nome.get('b2') * 3 + j]), L = M.nomi.map((n, i) => n && !/^#/.test(n) ? [Math.hypot(...[0, 1, 2].map(j => M.p[i * 3 + j] - c[j] - M.p0[i * 3 + j] + c0[j])), n] : null).filter(Boolean).sort((a, b) => b[0] - a[0]); console.log('    nodi piu spostati (cm):', L.slice(0, 30).map(q => `${q[1]} ${(q[0] * 100).toFixed(0)}`).join(', ')); }
    if (out) { const b = M.pos('b2'), [a, c, d] = VISTA[u].split('/').map(Number), pz = R.flatMap(([m, r]) => { const n = normali(r.q, m.pz); return m.pz.map(g => ({ nome: m.nome, m: g.m.replace(P + '_', ''), v: r.q, n, uv: g.uv, i: g.i })); }); ims.push(resa(vesti(pz), { E: [a + b[0], c + b[1], d + b[2] - .26], T: [b[0], b[1] + (Math.sign(c) * (u === 'lato' || u === 'palolato' ? .2 : 1)), .75], f: 1.35, lato: [900, 560] }, { ss: 1 })); } }
  if (out) salva(impila(ims), out);
}
