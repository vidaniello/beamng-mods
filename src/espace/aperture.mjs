// Cio' che si vede aprendo porte, cofano e portellone: faccia interna delle lamiere, risvolti, battute, guarnizioni, fodera del cofano, cerniere.
import { LATO } from './carrozzeria.mjs';
import { add, condotto, norm, pannello, Pezzi, punto, S, scatola } from './costruttore.mjs';
import { antiorario, dalBordo, ricampiona, ritira } from './piano.mjs';
import { bullone, dolce, foglio, lastra, manicotto, posa, serie, solido, terna, tondo } from './solidi.mjs';

const cintura = y => { const L = LATO.cint; for (let i = 1; i < L.length; i++) if (L[i][0] === y) return L[i][1]; for (let i = 1; i < L.length; i++) if ((L[i][0] - y) * (L[i - 1][0] - y) <= 0 && L[i][0] !== L[i - 1][0]) return L[i - 1][1] + (L[i][1] - L[i - 1][1]) * (y - L[i - 1][0]) / (L[i][0] - L[i - 1][0]); return 1.05; };
// striscia che segue un contorno e rientra nella carrozzeria: livelli [ritiro nel piano, quota]; segno +1 guarda fuori dal contorno, -1 verso il centro dell'apertura
function risvolto(Z, nome, mat, dom, P, livelli, segno, salta) {
  const Q = antiorario(P), n = Q.length, R = livelli.map(([r, q]) => ritira(Q, r).map(p => { const s = punto(dom, p[0], p[1]); return s && add(s.p, s.n, q); })), nn = Q.map((p, i) => { const a = Q[(i + n - 1) % n], b = Q[(i + 1) % n], t = [b[0] - a[0], b[1] - a[1]], s = punto(dom, p[0], p[1]), e = .004, l = Math.hypot(...t) || 1, u = punto(dom, p[0] + t[1] / l * e, p[1] - t[0] / l * e); return s && u ? norm(add(u.p, s.p, -1)).map(v => v * segno) : [0, 0, 1]; });
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (salta(Q[i]) && salta(Q[j]) || Math.hypot(Q[i][0] - Q[j][0], Q[i][1] - Q[j][1]) > .2) continue; for (let k = 0; k + 1 < R.length; k++) { const q = [R[k][i], R[k][j], R[k + 1][i], R[k + 1][j]]; if (q.some(p => !p)) continue; const m = add(nn[i], nn[j]), a = add(q[1], q[0], -1), b = add(q[2], q[0], -1), g = (a[1] * b[2] - a[2] * b[1]) * m[0] + (a[2] * b[0] - a[0] * b[2]) * m[1] + (a[0] * b[1] - a[1] * b[0]) * m[2]; Z.metti(nome, mat, q, [nn[i], nn[j], nn[i], nn[j]], null, g > 0 ? [[0, 1, 2], [1, 3, 2]] : [[0, 2, 1], [1, 2, 3]]); } }
}
export function aperture(Z) { // meta' sinistra; usa le facce gia' calcolate dalla carrozzeria (Z.info)
  const I = Z.info, L = 'lamiera_int', fod = (n, dom, P, { mat = L, ...o } = {}) => pannello(Z, n, mat, dom, P, { gioco: .001, bordi: [], rovescia: true, quota: -.0125, passo: .075, ...o }), belt = p => Math.abs(p[1] - cintura(p[0])) < .012;
  fod('corpo', 'muso', I.parafango, { passo: .09 }); fod('corpo', 'coda', I.fiancata, { passo: .09 }); fod('corpo', 'alto', I.tetto, { passo: .16 }); fod('corpo', 'alto', I.bordoTetto, { passo: .1 }); fod('corpo', 'lato', I.longherone, { passo: .08 });
  fod('paraurti_A', 'muso', I.paraurti[0], { mat: 'plastica_nera', quota: -.032 }); fod('paraurti_P', 'coda', I.paraurti[1], { mat: 'plastica_nera' }); for (const P of I.portellone) fod('portellone', 'coda', P, { passo: .08 });
  for (const k of ['AS', 'PS']) { const n = 'porta_' + k; fod(n, 'lato', I.porte[k], { passo: .09 });
    for (const P of [I.porte[k], I.porte[k + 'su']]) { const Q = ricampiona(antiorario(P), .035, true); risvolto(Z, n, L, 'lato', Q, [[.0018, -.012], [.005, -.03], [.018, -.058]], 1, belt); risvolto(Z, 'corpo', L, 'lato', Q, [[-.002, -.012], [-.004, -.036], [.006, -.05], [.006, -.08]], -1, belt); }
    // guarnizione nera tutto intorno al vano porta
    const su = P => ricampiona(antiorario(P), .03, true).filter(p => !belt(p)), giro = [...ordina(su(I.porte[k])), ...[]], alto = ordina(su(I.porte[k + 'su'])); for (const G of [giro, alto]) { const R = ritira(G, .001).map(p => { const s = punto('lato', p[0], p[1]); return s && add(s.p, s.n, -.082); }).filter(Boolean); manicotto(Z, 'corpo', 'gomma_tubo', R, .0075, { k: 6, fasc: false, passo: .05 }); }
    // davanzale del vetro: unisce il pannello interno alla cornice
    const Y = I.porte[k].map(p => p[0]), y0 = Math.min(...Y) + .02, y1 = k === 'AS' ? .035 : 1.035, D = serie(y0, y1, 22).map(y => { const z = cintura(y), a = punto('lato', y, z - .02), b = punto('lato', y, z + .006); return [add(a.p, a.n, -.0725), add(a.p, a.n, -.078), add(b.p, b.n, -.066), add(b.p, b.n, -.028)].map((p, i) => i === 1 ? add(p, [0, 0, .012]) : i === 2 ? add(p, [0, 0, .004]) : p); }); foglio(Z, 'cartella_' + k, 'plastica_scura', D, { da: [0, (y0 + y1) / 2, 1.5] });
    // cerniere e tirante sul montante davanti, riscontro della serratura dietro
    const yc = k === 'AS' ? -.93 : .075, ys = k === 'AS' ? .02 : 1.03, x = (y, z) => (punto('lato', y, z)?.p[0] ?? .84) - .055; for (const z of [.52, .88]) { scatola(Z, 'corpo', L, [x(yc, z), yc, z], [.045, .05, .07], .006); scatola(Z, n, L, [x(yc + .035, z) + .006, yc + .035, z], [.03, .04, .055], .006); }
    { const P = new Pezzi(); lastra(P, 'corpo', 'zincato', tondo(.035, .06, .006), -.002, .004); solido(P, 'corpo', 'cromo', [[-1, 0], [-1, 1], [1, 1], [1, 0]].map(([a, b]) => tondo(.007, .007, .003, 2).map(([p, q]) => [a * .012 + p * (b ? 0 : 1), q, b * .016 + .003 + p * b]))); for (const e of [-.02, .02]) bullone(P, 'corpo', [0, e, .004], [0, 0, 1], .004, 'zincato'); posa(Z, P, terna([x(ys, .82) - .01, ys + (k === 'AS' ? .012 : .008), .82], [-.25, -1, 0])); }
  }
  // cofano: lamiera interna con nervature stampate e pannello fonoassorbente
  { const C = I.cofano, nerv = (u, v) => { const d = dalBordo(C, u, v); return -.012 * dolce(d, .004, .022) * (1 - dolce(d, .075, .095)); }; pannello(Z, 'cofano', L, 'muso', C, { gioco: .002, bordi: [], rovescia: true, quota: -.0125, passo: .035, rilievo: nerv }); const F = ritira(ricampiona(antiorario(C), .05, true), .1).map((p, i) => [Math.max(0, p[0]), p[1]]); pannello(Z, 'cofano', 'feltro', 'muso', ricampiona(F, .05, true), { gioco: 0, bordi: [], rovescia: true, quota: -.021, passo: .05, uv: p => p, rilievo: (u, v) => -.006 * Math.abs(Math.sin(u * 14) * Math.sin(v * 16)) }); }
  Z.aggiungi(centroCofano());
}
function centroCofano() { const Z = new Pezzi(), q = punto('muso', 0, .76); // gancio a scatto
  scatola(Z, 'cofano', 'zincato', add(q.p, q.n, -.045), [.035, .03, .05], .004); return Z; }
const ordina = P => { let m = 0, k = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length], d = Math.hypot(P[i][0] - q[0], P[i][1] - q[1]); if (d > m) { m = d; k = i; } } return [...P.slice(k + 1), ...P.slice(0, k + 1)]; }; // apre il giro nel punto in cui manca il tratto della cintura
