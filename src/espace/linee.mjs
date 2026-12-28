// Linee di taglio definitive: la traccia di ogni linea, agganciata al bordo nella sua vista, appoggiata sulla superficie liscia. -> data/espace/linee.json
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { write } from '../lib.mjs';
import { raggio } from './camere.mjs';
import { aggancia, grigio, infittisci, M } from './curve.mjs';
import { caricaCorpo } from './superficie.mjs';
import { TRACCE, punti2D } from './tracciati.mjs';

export const ASSE_M = -1.1, ASSE_C = 1; // assi verticali da cui si guardano muso e coda
// domini piani: ogni pannello si disegna in due coordinate e poi si riporta sulla superficie
export const DOMINI = {
  lato: { a: p => [p[1], p[2]], da: (B, u, v) => B.entra([1.15, u, v], [-1, 0, 0], 1.2) },
  alto: { a: p => [p[0], p[1]], da: (B, u, v) => B.entra([u, v, 2], [0, 0, -1], 1.6) },
  muso: { a: p => [Math.atan2(p[0], ASSE_M - p[1]), p[2]], da: (B, u, v) => B.entra([Math.sin(u) * 1.45, ASSE_M - Math.cos(u) * 1.45, v], [-Math.sin(u), Math.cos(u), 0], 1.45) },
  coda: { a: p => [Math.atan2(p[0], p[1] - ASSE_C), p[2]], da: (B, u, v) => B.entra([Math.sin(u) * 1.6, ASSE_C + Math.cos(u) * 1.6, v], [-Math.sin(u), -Math.cos(u), 0], 1.6) },
};
export function appoggia(B, C, u, v, lato) { const [o, d] = raggio(C, u, v, lato); let t = 0; for (let k = 0; k < 400; k++) { const p = o.map((c, i) => c + d[i] * t); if (Math.abs(p[0]) < 1.05 && Math.abs(p[1]) < 2.6 && p[2] > .05 && p[2] < 1.85) break; t += .06; } return B.entra(o.map((c, i) => c + d[i] * (t - .06)), d, 4); }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const B = caricaCorpo(), out = {};
  for (const [nome, faccia, vista, segno, , tratti] of TRACCE) {
    let P = infittisci(punti2D(tratti), 4); const I = grigio(vista), chiusa = Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) < 1;
    for (let g = 0; g < 4; g++) {
      const S = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], q = aggancia(I, p[0], p[1], n[0], n[1], 2.5 - g * .4); return [n, q ? q[0] : 0]; });
      P = P.map((p, i) => { const L = [-2, -1, 0, 1, 2].map(k => S[Math.max(0, Math.min(P.length - 1, i + k))][1]).sort((a, b) => a - b); return [p[0] + S[i][0][0] * L[2], p[1] + S[i][0][1] * L[2]]; }); // mediana: ignora gli agganci isolati
    }
    P = P.map((p, i) => i && i < P.length - 1 ? [0, 1].map(k => (P[i - 1][k] + 2 * p[k] + P[i + 1][k]) / 4) : p); if (chiusa) P[P.length - 1] = [...P[0]];
    const Q = P.map(p => appoggia(B, M.camere[vista], p[0], p[1], M.lati[vista])).filter(Boolean).map(p => [p[0] * segno, p[1], p[2]]); out[nome] = Q.map(p => p.map(v => +v.toFixed(4)));
    const dom = { fianco: 'lato', muso: 'muso', coda: 'coda' }[faccia], D = Q.map(DOMINI[dom].a), n = Math.max(1, Math.round(D.length / 11)); console.log(nome.padEnd(15), dom, P.length, Q.length, D.filter((_, i) => i % n === 0 || i === D.length - 1).map(p => p.map(v => v.toFixed(3)).join(',')).join('  '));
  }
  write('data/espace/linee.json', JSON.stringify(out));
}
