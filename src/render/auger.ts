import * as THREE from 'three';
import { mergeStatic } from './merge';
import { LAYER_REFLECT } from './globals';
import { surface } from './surface';

const REACH = 1.3, FLIGHT = 1.02;

/** Power auger. The origin is the tip of the screw, +y runs up the shaft, and the handles lie along x. */
export class AugerModel {
  readonly group = new THREE.Group();
  private screw = new THREE.Group();
  /** Where the hands go: thumb side towards the motor. */
  readonly grips = [new THREE.Vector3(0.255, REACH + 0.02, 0.05), new THREE.Vector3(-0.255, REACH + 0.02, 0.05)];
  constructor(radius: number) {
    const mat = (color: string, roughness: number, metalness = 0) => surface(new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide }), { shore: false });
    const steel = mat('#aab0b4', 0.35, 1), red = mat('#a81f16', 0.4), black = mat('#141618', 0.6), paint = mat('#c9ccc8', 0.45);
    const bar = (a: number[], b: number[], r: number, m: THREE.Material, to: THREE.Group, sides = 14) => {
      const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length(), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, sides), m);
      o.position.copy(p).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); to.add(o);
    };
    bar([0, 0.03, 0], [0, REACH - 0.1, 0], 0.017, paint, this.screw);
    this.screw.add(new THREE.Mesh(flight(radius * 0.95), paint));
    // Two blades at the tip.
    for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.8, 0.004, 0.045), steel); b.position.set(s * radius * 0.52, 0.012, 0); b.rotation.x = 0.5 * s; this.screw.add(b); }
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 1, 1, 1), m); o.position.set(x, REACH + y, z); this.group.add(o); };
    const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.09, 8, 22), red); head.position.y = REACH + 0.09; this.group.add(head);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.09, 22), black); base.position.y = REACH - 0.06; this.group.add(base);
    box(0.105, 0.085, 0.07, 0, 0.1, -0.085, black); box(0.07, 0.05, 0.03, 0, 0.1, -0.125, red);
    for (let i = 0; i < 5; i++) box(0.09, 0.004, 0.165, 0, 0.065 + i * 0.016, 0, black);
    for (const s of [1, -1]) {
      bar([s * 0.05, REACH, 0], [s * 0.18, REACH + 0.005, 0.05], 0.012, black, this.group);
      bar([s * 0.18, REACH + 0.005, 0.05], [s * 0.34, REACH + 0.035, 0.05], 0.0145, black, this.group);
      bar([s * 0.05, REACH, 0], [s * 0.18, REACH + 0.005, 0.05], 0.013, steel, this.group);
    }
    this.group.add(this.screw);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.layers.enable(LAYER_REFLECT); } });
    mergeStatic(this.screw); mergeStatic(this.group, [this.screw]);
  }
  turn(angle: number) { this.screw.rotation.y = angle; }
}

/** The spiral blade. */
function flight(r: number) {
  const N = 150, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = t * Math.PI * 2 * 7.2, y = 0.02 + t * FLIGHT;
    pos.push(Math.cos(a) * 0.017, y, -Math.sin(a) * 0.017, Math.cos(a) * r, y - 0.012, -Math.sin(a) * r);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
