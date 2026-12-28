// Luoghi simbolo modellati su misura, dalle foto Mapillary e dalle tavole di rilievo. Quote relative a z0 del muro della facciata.
import { hash } from './lib.mjs';
import { Facade, IRON, PIP, ashlar, buildFacade, plaster, solid } from './kit.mjs';

const CR = '#ebe2ca', PE = '#ebb794';

function statua(F, x, z, d, h, c = CR) { // figura stilizzata: base, veste, busto, testa, braccia
  const m = solid(c), { D } = F; F.cilindro(D, m, x, d, z, z + h * .08, h * .17, h * .15, 8); F.cilindro(D, m, x, d, z + h * .08, z + h * .5, h * .15, h * .1, 8); F.cilindro(D, m, x, d, z + h * .5, z + h * .78, h * .1, h * .13, 8); F.cilindro(D, m, x, d, z + h * .78, z + h * .84, h * .13, h * .045, 8);
  F.cilindro(D, m, x, d, z + h * .84, z + h * .92, h * .05, h * .075, 8); F.cilindro(D, m, x, d, z + h * .92, z + h, h * .075, h * .02, 8); for (const k of [-1, 1]) F.box(D, m, x + k * h * .13 - h * .03, x + k * h * .13 + h * .03, z + h * .45, z + h * .76, d - h * .04, d + h * .08);
}
function rilievo(F, x0, x1, z0, z1, seed, n) { // pannello scolpito: cornice e figure
  const m = solid(CR), { W, D } = F; F.box(W, m, x0, x1, z0, z1, 0, .1); F.box(W, m, x0 - .08, x1 + .08, z1, z1 + .1, 0, .2); F.box(W, m, x0 - .08, x1 + .08, z0 - .1, z0, 0, .2); for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * (i + .5) / n, h = (z1 - z0) * (.62 + .3 * hash(seed + i)), z = z0 + .04 + .25 * hash(seed + i * 3) * (z1 - z0) * .4; F.cilindro(D, m, x, .1, z, z + h * .7, h * .16, h * .13, 6); F.cilindro(D, m, x + .03, .13, z + h * .7, Math.min(z1 - .02, z + h * .95), h * .09, h * .06, 6); }
}
const sector = (F, M, mat, cx, cz, r, d, a0, a1, n = 10, ry = 1) => { const P = [[cx, cz]]; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; P.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r * ry]); } F.prism(M, mat, P, 0, d, () => true); };

// Tetto a padiglione curvo su base quadrata: profilo [(semilato, z)]
function cupolaQuadra(M, use, cx, cy, u, prof, mat, rib) {
  const n = [u[1], -u[0]], at = (a, b, z) => [cx + u[0] * a + n[0] * b - M.ox, cy + u[1] * a + n[1] * b - M.oy, z];
  for (let k = 0; k < 4; k++) { const R = [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]][k], f = (x, d, z) => at(x * R[0] + d * R[2], x * R[1] + d * R[3], z); for (let i = 1; i < prof.length; i++) { const [r0, z0] = prof[i - 1], [r1, z1] = prof[i]; const e = .16; M.mesh.quad(mat, [f(-r0, r0, z0), f(r0, r0, z0), f(r1, r1, z1), f(-r1, r1, z1)], [[-r0 / 2, z0 / 2], [r0 / 2, z0 / 2], [r1 / 2, z1 / 2], [-r1 / 2, z1 / 2]], true); for (const s of [-1, 1]) M.mesh.quad(rib, [f(s * r0 - e, r0 + .05, z0), f(s * r0 + e, r0 + .05, z0), f(s * r1 + e, r1 + .05, z1), f(s * r1 - e, r1 + .05, z1)], [[0, 0], [.2, 0], [.2, 1], [0, 1]], true); } }
}

