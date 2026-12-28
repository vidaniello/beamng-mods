// Percorsi delle linee ANM (OpenStreetMap) appoggiati alla rete stradale della mappa: punti ogni 15 m in ordine di marcia e fermate.
import fs from 'node:fs';
import path from 'node:path';
import { Grid, segDist } from '../lib.mjs';
import { LINEE } from './linee.mjs';

export function percorsi(C, net, ground, dentro) {
  const f = path.join('data', C.L, 'bus_osm.json'); if (!fs.existsSync(f)) return []; const E = JSON.parse(fs.readFileSync(f, 'utf8')).elements, rel = new Map(E.filter(e => e.type === 'relation').map(e => [e.id, e])), G = new Grid(25), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const w of net.ways) if (!w.rail && w.drivability > 0) for (let i = 1; i < w.pts.length; i++) { const a = [w.pts[i - 1].x, w.pts[i - 1].y], b = [w.pts[i].x, w.pts[i].y]; G.add(a, b, { a, b, w: w.w[i], libera: w.w[i] - (w.pl?.[i] ?? 0) - (w.pr?.[i] ?? 0) }); }
  const vicina = p => { let m = null; for (const s of G.near([p[0] - 14, p[1] - 14], [p[0] + 14, p[1] + 14])) { const [d, t] = segDist(p[0], p[1], s.a, s.b); if (!m || d < m.d) m = { d, s, q: [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t] }; } return m; };
  const out = [];
  for (const l of LINEE) {
    const r = rel.get(l.osm); if (!r) continue; const W = r.members.filter(m => m.type === 'way' && m.geometry && !/platform|stop/.test(m.role ?? '')).map(m => m.geometry.map(g => g ? C.forward(g.lat, g.lon) : null)), catene = []; let c = [];
    const chiudi = () => { if (c.length > 1) catene.push(c); c = []; };
    W.forEach((w, i) => { let P = w.filter(Boolean); if (P.length < 2) return chiudi(); const giro = D(P[0], P.at(-1)) < .5, dopo = W[i + 1]?.filter(Boolean); if (giro) { const cerca = q => P.reduce((b, p, k) => D(p, q) < D(P[b], q) ? k : b, 0), a = c.length ? cerca(c.at(-1)) : 0, b = dopo?.length ? [dopo[0], dopo.at(-1)].map(cerca).sort((x, y) => Math.min(D(P[x], dopo[0]), D(P[x], dopo.at(-1))) - Math.min(D(P[y], dopo[0]), D(P[y], dopo.at(-1))))[0] : P.length - 1, Q = P.slice(0, -1); P = []; for (let k = a % Q.length, g = 0; g <= Q.length; g++, k = (k + 1) % Q.length) { P.push(Q[k]); if (g && k === b % Q.length) break; } } else if (c.length) { if (D(c.at(-1), P.at(-1)) < D(c.at(-1), P[0])) P = P.reverse(); if (D(c.at(-1), P[0]) > 25) chiudi(); } else if (dopo?.length && Math.min(D(P[0], dopo[0]), D(P[0], dopo.at(-1))) < Math.min(D(P.at(-1), dopo[0]), D(P.at(-1), dopo.at(-1)))) P = P.reverse(); for (const p of P) { if (!dentro(p[0], p[1], 20)) { chiudi(); continue; } if (!c.length || D(c.at(-1), p) > .5) c.push(p); } }); chiudi();
    const fermate = r.members.filter(m => m.type === 'node' && m.lat !== undefined).map(m => C.forward(m.lat, m.lon));
    for (const P of catene) { let L = 0; for (let i = 1; i < P.length; i++) L += D(P[i], P[i - 1]); if (L < 350) continue; const punti = []; let fuori = 0, stretti = 0, s = 0, prossimo = 0; for (let i = 1; i < P.length; i++) { const d = D(P[i], P[i - 1]); while (prossimo <= s + d) { const t = d ? (prossimo - s) / d : 0, p = [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t], v = vicina(p); if (!v || v.d > 6) fuori++; else { if (v.s.libera < 3.1) stretti++; p[0] = v.q[0]; p[1] = v.q[1]; } punti.push([+p[0].toFixed(1), +p[1].toFixed(1), +ground(p[0], p[1]).toFixed(1)]); prossimo += 15; } s += d; }
      const F = []; for (const q of fermate) { let b = null, a = 0; for (let i = 1; i < punti.length; i++) { const [d, t] = segDist(q[0], q[1], punti[i - 1], punti[i]); if (!b || d < b[0]) b = [d, a + t * 15]; a += 15; } if (b && b[0] < 22 && b[1] > 25 && b[1] < a - 25) F.push(+b[1].toFixed(0)); } F.sort((x, y) => x - y); const F2 = F.filter((x, i) => !i || x - F[i - 1] > 70); out.push({ k: l.k, ref: l.ref, config: 'anm_bus_' + l.k, km: +(L / 1000).toFixed(2), fuori, stretti, punti, fermate: F2 }); }
  }
  return out;
}
