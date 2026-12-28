// Particolari esterni. dettagli() lavora sulla meta' sinistra (poi specchiata), unici() su cio' che non e' simmetrico o sta in mezzo.
import { add, bombato, cerchio, condotto, croce, DOM, FILO, griglia, nastro, norm, pannello, punto, S, scatola, tornio, tubo } from './costruttore.mjs';
import { allunga, antiorario, area, dentro, facce, faccia, ricampiona, ritira } from './piano.mjs';

export const conca = h => [[[0, 0, -90], [0, -h, -90]]]; // pareti verso il basso
const conH = (h, o = {}) => ({ gioco: 0, bordi: conca(h), ...o });
const corda = (P, z) => { const u = []; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z)) u.push(P[j][0] + (z - P[j][1]) / (P[i][1] - P[j][1]) * (P[i][0] - P[j][0])); return u.sort((a, b) => a - b); };
const retta = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => v + (b[k] - v) * i / n));
const sagoma = (P, g = 1) => ricampiona(P, .02, true, 50);
// ritira un contorno tenendo sulla mezzeria i punti che ci stanno
export const ritM = (P, d) => { const Q = ritira(antiorario(P), d), R = antiorario(P); return Q.map((q, i) => R[i][0] < 2e-4 ? [0, q[1]] : q).filter((q, i, a) => q[0] >= 0 && (!i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 1e-4)); };

