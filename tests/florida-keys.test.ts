import { expect, it } from 'vitest';
import loc from '../src/content/locations/florida-keys/index';
import { toWorld } from '../src/content/locations/florida-keys/shape';
import { Player } from '../src/input/controls';
import * as THREE from 'three';

const ground = (x: number, z: number) => loc.floor!(x, z) ?? loc.height(x, z);

it('lets the angler step off the stern of the skiff, wade ashore, and climb back in', () => {
  const p = new Player(new THREE.PerspectiveCamera(), ground), at = p.rig.position;
  /** Walk to a point given in metres ahead and to the right of the start. */
  const go = (f: number, r: number) => {
    const [x, z] = toWorld(f, r);
    for (let t = 0; t < 90 && Math.hypot(x - at.x, z - at.z) > 0.06; t += 1 / 60) { const d = Math.hypot(x - at.x, z - at.z), v = Math.min(1.7, d * 8); p.move(((x - at.x) / d) * v, ((z - at.z) / d) * v, 1 / 60); }
    return Math.hypot(x - at.x, z - at.z);
  };
  const route: [number, number][] = [[-0.3, 0.8], [-2.6, 0.8], [-3.3, 0.58], [-4.8, 0.58]];
  p.place(0, 0, 300);
  expect(at.y).toBeCloseTo(0.5, 1);
  for (const [f, r] of route) expect(go(f, r)).toBeLessThan(0.1);
  expect(at.y).toBeLessThan(-0.3);
  expect(go(-44, 4)).toBeLessThan(0.1);
  expect(at.y).toBeGreaterThan(0.3);
  for (const [f, r] of [...route].reverse()) expect(go(f, r)).toBeLessThan(0.1);
  expect(at.y).toBeCloseTo(0.5, 1);
});

it('has shallow flats around the skiff and a channel within a cast', () => {
  let flat = 0, deep = 0;
  for (let a = 0; a < 6.28; a += 0.1) for (let d = 3; d < 45; d += 3) { const h = loc.height(Math.cos(a) * d, Math.sin(a) * d); if (h < -0.35 && h > -0.9) flat++; if (h < -2) deep++; }
  expect(flat).toBeGreaterThan(300);
  expect(deep).toBeGreaterThan(40);
});
