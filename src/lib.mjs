// Utilita' senza dipendenze: PNG, ZIP, GeoTIFF, geometria 2D, rasterizzazione, Collada.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export function hash(n) { // 0..1 deterministico
  n = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
export function write(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); }

// ---- PNG ----
export function png(w, h, channels, data, depth = 8) {
  const type = { 1: 0, 3: 2, 4: 6 }[channels], stride = w * channels * depth / 8;
  const raw = Buffer.alloc((stride + 1) * h), src = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  for (let y = 0; y < h; y++) src.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (name, body) => {
    const b = Buffer.alloc(body.length + 12);
    b.writeUInt32BE(body.length, 0); b.write(name, 4, 'latin1'); body.copy(b, 8);
    b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + body.length)), 8 + body.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = depth; head[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---- ZIP (deflate) ----
export function zipDir(dir, out) {
  const files = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } };
  walk(dir);
  const parts = [], central = [], t = new Date(); let off = 0; // data vera: con una data fissa il gioco crede che i file non siano cambiati e riusa la cache
  for (const f of files.sort()) {
    const name = Buffer.from(path.relative(dir, f).split(path.sep).join('/')), data = fs.readFileSync(f), z = zlib.deflateRawSync(data, { level: 6 });
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); common.writeUInt16LE(8, 4); common.writeUInt16LE(t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, 6); common.writeUInt16LE((t.getFullYear() - 1980) << 9 | (t.getMonth() + 1) << 5 | t.getDate(), 8);
    common.writeUInt32LE(zlib.crc32(data), 10); common.writeUInt32LE(z.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, z]);
    const c = Buffer.alloc(16); c.writeUInt32LE(off, 12);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, c.subarray(2), name]));
    parts.push(local); off += local.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  write(out, Buffer.concat([...parts, cd, end]));
  return files.length;
}

// ---- GeoTIFF float32 non compresso ----
export function readTiff(file) {
  const b = fs.readFileSync(file), be = b.toString('latin1', 0, 2) === 'MM';
  const u16 = o => be ? b.readUInt16BE(o) : b.readUInt16LE(o), u32 = o => be ? b.readUInt32BE(o) : b.readUInt32LE(o);
  const f32 = o => be ? b.readFloatBE(o) : b.readFloatLE(o), f64 = o => be ? b.readDoubleBE(o) : b.readDoubleLE(o);
  const tags = {}, ifd = u32(4);
  for (let i = 0; i < u16(ifd); i++) {
    const p = ifd + 2 + i * 12, type = u16(p + 2), n = u32(p + 4), size = { 2: 1, 3: 2, 4: 4, 5: 8, 12: 8 }[type] ?? 1;
    const at = n * size > 4 ? u32(p + 8) : p + 8;
    tags[u16(p)] = type === 2 ? b.toString('latin1', at, at + n)
      : Array.from({ length: n }, (_, k) => type === 3 ? u16(at + k * 2) : type === 4 ? u32(at + k * 4) : type === 12 ? f64(at + k * 8) : 0);
  }
  if (tags[259]?.[0] > 1 || tags[258][0] !== 32 || tags[339][0] !== 3) throw new Error('GeoTIFF: formato non previsto');
  const w = tags[256][0], h = tags[257][0], data = new Float32Array(w * h);
  const tw = tags[322]?.[0] ?? w, th = tags[323]?.[0] ?? tags[278][0], offs = tags[324] ?? tags[273], across = Math.ceil(w / tw);
  offs.forEach((o, i) => {
    const x0 = (i % across) * tw, y0 = Math.floor(i / across) * th;
    for (let y = 0; y < th && y0 + y < h; y++) for (let x = 0; x < tw && x0 + x < w; x++) data[(y0 + y) * w + x0 + x] = f32(o + (y * tw + x) * 4);
  });
  let sx, sy, ox, oy;
  if (tags[34264]) { const m = tags[34264]; sx = m[0]; sy = -m[5]; ox = m[3]; oy = m[7]; }
  else { [sx, sy] = tags[33550]; ox = tags[33922][3]; oy = tags[33922][4]; }
  return { w, h, data, sx, sy, ox, oy, nodata: parseFloat(tags[42113] ?? 'NaN') };
}

