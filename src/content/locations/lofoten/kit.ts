import * as THREE from 'three';
import { assetUrl } from '../../../render/assets';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { surface, type SurfaceOptions } from '../../../render/surface';
import type { Rng } from '../../../core/math';

type V3 = [number, number, number];
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();

/**
 * Collects simple shapes into one mesh. Texture coordinates are in metres, with v along the grain of the wood, and every
 * piece gets its own place in the texture and its own tone, so that no two boards look the same.
 */
export class Batch {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = [];
  /** Where the next shapes go. */
  readonly at = new THREE.Matrix4();
  readonly tone = new THREE.Color(1, 1, 1);
  /** Random spread of the tone, 0..1. */
  vary = 0;
  constructor(private r: Rng, private repeat = 1) {}

  /** Corners run anticlockwise as seen from outside. `uvs` are in metres. */
  poly(corners: V3[], uvs: [number, number][], shift: [number, number] = [0, 0], shade = 1) {
    X.set(...corners[1]).sub(Y.set(...corners[0])); Z.set(...corners[2]).sub(Y);
    const n = X.cross(Z).normalize().clone().transformDirection(this.at), p = corners.map((c) => new THREE.Vector3(...c).applyMatrix4(this.at));
    for (let i = 1; i < corners.length - 1; i++) for (const k of [0, i, i + 1]) {
      this.pos.push(p[k].x, p[k].y, p[k].z); this.nor.push(n.x, n.y, n.z);
      this.uv.push((uvs[k][0] + shift[0]) / this.repeat, (uvs[k][1] + shift[1]) / this.repeat);
      this.col.push(this.tone.r * shade, this.tone.g * shade, this.tone.b * shade);
    }
  }
  private shade() { return 1 + (this.r() - 0.5) * 2 * this.vary; }

