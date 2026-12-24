import * as THREE from 'three';
import { fbm2, noise2, smoothstep } from '../../../core/math';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';

/**
 * The granite towers of the Fitz Roy group. The elevation data has one point every 30 m and was measured from above, so it loses
 * 550 m of Fitz Roy and most of the needles. Here they are carved again on top of it, from their surveyed heights.
 */
interface Tower {
  lat: number; lon: number;
  /** Summit above the river, metres. */
  top: number;
  /** Distance from the axis, in metres, and height there. Walls between them are nearly plumb. */
  wall: [radius: number, height: number][];
  /** Footprint: longer along `turn` (degrees from east towards south) by this factor. */
  long: number; turn: number;
  /** Depth of the pillars and gullies, as a share of the radius. */
  relief: number;
}
const RIVER = 435;
const at = (metres: number) => metres - RIVER;
const TOWERS: Tower[] = [
  // Fitz Roy, 3405 m: a broad block with a sloping snow cap and a shoulder on each side.
  { lat: -49.2723, lon: -73.0458, top: at(3405), wall: [[0, at(3405)], [40, at(3372)], [95, at(3270)], [150, at(3110)], [225, at(2880)], [300, at(2620)], [380, at(2360)], [560, at(2000)]], long: 1.3, turn: 68, relief: 0.34 },
  // Its north pillar, 2941 m.
  { lat: -49.2690, lon: -73.0448, top: at(2941), wall: [[0, at(2941)], [40, at(2880)], [85, at(2700)], [150, at(2420)], [240, at(2080)]], long: 1.3, turn: 80, relief: 0.35 },
  // Poincenot, 3002 m: a spear that leans on a long ridge.
  { lat: -49.2790, lon: -73.0405, top: at(3002), wall: [[0, at(3002)], [18, at(2960)], [55, at(2800)], [100, at(2600)], [150, at(2400)], [240, at(2050)]], long: 1.5, turn: 60, relief: 0.32 },
  // Mermoz 2732 m and Guillaumet 2579 m, to the north.
  { lat: -49.2655, lon: -73.0418, top: at(2732), wall: [[0, at(2732)], [70, at(2690)], [120, at(2520)], [180, at(2280)], [260, at(2000)]], long: 2.2, turn: 84, relief: 0.4 },
  { lat: -49.2608, lon: -73.0368, top: at(2579), wall: [[0, at(2579)], [40, at(2530)], [90, at(2360)], [150, at(2130)], [220, at(1900)]], long: 1.7, turn: 70, relief: 0.36 },
  // Rafael Juárez 2450 m, Saint-Exupéry 2558 m and de l'S 2330 m, to the south.
  { lat: -49.2825, lon: -73.0398, top: at(2450), wall: [[0, at(2450)], [16, at(2410)], [50, at(2260)], [110, at(2050)], [180, at(1850)]], long: 1.4, turn: 75, relief: 0.3 },
  { lat: -49.2852, lon: -73.0392, top: at(2558), wall: [[0, at(2558)], [18, at(2500)], [55, at(2330)], [110, at(2100)], [200, at(1820)]], long: 1.35, turn: 70, relief: 0.32 },
  { lat: -49.2880, lon: -73.0386, top: at(2330), wall: [[0, at(2330)], [22, at(2280)], [60, at(2130)], [130, at(1900)], [200, at(1720)]], long: 1.5, turn: 80, relief: 0.34 },
];
const LAT = -49.23, LON = -72.9116, NORTH = 111250, EAST = 111320 * Math.cos((LAT * Math.PI) / 180);
const SPOTS = TOWERS.map((t) => ({ ...t, x: (t.lon - LON) * EAST, z: (LAT - t.lat) * NORTH, c: Math.cos((t.turn * Math.PI) / 180), s: Math.sin((t.turn * Math.PI) / 180) }));

/** Height of the towers above the river, or -1e4 where there are none. */
export function towers(x: number, z: number) {
  let best = -1e4;
  for (const t of SPOTS) {
    const dx = x - t.x, dz = z - t.z;
    if (Math.abs(dx) > 800 || Math.abs(dz) > 800) continue;
    const u = (dx * t.c + dz * t.s) / t.long, v = dz * t.c - dx * t.s;
    // Between a circle and a square: granite breaks along two sets of joints.
    const r = Math.pow(Math.abs(u) ** 2.7 + Math.abs(v) ** 2.7, 1 / 2.7), a = Math.atan2(v, u);
    // Pillars run up the walls: the same angle keeps the same pillar from the foot to the summit.
    const pillar = (noise2(a * 3.1 + t.top, 1.5) - 0.5) * 0.8 + (noise2(a * 8.3 + 9, t.top) - 0.5) * 0.65 + (noise2(a * 19, 4 + t.top) - 0.5) * 0.35;
    const d = Math.max(0, r * (1 + t.relief * 1.5 * pillar * smoothstep(8, 60, r)) + 26 * fbm2(x / 70, z / 70, 3));
    const w = t.wall;
    if (d >= w[w.length - 1][0]) continue;
    let i = 0;
    while (w[i + 1][0] < d) i++;
    const k = (d - w[i][0]) / (w[i + 1][0] - w[i][0]);
    best = Math.max(best, w[i][1] + (w[i + 1][1] - w[i][1]) * k + 46 * fbm2(x / 44 + 3, z / 44, 4) * smoothstep(0, 60, d));
  }
  return best;
}

/**
 * The crest between and behind the towers. The data are smooth there, so break the slopes into ribs and gullies. It only adds
 * height, so the coarser land below never shows through.
 */
