import * as THREE from 'three';
import { LAYER_REFLECT } from './globals';

/**
 * Three.js leaves out an object when the ball around it is out of view. That does not work for a wood or a mountain range that
 * lies all around the player, because the ball around any large part of it holds the player too. So most of the world was drawn
 * behind their back, up to six times a frame in a headset. Here the parts of large things are looked up by where they really are.
 */

/** How far the view may turn, in radians, and the eye may move, in metres, before everything is looked up anew. */
export const TURN = 0.17, STEP = 0.5;
export interface View { eye: THREE.Vector3; look: THREE.Vector3; /** From the middle of the view to its corner and a little further, radians. */ cone: number }

/** Is a ball of radius `r` in view? With `mirrored`, seeing its reflection in the water counts too. */
export function sees({ eye, look, cone }: View, x: number, y: number, z: number, r: number, mirrored = false): boolean {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d <= r * 1.5 + 0.7) return true;
  if (Math.acos(Math.max(-1, Math.min(1, (dx * look.x + dy * look.y + dz * look.z) / d))) - Math.asin(r / d) <= cone) return true;
  return mirrored && sees({ eye, look, cone }, x, -y, z, r);
}

/** Balls (x, y, z, radius) that together hold all the points: a few near ones, and larger ones far away. */
export function cover(count: number, point: (i: number, out: THREE.Vector3) => void, margin = 0) {
  const cells = new Map<number, THREE.Box3>(), p = new THREE.Vector3(), ball = new THREE.Sphere();
  for (let i = 0; i < count; i++) {
    point(i, p);
    const key = Math.floor(Math.log2(Math.max(Math.hypot(p.x, p.z), 8)) * 1.5) * 64 + Math.floor((Math.atan2(p.z, p.x) / (2 * Math.PI) + 0.5) * 48);
    let box = cells.get(key); if (!box) cells.set(key, (box = new THREE.Box3()));
    box.expandByPoint(p);
  }
  return new Float32Array([...cells.values()].flatMap((b) => { b.getBoundingSphere(ball); return [...ball.center.toArray(), ball.radius + margin]; }));
}
/** Which of `n` slices of a cake around the origin, where every location has its player. */
export const slice = (x: number, z: number, n: number) => Math.min(n - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * n));

/** Cut a mesh into pieces, one for each number that `key` gives the middle of a triangle. The picture stays the same. */
export function split(g: THREE.BufferGeometry, key: (x: number, y: number, z: number) => number) {
  const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute, idx = g.index!, parts = new Map<number, number[]>();
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
    const k = key((pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3, (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3);
    const list = parts.get(k); if (list) list.push(a, b, c); else parts.set(k, [a, b, c]);
  }
  const at = new Int32Array(pos.count);
  return [...parts.values()].map((list) => {
    at.fill(-1);
    const p: number[] = [], n: number[] = [], out = list.map((v) => {
      if (at[v] < 0) { at[v] = p.length / 3; p.push(pos.getX(v), pos.getY(v), pos.getZ(v)); n.push(nor.getX(v), nor.getY(v), nor.getZ(v)); }
      return at[v];
    });
    const piece = new THREE.BufferGeometry();
    piece.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); piece.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); piece.setIndex(out);
    piece.computeBoundingSphere(); piece.computeBoundingBox();
    return piece;
  });
}

interface Crowd { mesh: THREE.InstancedMesh; count: number; matrices: Float32Array; colors: Float32Array | null; balls: Float32Array; version: number }

/**
 * Shows only what is in view: whole meshes that carry `userData.cover`, and single copies in instanced meshes that never move
 * and cast no shadow. It finds both by itself, so a location has nothing to do.
 */
export class Sight {
  private crowds: Crowd[] = []; private wholes: THREE.Mesh[] = [];
  private eye = new THREE.Vector3(1e9, 0, 0); private look = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Object3D) {
    const ball = new THREE.Sphere(), m = new THREE.Matrix4();
    scene.traverse((o) => {
      const mesh = o as THREE.InstancedMesh, g = mesh.geometry;
      if (mesh.userData.cover) { this.wholes.push(mesh); return; }
      if (!mesh.isInstancedMesh || mesh.userData.filled || mesh.castShadow || mesh.count < 24 || mesh.count > 4000 || mesh.morphTexture) return;
      if (((g.index ?? g.attributes.position).count / 3) * mesh.count < 6000 || Object.values(g.attributes).some((a) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute)) return;
      mesh.updateWorldMatrix(true, false); if (!g.boundingSphere) g.computeBoundingSphere();
      const balls = new Float32Array(mesh.count * 4);
      for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); ball.copy(g.boundingSphere!).applyMatrix4(m.premultiply(mesh.matrixWorld)); ball.center.toArray(balls, i * 4); balls[i * 4 + 3] = ball.radius; }
      this.crowds.push({ mesh, count: mesh.count, matrices: (mesh.instanceMatrix.array as Float32Array).slice(), colors: mesh.instanceColor ? (mesh.instanceColor.array as Float32Array).slice() : null, balls, version: mesh.instanceMatrix.version });
    });
  }

  update(v: View) {
    if (v.eye.distanceTo(this.eye) < STEP && v.look.angleTo(this.look) < TURN) return;
    this.eye.copy(v.eye); this.look.copy(v.look);
    for (const w of this.wholes) {
      const b = w.userData.cover as Float32Array;
      w.visible = false;
      for (let i = 0; i < b.length && !w.visible; i += 4) w.visible = sees(v, b[i], b[i + 1], b[i + 2], b[i + 3], true);
    }
    this.crowds = this.crowds.filter((c) => {
      const { mesh, balls: b } = c, { instanceMatrix: im, instanceColor: ic } = mesh, mirrored = mesh.layers.isEnabled(LAYER_REFLECT);
      if (im.version !== c.version) { // the place moves these copies by itself after all
        mesh.count = c.count;
        if (ic && c.colors) { (ic.array as Float32Array).set(c.colors); ic.needsUpdate = true; }
        return false;
      }
      let n = 0;
      for (let i = 0; i < c.count; i++) {
        if (!sees(v, b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3], mirrored)) continue;
        (im.array as Float32Array).set(c.matrices.subarray(i * 16, i * 16 + 16), n * 16);
        if (ic && c.colors) (ic.array as Float32Array).set(c.colors.subarray(i * 3, i * 3 + 3), n * 3);
        n++;
      }
      mesh.count = n; im.needsUpdate = true; if (ic) ic.needsUpdate = true;
      c.version = im.version;
      return true;
    });
  }
}
