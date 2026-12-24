import * as THREE from 'three';
import type { BuildContext } from '../../types';
import { Build, lampPaper, weathered } from './stone';
import { SHRINE, place } from './valley';

/** Stone lantern: base, shaft, light box, roof and jewel. `glow` is the paper behind its windows. */
export function stoneLantern(b: Build, x: number, y: number, z: number, size: number, stone: THREE.Material, glow: THREE.Material) {
  const lathe = (p: [r: number, y: number][], sides: number) => { const g = new THREE.LatheGeometry(p.map(([r, h]) => new THREE.Vector2(r * size, h * size)), sides).toNonIndexed(); g.computeVertexNormals(); return g; };
  b.add(stone, lathe([[0, 0], [0.3, 0], [0.3, 0.1], [0.24, 0.14], [0.2, 0.2], [0.11, 0.22]], 6), x, y, z);
  b.add(stone, new THREE.LatheGeometry([[0.1, 0.2], [0.095, 0.45], [0.115, 0.5], [0.095, 0.55], [0.1, 0.86]].map(([r, h]) => new THREE.Vector2(r * size, h * size)), 16), x, y, z);
  b.add(stone, lathe([[0.1, 0.85], [0.2, 0.93], [0.25, 0.97], [0.25, 1.03], [0, 1.03]], 6), x, y, z);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; b.add(stone, new THREE.BoxGeometry(0.05 * size, 0.24 * size, 0.05 * size), x + Math.sin(a) * 0.15 * size, y + 1.15 * size, z + Math.cos(a) * 0.15 * size, [0, a, 0]); }
  b.add(glow, new THREE.CylinderGeometry(0.115 * size, 0.115 * size, 0.23 * size, 6), x, y + 1.15 * size, z);
  b.add(stone, lathe([[0, 1.26], [0.3, 1.27], [0.34, 1.32], [0.33, 1.345], [0.2, 1.4], [0.09, 1.5], [0.05, 1.53]], 6), x, y, z);
  b.add(stone, new THREE.SphereGeometry(0.06 * size, 10, 8).scale(1, 1.25, 1), x, y + 1.58 * size, z);
}

/** A small shrine to the god of the river, with its red gate, among the maples on the far bank. */
export function addShrine({ scene, ground }: BuildContext) {
  const [x, z] = place(SHRINE.s, SHRINE.n - 1.2), y = ground(x, z) - 0.05, b = new Build();
  const red = weathered('#b8301a', 0.12, 0.55), black = weathered('#1d1b1a', 0.2, 0.7), stone = weathered('#8d8c86', 0.8), wood = weathered('#5b4a3a', 0.35), roof = weathered('#4b3f35', 0.95), glow = lampPaper();
  // Built facing +z, then turned towards the river.
  const W = 0.92, H = 2.15;
  for (const s of [-1, 1]) {
    b.bar(red, new THREE.Vector3(s * (W + 0.09), 0.22, 0), new THREE.Vector3(s * W, H, 0), 0.085, 14, 0.075);
    b.bar(black, new THREE.Vector3(s * (W + 0.1), -0.1, 0), new THREE.Vector3(s * (W + 0.09), 0.26, 0), 0.1, 14);
  }
  b.add(red, new THREE.BoxGeometry(W * 2 + 0.62, 0.13, 0.09), 0, H - 0.42, 0);
  b.add(red, new THREE.BoxGeometry(0.1, 0.32, 0.07), 0, H - 0.2, 0);
  // The two upper beams rise towards their ends.
  for (const [m, w, h, d, up] of [[red, W * 2 + 0.72, 0.13, 0.13, H + 0.02], [black, W * 2 + 0.95, 0.09, 0.19, H + 0.13]] as const) {
    const g = new THREE.BoxGeometry(w, h, d, 16), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.13 * Math.abs(p.getX(i) / (w / 2)) ** 2.6);
    g.computeVertexNormals(); b.add(m, g, 0, up, 0);
  }
  // The house of the god.
  b.add(stone, new THREE.BoxGeometry(1.1, 0.5, 0.95), 0, 0.1, -1.75);
  b.add(wood, new THREE.BoxGeometry(0.62, 0.56, 0.5), 0, 0.63, -1.78);
  b.add(black, new THREE.BoxGeometry(0.34, 0.4, 0.02), 0, 0.6, -1.525);
  for (const s of [-1, 1]) {
    b.add(roof, new THREE.BoxGeometry(1.05, 0.05, 0.62, 1, 1, 4), 0, 1.05, -1.78 + s * 0.25, [s * 0.62, 0, 0]);
    b.bar(wood, new THREE.Vector3(s * 0.27, 0.35, -1.42), new THREE.Vector3(s * 0.27, 0.92, -1.42), 0.028, 8);
    stoneLantern(b, s * 1.45, 0, -0.75, 0.82, stone, glow);
  }
  b.bar(roof, new THREE.Vector3(-0.55, 1.23, -1.78), new THREE.Vector3(0.55, 1.23, -1.78), 0.06, 8);
  const g = b.finish();
  g.position.set(x, y, z); g.rotation.y = Math.atan2(0.719, 0.695) + 0.35;
  scene.add(g);
}
