import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { locations, species } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { DepthGauge, EVERY, SPAN } from '../src/sim/gauge';
import { Session, type AnglerInput } from '../src/sim/session';

/** Cast from a bank into still water that is `bed` metres deep, without fish. */
function cast(terminal: string, bed = 3, more: Record<string, unknown> = {}) {
  const loc = { ...locations.get('bow-river')!, fish: [] }, bus = new EventBus(), gauge = new DepthGauge(bus);
  const world = { ground: (x: number) => (x < 2 ? 0.5 : -bed), flow: (_x: number, _z: number, o: Vector3) => o.set(0, 0, 0) };
  const s = new Session(world, loc, species, bus, { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal, ...more });
  const input: AnglerInput = { rodBase: new Vector3(0, 1.7, 0), rodAxis: new Vector3(0.8, 0.6, 0), reel: 0, release: null, action: null, angler: new Vector3(0, 2.1, 0) };
  s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.75);
  const run = (sec: number, fn?: (t: number) => void) => { for (let t = 0; t < sec; t += 1 / 60) { fn?.(t); s.update(1 / 60, input); gauge.update(1 / 60, s); input.release = null; } };
  run(0.5);
  expect(gauge.shown).toBe(false);
  input.release = { direction: new Vector3(1, 0.4, 0), power: 0.5 };
  return { s, bus, gauge, input, run };
}

describe('depth picture', () => {
  it('shows the bait at the depth that was set, and the room below it', () => {
    const { gauge, run } = cast('float-worm', 3, { depth: 1.2 });
    run(8);
    expect(gauge.shown).toBe(true);
    expect(gauge.kind).toBe('float');
    expect(gauge.depth).toBeCloseTo(1.2, 1);
    expect(gauge.bed).toBe(3);
    expect(gauge.dip).toBeLessThan(0.02);
    expect(gauge.text).toBe('1.8 m off the bottom');
    expect(gauge.at(gauge.bed)).toBeLessThan(1); // the bed is in the picture
  });
  it('says when the bait drags over the bottom', () => {
    const { gauge, run } = cast('float-worm', 1, { depth: 1.5 });
    run(8);
    expect(gauge.text).toBe('Bait on the bottom');
  });
  it('follows a jig down to the bed, and up when it hops', () => {
    const { gauge, input, run } = cast('lure-jig-10');
    run(3.2);
    expect(gauge.text).toBe('Sinking');
    run(8);
    expect(gauge.depth).toBeCloseTo(3, 1);
    expect(gauge.text).toBe('On the bottom');
    input.rodAxis.set(0.2, 0.98, 0); input.reel = 3; run(2.5);
    expect(gauge.depth).toBeLessThan(2.8);
    run(1); expect(gauge.trail.length).toBeLessThanOrEqual(SPAN / EVERY);
    expect(Math.max(...gauge.trail.map((m) => m.depth))).toBeCloseTo(3, 1);
  });
  it('names a steady retrieve', () => {
    const { gauge, input, run } = cast('lure-spinner-7');
    run(2.5); input.reel = 1.2; run(4);
    expect(gauge.text).toBe('Steady');
  });
  it('keeps the bait in sight above a very deep bed', () => {
    const { gauge, run } = cast('float-worm', 200, { depth: 2 });
    run(6);
    expect(gauge.at(gauge.depth)).toBeGreaterThan(0.3);
    expect(gauge.at(gauge.bed)).toBeGreaterThan(1);
  });
  it('lights up at a nibble and goes away when the line is in', () => {
    const { s, bus, gauge, input, run } = cast('float-worm');
    run(5);
    bus.emit('nibble', { speciesId: 'rainbow-trout' }); run(0.1);
    expect(gauge.text).toBe('Nibble');
    run(3); expect(gauge.bite).toBeLessThan(0.05);
    input.reel = 3; run(40);
    expect(s.phase).toBe('ready');
    expect(gauge.shown).toBe(false);
  });
});
