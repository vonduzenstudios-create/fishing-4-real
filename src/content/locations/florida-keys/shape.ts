import { clamp, fbm2, lerp, smoothstep } from '../../../core/math';

/**
 * The shape of the place. The skiff points west-north-west, away from the morning sun, so the land is laid out in its own
 * axes: f = metres ahead of the bow, r = metres to its right.
 */
export const HEADING = 300;
const SIN = Math.sin((HEADING * Math.PI) / 180), COS = Math.cos((HEADING * Math.PI) / 180);
export const ahead = (x: number, z: number) => x * SIN - z * COS;
export const right = (x: number, z: number) => x * COS + z * SIN;
export const toWorld = (f: number, r: number): [x: number, z: number] => [f * SIN + r * COS, -f * COS + r * SIN];

interface Key { f: number; r: number; /** Half sizes along f and r. */ a: number; b: number; beach?: true }
/** Low islands. The first has a beach and coconut palms, the others are only mangroves that stand in the water. */
const KEYS: Key[] = [
  { f: -66, r: 14, a: 33, b: 78, beach: true },
  { f: -52, r: -92, a: 24, b: 40 },
  { f: 158, r: -78, a: 46, b: 92 },
  { f: 92, r: 47, a: 8, b: 11 },
  { f: 74, r: 78, a: 5, b: 6 },
  { f: 330, r: 150, a: 32, b: 70 },
  { f: 60, r: -330, a: 90, b: 70 },
  { f: 640, r: -240, a: 60, b: 210 },
  { f: 900, r: 260, a: 50, b: 170 },
  { f: 420, r: -760, a: 160, b: 110 },
  { f: 1500, r: -420, a: 90, b: 420 },
  { f: 1700, r: 720, a: 70, b: 260 },
  { f: -420, r: -520, a: 170, b: 160 },
  { f: -380, r: 640, a: 140, b: 210 },
  { f: -700, r: 60, a: 90, b: 520 },
];
const edge = { d: 0, beach: false };
/** Metres from the shore of the nearest key, positive on land. */
export function shore(x: number, z: number) {
  const f = ahead(x, z), r = right(x, z);
  let best = -1e9; edge.beach = false;
  for (const k of KEYS) {
    const df = f - k.f, dr = r - k.r, small = Math.min(k.a, k.b);
    if (Math.abs(df) > k.a + 60 || Math.abs(dr) > k.b + 60) continue;
    const d = (1 - Math.hypot(df / k.a, dr / k.b)) * small;
    if (d > best) { best = d; edge.beach = !!k.beach; }
  }
  edge.d = best < -60 ? -60 : best + 0.35 * Math.min(22, 14 + best * 0.2) * fbm2(x * 0.045 + 3, z * 0.045, 3);
  return edge;
}

export const channelCentre = (r: number) => 36 + 9 * Math.sin(r / 58 + 0.4) + 3 * Math.sin(r / 21);
export const channelHalf = (r: number) => 12.5 + 3 * Math.sin(r / 37 + 1);
/** 0 on the flat .. 1 in the middle of the channel. */
const channel = (f: number, r: number) => 1 - smoothstep(0.3, 1.12, Math.abs(f - channelCentre(r)) / channelHalf(r));

/** Turtle grass, 0 = bare sand .. 1 = a closed bed. Its edges are sharp, with round sandy potholes inside. */
export function seagrass(x: number, z: number) {
  const beds = fbm2(x / 14.5 + 4.2, z / 14.5 - 1.7, 4), holes = fbm2(x / 5.2 + 9, z / 5.2 + 2, 2);
  return smoothstep(-0.03, 0.05, beds + 0.02) * (1 - smoothstep(0.17, 0.23, holes));
}

/** Water depth of the open flats, metres. */
function flats(x: number, z: number, f: number, r: number) {
  const wide = 0.52 + 0.5 * fbm2(x / 43, z / 43 + 8, 3) + 0.95 * smoothstep(100, 230, r) + 0.8 * smoothstep(215, 330, f) + 0.6 * smoothstep(-120, -240, r);
  return lerp(0.48, Math.max(0.3, wide), smoothstep(5, 14, Math.hypot(x, z)));
}

export function height(x: number, z: number) {
  const f = ahead(x, z), r = right(x, z), { d, beach } = shore(x, z), cut = channel(f, r);
  const relief = 0.05 * smoothstep(0.2, 0.8, seagrass(x, z)) + 0.09 * fbm2(x * 0.31, z * 0.31, 3);
  const bed = -flats(x, z, f, r) - 2.75 * cut * (0.86 + 0.14 * Math.sin(r / 16)) + relief * (1 - 0.6 * cut);
  if (d < -34) return bed;
  // The shore rises evenly out of the flat, and the two meet without a crease.
  const slope = (beach ? 0.055 * d : 0.03 * d + 0.03) - 0.012 * Math.max(0, -d - 6) ** 2, k = 0.16, h = clamp(0.5 + (0.5 * (slope - bed)) / k);
  const low = lerp(bed, slope, h) + k * h * (1 - h);
  if (d <= 0) return Math.min(low, 0.4);
  if (!beach) return Math.min(low, 0.16) + 0.1 * fbm2(x * 0.4, z * 0.4, 3);
  // Beach face, a small step left by the last high tide, then low dunes.
  return 0.055 * Math.min(d, 9) + 0.16 * smoothstep(4.2, 5.6, d + 1.5 * fbm2(x * 0.2, z * 0.2, 2)) + 0.3 * smoothstep(9, 17, d) + (0.5 * fbm2(x * 0.08, z * 0.08, 4) + 0.12 * fbm2(x * 0.5, z * 0.5, 3)) * smoothstep(5, 15, d);
}

/** The tide runs along the channel, and slowly over the flats. */
export function flow(x: number, z: number): [number, number] {
  const f = ahead(x, z), r = right(x, z);
  const speed = (0.07 + 0.3 * channel(f, r)) * smoothstep(0.03, 0.3, -height(x, z));
  if (speed < 0.005) return [0, 0];
  const bend = (channelCentre(r + 2) - channelCentre(r - 2)) / 4, l = Math.hypot(1, bend) || 1, [ax, az] = toWorld(bend / l, 1 / l);
  return [ax * speed, az * speed];
}
