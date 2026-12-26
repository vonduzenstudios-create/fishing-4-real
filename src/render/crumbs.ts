import * as THREE from 'three';
import { surface } from './surface';

const MAX = 180, FLIGHT = 0.9;
interface Throw { from: THREE.Vector3; to: THREE.Vector3; t: number; color: THREE.Color; done: () => void }

/** Balls of groundbait in the air, and the crumbs that they leave on the water. The current carries those away. */
export class Crumbs {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh; private balls: { mesh: THREE.Mesh; way: Throw }[] = [];
  private p = Array.from({ length: MAX }, () => ({ x: 0, z: 0, y: 0, age: 1e9, life: 1, s: 0, a: 0 }));
  private next = 0; private live = 0; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private size = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  private ball = new THREE.SphereGeometry(0.035, 12, 9);
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), surface(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.9 })), MAX);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, new THREE.Color('#c0a070'));
    this.group.add(this.mesh);
  }
  throw(from: THREE.Vector3, to: THREE.Vector3, color: string, done: () => void) {
    const c = new THREE.Color(color), mesh = new THREE.Mesh(this.ball, surface(new THREE.MeshPhysicalMaterial({ color: c, roughness: 1 })));
    mesh.castShadow = true; this.group.add(mesh); this.balls.push({ mesh, way: { from: from.clone(), to: to.clone(), t: 0, color: c, done } });
  }
  private scatter(at: THREE.Vector3, color: THREE.Color) {
    for (let i = 0; i < 55; i++) {
      const k = this.next++ % MAX, d = this.p[k], a = Math.random() * 6.283, r = 0.9 * Math.sqrt(Math.random());
      Object.assign(d, { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r, y: 0, age: 0, life: 8 + Math.random() * 16, s: 0.004 + Math.random() ** 2 * 0.009, a });
      this.mesh.setColorAt(k, this.tone.copy(color).multiplyScalar(0.7 + Math.random() * 0.5));
    }
    this.mesh.instanceColor!.needsUpdate = true; this.live = 26; this.mesh.visible = true;
  }
  private tone = new THREE.Color();
  clear() { for (const b of this.balls.splice(0)) this.group.remove(b.mesh); this.live = 0; this.mesh.visible = false; for (const d of this.p) d.age = 1e9; }
  update(dt: number, flow: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const { mesh, way } = this.balls[i], t = (way.t += dt / (FLIGHT * Math.max(0.6, way.from.distanceTo(way.to) / 12)));
      mesh.position.lerpVectors(way.from, way.to, Math.min(t, 1)); mesh.position.y += 4 * Math.min(t, 1) * (1 - Math.min(t, 1)) * (1 + way.from.distanceTo(way.to) * 0.09);
      if (t < 1) continue;
      this.group.remove(mesh); (mesh.material as THREE.Material).dispose(); this.balls.splice(i, 1);
      this.scatter(way.to, way.color); way.done();
    }
    if (this.live <= 0) return;
    if ((this.live -= dt) <= 0) this.mesh.visible = false;
    this.p.forEach((d, i) => {
      d.age += dt;
      const left = 1 - d.age / d.life, s = left > 0 ? d.s * Math.min(1, left * 3) : 0;
      if (s > 0) { flow(d.x, d.z, this.v); d.x += this.v.x * dt; d.z += this.v.z * dt; d.y = left > 0.4 ? 0.01 : d.y - dt * 0.05; }
      this.mesh.setMatrixAt(i, this.m.compose(this.v.set(d.x, d.y, d.z), this.q.setFromAxisAngle(this.up, d.a), this.size.set(s, s * 0.6, s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
