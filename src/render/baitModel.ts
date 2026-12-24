import * as THREE from 'three';
import type { BaitDef } from '../content/types';

type Mat = (p: THREE.MeshPhysicalMaterialParameters) => THREE.Material;
const tube = (points: [number, number, number][], r: number, m: THREE.Material) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), points.length * 6, r, 7), m);
const ball = (r: number, m: THREE.Material, y = 0, x = 0, z = 0) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); return o; };
/** A round body along y, from pairs of radius and height. */
const body = (profile: [number, number][], m: THREE.Material, flat = 1) => { const o = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y)), 18), m); o.scale.z = flat; return o; };
/** A thin fin from an outline in the xy plane. */
const fin = (pts: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), m);

/** The outline of a small fish hanging by its nose, `L` long, with an eye and a tail. */
export function littleFish(L: number, color: string, std: Mat, tail = true) {
  const g = new THREE.Group(), skin = std({ color, roughness: 0.3, clearcoat: 1, metalness: 0.35 }), thin = std({ color, roughness: 0.5, side: THREE.DoubleSide });
  g.add(body([[0, 0], [0.05, -0.03], [0.095, -0.14], [0.115, -0.3], [0.1, -0.5], [0.055, -0.72], [0.025, -0.86], [0, -0.88]].map(([r, y]) => [r * L, y * L] as [number, number]), skin, 0.55));
  if (tail) g.add(fin([[0, -0.84 * L], [-0.11 * L, -1.02 * L], [0, -0.95 * L], [0.11 * L, -1.02 * L]], thin));
  g.add(fin([[0.09 * L, -0.34 * L], [0.17 * L, -0.46 * L], [0.07 * L, -0.56 * L]], thin));
  const eye = std({ color: '#0b0b0b', roughness: 0.05, clearcoat: 1 });
  for (const s of [1, -1]) g.add(ball(0.016 * L + 0.0004, eye, -0.13 * L, 0.02 * L, s * 0.046 * L));
  return g;
}

