import { clamp, fbm2, lerp, noise2, smoothstep } from '../../../core/math';
import { EAST, GREEN, LAND, SHORE, SOUTH } from './land';

// The land and the water of the First Cataract. Shores, hills, plants and current come from satellites; what they are too
// coarse to see (granite, coves, dunes) is added here. The origin is the west shore of a granite island. The desert is across
// the channel to the west, Elephantine to the east.

interface Grid { size: number; n: number; step: number; data: string }
/** Smooth lookup (quadratic B-spline). Outside of the grid it repeats the edge. */
function reader(g: Grid, signed: boolean) {
  const s = atob(g.data), v = new Float32Array(s.length), { n } = g, cell = g.size / n;
  for (let i = 0; i < v.length; i++) { const b = s.charCodeAt(i); v[i] = (signed && b > 127 ? b - 256 : b) * g.step; }
  return (x: number, z: number) => {
    const u = clamp((x + g.size / 2) / cell - 0.5, 1, n - 2), w = clamp((z + g.size / 2) / cell - 0.5, 1, n - 2);
    const i = Math.round(u), j = Math.round(w), a = u - i, b = w - j;
    const x0 = 0.5 * (0.5 - a) ** 2, x1 = 0.75 - a * a, x2 = 0.5 * (0.5 + a) ** 2, k = j * n + i;
    return 0.5 * (0.5 - b) ** 2 * (x0 * v[k - n - 1] + x1 * v[k - n] + x2 * v[k - n + 1])
      + (0.75 - b * b) * (x0 * v[k - 1] + x1 * v[k] + x2 * v[k + 1])
      + 0.5 * (0.5 + b) ** 2 * (x0 * v[k + n - 1] + x1 * v[k + n] + x2 * v[k + n + 1]);
  };
}
const shoreAt = reader(SHORE, true), landAt = reader(LAND, false), greenAt = reader(GREEN, false), eastAt = reader(EAST, true), southAt = reader(SOUTH, true);

export const SPAWN = { x: -7, z: 2 };
/** Rocks that stand in the river: x, z, radius. Fish wait behind them. */
export const SKERRIES: [number, number, number][] = [[-37, -31, 8], [-31, 27, 6], [-58, -86, 11], [-74, -8, 5], [-92, 62, 9], [-24, -66, 6]];
export const skerry = (x: number, z: number) => { let k = 0; for (const [a, b, r] of SKERRIES) k = Math.max(k, 1 - smoothstep(r * 0.35, r * 1.6, Math.hypot(x - a, z - b))); return k; };
export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);
/** Distance to a place, 1 within `inner` metres and 0 beyond `outer`. */
export const around = (x: number, z: number, px: number, pz: number, inner: number, outer: number) => 1 - smoothstep(inner, outer, Math.hypot(x - px, z - pz));

/** Metres from the shore, positive in the water. */
export function shore(x: number, z: number) {
  const d = shoreAt(x, z);
  if (Math.abs(d) > 30 || Math.hypot(x, z) > 420) return d;
  return d + fbm2(x * 0.06 + 3, z * 0.06, 3) * 9 + fbm2(x * 0.4, z * 0.4, 2) * 0.9;
}
/** 1 on the desert side of the western channel, 0 on the islands. */
export const desert = (x: number, z: number) => smoothstep(15, -15, x + 0.55 * Math.max(z, -300) + 75 - 230 * smoothstep(-600, -680, z));
/** Share of the ground with plants, 0..1. Outside of the data there are none. */
export const green = (x: number, z: number) => (Math.max(Math.abs(x), Math.abs(z)) < 780 ? greenAt(x, z) : 0);

/** Bare granite that breaks through the soil of the islands, 0..1. */
export function granite(x: number, z: number) {
  const k = fbm2(x * 0.052 + 11, z * 0.052, 3) + 0.35 * fbm2(x * 0.19, z * 0.19, 2);
  return smoothstep(0.02, 0.2, k) * smoothstep(5, 13, Math.hypot(x - SPAWN.x, z - SPAWN.z));
}

export function height(x: number, z: number) {
  const d = shore(x, z), w = desert(x, z), far = Math.hypot(x, z) > 420;
  if (d > 0) {
    const bed = -5.6 * (1 - Math.exp(-d / 15)) - 0.035 * d;
    const rock = far ? 0 : granite(x, z) * (1 - w) * (0.5 + 1.8 * smoothstep(3, 16, d));
    const shoal = far ? 0 : skerry(x, z);
    return Math.min(lerp(bed, Math.max(bed, -0.55), shoal) + rock * (1 - shoal) + fbm2(x * 0.3, z * 0.3, 3) * 0.55 * smoothstep(1, 6, d) + fbm2(x * 0.05, z * 0.05, 2) * 1.6 * smoothstep(6, 20, d), -0.02 - 0.05 * Math.min(d, 1));
  }
  const e = -d, dem = landAt(x, z);
  let sand = 0, island = 0;
  if (w > 0) {
    // Sand lies against the hill in long slopes. The bank itself is a low step.
    const dune = far ? 0 : fbm2(x * 0.018 + z * 0.01, z * 0.012 - 4, 3) * 5 * smoothstep(12, 70, e) + fbm2(x * 0.11, z * 0.11, 2) * 0.35 * smoothstep(2, 10, e);
    sand = 0.09 * Math.min(e, 14) + 0.5 * smoothstep(1, 5, e) + dem * smoothstep(4, 60, e) + dune;
  }
  if (w < 1) {
    const g = far ? 0 : granite(x, z), rough = far ? 0 : fbm2(x * 0.45, z * 0.45, 4);
    // Granite weathers into rounded steps.
    const steps = g * (0.45 + 0.75 * smoothstep(0.3, 0.7, clump(x, z, 9)) + 0.3 * smoothstep(0.35, 0.65, clump(x, z, 3.3, 4)) + rough * 0.4) * smoothstep(0, 3.5, e);
    island = 0.085 * Math.min(e, 5) + 0.7 * smoothstep(2.5, 8, e + 4 * fbm2(x * 0.12, z * 0.12, 2)) + dem * 0.55 * smoothstep(8, 55, e) + steps + rough * 0.22 * smoothstep(0, 4, e);
  }
  return Math.max(0.02 * Math.min(e, 1), sand * w + island * (1 - w));
}

/** The river runs north. It is quick where the granite leaves it little room. */
export function flow(x: number, z: number): [number, number] {
  const d = shore(x, z);
  if (d <= 0 || Math.max(Math.abs(x), Math.abs(z)) > 275) return [0, 0];
  const k = 0.75 * smoothstep(0, 9, d), u = eastAt(x, z), v = southAt(x, z), eddy = fbm2(x * 0.08, z * 0.08, 2) * 0.5;
  return [(u - v * eddy) * k, (v + u * eddy) * k];
}
