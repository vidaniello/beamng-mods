// Prove fisiche delle auto in sosta leggere: assetto a riposo, urto di un'altra auto, stabilita' del calcolo.
//   node src/veicoli/prove_sosta.mjs [modello...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carica } from './carica_gioco.mjs';
import { DT, margini, Mondo } from './fisica.mjs';
import { parte } from './sosta.mjs';
import { scriviJbeam } from './telaio.mjs';

const TMP = 'data/veicoli/prova';
export function mondo(nome, prec) { const d = path.join(TMP, nome); fs.rmSync(d, { recursive: true, force: true }); scriviJbeam(path.join(d, 'prova.jbeam'), { [`auto_sosta_${nome}`]: parte(nome, prec) }); const { vdata, avvisi } = carica({ format: 2, model: 'auto_sosta', mainPartName: `auto_sosta_${nome}`, parts: {} }, { dir: d, modello: 'auto_sosta' }); if (!vdata) throw new Error('non caricata: ' + avvisi.slice(0, 5)); if (avvisi.length) console.log('AVVISI', [...new Set(avvisi)].slice(0, 6)); return new Mondo(vdata); }
const corpo = M => M.nomi.flatMap((n, i) => /^[sc]\d/.test(n ?? '') ? [i] : []), app = M => ['gfl', 'gfr', 'grl', 'grr'].map(n => M.nome.get(n)), zm = (M, I, p = M.p) => I.reduce((s, i) => s + p[i * 3 + 2], 0) / I.length;
export function cedimento(nome, prec) { const M = mondo(nome, prec); M.smorza = .003; const e = M.gira(1.1); if (e) throw new Error(nome + ' ' + e); return { M, dz: (zm(M, corpo(M)) - zm(M, app(M))) - (zm(M, corpo(M), M.p0) - zm(M, app(M), M.p0)) }; }
// precarico delle gambe per cui, a riposo, la scocca sta alla quota della copia
export function regola(nome) { let a = 1.0, b = 1.05, fa = cedimento(nome, a).dz, fb = cedimento(nome, b).dz, p = a; for (let i = 0; i < 4; i++) { p = a - fa * (b - a) / (fb - fa); const f = cedimento(nome, p).dz; if (Math.abs(f) < .001) break; a = b; fa = fb; b = p; fb = f; } return +p.toFixed(5); }
// scatola in moto (l'auto di chi gioca): spinge i nodi che ci finiscono dentro e ne riceve la reazione
export function urto(M, { v, y, x = 0, massa = 1300, w = .9, l = 2.1, dir = 1 }) { const s = { x, y, v: v * dir, picco: 0, dentro: 0 }; M.plast = true; const Kc = 900000; M.est = q => { let F = 0; for (let i = 0; i < q.n; i++) { if (!q.nomi[i]) continue; const X = q.p[i * 3] - s.x, Y = q.p[i * 3 + 1] - s.y, Z = q.p[i * 3 + 2]; if (Math.abs(X) > w || Math.abs(Y) > l || Z < .15 || Z > 1.25) continue; const pen = dir > 0 ? l - Y : l + Y, px = w - Math.abs(X); if (px < pen) { q.f[i * 3] += Math.sign(X) * Math.min(Kc * px, 60000); continue; } s.dentro = Math.max(s.dentro, pen); const f = Math.min(Kc * pen, 90000) * dir; q.f[i * 3 + 1] += f; F += f; } s.v -= F / massa * DT; s.y += s.v * DT; s.picco = Math.max(s.picco, Math.abs(F)); }; return s; }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { PESO } = await import('./sosta.mjs'); let guai = 0;
  for (const n of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(PESO)) {
    const p = regola(n), { M, dz } = cedimento(n, p), R = margini(M), k = Math.max(...R.map(r => r[1])), c = Math.max(...R.map(r => r[2])), A = app(M); M.smorza = 0; let e = M.gira(1); const fermo = Math.hypot(...[0, 1].map(j => M.p[A[0] * 3 + j] - M.p0[A[0] * 3 + j])), en = M.energia(), nodi = M.nomi.filter(Boolean).length;
    const L = Math.max(...corpo(M).map(i => M.p0[i * 3 + 1])), out = []; for (const [nm, o] of [['tamponata a 30 km/h', { v: 30 / 3.6, y: -L - 2.2, dir: 1 }], ['tamponata a 70 km/h', { v: 70 / 3.6, y: -L - 2.2, dir: 1 }], ['di spigolo a 50 km/h', { v: 50 / 3.6, y: -L - 2.2, x: 1.1, dir: 1 }]]) { const Q = mondo(n, p); Q.smorza = .003; Q.gira(.3); Q.smorza = 0; const s = urto(Q, o), er = Q.gira(1.6), I = corpo(Q), c0 = [0, 1].map(j => I.reduce((a, i) => a + Q.p0[i * 3 + j], 0) / I.length), c1 = [0, 1].map(j => I.reduce((a, i) => a + Q.p[i * 3 + j], 0) / I.length), zz = I.map(i => Q.p[i * 3 + 2]), media = (k, p) => { const G = Q.nomi.flatMap((q, i) => new RegExp('^s' + k).test(q ?? '') ? [i] : []); return [0, 1, 2].map(j => G.reduce((z, i) => z + p[i * 3 + j], 0) / G.length); }, lun = p => { const u = media(0, p), v = media(5, p); return Math.hypot(...u.map((x, j) => x - v[j])); }, acc = lun(Q.p0) - lun(Q.p); if (er || Math.max(...zz) > 4) guai++; out.push(`${nm}: ${er ?? 'stabile'}, spostata ${Math.hypot(c1[0] - c0[0], c1[1] - c0[1]).toFixed(2)} m, accorciata ${(acc * 100).toFixed(0)} cm, penetrazione ${(s.dentro * 100).toFixed(0)} cm, chi urta ${(s.v * 3.6).toFixed(0)} km/h`); }
    if (e || fermo > .02 || en > 5 || k > .8 || c > .5) guai++; console.log(`${n.padEnd(12)} nodi ${nodi} travi ${M.nb} peso ${M.m.reduce((a, b, i) => a + (M.nomi[i] ? b : 0), 0).toFixed(0)} | precarico ${p} scarto ${(dz * 1000).toFixed(1)} mm | ${e ?? 'ferma'} (scivola ${(fermo * 1000).toFixed(1)} mm, energia ${en.toFixed(2)} J) | margini ${k.toFixed(2)} ${c.toFixed(2)}\n   ${out.join('\n   ')}`);
  }
  console.log(guai ? `PROBLEMI: ${guai}` : 'auto leggere: tutte stabili'); process.exitCode = guai ? 1 : 0;
}
