import * as THREE from 'three';
import { fbm2, lerp, noise2, rng, smoothstep } from '../core/math';
import type { Quality } from '../core/quality';
import type { Hole, IceSheet } from '../sim/ice';
import { LAYER_REFRACT } from './globals';
import { surface } from './surface';
import { patch } from './terrain';

/** Ground that is left out around a hole. A collar of ice chips covers the gap. */
const CUT = 0.16, COLLAR = 0.4;

const collarMaterial = () => surface(new THREE.MeshStandardMaterial({ color: '#eef2f4', roughness: 0.6, vertexColors: true }), {
  shore: false, key: 'collar',
  // Crushed ice: grains of two sizes, each with its own tilt and shade.
  fragmentPars: `vec4 chips(vec2 p) {
    vec2 c = floor(p), best = vec2(0.0); float d1 = 9.0, d2 = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = c + vec2(float(i), float(j)), r = fract(sin(vec2(dot(g, vec2(127.1, 311.7)), dot(g, vec2(269.5, 183.3)))) * 43758.5453);
      float d = distance(g + 0.15 + 0.7 * r, p);
      if (d < d1) { d2 = d1; d1 = d; best = r; } else d2 = min(d2, d);
    }
    return vec4(best - 0.5, fract(best.x * 7.3 + best.y * 3.1), smoothstep(0.0, 0.3, d2 - d1));
  }`,
  fragment: `{
    vec2 q = vWP.xz + vWP.y * vec2(0.6, 0.45); float px = length(fwidth(q));
    q += 0.006 * (texture2D(uNoise2, q / 0.31).rg - 0.5);
    vec4 a = chips(q / 0.0135), b = chips(q / 0.0052 + 3.7);
    float fa = smoothstep(0.012, 0.003, px), fb = smoothstep(0.004, 0.001, px);
    // A few large pieces lie in a mush of small ones.
    float big = step(0.55, a.z);
    vec2 tilt = a.xy * (0.3 + 0.35 * big) * fa + b.xy * (1.0 - 0.7 * big) * fb;
    normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);
    diffuseColor.rgb *= mix(0.93, (0.86 + 0.14 * a.z) * mix(1.0, mix(0.7, 1.0, a.w), big), fa) * mix(0.95, (0.88 + 0.14 * b.z) * mix(1.0, mix(0.82, 1.0, b.w), 1.0 - big), fb);
    roughnessFactor = mix(roughnessFactor, 0.25 + 0.5 * a.z, fa);
  }`,
});

/** Only the inside is drawn: a bent ray goes where the straight one would meet the near wall from behind.
 *  Light comes into the wall through the ice around it: pale at the top, deep blue-green further down. */
const wallMaterial = () => surface(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.16, vertexColors: true }), {
  shore: false, key: 'holeWall',
  fragment: `{
    float a = atan(normal.x, normal.z);
    vec2 q = vec2(vWP.x + vWP.z, vWP.y);
    // Grooves of the auger, and bubbles in the ice.
    float g = sin(vWP.y * 130.0 + (vWP.x - vWP.z) * 9.0) * 0.14 * smoothstep(0.03, 0.008, fwidth(vWP.y)) + (texture2D(uNoise2, q * 3.1).r - 0.5) * 0.8;
    normal = normalize(normal + (viewMatrix * vec4(0.0, g, 0.0, 0.0)).xyz);
    diffuseColor.rgb *= 0.8 + 0.5 * texture2D(uNoise2, q * 1.7).g;
  }`,
  final: `outgoingLight = diffuseColor.rgb * (uSunColor * max(uSunDir.y, 0.0) * 0.34 + reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(1e-3)) * 1.1)
    + reflectedLight.directDiffuse * 0.12 + reflectedLight.indirectSpecular * 0.5;`,
});

/** Everything the holes need: walls, a collar of chips, and the bed of the lake as it is seen through them. */
export class IceKit {
  readonly group = new THREE.Group();
  private collars = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), collarMaterial());
  private walls = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), wallMaterial());

  private spoil: THREE.Mesh;
  private boredAt: { x: number; z: number } | null = null;
  constructor(private ice: IceSheet, bed: (x: number, z: number) => number, q: Quality, private onChange: (holes: Hole[], cut: Hole[]) => void) {
    this.collars.castShadow = this.collars.receiveShadow = true;
    this.walls.layers.enable(LAYER_REFRACT);
    const floor = new THREE.Mesh(patch(190, q.name === 'low' ? 80 : 160, bed), surface(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
      key: 'lakeBed',
      fragment: `{
        vec4 a = texture2D(uNoise2, vWP.xz / 1.3), b = texture2D(uNoise2, vWP.zx / 0.37 + 0.3);
        float stone = smoothstep(0.45, 0.7, a.r * 0.6 + b.g * 0.5);
        diffuseColor.rgb = mix(vec3(0.1, 0.085, 0.06), vec3(0.3, 0.28, 0.24) * (0.5 + b.r), stone);
      }`,
    }));
    floor.layers.set(LAYER_REFRACT);
    this.spoil = new THREE.Mesh(new THREE.BufferGeometry(), this.collars.material); this.spoil.castShadow = this.spoil.receiveShadow = true; this.spoil.matrixAutoUpdate = false; this.spoil.visible = false;
    this.group.add(floor, this.collars, this.walls, this.spoil);
    this.rebuild();
  }

  /** The heap that grows while a hole is made. */
  bore(b: { x: number; z: number; depth: number } | null) {
    this.spoil.visible = !!b;
    if (!b) { this.boredAt = null; return; }
    const { ice } = this, h = { x: b.x, z: b.z, r: ice.def.holeRadius };
    if (this.boredAt?.x !== b.x || this.boredAt.z !== b.z) { this.boredAt = { x: b.x, z: b.z }; this.spoil.geometry.dispose(); this.spoil.geometry = merge([collar(h, ice)]); }
    const t = Math.sqrt(Math.min(b.depth / ice.def.thickness, 1)), wide = lerp(0.35, 1, t), y = ice.surface(b.x, b.z);
    this.spoil.matrix.makeScale(wide, t, wide).setPosition(b.x * (1 - wide), y * (1 - t), b.z * (1 - wide)); this.spoil.matrixWorldNeedsUpdate = true;
  }

  /** Call after a hole was made. */
  rebuild() {
    const { ice } = this, holes = ice.holes;
    this.collars.geometry.dispose(); this.walls.geometry.dispose();
    this.collars.geometry = merge(holes.flatMap((h) => [collar(h, ice), loose(h, ice)]));
    this.walls.geometry = merge(holes.map((h) => wall(h, ice)));
    this.onChange(holes, holes.map((h) => ({ ...h, r: h.r + CUT })));
  }
}

