import * as THREE from 'three';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';

/** An Andean condor on the wing, 3 m across: broad flat wings with spread fingers, a short tail, and white on top of the wings. Nose towards -z. */
function condor() {
  const pos: number[] = [], col: number[] = [];
  const black = [0.018, 0.017, 0.018], white = [0.62, 0.62, 0.6];
  const tri = (c: number[], ...p: number[]) => { pos.push(...p); for (let i = 0; i < 3; i++) col.push(...c); };
  const quad = (c: number[], a: number[], b: number[], d: number[], e: number[]) => { tri(c, ...a, ...b, ...d); tri(c, ...b, ...e, ...d); };
  for (const s of [-1, 1]) {
    // Leading and trailing edge from the shoulder outwards, with the wing raised a little to the tip.
    const lead: number[][] = [[0.1, 0, -0.26], [0.5, 0.03, -0.36], [0.95, 0.07, -0.33], [1.12, 0.09, -0.27]], mid = [[0.1, 0, 0.0], [0.5, 0.03, -0.06], [0.95, 0.07, -0.06], [1.12, 0.09, -0.05]], trail = [[0.1, 0, 0.27], [0.5, 0.02, 0.27], [0.95, 0.05, 0.2], [1.12, 0.07, 0.14]];
    for (const row of [lead, mid, trail]) for (const p of row) p[0] *= s;
    for (let i = 0; i < 3; i++) { quad(black, lead[i], lead[i + 1], mid[i], mid[i + 1]); quad(i ? white : black, mid[i], mid[i + 1], trail[i], trail[i + 1]); }
    for (let f = 0; f < 6; f++) {
      const a = -0.42 + f * 0.24, z = -0.24 + f * 0.072, l = 0.42 - 0.02 * Math.abs(f - 1.5) * f, x = 1.1 * s;
      tri(black, x, 0.085, z - 0.036, x, 0.085, z + 0.036, x + s * Math.cos(a) * l, 0.15, z + Math.sin(a) * l);
    }
  }
  const hull = [[0, -0.55], [0.045, -0.5], [0.05, -0.38], [0.12, -0.25], [0.13, 0], [0.09, 0.25], [0.16, 0.62], [0, 0.66]];
  for (let i = 0; i < hull.length - 1; i++) for (const s of [-1, 1]) for (const y of [0.07, -0.08]) {
    const [r0, z0] = hull[i], [r1, z1] = hull[i + 1], flat = i > 4 ? 0.1 : 1, c = i === 2 ? white : i < 2 ? [0.16, 0.07, 0.06] : black;
    quad(c, [0, y * flat, z0], [0, y * flat, z1], [r0 * s, 0, z0], [r1 * s, 0, z1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Two condors that ride the wind along the hill. They hardly ever beat their wings. */
export function condors(ctx: BuildContext) {
  const geometry = condor(), material = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), { key: 'condor', shore: false });
  const birds = [{ x: 95, z: -40, y: 88, r: 70, speed: 11, phase: 0 }, { x: -60, z: 70, y: 130, r: 120, speed: 13, phase: 2.4 }].map((b) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.enable(LAYER_REFLECT);
    ctx.scene.add(mesh);
    return { ...b, mesh };
  });
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  ctx.onUpdate((_dt, time) => {
    for (const b of birds) {
      const a = b.phase + (time * b.speed) / b.r, drift = Math.sin(time * 0.013 + b.phase) * 60;
      b.mesh.position.set(b.x + drift + Math.cos(a) * b.r, b.y + 9 * Math.sin(time * 0.05 + b.phase), b.z + Math.sin(a) * b.r);
      // It flies along the circle, banked into the turn, with small corrections for the gusts.
      e.set(0.03 * Math.sin(time * 0.7 + b.phase), -a - Math.PI, -0.32 - 0.07 * Math.sin(time * 0.43 + b.phase * 2));
      b.mesh.quaternion.setFromEuler(e);
    }
  });
}
