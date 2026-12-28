// Scooter come veicolo vero del gioco: telaio di nodi e travi, ruote a cerchio di nodi scivolosi, guidatore che si stacca se la botta e' forte.
// L'equilibrio, la spinta e l'aderenza laterale li da' il controllore mod/lua/vehicle/controller/scooterVivo.lua.
import { Telaio } from './telaio.mjs';
import { MODELLI } from './scooter_marche.mjs';

const NR = 8;
export function telaioMoto(k, { guida = true } = {}) {
  const M = MODELLI[k], t = new Telaio(), ya = -M.passo / 2, yp = M.passo / 2, m = M.peso, s2 = M.sella[2], sF = M.sella.at(-2), yh = M.testa.at(-2)[0] + .02, zh = (M.testa.at(-2)[2] + M.testa.at(-2)[3]) / 2, ped = M.pedana, coda = M.coda.at(-1), nz = M.scudo.reduce((a, r) => r[1] < a[1] ? r : a);
  const G = { group: 'moto' };
  // mozzi e forcellone: fa/ra centro ruota, fk/rk sopra la ruota (servono a orientare le ruote che girano)
  for (const [a, y, R, L] of [['f', ya, M.Ra, M.la], ['r', yp, M.Rp, M.lp]]) { t.nodo(a + 'a', [0, y, R], .045 * m, G); t.nodo(a + 'al', [L / 2 + .06, y, R], .02 * m, G); t.nodo(a + 'ar', [-L / 2 - .06, y, R], .02 * m, G); t.nodo(a + 'k', [0, y, R + .34], .04 * m, G); for (let i = 0; i < NR; i++) { const g = (i / NR + .25) * 2 * Math.PI; t.nodo(`${a}w${i}`, [0, y + R * Math.cos(g), R + R * Math.sin(g)], .008 * m, { group: 'ruote', frictionCoef: .05, nodeMaterial: '|NM_RUBBER' }); } }
  t.nodo('st', [0, yh - .06, .93], .05 * m, G); t.nodo('hl', [.34, yh + .04, zh], .015 * m, G); t.nodo('hr', [-.34, yh + .04, zh], .015 * m, G); t.nodo('no', [0, nz[1] + .03, nz[0]], .03 * m, G);
  for (const [g, q] of [['l', 1], ['r', -1]]) { t.nodo('sc' + g, [q * .17, -.3, .5], .03 * m, G); t.nodo('pf' + g, [q * ped[4], ped[0] + .04, ped[2]], .035 * m, G); t.nodo('pr' + g, [q * ped[4], .1, ped[2]], .1 * m, G); t.nodo('fi' + g, [q * .19, .38, .52], .07 * m, G); t.nodo('mo' + g, [q * (M.lp / 2 + .13), yp - .16, .26], .06 * m, G); }
  t.nodo('s1', [0, .0, s2[3] - .06], .03 * m, G); t.nodo('s2', [0, sF[0] - .06, sF[3] - .04], .03 * m, G); t.nodo('co', [0, coda[0] - .02, (coda[2] + coda[3]) / 2], .02 * m, G);
  const tel = ['st', 'no', 'scl', 'scr', 'pfl', 'pfr', 'prl', 'prr', 'fil', 'fir', 'mol', 'mor', 's1', 's2', 'co', 'fk', 'rk'];
  for (let i = 0; i < tel.length; i++) for (let j = i + 1; j < tel.length; j++) if (t.dist(tel[i], tel[j]) < .95) t.trave(tel[i], tel[j], 'telaio');
  t.maglia(['hl', 'hr'], ['st', 'fk', 'scl', 'scr', 'no'], 'telaio'); t.trave('hl', 'hr', 'telaio'); t.maglia(['fa', 'fal', 'far'], ['fk', 'no', 'scl', 'scr', 'pfl', 'pfr', 'st'], 'forca'); t.maglia(['ra', 'ral', 'rar'], ['rk', 'mol', 'mor', 'fil', 'fir', 'prl', 'prr', 's2', 'co'], 'forca');
  for (const a of ['f', 'r']) { t.maglia([a + 'a'], [a + 'al', a + 'ar'], 'telaio'); t.trave(a + 'al', a + 'ar', 'telaio'); for (let i = 0; i < NR; i++) { t.trave(`${a}w${i}`, `${a}w${(i + 1) % NR}`, 'cerchio'); t.trave(`${a}w${i}`, `${a}w${(i + 2) % NR}`, 'cerchio'); t.trave(`${a}w${i}`, a + 'al', 'raggi'); t.trave(`${a}w${i}`, a + 'ar', 'raggi'); } }
  for (const [r, L] of [['f', ['fk', 'pfl', 'pfr']], ['r', ['rk', 'mol', 'mor']]]) for (const i of [0, 2, 4, 6]) t.maglia([`${r}w${i}`], L.filter(n => t.dist(`${r}w${i}`, n) > .05), 'raggi'); // il cerchio di nodi non gira: scivola, e la ruota che si vede gira per conto suo
  // facce che si urtano
  for (const [g, s] of [['l', 1], ['r', -1]]) for (const f of [['pf', 'pr', 'sc'], ['pr', 'fi', 'pf'], ['fi', 's2', 's1'], ['pr', 's1', 'fi'], ['mo', 'fi', 'pr'], ['fi', 'co', 's2'], ['sc', 'st', 'no'], ['pf', 'sc', 'no'], ['h', 'st', 'sc']].map(L => L.map(n => t.N.has(n + g) ? n + g : n))) s > 0 ? t.tri(...f) : t.tri(f[0], f[2], f[1]);
  t.faccia('pfr', 'prr', 'prl', 'pfl'); t.faccia('mor', 'mol', 'prl', 'prr'); t.tri('s1', 's2', 'fil'); t.tri('s1', 'fir', 's2'); t.tri('scl', 'scr', 'st'); for (const a of ['f', 'r']) for (let i = 0; i < NR; i++) { t.tri(a + 'al', `${a}w${i}`, `${a}w${(i + 1) % NR}`); t.tri(a + 'ar', `${a}w${(i + 1) % NR}`, `${a}w${i}`); }
  const tipi = { telaio: { beamSpring: 700000, beamDamp: 60, beamDeform: 9000, beamStrength: 'FLT_MAX' }, forca: { beamSpring: 300000, beamDamp: 90, beamDeform: 7000, beamStrength: 'FLT_MAX' }, cerchio: { beamSpring: 260000, beamDamp: 16, beamDeform: 9000, beamStrength: 'FLT_MAX' }, raggi: { beamSpring: 150000, beamDamp: 40, beamDeform: 9000, beamStrength: 'FLT_MAX' } };
  if (guida) { // chi guida: 72 kg, legato alla sella, alle manopole e alla pedana
    const y = s2[0] + .06, z = s2[3], U = { group: 'guidatore', nodeMaterial: '|NM_PLASTIC', frictionCoef: .75 }; t.nodo('ub', [0, y + .04, z + .1], 16, U); for (const [g, q] of [['l', 1], ['r', -1]]) { t.nodo('ua' + g, [q * .15, y - .04, z + .07], 6, U); t.nodo('us' + g, [q * .2, y - .045, z + .52], 8, U); t.nodo('ug' + g, [q * .16, y - .43, z + .06], 4, U); t.nodo('up' + g, [q * .13, Math.max((ped[0] + ped[1]) / 2, y - .5), ped[3] + .08], 3, U); t.nodo('um' + g, [q * .3, yh + .06, zh + .05], 2, U); } t.nodo('ut', [0, y - .05, z + .8], 6, U); t.nodo('up', [0, y - .15, z + .38], 6, U);
    const C = [...t.N.keys()].filter(n => /^u/.test(n)); for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) if (t.dist(C[i], C[j]) < .78) t.trave(C[i], C[j], 'corpo');
    t.maglia(['ub', 'ual', 'uar'], ['s1', 's2', 'fil', 'fir'], 'sella'); for (const g of ['l', 'r']) { t.trave('um' + g, 'h' + g, 'sella'); t.trave('um' + g, 'st', 'sella'); t.maglia(['up' + g], ['pf' + g, 'pr' + g, 'sc' + g], 'sella'); }
    for (const [a, b, c] of [['usl', 'usr', 'ub'], ['usr', 'usl', 'up'], ['ut', 'usr', 'usl'], ['ual', 'ugl', 'ub'], ['uar', 'ub', 'ugr'], ['ugl', 'upl', 'ual'], ['ugr', 'uar', 'upr'], ['usl', 'ub', 'ual'], ['usr', 'uar', 'ub']]) t.tri(a, b, c);
    Object.assign(tipi, { corpo: { beamSpring: 90000, beamDamp: 110, beamDeform: 60000, beamStrength: 'FLT_MAX' }, sella: { beamSpring: 45000, beamDamp: 120, beamDeform: 60000, beamStrength: 5200, breakGroup: 'sella' } });
  } else { // in sosta: cavalletto centrale
    for (const [g, q] of [['l', 1], ['r', -1]]) { t.nodo('cv' + g, [q * .17, .13, 0], .012 * m, { group: 'moto', frictionCoef: .7 }); t.maglia(['cv' + g], ['pfl', 'pfr', 'prl', 'prr', 'fi' + g, 'mo' + g], 'telaio'); } t.trave('cvl', 'cvr', 'telaio'); }
  return { t, tipi, M };
}
export function parteMoto(k, nome, { guida = true } = {}) {
  const { t, tipi, M } = telaioMoto(k, { guida }), sz = t.sezioni(tipi, { frictionCoef: .55, nodeMaterial: '|NM_METAL', collision: true, selfCollision: false }), peso = [...t.N.values()].reduce((s, n) => s + n.peso, 0), baricentro = [...t.N.values()].reduce((s, n) => s + n.peso * n.p[2], 0) / peso;
  return { information: { authors: 'beamng-maps', name: `${M.marca} ${M.sigla}` }, slotType: 'main', refNodes: [['ref:', 'back:', 'left:', 'up:'], ['fa', 'ra', 'fal', 'fk']], cameraExternal: { distance: 4, distanceMin: 2, offset: { x: 0, y: 0, z: .6 }, fov: 65 },
    ...(guida ? { controller: [['fileName'], ['scooterVivo', { peso: +peso.toFixed(1), passo: M.passo, raggioA: M.Ra, raggioP: M.Rp, baricentro: +baricentro.toFixed(3) }]] } : {}),
    flexbodies: [['mesh', '[group]:', 'nonFlexMaterials'], [nome, ['moto']], ...(guida ? [[nome + '_guidatore', ['guidatore']]] : [])],
    props: [['func', 'mesh', 'idRef:', 'idX:', 'idY:', 'baseRotation', 'rotation', 'translation', 'min', 'max', 'offset', 'multiplier'], ...[['f', 'A'], ['r', 'P']].map(([a, l]) => [guida ? 'ruota' + l : 'ferma', `${nome}_ruota${l}`, a + 'a', a + 'al', a + 'k', { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, -360, 360, 0, 1])], ...sz };
}
