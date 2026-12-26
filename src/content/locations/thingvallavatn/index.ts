import { clamp, fbm2, smoothstep } from '../../../core/math';
import type { LocationDef, ScatterDef } from '../../types';
import { buildHorizon } from './horizon';
import { buildShoreside } from './shoreside';
import { buildSteam } from './steam';
import { buildUplands } from './uplands';
import { buildLife } from './life';
import { STRAW, AUTUMN, MOSSY } from './look';
import { beach, clump, flow, height, hill, RIFT, rift, shore, SPAWN } from './shape';

/** Bright green ground that the warm water keeps wet and free of frost, 0..1. */
const warm = (x: number, z: number) => { const { s, n } = rift(x, z); return s < 6 ? smoothstep(6.5, 2.5, Math.abs(n) + 2 * (clump(x, z, 3) - 0.5)) * smoothstep(-RIFT.inland - 7, -RIFT.inland + 2, s) : 0; };
/** Heath of dwarf birch, blueberry and crowberry: on the hills, in hollows, and in a belt along the shore. */
function heath(x: number, z: number, h: number) {
  const e = -shore(x, z), belt = smoothstep(2.5, 6, e) * smoothstep(34, 14, e + 16 * (clump(x, z, 13, 3) - 0.5));
  const hollow = smoothstep(0.12, -0.12, fbm2(x / 17 + 2, z / 21, 3)) * smoothstep(0.4, 0.6, clump(x, z, 19, 9));
  return clamp(Math.max(hill(h, x, z), 0.85 * belt * smoothstep(0.36, 0.56, clump(x, z, 7, 1)), hollow));
}

