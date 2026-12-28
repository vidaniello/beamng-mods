// Texture e materiali generati proceduralmente: nessun asset esterno.
import fs from 'node:fs';
import path from 'node:path';
import { clamp, hash, lerp, png, smooth, write } from './lib.mjs';

// Rumore periodico (la texture si ripete senza giunte)
function noise(u, v, n, seed) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = smooth(x - i), fy = smooth(y - j);
  const h = (a, b) => hash(((a % n + n) % n) * 7349 + ((b % n + n) % n) * 91193 + seed * 1000003);
  return lerp(lerp(h(i, j), h(i + 1, j), fx), lerp(h(i, j + 1), h(i + 1, j + 1), fx), fy);
}
export const fbm = (u, v, n, seed, o = 4) => { let s = 0, a = 0.5, t = 0; for (let k = 0; k < o; k++) { s += a * noise(u, v, n << k, seed + k); t += a; a /= 2; } return s / t; };
const box = (x, a, b) => x >= a && x < b;

export const PAL = [[212, 168, 98], [186, 120, 98], [222, 202, 160], [196, 188, 172], [214, 158, 128], [226, 206, 140], [214, 206, 190], [196, 178, 150], [222, 220, 212], [206, 186, 160], [178, 168, 156]];

export function writeTextures(root, L, suolo = null, lato = 4096) { // lato = metri coperti dalla foto del terreno; // suolo: cartella delle pavimentazioni fotografate (src/ground.mjs)
  const url = p => `/levels/${L}/${p}`;
  const rgb = (file, w, h, fn) => {
    const d = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn((x + 0.5) / w, 1 - (y + 0.5) / h, x, y); for (let k = 0; k < 3; k++) d[(y * w + x) * 3 + k] = clamp(c[k], 0, 255); }
    write(path.join(root, file), png(w, h, 3, d)); return url(file);
  };
  const gray = (file, w, h, fn) => {
    const d = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = clamp(fn((x + 0.5) / w, 1 - (y + 0.5) / h, x, y) * 255, 0, 255);
    write(path.join(root, file), png(w, h, 1, d)); return url(file);
  };
  const normal = (file, w, h, fn, k) => { // OpenGL: verde verso l'alto
    const H = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = fn((x + 0.5) / w, 1 - (y + 0.5) / h);
    return rgb(file, w, h, (u, v, x, y) => {
      const dx = (H[y * w + (x + 1) % w] - H[y * w + (x + w - 1) % w]) * k, dy = (H[((y + h - 1) % h) * w + x] - H[((y + 1) % h) * w + x]) * k, l = Math.hypot(dx, dy, 1);
      return [127.5 - dx / l * 127, 127.5 - dy / l * 127, 127.5 + 127 / l];
    });
  };
  const solid = (file, n, ch, v) => { write(path.join(root, file), png(n, n, ch.length ?? 1, new Uint8Array(n * n * (ch.length ?? 1)).map((_, i) => (ch.length ? ch[i % ch.length] : v)))); return url(file); };
  const T = 'art/terrains/', R = 'art/roads/', S = 'art/shapes/textures/', N = 512;

  // ---- terreno ----
  const flat = { n: rgb(T + 't_flat_nm.png', N, N, () => [128, 128, 255]), mid: gray(T + 't_mid.png', N, N, () => 0.5), white: gray(T + 't_white.png', N, N, () => 1), midc: rgb(T + 't_mid_b.png', N, N, () => [128, 128, 128]) };
  // base unica per tutto il terreno: l'ortofoto (scritta da build.mjs) e tre mappe neutre della stessa misura
  const B = 4096, big = { b: url(T + 't_ortho_b.png'), n: solid(T + 't_base_nm.png', B, [128, 128, 255]), ao: solid(T + 't_base_ao.png', B, 1, 255), r: solid(T + 't_base_r.png', B, 1, 224), h: solid(T + 't_base_h.png', B, 1, 128) };
  const macro = rgb(T + 't_macro_b.png', N, N, (u, v) => { const c = 128 + (fbm(u, v, 6, 3) - 0.5) * 110; return [c, c, c]; });
  const sett = (u, v, n) => { const row = Math.floor(v * n), x = u * n / 1.5 + (row % 2) * 0.5, fx = x - Math.floor(x), fy = v * n - row; return Math.min(smooth(Math.min(fx, 1 - fx) * 14), smooth(Math.min(fy, 1 - fy) * 9)); };
  const tile = (u, v, n) => { const a = u * n % 1, b = v * n % 1; return Math.min(smooth(Math.min(a, 1 - a) * 22), smooth(Math.min(b, 1 - b) * 22)); };
  const DN = suolo ? 1024 : N, copia = (f, d) => { const o = path.join(root, d); fs.mkdirSync(path.dirname(o), { recursive: true }); fs.copyFileSync(path.join(suolo, f), o); return url(d); }, dmid = suolo ? solid(T + 't_mid_d.png', DN, 1, 128) : flat.mid, FT = suolo ? { pt_paving: 'paving', pt_asphalt: 'asphalt', pt_sett: 'sett', pt_dirt: 'dirt' } : {};
  const TM = {
    pt_paving: { c: [120, 116, 108], gm: 'ASPHALT', an: 'SIDEWALK', size: 4, r: 0.85, h: (u, v) => 0.75 * tile(u, v, 8) + 0.25 * fbm(u, v, 32, 11) },
    pt_grass: { c: [92, 104, 58], gm: 'GRASS', an: 'GRASS', size: 4, r: 0.95, h: (u, v) => fbm(u, v, 48, 21, 3) },
    pt_dirt: { c: [122, 98, 72], gm: 'DIRT', an: 'NATURE', size: 5, r: 0.95, h: (u, v) => fbm(u, v, 14, 31, 5) },
    pt_asphalt: { c: [74, 74, 76], gm: 'ASPHALT', an: 'ASPHALT', size: 4, r: 0.85, h: (u, v) => fbm(u, v, 90, 41, 2) },
    pt_sand: { c: [128, 116, 98], gm: 'SAND', an: 'NATURE', size: 4, r: 0.95, h: (u, v) => fbm(u, v, 40, 51, 4) },
    pt_rock: { c: [92, 88, 84], gm: 'ROCK', an: 'NATURE', size: 6, r: 0.9, h: (u, v) => fbm(u, v, 8, 61, 6) },
    pt_sett: { c: [82, 81, 82], gm: 'COBBLESTONE', an: 'ASPHALT', size: 4, r: 0.75, h: (u, v) => sett(u, v, 18) * 0.8 + 0.2 * fbm(u, v, 40, 71) },
  };
  const terrain = { [`${L}TerrainMaterialTextureSet`]: { class: 'TerrainMaterialTextureSet', name: `${L}TerrainMaterialTextureSet`, baseTexSize: [B, B], macroTexSize: [N, N], detailTexSize: [DN, DN] } };
  for (const [name, m] of Object.entries(TM)) {
    const t = { baseColorBaseTex: big.b };
    Object.assign(t, {
      baseColorMacroTex: macro, baseColorDetailTex: FT[name] ? copia(FT[name] + '_q_d.png', `${T}${name}_b.png`) : rgb(`${T}${name}_b.png`, DN, DN, (u, v) => { const c = 128 + (m.h(u, v) - 0.55) * 170; return [c, c, c]; }),
      normalBaseTex: big.n, normalMacroTex: flat.n, normalDetailTex: FT[name] ? copia(FT[name] + '_q_n.png', `${T}${name}_nm.png`) : normal(`${T}${name}_nm.png`, DN, DN, m.h, 3),
      roughnessBaseTex: big.r, roughnessMacroTex: flat.mid, roughnessDetailTex: dmid,
      aoBaseTex: big.ao, aoMacroTex: flat.mid, aoDetailTex: dmid, heightBaseTex: big.h, heightMacroTex: flat.mid, heightDetailTex: FT[name] ? copia(FT[name] + '_q_h.png', `${T}${name}_h.png`) : gray(`${T}${name}_h.png`, DN, DN, m.h),
    });
    const o = { class: 'TerrainMaterial', internalName: name, annotation: m.an, groundmodelName: m.gm };
    for (const g of ['baseColor', 'normal', 'roughness', 'ao', 'height']) {
      for (const s of ['Base', 'Macro', 'Detail']) { o[`${g}${s}Tex`] = t[`${g}${s}Tex`]; o[`${g}${s}TexSize`] = { Base: lato, Macro: 60, Detail: FT[name] ? 4 : m.size }[s]; }
      if (g !== 'height') { o[`${g}MacroStrength`] = g === 'baseColor' ? [0.1, 0.12] : [0, 0]; o[`${g}DetailStrength`] = g === 'baseColor' ? [FT[name] ? 0.85 : 0.3, 0] : g === 'normal' ? [0.7, 0.1] : [0, 0]; }
    }
    terrain[name] = { ...o, macroDistances: [0, 10, 100, 3000], detailDistances: [0, 0, 40, 90], macroDistAtten: [1, 1], detailDistAtten: [1, 1] };
  }
  write(path.join(root, T, 'main.materials.json'), JSON.stringify(terrain, null, 1));

  // ---- materiali normali ----
  const mat = (name, s, o = {}) => ({ [name]: { name, mapTo: name, class: 'Material', version: 1.5, Stages: [{ metallicFactor: 0, roughnessFactor: 1, ...s }, {}, {}, {}], activeLayers: 1, ...o } });
  const flatn = rgb(S + 'flat.normal.png', 16, 16, () => [128, 128, 255]);

  // strade: u = larghezza, v = lunghezza
  const decal = { translucent: true, translucentBlendOp: 'LerpAlpha', translucentZWrite: true, castShadows: false };
  const edge = gray(R + 'road_o.data.png', 512, 512, (u, v) => smooth((Math.min(u, 1 - u) - 0.004 - 0.018 * fbm(u, v, 24, 5)) * 70));
  const tracks = u => 0.10 * (Math.exp(-(((u - 0.27) / 0.09) ** 2)) + Math.exp(-(((u - 0.73) / 0.09) ** 2)));
  const roads = {};
  const RT = {
    asphalt: { c: [72, 72, 74], h: (u, v) => fbm(u, v, 128, 41, 2), x: (u, v) => 0.86 + 0.28 * fbm(u, v, 5, 44) + tracks(u) - (Math.abs(fbm(u, v, 4, 88, 5) - 0.5) < 0.003 ? 0.09 : 0), r: 0.8 },
    sett: { c: [80, 79, 80], h: (u, v) => sett(u, v, 24), x: (u, v) => 0.55 + 0.4 * sett(u, v, 24) + 0.25 * fbm(u, v, 30, 45), r: 0.65 },
    paving: { c: [150, 142, 130], h: (u, v) => tile(u, v, 10), x: (u, v) => 0.7 + 0.25 * tile(u, v, 10) + 0.12 * fbm(u, v, 10, 46), r: 0.8 },
    dirt: { c: [120, 98, 74], h: (u, v) => fbm(u, v, 20, 47, 5), x: (u, v) => 0.75 + 0.5 * fbm(u, v, 12, 48, 5) + tracks(u), r: 0.95 },
  };
  for (const [k, m] of Object.entries(RT)) Object.assign(roads, mat('pt_road_' + k, {
    baseColorMap: rgb(`${R}${k}_b.color.png`, 512, 512, (u, v) => { const q = m.x(u, v); return m.c.map(c => c * q); }), normalMap: normal(`${R}${k}_n.normal.png`, 512, 512, m.h, 2),
    roughnessMap: gray(`${R}${k}_r.data.png`, 512, 512, (u, v) => m.r + 0.1 * (fbm(u, v, 12, 9) - 0.5)), opacityMap: edge,
  }, { ...decal, annotation: k === 'dirt' ? 'NATURE' : 'ASPHALT' }));
  if (suolo) for (const k of ['asphalt', 'sett', 'paving', 'dirt']) for (const c of ['n', 'm', 'l']) Object.assign(roads, mat(`pt_road_${k}_${c}`, { baseColorMap: copia(`${k}_road_${c}_b.png`, `${R}suolo_${k}_${c}_b.color.png`), normalMap: copia(`${k}_road_${c}_n.png`, `${R}suolo_${k}_${c}_n.normal.png`), roughnessMap: copia(`${k}_road_${c}_r.png`, `${R}suolo_${k}_${c}_r.data.png`), opacityMap: edge }, { ...decal, annotation: k === 'dirt' ? 'NATURE' : 'ASPHALT' }));
  const paint = rgb(R + 'paint_b.color.png', 128, 128, (u, v) => { const c = 205 + 40 * fbm(u, v, 12, 13); return [c, c, c]; });
  const line = (n, fn) => Object.assign(roads, mat(n, { baseColorMap: paint, opacityMap: gray(`${R}${n}_o.data.png`, 128, 512, (u, v) => fn(u, v) * (0.35 + 0.65 * smooth((fbm(u, v, 40, 17, 4) - 0.3) * 4)) * (0.55 + 0.45 * smooth((fbm(u, v * 2, 4, 18, 4) - 0.32) * 5))), normalMap: flatn, roughnessFactor: 0.7 }, { ...decal, annotation: 'SOLID_LINE' }));
  line('pt_line_dash', (u, v) => +(box(u, 0.25, 0.75) && v < 0.4));
  line('pt_line_solid', u => +box(u, 0.25, 0.75));
  line('pt_zebra', u => +((u * 6) % 1 < 0.5));
  Object.assign(roads, mat('pt_rotaia', { baseColorMap: rgb(R + 'rotaia_b.color.png', 64, 64, (u, v) => { const k = 0.85 + 0.3 * fbm(u, v, 8, 23, 3); return box(u, 0.3, 0.7) ? [146 * k, 142 * k, 138 * k] : [44 * k, 42 * k, 40 * k]; }), opacityMap: gray(R + 'rotaia_o.data.png', 32, 32, u => +box(u, 0.08, 0.92)), normalMap: flatn, roughnessFactor: 0.4 }, decal));
  // binario: ballast, traversine, rotaie (4,8 m = 8 traversine)
  const railx = u => Math.min(Math.abs(u - 0.29), Math.abs(u - 0.71)), sleeper = (u, v) => box(u, 0.14, 0.86) && (v * 8) % 1 < 0.4;
  Object.assign(roads, mat('pt_rail', {
    baseColorMap: rgb(R + 'rail_b.color.png', 512, 512, (u, v) => { if (railx(u) < 0.012) return [150, 142, 135]; if (railx(u) < 0.022) return [84, 58, 44]; const k = 0.6 + 0.7 * fbm(u, v, 64, 19, 2); return sleeper(u, v) ? [140 * k, 134 * k, 126 * k] : [104 * k, 94 * k, 86 * k]; }),
    normalMap: normal(R + 'rail_n.normal.png', 512, 512, (u, v) => railx(u) < 0.02 ? 1.6 : sleeper(u, v) ? 0.9 : fbm(u, v, 64, 19, 2), 2), opacityMap: edge, roughnessFactor: 0.9,
  }, decal));
  write(path.join(root, R, 'main.materials.json'), JSON.stringify(roads, null, 1));

  // ---- edifici ----
  const shapes = {}, pal = PAL, shut = [[52, 78, 58], [98, 66, 44], [66, 88, 72], [92, 92, 92], [70, 52, 40], [48, 70, 86], [168, 160, 146], [120, 92, 66], [104, 128, 112], [176, 172, 164], [96, 78, 62]];
  // facciata: 4 campate x 3 piani; ground: 4 campate x 1 piano
  const facade = (c, sh, seed) => (u, v) => {
    const bx = Math.floor(u * 4), fy = Math.floor(v * 3), x = u * 4 - bx, y = v * 3 - fy, dirt = 0.86 + 0.2 * fbm(u, v, 5, seed, 5), balcony = (bx + seed) % 2 === 0, w0 = balcony ? 0.02 : 0.28;
    if (balcony && box(y, 0, 0.05) && box(x, 0.12, 0.88)) return [150, 146, 138];
    if (balcony && box(y, 0.05, 0.33) && box(x, 0.12, 0.88) && (y > 0.3 || (x * 26) % 1 < 0.24)) return [48, 48, 50];
    if (box(x, 0.33, 0.67) && box(y, w0, 0.8)) {
      const closed = hash(bx * 13 + fy * 7 + seed * 101) < 0.4;
      if (closed) { const k = 0.8 + 0.3 * ((y * 34) % 1); return sh.map(q => q * k); }
      if (Math.abs(x - 0.5) < 0.012 || x < 0.35 || x > 0.65 || y > 0.78) return [206, 202, 194];
      const g = 0.7 + 0.6 * y; return [46 * g, 56 * g, 66 * g];
    }
    if ((box(x, 0.17, 0.33) || box(x, 0.67, 0.83)) && box(y, w0, 0.8)) { const k = 0.72 + 0.4 * ((y * 34) % 1); return sh.map(q => q * k); }
    if (box(x, 0.3, 0.7) && box(y, 0.8, 0.84)) return c.map(q => q * 1.12);
    if (y > 0.96) return c.map(q => q * 1.08 * dirt);
    if (balcony && box(y, -1, 0.0)) return c;
    return c.map(q => q * dirt);
  };
  // condominio: balconi continui su due campate, tapparelle, marcapiano in cemento
  const block = (c, sh, seed) => (u, v) => {
    const bx = Math.floor(u * 4), fy = Math.floor(v * 3), x = u * 4 - bx, y = v * 3 - fy, dirt = 0.86 + 0.18 * fbm(u, v, 5, seed + 40, 5), loggia = (bx + seed) % 4 < 2, X = ((bx + seed) % 4) + x;
    if (y < 0.045 || y > 0.985) return [172 * dirt, 168 * dirt, 160 * dirt];
    if (loggia && X > 0.08 && X < 1.92) {
      if (y < 0.34) { if (seed % 2) return y > 0.31 ? [96, 96, 98] : (X * 22) % 1 < 0.22 ? [84, 84, 88] : [92, 88, 82].map(q => q * (0.8 + y)); return c.map(q => q * 0.9 * dirt); }
      const roll = hash(bx * 13 + fy * 7 + seed * 101) * 0.7, wide = box(x, 0.2, 0.8);
      if (wide && y < 0.8) { if (y > 0.8 - roll * 0.5) { const k = 0.8 + 0.28 * ((y * 40) % 1); return sh.map(q => q * k); } return Math.abs(x - 0.5) < 0.014 ? [198, 196, 190] : [44, 52, 60]; }
      return c.map(q => q * (y > 0.88 ? 0.62 : 0.78) * dirt); // rientranza in ombra
    }
    if (box(x, 0.26, 0.74) && box(y, 0.32, 0.8)) { const roll = hash(bx * 31 + fy * 17 + seed * 57); if (y > 0.8 - roll * 0.48) { const k = 0.8 + 0.28 * ((y * 40) % 1); return sh.map(q => q * k); } return x < 0.285 || x > 0.715 || Math.abs(x - 0.5) < 0.012 ? [200, 198, 192] : [46, 56, 64]; }
    if (box(x, 0.23, 0.77) && box(y, 0.29, 0.32)) return [186, 182, 174];
    return c.map(q => q * dirt);
  };
  const ground = (c, sh, seed) => (u, v) => {
    const bx = Math.floor(u * 4), x = u * 4 - bx, y = v, dirt = 0.8 + 0.24 * fbm(u, v, 6, seed + 9, 5), k = hash(bx * 17 + seed * 29);
    if (y > 0.95) return [176, 170, 160];
    if (k < 0.55 && box(x, 0.12, 0.88) && y < 0.76) { // saracinesca o vetrina
      if (y > 0.68) return k < 0.18 ? [150, 44, 40] : k < 0.36 ? [40, 70, 110] : [196, 190, 176];
      if (k < 0.3) { const q = 0.75 + 0.3 * ((y * 30) % 1); return [138 * q, 142 * q, 146 * q]; }
      return x < 0.15 || x > 0.85 || Math.abs(x - 0.5) < 0.012 || y < 0.05 ? [70, 70, 72] : [52, 60, 66];
    }
    if (k >= 0.55 && k < 0.75) { // portone ad arco
      const r = Math.hypot((x - 0.5) / 0.3, Math.max(0, y - 0.5) / 0.24);
      if (r < 1 && (y > 0.5 || box(x, 0.2, 0.8))) return Math.abs(x - 0.5) < 0.01 ? [30, 22, 18] : sh.map(q => q * (0.75 + 0.2 * (((y * 6) % 1) > 0.1)));
      if (r < 1.18) return [148, 142, 132];
    } else if (k >= 0.75 && box(x, 0.3, 0.7) && box(y, 0.32, 0.72)) return (x * 30) % 1 < 0.2 ? [60, 60, 62] : [50, 58, 66];
    return (y < 0.18 ? [128, 122, 114] : c).map(q => q * dirt);
  };
  const lum = f => (u, v) => { const c = f(u, v); return (c[0] + c[1] + c[2]) / 765; };
  const fn = normal(S + 'facade_n.normal.png', 512, 512, lum(facade([190, 190, 190], [90, 90, 90], 0)), 1.2), fnm = [6, 7, 8, 9].map(s => normal(`${S}block_${s % 4}_n.normal.png`, 512, 512, lum(block([190, 190, 190], [110, 110, 110], s)), 1.2)), fr = S + 'plaster_r.data.png'; gray(fr, 256, 256, (u, v) => 0.85 + 0.1 * fbm(u, v, 16, 3));
  pal.forEach((c, i) => {
    Object.assign(shapes, mat(`pt_facade_${i}`, { baseColorMap: rgb(`${S}facade_${i}_b.color.png`, 1024, 1024, i < 6 ? facade(c, shut[i], i * 2) : block(c, shut[i], i)), normalMap: i < 6 ? fn : fnm[(i - 6) % 4], roughnessMap: url(fr) }, { annotation: 'BUILDINGS' }));
    Object.assign(shapes, mat(`pt_ground_${i}`, { baseColorMap: rgb(`${S}ground_${i}_b.color.png`, 1024, 512, ground(c, shut[i], i + 1)), normalMap: flatn, roughnessMap: url(fr) }, { annotation: 'BUILDINGS' }));
    Object.assign(shapes, mat(`pt_plain_${i}`, { baseColorMap: rgb(`${S}plain_${i}_b.color.png`, 256, 256, (u, v) => { const k = 0.82 + 0.26 * fbm(u, v, 4, i + 30, 5); return c.map(q => q * k); }), normalMap: flatn, roughnessMap: url(fr) }, { annotation: 'BUILDINGS' }));
  });
  const simple = (n, c, freq, amp, r, o = {}) => Object.assign(shapes, mat(n, { baseColorMap: rgb(`${S}${n}_b.color.png`, 256, 256, (u, v) => { const k = 1 - amp / 2 + amp * fbm(u, v, freq, freq + c[0], 4); return c.map(q => q * k); }), normalMap: normal(`${S}${n}_n.normal.png`, 256, 256, (u, v) => fbm(u, v, freq * 2, 77, 3), 2), roughnessFactor: r }, o));
  simple('pt_concrete', [148, 145, 138], 6, 0.35, 0.9);
  // muretti: intonaco scrostato e pietra lavica
  const lava = (u, v) => { const n = 7, row = Math.floor(v * n), x = u * n + (row % 2) * 0.5 + 0.25 * noise(u, v, 14, 90), fx = x - Math.floor(x), fy = v * n - row; return Math.min(smooth(Math.min(fx, 1 - fx) * 9), smooth(Math.min(fy, 1 - fy) * 9)); };
  Object.assign(shapes, mat('pt_wall_lava', { baseColorMap: rgb(S + 'wall_lava_b.color.png', 512, 512, (u, v) => { const q = lava(u, v), k = 0.75 + 0.5 * fbm(u, v, 14, 91); return [lerp(150, 84, q) * k, lerp(144, 80, q) * k, lerp(132, 78, q) * k]; }), normalMap: normal(S + 'wall_lava_n.normal.png', 512, 512, (u, v) => lava(u, v) + 0.3 * fbm(u, v, 30, 92), 2.5), roughnessFactor: 0.95 }));
  Object.assign(shapes, mat('pt_wall', { baseColorMap: rgb(S + 'wall_b.color.png', 512, 512, (u, v) => { const k = 0.8 + 0.3 * fbm(u, v, 5, 93, 5), h = fbm(u, v, 6, 94, 5); return [188, 176, 154].map((c, i) => lerp(c, [160, 146, 126][i], smooth((h - 0.45) * 5)) * k); }), normalMap: flatn, roughnessFactor: 0.95 }));
  // marciapiede, cordolo, arredo
  Object.assign(shapes, mat('pt_sidewalk', suolo ? { baseColorMap: copia('paving_q_b.png', S + 'suolo_marciapiede_b.color.png'), normalMap: copia('paving_q_n.png', S + 'suolo_marciapiede_n.normal.png'), roughnessFactor: 0.85 } : { baseColorMap: rgb(S + 'sidewalk_b.color.png', 512, 512, (u, v) => { const q = tile(u, v, 4), k = 0.78 + 0.36 * fbm(u, v, 6, 101, 5); return [lerp(84, 140, q) * k, lerp(82, 136, q) * k, lerp(78, 128, q) * k]; }), normalMap: normal(S + 'sidewalk_n.normal.png', 512, 512, (u, v) => tile(u, v, 4) + 0.2 * fbm(u, v, 40, 102), 1.5), roughnessFactor: 0.9 }, { annotation: 'SIDEWALK', groundType: 'ASPHALT' }));
  simple('pt_curb', [112, 110, 108], 10, 0.35, 0.85); simple('pt_steel', [128, 132, 134], 6, 0.2, 0.5); simple('pt_bin', [44, 84, 58], 6, 0.35, 0.7); simple('pt_lamp', [236, 232, 214], 4, 0.05, 0.3);
  Object.assign(shapes, mat('pt_manhole', { baseColorMap: rgb(S + 'manhole_b.color.png', 256, 256, (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2, g = ((u * 12) % 1 < 0.35) !== ((v * 12) % 1 < 0.35), k = r > 0.9 ? 0.7 : g ? 1.15 : 0.85; return [84 * k, 82 * k, 80 * k]; }), normalMap: flatn, roughnessFactor: 0.6 }));
  Object.assign(shapes, mat('pt_semaforo', { baseColorMap: rgb(S + 'semaforo_b.color.png', 128, 384, (u, v) => { const i = Math.floor(v * 3), r = Math.hypot(u - 0.5, (v * 3 - i - 0.5)) ; return r < 0.34 ? [[40, 200, 110], [120, 84, 20], [110, 24, 20]][i] : r < 0.4 ? [12, 12, 12] : [30, 34, 32]; }), normalMap: flatn, roughnessFactor: 0.6 }));
  { // 14 cartelli in riga, disegnati (vedi SIGNS in street.mjs); il ritaglio lo fa la geometria
    const R = [196, 30, 34], Bl = [20, 74, 160], Wt = [238, 238, 234], K = [24, 24, 26], F = { 0: '0110100110011001100110010110', 3: '1110000100010110000100011110', 5: '1111100011100001000110010110', S: '0111100010000110000100011110', T: '1111011001100110011001100110', O: '0110100110011001100110010110', P: '1110100110011110100010001000' };
    const txt = (s, x, y, w, h) => { const c = (x / w + 0.5) * s.length, i = Math.floor(c), r = Math.floor((0.5 - y / h) * 7), q = Math.floor((c - i) * 5); return i >= 0 && i < s.length && r >= 0 && r < 7 && q < 4 && F[s[i]][r * 4 + q] === '1'; }, ln = (x, y, a, w) => Math.abs(x * Math.sin(a) - y * Math.cos(a)) < w, man = (x, y) => Math.hypot(x, y - 0.36) < 0.09 || (Math.abs(x) < 0.1 && y < 0.25 && y > -0.05) || (y <= -0.05 && y > -0.42 && Math.abs(Math.abs(x) - 0.12 - (y + 0.05) * -0.25) < 0.055), arrow = (x, y) => (Math.abs(x) < 0.09 && y > -0.5 && y < 0.2) || (y >= 0.1 && y < 0.55 && Math.abs(x) < (0.55 - y) * 0.75);
    const D = [(x, y, r) => r > 0.8 ? R : ln(x, y, -Math.PI / 4, 0.1) ? R : Bl, (x, y, r) => r > 0.8 ? R : ln(x, y, -Math.PI / 4, 0.09) || ln(x, y, Math.PI / 4, 0.09) ? R : Bl, (x, y) => y > -0.6 + Math.abs(x) * 1.6 - 0.1 && y < 0.62 && Math.abs(x) < 0.62 ? (man(x, y) ? K : Wt) : Bl, (x, y) => txt('P', x, y, 0.8, 1.2) ? Wt : Bl, (x, y) => Math.abs(y) < 0.16 && Math.abs(x) < 0.72 ? Wt : R, (x, y, r) => r > 0.93 || txt('STOP', x, y, 1.5, 0.55) ? Wt : R, (x, y) => Math.min(0.5 - y, 0.5 + y / 2 - Math.abs(x) * 0.866) < 0.2 ? R : Wt, (x, y, r) => r > 0.76 ? R : txt('30', x, y, 1.0, 0.75) ? K : Wt, (x, y) => arrow(x, y) ? Wt : Bl, (x, y) => Math.max(Math.abs(x), Math.abs(y)) > 0.92 || (Math.abs(y - 0.35) < 0.08 && Math.abs(x) < 0.6) || (Math.abs(y) < 0.08 && x > -0.6 && x < 0.3) || (Math.abs(y + 0.35) < 0.08 && x > -0.6 && x < 0.5) ? Wt : Bl, (x, y) => Math.min(0.5 + y, 0.5 - y / 2 - Math.abs(x) * 0.866) < 0.15 ? R : Math.abs(x) < 0.06 && y > -0.1 && y < 0.4 || Math.hypot(x, y + 0.24) < 0.07 ? K : Wt, (x, y, r) => r > 0.76 ? R : Wt, (x, y) => arrow(x, y) ? Wt : Bl, () => [124, 126, 128]];
    Object.assign(shapes, mat('pt_signs', { baseColorMap: rgb(S + 'signs_b.color.png', 14 * 128, 128, (u, v) => { const i = Math.min(13, Math.floor(u * 14)), x = (u * 14 - i - 0.5) / 0.48, y = (v - 0.5) / 0.48; return D[i](x, y, Math.hypot(x, y)); }), normalMap: flatn, roughnessFactor: 0.45 }));
  }
  simple('pt_iron', [44, 46, 46], 8, 0.3, 0.6);
  simple('pt_rosso', [168, 36, 32], 6, 0.2, 0.5); simple('pt_giallo', [206, 164, 34], 6, 0.2, 0.55); simple('pt_blu', [36, 76, 142], 6, 0.2, 0.5); simple('pt_bianco', [226, 226, 222], 6, 0.12, 0.55); simple('pt_vetro_p', [118, 142, 148], 4, 0.15, 0.12); simple('pt_filo', [34, 34, 36], 4, 0.1, 0.7); simple('pt_palofilo', [92, 104, 98], 8, 0.25, 0.6); simple('pt_bronzo', [74, 84, 70], 8, 0.4, 0.5);
  Object.assign(shapes, mat('pt_mattoni', { baseColorMap: rgb(S + 'mattoni_b.color.png', 512, 512, (u, v) => { const r = Math.floor(v * 40), a = (u * 12 + (r % 2) * 0.5) % 1, b = (v * 40) % 1, m = Math.min(a, 1 - a) < 0.04 || b < 0.16, k = 0.75 + 0.5 * fbm(u, v, 24, 120, 3); return m ? [142, 134, 122] : [154 * k, 88 * k, 62 * k]; }), normalMap: flatn, roughnessFactor: 0.9 }, { annotation: 'BUILDINGS' }));
  Object.assign(shapes, mat('pt_fermata', { baseColorMap: rgb(S + 'fermata_b.color.png', 128, 192, (u, v) => { const x = u * 2 - 1, y = v * 3; if (Math.min(u, 1 - u) < 0.05 || Math.min(v, 1 - v) < 0.035) return [230, 230, 226]; if (y > 1.35) { const b = box(x, -0.55, 0.55) && y > 1.75 && y < 2.55, w = b && y > 2.1 && y < 2.4 && Math.abs((x * 3) % 1) < 0.8, r = Math.hypot(Math.abs(x) - 0.34, y - 1.72) < 0.12; return w ? [40, 90, 160] : b || r ? [236, 236, 232] : [32, 86, 158]; } return y > 1.2 ? [226, 150, 30] : (y * 7) % 1 < 0.45 && box(x, -0.7, 0.7) ? [70, 74, 80] : [234, 234, 230]; }), normalMap: flatn, roughnessFactor: 0.5 }));
  simple('pt_prato', [98, 108, 66], 28, 0.7, 1, { annotation: 'NATURE', groundType: 'GRASS' }); simple('pt_fontana', [70, 98, 96], 5, 0.25, 0.06); simple('pt_zampillo', [226, 236, 240], 6, 0.1, 0.2, { translucent: true, translucentBlendOp: 'LerpAlpha', castShadows: false }); shapes.pt_zampillo.Stages[0].opacityFactor = 0.45;
  simple('pt_deck', [72, 72, 74], 32, 0.3, 0.85, { annotation: 'ASPHALT', groundType: 'ASPHALT' }); simple('pt_bark', [96, 76, 60], 10, 0.6, 1);
  simple('pt_leaf', [70, 92, 44], 20, 1, 1, { annotation: 'NATURE' }); simple('pt_leaf_pine', [52, 78, 42], 24, 1, 1, { annotation: 'NATURE' });
  write(path.join(root, 'art/shapes/main.materials.json'), JSON.stringify(shapes, null, 1));

  // ---- acqua ----
  const W = 'art/water/';
  return {
    ripple: normal(W + 'ripple.normal.png', 512, 512, (u, v) => fbm(u, v, 8, 81, 5), 4),
    foam: rgb(W + 'foam.color.png', 256, 256, (u, v) => { const c = 255 * smooth((fbm(u, v, 12, 83, 4) - 0.5) * 5); return [c, c, c]; }),
    depth: rgb(W + 'depth.color.png', 256, 16, u => [lerp(96, 8, u), lerp(146, 38, u), lerp(140, 62, u)]),
  };
}