export function dettagli(Z, G) { // G: linee e utilita' passate dalla carrozzeria
  const { D, vista, togli, MUSO, CODA, ALTO, Fv, faro, nebbia, fan, lun, nic, an, curva } = G, in_ = (dom, P) => P.map(p => DOM[dom].a(p));
  // fascia nera laterale del parabrezza
  pannello(Z, 'corpo', 'nero', 'alto', faccia(Fv, .655, -1.15, 'montante parabrezza'), { gioco: .0008, bordi: FILO, passo: .05, quota: -.0015 });

  // --- fari ---
  const sep = allunga(D('faro_sep', 'muso', 2), .02), Ff = facce([[...faro, faro[0]], sep]), fA = faccia(Ff, .8, .72, 'freccia'), fB = faccia(Ff, .5, .72, 'faro');
  pannello(Z, 'faro_S', 'faro_int', 'muso', ritira(antiorario(fB), .001), conH(.05, { passo: .03, matBordo: 'nero' })); pannello(Z, 'faro_S', 'freccia_AS', 'muso', ritira(antiorario(fA), .001), conH(.028, { passo: .03, matBordo: 'nero' }));
  for (const [u, r, m] of [[.555, .046, 'anabb_S'], [.665, .044, 'abbagl_S']]) { const q = punto('muso', u, .722), a = u / S, d = [Math.sin(a) * .35, -Math.cos(a * .35), 0]; parabola(Z, 'faro_S', m, add(q.p, q.n, -.052), norm(d), r); }
  pannello(Z, 'vetro_faro_S', 'faro_vetro', 'muso', ritira(antiorario(faro), .0015), { gioco: 0, bordi: [[[0, -.004, 80], [0, -.001, 60]], [[0, -.001, 50], [.004, .001, 6]]], passo: .03, uv: q => [q[0] * 3, q[1] * 3] });
  nastro(Z, 'faro_S', 'nero', 'muso', [...ritira(antiorario(faro), .0005), ritira(antiorario(faro), .0005)[0]], .0045, .0004); nastro(Z, 'faro_S', 'nero', 'muso', sep.slice(1, -1), .004, .0014);

  // --- mascherina ---
  const cal = antiorario(MUSO.cal.map(p => [Math.max(0, p[0]), p[1]])); pannello(Z, 'corpo', 'buio', 'muso', cal, conH(.045, { passo: .04, matBordo: 'vernice' }));
  for (const z of [.694, .709, .724, .739, .753]) { const c = corda(cal, z), b = Math.max(...c); nastro(Z, 'corpo', 'plastica', 'muso', retta([0, z], [b - .002, z], 14), .0055, -.02, .003); } for (const u of [0, .07, .14, .21, .28, .335]) nastro(Z, 'corpo', 'plastica', 'muso', [[u, .686], [u, .72], [u, .756]].filter(p => dentro(cal, Math.max(p[0], .001), p[1])), .004, -.0215);

  // --- fascia nera davanti, con la fessura in alto ---
  const Fs = facce([MUSO.mezz, MUSO.strSu, MUSO.strGiu, curva([[-.02, .6], [.35, .6005], [.47, .604], [.54, .612], [.575, .622], [.585, .64]])]), so = { passo: .05, bordi: bombato(.017, .018) };
  pannello(Z, 'paraurti_A', 'plastica', 'muso', faccia(Fs, .2, .55, 'fascia davanti'), so); pannello(Z, 'paraurti_A', 'buio', 'muso', faccia(Fs, .2, .615, 'fessura'), { gioco: 0, bordi: [], passo: .05, quota: .002 });
  // porta targa: un cuneo dritto davanti alla fascia
  scatola(Z, 'paraurti_A', 'plastica', [.135, -2.357, .4735], [.27, .03, .122], .004, p => [p[0], p[1] - p[2] * .17, p[2]]);

  // --- presa bassa e fendinebbia ---
  const presa = MUSO.presa.map(p => [Math.max(0, p[0]), p[1]]); pannello(Z, 'paraurti_A', 'buio', 'muso', presa, conH(.03, { passo: .04, matBordo: 'vernice' }));
  const pv = P => in_('muso', vista(9, 0, 320, 2.2, P)); pannello(Z, 'paraurti_A', 'nebbia_int_S', 'muso', ritira(antiorario(nebbia), .002), conH(.022, { passo: .03, matBordo: 'cromo' })); pannello(Z, 'vetro_nebbia_S', 'faro_vetro', 'muso', ritira(antiorario(nebbia), .002), { gioco: 0, bordi: [[[0, -.01, 90], [0, -.004, 70]], [[0, -.004, 50], [.004, -.001, 6]]], passo: .03, uv: q => [q[0] * 3, q[1] * 3] });
  pannello(Z, 'paraurti_A', 'plastica', 'muso', sagoma(pv([[350, 453], [447, 452], [458, 548], [364, 545]])), { passo: .05, quota: -.012 }); pannello(Z, 'paraurti_A', 'vernice', 'muso', sagoma(pv([[452, 453], [474, 453], [486, 552], [464, 549]])), { passo: .05, quota: -.008, bordi: [[[0, -.02, 90], [0, 0, 80]]] });
  for (const z of [.345, .372, .398]) nastro(Z, 'paraurti_A', 'plastica', 'muso', retta([0, z], [.475, z], 16), z === .372 ? .009 : .005, z === .372 ? -.01 : -.018, .003); for (const u of [.145, .29, .43]) nastro(Z, 'paraurti_A', 'plastica', 'muso', retta([u, .325], [u, .414], 3), .005, -.013);
  // labbro nero sotto il paraurti
  const G1 = []; for (let i = 0; i <= 40; i++) { const u = i / 40 * 1.045, r = punto('muso', u, .287), a = u / S, d = norm([r.n[0], r.n[1], 0]), k = 1 - .8 * Math.max(0, (u - .72) / .325) ** 1.3, zb = q => .287 - (.287 - q) * (1 - .28 * Math.max(0, (u - .72) / .325)); G1.push([[-.004, .287], [.008 * k, .2845], [.019 * k, .272], [.024 * k, .25], [.026 * k, .225], [.021 * k, .204], [.008 * k, .194], [-.05, .196]].map(([o, z]) => [o, zb(z)]).map(([o, z]) => [r.p[0] + d[0] * o, r.p[1] + d[1] * o, z])); }
  griglia(Z, 'paraurti_A', 'plastica', G1, { gira: false }); { const q = u => punto('muso', u, .26); for (const [a, b] of [[.62, .655], [.66, .695], [.7, .74]]) { const A = q(a), C = q(b), m = p => { const d = norm([p.n[0], p.n[1], 0]); return z => [p.p[0] + d[0] * .0255, p.p[1] + d[1] * .0255, z]; }; griglia(Z, 'paraurti_A', 'buio', [[m(A)(.226), m(C)(.226)], [m(A)(.258), m(C)(.258)]], { gira: true }); } }

  // --- fanali ---
  pannello(Z, 'fanale_S', 'fanale_nero', 'coda', ritira(antiorario(fan), .0015), { gioco: 0, bordi: [[[0, -.012, 90], [0, 0, 80]], [[0, 0, 50], [.005, .003, 8]]], passo: .03 });
  const f4 = P => in_('coda', vista(4, 450, 40, 4.5, P)), lente = (m, P, q) => pannello(Z, 'fanale_S', m, 'coda', ricampiona(antiorario(P), .012, true, 50), { gioco: 0, bordi: [[[0, .002, 80], [0, q - .001, 70]], [[0, q - .001, 45], [.003, q, 6]]], passo: .025, uv: p => [p[0] * 8, p[1] * 8] });
  lente('stop_S', curva([[62, 540], [70, 475], [85, 430], [125, 390], [200, 376], [320, 372], [400, 380], [460, 410], [485, 465], [470, 530], [420, 580], [330, 603], [200, 610], [110, 612], [75, 590], [62, 540]].map(p => f4([p])[0]).filter(Boolean), .012).slice(0, -1), .0055);
  lente('freccia_PS', f4([[78, 372], [82, 300], [105, 230], [150, 165], [215, 118], [322, 92], [322, 350], [230, 352], [150, 362]]), .0045); lente('retro_S', f4([[68, 630], [316, 627], [316, 700], [80, 712]]), .0045);

  // --- lunotto e portellone ---
  const li = ritM(lun, .03); pannello(Z, 'lunotto', 'nero_lucido', 'coda', togli(lun, li), { gioco: .0012, bordi: FILO, passo: .04, quota: -.001 }); pannello(Z, 'lunotto', 'vetro', 'coda', li, { gioco: 0, bordi: [], passo: .06, quota: -.0012 });
  const ce = curva(in_('coda', vista(14, 140, 90, 2.5, [[391, 456], [470, 457], [512, 461], [526, 476], [528, 505], [523, 540], [508, 557], [470, 561], [391, 562]])), .02).map((p, i, a) => i === 0 || i === a.length - 1 ? [0, p[1]] : p);
  pannello(Z, 'portellone', 'vernice', 'coda', togli(nic, ce), { passo: .025, bordi: [[[0, -.012, 90], [0, -.001, 85]], [[0, -.001, 60], [.006, .003, 6]]] }); pannello(Z, 'portellone', 'vernice', 'coda', ce, conH(.03, { passo: .05 }));
  const ri = curva([...in_('coda', vista(14, 140, 90, 2.5, [[545, 462], [570, 461], [578, 475], [575, 510], [560, 550], [545, 562], [535, 555], [532, 510], [535, 475]]))], .012); pannello(Z, 'portellone', 'catarifrangente', 'coda', ri, { gioco: 0, passo: .02, bordi: [[[0, 0, 85], [0, .005, 75]], [[0, .005, 50], [.005, .0065, 6]]] });
  scatola(Z, 'portellone', 'plastica', [.09, 2.318, .905], [.1, .02, .014], .004); scatola(Z, 'portellone', 'luce_targa', [.09, 2.318, .8972], [.07, .014, .004], .001);
  nastro(Z, 'portellone', 'buio', 'coda', [...Array(9)].map((_, i) => { const a = i / 8 * Math.PI / 2; return [.066 * Math.cos(a), .579 - .018 * Math.sin(a)]; }).reverse(), .004, .0006);
  for (const o of [0]) { const q = punto('coda', DOM.coda.a([.325, 2.085, 1.62])[0], 1.622); if (q) scatola(Z, 'portellone', 'plastica', add(q.p, q.n, .004), [.022, .05, .016], .006, p => inclina(p, .8)); } // cerniere del lunotto
  pannello(Z, 'portellone', 'stop3', 'alto', ricampiona([[0, 2.036], [.1, 2.031], [.142, 2.035], [.155, 2.05], [.153, 2.078], [.135, 2.088], [0, 2.092]], .012), { gioco: 0, passo: .02, bordi: [[[0, 0, 85], [0, .004, 75]], [[0, .004, 50], [.005, .006, 6]]] });

  // --- specchio ---
  specchietto(Z);
  // --- tetto: mancorrente e pinna dello spoiler ---
  const mx = y => .486 + (y - .143) * .0165, mc = y => { const q = punto('alto', mx(y), y).p; return [mx(y), y, q[2]]; }, R = []; for (let i = 0; i <= 44; i++) { const y = .143 + 1.75 * i / 44, h = .021 * Math.min(1, Math.sqrt(Math.min(i, 44 - i) / 1.6)); R.push([mx(y), y, mc(y)[2] + h - .006]); }
  condotto(Z, 'corpo', 'plastica', R, [[-.0125, -.012], [.0125, -.012], [.0125, .001], [.006, .007], [-.006, .007], [-.0125, .001]].map(p => [p[0], p[1]])); pannello(Z, 'corpo', 'plastica', 'alto', ricampiona([[.475, 1.865], [.55, 1.865], [.556, 1.915], [.51, 1.9], [.47, 1.895]], .02, true), { passo: .04, bordi: bombato(.012, .012) });
  { // pinna verniciata che sale dal tetto alla traversa
    const base = y => punto('alto', .505, y).p[2] - .002, n = 14, A = [], C = []; for (let i = 0; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t), x = .515 - .125 * e, z0 = base(1.66), z = z0 + (1.782 - z0) * Math.sin(t * Math.PI / 2) ** .9, y0 = 1.47 + (1.6 - 1.47) * e, y1 = 1.86 + (1.69 - 1.86) * Math.min(1, t * 1.5), s = .016 - .007 * t; A.push([[x + s, y0, z], [x + s * 1.1, (y0 + y1) / 2, z + .002], [x + s, y1, z]]); C.push([[x - s, y0, z], [x - s * 1.1, (y0 + y1) / 2, z + .002], [x - s, y1, z]]); }
    griglia(Z, 'corpo', 'vernice', A.map((a, i) => [C[i][0], ...a, C[i][2], C[i][1], C[i][0]]), { gira: false });
    const T = []; for (let i = 0; i <= 12; i++) { const x = .395 * (1 - i / 12), z = 1.783 + .012 * (1 - (x / .395) ** 2); T.push([x, 1.645, z]); } condotto(Z, 'corpo', 'plastica', T, [[-.045, -.002], [.045, -.002], [.042, .008], [.02, .012], [-.025, .012], [-.043, .006]], { tappi: true }); condotto(Z, 'corpo', 'vernice', T.map(p => [p[0], p[1], p[2] - .004]), [[-.044, -.009], [.044, -.009], [.045, .002], [-.045, .002]], { tappi: true });
  }
  // --- frecce laterali sulla fascia ---
  { const c = [-1.03, .5905], E = Array.from({ length: 16 }, (_, i) => [c[0] + .02 * Math.cos(i / 8 * Math.PI), c[1] + .0135 * Math.sin(i / 8 * Math.PI)]); pannello(Z, 'corpo', 'freccia_LS', 'lato', E, { gioco: 0, passo: .02, quota: .011, bordi: [[[0, -.002, 85], [0, .004, 70]], [[0, .004, 45], [.004, .006, 6]]] }); }
  passaruota(Z, G.LATO);
}
const inclina = (p, a) => [p[0], p[1] * Math.cos(a) + p[2] * Math.sin(a), -p[1] * Math.sin(a) + p[2] * Math.cos(a)];

