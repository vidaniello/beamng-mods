// Mosaico delle ortofoto allineato alla mappa: RGB N x N, riga 0 = nord, cache in data/<livello>/mosaic.rgb
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { localProjection } from './geo.mjs';
import { downloadOrtho, utm33 } from './ortho.mjs';

const lato = cfg => cfg.mosaico ?? 10240; // pixel per lato

export async function mosaic(cfg, dir) {
  const odir = path.join(dir, 'ortho'), file = path.join(dir, 'mosaic.rgb'), t = await downloadOrtho(cfg, cfg.orto ?? odir), N = lato(cfg);
  if (fs.existsSync(file) && fs.statSync(file).size === N * N * 3) return new Mosaic(fs.readFileSync(file), cfg.size, N);
  const buf = new SharedArrayBuffer(N * N * 3), jobs = [];
  for (let n = t.N0; n <= t.N1; n++) for (let e = t.E0; e <= t.E1; e++) jobs.push([e, n]);
  const W = 4;
  await Promise.all(Array.from({ length: W }, (_, w) => new Promise((ok, no) => {
    const k = new Worker(fileURLToPath(import.meta.url), { workerData: { cfg, odir: cfg.orto ?? odir, t, buf, jobs: jobs.filter((_, i) => i % W === w) } });
    k.on('error', no); k.on('exit', c => c ? no(new Error('mosaico: worker ' + c)) : ok());
  })));
  const b = Buffer.from(buf); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, b);
  return new Mosaic(b, cfg.size, N);
}

export class Mosaic {
  constructor(d, size, n = 10240) { this.d = d; this.n = n; this.half = size / 2; this.k = n / size; }
  px(x, y) { const N = this.n, i = Math.min(N - 1, Math.max(0, ((x + this.half) * this.k) | 0)), j = Math.min(N - 1, Math.max(0, ((this.half - y) * this.k) | 0)); return (j * N + i) * 3; }
  lum(x, y) { const o = this.px(x, y), d = this.d; return 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2]; }
  // colore interpolato in out[0..2]
  rgb(x, y, out) {
    const N = this.n, u = Math.min(N - 1.001, Math.max(0, (x + this.half) * this.k - 0.5)), v = Math.min(N - 1.001, Math.max(0, (this.half - y) * this.k - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, o = (j * N + i) * 3, d = this.d, r = N * 3;
    for (let c = 0; c < 3; c++) out[c] = (d[o + c] * (1 - a) + d[o + 3 + c] * a) * (1 - b) + (d[o + r + c] * (1 - a) + d[o + r + 3 + c] * a) * b;
    return out;
  }
}

if (!isMainThread && workerData?.jobs) {
  const { default: jpeg } = await import('jpeg-js'), { cfg, odir, t, buf, jobs } = workerData, N = lato(cfg), out = new Uint8Array(buf);
  const { inverse } = localProjection(cfg.center), half = cfg.size / 2, S = 256, gn = N / S + 1, G = [], m = cfg.size / N;
  for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) G.push(utm33(...inverse(i * S * m - half, half - j * S * m)));
  for (const [e, n] of jobs) {
    const im = jpeg.decode(fs.readFileSync(path.join(odir, `${e}_${n}.jpg`)), { useTArray: true, formatAsRGBA: false }), q = t.PX / t.M, x0 = e * t.M, y1 = (n + 1) * t.M;
    for (let gj = 0; gj < gn - 1; gj++) for (let gi = 0; gi < gn - 1; gi++) {
      const a = G[gj * gn + gi], b = G[gj * gn + gi + 1], c = G[(gj + 1) * gn + gi], d = G[(gj + 1) * gn + gi + 1];
      if (Math.max(a[0], b[0], c[0], d[0]) < x0 || Math.min(a[0], b[0], c[0], d[0]) > x0 + t.M || Math.max(a[1], b[1], c[1], d[1]) < y1 - t.M || Math.min(a[1], b[1], c[1], d[1]) > y1) continue;
      for (let y = 0; y < S; y++) {
        const v = (y + 0.5) / S, lx = a[0] + (c[0] - a[0]) * v, ly = a[1] + (c[1] - a[1]) * v, rx = b[0] + (d[0] - b[0]) * v, ry = b[1] + (d[1] - b[1]) * v;
        for (let x = 0; x < S; x++) {
          const u = (x + 0.5) / S, X = (lx + (rx - lx) * u - x0) * q, Y = (y1 - ly - (ry - ly) * u) * q; if (X < 0 || Y < 0 || X >= t.PX || Y >= t.PX) continue;
          const i = Math.min(t.PX - 2, Math.max(0, X - 0.5) | 0), j = Math.min(t.PX - 2, Math.max(0, Y - 0.5) | 0), fx = Math.min(1, Math.max(0, X - 0.5 - i)), fy = Math.min(1, Math.max(0, Y - 0.5 - j)), o = (j * t.PX + i) * 3, w = ((gj * S + y) * N + gi * S + x) * 3, r = t.PX * 3;
          for (let k = 0; k < 3; k++) out[w + k] = (im.data[o + k] * (1 - fx) + im.data[o + 3 + k] * fx) * (1 - fy) + (im.data[o + r + k] * (1 - fx) + im.data[o + r + 3 + k] * fx) * fy;
        }
      }
    }
  }
}
