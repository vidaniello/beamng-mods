// Limiti di LuaJIT che il nostro interprete non ha: 200 variabili locali per blocco principale, 60 variabili esterne per funzione.
//   node src/limiti_lua.mjs file.lua...
import fs from 'node:fs';
let guai = 0;
for (const f of process.argv.slice(2)) {
  const s = fs.readFileSync(f, 'utf8').replace(/--\[\[[\s\S]*?\]\]/g, '').replace(/--.*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''"), righe = s.split('\n'), loc = new Set();
  for (const r of righe) { let m = /^local function (\w+)/.exec(r); if (m) loc.add(m[1]); else if ((m = /^local ([\w, ]+)/.exec(r))) for (const n of m[1].split(',')) loc.add(n.trim()); }
  const peggio = []; for (let i = 0; i < righe.length; i++) { const m = /^(?:local function (\w+)|(?:M\.\w+|local \w+) = function|function M\.(\w+))/.exec(righe[i]); if (!m) continue; let j = i; if (!/\bend\)?\s*$/.test(righe[i]) || /^local function \w+\([^)]*\)\s*$/.test(righe[i])) while (j < righe.length && !/^end/.test(righe[++j])); const corpo = righe.slice(i, j + 1).join('\n').replace(/[.:]\s*\w+/g, ''), dentro = new Set([...corpo.matchAll(/\b[A-Za-z_]\w*\b/g)].map(x => x[0])), interni = new Set([...corpo.matchAll(/\blocal ([\w, ]+)/g)].flatMap(x => x[1].split(',').map(n => n.trim()))); let n = 0; for (const x of dentro) if (loc.has(x) && !interni.has(x)) n++; peggio.push([n, m[1] ?? m[2] ?? righe[i].slice(0, 30)]); }
  peggio.sort((a, b) => b[0] - a[0]); const male = loc.size > 195 || peggio[0]?.[0] > 57; if (male) guai++; console.log(`${f}: ${loc.size} locali (massimo 200), variabili esterne: ${peggio.slice(0, 4).map(p => p.reverse().join(' ')).join(', ')} (massimo 60)${male ? ' - TROPPE' : ''}`);
}
process.exitCode = guai ? 1 : 0;
