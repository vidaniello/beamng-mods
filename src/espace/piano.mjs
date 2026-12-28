// Geometria piana per i pannelli: divide il piano lungo le linee di taglio, ritira i contorni, riempie con triangoli regolari.
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const area = P => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return s / 2; };
export function dentro(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
export function dalBordo(P, x, y) { let m = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1e-12))); m = Math.min(m, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y)); } return m; }
export function ricampiona(P, passo, chiuso = false, angolo = 35) { // passo regolare, tenendo gli spigoli
  const Q = chiuso ? [...P, P[0]] : P, tieni = [0]; for (let i = 1; i < Q.length - 1; i++) { const a = Math.atan2(Q[i][1] - Q[i - 1][1], Q[i][0] - Q[i - 1][0]), b = Math.atan2(Q[i + 1][1] - Q[i][1], Q[i + 1][0] - Q[i][0]); let d = Math.abs(a - b); if (d > Math.PI) d = 2 * Math.PI - d; if (d > angolo * Math.PI / 180) tieni.push(i); } tieni.push(Q.length - 1);
  const o = []; for (let k = 1; k < tieni.length; k++) { const S = Q.slice(tieni[k - 1], tieni[k] + 1), L = [0]; for (let i = 1; i < S.length; i++) L.push(L[i - 1] + dist(S[i], S[i - 1])); const tot = L.at(-1), n = Math.max(1, Math.round(tot / passo)); let j = 0; for (let i = 0; i < n; i++) { const t = tot * i / n; while (j < S.length - 2 && L[j + 1] < t) j++; const f = (t - L[j]) / (L[j + 1] - L[j] || 1); o.push([S[j][0] + (S[j + 1][0] - S[j][0]) * f, S[j][1] + (S[j + 1][1] - S[j][1]) * f]); } }
  if (!chiuso) o.push(Q.at(-1)); return o.filter((p, i) => !i || dist(p, o[i - 1]) > 1e-6);
}
export const liscia = (P, giri = 1) => { for (let g = 0; g < giri; g++) P = P.map((p, i) => i && i < P.length - 1 ? [0, 1].map(k => P[i - 1][k] * .25 + p[k] * .5 + P[i + 1][k] * .25) : p); return P; };
export const allunga = (P, a = .03, b = a) => { const e = (p, q, l) => { const d = dist(p, q) || 1; return [p[0] + (p[0] - q[0]) / d * l, p[1] + (p[1] - q[1]) / d * l]; }, k = Math.min(3, P.length - 1); return [...(a ? [e(P[0], P[k], a)] : []), ...P, ...(b ? [e(P.at(-1), P.at(-1 - k), b)] : [])]; };

