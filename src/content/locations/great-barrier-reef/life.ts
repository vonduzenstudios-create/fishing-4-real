import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, rng, smoothstep } from '../../../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { mergeStatic } from '../../../render/merge';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { limb, paint, wings } from '../florida-keys/animals';
import { BOW_ROLLER } from './boat';
import { ANEMONES } from './corals';
import { height, toWorld } from './shape';

// Everything here only lives and moves; the fish that bite belong to the simulation. Animals point along +x.
const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
type Paint = (x: number, y: number, z: number) => string;

/** A thin plate with both sides, as [x, y, z] corners in order. */
function blade(corners: [number, number, number][]) {
  const g = new THREE.BufferGeometry(), idx: number[] = [];
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  for (let i = 1; i < corners.length - 1; i++) idx.push(0, i, i + 1);
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A reef fish of about 200 triangles, one metre long. `deep` is the height of the body, `fork` the depth of the tail. */
function smallFish(deep: number, fork: number, color: Paint) {
  const body = new THREE.SphereGeometry(0.5, 8, 13).rotateZ(Math.PI / 2), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), t = 0.5 - x, k = Math.sin(Math.PI * clamp(t * 0.93 + 0.04) ** 0.72) ** 0.85 * lerp(0.42, 1, smoothstep(0, 0.2, t)) / Math.max(2 * Math.sqrt(Math.max(0.25 - x * x, 0)), 0.12);
    p.setXYZ(i, 0.5 - t * 0.8, p.getY(i) * deep * k, p.getZ(i) * deep * k * 0.38);
  }
  body.computeVertexNormals();
  const h = deep * 0.5;
  const tail = blade([[-0.26, 0.02, 0], [-0.42 - fork * 0.08, h * 0.85, 0], [-0.4 + fork * 0.08, 0, 0], [-0.42 - fork * 0.08, -h * 0.85, 0], [-0.26, -0.02, 0]]);
  const back = blade([[0.18, h * 0.8, 0], [0.05, h * 1.25, 0], [-0.17, h * 0.95, 0], [-0.22, h * 0.2, 0]]), under = blade([[-0.02, -h * 0.85, 0], [-0.13, -h * 1.15, 0], [-0.22, -h * 0.2, 0]]);
  return mergeGeometries([body, tail, back, under].map((g) => paint(g, color)))!;
}

/** Green turtle, seen mostly from above: patterned shell, long front flippers. */
function turtle() {
  const seeds: [number, number][] = [[0.3, 0], [0.1, 0], [-0.1, 0], [-0.28, 0]]; for (const s of [1, -1]) seeds.push([0.24, 0.17 * s], [0.05, 0.2 * s], [-0.14, 0.18 * s], [-0.29, 0.11 * s]);
  const top = new THREE.SphereGeometry(1, 40, 14, 0, TAU, 0, Math.PI / 2), p = top.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * 0.44, p.getY(i) * 0.15 * (1 - 0.25 * x), z * (0.36 - 0.07 * Math.max(0, -x))); }
  top.computeVertexNormals();
  const belly = new THREE.CircleGeometry(1, 24).rotateX(Math.PI / 2).scale(0.42, 1, 0.33);
  const scute: Paint = (x, _y, z) => { const d = seeds.map(([a, b]) => Math.hypot(x - a, z - b)).sort((a, b) => a - b); return d[1] - d[0] < 0.022 ? '#cdbd86' : Math.sin(x * 60 + z * 83) * Math.sin(z * 71 - x * 40) > 0.25 ? '#7d6a35' : '#544a26'; };
  const skin: Paint = (x, y, z) => (Math.sin(x * 95 + y * 40) * Math.sin(z * 90) > -0.35 ? '#4b4a34' : '#b6ab84');
  const flipper = (s: number, front: boolean) => {
    const at: [number, number, number][] = front ? [[0.33, 0, 0.2], [0.42, 0, 0.42], [0.3, -0.02, 0.68], [0.08, -0.03, 0.86], [0.1, -0.02, 0.66], [0.2, 0, 0.42], [0.18, 0, 0.24]] : [[-0.3, 0, 0.14], [-0.4, 0, 0.27], [-0.58, 0, 0.3], [-0.56, 0, 0.18], [-0.38, 0, 0.08]];
    return paint(blade(at.map(([x, y, z]) => [x, y, z * s])), skin);
  };
  return mergeGeometries([paint(top, scute), paint(belly, () => '#d9cf9e'), paint(limb([V(0.36, 0.02), V(0.5, 0.04), V(0.6, 0.045), V(0.68, 0.02)], [0.06, 0.07, 0.075, 0.03], 9), skin), flipper(1, true), flipper(-1, true), flipper(1, false), flipper(-1, false)])!;
}

