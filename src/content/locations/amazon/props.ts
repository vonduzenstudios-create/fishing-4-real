import * as THREE from 'three';
import type { BuildContext } from '../../types';
import { assetUrl } from '../../../render/assets';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { surface, type SurfaceOptions } from '../../../render/surface';

/** Give a mesh the materials and layers of the world. `wet`: part of it is under water. */
export function settle<T extends THREE.Object3D>(o: T, wet = false, options: SurfaceOptions = {}) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial, leafy = src.alphaTest > 0 || src.transparent;
    const material = src.clone();
    if (leafy) { material.transparent = false; material.alphaTest = 0.4; material.alphaToCoverage = true; material.side = THREE.DoubleSide; }
    m.material = surface(material, { ...options, translucency: leafy ? 0.6 : options.translucency });
    m.castShadow = m.receiveShadow = true;
    m.layers.enable(LAYER_REFLECT);
    if (wet) m.layers.enable(LAYER_REFRACT);
  });
  return o;
}
export async function prop(ctx: BuildContext, name: string, at: [number, number, number], turn = 0, size = 1, wet = false, options?: SurfaceOptions) {
  const g = settle((await ctx.loadModel(name)).clone(true), wet, options);
  g.position.set(...at); g.rotation.y = turn; g.scale.setScalar(size);
  ctx.scene.add(g);
  return g;
}

/** A ground texture set, used on something that is built. */
export async function woodMaterial(set: string, repeat: [number, number], color = '#ffffff') {
  const load = new THREE.TextureLoader(), [map, normalMap] = await Promise.all(['color', 'normal'].map((m) => load.loadAsync(assetUrl(`textures/${set}/${m}.webp`))));
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; }
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, normalMap, color, roughness: 0.86 });
}
