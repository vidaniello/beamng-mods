// Elenco e download delle foto Mapillary (CC BY-SA 4.0). Il token dell'utente sta in data/mapillary_token.txt e non viene mai stampato.
import fs from 'node:fs';
import path from 'node:path';
import { localProjection } from './geo.mjs';

const FIELDS = 'id,captured_at,geometry,computed_geometry,compass_angle,computed_compass_angle,computed_altitude,computed_rotation,camera_type,camera_parameters,width,height,creator,sequence,sfm_cluster';
const token = () => { const f = 'data/mapillary_token.txt'; if (!fs.existsSync(f)) throw new Error('manca ' + f); const s = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim(), t = (/^TOKEN\s*=\s*(\S+)/m.exec(s)?.[1] ?? s).replace(/^["']|["']$/g, ''); if (!/^MLY\|\S+$/.test(t)) throw new Error(`il contenuto di ${f} non sembra un Client Token (deve iniziare con "MLY|")`); return t; };
async function api(url, tries = 4) {
  for (let i = 0; ; i++) try {
    const r = await fetch('https://graph.mapillary.com/' + url, { headers: { Authorization: 'OAuth ' + token() }, signal: AbortSignal.timeout(40000) }), j = await r.json();
    if (!r.ok) { const e = new Error(`Mapillary ${r.status}: ${j.error?.message}`); e.fatal = r.status === 401 || j.error?.code === 190; throw e; } return j;
  } catch (e) { if (e.fatal || i >= tries - 1) throw e; await new Promise(k => setTimeout(k, 1500 * (i + 1))); }
}
const pool = async (jobs, n, fn) => { const q = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift(), q); })); };

export async function listImages(cfg, dir) {
  const f = path.join(dir, 'mapillary.json'); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const { forward, inverse } = localProjection(cfg.center), h = cfg.size / 2, [s, w] = inverse(-h, -h), [n, e] = inverse(h, h), S = 0.005, jobs = [], out = new Map();
  for (let la = s; la < n; la += S) for (let lo = w; lo < e; lo += S) jobs.push([lo, la, Math.min(lo + S, e), Math.min(la + S, n)]);
  await pool(jobs, 6, async (b, q) => {
    const j = await api(`images?limit=2000&fields=${FIELDS}&bbox=${b.map(v => v.toFixed(6)).join(',')}`);
    if (j.data.length >= 2000) { const [a, c, d, g] = b, x = (a + d) / 2, y = (c + g) / 2; q.push([a, c, x, y], [x, c, d, y], [a, y, x, g], [x, y, d, g]); return; }
    for (const i of j.data) out.set(i.id, i);
  });
  const a = [...out.values()].map(i => { const g = (i.computed_geometry ?? i.geometry).coordinates; return { ...i, xy: forward(g[1], g[0]), raw: forward(i.geometry.coordinates[1], i.geometry.coordinates[0]) }; });
  fs.writeFileSync(f, JSON.stringify(a)); return a;
}

// Oggetti localizzati (lampioni, pali, semafori, paletti, panchine...) e cartelli
export async function listFeatures(cfg, dir) {
  const f = path.join(dir, 'features.json'); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const { forward, inverse } = localProjection(cfg.center), h = cfg.size / 2, [s, w] = inverse(-h, -h), [n, e] = inverse(h, h), S = 0.005, jobs = [], out = new Map();
  for (let la = s; la < n; la += S) for (let lo = w; lo < e; lo += S) jobs.push([lo, la, Math.min(lo + S, e), Math.min(la + S, n)]);
  await pool(jobs, 6, async (b, q) => {
    const j = await api(`map_features?limit=2000&fields=id,object_value,object_type,geometry,aligned_direction,images&bbox=${b.map(v => v.toFixed(6)).join(',')}`);
    if (j.data.length >= 2000) { const [a, c, d, g] = b, x = (a + d) / 2, y = (c + g) / 2; q.push([a, c, x, y], [x, c, d, y], [a, y, x, g], [x, y, d, g]); return; }
    for (const i of j.data) out.set(i.id, i);
  });
  const a = [...out.values()].map(i => ({ id: i.id, v: i.object_value, dir: i.aligned_direction, imgs: (i.images?.data ?? []).map(q => q.id), xy: forward(i.geometry.coordinates[1], i.geometry.coordinates[0]) }));
  fs.writeFileSync(f, JSON.stringify(a)); return a;
}

// Contorni degli elementi riconosciuti in ogni foto (geometria grezza, tile vettoriale in base64)
export async function downloadDetections(list, dir) {
  const d = path.join(dir, 'detections'); fs.mkdirSync(d, { recursive: true }); const todo = list.filter(i => !fs.existsSync(path.join(d, i.id + '.json'))); let bad = 0, err = '';
  await pool(todo, 8, async i => { try { const j = await api(`${i.id}/detections?fields=value,geometry&limit=2000`); fs.writeFileSync(path.join(d, i.id + '.json'), JSON.stringify(j.data.map(q => [q.value, q.geometry]))); } catch (e) { bad++; err = String(e.message); } });
  return { scaricate: todo.length - bad, fallite: bad, err };
}

export async function originals(ids, d) { let n = 0; await pool(ids.filter(i => !fs.existsSync(path.join(d, i + '.jpg'))), 4, async i => { const j = await api(i + '?fields=thumb_original_url'), r = await fetch(j.thumb_original_url, { signal: AbortSignal.timeout(90000) }), b = Buffer.from(await r.arrayBuffer()); if (b[0] === 0xff) { fs.writeFileSync(path.join(d, i + '.jpg'), b); n++; } }); return { originali: n }; }

export async function downloadImages(list, dir, size = 2048) {
  const d = path.join(dir, 'mapillary'); fs.mkdirSync(d, { recursive: true }); const todo = list.filter(i => !fs.existsSync(path.join(d, i.id + '.jpg'))); let bad = 0;
  await pool(todo, 6, async i => { try { const j = await api(`${i.id}?fields=thumb_${size}_url`), r = await fetch(j[`thumb_${size}_url`], { signal: AbortSignal.timeout(60000) }), b = Buffer.from(await r.arrayBuffer()); if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('non e\' un JPEG'); fs.writeFileSync(path.join(d, i.id + '.jpg'), b); } catch { bad++; } });
  return { scaricate: todo.length - bad, fallite: bad, presenti: list.length - todo.length };
}

if (process.argv[1]?.endsWith('mapillary.mjs')) {
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), a = await listImages(cfg, path.join('data', cfg.level)), s = {};
  console.log('foto nella mappa', a.length); for (const i of a) (s[i.sequence] ??= []).push(i);
  for (const l of Object.values(s).sort((p, q) => q.length - p.length)) { const X = l.map(p => p.xy[0]), Y = l.map(p => p.xy[1]); console.log(l.length, new Date(l[0].captured_at).toISOString().slice(0, 10), l[0].camera_type, `${l[0].width}x${l[0].height}`, l[0].creator?.username, 'pose', l.filter(p => p.computed_rotation).length, 'cluster', new Set(l.map(p => p.sfm_cluster?.id)).size, 'x', Math.min(...X) | 0, Math.max(...X) | 0, 'y', Math.min(...Y) | 0, Math.max(...Y) | 0); }
}