// ---- Geometria ----
export const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
export function inside(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
export function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l, 0, 1) : 0;
  return [Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy), t];
}
export function segHit(a, b, c, d) { // parametri t (su ab) e u (su cd)
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u, sin: Math.abs(k) / (Math.hypot(rx, ry) * Math.hypot(sx, sy)) } : null;
}
export class Grid { // indice spaziale di segmenti
  constructor(cell = 20) { this.c = cell; this.m = new Map(); }
  add(a, b, item, pad = 0) {
    const c = this.c;
    for (let y = Math.floor((Math.min(a[1], b[1]) - pad) / c); y <= Math.floor((Math.max(a[1], b[1]) + pad) / c); y++)
      for (let x = Math.floor((Math.min(a[0], b[0]) - pad) / c); x <= Math.floor((Math.max(a[0], b[0]) + pad) / c); x++) {
        const k = x * 100003 + y; let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(item);
      }
  }
  near(a, b = a, pad = 0) {
    const s = new Set(), c = this.c;
    for (let y = Math.floor((Math.min(a[1], b[1]) - pad) / c); y <= Math.floor((Math.max(a[1], b[1]) + pad) / c); y++)
      for (let x = Math.floor((Math.min(a[0], b[0]) - pad) / c); x <= Math.floor((Math.max(a[0], b[0]) + pad) / c); x++)
        for (const i of this.m.get(x * 100003 + y) ?? []) s.add(i);
    return s;
  }
}

