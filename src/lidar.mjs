// LiDAR della Citta' Metropolitana di Napoli (progetto CECOSCA, voli 2009-2012, CC BY-SA 4.0): DTM = suolo, DSM = suolo piu' edifici e alberi.
//   node src/lidar.mjs config/portici_napoli.json
// Scarica i tasselli una volta sola in data/lidar/{dtm,dsm}/ e scrive data/<livello>/{dtm,dsm}.i16: griglia size x size, 1 m, centimetri, riga 0 = sud.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { localProjection } from './geo.mjs';
import { utm33 } from './ortho.mjs';

const SIT = 'https://sit.cittametropolitana.na.it', CURL = process.platform === 'win32' ? 'C:/Windows/System32/curl.exe' : 'curl', DIR = path.join('data', 'lidar');
export const VUOTO = -32768;
// Il server non manda il certificato intermedio: il curl di Windows completa da solo la catena e la verifica resta attiva.
const curl = args => new Promise((ok, no) => { const p = spawn(CURL, ['-sS', '-L', '--fail', ...args]), o = []; let e = ''; p.stdout.on('data', d => o.push(d)); p.stderr.on('data', d => { e += d; }); p.on('error', no); p.on('close', c => c ? no(new Error(`curl ${c}: ${e.slice(0, 300)}`)) : ok(Buffer.concat(o))); });

export async function tiles(cfg, kind) { // indice ufficiale (WFS) dei tasselli che toccano la mappa
  const { inverse } = localProjection(cfg.center), h = cfg.size / 2 + 20, c = [[-h, -h], [h, -h], [h, h], [-h, h]].map(p => inverse(...p)), la = c.map(p => p[0]), lo = c.map(p => p[1]);
  const bbox = [Math.min(...la), Math.min(...lo), Math.max(...la), Math.max(...lo)].map(v => v.toFixed(6)).join(',');
  const j = JSON.parse(await curl(['-m', '90', `${SIT}/geoserver/ows?service=wfs&version=2.0.0&request=GetFeature&typeNames=sit:quadro_unione_lidar_${kind}&outputFormat=application/json&srsName=EPSG:4326&bbox=${bbox},urn:ogc:def:crs:EPSG::4326`]));
  return j.features.map(f => f.properties.url.trim().replace(/^http:/, 'https:')).filter(u => u.startsWith(SIT + '/documenti/territorio/lidar_asc'));
}

export async function scarica(urls, kind) {
  const dir = path.join(DIR, kind); fs.mkdirSync(dir, { recursive: true });
  const valido = f => fs.existsSync(f) && fs.readFileSync(f).subarray(0, 5).toString('latin1').toLowerCase() === 'ncols', todo = urls.filter(u => !valido(path.join(dir, path.basename(u)))), failed = [];
  if (todo.length) console.log(`LiDAR ${kind}: ${todo.length} tasselli da scaricare`); const rest = [...todo];
  await Promise.all(Array.from({ length: 4 }, async () => { // pochi alla volta: e' un servizio pubblico
    while (rest.length) { const u = rest.shift(), f = path.join(dir, path.basename(u)); for (let t = 0; ; t++) try { await curl(['-m', '60', '-o', f + '.part', u]); fs.renameSync(f + '.part', f); if (!valido(f)) { fs.rmSync(f); throw new Error('non e\' una griglia ASCII'); } break; } catch (e) { if (t === 2) { failed.push(`${path.basename(u)}: ${e.message}`); break; } await new Promise(r => setTimeout(r, 1500 * (t + 1))); } }
  }));
  if (failed.length) console.log(`LiDAR ${kind}: ${failed.length} tasselli non scaricati, es. ${failed[0]}`);
  return urls.map(u => path.join(dir, path.basename(u))).filter(valido);
}

