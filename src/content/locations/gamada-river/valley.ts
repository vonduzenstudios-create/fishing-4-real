import { clamp, fbm2, noise2, smoothstep } from '../../../core/math';

/**
 * The shape of the valley. The river comes down from the north-east, straight from the Hotaka ridge.
 * s = metres downstream of the player, n = metres across, towards the far (north-west) bank.
 */
export const DOWN = [-0.695, 0.719] as const, OVER = [-0.719, -0.695] as const;
export const along = (x: number, z: number) => x * DOWN[0] + z * DOWN[1];
export const across = (x: number, z: number) => x * OVER[0] + z * OVER[1];
export const place = (s: number, n: number): [x: number, z: number] => [s * DOWN[0] + n * OVER[0], s * DOWN[1] + n * OVER[1]];

/** The two rock steps above the pool. */
export const FALL = -34, UPPER_FALL = -60;
const RISE = [2.2, 1.5];
/** Openings in the rock step, as fractions of the half width, with the half width of each in metres. */
export const CHUTES = [[-0.52, 0.75], [0.08, 1.25], [0.66, 0.6]] as const;

export const centre = (s: number) => 9.2 + 0.8 * Math.sin(s / 17) + (s > 0 ? -58 * (1 - Math.exp(-((s / 105) ** 2))) : 3 * Math.sin(s / 48));
export function halfWidth(s: number) {
  if (s < FALL) return 6 + 1.6 * Math.sin(s / 13) + 1.5 * smoothstep(-60, -120, s);
  return 5 + 2.1 * smoothstep(FALL, -18, s) - 0.8 * smoothstep(10, 26, s) + 0.55 * Math.sin(s / 4.7 + 1) * smoothstep(-30, -20, s) + 0.9 * Math.sin(s / 17 + 1) * smoothstep(10, 40, s);
}
/** Height of the water. The big water surface of the game is at 0, and what lies above it is drawn by cascade.ts. */
export function level(s: number) {
  if (s > FALL) return 0;
  return RISE[0] * smoothstep(FALL, FALL - 1.6, s) + RISE[1] * smoothstep(UPPER_FALL, UPPER_FALL - 1.6, s) + 0.02 * Math.max(0, FALL - 2 - s);
}
/** Depth of the main channel: a plunge pool, a long glide, a riffle at the tail and pocket water below. */
export function deepest(s: number) {
  if (s < FALL) return 0.45;
  return 0.5 + 2.1 * smoothstep(FALL - 0.5, FALL + 5, s) - 0.95 * smoothstep(-24, -6, s) - 1.05 * smoothstep(6, 24, s) + 0.55 * smoothstep(30, 44, s) * (0.7 + 0.5 * Math.sin(s / 9));
}

export function river(x: number, z: number) {
  const s = along(x, z), w = halfWidth(s), slope = (centre(s + 1) - centre(s - 1)) / 2;
  const off = (across(x, z) - centre(s)) / Math.hypot(1, slope);
  return { s, w, off, t: off / w, slope };
}
/** Width of the open gravel on the player's bank. */
export const bar = (s: number) => 4.2 + 2.6 * Math.exp(-(((s + 2) / 15) ** 2)) + 3 * smoothstep(-40, -90, s);
/** Metres past the water's edge, the side (-1 = the player's bank) and metres past the line where plants begin. */
export function bank(x: number, z: number) {
  const { off, w, s } = river(x, z), side = Math.sign(off), edge = Math.abs(off) - w;
  return { s, edge, side, turf: edge - (side < 0 ? bar(s) : 0.7 + 5 * smoothstep(-40, -80, s)) };
}
export const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);

/** The hot spring pool on the terrace behind the player. */
export const BATH = { s: 12.5, n: -8.2, radius: 1.75, floor: 0.72, water: 1.1, rim: 1.2 };
export const BATH_AT = place(BATH.s, BATH.n);
export const SHRINE = { s: -10, n: 23.5 };
export const BRIDGE = { s: -92, from: -13, to: 36, deck: 9 };

