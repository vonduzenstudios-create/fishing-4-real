import { clamp, smoothstep } from '../../../core/math';
import type { LocationDef } from '../../types';
import { build } from './build';
import { FLOODED } from './look';
import { clear, clump, dry, floor, flow, forest, height, open } from './shape';

/** The scans were lit by an open sky. In this forest leaves are darker, and every kind has its own green. */
const GREEN = { bush: [0.62, 0.66, 0.42], laurel: [0.58, 0.64, 0.46], feather: [0.7, 0.72, 0.4], tall: [0.5, 0.58, 0.44], palm: [0.5, 0.56, 0.34] } satisfies Record<string, [number, number, number]>;

const amazon: LocationDef = {
  id: 'amazon',
  name: 'Anavilhanas',
  region: 'Rio Negro, Brazil',
  blurb: 'High water in the Amazon. The river stands three metres deep in the forest, black as tea and smooth as glass. Fish hunt between the trunks.',
  order: 3,
  lat: -2.62, lon: -60.8, altitude: 22,
  dayOfYear: 166, startHour: 7.1, unlockLevel: 1,
  spawn: { x: -0.2, z: -4.3, heading: 8 },
  dock: {
    boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard'], sign: { x: -2.3, z: 6.6, heading: 20 },
    berths: [{ x: -5, z: 3.1, heading: 342 }, { x: -8, z: 5.1, heading: 320 }, { x: -2.25, z: -2.9, heading: 0 }],
  },
  height, flow, floor,
  water: {
    // Rain forest tea: dissolved leaves absorb about 9 per metre in the blue and leave the red (measured in the Rio Negro: 8.97 at 440 nm, slope 0.015; a little clearer here, so that the fish can be seen).
    absorption: [0.78, 1.42, 4.4], scattering: [0.035, 0.022, 0.008], foam: 0.12,
    calmChop: 0.00014, windExposure: 0.06,
  },
  waterTemp: 29,
  ground: {
    layers: [
      { set: 'leaf-litter', scale: 2, tint: [0.33, 0.41, 0.42] },
      { set: 'dark-mud', scale: 2.35, tint: [1.1, 1, 0.9] },
      { set: 'pale-sand', scale: 2, tint: [0.95, 0.92, 0.85] },
      { set: 'forest-floor', scale: 2.8, tint: [0.5, 0.46, 0.34] },
    ],
    weights(x, z, h) {
      const patch = clump(x, z, 2.7), land = dry(x, z), shore = smoothstep(-1.7, -0.5, h) * smoothstep(0.42, 0.12, h);
      const sand = shore * smoothstep(0.3, 0.7, patch) * 0.6 + smoothstep(-2.6, -4, h) * 0.6 * smoothstep(0.35, 0.7, patch);
      const mud = clamp((1 - land) * smoothstep(0.4, 0.7, clump(x, z, 5, 4)) * 0.8 + shore * 0.55);
      return [clamp(mud * (1 - sand)), clamp(sand), land * smoothstep(0.35, 0.65, clump(x, z, 4.1, 8)) * (1 - shore), 0];
    },
  },
  scatter: [
    // The wall along the water: crowns of small trees that stand up to their necks in it.
    { model: 'igapo-bush', kind: 'tree', tint: GREEN.bush, spacing: 3.6, radius: [9, 260], sink: 0.1, scale: [0.75, 1.35], fragment: FLOODED, density: (x, z) => { const o = open(x, z); return forest(x, z) * smoothstep(-15, -3, o) * (0.35 + 0.65 * smoothstep(0.3, 0.6, clump(x, z, 9, 2))); } },
    { model: 'igapo-bush', kind: 'tree', tint: GREEN.bush, spacing: 5.5, radius: [9, 260], sink: 0.1, scale: [0.8, 1.4], fragment: FLOODED, density: (x, z) => (open(x, z) < -13 && open(x, z) > -42 ? 0.7 : 0) },
    { model: 'igapo-a', kind: 'tree', tint: GREEN.laurel, spacing: 7, radius: [9, 300], sink: 0.1, scale: [0.75, 1.15], fragment: FLOODED, density: (x, z) => forest(x, z) * (open(x, z) > -60 ? 0.62 : 0) },
    { model: 'igapo-b', kind: 'tree', tint: GREEN.feather, spacing: 9, radius: [9, 300], sink: 0.1, scale: [0.8, 1.2], fragment: FLOODED, density: (x, z) => forest(x, z) * (open(x, z) > -45 ? 0.75 * smoothstep(-40, -6, open(x, z)) + 0.15 : 0) },
    { model: 'igapo-c', kind: 'tree', tint: GREEN.tall, spacing: 9.5, radius: [9, 340], sink: 0.1, scale: [0.75, 1.15], fragment: FLOODED, density: (x, z) => forest(x, z) * (open(x, z) > -70 ? 0.6 * smoothstep(0, -9, open(x, z)) : 0) },
    { model: 'jauari', kind: 'tree', tint: GREEN.palm, spacing: 8, radius: [9, 260], sink: 0.1, scale: [0.8, 1.2], fragment: FLOODED, density: (x, z) => forest(x, z) * smoothstep(-22, -3, open(x, z)) * 0.8 * smoothstep(0.5, 0.7, clump(x, z, 21, 7)) },
    // The islet behind the landing.
    { model: 'igapo-c', kind: 'tree', tint: GREEN.tall, spacing: 7, radius: [8, 60], scale: [0.7, 0.95], sink: 0.1, fragment: FLOODED, density: (x, z) => dry(x, z) * clear(x, z, 2) * 0.6 },
    { model: 'jauari', kind: 'tree', tint: GREEN.palm, spacing: 6, radius: [8, 60], scale: [0.7, 1], sink: 0.1, fragment: FLOODED, density: (x, z) => dry(x, z) * clear(x, z, 1.5) * 0.5 },
    { model: 'pachira', kind: 'plant', spacing: 1.7, radius: [5, 45], far: 45, castShadow: true, scale: [0.8, 1.9], align: 0.2, density: (x, z) => dry(x, z) * clear(x, z, 0.3) * 0.75 },
    { model: 'anthurium', kind: 'plant', spacing: 0.85, radius: [5, 45], far: 32, scale: [0.6, 1.4], align: 0.4, density: (x, z) => dry(x, z) * clear(x, z) * 0.75 * smoothstep(0.3, 0.6, clump(x, z, 3, 1)) },
    { model: 'calathea', kind: 'plant', spacing: 0.75, radius: [5, 45], far: 32, scale: [0.7, 1.7], align: 0.4, density: (x, z) => dry(x, z) * clear(x, z) * 0.75 * smoothstep(0.6, 0.35, clump(x, z, 3, 1)) },
    { model: 'fern', kind: 'plant', spacing: 0.95, radius: [5, 45], far: 20, scale: [0.6, 1.4], align: 0.4, density: (x, z) => dry(x, z) * clear(x, z) * 0.36 },
    { model: '@sedge', kind: 'plant', spacing: 0.55, radius: [3, 45], far: 40, scale: [0.6, 1.2], align: 0.3, fragment: 'diffuseColor.rgb *= vec3(0.55, 0.74, 0.45);', density: (x, z, h) => (h < 0.35 && h > -0.35 ? clear(x, z) * 0.75 * smoothstep(0.35, 0.6, clump(x, z, 2.6, 6)) : 0) },
    { model: 'fallen-trunk', kind: 'stone', spacing: 9, radius: [6, 60], far: 60, scale: [0.6, 1.3], sink: 0.15, align: 0.8, density: (x, z, h) => (h > -2.6 ? clear(x, z, 3) * 0.3 : 0) },
    // Floating meadows along the edge of the forest.
    { model: '@sedge', kind: 'plant', spacing: 0.5, radius: [9, 90], far: 70, floats: true, scale: [0.7, 1.5], fragment: 'diffuseColor.rgb *= vec3(0.5, 0.72, 0.42);', density: (x, z) => { const o = open(x, z); return smoothstep(-3.5, -1, o) * smoothstep(3, 0.8, o) * 0.8 * smoothstep(0.52, 0.66, clump(x, z, 12, 5)); } },
  ],
  fish: [
    { species: 'red-piranha', count: 42 },
    { species: 'peacock-bass', count: 18 },
    { species: 'black-piranha', count: 10 },
    { species: 'silver-arowana', count: 9 },
    { species: 'tambaqui', count: 8 },
    { species: 'redtail-catfish', count: 5 },
    { species: 'arapaima', count: 3 },
  ],
  weather: { 'tropical-morning': 5, 'tropical-fair': 4, 'tropical-haze': 2, 'tropical-rain': 2 },
  ambience: { birds: 0.5, insects: 0.85, river: 0.05, wind: 0.15, calls: { 'howler-monkey': 0.5, 'screaming-piha': 5, oropendola: 2, macaw: 1, toucan: 1.2, potoo: 1.2, 'tree-frog': 14, toad: 3 } },
  build,
};
export default amazon;