/** Blacktip reef shark, 1.4 m. */
function shark() {
  const skin: Paint = (_x, y) => (y < -0.035 ? '#dcd8cc' : '#8d8166');
  const tipped = (limit: (x: number, y: number, z: number) => boolean): Paint => (x, y, z) => (limit(x, y, z) ? '#121212' : '#857a62');
  const pec = (s: number) => [blade([[0.33, -0.05, 0.07 * s], [0.2, -0.09, 0.24 * s], [0.18, -0.085, 0.21 * s], [0.21, -0.05, 0.07 * s]]), blade([[0.2, -0.09, 0.24 * s], [0.1, -0.105, 0.36 * s], [0.18, -0.085, 0.21 * s]])].map((g, i) => paint(g, () => (i ? '#16150f' : '#857a62')));
  return mergeGeometries([
    paint(limb([V(-0.62, 0.0), V(-0.4, 0), V(-0.1, 0), V(0.2, 0), V(0.42, 0), V(0.6, 0.005), V(0.7, 0.0)], [0.014, 0.035, 0.08, 0.105, 0.09, 0.06, 0.012], 12, 0.85), skin),
    paint(blade([[0.16, 0.09, 0], [0.07, 0.2, 0], [0.04, 0.2, 0], [0.03, 0.09, 0]]), () => '#857a62'), paint(blade([[0.07, 0.2, 0], [0.0, 0.27, 0], [0.04, 0.2, 0]]), () => '#121212'),
    paint(blade([[-0.57, 0.01, 0], [-0.7, 0.13, 0], [-0.83, 0.25, 0], [-0.72, 0.08, 0], [-0.66, 0.0, 0]]), tipped((_x, y) => y > 0.2)), paint(blade([[-0.57, -0.005, 0], [-0.7, -0.13, 0], [-0.66, 0, 0]]), tipped((_x, y) => y < -0.1)),
    paint(blade([[-0.36, 0.035, 0], [-0.44, 0.08, 0], [-0.44, 0.03, 0]]), () => '#857a62'), ...pec(1), ...pec(-1),
  ])!;
}

/** Greater crested tern: white below, grey above, a black cap and a yellow bill. */
function tern(folded: boolean) {
  const parts = [
    paint(limb([V(-0.2, 0.0), V(-0.08, 0), V(0.06, 0.005), V(0.15, 0.03), V(0.2, 0.035)], [0.01, 0.042, 0.05, 0.034, 0.022]), (x, y) => (x > 0.13 && y > 0.04 ? '#101114' : y > 0.018 && x < 0.1 ? '#a9adb0' : '#f2f2ee')),
    paint(limb([V(0.2, 0.034), V(0.25, 0.028), V(0.285, 0.018)], [0.01, 0.007, 0.002], 5), () => '#e0c022'),
    paint(blade([[-0.14, 0.005, 0.02], [-0.33, 0.0, 0.035], [-0.25, 0.005, 0], [-0.33, 0.0, -0.035], [-0.14, 0.005, -0.02]]), () => '#c9ccce'),
  ];
  if (folded) for (const s of [1, -1]) parts.push(paint(limb([V(0.08, 0.02, 0.035 * s), V(-0.08, 0.018, 0.04 * s), V(-0.24, 0.0, 0.015 * s), V(-0.36, -0.01, -0.005 * s)], [0.015, 0.024, 0.014, 0.003], 7, 0.5), () => '#9da2a5'), paint(limb([V(0, -0.04, 0.015 * s), V(0.0, -0.1, 0.015 * s)], [0.005, 0.005], 5), () => '#15151a'));
  else parts.push(...wings([[0.03, 0.09, -0.06, 0.02], [0.2, 0.13, -0.02, 0.055], [0.38, 0.05, -0.07, 0.05], [0.56, -0.11, -0.14, 0.02]]).map((g) => paint(g, (x, _y, z) => (Math.abs(z) > 0.42 ? '#6d7276' : x < -0.03 ? '#e9ebea' : '#b4b8ba'))));
  return mergeGeometries(parts)!;
}

