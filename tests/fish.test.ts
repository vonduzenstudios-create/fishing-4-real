import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { species } from '../src/content/registry';
import type { SpeciesDef } from '../src/content/types';
import { rng } from '../src/core/math';
import { appeal, type Conditions, type Presentation } from '../src/sim/appeal';
import { Fish } from '../src/sim/fish';
import { LureWatch, STYLES, type RetrieveMix } from '../src/sim/retrieve';
import { temperOf } from '../src/sim/temper';
import type { World } from '../src/sim/tether';

const DT = 1 / 60, trout = species.get('rainbow-trout')!, whitefish = species.get('mountain-whitefish')!;
const lake = (depth = 5, roof?: number): World => ({ ground: () => -depth, flow: (_x, _z, o) => o.set(0, 0, 0), roof });
const calm: Conditions = { hour: 7, waterTemp: 11, pressure: 0, bite: 1, clarity: 0.8, light: 0.75 };
const spinner: Presentation = { kind: 'spinner', size: 0.045, flash: 0.9, speed: 0.75, liveliness: 0.3, column: 0.55, isBait: false, lineVisibility: 0.2 };

/** Moves a lure and says what a fish makes of it. */
function show(move: (t: number, p: Vector3) => void, seconds = 12) {
  const w = new LureWatch(), p = new Vector3(0, -2, 0), still = new Vector3();
  for (let t = 0; t < seconds; t += DT) { move(t, p); w.look(DT, p, still, -5); }
  return w.mix();
}
const PATHS: Record<string, (t: number, p: Vector3) => void> = {
  steady: (_t, p) => { p.x += 0.75 * DT; },
  stopGo: (t, p) => { if (t % 2.6 < 1.4) p.x += 0.8 * DT; else p.y -= 0.08 * DT; },
  twitch: (t, p) => { p.x += (t % 0.7 < 0.15 ? 2 : 0.35) * DT; },
  liftDrop: (t, p) => { p.y += (t % 2 < 0.7 ? 1.3 : -0.7) * DT; },
  crawl: (_t, p) => { p.y = -4.95; p.x += 0.15 * DT; },
  still: () => {},
};
const best = (m: RetrieveMix) => STYLES.reduce((a, b) => (m[b] > m[a] ? b : a));

describe('retrieve', () => {
  it.each(Object.keys(PATHS))('recognises %s from the path of the lure', (style) => { expect(best(show(PATHS[style]))).toBe(style); });
  it('drifting with the current counts as still', () => {
    const w = new LureWatch(), p = new Vector3(0, -2, 0), flow = new Vector3(0.8, 0, 0);
    for (let t = 0; t < 8; t += DT) { p.x += 0.8 * DT; w.look(DT, p, flow, -5); }
    expect(best(w.mix())).toBe('still');
  });
  it('suits the lure: a jig hops, a spinner spins', () => {
    const like = (kind: 'jig' | 'spinner', path: string, speed: number) => appeal(trout, 0.4, { ...spinner, kind, speed, style: show(PATHS[path]) }, calm) / trout.diet[kind]!;
    expect(like('jig', 'liftDrop', 0.6)).toBeGreaterThan(like('jig', 'steady', 0.75) * 1.15);
    expect(like('spinner', 'steady', 0.75)).toBeGreaterThan(like('spinner', 'liftDrop', 0.6) * 1.15);
    expect(like('spinner', 'still', 0)).toBeLessThan(0.1);
  });
});

describe('character', () => {
  it('follows from the numbers of every species', () => {
    for (const s of species.values()) {
      const t = temperOf(s);
      for (const v of [t.mouth, t.schooling, t.curiosity, ...Object.values(t.moves), ...Object.values(t.retrieves)]) { expect(v, s.id).toBeGreaterThanOrEqual(0); expect(v, s.id).toBeLessThan(2); }
    }
    expect(temperOf(whitefish).bite).toBe('peck');
    expect(temperOf({ ...trout, behaviour: { bite: 'run', moves: { jump: 0 } } }).moves).toMatchObject({ jump: 0, run: temperOf(trout).moves.run });
  });
  it('makes old fish more careful, and stronger for longer', () => {
    const small = new Fish(trout, 0.4, rng(1)), big = new Fish(trout, 5, rng(1));
    expect(big.caution).toBeGreaterThan(small.caution * 1.2); expect(big.endurance).toBeGreaterThan(small.endurance * 1.2);
  });
});

