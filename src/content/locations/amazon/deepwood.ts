import * as THREE from 'three';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { open } from './shape';

/** How far into the forest one can see before the trunks close up, metres from the open water. */
const DEEP = -27, REACH = 450, CELL = 6;

/**
 * The end of sight in the forest. A real wall of trees would take ten thousand more of them. Instead a dark curtain stands
 * behind the last ones that are drawn, all along the shore, so that no sky shines through at eye level.
 */
export function buildDeepwood(ctx: BuildContext) {
  const pos: number[] = [], nor: number[] = [], n = Math.ceil(REACH / CELL);
  const f = new Map<number, number>(), at = (i: number, j: number) => { const k = i * 4096 + j; let v = f.get(k); if (v === undefined) f.set(k, (v = open(i * CELL, j * CELL) - DEEP)); return v; };
  // The line where the depth is reached, cell by cell (marching triangles).
  for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
    if (Math.hypot(i, j) * CELL > REACH) continue;
    for (const t of [[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]]) {
      const c = t.map(([a, b]) => ({ x: (i + a) * CELL, z: (j + b) * CELL, v: at(i + a, j + b) })), cut: number[][] = [];
      for (let k = 0; k < 3; k++) { const p = c[k], q = c[(k + 1) % 3]; if (p.v > 0 !== q.v > 0) { const s = p.v / (p.v - q.v); cut.push([p.x + (q.x - p.x) * s, p.z + (q.z - p.z) * s]); } }
      if (cut.length < 2) continue;
      const [a, b] = cut, y0 = -4, y1 = 13, light = c.find((q) => q.v > 0)!, d = new THREE.Vector3(light.x - a[0], 0, light.z - a[1]), s = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]);
      const normal = new THREE.Vector3(-s.z, 0, s.x).normalize(); if (normal.dot(d) < 0) normal.negate();
      pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1]);
      for (let k = 0; k < 6; k++) nor.push(normal.x, 0.6, normal.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const m = surface(new THREE.MeshStandardMaterial({ color: '#141a0c', roughness: 1, side: THREE.DoubleSide }), {
    key: 'deepwood',
    fragment: /* glsl */ `{
      float along = dot(vWP.xz, vec2(0.74, 0.67)), leaf = texture2D(uNoise2, vec2(along / 9.0, vWP.y / 7.0)).b, crown = texture2D(uNoise2, vec2(along / 31.0, 0.3)).r;
      if (vWP.y > 6.5 + crown * 7.0 + leaf * 2.5) discard;
      float trunk = smoothstep(0.62, 0.7, texture2D(uNoise2, vec2(along / 5.3, 0.13)).g) * (1.0 - smoothstep(3.0, 7.0, vWP.y + leaf * 3.0));
      diffuseColor.rgb *= mix(0.35, 1.9, leaf * leaf) * mix(0.35, 1.25, smoothstep(0.0, 9.0, vWP.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.036), trunk * 0.8);
    }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'deepwood';
  mesh.renderOrder = 7; mesh.layers.enable(LAYER_REFLECT); // behind the trees, before the sky
  ctx.scene.add(mesh);
}
