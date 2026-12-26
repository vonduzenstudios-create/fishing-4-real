import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One geometry from several, with position, normal and uv. Each comes with the transform to bake in. */
export function joinGeometries(parts: { geometry: THREE.BufferGeometry; matrix?: THREE.Matrix4 }[]) {
  return mergeGeometries(parts.map(({ geometry, matrix }) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (matrix) g.applyMatrix4(matrix);
    return g;
  }));
}

/**
 * Draw calls are what small models cost, not triangles. This joins everything below `root` into one mesh per material.
 * Subtrees in `keep` move on their own and stay as they are.
 */
export function mergeStatic(root: THREE.Object3D, keep: THREE.Object3D[] = []) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), found: THREE.Mesh[] = [], byMaterial = new Map<THREE.Material, Map<number, THREE.Mesh[]>>();
  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (keep.includes(c)) continue;
      if ((c as THREE.Mesh).isMesh) found.push(c as THREE.Mesh);
      visit(c);
    }
  };
  visit(root);
  // Parts that show in different views, such as through the water, stay apart too.
  for (const m of found) {
    const material = m.material as THREE.Material, { mask } = m.layers, views = byMaterial.get(material) ?? new Map<number, THREE.Mesh[]>();
    byMaterial.set(material, views); views.set(mask, [...(views.get(mask) ?? []), m]);
  }
  for (const [material, views] of byMaterial) for (const list of views.values()) {
    const mesh = new THREE.Mesh(joinGeometries(list.map((m) => ({ geometry: m.geometry, matrix: inverse.clone().multiply(m.matrixWorld) }))), material);
    mesh.castShadow = list.some((m) => m.castShadow); mesh.receiveShadow = list.some((m) => m.receiveShadow); mesh.layers.mask = list[0].layers.mask;
    root.add(mesh);
  }
  // Kept parts may hang below a mesh or a group that goes away.
  for (const k of keep) root.attach(k);
  for (const m of found) m.removeFromParent();
}