/** Pulls a spinner past a fish until it takes it. Seconds, or 60 if it does not. */
function tempt(f: Fish, world: World) {
  const lure = new Vector3();
  for (let t = 0; t < 60; t += DT) {
    lure.set(((t * 0.75) % 8) - 4, -2.7, 0.8);
    if (f.think(DT, world, lure, spinner, calm, null)) return t;
  }
  return 60;
}

describe('free fish', () => {
  it('learn from a lure that fooled them', () => {
    let first = 0, second = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const world = lake(), f = new Fish(trout, 0.7, rng(seed)); f.place(world, 0, 0);
      first += tempt(f, world);
      f.state = 'flee'; f.timer = 0; f.wary = 0; f.pos.copy(f.home); // spat it out
      second += tempt(f, world);
    }
    expect(first / 30).toBeLessThan(35); expect(second).toBeGreaterThan(first * 1.15);
  });
  it('flee as a school', () => {
    const world = lake(), shy: SpeciesDef = { ...whitefish, behaviour: { schooling: 1 } };
    const school = [0, 1.5, 3].map((x) => { const f = new Fish(shy, 0.5, rng(x * 10 + 1)); f.place(world, x, 0); return f; }), loner = new Fish(trout, 0.7, rng(9)); loner.place(world, 2.2, 9);
    const all = [...school, loner];
    for (const f of all) f.think(DT, world, null, null, calm, school[0].pos.clone(), all);
    expect(school[0].state).toBe('flee'); expect(school[1].state).toBe('flee'); expect(loner.state).toBe('hold');
  });
  it('tap a bait first, and let go of it when it is pulled away', () => {
    const world = lake(), bait: Presentation = { ...spinner, kind: 'eggs', size: 0.03, speed: 0, isBait: true, column: 0.9 }, lure = new Vector3(0.6, -4.5, 0);
    let taps = 0, took = 0, spooked = 0;
    for (let seed = 1; seed <= 20; seed++) for (const jerk of [false, true]) {
      const f = new Fish(whitefish, 0.5, rng(seed)); f.place(world, 0, 0); lure.set(0.6, -4.5, 0);
      for (let t = 0; t < 60; t += DT) {
        const was = f.state;
        if (jerk && was === 'peck') lure.x += 2.5 * DT;
        const take = f.think(DT, world, lure, bait, calm, null);
        if (f.nudge > 0) taps++;
        if (jerk && was === 'peck' && f.state === 'hold') { spooked++; break; }
        if (take) { if (!jerk) took++; break; }
      }
    }
    expect(took).toBeGreaterThan(14); expect(taps).toBeGreaterThan(took * 2); expect(spooked).toBeGreaterThan(8);
  });
  it('patrol a lake within their depth and range, below the ice', () => {
    const world: World = { ...lake(4, -0.8), ground: (x) => (x > 15 ? -0.9 : -4) }, f = new Fish({ ...trout, behaviour: { cruise: 0.4 } }, 1, rng(4));
    f.place(world, 0, 0);
    let far = 0, top = -9, shallow = 0, n = 0;
    for (let t = 0; t < 900; t += 1 / 20) { f.think(1 / 20, world, null, null, calm, null); far = Math.max(far, Math.hypot(f.pos.x, f.pos.z)); top = Math.max(top, f.pos.y); if (f.pos.x > 16) shallow++; n++; }
    expect(far).toBeGreaterThan(15); expect(far).toBeLessThan(75); expect(top).toBeLessThan(-0.8); expect(shallow / n).toBeLessThan(0.02);
  });
});