/** Bait on the hook at its real size. It hangs down from the origin. */
export function baitModel(look: BaitDef['look'], size: number, color: string, std: Mat) {
  const g = new THREE.Group(), soft = std({ color, roughness: 0.35, clearcoat: 0.6 }), L = size;
  if (look === 'worm') {
    const n = size > 0.09 ? 4 : 1;
    for (let k = 0; k < n; k++) g.add(tube([0, 1, 2, 3, 4].map((i) => [Math.sin(i * 1.9 + k * 1.6) * 0.008, (-i * 0.8 * L) / (n > 1 ? 7 : 4), Math.cos(i * 1.4 + k * 2.1) * 0.007]), 0.0024, soft));
  } else if (look === 'eggs') {
    const e = std({ color, roughness: 0.15, clearcoat: 1 });
    for (let i = 0; i < 5; i++) g.add(ball(0.0045, e, -0.004 * i, Math.sin(i * 2.4) * 0.005, Math.cos(i * 2.4) * 0.005));
  } else if (look === 'insect') {
    g.add(body([[0, 0.02 * L], [0.12 * L, -0.12 * L], [0.15 * L, -0.4 * L], [0.12 * L, -0.75 * L], [0, -L]], soft));
    const dark = std({ color: '#3a2d1c', roughness: 0.5 });
    g.add(ball(0.13 * L, dark, 0));
    if (size > 0.03) for (const s of [1, -1]) for (let i = 0; i < 3; i++) g.add(tube([[s * 0.1 * L, -(0.2 + i * 0.15) * L, 0], [s * 0.35 * L, -(0.1 + i * 0.22) * L, 0.12 * L], [s * 0.42 * L, -(0.35 + i * 0.27) * L, 0.02 * L]], 0.00045, dark));
  } else if (look === 'fly') {
    const hair = std({ color, roughness: 0.8, side: THREE.DoubleSide }), wing = std({ color: '#c9bfa8', roughness: 0.6, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    g.add(body([[0, 0], [0.06 * L, -0.1 * L], [0.07 * L, -0.4 * L], [0.02 * L, -0.8 * L]], hair), ball(0.07 * L, std({ color: '#1c1916', roughness: 0.2, clearcoat: 1 })));
    for (let i = 0; i < 22; i++) { const a = i * 2.4, h = new THREE.Mesh(new THREE.ConeGeometry(0.0003, (size > 0.05 ? 0.85 : 0.42) * L, 4), hair); h.rotation.set(Math.PI + Math.sin(a) * (size > 0.05 ? 0.14 : 1.1), 0, Math.cos(a) * (size > 0.05 ? 0.14 : 1.1)); h.position.set(-Math.cos(a) * 0.05 * L, -(size > 0.05 ? 0.5 : 0.16) * L, Math.sin(a) * 0.05 * L); g.add(h); }
    if (size <= 0.05) for (const s of [1, -1]) g.add(fin([[0, -0.1 * L], [s * 0.3 * L, -0.55 * L], [s * 0.18 * L, -0.85 * L]], wing));
  } else if (look === 'fish') g.add(littleFish(L, color, std));
  else if (look === 'chunk') {
    // A slab of fish: red flesh, with the skin on one side.
    const s = new THREE.Shape([[-0.2, 0], [0.22, 0.02], [0.26, -0.55], [0.1, -0.98], [-0.2, -0.9]].map(([x, y]) => new THREE.Vector2(x * L, y * L)));
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.1 * L, bevelSize: 0.02 * L, bevelThickness: 0.02 * L, bevelSegments: 2 }), soft));
    const skin = new THREE.Mesh(new THREE.ShapeGeometry(s), std({ color: '#7d8c90', metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide })); skin.position.z = 0.125 * L; g.add(skin);
  } else if (look === 'dough') { const d = ball(0.45 * L, std({ color, roughness: 0.85 }), -0.3 * L); d.scale.set(1, 0.9, 0.95); g.add(d); }
  else {
    // A curled shrimp with legs and feelers.
    const dark = std({ color, roughness: 0.4, clearcoat: 0.5 });
    for (let i = 0; i < 15; i++) { const a = i * 0.15, r = (0.125 - i * 0.0058 + 0.008 * (i % 2)) * L, seg = ball(r, soft, -Math.sin(a) * 0.42 * L, (1 - Math.cos(a)) * 0.42 * L); seg.scale.set(1, 1, 0.68); g.add(seg); }
    const fan = fin([[0.68 * L, -0.34 * L], [0.84 * L, -0.26 * L], [0.88 * L, -0.16 * L], [0.7 * L, -0.24 * L]], std({ color, roughness: 0.4, side: THREE.DoubleSide })); g.add(fan);
    for (const s of [1, -1]) { g.add(tube([[0, 0.08 * L, s * 0.03 * L], [-0.12 * L, 0.4 * L, s * 0.12 * L], [0.1 * L, 0.7 * L, s * 0.2 * L]], 0.0003, dark)); for (let i = 1; i < 5; i++) g.add(tube([[i * 0.05 * L, -i * 0.11 * L, s * 0.05 * L], [i * 0.05 * L + 0.14 * L, -i * 0.09 * L, s * 0.1 * L], [i * 0.05 * L + 0.2 * L, -i * 0.09 * L - 0.06 * L, s * 0.08 * L]], 0.00045, dark)); }
  }
  return g;
}

/** Lead with an eye on top, about as large as its weight says. */
export function sinkerModel(mass: number, std: Mat) {
  const r = Math.cbrt((mass / 11300) * 0.13), g = new THREE.Group();
  g.add(body([[0, 2.6 * r], [0.28 * r, 2.5 * r], [0.75 * r, 1.4 * r], [1.05 * r, 0.2 * r], [0.8 * r, -0.7 * r], [0, -r]], std({ color: '#6b7075', metalness: 0.7, roughness: 0.5 })));
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.3 * r, 0.06 * r, 6, 14), std({ color: '#c8ccd0', metalness: 1, roughness: 0.25 })); eye.position.y = 2.8 * r; g.add(eye);
  return g;
}

