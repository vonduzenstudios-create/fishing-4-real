import { clamp, fbm2, lerp, noise2, smoothstep } from '../../../core/math';

// The west shore of Hamnøy, a rock island at the mouth of the Reinefjord. Land is to the east, the fjord to the north-west.

/** Height of the quay and the boardwalk above the middle of the tide. */
export const DECK = 2;

/** East coordinate of the shoreline, for each north-south position. */
const coast = (z: number) => 1 + (z < 0 ? 27 * Math.pow(-z / 100, 2.5) : 35 * Math.pow(z / 80, 1.7));

/** Metres from the shoreline, positive on land. */
export function inland(x: number, z: number) {
  const slope = (coast(z + 1) - coast(z - 1)) / 2;
  const wobble = 5 * fbm2(x / 19 + 3, z / 19, 3) * smoothstep(8, 30, Math.hypot(x, z + 4)) + 2.4 * fbm2(x / 5.5, z / 5.5 + 9, 3);
  return (x - coast(z)) / Math.hypot(1, slope) + wobble;
}

export interface Cabin {
  x: number; z: number;
  /** Direction that the front gable faces, degrees, 0 = north. */ facing: number;
  length: number; width: number; wall: number; paint: string;
  /** Height of the floor. Null = just above the ground. */ base: number | null;
}
const RED = '#a8402f', OCHRE = '#d9a441', WHITE = '#d8d6cc';
export const CABINS: Cabin[] = [
  { x: 9.6, z: 11.5, facing: 270, length: 8.6, width: 5.8, wall: 2.6, paint: RED, base: DECK },
  { x: 9.9, z: -11.5, facing: 270, length: 9.2, width: 5.6, wall: 2.5, paint: RED, base: DECK },
  { x: 9.4, z: -21.5, facing: 270, length: 8.2, width: 5.6, wall: 2.5, paint: RED, base: DECK },
  { x: 10.4, z: -32, facing: 270, length: 10, width: 6, wall: 2.7, paint: RED, base: DECK },
  { x: 9.6, z: -42.5, facing: 270, length: 8.6, width: 5.6, wall: 2.5, paint: RED, base: DECK },
  { x: 10, z: -53, facing: 270, length: 9.2, width: 5.6, wall: 2.6, paint: RED, base: DECK },
  { x: 19, z: -73, facing: 292, length: 9, width: 5.8, wall: 2.6, paint: RED, base: null },
  { x: 25, z: -84, facing: 298, length: 9, width: 5.8, wall: 2.6, paint: RED, base: null },
  { x: 32, z: -95, facing: 304, length: 9.4, width: 6, wall: 2.7, paint: RED, base: null },
  { x: 41, z: -106, facing: 310, length: 9, width: 5.8, wall: 2.6, paint: RED, base: null },
  { x: 58, z: -121, facing: 316, length: 17, width: 9, wall: 5.2, paint: OCHRE, base: null },
  { x: 76, z: -134, facing: 320, length: 12, width: 7, wall: 3, paint: RED, base: null },
  { x: 48, z: -78, facing: 250, length: 9, width: 7, wall: 4.4, paint: WHITE, base: null },
  { x: 62, z: -92, facing: 235, length: 9, width: 7, wall: 4.2, paint: RED, base: null },
  { x: 66, z: -62, facing: 262, length: 10, width: 7.4, wall: 4.6, paint: WHITE, base: null },
  { x: 58, z: -30, facing: 275, length: 9, width: 7, wall: 4.4, paint: OCHRE, base: null },
  { x: 70, z: 8, facing: 285, length: 10, width: 7.4, wall: 4.4, paint: WHITE, base: null },
  { x: 62, z: 40, facing: 300, length: 9, width: 7, wall: 4.2, paint: RED, base: null },
];

/** Decks as [x0, z0, x1, z1]. The quay reaches out over deep water, and the boardwalk passes in front of the cabins. */
export const QUAY = [-9, -4.2, 17, 4.4] as const;
export const WALK = [2.3, -59, 4.9, -4.2] as const;
export const WALK_SOUTH = [2.3, 4.4, 4.9, 15] as const;
const within = (r: readonly number[], x: number, z: number, m = 0) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m;