/** Fights a fish that does not move, with a steady pull. */
function fight(s: SpeciesDef, o: { weight?: number; quality?: number; pull?: number; slack?: number; seconds?: number; seed?: number; world?: World; at?: Vector3; each?: (f: Fish, force: Vector3) => void }) {
  const f = new Fish(s, o.weight ?? 1, rng(o.seed ?? 1)), world = o.world ?? lake(), force = new Vector3(), angler = new Vector3(0, 1.6, 0), tip = new Vector3(0, 3, 0);
  f.hookQuality = o.quality ?? 0.7; f.pos.copy(o.at ?? new Vector3(15, -2, 0));
  for (let t = 0; t < (o.seconds ?? 20); t += DT) { if (f.fight(DT, world, angler, (o.pull ?? 0.6) * f.maxPull, o.slack ?? 0, force, tip)) return { f, out: true }; o.each?.(f, force); }
  return { f, out: false };
}
const lost = (s: SpeciesDef, o: Parameters<typeof fight>[1]) => { let n = 0; for (let seed = 1; seed <= 40; seed++) if (fight(s, { ...o, seed }).out) n++; return n; };

describe('fight', () => {
  it('tires under pressure, and a big fish later', () => {
    const small = fight(trout, { weight: 0.5, quality: 1 }).f, big = fight(trout, { weight: 5, quality: 1 }).f, resting = fight(trout, { weight: 0.5, quality: 1, pull: 0 }).f;
    expect(small.stamina).toBeLessThan(0.8); expect(big.stamina).toBeGreaterThan(small.stamina); expect(resting.stamina).toBeGreaterThan(small.stamina + 0.1);
  });
  it('throws the hook on a slack line, not on a tight one', () => {
    expect(lost(trout, { slack: 0, quality: 0.7 })).toBeLessThan(4);
    expect(lost(trout, { slack: 1.5, pull: 0, quality: 0.7 })).toBeGreaterThan(20);
  });
  it('tears a soft mouth under brutal pressure', () => {
    const soft: SpeciesDef = { ...trout, behaviour: { mouth: 0.05 } }, hard: SpeciesDef = { ...trout, behaviour: { mouth: 1 } };
    expect(lost(soft, { pull: 1.9, quality: 0.6 })).toBeGreaterThan(lost(hard, { pull: 1.9, quality: 0.6 }) + 8);
  });
  it('uses the moves of its kind', () => {
    const count = (s: SpeciesDef) => { const n: Record<string, number> = {}; for (let seed = 1; seed <= 12; seed++) fight(s, { seed, quality: 1, pull: 0.2, each: (f) => { n[f.move!] = (n[f.move!] ?? 0) + 1; } }); return n; };
    expect(count(trout).jump).toBeGreaterThan(count(species.get('bull-trout')!).jump ?? 0);
    expect(count({ ...trout, behaviour: { moves: { jump: 0 } } }).jump ?? 0).toBe(0);
    expect(count(species.get('bull-trout')!).bulldog).toBeGreaterThan(count(trout).bulldog);
  });
  it('is over soon for a fish that hangs in the air', () => {
    expect(fight(trout, { weight: 0.3, quality: 1, seconds: 4, at: new Vector3(2, 1, 0) }).f.stamina).toBeLessThan(0.3);
  });
  it('works straight below the angler and under ice', () => {
    fight(trout, {
      seconds: 60, quality: 1, world: lake(8, -0.8), at: new Vector3(0, -1, 0),
      each: (f, force) => { expect(Number.isFinite(force.x + force.y + force.z)).toBe(true); expect(force.y).toBeLessThanOrEqual(0); expect(f.move).not.toBe('jump'); },
    });
  });
});

describe('strike', () => {
  it('comes too soon for a fish that swims off with the bait', () => {
    const runner: SpeciesDef = { ...trout, behaviour: { bite: 'run' } }, out = new Vector3();
    const hits = (wait: number) => { let n = 0; for (let seed = 1; seed <= 40; seed++) { const f = new Fish(runner, 1, rng(seed)); f.tug(wait, out); if (f.hookUp(0.7, true) > 0) n++; } return n; };
    expect(hits(0.1)).toBeLessThan(32); expect(hits(0.6)).toBe(40);
  });
});
