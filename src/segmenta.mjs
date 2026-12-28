// SegFormer-B0 in JavaScript puro: riconosce muro, finestre, porte e balconi in una facciata raddrizzata.
// Pesi: Marco333/segformer-b0-facade-cmp (MIT), data/modello/model.safetensors. Classi: 0 sfondo, 1 muro, 2 finestra, 3 porta/negozio, 4 balcone, 5 verde.
import fs from 'node:fs';
import { lin } from './matrici.mjs';

const HID = [32, 64, 160, 256], HEADS = [1, 2, 5, 8], SR = [8, 4, 2, 1], K = [7, 3, 3, 3], ST = [4, 2, 2, 2];
export function carica(f = 'data/modello/model.safetensors') {
  const b = fs.readFileSync(f), n = Number(b.readBigUInt64LE(0)), h = JSON.parse(b.toString('utf8', 8, 8 + n)), W = {};
  for (const [k, v] of Object.entries(h)) if (v.dtype === 'F32') W[k] = new Float32Array(b.buffer.slice(b.byteOffset + 8 + n + v.data_offsets[0], b.byteOffset + 8 + n + v.data_offsets[1]));
  // testa: proiezione + fusione in un'unica matrice per scala (tutto lineare fino alla normalizzazione)
  const bn = 'decode_head.batch_norm.', fw = W['decode_head.linear_fuse.weight'], M = [], off = new Float32Array(256), g = new Float32Array(256);
  for (let o = 0; o < 256; o++) { g[o] = W[bn + 'weight'][o] / Math.sqrt(W[bn + 'running_var'][o] + 1e-5); off[o] = W[bn + 'bias'][o] - W[bn + 'running_mean'][o] * g[o]; }
  for (let i = 0; i < 4; i++) { const p = W[`decode_head.linear_c.${i}.proj.weight`], q = W[`decode_head.linear_c.${i}.proj.bias`], c = HID[i], m = new Float32Array(256 * c), z = (3 - i) * 256; for (let o = 0; o < 256; o++) for (let k = 0; k < 256; k++) { const f = fw[o * 1024 + z + k] * g[o]; off[o] += f * q[k]; for (let j = 0; j < c; j++) m[o * c + j] += f * p[k * c + j]; } M.push(m); }
  W.M = M; W.off = off; return W;
}
function norm(X, n, c, w, b) { for (let i = 0; i < n; i++) { const o = i * c; let m = 0, v = 0; for (let k = 0; k < c; k++) m += X[o + k]; m /= c; for (let k = 0; k < c; k++) { const d = X[o + k] - m; v += d * d; } const s = 1 / Math.sqrt(v / c + 1e-5); for (let k = 0; k < c; k++) X[o + k] = (X[o + k] - m) * s * w[k] + b[k]; } return X; }
// convoluzione con passo: token (h*w x a) -> token, raccogliendo ogni finestra in un vettore
function conv(X, h, w, a, k, s, pad, W, B, b) {
  const H = Math.floor((h + 2 * pad - k) / s) + 1, V = Math.floor((w + 2 * pad - k) / s) + 1, n = H * V, F = a * k * k, P = new Float32Array(Math.min(n, 4096) * F), Y = new Float32Array(n * b); let j = 0, base = 0; const flush = () => { if (j) { Y.set(lin(P, j, F, W, B, b), base * b); base += j; j = 0; P.fill(0); } };
  for (let y = 0; y < H; y++) for (let x = 0; x < V; x++) { const o = j * F; for (let v = 0; v < k; v++) { const Yy = y * s - pad + v; if (Yy < 0 || Yy >= h) continue; for (let u = 0; u < k; u++) { const Xx = x * s - pad + u; if (Xx < 0 || Xx >= w) continue; const q = (Yy * w + Xx) * a; for (let c = 0; c < a; c++) P[o + (c * k + v) * k + u] = X[q + c]; } } if (++j === 4096) flush(); }
  flush(); return [Y, H, V];
}
const gelu = x => { if (x > 5) return x; if (x < -5) return 0; const z = Math.abs(x) * Math.SQRT1_2, t = 1 / (1 + .3275911 * z), e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z); return x * .5 * (1 + (x < 0 ? -e : e)); };
function attn(X, n, h, w, c, hd, sr, W, p) {
  const Q = lin(X, n, c, W[p + 'self.query.weight'], W[p + 'self.query.bias'], c); let Z = X, m = n; if (sr > 1) { const [Y, a, b] = conv(X, h, w, c, sr, sr, 0, W[p + 'self.sr.weight'], W[p + 'self.sr.bias'], c); m = a * b; Z = norm(Y, m, c, W[p + 'self.layer_norm.weight'], W[p + 'self.layer_norm.bias']); }
  const Kk = lin(Z, m, c, W[p + 'self.key.weight'], W[p + 'self.key.bias'], c), V = lin(Z, m, c, W[p + 'self.value.weight'], W[p + 'self.value.bias'], c), d = c / hd, O = new Float32Array(n * c), sc = 1 / Math.sqrt(d), S = new Float32Array(m);
  for (let i = 0; i < n; i++) for (let e = 0; e < hd; e++) {
    const q = i * c + e * d; let mx = -1e9; for (let j = 0; j < m; j++) { const k = j * c + e * d; let s = 0; for (let t = 0; t < d; t++) s += Q[q + t] * Kk[k + t]; s *= sc; S[j] = s; if (s > mx) mx = s; }
    let tot = 0; for (let j = 0; j < m; j++) { const s = S[j] - mx; tot += S[j] = s < -14 ? 0 : Math.exp(s); } tot = 1 / tot; for (let j = 0; j < m; j++) { const s = S[j] * tot; if (s < 1e-6) continue; const k = j * c + e * d; for (let t = 0; t < d; t++) O[q + t] += s * V[k + t]; }
  }
  return lin(O, n, c, W[p + 'output.dense.weight'], W[p + 'output.dense.bias'], c);
}
function ffn(X, n, h, w, c, W, p) {
  const f = c * 4, Y = lin(X, n, c, W[p + 'dense1.weight'], W[p + 'dense1.bias'], f), D = W[p + 'dwconv.dwconv.weight'], B = W[p + 'dwconv.dwconv.bias'], Z = new Float32Array(n * f);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * f; for (let k = 0; k < f; k++) Z[o + k] = B[k]; for (let v = 0; v < 3; v++) { const Y1 = y + v - 1; if (Y1 < 0 || Y1 >= h) continue; for (let u = 0; u < 3; u++) { const X1 = x + u - 1; if (X1 < 0 || X1 >= w) continue; const q = (Y1 * w + X1) * f, r = v * 3 + u; for (let k = 0; k < f; k++) Z[o + k] += Y[q + k] * D[k * 9 + r]; } } }
  for (let i = 0; i < Z.length; i++) Z[i] = gelu(Z[i]); return lin(Z, n, f, W[p + 'dense2.weight'], W[p + 'dense2.bias'], c);
}
// rgb: Uint8Array w*h*3, lati multipli di 32. Restituisce le probabilita' {w, h, p: Float32Array(w*h*classi)} a un quarto della risoluzione
export function segmenta(W, rgb, w, h) {
  const ME = [.485, .456, .406], SD = [.229, .224, .225], I = new Float32Array(w * h * 3); for (let i = 0; i < I.length; i++) I[i] = (rgb[i] / 255 - ME[i % 3]) / SD[i % 3];
  let X = I, H = h, V = w, a = 3; const out = [];
  for (let s = 0; s < 4; s++) {
    const c = HID[s], e = 'segformer.encoder.', pe = e + `patch_embeddings.${s}.`; [X, H, V] = conv(X, H, V, a, K[s], ST[s], K[s] >> 1, W[pe + 'proj.weight'], W[pe + 'proj.bias'], c); const n = H * V; norm(X, n, c, W[pe + 'layer_norm.weight'], W[pe + 'layer_norm.bias']);
    for (let b = 0; b < 2; b++) { const p = e + `block.${s}.${b}.`; for (const [ln, fn] of [['layer_norm_1.', Z => attn(Z, n, H, V, c, HEADS[s], SR[s], W, p + 'attention.')], ['layer_norm_2.', Z => ffn(Z, n, H, V, c, W, p + 'mlp.')]]) { const R = fn(norm(X.slice(), n, c, W[p + ln + 'weight'], W[p + ln + 'bias'])); for (let i = 0; i < X.length; i++) X[i] += R[i]; } }
    norm(X, n, c, W[e + `layer_norm.${s}.weight`], W[e + `layer_norm.${s}.bias`]); out.push([X.slice(), H, V, c]); a = c;
  }
  const [, h1, w1] = out[0], N = h1 * w1, F = new Float32Array(N * 256); for (let i = 0; i < N; i++) F.set(W.off, i * 256);
  out.forEach(([T, hh, ww, c], s) => { const Y = lin(T, hh * ww, c, W.M[s], null, 256); for (let y = 0; y < h1; y++) { const v = Math.max(0, Math.min(hh - 1, (y + .5) * hh / h1 - .5)), j = Math.min(hh - 1, v | 0), j1 = Math.min(hh - 1, j + 1), fy = v - j; for (let x = 0; x < w1; x++) { const u = Math.max(0, Math.min(ww - 1, (x + .5) * ww / w1 - .5)), i = Math.min(ww - 1, u | 0), i1 = Math.min(ww - 1, i + 1), fx = u - i, o = (y * w1 + x) * 256, A = (j * ww + i) * 256, B = (j * ww + i1) * 256, C = (j1 * ww + i) * 256, D = (j1 * ww + i1) * 256, k0 = (1 - fx) * (1 - fy), k1 = fx * (1 - fy), k2 = (1 - fx) * fy, k3 = fx * fy; for (let k = 0; k < 256; k++) F[o + k] += Y[A + k] * k0 + Y[B + k] * k1 + Y[C + k] * k2 + Y[D + k] * k3; } } });
  const C = W['decode_head.classifier.bias'].length; for (let i = 0; i < F.length; i++) if (F[i] < 0) F[i] = 0; const L = lin(F, N, 256, W['decode_head.classifier.weight'], W['decode_head.classifier.bias'], C);
  for (let i = 0; i < N; i++) { let m = -1e9, t = 0; for (let k = 0; k < C; k++) m = Math.max(m, L[i * C + k]); for (let k = 0; k < C; k++) t += L[i * C + k] = Math.exp(L[i * C + k] - m); for (let k = 0; k < C; k++) L[i * C + k] /= t; }
  return { w: w1, h: h1, p: L };
}
