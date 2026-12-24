import { clamp, fbm2, noise2, smoothstep } from '../../../core/math';
import { SHORE } from './land';

// The foreshore of Milford Sound, on a shingle point that reaches out from the delta of the Cleddau River. The shoreline and
// the mountains are real. The edge of the delta, where the bed drops into the fiord, is drawn in close enough to cast over.

const grid = (() => { const s = atob(SHORE.data), v = new Float32Array(s.length); for (let i = 0; i < v.length; i++) { const b = s.charCodeAt(i); v[i] = (b > 127 ? b - 256 : b) * SHORE.step; } return v; })();
/** Smooth lookup (quadratic B-spline). Outside of the grid it repeats the edge. */
function coast(x: number, z: number) {
  const { n, size } = SHORE, cell = size / n, u = clamp((x + size / 2) / cell - 0.5, 1, n - 2), w = clamp((z + size / 2) / cell - 0.5, 1, n - 2);
  const i = Math.round(u), j = Math.round(w), a = u - i, b = w - j, k = j * n + i;
  const x0 = 0.5 * (0.5 - a) ** 2, x1 = 0.75 - a * a, x2 = 0.5 * (0.5 + a) ** 2, row = (q: number) => x0 * grid[q - 1] + x1 * grid[q] + x2 * grid[q + 1];
  return 0.5 * (0.5 - b) ** 2 * row(k - n) + (0.75 - b * b) * row(k) + 0.5 * (0.5 + b) ** 2 * row(k + n);
}

export const SPAWN = { x: 0.5, z: -1.5 };
export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);
/** 1 within `inner` metres of a place and 0 beyond `outer`. */
export const around = (x: number, z: number, px: number, pz: number, inner: number, outer: number) => 1 - smoothstep(inner, outer, Math.hypot(x - px, z - pz));

/** Metres from the shore, positive in the water. */
export function shore(x: number, z: number) {
  const d = coast(x, z);
  if (Math.abs(d) > 40 || Math.hypot(x, z) > 420) return d;
  return d + fbm2(x * 0.055 + 3, z * 0.055, 3) * 7 + fbm2(x * 0.33, z * 0.33, 2) * 0.9;
}

/** A band of cobbles and driftwood lies at the high tide line. Behind it a low bank holds the forest back. */
export function height(x: number, z: number) {
  const d = shore(x, z), far = Math.hypot(x, z) > 420;
  const rough = far ? 0 : fbm2(x * 0.45, z * 0.45, 4);
  if (d > 0) {
    const shelf = 0.115 * Math.min(d, 9), drop = Math.max(d - 7.5, 0), edge = 34 * (1 - Math.exp(-drop / 46)) * smoothstep(0, 7, drop);
    const lumps = far ? 0 : fbm2(x * 0.07, z * 0.07, 3) * 3.2 * smoothstep(12, 34, d);
    return Math.min(-shelf - edge + lumps + rough * 0.4 * smoothstep(0, 4, d), -0.02 - 0.05 * Math.min(d, 1));
  }
  const e = -d, wild = far ? 0 : fbm2(x * 0.06 + 9, z * 0.06, 4) * 2.4 * smoothstep(12, 34, e);
  const berm = 0.16 * smoothstep(3.2, 4.6, e) * (1 - smoothstep(5, 7, e));
  return 0.1 * Math.min(e, 6.5) + berm + 0.55 * smoothstep(5.6, 8.6, e + 2.5 * fbm2(x * 0.16, z * 0.16, 2)) + 0.022 * Math.max(e - 9, 0) + wild + rough * (0.1 + 0.35 * smoothstep(6, 11, e)) * smoothstep(0, 2, e);
}

/** The outflow of the two rivers drifts past the point on its way to the sea. */
export function flow(x: number, z: number): [number, number] {
  const d = shore(x, z), k = 0.09 * smoothstep(2, 20, d), eddy = fbm2(x * 0.03, z * 0.03, 2) * 1.2;
  return [(-0.55 - eddy) * k, (-0.83 + eddy) * k];
}

/** 0 on the beach, 1 where the ground is overgrown. */
export const turf = (x: number, z: number) => smoothstep(5.2, 8.2, -shore(x, z) + 3.4 * (clump(x, z, 3.1) - 0.5));
/** Tall forest: it stands back from the end of the point, so that the mountains stay open. */
export function forest(x: number, z: number) {
  const e = -shore(x, z);
  return smoothstep(9, 15, e + 7 * (clump(x, z, 13) - 0.5)) * smoothstep(26, 40, Math.hypot(x, z)) * (0.5 + 0.5 * smoothstep(0.3, 0.52, clump(x, z, 23, 3)));
}
/** Bushes and young trees on the bank between the beach and the forest. */
export const scrub = (x: number, z: number) => { const e = -shore(x, z); return smoothstep(6.4, 9, e + 3 * (clump(x, z, 5, 8) - 0.5)) * (1 - 0.65 * smoothstep(16, 26, e)) * smoothstep(9, 15, Math.hypot(x - SPAWN.x, z - SPAWN.z)); };
