// Rete stradale e ferroviaria: larghezze, quote, ponti, sottopassi, decal.
import { clamp, Grid, segDist, segHit, smooth } from './lib.mjs';

const WIDTH = {
  motorway: 8.5, motorway_link: 5, primary: 9, secondary: 8, tertiary: 7, tertiary_link: 5, unclassified: 6, residential: 6,
  living_street: 5, service: 4, track: 3.2, pedestrian: 5, construction: 5,
};
const PEDONALI = new Set(['footway', 'path', 'cycleway', 'steps']);
const DRIV = { motorway: 1, motorway_link: 1, primary: 1, secondary: 1, tertiary: 1, tertiary_link: 1, unclassified: 0.9, residential: 0.8, living_street: 0.5, service: 0.3, track: 0.2 };

function surfaceOf(t) {
  const s = t.surface ?? '';
  if (/sett|cobble/.test(s)) return 'sett';
  if (/paving|metal|wood|plastic/.test(s) || (!s && t.highway === 'pedestrian')) return 'paving';
  if (/ground|dirt|gravel|compacted|unpaved|grass/.test(s) || (!s && t.highway === 'track')) return 'dirt';
  return 'asphalt';
}

export function buildRoads(els, half, sample, buildings, ponte = null, sezioni = null) { // ponte(x, y) = quota vera dell'impalcato, se nota
  const ways = [], paths = [], nodes = new Map(); // id nodo -> punto condiviso
  const inMap = p => Math.abs(p[0]) < half - 3 && Math.abs(p[1]) < half - 3;
  let extra = -1;
  for (const e of els) {
    const t = e.tags ?? {};
    if (e.type !== 'way') continue;
    const rail = /^(rail|narrow_gauge)$/.test(t.railway ?? '');
    if (PEDONALI.has(t.highway) && t.tunnel !== 'yes' && !t.bridge) { paths.push({ pts: e.xy, steps: t.highway === 'steps', surface: surfaceOf(t) }); continue; }
    if (!(rail && !t.tunnel) && !(t.highway in WIDTH) || t.area === 'yes') continue;
    const lanes = +t.lanes || 0;
    let w = rail ? 3.4 : parseFloat(t.width) || (lanes ? Math.max(lanes * (t.highway === 'motorway' ? 3.6 : 3.1) + 0.6, 4) : WIDTH[t.highway]);
    if (!rail && !lanes && !t.width && t.oneway === 'yes' && /primary|secondary|tertiary|unclass|resid/.test(t.highway)) w = Math.max(4, w - 1.5);
    const oneway = t.oneway === 'yes' || t.oneway === '-1' || /^motorway/.test(t.highway) || t.junction === 'roundabout';
    // spezza ai bordi della mappa e infittisce ogni ~6 m
    let cur = [];
    const flush = () => {
      if (cur.length > 1) ways.push({
        id: e.id, kind: rail ? 'rail' : t.highway, name: t.name ?? '', width: w, rail, oneway, reverse: t.oneway === '-1', lanes,
        surface: surfaceOf(t), layer: +t.layer || (t.bridge ? 1 : t.tunnel === 'yes' ? -1 : 0), bridge: !!t.bridge, passage: t.tunnel === 'building_passage',
        tunnel: t.tunnel === 'yes', drivability: DRIV[t.highway] ?? -1, pts: cur, access: t.access,
      });
      cur = [];
    };
    for (let i = 0; i < e.xy.length; i++) {
      const p = e.xy[i];
      if (!inMap(p)) { flush(); continue; }
      let n = nodes.get(e.nodes[i]);
      if (!n) nodes.set(e.nodes[i], n = { x: p[0], y: p[1], id: e.nodes[i], nb: [] });
      if (cur.length) {
        const a = cur.at(-1), d = Math.hypot(n.x - a.x, n.y - a.y), k = Math.ceil(d / 6);
        if (d < 0.05) continue;
        for (let j = 1; j < k; j++) cur.push({ x: a.x + (n.x - a.x) * j / k, y: a.y + (n.y - a.y) * j / k, id: extra--, nb: [] });
      }
      cur.push(n);
    }
    flush();
  }

  // Larghezza limitata dagli edifici vicini (vicoli).
  const bg = new Grid(20);
  for (const b of buildings) for (const r of b.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) bg.add(r[j], r[i], { a: r[j], b: r[i], id: b.id });
  { // i palazzi OSM a volte coprono la strada: spinta laterale dai muri, attenuata sulle vie principali e smussata lungo il percorso
    const ids = new Map(), info = new Map(); let mossi = 0, mx = 0; for (const w of ways) w.pts.forEach((p, i) => { const q = info.get(p) ?? { x: p.x, y: p.y, k: 1, nb: [] }; if (/^(motorway|motorway_link|trunk|primary|secondary|tertiary)$/.test(w.kind)) q.k = Math.min(q.k, .25); if (w.rail || w.bridge || w.tunnel || w.passage || /^motorway/.test(w.kind)) q.k = 0; if (i) { q.nb.push(w.pts[i - 1]); info.get(w.pts[i - 1]).nb.push(p); } info.set(p, q); });
    // distanza con segno dal muro piu' vicino e direzione verso l'esterno
    const wall = (x, y, R) => { const L = []; for (const s of bg.near([x, y], [x, y], R)) { const [d, t] = segDist(x, y, s.a, s.b); if (d > R) continue; const cx = s.a[0] + (s.b[0] - s.a[0]) * t, cy = s.a[1] + (s.b[1] - s.a[1]) * t, l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1, n = [(s.b[1] - s.a[1]) / l, -(s.b[0] - s.a[0]) / l], out = (x - cx) * n[0] + (y - cy) * n[1] >= 0; L.push({ d: out ? d : -d, n, id: s.id }); } return L; };
    for (let it = 0; it < 60; it++) {
      const push = new Map(); for (const w of ways) { if (w.rail || w.bridge || w.tunnel || w.passage || /^motorway/.test(w.kind)) continue; const need = Math.min(w.width / 2, 1.75) + .15; for (let i = 1; i < w.pts.length; i++) { const a = w.pts[i - 1], b = w.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, lat = [-(b.y - a.y) / l, (b.x - a.x) / l]; for (const t of [0, .33, .67]) { const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; let P = 0, n = 0, best = new Map(); for (const h of wall(x, y, 2.6)) { const o = best.get(h.id); if (!o || Math.abs(h.d) < Math.abs(o.d)) best.set(h.id, h); } for (const h of best.values()) { if (h.d >= need || h.d < -2.4) continue; const c = h.n[0] * lat[0] + h.n[1] * lat[1]; if (Math.abs(c) < .5) continue; P += Math.sign(c) * (need - h.d) * Math.abs(c); n++; } if (!n) continue; P /= n; for (const [p, k] of [[a, 1 - t], [b, t]]) { const q = push.get(p) ?? [0, 0, 0]; q[0] += lat[0] * P * k; q[1] += lat[1] * P * k; q[2] += k; push.set(p, q); } } } }
      for (const [p, q] of push) { const o = info.get(p); if (!o.k || q[2] < .01) continue; p.x += q[0] / q[2] * .4 * o.k; p.y += q[1] / q[2] * .4 * o.k; }
      for (const [p, o] of info) { if (!o.k) continue; let dx = 0, dy = 0; for (const n of o.nb) { const m = info.get(n); dx += n.x - m.x; dy += n.y - m.y; } const c = o.nb.length || 1; let ex = p.x - o.x, ey = p.y - o.y; ex += (dx / c - ex) * .12; ey += (dy / c - ey) * .12; const l = Math.hypot(ex, ey), lim = 3 * Math.sqrt(o.k); if (l > lim) { ex *= lim / l; ey *= lim / l; } p.x = o.x + ex; p.y = o.y + ey; }
    }
    for (const [p, o] of info) { const l = Math.hypot(p.x - o.x, p.y - o.y); if (l > .3) mossi++; mx = Math.max(mx, l); } buildRoads.info = `punti spostati ${mossi}, al massimo ${mx.toFixed(1)} m`;
  }
  // Sezioni misurate (src/sezioni.mjs): l'asse va a meta' tra i due cordoli, la larghezza comprende le corsie di sosta (w.pl a sinistra, w.pr a destra)
  if (sezioni) { let n = 0; const sp = new Map(), og = new Grid(20), W0 = new Map(ways.map(w => [w, w.width])); for (const w of ways) for (let i = 1; i < w.pts.length; i++) og.add([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], { w, a: w.pts[i - 1], b: w.pts[i], d: (w.pts[i].x - w.pts[i - 1].x), e: (w.pts[i].y - w.pts[i - 1].y) }, 4);
    // vicino a ponti, sottopassi e ferrovie la strada resta com'era; accanto a una strada parallela non si va oltre il suo bordo
    const intorno = (w, p, u) => { let q = 1, L = 99, R = 99; for (const s of og.near([p.x - 30, p.y - 30], [p.x + 30, p.y + 30])) { if (s.w === w) continue; const [d, t] = segDist(p.x, p.y, [s.a.x, s.a.y], [s.b.x, s.b.y]); if (s.w.layer !== w.layer || s.w.bridge || s.w.tunnel || s.w.rail) q = Math.min(q, clamp((d - W0.get(s.w) / 2 - 7) / 14, 0, 1)); if (d > 16) continue; const l = Math.hypot(s.d, s.e) || 1, cos = Math.abs(s.d * u[0] + s.e * u[1]) / l; if (cos < .8 || s.a === p || s.b === p) continue; const o = -(s.a.x + s.d * t - p.x) * u[1] + (s.a.y + s.e * t - p.y) * u[0], b = Math.abs(o) - W0.get(s.w) / 2 - .4; if (Math.abs(o) < 1.2) continue; if (o > 0) L = Math.min(L, b); else R = Math.min(R, b); } return [q, L, R]; }; for (const w of ways) { const z = sezioni[`${w.id}_${w.pts[0].id}`]; if (!z || w.rail || w.bridge || w.tunnel) continue; n++; const P = w.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y)); const k = z.L / (cum.at(-1) || 1), at = (a, s) => { const S = z.s; if (s <= S[0]) return a[0]; for (let i = 1; i < S.length; i++) if (s <= S[i]) return a[i - 1] + (a[i] - a[i - 1]) * (s - S[i - 1]) / (S[i] - S[i - 1]); return a.at(-1); }, vicino = (a, s) => { let b = 0; z.s.forEach((v, i) => { if (Math.abs(v - s) < Math.abs(z.s[b] - s)) b = i; }); return a[b]; }, liscio = a => a.map((_, i) => { let m = 0, c = 0; for (let j = Math.max(0, i - 3); j <= Math.min(a.length - 1, i + 3); j++) { m += a[j]; c++; } return m / c; });
      // attorno alle piazze approvate (sezioni._ferme: x, y) resta la strada di prima
      const quanto = P.map(p => { let t = 1; for (const [x, y] of sezioni._ferme ?? []) t = Math.min(t, clamp((Math.hypot(p.x - x, p.y - y) - 62) / 34, 0, 1)); return t; }), w0 = w.width / 2, giro = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return intorno(w, p, [(b.x - a.x) / d, (b.y - a.y) / d]); }); giro.forEach((g, i) => { quanto[i] = Math.min(quanto[i], g[0]); }); const mix = (a, k) => a.map((v, i) => { const x = w0 + (v - w0) * quanto[i]; return giro[i][k] < 98 ? Math.max(Math.min(w0, x), Math.min(x, giro[i][k])) : x; });
      if (quanto.every(t => t === 0)) continue; const l = liscio(mix(liscio(cum.map(s => at(z.l, s * k))), 1)), r = liscio(mix(liscio(cum.map(s => at(z.r, s * k))), 2)); w.wm = l.map((v, i) => v + r[i]); w.pl = cum.map((s, i) => quanto[i] < .95 || giro[i][1] < l[i] + .3 ? 0 : vicino(z.pl, s * k)); w.pr = cum.map((s, i) => quanto[i] < .95 || giro[i][2] < r[i] + .3 ? 0 : vicino(z.pr, s * k)); w.width = [...w.wm].sort((a, b) => a - b)[Math.floor(w.wm.length * .7)];
      P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.y - a.y) || 1, c = clamp((l[i] - r[i]) / 2, -2.5, 2.5); if (!sp.has(p)) sp.set(p, []); sp.get(p).push([-(b.y - a.y) / d, (b.x - a.x) / d, c]); }); }
    for (const [p, L] of sp) { // spostamento d con d . n = c per ogni strada che passa dal punto (minimi quadrati, un po' smorzati)
      let a = .15, b = 0, d = .15, e = 0, f = 0; for (const [x, y, c] of L) { a += x * x; b += x * y; d += y * y; e += x * c; f += y * c; } const D = a * d - b * b; p.x += (d * e - b * f) / D; p.y += (a * f - b * e) / D; } buildRoads.sezioni = n; }
  for (const w of ways) {
    const crossed = new Set();
    for (let i = 1; i < w.pts.length; i++) {
      const a = [w.pts[i - 1].x, w.pts[i - 1].y], b = [w.pts[i].x, w.pts[i].y];
      for (const s of bg.near(a, b)) if (segHit(a, b, s.a, s.b)) crossed.add(s.id);
    }
    const lim = w.pts.map((p, i) => {
      let d = (w.wm?.[i] ?? w.width) / 2;
      if (!w.bridge && !w.rail && !/^motorway/.test(w.kind)) for (const s of bg.near([p.x, p.y], [p.x, p.y], 6)) if (!crossed.has(s.id)) d = Math.min(d, segDist(p.x, p.y, s.a, s.b)[0] - 0.25);
      return clamp(2 * d, Math.min(2.5, w.width), w.wm?.[i] ?? w.width);
    });
    w.w = lim.map((_, i) => { let m = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(lim.length - 1, i + 2); j++) { m += lim[j]; k++; } return Math.min(m / k, lim[i] + 0.6); });
  }

  // Quote: adattamento al terreno + levigatura su grafo + vincoli agli incroci a livelli sfalsati.
  const all = new Set();
  for (const w of ways) w.pts.forEach((p, i) => {
    if (!all.has(p)) { all.add(p); p.dem = p.z = Math.max(0.6, sample(p.x, p.y)); p.free = true; }
    if (!w.bridge) p.aTerra = true; p.capi = (p.capi ?? 0) + (i > 0 && i < w.pts.length - 1 ? 2 : 1);
    if (i) { p.nb.push(w.pts[i - 1]); w.pts[i - 1].nb.push(p); }
  });
  // sospeso: tutte le strade che passano dal punto sono ponti (giunto fra due viadotti, o viadotto tagliato dal bordo della mappa)
  const bordo = p => Math.abs(p.x) > half - 12 || Math.abs(p.y) > half - 12; for (const p of all) p.free = !p.aTerra && (p.capi > 1 || bordo(p));
  const pg = new Grid(20); for (const w of ways) if (w.bridge) for (let i = 1; i < w.pts.length; i++) pg.add([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], { w, a: w.pts[i - 1], b: w.pts[i] }, 8);
  const sotto = (w, p) => { for (const s of pg.near([p.x, p.y])) if (s.w.layer > w.layer && segDist(p.x, p.y, [s.a.x, s.a.y], [s.b.x, s.b.y])[0] < (s.w.width + w.width) / 2 + 1) return true; return false; };
  buildRoads.ponti = 0; if (ponte) for (const w of ways) if (w.bridge) { const vq = w.pts.map(p => ponte(p.x, p.y)), vs = vq.filter((z, i) => z !== null && z > w.pts[i].dem + 1.5).sort((a, b) => a - b), vm = vs[vs.length >> 1]; w.pts.forEach((p, i) => { // la quota misurata vale piu' della rampa stimata; i valori lontani dalla mediana del ponte sono tetti di palazzi
    if (!p.free || sotto(w, p)) return; /* sotto un altro viadotto il LiDAR vede quello di sopra */ const z = vq[i]; if (z !== null && z > p.dem + 1.5 && z < p.dem + 40 && Math.abs(z - vm) < 5 + Math.max(...[0, w.pts.length - 1].map(e => Math.hypot(w.pts[e].x - p.x, w.pts[e].y - p.y))) * .06) { p.dem = p.z = z; p.free = false; p.mis = 1; buildRoads.ponti++; }
  }); }
  // un viadotto non fa una conca stretta: dove il LiDAR ha preso il suolo accanto alla rampa, si riporta la quota a quella dei due lati (chiusura su 50 m)
  buildRoads.conche = 0; if (ponte) for (const w of ways) if (w.bridge && /^(motorway|trunk|primary)/.test(w.kind)) { const s = [0]; w.pts.forEach((p, i) => { if (i) s.push(s[i - 1] + Math.hypot(p.x - w.pts[i - 1].x, p.y - w.pts[i - 1].y)); }); const Q = w.pts.map((p, i) => [s[i], p]).filter(q => q[1].mis); if (Q.length < 6 || Q.at(-1)[0] - Q[0][0] < 100) continue; const V = Q.map(([d, p]) => [d, p.z]); for (let d = 10; d <= 110; d += 10) { V.push([Q[0][0] - d, Q[0][1].z], [Q.at(-1)[0] + d, Q.at(-1)[1].z]); } const D = V.map(([d]) => V.reduce((m, v) => Math.abs(v[0] - d) <= 50 ? Math.max(m, v[1]) : m, -1e9)), E = Q.map(([d]) => V.reduce((m, v, j) => Math.abs(v[0] - d) <= 50 ? Math.min(m, D[j]) : m, 1e9)); Q.forEach(([, p], i) => { if (E[i] > p.z + .6) { p.dem = p.z = E[i]; buildRoads.conche++; } }); }
  // rampa che si affianca al viadotto dello stesso livello: stessa quota dove le carreggiate si toccano, e pendenza limitata prima e dopo
  buildRoads.affianca = 0; if (ponte) for (const w of ways) if (w.bridge && /_link$/.test(w.kind)) { let n = 0; w.pts.forEach((p, i) => { const o = w.pts[i ? i - 1 : 1], l1 = Math.hypot(p.x - o.x, p.y - o.y) || 1; let b = null; for (const s of pg.near([p.x, p.y])) { if (s.w === w || s.w.layer !== w.layer || /_link$/.test(s.w.kind)) continue; const [d, t] = segDist(p.x, p.y, [s.a.x, s.a.y], [s.b.x, s.b.y]), l2 = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1; if (d > (s.w.width + w.width) / 2 - .5 || Math.abs((p.x - o.x) * (s.b.x - s.a.x) + (p.y - o.y) * (s.b.y - s.a.y)) / l1 / l2 < .84) continue; const z = s.a.z + (s.b.z - s.a.z) * t; if (!b || d < b[0]) b = [d, z]; } if (b && Math.abs(b[1] - p.z) > .3 && Math.abs(b[1] - p.z) < 9) { p.dem = p.z = b[1]; n++; } }); if (n) { buildRoads.affianca += n; for (const dir of [1, -1]) for (let k = 1; k < w.pts.length; k++) { const i = dir > 0 ? k : w.pts.length - 1 - k, p = w.pts[i], o = w.pts[i - dir], m = o.z - .08 * Math.hypot(p.x - o.x, p.y - o.y); if (p.z < m) p.dem = p.z = m; } } }
  buildRoads.rilevati = 0; if (ponte) { // rampe e rilevati: il LiDAR del suolo li cancella; si segue la superficie a partire dai ponti finche' e' continua
    const di = new Map(); for (const w of ways) if (!w.tunnel && !w.passage) for (const p of w.pts) if (!di.has(p)) di.set(p, w); const Q = [...all].filter(p => p.mis);
    for (const w of ways) if (w.bridge) for (const p of [w.pts[0], w.pts.at(-1)]) if (!p.mis) { const z = ponte(p.x, p.y), v = w.pts.find(q => q.mis); if (z !== null && v && z > p.dem + 1.2 && Math.abs(z - v.z) < 3 && !sotto(w, p)) { p.dem = p.z = z; p.free = false; p.mis = 1; Q.push(p); } }
    for (let h = 0; h < Q.length; h++) { const p = Q[h]; for (const q of p.nb) { if (q.mis || !di.has(q)) continue; const w = di.get(q); if (w.tunnel || sotto(w, q)) continue; const z = ponte(q.x, q.y); if (z === null || z < q.dem + 1.1 || Math.abs(z - p.z) > .09 * Math.hypot(p.x - q.x, p.y - q.y) + .35) continue; q.dem = q.z = z; q.free = false; q.mis = 1; buildRoads.rilevati++; Q.push(q); } }
  }
  const sg = new Grid(20), cross = [];
  ways.forEach((w, wi) => { for (let i = 1; i < w.pts.length; i++) sg.add([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], { wi, i }); });
  const seen = new Set();
  for (const list of sg.m.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    let s = list[a], r = list[b]; if (s.wi === r.wi) continue;
    let U = ways[s.wi], L = ways[r.wi]; if (U.layer === L.layer) continue;
    if (U.layer < L.layer) { [s, r] = [r, s];[U, L] = [L, U]; }
    const key = `${s.wi},${s.i},${r.wi},${r.i}`; if (seen.has(key)) continue; seen.add(key);
    const u0 = U.pts[s.i - 1], u1 = U.pts[s.i], l0 = L.pts[r.i - 1], l1 = L.pts[r.i];
    if (u0 === l0 || u0 === l1 || u1 === l0 || u1 === l1) continue;
    const h = segHit([u0.x, u0.y], [u1.x, u1.y], [l0.x, l0.y], [l1.x, l1.y]);
    if (h) cross.push({ U, L, ui: s.i, t: h.t, u: h.u, u0, u1, l0, l1, sin: h.sin, down: L.tunnel ? 0.8 : U.bridge && !L.rail ? 0.4 : 0.5, gap: u0.mis && u1.mis ? clamp(u0.z + (u1.z - u0.z) * h.t - l0.z - (l1.z - l0.z) * h.u, 4.3, L.rail ? 6 : 5.6) : L.rail ? 6 : 5.6 });
  }
  // Corsie dello stesso livello che si sovrappongono (svincoli, immissioni, controviali): stessa quota, altrimenti resta un gradino in carreggiata
  const salda = []; ways.forEach((w, wi) => { if (!w.rail && !w.tunnel) w.pts.forEach((p, i) => { for (const { wi: k, i: j } of sg.near([p.x, p.y], [p.x, p.y], 12)) { const L = ways[k]; if (k === wi || L.rail || L.tunnel || L.layer !== w.layer) continue; const a = L.pts[j - 1], b = L.pts[j]; if (a === p || b === p) continue; { const o = w.pts[i ? i - 1 : 1], l1 = Math.hypot(p.x - o.x, p.y - o.y) || 1, l2 = Math.hypot(b.x - a.x, b.y - a.y) || 1; if (Math.abs((p.x - o.x) * (b.x - a.x) + (p.y - o.y) * (b.y - a.y)) / l1 / l2 < .84) continue; } const [d, t] = segDist(p.x, p.y, [a.x, a.y], [b.x, b.y]); if (d < (w.w[i] + L.w[j]) / 2 + .4 && Math.abs(a.dem + (b.dem - a.dem) * t - p.dem) < 1.8) salda.push([p, a, b, t]); } }); }); buildRoads.salda = salda.length;
  const list = [...all], back = list.toReversed(), edges = [];
  const MAXG = w => w.rail ? 0.05 : w.kind === 'motorway' ? 0.06 : /primary|secondary|motorway_link/.test(w.kind) ? 0.1 : w.kind === 'tertiary' ? 0.13 : 0.18;
  for (const w of ways) for (let i = 1; i < w.pts.length; i++) { const a = w.pts[i - 1], b = w.pts[i]; edges.push({ a, b, m: MAXG(w) * Math.hypot(a.x - b.x, a.y - b.y) }); }
  const FLOOR = 0.7; // il mare e' a quota 0: nessuna strada sotto, altrimenti si allaga
  // Rampe: dall'incrocio la quota richiesta si propaga lungo la rete con pendenza regolare.
  const adj = new Map(); for (const e of edges) for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) { let l = adj.get(p); if (!l) adj.set(p, l = []); l.push([q, e.m * 0.75]); }
  const ramp = (starts, z, dir) => { // dir -1: abbassa, +1: alza
    const best = new Map(starts.map(p => [p, z])), queue = [...starts];
    while (queue.length) {
      const p = queue.shift(), v = best.get(p);
      if (dir * (v - p.dem) <= 0) continue; // qui la rampa ha gia' raggiunto il terreno
      for (const [q, m] of adj.get(p)) { const w = v - dir * m; if (!best.has(q) || dir * (w - best.get(q)) > 0) { best.set(q, w); queue.push(q); } }
    }
    return best;
  };
  const relax = (n, full) => { for (let it = 0; it < n; it++) {
    for (const p of it & 1 ? list : back) {
      if (!p.nb.length) continue;
      let s = 0; for (const q of p.nb) s += q.z;
      const wd = p.free ? 0 : p.mis ? 0.3 : 0.045;
      p.z = (s / p.nb.length + wd * p.dem) / (1 + wd);
    }
    if (full) for (const c of cross) {
      const gap = (c.u0.z * (1 - c.t) + c.u1.z * c.t) - (c.l0.z * (1 - c.u) + c.l1.z * c.u), d = c.gap - gap;
      if (d <= 0) continue;
      c.u0.z += d * (1 - c.down); c.u1.z += d * (1 - c.down); c.l0.z = Math.max(FLOOR, c.l0.z - d * c.down); c.l1.z = Math.max(FLOOR, c.l1.z - d * c.down);
    }
    for (const [p, a, b, t] of salda) { const d = a.z + (b.z - a.z) * t - p.z; p.z += d * .4; a.z -= d * .4 * (1 - t); b.z -= d * .4 * t; }
    // pendenza massima: allunga le rampe invece di lasciare un gradino all'incrocio
    for (let q = 0; q < edges.length; q++) {
      const e = edges[it & 1 ? q : edges.length - 1 - q], d = e.b.z - e.a.z, o = Math.abs(d) - e.m;
      if (o > 0) { const s = Math.sign(d) * o / 2; e.a.z += s; e.b.z -= s; }
    }
  } };
  relax(250, false);
  const lift = new Map(), dig = new Map();
  for (const c of cross) {
    const zu = c.u0.z * (1 - c.t) + c.u1.z * c.t, zl = c.l0.z * (1 - c.u) + c.l1.z * c.u, d = c.gap + 0.1 - (zu - zl); if (d <= 0) continue;
    const L = Math.max(FLOOR, zl - d * c.down), U = L + c.gap + 0.1;
    for (const [p, z] of ramp([c.l0, c.l1], L, -1)) dig.set(p, Math.min(dig.get(p) ?? 1e9, z));
    for (const [p, z] of ramp([c.u0, c.u1], U, 1)) lift.set(p, Math.max(lift.get(p) ?? -1e9, z));
  }
  for (const p of list) { const a = dig.get(p), b = lift.get(p), g = p.dem; if (a < g) p.dem = a; if (b > g) p.dem = a < g ? (a + b) / 2 : b; p.z = p.dem; }
  relax(900, true);
  // Corsie affiancate a quote diverse (rampa accanto all'autostrada): ognuna si ferma a meta' strada, senza salire sull'altra
  // autostrade e viali che sfiorano un palazzo: carreggiata piu' stretta in quel punto
  { const eg = new Grid(20); for (const b of buildings) for (const r of b.rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; eg.add(p, q, [p, q]); }); for (const w of ways) if (/^(motorway|trunk|primary|secondary)/.test(w.kind) && !w.bridge && !w.tunnel) { const lim = w.pts.map((p, i) => { let d = 1e9; for (const [a, b] of eg.near([p.x - 8, p.y - 8], [p.x + 8, p.y + 8])) d = Math.min(d, segDist(p.x, p.y, a, b)[0]); return d * 2 - .5 < w.w[i] ? Math.max(w.w[i] * .66, d * 2 - .5) : w.w[i]; }); w.w = lim.map((v, i) => Math.min(v, (lim[i - 1] ?? v) + .8, (lim[i + 1] ?? v) + .8)); } }
  buildRoads.strette = 0; ways.forEach((w, wi) => { if (w.rail) return; const lim = w.pts.map((p, i) => { let m = w.w[i]; for (const { wi: k, i: j } of sg.near([p.x, p.y], [p.x, p.y], 14)) { const L = ways[k]; if (k === wi || L.rail) continue; const a = L.pts[j - 1], b = L.pts[j]; if (a === p || b === p) continue; const [d, t] = segDist(p.x, p.y, [a.x, a.y], [b.x, b.y]), dz = Math.abs(a.z + (b.z - a.z) * t - p.z), o = w.pts[i ? i - 1 : 1], l1 = Math.hypot(p.x - o.x, p.y - o.y) || 1, l2 = Math.hypot(b.x - a.x, b.y - a.y) || 1; if (dz < .3 || dz > 4.2 || d > (w.w[i] + L.w[j]) / 2 + .8 || Math.abs((p.x - o.x) * (b.x - a.x) + (p.y - o.y) * (b.y - a.y)) / l1 / l2 < .8) continue; m = Math.min(m, Math.max(2.8, 2 * (d * w.width / (w.width + L.width) - .5))); } return m; }); lim.forEach((m, i) => { if (m < w.w[i] - .05) buildRoads.strette++; }); w.w = lim.map((_, i) => Math.min(lim[i] + .5, (lim[Math.max(0, i - 1)] + lim[i] + lim[Math.min(lim.length - 1, i + 1)]) / 3)); });
  // Tratti in impalcato: ponti interi, oppure solo sopra la strada inferiore.
  for (const w of ways) w.deck = w.pts.map((p, i) => w.bridge && (i > 0 && i < w.pts.length - 1 || !p.aTerra && (p.capi > 1 || bordo(p))));
  for (const c of cross) {
    const reach = (c.L.width / 2 + 2.5) / Math.max(0.35, c.sin) + 1.5;
    const cx = c.u0.x + (c.u1.x - c.u0.x) * c.t, cy = c.u0.y + (c.u1.y - c.u0.y) * c.t;
    c.U.pts.forEach((p, i) => { if (Math.hypot(p.x - cx, p.y - cy) < reach) c.U.deck[i] = true; });
    c.U.deck[c.ui] = c.U.deck[c.ui - 1] = true;
  }
  // Vale per ogni strada che sta sopra la carreggiata di una piu' bassa, anche se si innesta li' vicino.
  for (const w of ways) w.pts.forEach((p, i) => {
    if (w.deck[i]) return;
    for (const { wi, i: k } of sg.near([p.x, p.y], [p.x, p.y], 14)) {
      const L = ways[wi]; if (L === w) continue;
      const a = L.pts[k - 1], b = L.pts[k], [d, t] = segDist(p.x, p.y, [a.x, a.y], [b.x, b.y]);
      if (d < L.w[k] / 2 + 2.5 && a.z + (b.z - a.z) * t < p.z - 2.5) { w.deck[i] = true; return; }
    }
  });
  return { ways, paths, cross };
}