const thingvallavatn: LocationDef = {
  id: 'thingvallavatn',
  name: 'Þorsteinsvík',
  region: 'Þingvallavatn, Iceland',
  blurb: 'A lava shore on one of the clearest lakes on earth. A warm spring wells up from a crack between two continents, and giant trout from the ice age gather in it.',
  order: 5,
  lat: 64.1505, lon: -21.2016, altitude: 101,
  dayOfYear: 259, startHour: 8.3, unlockLevel: 3,
  spawn: { ...SPAWN, heading: 32 },
  dock: { boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard'], jetty: { x: 9, z: 12, heading: 0, length: 12 }, sign: { x: 7.2, z: 13, heading: 290 } },
  height, flow,
  backdrop: { blend: [520, 690], minHeight: -60, crowns: 0.5 },
  water: { absorption: [0.32, 0.038, 0.026], scattering: [0.0012, 0.0028, 0.0042], foam: 0.25, calmChop: 0.007, windExposure: 0.65 },
  waterTemp: 8,
  ground: {
    layers: [
      { set: 'lava-rock', scale: 3 },
      { set: 'woolly-moss', scale: 2.4, tint: [0.84, 0.86, 0.78] },
      { set: 'black-sand', scale: 2.6, tint: [0.62, 0.62, 0.66] },
      { set: 'autumn-heath', scale: 2 },
      { set: 'mossy-grass', scale: 2.6, tint: [0.95, 0.8, 0.3] },
    ],
    weights(x, z, h, slope) {
      const d = shore(x, z), b = beach(x, z), e = -d, up = smoothstep(0.35, 0.8, h);
      const steep = smoothstep(0.55, 1.05, slope + 0.5 * (clump(x, z, 0.9) - 0.5));
      const sand = clamp(b * smoothstep(17, 11, e + 5 * (clump(x, z, 5) - 0.5)) + smoothstep(9, 3, Math.hypot(x - SPAWN.x, z - SPAWN.z - 1)) + (d > 0 ? smoothstep(6, -30, x + 0.25 * z) + 0.8 * smoothstep(0.5, 0.65, clump(x, z, 8, 6)) * smoothstep(1.5, 5, d) : 0));
      const green = Math.max(warm(x, z) * up, 0.8 * b * smoothstep(11, 15, e) * smoothstep(25, 18, e));
      const rest = up * (1 - Math.min(1, sand)) * (1 - green);
      const low = heath(x, z, h) * rest * (1 - 0.8 * steep);
      const moss = (rest - low) * (1 - steep) * smoothstep(2, 7, e + 5 * (clump(x, z, 2.2, 7) - 0.5));
      return [moss, sand, low, green];
    },
  },
  scatter: [
    ...(['lava-a', 'lava-b', 'lava-c', 'lava-d'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 3, radius: [4, 95], far: 80, align: 0.4, sink: 0.03, scale: ([[2.5, 9], [1.6, 7], [4, 15], [4, 16]] as [number, number][])[i], fragment: MOSSY,
      density: (x, z, h) => {
        const d = shore(x, z), b = beach(x, z), c = rift(x, z);
        if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 5 || (Math.abs(c.n) < 2.4 && c.s > -RIFT.inland && c.s < RIFT.out)) return 0;
        const edge = smoothstep(9, 1, Math.abs(d)) * (1 - 0.93 * b);
        return h < -14 ? 0 : 0.42 * edge * smoothstep(0.3, 0.6, clump(x, z, 7, i * 5)) + (1 - 0.9 * b) * 0.07 * smoothstep(0.45, 0.7, clump(x, z, 10, i * 3)) + 0.012;
      },
    })),
    { model: 'stones', kind: 'stone', spacing: 0.8, radius: [1, 32], far: 26, align: 1, sink: 0.012, scale: [0.7, 3], fragment: 'diffuseColor.rgb *= vec3(0.17, 0.165, 0.165);', density: (x, z, h) => { const d = shore(x, z); return h > -3.5 && d > -11 ? 0.05 + 0.4 * smoothstep(0.45, 0.7, clump(x, z, 3)) : 0; } },
    { model: 'heath-shrub', kind: 'plant', spacing: 0.75, radius: [3, 70], far: 38, align: 0.5, scale: [0.35, 0.95], fragment: AUTUMN, density: (x, z, h) => (h > 0.4 ? 0.85 * smoothstep(0.35, 0.7, heath(x, z, h)) * (1 - beach(x, z)) : 0) },
    { model: '@sedge', kind: 'plant', spacing: 0.6, radius: [3, 70], far: 50, align: 0.3, scale: [0.4, 1.05], fragment: STRAW, density: (x, z, h) => { const e = -shore(x, z); return h > 0.12 ? 0.9 * warm(x, z) * smoothstep(0.3, 0.6, clump(x, z, 2.7, 4)) + 0.75 * beach(x, z) * smoothstep(9, 13, e) * smoothstep(26, 17, e) * smoothstep(0.35, 0.6, clump(x, z, 4)) + 0.12 * heath(x, z, h) * smoothstep(0.55, 0.7, clump(x, z, 5, 5)) : 0; } },
    { model: '@meadow', kind: 'plant', spacing: 0.4, radius: [3, 60], far: 36, align: 0.5, scale: [0.4, 1], fragment: STRAW, density: (x, z, h) => { const e = -shore(x, z); return h > 0.12 ? 0.9 * warm(x, z) + 0.8 * beach(x, z) * smoothstep(10, 14, e) * smoothstep(26, 17, e) : 0; } },
    { model: 'willow', kind: 'plant', spacing: 5.5, radius: [14, 950], impostor: true, align: 0.2, scale: [0.5, 1.7], tint: [2.5, 1.65, 0.5], castShadow: true, density: (x, z, h) => (h > 1 ? Math.min(0.5, 0.42 * heath(x, z, h) * smoothstep(0.4, 0.65, clump(x, z, 31, 2))) : 0) },
  ],
  fish: [
    { species: 'thingvalla-trout', count: 12 },
    { species: 'charr-murta', count: 18 },
    { species: 'charr-snail', count: 18 },
    { species: 'charr-hunter', count: 11 },
    { species: 'charr-dwarf', count: 10 },
  ],
  weather: { 'iceland-bright': 5, 'iceland-frost': 3.5, 'iceland-lid': 2, 'iceland-showers': 1.5, 'iceland-first-snow': 0.7 },
  ambience: { birds: 0, insects: 0, river: 0.25, wind: 0.5, calls: { raven: 0.7, 'great-northern-diver': 0.25, 'pink-footed-goose': 0.2 } },
  async build(ctx) {
    await buildHorizon(ctx);
    await buildUplands(ctx, thingvallavatn.ground);
    buildSteam(ctx);
    await buildShoreside(ctx);
    buildLife(ctx);
  },
};
export default thingvallavatn;