// Riempie poligoni (regola pari-dispari, quindi i buchi funzionano) su griglia size x size, origine -half.
export function fillPoly(rings, size, half, cb) {
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  for (let iy = Math.max(0, Math.ceil(y0 + half)); iy <= Math.min(size - 1, Math.floor(y1 + half)); iy++) {
    const y = iy - half + 1e-6, xs = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if ((r[i][1] > y) !== (r[j][1] > y)) xs.push((r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let ix = Math.max(0, Math.ceil(xs[k] + half)); ix <= Math.min(size - 1, Math.floor(xs[k + 1] + half)); ix++) cb(iy * size + ix, ix, iy);
  }
}

// Triangolazione ear clipping con buchi collegati da ponti. Restituisce { pts, tris } (antiorario).
export function triangulate(outer, holes = []) {
  let poly = area(outer) < 0 ? [...outer].reverse() : [...outer];
  const hs = holes.map(h => area(h) > 0 ? [...h].reverse() : [...h]).sort((a, b) => Math.max(...b.map(p => p[0])) - Math.max(...a.map(p => p[0])));
  for (const h of hs) {
    let hi = 0; h.forEach((p, i) => { if (p[0] > h[hi][0]) hi = i; });
    const cand = poly.map((p, i) => [Math.hypot(p[0] - h[hi][0], p[1] - h[hi][1]), i]).sort((a, b) => a[0] - b[0]);
    const clear = i => {
      for (const r of [poly, ...hs]) for (let a = 0; a < r.length; a++) {
        const p = r[a], q = r[(a + 1) % r.length], hit = segHit(h[hi], poly[i], p, q);
        if (hit && hit.t > 1e-6 && hit.t < 1 - 1e-6) return false;
      }
      return true;
    };
    const pi = (cand.find(c => clear(c[1])) ?? cand[0])[1];
    poly = [...poly.slice(0, pi + 1), ...h.slice(hi), ...h.slice(0, hi + 1), ...poly.slice(pi)];
  }
  const idx = poly.map((_, i) => i), tris = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0, i = 0;
  while (idx.length > 3 && guard < idx.length) {
    const n = idx.length, ia = idx[(i + n - 1) % n], ib = idx[i % n], ic = idx[(i + 1) % n], a = poly[ia], b = poly[ib], c = poly[ic], k = cr(a, b, c);
    let ear = k > 1e-9;
    if (ear) for (const j of idx) {
      const p = poly[j];
      if (p === a || p === b || p === c || (p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue;
      if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) { ear = false; break; }
    }
    if (ear || Math.abs(k) <= 1e-9) { if (ear) tris.push([ia, ib, ic]); idx.splice(i % n, 1); guard = 0; i = i % n; }
    else { i = (i + 1) % n; guard++; }
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return { pts: poly, tris };
}

// ---- Mesh multi-materiale -> Collada ----
export class Mesh {
  constructor() { this.g = new Map(); }
  get empty() { return this.g.size === 0; }
  part(mat) { let g = this.g.get(mat); if (g && g.v.length > 180000) { this.g.set(`${mat}|${this.g.size}`, g); g = null; } if (!g) this.g.set(mat, g = { v: [], n: [], t: [], i: [] }); return g; }
  // quad antiorario visto da fuori; uv corrispondenti
  quad(mat, p, uv, two = false) {
    const g = this.part(mat), a = p[0], b = p[1], c = p[2], o = p[3];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = o[0] - a[0], vy = o[1] - a[1], vz = o[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    for (const s of two ? [1, -1] : [1]) {
      const k = g.v.length / 3;
      for (const q of [a, b, c, o]) { g.v.push(q[0], q[1], q[2]); g.n.push(s * nx / l, s * ny / l, s * nz / l); }
      for (const t of uv) g.t.push(t[0], t[1]);
      s > 0 ? g.i.push(k, k + 1, k + 2, k, k + 2, k + 3) : g.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
  }
  tris(mat, pts, tris, normal, uv) {
    const g = this.part(mat), k = g.v.length / 3;
    for (const p of pts) { g.v.push(...p); g.n.push(...normal); g.t.push(...uv(p)); }
    for (const t of tris) g.i.push(k + t[0], k + t[1], k + t[2]);
  }
  raw(mat, v, n, t, i) { let g = this.part(mat); if (g.v.length && g.v.length + v.length > 190000) { this.g.set(`${mat}|${this.g.size}`, g); this.g.set(mat, g = { v: [], n: [], t: [], i: [] }); } const k = g.v.length / 3; for (const x of v) g.v.push(x); for (const x of n) g.n.push(x); for (const x of t) g.t.push(x); for (const x of i) g.i.push(x + k); }
  dae(px = 2, dec = 3) { return Mesh.livelli([[this, px]], dec); } // px = dimensione minima a schermo (pixel) sotto cui la mesh sparisce
  // livelli = [[mesh, px], ...] dal piu' vicino al piu' lontano; con piu' livelli, sotto l'ultimo non si disegna niente
  static livelli(list, dec = 3) {
    const f = (a, d) => { const k = 10 ** d, o = new Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.round(a[i] * k) / k; return o.join(' '); }, geo = [], nodes = [], mats = new Set();
    list.forEach(([mesh, px], lv) => { [...mesh.g.keys()].forEach((key, k) => {
      const m = key.split('|')[0], { v, n, t, i } = mesh.g.get(key), id = list.length > 1 ? `m${lv}_${k}` : `m${k}`, c = v.length / 3, nm = list.length > 1 ? `parte${lv}x${k}_a${px}` : `part${k}_a${px}`; mats.add(m);
      const src = (s, a, st, names, d) => `<source id="${id}-${s}"><float_array id="${id}-${s}-a" count="${a.length}">${f(a, d)}</float_array><technique_common><accessor source="#${id}-${s}-a" count="${c}" stride="${st}">${names.map(x => `<param name="${x}" type="float"/>`).join('')}</accessor></technique_common></source>`;
      geo.push(`<geometry id="${id}" name="${id}"><mesh>${src('p', v, 3, ['X', 'Y', 'Z'], dec)}${src('n', n, 3, ['X', 'Y', 'Z'], 3)}${src('t', t, 2, ['S', 'T'], dec > 2 ? 4 : 3)}<vertices id="${id}-v"><input semantic="POSITION" source="#${id}-p"/></vertices>`
        + `<triangles material="${m}" count="${i.length / 3}"><input semantic="VERTEX" source="#${id}-v" offset="0"/><input semantic="NORMAL" source="#${id}-n" offset="0"/><input semantic="TEXCOORD" source="#${id}-t" offset="0" set="0"/><p>${i.join(' ')}</p></triangles></mesh></geometry>`);
      nodes.push(`<node id="n${id}" name="${nm}" type="NODE"><instance_geometry url="#${id}"><bind_material><technique_common><instance_material symbol="${m}" target="#${m}"><bind_vertex_input semantic="UVMap" input_semantic="TEXCOORD" input_set="0"/></instance_material></technique_common></bind_material></instance_geometry></node>`);
    }); });
    const M = [...mats], fine = list.length > 1 ? `<node id="nulldetail${list.at(-1)[1] - 1}" name="nulldetail${list.at(-1)[1] - 1}" type="NODE"/>` : '';
    return `<?xml version="1.0" encoding="utf-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>beamng-maps</authoring_tool></contributor><created>2026-01-01T00:00:00</created><modified>2026-01-01T00:00:00</modified><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>`
      + `<library_effects>${M.map(m => `<effect id="${m}-fx"><profile_COMMON><technique sid="common"><lambert><diffuse><color>0.8 0.8 0.8 1</color></diffuse></lambert></technique></profile_COMMON></effect>`).join('')}</library_effects>`
      + `<library_materials>${M.map(m => `<material id="${m}" name="${m}"><instance_effect url="#${m}-fx"/></material>`).join('')}</library_materials>`
      + `<library_geometries>\n${geo.join('\n')}\n</library_geometries><library_visual_scenes><visual_scene id="Scene" name="Scene"><node id="base00" name="base00" type="NODE"><node id="start01" name="start01" type="NODE">${nodes.join('')}</node>${fine}</node></visual_scene></library_visual_scenes><scene><instance_visual_scene url="#Scene"/></scene></COLLADA>\n`;
  }
}