// Adatta il terreno alle strade (non sotto gli impalcati).
export function conform(ways, H, size, half) {
  const tail = 6, core = new Float32Array(size * size), cz = new Float32Array(size * size), tw = new Float32Array(size * size), tz = new Float32Array(size * size);
  const low = new Float32Array(size * size).fill(1e6); // dove due strade a quote diverse si sovrappongono vince la piu' bassa
  const cap = new Float32Array(size * size).fill(1e6); // quota massima del terreno sotto gli impalcati
  for (const pass of [0, 1]) for (const w of ways) for (let i = 1; i < w.pts.length; i++) {
    const su = w.deck[i] && w.deck[i - 1], misto = !su && (w.deck[i] || w.deck[i - 1]); if (su && pass) continue;
    const a = w.pts[i - 1], b = w.pts[i], hw = Math.max(w.w[i], w.w[i - 1]) / 2 + 0.9, R = pass ? hw + tail : hw + (su || misto ? 1.2 : 0);
    const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x) - R + half)), x1 = Math.min(size - 1, Math.floor(Math.max(a.x, b.x) + R + half));
    const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y) - R + half)), y1 = Math.min(size - 1, Math.floor(Math.max(a.y, b.y) + R + half));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const [d, t] = segDist(x - half, y - half, [a.x, a.y], [b.x, b.y]); if (d > R) continue;
      const z = a.z + (b.z - a.z) * t, k = y * size + x;
      if (!pass) { if (su || misto) cap[k] = Math.min(cap[k], z - (su ? 0.12 : 0.02)); if (!su && d <= hw && z < low[k]) low[k] = z; else if (su && z - 0.12 < low[k]) low[k] = z - 0.12; continue; }
      if (z > low[k] + 1.2 || misto && (w.deck[i] ? t : 1 - t) > 0.6) continue; // la spalla del ponte finisce prima del vuoto
      if (d <= hw) { const q = (1.02 - d / hw) ** 2; core[k] += q; cz[k] += q * z; }
      else { const q = (1 - (d - hw) / tail) ** 2; tz[k] += q * z; tw[k] += q; }
    }
  }
  for (let k = 0; k < H.length; k++) {
    if (core[k] > 0) H[k] = cz[k] / core[k];
    else if (tw[k] > 0) { const m = Math.min(1, tw[k]); H[k] = H[k] * (1 - m) + tz[k] / tw[k] * m; }
    if (H[k] > cap[k]) H[k] = Math.max(0.5, cap[k]);
  }
  conform.cap = cap; return core;
}

