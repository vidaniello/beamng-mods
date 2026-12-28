// Linee e fermate degli autobus da OpenStreetMap (relazioni route=bus, nodi di fermata) nella finestra della mappa.
//   node src/linee_bus.mjs config/portici_viva.json   ->  data/<livello>/bus_osm.json
import fs from 'node:fs';
import path from 'node:path';
import { carica } from './comune.mjs';

const C = carica(process.argv[2]), F = C.cfg.finestra, fuori = path.join('data', C.L, 'bus_osm.json');
if (!fs.existsSync(fuori) || process.argv.includes('--di-nuovo')) {
  const a = C.inverse(F[0], F[1]), b = C.inverse(F[2], F[3]), box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map(v => v.toFixed(6)).join(',');
  const q = `[out:json][timeout:90];relation["route"~"^(bus|trolleybus)$"](${box});out geom(${box});(node["highway"="bus_stop"](${box});node["public_transport"="platform"]["bus"="yes"](${box}););out body;`;
  for (let t = 0; t < 3; t++) {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'beamng-map-builder/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(100000) }).catch(e => ({ ok: false, status: e.message }));
    if (r.ok) { const j = await r.json(); fs.mkdirSync(path.dirname(fuori), { recursive: true }); fs.writeFileSync(fuori, JSON.stringify(j)); break; }
    console.log('riprovo', r.status); await new Promise(k => setTimeout(k, 10000 * (t + 1)));
  }
}
const E = JSON.parse(fs.readFileSync(fuori, 'utf8')).elements, dentro = p => p[0] > F[0] && p[0] < F[2] && p[1] > F[1] && p[1] < F[3];
const linee = E.filter(e => e.type === 'relation').map(e => { let l = 0; for (const m of e.members) if (m.type === 'way' && m.geometry) { const P = m.geometry.filter(Boolean).map(g => C.forward(g.lat, g.lon)); for (let i = 1; i < P.length; i++) if (dentro(P[i]) && dentro(P[i - 1])) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); } return { id: e.id, ref: e.tags.ref, op: e.tags.operator ?? e.tags.network, nome: e.tags.name, km: +(l / 1000).toFixed(2), vie: e.members.filter(m => m.type === 'way').length, fermate: e.members.filter(m => m.type === 'node').length }; });
console.table(linee.sort((a, b) => b.km - a.km)); const S = E.filter(e => e.type === 'node'); console.log('fermate', S.length, S.slice(0, 6).map(s => JSON.stringify(s.tags)));
