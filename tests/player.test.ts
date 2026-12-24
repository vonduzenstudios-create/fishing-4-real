import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Player } from '../src/input/controls';

/** Walk east for some seconds over a made-up ground. */
function walk(ground: (x: number, z: number) => number, seconds: number) {
  const p = new Player(new THREE.PerspectiveCamera(), ground);
  p.place(0, 0, 90);
  for (let t = 0; t < seconds; t += 1 / 60) p.move(1.7, 0, 1 / 60);
  return p.rig.position;
}

it('steps onto a jetty, and stops at its end over deep water', () => {
  const p = walk((x) => (x > 6 ? -3 : x > 2 ? 0.4 : 0.1), 10);
  expect(p.x).toBeGreaterThan(5.5); expect(p.x).toBeLessThan(6.01);
  expect(p.y).toBeCloseTo(0.4, 1);
});
it('does not climb a cliff', () => {
  expect(walk((x) => (x > 2 ? (x - 2) * 2 : 0), 10).x).toBeLessThan(2.4);
});