// facce del piano diviso dalle polilinee (gli estremi liberi vengono tolti)
export function facce(curve) {
  const seg = []; curve.forEach((P, c) => { for (let i = 1; i < P.length; i++) if (dist(P[i], P[i - 1]) > 1e-7) seg.push({ a: P[i - 1], b: P[i], t: [], c }); });
  for (let i = 0; i < seg.length; i++) for (let j = i + 1; j < seg.length; j++) {
    const s = seg[i], q = seg[j]; if (s.c === q.c && j === i + 1) continue; if (Math.max(s.a[0], s.b[0]) < Math.min(q.a[0], q.b[0]) - 1e-6 || Math.max(q.a[0], q.b[0]) < Math.min(s.a[0], s.b[0]) - 1e-6 || Math.max(s.a[1], s.b[1]) < Math.min(q.a[1], q.b[1]) - 1e-6 || Math.max(q.a[1], q.b[1]) < Math.min(s.a[1], s.b[1]) - 1e-6) continue;
    const d1 = [s.b[0] - s.a[0], s.b[1] - s.a[1]], d2 = [q.b[0] - q.a[0], q.b[1] - q.a[1]], D = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(D) < 1e-14) continue;
    const w = [q.a[0] - s.a[0], q.a[1] - s.a[1]], t = (w[0] * d2[1] - w[1] * d2[0]) / D, u = (w[0] * d1[1] - w[1] * d1[0]) / D; if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) continue; const p = [s.a[0] + d1[0] * t, s.a[1] + d1[1] * t]; s.t.push([t, p]); q.t.push([u, p]);
  }
  const V = [], cel = new Map(), nodo = p => { const x = Math.round(p[0] / 2e-5), y = Math.round(p[1] / 2e-5); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = cel.get((x + i) + ',' + (y + j)); if (k !== undefined) return k; } cel.set(x + ',' + y, V.length); V.push(p); return V.length - 1; };
  const vic = []; const lega = (a, b) => { if (a === b) return; (vic[a] ??= new Set()).add(b); (vic[b] ??= new Set()).add(a); };
  for (const s of seg) { const L = [[0, s.a], ...s.t.sort((a, b) => a[0] - b[0]), [1, s.b]].map(x => nodo(x[1])); for (let i = 1; i < L.length; i++) lega(L[i - 1], L[i]); }
  let coda = vic.map((s, i) => i).filter(i => vic[i]?.size === 1); while (coda.length) { const i = coda.pop(); if (vic[i]?.size !== 1) continue; const [j] = vic[i]; vic[i].delete(j); vic[j].delete(i); if (vic[j].size === 1) coda.push(j); }
  const ord = vic.map((s, i) => s ? [...s].sort((a, b) => Math.atan2(V[a][1] - V[i][1], V[a][0] - V[i][0]) - Math.atan2(V[b][1] - V[i][1], V[b][0] - V[i][0])) : []), fatto = new Set(), out = [];
  ord.forEach((L, a) => L.forEach(b => { if (fatto.has(a + '>' + b)) return; const F = []; let p = a, q = b; do { fatto.add(p + '>' + q); F.push(V[p]); const O = ord[q], n = O[(O.indexOf(p) - 1 + O.length) % O.length]; p = q; q = n; } while (!(p === a && q === b) && F.length < 1e5); if (area(F) > 1e-6) out.push(F); }));
  return out;
}
export function faccia(F, x, y, nome = '') { // la piu' piccola che contiene il punto
  const L = F.filter(P => dentro(P, x, y)).sort((a, b) => area(a) - area(b)); if (!L.length) throw new Error(`nessuna faccia in ${nome} (${x}, ${y})`); return L[0];
}
// contorno ritirato verso l'interno di d (antiorario = interno a sinistra)
export function ritira(P, d) { const n = P.length; return P.map((p, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], u = dist(a, p) || 1, v = dist(p, b) || 1, n1 = [-(p[1] - a[1]) / u, (p[0] - a[0]) / u], n2 = [-(b[1] - p[1]) / v, (b[0] - p[0]) / v]; let m = [n1[0] + n2[0], n1[1] + n2[1]]; const l = Math.hypot(...m) || 1; m = [m[0] / l, m[1] / l]; const c = Math.max(.45, m[0] * n1[0] + m[1] * n1[1]); return [p[0] + m[0] * d / c, p[1] + m[1] * d / c]; }); }
export const inversa = P => [...P].reverse();
export const antiorario = P => area(P) < 0 ? inversa(P) : P;

