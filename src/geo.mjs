// Proiezioni: WGS84 -> trasversa di Mercatore (ellissoidica, serie di Snyder).
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP2 = E2 / (1 - E2);

function meridianArc(phi) {
  return A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * phi
    - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * phi)
    - (35 * E2 ** 3 / 3072) * Math.sin(6 * phi));
}

export function tm(lat, lon, lon0, k0) {
  const phi = lat * Math.PI / 180, dl = (lon - lon0) * Math.PI / 180;
  const s = Math.sin(phi), c = Math.cos(phi), t = Math.tan(phi) ** 2;
  const N = A / Math.sqrt(1 - E2 * s * s), C = EP2 * c * c, a = dl * c;
  const x = k0 * N * (a + (1 - t + C) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * C - 58 * EP2) * a ** 5 / 120);
  const y = k0 * (meridianArc(phi) + N * Math.tan(phi) * (a * a / 2 + (5 - t + 9 * C + 4 * C * C) * a ** 4 / 24
    + (61 - 58 * t + t * t + 600 * C - 330 * EP2) * a ** 6 / 720));
  return [x, y];
}

export const utm32 = (lat, lon) => { const [x, y] = tm(lat, lon, 9, 0.9996); return [x + 500000, y]; };

// Sistema locale della mappa: metri, origine al centro, x = est, y = nord.
// center.shift = [dx, dy] sposta l'origine senza cambiare proiezione: cosi' mappe e riquadri vicini combaciano al millimetro.
export function localProjection(center) {
  const [, y0] = tm(center.lat, center.lon, center.lon, 1), [sx, sy] = center.shift ?? [0, 0];
  const forward = (lat, lon) => { const [x, y] = tm(lat, lon, center.lon, 1); return [x + sx, y - y0 + sy]; };
  // Inversa numerica: basta qualche iterazione su un'area di pochi km.
  const inverse = (x, y) => {
    let lat = center.lat, lon = center.lon;
    for (let i = 0; i < 6; i++) {
      const [px, py] = forward(lat, lon); // forward comprende gia' lo spostamento
      lat += (y - py) / 111050;
      lon += (x - px) / (111320 * Math.cos(lat * Math.PI / 180));
    }
    return [lat, lon];
  };
  return { forward, inverse };
}
