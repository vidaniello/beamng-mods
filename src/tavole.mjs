// Tavole delle facciate raddrizzate, numerate, con righello in metri: servono a leggere piani, finestre, balconi e botteghe.
//   node src/tavole.mjs config/portici_napoli.json cartella primo ultimo [px per metro]   (numeri dell'ordine in data/<livello>/facciate/ordine.json)
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { png } from './lib.mjs';
import { text } from './survey.mjs';

const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), D = path.join('data', cfg.level, 'facciate'), out = process.argv[3], a0 = +process.argv[4], a1 = +process.argv[5], S = +(process.argv[6] ?? 16), ord = JSON.parse(fs.readFileSync(process.argv[7] ?? path.join(D, 'ordine.json'), 'utf8')), muri = new Map(JSON.parse(fs.readFileSync(path.join(D, 'muri.json'), 'utf8')).muri.map(w => [w.k, w]));
const W = 1560, HM = 1560, L = 26; fs.mkdirSync(out, { recursive: true }); let im = null, x0 = 0, y0 = 0, rh = 0, n = 0, first = a0; const nuova = () => { im = new Uint8Array(W * HM * 3).fill(255); x0 = y0 = rh = 0; }, chiudi = last => { if (!im) return; const h = Math.min(HM, y0 + rh); fs.writeFileSync(path.join(out, `t_${String(a0).padStart(4, '0')}_${String(pag++).padStart(2, '0')}.png`), png(W, h, 3, im.subarray(0, W * h * 3))); n++; im = null; }; nuova();
// gruppi di 40 in ordine di altezza: le tavole vengono piu' piene
const fila = []; for (let i = a0; i <= Math.min(a1, ord.length - 1); i += 40) { const g = []; for (let k = i; k < Math.min(i + 40, a1 + 1, ord.length); k++) g.push(k); g.sort((a, b) => { const x = muri.get(ord[a]), y = muri.get(ord[b]); return (y.top - y.base) - (x.top - x.base); }); fila.push(...g); }
const mancano = []; let pag = 0; for (const i of fila) { if (!fs.existsSync(path.join(D, 'img', ord[i] + '.jpg'))) { mancano.push(i); continue; }
  const w = muri.get(ord[i]), m = jpeg.decode(fs.readFileSync(path.join(D, 'img', w.k + '.jpg')), { useTArray: true, formatAsRGBA: false }), M = m.height / 24, parti = Math.ceil(w.len * S / (W - L - 8)), hh = Math.round(M * S); for (let k = 0; k < parti; k++) {
    const u0 = k * (W - L - 8) / S, u1 = Math.min(w.len, u0 + (W - L - 8) / S), pw = Math.round((u1 - u0) * S), ph = hh; if (x0 + pw + L > W) { y0 += rh; x0 = 0; rh = 0; } if (y0 + ph + 30 > HM) { chiudi(i - 1); nuova(); }
    const X0 = x0 + L, Y0 = y0 + 14, sx = m.width / w.len / S, sy = m.height / hh; for (let y = 0; y < hh; y++) for (let x = 0; x < pw; x++) { const o = [0, 0, 0]; let c = 0; for (let j = 0; j < Math.max(1, Math.round(sy)); j++) for (let e = 0; e < Math.max(1, Math.round(sx)); e++) { const X = Math.min(m.width - 1, Math.floor(u0 * m.width / w.len + x * sx) + e), Y = Math.min(m.height - 1, Math.floor(y * sy) + j), q = (Y * m.width + X) * 3; o[0] += m.data[q]; o[1] += m.data[q + 1]; o[2] += m.data[q + 2]; c++; } if (X0 + x < W) im.set([o[0] / c, o[1] / c, o[2] / c], ((Y0 + y) * W + X0 + x) * 3); }
    for (let t = Math.ceil(u0); t <= u1; t++) { const X = X0 + Math.round((t - u0) * S), big = t % 5 === 0; for (let y = big ? 0 : hh - 4; y < hh + 3; y++) if (X < W && (!big || y % 6 < 2 || y > hh - 6)) im.set(big ? [0, 200, 255] : [255, 255, 0], ((Y0 + y) * W + X) * 3); if (big) text(im, W, HM, t, X - 4, Y0 + hh + 5, 1, [0, 0, 0]); }
    for (let z = 0; z <= M; z++) { const Y = Y0 + hh - Math.round(z * S), big = z % 5 === 0; if (Y < Y0) break; for (let x = -4; x < (big ? pw : 3); x++) if (X0 + x < W && (x < 4 || x % 6 < 2)) im.set(big ? [0, 200, 255] : [0, 0, 0], (Y * W + X0 + x) * 3); if (z % 5 === 0) text(im, W, HM, z, X0 - 24, Y - 3, 1, [0, 0, 0]); }
    { const Y = Y0 + hh - Math.round((w.top - w.base) * S); for (let x = 0; x < pw; x += 1) if (x % 4 < 2 && Y > Y0 && X0 + x < W) im.set([255, 0, 0], (Y * W + X0 + x) * 3); } text(im, W, HM, i, X0, y0 + 1, 2, [220, 0, 120]); x0 += pw + L + 6; rh = Math.max(rh, ph + 30);
  }
}
chiudi(Math.min(a1, ord.length - 1)); console.log('tavole', n);
if (mancano.length) console.log('senza immagine', mancano.join(' '));
