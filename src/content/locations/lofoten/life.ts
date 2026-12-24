import * as THREE from 'three';
import type { BuildContext } from '../../types';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { fbm2, lerp, rng, smoothstep } from '../../../core/math';
import { Batch, plain } from './kit';
import { DECK, inland, sand } from './shore';

/** Weed rocks back and forth with the swell, more at the top than at the holdfast. */
const SURGE = (height: number, reach: number) => `{
  float up = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.3), ph = uTime * 0.85 + anchor.x * 0.35 + anchor.z * 0.22;
  vec3 surge = vec3(0.85, 0.0, 0.5) * (sin(ph) + 0.35 * sin(ph * 2.3 + position.x * 3.0)) + vec3(-0.4, 0.0, 0.8) * 0.4 * sin(ph * 0.63 + position.z * 4.0);
  surge.y = -0.35 * abs(sin(ph));
  transformed += (surge * up * up * ${reach.toFixed(3)}) * mat3(instanceMatrix) / max(dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 1e-6);
}`;

/** Blades of weed as strips with a midrib. */
function strips(list: { from: THREE.Vector3; turn: number; length: number; width: number; rise: number; droop: number; seg: number }[], root: string, tip: string, seed: number, stalk = 0) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], r = rng(seed), a = new THREE.Color(root), b = new THREE.Color(tip), c = new THREE.Color(), n = new THREE.Vector3();
  for (const s of list) {
    const dx = Math.cos(s.turn), dz = Math.sin(s.turn), first = pos.length / 3, tone = 0.75 + r() * 0.5, wave = r() * 6;
    for (let i = 0; i <= s.seg; i++) {
      const t = i / s.seg, out = s.length * (t - 0.1 * t * t), y = s.rise * t - s.droop * t * t, w = s.width * Math.sin(Math.PI * Math.min(0.97, 0.16 + t * 0.82)) ** 0.7, side = 0.12 * s.length * Math.sin(t * 4 + wave) * t;
      for (const k of [-1, 1]) {
        const ruffle = 0.25 * w * Math.sin(t * 13 + wave + k);
        pos.push(s.from.x + dx * out - dz * (k * w + side), s.from.y + y + ruffle, s.from.z + dz * out + dx * (k * w + side));
        n.set(-dx * 0.5 - dz * k * 0.4, 1, -dz * 0.5 + dx * k * 0.4).normalize(); nor.push(n.x, n.y, n.z);
        c.copy(a).lerp(b, t).multiplyScalar(tone); col.push(c.r, c.g, c.b);
      }
      if (i) { const v = first + i * 2; idx.push(v - 2, v - 1, v, v - 1, v + 1, v); }
    }
  }
  if (stalk) {
    const first = pos.length / 3; a.set('#4a3518');
    for (let i = 0; i <= 3; i++) for (let j = 0; j < 5; j++) { const q = (j / 5) * 6.283, w = lerp(0.028, 0.014, i / 3); pos.push(Math.cos(q) * w + 0.03 * Math.sin(i), (i / 3) * stalk - 0.05, Math.sin(q) * w); nor.push(Math.cos(q), 0.1, Math.sin(q)); col.push(a.r, a.g, a.b); }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) { const p = first + i * 5 + j, q = first + i * 5 + ((j + 1) % 5); idx.push(p, p + 5, q, q, p + 5, q + 5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

/** Weed counts in triangles, and little of it shows from afar. Keep only what is near the player. */
function nearOnly(ctx: BuildContext, m: THREE.InstancedMesh, items: THREE.Matrix4[], tints: THREE.Color[], range: number, eye: THREE.Object3D) {
  const last = new THREE.Vector3(1e9, 0, 0), p = new THREE.Vector3();
  const fill = () => {
    if (eye.getWorldPosition(p).distanceTo(last) < 3) return;
    last.copy(p);
    let n = 0;
    items.forEach((q, i) => { if (Math.hypot(q.elements[12] - p.x, q.elements[14] - p.z) < range && n < m.instanceMatrix.count) { m.setMatrixAt(n, q); m.setColorAt(n++, tints[i]); } });
    m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true;
  };
  ctx.onUpdate(fill);
}

function weeds(ctx: BuildContext) {
  const { scene, rng: r, ground } = ctx, up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
  const plant = (g: THREE.BufferGeometry, height: number, reach: number, tries: number, area: [number, number, number, number], accept: (x: number, z: number, h: number) => number, scale: [number, number], align: number, dry: boolean, name: string) => {
    const items: THREE.Matrix4[] = [];
    for (let i = 0; i < tries; i++) {
      const x = lerp(area[0], area[1], r()), z = lerp(area[2], area[3], r()), h = ground(x, z), pick = r();
      if (pick > accept(x, z, h)) continue;
      nrm.set(ground(x - 0.3, z) - ground(x + 0.3, z), 0.6, ground(x, z - 0.3) - ground(x, z + 0.3)).normalize().lerp(up, 1 - align).normalize();
      const s = lerp(scale[0], scale[1], r());
      items.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h, z), new THREE.Quaternion().setFromUnitVectors(up, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * 6.283)), new THREE.Vector3(s, s * (0.8 + 0.4 * r()), s)));
    }
    const m = new THREE.InstancedMesh(g, plain(0.4, { key: name, vertex: SURGE(height, reach), translucency: 0.5, normal: 'objectNormal = normal;' }, { side: THREE.DoubleSide }), items.length), c = new THREE.Color();
    items.forEach((q, i) => { m.setMatrixAt(i, q); m.setColorAt(i, c.setRGB(0.8 + 0.4 * r(), 0.8 + 0.35 * r(), 0.8 + 0.3 * r())); });
    m.receiveShadow = true; m.castShadow = false; m.computeBoundingSphere();
    if (dry) { m.layers.enable(LAYER_REFRACT); m.layers.enable(LAYER_REFLECT); } else m.layers.set(LAYER_REFRACT);
    scene.add(m);
  };
  const s = rng(5), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Tangle kelp: a stiff stalk that carries a hand of long straps.
  const kelp = strips(Array.from({ length: 9 }, (_, i) => ({ from: V(0, 1.02, 0), turn: (i / 9) * 6.283 + s() * 0.4, length: 0.7 + s() * 0.55, width: 0.045 + s() * 0.025, rise: 0.55, droop: 0.95 + s() * 0.4, seg: 6 })), '#5b3f14', '#a07a2a', 3, 1.05);
  plant(kelp, 1.5, 0.3, 5200, [-52, 10, -66, 42], (x, z, h) => smoothstep(-1, -1.9, h) * smoothstep(-11, -7, h) * (1 - sand(x, z, h)) * (0.25 + 0.75 * smoothstep(-0.1, 0.12, fbm2(x / 7, z / 7, 2))), [0.75, 1.5], 0.25, false, 'kelp');
  // Sugar kelp: single long ruffled blades, between the rocks and on the piles of stones.
  const sugar = strips(Array.from({ length: 4 }, (_, i) => ({ from: V(0, 0, 0), turn: i * 1.7 + s(), length: 0.9 + s() * 0.8, width: 0.09, rise: 0.8, droop: 0.65, seg: 9 })), '#6a4c16', '#b08a35', 4);
  plant(sugar, 0.7, 0.22, 1700, [-46, 10, -64, 40], (_x, _z, h) => smoothstep(-0.8, -1.4, h) * smoothstep(-8, -5, h) * 0.7, [0.7, 1.4], 0.4, false, 'sugar');
  // Wrack hangs from the rocks where the tide comes and goes.
  const wrack = strips(Array.from({ length: 26 }, (_, i) => ({ from: V((s() - 0.5) * 0.2, 0.02, (s() - 0.5) * 0.2), turn: (i / 26) * 6.283 + s() * 0.5, length: 0.14 + s() * 0.24, width: 0.008 + s() * 0.007, rise: 0.07 + s() * 0.06, droop: 0.13 + s() * 0.12, seg: 4 })), '#2c250c', '#6b5c1e', 5);
  plant(wrack, 0.3, 0.05, 60000, [-6, 60, -128, 60], (x, z, h) => (Math.abs(inland(x, z)) < 9 ? smoothstep(-1.4, -0.7, h) * (1 - smoothstep(0.2, 0.62, h + 0.6 * fbm2(x / 1.7, z / 1.7, 2))) * 0.95 : 0), [0.6, 1.3], 1, true, 'wrack');
}

