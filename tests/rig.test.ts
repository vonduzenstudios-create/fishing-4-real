import { describe, expect, it } from 'vitest';
import { species } from '../src/content/registry';
import type { SpeciesDef } from '../src/content/types';
import { biteOff, hookHold, rigOf, safeDrag, worn } from '../src/sim/rig';

const base = { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-spinner-7' };

describe('rig', () => {
  it('leaves a simple loadout as it is', () => {
    const r = rigOf(base);
    expect(r.line.strength).toBe(29); expect(r.reel.capacity).toBe(150); expect(r.terminal.id).toBe('lure-spinner-7');
  });
  it('starts with a drag below the breaking point, whatever the reel', () => {
    for (const reel of ['reel-2500', 'reel-4000']) { const r = rigOf({ ...base, reel }); expect(safeDrag(r) * r.reel.maxDrag).toBeLessThan(r.line.strength * 0.65); }
  });
  it('sets the depth below a float, and runs out of line', () => {
    const r = rigOf({ ...base, terminal: 'float-worm', depth: 2.4, metres: 60 });
    expect(r.terminal.type === 'floatRig' && r.terminal.leader).toBe(2.4); expect(r.reel.capacity).toBe(60);
  });
  it('wears down late, and never to nothing', () => { expect(worn(0.3)).toBe(1); expect(worn(1)).toBeCloseTo(0.6); });
  it('wants the hook to fit the mouth', () => {
    expect(hookHold(6, 0.42)).toBeGreaterThan(0.95);
    expect(hookHold(10, 1.5)).toBeLessThan(0.5); expect(hookHold(-4, 0.3)).toBeLessThan(0.5); expect(hookHold(-4, 1.5)).toBe(1);
  });
  it('lets only teeth cut, and never wire', () => {
    const trout = species.get('rainbow-trout')!, pike: SpeciesDef = { ...trout, teeth: 1 }, { line } = rigOf(base);
    expect(biteOff(trout, false, line)).toBe(0); expect(biteOff(pike, true, line)).toBe(0); expect(biteOff(pike, false, line)).toBeGreaterThan(0.02);
  });
});