  /** A box between two points. `w` is its size across, `h` its size along `up`. */
  beam(a: V3, b: V3, w: number, h: number, up: V3 = [0, 1, 0], strip?: { width: number; count: number }) {
    const l = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), len = l.length(); l.normalize();
    const side = new THREE.Vector3().crossVectors(l, new THREE.Vector3(...up)).normalize(), top = new THREE.Vector3().crossVectors(side, l);
    const c = (s: number, t: number, e: number): V3 => { const o = e ? b : a; return [o[0] + side.x * s * w / 2 + top.x * t * h / 2, o[1] + side.y * s * w / 2 + top.y * t * h / 2, o[2] + side.z * s * w / 2 + top.z * t * h / 2]; };
    const shift: [number, number] = [strip ? Math.floor(this.r() * strip.count) * strip.width + (strip.width - w) / 2 : this.r() * 7, this.r() * 7], k = this.shade();
    const face = (p: V3[], ww: number, ll: number) => this.poly(p, [[0, 0], [ww, 0], [ww, ll], [0, ll]], shift, k);
    face([c(-1, 1, 0), c(1, 1, 0), c(1, 1, 1), c(-1, 1, 1)], w, len);
    face([c(1, -1, 0), c(-1, -1, 0), c(-1, -1, 1), c(1, -1, 1)], w, len);
    face([c(1, 1, 0), c(1, -1, 0), c(1, -1, 1), c(1, 1, 1)], h, len);
    face([c(-1, -1, 0), c(-1, 1, 0), c(-1, 1, 1), c(-1, -1, 1)], h, len);
    face([c(-1, -1, 0), c(1, -1, 0), c(1, 1, 0), c(-1, 1, 0)], w, h);
    face([c(1, -1, 1), c(-1, -1, 1), c(-1, 1, 1), c(1, 1, 1)], w, h);
  }
  /** Upright box from its centre and sizes. The grain runs upwards. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number) { this.beam([x, y - sy / 2, z], [x, y + sy / 2, z], sz, sx, [1, 0, 0]); }

  /** A round pole or rope along points, with a radius for each end. */
  tube(points: V3[], r0: number, r1 = r0, n = 8, cap = true) {
    const p = points.map((q) => new THREE.Vector3(...q)), k = this.shade(), shift = this.r() * 7, rings: V3[][] = [], normals: THREE.Vector3[][] = [];
    const ref = new THREE.Vector3(0.31, 0.2, 0.93), lens = [0];
    p.forEach((q, i) => {
      const t = new THREE.Vector3().subVectors(p[Math.min(i + 1, p.length - 1)], p[Math.max(i - 1, 0)]).normalize();
      const u = new THREE.Vector3().crossVectors(t, Math.abs(t.dot(ref)) > 0.95 ? new THREE.Vector3(1, 0, 0) : ref).normalize(), v = new THREE.Vector3().crossVectors(t, u);
      if (i) lens.push(lens[i - 1] + q.distanceTo(p[i - 1]));
      const r = r0 + (r1 - r0) * (i / (p.length - 1)), ring: V3[] = [], ns: THREE.Vector3[] = [];
      for (let j = 0; j <= n; j++) { const a = (j / n) * Math.PI * 2, d = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)); ring.push([q.x + d.x * r, q.y + d.y * r, q.z + d.z * r]); ns.push(d); }
      rings.push(ring); normals.push(ns);
    });
    for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < n; j++) {
      const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i + 1, j]];
      for (const [a, b] of q) {
        const w = X.set(...rings[a][b]).applyMatrix4(this.at); this.pos.push(w.x, w.y, w.z);
        const m = X.copy(normals[a][b]).transformDirection(this.at); this.nor.push(m.x, m.y, m.z);
        this.uv.push(((b / n) * Math.PI * 2 * r0 + shift) / this.repeat, (lens[a] + shift) / this.repeat);
        this.col.push(this.tone.r * k, this.tone.g * k, this.tone.b * k);
      }
    }
    if (cap) for (const e of [0, p.length - 1]) { const ring = rings[e].slice(0, n), c = e ? ring : [...ring].reverse(); this.poly(c, c.map((_, j) => [Math.cos(j) * r0, Math.sin(j) * r0]), [shift, 0], k * 0.85); }
  }
  /** Any indexed or plain geometry, with its own colours if it has them. */
  add(g: THREE.BufferGeometry) {
    const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position, n = s.attributes.normal, u = s.attributes.uv, c = s.attributes.color;
    for (let i = 0; i < p.count; i++) {
      X.fromBufferAttribute(p, i).applyMatrix4(this.at); this.pos.push(X.x, X.y, X.z);
      X.fromBufferAttribute(n, i).transformDirection(this.at); this.nor.push(X.x, X.y, X.z);
      this.uv.push(u ? u.getX(i) / this.repeat : 0, u ? u.getY(i) / this.repeat : 0);
      this.col.push(this.tone.r * (c ? c.getX(i) : 1), this.tone.g * (c ? c.getY(i) : 1), this.tone.b * (c ? c.getZ(i) : 1));
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, data, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    return g;
  }
  mesh(material: THREE.Material, o: { shadow?: boolean; wet?: boolean } = {}) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = o.shadow !== false; m.receiveShadow = true;
    m.layers.enable(LAYER_REFLECT);
    if (o.wet) m.layers.enable(LAYER_REFRACT);
    return m;
  }
}

const loader = new THREE.TextureLoader();
async function texture(path: string, srgb: boolean) {
  const t = await loader.loadAsync(assetUrl(`textures/${path}.webp`));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** A material from a texture set. Vertex colours tint it. */
export async function textured(set: string, o: SurfaceOptions & { bump?: number; roughness?: number } = {}) {
  const [map, normalMap, roughnessMap] = await Promise.all([texture(`${set}/color`, true), texture(`${set}/normal`, false), texture(`${set}/arm`, false)]);
  return surface(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, normalScale: new THREE.Vector2(o.bump ?? 1, o.bump ?? 1), roughness: o.roughness ?? 1, metalness: 0, vertexColors: true }), o);
}
export const plain = (roughness: number, o: SurfaceOptions = {}, extra: THREE.MeshStandardMaterialParameters = {}) => surface(new THREE.MeshStandardMaterial({ roughness, vertexColors: true, ...extra }), { key: 'plain', ...o });
