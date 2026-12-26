import { clamp, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';
import { build } from './details';
import { around, CAMP, clump, cypress, floor, flow, height, ridge, shore, SPAWN, view } from './shape';

/** Cypresses that stand alone in the water and frame the view: x, z. */
const LONE: [number, number][] = [[-10, -20], [-19, -29], [4, -27], [-22, -46], [-2, -44], [-34, -33], [-30, -74], [-6, 27], [-15, 38], [3, 21], [-62, -30], [-70, 8], [-58, 44]];
const lone = (x: number, z: number) => { let k = 0; for (const [a, b] of LONE) k = Math.max(k, around(x, z, a, b, 2.2, 4)); return k; };

/** Room for trees, 0..1. Along the shore they stand out into the water. The dock, the camp and the first casts stay open. */
function room(x: number, z: number) {
  const d = shore(x, z);
  if (d > 14) return 0;
  const open = smoothstep(7, 13, Math.hypot((x - 15) * 0.7, z)) * (1 - around(x, z, CAMP.x, CAMP.z, 8, 11)) * (1 - around(x, z, 25, 4, 5, 8));
  return open * (d < 0 ? 1 : 0.8 * smoothstep(13, 3, d + 10 * (clump(x, z, 13, 3) - 0.4)));
}
/** Beyond the first hundreds of metres only the edge of the forest can be seen. */
const edge = (x: number, z: number) => smoothstep(-75, -50, shore(x, z));

// Floods leave a dark, damp foot on every trunk, and a line of pale lichen above it.
const FLOODMARK = `{
  float rise = vWP.y + (texture2D(uNoise2, vWP.xz / 2.3).r - 0.5) * 0.25;
  float damp = 1.0 - smoothstep(0.35, 0.62, rise), lichen = smoothstep(0.55, 0.8, rise) * (1.0 - smoothstep(0.9, 2.2, rise)) * smoothstep(0.42, 0.62, texture2D(uNoise2, vec2(vWP.x + vWP.z, vWP.y) / 0.9).g);
  if (vWP.y < 3.0) { diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), vec3(0.4, 0.42, 0.34), damp), vec3(0.3, 0.32, 0.27), lichen * 0.45); roughnessFactor = mix(roughnessFactor, 0.55, damp); }
}`;

const RUST: [number, number, number] = [0.92, 0.86, 0.8], GREEN: [number, number, number] = [0.8, 0.86, 0.74];
const trunk = (model: string, spacing: number, scale: [number, number], share: (c: number) => number, tint: [number, number, number], alone = 0): ScatterDef[] => [
  { model, kind: 'tree', spacing, scale, tint, sink: 0.05, radius: [8, 210], fragment: FLOODMARK, density: (x, z) => Math.max(room(x, z) * share(cypress(x, z)), alone * lone(x, z)) },
  { model, kind: 'tree', spacing: spacing * 1.3, scale, tint, sink: 0.05, radius: [210, 760], fragment: FLOODMARK, density: (x, z) => room(x, z) * edge(x, z) * Math.min(share(cypress(x, z)) * 1.4, 1) },
];

const hyacinth = (x: number, z: number, h: number) => (h > -0.12 ? 0 : 0.95 * smoothstep(0.6, 0.68, clump(x, z, 9, 11)) * smoothstep(13, 6, shore(x, z)) * (1 - around(x, z, SPAWN.x - 2, SPAWN.z, 5, 8)) * view(x, z));

const bayou: LocationDef = {
  id: 'atchafalaya-bayou',
  name: 'Atchafalaya Bayou',
  region: 'Louisiana, USA',
  blurb: 'A still, tea-coloured bayou in Buffalo Cove in November, when the cypress turns red under its Spanish moss. Bass hide among the knees, and alligator gar roll in the channel.',
  order: 7,
  lat: 30.02, lon: -91.5458, altitude: 2,
  dayOfYear: 315, startHour: 7.5, unlockLevel: 1,
  spawn: { ...SPAWN, heading: 334 },
  dock: {
    boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard'], sign: { x: 24, z: -1.6, heading: 200 },
    berths: [{ x: 12, z: 1.55, heading: 270 }, { x: 16.6, z: 1.6, heading: 270 }, { x: 12.6, z: -1.6, heading: 270 }],
  },
  height, floor, flow,
  backdrop: { blend: [440, 540], minHeight: -3 },
  water: {
    absorption: [0.3, 0.55, 1.25], scattering: [0.04, 0.032, 0.012], foam: 0,
    calmChop: 0.0015, windExposure: 0.16,
  },
  waterTemp: 19,
  ground: {
    layers: [
      { set: 'swamp-mud', scale: 2.6, tint: [0.62, 0.66, 0.6] },
      { set: 'dark-mud', scale: 2.8 },
      { set: 'leaf-litter', scale: 1.5, tint: [0.62, 0.52, 0.42] },
      { set: 'mossy-grass', scale: 2.6, tint: [0.62, 0.66, 0.42] },
    ],
    weights(x, z, h) {
      const dry = smoothstep(-0.12, 0.16, h), patch = clump(x, z, 3.3), camp = ridge(x, z);
      const grass = dry * smoothstep(0.35, 0.8, camp * 0.7 + 0.45 * clump(x, z, 5, 6)) * smoothstep(0.2, 0.45, h);
      const litter = (0.25 + 0.75 * cypress(x, z)) * smoothstep(0.38, 0.62, patch) * smoothstep(-0.3, 0.05, h) * (1 - grass);
      return [dry * (1 - grass) * (1 - litter), litter, grass, 0];
    },
  },
  scatter: [
    ...trunk('cypress-old', 9.5, [0.8, 1.2], (c) => c * 0.8, RUST, 0.8),
    ...trunk('cypress-tall', 8.5, [0.7, 1.15], (c) => c * 0.75, RUST, 0.25),
    ...trunk('cypress-young', 7.5, [0.5, 1.15], (c) => c * 0.42, RUST),
    ...trunk('tupelo', 8, [0.7, 1.15], (c) => 0.35 + 0.2 * (1 - c), GREEN),
    ...trunk('water-oak', 9, [0.7, 1.3], (c) => 0.95 * smoothstep(0.75, 0.3, c), GREEN),
    { model: 'cypress-snag', kind: 'tree', spacing: 17, radius: [12, 300], scale: [0.6, 1.1], sink: 0.05, density: (x, z) => room(x, z) * cypress(x, z) * 0.42, fragment: FLOODMARK, tint: [0.95, 0.95, 0.95] },
    { model: 'cypress-knees', kind: 'stone', spacing: 2.6, radius: [4, 75], scale: [0.45, 1.25], sink: 0.02, far: 60, density: (x, z, h) => (h < -0.75 || h > 0.4 ? 0 : cypress(x, z) * 0.5 * smoothstep(0.3, 0.6, clump(x, z, 5, 3)) * (1 - ridge(x, z))), fragment: FLOODMARK },
    { model: 'palmetto', kind: 'plant', spacing: 1.7, radius: [5, 150], scale: [0.8, 1.7], impostor: true, castShadow: true, density: (x, z, h) => (h < 0.12 ? 0 : smoothstep(0.35, 0.6, clump(x, z, 8, 2)) * 0.8 * (1 - around(x, z, CAMP.x, CAMP.z, 5, 8)) * (1 - around(x, z, 24, 3, 3, 6))) },
    { model: 'willow', kind: 'plant', spacing: 3.2, radius: [9, 420], scale: [0.7, 1.7], impostor: true, tint: [0.62, 0.6, 0.34], density: (x, z, h) => { const d = shore(x, z); return d < -45 || d > 1.5 ? 0 : (h > -0.1 ? 0.5 : 0.14) * smoothstep(0.42, 0.62, clump(x, z, 12, 8)) * smoothstep(8, 13, Math.hypot(x - 15, z)) * view(x, z); } },
    { model: 'fern', kind: 'plant', spacing: 1.5, radius: [5, 60], scale: [0.5, 1.1], align: 0.3, far: 34, tint: [0.8, 0.85, 0.5], density: (x, z, h) => (h < 0.1 ? 0 : 0.5 * smoothstep(0.4, 0.65, clump(x, z, 4, 5)) * (1 - 0.8 * ridge(x, z))) },
    { model: 'fallen-trunk', kind: 'stone', spacing: 13, radius: [10, 110], scale: [0.8, 1.7], sink: 0.12, align: 0.6, far: 90, density: (x, z, h) => (h < -0.9 ? 0 : 0.4 * (1 - ridge(x, z)) * smoothstep(10, 16, Math.hypot(x - 12, z))), fragment: FLOODMARK },
    { model: 'marsh-grass', kind: 'plant', spacing: 0.62, radius: [6, 45], far: 45, scale: [0.7, 1.3], density: (x, z) => { const d = shore(x, z); return d > -2 && d < 3 ? 0.8 * smoothstep(0.56, 0.68, clump(x, z, 14, 5)) * smoothstep(7, 11, Math.hypot(x - 13, z)) * view(x, z) : 0; } },
    { model: 'reed-far', kind: 'plant', spacing: 1.5, radius: [45, 420], impostor: true, scale: [0.6, 1.05], tint: [1.1, 0.9, 0.6], density: (x, z) => { const d = shore(x, z); return d > -3 && d < 3.5 ? smoothstep(0.52, 0.64, clump(x, z, 14, 5)) : 0; } },
    { model: 'water-hyacinth', kind: 'plant', floats: true, spacing: 0.72, radius: [4, 19], far: 60, scale: [0.7, 1.15], castShadow: true, density: hyacinth },
    { model: 'water-hyacinth-far', kind: 'plant', floats: true, spacing: 0.76, radius: [19, 52], far: 55, scale: [0.75, 1.2], density: hyacinth },
    { model: 'lily-pads', kind: 'plant', floats: true, spacing: 1.5, radius: [3.5, 90], far: 90, scale: [0.8, 1.4], density: (x, z, h) => { const d = shore(x, z); return h > -0.2 || d < 0.5 || d > 17 ? 0 : 0.85 * smoothstep(0.52, 0.64, clump(x, z, 10, 15)) * (1 - around(x, z, SPAWN.x - 5, SPAWN.z - 4, 4, 8)); } },
    { model: 'lotus-dry', kind: 'plant', spacing: 1.7, radius: [5, 70], far: 70, scale: [0.8, 1.3], density: (x, z, h) => (h > -0.25 || h < -1 ? 0 : 0.7 * smoothstep(0.58, 0.68, clump(x, z, 12, 21)) * smoothstep(6, 10, Math.hypot(x - SPAWN.x, z - SPAWN.z)) * view(x, z)) },
    { model: '@meadow', kind: 'plant', spacing: 0.36, radius: [2, 60], scale: [0.5, 1.3], align: 0.4, far: 40, density: (x, z, h) => (h < 0.1 ? 0 : clamp(ridge(x, z) * 0.9 + 0.3 * smoothstep(0.5, 0.7, clump(x, z, 3, 9)))) },
    { model: '@sedge', kind: 'plant', spacing: 0.8, radius: [2.5, 60], scale: [0.6, 1.5], align: 0.3, far: 55, density: (x, z, h) => (h < -0.08 || h > 0.5 ? 0 : 0.7 * smoothstep(0.42, 0.62, clump(x, z, 3.7, 2))) },
  ],
  fish: [
    { species: 'bluegill', count: 24 },
    { species: 'black-crappie', count: 18 },
    { species: 'largemouth-bass', count: 16 },
    { species: 'channel-catfish', count: 10 },
    { species: 'freshwater-drum', count: 9 },
    { species: 'spotted-gar', count: 9 },
    { species: 'bowfin', count: 8 },
    { species: 'blue-catfish', count: 4 },
    { species: 'alligator-gar', count: 4 },
  ],
  weather: { 'bayou-mist': 5, 'bayou-gold': 4, 'bayou-breeze': 2, 'bayou-grey': 2, 'bayou-shower': 0.8 },
  ambience: { birds: 0.35, insects: 0.55, river: 0.04, wind: 0.12, calls: { 'barred-owl': 0.9, 'carolina-wren': 2.5, 'pileated-woodpecker': 0.7, 'great-blue-heron': 0.4, 'leopard-frog': 2 } },
  build,
};
export default bayou;
