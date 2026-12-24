import { clamp, fbm2, lerp, noise2, smoothstep } from '../../../core/math';
import { LAND, SHORE } from './land';

// Thorsteinsvik, a bay in the south-west of the lake. A lava flow that is about 2000 years old ends in the water here. The
// shoreline and the hills are measured. What the data is too coarse for is added: slabs, cracks, the spring and the lake bed.
// From the origin a beach of black sand curves away to the west and north, and the lava shore runs east.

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
const shoreAt = reader(SHORE, true), landAt = reader(LAND, false);

export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);

/**
 * The fissure. The land is torn apart here, and water that took decades to pass through the lava comes up in the crack, warm
 * from the volcano behind. s = metres along it, 0 where it meets the shore, positive into the lake. n = metres across.
 */
export const RIFT = { x: 39, z: 11, heading: 20, inland: 27, out: 82 };
const RX = Math.sin((RIFT.heading * Math.PI) / 180), RZ = -Math.cos((RIFT.heading * Math.PI) / 180);
/** Inland it bends into the inlet that the spring has cut. */
const sway = (s: number) => 1.6 * Math.sin(s / 11) + 0.7 * Math.sin(s / 4.1) - 0.52 * Math.min(s, 0);
export function rift(x: number, z: number) {
  const dx = x - RIFT.x, dz = z - RIFT.z, s = dx * RX + dz * RZ;
  return { s, n: dx * -RZ + dz * RX - sway(s) };
}
/** A point on the middle of the fissure. */
export const riftPoint = (s: number): [number, number] => [RIFT.x + RX * s - RZ * sway(s), RIFT.z + RZ * s + RX * sway(s)];
/** Half width of the crack at s. 0 = closed. */
export const gape = (s: number) => (s < 0 ? 1.15 + 0.35 * Math.sin(s / 2.3) : 1.3 + 1.5 * smoothstep(4, 22, s) + 0.5 * Math.sin(s / 6)) * smoothstep(-RIFT.inland, -RIFT.inland + 3, s) * smoothstep(RIFT.out, RIFT.out - 16, s);

export const SPAWN = { x: -9, z: 12.2 };
/** 1 along the beach of black sand, 0 on lava. */
export const beach = (x: number, z: number) => smoothstep(-3, -17, x + 0.25 * z) * smoothstep(-238, -205, z) * smoothstep(-190, -165, x);

/** Metres from the shore, positive in the water. */
export function shore(x: number, z: number) {
  const d = shoreAt(x, z);
  if (Math.abs(d) > 34) return d;
  const b = beach(x, z), near = smoothstep(6, 22, Math.hypot(x - SPAWN.x, z - SPAWN.z));
  return d + (1 - b) * (5.5 * fbm2(x / 13 + 5, z / 13, 3) * lerp(0.5, 1, near) + 1.6 * fbm2(x / 3.1, z / 3.1 + 7, 2)) + b * 1.2 * fbm2(x / 17, z / 17, 2);
}

/** Plates of the crust that broke while the lava below still moved. Each lies at its own height and tilt, with cracks around it. */
function plates(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  let d1 = 9, d2 = 9, y1 = 0, y2 = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cz = zi + j, r = noise2(cx + 113, cz), q = noise2(cx, cz + 71), dx = cx + 0.15 + 0.7 * r - x, dz = cz + 0.15 + 0.7 * q - z, d = Math.hypot(dx, dz);
    if (d >= d2) continue;
    const y = noise2(cx - 37, cz + 19) - 0.5 + dx * (r - 0.5) * 1.2 + dz * (q - 0.5) * 1.2;
    if (d < d1) { d2 = d1; y2 = y1; d1 = d; y1 = y; } else { d2 = d; y2 = y; }
  }
  const gap = d2 - d1;
  return { y: lerp((y1 + y2) / 2, y1, smoothstep(0, 0.12, gap)), gap };
}
/** Lava without its moss: long hummocks, and the broken plates on them. */
function lava(x: number, z: number) {
  const hummock = fbm2(x / 17 + 2, z / 21, 3), near = smoothstep(135, 95, Math.hypot(x, z));
  if (near <= 0) return 3.4 * hummock; // the ground there is drawn too coarsely for more
  const wx = x + 1.5 * fbm2(x / 3, z / 3, 2), wz = z + 1.5 * fbm2(x / 3 + 9, z / 3, 2);
  const big = plates(wx / 5.5, wz / 6.5), small = plates(wx / 2.1 + 40, wz / 2.1);
  const open = smoothstep(0.5, 0.7, clump(x, z, 11, 8)); // most cracks are closed or filled
  return 3 * hummock + near * (1.05 * big.y + 0.36 * small.y - 0.9 * open * smoothstep(0.1, 0.03, big.gap) - 0.16 * smoothstep(0.12, 0.02, small.gap) + 0.12 * fbm2(x * 1.2, z * 1.2, 2));
}

