import { clamp, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';
import { build } from './build';
import { clump, flow, forest, height, scrub, shore, SPAWN, turf } from './shape';

const LEAF: [number, number, number] = [0.6, 0.62, 0.6];
/** Moss on whatever looks up, above the reach of the tide. The pictures of the stones are warm and pale; gneiss in the wet is grey. */
const STONE = `{ vec3 up = inverseTransformDirection(normal, viewMatrix); float m = texture2D(uNoise2, vWP.xz / 1.3 + vWP.y * 0.4).g;
  float g = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(g), 0.65) * vec3(0.44, 0.47, 0.5);
  float moss = smoothstep(0.45, 0.95, up.y + (m - 0.5) * 1.1) * smoothstep(0.45, 0.8, vWP.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.058, 0.014) * (0.5 + m), moss); roughnessFactor = mix(roughnessFactor, 1.0, moss); }`;
const DRIFT = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.45) * vec3(0.72, 0.74, 0.76);';
const wood = (model: string, spacing: number, amount: number, scale: [number, number], more: Partial<ScatterDef> = {}): ScatterDef => ({
  model, kind: 'tree', spacing, radius: [12, 270], scale, sink: 0.1, tint: LEAF, density: (x, z) => forest(x, z) * amount, ...more,
});
/** Rocks along the tide line and in the shallows, thicker in some places than in others. */
const rock = (model: string, spacing: number, scale: [number, number], amount: number, dry: number): ScatterDef => ({
  model, kind: 'stone', spacing, scale, radius: [4, 90], impostor: true, align: 0.4, sink: 0.25, fragment: STONE,
  density: (x, z) => { const d = shore(x, z); return d > 13 || d < -dry ? 0 : amount * (0.08 + smoothstep(0.45, 0.68, clump(x, z, 14, spacing))) * smoothstep(3.5, 6, Math.hypot(x - SPAWN.x, z - SPAWN.z)); },
});
const drift = (model: string, spacing: number, scale: [number, number], amount: number): ScatterDef => ({
  model, kind: 'stone', spacing, scale, radius: [5, 120], impostor: true, align: 0.9, sink: 0.06, fragment: DRIFT,
  density: (x, z) => { const e = -shore(x, z); return amount * smoothstep(2.6, 3.8, e) * (1 - smoothstep(5.4, 7, e)); },
});

