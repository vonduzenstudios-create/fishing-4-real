import { clamp, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';
import { clump, flow, height, shore, vueltas, wooded } from './land';
import { condors } from './condors';
import { massif } from './massif';

/** Woods of southern beech: thick on the east bank and the old terraces, in groups at their edge. */
function beech(x: number, z: number) {
  const { off, edge, s } = vueltas(x, z), w = wooded(x, z);
  // Leave the view up to the mountain and down to the mouth of the Eléctrico open.
  const clear = off > 0 ? smoothstep(9, 17, edge + 5 * (clump(x, z, 9) - 0.5) + 6 * smoothstep(20, 45, Math.abs(s))) : 1;
  return w * clear * (0.25 + 0.75 * smoothstep(0.32, 0.55, clump(x, z, 24, 3)));
}
/** Which colour a stand has. Lenga turns red, ñire orange and yellow, and some trees are still green. */
const stand = (x: number, z: number, k: number) => smoothstep(0.35, 0.65, clump(x, z, 19, 40 + k * 13));
const RED: [number, number, number] = [0.42, 0.075, 0.035], BRICK: [number, number, number] = [0.36, 0.115, 0.045], RUST: [number, number, number] = [0.52, 0.17, 0.05], GOLD: [number, number, number] = [0.6, 0.36, 0.09], OLIVE: [number, number, number] = [0.24, 0.22, 0.07];

/** The woods on the hills around: closed at the foot, torn into strips higher up, and gone at about 1100 m above the sea. */
const hills = (k: number) => (x: number, z: number, h: number) => {
  const patch = 0.6 * clump(x, z, 170, 11) + 0.4 * clump(x, z, 47, 5);
  return smoothstep(4, 14, h) * smoothstep(690, 520, h + 160 * (clump(x, z, 210, 7) - 0.5)) * smoothstep(0.3, 0.5, patch + 0.22 * smoothstep(260, 30, h)) * smoothstep(0.25, 0.6, clump(x, z, 95, 40 + k * 13));
};

/** The boulders are scans of warm sandstone. The rivers here carry grey granite. */
const GRANITE = 'diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.36))) * vec3(1.12, 1.08, 1.02) + 0.02;';
const bars = (x: number, z: number) => (1 - wooded(x, z)) * smoothstep(-9, -2, shore(x, z));

const rioVueltas: LocationDef = {
  id: 'rio-vueltas',
  name: 'Río de las Vueltas',
  region: 'Patagonia, Argentina',
  blurb: 'Turquoise glacier water under the granite towers of Fitz Roy, with the beech woods in autumn red. Swing a lure through the seam where the Río Eléctrico pours in.',
  order: 7,
  lat: -49.23, lon: -72.9116, altitude: 435,
  dayOfYear: 101, startHour: 8.5, unlockLevel: 1,
  spawn: { x: 6, z: -11, heading: 246 },
  dock: { boats: ['kayak-wren', 'kayak-kingfisher'], berths: [{ x: 6.7, z: -3.2, heading: 225 }, { x: 9, z: -0.8, heading: 225 }], sign: { x: 9.6, z: -5, heading: 330 } },
  height, flow,
  backdrop: { blend: [270, 430], minHeight: 0.4, crowns: 0.3 },
  water: { absorption: [0.36, 0.125, 0.18], scattering: [0.19, 0.29, 0.23], foam: 0.6, calmChop: 0.013, windExposure: 0.5 },
  waterTemp: 8,
  ground: {
    layers: [
      { set: 'river-stones', scale: 2.4, tint: [0.92, 0.95, 0.95] },
      { set: 'gravel-sand', scale: 2.2, tint: [1.25, 1.36, 1.42] },
      { set: 'steppe-grass', scale: 2.2, tint: [0.55, 0.47, 0.32] },
      { set: 'beech-leaves', scale: 2.3, tint: [1.9, 0.95, 0.6] },
      { set: 'cliff-rock', scale: 4, tint: [0.8, 0.8, 0.8] },
    ],
    weights(x, z, h, slope) {
      const w = wooded(x, z), patch = clump(x, z, 3.1), wide = clump(x, z, 17, 8);
      const land = smoothstep(0.25, 0.6, w + 0.5 * (patch - 0.5)), deep = smoothstep(-0.8, -2, h);
      // Silt settles on the high bars and in slack water.
      const sand = (1 - land) * clamp(0.7 * smoothstep(0.56, 0.7, 0.55 * wide + 0.45 * patch + 0.12 * smoothstep(0.3, 1.1, h)) + deep * 0.4);
      const woods = land * smoothstep(0.12, 0.4, beech(x, z) + 0.25 * (patch - 0.5)), rock = smoothstep(0.75, 1.1, slope) * land;
      return [sand, Math.max(0, land - woods) * (1 - rock), woods * (1 - rock), rock];
    },
  },
  scatter: [
    { model: 'lenga-a', kind: 'tree', spacing: 8.5, radius: [9, 420], density: (x, z) => beech(x, z) * stand(x, z, 0) * 0.8, scale: [1.0, 1.9], sink: 0.1, tint: RED },
    { model: 'lenga-b', kind: 'tree', spacing: 7.5, radius: [9, 420], density: (x, z) => beech(x, z) * stand(x, z, 1) * 0.7, scale: [1.2, 2.6], sink: 0.1, tint: RUST },
    { model: 'lenga-b', kind: 'tree', spacing: 8.5, radius: [9, 420], density: (x, z) => beech(x, z) * stand(x, z, 2) * 0.5, scale: [1.2, 2.4], sink: 0.1, tint: OLIVE },
    { model: 'nire', kind: 'tree', spacing: 7, radius: [8, 300], density: (x, z) => beech(x, z) * stand(x, z, 3) * 0.7, scale: [0.8, 1.6], sink: 0.1, tint: GOLD },
    { model: 'nire', kind: 'tree', spacing: 7.5, radius: [8, 300], density: (x, z) => beech(x, z) * stand(x, z, 4) * 0.7, scale: [0.7, 1.5], sink: 0.1, tint: RUST },
    ...([['lenga-a', BRICK, 0.75], ['lenga-b', RUST, 0.7], ['lenga-b', OLIVE, 0.7]] as const).map(([model, tint, share], i): ScatterDef => ({
      model, kind: 'tree', spacing: 15.5, radius: [420, 1900], density: (x, z, h) => hills(i)(x, z, h) * share, scale: [1.8, 3.4], sink: 0.3, tint,
    })),
    ...(['boulder', 'boulder-b', 'boulder-c'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 7, radius: [3, 110], far: 95, align: 0.5, sink: 0.2, scale: i === 1 ? [0.12, 0.5] : [0.2, 0.9], fragment: GRANITE,
      density: (x, z) => 0.22 * bars(x, z) * smoothstep(0.4, 0.72, clump(x, z, 13, i * 7)) + 0.015,
    })),
    { model: 'stones', kind: 'stone', spacing: 0.9, radius: [1, 32], density: (x, z) => 0.34 * bars(x, z), scale: [0.7, 3.8], sink: 0.012, align: 1, far: 28, fragment: GRANITE },
    { model: 'driftwood-log', kind: 'stone', spacing: 21, radius: [6, 170], far: 170, align: 0.8, sink: 0.12, scale: [0.6, 1.5], density: (x, z) => 0.5 * bars(x, z) * smoothstep(3, 7, shore(x, z)) * smoothstep(0.45, 0.7, clump(x, z, 26, 21)) },
    { model: 'dry-branches', kind: 'stone', spacing: 3.2, radius: [2, 60], far: 55, align: 1, sink: 0.05, scale: [0.6, 1.9], density: (x, z) => 0.3 * bars(x, z) * smoothstep(1.5, 4, shore(x, z)) * smoothstep(0.5, 0.75, clump(x, z, 7, 21)) + 0.03 * wooded(x, z) },
    // Calafate and other scrub, dark green with a touch of red.
    { model: 'willow', kind: 'plant', spacing: 4.4, radius: [6, 260], density: (x, z) => smoothstep(0.3, 0.9, wooded(x, z)) * (0.7 - 0.45 * beech(x, z)) * smoothstep(0.4, 0.62, clump(x, z, 11, 5)) + 0.05 * bars(x, z) * smoothstep(12, 30, shore(x, z)), scale: [0.45, 1.05], align: 0.3, impostor: true, tint: [0.95, 0.62, 0.42], castShadow: true },
    { model: '@coiron', kind: 'plant', spacing: 0.85, radius: [2, 110], density: (x, z) => smoothstep(0.3, 0.8, wooded(x, z) + 0.4 * (clump(x, z, 2.7) - 0.5)) * (0.75 - 0.45 * beech(x, z)) + 0.05 * bars(x, z) * smoothstep(0.6, 0.75, clump(x, z, 15, 9)) * smoothstep(4, 14, shore(x, z)), scale: [0.55, 1.35], align: 0.3, far: 75 },
    { model: '@meadow', kind: 'plant', spacing: 0.42, radius: [2, 45], density: (x, z) => smoothstep(0.2, 0.7, wooded(x, z)) * 0.8 * smoothstep(0.35, 0.65, clump(x, z, 2.3)), scale: [0.5, 1.1], align: 0.5, far: 34 },
  ],
  fish: [
    { species: 'brown-trout', count: 12, size: 1.15 },
    { species: 'rainbow-trout', count: 10 },
    { species: 'brook-trout', count: 7 },
    { species: 'creole-perch', count: 9 },
    { species: 'chinook-salmon', count: 5 },
  ],
  weather: { 'patagonia-fair': 5, 'patagonia-calm': 2, 'patagonia-wind': 4, 'patagonia-grey': 2, 'patagonia-squall': 1.2 },
  ambience: { birds: 0.3, insects: 0, river: 0.85, wind: 0.75, calls: { 'magellanic-woodpecker': 0.7, 'black-faced-ibis': 0.5 } },
  build(ctx) { massif(ctx); condors(ctx); },
};
export default rioVueltas;
