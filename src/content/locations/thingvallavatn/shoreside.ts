import * as THREE from 'three';
import { G, LAYER_REFLECT } from '../../../render/globals';
import { mergeStatic } from '../../../render/merge';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { prop } from '../amazon/props';
import { faering } from '../lofoten/boats';
import { Batch, plain, textured } from '../lofoten/kit';
import { MOSSY } from './look';
import { SPAWN } from './shape';

/** Loaded models keep whole numbers from -1 to 1, which cannot hold a place in the world. */
function asFloats(g: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry(); out.setIndex(g.index);
  for (const n of ['position', 'normal', 'uv']) {
    const a = g.attributes[n], v = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) v[i * a.itemSize + k] = a.getComponent(i, k);
    out.setAttribute(n, new THREE.BufferAttribute(v, a.itemSize));
  }
  return out;
}
/** A cairn, as they mark the old ways over the lava. Flat stones, each laid across the joints below. */
async function cairn(ctx: BuildContext, x: number, z: number, height: number) {
  const names = ['lava-a', 'lava-b', 'lava-d'], models = await Promise.all(names.map((n) => ctx.loadModel(n))), all = new THREE.Group(), r = ctx.rng;
  const material = models.map((g) => { let m!: THREE.MeshStandardMaterial; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; }); return surface(m.clone(), { key: 'cairn', fragment: MOSSY }); });
  const base = ctx.ground(x, z), box = new THREE.Box3(), size = new THREE.Vector3();
  for (let y = 0, k = 0; y < height; k++) {
    const t = y / height, wide = 0.46 * (1 - 0.62 * t), n = t > 0.75 ? 1 : t > 0.4 ? 2 : 4, thick = 0.17 - 0.05 * t;
    for (let i = 0; i < n; i++) {
      const pick = Math.floor(r() * models.length), g = models[pick].clone(true), a = ((i + (k % 2) * 0.5) / n) * 6.283 + r() * 0.3, d = n === 1 ? 0 : wide * 0.55;
      box.setFromObject(g).getSize(size); const s = (n === 1 ? wide * 1.5 : wide * 1.15) / Math.max(size.x, size.z);
      g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = material[pick]; m.geometry = asFloats(m.geometry); } });
      const holder = new THREE.Group(); holder.add(g); holder.scale.set(s, (thick * 1.25) / size.y, s);
      holder.position.set(x + Math.cos(a) * d, base + y - 0.02, z + Math.sin(a) * d); holder.rotation.set((r() - 0.5) * 0.12, r() * 6.283, (r() - 0.5) * 0.12);
      all.add(holder);
    }
    y += thick;
  }
  all.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.layers.enable(LAYER_REFLECT); } });
  all.updateMatrixWorld(true); mergeStatic(all); ctx.scene.add(all);
}

/** A summer cabin on the headland, white with a red iron roof. One light burns in it at night. */
function cabin(ctx: BuildContext) {
  const b = new Batch(ctx.rng), g = new THREE.Group(), x = -165, z = -335, L = 9, W = 6, H = 2.7, R = 2.1;
  b.tone.set('#d9d8d2'); b.box(0, H / 2 - 0.6, 0, W, H + 1.2, L);
  for (const s of [-1, 1]) b.poly(s > 0 ? [[-W / 2, H, L / 2], [W / 2, H, L / 2], [0, H + R, L / 2]] : [[W / 2, H, -L / 2], [-W / 2, H, -L / 2], [0, H + R, -L / 2]], [[0, 0], [1, 0], [0.5, 1]]);
  b.tone.set('#8c2a20'); for (const s of [-1, 1]) b.beam([s * (W / 4 + 0.15), H + R / 2, -L / 2 - 0.35], [s * (W / 4 + 0.15), H + R / 2, L / 2 + 0.35], Math.hypot(W / 2, R) + 0.45, 0.12, [s * R, W / 2, 0]);
  b.tone.set('#cfcdc6'); b.box(0.6, H + R + 0.1, 1.5, 0.6, 1.3, 0.6);
  b.tone.set('#1b2226'); for (const s of [-1, 1]) for (const p of [-2.7, 0, 2.7]) b.box(s * (W / 2 + 0.01), 1.45, p, 0.04, 1.15, 1.2); for (const p of [-1.4, 1.4]) b.box(p, 1.45, L / 2 + 0.01, 1.1, 1.15, 0.04);
  const light = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.85, 0.32), fog: false })); light.position.set(1.4, 1.45, L / 2 + 0.05); g.add(light);
  ctx.onUpdate(() => { light.visible = G.sun.value.y < -0.03; });
  g.add(b.mesh(plain(0.6, { key: 'cabin', shore: false }), { shadow: false })); g.position.set(x, ctx.ground(x, z) + 1.6, z); g.rotation.y = 0.5; ctx.scene.add(g);
}

/** What lies on the shore: a boat on the sand, the bags of the angler, two cairns and the cabin across the bay. */
export async function buildShoreside(ctx: BuildContext) {
  const { ground, scene } = ctx, wood = await textured('rough-timber', { key: 'boat-wood', roughness: 0.8 });
  wood.side = THREE.DoubleSide;
  const b = new Batch(ctx.rng, 0.9); faering(b);
  const boat = b.mesh(wood, { wet: true }), bx = -31, bz = 9.5; boat.position.set(bx, ground(bx, bz) + 0.17, bz); boat.rotation.set(0.05, 0.9, 0.17, 'YXZ'); scene.add(boat);
  const X = SPAWN.x - 2.3, Z = SPAWN.z + 2.6, put = (n: string, dx: number, dz: number, turn: number, up = 0, size = 1) => prop(ctx, n, [X + dx, ground(X + dx, Z + dz) + up, Z + dz], turn, size);
  await Promise.all([put('wood-crate', 0, 0, 1.2, -0.01), put('thermos', 0.22, 0.08, 1.9, 0.45), put('camp-stool', 1.25, 0.45, 0.6), put('wooden-bucket', -0.95, 0.15, 0.2, 0, 0.75)]);
  const lx = X - 0.22, lz = Z - 0.06, ly = ground(X, Z) + 0.45, lantern = await prop(ctx, 'lantern', [lx, ly, lz], 0.4);
  // Glass that is seen from close by must be clear.
  lantern.traverse((o) => { const m = o as THREE.Mesh, k = m.material as THREE.MeshStandardMaterial | undefined; if (m.isMesh && k && k.alphaTest > 0) { m.material = surface(new THREE.MeshStandardMaterial({ color: '#dfe6e6', transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false }), { shore: false, key: 'glass' }); m.castShadow = false; } });
  ctx.lamp(lx, ly + 0.13, lz);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10).scale(0.8, 1.7, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.1) }));
  flame.position.set(lx, ly + 0.115, lz); scene.add(flame);
  await cairn(ctx, 15, 24, 1.35); await cairn(ctx, 61, -12, 1.1);
  cabin(ctx);
}