function parabola(Z, n, m, c, d, r) { // paraboloide cromato rivolto verso d, con la lampadina
  const a = norm(croce([0, 0, 1], d)), b = croce(d, a), G = []; for (let j = 0; j <= 7; j++) { const t = j / 7; G.push(Array.from({ length: 25 }, (_, i) => { const w = i / 24 * 2 * Math.PI, q = r * t; return add(add(add(c, a, q * Math.cos(w)), b, q * Math.sin(w)), d, .042 * t * t); })); } griglia(Z, n, m, G, { gira: false, uv: (p, u, v) => [.5 + v * .5 * Math.cos(u * 6.283), .5 + v * .5 * Math.sin(u * 6.283)] });
  tubo(Z, n, 'cromo', [c, add(c, d, .022), add(c, d, .026)], .007, 10, { scala: t => t > .9 ? .6 : 1 });
}

function specchietto(Z) {
  const A = [[.7, -1.63, 1.03, .012, .012], [.735, -1.58, 1.062, .034, .026], [.765, -1.52, 1.092, .049, .038], [.79, -1.455, 1.118, .057, .05], [.82, -1.395, 1.138, .061, .06], [.858, -1.345, 1.153, .066, .071], [.905, -1.315, 1.16, .072, .078], [.95, -1.3, 1.163, .069, .074], [.985, -1.292, 1.163, .055, .058], [1.005, -1.288, 1.162, .034, .036], [1.012, -1.287, 1.162, .004, .004]];
  const P = [], n = A.length; for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 4; k++) { const t = k / 4, g = (e) => { const a = A[Math.max(0, i - 1)][e], b = A[i][e], c = A[i + 1][e], d = A[Math.min(n - 1, i + 2)][e]; return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); }; P.push([0, 1, 2, 3, 4].map(g)); } P.push(A.at(-1));
  const Y = -1.247, G = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), l = norm(croce([0, 0, 1], T)), u = croce(T, l); return Array.from({ length: 29 }, (_, k) => { const w = k / 28 * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), q = add(add(p, l, p[3] * Math.sign(c) * Math.abs(c) ** .85), u, p[4] * Math.sign(s) * Math.abs(s) ** .85); return [q[0], Math.min(q[1], Y), q[2]]; }); });
  griglia(Z, 'specchio_S', 'vernice', G, { gira: false });
  const c = [.913, Y, 1.161], E = (r, y) => Array.from({ length: 33 }, (_, i) => { const w = i / 32 * 2 * Math.PI; return [c[0] + .094 * r * Math.cos(w), y, c[2] + .072 * r * Math.sin(w) * (1 + .06 * Math.cos(w))]; }); griglia(Z, 'specchio_S', 'plastica', [E(1.04, Y - .002), E(1.03, Y + .003), E(.96, Y + .003), E(.94, Y - .006)], { gira: false }); griglia(Z, 'specchio_S', 'specchio', [E(.95, Y - .004), E(.5, Y - .004), E(.001, Y - .004)], { gira: false, uv: p => [(p[0] - c[0]) / .19 + .5, (p[2] - c[2]) / .15 + .5] });
  for (let i = 0; i < 8; i++) { const j = 7 + i * 1.15 | 0, p = P[j], q = P[j + 1], T = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), l = norm(croce([0, 0, 1], T)), u = croce(T, l), r = w => add(add(add(p, T, .002 * i), l, p[3] * 1.012 * Math.cos(w)), u, p[4] * 1.012 * Math.sin(w)), K = [1.75, 1.95, 2.15, 2.35].map(r); condotto(Z, 'specchio_S', 'buio', K, cerchio(.0042, 6), { su: T }); } // feritoie
}

