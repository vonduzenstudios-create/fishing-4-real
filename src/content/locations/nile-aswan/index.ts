import { clamp, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';
import { build } from './landmarks';
import { around, clump, desert, flow, granite, green, height, shore, skerry, SPAWN } from './shape';

/** Palms that frame the first view, besides the groves that the satellite sees. */
const grove = (x: number, z: number) => Math.max(around(x, z, 4, -23, 4, 8) * 1.6, around(x, z, 27, -30, 3, 9), around(x, z, 14, 36, 4, 12), around(x, z, 44, -62, 5, 16) * 0.8, around(x, z, 46, 14, 4, 11) * 0.7);
const palms = (x: number, z: number, h: number) => (h < 0.4 ? 0 : clamp(grove(x, z) + smoothstep(0.35, 0.8, green(x, z)) * (0.25 + 0.75 * smoothstep(0.35, 0.6, clump(x, z, 28)))));
/** Damp ground just above the water, where things grow without rain. */
const bank = (x: number, z: number) => { const e = -shore(x, z); return smoothstep(0.2, 1.6, e) * (1 - smoothstep(5, 12, e)); };
const open = (x: number, z: number) => smoothstep(5, 10, Math.hypot(x - SPAWN.x, z - SPAWN.z));
/** Reed beds grow in the shallows in patches. They leave the casting spots free. */
const reeds = (x: number, z: number) => { const d = shore(x, z); return d > -1.6 && d < 2.6 ? smoothstep(0.46, 0.62, clump(x, z, 13, 5)) * smoothstep(9, 15, Math.hypot(x - SPAWN.x, z - SPAWN.z)) * (1 - around(x, z, -9, -22, 11, 15)) : 0; };

const PALM: [number, number, number] = [0.8, 0.76, 0.72];

const rock = (model: string, spacing: number, scale: [number, number], amount: number, more: Partial<ScatterDef> = {}): ScatterDef => ({
  model, kind: 'stone', spacing, scale, radius: [11, 150], impostor: true, align: 0.25, sink: 0.35,
  density: (x, z) => {
    const d = shore(x, z);
    return desert(x, z) > 0.5 || d > 13 ? 0 : amount * (0.12 + granite(x, z)) * (0.35 + smoothstep(-14, -1, d)) * smoothstep(0.3, 0.6, clump(x, z, 17, spacing));
  },
  ...more,
});

const nileAswan: LocationDef = {
  id: 'nile-aswan',
  name: 'Nile River',
  region: 'Aswan, Egypt',
  blurb: 'Granite islands of the First Cataract, with desert sand on the far bank and feluccas in the channel. Nile perch hunt in the deep runs between the rocks.',
  order: 2,
  lat: 24.0856, lon: 32.8803, altitude: 83,
  dayOfYear: 71, startHour: 7.6, unlockLevel: 1,
  spawn: { ...SPAWN, heading: 326 },
  dock: { boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard', 'boat-petrel'], jetty: { x: -8.7, z: 14, heading: 270, length: 14 }, sign: { x: -7.4, z: 12.4, heading: 30 } },
  height, flow,
  backdrop: { blend: [520, 700], minHeight: -6 },
  water: {
    absorption: [0.36, 0.1, 0.145], scattering: [0.016, 0.03, 0.022], foam: 0.4,
    calmChop: 0.007, windExposure: 0.5,
  },
  waterTemp: 22,
  ground: {
    layers: [
      { set: 'river-silt', scale: 3.9, tint: [1.15, 1.1, 1.05] },
      { set: 'dune-sand', scale: 2.5, tint: [1.04, 1.26, 1.28] },
      { set: 'dry-earth', scale: 4, tint: [0.92, 1.1, 1.5] },
      { set: 'granite', scale: 2.6, tint: [0.6, 0.52, 0.52] },
      { set: 'mossy-grass', scale: 2.6, tint: [0.42, 0.56, 0.4] },
    ],
    weights(x, z, h, slope) {
      const w = desert(x, z), dry = smoothstep(-0.1, 0.35, h), g = granite(x, z) * (1 - w), patch = clump(x, z, 3.7);
      const stone = Math.max(g * smoothstep(0.25, 0.55, g + 0.25 * (patch - 0.5)), smoothstep(0.7, 1.05, slope) * (1 - w));
      const sand = Math.max(w * smoothstep(-3.5, -1.5, h), (1 - w) * smoothstep(0.42, 0.66, clump(x, z, 9, 2) + 0.35 * around(x, z, SPAWN.x, SPAWN.z, 3, 9)) * smoothstep(-1.6, -0.6, h) * (1 - smoothstep(1.1, 2.2, h)));
      const grass = bank(x, z) * smoothstep(0.1, 0.4, h) * smoothstep(0.42, 0.62, clump(x, z, 5.5, 8)) * (1 - 0.75 * w) * open(x, z);
      const rest = 1 - stone, s = sand * rest * (1 - grass);
      return [s, dry * rest * (1 - grass) * (1 - s), stone, grass * rest];
    },
  },
  scatter: [
    { model: 'date-palm-a', kind: 'tree', spacing: 6.4, radius: [9, 260], density: (x, z, h) => palms(x, z, h) * 0.5, scale: [0.75, 1.25], sink: 0.1, tint: PALM },
    { model: 'date-palm-b', kind: 'tree', spacing: 6.8, radius: [9, 260], density: (x, z, h) => palms(x, z, h) * 0.42, scale: [0.7, 1.2], sink: 0.1, tint: PALM },
    { model: 'date-palm-c', kind: 'tree', spacing: 7.6, radius: [9, 260], density: (x, z, h) => palms(x, z, h) * 0.35 + (h > 0.4 ? bank(x, z) * 0.05 : 0), scale: [0.6, 1.1], sink: 0.1, tint: PALM },
    { model: 'date-palm-a', kind: 'tree', spacing: 8.5, radius: [260, 1050], density: (x, z, h) => palms(x, z, h) * 0.75, scale: [0.8, 1.35], sink: 0.2, tint: PALM },
    { model: 'date-palm-b', kind: 'tree', spacing: 9.5, radius: [260, 1050], density: (x, z, h) => palms(x, z, h) * 0.6, scale: [0.8, 1.3], sink: 0.2, tint: PALM },
    { model: 'nile-acacia', kind: 'tree', spacing: 8.5, radius: [16, 1050], density: (x, z, h) => (h < 0.5 ? 0 : smoothstep(0.2, 0.6, green(x, z)) * 0.3 + bank(x, z) * (1 - desert(x, z)) * 0.07 * open(x, z)), scale: [0.6, 1.35], sink: 0.1, tint: [0.7, 0.66, 0.6] },
    { model: 'willow', kind: 'plant', spacing: 2.8, radius: [8, 420], density: (x, z, h) => (h < 0.15 ? 0 : (bank(x, z) * 0.5 * smoothstep(0.42, 0.62, clump(x, z, 11, 3)) + smoothstep(0.3, 0.8, green(x, z)) * 0.18) * open(x, z)), scale: [0.7, 1.7], align: 0.2, impostor: true, tint: [0.55, 0.64, 0.46], castShadow: true },
    { model: 'reed', kind: 'plant', spacing: 0.85, radius: [6, 40], far: 40, density: (x, z) => reeds(x, z) * 0.8, scale: [0.7, 1.2], tint: [1.1, 1.15, 1], castShadow: true },
    { model: 'reed-far', kind: 'plant', spacing: 1.5, radius: [40, 420], density: (x, z) => reeds(x, z), scale: [0.8, 1.3], impostor: true, tint: [0.95, 0.95, 0.85] },
    { model: 'papyrus', kind: 'plant', spacing: 0.85, radius: [6, 70], density: (x, z) => { const d = shore(x, z); return d > -1.4 && d < 1.2 ? 0.75 * Math.max(around(x, z, -8, -14, 1.5, 4), around(x, z, 2, 19, 2, 5), smoothstep(0.66, 0.74, clump(x, z, 15, 9))) : 0; }, scale: [0.7, 1.15], impostor: true, castShadow: true },
    ...(['granite-round-a', 'granite-round-b', 'granite-round-c'] as const).flatMap((model): ScatterDef[] => [
      { model, kind: 'stone', spacing: 3.6, radius: [14, 150], impostor: true, align: 0, sink: 0.35, scale: [0.6, 2.3], density: (x, z) => 0.7 * smoothstep(0.35, 0.95, skerry(x, z)) },
      rock(model, 6, [0.4, 2.4], 1),
      rock(model, 5, [0.2, 0.7], 0.5, { radius: [7, 70], sink: 0.25 }),
    ]),
    rock('granite-a', 8, [0.3, 1.1], 0.6),
    rock('boulder', 8, [0.3, 1.2], 0.6),
    rock('boulder-b', 7, [0.25, 0.9], 0.4, { radius: [7, 90] }),
    // Dark rock that the wind has cleared of sand, on the hill across the river.
    ...(['boulder', 'boulder-b'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 6.5, radius: [90, 430], far: 60, impostor: true, align: 0.6, sink: 0.45, scale: [0.4, 2.2],
      density: (x, z) => (desert(x, z) < 0.5 || shore(x, z) > -3 ? 0 : 0.5 * smoothstep(0.6, 0.78, clump(x, z, 38, i * 3 + 1)) * smoothstep(0.35, 0.6, clump(x, z, 9, i)) + 0.006),
    })),
    { model: 'stones', kind: 'stone', spacing: 1, radius: [1, 30], density: (x, z) => { const d = shore(x, z); return d < 5 && desert(x, z) < 0.5 ? 0.12 + 0.3 * smoothstep(0.5, 0.7, clump(x, z, 4, 6)) : 0; }, scale: [0.6, 2.8], sink: 0.012, align: 1, far: 26 },
    { model: '@meadow', kind: 'plant', spacing: 0.4, radius: [2, 55], density: (x, z, h) => (h < 0.06 ? 0 : bank(x, z) * smoothstep(0.42, 0.62, clump(x, z, 5.5, 8)) * (1 - granite(x, z)) * 0.9 * open(x, z)), scale: [0.5, 1.2], align: 0.5, far: 38 },
    { model: '@sedge', kind: 'plant', spacing: 0.9, radius: [2.5, 60], density: (x, z, h) => (h < 0.1 ? 0 : (0.1 + 0.55 * bank(x, z)) * smoothstep(0.45, 0.68, clump(x, z, 3.1, 2)) * (1 - 0.8 * granite(x, z)) * (1 - 0.9 * desert(x, z))), scale: [0.5, 1.25], align: 0.3, far: 55 },
  ],
  fish: [
    { species: 'nile-tilapia', count: 26 },
    { species: 'nile-tigerfish', count: 16 },
    { species: 'nile-perch', count: 14 },
    { species: 'nile-carp', count: 10 },
    { species: 'bayad', count: 10 },
    { species: 'sharptooth-catfish', count: 8 },
    { species: 'elephantfish', count: 8 },
    { species: 'vundu', count: 4 },
  ],
  weather: { 'desert-clear': 5, 'desert-haze': 3, 'desert-breeze': 3, 'desert-high-cloud': 2, khamsin: 0.7 },
  ambience: { birds: 0.45, insects: 0.2, river: 0.35, wind: 0.3, calls: { 'laughing-dove': 5, hoopoe: 1.5, 'cattle-egret': 0.8, 'pied-kingfisher': 1.2 } },
  build,
};
export default nileAswan;
