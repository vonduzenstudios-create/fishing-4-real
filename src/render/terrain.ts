import * as THREE from 'three';
import type { LocationDef } from '../content/types';
import type { Quality } from '../core/quality';
import { assetUrl, loadBitmap, loadTextureArray } from './assets';
import { LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { surface } from './surface';
import { fbm2, lerp, smoothstep } from '../core/math';

interface BackdropMeta { extent: number; heightSize: number; scale: number; offset: number; waterElevation: number; credit: string }

/** Real elevation and satellite colour around a location. Files come from tools/build_backdrop.py. */
export class Backdrop {
  private constructor(readonly meta: BackdropMeta, private raw: Uint16Array, readonly color: THREE.Texture, readonly normal: THREE.Texture, private min: number) {}

  static async load(def: LocationDef) {
    const base = `locations/${def.id}/`;
    const [meta, buf, img] = await Promise.all([
      fetch(assetUrl(base + 'backdrop.json')).then((r) => r.json() as Promise<BackdropMeta>),
      fetch(assetUrl(base + 'height.bin')).then((r) => r.arrayBuffer()),
      loadBitmap(base + 'satellite.webp'),
    ]);
    const raw = new Uint16Array(buf), n = meta.heightSize, cell = meta.extent / n;
    const color = new THREE.Texture(img);
    color.flipY = false; color.generateMipmaps = true; color.minFilter = THREE.LinearMipmapLinearFilter; color.anisotropy = 8;
    color.needsUpdate = true;
    const nd = new Uint8Array(n * n * 4);
    const at = (i: number, j: number) => raw[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] * meta.scale;
    const v = new THREE.Vector3();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      v.set(at(i - 1, j) - at(i + 1, j), 2 * cell, at(i, j - 1) - at(i, j + 1)).normalize();
      const k = (j * n + i) * 4;
      nd[k] = v.x * 127.5 + 127.5; nd[k + 1] = v.y * 127.5 + 127.5; nd[k + 2] = v.z * 127.5 + 127.5; nd[k + 3] = 255;
    }
    const normal = new THREE.DataTexture(nd, n, n, THREE.RGBAFormat);
    normal.minFilter = THREE.LinearMipmapLinearFilter; normal.magFilter = THREE.LinearFilter; normal.generateMipmaps = true; normal.needsUpdate = true;
    return new Backdrop(meta, raw, color, normal, def.backdrop?.minHeight ?? 1);
  }

  /** Metres above the water, smoothly interpolated. */
  height(x: number, z: number) {
    const { heightSize: n, extent, scale, offset, waterElevation } = this.meta;
    const u = Math.min(n - 1.001, Math.max(0, (x / extent + 0.5) * n - 0.5)), w = Math.min(n - 1.001, Math.max(0, (z / extent + 0.5) * n - 0.5));
    const i = Math.floor(u), j = Math.floor(w), k = j * n + i, d = this.raw;
    let fx = u - i, fy = w - j;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const h = lerp(lerp(d[k], d[k + 1], fx), lerp(d[k + n], d[k + n + 1], fx), fy);
    return Math.max(h * scale + offset - waterElevation, this.min);
  }
}

export function groundFunction(def: LocationDef, backdrop: Backdrop | null) {
  if (!backdrop || !def.backdrop) return def.height;
  const [a, b] = def.backdrop.blend;
  return (x: number, z: number) => {
    const t = smoothstep(a, b, Math.hypot(x, z));
    return t <= 0 ? def.height(x, z) : t >= 1 ? backdrop.height(x, z) : lerp(def.height(x, z), backdrop.height(x, z), t);
  };
}