/** Share of rock with the tuff of the hills and not lava. */
export const hill = (h: number, x: number, z: number) => Math.max(smoothstep(9, 15, h) * smoothstep(-95, -125, x), smoothstep(-262, -300, z));

export function height(x: number, z: number) {
  const r = Math.hypot(x - SPAWN.x, z - 1.5 - SPAWN.z), d = shore(x, z), b = d > 0 ? smoothstep(6, -32, x + 0.25 * z) * smoothstep(-238, -205, z) : beach(x, z), far = r > 330;
  let h: number;
  const c = rift(x, z), inCrack = c.s > -RIFT.inland && c.s < RIFT.out ? gape(c.s) : 0;
  if (d > 0) {
    const sand = -0.02 - 0.055 * Math.min(d, 13) - 0.085 * clamp(d - 13, 0, 14) - 0.27 * clamp(d - 27, 0, 60) - 0.05 * Math.max(d - 87, 0);
    const rock = -0.3 * Math.min(d, 1.6) - 4.6 * (1 - Math.exp(-Math.pow(d / 11, 1.5))) - 0.2 * clamp(d - 16, 0, 90) - 0.05 * Math.max(d - 106, 0);
    h = lerp(rock, sand, b);
    if (!far) {
      const l = lava(x, z);
      h = Math.min(h + lerp(0.8 * l * smoothstep(0.5, 7, d), 1.3 * Math.max(0, fbm2(x / 8 + 3, z / 8, 3) - 0.12) * smoothstep(9, 22, d) + 0.06 * fbm2(x / 1.7, z / 1.7, 2) * smoothstep(1, 5, d), b), -0.015 - 0.07 * Math.min(d, 1.2));
    }
    h = Math.max(h, -46);
  } else {
    const e = -d, dem = landAt(x, z);
    if (far) h = Math.max(0.05 * Math.min(e, 6), dem + 1.4 * fbm2(x / 23, z / 23, 3) * smoothstep(3, 20, e));
    else {
      const up = hill(dem, x, z), l = lava(x, z);
      const rock = 0.75 * smoothstep(0, 1.6, e + 0.8 * fbm2(x / 2.2, z / 2.2, 2)) + lerp(0.6, dem, smoothstep(3, 24, e)) * smoothstep(0, 8, e) + lerp(l, 1.2 * fbm2(x / 11, z / 11, 4), up) * smoothstep(0, 5, e);
      const sand = 0.075 * Math.min(e, 9) + 0.028 * Math.max(e - 9, 0) + 0.05 * fbm2(x / 3, z / 3, 2) * smoothstep(1, 4, e);
      const back = smoothstep(9, 17, e + 4 * fbm2(x / 9, z / 9, 2)); // where the beach ends
      h = Math.max(lerp(rock, lerp(sand, rock, back), b), 0.03 * Math.min(e, 2));
      // A level place to stand and to put the bags down.
      const camp = smoothstep(7.5, 3, r);
      if (camp > 0) h = lerp(h, 0.07 * Math.min(e, 6) + 0.12 * fbm2(x / 2.6, z / 2.6, 2) * smoothstep(0, 2, e), camp);
    }
  }
  if (inCrack > 0) {
    const w = Math.abs(c.n) + 0.55 * fbm2(x / 1.5, z / 1.5, 2), wall = smoothstep(inCrack + 0.75, inCrack - 0.45, w);
    const bottom = c.s < 0 ? lerp(-0.55, -1.25, smoothstep(-RIFT.inland, 0, c.s)) : Math.min(lerp(-1.25, -9.5, smoothstep(0, 26, c.s)), h - 3.4 * smoothstep(3, 15, c.s));
    h = lerp(h, Math.min(h, bottom + 0.5 * fbm2(x / 1.3, z / 1.3, 2)), wall);
  }
  return h;
}

/** The spring runs out of the crack and fans into the still water of the lake. */
export function flow(x: number, z: number): [number, number] {
  const { s, n } = rift(x, z);
  if (s < -RIFT.inland || s > 60) return [0, 0];
  const w = s < 2 ? gape(s) + 0.6 : 2.2 + 0.24 * s, across = Math.exp(-((n / w) ** 2));
  const v = (s < 0 ? 0.34 : 0.34 / (1 + s / 7)) * across * smoothstep(-RIFT.inland, -RIFT.inland + 4, s) * smoothstep(60, 25, s), turn = 0.35 * fbm2(x / 5, z / 5, 2) + (n / w) * 0.25 * smoothstep(0, 8, s);
  return [(RX - RZ * turn) * v, (RZ + RX * turn) * v];
}
