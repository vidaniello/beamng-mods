// Prodotto matrice per matrice con le istruzioni vettoriali del processore (WebAssembly SIMD, scritto a mano: nessun compilatore da installare).
// lin(X, n, a, w, bias, b): X e' n x a, w e' b x a, risultato n x b
const u = v => { const o = []; do { let c = v & 127; v >>>= 7; o.push(v ? c | 128 : c); } while (v); return o; }, s = v => { const o = []; for (;;) { const c = v & 127; v >>= 7; if (v === 0 && !(c & 64) || v === -1 && c & 64) { o.push(c); return o; } o.push(c | 128); } };
const sez = (id, b) => [id, ...u(b.length), ...b], str = t => [t.length, ...Buffer.from(t)], g = i => [0x20, i], st = i => [0x21, i], k = v => [0x41, ...s(v)], ADD = [0x6a], MUL = [0x6c], LT = [0x49], carico = (...a) => [...a, 0xfd, 0, 2, 0], fadd = [0xfd, 0xe4, 1], fmul = [0xfd, 0xe6, 1], misto = l => [0xfd, 0x0d, ...l.flatMap(i => [i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3])];
// parametri: 0 X, 1 W, 2 Y, 3 fineX, 4 fineW, 5 passo (byte di una riga); locali: 6 x, 7 w, 8 k, 9 w1, 10 w2, 11 w3; 12-15 somme, 16 valore, 17 e 18 appoggio
const corpo = [
  ...g(0), ...st(6), 0x03, 0x40, // per ogni riga di X
  ...g(1), ...st(7), 0x03, 0x40, // per ogni gruppo di 4 righe di W
  ...g(7), ...g(5), ...ADD, ...st(9), ...g(9), ...g(5), ...ADD, ...st(10), ...g(10), ...g(5), ...ADD, ...st(11), ...[12, 13, 14, 15].flatMap(i => [0xfd, 0x0c, ...new Array(16).fill(0), ...st(i)]), ...k(0), ...st(8), 0x03, 0x40,
  ...carico(...g(6), ...g(8), ...ADD), ...st(16), ...[[7, 12], [9, 13], [10, 14], [11, 15]].flatMap(([w, a]) => [...g(a), ...g(16), ...carico(...g(w), ...g(8), ...ADD), ...fmul, ...fadd, ...st(a)]),
  ...g(8), ...k(16), ...ADD, 0x22, 8, ...g(5), ...LT, 0x0d, 0, 0x0b,
  ...g(12), ...g(13), ...misto([0, 4, 1, 5]), ...g(12), ...g(13), ...misto([2, 6, 3, 7]), ...fadd, ...st(17), ...g(14), ...g(15), ...misto([0, 4, 1, 5]), ...g(14), ...g(15), ...misto([2, 6, 3, 7]), ...fadd, ...st(18),
  ...g(2), ...g(17), ...g(18), ...misto([0, 1, 4, 5]), ...g(17), ...g(18), ...misto([2, 3, 6, 7]), ...fadd, 0xfd, 0x0b, 2, 0, ...g(2), ...k(16), ...ADD, ...st(2),
  ...g(7), ...g(5), ...k(4), ...MUL, ...ADD, 0x22, 7, ...g(4), ...LT, 0x0d, 0, 0x0b,
  ...g(6), ...g(5), ...ADD, 0x22, 6, ...g(3), ...LT, 0x0d, 0, 0x0b, 0x0b];
const fun = [2, 6, 0x7f, 7, 0x7b, ...corpo], bin = Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sez(1, [1, 0x60, 6, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0]), ...sez(2, [1, ...str('e'), ...str('m'), 2, 0, 1]), ...sez(3, [1, 0]), ...sez(7, [1, ...str('f'), 0, 0]), ...sez(10, [1, ...u(fun.length), ...fun])]);
const mem = new WebAssembly.Memory({ initial: 512 }), { f } = new WebAssembly.Instance(new WebAssembly.Module(bin), { e: { m: mem } }).exports;
export function lin(X, n, a, w, bias, b) {
  const A = a + 3 & ~3, B = b + 3 & ~3, Y = new Float32Array(n * b), RIG = Math.max(1, Math.min(n, Math.floor(6e6 / (A + B)))), serve = (B * A + RIG * (A + B)) * 4 + 64; if (mem.buffer.byteLength < serve) mem.grow(Math.ceil((serve - mem.buffer.byteLength) / 65536));
  const M = new Float32Array(mem.buffer), pX = A * B, pY = pX + RIG * A; if (A === a) M.set(w.subarray(0, a * b), 0); else { M.fill(0, 0, pX); for (let o = 0; o < b; o++) M.set(w.subarray(o * a, o * a + a), o * A); } if (B > b) M.fill(0, A * b, pX);
  for (let i = 0; i < n; i += RIG) { const q = Math.min(RIG, n - i); if (A === a) M.set(X.subarray(i * a, (i + q) * a), pX); else { M.fill(0, pX, pX + q * A); for (let j = 0; j < q; j++) M.set(X.subarray((i + j) * a, (i + j + 1) * a), pX + j * A); } f(pX * 4, 0, pY * 4, (pX + q * A) * 4, pX * 4, A * 4); for (let j = 0; j < q; j++) { const y = (i + j) * b, p = pY + j * B; if (bias) for (let o = 0; o < b; o++) Y[y + o] = M[p + o] + bias[o]; else for (let o = 0; o < b; o++) Y[y + o] = M[p + o]; } }
  return Y;
}