const milford: LocationDef = {
  id: 'milford-sound',
  name: 'Milford Sound',
  region: 'Fiordland, New Zealand',
  blurb: 'Rainforest down to the tide under Mitre Peak, and waterfalls that multiply when it rains. Cast from the shingle point over the edge of the delta, where the bed drops into the fiord.',
  order: 10,
  lat: -44.67007, lon: 167.92358, altitude: 0,
  dayOfYear: 6, startHour: 8.4, unlockLevel: 1,
  spawn: { ...SPAWN, heading: 340 },
  dock: { boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard', 'boat-petrel'], jetty: { x: 14.6, z: 3, heading: 90, length: 15 }, sign: { x: 13.2, z: 1.3, heading: 290 } },
  height, flow,
  backdrop: { blend: [250, 420], minHeight: -40 },
  water: {
    // Rain from the forest floor lies on the sea like weak tea: it takes the blue and the violet out of the light.
    absorption: [0.24, 0.2, 0.5], scattering: [0.0035, 0.0055, 0.003], foam: 0,
    calmChop: 0.0016, windExposure: 0.4,
  },
  waterTemp: 14,
  ground: {
    layers: [
      { set: 'river-stones', scale: 2.1, tint: [0.4, 0.44, 0.49] },
      { set: 'gravel-sand', scale: 2.2, tint: [0.36, 0.4, 0.45] },
      { set: 'mossy-grass', scale: 2.4, tint: [0.24, 0.36, 0.2] },
      { set: 'forest-floor', scale: 2.8, tint: [0.34, 0.37, 0.28] },
      { set: 'river-silt', scale: 3.9, tint: [0.34, 0.35, 0.33] },
    ],
    weights(x, z, h) {
      const land = turf(x, z), patch = clump(x, z, 3.7, 5), deep = smoothstep(-1.6, -3.6, h + 1.5 * (patch - 0.5));
      const sand = (1 - land) * (1 - deep) * clamp(0.7 * smoothstep(0.56, 0.78, clump(x, z, 5.3, 2) + 0.12 * smoothstep(-0.1, -0.9, h)));
      const woods = land * smoothstep(0.25, 0.7, forest(x, z) + 0.6 * (patch - 0.5));
      return [sand, land - woods, woods, (1 - land) * deep];
    },
  },
  scatter: [
    wood('silver-beech-a', 5.6, 0.62, [0.75, 1.25], { sink: 0.2 }),
    wood('silver-beech-b', 5.4, 0.6, [0.65, 1.2], { sink: 0.2 }),
    wood('rimu', 13, 0.6, [0.7, 1.15], { sink: 0.2 }),
    wood('southern-rata', 12, 0.55, [0.6, 1.1], { density: (x, z) => forest(x, z) * 0.45 + scrub(x, z) * 0.12 * smoothstep(20, 30, Math.hypot(x, z)) }),
    wood('silver-beech-young', 4.2, 0.4, [0.4, 1.15], { density: (x, z) => forest(x, z) * 0.35 + scrub(x, z) * 0.3 }),
    wood('silver-beech-canopy', 6.2, 1, [0.7, 1.25], { radius: [270, 1000], density: (_x, _z, h) => (h > 0.35 ? 0.92 : 0), sink: 2.6 }),
    wood('silver-beech-b', 13, 1, [1, 1.6], { radius: [270, 1000], density: (_x, _z, h) => (h > 0.6 ? 0.7 : 0), sink: 1.6, tint: [0.72, 0.68, 0.56] }),
    wood('southern-rata', 21, 1, [0.8, 1.3], { radius: [270, 1000], density: (x, z, h) => (h > 0.7 ? 0.6 * smoothstep(0.5, 0.7, clump(x, z, 130)) : 0), sink: 2 }),
    { model: 'tree-fern-a', kind: 'plant', spacing: 5.4, radius: [10, 160], impostor: true, castShadow: true, density: (x, z) => scrub(x, z) * 0.34 + forest(x, z) * 0.2, scale: [0.6, 1.2], align: 0, sink: 0.05 },
    { model: 'tree-fern-b', kind: 'plant', spacing: 4.6, radius: [8, 160], impostor: true, castShadow: true, density: (x, z) => scrub(x, z) * 0.36 + forest(x, z) * 0.22, scale: [0.55, 1.15], align: 0, sink: 0.05 },
    { model: 'tree-fern-b', kind: 'plant', spacing: 2.4, radius: [5, 90], impostor: true, castShadow: true, density: (x, z) => turf(x, z) * 0.5 * smoothstep(0.22, 0.42, clump(x, z, 6, 12)) * smoothstep(5, 8, Math.hypot(x - SPAWN.x, z - SPAWN.z)), scale: [0.36, 0.62], align: 0, sink: 1.72 },
    { model: 'harakeke', kind: 'plant', spacing: 2.2, radius: [5, 130], impostor: true, castShadow: true, density: (x, z) => { const e = -shore(x, z); return 0.9 * smoothstep(5, 6.6, e) * (1 - smoothstep(11, 17, e)) * smoothstep(0.32, 0.52, clump(x, z, 8, 5)) * smoothstep(4, 7, Math.hypot(x - SPAWN.x, z - SPAWN.z)); }, scale: [0.6, 1.2], align: 0.2 },
    { model: 'toetoe', kind: 'plant', spacing: 3.6, radius: [6, 120], impostor: true, castShadow: true, density: (x, z) => { const e = -shore(x, z); return 0.5 * smoothstep(5, 7, e) * (1 - smoothstep(10, 14, e)) * smoothstep(0.45, 0.62, clump(x, z, 11, 9)); }, scale: [0.7, 1.15], align: 0.2 },
    { model: 'willow', kind: 'plant', spacing: 2.3, radius: [9, 150], impostor: true, castShadow: true, density: (x, z) => scrub(x, z) * 0.75 * smoothstep(0.28, 0.5, clump(x, z, 7, 1)), scale: [0.7, 1.5], align: 0.2, tint: [0.42, 0.62, 0.34] },
    { model: 'fern', kind: 'plant', spacing: 0.98, radius: [3, 48], far: 20, density: (x, z) => turf(x, z) * (0.55 + 0.4 * smoothstep(0.35, 0.6, clump(x, z, 4, 7))), scale: [0.8, 1.7], align: 0.4, tint: [0.8, 0.95, 0.6] },
    { model: '@meadow', kind: 'plant', spacing: 0.4, radius: [1.5, 55], far: 36, density: (x, z) => turf(x, z) * (1 - 0.9 * forest(x, z)) * 0.6 * smoothstep(0.3, 0.55, clump(x, z, 5, 4)), scale: [0.4, 0.9], align: 0.5 },
    { model: '@sedge', kind: 'plant', spacing: 0.8, radius: [1.5, 60], far: 50, density: (x, z) => smoothstep(4.6, 6.4, -shore(x, z)) * 0.5 * smoothstep(0.4, 0.62, clump(x, z, 3.1, 2)), scale: [0.6, 1.4], align: 0.3 },
    rock('mossy-rock-a', 5.5, [0.25, 0.9], 0.5, 9), rock('mossy-rock-b', 6.5, [0.25, 0.85], 0.5, 9), rock('mossy-rock-c', 4.5, [0.25, 0.9], 0.5, 9),
    // These two are orange in their distant pictures, so they stay near.
    { ...rock('boulder', 5.5, [0.15, 0.6], 0.5, 5), radius: [4, 20], impostor: false, far: 34 }, { ...rock('boulder-c', 5, [0.15, 0.55], 0.5, 5), radius: [4, 20], impostor: false, far: 34 },
    drift('driftwood-a', 6.5, [0.7, 1.7], 0.5), drift('driftwood-b', 3.4, [0.5, 1.5], 0.42), drift('driftwood-root', 13, [0.35, 0.75], 0.6),
    { model: 'stones', kind: 'stone', spacing: 0.85, radius: [0.8, 30], far: 26, density: (x, z) => { const d = shore(x, z); return d < 6 && turf(x, z) < 0.4 ? 0.14 + 0.34 * smoothstep(0.42, 0.62, clump(x, z, 3.4, 6)) : 0; }, scale: [0.6, 3], sink: 0.012, align: 1, fragment: 'diffuseColor.rgb *= vec3(0.42, 0.46, 0.5);' },
  ],
  fish: [
    { species: 'kahawai', count: 48 }, { species: 'blue-cod', count: 26 }, { species: 'sea-perch', count: 16 }, { species: 'banded-wrasse', count: 14 },
    { species: 'barracouta', count: 10 }, { species: 'sand-flounder', count: 8 }, { species: 'fiord-sea-trout', count: 7 }, { species: 'spiny-dogfish', count: 8 },
    { species: 'yellowtail-kingfish', count: 3 }, { species: 'hapuku', count: 3 }, { species: 'sevengill-shark', count: 2 },
  ],
  weather: { 'fiord-still': 4, 'fiord-drizzle': 2.4, 'fiord-downpour': 1.8, 'fiord-breeze': 1.6, 'fiord-clear': 1.8 },
  build,
  ambience: { birds: 0.35, insects: 0.1, river: 0.22, wind: 0.25, calls: { bellbird: 2.4, tui: 2, kea: 0.7, morepork: 2.2 } },
};
export default milford;
