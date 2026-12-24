import * as THREE from 'three';
import { expect, it } from 'vitest';
import loc from '../src/content/locations/great-barrier-reef/index';
import { reef, toWorld } from '../src/content/locations/great-barrier-reef/shape';
import { Player } from '../src/input/controls';

const ground = (x: number, z: number) => loc.floor!(x, z) ?? loc.height(x, z);

it('lets the angler walk from the bow to the stern, and keeps them aboard', () => {
  const p = new Player(new THREE.PerspectiveCamera(), ground), at = p.rig.position;
  /** Walk towards a point given in metres ahead and to the right of the start, and say how far away it still is. */
  const go = (f: number, r: number) => {
    const [x, z] = toWorld(f, r);
    for (let t = 0; t < 12 && Math.hypot(x - at.x, z - at.z) > 0.06; t += 1 / 60) { const d = Math.hypot(x - at.x, z - at.z), v = Math.min(1.7, d * 8); p.move(((x - at.x) / d) * v, ((z - at.z) / d) * v, 1 / 60); }
    return Math.hypot(x - at.x, z - at.z);
  };
  p.place(0, 0, 52);
  expect(at.y).toBeCloseTo(0.62, 1);
  const route: [number, number][] = [[-0.6, 0.7], [-3.6, 0.76], [-4.3, 0.3]];
  for (const [f, r] of route) expect(go(f, r)).toBeLessThan(0.1);
  expect(at.y).toBeCloseTo(0.3, 1);
  for (const [f, r] of [[-4.3, 6], [-9, 0], [-4.3, -6]]) { go(f, r); expect(at.y).toBeGreaterThan(0.2); }
  for (const [f, r] of [...route].reverse()) expect(go(f, r)).toBeLessThan(0.1);
  go(8, 0);
  expect(at.y).toBeCloseTo(0.62, 1);
});

it('has sand, coral just under the surface and deep water within a cast', () => {
  let sand = 0, coral = 0, deep = 0, dry = 0;
  for (let a = 0; a < 6.28; a += 0.1) for (let d = 5; d < 60; d += 2.5) {
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = loc.height(x, z), c = reef(x, z);
    if (h > -0.4) dry++;
    if (c < 0.1 && h < -2.5) sand++;
    if (c > 0.6 && h > -2.5) coral++;
    if (h < -8) deep++;
  }
  expect(dry).toBe(0);
  expect(sand).toBeGreaterThan(200);
  expect(coral).toBeGreaterThan(60);
  expect(deep).toBeGreaterThan(20);
});
