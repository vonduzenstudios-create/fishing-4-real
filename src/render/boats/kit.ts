import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LAYER_REFLECT, LAYER_REFRACT } from '../globals';
import { mergeStatic } from '../merge';
import { surface } from '../surface';

/** Tools to build boats. Patterns are painted in the axes of the boat (`vL`), so that they move with it. */

const PARS = 'varying vec3 vL;', LOCAL = 'vL = position;';
const GRAIN = 'float n1 = texture2D(uNoise2, vL.xz * 1.3 + vL.y * 0.9).r, n2 = texture2D(uNoise2, vL.zy * 7.0 + vL.x * 5.0).g, n3 = texture2D(uNoise2, vL.xz * 23.0 + vL.y * 11.0).a;';

export interface Paint { color: string; rough?: number; metal?: number; coat?: number; /** Outside of the hull: wet at the water line, and lit by it. */ wet?: boolean; both?: boolean; pattern?: string; key?: string; glow?: string }
export function paint({ color, rough = 0.5, metal = 0, coat = 0, wet = false, both = false, pattern = '', key = '', glow }: Paint) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.12, side: both ? THREE.DoubleSide : THREE.FrontSide });
  if (glow) { m.emissive.set(glow); m.emissiveIntensity = 1; }
  return surface(m, { shore: wet, key: `boat${key}`, vertexPars: PARS, vertex: LOCAL, fragmentPars: PARS, fragment: `{ ${GRAIN} ${pattern} }` });
}

/** What a yard has in stock. */
export const stock = () => ({
  black: paint({ color: '#15171a', rough: 0.5, key: 'black', pattern: 'diffuseColor.rgb *= 0.85 + 0.35 * n1; roughnessFactor = mix(0.42, 0.7, n2);' }),
  rubber: paint({ color: '#1b1d1e', rough: 0.85, key: 'rubber' }),
  steel: paint({ color: '#cfd3d6', rough: 0.18, metal: 1, key: 'steel', pattern: 'roughnessFactor = mix(0.12, 0.34, n2);' }),
  alu: paint({ color: '#b9bdbf', rough: 0.42, metal: 0.92, key: 'alu', pattern: 'diffuseColor.rgb *= 0.8 + 0.3 * n1; roughnessFactor = mix(0.32, 0.62, n2 * 0.6 + n1 * 0.4);' }),
  foam: paint({ color: '#33383b', rough: 0.95, key: 'foam', pattern: 'float g = smoothstep(0.0016, 0.0004, abs(fract(vL.x / 0.022) - 0.5) * 0.022) * (1.0 - smoothstep(0.002, 0.006, fwidth(vL.x))); diffuseColor.rgb *= (0.8 + 0.4 * n3) * (1.0 - 0.6 * g);' }),
  cloth: paint({ color: '#2a2d30', rough: 0.95, key: 'cloth', pattern: 'float w = sin(vL.x * 2400.0) * sin(vL.y * 2400.0 + vL.z * 2400.0) * (1.0 - smoothstep(0.0004, 0.0012, fwidth(vL.x) + fwidth(vL.z))); diffuseColor.rgb *= 0.85 + 0.3 * n1 + 0.2 * w;' }),
  rope: paint({ color: '#c9bf9f', rough: 0.95, key: 'rope', pattern: 'diffuseColor.rgb *= 0.75 + 0.5 * n3;' }),
  cord: paint({ color: '#22262a', rough: 0.8, key: 'cord' }),
  red: paint({ color: '#a51f18', rough: 0.4, key: 'red', pattern: 'diffuseColor.rgb *= 0.85 + 0.3 * n1;' }),
  white: paint({ color: '#e4e5e0', rough: 0.32, coat: 0.5, key: 'white', pattern: 'diffuseColor.rgb *= 0.93 + 0.1 * n1;' }),
  vinyl: paint({ color: '#d9d5c9', rough: 0.55, key: 'vinyl', pattern: 'diffuseColor.rgb *= 0.9 + 0.14 * n1;' }),
});
export type Stock = ReturnType<typeof stock>;

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Something that is being built. Everything it holds is seen in the water and through it. */
export class Yard {
  constructor(readonly group: THREE.Group, readonly s: Stock) {}
  at(o: THREE.Group) { this.group.add(o); return new Yard(o, this.s); }
  put(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz, 'YXZ'); o.castShadow = o.receiveShadow = true;
    o.layers.enable(LAYER_REFLECT); o.layers.enable(LAYER_REFRACT); this.group.add(o); return o;
  }
  /** Width, height and length of a box with round edges. */
  box(w: number, h: number, l: number, m: THREE.Material, x: number, y: number, z: number, r = 0.012, rx = 0, ry = 0, rz = 0) { return this.put(new RoundedBoxGeometry(w, h, l, 2, Math.min(r, w * 0.49, h * 0.49, l * 0.49)), m, x, y, z, rx, ry, rz); }
  rod(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, r2 = r, sides = 12) {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r, d.length(), sides), o = this.put(g, m);
    o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return o;
  }
  /** A bent tube through points. */
  pipe(pts: THREE.Vector3[], r: number, m: THREE.Material, bend = 0.25, closed = false, steps = pts.length * 6, sides = 10) { return this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', bend), steps, r, sides, closed), m); }
  turned(pts: [r: number, y: number][], m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sides = 24) { return this.put(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), sides), m, x, y, z, rx, ry, rz); }
  /** A cleat to tie a rope to. */
  cleat(x: number, y: number, z: number, m: THREE.Material, turn = 0, size = 1) {
    const c = Math.cos(turn), s = Math.sin(turn), p = (a: number, h: number) => V(x + a * s * size, y + h * size, z + a * c * size);
    this.pipe([p(-0.075, 0.032), p(-0.04, 0.03), p(0.04, 0.03), p(0.075, 0.032)], 0.0085 * size, m); for (const a of [-0.025, 0.025]) this.rod(p(a, 0), p(a, 0.03), 0.009 * size, m, 0.007 * size);
  }
  /** A tube that holds the butt of a rod. */
  holder(x: number, y: number, z: number, axis: THREE.Vector3, m: THREE.Material, long = 0.24) {
    const a = axis.clone().normalize(), p = V(x, y, z), g = new THREE.CylinderGeometry(0.024, 0.021, long, 18, 1, true), o = this.put(g, m); (o.material as THREE.Material).side = THREE.DoubleSide;
    o.position.copy(p).addScaledVector(a, -long / 2); o.quaternion.setFromUnitVectors(V(0, 1, 0), a);
    const ring = this.put(new THREE.TorusGeometry(0.0245, 0.0045, 8, 20), m); ring.position.copy(p); ring.quaternion.setFromUnitVectors(V(0, 0, 1), a);
  }
  /**
   * Join the parts. With `hull`, only what reaches below the water line is drawn in the view through the water. Everything else
   * would hide the bed there from someone who looks over the rim.
   */
  done(keep: THREE.Object3D[] = [], hull = false) {
    if (hull) { this.group.updateMatrixWorld(true); this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && new THREE.Box3().setFromObject(o).min.y > -0.05) o.layers.disable(LAYER_REFRACT); }); }
    mergeStatic(this.group, keep);
  }
}

