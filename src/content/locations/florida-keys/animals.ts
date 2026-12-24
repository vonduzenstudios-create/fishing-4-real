import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp, smoothstep } from '../../../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { height, toWorld } from './shape';

/** Animals fly and swim along +x. Their colour is in the vertices, so that each kind is one draw call. */
export const paint = (g: THREE.BufferGeometry, color: (x: number, y: number, z: number) => THREE.ColorRepresentation) => {
  const p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { k.set(color(p.getX(i), p.getY(i), p.getZ(i))); c.set([k.r, k.g, k.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(n)) g.deleteAttribute(n);
  return g.index ? g : g.setIndex([...Array(p.count).keys()]);
};
const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

/** A round body along a line, with a radius at each point. */
export function limb(pts: THREE.Vector3[], radii: number[], sides = 10, squash = 1) {
  const curve = new THREE.CatmullRomCurve3(pts), n = pts.length * 4, g = new THREE.TubeGeometry(curve, n, 1, sides, false), p = g.attributes.position;
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(u)), r = lerp(radii[k], radii[k + 1], smoothstep(0, 1, u - k)), c = curve.getPointAt(i / n);
    for (let s = 0; s <= sides; s++) { const v = i * (sides + 1) + s; p.setXYZ(v, c.x + (p.getX(v) - c.x) * r, c.y + (p.getY(v) - c.y) * r, c.z + (p.getZ(v) - c.z) * r * squash); }
  }
  g.computeVertexNormals();
  return g;
}

