import * as THREE from 'three';
import type { IceSheet } from '../sim/ice';
import { clamp, damp, lerp } from '../core/math';

const UP = new THREE.Vector3(0, 1, 0);
const STAND = 1.66, KNEEL = 0.84;

/**
 * How one holds a short rod on the ice. Close to a hole the tip stays over it while the player looks around, because the
 * hand stays where the line is. Elsewhere the rod is carried like any other.
 */
export class IceStance {
  /** 0 = carried freely, 1 = held over a hole. */
  weight = 0;
  kneeling = false;
  private low = 0;
  private pitch = 0.15;
  private base = new THREE.Vector3();
  private axis = new THREE.Vector3();

  /** How far the head leans forward over the hole when one kneels, in the frame of the body. */
  readonly lean = new THREE.Vector3();
  get eye() { return lerp(STAND, KNEEL, this.low); }

  /** `lift` is the angle of the rod above level. Changes `base` and `axis`, which hold the free pose. */
  update(dt: number, ice: IceSheet, feet: THREE.Vector3, yaw: number, length: number, lift: number, base: THREE.Vector3, axis: THREE.Vector3) {
    this.low += ((this.kneeling ? 1 : 0) - this.low) * damp(6, dt);
    this.pitch += (lift - this.pitch) * damp(13, dt);
    const h = ice.nearest(feet.x, feet.z, 1.9);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const facing = h ? (h.x - feet.x) * fx + (h.z - feet.z) * fz : -1;
    const reach = h ? Math.hypot(h.x - feet.x, h.z - feet.z) : 0, k = h && facing > 0 ? (Math.min(Math.max(reach - 0.13, 0), 1.2) / Math.max(reach, 1e-3)) * this.low : 0;
    this.lean.set(h ? (h.x - feet.x) * k : 0, 0, h ? (h.z - feet.z) * k : 0).applyAxisAngle(UP, -yaw);
    const want = h && facing > -0.25 ? 1 : 0;
    this.weight += (want - this.weight) * damp(want ? 5 : 8, dt);
    if (this.weight < 0.002 || !h) return;
    // The shoulder of the rod arm, seen from the hole, so that turning the head does not move the rod.
    const dx = h.x - feet.x, dz = h.z - feet.z, d = Math.max(Math.hypot(dx, dz), 1e-3), ux = dx / d, uz = dz / d;
    const sx = feet.x - uz * 0.2, sz = feet.z + ux * 0.2;
    const tx = h.x - sx, tz = h.z - sz, far = Math.max(Math.hypot(tx, tz), 1e-3);
    const arm = clamp(far - length * 0.985, 0.1, 0.72), up = Math.max(0, this.pitch - 0.15);
    this.base.set(sx + (tx / far) * arm, feet.y + lerp(1.02, 0.5, this.low) + up * 0.13, sz + (tz / far) * arm);
    this.axis.set((tx / far) * Math.cos(this.pitch), Math.sin(this.pitch), (tz / far) * Math.cos(this.pitch));
    base.lerp(this.base, this.weight); axis.lerp(this.axis, this.weight).normalize();
  }
}
