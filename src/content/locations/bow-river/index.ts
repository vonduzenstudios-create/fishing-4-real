import { clamp, fbm2, noise2, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';

// The river runs south-east. s = metres downstream of the player, n = metres across, towards the far (north-east) bank.
const DX = 0.65, DZ = 0.76;
const along = (x: number, z: number) => x * DX + z * DZ;
const across = (x: number, z: number) => x * DZ - z * DX;

const centre = (s: number) => 17 + (s < 0 ? 95 * (1 - Math.exp(-((s / 190) ** 2))) : 60 * (1 - Math.exp(-((s / 210) ** 2)))) + 1.5 * Math.sin(s / 23);
const halfWidth = (s: number) => 15.5 + 3 * Math.sin(s / 61 + 0.6);
/** Pools and riffles along the river. */
const deepest = (s: number) => 1.75 + 0.95 * Math.sin(s / 34 + 0.9) + 0.25 * Math.sin(s / 13);

function river(x: number, z: number) {
  const s = along(x, z), w = halfWidth(s);
  const slope = (centre(s + 1) - centre(s - 1)) / 2;
  const off = (across(x, z) - centre(s)) / Math.hypot(1, slope); // distance from the centre line
  return { s, w, off, t: off / w, slope };
}

/** Width of the dry gravel on the player's bank. It narrows up and down the river. */
const bar = (s: number) => 8.5 + 4 * Math.cos(s / 21) * Math.exp(-((s / 60) ** 2)) - 3.5 * (1 - Math.exp(-((s / 40) ** 2)));

function height(x: number, z: number) {
  const { s, w, off, t } = river(x, z);
  const rough = fbm2(x * 0.45, z * 0.45, 4);
  const edge = Math.abs(off) - w; // metres from the water's edge, positive on land
  if (edge < 0) {
    const u = clamp((t + 1) / 2);
    // Shelving gravel on the near side, a deeper run close to the far bank.
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(u, 1.45)), 1.25);
    return -deepest(s) * profile - 0.05 * smoothstep(0, -1.5, edge) + rough * 0.28 * smoothstep(0, -3, edge);
  }
  const wild = fbm2(x * 0.021 + 7, z * 0.021, 5) * 5 * smoothstep(12, 60, edge) + rough * 0.35 * smoothstep(0, 5, edge);
  if (off < 0) {
    const b = bar(s);
    return 0.055 * Math.min(edge, b + 1) + 0.75 * smoothstep(b - 1, b + 3.5, edge + 3 * fbm2(x * 0.13, z * 0.13, 2)) + 0.02 * Math.max(edge - 12, 0) + wild;
  }
  return 0.18 * Math.min(edge, 1.2) + 1.15 * smoothstep(0.6, 4.5, edge + 2 * fbm2(x * 0.2, z * 0.2, 2)) + 0.018 * Math.max(edge - 4, 0) + wild;
}

function flow(x: number, z: number): [number, number] {
  const { s, t, slope } = river(x, z);
  if (Math.abs(t) >= 1) return [0, 0];
  const speed = (1.25 / Math.sqrt(deepest(s) + 0.4)) * Math.pow(1 - t * t, 0.6);
  // Along the bend: the direction of the centre line in s/n space, turned back to x/z.
  const l = Math.hypot(1, slope), ds = 1 / l, dn = slope / l;
  const eddy = fbm2(x * 0.09, z * 0.09, 2) * 0.35;
  const a = ds - dn * eddy, b = dn + ds * eddy;
  return [(DX * a + DZ * b) * speed, (DZ * a - DX * b) * speed];
}

/** Metres from the water's edge; `side` is -1 on the player's bank, 1 on the far bank. */
function bank(x: number, z: number) {
  const { off, w, s } = river(x, z), side = Math.sign(off), edge = Math.abs(off) - w;
  /** `turf`: metres past the line where grass begins. */
  return { edge, side, turf: edge - (side < 0 ? bar(s) : 0.9) };
}
const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);

function forest(x: number, z: number) {
  const { side, turf } = bank(x, z), edge = turf;
  const start = side < 0 ? 7 : 4;
  // Leave the view from the gravel bar up to the mountain open.
  return smoothstep(start, start + 9, edge + 8 * (clump(x, z, 14) - 0.5)) * (0.45 + 0.55 * smoothstep(0.3, 0.55, clump(x, z, 26, 3)));
}

