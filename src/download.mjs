// Scarica (una volta sola) OpenStreetMap e altimetria TINITALY in data/<livello>/.
import fs from 'node:fs';
import path from 'node:path';
import { localProjection, utm32 } from './geo.mjs';

export async function download(cfg, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const { inverse } = localProjection(cfg.center);
  const half = cfg.size * cfg.squareSize / 2 + 60;
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, y]) => inverse(x, y));
  const lats = corners.map(c => c[0]), lons = corners.map(c => c[1]);
  const bbox = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)];

  const osmFile = path.join(dir, 'osm.json');
  if (!fs.existsSync(osmFile)) {
    const b = bbox.map(v => v.toFixed(6)).join(',');
    const q = `[out:json][timeout:180];(
      way["highway"](${b});way["building"](${b});relation["building"](${b});way["building:part"](${b});
      way["natural"](${b});relation["natural"](${b});way["landuse"](${b});relation["landuse"](${b});
      way["leisure"](${b});relation["leisure"](${b});way["railway"](${b});way["man_made"](${b});
      way["place"](${b});way["amenity"](${b});node["natural"="tree"](${b});node["highway"](${b});node["place"](${b});
    );out body geom;`;
    console.log('OSM: scarico', b);
    const r = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'User-Agent': 'beamng-map-builder/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`Overpass ${r.status}: ${text.slice(0, 300)}`);
    const parsed = JSON.parse(text);
    if (parsed.remark || !parsed.elements?.length) throw new Error('Overpass: risposta incompleta ' + parsed.remark);
    fs.writeFileSync(osmFile, text);
  }

  const barrierFile = path.join(dir, 'barriers.json');
  if (!fs.existsSync(barrierFile)) {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'beamng-map-builder/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(`[out:json][timeout:60];(nwr["barrier"](${bbox.map(v => v.toFixed(6)).join(',')}););out tags geom;`) });
    const text = await r.text(); if (!r.ok || JSON.parse(text).remark) throw new Error('Overpass, barriere: ' + r.status); fs.writeFileSync(barrierFile, text);
  }
  const demFile = path.join(dir, 'dem.tif');
  if (!fs.existsSync(demFile)) {
    const u = corners.map(([la, lo]) => utm32(la, lo));
    const g = (f, i, pad) => f(...u.map(c => c[i])) + pad;
    const E0 = Math.floor(g(Math.min, 0, -100) / 10) * 10, E1 = Math.ceil(g(Math.max, 0, 100) / 10) * 10;
    const N0 = Math.floor(g(Math.min, 1, -100) / 10) * 10, N1 = Math.ceil(g(Math.max, 1, 100) / 10) * 10;
    const url = 'http://tinitaly.pi.ingv.it/TINItaly_1_1/wcs?service=WCS&version=1.0.0&request=GetCoverage'
      + `&coverage=${cfg.demCoverage ?? 'TINItaly_1_1:tinitaly_dem'}&crs=EPSG:32632&bbox=${E0},${N0},${E1},${N1}&resx=10&resy=10&format=GeoTIFF`;
    console.log('DEM: scarico', url);
    const r = await fetch(url);
    const buf = Buffer.from(await r.arrayBuffer());
    if (!['II', 'MM'].includes(buf.toString('latin1', 0, 2))) throw new Error('DEM: ' + buf.toString('utf8', 0, 600));
    fs.writeFileSync(demFile, buf);
  }
  return { osmFile, demFile };
}

if (process.argv[1]?.endsWith('download.mjs')) {
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  console.log(await download(cfg, path.join('data', cfg.level)));
}
