// Strade interrotte: terreno che sbarra un ponte o una corsia, gradini, impalcati troppo bassi su una strada sottostante, asfalto sospeso.
// node src/check_vie.mjs portici_napoli [quante righe]
import path from 'node:path';
import { leggiRete, leggi, campiona } from './comune.mjs';
import { Grid, segDist } from './lib.mjs';

const L = process.argv[2] ?? 'portici_napoli', max = +(process.argv[3] ?? 25), D = path.join('data', L, 'parti'), net = leggiRete(path.join(D, 'rete.json')), F = leggi(path.join(D, 'H.f32'), Float32Array), size = Math.sqrt(F.length), H = campiona(F, size), half = size / 2;
const T = { terreno: new Map(), gradino: new Map(), vuoto: new Map(), basso: new Map(), giunto: new Map() }, add = (t, w, v, x, y, su) => { const m = T[t], o = m.get(w); if (!o) m.set(w, { v, x, y, n: 1, su }); else { o.n++; if (v > o.v) Object.assign(o, { v, x, y, su }); } };
const sg = new Grid(20); net.ways.forEach(w => { if (w.rail) return; for (let i = 1; i < w.pts.length; i++) sg.add([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], { w, i }, 6); });
const coperto = (w, x, y, z) => { for (const s of sg.near([x, y])) { if (s.w === w || !(s.w.deck[s.i] && s.w.deck[s.i - 1])) continue; const a = s.w.pts[s.i - 1], b = s.w.pts[s.i], [d, t] = segDist(x, y, [a.x, a.y], [b.x, b.y]); if (d < s.w.width / 2 + .6 && Math.abs(a.z + (b.z - a.z) * t - z) < .35) return true; } return false; };
for (const w of net.ways) {
  if (w.rail || w.tunnel) continue;
  for (let i = 1; i < w.pts.length; i++) {
    const a = w.pts[i - 1], b = w.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < .05) continue; const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l, deck = w.deck[i] && w.deck[i - 1], misto = w.deck[i] || w.deck[i - 1];
    if (Math.abs(b.z - a.z) > .35 * l + .15) add('giunto', w, Math.abs(b.z - a.z), a.x, a.y);
    for (let s = 0; s < l; s += .5) {
      const t = s / l, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, hw = Math.max(.6, w.w[i] / 2 - .7);
      for (const o of [-hw, 0, hw]) { const X = x - uy * o, Y = y + ux * o; if (Math.abs(X) > half - 3 || Math.abs(Y) > half - 3) continue; const h = H(X, Y); if (h > z + (misto ? .12 : .35)) add('terreno', w, h - z, X, Y); if (!misto && h < z - .5 && !coperto(w, X, Y, z)) add('vuoto', w, z - h, X, Y); if (!misto) { const g = Math.abs(H(X + ux * .7, Y + uy * .7) - h); if (g > .45) add('gradino', w, g, X, Y); } }
      if (w.deck[i] && w.deck[i - 1]) for (const q of sg.near([x, y])) { if (q.w === w) continue; const c = q.w.pts[q.i - 1], e = q.w.pts[q.i], [d, u] = segDist(x, y, [c.x, c.y], [e.x, e.y]); if (d > q.w.w[q.i] / 2 - .3) continue; const zq = c.z + (e.z - c.z) * u, luce = z - .8 - zq; if (luce < 3.4 && z - zq > .5) add('basso', q.w, 3.4 - luce, x, y, w); }
    }
  }
}
const N = { terreno: 'terreno sopra la carreggiata', vuoto: 'carreggiata sospesa senza impalcato', gradino: 'gradino nel terreno', basso: 'ponte troppo basso sulla strada sotto', giunto: 'salto di quota nella strada' };
let tot = 0; for (const [k, m] of Object.entries(T)) { const s = [...m].sort((a, b) => b[1].v - a[1].v); tot += s.length; console.log(`${N[k]}: ${s.length} strade`); for (const [w, v] of s.slice(0, max)) console.log(`   ${v.v.toFixed(2)} m (${v.n} punti) ${w.id} ${w.name || '-'} ${w.kind}${w.bridge ? ' ponte' : ''} in ${v.x.toFixed(0)},${v.y.toFixed(0)}${v.su ? ` sotto ${v.su.id} ${v.su.name} livelli ${w.layer}/${v.su.layer}` : ''}`); }
console.log(tot ? `strade con difetti: ${tot}` : 'nessuna strada interrotta');