export function buildLife(ctx: BuildContext) {
  const { scene, density } = ctx, r = rng(41);
  const herd = (g: THREE.BufferGeometry, count: number, key: string, vertex: string, under: boolean, roughness = 0.6) => {
    const m = new THREE.InstancedMesh(g, surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide }), { vertex, key: `reef-${key}` }), count);
    m.frustumCulled = false; m.receiveShadow = true; m.castShadow = true;
    if (under) m.layers.set(LAYER_REFRACT); else m.layers.enable(LAYER_REFLECT);
    scene.add(m);
    return m;
  };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX'), S = V(1, 1, 1), P = V(0, 0);
  const pose = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0, size = 1) => m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(roll, yaw, pitch)), S.setScalar(size)));

  // ---- Small fish. Each school has a middle that wanders, and every fish keeps its own place around it.
  const wag = (rate: number) => `{ float id = float(gl_InstanceID), u = 0.5 - position.x; transformed.z += sin(uTime * ${rate.toFixed(1)} + id * 1.9 - u * 4.5) * 0.11 * u * u; }`;
  interface School { mesh: THREE.InstancedMesh; first: number; n: number; size: number; spread: [number, number]; middle(t: number): [f: number, r: number]; level: number; lively: number; places: number[][] }
  const schools: School[] = [];
  const school = (geometry: THREE.BufferGeometry, key: string, size: number, groups: { n: number; spread: [number, number]; at: [number, number]; roam?: [number, number, number]; level: number; lively?: number }[]) => {
    const count = groups.map((g) => Math.max(2, Math.round(g.n * lerp(0.45, 1, density)))), mesh = herd(geometry, count.reduce((a, b) => a + b, 0), key, wag(size < 0.15 ? 13 : 8), true, 0.45);
    let first = 0;
    groups.forEach((g, k) => {
      const [f, rt] = g.at, [a, b, w] = g.roam ?? [0.4, 0.4, 0.1], ph = r() * 6;
      schools.push({ mesh, first, n: count[k], size, spread: g.spread, level: g.level, lively: g.lively ?? 1, middle: (t) => [f + a * Math.sin(t * w + ph), rt + b * Math.sin(t * w * 0.77 + ph * 2)], places: Array.from({ length: count[k] }, () => { const q = r() * TAU, d = Math.sqrt(r()); return [Math.cos(q) * d, r() - 0.5, Math.sin(q) * d, r() * 6.28, 0.75 + r() * 0.5]; }) });
      first += count[k];
    });
  };
  school(smallFish(0.42, 1, (_x, y) => (y > 0.1 ? '#4a9fb0' : y < -0.08 ? '#e6fbf0' : '#9fe6d8')), 'chromis', 0.15, [
    { n: 80, spread: [1.2, 0.7], at: [7.3, 3.3], level: 1.7 }, { n: 60, spread: [1.0, 0.7], at: [6.2, -3.9], level: 1.6 }, { n: 60, spread: [1.9, 0.6], at: [16.6, -2.4], level: 0.95 }, { n: 40, spread: [1.4, 0.6], at: [2, 11.4], level: 1.0 }]);
  school(smallFish(0.34, 1, (x, y) => (x > 0.3 && y > 0 ? '#b45ad0' : y < -0.08 ? '#ffc08a' : '#f2762a')), 'anthias', 0.15, [
    { n: 44, spread: [0.9, 0.6], at: [8.6, 2.0], level: 1.5 }, { n: 34, spread: [1.2, 0.6], at: [15.4, 12.6], level: 0.95 }, { n: 34, spread: [1.2, 0.6], at: [15.6, -3.4], level: 0.95 }]);
  school(smallFish(0.5, 0.6, (x, y) => (x < -0.27 ? '#8f978f' : [0.27, 0.13, 0, -0.12, -0.23].some((b) => Math.abs(x - b) < 0.034) ? '#15171b' : y > 0.13 ? '#d8c94a' : '#d9dfd8')), 'sergeant', 0.19, [
    { n: 26, spread: [1.3, 0.5], at: [4.7, 1.2], level: 2.6, roam: [0.7, 1.6, 0.13] }, { n: 16, spread: [1.3, 0.5], at: [0.8, -2.7], level: 2.6, roam: [1.6, 0.5, 0.13] }, { n: 12, spread: [1.2, 0.5], at: [-2.4, 2.4], level: 2.5, roam: [1.5, 0.4, 0.11] }, { n: 12, spread: [1.4, 0.4], at: [10, 5.6], level: 0.95 }]);
  school(smallFish(0.3, 1, (x, y) => (x < -0.24 || (y > 0.055 && x < 0.2) ? '#f0d02a' : y < -0.09 ? '#dfe8ee' : '#3f86e0')), 'fusilier', 0.31, [{ n: 56, spread: [2.6, 1], at: [9, 0], level: 1.7, roam: [4.5, 10, 0.075], lively: 0.35 }]);
  // Batfish hang around every moored boat and wait for scraps.
  school(smallFish(0.92, 0, (x, y) => (Math.abs(x - 0.33) < 0.035 || Math.abs(x - 0.14) < 0.04 ? '#2b2a28' : x < -0.27 || y < -0.36 ? '#c9b25c' : '#cfd2cc')), 'batfish', 0.42, [{ n: 7, spread: [1, 0.6], at: [5.4, -1.6], level: 1.9, roam: [1, 1.8, 0.07], lively: 0.5 }]);
  school(smallFish(0.36, 0.2, (x, y) => (y < -0.1 ? '#e88fa0' : x > 0.33 ? '#e0a24a' : Math.sin(x * 60) > 0.35 ? '#2f8fa8' : '#3fc4b0')), 'parrot', 0.42, [{ n: 5, spread: [1.8, 0.2], at: [15, 4], level: 0.9, roam: [5, 7, 0.05], lively: 0.6 }]);
  school(smallFish(0.56, 0.4, (x, y) => (x < -0.27 ? '#f5d326' : x < 0.2 && y > 0.03 && y < 0.15 ? '#0d1030' : '#2456d8')), 'tang', 0.27, [{ n: 9, spread: [1.4, 0.4], at: [8.6, 5.6], level: 0.9, roam: [1.6, 1.8, 0.09] }, { n: 8, spread: [1.4, 0.4], at: [17, -1.4], level: 0.9, roam: [1.6, 1.8, 0.08] }]);
  school(smallFish(0.72, 0, (x) => (Math.abs(x - 0.28) < 0.04 ? '#17171a' : x < -0.3 ? '#f4f0dc' : '#ffd83a')), 'butterfly', 0.2, [{ n: 4, spread: [0.6, 0.2], at: [8.8, 3.4], level: 0.85, roam: [1.2, 1, 0.1] }, { n: 4, spread: [0.6, 0.2], at: [7.6, -4.4], level: 0.85, roam: [0.9, 1, 0.09] }]);
  school(smallFish(0.46, 0, (x) => ([0.24, 0.0, -0.24].some((b) => Math.abs(x - b) < 0.045) ? '#ffffff' : '#ff6a14')), 'clown', 0.11, ANEMONES.map((at) => ({ n: 4, spread: [0.2, 0.1] as [number, number], at, level: 0.24, lively: 1.6 })));
  const place = (s: School, k: number, t: number, out: THREE.Vector3) => {
    const [a, b, c, ph, own] = s.places[k], [f, rt] = s.middle(t - 0.4 * own), q = s.lively, w = 0.45 * own;
    const [x, z] = toWorld(f + (a + 0.28 * q * Math.sin(t * w + ph) + 0.1 * q * Math.sin(t * w * 2.7 + ph * 3)) * s.spread[0], rt + (c + 0.28 * q * Math.sin(t * w * 1.17 + ph * 2) + 0.1 * q * Math.sin(t * w * 2.3 + ph)) * s.spread[0]);
    return out.set(x, (b + 0.2 * Math.sin(t * 0.6 * own + ph)) * s.spread[1], z);
  };
  const now = V(0, 0), next = V(0, 0);
  let turn = 0;
  const swim = (time: number, all: boolean) => {
    // Half of the schools move in each frame. Nobody can see the difference, and it saves half of the work.
    turn ^= 1;
    schools.forEach((s, i) => {
      if (!all && i % 2 !== turn) return;
      for (let k = 0; k < s.n; k++) {
        place(s, k, time, now); place(s, k, time + 0.25, next);
        const y = Math.min(-0.22, Math.max(height(now.x, now.z) + s.level + now.y, height(now.x, now.z) + s.size * 0.6)), dx = next.x - now.x, dz = next.z - now.z;
        pose(s.mesh, s.first + k, now.x, y, now.z, Math.atan2(-dz, dx), clamp((next.y - now.y) / Math.max(Math.hypot(dx, dz), 0.05), -0.5, 0.5), 0, s.size * s.places[k][4]);
      }
      s.mesh.instanceMatrix.needsUpdate = true;
    });
  };
  swim(0, true);
  ctx.onUpdate((_dt, time) => swim(time, false));

  // ---- A green turtle that goes round the coral heads and comes up for air.
  const tort = herd(turtle(), 1, 'turtle', `{ float w = abs(position.z), front = step(0.0, position.x) * smoothstep(0.24, 0.8, w), beat = sin(uTime * 1.5 + w * 0.8);
    transformed.y += beat * front * 0.36 + step(position.x, -0.3) * smoothstep(0.1, 0.3, w) * 0.05 * sin(uTime * 1.5 + 1.0); transformed.x -= (0.5 + 0.5 * cos(uTime * 1.5 + w * 0.8)) * front * 0.24; }`, true, 0.55);
  tort.layers.enable(0); tort.layers.enable(LAYER_REFLECT);
  const lap = (a: number): [number, number] => toWorld(11.5 + 8.6 * Math.cos(a) + 1.6 * Math.cos(3 * a), 0.6 + 8.8 * Math.sin(a) + 1.2 * Math.sin(2 * a));
  ctx.onUpdate((_dt, t) => {
    const a = t * 0.042 + 2.2, [x, z] = lap(a), [x2, z2] = lap(a + 0.03), air = smoothstep(0.86, 0.985, Math.sin(t * 0.083 + 0.9)), bed = height(x, z);
    const y = Math.min(-0.13, Math.max(bed + 0.45, lerp(-1.25, -0.13, air)));
    pose(tort, 0, x, y, z, Math.atan2(-(z2 - z), x2 - x), 0.28 * air * (1 - air) * 4 * Math.sign(Math.cos(t * 0.083 + 0.9)) + 0.06 * air, 0.08 * Math.sin(t * 0.3), 1.12); tort.instanceMatrix.needsUpdate = true;
  });

  // ---- Two blacktip reef sharks on their rounds between the reef and the boat.
  const sharks = herd(shark(), 2, 'shark', '{ float id = float(gl_InstanceID), u = 0.7 - position.x; transformed.z += sin(uTime * 3.6 + id * 2.0 - u * 3.4) * 0.075 * u * u; }', true, 0.5);
  const beat = (i: number, a: number): [number, number] => (i ? toWorld(2 + 21 * Math.cos(a) + 3 * Math.sin(2 * a), -7 + 13 * Math.sin(a)) : toWorld(-10 + 17 * Math.cos(a), 7 + 14 * Math.sin(a) + 2.5 * Math.sin(3 * a)));
  ctx.onUpdate((_dt, t) => {
    for (let i = 0; i < 2; i++) {
      const w = i ? 0.043 : -0.047, a = t * w + i * 2.6 + 0.8, [x, z] = beat(i, a), [x2, z2] = beat(i, a + Math.sign(w) * 0.02);
      pose(sharks, i, x, Math.min(-0.26, Math.max(height(x, z) + 0.34, -1.5 - i * 0.7)), z, Math.atan2(-(z2 - z), x2 - x), 0, 0.05 * Math.sin(t * 0.5 + i), 1 + 0.18 * i);
    }
    sharks.instanceMatrix.needsUpdate = true;
  });

  // ---- Terns over the lagoon, two frigatebirds of the trade wind far above.
  const birds = herd(tern(false), 6, 'tern', `{ float id = float(gl_InstanceID), w = abs(position.z), on = 0.35 + 0.65 * smoothstep(-0.4, 0.3, sin(uTime * 0.6 + id * 1.7)); transformed.y += sin(uTime * (7.0 + id * 0.3) + id - w * 1.6) * on * w * w * 1.25; }`, false, 0.8);
  ctx.onUpdate((_dt, t) => {
    for (let i = 0; i < 6; i++) {
      const w = (0.12 + 0.017 * i) * (i % 2 ? 1 : -1), R = 17 + i * 7, a = t * w + i * 1.9, at = (b: number) => toWorld(24 + i * 9 + Math.cos(b) * R, (i - 2.5) * 14 + Math.sin(b) * R * 0.75), [x, z] = at(a), [x2, z2] = at(a + Math.sign(w) * 0.03);
      const y = 7 + i * 1.7 + 2.4 * Math.sin(t * 0.21 + i * 2);
      pose(birds, i, x, y, z, Math.atan2(-(z2 - z), x2 - x), 0.05 * Math.cos(t * 0.21 + i * 2), 0.3 * Math.sign(w), 1.05);
    }
    birds.instanceMatrix.needsUpdate = true;
  });

  buildMooring(ctx, herd(tern(true), 1, 'sitting', 'transformed.x += 0.004 * sin(uTime * 1.1) * smoothstep(0.0, 0.1, position.y);', false, 0.8));
  buildYacht(ctx);
}