// Tratti a terra che dopo l'adattamento restano per aria (una strada piu' bassa si e' presa il terreno): diventano impalcato, con muro di sostegno.
export function sospesi(ways, ground) {
  let n = 0; for (const w of ways) if (!w.tunnel) for (let i = 1; i < w.pts.length; i++) {
    if (w.deck[i] && w.deck[i - 1]) continue; const a = w.pts[i - 1], b = w.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < .05 || w.deck[i] || w.deck[i - 1]) continue; const nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l, hw = Math.max(.6, w.w[i] / 2 - (/^(motorway|trunk|primary|secondary)/.test(w.kind) ? .1 : .5)); let v = 0;
    for (const t of [0, .25, .5, .75, 1]) for (const o of [-hw, 0, hw]) v = Math.max(v, a.z + (b.z - a.z) * t - ground(a.x + (b.x - a.x) * t + nx * o, a.y + (b.y - a.y) * t + ny * o));
    if (v > .9) { w.deck[i] = w.deck[i - 1] = true; n++; }
  }
  return n;
}

// Tra carreggiata e palazzi il suolo sta alla quota della via (marciapiedi, piazze): il modello a 10 m li' sbaglia anche di 2 m.
export function pave(ways, H, core, size, half) {
  const N = size * size, d = new Float32Array(N).fill(1e6), z = new Float32Array(N), no = new Uint8Array(N);
  for (const w of ways) if (w.rail || w.tunnel || /motorway|trunk/.test(w.kind)) for (let i = 1; i < w.pts.length; i++) { const a = w.pts[i - 1], b = w.pts[i], R = w.width / 2 + 1; for (let y = Math.max(0, Math.ceil(Math.min(a.y, b.y) - R + half)); y <= Math.min(size - 1, Math.max(a.y, b.y) + R + half); y++) for (let x = Math.max(0, Math.ceil(Math.min(a.x, b.x) - R + half)); x <= Math.min(size - 1, Math.max(a.x, b.x) + R + half); x++) if (segDist(x - half, y - half, [a.x, a.y], [b.x, b.y])[0] <= R) no[y * size + x] = 1; }
  for (let k = 0; k < N; k++) if (core[k] > 0) { d[k] = 0; z[k] = H[k]; }
  const s = Math.SQRT2, tr = (k, q, c) => { if (d[q] + c < d[k]) { d[k] = d[q] + c; z[k] = z[q]; no[k] = no[q]; } };
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) { const k = y * size + x; if (d[k]) { tr(k, k - 1, 1); tr(k, k - size, 1); tr(k, k - size - 1, s); tr(k, k - size + 1, s); } }
  for (let y = size - 2; y > 0; y--) for (let x = size - 2; x > 0; x--) { const k = y * size + x; if (d[k]) { tr(k, k + 1, 1); tr(k, k + size, 1); tr(k, k + size + 1, s); tr(k, k + size - 1, s); } }
  const L = []; for (let k = 0; k < N; k++) if (d[k] > 0 && d[k] < 14 && !no[k] && H[k] > 0.4) { const m = 1 - smooth((d[k] - 5) / 9); L.push(k); H[k] = Math.max(0.5, H[k] * (1 - m) + z[k] * m); }
  for (let r = 0; r < 4; r++) for (const k of L) H[k] = Math.max(0.5, (H[k] * 2 + H[k - 1] + H[k + 1] + H[k - size] + H[k + size]) / 6); // raccorda le zone tra due strade
  if (conform.cap?.length === N) for (let k = 0; k < N; k++) if (H[k] > conform.cap[k]) H[k] = Math.max(0.5, conform.cap[k]);
}

