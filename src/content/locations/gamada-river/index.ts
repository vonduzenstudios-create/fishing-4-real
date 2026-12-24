import * as THREE from 'three';
import { clamp, smoothstep } from '../../../core/math';
import { G } from '../../../render/globals';
import type { LocationDef, ScatterDef } from '../../types';
import { addBath } from './bath';
import { addBoulders, GRANITE } from './boulders';
import { addBridge } from './bridge';
import { addCascade } from './cascade';
import { addLeaves } from './leaves';
import { mist } from './mist';
import { addShrine } from './shrine';
import { BATH_AT, BRIDGE, FALL, SHRINE, across, along, bank, centre, clump, flow, halfWidth, height, level, place } from './valley';

const from = (at: readonly [number, number], x: number, z: number) => Math.hypot(x - at[0], z - at[1]);
const SHRINE_AT = place(SHRINE.s, SHRINE.n);
/** Trees and bushes stay off the bath, the shrine and the bridge. */
const clear = (x: number, z: number) => smoothstep(4.2, 6.2, from(BATH_AT, x, z)) * smoothstep(3.2, 5, from(SHRINE_AT, x, z)) * (Math.abs(along(x, z) - BRIDGE.s) < 3.5 ? 0 : 1);
/** Keeps the view up the valley open, from the pool to the snow on the ridge. */
const sight = (x: number, z: number) => {
  const s = along(x, z) - 3, n = across(x, z);
  if (s > -9 || s < -210) return 1;
  const a = Math.atan2(n, -s); // to the left of the river's line
  return 1 - smoothstep(-0.4, -0.3, a) * smoothstep(0.2, 0.13, a);
};
/** No two trees turn at the same time, and a crown is darker inside. Dull leaves do not shine white against the light. */
const LEAVES = `{
  float tree = texture2D(uNoise2, vWP.xz / 41.0).r, warm = texture2D(uNoise2, vWP.zx / 29.0 + 0.4).g, inside = texture2D(uNoise2, vWP.xz / 3.1 + vWP.y * vec2(0.19, 0.13)).r;
  diffuseColor.rgb *= mix(0.62, 1.05, tree) * mix(vec3(1.12, 0.82, 0.8), vec3(0.8, 0.98, 0.95), warm) * mix(0.5, 1.2, inside);
  roughnessFactor = 1.0;
  normal = normalize(normal + vec3(0.0, 0.0, 0.5));
}`;
/** Leaves turned a little to the viewer lose the white glare of a low sun. */
const MATT = 'normal = normalize(normal + vec3(0.0, 0.0, 0.6));';

function wood(x: number, z: number, start = 2) {
  const { turf } = bank(x, z);
  return smoothstep(start, start + 5, turf + 5 * (clump(x, z, 9) - 0.5)) * clear(x, z) * sight(x, z);
}
/** Maples stand in the light along the water. */
const riverside = (x: number, z: number) => { const { turf } = bank(x, z); return smoothstep(0.8, 2.2, turf) * (1 - 0.8 * smoothstep(9, 24, turf)) * clear(x, z) * sight(x, z); };

