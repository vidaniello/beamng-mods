// Ossatura della scocca: 64 nodi portanti (celle tutte collegate) piu' una "pelle" di nodi leggeri sulla lamiera. La pelle serve alle maglie: con nodi radi
// i vertici vicini seguono nodi diversi e lontani, e negli urti la lamiera si strappa in punte. Regole: griglia regolare, vicini collegati fra loro (piega
// insieme), un vicino saltato collegato piu' debole (niente spigoli vivi), puntoni fra file successive (una fila non scavalca l'altra).
const lr = L => L.flatMap(([n, x, y, z, o]) => [[n + 'l', x, y, z, ...(o ? [o] : [])], [n + 'r', -x, y, z, ...(o ? [o] : [])]]), doppi = L => lr(L).map(n => [n[0].endsWith('lr') ? n[0].slice(0, -2) + 'rr' : n[0], ...n.slice(1)]);
export const spec = n => n.endsWith('l') ? n.replace(/l+$/, m => 'r'.repeat(m.length)) : n;
const due = B => B.flatMap(b => { const s = [spec(b[0]), spec(b[1]), ...b.slice(2)]; return s[0] === b[0] && s[1] === b[1] ? [b] : [b, s]; }), dentro = { collision: false, selfCollision: false };

export const TELAIO = [
  ...lr([['b1', .79, -1, .26]]), ['b1', 0, -1, .26], ...lr([['b2', .79, .05, .26]]), ['b2', 0, .05, .26], ...lr([['b3', .77, 1.04, .27]]), ['b3', 0, 1.04, .27], ...lr([['b4', .7, 1.86, .32]]), ['b4', 0, 1.86, .32],
  ...lr([['b5', .755, -1.36, 1.03]]), ['b5', 0, -1.64, 1.07], ...lr([['b6', .755, .05, 1.06]]), ['b6', 0, .05, 1.06, dentro], ...lr([['b7', .745, 1.04, 1.1]]), ['b7', 0, 1.04, 1.1, dentro], ...lr([['b8', .77, 1.78, 1.12]]), ['b8', 0, 1.78, 1.1, dentro],
  ...lr([['rf1', .57, -.76, 1.59]]), ['rf1', 0, -.87, 1.61], ...lr([['rf2', .6, .17, 1.65]]), ['rf2', 0, .17, 1.69], ...lr([['rf3', .59, .95, 1.66]]), ['rf3', 0, .95, 1.7], ...lr([['rf4', .57, 1.84, 1.655]]), ['rf4', 0, 1.86, 1.69],
  ...doppi([['f1l', .66, -1.97, .33]]), ...lr([['f1', .4, -2.1, .33]]), ['f1', 0, -2.13, .33], ...lr([['f2', .75, -1.88, .42]]), ['f2', 0, -1.55, .27],
  ...doppi([['f3l', .67, -1.98, .7]]), ...lr([['f3', .4, -2.1, .7]]), ['f3', 0, -2.14, .7], ...lr([['f4', .795, -1.6, .87]]), ['f4', 0, -1.58, .93, dentro],
  ...doppi([['r1l', .67, 2.1, .33]]), ...lr([['r1', .38, 2.21, .33]]), ['r1', 0, 2.24, .33], ...doppi([['r2l', .73, 2.08, .62]]), ...lr([['r2', .38, 2.2, .6]]), ['r2', 0, 2.23, .6], ...lr([['r3', .72, 2.0, 1.12]]),
];
export const PELLE = [
  ...lr([['pa1', .815, -1.0, .5], ['pa2', .83, -1.0, .78], ['pa4', .795, -1.03, 1.0], ['pa3', .845, -1.4, .75], ['pa5', .835, -1.75, .71], ['pa6', .775, -1.87, .83]]), // parafango, intorno alla ruota
  ...lr([['c5', .4, -1.55, 1.07], ['ws1', .35, -1.235, 1.37], ['m1', .67, -1.06, 1.33], ['rfm', .3, -.84, 1.6]]), ['ws1', 0, -1.265, 1.385], // parabrezza e montante
  ...lr([['rm1', .585, -.3, 1.645], ['rm2', .6, .56, 1.655], ['rm3', .585, 1.4, 1.65]]), ['rm1', 0, -.33, 1.665], ['rm2', 0, .56, 1.69], ['rm3', 0, 1.4, 1.69], // tetto
  ...lr([['p2', .76, .05, .66], ['m2', .645, .11, 1.36], ['m3', .645, 1.02, 1.38], ['m4', .685, 1.9, 1.38]]), // montanti
  ...lr([['s1', .79, -.47, .26], ['s2', .78, .55, .265], ['s3', .4, 1.45, .5]]), ['s1', 0, -.47, .26], ['s2', 0, .55, .265], ['s3', 0, 1.45, .5], // pavimento e longheroni
  ...lr([['q1', .815, 1.1, .74], ['q2', .84, 1.436, .77], ['q3', .82, 1.8, .78], ['q4', .76, 1.41, 1.1]]), // fiancata posteriore
  ...lr([['ti1', .5, -1.44, .72, dentro], ['ti2', .47, -1.86, .42, dentro], ['ti3', .5, 1.44, .7, dentro]]), // cupole delle sospensioni e longheroni del vano: passaruota interni
];
export const centrale = n => /^(b\d|rf\d|f\d|r\d)$/.test(n); // sulla mezzeria arrivano piu travi: pesano di piu, a parita di stabilita
export const pesoNodo = n => centrale(n) ? T.pesoCentro : /^b\d/.test(n) ? T.pesoFianco : T.pesoPunte;
export const NODI = [...TELAIO, ...PELLE], POS = new Map(NODI.map(n => [n[0], n.slice(1, 4)]));
const D = (a, b) => { const p = POS.get(a), q = POS.get(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// gruppi: ogni maglia segue solo i nodi che le stanno intorno
const nome = n => n.replace(/[lr]+$/, ''), base = n => /^(rf|rm|r)\d|^rfm/.test(n) ? n.match(/^(rfm|rf\d|rm\d|r\d)/)[0] : nome(n), centro = n => base(n) === n;
export const gruppi = n => { const b = base(n), g = []; if (!(centro(n) && /^(b[1-4678]|f4|f2|s\d)$/.test(b))) g.push('corpo'); if (/^(b[1-4]|s\d|f[12]|r1)$/.test(b)) g.push('pavimento'); if (/^(b\d|s\d|rf\d|rfm|rm\d|m\d|p2|pa4|c5|q[14]|r3|ti3)$/.test(b)) g.push('abitacolo'); if (/^f[13]$/.test(b)) g.push('muso'); if (/^(f\d|b1|b5|c5|pa\d|ti[12])$/.test(b)) g.push('vano'); if (/^(b\d|rf\d)$/.test(b)) g.push('g_gabbia'); if (/^(b5|c5|ws1|m1|rf1|rfm)$/.test(b)) g.push('g_parabrezza'); if (/^(b5|pa4|m1|rf1)l$/.test(n)) g.push('g_tri_S'); if (/^(b5|pa4|m1|rf1)r$/.test(n)) g.push('g_tri_D'); return g; };

// celle a otto (o piu') nodi collegate fra tutti: spigoli, diagonali di faccia e interne
function celle() {
  const o = new Map(), metti = (L, zona) => { for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const [a, b] = [L[i], L[j]], k = [a, b].sort().join('|'); if (!o.has(k)) o.set(k, { a, b, zona }); } };
  for (const s of ['l', 'r']) { const n = k => k + s, nn = k => k + s + s;
    metti(['b1', n('b1'), 'b2', n('b2'), 'b5', n('b5'), 'b6', n('b6')], 'abit'); metti(['b2', n('b2'), 'b3', n('b3'), 'b6', n('b6'), 'b7', n('b7')], 'abit'); metti(['b3', n('b3'), 'b4', n('b4'), 'b7', n('b7'), 'b8', n('b8')], 'abit');
    metti(['b1', n('b1'), 'b5', n('b5'), 'f2', n('f2'), 'f4', n('f4')], 'muso'); metti(['f2', n('f2'), 'f4', n('f4'), 'f1', n('f1'), nn('f1'), 'f3', n('f3'), nn('f3')], 'punta');
    metti(['b4', n('b4'), 'b8', n('b8'), 'r1', n('r1'), nn('r1'), 'r2', n('r2'), nn('r2'), n('r3')], 'coda');
    metti(['b5', n('b5'), 'b6', n('b6'), 'rf1', n('rf1'), 'rf2', n('rf2')], 'tetto'); metti(['b6', n('b6'), 'b7', n('b7'), 'rf2', n('rf2'), 'rf3', n('rf3')], 'tetto'); metti(['b7', n('b7'), 'b8', n('b8'), 'rf3', n('rf3'), 'rf4', n('rf4')], 'tetto'); metti([n('r3'), n('rf4'), 'rf4', n('b8'), n('rf3')], 'tetto'); }
  for (const [a, b] of [['b1l', 'b1r'], ['b2l', 'b2r'], ['b3l', 'b3r'], ['b5l', 'b5r'], ['b7l', 'b7r'], ['b8l', 'b8r'], ['rf1l', 'rf1r'], ['rf2l', 'rf2r'], ['rf3l', 'rf3r'], ['rf4l', 'rf4r'], ['f1ll', 'f1rr'], ['f3ll', 'f3rr'], ['r1ll', 'r1rr'], ['r2ll', 'r2rr'], ['b1l', 'b3l'], ['b1r', 'b3r'], ['b1', 'b3'], ['f1l', 'f1r'], ['f3l', 'f3r'], ['r1l', 'r1r'], ['r2l', 'r2r'], ['f1ll', 'b1l'], ['f1rr', 'b1r'], ['f3ll', 'b5l'], ['f3rr', 'b5r'], ['r3l', 'b7l'], ['r3r', 'b7r'], ['r3l', 'r3r']]) o.set([a, b].sort().join('|'), { a, b, zona: 'lungo' });
  return [...o.values()];
}
const VETRO = { parabrezza: [['ws1', 'b5'], ['ws1', 'c5l'], ['ws1', 'c5r'], ['ws1l', 'c5l'], ['ws1r', 'c5r'], ['ws1l', 'b5l'], ['ws1r', 'b5r'], ['ws1', 'rf1'], ['ws1l', 'rfml'], ['ws1r', 'rfmr'], ['ws1l', 'm1l'], ['ws1r', 'm1r'], ['ws1', 'ws1l'], ['ws1', 'ws1r']], fianco_L: [['q4l', 'm3l'], ['q4l', 'rm3l'], ['b8l', 'm4l'], ['m3l', 'rm3l'], ['m4l', 'rm3l']], fianco_R: [['q4r', 'm3r'], ['q4r', 'rm3r'], ['b8r', 'm4r'], ['m3r', 'rm3r'], ['m4r', 'rm3r']], faro_L: [['f3l', 'f3ll'], ['f1ll', 'f3ll'], ['f1l', 'f3ll'], ['f3ll', 'f4l'], ['f2l', 'f3ll'], ['pa5l', 'f3ll']], faro_R: [['f3r', 'f3rr'], ['f1rr', 'f3rr'], ['f1r', 'f3rr'], ['f3rr', 'f4r'], ['f2r', 'f3rr'], ['pa5r', 'f3rr']], fanale_L: [['r2ll', 'r3l'], ['b8l', 'r2ll'], ['b8l', 'r3l'], ['r1ll', 'r2ll'], ['q3l', 'r3l'], ['q3l', 'r2ll']], fanale_R: [['r2rr', 'r3r'], ['b8r', 'r2rr'], ['b8r', 'r3r'], ['r1rr', 'r2rr'], ['q3r', 'r3r'], ['q3r', 'r2rr']] };
const gruppoRottura = (a, b) => { const k = [a, b].sort().join(); for (const [g, L] of Object.entries(VETRO)) if (L.some(p => [...p].sort().join() === k)) return g; return null; };
// taratura (si regola con urti.mjs)
export const T = { telaio: 1, montanti: 1.15, montantiPelle: 1.3, pelle: 9000, lontano: 4500, vicino: .66, oltre: 1.0, kPelle: 440000, cPelle: 130, kTelaio: 820000, cTelaio: 340, pesoTelaio: 5.2, pesoCentro: 7.2, pesoFianco: 5.4, pesoPunte: 3.85, pesoPelle: 2.6, puntoni: 45000, fianco: 30000, soglia: 2.4 };
export function traviScocca({ testaB, NORM, INF }) {
  const righe = [testaB, { ...NORM, beamStrength: INF }, { beamSpring: T.kTelaio, beamDamp: T.cTelaio }], per = new Map(), gia = new Set(), segna = (a, b) => { const k = [a, b].sort().join('|'); if (gia.has(k)) return false; gia.add(k); return true; };
  const riga = (a, b) => { const g = gruppoRottura(a, b); return g ? [a, b, { deformGroup: g + '_break', deformationTriggerRatio: g === 'parabrezza' ? .012 : .02 }] : [a, b]; }, metti = (def, e, a, b) => { const k = Math.round(def) + '|' + e; if (!per.has(k)) per.set(k, []); per.get(k).push(riga(a, b)); }, scrivi = () => { for (const [k, L] of [...per].sort((a, b) => b[0].split('|')[0] - a[0].split('|')[0])) { const [d, e] = k.split('|'); righe.push({ beamDeform: +d, deformLimitExpansion: e ? +e : '' }, ...L); } per.clear(); };
  for (const { a, b, zona } of celle()) {
    const p = POS.get(a), q = POS.get(b), d = [0, 1, 2].map(i => Math.abs(p[i] - q[i])), l = Math.hypot(...d), asse = d.findIndex(v => v > .93 * l); let def;
    if (zona === 'lungo') def = a.startsWith('b') ? 15000 : 4000; else if (zona === 'tetto') def = a.startsWith('rf') && b.startsWith('rf') ? (asse === 0 ? 16000 : 7000) : a.startsWith('b') !== b.startsWith('b') ? (/l$|r$/.test(a) && a.slice(-1) === b.slice(-1) && a.length > 2 ? 15000 : 5200) * T.montanti : 12000;
    else if (zona === 'abit') def = asse === 0 ? 70000 : asse === 1 ? 11000 : asse === 2 ? 20000 : 14000; else if (zona === 'muso') def = asse === 0 ? 22000 : asse === 1 ? 10000 : asse === 2 ? 20000 : 8000; else def = asse === 0 ? 10000 : asse === 1 ? 8000 : asse === 2 ? 16000 : zona === 'coda' ? 5000 : 5500;
    segna(a, b); metti(def * T.telaio, asse >= 0 && zona !== 'lungo' ? 1.2 : '', a, b);
  }
  scrivi();
  // pelle: ogni nodo con tutti i vicini, piu' debole con quelli saltati
  righe.push({ beamSpring: T.kPelle, beamDamp: T.cPelle }); const pelle = new Set(PELLE.map(n => n[0])), tutti = NODI.map(n => n[0]);
  for (const a of pelle) for (const b of tutti) { if (a === b) continue; const l = D(a, b), forte = /^s\d/.test(a) || /^s\d/.test(b) ? T.soglia : /^(p\d|ti)/.test(a) || /^(p\d|ti)/.test(b) ? 1.6 : /^m\d/.test(a) || /^m\d/.test(b) ? T.montantiPelle : 1; if (l < T.vicino) { if (segna(a, b)) metti(T.pelle * forte, 1.15, a, b); } else if (l < T.oltre) { if (segna(a, b)) metti(T.lontano * forte, '', a, b); } }
  scrivi();
  // puntoni: impediscono lo schiacciamento completo dell'abitacolo e che due file di nodi si scavalchino
  righe.push({ deformLimitExpansion: '' }, { beamPrecompression: .74, beamType: '|SUPPORT', beamLongBound: 7 }, { beamSpring: 900000, beamDamp: 200, beamDeform: 26000 }, ...due([['b2', 'rf2l'], ['b2l', 'rf2'], ['b1', 'rf1l'], ['b1l', 'rf1'], ['b2', 'rf1l'], ['b2l', 'rf1'], ['b3', 'rf3l'], ['b3l', 'rf3'], ['b4', 'rf4l'], ['b4l', 'rf4'], ['b3', 'rf2l'], ['b4', 'rf3l'], ['b3', 'rf4l'], ['b1', 'rf2l']]), { beamPrecompression: .64 }, ['b2', 'rf2'], ['b1', 'rf1'], ['b3', 'rf3'], ['b4', 'rf4'],
    { beamPrecompression: .5 }, { beamSpring: 420000, beamDamp: 100, beamDeform: T.puntoni }, ...due([['f3ll', 'f4l'], ['f3ll', 'pa5l'], ['pa5l', 'pa3l'], ['pa3l', 'pa2l'], ['f4l', 'b5l'], ['f1ll', 'f2l'], ['f2l', 'b1l'], ['f1l', 'f2'], ['f1', 'f2'], ['f2', 'b1'], ['f3', 'f4'], ['f3l', 'f4'], ['f3l', 'f4l'], ['f4', 'b5'], ['b5l', 'pa4l'], ['c5l', 'b1l'], ['b5', 'b1'], ['r2ll', 'q3l'], ['q3l', 'q2l'], ['q2l', 'q1l'], ['r1ll', 'b4l'], ['r1l', 'b4'], ['r1', 'b4'], ['r2', 'b4'], ['r2l', 'b4l'], ['r3l', 'q4l'], ['r2ll', 'b8l'], ['b4l', 'b3l'], ['b4', 'b3'], ['q3l', 'b3l'], ['m4l', 'm3l'], ['b8l', 'b7l'], ['m1l', 'ws1'], ['pa3l', 'ti1l'], ['pa5l', 'ti2l'], ['ti2l', 'ti1l'], ['ti1l', 'b1l'], ['f3l', 'ti2l'], ['f1l', 'ti2l'], ['r2l', 'ti3l'], ['b5l', 'c5l'], ['c5l', 'b5'], ['ws1', 'b5'], ['ws1l', 'c5l'], ['rf1', 'ws1'], ['m1l', 'b5l'], ['m2l', 'b6l'], ['m3l', 'b7l'], ['m4l', 'b8l']]),
    // di lato: il fianco spinge subito sul pavimento e sulla plancia, senza entrare di mezzo metro
    { beamPrecompression: .84, beamDeform: T.fianco }, ...due([['p2l', 'b2'], ['p2l', 'b6'], ['s1l', 's1'], ['s2l', 's2'], ['pa1l', 'b1'], ['pa2l', 'b1'], ['pa2l', 'b5'], ['pa4l', 'b5'], ['q1l', 'b3'], ['q1l', 'b7'], ['q2l', 's3'], ['q2l', 'b7'], ['q3l', 'b8'], ['q3l', 'b4'], ['b6l', 'b6'], ['b7l', 'b7'], ['pa1l', 's1'], ['m2l', 'rf2'], ['rm1l', 'rm1'], ['rm2l', 'rm2'], ['rm3l', 'rm3']]), { ...NORM });
  return righe;
}
const orienta = T => T.map(t => { const [a, b, c] = t.map(n => POS.get(n)), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], m = [0, 1, 2].map(i => (a[i] + b[i] + c[i]) / 3), o = [m[0], m[1] * .4, m[2] - .85]; return n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0 ? [t[0], t[2], t[1]] : t; });
export const specT = T => T.flatMap(t => [t, t.map(spec)]).filter((t, i, a) => a.findIndex(q => [...q].sort().join() === [...t].sort().join()) === i);
export function triangoliScocca({ testaT, gruppo }) {
  const f = L => orienta(specT(L)), rete = (...R) => R.slice(1).flatMap((r, i) => r.slice(1).flatMap((_, j) => [[R[i][j], R[i][j + 1], r[j]], [R[i][j + 1], r[j + 1], r[j]]])); return [testaT, { groundModel: 'metal' }, { group: gruppo },
    { dragCoef: 14 }, ...f([['f1ll', 'f1l', 'f3ll'], ['f1l', 'f3l', 'f3ll'], ['f1l', 'f1', 'f3l'], ['f1', 'f3', 'f3l'], ['r1ll', 'r1l', 'r2ll'], ['r1l', 'r2l', 'r2ll'], ['r1l', 'r1', 'r2l'], ['r1', 'r2', 'r2l']]),
    { dragCoef: 45 }, ...f([['f1ll', 'f2l', 'f3ll'], ['f2l', 'pa5l', 'f3ll'], ['f3ll', 'pa5l', 'pa6l'], ['pa6l', 'pa5l', 'f4l'], ['pa5l', 'pa3l', 'f4l'], ['f4l', 'pa3l', 'b5l'], ['b5l', 'pa3l', 'pa4l'], ['pa4l', 'pa3l', 'pa2l'], ['pa3l', 'pa1l', 'pa2l'], ['b5l', 'pa4l', 'm1l'],
      ['b7l', 'q1l', 'q2l'], ['b7l', 'q2l', 'q4l'], ['q4l', 'q2l', 'q3l'], ['q4l', 'q3l', 'b8l'], ['b8l', 'q3l', 'r3l'], ['q3l', 'r2ll', 'r3l'], ['q3l', 'b4l', 'r2ll'], ['b4l', 'r1ll', 'r2ll'], ['b7l', 'q4l', 'm3l'], ['m3l', 'q4l', 'rm3l'], ['m3l', 'rm3l', 'rf3l'], ['q4l', 'b8l', 'm4l'], ['q4l', 'm4l', 'rm3l'], ['rm3l', 'm4l', 'rf4l'], ['b8l', 'r3l', 'm4l'], ['r3l', 'rf4l', 'm4l']]),
    { dragCoef: 26 }, ...f([...rete(['b5', 'c5l', 'b5l'], ['ws1', 'ws1l', 'm1l'], ['rf1', 'rfml', 'rf1l']), ['rf1', 'rfml', 'rm1'], ['rfml', 'rm1l', 'rm1'], ['rfml', 'rf1l', 'rm1l'], ...rete(['rm1', 'rm1l'], ['rf2', 'rf2l'], ['rm2', 'rm2l'], ['rf3', 'rf3l'], ['rm3', 'rm3l'], ['rf4', 'rf4l'])]),
    { dragCoef: 10 }, ...f([['f1l', 'f2l', 'f1ll'], ['f1l', 'f1', 'f2'], ['f1l', 'f2', 'f2l'], ['f2', 'b1', 'b1l'], ...rete(['b1', 'b1l'], ['s1', 's1l'], ['b2', 'b2l'], ['s2', 's2l'], ['b3', 'b3l']), ['b3', 'b3l', 's3l'], ['b3', 's3l', 's3'], ['s3', 's3l', 'b4'], ['s3l', 'b4l', 'b4'], ['b4', 'b4l', 'r1ll'], ['b4', 'r1ll', 'r1l'], ['b4', 'r1l', 'r1']]), { group: '' }];
}
