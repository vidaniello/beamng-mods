// Lettore minimo di File Geodatabase ESRI (v10): tabelle, attributi e geometrie poligonali.
import fs from 'node:fs';
import path from 'node:path';

export function readTable(dir, num) {
  const base = path.join(dir, 'a' + num.toString(16).padStart(8, '0')), b = fs.readFileSync(base + '.gdbtable'), x = fs.readFileSync(base + '.gdbtablx');
  let p = Number(b.readBigInt64LE(32)); const geomFlags = b.readUInt32LE(p + 8), n = b.readInt16LE(p + 12); p += 14;
  const vu = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c & 128); return r; };
  const vi = () => { let c = b[p++]; const neg = c & 64; let r = c & 63, m = 64; while (c & 128) { c = b[p++]; r += (c & 127) * m; m *= 128; } return neg ? -r : r; };
  const str = () => { const l = b[p++], s = b.toString('utf16le', p, p + l * 2); p += l * 2; return s; };
  const fields = [];
  for (let i = 0; i < n; i++) {
    const f = { name: str(), alias: str(), type: b[p++] }; let flag;
    if (f.type === 4) { p += 4; flag = b[p++]; const l = vu(); if (flag & 4) p += l; }
    else if (f.type === 7) {
      p++; flag = b[p++]; const l = b.readInt16LE(p); p += 2; f.srs = b.toString('utf16le', p, p + l); p += l;
      const k = b[p++], M = k & 2, Z = k & 4, d = () => { const v = b.readDoubleLE(p); p += 8; return v; };
      f.ox = d(); f.oy = d(); f.s = d(); if (M) { d(); d(); } if (Z) { f.oz = d(); f.sz = d(); } d(); if (M) d(); if (Z) d();
      p += 32; if (geomFlags >>> 31) p += 16; if ((geomFlags >>> 30) & 1) p += 16;
      p++; p += 4 + 8 * b.readInt32LE(p);
    }
    else if ([6, 8, 10, 11, 12].includes(f.type)) { p++; flag = b[p++]; if (f.type === 6) flag = 0; }
    else { p++; flag = b[p++]; const l = b[p++]; if (flag & 4) p += l; }
    f.nullable = flag & 1; fields.push(f);
  }
  const nn = fields.filter(f => f.nullable).length, sz = x.readInt32LE(12), blocks = x.readInt32LE(4), rows = [];
  for (let i = 0; i < blocks * 1024; i++) {
    let o = 16 + i * sz; if (o + sz > x.length) break;
    p = x.readUIntLE(o, Math.min(sz, 6)); if (!p) continue;
    p += 4; const flags = p; p += Math.ceil(nn / 8); const r = { _id: i + 1 }; let k = 0;
    for (const f of fields) {
      if (f.nullable) { const q = k++; if (b[flags + (q >> 3)] >> (q & 7) & 1) { r[f.name] = null; continue; } }
      switch (f.type) {
        case 0: r[f.name] = b.readInt16LE(p); p += 2; break;
        case 1: r[f.name] = b.readInt32LE(p); p += 4; break;
        case 2: r[f.name] = b.readFloatLE(p); p += 4; break;
        case 3: case 5: r[f.name] = b.readDoubleLE(p); p += 8; break;
        case 4: case 12: { const l = vu(); r[f.name] = b.toString('utf8', p, p + l); p += l; break; }
        case 8: p += vu(); break;
        case 10: case 11: p += 16; break;
        case 6: break;
        case 7: {
          const l = vu(), end = p + l, t = vu(); r._type = t;
          if ([5, 15, 19, 25, 50, 51].includes(t & 255) && p < end) {
            const np = vu(); if (np) {
              const parts = vu(); if ((t & 255) >= 50 && t & 0x20000000) vu(); vu(); vu(); vu(); vu();
              const cnt = []; let sum = 0; for (let q = 1; q < parts; q++) { const c = vu(); cnt.push(c); sum += c; } cnt.push(np - sum);
              let X = 0, Y = 0; r.rings = cnt.map(c => Array.from({ length: c }, () => { X += vi(); Y += vi(); return [X / f.s + f.ox, Y / f.s + f.oy]; }));
              if (f.sz && ((t & 255) === 15 || (t & 255) === 19 || t >>> 31)) { let Zv = 0; r.z = Array.from({ length: np }, () => { Zv += vi(); return Zv / f.sz + f.oz; }); }
            }
          }
          p = end;
        }
      }
    }
    rows.push(r);
  }
  return { fields, rows };
}
export const tables = dir => new Map(readTable(dir, 1).rows.map(r => [r.Name, r._id]));
