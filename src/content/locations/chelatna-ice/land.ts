import { clamp, fbm2, lerp, noise2, smoothstep } from '../../../core/math';

/** Water's edge west of the camp, x at each z, read from the elevation data. The lake lies to the east of it. */
const EDGE: [z: number, x: number][] = [[-700, 60], [-560, -95], [-450, -83], [-400, -55], [-350, -8], [-300, -35], [-250, -75], [-200, -85], [-160, -82], [0, -62], [100, -53], [258, -38], [400, 60], [633, 225], [900, 420]];
function edgeAt(z: number) {
  let i = 1;
  while (i < EDGE.length - 1 && EDGE[i][0] < z) i++;
  const [z0, x0] = EDGE[i - 1], [z1, x1] = EDGE[i], t = clamp((z - z0) / (z1 - z0));
  return lerp(x0, x1, t * t * (3 - 2 * t));
}
/** Metres out from the shore, negative on land. */
export function offshore(x: number, z: number) {
  const slope = (edgeAt(z + 4) - edgeAt(z - 4)) / 8;
  return (x - edgeAt(z)) / Math.hypot(1, slope) + 5 * fbm2(z * 0.045, 3.3, 3);
}

/** The bed: a shelf, a slope, and a drop-off just beyond the camp, with a hump of gravel that comes up from the deep. */
function bed(x: number, z: number, e: number) {
  const hump = 7 * Math.exp(-(((x - 34) / 17) ** 2) - ((z + 32) / 14) ** 2);
  const d = 0.55 * smoothstep(0, 3, e) + 1.6 * smoothstep(1, 16, e) + 6.6 * smoothstep(10, 62, e) + 12 * smoothstep(68, 120, e) + 5 * smoothstep(120, 260, e);
  return -Math.max(d - hump * smoothstep(20, 60, e) + fbm2(x * 0.09, z * 0.09, 4) * 1.1 * smoothstep(3, 25, e), 0.02);
}
/** Snow that the wind has piled up in the lee of the bank. */
function land(x: number, z: number, d: number) {
  const rough = fbm2(x * 0.05 + 4, z * 0.05, 4);
  return 0.25 + 1.5 * smoothstep(0, 9, d + 5 * rough) + 0.035 * d + rough * 4.5 * smoothstep(10, 70, d) + 0.22 * fbm2(x * 0.4, z * 0.4, 3) * smoothstep(1, 8, d);
}
export function height(x: number, z: number) {
  const e = offshore(x, z);
  return e > 0 ? bed(x, z, e) : land(x, z, -e);
}

/** Drifts, drawn out along the north wind that comes down the lake. Between them the ice is swept bare. */
export function snow(x: number, z: number) {
  const e = offshore(x, z);
  // u runs across the wind, v along it.
  const u = x * 0.96 + z * 0.28, v = z * 0.96 - x * 0.28, bend = 5 * fbm2(u * 0.03, v * 0.03, 2);
  const broad = fbm2((u + bend) * 0.085, v * 0.024 + 5, 4) + 0.5, fine = fbm2((u + bend) * 0.55, v * 0.13, 3);
  // A clear window beside the camp, and more snow towards the shore.
  const window = 0.24 * Math.exp(-(((x - 3) / 7) ** 2) - ((z + 5.5) / 6) ** 2);
  const cover = broad - window + 0.45 * smoothstep(26, 4, e) + 0.12 * smoothstep(60, 200, Math.hypot(x, z));
  const d = smoothstep(0.4, 0.78, cover);
  return d * (0.13 + 0.1 * smoothstep(20, 3, e)) + 0.055 * fine * smoothstep(0.1, 0.5, d) + 0.012 * smoothstep(0.38, 0.44, cover);
}
/** 1 where the ice is bare. */
export const bare = (x: number, z: number) => (offshore(x, z) < 1 ? 0 : 1 - smoothstep(0.004, 0.022, snow(x, z) + 0.008 * (noise2(x * 2.3, z * 2.3) - 0.5)));
