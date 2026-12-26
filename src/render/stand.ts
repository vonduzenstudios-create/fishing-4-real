import * as THREE from 'three';
import type { Rest } from '../sim/rest';
import { SLOPE } from '../sim/rest';
import { mergeStatic } from './merge';
import { surface } from './surface';
import type { LineModel, LureModel, RodModel } from './tackleModel';

const DOWN = new THREE.Vector3(0, -1, 0);

/** Two sticks in the ground with a rod on them, and a bite alarm whose light blinks at every touch. */
export class StandModel {
  readonly group = new THREE.Group();
  /** Seconds until the alarm sounds again. */
  private wait = 0; private lit = 0; private lamp: THREE.MeshPhysicalMaterial;
  constructor(readonly rest: Rest, readonly rod: RodModel, readonly lure: LureModel, readonly line: LineModel) {
    const steel = surface(new THREE.MeshPhysicalMaterial({ color: '#8b9296', metalness: 1, roughness: 0.35 })), box = surface(new THREE.MeshPhysicalMaterial({ color: '#16191b', roughness: 0.5 }));
    this.lamp = surface(new THREE.MeshPhysicalMaterial({ color: ['#c8241c', '#2b6fd6', '#d8b21f', '#38a84c'][rest.rig % 4], roughness: 0.25, clearcoat: 1 }));
    this.lamp.emissive.copy(this.lamp.color);
    const fixed = new THREE.Group(), add = (g: THREE.BufferGeometry, m: THREE.Material, y: number, z: number, x = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; fixed.add(o); return o; };
    // Seen from the butt, the rod points along -z. The front stick carries the alarm.
    const run = 0.72, high = Math.tan(SLOPE) * run - 0.03;
    for (const [z, y] of [[-run, high], [0.02, -0.03]]) {
      add(new THREE.CylinderGeometry(0.0055, 0.004, y + 0.72, 8), steel, (y - 0.72) / 2 - 0.02, z);
      add(new THREE.TorusGeometry(0.017, 0.0035, 6, 14, Math.PI), steel, y + 0.012, z).rotation.z = Math.PI;
    }
    add(new THREE.BoxGeometry(0.05, 0.075, 0.028), box, high - 0.05, -run + 0.004);
    mergeStatic(fixed);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), this.lamp); lamp.position.set(0, high - 0.03, -run + 0.02);
    this.group.add(fixed, lamp);
  }
  /** `beep` sounds the alarm. */
  update(dt: number, time: number, light: THREE.Color, eye: THREE.Vector3, exposure: number, ground: (x: number, z: number) => number, beep: (gain: number) => void) {
    const { rest, rod, lure, line } = this, t = rest.tether;
    this.group.position.copy(t.base); this.group.rotation.y = Math.atan2(-t.axis.x, -t.axis.z);
    rod.update(t, DOWN, 0);
    line.update(rod, t.tip, t.pos, t.slack, rest.hooked ? null : rest.hook, ground, light);
    lure.update(t.pos, rest.hook, new THREE.Vector3().subVectors(t.tip, t.pos).normalize(), 0, t.inWater, dt, time, eye, exposure);
    this.wait -= dt; this.lit -= dt;
    if (rest.fish && this.wait <= 0) { this.ring(beep); this.wait = rest.hooked ? (t.slip > 0.05 ? 0.12 : 0.55) : 0.24; }
    this.lamp.emissiveIntensity = this.lit > 0 ? 4 / exposure : 0;
  }
  ring(beep: (gain: number) => void) { this.lit = 0.1; beep(this.rest.fish ? 0.12 : 0.06); }
}