const gamada: LocationDef = {
  id: 'gamada-river',
  name: 'Gamada River',
  region: 'Gifu, Japan',
  blurb: 'A mountain stream in the hot spring valley below the Hotaka peaks, in the last week of October. Cast between the boulders for yamame and iwana while the maples let go of their leaves.',
  order: 6,
  lat: 36.2504, lon: 137.5447, altitude: 888,
  dayOfYear: 299, startHour: 14.3, unlockLevel: 2,
  spawn: { x: 1.2, z: -0.6, heading: 22 },
  height, flow,
  backdrop: { blend: [120, 290], minHeight: 1.5 },
  water: {
    absorption: [0.3, 0.06, 0.075], scattering: [0.005, 0.011, 0.01], foam: 0.85,
    calmChop: 0.012, windExposure: 0.22,
  },
  waterTemp: 11,
  ground: {
    layers: [
      { set: 'river-stones', scale: 2.1, tint: [0.92, 0.95, 1] },
      { set: 'gravel-sand', scale: 2.2, tint: [0.95, 0.97, 1] },
      { set: 'moss-floor', scale: 2.6, tint: [0.62, 0.66, 0.5] },
      { set: 'autumn-leaves', scale: 1.7, tint: [0.95, 0.72, 0.52] },
      { set: 'cliff-rock', scale: 4, tint: [0.42, 0.55, 0.84] },
    ],
    weights(x, z, h, slope) {
      const { turf, edge, s } = bank(x, z), patch = clump(x, z, 2.7);
      const land = smoothstep(-0.6, 1.4, turf + 2.6 * (patch - 0.5));
      const sand = (1 - land) * clamp(0.7 * smoothstep(0.55, 0.78, patch) + 0.4 * smoothstep(-0.8, -1.8, h));
      const leaves = land * smoothstep(0.42, 0.62, clump(x, z, 5.5, 4) + 0.35 * smoothstep(3, 9, turf));
      const step = smoothstep(3.4, 2, Math.abs(s - FALL + 1.5)) * smoothstep(1.5, -0.5, edge);
      const rock = Math.max(smoothstep(0.8, 1.2, slope) * (edge > 0 ? 1 : 0), step);
      return [sand * (1 - rock), Math.max(0, land - leaves) * (1 - rock), leaves * (1 - rock), rock];
    },
  },
  scatter: [
    { model: 'momiji-red', kind: 'tree', spacing: 5.4, radius: [6, 120], density: (x, z) => riverside(x, z) * (0.08 + 0.92 * smoothstep(0.52, 0.72, clump(x, z, 15, 1))) * 0.75, scale: [0.8, 1.5], sink: 0.1, tint: [0.8, 0.95, 0.9], fragment: LEAVES },
    { model: 'momiji-orange', kind: 'tree', spacing: 5.4, radius: [6, 130], density: (x, z) => riverside(x, z) * 0.55 + wood(x, z, 5) * 0.12, scale: [0.8, 1.7], sink: 0.1, tint: [0.92, 1.04, 0.95], fragment: LEAVES },
    { model: 'katsura-gold', kind: 'tree', spacing: 6.4, radius: [10, 130], density: (x, z) => wood(x, z, 4) * (0.3 + 0.6 * smoothstep(0.35, 0.65, clump(x, z, 30, 2))), scale: [0.75, 1.35], sink: 0.15, tint: [1, 1.04, 1], fragment: LEAVES },
    { model: 'spruce-b', kind: 'tree', spacing: 6.4, radius: [12, 130], density: (x, z) => wood(x, z, 6) * 0.6 * smoothstep(0.4, 0.62, clump(x, z, 19, 6)), scale: [0.6, 1.35], sink: 0.15 },
    // The slopes, out to where the satellite picture takes over.
    { model: 'momiji-orange', kind: 'tree', spacing: 9.2, radius: [130, 1200], density: (x, z, h) => (h > 1.6 ? 0.45 : 0) * sight(x, z), scale: [1.4, 2.3], sink: 0.3, tint: [0.92, 1.04, 0.95], fragment: LEAVES },
    { model: 'katsura-gold', kind: 'tree', spacing: 9.2, radius: [130, 1200], density: (x, z, h) => (h > 1.6 ? 0.55 : 0) * sight(x, z), scale: [0.7, 1.25], sink: 0.3, tint: [1, 1.04, 1], fragment: LEAVES },
    { model: 'spruce-b', kind: 'tree', spacing: 9.6, radius: [130, 1200], density: (x, z, h) => (h > 1.6 ? 0.75 * smoothstep(0.42, 0.62, clump(x, z, 80, 6)) : 0) * sight(x, z), scale: [0.8, 1.35], sink: 0.3 },
    ...(['gamada-rock-a', 'gamada-rock-b', 'gamada-rock-c'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 3.6, radius: [2.6, 80], far: 60, align: 0.4, sink: 0.22, scale: i === 0 ? [0.4, 2.2] : [0.18, 1.05],
      density: (x, z) => { const { edge, turf, s } = bank(x, z); return turf < 1.2 && edge > -9 ? (0.1 + 0.5 * smoothstep(0.4, 0.75, clump(x, z, 6, i * 7))) * (edge < -2 && s > -32 && s < 22 ? 0.06 : 1) * clear(x, z) : 0; },
      fragment: GRANITE,
    })),
    ...(['mossy-rock-a', 'mossy-rock-b', 'mossy-rock-c'] as const).map((model, i): ScatterDef => ({
      model, kind: 'stone', spacing: 5.5, radius: [5, 75], far: 55, align: 0.5, sink: 0.3, scale: [0.25, 1.15],
      density: (x, z) => { const { turf } = bank(x, z); return turf > -0.9 ? (0.2 + 0.35 * smoothstep(3, 0.5, turf) + 0.4 * smoothstep(0.45, 0.75, clump(x, z, 8, i * 5))) * (1 - 0.6 * smoothstep(6, 20, turf)) * clear(x, z) : 0; },
      fragment: 'diffuseColor.rgb *= vec3(0.74, 0.86, 0.95);',
    })),
    { model: 'stones', kind: 'stone', spacing: 0.8, radius: [1, 26], density: (x, z) => { const { edge, turf } = bank(x, z); return turf < 0.6 && edge > -6 ? 0.36 : 0; }, scale: [0.8, 4], sink: 0.012, align: 1, far: 24, fragment: GRANITE },
    { model: 'fallen-log', kind: 'stone', spacing: 26, radius: [9, 70], density: (x, z) => wood(x, z, 1) * 0.6, scale: [0.7, 1.1], sink: 0.12, align: 0.9, far: 70 },
    { model: 'leaf-litter', kind: 'plant', spacing: 1.35, radius: [0.8, 34], density: (x, z) => { const { edge } = bank(x, z); return edge > 0.4 ? 0.35 + 0.4 * smoothstep(0.35, 0.6, clump(x, z, 4, 8)) : 0; }, scale: [0.8, 1.3], align: 1, sink: -0.004, far: 24 },
    { model: 'sasa', kind: 'plant', spacing: 0.62, radius: [3, 60], density: (x, z) => smoothstep(0.6, 2.2, bank(x, z).turf) * smoothstep(0.42, 0.6, clump(x, z, 7, 3)) * smoothstep(2.6, 3.6, from(BATH_AT, x, z)) * smoothstep(2, 3, from(SHRINE_AT, x, z)) * 0.8, scale: [0.75, 1.3], align: 0.3, far: 26, fragment: MATT },
    { model: 'susuki', kind: 'plant', spacing: 1.5, radius: [3.5, 90], density: (x, z) => { const { turf, side } = bank(x, z); return smoothstep(-1.6, 0, turf) * (1 - smoothstep(1.5, 4, turf)) * smoothstep(0.45, 0.65, clump(x, z, 8, 9)) * (side < 0 ? 0.8 : 0.5) * clear(x, z); }, scale: [0.75, 1.25], align: 0.2, far: 42, fragment: MATT },
    { model: '@meadow', kind: 'plant', spacing: 0.42, radius: [2, 40], density: (x, z) => smoothstep(-0.4, 1, bank(x, z).turf) * 0.5 * smoothstep(0.45, 0.65, clump(x, z, 2.3)), scale: [0.5, 1.1], align: 0.5, far: 30, fragment: MATT + 'diffuseColor.rgb *= vec3(1.15, 0.92, 0.75);' },
    { model: 'autumn-bush', kind: 'plant', spacing: 2.0, radius: [6, 190], density: (x, z) => { const { turf, side } = bank(x, z), open = 1 - sight(x, z); return smoothstep(0.4, 2.4, turf) * (0.16 + 0.65 * open + (side > 0 ? 0.12 : 0)) * smoothstep(0.35, 0.6, clump(x, z, 6, 11)) * clear(x, z); }, scale: [0.6, 1.5], align: 0.3, impostor: true, fragment: LEAVES },
    { model: 'fern', kind: 'plant', spacing: 1.7, radius: [4, 50], density: (x, z) => smoothstep(1, 3, bank(x, z).turf) * 0.4 * (1 - smoothstep(0.4, 0.55, clump(x, z, 7, 3))), scale: [0.6, 1.2], align: 0.4, far: 30, tint: [1.25, 1.05, 0.7] },
  ],
  fish: [
    { species: 'yamame', count: 14 },
    { species: 'iwana', count: 12 },
    { species: 'rainbow-trout', count: 3 },
    { species: 'ugui', count: 8 },
    { species: 'kajika', count: 3 },
  ],
  weather: { fair: 5, clear: 3, overcast: 2, shigure: 1.5, 'river-mist': 1.5 },
  ambience: { birds: 0.35, insects: 0, river: 0.9, wind: 0.3, calls: { 'sika-deer': 0.5, 'brown-dipper': 1.2 } },
  async build(ctx) {
    // The river is warmer than the morning air, so it smokes when there is no wind.
    const smoke = mist(ctx.rng, { count: 70, size: 2.6, rise: 1.5, life: 14, opacity: 0.34, river: true, at: (r) => {
      const s = -32 + r() * 75, [x, z] = place(s, centre(s) + (r() * 2 - 1) * halfWidth(s));
      return new THREE.Vector3(x, Math.max(0, level(s)) + 0.5, z);
    } });
    ctx.onUpdate(() => { smoke.visible = G.uHaze.value.x > 1.2e-4; });
    ctx.scene.add(smoke);
    addCascade(ctx);
    addShrine(ctx);
    addBridge(ctx);
    await Promise.all([addBath(ctx), addLeaves(ctx), addBoulders(ctx)]);
  },
};
export default gamada;