/** A smooth body through rounded rectangles, one above the other. n = 2 is an ellipse, more is boxier. */
export function pod(rings: { y: number; x: number; z: number; at?: number; n?: number }[], around = 36, steps = 5) {
  const pos: number[] = [], idx: number[] = [], rows = (rings.length - 1) * steps;
  const curve = (f: (r: (typeof rings)[number]) => number, t: number) => {
    const i = Math.min(rings.length - 2, Math.floor(t)), u = t - i, p = (k: number) => f(rings[Math.min(rings.length - 1, Math.max(0, k))]), [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  };
  for (let j = 0; j <= rows; j++) {
    const t = j / steps, y = curve((r) => r.y, t), rx = Math.max(0.0005, curve((r) => r.x, t)), rz = Math.max(0.0005, curve((r) => r.z, t)), cz = curve((r) => r.at ?? 0, t), n = curve((r) => r.n ?? 2, t);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / n;
      pos.push(Math.sign(s) * Math.abs(s) ** e * rx, y, cz + Math.sign(c) * Math.abs(c) ** e * rz);
      if (j < rows && i < around) { const k = j * (around + 1) + i; idx.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // The seam exists twice and must not show.
  const nn = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3(), u = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) { const a = j * (around + 1), b = a + around; v.fromBufferAttribute(nn, a).add(u.fromBufferAttribute(nn, b)).normalize(); nn.setXYZ(a, v.x, v.y, v.z); nn.setXYZ(b, v.x, v.y, v.z); }
  // Rings that run downwards would turn it inside out.
  if (rings[rings.length - 1].y < rings[0].y) { const x = g.index!; for (let i = 0; i < x.count; i += 3) { const b = x.getX(i + 1); x.setX(i + 1, x.getX(i + 2)); x.setX(i + 2, b); } for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i)); }
  return g;
}

export type Point = [x: number, y: number];
/**
 * A skin over ribs. `rib(k)` gives the right side of a cross section, from the keel to the edge, at a share `k` of the way
 * from the stern (-1) to the bow (1). A point that comes twice makes a sharp crease.
 */