/** A wing as a thin sheet: [distance from the body, front edge, rear edge, height]. */
export function wings(rows: [z: number, front: number, back: number, y: number][]) {
  const out: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const pos: number[] = [], idx: number[] = [], C = 4, fine: typeof rows = [];
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < 3; k++) fine.push(rows[i].map((v, c) => lerp(v, rows[i + 1][c], k / 3)) as (typeof rows)[0]);
    fine.push(rows[rows.length - 1]);
    fine.forEach(([z, f, b, y], i) => {
      for (let c = 0; c <= C; c++) { const t = c / C; pos.push(lerp(f, b, t), y + 0.09 * (f - b) * Math.sin(Math.PI * t ** 0.6), z * side); }
      if (i) for (let c = 0; c < C; c++) { const p = (i - 1) * (C + 1) + c, q = p + C + 1; if (side > 0) idx.push(p, p + 1, q, q, p + 1, q + 1); else idx.push(p, q, p + 1, q, q + 1, p + 1); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    out.push(g);
  }
  return out;
}

function pelican() {
  const brown = '#6b5f50', pale = '#8f8371', dark = '#2b2622';
  return mergeGeometries([
    paint(limb([V(-0.52, 0.02), V(-0.34, 0.02), V(0, 0), V(0.3, 0.03), V(0.42, 0.1)], [0.03, 0.09, 0.15, 0.12, 0.06]), (_x, y) => (y < -0.03 ? dark : brown)),
    // The neck is folded back in flight, and the bill rests on it.
    paint(limb([V(0.34, 0.06), V(0.46, 0.14), V(0.42, 0.24), V(0.5, 0.27)], [0.07, 0.055, 0.05, 0.055], 8), (x, y) => (y > 0.18 ? '#e9e0c4' : x > 0.42 ? '#4a3527' : brown)),
    paint(limb([V(0.5, 0.265), V(0.66, 0.23), V(0.86, 0.17)], [0.035, 0.028, 0.008], 6, 0.7), () => '#8d8272'),
    ...wings([[0.08, 0.2, -0.2, 0.07], [0.42, 0.3, -0.16, 0.13], [0.72, 0.24, -0.18, 0.13], [1.0, 0.1, -0.2, 0.1], [1.14, -0.08, -0.2, 0.07]]).map((g) => paint(g, (x, _y, z) => (Math.abs(z) > 0.75 || x < -0.08 ? dark : pale))),
  ])!;
}
function frigatebird() {
  const black = '#15161a';
  const tail = (s: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.28, 0, 0.03 * s, -0.3, 0, -0.03 * s, -0.86, 0, 0.14 * s, -0.6, 0, 0.1 * s], 3)); g.setIndex([0, 1, 3, 1, 2, 3]); g.computeVertexNormals(); return paint(g, () => black); };
  return mergeGeometries([
    paint(limb([V(-0.36, 0), V(-0.1, 0), V(0.2, 0.01), V(0.34, 0.05), V(0.42, 0.05)], [0.02, 0.07, 0.075, 0.04, 0.035]), (x, y) => (y < -0.02 && x > -0.05 && x < 0.25 ? '#e7e5de' : black)),
    paint(limb([V(0.42, 0.05), V(0.52, 0.04), V(0.57, 0.015)], [0.018, 0.011, 0.005], 5), () => '#8f8f94'), tail(1), tail(-1),
    ...wings([[0.05, 0.14, -0.12, 0.03], [0.4, 0.3, 0.06, 0.12], [0.62, 0.3, 0.08, 0.13], [0.95, 0.06, -0.12, 0.08], [1.2, -0.24, -0.32, 0.02]]).map((g) => paint(g, () => black)),
  ])!;
}
/** The great white heron lives almost only in the Keys. */
function heron() {
  const white = '#f1f0ea', bill = '#d8a437', leg = '#a89a6a';
  const legs = [0.05, -0.05].flatMap((z, i) => [paint(limb([V(-0.02, 0.62, z), V(-0.05 + i * 0.09, 0.36, z), V(i * 0.12, -0.4, z)], [0.014, 0.011, 0.01], 6), () => leg)]);
  return mergeGeometries([
    paint(limb([V(-0.46, 0.5), V(-0.3, 0.6), V(-0.02, 0.76), V(0.17, 0.86), V(0.24, 0.93)], [0.012, 0.08, 0.125, 0.09, 0.045], 14, 0.85), () => white),
    paint(limb([V(0.2, 0.88), V(0.32, 0.98), V(0.26, 1.12), V(0.2, 1.24), V(0.26, 1.35), V(0.35, 1.36)], [0.055, 0.036, 0.027, 0.025, 0.032, 0.034], 10), () => white),
    paint(limb([V(0.37, 1.355), V(0.48, 1.335), V(0.6, 1.31)], [0.022, 0.014, 0.003], 6), () => bill), ...legs,
  ])!;
}
/** Southern stingray: a diamond that ripples at its edges, with a whip of a tail. */
function stingray() {
  const pos: number[] = [], idx: number[] = [], N = 18, M = 10;
  for (const up of [1, -1]) {
    const first = pos.length / 3;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const z = (i / N) * 2 - 1, w = 1 - Math.abs(z), front = 0.42 * w ** 0.8 - 0.04, back = -0.42 * w ** 0.75 - 0.04, t = j / M, edge = Math.sin(Math.PI * t) ** 0.6 * w ** 0.7;
      pos.push(lerp(front, back, t), up > 0 ? 0.085 * edge : -0.012 * edge, z * 0.55);
      if (i && j) { const q = first + j * (N + 1) + i; if (up > 0) idx.push(q - N - 2, q - 1, q - N - 1, q - N - 1, q - 1, q); else idx.push(q - N - 2, q - N - 1, q - 1, q - N - 1, q, q - 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return mergeGeometries([paint(g, (x, y, z) => (y < 0 ? '#d8d4c4' : Math.hypot(x - 0.12, Math.abs(z) - 0.09) < 0.035 ? '#141512' : Math.abs(z) > 0.45 ? '#5e5a42' : '#77704f')), paint(limb([V(-0.4, 0.03), V(-0.85, 0.02), V(-1.4, 0.02)], [0.02, 0.012, 0.003], 6), () => '#35342a')])!;
}

export function addAnimals(ctx: BuildContext) {
  const { scene, rng } = ctx;
  const kind = (g: THREE.BufferGeometry, count: number, vertex: string, wet: boolean, roughness = 0.85) => {
    const m = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide }), { vertex, key: `keys-${count}-${vertex.length}` });
    const mesh = new THREE.InstancedMesh(g, m, count);
    mesh.frustumCulled = false; mesh.castShadow = wet; mesh.receiveShadow = true; mesh.layers.enable(wet ? LAYER_REFRACT : LAYER_REFLECT);
    scene.add(mesh);
    return mesh;
  };
  // Wings beat in bouts, one bird after another, with long glides between them. The tip lags behind the arm.
  const beat = (rate: number, bouts: string, tall: number) => `{ float id = float(gl_InstanceID), out1 = abs(position.z), on = ${bouts};
    float a = sin(uTime * ${rate.toFixed(2)} - id * 0.9 - out1 * 1.1); transformed.y += (a * on - 0.1 * (1.0 - on)) * out1 * out1 * ${tall.toFixed(2)}; }`;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), one = V(1, 1, 1), p = V(0, 0);
  const pose = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, roll = 0, pitch = 0, s = 1) => { e.set(roll, yaw, pitch); m.compose(p.set(x, y, z), q.setFromEuler(e), one.setScalar(s)); mesh.setMatrixAt(i, m); mesh.instanceMatrix.needsUpdate = true; };

  // A line of pelicans that follows the channel, low over the water, and comes back after some minutes.
  const line = kind(pelican(), 6, beat(8.5, 'smoothstep(0.15, 0.5, sin(uTime * 0.7 - id * 0.55))', 0.42), false);
  const soar = kind(frigatebird(), 3, beat(3.2, 'smoothstep(0.93, 1.0, sin(uTime * 0.21 + id * 2.1))', 0.35), false);
  const PASS = 150, start = rng() * 40;
  ctx.onUpdate((_dt, time) => {
    const t = ((time + start) % PASS) / 10, round = Math.floor((time + start) / PASS) % 2 ? -1 : 1;
    for (let i = 0; i < 6; i++) {
      const r = round * (-330 + (t * 10 - i * 0.42) * 10.5), [x, z] = toWorld(47 + 9 * Math.sin(r / 58 + 0.4) + i * 0.5, r), [dx, dz] = toWorld((9 / 58) * Math.cos(r / 58 + 0.4), 1);
      pose(line, i, x, 1.5 + 0.7 * Math.sin(time * 0.5 - i * 0.5) + i * 0.05, z, Math.atan2(-dz * round, dx * round), 0.06 * Math.sin(time * 0.6 - i));
    }
    for (let i = 0; i < 3; i++) {
      const a = time * (0.055 + i * 0.009) + i * 2.4, R = 38 + i * 17, [cx, cz] = toWorld(70 + i * 40, 60 - i * 85);
      pose(soar, i, cx + Math.cos(a) * R, 62 + i * 16 + 5 * Math.sin(time * 0.05 + i), cz - Math.sin(a) * R, a + Math.PI / 2, -0.32);
    }
  });

  // Herons stand in the shallows and now and then turn or take a few steps.
  const stand = kind(heron(), 3, `transformed.x += 0.012 * sin(uTime * 0.8 + float(gl_InstanceID) * 2.0) * smoothstep(0.9, 1.4, position.y);`, false, 0.8);
  const spots = [[-17, -30], [-23, 46], [84, 38]].map(([f, r], i) => { const [x, z] = toWorld(f, r); return { x, z, yaw: i * 2.1 + 0.6, to: i * 2.1 + 0.6, wait: 6 + i * 9, steps: 0 }; });
  ctx.onUpdate((dt, time) => spots.forEach((s, i) => {
    if ((s.wait -= dt) < 0) { s.wait = 9 + rng() * 20; s.to = s.yaw + (rng() - 0.5) * 2; s.steps = rng() < 0.6 ? 2 + rng() * 3 : 0; }
    s.yaw += (s.to - s.yaw) * Math.min(1, dt * 0.8);
    if (s.steps > 0) {
      s.steps -= dt; const x = s.x + Math.cos(s.yaw) * dt * 0.28, z = s.z - Math.sin(s.yaw) * dt * 0.28, g = height(x, z);
      if (g < -0.04 && g > -0.36) { s.x = x; s.z = z; } else { s.to += 2; s.steps = 0; }
    }
    pose(stand, i, s.x, Math.max(height(s.x, s.z), -0.36), s.z, s.yaw, 0, s.steps > 0 ? 0.04 * Math.sin(time * 5) : 0);
  }));

  // Rays glide over the flat on slow rounds, a hand above the sand.
  const rays = kind(stingray(), 3, '{ float w = abs(position.z); transformed.y += 0.32 * w * w * sin(uTime * 3.4 + float(gl_InstanceID) * 1.7 + position.x * 6.0) * step(0.0, w) + 0.1 * w * w; }', true, 0.6);
  const rounds = [[3, -9, 6.5, 0.055], [9, 11, 8, -0.045], [-14, 4, 7, 0.05]];
  ctx.onUpdate((_dt, time) => rounds.forEach(([f, r, R, w], i) => {
    const a = time * w + i * 2, at = (b: number) => { const k = R * (1 + 0.25 * Math.sin(b * 2 + i)); return toWorld(f + Math.cos(b) * k, r + Math.sin(b) * k * 1.3); };
    const [x, z] = at(a), [x2, z2] = at(a + Math.sign(w) * 0.02);
    pose(rays, i, x, height(x, z) + 0.13 + 0.03 * Math.sin(time * 0.7 + i), z, Math.atan2(-(z2 - z), x2 - x), 0, 0, 1 + i * 0.12);
  }));
}
