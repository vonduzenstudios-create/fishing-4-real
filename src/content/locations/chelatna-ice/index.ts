import { noise2, smoothstep } from '../../../core/math';
import type { LocationDef } from '../../types';
import { camp } from './camp';
import { bare, height, offshore, snow } from './land';

/** Trees stand in groups on the bank and get sparse up the slope. */
const wood = (x: number, z: number) => {
  const d = -offshore(x, z);
  return smoothstep(3, 9, d) * smoothstep(0.38, 0.62, noise2(x / 17 + 3, z / 17)) * (1 - 0.6 * smoothstep(60, 200, d));
};

const chelatna: LocationDef = {
  id: 'chelatna-ice',
  name: 'Chelatna Lake',
  region: 'Alaska Range, USA',
  blurb: 'A metre of ice over deep, clear water, under the white walls of the Alaska Range. Drop a spoon down the hole and jig it off the bottom.',
  order: 2,
  lat: 62.5261, lon: -151.5092, altitude: 421,
  dayOfYear: 82, startHour: 9.4, unlockLevel: 1,
  spawn: { x: 0, z: 0, heading: 12 },
  height, flow: () => [0, 0],
  backdrop: { blend: [230, 620], minHeight: 0.02 },
  ice: {
    thickness: 0.92, freeboard: 0.07, light: 0.1, holeRadius: 0.127, snow,
    holes: [{ x: 0.24, z: -1.12 }, { x: 3.1, z: -3.4 }, { x: 15.5, z: 6 }, { x: 27, z: -24 }],
  },
  snow: 0.85, exposure: 0.88,
  water: { absorption: [0.32, 0.06, 0.075], scattering: [0.006, 0.014, 0.015], foam: 0, calmChop: 0.001, windExposure: 0 },
  waterTemp: 3,
  ground: {
    layers: [
      { set: 'snow-wind', scale: 3.4 },
      { set: 'snow-soft', scale: 2.6 },
      { set: 'cliff-rock', scale: 4 },
      { set: 'lake-ice', scale: 4.2, ice: true },
    ],
    weights(x, z, h, slope) {
      const ice = bare(x, z), d = -offshore(x, z);
      const soft = (1 - ice) * smoothstep(-6, 4, d + 4 * noise2(x / 5, z / 5));
      const rock = smoothstep(0.9, 1.3, slope) * smoothstep(1, 3, h);
      return [soft * (1 - rock), rock, ice, 0];
    },
  },
  scatter: [
    { model: 'spruce-a', kind: 'tree', spacing: 5.2, radius: [30, 300], density: (x, z) => wood(x, z) * 0.7, scale: [0.35, 0.8], sink: 0.35 },
    { model: 'spruce-b', kind: 'tree', spacing: 5.6, radius: [30, 300], density: (x, z) => wood(x, z) * 0.6, scale: [0.35, 0.75], sink: 0.35 },
    { model: 'spruce-c', kind: 'tree', spacing: 4.2, radius: [30, 260], density: (x, z) => wood(x, z) * 0.6 + 0.05 * smoothstep(3, 12, -offshore(x, z)), scale: [0.4, 1.3], sink: 0.25 },
    { model: 'willow', kind: 'plant', spacing: 4, radius: [20, 140], density: (x, z) => { const d = -offshore(x, z); return 0.35 * smoothstep(0.5, 2, d) * smoothstep(18, 6, d) * smoothstep(0.45, 0.7, noise2(x / 6, z / 6)); }, scale: [0.6, 1.2], sink: 0.3, align: 0.2, impostor: true, tint: [0.55, 0.42, 0.34], castShadow: true },
  ],
  fish: [
    { species: 'lake-trout', count: 14 },
    { species: 'burbot', count: 12 },
    { species: 'arctic-grayling', count: 14 },
    { species: 'dolly-varden', count: 14 },
  ],
  weather: { 'arctic-clear': 4, 'arctic-fair': 3, 'light-snow': 2, 'snow-squall': 0.6 },
  ambience: { birds: 0.05, insects: 0, river: 0, wind: 0.55, calls: { 'ice-boom': 1.6, raven: 0.7 } },
  build: camp,
};
export default chelatna;
