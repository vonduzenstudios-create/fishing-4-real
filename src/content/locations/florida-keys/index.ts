import * as THREE from 'three';
import { fbm2, noise2, smoothstep } from '../../../core/math';
import { G, LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext, LocationDef } from '../../types';
import { addAnimals } from './animals';
import { ahead, channelCentre, channelHalf, flow, HEADING, height, right, seagrass, shore, toWorld } from './shape';
import { buildSkiff, skiffFloor } from './skiff';
import { buildViaduct } from './viaduct';

const clump = (x: number, z: number, scale: number, offset = 0) => noise2(x / scale + offset, z / scale - offset);
/** Metres from the middle of the channel, as a share of its half width. */
const offChannel = (x: number, z: number) => Math.abs(ahead(x, z) - channelCentre(right(x, z))) / channelHalf(right(x, z));

/** How much turtle grass grows at a point: none on the beach, in the bottom of the channel or right at the shore. */
function meadow(x: number, z: number) {
  const s = shore(x, z);
  return seagrass(x, z) * smoothstep(-3.5, -9, s.d) * smoothstep(0.35, 0.75, offChannel(x, z));
}
/** Mangrove forest: closed on the wild keys, and on both ends of the beach key. */
function mangroves(x: number, z: number) {
  const s = shore(x, z), r = right(x, z);
  if (!s.beach) return smoothstep(-1.5, 0.8, s.d);
  return smoothstep(-0.6, 1.6, s.d) * Math.max(smoothstep(50, 60, r + 9 * (clump(x, z, 9) - 0.5)), smoothstep(-22, -32, r + 9 * (clump(x, z, 9) - 0.5)));
}
/** The open sandy part of the beach key. */
const strand = (x: number, z: number) => { const s = shore(x, z); return s.beach && s.d > 0 ? 1 - mangroves(x, z) : 0; };

async function build(ctx: BuildContext) {
  const { scene, rng } = ctx;
  // On pale sand this close to the surface, the net of light at full strength would hide the fish.
  G.uCaustics.value = 0.55;
  scene.add(buildSkiff(), buildViaduct());
  addAnimals(ctx);

  // The red buoy of the channel, leaning a little in the tide.
  const buoy = (await ctx.loadModel('sea-marker')).clone(true), [bx, bz] = toWorld(53, 62);
  buoy.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = surface((m.material as THREE.MeshStandardMaterial).clone(), { key: 'buoy', fragment: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.08, 0.04), (1.0 - smoothstep(0.05, 0.3, vWP.y)) * 0.8);' });
    m.castShadow = true; m.layers.enable(LAYER_REFLECT); m.layers.enable(LAYER_REFRACT);
  });
  buoy.scale.setScalar(0.42);
  scene.add(buoy);

  // A lantern on the bow deck, by the port rail. It is lit from dusk to dawn.
  const lantern = (await ctx.loadModel('lantern')).clone(true), [lx, lz] = toWorld(0.62, -0.64), deck = skiffFloor(lx, lz)!;
  lantern.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const k = (m.material as THREE.MeshStandardMaterial).clone();
    if (k.transparent) { k.opacity = 0.25; k.roughness = 0.05; k.depthWrite = false; }
    m.material = surface(k, { shore: false, key: 'lantern' }); m.castShadow = !k.transparent; m.layers.enable(LAYER_REFLECT);
  });
  lantern.position.set(lx, deck, lz); lantern.rotation.y = 0.4;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10).scale(0.8, 1.7, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.1) }));
  flame.position.set(lx, deck + 0.115, lz);
  ctx.lamp(lx, deck + 0.13, lz);
  ctx.onUpdate(() => { flame.visible = G.uLampColor.value.r > 0; });
  scene.add(lantern, flame);

  // Floats of stone crab traps, each with a stub of rope.
  const foam = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), { key: 'trap-float' });
  const ball = new THREE.SphereGeometry(0.12, 18, 12), tint = new Float32Array(ball.attributes.position.count * 3), c = new THREE.Color();
  for (let i = 0; i < tint.length / 3; i++) { const y = ball.attributes.position.getY(i); c.set(Math.abs(y) < 0.035 ? '#e8e6dd' : y > 0 ? '#e0562c' : '#7b3a24'); tint.set([c.r, c.g, c.b], i * 3); }
  ball.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  const traps = [[21, -17], [24, 29], [55, -12], [58, 20], [27, 58]].map(([f, r]) => toWorld(f, r)), floats = new THREE.InstancedMesh(ball, foam, traps.length);
  floats.layers.enable(LAYER_REFLECT); floats.layers.enable(LAYER_REFRACT); floats.castShadow = true; floats.frustumCulled = false;
  scene.add(floats);
  const m = new THREE.Matrix4(), phase = traps.map(() => rng() * 6.283), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  ctx.onUpdate((_dt, t) => {
    buoy.position.set(bx, -0.28 + 0.035 * Math.sin(t * 0.8), bz); buoy.rotation.set(0.05 + 0.02 * Math.sin(t * 0.9), 1.1, 0.03 * Math.sin(t * 0.7 + 1));
    traps.forEach(([x, z], i) => { e.set(0.5 + 0.12 * Math.sin(t * 1.3 + phase[i]), phase[i], 0.1 * Math.sin(t * 1.7 + phase[i])); floats.setMatrixAt(i, m.compose(p.set(x, 0.015 + 0.02 * Math.sin(t * 1.5 + phase[i]), z), q.setFromEuler(e), one)); });
    floats.instanceMatrix.needsUpdate = true;
  });
}

