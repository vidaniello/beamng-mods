// Scarica le ortofoto 2012 del Geoportale Nazionale (MASE) a riquadri, una volta sola.
// I riquadri sono in UTM 33 (EPSG:32633); il ricampionamento sulla mappa si fa in build.
import fs from 'node:fs';
import path from 'node:path';
import { localProjection, tm } from './geo.mjs';

export const utm33 = (lat, lon) => { const [x, y] = tm(lat, lon, 15, 0.9996); return [x + 500000, y]; };
const URL_ = 'http://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&service=WMS&version=1.3.0&request=GetMap&layers=OI.ORTOIMMAGINI.2012.33&styles=&crs=EPSG:32633&format=image/jpeg';

export async function downloadOrtho(cfg, dir) {
  const M = 400, PX = 1600; // 0,25 m per pixel
  fs.mkdirSync(dir, { recursive: true });
  const { inverse } = localProjection(cfg.center), h = cfg.size / 2 + 5;
  const c = [[-h, -h], [h, -h], [h, h], [-h, h]].map(p => utm33(...inverse(...p)));
  const E0 = Math.floor(Math.min(...c.map(p => p[0])) / M), E1 = Math.floor(Math.max(...c.map(p => p[0])) / M);
  const N0 = Math.floor(Math.min(...c.map(p => p[1])) / M), N1 = Math.floor(Math.max(...c.map(p => p[1])) / M);
  const jobs = []; for (let n = N0; n <= N1; n++) for (let e = E0; e <= E1; e++) jobs.push([e, n]);
  const todo = jobs.filter(([e, n]) => !fs.existsSync(path.join(dir, `${e}_${n}.jpg`))), failed = [];
  if (todo.length) console.log(`ortofoto: ${todo.length} riquadri da scaricare`);
  await Promise.all(Array.from({ length: 4 }, async () => { // pochi alla volta: e' un servizio pubblico
    while (todo.length) {
      const [e, n] = todo.shift(), box = [e * M, n * M, (e + 1) * M, (n + 1) * M].join(',');
      for (let t = 0; ; t++) try {
        const r = await fetch(`${URL_}&bbox=${box}&width=${PX}&height=${PX}`, { headers: { 'User-Agent': 'beamng-map-builder/1.0' }, signal: AbortSignal.timeout(60000) });
        const b = Buffer.from(await r.arrayBuffer());
        if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('non e\' un JPEG: ' + b.toString('utf8', 0, 200));
        fs.writeFileSync(path.join(dir, `${e}_${n}.jpg`), b); break;
      } catch (x) { if (t === 3) { failed.push([e, n, String(x)]); break; } await new Promise(k => setTimeout(k, 1500 * (t + 1))); }
    }
  }));
  if (failed.length) throw new Error(`ortofoto: ${failed.length} riquadri non scaricati, es. ${failed[0]}`);
  return { M, PX, E0, E1, N0, N1 };
}

if (process.argv[1]?.endsWith('ortho.mjs')) {
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  console.log(await downloadOrtho(cfg, path.join('data', cfg.level, 'ortho')));
}
