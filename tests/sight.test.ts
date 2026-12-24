import * as THREE from 'three';
import { expect, it } from 'vitest';
import { cover, sees, Sight, slice, split, type View } from '../src/render/sight';

it('cuts a mesh into slices without losing a triangle', () => {
  const g = new THREE.PlaneGeometry(100, 100, 20, 20).rotateX(-Math.PI / 2), area = (x: THREE.BufferGeometry) => {
    const p = x.attributes.position, i = x.index!, t = new THREE.Triangle(); let s = 0;
    for (let k = 0; k < i.count; k += 3) { t.a.fromBufferAttribute(p, i.getX(k)); t.b.fromBufferAttribute(p, i.getX(k + 1)); t.c.fromBufferAttribute(p, i.getX(k + 2)); s += t.getArea(); }
    return s;
  };
  const parts = split(g, (x, _y, z) => slice(x, z, 8));
  expect(parts.length).toBe(8);
  expect(parts.reduce((s, p) => s + p.index!.count, 0)).toBe(g.index!.count);
  expect(parts.reduce((s, p) => s + area(p), 0)).toBeCloseTo(10000, 3);
});
it('gives every direction a slice', () => {
  for (let a = 0; a < 6.3; a += 0.01) { const k = slice(Math.cos(a), Math.sin(a), 8); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(8); }
  expect(slice(-1, 0, 8)).toBe(7);
});

const view = (heading: number, pitch = 0): View => ({ eye: new THREE.Vector3(3, 1.6, -2), look: new THREE.Vector3(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)), cone: 1 });
it('never hides a slice while a point of it is in view', () => {
  const points = Array.from({ length: 4000 }, (_, i) => { const a = i * 2.39996, d = 10 + (i / 4000) ** 2 * 5000; return new THREE.Vector3(Math.cos(a) * d, (i % 37) * d * 0.004, Math.sin(a) * d); });
  const parts = Array.from({ length: 12 }, (_, k) => points.filter((p) => slice(p.x, p.z, 12) === k)), covers = parts.map((l) => cover(l.length, (i, o) => o.copy(l[i])));
  let hidden = 0;
  for (let h = 0; h < 6.2; h += 0.4) for (const pitch of [-0.9, -0.2, 0.5]) {
    const v = view(h, pitch);
    parts.forEach((l, k) => {
      const b = covers[k]; let seen = false;
      for (let i = 0; i < b.length; i += 4) seen ||= sees(v, b[i], b[i + 1], b[i + 2], b[i + 3]);
      if (seen) return;
      hidden++; expect(l.some((p) => sees(v, p.x, p.y, p.z, 0) && p.distanceTo(v.eye) > 0.7)).toBe(false);
    });
  }
  expect(hidden).toBeGreaterThan(16 * 3 * 12 * 0.35);
});
it('shows the copies in view with their own colours, and gives them all back when the place moves them', () => {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5), undefined, 200), scene = new THREE.Scene().add(mesh);
  for (let i = 0; i < 200; i++) { const a = (i / 200) * 2 * Math.PI; mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.sin(a) * 30, 0, -Math.cos(a) * 30)); mesh.setColorAt(i, new THREE.Color(i / 200, 0, 0)); }
  const sight = new Sight(scene), m = new THREE.Matrix4(), c = new THREE.Color();
  sight.update(view(Math.PI));
  expect(mesh.count).toBeGreaterThan(50); expect(mesh.count).toBeLessThan(90);
  for (let n = 0; n < mesh.count; n++) { mesh.getMatrixAt(n, m); mesh.getColorAt(n, c); const i = Math.round(c.r * 200); expect(m.elements[12]).toBeCloseTo(Math.sin((i / 200) * 2 * Math.PI) * 30, 3); expect(m.elements[14]).toBeGreaterThan(0); }
  mesh.instanceMatrix.needsUpdate = true; sight.update(view(0));
  expect(mesh.count).toBe(200); mesh.getColorAt(150, c); expect(c.r).toBeCloseTo(0.75, 4);
});
