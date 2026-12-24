import { clamp, fbm2, noise2, smoothstep } from '../../../core/math';
import { CORAL, DEPTH } from './land';

// The west side of the lagoon of Lizard Island. The satellite gives the shape of the reef, the sand and the drop-off in cells of
// 5 m. What it is too coarse to see is added here: coral heads on the sand, gullies and humps in the reef.
// The boat lies at the origin, over sand, with the reef to the south-west and deep water to the north and west.

interface Grid { size: number; n: number; step: number; data: string }
/** Smooth lookup (quadratic B-spline). Outside of the grid it repeats the edge. */
function reader(g: Grid) {
  const s = atob(g.data), v = new Float32Array(s.length), { n } = g, cell = g.size / n;
  for (let i = 0; i < v.length; i++) v[i] = s.charCodeAt(i) * g.step;
  return (x: number, z: number) => {
    const u = clamp((x + g.size / 2) / cell - 0.5, 1, n - 2), w = clamp((z + g.size / 2) / cell - 0.5, 1, n - 2);
    const i = Math.round(u), j = Math.round(w), a = u - i, b = w - j, k = j * n + i;
    const x0 = 0.5 * (0.5 - a) ** 2, x1 = 0.75 - a * a, x2 = 0.5 * (0.5 + a) ** 2;
    return 0.5 * (0.5 - b) ** 2 * (x0 * v[k - n - 1] + x1 * v[k - n] + x2 * v[k - n + 1])
      + (0.75 - b * b) * (x0 * v[k - 1] + x1 * v[k] + x2 * v[k + 1])
      + 0.5 * (0.5 + b) ** 2 * (x0 * v[k + n - 1] + x1 * v[k + n] + x2 * v[k + n + 1]);
  };
}
const depthAt = reader(DEPTH), coralAt = reader(CORAL);

/** The bow points at the island. f = metres ahead of the angler, r = metres to the right. */
export const HEADING = 52;
const SIN = Math.sin((HEADING * Math.PI) / 180), COS = Math.cos((HEADING * Math.PI) / 180);
export const ahead = (x: number, z: number) => x * SIN - z * COS;
export const right = (x: number, z: number) => x * COS + z * SIN;
export const toWorld = (f: number, r: number): [x: number, z: number] => [f * SIN + r * COS, -f * COS + r * SIN];

export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);

interface Head { x: number; z: number; r: number; /** Depth of the top. */ top: number }
/** Coral heads in casting range: metres ahead, metres to the right, radius, depth of the top. */
const NEAR: Head[] = ([[9.5, 4.6, 2.3, 1.15], [7.4, -5.2, 1.5, 1.9], [17, -2.5, 3.1, 0.95], [15.5, 13, 2.6, 1.05], [27, 6, 3.6, 0.8], [25, -14, 2.8, 1.6], [2, 11.5, 2.2, 1.1], [-6, 8.4, 1.6, 1.4], [38, -5, 4.2, 0.85], [36, 19, 3.8, 0.9], [-1.5, -10.5, 2, 2.4]] as const)
  .map(([f, r, radius, top]) => { const [x, z] = toWorld(f, r); return { x, z, r: radius, top }; });
const CELL = 19, cells = new Map<number, Head | null>();
/** More of them all over the lagoon, one at most in each cell. */
function headIn(i: number, j: number) {
  const key = (i + 100) * 1000 + j;
  let h = cells.get(key);
  if (h === undefined) {
    const a = noise2(i * 7.31 + 0.5, j * 5.17 + 0.5), b = noise2(i * 3.7 + 40.2, j * 9.1 + 0.3), c = noise2(i * 5.9 + 0.1, j * 2.3 + 70.7);
    const x = (i + 0.25 + 0.5 * a) * CELL, z = (j + 0.25 + 0.5 * b) * CELL, d = depthAt(x, z);
    h = c > 0.42 && d > 2 && d < 10 && Math.hypot(x, z) > 46 ? { x, z, r: 1.8 + 3.4 * c * a, top: Math.max(0.8, d * (0.25 + 0.4 * b)) } : null;
    cells.set(key, h);
  }
  return h;
}
const found = { lift: 0, top: 0 };
/** How far a point lies on a coral head: 0 = off it, 1 = on its top. */
function heads(x: number, z: number) {
  found.lift = 0; found.top = 0;
  const wobble = 1 + 0.55 * fbm2(x * 0.55, z * 0.55, 2);
  const test = (h: Head) => {
    const dx = x - h.x, dz = z - h.z, d2 = dx * dx + dz * dz;
    if (d2 > h.r * h.r * 3.2) return;
    const k = 1 - smoothstep(0.55, 1.12, Math.sqrt(d2) / (h.r * wobble));
    if (k > found.lift) { found.lift = k; found.top = h.top; }
  };
  if (x * x + z * z < 2500) for (const h of NEAR) test(h);
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  const h = headIn(i, j); if (h) test(h);
  return found;
}

/** Share of the bed that is reef, 0 = open sand .. 1 = coral all over. Its edges are ragged. */
export function reef(x: number, z: number) {
  const d = depthAt(x, z), ragged = 0.5 * fbm2(x / 6.5 + 3, z / 6.5, 4);
  const flat = smoothstep(0.52, 0.68, coralAt(x, z) + ragged) * smoothstep(17, 12, d);
  // Below the edge of the reef the slope is coral too, although it is too dark there for the satellite to say.
  const slope = smoothstep(4.5, 6, d) * smoothstep(17, 12, d) * smoothstep(0.42, 0.6, clump(x, z, 8, 6) + ragged);
  return Math.max(flat, slope, smoothstep(0.12, 0.4, heads(x, z).lift));
}

export function height(x: number, z: number) {
  const d = depthAt(x, z), c = smoothstep(0.35, 0.75, coralAt(x, z)) * smoothstep(17, 11, d), h = heads(x, z);
  // Reefs grow in humps with sandy gullies between them. Open sand only rolls a little.
  const hump = fbm2(x / 5.2 + 8, z / 5.2, 4), gully = Math.abs(fbm2(x / 13 + 2, z / 13 + 7, 3));
  let y = -d + c * (1.5 * hump + 0.35 - 0.9 * smoothstep(0.07, 0, gully)) + (1 - c) * 0.22 * fbm2(x / 11, z / 11, 3);
  if (h.lift > 0) y = Math.max(y, y + (-h.top - y) * h.lift + 0.7 * fbm2(x * 0.9, z * 0.9, 3) * h.lift);
  // Living coral stops where low tide would dry it out.
  const top = -0.62;
  return y > top - 0.4 ? top - 0.4 * Math.exp(-(y - top + 0.4) / 0.4) : y;
}

/** The tide drains the lagoon past the end of the reef, to the north-west. */
export function flow(x: number, z: number): [number, number] {
  const v = 0.07 + 0.06 * smoothstep(30, 0, Math.hypot(x, z)), eddy = 0.5 * fbm2(x / 27, z / 27, 2);
  return [(-0.75 - 0.6 * eddy) * v, (-0.6 + 0.75 * eddy) * v];
}