function campanile(ctx, F, xc, zb, orologio) { // torre 6 x 6 m sopra la facciata, da zb
  const { W, D } = F, m = solid(CR), S = 5.7, zt = zb + 5.8, c = F.at({ ox: 0, oy: 0 }, xc, -S / 2 - .1, 0), dirs = [[F.u[0], F.u[1]], [-F.n[0], -F.n[1]], [-F.u[0], -F.u[1]], [F.n[0], F.n[1]]];
  dirs.forEach((u, k) => { // quattro lati, il primo e' la facciata
    const n = [u[1], -u[0]], p = [c[0] - u[0] * S / 2 + n[0] * S / 2, c[1] - u[1] * S / 2 + n[1] * S / 2], T = new Facade(W, D, p, [p[0] + u[0] * S, p[1] + u[1] * S], () => zb), o = { x0: S / 2 - .62, x1: S / 2 + .62, z0: zb + .95, z1: zb + 4, arch: .62 };
    T.wall(W, () => plaster(PE), 0, S, zb, zt, [o]); T.reveal(W, m, o, .7, true); T.ring(W, m, S / 2, o.z1 - .62, .62, .86, 0, 180, 0, .09, 10, 1); for (const [a, b] of [[o.x0 - .24, o.x0], [o.x1, o.x1 + .24]]) T.box(W, m, a, b, o.z0 - .5, o.z1 - .62, 0, .09); T.box(W, m, o.x0 - .3, o.x1 + .3, o.z0 - .62, o.z0 - .5, 0, .18);
    for (let i = 0; i < 6; i++) T.balaustrino(o.x0 + .1 + i * .208, -.2, o.z0, .6, m); T.box(W, m, o.x0, o.x1, o.z0 + .6, o.z0 + .72, -.32, -.06); T.box(W, m, 0, S, zb, zb + .5, 0, .12); T.box(W, m, 0, S, zb + .75, zb + .85, 0, .06);
    for (const x of [.42, S - .42]) T.lesena(x, .78, zb + .5, zt - .55, CR, .12, false); T.box(W, m, -.1, S + .1, zt - .55, zt - .3, 0, .16); T.box(W, m, -.3, S + .3, zt - .3, zt, 0, .45);
    // timpano spezzato sopra il quadrante
    const a = S / 2 - 1.35, b = S / 2 + 1.35, z = zt + .95; for (const [x0, x1] of [[a, S / 2], [b, S / 2]]) { const Q = [[x0, zt - .02], [x1, z], [x1, z + .26], [x0, zt + .24]]; T.prism(W, m, x0 < x1 ? Q : Q.reverse(), 0, .5); } T.prism(W, plaster(PE), [[a, zt - .02], [b, zt - .02], [S / 2, z]], -.3, .06);
    T.ring(W, m, S / 2, zt - .28, .74, .86, 0, 360, .05, .3, 24); T.disc(W, k ? solid('#ecebe4') : orologio ? 'kit_orologio' : 'kit_meridiana', S / 2, zt - .28, .75, .28, 24, 1, true); if (k === 0 && !orologio) T.bar(D, IRON, S / 2 - .05, .4, zt - .3, zt + .1, .02);
  });
  // interno: campana e fondo scuro
  const at = (a, b, z) => [c[0] + F.u[0] * a + F.n[0] * b - W.ox, c[1] + F.u[1] * a + F.n[1] * b - W.oy, z]; const I = S / 2 - .75; for (const [a, b] of [[[-I, -I], [I, -I]], [[I, -I], [I, I]], [[I, I], [-I, I]], [[-I, I], [-I, -I]]]) W.mesh.quad(solid('#7c6a58'), [at(...b, zb), at(...a, zb), at(...a, zb + 4.6), at(...b, zb + 4.6)], [[0, 0], [1, 0], [1, 1], [0, 1]], false);
  { const B = new Facade(W, D, [c[0], c[1]], [c[0] + F.u[0], c[1] + F.u[1]], () => zb), P = [[.5, 0], [.4, .15], [.3, .5], [.22, .7], [.05, .8]]; for (let i = 1; i < P.length; i++) B.cilindro(D, solid('#4f6a58'), 0, 1.6, zb + 2 + P[i - 1][1], zb + 2 + P[i][1], P[i - 1][0], P[i][0], 10); }
  cupolaQuadra(W, null, c[0], c[1], F.u, [[2.85, zt], [2.7, zt + .7], [2.3, zt + 1.5], [1.6, zt + 2.2], [.75, zt + 2.6]], ctx.tile, m); const L = new Facade(W, D, [c[0] - F.u[0] * .6 + F.n[0] * .6, c[1] - F.u[1] * .6 + F.n[1] * .6], [c[0] + F.u[0] * .6 + F.n[0] * .6, c[1] + F.u[1] * .6 + F.n[1] * .6], () => zb);
  L.box(W, m, 0, 1.2, zt + 2.5, zt + 3.4, -1.2, 0); L.box(W, m, -.15, 1.35, zt + 3.4, zt + 3.6, -1.35, .15); for (const [r0, r1, a, b] of [[.1, .34, 0, .2], [.34, .3, .2, .45], [.3, .06, .45, .62]]) L.cilindro(D, solid('#4a4a44'), .6, -.6, zt + 3.6 + a, zt + 3.6 + b, r0, r1, 8); L.bar(D, IRON, .6, -.6, zt + 4.2, zt + 5.5, .03); L.box(D, IRON, .25, .95, zt + 4.95, zt + 5, -.63, -.57);
}

