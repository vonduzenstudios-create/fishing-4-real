import * as THREE from 'three';
import { lerp, rng, smoothstep, type Rng } from '../../../core/math';
import { LAYER_REFRACT } from '../../../render/globals';
import { surface, type SurfaceOptions } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { clump, reef, toWorld } from './shape';

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** Triangles with a colour in each corner. Near corals are fine, far ones coarse: `fine` says which is being built. */
class Mesh {
  private pos: number[] = []; private col: number[] = []; private idx: number[] = [];
  private c = new THREE.Color();
  point(p: V3, color: THREE.Color, shade = 1) { this.pos.push(p.x, p.y, p.z); this.c.copy(color).multiplyScalar(shade); this.col.push(this.c.r, this.c.g, this.c.b); return this.pos.length / 3 - 1; }
  face(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** A round finger along points. The last ring closes to a tip. */
  finger(pts: V3[], radii: number[], sides: number, color: (t: number) => [THREE.Color, number]) {
    const n = pts.length, side = V(0, 0, 0), up = V(0, 0, 0), dir = V(0, 0, 0), p = V(0, 0, 0); let last = -1;
    for (let i = 0; i < n; i++) {
      dir.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
      side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(); up.crossVectors(dir, side);
      const first = this.pos.length / 3, [c, k] = color(i / (n - 1));
      for (let s = 0; s < sides; s++) { const a = (s / sides) * TAU; this.point(p.copy(pts[i]).addScaledVector(side, Math.cos(a) * radii[i]).addScaledVector(up, Math.sin(a) * radii[i]), c, k); }
      if (last >= 0) for (let s = 0; s < sides; s++) { const t = (s + 1) % sides; this.face(last + s, last + t, first + s); this.face(last + t, first + t, first + s); }
      last = first;
    }
    const [c, k] = color(1), tip = this.point(p.copy(pts[n - 1]).addScaledVector(dir, radii[n - 1] * 0.7), c, k);
    for (let s = 0; s < sides; s++) this.face(last + s, last + ((s + 1) % sides), tip);
  }
  /** A round sheet: rings from the middle outwards. */
  sheet(rings: number, sectors: number, at: (t: number, a: number) => V3, color: (t: number, a: number) => [THREE.Color, number], down = false) {
    const first = this.pos.length / 3;
    for (let i = 0; i <= rings; i++) for (let s = 0; s < sectors; s++) { const a = (s / sectors) * TAU, t = Math.max(0.001, i / rings); this.point(at(t, a), ...color(t, a)); }
    for (let i = 0; i < rings; i++) for (let s = 0; s < sectors; s++) {
      const a = first + i * sectors + s, b = first + i * sectors + ((s + 1) % sectors), c = a + sectors, d = b + sectors;
      if (down) { this.face(a, c, b); this.face(b, c, d); } else { this.face(a, b, c); this.face(b, d, c); }
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}
const C = (s: string) => new THREE.Color(s);
/** Fade from the dark inside of a colony to its pale growing tips. */
const fade = (low: string, high: string, from = 0.45) => { const a = C(low), b = C(high), c = new THREE.Color(); return (t: number, shade = 1): [THREE.Color, number] => [c.copy(a).lerp(b, smoothstep(from, 1, t)), lerp(0.3, 1.05, smoothstep(0, 0.6, t)) * shade]; };

/** Staghorn: a thicket of branches with white tips. */
function staghorn(fine: boolean, seed: number) {
  const m = new Mesh(), r = rng(seed), tone = fade('#8d7b5e', '#fffaf0', 0.62), sides = fine ? 5 : 3;
  const grow = (from: V3, dir: V3, len: number, w: number, level: number, t0: number) => {
    const n = fine ? 3 : 1, pts = [from.clone()], d = dir.clone();
    for (let i = 1; i <= n; i++) { d.add(V((r() - 0.5) * 0.25, 0.12, (r() - 0.5) * 0.25)).normalize(); pts.push(pts[i - 1].clone().addScaledVector(d, len / n)); }
    const t1 = Math.min(1, t0 + (level ? 0.34 : 0.45));
    m.finger(pts, pts.map((_, i) => w * lerp(1, 0.62, i / n)), sides, (t) => tone(lerp(t0, level === (fine ? 2 : 1) ? 1 : t1, t)));
    if (level >= (fine ? 2 : 1)) return;
    const kids = fine ? (level ? 2 : 4) : 2;
    for (let i = 0; i < kids; i++) {
      const at = fine ? 1 + Math.floor(r() * n) : 1, a = r() * TAU, out = V(Math.cos(a), 0.55 + r() * 0.5, Math.sin(a)).normalize();
      grow(pts[at], out.lerp(d, 0.35).normalize(), len * (0.55 + r() * 0.35), w * 0.78, level + 1, lerp(t0, t1, at / n));
    }
  };
  const stems = fine ? 13 : 11;
  for (let i = 0; i < stems; i++) { const a = i * 2.4 + r() * 0.5, k = Math.sqrt((i + 0.5) / stems); grow(V(Math.cos(a) * 0.25 * k, -0.06, Math.sin(a) * 0.25 * k), V(Math.cos(a) * k * 1.15, 0.75, Math.sin(a) * k * 1.15).normalize(), 0.3 + r() * 0.14, fine ? 0.03 : 0.044, 0, 0.05); }
  return m.build();
}
/** Table coral: a flat plate on a short foot, covered in small upright fingers. */
function table(fine: boolean, seed: number) {
  const m = new Mesh(), r = rng(seed), ph = [r() * 6, r() * 6, r() * 6], edge = (a: number) => 0.62 * (1 + 0.13 * Math.sin(2 * a + ph[0]) + 0.08 * Math.sin(5 * a + ph[1]) + 0.05 * Math.sin(11 * a + ph[2]));
  const y = (t: number, a: number) => 0.34 + 0.07 * t * t + 0.018 * Math.sin(7 * a + ph[1]) * t + 0.012 * Math.sin(t * 21 + a * 3), tone = fade('#8a7550', '#f6e8c4', 0.72);
  m.sheet(fine ? 9 : 4, fine ? 36 : 16, (t, a) => V(Math.cos(a) * edge(a) * t, y(t, a), Math.sin(a) * edge(a) * t), (t, a) => [tone(t)[0], 0.72 + 0.2 * Math.sin(t * 31 + 4 * Math.sin(a * 6))]);
  m.sheet(fine ? 5 : 3, fine ? 36 : 16, (t, a) => V(Math.cos(a) * edge(a) * t, t < 0.24 ? lerp(-0.1, 0.24, t / 0.24) : y(t, a) - 0.025 - 0.075 * (1 - t), Math.sin(a) * edge(a) * t), () => [C('#4b3f2c'), 0.7], true);
  if (fine) for (let i = 0; i < 230; i++) {
    const a = r() * TAU, t = Math.sqrt(r()) * 0.98, e = edge(a) * t, b = V(Math.cos(a) * e, y(t, a) - 0.005, Math.sin(a) * e), h = 0.03 + 0.03 * r();
    m.finger([b, b.clone().add(V(Math.cos(a) * h * 0.4 * t, h, Math.sin(a) * h * 0.4 * t))], [0.013, 0.008], 3, (k) => tone(k ? 1 : 0.6));
  }
  return m.build();
}
/** Massive coral: a round, lumpy boulder that may be hundreds of years old. */
function massive(fine: boolean, seed: number) {
  const m = new Mesh(), r = rng(seed), lobes = Array.from({ length: 9 }, () => [r() * TAU, 0.15 + r() * 0.9, 0.5 + r() * 0.5]), base = C('#b3a070');
  const R = (t: number, a: number) => { let k = 0; for (const [la, lt, s] of lobes) { const d = Math.hypot(t * Math.cos(a) - lt * Math.cos(la), t * Math.sin(a) - lt * Math.sin(la)); k = Math.max(k, s * Math.exp(-d * d * 9)); } return 0.42 * (1 + 0.24 * k); };
  m.sheet(fine ? 18 : 6, fine ? 40 : 14, (t, a) => { const q = t * 1.85, k = R(t, a); return V(Math.sin(q) * Math.cos(a) * k * 1.12, Math.cos(q) * k * 0.95 + 0.05, Math.sin(q) * Math.sin(a) * k * 1.12); }, (t) => [base, lerp(1.1, 0.35, smoothstep(0.35, 1, t))]);
  return m.build();
}
/** Finger coral: blunt pillars that stand close together. */
function pillars(fine: boolean, seed: number) {
  const m = new Mesh(), r = rng(seed), tone = fade('#7c6a45', '#efe0b0', 0.5), n = fine ? 46 : 16;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, k = Math.sqrt((i + 0.5) / n) * 0.42, h = lerp(0.4, 0.2, k / 0.42) * (0.75 + 0.5 * r()), b = V(Math.cos(a) * k * 0.8, -0.05, Math.sin(a) * k * 0.8), lean = V(Math.cos(a) * k * 0.55, h, Math.sin(a) * k * 0.55), w = fine ? 0.034 : 0.056;
    m.finger(fine ? [b, b.clone().addScaledVector(lean, 0.55), b.clone().addScaledVector(lean, 0.9), b.clone().add(lean)] : [b, b.clone().add(lean)], fine ? [w * 0.85, w, w * 1.08, w * 0.7] : [w, w * 0.9], fine ? 7 : 4, (t) => tone(t));
  }
  return m.build();
}
/** Leather coral: a soft mushroom with a folded rim that rocks in the swell. */
function leather(fine: boolean, seed: number) {
  const m = new Mesh(), r = rng(seed), ph = r() * 6, tone = fade('#a08e5c', '#e8dfb4', 0.3);
  const cap = (t: number, a: number) => { const f = Math.sin(6 * a + ph) + 0.5 * Math.sin(11 * a + ph * 2), e = 0.38 * t * (1 + 0.1 * Math.sin(3 * a + ph)); return V(Math.cos(a) * e, 0.33 + 0.05 * t - 0.12 * t ** 3 + 0.075 * f * t ** 2.2, Math.sin(a) * e); };
  m.sheet(fine ? 9 : 4, fine ? 54 : 18, cap, (t) => tone(0.55 + 0.45 * t));
  m.sheet(fine ? 5 : 2, fine ? 54 : 18, (t, a) => (t < 0.3 ? V(Math.cos(a) * 0.12, lerp(-0.06, 0.24, t / 0.3), Math.sin(a) * 0.12) : cap(t, a).add(V(0, -0.03 * (1.2 - t), 0))), () => [C('#7d6f4a'), 0.65], true);
  return m.build();
}
/** Giant clam: two fluted shells, and between them the soft lips in blue, green or violet. */
function clam(part: 'shell' | 'lips') {
  const m = new Mesh(), N = 44, shell = C('#7d6f58'), lip = C('#ffffff'), dark = C('#1a1d22');
  for (const s of [1, -1]) {
    let last = -1;
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = (u - 0.5) * 0.9, arc = Math.sin(Math.PI * u) ** 0.55, flute = Math.sin(u * Math.PI * 9), first = m.point(V(x * 0.75, -0.06, s * 0.06 * arc), shell, 0.45);
      m.point(V(x * 0.98, 0.16 * arc, s * (0.2 + 0.02 * flute) * arc), shell, 0.8); m.point(V(x, (0.33 + 0.045 * flute) * arc, s * (0.17 + 0.05 * flute) * arc), shell, 1.05);
      m.point(V(x * 0.97, (0.325 + 0.045 * flute) * arc, s * (0.155 + 0.05 * flute) * arc), lip, 0.9); m.point(V(x * 0.95, (0.35 + 0.03 * flute) * arc, s * (0.09 + 0.05 * flute) * arc), lip, 1); m.point(V(x * 0.9, 0.3 * arc, s * 0.022 * arc), lip, 0.45); m.point(V(x * 0.88, 0.2 * arc, 0), dark, 1);
      if (last >= 0) for (let k = part === 'shell' ? 0 : 3; k < (part === 'shell' ? 2 : 6); k++) { const a = last + k, b = first + k; if (s > 0) { m.face(a, b, a + 1); m.face(b, b + 1, a + 1); } else { m.face(a, a + 1, b); m.face(b, a + 1, b + 1); } }
      last = first;
    }
  }
  return m.build();
}
function anemone(fine: boolean) {
  const m = new Mesh(), r = rng(8), tone = fade('#6d6a44', '#f2f3d8', 0.7);
  for (let i = 0; i < (fine ? 210 : 50); i++) {
    const a = i * 2.39996, k = Math.sqrt((i + 0.5) / (fine ? 210 : 50)), b = V(Math.cos(a) * k * 0.2, 0.04 - 0.05 * k, Math.sin(a) * k * 0.2), d = V(Math.cos(a) * k * 1.1 + (r() - 0.5) * 0.4, 0.95, Math.sin(a) * k * 1.1 + (r() - 0.5) * 0.4).normalize(), l = 0.12 + 0.06 * r();
    m.finger([b, b.clone().addScaledVector(d, l * 0.6), b.clone().addScaledVector(d, l)], [0.008, 0.0075, 0.011], 4, (t) => tone(t));
  }
  return m.build();
}

/** Soft things rock back and forth with the swell. */
const SWAY = (height: number, reach: number) => `{ float up = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.4), ph = uTime * 0.9 + anchor.x * 0.4 + anchor.z * 0.3;
  transformed.xz += vec2(sin(ph) + 0.4 * sin(ph * 2.7 + position.x * 9.0), 0.6 * sin(ph * 0.8 + position.z * 7.0)) * up * up * ${reach.toFixed(3)}; }`;
/** Polyps: a fine grain on every coral, seen from close by. */
const GRAIN = '{ float g = texture2D(uNoise2, (vWP.xz + vWP.y * 0.7) * 3.1).a, b = texture2D(uNoise2, vWP.xz / 1.1 + vWP.y).r; diffuseColor.rgb *= (0.78 + 0.44 * g) * (0.85 + 0.3 * b); }';
/** The winding valleys of brain coral, drawn from the side that a point faces. */
const MAZE = `{ vec3 n = abs(inverseTransformDirection(normal, viewMatrix)); vec2 q = n.y > max(n.x, n.z) ? vWP.xz : n.x > n.z ? vWP.zy : vWP.xy;
  float a = texture2D(uNoise2, q * 1.9).r, d = distance(vWP, cameraPosition), w = smoothstep(0.0, 0.035, abs(a - 0.5));
  diffuseColor.rgb *= mix(mix(0.5, 1.12, w), 0.98, smoothstep(6.0, 16.0, d)) * (0.85 + 0.3 * texture2D(uNoise2, q * 7.0).a); }`;
const SPOTS = '{ float s = texture2D(uNoise2, vWP.xz * 4.3).a; diffuseColor.rgb *= 0.55 + 0.9 * s; }';

interface Kind { geometry: (fine: boolean, seed: number) => THREE.BufferGeometry; tall: number; scale: [number, number]; tints: string[]; material: SurfaceOptions; roughness?: number }
const KINDS = {
  staghorn: { geometry: staghorn, tall: 0.62, scale: [0.7, 1.7], tints: ['#ffe6b0', '#e2c48c', '#c9d49a', '#b9bff0', '#f0c9b4', '#ffe9c4', '#d6b47c'], material: { fragment: GRAIN, key: 'coral' } },
  table: { geometry: table, tall: 0.46, scale: [0.6, 2.1], tints: ['#ffe2a8', '#d8c98a', '#c8b088', '#cfd6a4', '#e8c8b0', '#c4b4cc'], material: { fragment: GRAIN, key: 'coral' } },
  massive: { geometry: massive, tall: 0.55, scale: [0.5, 2.3], tints: ['#fff0b8', '#d9e0a0', '#f0d49a', '#c8d8b0', '#e0b8a4', '#d8c8e0'], material: { fragment: MAZE, key: 'maze' } },
  pillars: { geometry: pillars, tall: 0.5, scale: [0.55, 1.3], tints: ['#ffdf9a', '#f2b6b4', '#dcd08c', '#e6b28c', '#d4a4c4', '#b8cc90'], material: { fragment: GRAIN, key: 'coral' } },
  leather: { geometry: leather, tall: 0.42, scale: [0.6, 1.5], tints: ['#fff2c0', '#dfe6b0', '#ecd4a8', '#e0c8d0'], material: { fragment: GRAIN, vertex: SWAY(0.4, 0.035), key: 'leather', translucency: 0.35, normal: 'objectNormal = normal;' } },
} satisfies Record<string, Kind>;
type Name = keyof typeof KINDS;

/** One place in the garden, chosen by depth and by stands: a reef is a patchwork in which each patch has its own kind. */
function choose(x: number, z: number, h: number, r: Rng): Name {
  const stand = clump(x, z, 6.5, 12), other = clump(x, z, 4.2, 31), pick = r();
  if (stand > 0.6) return pick < 0.8 ? 'staghorn' : 'table';
  if (h < -5 && pick < 0.35) return 'table';
  if (other > 0.66) return pick < 0.7 ? 'leather' : 'massive';
  if (stand < 0.36) return pick < 0.6 ? 'pillars' : 'massive';
  return pick < 0.32 ? 'massive' : pick < 0.6 ? 'table' : pick < 0.85 ? 'staghorn' : 'pillars';
}

/** Everything that grows within sight of the boat. Nobody can walk there, so near and far never change. */
export function buildCorals(ctx: BuildContext) {
  const { scene, rng: r, ground, density } = ctx, REACH = 58, NEAR = lerp(9, 15, density), up = V(0, 1, 0), n = V(0, 0, 0), q = new THREE.Quaternion();
  const list = new Map<string, { m: THREE.Matrix4; tint: THREE.Color }[]>();
  const add = (key: string, x: number, y: number, z: number, s: number, tint: string, tilt: number) => {
    n.set(ground(x - 0.4, z) - ground(x + 0.4, z), 0.8, ground(x, z - 0.4) - ground(x, z + 0.4)).normalize().lerp(up, 1 - tilt).normalize();
    q.setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * TAU));
    const m = new THREE.Matrix4().compose(V(x, y, z), q, V(s, s * (0.85 + 0.3 * r()), s));
    if (!list.has(key)) list.set(key, []);
    list.get(key)!.push({ m, tint: C(tint).multiplyScalar(0.82 + 0.36 * r()) });
    return m;
  };
  const put = (name: Name, x: number, z: number, h: number, s: number) => {
    const k = KINDS[name], d = Math.hypot(x, z);
    s = Math.min(s, (-h - 0.28) / k.tall); // nothing breaks the surface
    if (s < 0.3) return;
    add(`${name}/${d < NEAR ? 0 : 1}/${Math.floor(r() * 2)}`, x, h - 0.04 * s, z, s, k.tints[Math.floor((clump(x, z, 3.1, 50) * 0.7 + r() * 0.3) * k.tints.length) % k.tints.length], name === 'table' ? 0.25 : 0.7);
  };
  const step = 0.6 / Math.sqrt(Math.max(density, 0.35)), N = Math.ceil(REACH / step);
  for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
    const x = (i + r()) * step, z = (j + r()) * step, d = Math.hypot(x, z), pick = r(), size = r();
    if (d > REACH || d < 3) continue;
    const cover = reef(x, z);
    if (cover < 0.35 && pick > 0.012) continue;
    const h = ground(x, z);
    if (h < -13 || pick > 0.92 * smoothstep(0.3, 0.6, cover) * smoothstep(0.14, 0.32, clump(x, z, 4.3, 3)) * lerp(1, 0.55, smoothstep(25, REACH, d)) + 0.012) continue;
    const name = choose(x, z, h, r), [a, b] = KINDS[name].scale;
    put(name, x, z, h, lerp(a, b, size ** 2.2) * (1 + 0.35 * smoothstep(18, 45, d)));
  }
  const kinds: Record<string, Kind> = { ...KINDS, shell: { geometry: () => clam('shell'), tall: 0.4, scale: [1, 1], tints: [], material: { fragment: GRAIN, key: 'coral' } }, lips: { geometry: () => clam('lips'), tall: 0.4, scale: [1, 1], tints: [], material: { fragment: SPOTS, key: 'clam' }, roughness: 0.45 }, anemone: { geometry: anemone, tall: 0.2, scale: [1, 1], tints: [], material: { vertex: SWAY(0.16, 0.028), key: 'anemone', translucency: 0.5, normal: 'objectNormal = normal;' } } };
  // Clams lie on the sand at the foot of the heads and in the gaps on top of them.
  const lips = ['#2f7ff0', '#2fc0b0', '#7a5ff0', '#3fd08a', '#3f9ff8'];
  for (const [i, [f, rt, s]] of [[6.6, 2.4, 0.95], [5.6, -3.0, 0.7], [9.2, 5.2, 0.6], [14.2, -1.4, 1.05], [3.4, 9.6, 0.8], [17.4, -3.3, 0.7], [-3.6, 7.2, 0.6], [23, 4, 1.1]].entries()) { const [x, z] = toWorld(f, rt); const a = add('shell/0/0', x, ground(x, z), z, s, '#ffffff', 0.6); list.set('lips/0/0', [...(list.get('lips/0/0') ?? []), { m: a, tint: C(lips[i % lips.length]) }]); }
  for (const [f, rt] of ANEMONES) { const [x, z] = toWorld(f, rt); add('anemone/0/0', x, ground(x, z) + 0.02, z, 1.7, '#ffffff', 0.5); }

  for (const [key, items] of list) {
    const [name, far, seed] = key.split('/'), k = kinds[name];
    const m = new THREE.InstancedMesh(k.geometry(far === '0', 3 + Number(seed) * 7), surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k.roughness ?? 0.85, side: THREE.DoubleSide }), k.material), items.length);
    items.forEach((o, i) => { m.setMatrixAt(i, o.m); m.setColorAt(i, o.tint); });
    m.layers.set(LAYER_REFRACT); m.receiveShadow = true; m.computeBoundingSphere();
    scene.add(m);
  }
}
/** Where the clownfish live: metres ahead and to the right. */
export const ANEMONES: [number, number][] = [[8.6, 3.6], [6.9, -4.6]];
