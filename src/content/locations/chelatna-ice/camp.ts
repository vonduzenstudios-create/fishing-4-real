import * as THREE from 'three';
import { clamp, lerp, noise2, smoothstep } from '../../../core/math';
import { LAYER_REFLECT } from '../../../render/globals';
import { mergeStatic } from '../../../render/merge';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';

const mat = (color: string, roughness: number, metalness = 0, side: THREE.Side = THREE.FrontSide) => surface(new THREE.MeshStandardMaterial({ color, roughness, metalness, side }), { shore: false });

/** A grid of points as a mesh. */
function sheet(nu: number, nv: number, at: (u: number, v: number) => [number, number, number]) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Quilted cloth over sprung poles: every wall is pushed out in the middle, where the poles cross. */
function shelter() {
  const W = 1.05, H = 2.02, g = new THREE.Group();
  const cloth = (color: string) => surface(new THREE.MeshStandardMaterial({ color, roughness: 0.78, side: THREE.DoubleSide }), {
    shore: false, key: 'cloth',
    // Folds that run from the hub to the corners, and seams in squares.
    fragment: `{
      vec2 q = vec2(vWP.x - vWP.z, vWP.y);
      float fold = texture2D(uNoise2, q / vec2(1.9, 3.1)).r + 0.4 * texture2D(uNoise2, q.yx / 0.83).g;
      normal = normalize(normal + 0.55 * vec3(dFdx(fold), dFdy(fold), 0.0) / max(length(fwidth(q)), 1e-4) * 0.05);
      vec2 s = abs(fract(q / 0.145) - 0.5); float seam = smoothstep(0.5, 0.46, max(s.x, s.y));
      diffuseColor.rgb *= mix(0.72, 1.0, mix(1.0, seam, smoothstep(9.0, 3.0, distance(vWP, cameraPosition)))) * (0.85 + 0.25 * fold);
      float frost = smoothstep(0.5, 0.8, texture2D(uNoise2, (vWP.xz + vWP.y) / 1.3).r * 0.6 + 0.5 * smoothstep(0.7, 0.05, vWP.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.88, 0.9), frost);
    }`,
  });
  const red = cloth('#5e0f0b'), dark = cloth('#1b1d20'), pole = mat('#22262a', 0.4), clear = mat('#0a0f14', 0.06), zip = mat('#0c0d0e', 0.5);
  const bulge = (u: number, v: number) => Math.pow(1 - Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1)), 0.85) * 0.27;
  for (let k = 0; k < 4; k++) {
    const wall = new THREE.Group(); wall.rotation.y = (k * Math.PI) / 2;
    const at = (u: number, v: number, out = 0): [number, number, number] => {
      const t = smoothstep(0, 1, v), w = W * lerp(1.04, 0.9, t), sag = 0.035 * Math.sin(Math.PI * u) * v;
      return [(u * 2 - 1) * w, v * H - sag, w + bulge(u, v) + out];
    };
    wall.add(new THREE.Mesh(sheet(18, 18, (u, v) => at(u, v)), k % 2 ? dark : red));
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { // poles show as welts under the cloth
      const c = new THREE.CatmullRomCurve3([0, 0.35, 0.7, 1].map((t) => new THREE.Vector3(...at(lerp(a, 0.5, t), lerp(b, 0.5, t), 0.004))));
      wall.add(new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.009, 6), k % 2 ? dark : red));
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.03, 16), pole); hub.rotation.x = Math.PI / 2; hub.position.set(...at(0.5, 0.5, 0.012)); wall.add(hub);
    // Windows of clear vinyl, and a door with a zip.
    for (const s of k === 0 ? [0.2] : [0.18, 0.82]) wall.add(new THREE.Mesh(sheet(4, 4, (u, v) => at(s + (u - 0.5) * 0.2, 0.66 + v * 0.13, 0.008)), clear));
    if (k === 0) for (const s of [0.6, 0.94]) wall.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0.02, 0.3, 0.6, 0.86].map((v) => new THREE.Vector3(...at(s, v, 0.004)))), 14, 0.007, 5), zip));
    // A skirt lies on the ice, with snow shovelled on it.
    wall.add(new THREE.Mesh(sheet(14, 2, (u, v) => { const p = at(u, 0); return [p[0] * (1 + 0.24 * v), 0.02 - 0.014 * v, p[2] + 0.25 * v]; }), dark));
    g.add(wall);
  }
  g.add(new THREE.Mesh(sheet(16, 16, (u, v) => { const w = W * 0.9; return [(u * 2 - 1) * w, H - 0.03 + bulge(u, v) * 0.9 + 0.02 * Math.abs((u - 0.5) * (v - 0.5)), (1 - v * 2) * w]; }), red));
  return g;
}

/** Snow that was shovelled onto the skirt of the shelter. */
function bank(r: number) {
  return sheet(96, 6, (u, v) => {
    const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.max(Math.abs(c), Math.abs(s)), e = u === 1 ? 0 : u, lump = noise2(e * 26, v * 2.2);
    const d = lerp(r * Math.pow(k, 0.75) + 0.02, r * Math.pow(k, 0.55) + 0.42 + 0.2 * noise2(e * 17 + 5, 1.5), v);
    return [c * d, Math.sin(Math.PI * clamp(0.22 + v * 0.8)) * (0.1 + 0.16 * lump) - 0.03 * v, s * d];
  });
}