/** Is this point inside a cabin, with a margin? */
export function inCabin(x: number, z: number, margin: number) {
  for (const c of CABINS) {
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz > 300) continue;
    const a = (c.facing * Math.PI) / 180, along = dx * Math.sin(a) - dz * Math.cos(a), across = dx * Math.cos(a) + dz * Math.sin(a);
    if (Math.abs(along) < c.length / 2 + margin && Math.abs(across) < c.width / 2 + margin) return true;
  }
  return false;
}
export const onDeck = (x: number, z: number, margin = 0) => within(QUAY, x, z, margin) || within(WALK, x, z, margin) || within(WALK_SOUTH, x, z, margin);

const WALL = 9;
export function floor(x: number, z: number) {
  if (inCabin(x, z, 0.12)) return WALL;
  if (onDeck(x, z)) return DECK;
  // Nobody walks off the edge into the sea.
  if (onDeck(x, z, 0.3) && height(x, z) < DECK - 0.45) return WALL;
  return null;
}

/** Strips of worn rock that run north-east, as the ice left them. */
const slabs = (x: number, z: number) => fbm2((x * 0.77 - z * 0.64) / 9.5, (x * 0.64 + z * 0.77) / 3.6, 4);

export function height(x: number, z: number) {
  const d = inland(x, z);
  if (d < 0) {
    const out = -d;
    const reef = 15 * Math.exp(-(((x + 38) / 15) ** 2) - (((z + 30) / 21) ** 2)); // a rock that rises to within a few metres
    const plain = 27 * (1 - Math.exp(-Math.pow(out / 25, 1.15)));
    const rock = 3.4 * fbm2(x / 8.5, z / 8.5 + 40, 4) * smoothstep(1, 14, out) * (1 - 0.65 * smoothstep(19, 26, plain - reef));
    return -Math.max(0.12 * Math.min(out, 1), plain - reef - rock);
  }
  let h = 2.7 * (1 - Math.exp(-d / 6.5)) + 0.045 * Math.max(d - 5, 0) + 2.1 * slabs(x, z) * smoothstep(0.5, 9, d) + 5 * fbm2(x / 38, z / 38 + 11, 2) * smoothstep(16, 60, d);
  h = Math.max(h, 0.1 * Math.min(d, 2));
  // Blasted flat under the quay and the cabins beside it.
  const flat = smoothstep(17.5, 13.5, x) * smoothstep(-66, -60, z) * smoothstep(24, 18, z);
  if (flat > 0) h = lerp(h, Math.min(h, 1.25 + 0.7 * slabs(x, z)), flat);
  return h;
}

/** The tide runs along the shore and out past the point. */
export function flow(x: number, z: number): [number, number] {
  const out = -inland(x, z);
  if (out <= 0) return [0, 0];
  const v = 0.05 + 0.13 * smoothstep(3, 45, out), slope = (coast(z + 2) - coast(z - 2)) / 4, l = Math.hypot(1, slope), eddy = 0.5 * fbm2(x / 23, z / 23, 2);
  return [((-slope - eddy) / l) * v, ((-1 + slope * eddy) / l) * v];
}

const clump = (x: number, z: number, s: number, o = 0) => noise2(x / s + o, z / s - o);

/** Grass and heather in the hollows, bare rock on the humps. */
export function turf(x: number, z: number, h: number) {
  const hollow = 0.55 - 1.5 * slabs(x, z);
  return smoothstep(1.7, 3, h + (clump(x, z, 4) - 0.5)) * smoothstep(0.3, 0.62, hollow + 0.5 * (clump(x, z, 7, 5) - 0.35));
}
/** Pale sand of broken shells between the rocks of the sea bed. */
export const sand = (x: number, z: number, h: number) => smoothstep(-3.4, -5.2, h) * clamp(smoothstep(0.42, 0.6, clump(x, z, 9, 2)) + smoothstep(-15, -21, h));
