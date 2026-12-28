// Foto satellitari WorldView-3 del 2025 (15 cm, SIT Citta' Metropolitana di Napoli): si usano solo per misurare, non entrano nella mappa.
//   node src/aeree25.mjs config/portici_napoli.json x0,y0,x1,y1     -> data/aeree25/E_N.jpg, riquadri da 300 m in UTM 33 (2100 px: con 2000 il server va in errore)
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { utm33 } from './ortho.mjs';
import { carica, log } from './comune.mjs';

export const M25 = 300, PX25 = 2100, DIR25 = 'data/aeree25';
const run = promisify(execFile);
if (process.argv[1]?.endsWith('aeree25.mjs')) {
  const C = carica(process.argv[2]), [x0, y0, x1, y1] = process.argv[3].split(',').map(Number), c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => utm33(...C.inverse(...p))), E = c.map(p => p[0]), N = c.map(p => p[1]), jobs = [];
  fs.mkdirSync(DIR25, { recursive: true }); for (let n = Math.floor(Math.min(...N) / M25); n * M25 < Math.max(...N); n++) for (let e = Math.floor(Math.min(...E) / M25); e * M25 < Math.max(...E); e++) if (!fs.existsSync(path.join(DIR25, `${e}_${n}.jpg`))) jobs.push([e, n]);
  const tot = jobs.length; let ok = 0, bad = 0; log('riquadri da scaricare', tot);
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) { const [e, n] = jobs.shift(), f = path.join(DIR25, `${e}_${n}.jpg`), u = `https://sit.cittametropolitana.na.it/geoserver/ows?service=WMS&version=1.3.0&request=GetMap&layers=raster:2025_RGB&styles=&crs=EPSG:32633&format=image/jpeg&bbox=${e * M25},${n * M25},${(e + 1) * M25},${(n + 1) * M25}&width=${PX25}&height=${PX25}`; // curl di Windows: il server non manda il certificato intermedio
    for (let t = 0; ; t++) try { await run('C:\\Windows\\System32\\curl.exe', ['-sS', '-f', '-m', '90', '-A', 'map-builder/1.0', '-o', f + '.tmp', u]); const b = fs.readFileSync(f + '.tmp'); if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('non e\' un JPEG'); fs.renameSync(f + '.tmp', f); ok++; break; } catch (x) { if (t === 2) { bad++; break; } await new Promise(r => setTimeout(r, 3000 * (t + 1))); }
    if ((ok + bad) % 40 === 0) log(`${ok}/${tot}, falliti ${bad}`); } })); log(`scaricati ${ok}, falliti ${bad}`);
}
