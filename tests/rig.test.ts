import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { locations, species } from '../src/content/registry';
import type { SpeciesDef } from '../src/content/types';
import { EventBus } from '../src/core/events';
import { Fish } from '../src/sim/fish';
import { Session, type AnglerInput } from '../src/sim/session';
import { biteOff, hookHold, rigOf, safeDrag, worn } from '../src/sim/rig';

const base = { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-spinner-7' };

describe('rig', () => {
  it('leaves a simple loadout as it is', () => {
    const r = rigOf(base);
    expect(r.line.strength).toBe(29); expect(r.reel.capacity).toBe(185); expect(r.terminal.id).toBe('lure-spinner-7');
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

describe('heavy tackle', () => {
  it('holds a fish of 80 kg on the set drag, without breaking or shaking itself apart', () => {
    const giant: SpeciesDef = { ...species.get('bull-trout')!, id: 'giant', lengthK: 0.4, fight: { power: 15, stamina: 60, speed: 4, jumps: 0.1, headshake: 0.5 } }, bus = new EventBus(), lost: string[] = [];
    bus.on('lost', (e) => { if (e.reason !== 'hook') lost.push(e.reason); });
    const s = new Session({ ground: () => -8, flow: (_x, _z, o) => o.set(0, 0, 0) }, { ...locations.get('bow-river')!, fish: [] }, new Map([['giant', giant]]), bus, { rod: 'rod-leviathan-210', reel: 'reel-20000', line: 'line-braid-46', terminal: 'lure-soft-22', leader: 'leader-wire-heavy' }, 3);
    const angler = new Vector3(0, 2, 0), input: AnglerInput = { rodBase: new Vector3(0, 1.6, -0.4), rodAxis: new Vector3(0, 0.7, -0.7).normalize(), reel: 0, release: { direction: new Vector3(0, 0.5, -1), power: 0.6 }, action: null, angler };
    s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.75);
    let peak = 0;
    const run = (sec: number) => { for (let t = 0; t < sec; t += 1 / 60) { s.update(1 / 60, input); input.release = null; peak = Math.max(peak, s.tether.tension); } };
    run(4); expect(s.phase).toBe('fishing');
    let n = 5; const f = new Fish(giant, 80, () => (n = (n * 16807) % 2147483647) / 2147483647); s.fish.push(f); f.pos.copy(s.hook);
    (s as unknown as { setHook(f: Fish, q: number): void }).setHook(f, 1); expect(s.phase).toBe('fight');
    input.reel = 1; run(40);
    expect(lost).toEqual([]); expect(Number.isFinite(s.tether.pos.length())).toBe(true); expect(peak).toBeGreaterThan(80); expect(peak).toBeLessThan(620);
  });
});