export function sanCiro(F, z0, lo, ctx) {
  const { W, D, L } = F, m = solid(CR), z = v => z0 + v, C = 9.25, A = -.95, E = L - .02, top = z(20.9), O = [], side = [1.85, 16.65];
  const door = { x0: C - 1.15, x1: C + 1.15, z0: z(2.1), z1: z(7.7) }, oval = [C, z(15.05), 1.42]; O.push(door); for (const x of side) O.push({ x0: x - .93, x1: x + .93, z0: z(2.1), z1: z(6.5) }, { x0: x - .62, x1: x + .62, z0: z(13.95), z1: z(17), arch: .62 }, { x0: x - .68, x1: x + .68, z0: z(8.1), z1: z(9.25), arch: .3 });
  F.wall(W, () => plaster(PE), 0, E, lo, top, O); for (const o of O) F.reveal(W, m, o, o.arch === .62 ? .75 : .4, true);
  for (const o of O) if (o.z1 - o.z0 > 4) for (const k of [0, 1]) { const c = (o.x0 + o.x1) / 2; F.box(W, 'kit_bronzo', k ? c + .01 : o.x0, k ? o.x1 : c - .01, o.z0, o.z1, -.42, -.34, { uv: [0, 0, 1, 1] }); } else if (o.arch === .3) F.front(W, 'kit_vetro', o.x0, o.x1, o.z0, o.z1, -.4, [0, .4, .25, .9]); else { F.front(W, solid('#b9a98e'), o.x0, o.x1, o.z0, o.z1, -.75); statua(F, (o.x0 + o.x1) / 2, o.z0 + .62, -.36, 2.05); F.box(W, m, o.x0, o.x1, o.z0, o.z0 + .62, -.7, -.12); for (let i = 0; i < 4; i++) F.balaustrino((o.x0 + .2) + i * .28, -.06, o.z0, .55, m); }
  // angolo sinistro della facciata (oltre il muro OSM) e fianco sopra l'annesso
  F.box(W, plaster(PE), A, 0, z(8.5), top, -5.9, 0, { r: 1 }); F.box(W, plaster(PE), A, 0, lo, z(8.6), -.3, .02, { r: 1, t: 1 });
  // podio con gradini
  for (let i = 0; i < 6; i++) F.box(W, solid('#a7a196'), A - .2, E, lo, z(2.1 - i * .3), i ? 1.3 + (i - 1) * .36 : 0, 1.3 + i * .36, { b: 1 });
  for (const [cx, w] of [[-.55, .8], [3.9, 1.05], [6.1, 1.05], [12.35, 1.05], [14.55, 1.05], [19.15, 1.05]]) { F.box(W, m, cx - w / 2 - .15, cx + w / 2 + .15, z(2.1), z(4.15), 0, .34, { b: 1 }); F.lesena(cx, w, z(4.15), z(11.65), CR, .24); F.box(W, m, cx - w / 2 - .1, cx + w / 2 + .1, z(12.95), z(13.7), 0, .3); F.lesena(cx, w * .92, z(13.7), z(19.7), CR, .2); }
  // trabeazioni
  F.box(W, m, A, E, z(11.65), z(12.35), 0, .3); F.front(W, 'kit_scritta', 6.6, 11.9, z(11.78), z(12.24), .31, [0, 0, 1, 1]); F.box(W, m, A - .3, E, z(12.35), z(12.6), 0, .55); F.box(W, m, A - .5, E, z(12.6), z(12.95), 0, .95); { const n = 44; for (let i = 0; i < n; i++) F.box(D, m, A + (E - A) * (i + .3) / n, A + (E - A) * (i + .7) / n, z(12.2), z(12.35), .3, .44); }
  F.box(W, m, A, E, z(19.7), z(20.2), 0, .28); F.box(W, m, A - .3, E, z(20.2), z(20.5), 0, .55); F.box(W, m, A - .5, E, z(20.5), z(20.9), 0, .95);
  // portale maggiore: colonne, lunetta scolpita, timpano
  for (const x of [C - 1.95, C + 1.95]) { F.box(W, m, x - .42, x + .42, z(2.1), z(3.6), 0, .75); F.cilindro(W, m, x, .42, z(3.6), z(7.75), .27, .22, 12); F.box(D, m, x - .34, x + .34, z(7.75), z(8.3), 0, .74); F.box(W, m, x - .42, x + .42, z(8.3), z(9.75), 0, .7); }
  F.box(W, m, C - 1.4, C - 1.15, z(2.1), z(7.7), 0, .16); F.box(W, m, C + 1.15, C + 1.4, z(2.1), z(7.7), 0, .16); F.box(W, m, C - 2.4, C + 2.4, z(7.95), z(8.35), 0, .3); F.ring(W, m, C, z(8.45), 1.25, 1.55, 0, 180, 0, .4, 14); sector(F, W, solid('#d9ceb4'), C, z(8.45), 1.25, .1, 0, 180, 14); for (let i = 0; i < 5; i++) F.cilindro(D, m, C - .8 + i * .4, .16, z(8.5), z(9.1 + .35 * hash(i + 3)), .15, .1, 6);
  { const a = C - 2.75, b = C + 2.75, t = z(9.75), h = 1.5; F.prism(W, m, [[a + .2, t], [b - .2, t], [C, t + h - .1]], 0, .3); for (const k of [-1, 1]) { const x = C + k * 2.75, P = [[x, t - .05], [C, t + h], [C, t + h + .32], [x, t + .25]]; F.prism(W, m, k < 0 ? P : P.reverse(), 0, .85); } }
  // porte laterali e finestre mistilinee
  for (const x of side) { for (const [a, b] of [[x - 1.2, x - .93], [x + .93, x + 1.2]]) F.box(W, m, a, b, z(2.1), z(6.5), 0, .14); F.box(W, m, x - 1.2, x + 1.2, z(6.5), z(6.8), 0, .14); F.box(W, m, x - 1.5, x + 1.5, z(7.15), z(7.45), 0, .5); F.box(W, m, x - 1.05, x - .68, z(7.75), z(9.3), 0, .16); F.box(W, m, x + .68, x + 1.05, z(7.75), z(9.3), 0, .16); F.box(D, m, x - .9, x + .9, z(7.55), z(7.95), 0, .24); for (const k of [-1, 1]) { const X = x + k * 1.35, P = [[X, z(9.3)], [x, z(9.95)], [x, z(10.15)], [X, z(9.5)]]; F.prism(W, m, k < 0 ? P : P.reverse(), 0, .42); } F.prism(W, m, [[x - 1.1, z(9.3)], [x + 1.1, z(9.3)], [x, z(9.9)]], 0, .14);
    // nicchie
    F.ring(W, m, x, z(16.38), .62, .84, 0, 180, 0, .14, 12); for (const [a, b] of [[x - 1.15, x - .62], [x + .62, x + 1.15]]) F.box(W, m, a, b, z(13.7), z(16.4), 0, .1); F.box(W, m, x - 1.15, x + 1.15, z(17.25), z(17.55), 0, .12); F.box(D, m, x - .5, x + .5, z(16.95), z(17.35), .1, .26); F.box(W, m, x - 1.4, x + 1.4, z(17.7), z(17.98), 0, .5); F.box(W, m, x - 1.2, x + 1.2, z(13.45), z(13.7), 0, .26); }
  // finestrone ovale, pannelli scolpiti
  F.disc(W, 'kit_vetrata', oval[0], oval[1], oval[2], .05, 24, .74, true); F.ring(W, m, oval[0], oval[1], oval[2], oval[2] + .3, 0, 360, 0, .24, 28, .74); F.box(W, m, C - 2.3, C + 2.3, z(13.7), z(13.85), 0, .14); for (const x of [C - 2.35, C + 2.1]) F.box(W, m, x, x + .25, z(13.85), z(17), 0, .1); for (let i = 0; i < 7; i++) F.cilindro(D, m, C - 1.5 + i * .5, .1, z(16.35 + .25 * Math.sin(i * .52)), z(16.75 + .3 * Math.sin(i * .52)), .2, .1, 6); rilievo(F, C - 2.35, C + 2.35, z(17.6), z(19.2), 11, 11); for (const x of [5, 13.45]) rilievo(F, x - .5, x + .5, z(17.7), z(19.1), 40 + x, 2);
  for (const x of [5, 13.45]) { F.box(W, solid('#e6e6e2'), x - .45, x + .45, z(6.1), z(7.5), 0, .06); F.box(D, m, x - .4, x + .4, z(8.4), z(9.2), 0, .05); }
  // timpano centrale con croce
  { const a = 4.9, b = 13.6, h = 2.75; F.prism(W, m, [[a, top], [b, top], [C, top + h - .25]], -.5, .25); for (const k of [-1, 1]) { const X = C + k * 4.5, P = [[X, top - .1], [C, top + h], [C, top + h + .4], [X, top + .3]]; F.prism(W, m, k < 0 ? P : P.reverse(), -.5, .85); } F.bar(D, IRON, C, 0, top + h + .3, top + h + 2.5, .06); F.box(D, IRON, C - .8, C + .8, top + h + 1.6, top + h + 1.74, -.05, .05); for (const [dx, dz] of [[-.8, 1.67], [.8, 1.67], [0, 2.5]]) F.disc(D, IRON, C + dx, top + h + dz, .16, .06, 8); }
  campanile(ctx, F, 2.05, top, false); campanile(ctx, F, 16.75, top, true);
}