export function skin(half: number, rib: (k: number) => Point[], o: { rows?: number; from?: number; to?: number; inside?: boolean; stern?: boolean } = {}) {
  const { rows = 72, from = -1, to = 1, inside = false, stern = false } = o, pos: number[] = [], idx: number[] = [], M = rib(0).length;
  // Closer ribs towards the ends, where the lines bend most.
  const ks = Array.from({ length: rows + 1 }, (_, i) => { const t = (i / rows) * 2 - 1, e = Math.sin((t * Math.PI) / 2) * 0.55 + t * 0.45; return from + ((e + 1) / 2) * (to - from); });
  for (const side of [1, -1]) {
    const first = pos.length / 3;
    for (const k of ks) for (const [x, y] of rib(k)) pos.push(side * x, y, -k * half);
    for (let i = 0; i < rows; i++) for (let j = 0; j < M - 1; j++) {
      const [ax, ay] = rib(0)[j], [bx, by] = rib(0)[j + 1]; if (ax === bx && ay === by) continue;
      const p = first + i * M + j, q = p + M; if ((side > 0) !== inside) idx.push(p, q, p + 1, p + 1, q, q + 1); else idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  if (stern) {
    const pts = rib(from), at = pos.length / 3; pos.push(0, pts[M - 1][1], -from * half);
    const ring = [...pts.slice().reverse().map(([x, y]) => [-x, y]), ...pts]; for (const [x, y] of ring) pos.push(x, y, -from * half);
    for (let i = 0; i < ring.length - 1; i++) if (inside) idx.push(at, at + 2 + i, at + 1 + i); else idx.push(at, at + 1 + i, at + 2 + i);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // Both halves meet along the keel. Without this there would be a crease.
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) if (Math.abs(pos[i * 3]) < 1e-5 && Math.abs(n.getY(i)) > 0.3) { const y = n.getY(i), z = n.getZ(i), l = Math.hypot(y, z); n.setXYZ(i, 0, y / l, z / l); }
  return g;
}

/** A deck that is drawn as heights over a grid, so that wells can be pressed into it. */
export function deckSheet(half: number, edge: (k: number) => number, height: (x: number, z: number, k: number) => number, o: { rows?: number; cols?: number; from?: number; to?: number } = {}) {
  const { rows = 130, cols = 44, from = -1, to = 1 } = o, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const k = from + (i / rows) * (to - from), b = edge(k), z = -k * half;
    for (let j = 0; j <= cols; j++) { const x = ((j / cols) * 2 - 1) * b; pos.push(x, height(x, z, k), z); if (i < rows && j < cols) { const p = i * (cols + 1) + j, q = p + cols + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** 1 inside a range, with soft walls. */
export const well = (v: number, a: number, b: number, s = 0.022) => { const f = (e: number) => { const t = Math.min(1, Math.max(0, (v - e + s) / (2 * s))); return t * t * (3 - 2 * t); }; return f(a) * (1 - f(b)); };

/** A sheet over the opening of a hull, from rim to rim. Drawn into the depth only, just before the water, it keeps the water out of the boat. */
export function lid(half: number, edge: (k: number) => number, rim: (k: number) => number, from = -1, to = 1) {
  const m = new THREE.Mesh(deckSheet(half, edge, (_x, _z, k) => rim(k), { from, to, rows: 40, cols: 1 }), new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })), g = new THREE.Group();
  m.renderOrder = -30; g.add(m); g.name = 'lid'; // a group of its own, so that it comes after the boat and before the water
  return g;
}
/** Things that can be inside a boat have to be drawn before its lid. Groups count for all that is in them. */
export const beforeLids = (o: THREE.Object3D) => o.traverse((c) => { if ((c as THREE.Group).isGroup && c.name !== 'lid') c.renderOrder = -1; });
/** A line of points along one side of a hull, and back along the other. It stays open at the stern. */
export const around = (line: THREE.Vector3[]) => [...line, ...line.slice().reverse().map((p) => V(-p.x, p.y, p.z))];
/** Half the width of a rib at a height. */
export function across(rib: Point[], h: number) {
  let x = 0;
  for (let i = 1; i < rib.length; i++) { const [ax, ay] = rib[i - 1], [bx, by] = rib[i]; if (h >= Math.min(ay, by) && h <= Math.max(ay, by) && Math.abs(by - ay) > 1e-6) x = ax + ((h - ay) / (by - ay)) * (bx - ax); }
  return h > rib[rib.length - 1][1] ? rib[rib.length - 1][0] : x;
}