function asc(file) {
  const s = fs.readFileSync(file, 'latin1'), h = {}; let p = 0;
  for (;;) { const m = /^\s*([a-z_]+)\s+(-?[\d.eE+-]+)\s*\r?\n/i.exec(s.slice(p, p + 200)); if (!m) break; h[m[1].toLowerCase()] = +m[2]; p += m[0].length; }
  const n = h.ncols * h.nrows, d = new Int16Array(n), nd = h.nodata_value ?? -9999; let k = 0, i = p; const L = s.length;
  while (k < n && i < L) { // lettura a mano dei numeri: molto piu' veloce di split
    let c = s.charCodeAt(i); while (i < L && (c <= 32)) c = s.charCodeAt(++i); if (i >= L) break;
    let g = 1, v = 0, f = 0; if (c === 45) { g = -1; c = s.charCodeAt(++i); } while (c >= 48 && c <= 57) { v = v * 10 + c - 48; c = s.charCodeAt(++i); }
    if (c === 46 || c === 44) { let q = .1; c = s.charCodeAt(++i); while (c >= 48 && c <= 57) { f += (c - 48) * q; q /= 10; c = s.charCodeAt(++i); } } while (i < L && c > 32) c = s.charCodeAt(++i);
    const x = g * (v + f); d[k++] = Math.abs(x - nd) < .01 || x < -100 || x > 1500 ? VUOTO : Math.round(x * 100) > 32767 ? VUOTO : Math.round(x * 100);
  }
  if (k !== n) throw new Error(`${file}: ${k} valori invece di ${n}`);
  const x0 = h.xllcorner ?? h.xllcenter - h.cellsize / 2, y0 = h.yllcorner ?? h.yllcenter - h.cellsize / 2; return { w: h.ncols, h: h.nrows, c: h.cellsize, x0, y1: y0 + h.nrows * h.cellsize, d };
}

// Ricampiona i tasselli (UTM 33) sulla griglia della mappa, con interpolazione bilineare
export function griglia(files, cfg) {
  const n = cfg.size, half = n / 2, out = new Int16Array(n * n).fill(VUOTO), S = 64, gn = n / S + 1, G = new Float64Array(gn * gn * 2), { inverse } = localProjection(cfg.center);
  for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) { const u = utm33(...inverse(i * S - half, j * S - half)); G[(j * gn + i) * 2] = u[0]; G[(j * gn + i) * 2 + 1] = u[1]; }
  let da = 0; for (const f of files) {
    const t = asc(f), x1 = t.x0 + t.w * t.c, y0 = t.y1 - t.h * t.c;
    for (let gj = 0; gj < gn - 1; gj++) for (let gi = 0; gi < gn - 1; gi++) {
      const a = (gj * gn + gi) * 2, b = a + 2, c = a + gn * 2, e = c + 2; if (Math.max(G[a], G[b], G[c], G[e]) < t.x0 || Math.min(G[a], G[b], G[c], G[e]) > x1 || Math.max(G[a + 1], G[b + 1], G[c + 1], G[e + 1]) < y0 || Math.min(G[a + 1], G[b + 1], G[c + 1], G[e + 1]) > t.y1) continue;
      for (let y = 0; y < S; y++) { const v = y / S, lx = G[a] + (G[c] - G[a]) * v, ly = G[a + 1] + (G[c + 1] - G[a + 1]) * v, rx = G[b] + (G[e] - G[b]) * v, ry = G[b + 1] + (G[e + 1] - G[b + 1]) * v; for (let x = 0; x < S; x++) {
        const u = x / S, X = (lx + (rx - lx) * u - t.x0) / t.c - .5, Y = (t.y1 - ly - (ry - ly) * u) / t.c - .5; if (X < -.5 || Y < -.5 || X > t.w - .5 || Y > t.h - .5) continue;
        const i = Math.max(0, Math.min(t.w - 2, Math.floor(X))), j = Math.max(0, Math.min(t.h - 2, Math.floor(Y))), fx = Math.max(0, Math.min(1, X - i)), fy = Math.max(0, Math.min(1, Y - j)), o = j * t.w + i, p = [t.d[o], t.d[o + 1], t.d[o + t.w], t.d[o + t.w + 1]], k = (gj * S + y) * n + gi * S + x;
        if (p.includes(VUOTO)) { const q = t.d[(fy > .5 ? o + t.w : o) + (fx > .5 ? 1 : 0)]; if (q !== VUOTO) out[k] = q; continue; }
        out[k] = Math.round((p[0] * (1 - fx) + p[1] * fx) * (1 - fy) + (p[2] * (1 - fx) + p[3] * fx) * fy);
      } }
    } da++;
  }
  let v = 0; for (const x of out) if (x === VUOTO) v++; console.log(`  ${da} tasselli, celle senza dato ${(100 * v / out.length).toFixed(1)}%`); return out;
}

export async function lidar(cfg, kind) { // griglia pronta, dalla cache se c'e'
  const f = path.join('data', cfg.dati ?? cfg.level, kind + '.i16'), n = cfg.size * cfg.size * 2;
  if (!fs.existsSync(f) || fs.statSync(f).size !== n) { const g = griglia(await scarica(await tiles(cfg, kind), kind), cfg); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(g.buffer)); }
  const b = fs.readFileSync(f); return new Int16Array(b.buffer, b.byteOffset, b.length / 2);
}

if (process.argv[1]?.endsWith('lidar.mjs')) { const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); for (const k of ['dtm', 'dsm']) { await lidar(cfg, k); console.log(k, 'pronto'); } }
