import type { LocationDef } from '../../types';
import { fbm2, smoothstep } from '../../../core/math';
import { boatFloor, buildBoat, buildLantern } from './boat';
import { buildCorals } from './corals';
import { buildLagoon } from './lagoon';
import { buildLife } from './life';
import { clump, flow, height, HEADING, reef } from './shape';

const greatBarrierReef: LocationDef = {
  id: 'great-barrier-reef',
  name: 'Great Barrier Reef',
  region: 'Lizard Island, Queensland, Australia',
  blurb: 'Moored where the lagoon of Lizard Island drops into the blue. Coral trout and stripeys hide in the coral below the bow, emperors feed on the sand, and giant trevally patrol the edge.',
  order: 7,
  lat: -14.68335, lon: 145.44195, altitude: 0,
  dayOfYear: 282, startHour: 14.4, unlockLevel: 7,
  spawn: { x: 0, z: 0, heading: HEADING },
  dock: { boats: ['kayak-kingfisher', 'boat-petrel'], berths: [{ x: -3.07, z: -0.04, heading: HEADING }, { x: -0.49, z: 3.76, heading: HEADING }] },
  height, flow, floor: boatFloor,
  backdrop: { blend: [215, 300], minHeight: -20, crowns: 0.8 },
  water: { absorption: [0.23, 0.046, 0.024], scattering: [0.0025, 0.0075, 0.0105], foam: 0.1, calmChop: 0.004, windExposure: 0.32 },
  waterTemp: 26,
  ground: {
    layers: [
      { set: 'reef-sand', scale: 2.6, tint: [1.22, 1.2, 1.18] },
      { set: 'coral-rubble', scale: 2.2 },
      { set: 'coral-garden', scale: 3.4, tint: [1.35, 1.35, 1.3] },
      { set: 'reef-rock', scale: 2.8, tint: [1.7, 1.6, 1.6] },
    ],
    weights(x, z, _h, slope) {
      if (Math.max(Math.abs(x), Math.abs(z)) > 250) return [0, 0, 0, 0]; // the edge of the map is stretched to the horizon
      const r = reef(x, z), patch = clump(x, z, 4.3, 3) + 0.4 * fbm2(x / 1.7, z / 1.7, 2);
      const coral = smoothstep(0.45, 0.75, r) * smoothstep(0.24, 0.42, patch), rock = smoothstep(0.35, 0.65, r) * (1 - coral) + 0.3 * smoothstep(1.1, 1.9, slope) * r;
      // Broken coral lies around the foot of the living one.
      const rubble = smoothstep(0.04, 0.3, r) * (1 - smoothstep(0.35, 0.65, r)) + 0.35 * smoothstep(0.62, 0.78, clump(x, z, 11, 9)) * (1 - r);
      return [rubble, coral, rock, 0];
    },
  },
  scatter: [],
  fish: [
    { species: 'stripey-snapper', count: 32 },
    { species: 'coral-trout', count: 16 },
    { species: 'spangled-emperor', count: 14 },
    { species: 'bluefin-trevally', count: 10 },
    { species: 'talang-queenfish', count: 9 },
    { species: 'blackspot-tuskfish', count: 6 },
    { species: 'red-emperor', count: 7 },
    { species: 'giant-trevally', count: 5 },
    { species: 'spanish-mackerel', count: 5 },
    { species: 'titan-triggerfish', count: 4 },
    { species: 'maori-wrasse', count: 1 },
  ],
  weather: { 'coral-trades': 5, 'coral-glass': 3, 'coral-build-up': 2, 'coral-shower': 0.8 },
  ambience: { birds: 0, insects: 0, river: 0.14, wind: 0.4, calls: { 'crested-tern': 1.6 } },
  async build(ctx) {
    ctx.scene.add(buildBoat());
    await Promise.all([buildLagoon(ctx), buildLantern(ctx)]);
    buildCorals(ctx);
    buildLife(ctx);
  },
};
export default greatBarrierReef;