// Impalcati: superficie, fianchi, intradosso, parapetti, piloni.
export function deckMeshes(ways, meshAt, ground) {
  let count = 0;
  const deg = new Map(); // incroci: niente parapetti, chiuderebbero la strada che si innesta
  for (const w of ways) if (!w.rail) w.pts.forEach((p, i) => deg.set(p, (deg.get(p) ?? 0) + (i && i < w.pts.length - 1 ? 2 : 1)));
  const J = [...deg].filter(e => e[1] > 2).map(e => e[0]);
  for (const w of ways) {
    let i = 0;
    while (i < w.pts.length) {
      if (!w.deck[i]) { i++; continue; }
      let j = i; while (j + 1 < w.pts.length && w.deck[j + 1]) j++;
      const from = Math.max(0, i - 1), to = Math.min(w.pts.length - 1, j + 1), P = w.pts.slice(from, to + 1); i = j + 1;
      if (P.length < 2) continue;
      count++;
      const { mesh, ox, oy } = meshAt(P[P.length >> 1].x, P[P.length >> 1].y);
      const hw = w.width / 2 + (w.rail ? 0.8 : 0.9); let s = 0;
      const sec = P.map((p, k) => {
        const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
        if (k) s += Math.hypot(p.x - P[k - 1].x, p.y - P[k - 1].y);
        const at = (o, z) => [p.x + nx * o - ox, p.y + ny * o - oy, p.z + z];
        return { p, s, at };
      });
      const top = w.rail ? 'pt_concrete' : 'pt_deck';
      for (let k = 1; k < sec.length; k++) {
        const A = sec[k - 1], B = sec[k], strip = (m, o0, z0, o1, z1) => mesh.quad(m, [A.at(o0, z0), A.at(o1, z1), B.at(o1, z1), B.at(o0, z0)],
          [[0, A.s / 4], [Math.hypot(o1 - o0, z1 - z0) / 4, A.s / 4], [Math.hypot(o1 - o0, z1 - z0) / 4, B.s / 4], [0, B.s / 4]]);
        strip(top, hw, 0.02, -hw, 0.02);
        strip('pt_concrete', -hw, -0.8, hw, -0.8);
        const mx = (A.p.x + B.p.x) / 2, my = (A.p.y + B.p.y) / 2, mz = (A.p.z + B.p.z) / 2;
        const rail = !J.some(j => Math.abs(j.z - mz) < 2 && Math.hypot(j.x - mx, j.y - my) < 8);
        for (const g of [1, -1]) {
          const o = g * hw, q = g * (hw - 0.25), f = (m, a, b, c, d) => g > 0 ? strip(m, a, b, c, d) : strip(m, c, d, a, b);
          const ga = ground(A.p.x + (A.at(o, 0)[0] + ox - A.p.x) * 1.08, A.p.y + (A.at(o, 0)[1] + oy - A.p.y) * 1.08), gb = ground(B.p.x + (B.at(o, 0)[0] + ox - B.p.x) * 1.08, B.p.y + (B.at(o, 0)[1] + oy - B.p.y) * 1.08), va = A.p.z - ga, vb = B.p.z - gb;
          if (!w.bridge && Math.max(va, vb) > .8 && Math.max(va, vb) < 9 && !nearLower(ways, w, { x: mx, y: my }, mz)) { const q = [A.at(o, -va - .6), A.at(o, -.8), B.at(o, -.8), B.at(o, -vb - .6)], uv = [[(va + .6) / 4, A.s / 4], [.2, A.s / 4], [.2, B.s / 4], [(vb + .6) / 4, B.s / 4]]; if (g > 0) mesh.quad('pt_concrete', q, uv); else mesh.quad('pt_concrete', q.toReversed(), uv.toReversed()); }
          f('pt_concrete', o, -0.8, o, rail ? 0.95 : 0.02); if (!rail) continue;
          f('pt_concrete', o, 0.95, q, 0.95);
          f('pt_concrete', q, 0.95, q, 0.02);
        }
      }
      if (w.bridge && s > 45) for (let q = 22; q < s - 12; q += 24) { // piloni dei viadotti
        const c = sec.find(v => v.s >= q), g = ground(c.p.x, c.p.y);
        if (c.p.z - g < 3 || nearLower(ways, w, c.p)) continue;
        const r = 0.8, x = c.p.x - ox, y = c.p.y - oy, z0 = g - 1, z1 = c.p.z - 0.8;
        for (let a = 0; a < 8; a++) {
          const t0 = a * Math.PI / 4, t1 = t0 + Math.PI / 4;
          mesh.quad('pt_concrete', [[x + r * Math.cos(t0), y + r * Math.sin(t0), z0], [x + r * Math.cos(t1), y + r * Math.sin(t1), z0], [x + r * Math.cos(t1), y + r * Math.sin(t1), z1], [x + r * Math.cos(t0), y + r * Math.sin(t0), z1]], [[a / 4, z0 / 4], [(a + 1) / 4, z0 / 4], [(a + 1) / 4, z1 / 4], [a / 4, z1 / 4]]);
        }
      }
    }
  }
  return count;
}
function nearLower(ways, self, p, z = null) { // z: conta anche una strada dello stesso livello, se passa davvero piu' in basso
  if (z !== null) { nearLower.g ??= new Map(); let G = nearLower.g.get(ways); if (!G) { nearLower.g.set(ways, G = new Grid(20)); for (const w of ways) for (let i = 1; i < w.pts.length; i++) G.add([w.pts[i - 1].x, w.pts[i - 1].y], [w.pts[i].x, w.pts[i].y], { w, a: w.pts[i - 1], b: w.pts[i] }, 8); } for (const s of G.near([p.x, p.y])) if (s.w !== self && Math.min(s.a.z, s.b.z) < z - 2.2 && segDist(p.x, p.y, [s.a.x, s.a.y], [s.b.x, s.b.y])[0] < s.w.width / 2 + self.width / 2 - .4) return true; return false; }
  for (const w of ways) if (w !== self && w.layer < self.layer) for (const q of w.pts) if (Math.abs(q.x - p.x) < 9 && Math.abs(q.y - p.y) < 9 && Math.hypot(q.x - p.x, q.y - p.y) < w.width / 2 + 4) return true;
  return false;
}

