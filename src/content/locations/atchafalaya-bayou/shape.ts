import { clamp, fbm2, lerp, noise2, smoothstep } from '../../../core/math';
import { CYPRESS, SHORE } from './land';

// A dead-end bayou in Buffalo Cove. The shores and the share of cypress in the forest come from a satellite; what it is too
// coarse to see (hummocks, flooded hollows, the shelf where the trees stand in the water) is added here. The origin is in the
// bayou, 19 m from its east shore. It runs north to an island and south around a bend.

interface Grid { size: number; n: number; step: number; data: string }
/** Smooth lookup (quadratic B-spline). Outside of the grid it repeats the edge. */
function reader(g: Grid, signed: boolean) {
  const s = atob(g.data), v = new Float32Array(s.length), { n } = g, cell = g.size / n;
  for (let i = 0; i < v.length; i++) { const b = s.charCodeAt(i); v[i] = (signed && b > 127 ? b - 256 : b) * g.step; }
  return (x: number, z: number) => {
    const u = clamp((x + g.size / 2) / cell - 0.5, 1, n - 2), w = clamp((z + g.size / 2) / cell - 0.5, 1, n - 2);
    const i = Math.round(u), j = Math.round(w), a = u - i, b = w - j, k = j * n + i;
    const row = (o: number) => 0.5 * (0.5 - a) ** 2 * v[o - 1] + (0.75 - a * a) * v[o] + 0.5 * (0.5 + a) ** 2 * v[o + 1];
    return 0.5 * (0.5 - b) ** 2 * row(k - n) + (0.75 - b * b) * row(k) + 0.5 * (0.5 + b) ** 2 * row(k + n);
  };
}
const shoreAt = reader(SHORE, true), redAt = reader(CYPRESS, false);

/** At the outer end of the dock, which runs east from here to the bank. */
export const SPAWN = { x: 5.9, z: 0.1 };
/** The fishing camp stands on the one dry ridge of this shore. */
export const CAMP = { x: 37, z: 11 };

export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);
/** 1 within `inner` metres of a place and 0 beyond `outer`. */
export const around = (x: number, z: number, px: number, pz: number, inner: number, outer: number) => 1 - smoothstep(inner, outer, Math.hypot(x - px, z - pz));

/** Metres from the shore, positive in the bayou. */
export function shore(x: number, z: number) {
  const d = shoreAt(x, z);
  if (Math.abs(d) > 40 || Math.hypot(x, z) > 480) return d;
  return d + (fbm2(x * 0.05 + 3, z * 0.05, 3) * 13 + fbm2(x * 0.35, z * 0.35, 2) * 1.2) * smoothstep(6, 30, Math.hypot(x - 14, z));
}

/** Share of cypress among the trees. A belt of it lines every shore; the hardwoods stand behind on higher ground. */
export function cypress(x: number, z: number) {
  const belt = smoothstep(-55, -18, shoreAt(x, z)) * (0.45 + 0.55 * smoothstep(0.3, 0.55, clump(x, z, 34, 2)));
  return Math.max(smoothstep(0.2, 0.6, redAt(x, z)), belt);
}
/** The dry ridge with the camp and the path to the dock. */
export const ridge = (x: number, z: number) => Math.max(around(x, z, CAMP.x + 2, CAMP.z, 7, 20), around(x, z, 25, 4, 3, 11));

export function height(x: number, z: number) {
  const d = shore(x, z), near = Math.hypot(x, z) < 300;
  const rough = near ? fbm2(x * 0.4, z * 0.4, 3) : 0;
  // A shelf where trees can stand, then a soft slope into the channel.
  if (d > 0) return -0.24 - 0.3 * smoothstep(0, 5, d) - 2.9 * (1 - Math.exp(-Math.max(d - 4, 0) / 18)) + rough * 0.3 * smoothstep(0, 4, d) + (near ? fbm2(x * 0.07, z * 0.07, 2) * 0.9 * smoothstep(6, 22, d) : 0);
  const e = -d, wet = cypress(x, z), camp = ridge(x, z);
  // Under the cypress the forest floor lies just below the water, broken by hummocks. Elsewhere it is just dry.
  const floor = lerp(0.42, -0.3, wet) + (fbm2(x * 0.055 + 9, z * 0.055, 3) * 1.5 + fbm2(x * 0.24, z * 0.24, 2) * 0.32) * smoothstep(0, 5, e) + rough * 0.16;
  const h = lerp(floor, 0.62 + rough * 0.14 + 0.25 * fbm2(x * 0.1, z * 0.1, 2), camp);
  return lerp(-0.24, h, smoothstep(0, 4.5, e));
}

/** Water that hardly moves: a slow drift to the south in the middle of the bayou. */
export function flow(x: number, z: number): [number, number] {
  const d = shoreAt(x, z);
  if (d <= 2 || Math.max(Math.abs(x), Math.abs(z)) > 255) return [0, 0];
  const k = 0.035 * smoothstep(2, 30, d), gx = shoreAt(x + 6, z) - shoreAt(x - 6, z), gz = shoreAt(x, z + 6) - shoreAt(x, z - 6), l = Math.hypot(gx, gz) + 2;
  // Along the shore, whichever side it is on.
  const s = Math.sign(gx) || 1;
  return [(-s * gz / l) * k, (Math.abs(gx) / l) * k];
}

/** The alligator on the bank and the heron in the shallows. Low plants leave them in sight of the dock. */
export const BASK = { x: 18.4, z: -23.7 }, HERON = { x: 7, z: -24 };
export const view = (x: number, z: number) => 1 - Math.max(around(x, z, BASK.x, BASK.z, 4, 5.5), around(x, z, BASK.x - 1.8, BASK.z + 3.6, 3, 4.5), around(x, z, HERON.x, HERON.z, 3.5, 6), around(x, z, HERON.x, HERON.z + 5, 3, 5));

/** Calm, shaded water where duckweed gathers, 0..1. Open water near the dock stays clear. */
export function weed(x: number, z: number) {
  const d = shore(x, z), still = smoothstep(9, 1, d + 9 * (clump(x, z, 11, 4) - 0.5));
  return still * smoothstep(0.34, 0.56, 0.65 * clump(x, z, 17, 7) + 0.35 * clump(x, z, 3.1, 1)) * (1 - around(x, z, SPAWN.x - 3, SPAWN.z, 6, 13));
}

/** The boards of the dock and of the porch. They match the models in tools/make_bayou_models.mjs. Nobody walks through the cabin. */
export function floor(x: number, z: number): number | null {
  if (x > 4.85 && x < 8.45 && z > -2.05 && z < 2.45) return 0.55;
  if (x >= 8.45 && x < 23.2 && z > -0.55 && z < 0.95) return 0.55;
  const u = x - CAMP.x, v = z - CAMP.z;
  if (Math.abs(v) > 3.2 || u < -6.5 || u > 2.5) return null;
  if (u > -2.6) return 9;
  if (u > -4.7) return 1.35;
  const stair = 1.17 - ((-4.72 - u) / 0.29) * 0.2;
  return Math.abs(v + 1.6) < 0.6 && stair > 0.55 ? stair : null;
}