/** A long plastic sled with a turned-up nose, and a tow rope. */
function sled() {
  const g = new THREE.Group(), L = 1.5, W = 0.29;
  const hull = sheet(30, 22, (u, v) => {
    const z = (0.5 - v) * L, s = u * 2 - 1, nose = smoothstep(0.78, 1, v), tail = smoothstep(0.06, 0, v);
    const e = Math.abs(s), flat = Math.sign(s) * W * (e < 0.7 ? e / 0.7 : e < 0.9 ? 1 + 0.12 * ((e - 0.7) / 0.2) : 1.12 + (e - 0.9) * 1.1), side = Math.min(1, Math.max(0, (e - 0.7) / 0.2));
    return [flat * (1 - 0.35 * nose * nose), 0.012 + Math.max(0.17 * side, 0.2 * nose * nose, 0.16 * tail) + 0.008 * Math.cos(s * 14) * (1 - side) * (1 - nose), z];
  });
  g.add(new THREE.Mesh(hull, mat('#2a3036', 0.38, 0, THREE.DoubleSide)));
  const rope = new THREE.CatmullRomCurve3([[-0.17, 0.17, -0.72], [-0.2, 0.02, -0.95], [-0.05, 0.012, -1.35], [0.16, 0.012, -1.42], [0.24, 0.012, -1.1], [0.17, 0.17, -0.72]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(rope, 40, 0.005, 6), mat('#c9a43a', 0.8)));
  return g;
}

const heapSnow = () => surface(new THREE.MeshStandardMaterial({ color: '#eef1f3', roughness: 0.85 }), {
  shore: false, key: 'heap',
  fragment: `{ vec3 a = texture2D(uNoise2, vWP.xz / 0.7).rgb, b = texture2D(uNoise2, vWP.zx / 0.21 + vWP.y).rgb;
    normal = normalize(normal + (viewMatrix * vec4((a.x - 0.5) * 1.2 + (b.x - 0.5) * 0.7, 0.0, (a.y - 0.5) * 1.2 + (b.y - 0.5) * 0.7, 0.0)).xyz); diffuseColor.rgb *= 0.92 + 0.12 * a.z; }`,
});

/** Model files hold whole numbers, and joining meshes needs real ones. */
function floats(src: THREE.BufferGeometry) {
  const g = src.clone();
  for (const [name, a] of Object.entries(g.attributes)) {
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
  return g;
}

/** What one brings along for a day on the ice. */
export async function camp(ctx: BuildContext) {
  const names = ['camp-stool', 'thermos', 'bucket', 'lantern', 'wood-crate', 'hatchet'] as const;
  const loaded = await Promise.all(names.map((n) => ctx.loadModel(n))), model = Object.fromEntries(names.map((n, i) => [n, loaded[i]])) as Record<(typeof names)[number], THREE.Group>;
  const all = new THREE.Group(), done = new Map<THREE.Material, THREE.Material>();
  const put = (o: THREE.Object3D, x: number, z: number, turn = 0, up = 0) => { o.position.set(x, ctx.ground(x, z) + up, z); o.rotation.y = turn; all.add(o); return o; };
  const prop = (n: (typeof names)[number]) => {
    const g = new THREE.Group(), c = model[n].clone(true); g.add(c);
    c.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      if (!done.has(src)) { const k = src.clone(); if (k.transparent) { k.opacity = 0.25; k.roughness = 0.05; k.depthWrite = false; } done.set(src, surface(k, { shore: false, key: `camp-${n}` })); }
      m.material = done.get(src)!; m.geometry = floats(m.geometry);
    });
    return g;
  };
  // Within reach of the first hole.
  put(prop('wood-crate'), -1.55, -1.85, 1.05);
  const lid = 0.45, lamp = put(prop('lantern'), -1.72, -2.1, 0.4, lid);
  put(prop('thermos'), -1.42, -1.68, 2.2, lid);
  put(prop('camp-stool'), -0.95, -0.2, 0.7);
  put(prop('bucket'), 1.35, -1.75, 0.3).scale.setScalar(0.6);
  const s = put(sled(), 2.35, -0.55, -0.45);
  const axe = prop('hatchet'); axe.rotation.set(1.45, 0.3, 0.2); axe.position.set(0.05, 0.06, 0.25); s.add(axe);
  const crate = prop('wood-crate'); crate.scale.setScalar(0.62); crate.position.set(0, 0.02, -0.12); s.add(crate);
  const x = -6.6, z = -9.6, turn = 0.75;
  put(shelter(), x, z, turn, 0.01);
  put(new THREE.Mesh(bank(1.16), heapSnow()), x, z, turn);
  ctx.lamp(lamp.position.x, lamp.position.y + 0.13, lamp.position.z);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10).scale(0.8, 1.7, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.1) }));
  flame.position.set(lamp.position.x, lamp.position.y + 0.115, lamp.position.z);
  ctx.scene.add(flame);
  all.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.layers.enable(LAYER_REFLECT); } });
  mergeStatic(all);
  ctx.scene.add(all);
}
