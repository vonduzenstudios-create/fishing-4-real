import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { readComfort } from '../src/input/comfort';
import { Player } from '../src/input/controls';

const jetty = (x: number) => (x > 4 ? -3 : 0.4);

describe('a head that moves in the room', () => {
  it('takes the feet along, over the ground below it', () => {
    const p = new Player(new THREE.PerspectiveCamera(), (x) => x * 0.1);
    p.place(0, 0, 0);
    for (let x = 0; x <= 2; x += 0.02) { p.follow(x, 0); p.move(0, 0, 1 / 60); }
    for (let i = 0; i < 60; i++) p.move(0, 0, 1 / 60);
    expect(p.feet.x).toBeGreaterThan(1.7); expect(p.feet.x).toBeLessThan(2);
    expect(p.rig.position.x).toBe(0); // the room has not moved, only its height
    expect(p.rig.position.y).toBeCloseTo(p.feet.x * 0.1, 2);
  });
  it('leans out over the end of a jetty without falling off', () => {
    const p = new Player(new THREE.PerspectiveCamera(), jetty);
    p.place(3.5, 0, 0);
    for (let x = 3.5; x <= 5; x += 0.02) { p.follow(x, 0); p.move(0, 0, 1 / 60); }
    expect(p.feet.x).toBeLessThanOrEqual(4); expect(p.rig.position.y).toBeCloseTo(0.4, 3);
  });
  it('keeps the room together with the feet when the stick moves the player', () => {
    const p = new Player(new THREE.PerspectiveCamera(), () => 0);
    p.place(0, 0, 0); p.follow(1, 0); const gap = p.feet.x - p.rig.position.x;
    for (let i = 0; i < 60; i++) p.move(1, 0.5, 1 / 60);
    expect(p.feet.x - p.rig.position.x).toBeCloseTo(gap, 6);
  });
});

it('reads stored comfort settings, and survives broken ones', () => {
  expect(readComfort('{"rodHand":"left","seated":true,"vignette":"no"}')).toEqual({ rodHand: 'left', smoothTurn: false, vignette: true, seated: true, gauge: true, guide: true, marker: true });
  expect(readComfort('nonsense').rodHand).toBe('right');
  expect(readComfort(null).vignette).toBe(true);
});