export function height(x: number, z: number) {
  const { s, w, off, t } = river(x, z);
  const rough = fbm2(x * 0.5, z * 0.5, 4), edge = Math.abs(off) - w, top = level(s);
  let h: number;
  // Small spits and bays in the gravel, so that the water's edge is no straight line.
  const spit = off < 0 ? (0.17 * noise2(x * 0.42 + 5, z * 0.42) - 0.06) * smoothstep(3.2, 0.4, Math.abs(edge)) * smoothstep(FALL + 2, FALL + 6, s) : 0;
  if (edge < 0) {
    const u = clamp((t + 1) / 2);
    // Shelving stones on the near side, and the deep run under the far bank.
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(u, 1.5)), 1.1);
    h = top - deepest(s) * profile - 0.05 * smoothstep(0, -1, edge) + rough * 0.42 * smoothstep(0, -2.5, edge) + spit;
    // Rock steps: a sill across the river with openings for the water.
    for (const [at, y] of [[FALL - 1.5, RISE[0]], [UPPER_FALL - 1.5, RISE[0] + RISE[1] + 0.02 * 25]] as const) {
      const d = Math.abs(s - at + 0.5 * Math.sin(off * 1.3));
      if (d > 3) continue;
      let open = 0;
      for (const [c, half] of CHUTES) open = Math.max(open, smoothstep(half + 0.55, half - 0.15, Math.abs(off - c * w)));
      const crest = y + (1 - open) * 0.2 * noise2(off * 0.9 + at, 3.3) - open * 0.16;
      h = Math.max(h, h + (crest - h) * smoothstep(2.1, 0.5, d));
    }
    return h;
  }
  const wild = fbm2(x * 0.03 + 7, z * 0.03, 5) * 4 * smoothstep(8, 50, edge) + rough * 0.4 * smoothstep(0, 4, edge);
  if (off < 0) {
    const b = bar(s);
    h = top + 0.075 * Math.min(edge, b + 1) + 0.95 * smoothstep(b - 1, b + 2.6, edge + 3 * fbm2(x * 0.16, z * 0.16, 2)) + 0.05 * Math.max(edge - 9, 0) + 42 * smoothstep(26, 150, edge) + wild + spit;
  } else {
    h = top + 0.3 * Math.min(edge, 1.2) + 1.7 * smoothstep(0.2, 3.4, edge + 5 * fbm2(x * 0.17, z * 0.17, 3)) * (1 - 0.6 * smoothstep(-40, -80, s)) + 0.045 * Math.max(edge - 5, 0) + 16 * smoothstep(60, 170, edge) + wild;
  }
  // Mounds that carry the ends of the footbridge.
  const near = Math.exp(-(((s - BRIDGE.s) / 9) ** 2));
  if (near > 0.01) h += Math.max(0, BRIDGE.deck - 0.4 - h) * near * smoothstep(3, 11, edge);
  // A level place for the bath, with the basin in it.
  const d = Math.hypot(x - BATH_AT[0], z - BATH_AT[1]);
  if (d < 6) {
    h += (BATH.rim - 0.06 + rough * 0.05 - h) * smoothstep(5.5, 3, d);
    h += (BATH.floor - h) * smoothstep(BATH.radius + 0.3, BATH.radius - 0.3, d);
  }
  const f = Math.hypot(s - SHRINE.s, across(x, z) - SHRINE.n);
  if (f < 6) h += (2.7 + rough * 0.1 - h) * smoothstep(5.5, 2.5, f);
  return h;
}

export function flow(x: number, z: number): [number, number] {
  const { s, t, off, w, slope } = river(x, z);
  if (Math.abs(t) >= 1 || s < FALL) return [0, 0];
  let speed = (0.95 / Math.sqrt(deepest(s) + 0.3)) * Math.pow(1 - t * t, 0.6);
  // Below the falls the water runs in jets, with slack water between them.
  const pool = smoothstep(-14, FALL + 2, s);
  if (pool > 0) {
    let jet = -0.22;
    for (const [c, half] of CHUTES) jet += 1.5 * Math.exp(-(((off - c * w) / (half + 0.9 + 0.08 * (s - FALL))) ** 2));
    speed = speed * (1 - pool) + pool * jet * Math.pow(1 - t * t, 0.4);
  }
  const l = Math.hypot(1, slope), ds = 1 / l, dn = slope / l, eddy = fbm2(x * 0.14, z * 0.14, 2) * 0.55;
  const a = ds - dn * eddy, b = dn + ds * eddy;
  return [(DOWN[0] * a + OVER[0] * b) * speed, (DOWN[1] * a + OVER[1] * b) * speed];
}