/** The blue buoys of the public moorings on the reef, and the rope that holds the boat. A tern has taken the top of it. */
function buildMooring(ctx: BuildContext, bird: THREE.InstancedMesh) {
  const buoy = new THREE.Group(), [bx, bz] = toWorld(8.2, -1.9);
  const mat = (color: string, roughness: number, fragment = '') => surface(new THREE.MeshStandardMaterial({ color, roughness }), { fragment, key: 'mooring' + fragment.length });
  const shell = mat('#1c62b4', 0.55, '{ float a = texture2D(uNoise2, vWP.xz * 1.3 + vWP.y).r; diffuseColor.rgb *= 0.75 + 0.4 * a; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.02), (1.0 - smoothstep(0.0, 0.09, vWP.y + 0.06 * a)) * 0.8); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7), smoothstep(0.55, 0.75, texture2D(uNoise2, vWP.xz * 5.0).a) * smoothstep(0.3, 0.42, vWP.y) * 0.6); }');
  const ball = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.26], [0.18, -0.24], [0.31, -0.1], [0.33, 0.02], [0.3, 0.15], [0.2, 0.3], [0.13, 0.4], [0.1, 0.43], [0, 0.435]].map(([a, b]) => new THREE.Vector2(a, b)), 36), shell);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.262, 0.3, 0.07, 36, 1, true), mat('#e8e8e0', 0.6)); band.position.y = 0.19; band.scale.setScalar(1.012);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 20), surface(new THREE.MeshStandardMaterial({ color: '#8d9294', roughness: 0.4, metalness: 0.9 }), { key: 'steel' })); eye.position.set(0.12, 0.42, 0);
  buoy.add(ball, band, eye);
  buoy.traverse((o) => { o.castShadow = o.receiveShadow = true; o.layers.enable(LAYER_REFLECT); o.layers.enable(LAYER_REFRACT); });
  ctx.scene.add(buoy);
  // The rope from the bow lies partly on the water. A chain goes down to a block on the sand.
  const [ax, az] = toWorld(BOW_ROLLER.a, 0), rope = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(ax, BOW_ROLLER.y, az), V(lerp(ax, bx, 0.14), 0.52, lerp(az, bz, 0.14)), V(lerp(ax, bx, 0.36), 0.12, lerp(az, bz, 0.36) + 0.1), V(lerp(ax, bx, 0.6), 0.03, lerp(az, bz, 0.6) + 0.16), V(lerp(ax, bx, 0.84), 0.05, lerp(az, bz, 0.84) + 0.06), V(bx, 0.2, bz)]), 60, 0.012, 7);
  const bed = height(bx, bz), chain = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(bx, -0.2, bz), V(bx + 0.1, bed * 0.5, bz + 0.12), V(bx + 0.05, bed + 0.3, bz)]), 14, 0.025, 6);
  const block = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.5, 0.9, 2, 0.05), mat('#8a8672', 0.95, '{ float a = texture2D(uNoise2, vWP.xz * 1.1).r; diffuseColor.rgb *= 0.5 + 0.8 * a; }')); block.position.set(bx, bed + 0.12, bz); block.layers.set(LAYER_REFRACT);
  const line = new THREE.Mesh(rope, mat('#d2ccb4', 0.95)), links = new THREE.Mesh(chain, mat('#4c4a3a', 0.9)); links.layers.set(LAYER_REFRACT);
  line.castShadow = true; line.layers.enable(LAYER_REFLECT); line.layers.enable(LAYER_REFRACT);
  ctx.scene.add(line, links, block);
  const m = new THREE.Matrix4(), look = new THREE.Matrix4().makeRotationY(2.2);
  ctx.onUpdate((_dt, t) => {
    buoy.position.set(bx, 0.02 * Math.sin(t * 1.1), bz); buoy.rotation.set(0.05 * Math.sin(t * 0.9), 0.3, 0.04 * Math.sin(t * 1.2 + 1)); buoy.updateMatrixWorld();
    bird.setMatrixAt(0, m.makeTranslation(-0.03, 0.535, 0).premultiply(buoy.matrixWorld).multiply(look)); bird.instanceMatrix.needsUpdate = true;
  });
}

