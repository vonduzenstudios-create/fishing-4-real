import { expect, test } from 'vitest';
import { MouseLook } from '../src/input/look';

test('a sudden huge mouse report does not throw the view around', () => {
  const l = new MouseLook();
  for (let i = 0; i < 20; i++) l.move(4, 0, 0.002);
  expect(l.move(-900, 300, 0.002)).toBe(false);
  for (let i = 0; i < 60; i++) l.update(1 / 60);
  expect(l.yaw).toBeCloseTo(-0.16, 3);
});
test('a fast flick of the hand still goes through', () => {
  const l = new MouseLook();
  let sum = 0;
  for (const d of [3, 12, 40, 90, 160, 210, 180, 90, 30]) { if (l.move(d, 0, 0.002)) sum += d; }
  expect(sum).toBe(815);
});
