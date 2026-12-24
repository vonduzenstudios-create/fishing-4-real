import { expect, it } from 'vitest';
import { Pace, STEPS } from '../src/core/pace';

/** Play for some seconds in a headset with 72 frames a second, whose frames take `cost(level)` periods. */
function play(p: Pace, seconds: number, cost: (level: number) => number) {
  let changes = 0;
  for (let t = 0; t < seconds;) { const dt = Math.max(1, Math.ceil(cost(p.level) - 1e-9)) / 72; if (p.update(dt, 72)) changes++; t += dt; }
  return changes;
}

it('leaves everything on while the frames are in time', () => {
  const p = new Pace(STEPS.length - 1);
  expect(play(p, 120, () => 0.9)).toBe(0); expect(p.level).toBe(0);
});
it('goes down until the frames are in time, and does not keep jumping', () => {
  const p = new Pace(STEPS.length - 1), cost = (l: number) => 1.5 - l * 0.3;
  play(p, 10, cost); expect(p.level).toBe(2);
  // It tries the better picture now and then, and less often when that fails.
  expect(play(p, 600, cost)).toBeLessThan(12); expect(p.level).toBe(2);
});
it('comes back up when the scene gets easier', () => {
  const p = new Pace(STEPS.length - 1);
  play(p, 10, (l) => (l < 3 ? 1.8 : 0.9)); expect(p.level).toBe(3);
  play(p, 120, () => 0.7); expect(p.level).toBe(0);
});
it('takes a pause for what it is', () => {
  const p = new Pace(STEPS.length - 1);
  play(p, 5, () => 0.9); p.update(3, 72); play(p, 5, () => 0.9); expect(p.level).toBe(0);
});