const r3 = v => +v.toFixed(3);
// Percorso del traffico: a meta' tra le corsie di sosta; alle estremita' torna sull'asse, per unirsi alle altre strade
function percorso(w) {
  const P = w.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y)); const L = cum.at(-1); let nodes = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = clamp(Math.min(cum[i], L - cum[i]) / 9, 0, 1), o = ((w.pr[i] ?? 0) - (w.pl[i] ?? 0)) / 2 * t; return [r3(p.x - (b.y - a.y) / l * o), r3(p.y + (b.x - a.x) / l * o), r3(p.z), r3(Math.max(2.6, w.w[i] - (w.pl[i] + w.pr[i]) - .1))]; });
  nodes = nodes.filter((n, i) => i === 0 || i === nodes.length - 1 || P[i].id > 0 || i % 2 === 0); if (w.reverse) nodes.reverse(); const m = [...nodes.map(n => n[3])].sort((a, b) => a - b)[nodes.length >> 1]; return { nodes, lanes: w.oneway ? (m > 5.6 ? 2 : 1) : 2, vel: r3((/primary|secondary/.test(w.kind) ? 45 : /tertiary/.test(w.kind) ? 38 : m < 3.4 ? 22 : 30) / 3.6) };
}
export function decalRoads(ways, els, foto = false, nav = false) {
  decalRoads.len = foto ? 10.24 : 8; decalRoads.cls = w => { if (!foto) return ''; const m = w.w.reduce((a, b) => a + b, 0) / w.w.length; return m < 4.9 ? '_n' : m < 7 ? '_m' : '_l'; };
  const out = [], use = new Map();
  for (const w of ways) if (!w.rail) for (const p of [w.pts[0], w.pts.at(-1)]) use.set(p, 0);
  for (const w of ways) if (!w.rail) w.pts.forEach((p, i) => use.set(p, (use.get(p) ?? 0) + (i && i < w.pts.length - 1 ? 2 : 1)));
  const wAt = new Map(); for (const w of ways) if (!w.rail) for (const p of w.pts) wAt.set(p, Math.max(wAt.get(p) ?? 0, w.width));
  const base = (name, material, o) => ({ class: 'DecalRoad', name, position: o.nodes[0].slice(0, 3), improvedSpline: true, smoothness: 0.3, detail: 0.34, distanceFade: [1200, 200], ...o, material });
  ways.forEach((w, k) => {
    // toglie i punti superflui sui tratti dritti
    const keep = w.pts.map((_, i) => i === 0 || i === w.pts.length - 1), P = w.pts;
    for (let i = 1, last = 0; i < P.length - 1; i++) {
      const a = P[last], b = P[i + 1], [d, t] = segDist(P[i].x, P[i].y, [a.x, a.y], [b.x, b.y]);
      if (P[i].id > 0 || d > 0.04 || Math.abs(a.z + (b.z - a.z) * t - P[i].z) > 0.06 || Math.abs(w.w[i] - w.w[last]) > 0.12 || Math.hypot(b.x - a.x, b.y - a.y) > 24) { keep[i] = true; last = i; }
    }
    let nodes = P.map((p, i) => [r3(p.x), r3(p.y), r3(p.z), r3(w.w[i])]).filter((_, i) => keep[i]);
    if (w.reverse) nodes.reverse();
    const deck = w.deck.some(Boolean), private_ = /private|no/.test(w.access ?? '');
    if (w.rail) { out.push(base(`rail_${w.id}_${k}`, 'pt_rail', { nodes: nodes.map(n => [n[0], n[1], n[2], 3.4]), textureLength: 4.8, renderPriority: 9, drivability: -1, overObjects: deck })); return; }
    const V = w.wm && nav ? percorso(w) : null, lanes = V ? V.lanes : w.lanes || (w.oneway ? (w.width > 6.2 ? 2 : 1) : 2);
    if (V) out.push(base(`nav_${w.id}_${k}`, 'road_invisible', { nodes: V.nodes, textureLength: 10, renderPriority: 10, distanceFade: [1, 1], drivability: w.drivability, autoJunction: !deck, overObjects: deck, oneWay: w.oneway, gatedRoad: private_, speedLimit: V.vel, autoLanes: false, lanesLeft: w.oneway ? 0 : 1, lanesRight: w.oneway ? lanes : 1 }));
    out.push(base(`road_${w.id}_${k}`, 'pt_road_' + w.surface + decalRoads.cls(w), {
      nodes, textureLength: decalRoads.len, renderPriority: 10, drivability: V ? -1 : w.drivability, autoJunction: !deck && !w.tunnel, overObjects: deck, oneWay: w.oneway, gatedRoad: private_,
      ...(w.oneway ? { autoLanes: false, lanesLeft: 0, lanesRight: lanes } : { autoLanes: true }),
    }));
    // segnaletica orizzontale: si ferma prima degli incroci
    if (w.surface !== 'asphalt' || !/motorway|primary|secondary|tertiary|unclassified|residential/.test(w.kind)) return;
    let run = [];
    const emit = () => {
      if (run.length > 1) {
        const c = run.map(([p, ww]) => [r3(p.x), r3(p.y), r3(p.z), ww]), len = Math.hypot(c.at(-1)[0] - c[0][0], c.at(-1)[1] - c[0][1]);
        if (len > 8) {
          const opt = { textureLength: 8, renderPriority: 5, drivability: -1, overObjects: deck, decalBias: 0.002, distanceFade: [300, 60] };
          if (!w.oneway ? Math.min(...c.map(n => n[3])) > 5.4 : lanes > 1) out.push(base(`line_${w.id}_${out.length}`, 'pt_line_dash', { nodes: c.map(n => [n[0], n[1], n[2], 0.3]), ...opt }));
          if (/motorway|secondary|primary/.test(w.kind)) for (const s of [1, -1]) {
            const e = c.map((n, i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = s * (n[3] / 2 - 0.35); return [r3(n[0] - (b[1] - a[1]) / l * o), r3(n[1] + (b[0] - a[0]) / l * o), n[2], 0.3]; });
            out.push(base(`edge_${w.id}_${out.length}`, 'pt_line_solid', { nodes: e, ...opt }));
          }
        }
      }
      run = [];
    };
    const J = P.filter(p => use.get(p) > 2), sposta = (p, i, o) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: p.x - (b.y - a.y) / l * o, y: p.y + (b.x - a.x) / l * o, z: p.z }; }, libero = p => !J.some(j => Math.hypot(j.x - p.x, j.y - p.y) < wAt.get(j) / 2 + 3);
    P.forEach((p, i) => { libero(p) ? run.push([w.wm ? sposta(p, i, (w.pr[i] - w.pl[i]) / 2) : p, w.wm ? w.w[i] - w.pl[i] - w.pr[i] : w.w[i]]) : emit(); });
    emit(); if (w.wm && /primary|secondary|tertiary/.test(w.kind)) for (const [g, q] of [[1, 'pl'], [-1, 'pr']]) { let c = []; const fine = () => { if (c.length > 2) out.push(base(`sosta_${w.id}_${out.length}`, 'pt_line_solid', { nodes: c, textureLength: 8, renderPriority: 5, drivability: -1, overObjects: deck, decalBias: .002, distanceFade: [200, 50] })); c = []; }; P.forEach((p, i) => { if (!w[q][i] || !libero(p)) return fine(); const s = sposta(p, i, g * (w.w[i] / 2 - w[q][i])); c.push([r3(s.x), r3(s.y), r3(s.z), .14]); }); fine(); }
  });
  // strisce pedonali
  const zebra = new Set(els.filter(e => e.type === 'node' && e.tags?.highway === 'crossing' && !/unmarked|no/.test((e.tags.crossing ?? '') + (e.tags['crossing:markings'] ?? ''))).map(e => e.id));
  const dipinte = new Set(els.filter(e => e.type === 'node' && e.tags?.['crossing:markings'] === 'zebra').map(e => e.id)); // sul basolato solo se OSM dice che ci sono
  let z = 0;
  for (const w of ways) if (!w.rail) w.pts.forEach((p, i) => {
    if ((w.surface !== 'asphalt' && !dipinte.has(p.id)) || !zebra.delete(p.id)) return;
    const a = w.pts[Math.max(0, i - 1)], b = w.pts[Math.min(w.pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / l * 1.5, dy = (b.y - a.y) / l * 1.5;
    const ww = Math.max(2.5, Math.round((w.w[i] - 0.4) * 2) / 2);
    out.push(base(`zebra_${z++}`, 'pt_zebra', { nodes: [[r3(p.x - dx), r3(p.y - dy), r3(p.z), ww], [r3(p.x + dx), r3(p.y + dy), r3(p.z), ww]], textureLength: 3, renderPriority: 4, drivability: -1, decalBias: 0.003, distanceFade: [300, 60] }));
  });
  return out;
}
