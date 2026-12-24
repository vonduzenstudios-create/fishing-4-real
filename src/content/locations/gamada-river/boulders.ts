import * as THREE from 'three';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { CHUTES, FALL, UPPER_FALL, centre, halfWidth, height, level, place } from './valley';

/** The rock of this valley is pale grey, without the warm brown of the scanned stones. */
export const GRANITE = 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.34, 0.5, 0.16))), diffuseColor.rgb, 0.3) * vec3(1.12, 1.17, 1.22);';

/** Put copies of a model at chosen places. */
export async function putStones({ scene, loadModel }: BuildContext, model: string, at: THREE.Matrix4[], key: string, fragment = GRANITE) {
  const m = await loadModel(model);
  m.updateMatrixWorld(true);
  m.traverse((o) => {
    const src = o as THREE.Mesh;
    if (!src.isMesh) return;
    const mesh = new THREE.InstancedMesh(src.geometry, surface((src.material as THREE.MeshStandardMaterial).clone(), { key, fragment }), at.length);
    at.forEach((k, i) => mesh.setMatrixAt(i, k.clone().multiply(src.matrixWorld)));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = 1;
    mesh.layers.enable(3); mesh.layers.enable(4); // seen under water, and mirrored in it
    scene.add(mesh);
  });
}

/** Large stones that make the pool: s, metres from the centre line, size, turn. */
const POOL: [s: number, n: number, size: number, turn: number][] = [
  [-29, 5.6, 1.5, 0.3], [-26, -5.6, 1.35, 2.1], [-22, 6.6, 1.1, 4], [-19, -6.4, 0.8, 1.2], [-13, 6.3, 1.7, 5.2], [-9.5, 4.1, 0.75, 0.6], [-10, -6.9, 0.7, 3.1], [-3, 7.1, 1.25, 2.6],
  [2.5, 5.6, 0.9, 0.2], [6, 7.2, 1.6, 1.4], [11, 3.2, 1.05, 3.9], [14.5, -2.6, 0.85, 0.9], [15.5, 6.2, 1.2, 5.5], [18.5, 0.8, 1.35, 2.2], [20, 4.6, 0.9, 0.5], [21.5, -3.6, 1.15, 4.4], [25, 2.4, 1.0, 1.9],
  [27.5, -1.2, 1.4, 3.3], [30, 4, 1.25, 0.1], [33, -3.4, 1.0, 5], [36, 1.2, 1.5, 2.8], [41, -2, 1.2, 1.1], [44, 3.2, 1.6, 4.1], [50, 0.4, 1.4, 0.4],
];

/** The lowest ground below a stone: on a slope it would otherwise hang over the edge. */
const seat = (x: number, z: number, size: number) => {
  let low = height(x, z);
  for (let a = 0; a < 6.28; a += 0.785) low = Math.min(low, height(x + Math.cos(a) * size * 0.75, z + Math.sin(a) * size * 0.75) + 0.1 * size);
  return low;
};

export async function addBoulders(ctx: BuildContext) {
  const { rng } = ctx, lists = [[], [], []] as THREE.Matrix4[][], fit = [1.9, 0.92, 1.12]; // the scans differ in size
  let count = 0;
  const put = (s: number, off: number, size: number, turn: number, base?: number, tall = 1) => {
    const [x, z] = place(s, centre(s) + off), k = count++ % 3, f = size * fit[k];
    lists[k].push(new THREE.Matrix4().compose(
      new THREE.Vector3(x, (base ?? seat(x, z, size)) - 0.24 * size, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.4, turn, (rng() - 0.5) * 0.4)), new THREE.Vector3(f, f * tall, f)));
  };
  for (const [s, off, size, turn] of POOL) put(s, off, size, turn);
  // The rock steps: stones wedged between the openings, large enough to hide the ground behind them.
  for (const step of [FALL, UPPER_FALL]) {
    const s = step - 1.3, w = halfWidth(s), low = level(step + 1), high = level(step - 1.7), edges = [-w - 1.6, ...CHUTES.flatMap(([c, half]) => [c * w - half, c * w + half]), w + 1.6];
    for (let i = 0; i < edges.length; i += 2) {
      const from = edges[i], to = edges[i + 1], gap = to - from, size = Math.min(1.5, Math.max(0.62, gap / 1.9));
      put(s + 0.35 + rng() * 0.3, (from + to) / 2, size * 1.12, rng() * 6.283, low + (high - low) * 0.42, 1.2);
      put(s + 1.0 + rng() * 0.4, (from + to) / 2 + (rng() - 0.5) * 0.5, size, rng() * 6.283, low + 0.05, 1.1);
      if (gap > 1.8) put(s - 1.1, (from + to) / 2 + (rng() - 0.5) * 0.4, size * 0.85, rng() * 6.283, high - 0.35);
    }
  }
  await Promise.all(['gamada-rock-a', 'gamada-rock-b', 'gamada-rock-c'].map((m, i) => putStones(ctx, m, lists[i], 'river-boulder')));
}
