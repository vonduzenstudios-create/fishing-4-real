import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { locations, species, tackleOf } from '../src/content/registry';
import { EventBus, type GameEvents } from '../src/core/events';
import { Session, type AnglerInput } from '../src/sim/session';
import type { Loadout } from '../src/sim/types';

const DT = 1 / 60, BOTTOM: Loadout = { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'sinker-20', bait: 'bait-worm' }, SPIN: Loadout = { ...BOTTOM, terminal: 'lure-spinner-7', bait: undefined };
function setup(seed: number, loadout = BOTTOM, place = 'nile-aswan', towards = 290) {
  const loc = locations.get(place)!, bus = new EventBus(), alarms: GameEvents['alarm']['state'][] = [];
  bus.on('alarm', (e) => alarms.push(e.state));
  const world = { ground: loc.height, flow: (x: number, z: number, o: Vector3) => { const f = loc.flow(x, z); return o.set(f[0], 0, f[1]); } };
  const s = new Session(world, loc, species, bus, loadout, seed), { x, z } = loc.spawn, angler = new Vector3(x, (loc.floor?.(x, z) ?? loc.height(x, z)) + 1.6, z), a = (towards * Math.PI) / 180, dir = new Vector3(Math.sin(a), 0, -Math.cos(a));
  s.conditions = { hour: 7, waterTemp: loc.waterTemp, pressure: 0, bite: 1, clarity: 0.6, light: 0.7 };
  const input: AnglerInput = { rodBase: angler.clone().add(new Vector3(0.2, -0.36, -0.2)), rodAxis: dir.clone().setY(0.8).normalize(), reel: 0, release: null, action: null, angler };
  s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.75);
  const run = (sec: number, until = () => false) => { let t = 0; for (; t < sec && !until(); t += DT) { s.update(DT, input); input.release = null; } return t; };
  run(1); input.release = { direction: dir.clone().setY(0.5), power: 0.5 }; run(6, () => s.phase === 'fishing');
  return { s, run, input, angler, bus, alarms };
}

describe('a rod on its stand', () => {
  it('takes only a bait that is in the water, and leaves the hands free', () => {
    const { s, angler, run } = setup(1);
    run(1.5);
    expect(s.whyNotRest()).toBeNull();
    const r = s.rest(0, angler.clone().setY(angler.y - 1.6), SPIN)!;
    expect(r.offer).not.toBeNull(); expect(s.phase).toBe('ready'); expect(s.terminal.id).toBe('lure-spinner-7');
    expect(setup(1, SPIN).s.whyNotRest()).toMatch(/lure/);
  });
  it('catches fish by itself, and hands the fight over', () => {
    let bites = 0, runs = 0, fights = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { s, run, angler, alarms } = setup(seed);
      run(1.5);
      const r = s.rest(0, angler.clone().setY(angler.y - 1.6), SPIN)!;
      run(150, () => !!r.hooked);
      bites += alarms.filter((a) => a === 'bite').length; if (r.hooked) runs++;
      if (!r.hooked) continue;
      run(3);
      if (!r.hooked) continue;
      const f = r.hooked;
      expect(s.pickUp(r, 1)).toEqual({ down: null }); expect(s.phase).toBe('fight'); expect(s.hooked).toBe(f); expect(s.rests).toHaveLength(0);
      run(0.5); if (s.phase === 'fight') fights++;
    }
    console.log({ bites, runs, fights });
    expect(bites).toBeGreaterThanOrEqual(3); expect(runs).toBeGreaterThanOrEqual(2); expect(fights).toBeGreaterThanOrEqual(2);
  }, 60000);
  it('changes places with the bait in the hand', () => {
    const { s, run, angler, input } = setup(2);
    s.fish.length = 0; run(1.5);
    const at = angler.clone().setY(angler.y - 1.6), a = s.rest(0, at, { ...BOTTOM, terminal: 'float-worm' })!;
    expect(s.phase).toBe('ready'); run(0.5);
    input.release = { direction: input.rodAxis.clone(), power: 0.4 }; run(6, () => s.phase === 'fishing'); run(1);
    const done = s.pickUp(a, 1);
    expect(typeof done).toBe('object'); expect(s.terminal.id).toBe('sinker-20'); expect(s.rests).toHaveLength(1); expect(s.rests[0].rig).toBe(1);
    run(1); expect(s.phase).toBe('fishing'); expect(s.tether.tension).toBeLessThan(20);
  });
});

describe('groundbait', () => {
  it('brings fish that like it, and makes them eager', () => {
    const count = (feed: boolean) => { let n = 0; for (let seed = 1; seed <= 4; seed++) { const { s, run } = setup(seed); const { x, z } = s.tether.pos; if (feed) s.feed(tackleOf('feed-pellets', 'groundbait'), x, z); s.phase = 'ready'; run(60); n += s.fish.filter((f) => Math.hypot(f.pos.x - x, f.pos.z - z) < 7).length; if (feed) expect(Math.max(...s.fish.map((f) => f.fed))).toBeGreaterThan(1); } return n; };
    const without = count(false), fed = count(true);
    console.log({ without, fed });
    expect(fed).toBeGreaterThan(without + 3);
  }, 60000);
});

describe('the bottom', () => {
  it('holds a lure now and then, and short jerks free it', () => {
    const { s, run, input } = setup(3, SPIN, 'bow-river', 48), axis = input.rodAxis.clone();
    s.fish.length = 0; s.snags = 400; input.reel = 0; run(4); input.reel = 0.7;
    run(15, () => !!s.snag); expect(s.snag).not.toBeNull();
    input.reel = 0; let t = 0;
    run(20, () => { t += DT; input.rodAxis.copy(axis); if (t % 1 < 0.4) input.rodAxis.y += 1.2 * Math.min(1, (t % 1) * 8); input.rodAxis.normalize(); return !s.snag; });
    expect(s.snag).toBeNull(); expect(s.phase).toBe('fishing');
  });
});
