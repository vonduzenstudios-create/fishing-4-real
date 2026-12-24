import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Body } from '../src/render/body';

const at = (x: number, y: number, z: number, yaw = 0, pitch = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).setPosition(x, y, z);
const bones = (b: Body) => (b as unknown as { bones: THREE.Bone[] }).bones.map((o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
const play = (b: Body, s: number, head: (t: number) => THREE.Matrix4, feet: (t: number) => THREE.Vector3, yaw = () => 0, each = () => {}) => { for (let t = 0; t < s; t += 1 / 60) { b.update(1 / 60, head(t), feet(t), yaw(), 1.65); each(); } };

it('stands on both feet with nearly straight legs', () => {
  const b = new Body(() => 0); play(b, 1, () => at(0, 1.65, 0), () => new THREE.Vector3());
  const [hips, , kneeL, footL, , , footR] = bones(b);
  expect(hips.y).toBeGreaterThan(0.85); expect(kneeL.y).toBeGreaterThan(0.4);
  for (const f of [footL, footR]) expect(f.y).toBeCloseTo(0.075 * (1.65 / 1.585), 2);
  expect(footR.x - footL.x).toBeGreaterThan(0.15);
});
it('walks: one foot stands still while the other steps', () => {
  const b = new Body(() => 0); let last: THREE.Vector3[] | null = null, both = 0;
  play(b, 4, (t) => at(0, 1.65, -t * 1.2), (t) => new THREE.Vector3(0, 0, -t * 1.2), () => 0, () => { const p = bones(b); if (last && p[3].distanceTo(last[3]) > 0.012 && p[6].distanceTo(last[6]) > 0.012) both++; last = p; });
  expect(both).toBeLessThan(240 / 3); // both feet move in less than a third of the frames
  const p = bones(b); for (const f of [p[3], p[6]]) expect(Math.abs(f.z + 4.8)).toBeLessThan(0.6);
});
it('bends its knees when the head comes down, and nothing breaks at any height or angle', () => {
  const b = new Body(() => 0);
  play(b, 1, () => at(0, 0.95, 0, 0, -0.6), () => new THREE.Vector3());
  const p = bones(b); expect(p[2].z).toBeLessThan(p[0].z - 0.2); // knees in front
  for (let i = 0; i < 400; i++) { b.update(0.02, at(Math.sin(i) * 0.4, 0.2 + (i % 17) * 0.12, Math.cos(i * 1.7) * 0.4, i * 0.3, Math.sin(i * 0.9) * 1.5), new THREE.Vector3(), i * 0.3, 1.65); for (const v of bones(b)) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true); }
});