/** Somebody else's day in paradise: a catamaran at anchor in the lagoon. */
function buildYacht(ctx: BuildContext) {
  const boat = new THREE.Group(), mat = (color: string, roughness: number, metalness = 0) => surface(new THREE.MeshStandardMaterial({ color, roughness, metalness }), { key: 'yacht' });
  const white = mat('#ecebe6', 0.35), glass = mat('#11181c', 0.08), alu = mat('#c4c8ca', 0.35, 0.9), blue = mat('#23416b', 0.8), deck = mat('#cfcabd', 0.8);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.layers.enable(LAYER_REFLECT); o.layers.enable(LAYER_REFRACT); boat.add(o); };
  for (const s of [-1, 1]) {
    const hull = new THREE.BoxGeometry(12, 1, 1, 24, 6, 1), p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 12 + 0.5, v = p.getY(i) + 0.5, w = Math.pow(Math.sin(Math.PI * clamp(u * 0.62 + 0.38)), 0.6) * (0.35 + 0.65 * Math.sqrt(v)); p.setXYZ(i, p.getX(i) + 0.35 * v * u, lerp(-0.45, 1.25 + 0.3 * u, v), p.getZ(i) * 1.5 * Math.max(w, 0.02)); }
    hull.computeVertexNormals(); put(hull, white, 0, 0, s * 2.6);
  }
  put(new RoundedBoxGeometry(7.4, 0.35, 5.4, 2, 0.12), deck, -1.6, 1.2, 0); put(new RoundedBoxGeometry(4.6, 1.15, 4.3, 3, 0.4), white, -0.6, 1.9, 0); put(new RoundedBoxGeometry(4.64, 0.42, 4.34, 2, 0.16), glass, -0.6, 2.02, 0); put(new RoundedBoxGeometry(5.8, 0.12, 4.5, 2, 0.05), white, -1.5, 2.56, 0);
  put(new THREE.CylinderGeometry(0.07, 0.1, 15, 10), alu, 1.1, 10, 0); put(new THREE.CylinderGeometry(0.06, 0.06, 5.6, 8).rotateZ(Math.PI / 2), alu, -1.8, 3.6, 0); put(new THREE.CapsuleGeometry(0.2, 5, 4, 10).rotateZ(Math.PI / 2), blue, -1.8, 3.86, 0);
  const stay = (a: THREE.Vector3, b: THREE.Vector3, w = 0.018) => put(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, w, 5), alu);
  stay(V(1.1, 16.8), V(6, 1.7), 0.06); stay(V(1.1, 16.8), V(-3.6, 1.4, 2.9)); stay(V(1.1, 16.8), V(-3.6, 1.4, -2.9));
  mergeStatic(boat);
  const [x, z] = toWorld(172, -47); boat.position.set(x, 0, z); boat.rotation.y = 0.9;
  ctx.scene.add(boat);
  ctx.onUpdate((_dt, t) => { boat.position.y = 0.03 * Math.sin(t * 0.8); boat.rotation.z = 0.006 * Math.sin(t * 0.7); });
}
