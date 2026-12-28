// Cerca le parti interne che escono dalla carrozzeria o invadono i passaruota. node src/espace/sporge.mjs
import { abitacoloF1, fondoF1, gabbia, v10 } from './corsa.mjs';
import { scarto } from './corta.mjs';
import { B } from './costruttore.mjs';
import { interni, sediliMontati } from './auto3d.mjs';
import { motore, vano } from './meccanica.mjs';

const inversa = (y, z) => { let a = y, b = y + .3; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; m + scarto(m, z) < y ? a = m : b = m; } return a; }; // dalla corta alla lunga
export function sporge(nome, Z, { corta = false, tolleranza = .004, sotto = .34 } = {}) {
  const O = new Map(); for (const g of Z.elenco()) for (let i = 0; i < g.v.length; i += 3) { if (g.nome === 'motore_V10' && Math.abs(g.v[i]) > .55) continue; const x = g.v[i], y0 = g.v[i + 1], // i semiassi entrano nella ruota per forza
 z = g.v[i + 2], y = corta && y0 > .4 ? inversa(y0, z) : y0, k = g.nome + ' ' + g.m, nota = (t, d) => { const q = O.get(k + ' ' + t) ?? [0, 0, null]; q[0]++; if (d > q[1]) { q[1] = d; q[2] = [x, y0, z]; } O.set(k + ' ' + t, q); };
    if (z > sotto) { const f = B.f(x, y, z); if (f > -tolleranza) nota('fuori dalla carrozzeria', f + tolleranza); } for (const c of [-1.436, 1.436]) { const r = Math.hypot(y - c, z - .3175); if (Math.abs(x) > .59 && Math.abs(x) < .88 && r < .345) nota('dentro il passaruota', .345 - r); } }
  console.log(nome + ':', O.size ? '' : 'niente fuori posto'); for (const [k, [n, d, p]] of [...O].sort((a, b) => b[1][1] - a[1][1]).slice(0, 14)) console.log(`   ${k}: ${n} vertici, fino a ${(d * 1000).toFixed(0)} mm, a ${p.map(v => v.toFixed(2)).join(' ')}`); return O.size;
}
const F = abitacoloF1(); let n = 0; n += sporge('interni', interni()); n += sporge('sedili', sediliMontati()); n += sporge('vano', vano()); for (const t of ['I4', 'diesel', 'V6']) n += sporge('motore ' + t, motore(t)); n += sporge('corsa: plancia', F.plancia); n += sporge('corsa: gabbia', gabbia(), { corta: true }); n += sporge('corsa: V10', v10(), { corta: true }); n += sporge('corsa: vano e fondo', fondoF1(), { corta: true }); process.exitCode = n ? 1 : 0;
