import * as THREE from 'three';
import { LAYER_REFLECT } from './globals';
import { surface } from './surface';

const MAX = 260;
/** Drops thrown up by a lure or a jumping fish. */
export class SplashDrops {
  readonly mesh: THREE.InstancedMesh;
  private p = Array.from({ length: MAX }, () => ({ x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, s: 0 }));
  private next = 0; private m = new THREE.Matrix4(); private live = 0;
  constructor(private onFall: (x: number, z: number, s: number) => void) {
    const mat = surface(new THREE.MeshPhysicalMaterial({ color: '#dfeaf0', roughness: 0.05, transparent: true, opacity: 0.55, clearcoat: 1 }), { shore: false, key: 'drop' });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), mat, MAX);
    this.mesh.frustumCulled = false; this.mesh.layers.enable(LAYER_REFLECT); this.mesh.visible = false;
  }
  burst(x: number, z: number, strength: number) {
    const n = Math.round(14 + strength * 90);
    for (let i = 0; i < n; i++) {
      const d = this.p[this.next++ % MAX], a = Math.random() * 6.283, up = Math.random(), sp = (0.4 + strength * 1.6) * Math.random();
      d.x = x; d.y = 0.01; d.z = z; d.vx = Math.cos(a) * sp; d.vz = Math.sin(a) * sp; d.vy = 0.8 + up * (1 + strength * 3.4); d.s = 0.0015 + Math.random() ** 3 * (0.004 + strength * 0.009);
    }
    this.live = 1.6; this.mesh.visible = true;
  }
  /** Water that runs off something wet. `spray` above 0 throws it around. */
  drip(p: THREE.Vector3, spray: number) {
    for (let i = 0, n = 1 + Math.round(spray * 22); i < n; i++) {
      const d = this.p[this.next++ % MAX], a = Math.random() * 6.283, sp = spray * 1.3 * Math.random(), w = spray * 0.12;
      d.x = p.x + (Math.random() - 0.5) * w; d.y = p.y; d.z = p.z + (Math.random() - 0.5) * w; d.vx = Math.cos(a) * sp; d.vz = Math.sin(a) * sp; d.vy = spray * 1.2 * Math.random(); d.s = 0.0012 + Math.random() ** 2 * 0.0016;
    }
    this.live = Math.max(this.live, 1); this.mesh.visible = true;
  }
  update(dt: number) {
    if (this.live <= 0) { this.mesh.visible = false; return; }
    this.live -= dt;
    this.p.forEach((d, i) => {
      if (d.y > 0) { d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.y <= 0 && d.s > 0.004) this.onFall(d.x, d.z, d.s); }
      const s = d.y > 0 ? d.s : 0, st = 1 + Math.min(Math.abs(d.vy) * 0.25, 1.2);
      this.mesh.setMatrixAt(i, this.m.makeScale(s, s * st, s).setPosition(d.x, d.y, d.z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
