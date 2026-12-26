import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { legends, locations, species } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { Contest, contestsFor } from '../src/progression/contest';
import { legendOf } from '../src/progression/legend';
import { fresh, restore } from '../src/progression/profile';
import { Progression } from '../src/progression/save';
import { biteForecast, peakAt } from '../src/sim/forecast';
import { Session } from '../src/sim/session';
import type { CatchRecord } from '../src/sim/types';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const bow = locations.get('bow-river')!;
const fish = (o: Partial<CatchRecord> = {}): CatchRecord => ({ speciesId: 'brown-trout', weight: 1, length: 0.4, tier: 'common', locationId: 'bow-river', lureId: 'lure-spinner-7', xp: 30, credits: 10, at: '', ...o });

describe('contests', () => {
  it('has three a day at every place, the same ones all day, with fish that live there', () => {
    for (const loc of locations.values()) for (let day = 1; day < 8; day++) {
      const c = contestsFor(loc, day);
      expect(c).toEqual(contestsFor(loc, day));
      expect(new Set(c.map((x) => x.rule)).size).toBe(3);
      for (const d of c) if (d.species) expect(loc.fish.some((f) => f.species === d.species)).toBe(true);
    }
  });
  it('gives rivals that a beginner can beat in the open one, and hardly in the masters', () => {
    const best = (tier: number) => { let n = 0; for (let k = 0; k < 60; k++) { const c = new Contest({ ...contestsFor(bow, 1)[tier], rule: 'count', species: null }, bow, k); while (!c.over) c.update(1); n += c.table[0].fish / c.def.minutes; } return n / 60; };
    // Fish a minute of the winner. A beginner gets about one every two minutes.
    expect(best(0)).toBeGreaterThan(0.25); expect(best(0)).toBeLessThan(0.75);
    expect(best(2)).toBeGreaterThan(best(0) * 1.4);
  });
  it('counts the last fish that is on the line when the time is up, pays the prize, and is open once a day', () => {
    const p = new Progression(new EventBus(), store()), def = contestsFor(bow, 1)[0];
    expect(p.enter(def)).toBeNull();
    const c = new Contest({ ...def, rule: 'total', species: null }, bow, 5), before = p.profile.credits;
    while (c.left > 0) c.update(0.5, true);
    expect(c.overtime).toBe(true);
    c.add(fish({ weight: 500 })); c.update(0.5, false);
    expect([c.over, c.place, c.add(fish())]).toEqual([true, 1, false]);
    p.award(c);
    expect(p.profile.credits).toBeGreaterThanOrEqual(before + def.prizes[0]);
    expect(p.profile.medals).toEqual([1, 0, 0]);
    expect(p.enter(def)).toMatch(/today/);
    p.endDay();
    expect(p.whyNotEnter(def)).toBeNull();
  });
  it('gives nothing to who caught nothing', () => {
    const c = new Contest(contestsFor(bow, 1)[0], bow, 5);
    while (!c.over) c.update(1);
    expect([c.prize.credits, c.prize.xp]).toEqual([0, 0]);
  });
});

describe('the bite of the day', () => {
  it('differs from day to day, and names the best hour', () => {
    const bests = new Set<number>();
    for (let day = 1; day < 12; day++) { const f = biteForecast(bow, day); bests.add(f.best); expect(f.hours).toHaveLength(24); expect(Math.max(...f.hours)).toBeLessThanOrEqual(1); expect(Math.max(...f.hours)).toBeGreaterThan(0.45); }
    expect(bests.size).toBeGreaterThan(3);
    expect(peakAt('bow-river', 1, 0)).toBeGreaterThanOrEqual(1);
  });
});

describe('legendary fish', () => {
  it('has one at every place', () => { expect([...legends.keys()].sort()).toEqual([...locations.keys()].sort()); });
  it.each([...legends.keys()])('%s: big, real, finds water, eats what the story says, and nothing else', (id) => {
    const def = legends.get(id)!, loc = locations.get(id)!, s = species.get(def.species)!;
    expect(loc.fish.some((f) => f.species === def.species)).toBe(true);
    expect(def.weight).toBeGreaterThan(s.weight.trophy); expect(def.weight).toBeLessThanOrEqual(s.weight.record);
    for (const b of def.baits) expect(s.diet[b] ?? 0, `${def.species} on ${b}`).toBeGreaterThan(0.25);
    let there = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const n = new Session({ ground: loc.height, flow: (x: number, z: number, o: Vector3) => { const f = loc.flow(x, z); return o.set(f[0], 0, f[1]); } }, loc, species, new EventBus(), fresh().loadout, seed);
      if (n.callLegend(def)) there++;
      if (n.legend) { expect(n.fish).toContain(n.legend.fish); expect(n.dropLegend()).toBe(true); expect(n.legend).toBeNull(); }
    }
    expect(there).toBe(5);
  });
  it('is told about step by step, goes back into the water, and pays once in full', () => {
    const p = new Progression(new EventBus(), store());
    expect(legendOf('bow-river', p.profile)!.clues).toHaveLength(0);
    (p as unknown as { bus: EventBus }).bus.emit('landed', fish());
    expect(legendOf('bow-river', p.profile)!.clues).toHaveLength(1);
    const r = fish({ legend: 'Old Copper', weight: 8.2, credits: 0 });
    expect(p.whyNotKeep(r)).toMatch(/back into the water/);
    const bus = (p as unknown as { bus: EventBus }).bus, was = p.profile.credits;
    bus.emit('landed', r);
    expect(p.profile.credits).toBeGreaterThanOrEqual(was + 900);
    expect(legendOf('bow-river', p.profile)!.caught).toBe(true);
    const then = p.profile.credits; bus.emit('landed', r);
    expect(p.profile.credits).toBe(then + 135);
  });
  it('counts what an older game already caught', () => {
    const old = { ...fresh(), here: undefined, journal: { 'brown-trout': { caught: 9, released: 0, on: {}, places: ['bow-river'] } } } as unknown as Record<string, unknown>;
    delete old.here;
    expect(restore(old).here['bow-river']).toBe(9);
  });
});