interface Raw { pos: number[]; col: number[]; idx: number[] }
function merge(parts: Raw[]) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const p of parts) { const o = pos.length / 3; for (const v of p.pos) pos.push(v); for (const v of p.col) col.push(v); for (const i of p.idx) idx.push(i + o); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

/** Heaped chips and frozen slush around a hole. */
function collar(h: Hole, ice: IceSheet): Raw {
  const out: Raw = { pos: [], col: [], idx: [] }, A = 72, R = 16;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const a = ((i % A) / A) * Math.PI * 2, t = Math.pow(j / R, 1.2), ragged = 1 + 0.55 * fbm2(Math.cos(a) * 1.9 + h.x, Math.sin(a) * 1.9 + h.z, 4);
    const r = h.r + (j === 0 ? 0 : 0.004) + t * COLLAR * lerp(1, ragged, t), x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r;
    const base = lerp(ice.top, ice.surface(x, z), smoothstep(0.1, 0.55, t));
    const heap = 0.042 * Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.8) * 1.08)) * (0.35 + 1.3 * noise2(Math.cos(a) * 1.8 + h.x * 3, Math.sin(a) * 1.8 + t * 2));
    const lumps = (0.02 * fbm2(x * 21, z * 21, 3) + 0.012 * fbm2(x * 70, z * 70, 2)) * smoothstep(0.02, 0.2, t) * smoothstep(1, 0.75, t);
    out.pos.push(x, base + Math.max(heap, 0) + lumps - 0.03 * smoothstep(0.86, 1, t) - (j === 0 ? 0.012 : 0), z);
    // Soaked near the water, dry and white further out.
    const wet = 1 - smoothstep(0.0, 0.34, t + 0.05 * fbm2(x * 9, z * 9, 2));
    out.col.push(lerp(0.93, 0.5, wet), lerp(0.95, 0.6, wet), lerp(0.96, 0.64, wet));
  }
  grid(out, A, R, false);
  return out;
}
/** Single chips that the auger threw out, thinning away from the hole. */
function loose(h: Hole, ice: IceSheet): Raw {
  const out: Raw = { pos: [], col: [], idx: [] }, r = rng(Math.round(h.x * 97 + h.z * 1301) >>> 0);
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = h.r + 0.12 + COLLAR * (0.35 + 0.95 * Math.pow(r(), 1.6)), size = 0.0025 + 0.0075 * Math.pow(r(), 3);
    const c = [h.x + Math.cos(a) * d, 0, h.z + Math.sin(a) * d], o = out.pos.length / 3, turn = r() * 6.3, tone = 0.8 + 0.18 * r();
    c[1] = ice.surface(c[0], c[2]) + size * 0.3 + (d < h.r + COLLAR * 0.95 ? 0.012 : 0);
    // A squat, lopsided gem of five corners.
    for (const [x, y, z] of [[1, 0.1, 0], [-0.4, 0, 0.8], [-0.6, 0.2, -0.7], [0.1 * r(), 0.7 + 0.5 * r(), 0.1], [0, -0.5, 0]]) {
      const u = x * (0.7 + 0.6 * r()), v = z * (0.7 + 0.6 * r());
      out.pos.push(c[0] + (u * Math.cos(turn) - v * Math.sin(turn)) * size, c[1] + y * size, c[2] + (u * Math.sin(turn) + v * Math.cos(turn)) * size);
      out.col.push(tone, tone * 1.02, tone * 1.03);
    }
    for (const [p, q, s] of [[0, 3, 1], [1, 3, 2], [2, 3, 0]]) out.idx.push(o + p, o + q, o + s);
  }
  return out;
}
function wall(h: Hole, ice: IceSheet): Raw {
  const out: Raw = { pos: [], col: [], idx: [] }, A = 48, R = 14;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
    const a = ((i % A) / A) * Math.PI * 2, t = j / R, y = lerp(ice.top - 0.008, ice.bottom, t), r = h.r * (1 + 0.03 * smoothstep(0.75, 1, t));
    out.pos.push(h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r);
    const d = ice.top - y, f = lerp(1, 0.3, smoothstep(0, 0.8, d));
    out.col.push(lerp(0.5, 0.035, smoothstep(0, 0.35, d)) * f, lerp(0.57, 0.12, smoothstep(0, 0.5, d)) * f, lerp(0.6, 0.145, smoothstep(0, 0.55, d)) * f);
  }
  grid(out, A, R, true);
  return out;
}
function grid(o: Raw, A: number, R: number, flip: boolean) {
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) {
    const a = j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1;
    if (flip) o.idx.push(a, c, b, b, c, d); else o.idx.push(a, b, c, b, d, c);
  }
}
