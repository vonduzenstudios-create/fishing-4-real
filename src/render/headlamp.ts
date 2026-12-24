import * as THREE from 'three';
import { damp, smoothstep } from '../core/math';
import { G } from './globals';

const LIGHT = new THREE.Color(12.6, 12, 10.8);
/** What the eyes close for: the light of the lamp that comes back from the ground, in units of the sky. */
const GLARE = 0.018;

/** The lamp on the head of the player. The shaders of every surface, of the water and of the air add its light: see `headLight` in globals.ts. */
export class Headlamp {
  on = false;
  /** 0 off .. 1 full. */
  power = 0;
  private aim = new THREE.Vector3(0, 0, -1);

  toggle() { this.on = !this.on; return this.on; }

  update(dt: number, eye: THREE.Vector3, look: THREE.Vector3) {
    this.power += ((this.on ? 1 : 0) - this.power) * damp(22, dt);
    if (this.power < 0.004) this.power = 0;
    // It hangs on a strap above the eyes, tilted down a little so that it lights the way.
    const side = new THREE.Vector3(-look.z, 0, look.x).normalize(), up = new THREE.Vector3().crossVectors(side, look);
    this.aim.copy(look).applyAxisAngle(side, -0.045);
    G.uHeadPos.value.copy(eye).addScaledVector(up, 0.09).addScaledVector(look, 0.06);
    G.uHeadDir.value.copy(this.aim).normalize();
    G.uHeadColor.value.copy(LIGHT).multiplyScalar(this.power);
  }
  get glare() { return this.power * GLARE * smoothstep(0.15, -0.1, G.sun.value.y); }
}
