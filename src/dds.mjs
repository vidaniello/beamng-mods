// Texture a colori gia' compresse (DDS, BC7 sRGB, con tutte le riduzioni), come BeamNG chiede di consegnarle: il materiale continua a nominare il .color.png
// e il gioco trova da solo il .color.dds accanto. Senza, ogni PC deve comprimerle al primo avvio: 1.400 texture, minuti di attesa e molta memoria.
// BC7 modo 6: due colori per ogni quadretto di 4 x 4 pixel e 16 gradazioni in mezzo.
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { leggiPng } from './moduli.mjs';

const PESI = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], VICINO = new Uint8Array(65); for (let t = 0; t < 65; t++) { let b = 0; for (let i = 1; i < 16; i++) if (Math.abs(PESI[i] - t) < Math.abs(PESI[b] - t)) b = i; VICINO[t] = b; }
const LIN = new Float32Array(256), SRGB = new Uint8Array(8193); for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; } for (let i = 0; i <= 8192; i++) { const c = i / 8192; SRGB[i] = Math.round(255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)); }

const P = new Float64Array(48), IX = new Uint8Array(16), JX = new Uint8Array(16), E = new Uint8Array(6), F = new Uint8Array(6);
const q7 = v => v <= 1 ? 0 : v >= 255 ? 127 : Math.round((v - 1) / 2); // il bit basso e' sempre 1: serve all'opacita' piena
// indici migliori per i due estremi in Q (7 bit); restituisce l'errore
function indici(Q, I) {
  const r0 = Q[0] * 2 + 1, g0 = Q[1] * 2 + 1, b0 = Q[2] * 2 + 1, dr = Q[3] * 2 + 1 - r0, dg = Q[4] * 2 + 1 - g0, db = Q[5] * 2 + 1 - b0, dd = dr * dr + dg * dg + db * db; let err = 0;
  for (let i = 0, k = 0; i < 16; i++, k += 3) { let t = 0; if (dd) { t = ((P[k] - r0) * dr + (P[k + 1] - g0) * dg + (P[k + 2] - b0) * db) / dd * 64; t = t < 0 ? 0 : t > 64 ? 64 : Math.round(t); } const j = VICINO[t], w = PESI[j] / 64, a = P[k] - r0 - dr * w, b = P[k + 1] - g0 - dg * w, c = P[k + 2] - b0 - db * w; I[i] = j; err += a * a + b * b + c * c; }
  return err;
}
let bit = 0, W = new Uint32Array(4); const put = (v, n) => { const w = bit >> 5, s = bit & 31; W[w] |= v << s; if (s + n > 32) W[w + 1] |= v >>> (32 - s); bit += n; };
function blocco(out, o) { // P -> 16 byte
  let mr = 0, mg = 0, mb = 0; for (let k = 0; k < 48; k += 3) { mr += P[k]; mg += P[k + 1]; mb += P[k + 2]; } mr /= 16; mg /= 16; mb /= 16;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0; for (let k = 0; k < 48; k += 3) { const a = P[k] - mr, b = P[k + 1] - mg, c = P[k + 2] - mb; rr += a * a; rg += a * b; rb += a * c; gg += b * b; gb += b * c; bb += c * c; }
  let x = 1, y = 1, z = 1; if (rr + gg + bb > .01) { if (rr >= gg && rr >= bb) { x = rr; y = rg; z = rb; } else if (gg >= bb) { x = rg; y = gg; z = gb; } else { x = rb; y = gb; z = bb; } for (let i = 0; i < 4; i++) { const a = rr * x + rg * y + rb * z, b = rg * x + gg * y + gb * z, c = rb * x + gb * y + bb * z, l = Math.sqrt(a * a + b * b + c * c) || 1; x = a / l; y = b / l; z = c / l; } } else { x = y = z = 0; }
  let t0 = 1e9, t1 = -1e9; for (let k = 0; k < 48; k += 3) { const t = (P[k] - mr) * x + (P[k + 1] - mg) * y + (P[k + 2] - mb) * z; if (t < t0) t0 = t; if (t > t1) t1 = t; }
  E[0] = q7(mr + x * t0); E[1] = q7(mg + y * t0); E[2] = q7(mb + z * t0); E[3] = q7(mr + x * t1); E[4] = q7(mg + y * t1); E[5] = q7(mb + z * t1); let e = indici(E, IX);
  for (let giro = 0; giro < 2 && e > 24; giro++) { // minimi quadrati sugli estremi
    let aa = 0, ab = 0, b2 = 0, r0 = 0, g0 = 0, b0 = 0, r1 = 0, g1 = 0, b1 = 0; for (let i = 0, k = 0; i < 16; i++, k += 3) { const w = PESI[IX[i]] / 64, v = 1 - w; aa += v * v; ab += v * w; b2 += w * w; r0 += v * P[k]; g0 += v * P[k + 1]; b0 += v * P[k + 2]; r1 += w * P[k]; g1 += w * P[k + 1]; b1 += w * P[k + 2]; }
    const D = aa * b2 - ab * ab; if (Math.abs(D) < 1e-6) break; F[0] = q7((b2 * r0 - ab * r1) / D); F[1] = q7((b2 * g0 - ab * g1) / D); F[2] = q7((b2 * b0 - ab * b1) / D); F[3] = q7((aa * r1 - ab * r0) / D); F[4] = q7((aa * g1 - ab * g0) / D); F[5] = q7((aa * b1 - ab * b0) / D); const f = indici(F, JX); if (f >= e) break; e = f; E.set(F); IX.set(JX);
  }
  if (IX[0] > 7) { for (let i = 0; i < 3; i++) { const t = E[i]; E[i] = E[i + 3]; E[i + 3] = t; } for (let i = 0; i < 16; i++) IX[i] = 15 - IX[i]; } // il primo indice ha un bit in meno
  W[0] = W[1] = W[2] = W[3] = 0; bit = 0; put(64, 7); for (let c = 0; c < 3; c++) { put(E[c], 7); put(E[c + 3], 7); } put(127, 7); put(127, 7); put(1, 1); put(1, 1); put(IX[0], 3); for (let i = 1; i < 16; i++) put(IX[i], 4); for (let i = 0; i < 4; i++) out.writeUInt32LE(W[i], o + i * 4); return e;
}
function livello(d, w, h) { const bw = Math.max(1, w + 3 >> 2), bh = Math.max(1, h + 3 >> 2), out = Buffer.alloc(bw * bh * 16); let o = 0; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++, o += 16) { let k = 0; for (let j = 0; j < 4; j++) { const r = Math.min(h - 1, y * 4 + j) * w; for (let i = 0; i < 4; i++, k += 3) { const s = (r + Math.min(w - 1, x * 4 + i)) * 3; P[k] = d[s]; P[k + 1] = d[s + 1]; P[k + 2] = d[s + 2]; } } blocco(out, o); } return out; }
function meta(d, w, h) { const W2 = Math.max(1, w >> 1), H2 = Math.max(1, h >> 1), o = new Uint8Array(W2 * H2 * 3); for (let y = 0; y < H2; y++) { const y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w; for (let x = 0; x < W2; x++) { const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1); for (let e = 0; e < 3; e++) o[(y * W2 + x) * 3 + e] = SRGB[Math.round((LIN[d[(y0 + x0) * 3 + e]] + LIN[d[(y0 + x1) * 3 + e]] + LIN[d[(y1 + x0) * 3 + e]] + LIN[d[(y1 + x1) * 3 + e]]) * 2048)]; } } return { d: o, w: W2, h: H2 }; }
export function creaDds(file) {
  let { w, h, c, d } = leggiPng(file); if (c === 1) { const o = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) o[i * 3] = o[i * 3 + 1] = o[i * 3 + 2] = d[i]; d = o; }
  const n = Math.floor(Math.log2(Math.max(w, h))) + 1, H = Buffer.alloc(148), parti = [H]; H.write('DDS ', 0, 'latin1');
  [124, 0xA1007, h, w, Math.max(1, w + 3 >> 2) * Math.max(1, h + 3 >> 2) * 16, 1, n].forEach((v, i) => H.writeUInt32LE(v, 4 + i * 4)); H.writeUInt32LE(32, 76); H.writeUInt32LE(4, 80); H.write('DX10', 84, 'latin1'); H.writeUInt32LE(0x401008, 108); [99, 3, 0, 1, 0].forEach((v, i) => H.writeUInt32LE(v, 128 + i * 4)); // 99 = BC7_UNORM_SRGB
  for (let i = 0; i < n; i++) { parti.push(livello(d, w, h)); if (i < n - 1) ({ d, w, h } = meta(d, w, h)); } return Buffer.concat(parti);
}