// Santa Maria (Via Universita'): facciata a due ordini, portale con scalinata semicircolare
export function santaMaria(F, z0, lo, topA) {
  const { W, D, L } = F, y = '#ddd9a4', mv = '#c49c98', m = solid(mv), z = v => z0 + v, C = 24.2, a = 17.4, b = 34.2, top = Math.max(topA, z(13.6));
  buildFacade(F, [{ x: [0, 8.8], c: '#d8cfae', f: [{ z: 5.4, h: 2.3, w: 1.15, x: [2.2, 6.4], t: 'cornice', s: '#5b3c28', b: 2.2 }, { z: 9.6, h: 2.2, w: 1.15, x: [2.2, 6.4], t: 'cornice', s: '#5b3c28', b: 2.2 }, { z: 13.6, h: 2, w: 1.1, x: [2.2, 6.4], s: '#5b3c28' }], g: [['negozio', 2.2, 2.4, 2.9, {}], ['serranda', 6.4, 2.2, 2.8]], corn: ['top', 'liscio'] }, { x: [8.8, 17.4], c: y, tc: mv, base: [5.3, '#5d5d5f', 'p'], bf: '#5d5d5f', f: [{ z: 9.9, h: 2, w: 1.1, x: [15.9, 11.4], t: 'semplice' }], fasce: [13.2], corn: ['top', 'liscio'] }, { x: [34.2, L], c: '#d3a482', tc: '#bcb6a8', f: [{ z: 7.3, h: 2.4, w: 1.2, x: [36.3], t: 'cornice', s: '#5b6a62', b: 2.6 }, { z: 11.9, h: 2.4, w: 1.2, x: [36.3], t: 'cornice', b: 3 }, { z: 15.6, h: 2.1, w: 1.15, x: [36.3], t: 'cornice', b: 2.8 }], g: [['negozio', 36.2, 2.4, 3, {}]], corn: ['top', 'liscio'] }], { z0, top, lo, seed: 78 });
  const O = [{ x0: C - 1.2, x1: C + 1.2, z0: z(4.3), z1: z(8.9) }, { x0: C - 1.15, x1: C + 1.15, z0: z(13.75), z1: z(15.1), arch: .45 }, { x0: 30.25, x1: 32, z0: z(9.7), z1: z(11.8), arch: .3 }], dk = solid('#5d5d5f'); F.wall(W, q => q < z(5.3) ? dk : plaster(y), a, b, lo, top, O, [z(5.3)]);
  F.reveal(W, dk, O[0], .55, true); for (const k of [0, 1]) F.box(W, 'kit_portone', k ? C + .01 : C - 1.2, k ? C + 1.2 : C - .01, z(4.3), z(8.9), -.57, -.48, { uv: [0, 0, 1, 1] }); F.reveal(W, m, O[1], .4, true); F.front(W, 'kit_vetro', O[1].x0, O[1].x1, O[1].z0, O[1].z1, -.4, [0, .3, .5, .8]); F.reveal(W, plaster(y), O[2], .6, true); F.front(W, 'kit_vetro', O[2].x0, O[2].x1, O[2].z0, O[2].z1, -.6, [0, 0, .25, 1]); F.cornice(O[2], 'semplice', mv, 1);
  // cornice scura e timpano curvo del portale
  for (const [p, q] of [[C - 1.6, C - 1.2], [C + 1.2, C + 1.6]]) F.box(W, dk, p, q, z(4.3), z(8.9), 0, .2); F.box(W, dk, C - 1.6, C + 1.6, z(8.9), z(9.3), 0, .2); for (const x of [C - 1.85, C + 1.85]) { F.box(W, m, x - .22, x + .22, z(5.5), z(9.9), 0, .3); F.box(W, m, x - .4, x + .4, z(9.9), z(10.25), 0, .6); } F.ring(W, m, C, z(10.1), 1.95, 2.25, 0, 180, 0, .65, 16, .55); rilievo(F, C - 1, C + 1, z(9.75), z(10.75), 5, 5);
  for (const x of [18.9, 21.4, 27.1, 29.4]) { F.lesena(x, .75, z(5.4), z(11.7), y, .2); F.box(W, m, x - .5, x + .5, z(11.7), z(12.1), 0, .34); F.lesena(x, .7, z(13.7), z(17.3), y, .16, x > 20 && x < 28); } for (const x of [20.1, 28.2]) { F.ring(W, m, x, z(7.9), 0, .01, 0, 180, 0, .01, 1); for (const [p, q, r, s] of [[x - .5, x - .4, 5.7, 10.4], [x + .4, x + .5, 5.7, 10.4], [x - .5, x + .5, 10.4, 10.5], [x - .5, x + .5, 5.6, 5.7]]) F.box(W, m, p, q, z(r), z(s), 0, .08); }
  F.box(W, m, a, b, z(11.75), z(12), 0, .22); F.box(W, m, a, b, z(12.8), z(13.15), 0, .4); F.box(W, m, a, b, z(13.15), z(13.6), 0, .8);
  // coronamento: volute, timpano mistilineo, pinnacoli
  for (const [x, k] of [[20.2, -1], [28.2, 1]]) { F.ring(W, m, x + k * .5, z(14.3), .15, .55, 0, 360, 0, .3, 14); F.prism(W, m, k < 0 ? [[x - .4, z(14.6)], [x + .3, z(14.2)], [x + .3, z(16.6)]] : [[x - .3, z(14.2)], [x + .4, z(14.6)], [x - .3, z(16.6)]], 0, .22); } for (const x of [18, 33.6]) { F.box(W, m, x - .35, x + .35, top, top + .5, -.8, -.1); F.cilindro(W, m, x, -.45, top + .5, top + 1.9, .24, .02, 8); }
  F.box(W, m, 20.4, 28, z(17.3), z(17.8), 0, .5); F.ring(W, m, C, z(17.6), 2.1, 2.6, 0, 180, -.3, .6, 18, .75); sector(F, W, plaster(y), C, z(17.6), 2.15, .12, 0, 180, 16, .75); for (const [x0, k] of [[20.4, -1], [28, 1]]) { const P = [[x0, z(17.8)], [C + k * 1.7, z(19.1)], [C + k * 1.7, z(19.4)], [x0, z(18.15)]]; F.prism(W, m, k < 0 ? P : P.reverse(), -.3, .5); } F.ring(D, m, C, z(16.4), .3, .5, 0, 360, 0, .2, 14); F.bar(D, IRON, C, 0, z(19.5), z(21.1), .04); F.box(D, IRON, C - .45, C + .45, z(20.5), z(20.58), -.04, .04);
  for (const x of [21.9 - .1, 26.7]) { F.box(D, IRON, x - .03, x + .03, z(8.2), z(9.4), 0, .4); F.box(D, 'pt_lamp', x - .16, x + .16, z(8.1), z(8.6), .3, .62); }
  // scalinata: gradoni poligonali concentrici
  const g = Math.min(F.g(C - 3), F.g(C + 3)), n = Math.max(3, Math.round((z(4.3) - g) / .17)); for (let i = 0; i < n; i++) { const r = 1.9 + i * .3, zt = z(4.3) - i * (z(4.3) - g) / n, P = Array.from({ length: 13 }, (_, k) => { const t = Math.PI * k / 12; return [C - Math.cos(t) * r * 1.15, Math.sin(t) * r]; }); for (let k = 1; k < P.length; k++) { const p = P[k - 1], q = P[k]; F.quad(W, PIP, [[p[0], p[1], zt - .6], [q[0], q[1], zt - .6], [q[0], q[1], zt], [p[0], p[1], zt]], [[0, 0], [.5, 0], [.5, .3], [0, .3]]); F.quad(W, PIP, [[C, 0, zt], [p[0], p[1], zt], [q[0], q[1], zt], [C, 0, zt]], [[C / 2, 0], [p[0] / 2, p[1] / 2], [q[0] / 2, q[1] / 2], [C / 2, 0]]); } }
}

