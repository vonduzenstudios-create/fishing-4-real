import { describe, expect, it } from 'vitest';
import { boats, boatsAt, locations, watersFor } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { Progression } from '../src/progression/save';
import { bearing, berthsOf, jettyFloor, JETTY } from '../src/sim/dock';

const player = (o = {}) => { let text: string | null = null; const store = { getItem: () => text, setItem: (_k: string, v: string) => { text = v; } }, p = new Progression(new EventBus(), store); Object.assign(p.profile, o); return { p, again: () => new Progression(new EventBus(), store) }; };

describe('renting and buying', () => {
  it('rents for a day, and gives the boat back when the day ends', () => {
    const { p, again } = player(), credits = p.profile.credits, wren = boats.get('kayak-wren')!;
    expect(p.canUseBoat(wren.id)).toBe(false);
    expect(p.rentBoat(wren.id)).toBeNull(); expect(p.rentBoat(wren.id)).toBeNull(); // the second time costs nothing
    expect(p.profile.credits).toBe(credits - wren.rent); expect(p.canUseBoat(wren.id)).toBe(true); expect(p.ownsBoat(wren.id)).toBe(false);
    expect(again().canUseBoat(wren.id)).toBe(true);
    p.endDay(); expect(p.canUseBoat(wren.id)).toBe(false);
  });
  it('keeps a boat that was bought', () => {
    const { p, again } = player({ credits: 1000 });
    expect(p.buyBoat('kayak-wren')).toBeNull(); p.endDay();
    expect(p.ownsBoat('kayak-wren')).toBe(true); expect(p.profile.credits).toBe(100); expect(again().ownsBoat('kayak-wren')).toBe(true);
  });
  it('says why not', () => {
    const { p } = player({ credits: 10 });
    expect(p.rentBoat('kayak-wren')).toMatch(/credits/); expect(p.buyBoat('boat-petrel')).toMatch(/level/);
  });
});

describe('docks', () => {
  it('serves every boat somewhere, and leaves out the ice', () => {
    for (const b of boats.values()) expect(watersFor(b.id).length, b.id).toBeGreaterThan(0);
    for (const l of locations.values()) if (l.ice) expect(l.dock).toBeUndefined();
  });
  it.each([...locations.values()].filter((l) => l.dock).map((l) => [l.id, l] as const))('%s: every boat has a berth in the water, near the player', (_id, l) => {
    const list = berthsOf(l);
    expect(list).toHaveLength(l.dock!.boats.length); expect(boatsAt(l)).toHaveLength(list.length);
    for (const { boat, berth } of list) {
      const f = bearing(berth.heading), at = (k: number) => l.height(berth.x + f.x * k * boat.length, berth.z + f.z * k * boat.length);
      expect(Math.max(at(0), at(0.4)), boat.id).toBeLessThan(-0.05);
      expect(Math.hypot(berth.x - l.spawn.x, berth.z - l.spawn.z)).toBeLessThan(45);
    }
  });
  it.each([...locations.values()].filter((l) => l.dock?.jetty).map((l) => [l.id, l] as const))('%s: one can walk down to the end of the jetty', (_id, l) => {
    const j = l.dock!.jetty!, f = bearing(j.heading), shore = l.floor?.(j.x - f.x * 0.9, j.z - f.z * 0.9) ?? l.height(j.x - f.x * 0.9, j.z - f.z * 0.9);
    let y = shore, last = y;
    for (let out = -0.4; out < j.length; out += 0.35) { y = jettyFloor(l, j.x + f.x * out, j.z + f.z * out)!; expect(Math.abs(y - last), `${out}`).toBeLessThan(0.45); last = y; }
    expect(y).toBeCloseTo(JETTY.top);
  });
});
