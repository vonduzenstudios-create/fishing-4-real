import * as THREE from 'three';
import { expect, it } from 'vitest';
import { locations, species } from '../src/content/registry';
import { CANOE, DECK } from '../src/content/locations/amazon/shape';
import { Player } from '../src/input/controls';

const amazon = locations.get('amazon')!, stand = (x: number, z: number) => amazon.floor!(x, z) ?? amazon.height(x, z);

/** Walk north (-1) or south (1) from the middle of the deck. */
function walk(south: number, seconds: number) {
  const p = new Player(new THREE.PerspectiveCamera(), stand);
  p.place(0, 0, 0);
  for (let t = 0; t < seconds; t += 1 / 60) p.move(0, 1.7 * south, 1 / 60);
  return p.rig.position;
}

it('starts on the deck, above deep water', () => {
  const { x, z } = amazon.spawn;
  expect(stand(x, z)).toBeCloseTo(DECK.y, 2);
  expect(amazon.height(x, z - 3)).toBeLessThan(-1.5);
});
it('lets one walk from the deck to the islet and back', () => {
  const end = walk(-1, 12).z;
  expect(end).toBeGreaterThan(DECK.z0 - 0.1); // it stops at the end of the deck
  expect(end).toBeLessThan(DECK.z0 + 1);
  expect(walk(1, 12).z).toBeGreaterThan(DECK.z1 + 6); // up on dry land
});
it('has a dugout one can stand in', () => {
  expect(stand(CANOE.x, CANOE.z)).toBeCloseTo(CANOE.y, 2);
});
it('has water that suits every fish', () => {
  for (const { species: id } of amazon.fish) {
    const { min, max } = species.get(id)!.depth; let n = 0;
    for (let i = 0; i < 400; i++) { const a = i * 2.4, d = 5 + (i / 400) * 65, h = -amazon.height(amazon.spawn.x + Math.cos(a) * d, amazon.spawn.z + Math.sin(a) * d); if (h > min && h < max) n++; }
    expect(n, id).toBeGreaterThan(40);
  }
});