// Bracci della Reggia: muro di contenimento con balaustra, vasi e busti
export function terrazza(F, z0, top, lo, seed) {
  const { L } = F, n = Math.floor(L / 7), xs = Array.from({ length: n }, (_, i) => (i + .5) * L / n); buildFacade(F, [{ x: [0], c: '#d3c2a0', tc: '#ddd0b2', f: xs.length ? [{ z: Math.min(1.7, top - z0 - 2.4), h: 1.3, w: .95, x: xs, t: 'semplice', gr: true }] : [], fasce: [top - z0 - .75], corn: null, zc: '#8a8172' }], { z0, top, lo, seed }); F.box(F.W, solid('#ddd0b2'), 0, L, top - .22, top, 0, .28);
  if (L > .5) F.balaustra(0, L, top, -.16); const k = Math.max(1, Math.round(L / 5.6)); if (L > 3) for (let i = 0; i < k; i++) { const x = (i + .5) * L / k, z = top + 1.04; F.box(F.W, solid('#d9cfb6'), x - .3, x + .3, z, z + .28, -.34, .22); if ((i + Math.round(seed)) % 2) statua(F, x, z + .28, -.05, 1.05, '#d6c8a8'); else { const m = solid('#b98260'); for (const [a, b, r0, r1] of [[0, .12, .2, .12], [.12, .3, .12, .3], [.3, .72, .3, .34], [.72, .84, .42, .42]]) F.cilindro(F.D, m, x, -.05, z + .28 + a, z + .28 + b, r0, r1, 10); F.cilindro(F.D, 'pt_leaf', x, -.05, z + 1.05, z + 1.5, .34, .1, 7); } }
}
export { ashlar };
