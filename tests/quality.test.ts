import { expect, test } from 'vitest';
import { AutoScale, tierFor } from '../src/core/quality';

test('graphics built into a processor get the middle quality, separate cards the high one', () => {
  expect(tierFor('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
  expect(tierFor('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11)')).toBe('medium');
  expect(tierFor('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11)')).toBe('high');
  expect(tierFor('ANGLE (AMD, AMD Radeon RX 6700 XT (0x000073DF) Direct3D11)')).toBe('high');
  expect(tierFor('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)')).toBe('high');
  expect(tierFor('')).toBe('medium');
});

test('the resolution falls until the frame rate holds, and then stays put', () => {
  const a = new AutoScale('high');
  let changes = 0;
  // A card that needs 30 ms at full size, on a 60 Hz screen.
  for (let t = 0; t < 60; ) {
    const cost = 30 * a.scale ** 2, dt = Math.ceil(cost / 16.67) * 0.01667;
    if (a.update(dt) && t > 30) changes++;
    t += dt;
  }
  expect(30 * a.scale ** 2).toBeLessThan(16.7);
  expect(changes).toBeLessThanOrEqual(2);
});
