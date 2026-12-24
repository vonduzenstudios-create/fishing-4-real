import * as THREE from 'three';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import { toWorld } from './shape';

const SPAN = 15.2, WIDTH = 4.6, SPRING = 1.4, CROWN = 7.6, TOP = 9.6;

/** One arch, with half a pier on each side. The long side is x. */
function arch() {
  const s = new THREE.Shape(), r = 6.3, c = SPAN / 2;
  s.moveTo(0, -3); s.lineTo(c - r, -3); s.lineTo(c - r, SPRING);
  for (let i = 1; i < 20; i++) { const a = Math.PI * (1 - i / 20); s.lineTo(c + Math.cos(a) * r, SPRING + Math.sin(a) * (CROWN - SPRING)); }
  s.lineTo(c + r, SPRING); s.lineTo(c + r, -3); s.lineTo(SPAN, -3); s.lineTo(SPAN, TOP); s.lineTo(0, TOP);
  const g = new THREE.ExtrudeGeometry(s, { depth: WIDTH, bevelEnabled: false }).translate(-c, 0, -WIDTH / 2);
  // A cornice below the parapet catches the light and gives the long wall its line.
  return g;
}

/** The old Flagler railway viaduct between Long Key and Conch Key: 180 concrete arches from 1907, out to the horizon. */
export function buildViaduct() {
  const group = new THREE.Group();
  const concrete = surface(new THREE.MeshStandardMaterial({ color: '#b9b2a3', roughness: 0.92 }), {
    key: 'viaduct',
    fragment: `{ float streak = texture2D(uNoise2, vec2((vWP.x + vWP.z) / 9.0, vWP.y / 60.0)).g, patches = texture2D(uNoise2, vWP.xz / 31.0 + vWP.y / 23.0).r;
      diffuseColor.rgb *= mix(0.72, 1.12, patches) * mix(1.0, 0.7, smoothstep(0.5, 0.8, streak) * smoothstep(1.0, 9.0, vWP.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.10, 0.07), (1.0 - smoothstep(0.3, 1.3, vWP.y)) * 0.85); }`,
  });
  const from = toWorld(150, 505), dir = toWorld(0.9925, -0.1222), yaw = Math.atan2(-dir[1], dir[0]), before = 62, count = 190;
  const ribs = new THREE.InstancedMesh(arch(), concrete, count), wall = new THREE.InstancedMesh(new THREE.BoxGeometry(SPAN, 0.35, WIDTH + 0.7).translate(0, TOP + 0.1, 0), concrete, count), rail = new THREE.InstancedMesh(new THREE.BoxGeometry(SPAN, 0.9, 0.25), concrete, count * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const d = (i - before) * SPAN;
    p.set(from[0] + dir[0] * d, 0, from[1] + dir[1] * d);
    m.compose(p, q, one); ribs.setMatrixAt(i, m); wall.setMatrixAt(i, m);
    for (const [k, side] of [-1, 1].entries()) { m.compose(new THREE.Vector3(0, TOP + 0.7, side * (WIDTH / 2 + 0.1)).applyQuaternion(q).add(p), q, one); rail.setMatrixAt(i * 2 + k, m); }
  }
  for (const o of [ribs, wall, rail]) { o.frustumCulled = false; o.layers.enable(LAYER_REFLECT); o.renderOrder = 6; group.add(o); }
  return group;
}
