import { clamp, fbm2, noise2, smoothstep } from '../../../core/math';

/**
 * Where the Río Eléctrico runs into the Río de las Vueltas. The course of both rivers was traced from the satellite picture of
 * 4 April 2026, and the hills come from the elevation data. The player stands on the east bank and looks west over the gravel plain.
 */

/** Metres above the water every 60 m, from 480 m north-west of the origin. */
const RELIEF = [
  [4, 3, 2, 3, 2, 1, 2, 2, 2, 3, 5, 8, 6, 3, 3, 3, 3],
  [4, 4, 2, 2, 1, 2, 3, 3, 2, 2, 2, 3, 2, 3, 3, 4, 7],
  [5, 3, 2, 1, 3, 4, 3, 2, 2, 2, 2, 3, 4, 7, 11, 19, 29],
  [7, 4, 2, 2, 1, 3, 3, 2, 2, 2, 4, 18, 29, 37, 47, 59, 73],
  [7, 4, 4, 3, 3, 1, 2, 7, 10, 13, 25, 60, 85, 92, 102, 116, 134],
  [5, 4, 4, 3, 3, 2, 2, 17, 34, 46, 60, 89, 118, 145, 169, 192, 219],
  [4, 4, 4, 3, 3, 2, 2, 10, 27, 42, 56, 79, 109, 141, 175, 212, 250],
  [4, 4, 4, 3, 3, 3, 2, 2, 14, 27, 39, 59, 90, 124, 153, 189, 233],
  [4, 4, 4, 3, 3, 3, 2, 2, 3, 12, 23, 39, 64, 97, 128, 162, 203],
  [4, 4, 4, 3, 3, 3, 2, 2, 1, 2, 9, 23, 40, 65, 93, 124, 163],
  [4, 4, 4, 3, 3, 3, 3, 2, 2, 1, 1, 8, 22, 42, 65, 92, 123],
  [4, 4, 3, 3, 3, 2, 3, 3, 2, 2, 1, 1, 7, 20, 39, 61, 91],
  [4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 1, 1, 5, 18, 34, 60],
  [5, 5, 4, 4, 4, 4, 4, 4, 4, 3, 3, 1, 1, 1, 3, 15, 34],
  [6, 6, 5, 4, 4, 3, 4, 5, 5, 5, 4, 2, 1, 1, 1, 2, 14],
  [6, 6, 6, 5, 5, 4, 4, 4, 4, 4, 4, 3, 1, 1, 1, 1, 2],
  [6, 5, 5, 5, 5, 4, 4, 4, 4, 4, 3, 3, 2, 1, 1, 1, 1],
];
const CELL = 60, N = RELIEF.length, HALF = (CELL * (N - 1)) / 2;
/** Smooth interpolation (Catmull-Rom), so that the hill has no creases. */
function relief(x: number, z: number) {
  const u = clamp((x + HALF) / CELL, 0, N - 1.001), v = clamp((z + HALF) / CELL, 0, N - 1.001), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
  const row = (r: number) => {
    const a = RELIEF[clamp(r, 0, N - 1)], p1 = a[i], p2 = a[i + 1], p0 = a[Math.max(i - 1, 0)], p3 = a[Math.min(i + 2, N - 1)];
    return p1 + 0.5 * s * (p2 - p0 + s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)));
  };
  const q0 = row(j - 1), q1 = row(j), q2 = row(j + 1), q3 = row(j + 2);
  return q1 + 0.5 * t * (q2 - q0 + t * (2 * q0 - 5 * q1 + 4 * q2 - q3 + t * (3 * (q1 - q2) + q3 - q0)));
}

