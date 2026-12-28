// Converte i pesi PyTorch (zip + pickle) in safetensors. Il pickle viene solo interpretato: nessuna funzione del file viene chiamata.
//   node src/converti_modello.mjs data/modello/strada/pytorch_model.bin data/modello/strada/model.safetensors
import fs from 'node:fs';
import zlib from 'node:zlib';

const [src, dst] = process.argv.slice(2), b = fs.readFileSync(src), F = new Map();
{ // indice dello zip
  let e = b.length - 22; while (b.readUInt32LE(e) !== 0x06054b50) e--; let o = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10);
  for (; n--;) { const m = b.readUInt16LE(o + 10), cs = b.readUInt32LE(o + 20), nl = b.readUInt16LE(o + 28), xl = b.readUInt16LE(o + 30), cl = b.readUInt16LE(o + 32), lo = b.readUInt32LE(o + 42), name = b.toString('utf8', o + 46, o + 46 + nl), s = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28); F.set(name.replace(/^[^/]+\//, ''), m ? zlib.inflateRawSync(b.subarray(s, s + cs)) : b.subarray(s, s + cs)); o += 46 + nl + xl + cl; }
}
function pickle(p) {
  let i = 0; const st = [], memo = new Map(), MARK = Symbol('m'), line = () => { const j = p.indexOf(10, i), s = p.toString('utf8', i, j); i = j + 1; return s; }, fino = () => { const k = st.lastIndexOf(MARK), v = st.splice(k + 1); st.pop(); return v; };
  for (;;) { const c = String.fromCharCode(p[i++]); switch (c) {
    case '\x80': i++; break; case '}': st.push(new Map()); break; case ']': st.push([]); break; case ')': st.push([]); break; case '(': st.push(MARK); break; case 'N': st.push(null); break; case '\x88': st.push(true); break; case '\x89': st.push(false); break;
    case 'q': memo.set(p[i++], st.at(-1)); break; case 'r': memo.set(p.readUInt32LE(i), st.at(-1)); i += 4; break; case 'h': st.push(memo.get(p[i++])); break; case 'j': st.push(memo.get(p.readUInt32LE(i))); i += 4; break;
    case 'X': { const n = p.readUInt32LE(i); st.push(p.toString('utf8', i + 4, i + 4 + n)); i += 4 + n; break; } case 'K': st.push(p[i++]); break; case 'M': st.push(p.readUInt16LE(i)); i += 2; break; case 'J': st.push(p.readInt32LE(i)); i += 4; break; case '\x8a': { const n = p[i++]; let v = 0n; for (let k = 0; k < n; k++) v |= BigInt(p[i + k]) << BigInt(8 * k); st.push(Number(v)); i += n; break; } case 'G': st.push(p.readDoubleBE(i)); i += 8; break;
    case 'c': st.push({ fn: line() + '.' + line() }); break; case 't': st.push(fino()); break; case '\x85': st.push([st.pop()]); break; case '\x86': { const y = st.pop(), x = st.pop(); st.push([x, y]); break; } case '\x87': { const z = st.pop(), y = st.pop(), x = st.pop(); st.push([x, y, z]); break; }
    case 'Q': st.push({ mem: st.pop() }); break; case 'R': { const a = st.pop(), f = st.pop(); st.push(f.fn === 'collections.OrderedDict' ? new Map() : { fn: f.fn, a }); break; } case 'b': st.pop(); break;
    case 's': { const v = st.pop(), k = st.pop(); st.at(-1).set(k, v); break; } case 'u': { const v = fino(); for (let k = 0; k < v.length; k += 2) st.at(-1).set(v[k], v[k + 1]); break; } case 'a': { const v = st.pop(); st.at(-1).push(v); break; } case 'e': { const v = fino(); st.at(-1).push(...v); break; }
    case '.': return st.pop(); default: throw new Error(`codice pickle ${c.charCodeAt(0)} a ${i - 1}`);
  } }
}
const T = pickle(F.get('data.pkl')), H = {}, parti = []; let off = 0;
for (const [k, v] of T) { // torch._utils._rebuild_tensor_v2(memoria, offset, misure, passi, ...)
  if (!/rebuild_tensor/.test(v?.fn ?? '')) continue; const [m, o, shape] = v.a, [, tipo, chiave] = m.mem, n = shape.reduce((a, x) => a * x, 1); if (!/FloatStorage/.test(tipo.fn)) continue; // il contatore dei lotti e' intero: non serve
  const d = F.get('data/' + chiave).subarray(o * 4, (o + n) * 4); if (d.length !== n * 4) throw new Error('misura errata: ' + k); H[k] = { dtype: 'F32', shape, data_offsets: [off, off += d.length] }; parti.push(d);
}
let h = JSON.stringify(H); h += ' '.repeat((8 - h.length % 8) % 8); const L = Buffer.alloc(8); L.writeBigUInt64LE(BigInt(h.length)); fs.writeFileSync(dst, Buffer.concat([L, Buffer.from(h), ...parti])); console.log(Object.keys(H).length, 'matrici,', off, 'byte');
