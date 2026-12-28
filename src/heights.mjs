// Altezza degli edifici misurata dalla lunghezza delle ombre nell'ortofoto.
const D = Math.PI / 180;

// Elevazione solare per un dato azimut (gradi da nord, orario) in una data nota; prende il ramo diurno.
export function sunElevation(lat, decl, az) {
  let best = null;
  for (let H = -110; H <= 110; H += 0.05) {
    const s = Math.sin(lat * D) * Math.sin(decl * D) + Math.cos(lat * D) * Math.cos(decl * D) * Math.cos(H * D), el = Math.asin(s);
    let a = Math.atan2(-Math.cos(decl * D) * Math.sin(H * D), Math.sin(decl * D) * Math.cos(lat * D) - Math.cos(decl * D) * Math.sin(lat * D) * Math.cos(H * D)) / D; if (a < 0) a += 360;
    const d = Math.abs(a - az); if (el > 0 && (!best || d < best[0])) best = [d, el / D];
  }
  return best[1];
}

// Le ombre partono dai muri: si cerca l'azimut per cui, appena fuori dai muri in ombra, e' piu' scuro che sul lato opposto.
export function shadowAzimuth(list, M, blocked) {
  const res = [];
  for (let az = 60; az <= 300; az += 2) {
    const dx = -Math.sin(az * D), dy = -Math.cos(az * D); let s = 0, n = 0;
    for (let k = 0; k < list.length; k += 3) {
      const r = list[k].outer; if (list[k].a < 80) continue;
      for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 6) continue;
        const c = ((q[1] - p[1]) * dx - (q[0] - p[0]) * dy) / l; if (Math.abs(c) < 0.25) continue;
        const X = (p[0] + q[0]) / 2 + Math.sign(c) * (q[1] - p[1]) / l * 3, Y = (p[1] + q[1]) / 2 - Math.sign(c) * (q[0] - p[0]) / l * 3; // 3 m fuori dal muro, dal lato della direzione
        const X2 = (p[0] + q[0]) / 2 + (q[1] - p[1]) / l * 3, Y2 = (p[1] + q[1]) / 2 - (q[0] - p[0]) / l * 3;
        if (blocked(X2, Y2)) continue; s += -c * Math.min(160, M.lum(X2, Y2)); n++;
      }
    }
    res.push([s / n, az]);
  }
  return res.sort((a, b) => b[0] - a[0])[0][1];
}

// Scarto (m) tra ingombro OSM e tetto visibile nella foto: si cercano i bordi piu' netti, poi si smorza verso la mediana dei vicini.
export function register(list, M) {
  const S = list.map(b => { // campioni sul perimetro con la normale del muro
    const s = []; for (const r of b.rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1.5) continue; for (let t = 0.75; t < l; t += 1.5) s.push([p[0] + (q[0] - p[0]) * t / l, p[1] + (q[1] - p[1]) * t / l, (q[1] - p[1]) / l, -(q[0] - p[0]) / l]); }
    if (s.length > 80) { const k = s.length / 80; return Array.from({ length: 80 }, (_, i) => s[Math.floor(i * k)]); } return s;
  });
  const score = (s, dx, dy) => { let a = 0; for (const [x, y, nx, ny] of s) a += Math.min(60, Math.abs(M.lum(x + dx + nx * 0.9, y + dy + ny * 0.9) - M.lum(x + dx - nx * 0.9, y + dy - ny * 0.9))); return a / s.length; };
  const best = (s, c, pen) => {
    let b = [-1e9, 0, 0]; const tr = (x, y) => { const v = score(s, x, y) - pen * Math.hypot(x - c[0], y - c[1]); if (v > b[0]) b = [v, x, y]; };
    for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) tr(x, y);
    const [, X, Y] = b; for (const y of [-0.5, 0, 0.5]) for (const x of [-0.5, 0, 0.5]) if (x || y) tr(X + x, Y + y); return b;
  };
  const raw = S.map(s => s.length < 4 ? null : best(s, [0, 0], 0.3)), cell = new Map(), C = 150, key = (i, j) => i * 1000 + j;
  list.forEach((b, i) => { if (raw[i] && b.a > 90) { const k = key(Math.floor(b.c[0] / C), Math.floor(b.c[1] / C)); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(raw[i]); } });
  const med = a => a.sort((x, y) => x - y)[a.length >> 1];
  return list.map((b, i) => {
    const n = []; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) n.push(...cell.get(key(Math.floor(b.c[0] / C) + u, Math.floor(b.c[1] / C) + v)) ?? []);
    const c = n.length > 4 ? [med(n.map(q => q[1])), med(n.map(q => q[2]))] : [0, 0]; if (S[i].length < 4) return c;
    const r = best(S[i], c, 2.2); return [r[1], r[2]];
  });
}

export function measure(list, M, blocked, az, el, shift = null) {
  if (shift) list = list.map((b, i) => ({ ...b, rings: b.rings.map(r => r.map(p => [p[0] + shift[i][0], p[1] + shift[i][1]])) }));
  const dx =-Math.sin(az * D), dy = -Math.cos(az * D), tan = Math.tan(el * D), max = 34 / tan, st = 0.4, out = new Map();
  const green = (x, y) => { const o = M.px(x, y), d = M.d; return d[o + 1] > d[o] + 6 && d[o + 1] > d[o + 2] + 6; };
  for (const b of list) {
    const hs = [];
    for (const r of b.rings) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 3) continue;
      if (((q[1] - p[1]) * dx - (q[0] - p[0]) * dy) / l < 0.3) continue; // solo muri rivolti verso l'ombra
      for (let t = 1.2; t < l - 1; t += 1.5) {
        const x = p[0] + (q[0] - p[0]) * t / l, y = p[1] + (q[1] - p[1]) * t / l, v = [];
        for (let s = 1.2; s < max + 4; s += st) { const X = x + dx * s, Y = y + dy * s; if (blocked(X, Y) || green(X, Y)) break; v.push(M.lum(X, Y)); }
        if (v.length < 9) continue;
        // confine ombra/sole: massimo salto tra media prima e media dopo, con il prima tutto scuro
        let pre = 0, best = null; const W = 6;
        for (let k = 0; k + W < v.length; k++) {
          pre += v[k]; if (k < 3) continue; const m = pre / (k + 1); if (m > 62) break;
          let a = 0; for (let j = 1; j <= W; j++) a += v[k + j]; a /= W; const jump = a - (v[k] + v[k - 1] + v[k - 2]) / 3;
          if (a > m + 26 && a > 1.55 * m && (!best || jump > best[0])) best = [jump, k];
        }
        if (best) hs.push((1.2 + best[1] * st) * tan);
      }
    }
    if (hs.length < 4) continue;
    hs.sort((a, c) => a - c); const md = hs[hs.length >> 1], iq = hs[Math.floor(hs.length * 0.75)] - hs[Math.floor(hs.length * 0.25)];
    if (iq < Math.max(2.5, md * 0.35) && md > 2) out.set(b.id, { h: md, n: hs.length });
  }
  return out;
}