/** A soft body with a paddle for a tail, on a lead head. The nose is at +L/2. */
export function softLure(L: number, color: string, std: Mat) {
  const g = new THREE.Group(), rubber = std({ color, roughness: 0.25, clearcoat: 0.8 });
  const fish = littleFish(L * 0.86, color, std, false); fish.position.y = L * 0.5; g.add(fish);
  const paddle = ball(L * 0.06, rubber, -L * 0.42, 0, 0); paddle.scale.set(0.9, 0.35, 0.8); g.add(tube([[0, -L * 0.2, 0], [0, -L * 0.32, 0], [0, -L * 0.42, 0]], L * 0.018, rubber), paddle);
  g.add(ball(L * 0.055, std({ color: '#8d9296', metalness: 0.8, roughness: 0.35 }), L * 0.47));
  return g;
}

/** A plug with a hollow mouth that throws water. The nose is at +L/2. */
export function popperLure(L: number, paint: THREE.Material, std: Mat) {
  const g = new THREE.Group();
  g.add(body([[0, 0.42], [0.07, 0.43], [0.115, 0.5], [0.125, 0.47], [0.12, 0.3], [0.105, 0], [0.08, -0.3], [0.04, -0.46], [0, -0.5]].map(([r, y]) => [r * L, y * L] as [number, number]), paint));
  const eye = std({ color: '#101010', roughness: 0.05, clearcoat: 1 }), white = std({ color: '#f3e9b8', roughness: 0.2, clearcoat: 1 });
  for (const s of [1, -1]) g.add(ball(0.028 * L, white, 0.32 * L, s * 0.1 * L, 0.03 * L), ball(0.017 * L, eye, 0.32 * L, s * 0.12 * L, 0.035 * L));
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.09 * L, 20), std({ color: '#a32a22', roughness: 0.4 })); mouth.rotation.x = -Math.PI / 2; mouth.position.y = 0.455 * L; g.add(mouth);
  return g;
}

/** A hollow rubber frog: a flat body, eyes on top, and legs of loose strands. The nose is at +L/2. */
export function frogLure(L: number, color: string, std: Mat) {
  const g = new THREE.Group(), skin = std({ color, roughness: 0.35, clearcoat: 0.7 }), legs = std({ color, roughness: 0.6 }), eye = std({ color: '#12100a', roughness: 0.05, clearcoat: 1 });
  g.add(body([[0, 0.5], [0.09, 0.46], [0.19, 0.3], [0.23, 0.08], [0.18, -0.12], [0.08, -0.24], [0, -0.26]].map(([r, y]) => [r * L, y * L] as [number, number]), skin, 0.62));
  const belly = ball(0.2 * L, std({ color: '#e6dfb4', roughness: 0.4 }), 0.1 * L, 0, -0.035 * L); belly.scale.set(0.95, 1.4, 0.55); g.add(belly);
  for (const s of [1, -1]) {
    g.add(ball(0.05 * L, skin, 0.33 * L, s * 0.11 * L, 0.09 * L), ball(0.03 * L, eye, 0.345 * L, s * 0.13 * L, 0.115 * L));
    for (let i = 0; i < 7; i++) { const a = i * 0.9; g.add(tube([[s * 0.1 * L, -0.16 * L, 0], [s * (0.2 + 0.02 * i) * L, -0.34 * L, Math.cos(a) * 0.04 * L], [s * (0.13 + 0.035 * i) * L, -(0.6 + 0.05 * (i % 3)) * L, Math.sin(a) * 0.05 * L]], 0.0006, legs)); }
  }
  return g;
}