function passaruota(Z, LATO) { // rivestimento scuro: segue il bordo dell'arco e rientra fino a mezzo metro dalla mezzeria
  for (const [P, w0] of [[LATO.arcoA, .5], [LATO.arcoP, .54]]) { const A = P.filter(p => p[1] > .245), c = [(A[0][0] + A.at(-1)[0]) / 2, .31], G = A.map(p => { const q = punto('lato', p[0], p[1]).p, d = Math.hypot(p[0] - c[0], p[1] - c[1]), k = (d + .006) / d, y = c[0] + (p[0] - c[0]) * k, z = c[1] + (p[1] - c[1]) * k; return [[q[0] - .01, y, z], [q[0] - .06, y, z], [w0 + .04, y, z], [w0, c[0] + (y - c[0]) * .9, c[1] + (z - c[1]) * .9], [w0 - .005, c[0], c[1]]]; }); griglia(Z, 'corpo', 'sottoscocca', G, { gira: A[0][0] > A.at(-1)[0] }); }
}

// ---- pezzi non simmetrici ----
const LET = { R: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[2, 3], [4, 0]]], E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]], N: [[[0, 0], [0, 6], [4, 0], [4, 6]]], A: [[[0, 0], [2, 6], [4, 0]], [[.8, 2.2], [3.2, 2.2]]], U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]], L: [[[0, 6], [0, 0], [3.6, 0]]], T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]], V: [[[0, 6], [2, 0], [4, 6]]], G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2.4, 3]]], S: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  s: [[[3.4, 3.5], [2.5, 4], [1, 4], [.3, 3.1], [1, 2.2], [2.6, 1.9], [3.4, 1], [2.6, 0], [1, 0], [.2, .5]]], p: [[[0, -2], [0, 4]], [[0, 3.2], [1, 4], [2.6, 4], [3.6, 3], [3.6, 1], [2.6, 0], [1, 0], [0, .8]]], a: [[[.5, 3.6], [1.5, 4], [2.8, 4], [3.5, 3], [3.5, 0]], [[3.5, 2.2], [1.2, 2.2], [.2, 1.2], [1, 0], [2.4, 0], [3.5, 1]]], c: [[[3.4, 3.4], [2.4, 4], [1.2, 4], [.2, 3], [.2, 1], [1.2, 0], [2.4, 0], [3.4, .6]]], e: [[[.2, 2], [3.6, 2], [3.6, 3], [2.6, 4], [1.2, 4], [.2, 3], [.2, 1], [1.2, 0], [2.6, 0], [3.5, .6]]], d: [[[3.6, 6], [3.6, 0]], [[3.6, 3.2], [2.6, 4], [1.2, 4], [.2, 3], [.2, 1], [1.2, 0], [2.6, 0], [3.6, .8]]], i: [[[2, 0], [2, 4]], [[2, 5.4], [2, 6]]], n: [[[0, 0], [0, 4]], [[0, 3], [1.2, 4], [2.6, 4], [3.5, 3], [3.5, 0]]], r: [[[0, 0], [0, 4]], [[0, 2.8], [1.2, 4], [2.6, 4]]],
  0: [[[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]], 1: [[[1, 5], [2.3, 6], [2.3, 0]]], 2: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]], 3: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]], [[3, 3], [1.5, 3]]], 6: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.4], [3, 3.3], [0, 3.3]]], 9: [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 3.6], [1, 2.7], [4, 2.7]]], '.': [[[1.6, 0], [2.2, .05]]], ' ': [] };
