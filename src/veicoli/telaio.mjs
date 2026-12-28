// Costruisce i file di un veicolo semplice: nodi, travi, triangoli (jbeam) e modello 3D (dae) con le maglie chiamate per nome.
import fs from 'node:fs';
import path from 'node:path';

const r4 = v => +v.toFixed(4);
export class Telaio {
  constructor() { this.N = new Map(); this.B = []; this.T = []; this.viste = new Set(); }
  nodo(id, p, peso, o = {}) { if (this.N.has(id)) throw new Error('nodo doppio ' + id); if (!p.every(Number.isFinite) || !(peso > 0)) throw new Error(`nodo ${id} non valido: ${p} ${peso}`); this.N.set(id, { p, peso, o }); return id; }
  dist(a, b) { const p = this.N.get(a).p, q = this.N.get(b).p; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
  trave(a, b, tipo, o = {}) { if (a === b) return; const k = a < b ? a + ' ' + b : b + ' ' + a; if (this.viste.has(k)) return; if (!this.N.has(a) || !this.N.has(b)) throw new Error(`trave ${k}: nodo assente`); if (this.dist(a, b) < .02) throw new Error(`trave ${k}: troppo corta`); this.viste.add(k); this.B.push([a, b, tipo, o]); }
  // tutte le coppie fra due elenchi
  maglia(A, B, tipo, o) { for (const a of A) for (const b of B) this.trave(a, b, tipo, o); }
  tri(a, b, c) { this.T.push([a, b, c]); }
  faccia(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // tipi: { nome: { beamSpring, ... } }; gruppo: gruppo dei nodi predefinito
  sezioni(tipi, base) {
    const nodes = [['id', 'posX', 'posY', 'posZ'], base]; let g = null; for (const [id, n] of this.N) { const k = n.peso; if (k !== g) { nodes.push({ nodeWeight: k }); g = k; } nodes.push(Object.keys(n.o).length ? [id, ...n.p.map(r4), n.o] : [id, ...n.p.map(r4)]); }
    const beams = [['id1:', 'id2:']], per = new Map(); for (const b of this.B) { if (!per.has(b[2])) per.set(b[2], []); per.get(b[2]).push(b); }
    const vuoto = {}; for (const t of Object.values(tipi)) for (const k of Object.keys(t)) vuoto[k] ??= { beamType: '|NORMAL', beamPrecompression: 1, beamStrength: 'FLT_MAX', beamDeform: 'FLT_MAX', breakGroup: '', beamLongBound: 1, beamShortBound: 1, dampCutoffHz: 0 }[k];
    for (const [t, L] of per) { if (!tipi[t]) throw new Error('tipo di trave ignoto ' + t); const o = { ...vuoto, ...tipi[t] }; for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; beams.push(o); for (const [a, b, , x] of L) beams.push(Object.keys(x).length ? [a, b, x] : [a, b]); } beams.push(vuotaTipi(vuoto));
    const triangles = [['id1:', 'id2:', 'id3:'], ...this.T]; return { nodes, beams, ...(this.T.length ? { triangles } : {}) };
  }
}
const vuotaTipi = v => { const o = { ...v }; for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; };

export function scriviJbeam(file, parti) { // una riga per voce, come i file del gioco
  const riga = v => JSON.stringify(v), corpo = o => Object.entries(o).map(([k, v]) => Array.isArray(v) && v.length > 1 && Array.isArray(v[0]) ? `    ${riga(k)}: [\n${v.map(x => '        ' + riga(x)).join(',\n')}\n    ]` : `    ${riga(k)}: ${riga(v)}`).join(',\n');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{\n' + Object.entries(parti).map(([n, o]) => `${riga(n)}: {\n${corpo(o)}\n}`).join(',\n') + '\n}\n');
}

// maglie: { nome: Mesh }. Stesso formato dei modelli dell'Espace, gia' visti funzionare nel gioco.
export function daeVeicolo(maglie, dec = 4) {
  const f = (a, d) => { const k = 10 ** d, o = new Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.round(a[i] * k) / k; return o.join(' '); }, mats = new Set(), geo = [], nodi = [];
  for (const [nome, mesh] of Object.entries(maglie)) {
    const v = [], n = [], t = [], gr = []; for (const [k, g] of mesh.g) { const m = k.split('|')[0], b = v.length / 3; mats.add(m); for (const x of g.v) v.push(x); for (const x of g.n) n.push(x); for (const x of g.t) t.push(x); gr.push([m, g.i.map(i => i + b)]); }
    const c = v.length / 3, src = (s, a, st, P, d) => `<source id="${nome}-${s}"><float_array id="${nome}-${s}-a" count="${a.length}">${f(a, d)}</float_array><technique_common><accessor source="#${nome}-${s}-a" count="${c}" stride="${st}">${P.map(x => `<param name="${x}" type="float"/>`).join('')}</accessor></technique_common></source>`;
    geo.push(`<geometry id="${nome}-mesh" name="${nome}"><mesh>${src('p', v, 3, ['X', 'Y', 'Z'], dec)}${src('n', n, 3, ['X', 'Y', 'Z'], 3)}${src('t', t, 2, ['S', 'T'], 4)}<vertices id="${nome}-v"><input semantic="POSITION" source="#${nome}-p"/></vertices>${gr.map(([m, i]) => `<triangles material="${m}-material" count="${i.length / 3}"><input semantic="VERTEX" source="#${nome}-v" offset="0"/><input semantic="NORMAL" source="#${nome}-n" offset="0"/><input semantic="TEXCOORD" source="#${nome}-t" offset="0" set="0"/><p>${i.join(' ')}</p></triangles>`).join('')}</mesh></geometry>`);
    nodi.push(`<node id="${nome}" name="${nome}" type="NODE"><matrix sid="transform">1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1</matrix><instance_geometry url="#${nome}-mesh" name="${nome}"><bind_material><technique_common>${gr.map(([m]) => `<instance_material symbol="${m}-material" target="#${m}-material"><bind_vertex_input semantic="UVMap" input_semantic="TEXCOORD" input_set="0"/></instance_material>`).join('')}</technique_common></bind_material></instance_geometry></node>`);
  }
  const M = [...mats]; return `<?xml version="1.0" encoding="utf-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>beamng-maps</authoring_tool></contributor><created>2026-01-01T00:00:00</created><modified>2026-01-01T00:00:00</modified><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset><library_effects>${M.map(m => `<effect id="${m}-effect"><profile_COMMON><technique sid="common"><lambert><diffuse><color sid="diffuse">0.8 0.8 0.8 1</color></diffuse></lambert></technique></profile_COMMON></effect>`).join('')}</library_effects><library_materials>${M.map(m => `<material id="${m}-material" name="${m}"><instance_effect url="#${m}-effect"/></material>`).join('')}</library_materials><library_geometries>\n${geo.join('\n')}\n</library_geometries><library_visual_scenes><visual_scene id="Scene" name="Scene">\n${nodi.join('\n')}\n</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#Scene"/></scene></COLLADA>\n`;
}
export const materiale = (nome, stage, altro = {}) => ({ name: nome, mapTo: nome, class: 'Material', version: 1.5, Stages: [stage, {}, {}, {}], activeLayers: 1, dynamicCubemap: true, ...altro });