function crest(x: number, z: number, g: number) {
  const high = smoothstep(760, 1300, g + 260 * (noise2(x / 420, z / 420) - 0.5));
  if (high <= 0) return -1e4;
  const rib = (scale: number, o: number) => 1 - Math.abs(2 * noise2(x / scale + o, z / scale - o) - 1);
  return g - 14 * (1 - high) + high * (95 * rib(260, 3) ** 2 + 48 * rib(110, 8) ** 2 + 24 * rib(48, 1) + 10 * rib(23, 6)) * 0.85;
}

const ROCK = /* glsl */ `{
  vec3 wn = normalize(inverseTransformDirection(normal, viewMatrix));
  // Cracks and water streaks run down the walls. The pattern lies across the view from the river, which sees the towers from the east-north-east.
  float side = dot(vWP.xz, vec2(-0.438, -0.899)), up = vWP.y;
  #define CRACK(s) (texture2D(uNoise2, vec2((s) / 210.0, up / 2600.0)).r * 0.6 + texture2D(uNoise2, vec2((s) / 74.0 + 0.3, up / 900.0)).g * 0.4)
  float blotch = texture2D(uNoise2, vec2(side, up) / 700.0).g;
  // Only the towers are pale, cracked granite. The lower crests are dark slate and older lava.
  float tower = smoothstep(1250.0, 1650.0, vWP.y + (blotch - 0.5) * 500.0);
  float skew = up * (1.0 - tower) * 0.55; // their ribs run down at a slant
  float k = CRACK(side + skew), kx = CRACK(side + skew + 9.0);
  float ledge = texture2D(uNoise2, vec2(side / 520.0 + up / 800.0, up / 150.0)).r;
  vec3 granite = mix(vec3(0.21, 0.165, 0.135), vec3(0.47, 0.375, 0.3), smoothstep(0.28, 0.72, k * 0.65 + blotch * 0.35));
  granite = mix(mix(vec3(0.07, 0.05, 0.047), vec3(0.15, 0.118, 0.102), clamp(blotch * 0.9 + ledge * 0.5 - 0.2, 0.0, 1.0)), granite, tower);
  granite *= mix(mix(0.8, 0.55, tower), 1.0, smoothstep(0.3, 0.42, k));
  wn = normalize(wn + vec3(-0.438, 0.0, -0.899) * (k - kx) * mix(1.2, 2.6, tower));
  // Snow lies on the ledges and fills the gullies. The summits carry rime on the side of the storms.
  float lies = wn.y + (ledge - 0.5) * 0.55 + smoothstep(0.42, 0.3, k) * 0.3 + (blotch - 0.5) * 0.3;
  float snow = smoothstep(0.55, 0.68, lies - 0.55 * smoothstep(1250.0, 750.0, vWP.y + (ledge - 0.5) * 300.0));
  diffuseColor.rgb = mix(granite, vec3(0.83, 0.86, 0.9), snow);
  roughnessFactor = 0.95;
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`;

/** A mesh of what stands above the ground in one rectangle. */
function carve(ground: BuildContext['ground'], [x0, x1, z0, z1]: number[], cell: number, shape: (x: number, z: number, g: number) => number) {
  const w = Math.ceil((x1 - x0) / cell), d = Math.ceil((z1 - z0) / cell), y = new Float32Array(w * d), show = new Uint8Array(w * d);
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i * cell, z = z0 + j * cell, g = ground(x, z), t = shape(x, z, g), k = j * w + i;
    show[k] = t > g ? 1 : 0;
    y[k] = Math.max(t, g - 60);
  }
  const id = new Int32Array(w * d).fill(-1), pos: number[] = [], idx: number[] = [];
  const put = (k: number) => { if (id[k] < 0) { id[k] = pos.length / 3; pos.push(x0 + (k % w) * cell, y[k], z0 + Math.floor(k / w) * cell); } return id[k]; };
  // Everyone who fishes here stands within some hundred metres of the origin, ten kilometres away. Leave out what cannot be seen from there.
  const hidden = new Int8Array(w * d);
  const sees = (k: number) => {
    if (hidden[k]) return hidden[k] < 0;
    const x = x0 + (k % w) * cell, z = z0 + Math.floor(k / w) * cell;
    let clear = true;
    for (let t = 0.96; t > 0.12 && clear; t *= 0.93) clear = ground(x * t, z * t) < (y[k] + 110) * t;
    hidden[k] = clear ? -1 : 1;
    return clear;
  };
  const faces = (a: number, b: number, c: number) => {
    const x = x0 + (a % w) * cell, z = z0 + Math.floor(a / w) * cell;
    return ((y[a] - y[b]) * -x + (y[a] - y[c]) * -z) / cell > y[a] - Math.hypot(x, z) * 0.06;
  };
  for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, b = a + 1, c = a + w, e = c + 1;
    if (!(show[a] || show[b] || show[c] || show[e]) || !faces(a, b, c) || !(sees(a) || sees(e))) continue;
    idx.push(put(a), put(c), put(b), put(b), put(c), put(e));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function massif(ctx: BuildContext) {
  const xs = SPOTS.map((t) => t.x), zs = SPOTS.map((t) => t.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const material = surface(new THREE.MeshStandardMaterial({ roughness: 1 }), { key: 'fitz-roy', shore: false, fragment: ROCK });
  for (const geometry of [
    carve(ctx.ground, [x0 - 620, x1 + 620, z0 - 460, z1 + 700], 13, (x, z) => towers(x, z)),
    carve(ctx.ground, [x0 - 2200, x1 + 5200, z0 - 3200, z1 + 2200], 34, crest),
  ]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.enable(LAYER_REFLECT);
    mesh.renderOrder = 7;
    ctx.scene.add(mesh);
  }
}
