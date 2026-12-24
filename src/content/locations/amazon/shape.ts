import { clamp, fbm2, lerp, noise2, smoothstep } from '../../../core/math';

// A side arm of the Rio Negro in June, when the river stands metres deep in the forest. The player's islet lies in the middle
// of a lake, and a channel leads away from it to the north. `n` = metres north of the landing.

export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);

const middle = (n: number) => 7 * Math.sin(n / 36) + 58 * smoothstep(95, 230, n);
/** Quiet bay in the west, where the giant water lilies grow. */
export const BAY = { x: -33, z: -30, r: 19 };
/** Landing stage: a deck from the islet out over the water. The dugout lies along its east side. */
export const DECK = { x0: -1.15, x1: 1.15, z0: -5.4, z1: 6.2, y: 0.52 };
export const CANOE = { x: 1.78, z: -2.7, y: 0.07, half: 0.27, length: 1.75 };

/** Metres inside open water, negative in the flooded forest. */
export function open(x: number, z: number) {
  const n = -z, ragged = 7 * fbm2(x * 0.055 + 3, z * 0.055, 3) + 2.4 * fbm2(x * 0.3, z * 0.3, 2);
  const channel = Math.min(23 + 5 * Math.sin(n / 24 + 1) - 7 * smoothstep(80, 190, n) - Math.abs(x - middle(n)), n + 12, 330 - n);
  const bay = BAY.r - Math.hypot(x - BAY.x, z - BAY.z), lake = 27 - Math.hypot(x * 0.95, z - 16);
  return Math.max(channel, bay, lake) + ragged;
}

/** Distance from the middle of the islet: 0 = centre, 1 = waterline, and more under water. */
const islet = (x: number, z: number) => Math.hypot((x + 1) / 11, (z - 19) / 15.5) + 0.22 * fbm2(x * 0.16, z * 0.16 + 9, 2);

export function height(x: number, z: number) {
  const o = open(x, z), rough = fbm2(x * 0.4, z * 0.4, 3);
  const bed = -lerp(2.3, 5, smoothstep(-3, 13, o)) + 1.5 * fbm2(x * 0.045, z * 0.045, 3) + rough * 0.35;
  const e = islet(x, z);
  if (e > 1.9) return bed;
  const land = e < 1 ? 0.07 + 0.85 * smoothstep(1, 0.5, e) + rough * 0.16 * smoothstep(1, 0.8, e) : 0.07 - (e - 1) * 3.6 + rough * 0.18;
  // A smooth union, so that the foot of the islet has no crease.
  const k = clamp(0.5 + (land - bed) / 1.6);
  return lerp(bed, land, k) + 0.4 * k * (1 - k);
}

export function flow(x: number, z: number): [number, number] {
  // Hardly any current in the lake, a slow drift in the channel, almost nothing among the trees.
  const o = open(x, z), v = 0.05 * smoothstep(-6, 8, o) * (0.4 + 0.6 * smoothstep(20, 90, -z));
  return [v * 0.25 * Math.sin(z / 30), v];
}

/** Where the feet are when it is not the ground: on the deck, or in the canoe. */
export function floor(x: number, z: number): number | null {
  if (x > DECK.x0 && x < DECK.x1 && z > DECK.z0 && z < DECK.z1 + 1.6) {
    const g = height(x, z), t = smoothstep(DECK.z1 + 1.6, DECK.z1, z);
    // The edge beside the canoe slopes a little, so that one can step in and out.
    const y = t >= 1 ? DECK.y : lerp(Math.max(g, 0.2), DECK.y, t);
    return y;
  }
  const u = (x - CANOE.x) / CANOE.half, w = (z - CANOE.z) / CANOE.length;
  if (x >= DECK.x1 && Math.abs(w) < 1 && u < 1) return u < -1 ? lerp(DECK.y, CANOE.y, smoothstep(DECK.x1, CANOE.x - CANOE.half, x)) : CANOE.y;
  return null;
}

/** 1 deep in the flooded forest, 0 on open water. */
export const forest = (x: number, z: number) => smoothstep(0.5, -4, open(x, z)) * (islet(x, z) > 1.7 ? 1 : 0);
/** 1 on the dry part of the islet. */
export const dry = (x: number, z: number) => smoothstep(1.02, 0.85, islet(x, z));
/** Keeps the landing and the path to it clear. */
export const clear = (x: number, z: number, room = 0) => (z < 14 + room && Math.abs(x + 0.1 * z) < 1.35 + room ? 0 : 1);