// Delaunay incrementale con scambi; restituisce terne di indici
export function delaunay(P) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } const m = Math.max(x1 - x0, y1 - y0) || 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, n = P.length;
  const X = P.map(p => p[0]), Y = P.map(p => p[1]); X.push(cx - 30 * m, cx + 30 * m, cx); Y.push(cy - 20 * m, cy - 20 * m, cy + 30 * m);
  const T = [n, n + 1, n + 2], A = [-1, -1, -1]; // A[3t+k] = triangolo opposto al vertice k
  const ori = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);
  const cerchio = (a, b, c, d) => { const ax = X[a] - X[d], ay = Y[a] - Y[d], bx = X[b] - X[d], by = Y[b] - Y[d], ex = X[c] - X[d], ey = Y[c] - Y[d]; return (ax * ax + ay * ay) * (bx * ey - ex * by) - (bx * bx + by * by) * (ax * ey - ex * ay) + (ex * ex + ey * ey) * (ax * by - bx * ay) > 1e-18; };
  const lato = (t, v) => T[3 * t] === v ? 0 : T[3 * t + 1] === v ? 1 : 2, metti = (t, a, b, c, na, nb, nc) => { T[3 * t] = a; T[3 * t + 1] = b; T[3 * t + 2] = c; A[3 * t] = na; A[3 * t + 1] = nb; A[3 * t + 2] = nc; }, cambia = (t, da, a) => { if (t < 0) return; for (let k = 0; k < 3; k++) if (A[3 * t + k] === da) A[3 * t + k] = a; };
  let ult = 0; const passo = 1 / Math.sqrt(n || 1) * m, ordine = P.map((_, i) => i).sort((a, b) => { const u = Math.floor((Y[a] - y0) / passo / 2), v = Math.floor((Y[b] - y0) / passo / 2); return u - v || (u & 1 ? X[b] - X[a] : X[a] - X[b]); });
  for (const p of ordine) {
    let t = ult, giri = 0; for (;;) { let via = -1; for (let k = 0; k < 3; k++) if (ori(T[3 * t + (k + 1) % 3], T[3 * t + (k + 2) % 3], p) < -1e-15) { via = A[3 * t + k]; if (via >= 0) break; } if (via < 0 || ++giri > 1e5) break; t = via; }
    const [a, b, c] = [T[3 * t], T[3 * t + 1], T[3 * t + 2]], [na, nb, nc] = [A[3 * t], A[3 * t + 1], A[3 * t + 2]], u = T.length / 3, v = u + 1; metti(t, p, b, c, na, u, v); metti(u, a, p, c, t, nb, v); metti(v, a, b, p, t, u, nc); cambia(nb, t, u); cambia(nc, t, v);
    const pila = [t, u, v]; while (pila.length) { const s = pila.pop(), k = lato(s, p), o = A[3 * s + k]; if (o < 0) continue; const e = T[3 * s + (k + 1) % 3], f = T[3 * s + (k + 2) % 3], j = [0, 1, 2].find(q => A[3 * o + q] === s), d = T[3 * o + j]; if (!cerchio(p, e, f, d)) continue; const n1 = A[3 * s + (k + 1) % 3], n2 = A[3 * s + (k + 2) % 3], m1 = A[3 * o + lato(o, e)], m2 = A[3 * o + lato(o, f)]; metti(s, p, e, d, m2, o, n2); metti(o, p, d, f, m1, n1, s); cambia(m2, o, s); cambia(n1, s, o); pila.push(s, o); }
    ult = t;
  }
  const o = []; for (let t = 0; t < T.length; t += 3) if (T[t] < n && T[t + 1] < n && T[t + 2] < n) o.push([T[t], T[t + 1], T[t + 2]]); return o;
}
// riempie un contorno (con eventuali buchi) con triangoli di lato circa "passo"; i lati del contorno restano sempre rispettati
export function riempi(fuori, buchi = [], passo = .035, extra = []) {
  const anelli = [antiorario(fuori), ...buchi.map(b => inversa(antiorario(b)))], P = [], lati = []; for (const R of anelli) { const o = P.length; R.forEach((p, i) => { P.push(p); lati.push([o + i, o + (i + 1) % R.length]); }); } const nb = P.length;
  const ok = (x, y) => dentro(anelli[0], x, y) && !anelli.slice(1).some(b => dentro(b, x, y)), lib = (x, y, d) => anelli.every(b => dalBordo(b, x, y) > d);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of anelli[0]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const h = passo * .866; for (let j = Math.ceil(y0 / h); j * h < y1; j++) for (let i = Math.ceil(x0 / passo) - 1; i * passo < x1 + passo; i++) { const x = (i + (j & 1 ? .5 : 0)) * passo, y = j * h; if (ok(x, y) && lib(x, y, passo * .55)) P.push([x, y]); } for (const p of extra) if (ok(...p) && lib(...p, passo * .2)) P.push(p);
  let tri, manca, giro = 0; do { tri = delaunay(P); const S = new Set(tri.flatMap(([a, b, c]) => [a + ',' + b, b + ',' + c, c + ',' + a])); manca = 0; for (let i = lati.length - 1; i >= 0; i--) { const [a, b] = lati[i]; if (!S.has(a + ',' + b) && !S.has(b + ',' + a)) { if (dist(P[a], P[b]) < 1e-5) continue; P.push([(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2]); lati.splice(i, 1, [a, P.length - 1], [P.length - 1, b]); manca++; } } } while (manca && ++giro < 8);
  tri = tri.filter(([a, b, c]) => { const x = (P[a][0] + P[b][0] + P[c][0]) / 3, y = (P[a][1] + P[b][1] + P[c][1]) / 3; return ok(x, y) && Math.abs(area([P[a], P[b], P[c]])) > 1e-11; }).map(t => area(t.map(i => P[i])) < 0 ? [t[0], t[2], t[1]] : t);
  return { P, tri, nb };
}