const bowRiver: LocationDef = {
  id: 'bow-river',
  name: 'Bow River',
  region: 'Alberta, Canada',
  blurb: 'Clear glacial water under the cliffs of Castle Mountain. Wade the gravel bar and cast to the deep run on the far side.',
  order: 1,
  lat: 51.2657, lon: -115.9259, altitude: 1441,
  dayOfYear: 236, startHour: 9.2, unlockLevel: 1,
  spawn: { x: 1.5, z: -1, heading: 338 },
  dock: {
    boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard'], sign: { x: 4.6, z: 9.4, heading: 330 },
    berths: [{ x: 7.4, z: 6.7, heading: 46 }, { x: 9.4, z: 8.9, heading: 46 }, { x: 12.2, z: 11.6, heading: 46 }],
  },
  height, flow,
  backdrop: { blend: [230, 620], minHeight: 1.5 },
  water: {
    absorption: [0.36, 0.055, 0.075], scattering: [0.012, 0.03, 0.03], foam: 0.55,
    calmChop: 0.011, windExposure: 0.35,
  },
  waterTemp: 10,
  ground: {
    layers: [
      { set: 'river-stones', scale: 2.4 },
      { set: 'gravel-sand', scale: 2.2 },
      { set: 'mossy-grass', scale: 2.6, tint: [0.5, 0.62, 0.42] },
      { set: 'forest-floor', scale: 2.8, tint: [0.5, 0.5, 0.4] },
      { set: 'cliff-rock', scale: 4 },
    ],
    weights(x, z, h, slope) {
      const { turf } = bank(x, z);
      const patch = clump(x, z, 3.1);
      const land = smoothstep(-0.8, 1.6, turf + 3 * (patch - 0.5));
      const deep = smoothstep(-0.7, -1.8, h);
      const sand = (1 - land) * clamp(0.75 * smoothstep(0.55, 0.75, patch) + deep * 0.45);
      const woods = land * smoothstep(6, 14, turf + 6 * (patch - 0.5));
      const rock = smoothstep(0.75, 1.1, slope) * land;
      return [sand, Math.max(0, land - woods) * (1 - rock), woods * (1 - rock), rock];
    },
  },
  scatter: [
    { model: 'spruce-a', kind: 'tree', spacing: 5.2, radius: [9, 260], density: (x, z) => forest(x, z) * 0.62, scale: [0.6, 1.25], sink: 0.15 },
    { model: 'spruce-b', kind: 'tree', spacing: 5.8, radius: [9, 260], density: (x, z) => forest(x, z) * 0.55, scale: [0.55, 1.2], sink: 0.15 },
    { model: 'spruce-a', kind: 'tree', spacing: 9.5, radius: [260, 900], density: (_x, _z, h) => (h > 1.4 ? 0.85 : 0), scale: [0.8, 1.3], sink: 0.3 },
    { model: 'spruce-c', kind: 'tree', spacing: 4.4, radius: [8, 150], density: (x, z) => forest(x, z) * 0.6, scale: [0.35, 1.1], sink: 0.08 },
    { model: 'spruce-c', kind: 'tree', spacing: 7.5, radius: [150, 420], density: (x, z) => forest(x, z) * 0.6, scale: [0.7, 1.5], sink: 0.2 },
    ...(['boulder', 'boulder-b', 'boulder-c'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 6.5, radius: [3, 80], far: 85, align: 0.5, sink: 0.2, scale: i === 1 ? [0.12, 0.42] : [0.2, 0.75],
      density: (x, z) => { const { edge, turf } = bank(x, z); return turf < 1 && edge > -10 ? 0.24 * smoothstep(0.35, 0.7, clump(x, z, 11, i * 7)) + 0.03 : 0.02; },
    })),
    { model: 'stones', kind: 'stone', spacing: 0.9, radius: [1, 30], density: (x, z) => { const { edge, turf } = bank(x, z); return turf < 1 && edge > -7 ? 0.32 : 0; }, scale: [0.7, 3.4], sink: 0.012, align: 1, far: 26 },
    { model: '@meadow', kind: 'plant', spacing: 0.36, radius: [2, 60], density: (x, z) => smoothstep(-0.6, 1.4, bank(x, z).turf) * (0.25 + 0.75 * smoothstep(0.25, 0.6, clump(x, z, 2.3))), scale: [0.6, 1.5], align: 0.5, far: 40 },
    { model: '@sedge', kind: 'plant', spacing: 0.75, radius: [2, 60], density: (x, z) => smoothstep(-0.9, 0.8, bank(x, z).turf) * 0.7 * smoothstep(0.35, 0.65, clump(x, z, 3.7, 2)), scale: [0.6, 1.4], align: 0.3, far: 55 },
    { model: 'fern', kind: 'plant', spacing: 1.9, radius: [4, 60], density: (x, z) => forest(x, z) * 0.6, scale: [0.6, 1.2], align: 0.4, far: 34 },
    { model: 'willow', kind: 'plant', spacing: 2.9, radius: [5, 130], density: (x, z) => { const { turf } = bank(x, z); return smoothstep(0.2, 1.8, turf) * (1 - 0.7 * smoothstep(6, 14, turf)) * 0.75 * smoothstep(0.3, 0.65, clump(x, z, 9, 5)); }, scale: [0.7, 1.5], align: 0.3, impostor: true, tint: [1.15, 1.35, 0.85], castShadow: true },
  ],
  fish: [
    { species: 'rainbow-trout', count: 20 },
    { species: 'brown-trout', count: 14 },
    { species: 'bull-trout', count: 8 },
    { species: 'cutthroat-trout', count: 10 },
    { species: 'mountain-whitefish', count: 18 },
  ],
  weather: { fair: 5, clear: 3, overcast: 2, rain: 1, mist: 1 },
  ambience: { birds: 0.5, insects: 0.15, river: 0.8, wind: 0.35 },
};
export default bowRiver;
