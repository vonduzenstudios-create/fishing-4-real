import * as THREE from 'three';
import { G, LAYER_REFRACT } from '../../../render/globals';
import { assetUrl } from '../../../render/assets';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';

/** Side of the square that the engine gives a bed, and half the side of the elevation data. */
const INNER = 540, OUTER = 2600, EXTENT = 12000;

/**
 * The bed of the lagoon beyond the ground that the engine draws, out to the beaches and round the other islands. Without it, the
 * turquoise would stop half way to the shore. Coarse cells do: from the boat this water is seen at a very flat angle.
 */
export async function buildLagoon(ctx: BuildContext) {
  const map = await new THREE.TextureLoader().loadAsync(assetUrl('locations/great-barrier-reef/satellite.webp'));
  map.flipY = false; map.anisotropy = 8;
  const pos: number[] = [], idx: number[] = [], sectors = 220, ids = new Map<number, number>(), radii = [INNER];
  while (radii[radii.length - 1] < OUTER) radii.push(radii[radii.length - 1] * 1.03);
  const at = (i: number, s: number) => {
    const key = i * sectors + (s % sectors);
    let id = ids.get(key);
    if (id === undefined) {
      const a = (s / sectors) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), k = i === 0 ? INNER / Math.max(Math.abs(dx), Math.abs(dz)) : Math.max(radii[i], INNER / Math.max(Math.abs(dx), Math.abs(dz)));
      ids.set(key, (id = pos.length / 3)); pos.push(dx * k, ctx.ground(dx * k, dz * k), dz * k);
    }
    return id;
  };
  for (let i = 0; i < radii.length - 1; i++) for (let s = 0; s < sectors; s++) {
    const q = [at(i, s), at(i, s + 1), at(i + 1, s), at(i + 1, s + 1)], y = q.map((v) => pos[v * 3 + 1]);
    // Open sea and dry land need no bed.
    if (Math.max(...y) < -17 || Math.min(...y) > 0.3) continue;
    idx.push(q[0], q[1], q[2], q[1], q[3], q[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = surface(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), {
    key: 'lagoon', uniforms: { uBed: { value: map } }, fragmentPars: 'uniform sampler2D uBed;',
    fragment: `{ vec3 c = texture2D(uBed, vWP.xz / ${EXTENT.toFixed(1)} + 0.5).rgb; diffuseColor.rgb = c * c; }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.layers.set(LAYER_REFRACT); mesh.frustumCulled = false;
  ctx.scene.add(mesh);
  G.uCaustics.value = 0.7; // full strength would hide the fish on white sand
}