/** One gull in flight, about 1.4 m from wing tip to wing tip, nose towards -z. */
function gull(r: () => number, standing: boolean) {
  const b = new Batch(r), white = new THREE.Color('#f1f0ec'), grey = '#8f9ba5', black = '#16181a';
  b.tone.copy(white);
  const body = new THREE.SphereGeometry(1, 16, 12), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), k = z > 0 ? 1 - 0.55 * z * z : 1; p.setXYZ(i, p.getX(i) * 0.075 * k, p.getY(i) * 0.078 * k, z * 0.21); }
  body.computeVertexNormals();
  if (standing) body.rotateX(0.32).translate(0, 0.27, 0);
  b.add(body);
  const hy = standing ? 0.42 : 0.03, hz = standing ? -0.16 : -0.23;
  b.add(new THREE.SphereGeometry(0.052, 14, 10).scale(0.9, 0.95, 1.15).translate(0, hy, hz));
  if (standing) b.tube([[0, 0.3, -0.1], [0, 0.4, -0.15]], 0.06, 0.045, 10, false);
  b.tone.set('#e0a92c'); b.add(new THREE.ConeGeometry(0.015, 0.075, 8).rotateX(-Math.PI / 2 - 0.12).translate(0, hy - 0.008, hz - 0.085));
  b.tone.set(black); for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.0075, 8, 6).translate(s * 0.04, hy + 0.014, hz - 0.026));
  if (standing) {
    b.tone.set(grey);
    for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(1, 12, 10).scale(0.03, 0.07, 0.22).rotateX(0.3).translate(s * 0.062, 0.285, 0.05));
    b.tone.set(black); for (const s of [-1, 1]) b.add(new THREE.ConeGeometry(0.02, 0.17, 8).rotateX(Math.PI / 2 + 0.2).translate(s * 0.03, 0.2, 0.3));
    b.tone.set('#d99a8a'); for (const s of [-1, 1]) b.tube([[s * 0.03, 0.22, 0.02], [s * 0.032, 0, 0.0]], 0.006, 0.006, 6);
    return b.geometry();
  }
  b.tone.copy(white); b.poly([[-0.03, 0.01, 0.16], [0.03, 0.01, 0.16], [0.075, 0.012, 0.34], [-0.075, 0.012, 0.34]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  // Wings: pairs of points (front edge, rear edge) from the shoulder to the tip.
  const w: [number, number, number, string][] = [[0.05, -0.11, 0.07, grey], [0.2, -0.16, 0.05, grey], [0.36, -0.17, 0.02, grey], [0.5, -0.12, 0.03, grey], [0.6, -0.05, 0.05, black], [0.69, 0.05, 0.075, black]];
  for (const s of [-1, 1]) for (let i = 0; i < w.length - 1; i++) {
    const [x0, a0, c0] = w[i], [x1, a1, c1, tone] = w[i + 1], y = (x: number) => 0.035 + 0.05 * Math.sin(Math.min(1, x / 0.45) * 1.7);
    const q: [number, number, number][] = [[s * x0, y(x0), c0], [s * x1, y(x1), c1], [s * x1, y(x1), a1], [s * x0, y(x0), a0]], e: [number, number, number][] = [[s * x0, y(x0), c0 + 0.035], [s * x1, y(x1), c1 + 0.03], q[1], q[0]];
    b.tone.set(tone); b.poly(s > 0 ? q : [...q].reverse(), [[0, 0], [1, 0], [1, 1], [0, 1]]);
    b.tone.copy(white); b.poly(s > 0 ? e : [...e].reverse(), [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  return b.geometry();
}

function gulls(ctx: BuildContext) {
  const { scene, rng: r } = ctx, N = 9;
  const flap = `{
    float id = float(gl_InstanceID), beat = smoothstep(-0.1, 0.5, sin(uTime * 0.47 + id * 2.4) + 0.4 * sin(uTime * 0.21 + id)), x = abs(position.x);
    float a = (0.16 + sin(uTime * (7.5 + 0.4 * id) + id) * 0.62 * beat) * smoothstep(0.03, 0.3, x);
    float tip = sin(uTime * (7.5 + 0.4 * id) + id - 0.9) * 0.35 * beat * smoothstep(0.34, 0.5, x);
    transformed.y += sin(a) * x + sin(tip) * max(x - 0.36, 0.0); transformed.x = position.x * cos(a);
  }`;
  const fly = new THREE.InstancedMesh(gull(r, false), plain(0.6, { key: 'gull', vertex: flap, shore: false, translucency: 0.35 }, { side: THREE.DoubleSide }), N);
  fly.frustumCulled = false; fly.castShadow = false; fly.layers.enable(LAYER_REFLECT); scene.add(fly);
  const birds = Array.from({ length: N }, (_, i) => ({ cx: lerp(-60, 25, r()), cz: lerp(-75, 25, r()), rad: 14 + r() * 32, y: 7 + r() * 20, v: (6 + r() * 3) * (i % 2 ? 1 : -1), ph: r() * 6.28 }));
  const at = (b: (typeof birds)[0], t: number, o: THREE.Vector3) => { const a = b.ph + (b.v * t) / b.rad, k = 1 + 0.3 * Math.sin(a * 0.7 + b.ph); return o.set(b.cx + 12 * Math.sin(t * 0.031 + b.ph) + Math.cos(a) * b.rad * k, b.y + 3 * Math.sin(t * 0.13 + b.ph * 3), b.cz + 12 * Math.cos(t * 0.027 + b.ph) + Math.sin(a) * b.rad); };
  const p = new THREE.Vector3(), q = new THREE.Vector3(), o = new THREE.Object3D(); o.rotation.order = 'YXZ';

  // Some sit on posts and ridges and look around.
  const seats = [[-8.3, DECK + 0.62, 3.8, 1.9], [2.6, DECK + 3.42, -27, 0.4], [9.4, 7.35, -21.5, 1.2], [9, 7.35, -18.6, 2.3], [10.4, 7.6, -33, 5], [31, 0, 6, 4]].map(([x, y, z, a]) => ({ x, y: y || ctx.ground(x, z), z, a }));
  seats[2].y = seats[3].y = DECK + 2.5 + 2.8 * 0.88 + 0.2; seats[4].y = DECK + 2.7 + 3 * 0.88 + 0.2;
  const sit = new THREE.InstancedMesh(gull(r, true), plain(0.6, { key: 'gull-sit' }), seats.length); sit.castShadow = true; sit.layers.enable(LAYER_REFLECT); scene.add(sit);
  let cry = 5;
  const place = (t: number) => {
    birds.forEach((b, i) => { at(b, t, p); at(b, t + 0.15, q); o.position.copy(p); const yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z)); o.rotation.set((q.y - p.y) * 0.4, yaw, (b.v > 0 ? -1 : 1) * Math.min(0.55, 38 / (9.81 * b.rad) * 1.6)); o.scale.setScalar(1); o.updateMatrix(); fly.setMatrixAt(i, o.matrix); });
    fly.instanceMatrix.needsUpdate = true;
    seats.forEach((s, i) => { o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.a + 0.5 * Math.sign(Math.sin(t * 0.17 + i * 2)) * smoothstep(0, 0.12, Math.abs(Math.sin(t * 0.17 + i * 2))), 0); o.updateMatrix(); sit.setMatrixAt(i, o.matrix); });
    sit.instanceMatrix.needsUpdate = true;
  };
  place(0); sit.computeBoundingSphere();
  ctx.onUpdate((dt, t) => {
    place(t);
    if ((cry -= dt) < 0) { cry = 6 + r() * 16; const b = birds[Math.floor(r() * N)]; at(b, t, p); ctx.sound('herring-gull', p.x, p.y, p.z); }
  });
}

export function buildLife(ctx: BuildContext) { weeds(ctx); gulls(ctx); }
