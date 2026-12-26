import { clamp, noise2, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';
import { buildBoats } from './boats';
import { buildLife } from './life';
import { floor, flow, height, inland, sand, turf } from './shore';
import { buildVillage, covered } from './village';

const clump = (x: number, z: number, s: number, o = 0) => noise2(x / s + o, z / s - o);
const free = (x: number, z: number) => (covered(x, z) ? 0 : 1);

const lofoten: LocationDef = {
  id: 'lofoten',
  name: 'Reinefjord',
  region: 'Lofoten, Norway',
  blurb: 'Red cabins on piles, peaks that rise from the sea, and a sun that does not set in June. Cast from the quay for saithe and mackerel, or go deep for cod and halibut.',
  order: 4,
  lat: 67.9472, lon: 13.1296, altitude: 0,
  dayOfYear: 160, startHour: 6.2, unlockLevel: 3,
  spawn: { x: -6.6, z: -0.6, heading: 330 },
  dock: { boats: ['kayak-kingfisher', 'boat-mallard', 'boat-petrel'], jetty: { x: 2.7, z: 13, heading: 270, length: 16 }, sign: { x: 3.4, z: 14.6, heading: 330 } },
  height, flow, floor,
  backdrop: { blend: [150, 265], minHeight: -60 },
  water: { absorption: [0.34, 0.062, 0.07], scattering: [0.006, 0.013, 0.0155], foam: 0.4, calmChop: 0.007, windExposure: 0.6 },
  waterTemp: 8,
  ground: {
    layers: [
      { set: 'lichen-granite', scale: 3, tint: [0.92, 0.9, 0.95] },
      { set: 'tidal-rock', scale: 2.2, tint: [0.75, 0.72, 0.62] },
      { set: 'mossy-grass', scale: 2.6, tint: [0.5, 0.62, 0.42] },
      { set: 'shell-sand', scale: 3, tint: [1.25, 1.22, 1.12] },
      { set: 'cliff-rock', scale: 4, tint: [0.62, 0.72, 0.88] },
    ],
    weights(x, z, h, slope) {
      const tide = 1 - smoothstep(0.75, 1.25, h + 0.5 * (clump(x, z, 2.7) - 0.5));
      const s = sand(x, z, h), green = turf(x, z, h) * (1 - smoothstep(0.7, 1.1, slope));
      const bare = (1 - tide) * (1 - green) * smoothstep(0.55, 0.75, clump(x, z, 5.5, 4)) * 0.8;
      return [tide * (1 - s), clamp(green * (1 - tide)), s, bare];
    },
  },
  scatter: [
    ...(['boulder', 'boulder-b', 'boulder-c'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 4.4, radius: [4, 95], far: 80, align: 0.5, sink: 0.22, scale: i === 1 ? [0.15, 0.6] : [0.25, 1.1],
      density: (x, z, h) => { const d = inland(x, z); return free(x, z) * (h > -9 && d < 9 ? 0.32 * smoothstep(0.35, 0.7, clump(x, z, 9, i * 7)) + 0.05 : 0.015); },
    })),
    { model: 'coast-rock', kind: 'stone', spacing: 11, radius: [6, 110], far: 110, align: 0.6, sink: 0.35, scale: [0.6, 1.5], density: (x, z, h) => { const d = inland(x, z); return free(x, z) * (Math.abs(d) < 7 && h > -4 ? 0.6 : 0); } },
    { model: 'stones', kind: 'stone', spacing: 0.9, radius: [2, 34], density: (x, z, h) => free(x, z) * (h > -3 && inland(x, z) < 6 ? 0.22 * smoothstep(0.4, 0.7, clump(x, z, 3)) : 0), scale: [0.8, 3.6], sink: 0.012, align: 1, far: 28 },
    { model: '@meadow', kind: 'plant', spacing: 0.36, radius: [3, 62], density: (x, z, h) => free(x, z) * turf(x, z, h) * (0.3 + 0.7 * smoothstep(0.25, 0.6, clump(x, z, 2.3))), scale: [0.5, 1.2], align: 0.5, far: 42 },
    { model: '@sedge', kind: 'plant', spacing: 0.8, radius: [3, 62], density: (x, z, h) => free(x, z) * turf(x, z, h) * 0.6 * smoothstep(0.4, 0.7, clump(x, z, 3.7, 2)), scale: [0.5, 1.1], align: 0.3, far: 55 },
  ],
  fish: [
    { species: 'saithe', count: 28 },
    { species: 'atlantic-mackerel', count: 20 },
    { species: 'atlantic-cod', count: 20 },
    { species: 'pollack', count: 10 },
    { species: 'haddock', count: 10 },
    { species: 'sea-trout', count: 6 },
    { species: 'atlantic-wolffish', count: 5 },
    { species: 'golden-redfish', count: 7 },
    { species: 'ling', count: 4 },
    { species: 'atlantic-halibut', count: 4 },
  ],
  weather: { 'sea-breeze': 5, 'sea-calm': 3, 'low-cloud': 3, 'sea-squall': 1.5, 'sea-fog': 1 },
  ambience: { birds: 0, insects: 0, river: 0.3, wind: 0.6, calls: { 'herring-gull': 4, oystercatcher: 1.2 } },
  async build(ctx) {
    await buildVillage(ctx);
    await buildBoats(ctx);
    buildLife(ctx);
  },
};
export default lofoten;
