import * as THREE from 'three';
import { extraUniforms } from './surface';

/** Free the memory of the graphics card that a thing and all its parts use. Pictures drawn by the game itself belong to whoever draws them. */
export function disposeTree(root: THREE.Object3D) {
  const free = (v: unknown) => { const t = v as THREE.Texture | null; if (t?.isTexture && !t.isRenderTargetTexture) t.dispose(); };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.Light).isLight) (o as THREE.InstancedMesh).dispose();
    for (const x of m.material ? [m.material].flat() : []) {
      Object.values(x).forEach(free);
      for (const u of [(x as THREE.ShaderMaterial).uniforms, extraUniforms.get(x)]) if (u) Object.values(u).forEach((e) => free(e?.value));
      x.dispose();
    }
  });
}