// files: elenco di .color.png -> Map(png -> dds). I nomi contengono l'impronta del contenuto, quindi quelli gia' fatti si riusano
export async function comprimi(files, dir, N = 5) {
  fs.mkdirSync(dir, { recursive: true }); const out = new Map(files.map(f => [f, path.join(dir, path.basename(f).replace(/\.png$/, '.dds'))])), usati = new Set([...out.values()].map(f => path.basename(f))); for (const f of fs.readdirSync(dir)) if (f.endsWith('.dds') && !usati.has(f)) fs.rmSync(path.join(dir, f));
  const da = [...out].filter(([, o]) => !fs.existsSync(o)).map(([f, o]) => [f, o, fs.statSync(f).size]).sort((a, b) => b[2] - a[2]); let i = 0;
  if (da.length) await Promise.all(Array.from({ length: Math.min(N, da.length) }, () => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { dds: 1 } }), via = () => i < da.length ? w.postMessage(da[i++]) : (w.postMessage(null), ok()); w.on('message', via); w.on('error', no); via(); })));
  return { mappa: out, nuovi: da.length };
}
if (!isMainThread && workerData?.dds) parentPort.on('message', m => { if (!m) return parentPort.close(); fs.writeFileSync(m[1] + '.part', creaDds(m[0])); fs.renameSync(m[1] + '.part', m[1]); parentPort.postMessage(1); });
