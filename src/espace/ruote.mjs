// Ruote (gomma 195/65 R15, cerchio in lamiera, copriruota originale, cerchio in lega), dischi e pinze. Centro nell'origine, lato esterno verso +x.
import { add, cerchio, condotto, griglia, norm, Pezzi, scatola, tornio } from './costruttore.mjs';
import { area, dentro, ricampiona, riempi, ritira } from './piano.mjs';

export const RAGGIO = .3175, LARGH = .195, RC = .1905; // 15 pollici
const giro = (P, c = 1) => P.map(([r, x, v]) => [r, x, v]);

export function gomma(nome) {
  const Z = new Pezzi(), w = LARGH / 2, R = RAGGIO; // spalla destra e sinistra, battistrada con tre canali
  const semi = [[RC - .004, w - .021, 'v'], [RC + .006, w - .012], [RC + .02, w - .004], [RC + .045, w + .001], [RC + .07, w + .0005], [R - .035, w - .006], [R - .018, w - .014], [R - .007, w - .025, 'v'], [R - .003, w - .034]], can = [[.052, .007], [0, .008], [-.052, .007]], bat = []; for (const [x, l] of can) bat.push([R, x + l / 2 + .002, 'v'], [R - .007, x + l / 2, 'v'], [R - .007, x - l / 2, 'v'], [R, x - l / 2 - .002, 'v']);
  const prof = [...semi, [R - .0005, w - .04], ...bat, [R - .0005, -w + .04], ...semi.map(p => [p[0], -p[1], p[2]]).reverse()]; tornio(Z, nome, 'gomma', prof.map(p => [p[0], p[1], p[2]]).reverse(), 72);
  // incavi radiali delle spalle: danno il disegno al battistrada
  for (const s of [-1, 1]) for (let i = 0; i < 60; i++) { const a = (i + (s > 0 ? .5 : 0)) / 60 * 2 * Math.PI, q = (r, x, da) => [x, Math.sin(a + da) * r, Math.cos(a + da) * r], e = .0009; griglia(Z, nome, 'buio', [[q(R + e, s * .058, -.004), q(R + e, s * .058, .004)], [q(R - .0025 + e, s * (w - .032), -.004 + .02), q(R - .0025 + e, s * (w - .032), .004 + .02)], [q(R - .016 + e, s * (w - .013), -.003 + .03), q(R - .016 + e, s * (w - .013), .003 + .03)]], { gira: s < 0 }); }
  return Z;
}
export function cerchioLamiera(nome) {
  const Z = new Pezzi(), w = LARGH / 2 - .012; // canale, balconata, disco forato
  tornio(Z, nome, 'cerchio_nero', [[RC + .008, w + .003, 'v'], [RC + .009, w - .002], [RC - .003, w - .008], [RC - .005, w - .03], [RC - .03, w - .045], [RC - .03, -w + .05], [RC - .004, -w + .03], [RC - .003, -w + .008], [RC + .009, -w + .002, 'v'], [RC + .008, -w - .003]].reverse(), 56); tornio(Z, nome, 'cerchio_nero', [[RC + .008, w + .003], [RC - .008, w - .006], [RC - .012, w - .034], [RC - .036, w - .05], [RC - .036, -w + .05], [RC - .01, -w + .03], [RC - .008, -w + .006], [RC + .008, -w - .003]], 56);
  tornio(Z, nome, 'cerchio_nero', [[.0005, .038, 'v'], [.032, .038, 'v'], [.034, .03], [.075, .03], [.095, .041], [.125, .036], [.158, .022]].reverse(), 48); tornio(Z, nome, 'buio', [[.0005, .02], [.158, .012]], 40);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * Math.PI, c = [.03, Math.sin(a) * .054, Math.cos(a) * .054]; condotto(Z, nome, 'cromo', [c, add(c, [.014, 0, 0]), add(c, [.017, 0, 0])], cerchio(.0095, 6), { scala: t => t > .9 ? .7 : 1 }); }
  return Z;
}
// copriruota: disco bombato con tre finestre a cuscinetto (render 4, misurate in frazione del raggio)
export function copriruota(nome) {
  const Z = new Pezzi(), R = RC + .009, w = LARGH / 2 - .012, m = 'copriruota';
  const alto = r => { const t = r / R; return t > .93 ? w + .006 - (t - .93) * .05 : t > .885 ? w + .0025 + (t - .885) / .045 * .0035 : t > .52 ? w - .0125 + ((t - .52) / .365) ** 2 * .015 - .002 : w - .003 + .006 * (1 - (t / .52) ** 2); }; // quota x secondo il raggio: bordo, conca, mozzo
  const pol = (r, a) => [r * Math.sin(a), r * Math.cos(a)], fin = k => { const a0 = Math.PI / 2 * -1 + k * 2 * Math.PI / 3, P = []; // finestra k: angoli e raggi
    const q = (x, y) => { const c = Math.cos(a0 + Math.PI / 2), s = Math.sin(a0 + Math.PI / 2); return [x * c - y * s, x * s + y * c]; }; const L = [[-.875, .275], [-.78, .255], [-.66, .235], [-.52, .25], [-.44, .28]], int = [[-.355, .18], [-.31, .06], [-.31, -.06], [-.355, -.18]], S = [...L, ...int, ...L.map(p => [p[0], -p[1]]).reverse(), [-.915, -.14], [-.93, 0], [-.915, .14]]; for (const p of S) P.push(q(p[0] * R, p[1] * R)); return ricampiona(P, .008, true, 40); };
  const F = [0, 1, 2].map(fin), est = Array.from({ length: 72 }, (_, i) => pol(R * .93, i / 72 * 2 * Math.PI)), met = (P, tri, f, mat, v = false) => { const V = P.map(p => [f(p), p[0], p[1]]), N = P.map(p => { const e = 1e-3; return norm([1, -(f([p[0] + e, p[1]]) - f([p[0] - e, p[1]])) / 2 / e, -(f([p[0], p[1] + e]) - f([p[0], p[1] - e])) / 2 / e]); }); Z.metti(nome, mat, V, N, P, tri.map(t => [t[0], t[1], t[2]])); };
  const base = p => alto(Math.hypot(...p)), gola = Array.from({ length: 48 }, (_, i) => pol(R * .52, i / 48 * 2 * Math.PI)), fuori = F.map(P => ritira(P, -.0035)); { const M = riempi(est, fuori, .011, gola); met(M.P, M.tri, base, m); }
  F.forEach((P, k) => { const M = riempi(P, [], .01), c = P.reduce((a, b) => [a[0] + b[0] / P.length, a[1] + b[1] / P.length], [0, 0]), q = p => { const r = Math.hypot(...p) / R; return w - .0065 + (r - .3) * .011 - .3 * ((p[0] * c[1] - p[1] * c[0]) / Math.hypot(...c)) ** 2 * 3; }; met(M.P, M.tri, q, m); // cuscinetto e solco scuro intorno
    const n = P.length, V = [], N = [], T = []; P.forEach((p, i) => { V.push([base(fuori[k][i]), ...fuori[k][i]], [w - .024, ...p], [q(p), ...p]); N.push([1, 0, 0], [1, 0, 0], [1, 0, 0]); const j = (i + 1) % n; T.push([i * 3, i * 3 + 1, j * 3], [j * 3, i * 3 + 1, j * 3 + 1], [i * 3 + 1, i * 3 + 2, j * 3 + 1], [j * 3 + 1, i * 3 + 2, j * 3 + 2]); }); Z.metti(nome, 'buio', V, N, null, [...T, ...T.map(t => [t[0], t[2], t[1]])]);
    for (const s of [1, -1]) { const a = Math.atan2(c[0], c[1]) + s * .53, o = pol(R * .565, a); Z.metti(nome, 'buio', [[w - .0035, ...o], ...Array.from({ length: 10 }, (_, i) => { const b = -i / 10 * 2 * Math.PI, z = pol(.0085, b); return [w - .0035, o[0] + z[0], o[1] + z[1]]; })], Array(11).fill([1, 0, 0]), null, Array.from({ length: 10 }, (_, i) => [0, 1 + (i + 1) % 10, 1 + i]).flatMap(t => [t, [t[0], t[2], t[1]]])); } });
  tornio(Z, nome, m, [[R * .93, alto(R * .93)], [R * .945, w + .0075], [R * .985, w + .006], [R, w, 'v'], [R - .002, w - .006]].reverse(), 72);
  tornio(Z, nome, 'buio', [[R * .528, w - .0085], [R * .515, w - .0022]].reverse(), 60); // giunto circolare del mozzo
  for (let i = 0; i < 5; i++) { const a = (i + .25) / 5 * 2 * Math.PI, [y, z] = pol(R * .275, a), G = []; for (let j = 0; j <= 4; j++) { const t = j / 4 * Math.PI / 2; G.push(Array.from({ length: 11 }, (_, k) => { const b = k / 10 * 2 * Math.PI; return [alto(R * .275) - .0015 + .0045 * Math.cos(t), y + .0085 * Math.sin(t) * Math.cos(b), z + .0085 * Math.sin(t) * Math.sin(b)]; })); } griglia(Z, nome, m, G, { gira: true }); }
  return Z;
}
// cerchio in lega a cinque razze (allestimento V6)
export function lega(nome) {
  const Z = new Pezzi(), w = LARGH / 2 - .012; tornio(Z, nome, 'lega', [[RC + .008, w + .004, 'v'], [RC + .009, w - .002], [RC - .003, w - .008], [RC - .006, w - .03], [RC - .03, w - .045], [RC - .03, -w + .05], [RC - .004, -w + .03], [RC + .009, -w + .002, 'v'], [RC + .008, -w - .003]].reverse(), 60); tornio(Z, nome, 'lega', [[RC + .008, w + .004], [RC - .004, w - .001], [RC - .014, w - .012], [RC - .02, w - .045], [RC - .034, w - .055], [RC - .034, -w + .05], [RC + .008, -w - .003]], 60);
  tornio(Z, nome, 'lega', [[.0005, w - .012, 'v'], [.03, w - .012, 'v'], [.034, w - .018], [.062, w - .02], [.07, w - .03]].reverse(), 40);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * Math.PI, d = [0, Math.sin(a), Math.cos(a)], P = [[.05, w - .026], [.09, w - .021], [.13, w - .017], [.176, w - .014]].map(([r, x]) => [x, d[1] * r, d[2] * r]); condotto(Z, nome, 'lega', P, [[-.021, -.014], [.021, -.014], [.021, .003], [.013, .008], [-.013, .008], [-.021, .003]].map(p => [p[0], p[1]]), { su: [1, 0, 0], scala: t => [1.05 - .25 * Math.sin(t * Math.PI) + .35 * t * t, 1] }); const b = a + Math.PI / 5, c = [w - .022, Math.sin(b) * .05, Math.cos(b) * .05]; condotto(Z, nome, 'cromo', [c, add(c, [.012, 0, 0])], cerchio(.0085, 6)); }
  return Z;
}
export function disco(nome, r = .132) { const Z = new Pezzi(); tornio(Z, nome, 'ghisa', [[.075, .012, 'v'], [r, .012, 'v'], [r, -.01, 'v'], [.075, -.01]].reverse(), 48); tornio(Z, nome, 'ghisa', [[.001, .034, 'v'], [.07, .034, 'v'], [.075, .012]].reverse(), 36); return Z; }
export function tamburo(nome) { const Z = new Pezzi(); tornio(Z, nome, 'ghisa', [[.001, .03, 'v'], [.05, .03], [.115, .024], [.128, .01, 'v'], [.128, -.045, 'v'], [.05, -.05]].reverse(), 40); return Z; }
export function pinza(nome) { const Z = new Pezzi(), G = []; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 - .5 + i / 8; const q = (r, x) => [x, Math.sin(a) * r, Math.cos(a) * r]; G.push([q(.082, .034), q(.142, .034), q(.146, .02), q(.146, -.035), q(.082, -.05), q(.082, .034)]); } griglia(Z, nome, 'ghisa', G, { gira: false, doppio: true }); return Z; }
