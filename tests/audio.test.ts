import { expect, it } from 'vitest';
import { locations } from '../src/content/registry';
import { rng } from '../src/core/math';
import { cicadas, crickets, type CallDef } from '../src/audio/synth';

const calls = Object.values(import.meta.glob<CallDef>('../src/audio/calls/*.ts', { eager: true, import: 'default' }));
const level = (x: Float32Array) => { let peak = 0, sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } return { peak, rms: Math.sqrt(sum / x.length) }; };

it.each(calls.map((c) => [c.id, c] as const))('%s makes a sound that is neither silent nor clipped', (_id, c) => {
  const x = c.render(24000, rng(5)), { peak, rms } = level(x);
  expect(peak).toBeLessThanOrEqual(1); expect(peak).toBeGreaterThan(0.5); expect(rms).toBeGreaterThan(0.01);
  expect(Math.abs(x[x.length - 1])).toBeLessThan(0.05); // no click at the end
});
it('insects repeat without a jump', () => {
  for (const x of [cicadas(24000, rng(1), 3), crickets(24000, rng(1), 3)]) {
    let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThanOrEqual(step);
  }
});
it('locations only name animals that have a voice', () => {
  for (const l of locations.values()) for (const id of Object.keys(l.ambience.calls ?? {})) expect(calls.some((c) => c.id === id), `${l.id}: ${id}`).toBe(true);
});
