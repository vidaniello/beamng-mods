// Lancia le fasi una dopo l'altra:  node src/tutto.mjs config/portici_napoli.json [rete,colori,palazzi,orizzonte,unisci] [opzioni di unisci]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cfg = process.argv[2], L = JSON.parse(fs.readFileSync(cfg, 'utf8')).level, fasi = (process.argv[3] ?? 'rete,colori,palazzi,orizzonte,unisci').split(','), MEM = { rete: 5000, colori: 3500, palazzi: 4500, orizzonte: 1500, unisci: 3000, vita: 2500 }, EXTRA = { colori: ['3400'], unisci: process.argv.slice(4) };
for (const f of fasi) {
  fs.mkdirSync(path.join('data', L), { recursive: true }); const t = Date.now(), log = path.join('data', L, f + '.log'), r = spawnSync(process.execPath, [`--max-old-space-size=${MEM[f]}`, `src/${f}.mjs`, cfg, ...(EXTRA[f] ?? [])], { encoding: 'utf8', maxBuffer: 1 << 28 }); fs.writeFileSync(log, r.stdout + r.stderr);
  console.log(`${f}: ${r.status === 0 ? 'ok' : 'ERRORE'} in ${((Date.now() - t) / 1000).toFixed(0)} s - ${(r.stdout + r.stderr).trim().split('\n').at(-1).slice(0, 300)}`); if (r.status !== 0) { console.log((r.stderr || r.stdout).slice(-1500)); process.exit(1); }
}
