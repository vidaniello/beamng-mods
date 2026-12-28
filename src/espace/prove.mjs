// Tutte le prove su tutti gli allestimenti, poche alla volta in parallelo, con un riassunto finale.
// node src/espace/prove.mjs [avvio|assetto|strada|parti|urti|tutto]   (prima costruire il pacchetto)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { ALLESTIMENTI } from './configurazioni.mjs';

const quali = process.argv[2] ?? 'tutto', K = ALLESTIMENTI.map(a => a.k), L = []; const vuole = p => quali === 'tutto' || quali === p;
if (vuole('avvio')) for (const k of K) L.push(['avvio', k, ['accendi.mjs', k]]);
if (vuole('assetto')) for (const k of K) L.push(['assetto', k, ['fisica.mjs', k, 'stabile,assesta']]);
if (vuole('strada')) for (const k of K) L.push(['strada', k, ['strada.mjs', k, /f1/.test(k) ? '35' : '40']]);
if (vuole('parti')) for (const k of ['rxt_22_dt', 'corta_rte_20_16v', 'f1_v10']) for (const p of ['porte', 'sterzo', 'urto']) L.push([p, k, ['fisica.mjs', k, p]]);
if (vuole('urti')) for (const k of ['rxt_22_dt', 'corta_rte_20_16v', 'f1_v10']) for (const u of ['fronte,sbieco', 'palo,palolato', 'lato,dietro,tetto']) L.push(['urti', k, ['urti.mjs', k, u]]);
const esiti = [], corri = ([p, k, a]) => new Promise(ok => { let o = ''; const c = spawn(process.execPath, ['src/espace/' + a[0], ...a.slice(1)], { env: { ...process.env, GIA_SCRITTO: '1' } }); c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { o += d; }); c.on('close', cod => { esiti.push({ p, k, cod, o }); ok(); }); }), coda = [...L];
await Promise.all(Array.from({ length: 5 }, async () => { while (coda.length) await corri(coda.shift()); }));
const guai = [], riga = { avvio: o => /nessun errore/.test(o) ? 'nessun errore' : o.slice(0, 300), assetto: o => { const s = o.match(/assestamento: (.*)/)?.[1], d = o.match(/abbassamento.*?davanti (\S+) (\S+) dietro (\S+) (\S+)/), r = o.match(/i piu alti: \S+ (\S+)/)?.[1], c = o.match(/smorzamento.*?: \S+ (\S+)/)?.[1], t = o.match(/30% del limite di deformazione: (\d+)/)?.[1]; return `${s}; scocca mm ${d?.slice(1).join(' ')}; margini ${r} ${c}; travi sotto sforzo ${t}`; }, strada: o => (o.match(/massa con guidatore.*?kg/)?.[0] ?? '') + (o.match(/0-50.*?giri/)?.[0] ?? o.slice(0, 300)) + ';' + (o.match(/frenata.*/)?.[0] ?? ''), porte: o => o.trim(), sterzo: o => o.trim(), urto: o => o.trim(), urti: o => o.split('\n').filter(r => /^[a-z]+ +(stabile|INST)|   !/.test(r)).join('\n') };
for (const { p, k, cod, o } of esiti.sort((a, b) => L.findIndex(x => x[0] === a.p && x[1] === a.k) - L.findIndex(x => x[0] === b.p && x[1] === b.k))) { console.log(p.padEnd(8), k.padEnd(18), riga[p](o).replace(/\n/g, '\n' + ' '.repeat(28)).slice(0, 900)); if (cod || /INSTABILE|AVVISI|Error|\n   !|^E /.test(o)) guai.push(`${p} ${k}: ${(o.match(/.*(INSTABILE|AVVISI|Error|   !).*/)?.[0] ?? 'uscita ' + cod).slice(0, 240)}`); }
console.log(guai.length ? '\nDA GUARDARE:\n' + guai.join('\n') : '\ntutte le prove senza errori'); fs.writeFileSync('dist/espace3_prove.json', JSON.stringify(esiti.map(({ p, k, cod, o }) => ({ p, k, cod, o })), null, 1));
