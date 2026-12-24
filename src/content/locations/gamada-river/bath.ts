import * as THREE from 'three';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { mist } from './mist';
import { stoneLantern } from './shrine';
import { Build, lampPaper, weathered } from './stone';
import { BATH, BATH_AT } from './valley';

/** The open-air hot spring beside the river, as in the villages of this valley: rocks, milky water, a bamboo spout and steam. */
export async function addBath({ scene, rng, ground, loadModel }: BuildContext) {
  const [cx, cz] = BATH_AT, y = BATH.water;
  // Rocks around the rim, taken from the models that lie along the river.
  const models = await Promise.all(['gamada-rock-a', 'gamada-rock-c', 'mossy-rock-c'].map(loadModel)), ring = 15;
  const lists = models.map(() => [] as THREE.Matrix4[]);
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * 6.283 + (rng() - 0.5) * 0.14, r = BATH.radius + 0.24 + rng() * 0.14, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, s = (0.44 + rng() * 0.2) * [1.5, 0.75, 0.8][i % 3];
    lists[i % models.length].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.16, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 0.3, rng() * 6.283, rng() * 0.3)), new THREE.Vector3(s, s * 0.9, s)));
  }
  models.forEach((m, k) => {
    m.updateMatrixWorld(true);
    m.traverse((o) => {
      const src = o as THREE.Mesh;
      if (!src.isMesh) return;
      const mesh = new THREE.InstancedMesh(src.geometry, surface((src.material as THREE.MeshStandardMaterial).clone(), { key: 'bath-rock', fragment: 'diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.02, 0.14, vWP.y - ' + y.toFixed(2) + '));' }), lists[k].length);
      lists[k].forEach((at, i) => mesh.setMatrixAt(i, at.clone().multiply(src.matrixWorld)));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      scene.add(mesh);
    });
  });

  const water = new THREE.Mesh(new THREE.CircleGeometry(BATH.radius + 0.3, 40).rotateX(-Math.PI / 2), surface(new THREE.MeshStandardMaterial({ color: '#7fa9a4', roughness: 0.06, transparent: true, opacity: 0.93 }), {
    shore: false, key: 'bath-water',
    fragment: `{
      float a = texture2D(uNoise2, vWP.xz * 0.5 + uTime * 0.02).r, b = texture2D(uNoise2, vWP.xz * 1.1 - uTime * vec2(0.03, 0.022)).g;
      diffuseColor.rgb *= 0.85 + 0.3 * a;
      normal = normalize(normal + (viewMatrix * vec4(a - 0.5, 0.0, b - 0.5, 0.0)).xyz * 0.16);
    }`,
  }));
  water.position.set(cx, y, cz); water.renderOrder = 8; water.receiveShadow = true;
  scene.add(water);
  scene.add(mist(rng, { count: 28, size: 1.0, rise: 2.0, life: 7, opacity: 0.19, at: (r) => { const a = r() * 6.283, d = Math.sqrt(r()) * BATH.radius * 0.9; return new THREE.Vector3(cx + Math.cos(a) * d, y + 0.12, cz + Math.sin(a) * d); } }));

  // Bamboo spout, lantern and a low fence behind the bath, away from the river.
  const b = new Build(), bamboo = weathered('#9a8a4e', 0.15, 0.5), cord = weathered('#2c241c', 0), stone = weathered('#8d8c86', 0.75);
  const back = new THREE.Vector3(0.719, 0, 0.695), side = new THREE.Vector3(-0.695, 0, 0.719), at = (o: number, l: number, h: number) => new THREE.Vector3(cx, h, cz).addScaledVector(back, o).addScaledVector(side, l);
  const g0 = (o: number, l: number) => { const p = at(o, l, 0); return ground(p.x, p.z); };
  b.bar(bamboo, at(3.1, -0.5, y + 0.86), at(1.35, -0.35, y + 0.52), 0.045, 12);
  for (const l of [-0.68, -0.28]) b.bar(bamboo, at(2.3, l, g0(2.3, l) - 0.1), at(2.3, -0.96 - l, y + 0.95), 0.022, 8);
  const posts = 9, reach = 2.9;
  for (let i = 0; i < posts; i++) {
    const l = -reach + (i / (posts - 1)) * reach * 2, o = 3.35 - 0.05 * l * l;
    b.bar(bamboo, at(o, l, g0(o, l) - 0.2), at(o, l, y + 1.12), 0.032, 10);
    if (i) for (const h of [0.42, 0.72, 1.0]) { const k = -reach + ((i - 1) / (posts - 1)) * reach * 2; b.bar(bamboo, at(3.38 - 0.05 * k * k, k, y + h), at(3.38 - 0.05 * l * l, l, y + h), 0.018, 8); b.bar(cord, at(o - 0.03, l, y + h - 0.03), at(o - 0.03, l, y + h + 0.03), 0.04, 8); }
  }
  const l0 = at(1.9, 2.35, 0); stoneLantern(b, l0.x, ground(l0.x, l0.z) - 0.04, l0.z, 0.95, stone, lampPaper());
  scene.add(b.finish());

  // The thin stream from the spout.
  const pour = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.52, 8, 6, true), surface(new THREE.MeshStandardMaterial({ color: '#e4eff0', roughness: 0.15, transparent: true, opacity: 0.6 }), { shore: false, key: 'pour', vertex: 'transformed.xz *= 1.0 + 0.25 * sin(position.y * 40.0 + uTime * 22.0);' }));
  const p = at(1.28, -0.345, y + 0.25); pour.position.copy(p); pour.renderOrder = 9; scene.add(pour);

  const bucket = await loadModel('wooden-bucket');
  for (const [o, l, turn] of [[-1.2, 2.2, 0.4], [-0.75, 2.5, 2]] as const) {
    const c = bucket.clone(true), q = at(o, l, 0);
    c.position.set(q.x, ground(q.x, q.z) - 0.01, q.z); c.rotation.y = turn; c.scale.setScalar(0.85);
    c.traverse((m) => { const mesh = m as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = mesh.receiveShadow = true; mesh.material = surface((mesh.material as THREE.MeshStandardMaterial).clone(), { key: 'bucket' }); } });
    scene.add(c);
  }
}