/** Square height mesh with a skirt. `hole` sinks the part that a finer mesh covers. */
function patch(size: number, n: number, height: (x: number, z: number) => number, hole = 0, drop = 0) {
  const s = n + 3, pos = new Float32Array(s * s * 3), nor = new Float32Array(s * s * 3), idx: number[] = [];
  const cell = size / n, eps = cell * 0.5;
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    const ii = Math.min(n, Math.max(0, i - 1)), jj = Math.min(n, Math.max(0, j - 1));
    const x = ii * cell - size / 2, z = jj * cell - size / 2, k = (j * s + i) * 3;
    const rim = ii !== i - 1 || jj !== j - 1;
    let y = height(x, z);
    if (hole && Math.max(Math.abs(x), Math.abs(z)) < hole - cell) y -= drop;
    pos[k] = x; pos[k + 1] = rim ? y - cell * 1.5 : y; pos[k + 2] = z;
    const dx = (height(x - eps, z) - height(x + eps, z)) / (2 * eps), dz = (height(x, z - eps) - height(x, z + eps)) / (2 * eps);
    const l = Math.hypot(dx, 1, dz);
    nor[k] = dx / l; nor[k + 1] = 1 / l; nor[k + 2] = dz / l;
    if (i < s - 1 && j < s - 1) { const a = j * s + i; idx.push(a, a + s, a + 1, a + 1, a + s, a + s + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Rings around the origin for the distant land. Cells grow with distance, so outlines stay equally sharp on screen from the
 * nearest hill to the last one. They end at a square of 2 x `half`. With `sea`, cells wholly under water are left out.
 */
function rings(inner: number, half: number, sectors: number, height: (x: number, z: number) => number, sea: boolean) {
  const step = (2 * Math.PI) / sectors, grow = 1 + step * 1.6, radii = [inner * 0.94, inner];
  while (radii[radii.length - 1] < half * Math.SQRT2) radii.push(radii[radii.length - 1] * grow);
  const n = radii.length, pos = new Float32Array(n * sectors * 3), used = new Int32Array(n * sectors).fill(-1), rim = new Uint8Array(n * sectors), idx: number[] = [];
  for (let i = 0; i < n; i++) for (let s = 0; s < sectors; s++) {
    // Rows are offset by half a cell, which avoids long lines of equal diagonals.
    const a = (s + (i % 2) * 0.5) * step, dx = Math.cos(a), dz = Math.sin(a), limit = half / Math.max(Math.abs(dx), Math.abs(dz)), r = Math.min(radii[i], limit);
    const x = dx * r, z = dz * r, k = (i * sectors + s) * 3;
    rim[k / 3] = r === limit ? 1 : 0;
    // The first ring hides under the finer ground, and the next ones rise out of it.
    pos[k] = x; pos[k + 1] = height(x, z) - (i === 0 ? 30 : 0); pos[k + 2] = z;
  }
  const out: number[] = [], id = (v: number) => { if (used[v] < 0) { used[v] = out.length / 3; out.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); } return used[v]; };
  const put = (a: number, b: number, c: number) => { if (!(rim[a] && rim[b] && rim[c]) && (!sea || Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1]) > 0)) idx.push(id(a), id(b), id(c)); };
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sectors; s++) {
    const t = (s + 1) % sectors, a = i * sectors + s, b = i * sectors + t, c = a + sectors, d = b + sectors;
    if (i % 2) { put(a, b, d); put(a, d, c); } else { put(a, b, c); put(b, d, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * The ground around the player: one grid of points and an index list that is rebuilt as the player walks. Tiles further away
 * use every third or eighth point. Without this, thousands of slivers near the horizon cost more than the whole foreground.
 */
class NearGround {
  readonly geometry = new THREE.BufferGeometry();
  private index: THREE.BufferAttribute;
  private last = new THREE.Vector2(1e9, 0);
  constructor(private size: number, private tiles: number, height: (x: number, z: number) => number, private reach: [number, number]) {
    const n = tiles * NearGround.CELLS, s = n + 1, cell = size / n, h = new Float32Array((s + 2) * (s + 2));
    for (let j = 0; j < s + 2; j++) for (let i = 0; i < s + 2; i++) h[j * (s + 2) + i] = height((i - 1) * cell - size / 2, (j - 1) * cell - size / 2);
    // Every point exists twice. The lower copy makes skirts, which hide the gaps between tiles of different detail.
    const pos = new Float32Array(s * s * 6), nor = new Float32Array(s * s * 6);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const k = (j + 1) * (s + 2) + i + 1, dx = (h[k - 1] - h[k + 1]) / (2 * cell), dz = (h[k - s - 2] - h[k + s + 2]) / (2 * cell), l = Math.hypot(dx, 1, dz);
      for (const [o, drop] of [[0, 0], [s * s, 0.4]]) {
        const v = (j * s + i + o) * 3;
        pos[v] = i * cell - size / 2; pos[v + 1] = h[k] - drop; pos[v + 2] = j * cell - size / 2;
        nor[v] = dx / l; nor[v + 1] = 1 / l; nor[v + 2] = dz / l;
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    this.index = new THREE.BufferAttribute(new Uint32Array(tiles * tiles * (16 * 16 * 6 + 16 * 48) + 16 * NearGround.CELLS * NearGround.CELLS * 6), 1).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setIndex(this.index);
    this.geometry.computeBoundingSphere();
    this.update(0, 0);
  }
  static readonly CELLS = 48;

  update(x: number, z: number) {
    if (Math.hypot(x - this.last.x, z - this.last.y) < 2) return;
    this.last.set(x, z);
    const { tiles, size, index } = this, C = NearGround.CELLS, s = tiles * C + 1, low = s * s, out = index.array as Uint32Array, tile = size / tiles;
    let n = 0, fine = 0;
    const put = (a: number, b: number, c: number) => { out[n++] = a; out[n++] = b; out[n++] = c; };
    for (let tj = 0; tj < tiles; tj++) for (let ti = 0; ti < tiles; ti++) {
      const x0 = ti * tile - size / 2, z0 = tj * tile - size / 2;
      const d = Math.hypot(Math.max(x0 - x, x - x0 - tile, 0), Math.max(z0 - z, z - z0 - tile, 0));
      const step = d < this.reach[0] && fine < 14 ? 1 : d < this.reach[1] ? 3 : 8;
      if (step === 1) fine++;
      const at = (i: number, j: number) => (tj * C + j) * s + ti * C + i;
      for (let j = 0; j < C; j += step) for (let i = 0; i < C; i += step) {
        const a = at(i, j), b = at(i + step, j), c = at(i, j + step), e = at(i + step, j + step);
        put(a, c, b); put(b, c, e);
      }
      for (let i = 0; i < C; i += step) for (const [a, b] of [[at(i, 0), at(i + step, 0)], [at(i + step, C), at(i, C)], [at(0, i + step), at(0, i)], [at(C, i), at(C, i + step)]]) { put(a, b, a + low); put(b, b + low, a + low); }
    }
    index.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
  }
}

export const SPLAT_EXTENT = 512;
const SPLAT_N = 1024;
const TEX = 1024;

const NEAR_PARS = /* glsl */ `
uniform highp sampler2DArray uTColor, uTNormal, uTArm;
uniform sampler2D uSplat, uSatellite;
uniform vec4 uLayer[5]; // tint, metres per repeat
uniform float uRough[5];
uniform float uSatExtent;
vec3 gNormal; float gRough, gAo;
// Two samples at unrelated rotations and offsets, chosen by noise, remove the visible repeat.
void layerTex(int i, vec2 p, out vec4 c, out vec3 n, out vec3 arm) {
  float s = uLayer[i].w;
  vec2 uv = p / s;
  float k = texture2D(uNoise2, p / (s * 7.3)).g;
  float l = smoothstep(0.42, 0.58, k);
  vec2 uv2 = mat2(0.7986, 0.6018, -0.6018, 0.7986) * uv + 0.37;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  c = vec4(0.0); n = vec3(0.0); arm = vec3(0.0);
  if (l < 0.999) {
    c += textureGrad(uTColor, vec3(uv, i), dx, dy) * (1.0 - l);
    n += (textureGrad(uTNormal, vec3(uv, i), dx, dy).xyz * 2.0 - 1.0) * (1.0 - l);
    arm += textureGrad(uTArm, vec3(uv, i), dx, dy).rgb * (1.0 - l);
  }
  if (l > 0.001) {
    vec2 ddx = mat2(0.7986, 0.6018, -0.6018, 0.7986) * dx, ddy = mat2(0.7986, 0.6018, -0.6018, 0.7986) * dy;
    vec3 m = textureGrad(uTNormal, vec3(uv2, i), ddx, ddy).xyz * 2.0 - 1.0;
    m.xy = mat2(0.7986, -0.6018, 0.6018, 0.7986) * m.xy;
    c += textureGrad(uTColor, vec3(uv2, i), ddx, ddy) * l;
    n += m * l;
    arm += textureGrad(uTArm, vec3(uv2, i), ddx, ddy).rgb * l;
  }
  c.rgb *= uLayer[i].rgb;
  arm.g = clamp(arm.g * uRough[i], 0.05, 1.0);
}
`;

const NEAR_FRAG = /* glsl */ `{
  vec2 suv = vWP.xz / ${SPLAT_EXTENT.toFixed(1)} + 0.5;
  vec4 sw = texture2D(uSplat, clamp(suv, 0.001, 0.999));
  float w[5];
  w[1] = sw.r; w[2] = sw.g; w[3] = sw.b; w[4] = sw.a;
  w[0] = max(1.0 - sw.r - sw.g - sw.b - sw.a, 0.0);
  vec4 c = vec4(0.0); vec3 n = vec3(0.0), arm = vec3(0.0);
  float total = 0.0;
  float r = max(abs(vWP.x), abs(vWP.z));
  float far = uSatExtent > 0.0 ? smoothstep(150.0, 245.0, r) : 0.0;
  // The two strongest layers are enough. Each costs up to six texture reads.
  int first = 0, second = -1;
  for (int i = 1; i < LAYERS; i++) if (w[i] > w[first]) first = i;
  for (int i = 0; i < LAYERS; i++) if (i != first && w[i] > (second < 0 ? 0.04 : w[second])) second = i;
  for (int pick = 0; pick < 2; pick++) {
    int i = pick == 0 ? first : second;
    if (i < 0 || far > 0.99 || (pick == 1 && uPass > 1.5)) break;
    vec4 ci; vec3 ni, ai;
    layerTex(i, vWP.xz, ci, ni, ai);
    // The brighter, less occluded parts of a texture stand higher, so they win at a border.
    float hgt = ai.r * 0.5 + dot(ci.rgb, vec3(0.6)) * 0.5;
    float k = pow(w[i], 1.5) * exp(hgt * 5.0 * (1.0 - abs(w[i] * 2.0 - 1.0)));
    c += ci * k; n += ni * k; arm += ai * k; total += k;
  }
  if (total > 0.0) { c /= total; n /= total; arm /= total; } else { arm = vec3(1.0, 0.9, 0.0); n = vec3(0.0, 0.0, 1.0); }
  float macro = texture2D(uNoise2, vWP.xz / 43.0).r;
  c.rgb *= mix(0.72, 1.24, macro);
  if (far > 0.0) {
    vec3 sat = texture2D(uSatellite, vWP.xz / uSatExtent + 0.5).rgb * 0.36;
    c.rgb = mix(c.rgb, sat, far);
    n = mix(n, vec3(0.0, 0.0, 1.0), far);
  }
  diffuseColor.rgb = c.rgb;
  roughnessFactor = arm.g;
  gAo = mix(1.0, arm.r, 0.9);
  // Flat projection from above: u is east, v is south.
  vec3 wn = normalize(inverseTransformDirection(normal, viewMatrix));
  vec3 tn = normalize(vec3(n.x, n.y, max(n.z, 0.05)));
  vec3 tx = normalize(vec3(wn.y, -wn.x, 0.0)), tz = normalize(cross(tx, wn));
  tz *= sign(tz.z);
  normal = normalize((viewMatrix * vec4(tx * tn.x - tz * tn.y + wn * tn.z, 0.0)).xyz);
}`;

const FAR_PARS = /* glsl */ `uniform sampler2D uSatellite, uDemNormal; uniform float uSatExtent;`;
const FAR_FRAG = /* glsl */ `{
  vec2 suv = vWP.xz / uSatExtent + 0.5;
  vec3 sat = texture2D(uSatellite, suv).rgb * 0.36;
  vec3 wn = normalize(texture2D(uDemNormal, suv).xyz * 2.0 - 1.0);
  float d = distance(vWP, cameraPosition);
  // Detail below the resolution of the data: tree crowns on dark green, broken rock on bright slopes.
  float forest = smoothstep(0.075, 0.03, dot(sat, vec3(0.333)));
  float steep = 1.0 - wn.y;
  vec2 e = vec2(1.0 / 512.0, 0.0);
  #define CROWN(q) texture2D(uNoise2, (q) / 240.0).a
  #define CLIFF(q) (texture2D(uNoise2, vec2(dot(q, vec2(0.7)) / 900.0, vWP.y / 150.0)).r + 0.5 * texture2D(uNoise2, (q) / 420.0).g)
  float c0 = CROWN(vWP.xz), k0 = CLIFF(vWP.xz);
  vec2 g = vec2(CROWN(vWP.xz + vec2(3.0, 0.0)) - c0, CROWN(vWP.xz + vec2(0.0, 3.0)) - c0) * 1.9 * forest;
  g += vec2(CLIFF(vWP.xz + vec2(9.0, 0.0)) - k0, CLIFF(vWP.xz + vec2(0.0, 9.0)) - k0) * 9.0 * (1.0 - forest) * smoothstep(0.08, 0.45, steep);
  float fade = exp(-d / 16000.0);
  wn = normalize(vec3(wn.x * 1.35, wn.y, wn.z * 1.35)); // the data is smoother than the real rock
  wn = normalize(wn + vec3(-g.x, 0.0, -g.y) * fade);
  sat *= mix(1.0, mix(0.55, 1.4, c0), forest * fade);
  sat *= mix(1.0, mix(0.5, 1.5, texture2D(uNoise2, vec2(dot(vWP.xz, vec2(0.6, -0.5)) / 900.0, vWP.y / 210.0)).g), (1.0 - forest) * smoothstep(0.15, 0.5, steep));
  diffuseColor.rgb = sat;
  roughnessFactor = 0.95;
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`;

export async function buildTerrain(def: LocationDef, height: (x: number, z: number) => number, backdrop: Backdrop | null, q: Quality) {
  const group = new THREE.Group();
  const layers = def.ground.layers;
  const dir = (map: string) => layers.map((l) => `textures/${l.set}/${map}.webp`);
  const [color, normal, arm] = await Promise.all([
    loadTextureArray(dir('color'), TEX, true, q.anisotropy), loadTextureArray(dir('normal'), TEX, false, Math.min(q.anisotropy, 4)), loadTextureArray(dir('arm'), TEX, false, 1),
  ]);

  const splat = new Uint8Array(SPLAT_N * SPLAT_N * 4), cell = SPLAT_EXTENT / SPLAT_N;
  for (let j = 0; j < SPLAT_N; j++) for (let i = 0; i < SPLAT_N; i++) {
    const x = (i + 0.5) * cell - SPLAT_EXTENT / 2, z = (j + 0.5) * cell - SPLAT_EXTENT / 2;
    const h = height(x, z), slope = Math.hypot(height(x + 0.5, z) - h, height(x, z + 0.5) - h) * 2;
    const w = def.ground.weights(x, z, h + fbm2(x * 0.35, z * 0.35, 3) * 0.25, slope), k = (j * SPLAT_N + i) * 4;
    const sum = Math.max(1, w[0] + w[1] + w[2] + w[3]);
    for (let c = 0; c < 4; c++) splat[k + c] = Math.round((w[c] / sum) * 255);
  }
  const splatTex = new THREE.DataTexture(splat, SPLAT_N, SPLAT_N, THREE.RGBAFormat);
  splatTex.minFilter = splatTex.magFilter = THREE.LinearFilter;
  splatTex.needsUpdate = true;

  const pad = <T,>(a: T[], v: T) => { while (a.length < 5) a.push(v); return a; };
  const near = surface(new THREE.MeshStandardMaterial(), {
    key: 'terrain' + layers.length,
    fragmentPars: NEAR_PARS,
    fragment: NEAR_FRAG.replaceAll('LAYERS', String(layers.length)),
    uniforms: {
      uTColor: { value: color }, uTNormal: { value: normal }, uTArm: { value: arm }, uSplat: { value: splatTex },
      uSatellite: { value: backdrop?.color ?? null }, uSatExtent: { value: backdrop?.meta.extent ?? 0 },
      uLayer: { value: pad(layers.map((l) => new THREE.Vector4(...(l.tint ?? [1, 1, 1]), l.scale)), new THREE.Vector4(1, 1, 1, 1)) },
      uRough: { value: pad(layers.map((l) => l.roughness ?? 1), 1) },
    },
  });
  const compile = near.onBeforeCompile;
  near.onBeforeCompile = (s, r) => {
    compile.call(near, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAo; reflectedLight.directDiffuse *= mix(1.0, gAo, 0.35);');
  };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, refract: boolean) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.castShadow = refract;
    if (refract) mesh.layers.enable(LAYER_REFRACT);
    mesh.layers.enable(LAYER_REFLECT);
    mesh.renderOrder = 5 + group.children.length; // near to far, after the plants that hide it
    group.add(mesh);
    return mesh;
  };
  const low = q.name === 'low';
  const ground = new NearGround(128, 8, height, low ? [3, 26] : [7, 40]);
  add(ground.geometry, near, true);
  add(patch(1100, low ? 160 : 240, height, 63, 0.7), near, true).castShadow = false;
  if (backdrop) {
    const far = surface(new THREE.MeshStandardMaterial({ roughness: 1 }), {
      key: 'far', shore: false, fragmentPars: FAR_PARS, fragment: FAR_FRAG,
      uniforms: { uSatellite: { value: backdrop.color }, uDemNormal: { value: backdrop.normal }, uSatExtent: { value: backdrop.meta.extent } },
    });
    add(rings(535, backdrop.meta.extent * 0.49, low ? 400 : 900, height, true), far, false).receiveShadow = false;
  }
  return { group, update: (p: THREE.Vector3) => ground.update(p.x, p.z) };
}
