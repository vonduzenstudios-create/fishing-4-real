import { describe, expect, it } from 'vitest';
import { locations, tackle } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { bring, review } from '../src/progression/advice';
import { jobsFor } from '../src/progression/jobs';
import { restore } from '../src/progression/profile';
import { Progression } from '../src/progression/save';
import type { CatchRecord } from '../src/sim/types';

function setup(saved?: unknown) {
  let text = saved ? JSON.stringify(saved) : null;
  const store = { getItem: () => text, setItem: (_k: string, v: string) => { text = v; } }, bus = new EventBus(), said: string[] = [];
  bus.on('message', (m) => said.push(m.text));
  return { bus, said, p: new Progression(bus, store), again: () => new Progression(new EventBus(), store) };
}
const fish = (o: Partial<CatchRecord> = {}): CatchRecord => ({ speciesId: 'rainbow-trout', weight: 0.8, length: 0.4, tier: 'common', locationId: 'bow-river', lureId: 'lure-spinner-7', xp: 70, credits: 48, at: '2026-12-24', ...o });

describe('progression', () => {
  it('sells the net at the end of the day, and starts new jobs', () => {
    const { bus, p } = setup(), money = p.profile.credits;
    bus.emit('landed', fish()); const after = p.profile.credits; // goals and jobs may pay already
    bus.emit('kept', fish());
    expect(p.catchValue).toBe(48); expect(p.profile.credits).toBeGreaterThanOrEqual(money);
    expect(p.endDay()).toEqual({ fish: 1, credits: 48 });
    expect(p.profile.credits).toBeGreaterThanOrEqual(after + 48); expect(p.profile.day).toBe(2); expect(p.profile.catch).toHaveLength(0);
  });
  it('lets go of fish that are protected, too heavy, or do not fit', () => {
    const { bus, p, said } = setup();
    bus.emit('kept', fish({ credits: 0 })); bus.emit('kept', fish({ weight: 5 }));
    expect(p.profile.catch).toHaveLength(0); expect(p.profile.stats.released).toBe(2); expect(said.join()).toMatch(/protected/);
    for (let i = 0; i < 5; i++) bus.emit('kept', fish({ weight: 3 }));
    expect(p.profile.catch).toHaveLength(3);
  });
  it('uses up bait, and goes back to worms after the last one', () => {
    const { bus, p } = setup(), l = p.with({ terminal: 'float-worm', bait: 'bait-eggs' });
    expect(l.bait).toBe('bait-worm'); // none bought yet
    p.profile.credits = 1000; p.profile.xp = 5000;
    expect(p.buy('bait-eggs')).toBeNull(); expect(p.left('bait-eggs')).toBe(20);
    p.setLoadout({}, p.with({ terminal: 'float-worm', bait: 'bait-eggs' }));
    for (let i = 0; i < 20; i++) bus.emit('strike', { speciesId: 'rainbow-trout' });
    expect(p.loadout.bait).toBe('bait-worm'); expect(p.loadout.terminal).toBe('float-worm');
  });
  it('loses the lure when the line breaks, but never the free one', () => {
    const { bus, p } = setup(); p.profile.credits = 1000;
    p.buy('lure-spoon-14'); p.setLoadout({}, p.with({ terminal: 'lure-spoon-14' }));
    bus.emit('lost', { reason: 'line', lineOut: 30 });
    expect(p.left('lure-spoon-14')).toBe(0); expect(p.loadout.terminal).toBe('lure-spinner-7');
    bus.emit('lost', { reason: 'line', lineOut: 30 });
    expect(p.loadout.terminal).toBe('lure-spinner-7');
  });
  it('wears tackle down and repairs it, and a snapped rod has to be repaired', () => {
    const { bus, p } = setup(); Object.assign(p.profile, { credits: 5000, xp: 9000 });
    p.buy('rod-ridge-240'); p.setLoadout({}, p.with({ rod: 'rod-ridge-240' }));
    for (let i = 0; i < 20; i++) bus.emit('landed', fish({ weight: 6 }));
    expect(p.loadout.rodWear).toBeGreaterThan(0.05); expect(p.repairCost('rod-ridge-240')).toBeGreaterThan(5);
    bus.emit('lost', { reason: 'rod', speciesId: 'rainbow-trout', weight: 6 });
    expect(p.loadout.rod).toBe('rod-creek-210');
    expect(p.repair('rod-ridge-240')).toBeNull(); expect(p.with({ rod: 'rod-ridge-240' }).rod).toBe('rod-ridge-240');
    expect(p.repairCost('rod-creek-210')).toBe(0);
  });
  it('keeps several rods ready', () => {
    const { p } = setup();
    p.setLoadout({}, p.pickRig(1)); p.setLoadout({}, p.with({ terminal: 'float-worm' }));
    p.setLoadout({}, p.pickRig(0)); expect(p.loadout.terminal).toBe('lure-spinner-7');
    p.setLoadout({}, p.pickRig(1)); expect(p.loadout.terminal).toBe('float-worm');
  });
  it('remembers everything, and brings old saves along', () => {
    const a = setup({ version: 1, xp: 900, credits: 77, owned: ['rod-ridge-240', 'lure-spoon-14', 'line-braid-9', 'float-eggs', 'gone'], caught: 9, lastLocation: 'bow-river', records: { 'rainbow-trout': fish() }, loadout: { rod: 'rod-ridge-240', reel: 'reel-2500', line: 'line-braid-9', terminal: 'float-eggs' } });
    expect(a.p.profile).toMatchObject({ version: 2, credits: 77, xp: 900, caught: 9 });
    expect(a.p.loadout).toMatchObject({ rod: 'rod-ridge-240', line: 'line-braid-9', terminal: 'float-worm', bait: 'bait-eggs' });
    a.p.save(); expect(a.again().profile).toEqual(a.p.profile);
    for (const bad of [null, 5, 'x', { version: 9 }, []]) expect(restore(bad).credits).toBe(250);
  });
  it('has three finishable jobs for every location and day, that stay the same', () => {
    for (const l of locations.values()) for (let day = 1; day < 30; day++) {
      const jobs = jobsFor(l, day, 1);
      expect(jobs).toHaveLength(3); expect(new Set(jobs.map((j) => j.id)).size).toBe(3);
      for (const j of jobs) { expect(j.credits).toBeGreaterThan(0); expect(Number.isFinite(j.credits + j.xp + j.target)).toBe(true); expect(j.text).not.toMatch(/undefined|NaN/); }
      expect(jobsFor(l, day, 1).map((j) => j.text)).toEqual(jobs.map((j) => j.text));
    }
  });
  it('never asks on the ice for tackle that does not fit through a hole', () => {
    for (const l of locations.values()) if (l.ice) { for (let day = 1; day < 60; day++) for (const j of jobsFor(l, day, 20)) expect(j.text).not.toMatch(/spinners|plugs/); expect(bring(l)).not.toMatch(/spinners|plugs/); }
  });
  it('pays for a job once', () => {
    const { bus, p } = setup();
    for (let i = 0; i < 40; i++) for (const speciesId of ['rainbow-trout', 'brown-trout', 'bull-trout', 'cutthroat-trout', 'mountain-whitefish']) { bus.emit('landed', fish({ speciesId, weight: 2 })); bus.emit('released', fish({ speciesId, weight: 2 })); }
    expect(p.profile.stats.jobs).toBeGreaterThanOrEqual(2); expect(p.profile.stats.jobs).toBeLessThanOrEqual(3);
  });
  it('has advice for every location', () => {
    for (const l of locations.values()) { expect(bring(l)).toMatch(/Line of .* kg/); expect(review({ rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-spinner-7' }, l).length).toBeGreaterThan(1); }
  });
  it('sells tackle in an order that makes sense', () => {
    for (const t of tackle.values()) { expect(t.unlockLevel, t.id).toBeGreaterThanOrEqual(1); if (t.price === 0) expect(t.unlockLevel, t.id).toBe(1); expect(t.blurb.length, t.id).toBeGreaterThan(5); }
  });
});