/** A curve through evenly spaced values, tabulated once, with its slope. */
function curve(points: [number, number][], from: number, to: number) {
  const step = 2, n = Math.ceil((to - from) / step) + 1, y = new Float64Array(n);
  const at = (t: number) => {
    let i = 0;
    while (i < points.length - 2 && points[i + 1][0] < t) i++;
    const slope = (k: number) => { const a = points[Math.max(k - 1, 0)], b = points[Math.min(k + 1, points.length - 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], h = x1 - x0, u = clamp((t - x0) / h), u2 = u * u, u3 = u2 * u;
    return y0 * (2 * u3 - 3 * u2 + 1) + slope(i) * h * (u3 - 2 * u2 + u) + y1 * (3 * u2 - 2 * u3) + slope(i + 1) * h * (u3 - u2);
  };
  for (let i = 0; i < n; i++) y[i] = at(from + i * step);
  return (t: number): [value: number, slope: number] => {
    const u = clamp((t - from) / step, 0, n - 1.001), i = Math.floor(u);
    return [y[i] + (y[i + 1] - y[i]) * (u - i), (y[i + 1] - y[i]) / step];
  };
}

// The main river runs south-east. s = metres downstream, n = metres across, towards the east bank where the player stands.
const DX = 0.519, DZ = 0.855;
const along = (x: number, z: number) => x * DX + z * DZ;
const across = (x: number, z: number) => x * DZ - z * DX;
const COURSE: [number, number][] = [[-270, -400], [-262, -330], [-200, -272], [-143, -205], [-117, -130], [-76, -68], [-22, -10], [32, 43], [98, 88], [136, 142], [162, 240], [188, 310], [215, 400], [250, 520]];
const main = curve(COURSE.map(([x, z]) => [along(x, z), across(x, z)]), -520, 600);
// The Río Eléctrico comes in from the west. Its curve gives z for each x.
const side = curve([[-520, 150], [-400, 141], [-300, 146], [-215, 192], [-130, 188], [-60, 146], [10, 104], [70, 78]], -520, 70);

/** Where the two rivers meet, in metres downstream. */
export const JOIN = along(48, 74);
const mainWidth = (s: number) => 16.5 + 2 * Math.sin(s / 47 + 1) + 5 * smoothstep(JOIN - 50, JOIN + 5, s) * smoothstep(JOIN + 130, JOIN + 40, s);
const sideWidth = (x: number) => 8 + 1.6 * Math.sin(x / 31) + 4 * smoothstep(-20, 40, x);

/** Position in the main river: `t` is -1 at the gravel plain and 1 at the east bank, `edge` is metres to the water, negative in it. */
export function vueltas(x: number, z: number) {
  const s = along(x, z), [c, slope] = main(s), w = mainWidth(s), off = (across(x, z) - c) / Math.hypot(1, slope);
  return { s, slope, off, t: off / w, edge: Math.abs(off) - w };
}
export function electrico(x: number, z: number) {
  const [c, slope] = side(x), w = sideWidth(x), off = (z - c) / Math.hypot(1, slope);
  // Past its mouth it belongs to the main river.
  return { slope, t: off / w, edge: Math.max(Math.abs(off) - w, x - 62) };
}
/** Metres to the nearest water, negative in it. */
export const shore = (x: number, z: number) => Math.min(vueltas(x, z).edge, electrico(x, z).edge);

/** Pools and riffles. The deepest hole lies below the mouth of the Eléctrico, where both currents dig. */
const deepest = (s: number) => 1.6 + 0.5 * Math.sin(s / 29 + 1.2) + 1.75 * Math.exp(-(((s - JOIN - 22) / 34) ** 2)) + 0.35 * Math.exp(-(((s + 6) / 17) ** 2));

/** The beach where the player stands: gravel that shelves, between cut banks. */
const beach = (s: number) => Math.exp(-(((s - 1) / 17) ** 4));

export function height(x: number, z: number) {
  const m = vueltas(x, z), e = electrico(x, z), rough = fbm2(x * 0.45, z * 0.45, 4);
  let bed = 1e9;
  if (m.edge < 0) {
    // The current presses against the east bank, so the channel is there. The west side shelves up to the bars.
    const u = clamp((m.t + 1) / 2), lean = 1.35 - 0.25 * beach(m.s), profile = Math.pow(Math.sin(Math.PI * Math.pow(u, lean)), 0.95 + 0.35 * beach(m.s));
    bed = -deepest(m.s) * profile - 0.05 * smoothstep(0, -1.5, m.edge) + rough * 0.3 * smoothstep(0, -3, m.edge);
  }
  if (e.edge < 0) {
    const d = (0.75 + 0.25 * Math.sin(x / 17) + 0.6 * smoothstep(-10, 45, x)) * Math.pow(1 - e.t * e.t, 0.8);
    bed = Math.min(bed, -d - 0.05 * smoothstep(0, -1, e.edge) + rough * 0.22 * smoothstep(0, -2, e.edge));
  }
  if (bed < 1e8) return bed;

  const d = Math.min(m.edge, e.edge), far = relief(x, z);
  if (m.off > 0) {
    // East bank: a strip of gravel, a step up to the turf, then the hill.
    const b = 1.2 + 6.8 * beach(m.s), hill = smoothstep(14, 60, d);
    const step = 0.09 * Math.min(d, b) + 0.95 * smoothstep(b - 0.8, b + 2.6, d + 2 * fbm2(x * 0.19, z * 0.19, 2));
    const crags = fbm2(x * 0.024 + 7, z * 0.024, 5) * 7 * smoothstep(18, 70, d) * smoothstep(3, 14, far);
    return step + 0.03 * Math.max(d - b, 0) * (1 - hill) + Math.max(far - 1.2, 0.3) * hill + crags + rough * 0.4 * smoothstep(1, 6, d);
  }
  // The outwash plain: low bars and dry channels, drawn out along the flow of the Eléctrico.
  const v = z + 0.25 * x, bars = fbm2(x * 0.011, v * 0.045 + 3, 4), low = 0.05 * Math.min(d, 5) + 0.5 * smoothstep(1, 22, d) + bars * 2.3 * smoothstep(2, 26, d);
  const plain = Math.max(low, 0.06 + 0.012 * Math.min(d, 6)) + rough * 0.16 * smoothstep(0, 3, d);
  return plain + Math.max(far - 2, 0) * smoothstep(40, 130, d) + 0.6 * wooded(x, z);
}

/** 0 on the bare gravel of the plain, 1 on the old terraces around it, where trees grow. */
export function wooded(x: number, z: number) {
  const m = vueltas(x, z);
  if (m.off > 0) return smoothstep(2, 7, m.edge - 6.8 * beach(m.s));
  const wave = 26 * fbm2(x * 0.02, z * 0.02 + 5, 3);
  const north = smoothstep(-112, -132, z + 0.16 * (x + 150) + wave), south = smoothstep(252, 276, z + 0.1 * x + wave);
  return Math.max(north, south) * smoothstep(1.5, 6, Math.min(m.edge, electrico(x, z).edge));
}

export function flow(x: number, z: number): [number, number] {
  const m = vueltas(x, z), e = electrico(x, z), eddy = fbm2(x * 0.09, z * 0.09, 2) * 0.35;
  let vx = 0, vz = 0;
  if (Math.abs(m.t) < 1) {
    // The beach lies in the lee of the bank above it. A float stays in the slack water there, beside the main current.
    const lee = 1 - 0.8 * smoothstep(-0.25, 0.55, m.t) * Math.exp(-(((m.s - 4) / 34) ** 4));
    const speed = lee * (1.25 / Math.sqrt(deepest(m.s) + 0.4)) * Math.pow(1 - m.t * m.t, 0.6), l = Math.hypot(1, m.slope), a = 1 / l - (m.slope / l) * eddy, b = m.slope / l + eddy / l;
    vx = (DX * a + DZ * b) * speed; vz = (DZ * a - DX * b) * speed;
  }
  if (e.edge < 0) {
    // The Eléctrico pushes out into the main river and is turned by it.
    const share = m.edge < 0 ? smoothstep(-9, 0, m.edge) : 1, speed = 1.35 * Math.pow(1 - e.t * e.t, 0.6) * share, l = Math.hypot(1, e.slope);
    vx += ((1 - e.slope * eddy) / l) * speed; vz += ((e.slope + eddy) / l) * speed;
  }
  return [vx, vz];
}

export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);
