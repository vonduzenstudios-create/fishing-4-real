import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { locations, species } from '../src/content/registry';
import type { SpeciesDef } from '../src/content/types';
import { EventBus } from '../src/core/events';
import { Coach, DESK, fightCall, loadOf } from '../src/progression/coach';
import { STARTER, restore } from '../src/progression/profile';
import { appeal, factors } from '../src/sim/appeal';
import { Fish } from '../src/sim/fish';
import { REACH_BACK, Session, type AnglerInput } from '../src/sim/session';

const trout = species.get('rainbow-trout')!;
/** Cast into still water, 3 m deep, with these fish right below the place where the bait lands. */
function cast(terminal: string, kinds: SpeciesDef[], more: Record<string, unknown> = {}, flow = 0) {
  const loc = { ...locations.get('bow-river')!, fish: [] }, bus = new EventBus(), coach = new Coach(), news: string[] = [];
  bus.on('message', (m) => news.push(m.text));
  const world = { ground: (x: number) => (x < 2 ? 0.5 : -3), flow: (_x: number, _z: number, o: Vector3) => o.set(flow, 0, 0) };
  const s = new Session(world, loc, species, bus, { ...STARTER, terminal, ...more });
  s.conditions = { hour: 7, waterTemp: 11, pressure: 0, bite: 1, clarity: 0.8, light: 0.75 };
  const input: AnglerInput = { rodBase: new Vector3(0, 1.7, 0), rodAxis: new Vector3(0.8, 0.6, 0), reel: 0, release: null, action: null, angler: new Vector3(0, 2.1, 0) };
  s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.75);
  const run = (sec: number, fn?: () => void) => { for (let t = 0; t < sec; t += 1 / 60) { fn?.(); s.update(1 / 60, input); coach.update(1 / 60, s, DESK); input.release = null; } };
  run(0.5);
  input.release = { direction: new Vector3(1, 0.4, 0), power: 0.5 };
  run(4);
  // They only look on, so that the advice can be read.
  for (const k of kinds) { const f = new Fish(k, k.weight.common, () => 0.5); f.place(world, s.hook.x + 2, s.hook.z); f.wary = 1e6; s.fish.push(f); }
  run(1);
  return { s, bus, coach, input, run, news, row: (id: string) => coach.rows.find((r) => r.id === id) };
}

describe('fishing guide', () => {
  it('judges by the same numbers as the fish', () => {
    const p = { kind: 'worm' as const, size: 0.06, flash: 0.3, speed: 0, liveliness: 0, column: 0.5, isBait: true, lineVisibility: 0.3 }, c = { hour: 7, waterTemp: 11, pressure: 0, bite: 1, clarity: 0.8, light: 0.75 };
    const f = factors(trout, 0.4, p, c);
    expect(appeal(trout, 0.4, p, c)).toBeCloseTo(f.taste * f.size * f.motion * f.column * f.warmth * f.flash * f.shy * f.hour, 6);
  });
  it('says how to set the float, and is content once it is set', () => {
    const { s, coach, run, row } = cast('float-worm', [trout, trout, trout], { depth: 0.3 });
    expect(row('spot')!.score).toBe(1);
    expect(row('depth')!.text).toMatch(/They feed ([\d.]+) m down\. Press \]/);
    expect(coach.fix).toBe(row('depth')!.text);
    const depth = Number(/([\d.]+) m/.exec(row('depth')!.text)![1]);
    expect(s.setDepth({ ...s.loadout, depth })).toBe(true);
    run(3);
    expect(row('depth')!.score).toBe(1);
    expect(coach.fix).toBe('');
  });
  it('tells a slow lure from a fast one', () => {
    const { input, run, row } = cast('lure-spinner-7', [trout, trout]);
    expect(row('move')!.text).toMatch(/Sinking/); run(5);
    expect(row('move')!.text).toMatch(/Hold the left button/);
    input.reel = 4; run(2);
    expect(row('move')!.text).toMatch(/Too fast/);
  });
  it('says when nobody is there', () => {
    const { s, coach, run, row } = cast('float-worm', [trout]);
    s.fish[0].pos.x += 40; s.fish[0].home.x += 40; s.fish[0].timer = 1e6; run(14);
    expect(coach.stage).toBe('away');
    expect(row('spot')!.score).toBeLessThan(0.3);
  });
});

describe('setting the hook with a float', () => {
  it('works although the float drifts back to the angler', () => {
    // The current brings the float closer, and nobody winds.
    const { s, input, run, news } = cast('float-worm', [trout], {}, -0.5);
    run(5);
    expect(s.phase).toBe('fishing');
    expect(s.tether.slack).toBeLessThan(REACH_BACK * 0.6);
    const f = s.fish[0]; f.state = 'mouth'; s.biter = f;
    (s as unknown as { strikeTime: number; strikeSpan: number }).strikeTime = 2;
    run(0.4); expect(s.chance).toBeGreaterThan(0);
    input.rodAxis.set(-0.1, 1, 0).normalize(); run(0.5);
    expect(news.join()).not.toMatch(/slack/);
    expect(s.phase).toBe('fight');
    expect(loadOf(s)).toBeLessThanOrEqual(1);
    expect(fightCall(s, DESK, input.angler).text).not.toBe('');
  });
});

it('a second rod with a float stands ready, in old saves too', () => {
  expect(restore(null).rigs[1]?.terminal).toBe('float-worm');
  const old = { ...restore(null), rigs: [null, null, null, null], loadout: { ...STARTER, terminal: 'float-worm' } };
  expect(restore(old).rigs[1]?.terminal).toBe(STARTER.terminal);
  const own = { ...STARTER, terminal: 'lure-jig-10' };
  expect(restore({ ...restore(null), rigs: [null, null, own, null] }).rigs[1]).toBe(null);
});
