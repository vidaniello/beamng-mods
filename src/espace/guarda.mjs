// Anteprima dell'auto: node src/espace/guarda.mjs out.png vista[,vista...] [opzioni]   (numero = camera di un render, con il render accanto; altrimenti ex/ey/ez/tx/ty/tz/f)
// opzioni, separate da virgola: interni | tutto, senza=nome|nome..., motore=I4|diesel|V6, ombra, 2 (doppia definizione), corta
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import { Pezzi } from './costruttore.mjs';
import { leggi, nomeImg, salva } from './immagini.mjs';
import { affianca, impila, RESA, resa } from './vista.mjs';
import { auto, inCorta, interni, montaF1, meccanica, mobiliMontati, montate, PASSO, sediliMontati } from './auto3d.mjs';
import { PASSO_C, SEDILI_C } from './corta.mjs';
import { CORTA, LUNGA } from './fondo.mjs';
import { SEDILI } from './interni.mjs';
import { ammorbidisci, ombreggia } from './ombra.mjs';
import { vesti } from './materiali.mjs';

// la carrozzeria cambia di rado: si tiene da parte nella cartella temporanea, legata alla data dei sorgenti che la generano
function daParte(nome, file, f) { const k = file.map(x => fs.statSync(`src/espace/${x}.mjs`).mtimeMs | 0).join('_'), p = path.join(os.tmpdir(), `espace3_${nome}.bin`); try { const o = v8.deserialize(fs.readFileSync(p)); if (o.k === k) { const Z = new Pezzi(); for (const g of o.g) Z.m.set(g.nome + '|' + g.m, g); return Z; } } catch { } const Z = f(); fs.writeFileSync(p, v8.serialize({ k, g: Z.elenco() })); return Z; }
const [out, viste = '18', opz = ''] =process.argv.slice(2), O = Object.fromEntries(opz.split(',').filter(Boolean).map(o => o.split('='))), M = JSON.parse(fs.readFileSync('data/espace/misure.json', 'utf8'));
const cor = 'corta' in O, f1 = 'f1' in O, corpo = () => daParte('auto', ['carrozzeria', 'dettagli', 'aperture', 'costruttore', 'solidi', 'interni'], () => auto()); console.time('modello'); let Z = f1 ? montaF1(corpo()) : interni(); if (f1) { } else if (!('interni' in O)) Z.aggiungi(corpo()).aggiungi(meccanica(O.motore ?? 'I4', cor ? CORTA : LUNGA)); if (cor) Z = inCorta(Z); if (!('interni' in O) && !f1) Z.aggiungi(montate(undefined, undefined, cor ? PASSO_C : PASSO));
if (!f1) Z.aggiungi(sediliMontati(undefined, cor ? SEDILI_C : SEDILI)); Z.aggiungi(mobiliMontati()); if (f1 || O.tinta) RESA.vernice = { c: (O.tinta ?? '.55/.36/.01').split('/').map(Number), lucido: .8 }; console.timeEnd('modello'); console.log('triangoli', Z.triangoli());
const via = O.senza ? new RegExp(`^(${O.senza})$`) : null, viaM = O.togli ? new RegExp(`^(${O.togli})$`) : null, P = vesti(Z.elenco().filter(g => !via?.test(g.nome) && !viaM?.test(g.m)));
if ('ombra' in O) { console.time('ombra'); const vetri = /^(vetro|parabrezza|lunotto|faro_vetro|schermo)/, L = P.filter(g => !vetri.test(g.m) && g.m !== 'vernice'); ammorbidisci(ombreggia(L, P.filter(g => !vetri.test(g.m)), { n: 48 })); console.timeEnd('ombra'); }
console.time('resa'); const ims = [], ss = '2' in O ? 2 : 1;
for (const v of viste.split(',')) {
  if (/^\d+$/.test(v)) { const cam = { C: M.camere[v], lato: M.lati[v] }; ims.push(affianca([resa(P, cam, { ss }), leggi(nomeImg(+v))])); }
  else { const [a, b, c, d, e, f, k = 1.2] = v.split('/').map(Number); ims.push(resa(P, { E: [a, b, c], T: [d, e, f], f: k, lato: [900, 600] }, { ss })); }
}
salva(impila(ims), out); console.timeEnd('resa');
