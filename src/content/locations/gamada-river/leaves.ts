import * as THREE from 'three';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { FALL, bank, centre, flow, halfWidth, height, place, river } from './valley';

const FLOATING = 190, FALLING = 90, REACH = 46;

/** Maple leaves that come down over the water, and leaves that ride the current past the player. */
export async function addLeaves({ scene, rng, loadModel, onUpdate }: BuildContext) {
  let map: THREE.Texture | null = null;
  (await loadModel('leaf-litter')).traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.map) map = m.map; });
  const material = (falling: boolean) => surface(new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: falling ? 0.7 : 0.35 }), {
    shore: false, translucency: falling ? 0.6 : 0.2, key: falling ? 'leaf-air' : 'leaf-water', normal: 'objectNormal = vec3(0.0, 1.0, 0.0);',
    vertexPars: 'attribute vec2 cell;',
    vertex: falling ? `{
      float seed = fract(sin(dot(anchor.xz, vec2(12.9898, 78.233))) * 43758.5453), t = uTime * (0.055 + 0.03 * seed) + seed * 17.0, k = fract(t), turn = uTime * (1.6 + 2.0 * seed) + seed * 40.0;
      vec3 q = position;
      q.yz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * q.yz;
      q.xz = mat2(cos(turn * 0.7), -sin(turn * 0.7), sin(turn * 0.7), cos(turn * 0.7)) * q.xz;
      float drop = 8.0 * k;
      transformed = q * smoothstep(0.0, 0.03, k) + vec3(sin(drop * 1.9 + seed * 30.0) * 0.45 + uWind.x * uWind.z * 0.35 * k, -drop, cos(drop * 1.4 + seed * 50.0) * 0.45 + uWind.y * uWind.z * 0.35 * k);
    }` : '',
  });
  const shape = () => {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, 0.16 * Math.abs(p.getX(i)) + 0.1 * p.getZ(i) ** 2); // curled at the rim
    return g;
  };
  const make = (count: number, falling: boolean) => {
    const g = shape(), cells = new Float32Array(count * 2), m = material(falling), compile = m.onBeforeCompile;
    for (let i = 0; i < count; i++) { cells[i * 2] = Math.floor(rng() * 4) / 4; cells[i * 2 + 1] = Math.floor(rng() * 4) / 4; }
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2));
    // Each leaf shows one of the sixteen pictures.
    m.onBeforeCompile = (s, r) => { compile.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = uv * 0.25 + cell;'); };
    const mesh = new THREE.InstancedMesh(g, m, count);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 3;
    scene.add(mesh);
    return mesh;
  };

  const air = make(FALLING, true), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < FALLING; i++) {
    let x = 0, z = 0;
    for (let k = 0; k < 40; k++) { const s = -34 + rng() * 74; [x, z] = place(s, centre(s) + (rng() - 0.5) * 34); if (Math.abs(bank(x, z).edge) < 7) break; }
    // The shader works in metres, so the instance has no scale.
    air.setMatrixAt(i, M.identity().setPosition(x, Math.max(height(x, z), 0) + 7.95, z));
  }
  air.geometry.scale(0.085, 0.085, 0.085);

  const afloat = make(FLOATING, false), P = new Float32Array(FLOATING * 5); // x, z, turn, spin, size
  const enter = (i: number, anywhere: boolean) => {
    const s = anywhere ? FALL + 4 + rng() * (REACH - FALL - 6) : FALL + 4 + rng() * 14, [x, z] = place(s, centre(s) + (rng() * 1.9 - 0.95) * halfWidth(s));
    P.set([x, z, rng() * 6.283, (rng() - 0.5) * 0.5, 0.06 + rng() * 0.05], i * 5);
  };
  for (let i = 0; i < FLOATING; i++) enter(i, true);
  onUpdate((dt) => {
    const S = new THREE.Vector3(), T = new THREE.Vector3();
    for (let i = 0; i < FLOATING; i++) {
      const k = i * 5, [fx, fz] = flow(P[k], P[k + 1]), x = P[k] + fx * dt, z = P[k + 1] + fz * dt, { t, s } = river(x, z);
      // Leaves that touch the bank stay there for a while.
      if (Math.abs(t) < 0.97) { P[k] = x; P[k + 1] = z; P[k + 2] += (P[k + 3] + (fx - fz) * 0.12) * dt; }
      if (s > REACH || (Math.abs(t) >= 0.97 && rng() < dt * 0.02)) enter(i, false);
      Q.setFromAxisAngle(UP, P[k + 2]);
      afloat.setMatrixAt(i, M.compose(T.set(P[k], 0.018, P[k + 1]), Q, S.setScalar(P[k + 4])));
    }
    afloat.instanceMatrix.needsUpdate = true;
  });
}
