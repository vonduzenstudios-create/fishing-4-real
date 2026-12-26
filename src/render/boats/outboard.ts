import * as THREE from 'three';
import { paint, pod, V, Yard, type Stock } from './kit';

/** An outboard motor. The origin is where it turns, at the top of the transom, `drop` metres above the water line. */
export class Outboard {
  readonly group = new THREE.Group();
  /** Turns with the steering. */
  readonly swivel = new THREE.Group();
  private prop = new THREE.Group(); private turned = 0;
  /** The hand grip on the tiller, in the axes of the swivel. */
  readonly grip = V(0, 0.2, -0.62);

  constructor(s: Stock, size: number, drop: number, stripe: string, tiller: boolean) {
    const b = new Yard(this.group, s), y = new Yard(this.swivel, s), k = size, low = -drop - 0.3;
    // The bracket that clamps it to the boat.
    for (const x of [-0.09, 0.09]) { b.box(0.022, 0.26 * k, 0.09, s.black, x * k, -0.08 * k, 0.05, 0.006); b.box(0.022, 0.05, 0.16, s.black, x * k, 0.05 * k, -0.01, 0.006); if (tiller) { b.rod(V(x * k, -0.07, -0.02), V(x * k, -0.07, -0.13), 0.009, s.steel); b.rod(V(x * k - 0.035, -0.07, -0.135), V(x * k + 0.035, -0.07, -0.135), 0.008, s.steel); } }
    b.rod(V(-0.11 * k, 0.05 * k, 0.02), V(0.11 * k, 0.05 * k, 0.02), 0.014, s.steel);
    this.group.add(this.swivel);
    const z = 0.14 * k, st = new THREE.Color(stripe);
    const cowl = paint({ color: '#202326', rough: 0.3, coat: 0.8, key: `cowl${stripe}`, pattern: `float band = smoothstep(0.005, 0.0, abs(vL.y - ${(0.27 * k).toFixed(3)} - vL.z * 0.12) - ${(0.028 * k).toFixed(4)}); float thin = smoothstep(0.003, 0.0, abs(vL.y - ${(0.33 * k).toFixed(3)} - vL.z * 0.12) - ${(0.006 * k).toFixed(4)}); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${st.r.toFixed(3)}, ${st.g.toFixed(3)}, ${st.b.toFixed(3)}), band * step(0.02, abs(vL.x))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6), thin * step(0.02, abs(vL.x))); roughnessFactor += 0.12 * n1;` });
    y.put(pod([{ y: 0.05, x: 0.1, z: 0.17, at: z, n: 3 }, { y: 0.08, x: 0.14, z: 0.215, at: z, n: 3.2 }, { y: 0.2, x: 0.158, z: 0.235, at: z, n: 3 }, { y: 0.36, x: 0.152, z: 0.225, at: z - 0.005, n: 2.8 }, { y: 0.47, x: 0.13, z: 0.19, at: z - 0.02, n: 2.6 }, { y: 0.525, x: 0.09, z: 0.13, at: z - 0.035, n: 2.4 }, { y: 0.54, x: 0.002, z: 0.002, at: z - 0.045 }].map((r) => ({ ...r, y: r.y * k, x: r.x * k, z: r.z * k })), 48, 5), cowl);
    y.put(pod([{ y: 0.065, x: 0.145, z: 0.22, at: z, n: 3.2 }, { y: 0.045, x: 0.148, z: 0.222, at: z, n: 3.2 }, { y: 0.0, x: 0.12, z: 0.18, at: z, n: 2.8 }, { y: -0.08, x: 0.075, z: 0.13, at: z, n: 2.4 }, { y: -0.2, x: 0.05, z: 0.105, at: z, n: 2.2 }].map((r) => ({ ...r, y: r.y * k, x: r.x * k, z: r.z * k })), 40, 4), s.black);
    for (const x of [-1, 1]) for (let i = 0; i < 4; i++) y.box(0.006, 0.012 * k, 0.085 * k, s.black, x * 0.146 * k, (0.4 + i * 0.02) * k, z + 0.09 * k - i * 0.006, 0.003, 0, -x * 0.12);
    // The leg, the plate over the propeller, the gear case and the fin.
    y.put(pod([{ y: -0.19 * k, x: 0.05 * k, z: 0.105 * k, at: z }, { y: low * 0.55, x: 0.036 * k, z: 0.1 * k, at: z }, { y: low + 0.13 * k, x: 0.028 * k, z: 0.1 * k, at: z }, { y: low, x: 0.026 * k, z: 0.09 * k, at: z }], 28, 4), s.black);
    y.put(pod([{ y: low + 0.145 * k, x: 0.07 * k, z: 0.17 * k, at: z + 0.05 * k, n: 2.4 }, { y: low + 0.155 * k, x: 0.072 * k, z: 0.175 * k, at: z + 0.05 * k, n: 2.4 }, { y: low + 0.162 * k, x: 0.03 * k, z: 0.12 * k, at: z + 0.03 * k }], 28, 3), s.black);
    y.turned([[0.001, 0.22], [0.022, 0.19], [0.042, 0.11], [0.047, 0], [0.042, -0.11], [0.036, -0.13], [0.001, -0.131]].map(([r, h]) => [r * k, h * k] as [number, number]), s.black, 0, low, z, -Math.PI / 2);
    y.put(pod([{ y: low - 0.02 * k, x: 0.014 * k, z: 0.09 * k, at: z }, { y: low - 0.12 * k, x: 0.009 * k, z: 0.06 * k, at: z + 0.03 * k }, { y: low - 0.18 * k, x: 0.004 * k, z: 0.032 * k, at: z + 0.055 * k }], 16, 4), s.black);
    this.swivel.add(this.prop); this.prop.position.set(0, low, z + 0.17 * k);
    const p = new Yard(this.prop, s); p.turned([[0.034, -0.045], [0.036, 0], [0.03, 0.05], [0.001, 0.052]].map(([r, h]) => [r * k, h * k] as [number, number]), s.black, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      // Blades with a twist, that grows towards the hub.
      const N = 8, M = 6, pos: number[] = [], idx: number[] = [];
      for (const f of [0, 1]) { const o = pos.length / 3; for (let a = 0; a <= N; a++) for (let c = 0; c <= M; c++) { const t = a / N, r = (0.03 + 0.105 * t) * k, w = 0.075 * k * Math.sqrt(Math.max(0.02, 1 - (t * 1.02 - 0.3) ** 2 * 1.9)), q = ((c / M) * 2 - 1) * w, tw = 0.95 - 0.55 * t; pos.push(q * Math.cos(tw), r - q * q * 1.6, q * Math.sin(tw) + (f ? 0.003 : 0) * k); if (a < N && c < M) { const u = o + a * (M + 1) + c, v = u + M + 1; if (f) idx.push(u, u + 1, v, u + 1, v + 1, v); else idx.push(u, v, u + 1, u + 1, v, v + 1); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); p.put(g, tiller ? s.alu : s.steel, 0, 0, 0, 0, 0, (i * Math.PI * 2) / 3);
    }
    p.done();
    if (tiller) {
      const g = this.grip; y.rod(V(0, 0.08 * k, z - 0.18 * k), V(g.x, g.y - 0.012, g.z + 0.12), 0.019, s.black, 0.014); y.rod(V(g.x, g.y - 0.012, g.z + 0.12), V(g.x, g.y + 0.012, g.z - 0.075), 0.0165, s.rubber, 0.0155, 16);
      y.rod(V(-0.02, 0.18 * k, z - 0.21 * k), V(-0.02, 0.18 * k, z - 0.27 * k), 0.012, s.red); y.rod(V(-0.06, 0.18 * k, z - 0.275 * k), V(0.02, 0.18 * k, z - 0.275 * k), 0.009, s.black); // the handle of the pull cord
    }
    y.done([this.prop]); b.done([this.swivel]);
  }
  move(dt: number, rudder: number, power: number, on: boolean) {
    // Steering to the right pushes the stern to the left: the propeller points left behind the boat, seen from above.
    this.swivel.rotation.y += (-rudder * 0.55 - this.swivel.rotation.y) * Math.min(1, dt * 9);
    if (on) this.turned += dt * (8 * (Math.abs(power) > 0.04 ? 1 : 0) + 70 * power); this.prop.rotation.z = this.turned;
  }
}