export function scritta(Z, nome, mat, dom, testo, u0, v0, h, dir, spess = .0028, q = .0015) { let x = 0; for (const ch of testo) { for (const t of LET[ch] ?? []) { const P = ricampiona(t.map(p => [u0 + dir * (x + p[0]) * h / 6 * .92, v0 + p[1] * h / 6]), .003); if (P.length > 1) nastro(Z, nome, mat, dom, P, spess, q, .0008); } x += ch === ' ' ? 3 : ch === '.' ? 3.2 : 5.6; } }

export function unici(Z, G) {
  const { vista } = G;
  // losanga sul cofano
  { const q = punto('muso', 0, .826), n = q.n, a = [1, 0, 0], b = croce(n, a).map(v => -v), up = b[2] > 0 ? b : b.map(v => -v), los = (r, h) => [[0, 1], [.78, 0], [0, -1], [-.78, 0], [0, 1]].map(([x, y]) => add(add(add(q.p, a, x * .047 * r), up, y * .061 * r), n, h)); const anello = (r0, r1) => griglia(Z, 'cofano', 'cromo', [los(r0, 0), los(r0 - .02, .007), los((r0 + r1) / 2, .0105), los(r1 + .02, .007), los(r1, .001)], { gira: true }); anello(1, .62); griglia(Z, 'cofano', 'nero', [los(1.1, .0004), los(.01, .0008)], { gira: true }); for (const s of [-1, 1]) condotto(Z, 'cofano', 'cromo', [los(.6, .004)[0], los(.6, .004)[s < 0 ? 3 : 1]].map((p, i) => add(p, n, 0)), cerchio(.0022, 6)); }
  scritta(Z, 'portellone', 'cromo', 'coda', 'RENAULT', Math.atan2(.65, 1.3) * S, .729, .023, -1, .0046); scritta(Z, 'portellone', 'cromo', 'coda', 'Espace', -Math.atan2(.491, 1.332) * S, .733, .024, -1, .0043);
  for (const [k, t] of [['22dT', '2.2 dT'], ['19dTi', '1.9 dTi'], ['20', '2.0'], ['20_16V', '2.0 16V'], ['V6', 'V6'], ['22dCi', '2.2 dCi']]) { scritta(Z, 'sigla_' + k, 'cromo', 'lato', t, -.998, .583, .017, 1, .0022, .0125); }
  // antenna
  { const b = punto('alto', 0, -.83), p = add(b.p, b.n, -.002); condotto(Z, 'corpo', 'plastica', [p, add(p, [0, .006, .012]), add(p, [0, .02, .026])], cerchio(.012, 10), { scala: t => 1 - .6 * t, su: [1, 0, 0] }); tubo(Z, 'antenna', 'plastica', [add(p, [0, .018, .024]), add(p, [0, .18, .15]), add(p, [0, .37, .285])], .0021, 6, { su: [1, 0, 0] }); }
  // tergicristalli: spazzola e braccio appoggiati al vetro (rette lette nella vista frontale; x cambia segno perche' li' la destra dell'auto e' a sinistra)
  const v9 = P => vista(9, 0, 0, 1, P.map(p => p)), alto = P => P.map(([x, y]) => { const q = punto('alto', x, y); return { p: q.p, n: q.n }; });
  const tergi = (nome, A, C, perno, gomito) => { const L = alto(retta(A, C, 10)); condotto(Z, nome, 'plastica', L.map(q => add(q.p, q.n, .012)), cerchio(.0055, 6, .009)); condotto(Z, nome, 'gomma', L.map(q => add(q.p, q.n, .003)), cerchio(.002, 6, .005)); const m = alto([[(A[0] + C[0]) / 2, (A[1] + C[1]) / 2]])[0], g = alto([gomito])[0], e = alto([perno])[0]; condotto(Z, nome, 'plastica', [add(e.p, e.n, .012), add(g.p, g.n, .026), add(m.p, m.n, .021)], [[-.009, -.003], [.009, -.003], [.007, .004], [-.007, .004]], { scala: t => 1.2 - .5 * t }); condotto(Z, nome, 'plastica', [add(e.p, e.n, -.01), add(e.p, e.n, .02)], cerchio(.015, 12), { su: [1, 0, 0] }); };
  tergi('tergi_D', [-.647, -1.508], [-.18, -1.655], [.0, -1.735], [-.12, -1.695]); tergi('tergi_S', [-.2, -1.645], [.47, -1.592], [.48, -1.665], [.34, -1.66]);
  // tergilunotto
  { const P = retta([.06, 1.064], [-.5, 1.07], 12).map(([x, z]) => punto('coda', Math.atan2(x, 1.33) * S, z)); condotto(Z, 'tergi_P', 'plastica', P.map((q, i) => add(q.p, q.n, .016)), [[-.004, -.011], [.004, -.011], [.004, .011], [-.004, .011]], { scala: t => 1.35 - .75 * t, su: [0, 1, 0] }); condotto(Z, 'tergi_P', 'gomma', P.slice(3).map(q => add(q.p, q.n, .005)), cerchio(.003, 6, .006), { su: [0, 1, 0] }); const q = P[0]; condotto(Z, 'tergi_P', 'plastica', [add(q.p, q.n, -.002), add(q.p, q.n, .026)], cerchio(.021, 14), { su: [0, 0, 1] }); const u = punto('coda', 0, 1.166); scatola(Z, 'portellone', 'plastica', add(u.p, u.n, .004), [.018, .014, .034], .005); }
}