/** Mangrove leaves are dark and leathery. Young ones are lighter. */
const LEAF: [number, number, number] = [0.74, 0.72, 0.8], YOUNG: [number, number, number] = [0.88, 0.84, 0.8];

const floridaKeys: LocationDef = {
  id: 'florida-keys',
  name: 'Florida Keys',
  region: 'Long Key, Florida, USA',
  blurb: 'Knee-deep, gin-clear flats beside the old railway viaduct. Look for bonefish from the bow of the skiff, or step off at the stern and wade to the beach. Tarpon roll in the channel.',
  order: 6,
  lat: 24.803, lon: -80.853, altitude: 0,
  dayOfYear: 118, startHour: 9.4, unlockLevel: 6,
  spawn: { x: 0, z: 0, heading: HEADING },
  dock: {
    boats: ['kayak-wren', 'kayak-kingfisher', 'boat-mallard', 'boat-petrel'],
    berths: [{ x: 5.97, z: 8.06, heading: 300 }, { x: 7.22, z: 5.9, heading: 300 }, { x: 8.62, z: 3.47, heading: 300 }, { x: 10.27, z: 0.62, heading: 300 }],
  },
  height, flow, floor: skiffFloor,
  water: { absorption: [0.34, 0.052, 0.034], scattering: [0.004, 0.013, 0.015], foam: 0.12, calmChop: 0.0035, windExposure: 0.55 },
  waterTemp: 27,
  ground: {
    layers: [
      { set: 'flats-sand', scale: 2.1, tint: [1.08, 1.0, 0.86] },
      { set: 'coral-sand', scale: 2.6 },
      { set: 'seagrass', scale: 1.7, tint: [1.1, 1.0, 0.95] },
      { set: 'forest-floor', scale: 2.6, tint: [0.55, 0.5, 0.45] },
      { set: 'caprock', scale: 2.4, tint: [1.1, 1.1, 1.1] },
    ],
    weights(x, z, h) {
      if (Math.max(Math.abs(x), Math.abs(z)) > 250) return [0, 0, 0, 0]; // the edge of the map is stretched to the horizon
      const { d, beach } = shore(x, z), wood = mangroves(x, z), dry = beach ? smoothstep(-0.02, 0.1, h) : 0, off = offChannel(x, z);
      // Dead seagrass that the last high tide left on the beach.
      const wrack = beach ? smoothstep(0.9, 0.2, Math.abs(d - 4.4 + 2.4 * fbm2(x * 0.16, z * 0.16, 3))) * smoothstep(0.3, 0.55, clump(x, z, 2.7)) * (1 - wood) * 0.9 : 0;
      const rock = smoothstep(0.62, 0.72, clump(x, z, 7.5, 5)) * smoothstep(1.25, 0.95, off) * smoothstep(0.5, 0.8, off) * 0.9;
      const grass = Math.max(meadow(x, z), wrack), mud = wood * smoothstep(-2.5, 1, d);
      const left = (1 - grass) * (1 - mud);
      return [dry * left, grass, mud * (1 - grass), rock * (1 - dry) * left];
    },
  },
  scatter: [
    { model: 'mangrove-a', kind: 'tree', spacing: 3.7, radius: [9, 270], density: (x, z) => mangroves(x, z) * smoothstep(0.2, 3.5, shore(x, z).d) * 0.85, scale: [0.72, 1.25], tint: LEAF },
    { model: 'mangrove-b', kind: 'tree', spacing: 2.6, radius: [9, 270], density: (x, z) => { const { d } = shore(x, z); return mangroves(x, z) * smoothstep(-1.6, -0.2, d) * smoothstep(5, 3, d) * 0.8; }, scale: [0.7, 1.15], tint: LEAF },
    { model: 'mangrove-a', kind: 'tree', spacing: 7.5, radius: [270, 2100], density: (x, z) => smoothstep(-2, 2, shore(x, z).d) * 0.9, scale: [1.1, 1.8], tint: LEAF },
    // Young trees that have taken root out on the flat.
    { model: 'mangrove-c', kind: 'plant', spacing: 5.5, radius: [14, 200], impostor: true, castShadow: true, tint: YOUNG, scale: [0.45, 1.15],
      density: (x, z, h) => { const { d, beach } = shore(x, z); return h < -0.05 && h > -0.5 && d > -16 ? (beach ? 0.16 * (1 - smoothstep(-24, -4, right(x, z)) * smoothstep(56, 34, right(x, z))) : 0.3) * smoothstep(0.4, 0.7, clump(x, z, 12, 8)) : 0; } },
    { model: 'coconut-palm', kind: 'tree', spacing: 6.2, radius: [20, 160], density: (x, z) => strand(x, z) * smoothstep(6, 9, shore(x, z).d) * (0.32 + 0.3 * smoothstep(0.45, 0.7, clump(x, z, 13, 3))), scale: [0.72, 1.18], sink: 0.05, tint: [0.72, 0.68, 0.72] },
    // Sea grape and buttonwood behind the beach: the same crowns, sunk to the ground.
    { model: 'mangrove-b', kind: 'tree', spacing: 3.4, radius: [20, 160], density: (x, z) => strand(x, z) * smoothstep(10.5, 14, shore(x, z).d + 4 * (clump(x, z, 6) - 0.5)) * 0.8, scale: [0.65, 1.1], sink: 0.75, tint: YOUNG },
    { model: '@sedge', kind: 'plant', spacing: 0.8, radius: [20, 85], density: (x, z) => strand(x, z) * smoothstep(5.4, 8, shore(x, z).d) * 0.6 * smoothstep(0.35, 0.6, clump(x, z, 3.3)), scale: [0.8, 1.7], align: 0.3, far: 55 },
    { model: '@turtle-grass', kind: 'plant', spacing: 0.3, radius: [1, 62], density: (x, z, h) => (h < -0.22 ? meadow(x, z) * 0.85 : 0), scale: [0.7, 1.35], align: 0.4, far: 26 },
    { model: '@turtle-grass', kind: 'plant', spacing: 0.95, radius: [1, 62], density: (x, z, h) => (h < -0.25 ? 0.12 * smoothstep(-5, -9, shore(x, z).d) * smoothstep(0.4, 0.7, offChannel(x, z)) : 0), scale: [0.45, 0.9], align: 0.4, far: 24 },
    // Low, and never close to the surface: from far off a tall one reads as a dark box on the water.
    { model: 'sponge', kind: 'stone', spacing: 5.5, radius: [3, 80], density: (x, z, h) => (h < -0.62 ? 0.2 * smoothstep(0.35, 0.65, clump(x, z, 9, 4)) + 0.02 : 0), scale: [0.4, 0.85], sink: 0.03, align: 0.6, far: 32 },
    { model: 'conch', kind: 'stone', spacing: 4.2, radius: [3, 80], density: (x, z, h) => (h < 0.5 && h > -1.2 && meadow(x, z) < 0.3 ? 0.14 : 0), scale: [1.1, 1.9], sink: 0.008, align: 1, far: 26 },
    { model: 'driftwood', kind: 'stone', spacing: 5, radius: [20, 85], density: (x, z) => { const { d } = shore(x, z); return strand(x, z) * smoothstep(3, 4, d) * smoothstep(7.5, 6, d) * 0.4; }, scale: [0.8, 2.4], align: 1, far: 60 },
    { model: 'stones', kind: 'stone', spacing: 0.7, radius: [18, 80], density: (x, z) => { const { d, beach } = shore(x, z); return beach && Math.abs(d - 0.6) < 1.6 ? 0.4 * smoothstep(0.35, 0.6, clump(x, z, 4, 1)) : 0; }, scale: [0.4, 1.3], sink: 0.008, align: 1, far: 22 },
  ],
  fish: [
    { species: 'bonefish', count: 14 },
    { species: 'permit', count: 5 },
    { species: 'atlantic-tarpon', count: 6 },
    { species: 'common-snook', count: 7 },
    { species: 'spotted-seatrout', count: 18 },
    { species: 'gray-snapper', count: 28 },
    { species: 'great-barracuda', count: 5 },
    { species: 'crevalle-jack', count: 9 },
    { species: 'ladyfish', count: 17 },
    { species: 'pinfish', count: 12 },
  ],
  weather: { 'trade-wind': 5, 'slick-calm': 2.5, 'sea-thunderheads': 2, 'tropical-squall': 0.7 },
  ambience: { birds: 0, insects: 0.12, river: 0.16, wind: 0.4, calls: { 'laughing-gull': 1.1, osprey: 0.35 } },
  build,
};
export default floridaKeys;
